import {
  EstadoPackageList,
  EstadoPayableInvoice,
  EstadoPurchaseOrder,
  MovCXPType,
  prisma,
  Prisma,
  TipoPago,
  TipoPurchaseOrder,
} from "@repo/db";

import type {
  ListPayableInvoicesQuery,
  RegisterPayableCreditNoteDto,
  RegisterPayableDebitNoteDto,
  RegisterPayableInvoiceDto,
  RegisterPayableInvoiceFromPackageListsDto,
  RegisterPayablePaymentDto,
} from "./payable-invoice.validator.js";

import {
  ConflictError,
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import { toIsoDateOnly } from "../../lib/civil-date.js";
import {
  actualizarCostoEntradaConTx,
  leerEntradasParaCosteo,
  obtenerExistenciaLoteRecepcion,
  recomputarCostosPeriodo,
  validarMesCerrado,
} from "../movkar/movkar.service.js";
import {
  buildPeriodLabel,
  comparePeriods,
  ensureKardexForPeriod,
  type Period,
} from "../period/period.service.js";
import { mapPurchaseOrderGListToApi } from "../purchase-order/purchase-order.mapper.js";
import {
  mapMovCXPListToApi,
  mapPayableInvoiceGListToApi,
  mapPayableInvoiceGToApi,
} from "./payable-invoice.mapper.js";
import {
  buildPayableInvoiceOrderBy,
  buildPayableInvoiceWhere,
  calculateNewBalance,
  calculatePayableInvoiceTotal,
  clampToPeriod,
  round2,
} from "./payable-invoice.utils.js";

interface ListPayableInvoicesOptions extends ListPayableInvoicesQuery {
  limit: number;
  organizationId: string;
}

const headerInclude = {
  mproved: true,
  purchaseOrderG: { include: { mproved: true } },
  purchaseOrders: {
    include: { purchaseOrderG: { include: { mproved: true } } },
  },
  packageLists: {
    include: { purchaseOrderG: true },
    orderBy: { PLGFechaRecepcion: "asc" as const },
  },
  payableInvoiceU: {
    include: {
      invcaruni: { include: { unidadDeMedida: true } },
      packageListU: {
        include: { packageListG: { include: { purchaseOrderG: true } } },
      },
    },
    orderBy: { PIUNro: "asc" as const },
  },
} satisfies Prisma.PayableInvoiceGInclude;

// ===== LISTADO Y CONSULTA =====

export const listPayableInvoices = async (
  options: ListPayableInvoicesOptions,
) => {
  const {
    dateFrom,
    dateTo,
    estado,
    limit,
    organizationId,
    page,
    proveedorId,
    search,
    sortBy,
    sortOrder,
  } = options;

  const skip = (page - 1) * limit;

  const where = buildPayableInvoiceWhere({
    organizationId,
    estado,
    proveedorId,
    dateFrom,
    dateTo,
    search,
  });

  const [payableInvoices, total] = await prisma.$transaction([
    prisma.payableInvoiceG.findMany({
      where,
      skip,
      take: limit,
      orderBy: buildPayableInvoiceOrderBy(sortBy, sortOrder),
      include: {
        mproved: true,
        purchaseOrderG: true,
        purchaseOrders: { include: { purchaseOrderG: true } },
        payableInvoiceU: true,
      },
    }),
    prisma.payableInvoiceG.count({ where }),
  ]);

  return {
    payableInvoices: mapPayableInvoiceGListToApi(payableInvoices),
    total,
  };
};

export const getPayableInvoiceBySecuencia = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const payableInvoice = await prisma.payableInvoiceG.findUnique({
    where: {
      PIGOrganizationId_PIGOrgSecuencia: {
        PIGOrganizationId: organizationId,
        PIGOrgSecuencia: orgSecuencia,
      },
    },
    include: headerInclude,
  });
  if (!payableInvoice) {
    throw new EntityNotFoundError("Payable invoice not found");
  }
  return mapPayableInvoiceGToApi(payableInvoice);
};

/**
 * Payable invoices linked to a purchase order, via the explicit PO<->Invoice
 * join. A purchase order's package lists can be spread across several invoices,
 * so the result is an array.
 */
export const getPayableInvoicesByPurchaseOrder = async (
  purchaseOrderSecuencia: number,
  organizationId: string,
) => {
  const purchaseOrder = await prisma.purchaseOrderG.findUnique({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: purchaseOrderSecuencia,
      },
    },
    select: { POGId: true },
  });
  if (!purchaseOrder) return [];

  const links = await prisma.payableInvoicePurchaseOrder.findMany({
    where: {
      PPOOrganizationId: organizationId,
      PPOPurchaseOrderGId: purchaseOrder.POGId,
    },
    include: { payableInvoice: { include: headerInclude } },
    orderBy: { PPOPayableInvoiceId: "asc" },
  });

  return mapPayableInvoiceGListToApi(links.map((link) => link.payableInvoice));
};

/**
 * MAIN purchase orders eligible for invoicing: ISSUED and with at least one
 * package list still awaiting its supplier invoice. Includes those package lists
 * (with items and the price they were received at) so the invoice form can offer
 * them for selection.
 *
 * Each package list also carries `entryPeriod` — the accounting period its
 * kardex entries live in. When that is behind the user's active period, the form
 * warns that a price difference will be recognised in the ACTIVE period instead
 * of retroactively.
 */
export const listEligiblePurchaseOrders = async (
  organizationId: string,
  search?: string,
  limit = 20,
) => {
  const where: Prisma.PurchaseOrderGWhereInput = {
    POGOrganizationId: organizationId,
    POGTipo: TipoPurchaseOrder.MAIN,
    POGEstado: EstadoPurchaseOrder.ISSUED,
    packageLists: {
      some: { PLGEstado: EstadoPackageList.PENDING_INVOICE },
    },
  };

  if (search) {
    const searchNumber = Number.parseInt(search, 10);
    where.OR = [
      { mproved: { MPDescripcion: { contains: search, mode: "insensitive" } } },
      ...(Number.isNaN(searchNumber) ? [] : [{ POGNro: searchNumber }]),
    ];
  }

  const purchaseOrders = await prisma.purchaseOrderG.findMany({
    where,
    orderBy: { POGNro: "desc" },
    take: limit,
    include: {
      mproved: true,
      packageLists: {
        where: { PLGEstado: EstadoPackageList.PENDING_INVOICE },
        include: {
          packageListU: {
            include: {
              invcaruni: { include: { unidadDeMedida: true } },
              // Negotiated PO price — the invoice form offers it as the default.
              purchaseOrderU: {
                select: { POUId: true, POUValorUnitario: true },
              },
            },
            orderBy: { PLUNro: "asc" },
          },
        },
        orderBy: { PLGFechaRecepcion: "asc" },
      },
    },
  });

  // Resolve each reception's kardex entry in ONE batched query rather than per
  // line. PackageListU.PLUMovkarId is a plain column (no relation), so the
  // movements cannot be `include`d and must be fetched separately.
  const movkarIds = purchaseOrders.flatMap((po) =>
    po.packageLists.flatMap((pl) =>
      pl.packageListU
        .map((item) => item.PLUMovkarId)
        .filter((id): id is number => id != null),
    ),
  );

  const entradaPorMovkar = new Map<
    number,
    { ano: number; mes: number; receptionPrice: number }
  >();
  if (movkarIds.length > 0) {
    const movimientos = await prisma.movkar.findMany({
      where: { MVId: { in: movkarIds }, MVOrganizationId: organizationId },
      select: {
        MVId: true,
        MVCostoUltimo: true,
        kardexDet: { select: { KDMes: true, KDAno: true } },
      },
    });
    for (const mov of movimientos) {
      entradaPorMovkar.set(mov.MVId, {
        mes: mov.kardexDet.KDMes,
        ano: mov.kardexDet.KDAno,
        receptionPrice: Number(mov.MVCostoUltimo),
      });
    }
  }

  // This payload is assembled by hand rather than read straight out of a
  // mapper, so it must be handed to one before it leaves: `PLGFechaRecepcion`
  // and `POGFechaCreado` are calendar days (`@db.Date`) and the client parses
  // them with `z.iso.date()`, which rejects an ISO instant — and rejects the
  // WHOLE array on the first bad day, emptying the selector. The shared
  // purchase-order mapper already delegates receptions to the package-list
  // mapper; `entryPeriod` and `receptionPrice` pass through untouched.
  return mapPurchaseOrderGListToApi(
    purchaseOrders.map((po) => ({
      ...po,
      packageLists: po.packageLists.map((pl) => {
        // Every line of a package list is received in one transaction, so they
        // all share a period; the first resolvable one answers for the list.
        const entryPeriod =
          pl.packageListU
            .map((item) =>
              item.PLUMovkarId == null
                ? undefined
                : entradaPorMovkar.get(item.PLUMovkarId),
            )
            .find((entrada) => entrada != null) ?? null;

        return {
          ...pl,
          entryPeriod: entryPeriod
            ? { mes: entryPeriod.mes, ano: entryPeriod.ano }
            : null,
          // The price each line's goods entered at, which the form offers as
          // the default so an unchanged invoice needs no cost work at all.
          packageListU: pl.packageListU.map((item) => ({
            ...item,
            PLUCantidad: Number(item.PLUCantidad),
            receptionPrice:
              item.PLUMovkarId == null
                ? 0
                : (entradaPorMovkar.get(item.PLUMovkarId)?.receptionPrice ?? 0),
          })),
        };
      }),
    })),
  );
};

// ===== HELPERS DE REGISTRO =====

/**
 * The supplier's own invoice number identifies the document, so the same number
 * cannot be registered twice for the same supplier. Different suppliers may of
 * course reuse the same number.
 *
 * Case-insensitive, matching the functional unique index on
 * (org, supplier, lower(PIGNroFactura)); this check exists to produce a readable
 * message before the constraint fires.
 */
const assertSupplierInvoiceNumberIsUnique = async (
  tx: Prisma.TransactionClient,
  PIGNroFactura: string,
  proveedorId: number,
  organizationId: string,
) => {
  const existing = await tx.payableInvoiceG.findFirst({
    where: {
      PIGOrganizationId: organizationId,
      PIGProveedorId: proveedorId,
      PIGNroFactura: { equals: PIGNroFactura, mode: "insensitive" },
    },
    select: { PIGNro: true },
  });
  if (existing) {
    throw new ConflictError(
      `Invoice number "${PIGNroFactura}" is already registered for this supplier (payable invoice #${String(existing.PIGNro)})`,
    );
  }
};

/** Next org-wide sequence and business number for a payable invoice. */
const nextPayableInvoiceNumbers = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
) => {
  const ultimo = await tx.payableInvoiceG.findFirst({
    where: { PIGOrganizationId: organizationId },
    orderBy: { PIGOrgSecuencia: "desc" },
    select: { PIGOrgSecuencia: true },
  });
  const ultimoNro = await tx.payableInvoiceG.findFirst({
    where: { PIGOrganizationId: organizationId },
    orderBy: { PIGNro: "desc" },
    select: { PIGNro: true },
  });
  return {
    siguienteSecuencia: (ultimo?.PIGOrgSecuencia ?? 0) + 1,
    siguienteNro: (ultimoNro?.PIGNro ?? 0) + 1,
  };
};

// ===== REGISTRO (SECONDARY) =====

/**
 * Registers the accounts-payable invoice for an issued SECONDARY purchase order
 * — service lines and amounts, no inventory. MAIN purchase orders are invoiced
 * from the Payable Invoices module by selecting their package lists (see
 * registerPayableInvoiceFromPackageLists).
 */
export const registerPayableInvoiceFromPurchaseOrder = async (
  purchaseOrderSecuencia: number,
  data: RegisterPayableInvoiceDto,
  organizationId: string,
  usuario: string,
) => {
  const payableInvoice = await prisma.$transaction(async (tx) => {
    // 1. Load the purchase order (must be an ISSUED SECONDARY, not invoiced).
    const purchaseOrder = await tx.purchaseOrderG.findUnique({
      where: {
        POGOrganizationId_POGOrgSecuencia: {
          POGOrganizationId: organizationId,
          POGOrgSecuencia: purchaseOrderSecuencia,
        },
      },
      include: { payableInvoices: true, purchaseOrderU: true },
    });
    if (!purchaseOrder) {
      throw new EntityNotFoundError("Purchase order not found");
    }
    if (purchaseOrder.POGTipo === TipoPurchaseOrder.MAIN) {
      throw new EntityValidationError(
        "Main purchase orders are invoiced from the Payable Invoices module by selecting their package lists",
      );
    }
    if (purchaseOrder.POGEstado !== EstadoPurchaseOrder.ISSUED) {
      throw new EntityValidationError(
        "Only issued purchase orders can be invoiced",
      );
    }
    if (purchaseOrder.payableInvoices.length > 0) {
      throw new EntityValidationError(
        "This purchase order already has a payable invoice",
      );
    }

    await assertSupplierInvoiceNumberIsUnique(
      tx,
      data.PIGNroFactura,
      purchaseOrder.POGProveedorId,
      organizationId,
    );

    const { siguienteNro, siguienteSecuencia } =
      await nextPayableInvoiceNumbers(tx, organizationId);

    // 2. Line nets and header total. A service amount IS the line net — there
    //    is no quantity to multiply by.
    const computedLines = data.lineas.map((line) => ({
      line,
      neto: round2(line.vrUnitario),
    }));
    const total = calculatePayableInvoiceTotal(
      computedLines.map((l) => l.neto),
    );

    // 3. Create the payable invoice header.
    const created = await tx.payableInvoiceG.create({
      data: {
        PIGOrganizationId: organizationId,
        PIGPurchaseOrderGId: purchaseOrder.POGId,
        PIGProveedorId: purchaseOrder.POGProveedorId,
        PIGNro: siguienteNro,
        PIGOrgSecuencia: siguienteSecuencia,
        PIGNroFactura: data.PIGNroFactura,
        PIGValorTotalNeto: total,
        PIGValorTotalBruto: total,
        PIGTotalIVA: 0,
        PIGSaldo: total,
        PIGEstado: EstadoPayableInvoice.ACTIVE,
        PIGFechaCreado: data.PIGFechaCreado,
        PIGFechaVencimiento: data.PIGFechaVencimiento ?? null,
        usuario,
      },
    });

    // 4. PO <-> Invoice traceability row, kept uniform with MAIN invoices so
    //    getPayableInvoicesByPurchaseOrder has one path to follow.
    await tx.payableInvoicePurchaseOrder.create({
      data: {
        PPOOrganizationId: organizationId,
        PPOPayableInvoiceId: created.PIGId,
        PPOPurchaseOrderGId: purchaseOrder.POGId,
        usuario,
      },
    });

    // 5. Service lines — no inventory movements. Carry the expense-catalog link
    //    from the PO line onto the invoice line.
    const catalogoGastosByPOUId = new Map(
      purchaseOrder.purchaseOrderU.map((pou) => [
        pou.POUId,
        pou.POUCatalogoGastosId,
      ]),
    );
    let nro = 1;
    for (const { line, neto } of computedLines) {
      await tx.payableInvoiceU.create({
        data: {
          PIUOrganizationId: organizationId,
          PIUPayableInvoiceId: created.PIGId,
          PIUPurchaseOrderUId: line.POUId ?? null,
          PIUInvcaruniId: null,
          catalogoGastosCGId:
            line.POUId == null
              ? null
              : (catalogoGastosByPOUId.get(line.POUId) ?? null),
          PIUNro: nro,
          PIUDescripcion: line.descripcion,
          PIUCantidadPedida: null,
          PIUCantidadRecibida: null,
          PIUVrUnitario: line.vrUnitario,
          PIUVrNeto: neto,
          PIUVrBruto: neto,
          PIUMovkarId: null,
          usuario,
        },
      });
      nro += 1;
    }

    return tx.payableInvoiceG.findUniqueOrThrow({
      where: { PIGId: created.PIGId },
      include: headerInclude,
    });
  });

  return mapPayableInvoiceGToApi(payableInvoice);
};

// ===== REGISTRO (MAIN, desde package lists) =====

/**
 * Registers a payable invoice covering 1..N PENDING_INVOICE package lists
 * (possibly from different MAIN purchase orders of the SAME supplier), then
 * reconciles the invoiced prices against the prices the goods were received at.
 *
 * Three outcomes per line:
 *   - same price          -> nothing to do; the reception already computed the
 *                            average correctly. This is the common case and it
 *                            costs no writes at all.
 *   - differs, same period-> rewrite the entry cost and replay the period, which
 *                            also corrects COGS on sales already made.
 *   - differs, earlier    -> the reception's period is reported and stays
 *                            frozen, so the difference is recognised HERE,
 *                            split between units still on hand and units already
 *                            sold (see CostVariance).
 *
 * Whichever ran, each touched (product, warehouse) is replayed exactly ONCE at
 * the end, so both paths produce KCostoPromedio the same way. Everything is one
 * transaction: invoice, traceability, re-costing and status flips succeed or
 * fail together.
 */
export const registerPayableInvoiceFromPackageLists = async (
  data: RegisterPayableInvoiceFromPackageListsDto,
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  const { ano, mes } = period;

  const payableInvoice = await prisma
    .$transaction(
      async (tx) => {
        // 1. Period guard, checked first so a closed period fails fast with a
        //    friendly message rather than deep inside the costing loop.
        await validarMesCerrado(organizationId, mes, ano);

        // 2. Load the selected package lists with items and their POs.
        const plgIds = data.packageLists.map((pl) => pl.PLGId);
        if (new Set(plgIds).size !== plgIds.length) {
          throw new EntityValidationError(
            "Each package list can only be selected once",
          );
        }

        const packageLists = await tx.packageListG.findMany({
          where: { PLGId: { in: plgIds }, PLGOrganizationId: organizationId },
          include: {
            packageListU: {
              include: { purchaseOrderU: true },
              orderBy: { PLUNro: "asc" },
            },
            purchaseOrderG: { include: { mproved: true } },
          },
        });
        if (packageLists.length !== plgIds.length) {
          throw new EntityNotFoundError("One or more package lists not found");
        }

        // 3. Validate state, single supplier and full pricing per package list.
        const proveedorIds = new Set(
          packageLists.map((pl) => pl.purchaseOrderG.POGProveedorId),
        );
        if (proveedorIds.size > 1) {
          throw new EntityValidationError(
            "All selected package lists must belong to purchase orders of the same supplier — an invoice covers a single supplier",
          );
        }
        const firstPackageList = packageLists[0];
        if (!firstPackageList) {
          throw new EntityNotFoundError("One or more package lists not found");
        }
        const proveedorId = firstPackageList.purchaseOrderG.POGProveedorId;

        const pricingByPlg = new Map(
          data.packageLists.map((pl) => [pl.PLGId, pl.lineas]),
        );

        interface LineaFactura {
          item: (typeof packageLists)[number]["packageListU"][number];
          neto: number;
          packageList: (typeof packageLists)[number];
          vrUnitario: number;
        }
        const lineas: LineaFactura[] = [];

        for (const packageList of packageLists) {
          if (
            packageList.PLGEstado !== EstadoPackageList.PENDING_INVOICE ||
            packageList.PLGPayableInvoiceId != null
          ) {
            throw new EntityValidationError(
              `Package list #${packageList.PLGNro} has already been costed by another invoice`,
            );
          }

          const pricing = pricingByPlg.get(packageList.PLGId) ?? [];
          const priceByPlu = new Map(
            pricing.map((linea) => [linea.PLUId, linea.vrUnitario]),
          );
          if (priceByPlu.size !== pricing.length) {
            throw new EntityValidationError(
              `Package list #${packageList.PLGNro} has duplicated lines`,
            );
          }

          // A package list is the ATOMIC invoicing unit: every item must be
          // priced by this invoice. Partial pricing would leave part of a
          // reception uncosted with no way to invoice the remainder later.
          for (const item of packageList.packageListU) {
            const vrUnitario = priceByPlu.get(item.PLUId);
            if (vrUnitario == null) {
              throw new EntityValidationError(
                `Missing unit price for "${item.PLUDescripcion}" in package list #${packageList.PLGNro} — every item of a package list must be priced`,
              );
            }
            priceByPlu.delete(item.PLUId);
            lineas.push({
              packageList,
              item,
              vrUnitario,
              // The RECEIVED quantity, always. The user prices the goods; they
              // cannot change how many arrived.
              neto: round2(Number(item.PLUCantidad) * vrUnitario),
            });
          }
          if (priceByPlu.size > 0) {
            throw new EntityValidationError(
              `Package list #${packageList.PLGNro} received prices for lines that do not belong to it`,
            );
          }
        }

        const total = calculatePayableInvoiceTotal(lineas.map((l) => l.neto));

        await assertSupplierInvoiceNumberIsUnique(
          tx,
          data.PIGNroFactura,
          proveedorId,
          organizationId,
        );

        const { siguienteNro, siguienteSecuencia } =
          await nextPayableInvoiceNumbers(tx, organizationId);

        // 4. Create the header. No direct PO link — the invoice may span several
        //    purchase orders, so traceability goes through the join.
        const created = await tx.payableInvoiceG.create({
          data: {
            PIGOrganizationId: organizationId,
            PIGPurchaseOrderGId: null,
            PIGProveedorId: proveedorId,
            PIGNro: siguienteNro,
            PIGOrgSecuencia: siguienteSecuencia,
            PIGNroFactura: data.PIGNroFactura,
            PIGValorTotalNeto: total,
            PIGValorTotalBruto: total,
            PIGTotalIVA: 0,
            PIGSaldo: total,
            PIGEstado: EstadoPayableInvoice.ACTIVE,
            PIGFechaCreado: data.PIGFechaCreado,
            PIGFechaVencimiento: data.PIGFechaVencimiento ?? null,
            usuario,
          },
        });

        // 5. PO <-> Invoice traceability rows, one per distinct covered PO.
        const poIds = Array.from(
          new Set(packageLists.map((pl) => pl.PLGPurchaseOrderGId)),
        );
        for (const poId of poIds) {
          await tx.payableInvoicePurchaseOrder.create({
            data: {
              PPOOrganizationId: organizationId,
              PPOPayableInvoiceId: created.PIGId,
              PPOPurchaseOrderGId: poId,
              usuario,
            },
          });
        }

        // 6. Invoice lines. The created row is kept because a CostVariance
        //    references it (step 7).
        let nro = 1;
        const lineasCreadas: { linea: LineaFactura; PIUId: number }[] = [];
        for (const linea of lineas) {
          const { item, neto, vrUnitario } = linea;
          const createdLine = await tx.payableInvoiceU.create({
            data: {
              PIUOrganizationId: organizationId,
              PIUPayableInvoiceId: created.PIGId,
              PIUPurchaseOrderUId: item.PLUPurchaseOrderUId,
              PIUInvcaruniId: item.PLUInvcaruniId,
              PIUNro: nro,
              PIUDescripcion: item.PLUDescripcion,
              PIUCantidadPedida: item.purchaseOrderU?.POUCantidad ?? null,
              PIUCantidadRecibida: item.PLUCantidad,
              PIUVrUnitario: vrUnitario,
              PIUVrNeto: neto,
              PIUVrBruto: neto,
              PIUMovkarId: item.PLUMovkarId,
              PIUPackageListUId: item.PLUId,
              usuario,
            },
          });
          lineasCreadas.push({ linea, PIUId: createdLine.PIUId });
          nro += 1;
        }

        // 7. Reconcile the invoiced price against the price the goods entered at.
        const replayKeys = new Map<
          string,
          { almacenId: number; invcaruniId: number }
        >();

        // One read for every entry this invoice prices, so the common case — the
        // supplier billed what was negotiated — costs no further queries.
        const entradas = await leerEntradasParaCosteo(
          tx,
          lineasCreadas
            .map(({ linea }) => linea.item.PLUMovkarId)
            .filter((id): id is number => id != null),
        );

        for (const { linea, PIUId } of lineasCreadas) {
          const { item, packageList, vrUnitario } = linea;
          if (item.PLUMovkarId == null) continue;

          const entrada = entradas.get(item.PLUMovkarId);
          if (!entrada) continue;

          // What the goods actually entered inventory at. Legacy receptions that
          // entered at zero cost report 0 here, so their invoiced value becomes
          // the full difference and they get costed through the normal path.
          const precioRecepcion = round2(entrada.costoEntrada);

          // ===== BRANCH A: prices match =====
          // Nothing to do. No kardex writes, no replay, no variance — the
          // entries were already correct.
          if (round2(vrUnitario) === precioRecepcion) continue;

          const cantidad = Number(item.PLUCantidad);
          const deltaTotal = round2(cantidad * (vrUnitario - precioRecepcion));
          const entryPeriod = { mes: entrada.entryMes, ano: entrada.entryAno };
          const periodComparison = comparePeriods(entryPeriod, period);

          if (periodComparison === 0) {
            // ===== BRANCH B: same period -> rewrite and replay =====
            // skipReplay because the invoice batches replays: each touched
            // (product, warehouse) is replayed once at the end. Replaying per
            // line would be O(lines) full-period walks.
            await actualizarCostoEntradaConTx(
              tx,
              organizationId,
              item.PLUMovkarId,
              vrUnitario,
              mes,
              ano,
              { skipReplay: true },
            );
          } else if (periodComparison < 0) {
            // ===== BRANCH C: earlier period -> CostVariance =====
            // Seed BEFORE measuring: a period that has seen no movement for this
            // product has no lot rows, which would read as zero units on hand for
            // stock that is physically in the warehouse.
            await ensureKardexForPeriod(
              tx,
              organizationId,
              entrada.invcaruniId,
              entrada.almacenId,
              mes,
              ano,
              usuario,
            );

            const enMano = await obtenerExistenciaLoteRecepcion(
              tx,
              organizationId,
              entrada.invcaruniId,
              entrada.almacenId,
              mes,
              ano,
              entrada.lote,
              entrada.loteNroDocumento,
            );

            // Share of the difference belonging to units we still own. The rest
            // belongs to units sold in a period that can no longer be re-costed,
            // and is recorded as a pure purchase-price variance.
            const enManoCosteable = Math.min(Math.max(enMano, 0), cantidad);
            const valorInventario =
              cantidad > 0
                ? round2((deltaTotal * enManoCosteable) / cantidad)
                : 0;

            await tx.costVariance.create({
              data: {
                CVOrganizationId: organizationId,
                CVInvcaruniId: entrada.invcaruniId,
                CVAlmacenId: entrada.almacenId,
                CVMes: mes,
                CVAno: ano,
                CVFecha: clampToPeriod(data.PIGFechaCreado, mes, ano),
                CVValorInventario: valorInventario,
                CVValorGasto: round2(deltaTotal - valorInventario),
                CVCantidadEnMano: enManoCosteable,
                CVCantidadRecibida: cantidad,
                CVPayableInvoiceUId: PIUId,
                CVMovkarId: item.PLUMovkarId,
                usuario,
              },
            });
          } else {
            // ===== BRANCH D: future period -> reject =====
            throw new EntityValidationError(
              `The reception for "${item.PLUDescripcion}" (package list #${packageList.PLGNro}) belongs to ${buildPeriodLabel(entrada.entryMes, entrada.entryAno)}, which is after the active period. Switch to that period or a later one to register this invoice.`,
            );
          }

          const key = `${String(entrada.invcaruniId)}-${String(entrada.almacenId)}`;
          if (!replayKeys.has(key)) {
            replayKeys.set(key, {
              invcaruniId: entrada.invcaruniId,
              almacenId: entrada.almacenId,
            });
          }
        }

        for (const { almacenId, invcaruniId } of replayKeys.values()) {
          await recomputarCostosPeriodo(
            tx,
            organizationId,
            invcaruniId,
            almacenId,
            mes,
            ano,
          );
        }

        // 8. Mark the covered package lists as invoiced.
        await tx.packageListG.updateMany({
          where: { PLGId: { in: plgIds } },
          data: {
            PLGEstado: EstadoPackageList.INVOICED,
            PLGPayableInvoiceId: created.PIGId,
          },
        });

        return tx.payableInvoiceG.findUniqueOrThrow({
          where: { PIGId: created.PIGId },
          include: headerInclude,
        });
      },
      // The re-cost loop touches every later exit of each product; give the
      // interactive transaction room to finish.
      { timeout: 60_000 },
    )
    .catch((error: unknown) => {
      // Deliberately NOT retried: re-running a transaction that replays every
      // later exit of every product costs more than failing. Surface it as a
      // conflict the user can act on instead.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictError(
          "Another payable invoice was registered at the same moment. Please try again.",
        );
      }
      throw error;
    });

  return mapPayableInvoiceGToApi(payableInvoice);
};

// ===== MOVEMENTS (CXP): payments, credit notes, debit notes =====
// Mirror of the accounts-receivable MovCXC flow, keyed to PayableInvoiceG.
// Sign convention: payment (-), credit note (-), debit note (+).

const movimientoInclude = {
  walletPayment: { include: { bank: true } },
  creditCardPayment: { include: { bank: true } },
  transferPayment: { include: { bank: true } },
  checkPayment: { include: { bank: true } },
} satisfies Prisma.MovCXPInclude;

const obtenerSiguienteNumeroMovCXP = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  payableInvoiceId: number,
): Promise<number> => {
  const ultimo = await tx.movCXP.findFirst({
    where: {
      MCPOrganizationId: organizationId,
      MCPPayableInvoiceId: payableInvoiceId,
    },
    orderBy: { MCPSecuencia: "desc" },
    select: { MCPSecuencia: true },
  });
  return (ultimo?.MCPSecuencia ?? 0) + 1;
};

/**
 * Loads an invoice for a CXP movement and applies the guards every movement
 * type shares: the invoice must exist, must not be voided or already paid, and
 * the movement cannot predate the invoice.
 *
 * Dates are compared as timezone-normalized date STRINGS, not raw Date objects:
 * an invoice created at 18:00 and a payment dated the same calendar day would
 * otherwise compare as "before".
 */
const cargarPayableInvoiceParaMovimiento = async (
  tx: Prisma.TransactionClient,
  orgSecuencia: number,
  organizationId: string,
  fechaMovimiento: Date,
  movementLabel: string,
) => {
  const inv = await tx.payableInvoiceG.findUnique({
    where: {
      PIGOrganizationId_PIGOrgSecuencia: {
        PIGOrganizationId: organizationId,
        PIGOrgSecuencia: orgSecuencia,
      },
    },
  });
  if (!inv) {
    throw new EntityNotFoundError("Payable invoice not found");
  }
  if (inv.PIGEstado === EstadoPayableInvoice.VOIDED) {
    throw new EntityValidationError(
      "No movements can be registered for a voided payable invoice",
    );
  }
  if (inv.PIGEstado === EstadoPayableInvoice.PAID) {
    throw new EntityValidationError(
      `${movementLabel} cannot be registered for a fully paid payable invoice`,
    );
  }
  if (
    toIsoDateOnly(fechaMovimiento) < toIsoDateOnly(inv.PIGFechaCreado)
  ) {
    throw new EntityValidationError(
      "Movement date cannot be before the invoice date",
    );
  }
  return inv;
};

/**
 * Registers a payment against a payable invoice. If the payment covers or
 * exceeds the balance, the invoice is marked PAID with the payment date.
 *
 * There is deliberately NO overpayment guard: a payment larger than the balance
 * is accepted and drives the balance negative before flipping to PAID. This
 * mirrors the accounts-receivable side, which behaves the same way; changing one
 * without the other would leave the two ledgers disagreeing.
 */
export const registerPayablePayment = async (
  orgSecuencia: number,
  data: RegisterPayablePaymentDto,
  organizationId: string,
  usuario: string,
) => {
  const payableInvoice = await prisma.$transaction(async (tx) => {
    const inv = await cargarPayableInvoiceParaMovimiento(
      tx,
      orgSecuencia,
      organizationId,
      data.MCPFecha,
      "Payments",
    );

    const movimiento = await tx.movCXP.create({
      data: {
        MCPOrganizationId: organizationId,
        MCPPayableInvoiceId: inv.PIGId,
        MCPMovementType: MovCXPType.PAYMENT,
        MCPNro: inv.PIGNro,
        MCPNroDocumento: data.MCPNroDocumento,
        MCPDescripcion: data.MCPDescripcion,
        MCPValor: data.MCPValor,
        MCPTipoPago: data.MCPTipoPago,
        MCPFecha: data.MCPFecha,
        MCPSecuencia: await obtenerSiguienteNumeroMovCXP(
          tx,
          organizationId,
          inv.PIGId,
        ),
        usuario,
      },
    });

    // The validator guarantees the detail object matching MCPTipoPago is
    // present, so exactly one of these branches writes a row.
    if (data.MCPTipoPago === TipoPago.WALLET && data.walletDetails) {
      await tx.walletPaymentCXP.create({
        data: {
          WPMovCXPId: movimiento.MCPId,
          WPOrganizationId: organizationId,
          WPBancoId: data.walletDetails.WPBancoId,
          WPNombreWallet: data.walletDetails.WPNombreWallet,
          WPTelefonoOClave: data.walletDetails.WPTelefonoOClave,
          usuario,
        },
      });
    } else if (
      data.MCPTipoPago === TipoPago.CREDIT_CARD &&
      data.creditCardDetails
    ) {
      await tx.creditCardPaymentCXP.create({
        data: {
          CCPMovCXPId: movimiento.MCPId,
          CCPOrganizationId: organizationId,
          CCPBancoId: data.creditCardDetails.CCPBancoId,
          CCPMarca: data.creditCardDetails.CCPMarca,
          CCPUltimos4Digitos: data.creditCardDetails.CCPUltimos4Digitos,
          usuario,
        },
      });
    } else if (data.MCPTipoPago === TipoPago.TRANSFER && data.transferDetails) {
      await tx.transferPaymentCXP.create({
        data: {
          TPMovCXPId: movimiento.MCPId,
          TPOrganizationId: organizationId,
          TPBancoId: data.transferDetails.TPBancoId,
          TPTipoCuenta: data.transferDetails.TPTipoCuenta,
          TPNumeroCuenta: data.transferDetails.TPNumeroCuenta,
          usuario,
        },
      });
    } else if (data.MCPTipoPago === TipoPago.CHECK && data.checkDetails) {
      await tx.checkPaymentCXP.create({
        data: {
          CHPMovCXPId: movimiento.MCPId,
          CHPOrganizationId: organizationId,
          CHPBancoId: data.checkDetails.CHPBancoId,
          CHPNumeroCheque: data.checkDetails.CHPNumeroCheque,
          CHPFechaCheque: data.checkDetails.CHPFechaCheque,
          usuario,
        },
      });
    }

    const nuevoSaldo = calculateNewBalance(
      inv.PIGSaldo,
      data.MCPValor,
      "reduce",
    );

    return tx.payableInvoiceG.update({
      where: { PIGId: inv.PIGId },
      data: {
        PIGSaldo: nuevoSaldo,
        ...(nuevoSaldo <= 0 && {
          PIGEstado: EstadoPayableInvoice.PAID,
          PIGFechaPago: new Date(),
        }),
      },
      include: headerInclude,
    });
  });

  return mapPayableInvoiceGToApi(payableInvoice);
};

/**
 * Registers a credit note — a financial balance reduction only, with no
 * inventory return. Subtracts from the balance but deliberately does NOT flip to
 * PAID: a credit note is the supplier reducing what they billed, not the invoice
 * being settled.
 */
export const registerPayableCreditNote = async (
  orgSecuencia: number,
  data: RegisterPayableCreditNoteDto,
  organizationId: string,
  usuario: string,
) => {
  const payableInvoice = await prisma.$transaction(async (tx) => {
    const inv = await cargarPayableInvoiceParaMovimiento(
      tx,
      orgSecuencia,
      organizationId,
      data.MCPFecha,
      "Credit notes",
    );

    await tx.movCXP.create({
      data: {
        MCPOrganizationId: organizationId,
        MCPPayableInvoiceId: inv.PIGId,
        MCPMovementType: MovCXPType.CREDIT_NOTE,
        MCPNro: inv.PIGNro,
        MCPNroDocumento: data.MCPNroDocumento,
        MCPDescripcion: data.MCPDescripcion,
        MCPValor: data.MCPValor,
        MCPTipoPago: TipoPago.CREDITO,
        MCPFecha: data.MCPFecha,
        MCPSecuencia: await obtenerSiguienteNumeroMovCXP(
          tx,
          organizationId,
          inv.PIGId,
        ),
        usuario,
      },
    });

    return tx.payableInvoiceG.update({
      where: { PIGId: inv.PIGId },
      data: {
        PIGSaldo: calculateNewBalance(inv.PIGSaldo, data.MCPValor, "reduce"),
      },
      include: headerInclude,
    });
  });

  return mapPayableInvoiceGToApi(payableInvoice);
};

/** Registers a debit note. Increases the balance — the opposite sign. */
export const registerPayableDebitNote = async (
  orgSecuencia: number,
  data: RegisterPayableDebitNoteDto,
  organizationId: string,
  usuario: string,
) => {
  const payableInvoice = await prisma.$transaction(async (tx) => {
    const inv = await cargarPayableInvoiceParaMovimiento(
      tx,
      orgSecuencia,
      organizationId,
      data.MCPFecha,
      "Debit notes",
    );

    await tx.movCXP.create({
      data: {
        MCPOrganizationId: organizationId,
        MCPPayableInvoiceId: inv.PIGId,
        MCPMovementType: MovCXPType.DEBIT_NOTE,
        MCPNro: inv.PIGNro,
        MCPNroDocumento: data.MCPNroDocumento,
        MCPDescripcion: data.MCPDescripcion,
        MCPValor: data.MCPValor,
        MCPTipoPago: TipoPago.CREDITO,
        MCPFecha: data.MCPFecha,
        MCPSecuencia: await obtenerSiguienteNumeroMovCXP(
          tx,
          organizationId,
          inv.PIGId,
        ),
        usuario,
      },
    });

    return tx.payableInvoiceG.update({
      where: { PIGId: inv.PIGId },
      data: {
        PIGSaldo: calculateNewBalance(inv.PIGSaldo, data.MCPValor, "increase"),
      },
      include: headerInclude,
    });
  });

  return mapPayableInvoiceGToApi(payableInvoice);
};

/** Lists all CXP movements (payments / notes) of a payable invoice. */
export const listPayableInvoiceMovements = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const inv = await prisma.payableInvoiceG.findUnique({
    where: {
      PIGOrganizationId_PIGOrgSecuencia: {
        PIGOrganizationId: organizationId,
        PIGOrgSecuencia: orgSecuencia,
      },
    },
    select: { PIGId: true },
  });
  if (!inv) {
    throw new EntityNotFoundError("Payable invoice not found");
  }

  const movimientos = await prisma.movCXP.findMany({
    where: {
      MCPOrganizationId: organizationId,
      MCPPayableInvoiceId: inv.PIGId,
    },
    include: movimientoInclude,
    orderBy: { creadoOModificado: "desc" },
  });

  return mapMovCXPListToApi(movimientos);
};

// ===== ANULACIÓN =====

/**
 * Voids a payable invoice. SECONDARY invoices only.
 *
 * Voiding reverses the PAYABLE, not the COSTING, and for a MAIN invoice the two
 * cannot be separated after the fact. Registering one rewrites
 * Movkar.MVCostoUltimo to the invoiced price (Branch B) or writes a CostVariance
 * (Branch C) — and Branch A, where the price matched and nothing was written,
 * leaves the entry carrying that same invoiced price. So once an invoice is
 * registered there is no stored fact that distinguishes "we re-costed this" from
 * "it already agreed", and a void cannot know what to put back. Unwinding Branch
 * B would additionally mean re-replaying a period that may since have closed.
 *
 * A MAIN invoice billed in error is therefore corrected with a credit note,
 * which adjusts the balance and leaves the inventory valuation — which reflects
 * goods that really did arrive — alone.
 */
export const voidPayableInvoice = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const payableInvoice = await prisma.$transaction(async (tx) => {
    const inv = await tx.payableInvoiceG.findUnique({
      where: {
        PIGOrganizationId_PIGOrgSecuencia: {
          PIGOrganizationId: organizationId,
          PIGOrgSecuencia: orgSecuencia,
        },
      },
      include: {
        movCXP: { select: { MCPId: true } },
        packageLists: { select: { PLGId: true } },
      },
    });
    if (!inv) {
      throw new EntityNotFoundError("Payable invoice not found");
    }
    if (inv.PIGEstado === EstadoPayableInvoice.VOIDED) {
      throw new EntityValidationError("This payable invoice is already voided");
    }
    if (inv.packageLists.length > 0) {
      throw new EntityValidationError(
        "Invoices that cover package lists cannot be voided, because doing so would not restore the inventory cost they set. Register a credit note instead.",
      );
    }
    if (inv.movCXP.length > 0) {
      throw new EntityValidationError(
        "This payable invoice has payments or notes registered against it and cannot be voided. Register a credit note instead.",
      );
    }

    return tx.payableInvoiceG.update({
      where: { PIGId: inv.PIGId },
      data: { PIGEstado: EstadoPayableInvoice.VOIDED },
      include: headerInclude,
    });
  });

  return mapPayableInvoiceGToApi(payableInvoice);
};
