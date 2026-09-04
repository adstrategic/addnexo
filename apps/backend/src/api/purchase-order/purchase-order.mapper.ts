import { toIsoDateOnly } from "../../lib/civil-date.js";
import { mapDecimalFields } from "../../lib/mappers.js";
import { mapCatalogoGastoToApi } from "../catalogo-gastos/catalogo-gastos.mapper.js";
import { mapInvcaruniToApi } from "../dispatch-order/dispatch-order.mapper.js";

const PURCHASE_ORDER_U_DECIMAL_FIELDS = [
  "POUCantidad",
  "POUValorUnitario",
] as const;

const PACKAGE_LIST_U_DECIMAL_FIELDS = ["PLUCantidad"] as const;

const PAYABLE_INVOICE_G_DECIMAL_FIELDS = [
  "PIGSaldo",
  "PIGTotalIVA",
  "PIGValorTotalBruto",
  "PIGValorTotalNeto",
] as const;

type PurchaseOrderULike = Record<string, unknown> & {
  catalogoGastos?: null | Record<string, unknown>;
  invcaruni?: null | Record<string, unknown>;
};

/** Map a purchase order line for API/JSON responses. */
export function mapPurchaseOrderUToApi<T extends PurchaseOrderULike>(
  item: T,
): T {
  const mapped = mapDecimalFields(item, PURCHASE_ORDER_U_DECIMAL_FIELDS);

  if (mapped.invcaruni != null) {
    mapped.invcaruni = mapInvcaruniToApi(mapped.invcaruni);
  }
  if (mapped.catalogoGastos != null) {
    mapped.catalogoGastos = mapCatalogoGastoToApi(mapped.catalogoGastos);
  }

  return mapped;
}

/** Map an array of purchase order lines for API/JSON responses. */
export function mapPurchaseOrderUListToApi<T extends PurchaseOrderULike>(
  items: T[],
): T[] {
  return items.map(mapPurchaseOrderUToApi);
}

type PackageListLike = Record<string, unknown> & {
  packageListU?: Record<string, unknown>[];
};

function mapPackageListShallow<T extends PackageListLike>(pl: T): T {
  if (!Array.isArray(pl.packageListU)) return pl;
  return {
    ...pl,
    packageListU: pl.packageListU.map((item) =>
      mapDecimalFields(item, PACKAGE_LIST_U_DECIMAL_FIELDS),
    ),
  };
}

type PurchaseOrderGLike = Record<string, unknown> & {
  children?: PurchaseOrderGLike[];
  packageLists?: PackageListLike[];
  payableInvoices?: Record<string, unknown>[];
  POGFechaCreado?: Date | string;
  purchaseOrderU?: PurchaseOrderULike[];
};

/**
 * Map a purchase order header (+ relations) for API/JSON responses.
 *
 * The header itself holds no Decimals — a purchase order books no money. Its
 * nested lines, receptions and invoices do.
 */
export function mapPurchaseOrderGToApi<T extends PurchaseOrderGLike>(
  purchaseOrder: T,
): T {
  const mapped = { ...purchaseOrder };

  if (mapped.POGFechaCreado != null) {
    mapped.POGFechaCreado = toIsoDateOnly(mapped.POGFechaCreado);
  }

  if (Array.isArray(mapped.purchaseOrderU)) {
    mapped.purchaseOrderU = mapPurchaseOrderUListToApi(mapped.purchaseOrderU);
  }
  if (Array.isArray(mapped.children)) {
    mapped.children = mapped.children.map(mapPurchaseOrderGToApi);
  }
  if (Array.isArray(mapped.packageLists)) {
    mapped.packageLists = mapped.packageLists.map(mapPackageListShallow);
  }
  if (Array.isArray(mapped.payableInvoices)) {
    mapped.payableInvoices = mapped.payableInvoices.map((inv) =>
      mapDecimalFields(inv, PAYABLE_INVOICE_G_DECIMAL_FIELDS),
    );
  }

  return mapped;
}

/** Map an array of purchase orders for API/JSON responses. */
export function mapPurchaseOrderGListToApi<T extends PurchaseOrderGLike>(
  purchaseOrders: T[],
): T[] {
  return purchaseOrders.map(mapPurchaseOrderGToApi);
}
