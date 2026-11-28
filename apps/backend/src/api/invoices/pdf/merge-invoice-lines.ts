import type { InvoicePdfPayload } from "../../../pdf/pdf-contracts.js";

type InvoicePdfItem = InvoicePdfPayload["items"][number];

/**
 * Minimal shape needed from a `Facturau` row (with `invcaruni` and
 * `dispatchAsInvcaruni` included) to build an invoice PDF line.
 */
export interface InvoiceLineSource {
  dispatchAsInvcaruni?: null | { CKDescripcion: string };
  FUCantidad: unknown;
  FUDescuento: unknown;
  FUDispatchAsInvcaruniId?: null | number;
  FUInvcaruniId: number;
  /** Set on the negative rows written by a credit note with return. */
  FUMovCXCId?: null | number;
  FUVrNeto: unknown;
  FUVrUnitario: unknown;
  invcaruni: { CKDescripcion: string };
}

/**
 * Resolves each line's printed description (the "dispatch as" substitute when set,
 * otherwise the real product) and merges lines the client should see as one.
 *
 * Lines merge only when the effective product, unit price and discount all match, so the
 * printed `unitPrice * quantity` reconciles with `amount` and the invoice total is
 * unchanged. Credit-note return rows never merge with the issued lines (or with another
 * note's rows): they keep printing as their own negative lines.
 *
 * Decimal fields are compared as fixed-precision strings, never by object identity,
 * since Prisma returns `Decimal` instances.
 */
export function mergeInvoiceLines(
  lines: readonly InvoiceLineSource[],
): InvoicePdfItem[] {
  const byKey = new Map<string, InvoicePdfItem>();

  for (const line of lines) {
    const effectiveProductId =
      line.FUDispatchAsInvcaruniId ?? line.FUInvcaruniId;
    const unitPrice = Number(line.FUVrUnitario);
    const key = [
      String(effectiveProductId),
      unitPrice.toFixed(2),
      Number(line.FUDescuento).toFixed(2),
      line.FUMovCXCId == null ? "issued" : `note-${String(line.FUMovCXCId)}`,
    ].join("|");

    const existing = byKey.get(key);
    if (existing) {
      existing.quantity += Number(line.FUCantidad);
      existing.amount += Number(line.FUVrNeto);
      continue;
    }

    byKey.set(key, {
      amount: Number(line.FUVrNeto),
      description:
        line.dispatchAsInvcaruni?.CKDescripcion ?? line.invcaruni.CKDescripcion,
      index: 0, // assigned after merging, so numbering has no gaps
      quantity: Number(line.FUCantidad),
      unitPrice,
    });
  }

  return [...byKey.values()].map((item, index) => ({
    ...item,
    index: index + 1,
  }));
}
