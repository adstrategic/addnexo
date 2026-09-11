import type { MovCXPType } from "@repo/db";

import type { DecimalLike } from "../../lib/mappers.js";

import { toApiNumber } from "../../lib/mappers.js";

/** Money and box counts are reported to two decimals throughout the feature. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Boxes still expected on the purchase order. Matches the PO detail receipt
 * rollup (ordered − arrived via PLUPurchaseOrderUId), then clamps at zero so
 * over-receiving never reports a negative "left to arrive".
 *
 * The clamp is applied to the total, not per line: a line received 2 over and a
 * line 5 short report 3 left to arrive, not 5.
 */
export const computeBoxesLeftToArrive = (
  lines: { POUCantidad: DecimalLike; POUId: number }[],
  packageLists: {
    packageListU?:
      | null
      | { PLUCantidad: DecimalLike; PLUPurchaseOrderUId: null | number }[];
  }[],
): number => {
  const lineIds = new Set(lines.map((line) => line.POUId));

  let ordered = 0;
  for (const line of lines) ordered += toApiNumber(line.POUCantidad);

  let arrived = 0;
  for (const packageList of packageLists) {
    for (const item of packageList.packageListU ?? []) {
      if (
        item.PLUPurchaseOrderUId == null ||
        !lineIds.has(item.PLUPurchaseOrderUId)
      ) {
        continue;
      }
      arrived += toApiNumber(item.PLUCantidad);
    }
  }

  return Math.max(0, round2(ordered - arrived));
};

export interface PayableNoteMovement {
  MCPMovementType: MovCXPType;
  MCPPayableInvoiceId: number;
  MCPValor: DecimalLike;
}

export interface PayableNoteTotals {
  credit: number;
  debit: number;
}

/**
 * Credit and debit notes registered against a set of payable invoices, summed
 * per invoice.
 *
 * Payments are deliberately excluded: they move the balance, not the cost of
 * the goods, so they have no place in a liquidation. Callers usually filter to
 * the two note types in the query as well; the check here keeps the function
 * honest for anyone passing an unfiltered ledger.
 */
export const sumNotesByInvoice = (
  movements: PayableNoteMovement[],
): Map<number, PayableNoteTotals> => {
  const byInvoice = new Map<number, PayableNoteTotals>();

  for (const movement of movements) {
    if (
      movement.MCPMovementType !== "CREDIT_NOTE" &&
      movement.MCPMovementType !== "DEBIT_NOTE"
    ) {
      continue;
    }

    const totals = byInvoice.get(movement.MCPPayableInvoiceId) ?? {
      credit: 0,
      debit: 0,
    };

    if (movement.MCPMovementType === "CREDIT_NOTE") {
      totals.credit += toApiNumber(movement.MCPValor);
    } else {
      totals.debit += toApiNumber(movement.MCPValor);
    }

    byInvoice.set(movement.MCPPayableInvoiceId, totals);
  }

  return byInvoice;
};

export interface UninvoicedReceptionLine {
  PLUCantidad: DecimalLike;
  PLUMovkarId: null | number;
  PLUPurchaseOrderUId: null | number;
}

/**
 * What the receptions still awaiting a supplier invoice cost, valued at the
 * price the goods actually entered inventory at.
 *
 * Goods enter at the PO's negotiated unit price the moment they arrive, so a
 * lot has a real cost long before the payable invoice shows up — the invoice
 * only confirms or corrects it. The costed entry movement
 * (`Movkar.MVCostoUltimo`, reached through `PackageListU.PLUMovkarId`) is the
 * authoritative source because it also carries any later manual cost fix; the
 * PO price is the fallback for a line whose movement cannot be resolved, and a
 * line with neither contributes nothing rather than pretending it was free.
 */
export const computeUninvoicedReceptionCost = (
  lines: UninvoicedReceptionLine[],
  entryCostByMovkarId: Map<number, number>,
  orderedPriceByItemId: Map<number, number>,
): number => {
  let total = 0;

  for (const line of lines) {
    const entryCost =
      line.PLUMovkarId != null
        ? entryCostByMovkarId.get(line.PLUMovkarId)
        : undefined;
    const orderedPrice =
      line.PLUPurchaseOrderUId != null
        ? orderedPriceByItemId.get(line.PLUPurchaseOrderUId)
        : undefined;
    const unitCost = entryCost ?? orderedPrice;
    if (unitCost == null) continue;

    total += toApiNumber(line.PLUCantidad) * unitCost;
  }

  return round2(total);
};
