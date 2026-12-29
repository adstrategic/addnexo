import {
  EstadoPurchaseOrder,
  prisma,
  type Prisma,
  TipoPropositoMovkar,
  TipoPurchaseOrder,
} from "@repo/db";

import type { RegisterPackageListDto } from "./package-list.validator.js";

import {
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import { getOrganizationTimezone } from "../../lib/organization-clock.js";
import { withUniqueRetry } from "../../lib/unique-retry.js";
import { getDefaultWarehouse } from "../../lib/warehouse.js";
import {
  crearMovimientoConTx,
  validarMesCerrado,
} from "../movkar/movkar.service.js";
import { type Period } from "../period/period.service.js";
import { assertReceptionDateAllowed } from "./package-list.dates.js";
import {
  mapPackageListGListToApi,
  mapPackageListGToApi,
} from "./package-list.mapper.js";

const headerInclude = {
  purchaseOrderG: { include: { mproved: true } },
  payableInvoice: {
    select: { PIGId: true, PIGNro: true, PIGOrgSecuencia: true },
  },
  packageListU: {
    include: { invcaruni: { include: { unidadDeMedida: true } } },
    orderBy: { PLUNro: "asc" as const },
  },
} satisfies Prisma.PackageListGInclude;

// ===== HELPERS =====

/**
 * Resolves the inbound (entry) movement type configured for purchase orders.
 *
 * Receptions use it to create entries costed at the purchase order's negotiated
 * unit price; the payable invoice later confirms that price or corrects it. The
 * row is created through the Movement Types module by selecting the
 * PURCHASE_ORDER purpose — one per organization, enforced by the
 * (TOrganizationId, TProposito) unique constraint.
 */
export const getPurchaseMovementType = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
) => {
  const tipoMovimiento = await tx.tmovkar.findFirst({
    where: {
      TOrganizationId: organizationId,
      TProposito: TipoPropositoMovkar.PURCHASE_ORDER,
    },
  });

  if (!tipoMovimiento) {
    throw new EntityValidationError(
      "No inbound movement type configured for purchase orders was found. Create a movement type with purpose PURCHASE_ORDER (entry type).",
    );
  }

  // A reception adds stock, so the type has to be an entry. Configuring it as an
  // exit would make crearMovimientoConTx try to DISCHARGE lots that do not exist
  // yet; catching it here gives an actionable message instead.
  if (tipoMovimiento.TTipo !== 1) {
    throw new EntityValidationError(
      "The movement type configured for purchase orders must be an entry type (TTipo = 1).",
    );
  }

  return tipoMovimiento;
};

// ===== LISTADO Y CONSULTA =====

export const getPackageListBySecuencia = async (
  orgSecuencia: number,
  organizationId: string,
) => {
  const packageList = await prisma.packageListG.findUnique({
    where: {
      PLGOrganizationId_PLGOrgSecuencia: {
        PLGOrganizationId: organizationId,
        PLGOrgSecuencia: orgSecuencia,
      },
    },
    include: headerInclude,
  });
  if (!packageList) {
    throw new EntityNotFoundError("Package list not found");
  }
  return mapPackageListGToApi(packageList);
};

export const listPackageListsByPurchaseOrder = async (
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
  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }

  const packageLists = await prisma.packageListG.findMany({
    where: {
      PLGOrganizationId: organizationId,
      PLGPurchaseOrderGId: purchaseOrder.POGId,
    },
    include: headerInclude,
    orderBy: { PLGFechaRecepcion: "asc" },
  });

  return mapPackageListGListToApi(packageLists);
};

// ===== REGISTRO =====

/**
 * Registers a package list (physical reception) for an issued MAIN purchase
 * order.
 *
 * Each line creates a kardex entry costed at the purchase order's negotiated
 * unit price (POUValorUnitario), with lot = PO number and document = package
 * list number, so the weighted average is correct from the moment stock arrives
 * rather than from whenever the supplier's invoice turns up.
 *
 * A purchase order can have many package lists (partial shipments); each is
 * later covered by exactly one payable invoice, which confirms that price or
 * corrects it. Header, lines and all kardex movements are one transaction.
 */
export const registerPackageList = async (
  purchaseOrderSecuencia: number,
  data: RegisterPackageListDto,
  organizationId: string,
  usuario: string,
  period: Period,
) => {
  const packageList = await withUniqueRetry(() =>
    prisma.$transaction(async (tx) => {
      // 1. Load the purchase order (must be an ISSUED MAIN order).
      const purchaseOrder = await tx.purchaseOrderG.findUnique({
        where: {
          POGOrganizationId_POGOrgSecuencia: {
            POGOrganizationId: organizationId,
            POGOrgSecuencia: purchaseOrderSecuencia,
          },
        },
        include: {
          purchaseOrderU: {
            include: { invcaruni: { select: { CKDescripcion: true } } },
          },
        },
      });
      if (!purchaseOrder) {
        throw new EntityNotFoundError("Purchase order not found");
      }
      if (purchaseOrder.POGTipo !== TipoPurchaseOrder.MAIN) {
        throw new EntityValidationError(
          "Package lists can only be registered for main purchase orders",
        );
      }
      if (purchaseOrder.POGEstado !== EstadoPurchaseOrder.ISSUED) {
        throw new EntityValidationError(
          "Package lists can only be registered for issued purchase orders",
        );
      }
      const ciudadId = purchaseOrder.POGCiudadId;
      if (ciudadId == null) {
        throw new EntityValidationError(
          "The purchase order has no origin city; cannot register inventory entry. Set a city on the purchase order or supplier.",
        );
      }

      // 2. The reception date must fall in
      //      max(PO issue date, first day of period) .. min(today, last day),
      //    and the period has to still be open.
      //
      //    crearMovimientoConTx checks the closed month too, but only at step 7
      //    — after the header write. Checking here means a closed period fails
      //    on its own message instead of surfacing from deep inside the kardex.
      //
      //    The entries land in the ACTIVE period regardless of MVFecha, which is
      //    why the period frames the window at all: a reception dated outside it
      //    would file a June movement under July and sort at an extreme of the
      //    replay. Reject rather than clamp: PLGFechaRecepcion is transcribed
      //    from a physical document, and silently rewriting it would make the
      //    kardex disagree with the paper. (Contrast CostVariance.CVFecha, which
      //    IS clamped — an internal replay key with no business meaning.)
      await validarMesCerrado(organizationId, period.mes, period.ano);
      assertReceptionDateAllowed({
        fechaRecepcion: data.PLGFechaRecepcion,
        period,
        poFechaCreado: purchaseOrder.POGFechaCreado,
        poFechaEmision: purchaseOrder.POGFechaEmision,
        timeZone: await getOrganizationTimezone(organizationId, tx),
      });

      // 3. Validate every line maps to a product line of this purchase order.
      //    Deliberately NOT validated: over-receiving vs POUCantidad (the
      //    package list records what physically arrived), and receiving the same
      //    PO line across several package lists (partial shipments).
      const itemsById = new Map(
        purchaseOrder.purchaseOrderU.map((item) => [item.POUId, item]),
      );
      const lineas = data.lineas.map((line) => {
        const item = itemsById.get(line.POUId);
        if (!item) {
          throw new EntityValidationError(
            `Purchase order item ${String(line.POUId)} does not belong to this purchase order`,
          );
        }
        if (item.POUInvcaruniId == null) {
          throw new EntityValidationError(
            `Purchase order line #${String(item.POUNro)} has no product; only product lines can be received`,
          );
        }
        // The reception is COSTED at the negotiated price, so it must exist.
        // Items of an ISSUED order stay editable until its first package list,
        // which is exactly the window in which to fix a missing price.
        const vrUnitario = Number(item.POUValorUnitario ?? 0);
        if (!(vrUnitario > 0)) {
          throw new EntityValidationError(
            `Purchase order item "${item.invcaruni?.CKDescripcion ?? `#${String(item.POUNro)}`}" has no unit price; set the price on the purchase order before receiving`,
          );
        }
        return { line, item, invcaruniId: item.POUInvcaruniId, vrUnitario };
      });

      // 4. The sequence is an org-wide autoincrement (internal ordering); the
      //    NUMBER is supplied by the user because it matches the physical
      //    document. Case-insensitive, since "pl-01" and "PL-01" are the same
      //    piece of paper — and two receptions sharing a number would collide
      //    into one kardex lot.
      const ultimo = await tx.packageListG.findFirst({
        where: { PLGOrganizationId: organizationId },
        orderBy: { PLGOrgSecuencia: "desc" },
        select: { PLGOrgSecuencia: true },
      });
      const existente = await tx.packageListG.findFirst({
        where: {
          PLGOrganizationId: organizationId,
          PLGNro: { equals: data.PLGNro, mode: "insensitive" },
        },
        select: { PLGId: true },
      });
      if (existente) {
        throw new EntityValidationError(
          `Package list number ${data.PLGNro} already exists`,
        );
      }

      // 5. Movement type + warehouse for the costed entries.
      const tipoMovimientoCompra = await getPurchaseMovementType(
        tx,
        organizationId,
      );
      const almacen = await getDefaultWarehouse(tx, organizationId);

      // 6. Create the package list header.
      const created = await tx.packageListG.create({
        data: {
          PLGOrganizationId: organizationId,
          PLGPurchaseOrderGId: purchaseOrder.POGId,
          PLGNro: data.PLGNro,
          PLGOrgSecuencia: (ultimo?.PLGOrgSecuencia ?? 0) + 1,
          PLGFechaRecepcion: data.PLGFechaRecepcion,
          PLGObservaciones: data.PLGObservaciones ?? null,
          usuario,
        },
      });

      // 7. Create the lines and their costed kardex entries.
      //    Lot = PO number, document = package-list number, so every reception
      //    gets its own KardexLote row. That lot key is how a later-period
      //    invoice asks "how many units of THIS reception are still on hand?"
      const loteRef = String(purchaseOrder.POGNro);

      let nro = 1;
      for (const { line, item, invcaruniId, vrUnitario } of lineas) {
        const movimiento = await crearMovimientoConTx(
          tx,
          {
            MVTipoMovimientoId: tipoMovimientoCompra.TId,
            MVCantidad: line.cantidad,
            MVProveedorId: purchaseOrder.POGProveedorId,
            MVClienteId: null,
            MVLote: loteRef,
            MVLoteNroDocumento: data.PLGNro,
            MVNroDocumento: data.PLGNro,
            MVFecha: data.PLGFechaRecepcion,
            // The negotiated price IS the inventory cost. procesarEntrada reads
            // MVCostoPrecio as the entry cost and recalculates the average.
            MVCostoPrecio: vrUnitario,
            MVDescuento: 0,
            MVImpuesto: 0,
            MVEsCostoTemporalCero: false,
            invcaruniId,
            almacenId: almacen.ALId,
            ciudadId,
            organizationId,
          },
          usuario,
          false,
          period,
        );

        // Entries always produce exactly one movement; only multi-lot exits
        // return an array. getPurchaseMovementType already rejects a non-entry
        // type, so this narrows rather than guards.
        if (Array.isArray(movimiento)) {
          throw new EntityValidationError(
            "The movement type configured for purchase orders must be an entry type (TTipo = 1).",
          );
        }

        await tx.packageListU.create({
          data: {
            PLUOrganizationId: organizationId,
            PLUPackageListGId: created.PLGId,
            PLUPurchaseOrderUId: item.POUId,
            PLUInvcaruniId: invcaruniId,
            PLUNro: nro,
            PLUDescripcion: item.invcaruni?.CKDescripcion ?? "",
            PLUCantidad: line.cantidad,
            PLUMovkarId: movimiento.MVId,
            usuario,
          },
        });
        nro += 1;
      }

      return tx.packageListG.findUniqueOrThrow({
        where: { PLGId: created.PLGId },
        include: headerInclude,
      });
    }),
  );

  return mapPackageListGToApi(packageList);
};
