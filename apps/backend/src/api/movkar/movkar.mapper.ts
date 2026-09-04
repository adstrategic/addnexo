import { toIsoDateOnly } from "../../lib/civil-date.js";

interface MovkarLike {
  kardexDet?: null | {
    KDFecha?: Date | string;
  };
  MVFecha?: Date | string;
}

/** Map a Movkar row (or nested relations) for API/JSON responses. */
export function mapMovkarToApi<T extends MovkarLike>(
  movkar: null | T | undefined,
): null | T | undefined {
  if (movkar == null) {
    return movkar;
  }
  const mapped = { ...movkar };
  if (mapped.MVFecha != null) {
    mapped.MVFecha = toIsoDateOnly(mapped.MVFecha);
  }
  if (mapped.kardexDet?.KDFecha != null) {
    mapped.kardexDet = {
      ...mapped.kardexDet,
      KDFecha: toIsoDateOnly(mapped.kardexDet.KDFecha),
    };
  }
  return mapped;
}

export function mapMovkarListToApi<T extends MovkarLike>(
  movimientos: T[],
): T[] {
  return movimientos.map((m) => mapMovkarToApi(m)!);
}

/**
 * Create may return one row or an array (e.g. multi-lot exit).
 * Bulk is an array of those results.
 */
export function mapMovkarCreateResultToApi<T extends MovkarLike>(
  result: T | T[],
): T | T[] {
  if (Array.isArray(result)) {
    return mapMovkarListToApi(result);
  }
  return mapMovkarToApi(result)!;
}

export function mapMovkarBulkResultToApi<T extends MovkarLike>(
  results: (T | T[])[],
): (T | T[])[] {
  return results.map((r) => mapMovkarCreateResultToApi(r));
}
