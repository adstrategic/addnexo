import { toIsoDateOnly } from "../../lib/civil-date.js";
import { mapDecimalFields } from "../../lib/mappers.js";
import { mapInvcaruniToApi } from "../dispatch-order/dispatch-order.mapper.js";

const PACKAGE_LIST_U_DECIMAL_FIELDS = ["PLUCantidad"] as const;

type PackageListULike = Record<string, unknown> & {
  invcaruni?: null | Record<string, unknown>;
};

/** Map a package list line for API/JSON responses. */
export function mapPackageListUToApi<T extends PackageListULike>(item: T): T {
  const mapped = mapDecimalFields(item, PACKAGE_LIST_U_DECIMAL_FIELDS);
  if (mapped.invcaruni != null) {
    mapped.invcaruni = mapInvcaruniToApi(mapped.invcaruni);
  }
  return mapped;
}

/** Map an array of package list lines for API/JSON responses. */
export function mapPackageListUListToApi<T extends PackageListULike>(
  items: T[],
): T[] {
  return items.map(mapPackageListUToApi);
}

type PackageListGLike = Record<string, unknown> & {
  PLGFechaRecepcion?: Date | string | null;
  packageListU?: PackageListULike[];
};

/**
 * Map a package list header (+ lines) for API/JSON responses. The header itself
 * holds no Decimals — a packing list records what arrived, not what it cost.
 * `PLGFechaRecepcion` is a calendar day (`@db.Date`) and must leave as
 * `YYYY-MM-DD`.
 */
export function mapPackageListGToApi<T extends PackageListGLike>(
  packageList: T,
): T {
  const mapped: PackageListGLike = { ...packageList };

  if (mapped.PLGFechaRecepcion != null) {
    mapped.PLGFechaRecepcion = toIsoDateOnly(mapped.PLGFechaRecepcion);
  }

  if (Array.isArray(mapped.packageListU)) {
    mapped.packageListU = mapPackageListUListToApi(mapped.packageListU);
  }

  return mapped as T;
}

/** Map an array of package lists for API/JSON responses. */
export function mapPackageListGListToApi<T extends PackageListGLike>(
  packageLists: T[],
): T[] {
  return packageLists.map(mapPackageListGToApi);
}
