import type { ServerPayableInvoice } from "../types/server-types";

/**
 * The purchase orders an invoice covers, as a display string.
 *
 * A SECONDARY invoice links one order directly; a MAIN (package-list) invoice
 * can cover several through the join table.
 */
export function coveredPurchaseOrders(invoice: ServerPayableInvoice): string {
  const fromLinks = (invoice.purchaseOrders ?? [])
    .map((link) => link.purchaseOrderG?.POGNro)
    .filter((nro): nro is number => nro != null);

  if (fromLinks.length > 0) {
    return fromLinks.map((nro) => `#${String(nro)}`).join(", ");
  }
  return invoice.purchaseOrderG
    ? `#${String(invoice.purchaseOrderG.POGNro)}`
    : "—";
}
