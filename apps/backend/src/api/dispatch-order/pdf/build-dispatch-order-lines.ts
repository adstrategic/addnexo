import type { DispatchOrderPdfPayload } from "../../../pdf/pdf-contracts.js";

type DispatchOrderPdfItem = DispatchOrderPdfPayload["items"][number];

/**
 * Minimal shape needed from a `DispatchOrderU` row (with `invcaruni` and
 * `dispatchAsInvcaruni` included) to build a dispatch order PDF line.
 */
export interface DispatchOrderLineSource {
  dispatchAsInvcaruni?: null | { CKDescripcion: string };
  DOUCantidad: unknown;
  DOUDispatchAsInvcaruniId?: null | number;
  DOUInvcaruniId: number;
  DOULote: null | string;
  DOUPesoTotalKg?: unknown;
  invcaruni: null | { CKDescripcion: string };
}

function lotOf(line: DispatchOrderLineSource): string {
  return line.DOULote?.trim() ? line.DOULote : "N/A";
}

function quantityOf(line: DispatchOrderLineSource): number {
  return Number(line.DOUCantidad);
}

function weightOf(line: DispatchOrderLineSource): number {
  return Number(line.DOUPesoTotalKg ?? 0);
}

function describe(product: null | undefined | { CKDescripcion: string }) {
  return product?.CKDescripcion.trim() ? product.CKDescripcion : undefined;
}

/**
 * The description a substituted line ships under. A substitute id without its
 * product loaded is a bug upstream: fail instead of falling back to the real
 * product, which would print the name the client must not see.
 */
function dispatchAsDescriptionOf(
  line: DispatchOrderLineSource,
): string | undefined {
  if (line.DOUDispatchAsInvcaruniId == null) return undefined;
  const description = describe(line.dispatchAsInvcaruni);
  if (!description) {
    throw new Error(
      `Dispatch order line (product ${String(line.DOUInvcaruniId)}) is dispatched as product ${String(line.DOUDispatchAsInvcaruniId)}, but that product was not loaded.`,
    );
  }
  return description;
}

/**
 * Warehouse copy: one row per stored line, naming the product the picker must physically
 * take, annotated with the description it will be dispatched under when substituted.
 */
export function buildWarehouseLines(
  lines: readonly DispatchOrderLineSource[],
): DispatchOrderPdfItem[] {
  return lines.map((line) => {
    const dispatchAs = dispatchAsDescriptionOf(line);
    return {
      lot: lotOf(line),
      product: describe(line.invcaruni) ?? "N/A",
      quantity: quantityOf(line),
      totalWeightKg: weightOf(line),
      ...(dispatchAs ? { dispatchAsDescription: dispatchAs } : {}),
    };
  });
}

/**
 * Client copy: rows resolving to the same effective product AND the same lot are merged
 * into one, summing quantity and weight. Keying on the lot keeps each lot on its own
 * line, so the client (and the warehouse picking against this copy) can see how much of
 * each lot ships. The real product name of a substituted line never appears: only the
 * description the client was promised.
 *
 * Merging cannot change the order totals, which are summed from the raw rows: this only
 * regroups the same numbers.
 */
export function buildClientLines(
  lines: readonly DispatchOrderLineSource[],
): DispatchOrderPdfItem[] {
  const groups = new Map<string, DispatchOrderPdfItem>();

  for (const line of lines) {
    const effectiveProductId =
      line.DOUDispatchAsInvcaruniId ?? line.DOUInvcaruniId;
    const lot = lotOf(line);
    const key = `${String(effectiveProductId)}|${lot}`;
    const existing = groups.get(key);

    if (existing) {
      existing.quantity += quantityOf(line);
      existing.totalWeightKg += weightOf(line);
      continue;
    }

    // Map keeps insertion order: rows come out in first-appearance order.
    groups.set(key, {
      lot,
      product:
        dispatchAsDescriptionOf(line) ?? describe(line.invcaruni) ?? "N/A",
      quantity: quantityOf(line),
      totalWeightKg: weightOf(line),
    });
  }

  return [...groups.values()];
}
