import {
  EstadoFactura,
  EstadoPayableInvoice,
  MovCXPType,
  type Prisma,
  prisma,
  TipoPropositoMovkar,
  TipoPurchaseOrder,
} from "@repo/db";

import {
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import { toIsoDateOnly } from "../../lib/civil-date.js";
import { toApiNumber } from "../../lib/mappers.js";
import { getPayableInvoicesByPurchaseOrder } from "../payable-invoice/payable-invoice.service.js";
import {
  computeBoxesLeftToArrive,
  computeUninvoicedReceptionCost,
  type PayableNoteTotals,
  round2,
  sumNotesByInvoice,
} from "./liquidation.utils.js";

// ===== TIPOS =====

export interface LiquidationLine {
  amount: number;
  label: string;
}

export interface LiquidationSalesRow {
  amount: number;
  invoiceNumber: string;
}

export interface LiquidationData {
  /** Earliest package-list reception (`YYYY-MM-DD`); null when none. */
  arrivalDate: string | null;
  /** Physical boxes still in stock for the lot; 0 means fully liquidated. */
  boxesLeft: number;
  /**
   * Boxes still expected on the PO: max(0, Σ ordered − Σ arrived). Over-receive
   * clamps to 0 rather than going negative.
   */
  boxesLeftToArrive: number;
  expenses: LiquidationLine[];
  expensesSubtotal: number;
  /** Total sales - total expenses. */
  grandTotal: number;
  /**
   * True when some of `inventorySubtotal` is the price the goods entered
   * inventory at rather than an invoiced amount, because at least one
   * reception has no supplier invoice yet. The figure is a valid estimate;
   * registering the payable invoices is what makes it final.
   */
  inventoryCostIsEstimated: boolean;
  inventorySubtotal: number;
  /** Free-text liquidation notes stored on the purchase order; null when none. */
  notes: null | string;
  purchaseOrderNumber: number;
  purchaseOrderSecuencia: number;
  sales: LiquidationSalesRow[];
  supplierName: string;
  /** Boxes ordered on the purchase order (sum of the ordered quantities). */
  totalBoxes: number;
  /** inventorySubtotal + expensesSubtotal. */
  totalExpenses: number;
  totalSales: number;
}

// ===== CARGA DE LA ORDEN =====

/**
 * Only the purchase-order fields a liquidation actually reads. The feature's
 * own `getPurchaseOrderBySecuencia` include also pulls the child orders with
 * their items, the supplier joined through city/state/country and every package
 * list with its payable invoice — none of which is used here.
 */
const liquidationOrderSelect = {
  mproved: { select: { MPDescripcion: true } },
  packageLists: {
    select: {
      packageListU: {
        select: {
          PLUCantidad: true,
          // The entry movement carries the cost the goods came in at, which is
          // what values a reception that has no supplier invoice yet.
          PLUMovkarId: true,
          PLUPurchaseOrderUId: true,
        },
      },
      PLGFechaRecepcion: true,
      PLGPayableInvoiceId: true,
    },
    // arrivalDate is the first reception, so the ordering is load-bearing.
    orderBy: { PLGFechaRecepcion: "asc" as const },
  },
  POGId: true,
  POGLiquidationNotes: true,
  POGNro: true,
  POGOrgSecuencia: true,
  POGTipo: true,
  purchaseOrderU: {
    select: { POUCantidad: true, POUId: true, POUValorUnitario: true },
  },
} satisfies Prisma.PurchaseOrderGSelect;

/**
 * Loads the purchase order a liquidation is built from and enforces the one
 * rule shared by every entry point: only MAIN orders own a lot.
 */
const loadLiquidationOrder = async (
  secuencia: number,
  organizationId: string,
) => {
  const purchaseOrder = await prisma.purchaseOrderG.findUnique({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: secuencia,
      },
    },
    select: liquidationOrderSelect,
  });

  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }

  if (purchaseOrder.POGTipo !== TipoPurchaseOrder.MAIN) {
    throw new EntityValidationError(
      "Only main purchase orders can be liquidated",
    );
  }

  return purchaseOrder;
};

// ===== CONSULTAS AUXILIARES =====

/**
 * Physical boxes still in stock for a lot, summed across every product /
 * warehouse / document line that carries it.
 *
 * kardex_lote is partitioned by period (mes/ano); at each month close the
 * balance is carried forward into a fresh row for the next period, but only
 * for lines that still hold stock — a line that sells through drops to zero and
 * stops being carried. So the current remaining for each distinct line is its
 * latest-period row, and sold-through lines simply contribute nothing.
 */
const getBoxesLeftForLote = async (
  lote: string,
  organizationId: string,
): Promise<number> => {
  const rows = await prisma.kardexLote.findMany({
    where: { KLLote: lote, KLOrganizationId: organizationId },
    select: {
      KAlmacenId: true,
      KLAno: true,
      KLCiudadId: true,
      KLExistenciaFin: true,
      KLInvcaruniId: true,
      KLMes: true,
      KLNroDocumento: true,
    },
  });

  // Keep only the latest-period row for each distinct lot line.
  const latestByLine = new Map<
    string,
    { existencia: number; periodo: number }
  >();
  for (const row of rows) {
    const key = `${row.KLInvcaruniId}|${row.KLCiudadId}|${row.KAlmacenId}|${row.KLNroDocumento}`;
    const periodo = row.KLAno * 12 + row.KLMes;
    const current = latestByLine.get(key);
    if (!current || periodo > current.periodo) {
      latestByLine.set(key, {
        existencia: toApiNumber(row.KLExistenciaFin),
        periodo,
      });
    }
  }

  let total = 0;
  for (const line of latestByLine.values()) total += line.existencia;
  return round2(total);
};

/**
 * Credit and debit notes registered against a set of payable invoices, summed
 * per invoice. Payments are deliberately excluded: they move the balance, not
 * the cost of the goods.
 */
const loadPayableNotesByInvoice = async (
  payableInvoiceIds: number[],
  organizationId: string,
): Promise<Map<number, PayableNoteTotals>> => {
  if (payableInvoiceIds.length === 0) {
    return new Map<number, PayableNoteTotals>();
  }

  const movements = await prisma.movCXP.findMany({
    where: {
      MCPMovementType: { in: [MovCXPType.CREDIT_NOTE, MovCXPType.DEBIT_NOTE] },
      MCPOrganizationId: organizationId,
      MCPPayableInvoiceId: { in: payableInvoiceIds },
    },
    select: {
      MCPMovementType: true,
      MCPPayableInvoiceId: true,
      MCPValor: true,
    },
  });

  return sumNotesByInvoice(movements);
};

/**
 * The cost each reception entry movement currently carries
 * (`Movkar.MVCostoUltimo`), keyed by movement id.
 *
 * Read in one batched query rather than through an include, because
 * `PackageListU.PLUMovkarId` is a plain column and not a relation.
 */
const loadEntryCostsByMovement = async (
  movementIds: number[],
  organizationId: string,
): Promise<Map<number, number>> => {
  if (movementIds.length === 0) return new Map<number, number>();

  const movements = await prisma.movkar.findMany({
    where: { MVId: { in: movementIds }, MVOrganizationId: organizationId },
    select: { MVCostoUltimo: true, MVId: true },
  });

  return new Map(
    movements.map((movement) => [
      movement.MVId,
      toApiNumber(movement.MVCostoUltimo),
    ]),
  );
};

/** Invoices booked against the SECONDARY orders hanging off a MAIN order. */
const loadSecondaryExpenseInvoices = async (
  purchaseOrderId: number,
  organizationId: string,
) => {
  const secondaryOrders = await prisma.purchaseOrderG.findMany({
    where: {
      POGOrganizationId: organizationId,
      POGParentPurchaseOrderId: purchaseOrderId,
    },
    select: { POGId: true },
  });

  if (secondaryOrders.length === 0) return [];

  return prisma.payableInvoiceG.findMany({
    where: {
      PIGEstado: { not: EstadoPayableInvoice.VOIDED },
      PIGOrganizationId: organizationId,
      PIGPurchaseOrderGId: {
        in: secondaryOrders.map((order) => order.POGId),
      },
    },
    include: {
      payableInvoiceU: { orderBy: { PIUNro: "asc" } },
    },
    orderBy: { PIGNro: "asc" },
  });
};

// ===== LIQUIDACION =====

/**
 * Builds the liquidation of a MAIN purchase order: what the lot cost (its own
 * payable invoices plus the services invoiced through its SECONDARY orders),
 * what it sold for (every sales invoice carrying the lot), and the balance.
 *
 * Read-only — nothing is persisted and no state changes. Prisma Decimals are
 * coerced with toApiNumber as they are consumed, so the feature needs no mapper.
 */
export const getLiquidationBySecuencia = async (
  secuencia: number,
  organizationId: string,
): Promise<LiquidationData> => {
  const purchaseOrder = await loadLiquidationOrder(secuencia, organizationId);
  const lote = String(purchaseOrder.POGNro);

  // 1. Header: arrival date (first reception) and ordered boxes.
  const firstReception = purchaseOrder.packageLists[0]?.PLGFechaRecepcion;
  const arrivalDate =
    firstReception != null ? toIsoDateOnly(firstReception) : null;
  const totalBoxes = purchaseOrder.purchaseOrderU.reduce(
    (sum, item) => sum + toApiNumber(item.POUCantidad),
    0,
  );
  const boxesLeftToArrive = computeBoxesLeftToArrive(
    purchaseOrder.purchaseOrderU,
    purchaseOrder.packageLists,
  );

  // The remaining reads are independent of each other.
  const [boxesLeft, inventoryInvoicesRaw, secondaryInvoices, lossMovements, salesItems] =
    await Promise.all([
      getBoxesLeftForLote(lote, organizationId),
      // Resolves the invoices linked to this order through the link table.
      getPayableInvoicesByPurchaseOrder(secuencia, organizationId),
      loadSecondaryExpenseInvoices(purchaseOrder.POGId, organizationId),
      // Quality-loss outputs registered against this lot.
      prisma.movkar.findMany({
        where: {
          MVLote: lote,
          MVOrganizationId: organizationId,
          tmovkar: { TProposito: TipoPropositoMovkar.PERDIDA_CALIDAD },
        },
        include: {
          invcaruni: {
            select: {
              CKDescripcion: true,
              unidadDeMedida: { select: { UMDescripcion: true } },
            },
          },
        },
        orderBy: [{ MVFecha: "asc" }, { MVSecuencial: "asc" }],
      }),
      // Sales: every sales-invoice item carrying this lot. The lot is the
      // purchase order number (set on reception in package-list.service.ts);
      // the lot document number only distinguishes package lists within the
      // same order, so it is not part of the filter.
      // Credit-note returns are stored as negative Facturau rows on the same
      // invoice, so summing FUVrNeto per invoice already nets refunds out.
      prisma.facturau.findMany({
        where: {
          facturag: { FGEstado: { not: EstadoFactura.ANULATED } },
          FULote: lote,
          FUOrganizationId: organizationId,
        },
        select: {
          facturag: { select: { FGNro: true } },
          FUVrNeto: true,
        },
      }),
    ]);

  const inventoryInvoices = inventoryInvoicesRaw.filter(
    (invoice) => invoice.PIGEstado !== EstadoPayableInvoice.VOIDED,
  );

  // Receptions no live invoice covers yet. A package list pointing at a voided
  // invoice counts as uncovered too: that invoice is excluded from the totals
  // above, so its goods would otherwise drop out of the liquidation entirely.
  const liveInvoiceIds = new Set(
    inventoryInvoices.map((invoice) => invoice.PIGId),
  );
  const uninvoicedPackageLists = purchaseOrder.packageLists.filter(
    (packageList) =>
      packageList.PLGPayableInvoiceId == null ||
      !liveInvoiceIds.has(packageList.PLGPayableInvoiceId),
  );
  const uninvoicedLines = uninvoicedPackageLists.flatMap(
    (packageList) => packageList.packageListU,
  );

  const [notesByInvoice, entryCostByMovement] = await Promise.all([
    // Notes for both invoice sets in a single ledger read.
    loadPayableNotesByInvoice(
      [...inventoryInvoices, ...secondaryInvoices].map(
        (invoice) => invoice.PIGId,
      ),
      organizationId,
    ),
    loadEntryCostsByMovement(
      uninvoicedLines
        .map((line) => line.PLUMovkarId)
        .filter((movkarId) => movkarId != null),
      organizationId,
    ),
  ]);

  // 2. Inventory subtotal: the invoices that costed this purchase order,
  //    adjusted by their credit/debit notes.
  const invoicedInventory = round2(
    inventoryInvoices.reduce((sum, invoice) => {
      const notes = notesByInvoice.get(invoice.PIGId);
      return (
        sum +
        toApiNumber(invoice.PIGValorTotalNeto) -
        (notes?.credit ?? 0) +
        (notes?.debit ?? 0)
      );
    }, 0),
  );

  // 2b. Receptions still waiting on their supplier invoice are valued at the
  //     price the goods entered inventory at. Goods are costed on arrival (at
  //     the PO's negotiated price) and the invoice only confirms or corrects
  //     that price, so leaving them out would report a lot that is physically
  //     in the warehouse as having cost nothing.
  const estimatedInventory = computeUninvoicedReceptionCost(
    uninvoicedLines,
    entryCostByMovement,
    new Map(
      purchaseOrder.purchaseOrderU.map((item) => [
        item.POUId,
        toApiNumber(item.POUValorUnitario),
      ]),
    ),
  );

  const inventorySubtotal = round2(invoicedInventory + estimatedInventory);
  const inventoryCostIsEstimated = uninvoicedPackageLists.length > 0;

  // 3. Expenses: every line of every invoice registered on the SECONDARY
  //    purchase orders that hang off this one (freight, broker, warehouse...).
  const expenses: LiquidationLine[] = [];

  for (const invoice of secondaryInvoices) {
    for (const line of invoice.payableInvoiceU) {
      expenses.push({
        amount: round2(toApiNumber(line.PIUVrNeto)),
        label: line.PIUDescripcion,
      });
    }

    // Notes are registered against the invoice as a whole, so they get their
    // own signed rows instead of being folded into a line.
    const notes = notesByInvoice.get(invoice.PIGId);
    if (notes?.credit) {
      expenses.push({
        amount: round2(-notes.credit),
        label: `Credit note - invoice ${String(invoice.PIGNro)}`,
      });
    }
    if (notes?.debit) {
      expenses.push({
        amount: round2(notes.debit),
        label: `Debit note - invoice ${String(invoice.PIGNro)}`,
      });
    }
  }

  // 3b. Each loss movement is a cost against the lot (goods that can no longer
  //     be sold), so it joins the expenses list as its own row (avg cost ×
  //     quantity), matching how the secondary-PO items are listed.
  for (const mov of lossMovements) {
    const cantidad = toApiNumber(mov.MVCantidad);
    const unidad = mov.invcaruni.unidadDeMedida.UMDescripcion.trim();
    expenses.push({
      amount: round2(toApiNumber(mov.MVCostoSalida) * cantidad),
      label: `Quality loss - ${mov.invcaruni.CKDescripcion} (${cantidad}${
        unidad ? ` ${unidad}` : ""
      })`,
    });
  }

  const expensesSubtotal = round2(
    expenses.reduce((sum, line) => sum + line.amount, 0),
  );

  // 4. Sales, grouped by invoice number.
  const salesByInvoice = new Map<number, number>();
  for (const item of salesItems) {
    const invoiceNumber = item.facturag.FGNro;
    salesByInvoice.set(
      invoiceNumber,
      (salesByInvoice.get(invoiceNumber) ?? 0) + toApiNumber(item.FUVrNeto),
    );
  }

  const sales: LiquidationSalesRow[] = [...salesByInvoice.entries()]
    .sort(([a], [b]) => a - b)
    .map(([invoiceNumber, amount]) => ({
      amount: round2(amount),
      invoiceNumber: String(invoiceNumber),
    }));

  const totalSales = round2(sales.reduce((sum, row) => sum + row.amount, 0));
  const totalExpenses = round2(inventorySubtotal + expensesSubtotal);

  return {
    arrivalDate,
    boxesLeft,
    boxesLeftToArrive,
    expenses,
    expensesSubtotal,
    grandTotal: round2(totalSales - totalExpenses),
    inventoryCostIsEstimated,
    inventorySubtotal,
    notes: purchaseOrder.POGLiquidationNotes,
    purchaseOrderNumber: purchaseOrder.POGNro,
    purchaseOrderSecuencia: purchaseOrder.POGOrgSecuencia,
    sales,
    supplierName: purchaseOrder.mproved.MPDescripcion,
    totalBoxes,
    totalExpenses,
    totalSales,
  };
};

/**
 * Persists the free-text liquidation notes on the MAIN purchase order and
 * returns the refreshed liquidation.
 *
 * Allowed only once the lot is fully liquidated (no boxes left), mirroring the
 * condition under which the note editor is offered.
 */
export const updateLiquidationNotes = async (
  secuencia: number,
  notes: string,
  organizationId: string,
  usuario: string,
): Promise<LiquidationData> => {
  // Computing the liquidation first covers the MAIN guard and yields boxesLeft,
  // so checking the note rule costs no extra queries.
  const liquidation = await getLiquidationBySecuencia(secuencia, organizationId);

  if (liquidation.boxesLeft > 0) {
    throw new EntityValidationError(
      "Liquidation notes can only be edited once the lot is fully liquidated",
    );
  }

  // An empty note clears the column rather than storing "".
  const value = notes.trim() === "" ? null : notes;

  await prisma.purchaseOrderG.update({
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: secuencia,
      },
    },
    data: {
      creadoOModificado: new Date(),
      POGLiquidationNotes: value,
      usuario,
    },
  });

  // Nothing else in the liquidation depends on the note.
  return { ...liquidation, notes: value };
};
