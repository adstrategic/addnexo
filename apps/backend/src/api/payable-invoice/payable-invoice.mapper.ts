import { toIsoDateOnly } from "../../lib/civil-date.js";
import { mapDecimalFields } from "../../lib/mappers.js";
import { mapInvcaruniToApi } from "../dispatch-order/dispatch-order.mapper.js";
import { mapPackageListGToApi } from "../package-list/package-list.mapper.js";
import { mapPurchaseOrderGToApi } from "../purchase-order/purchase-order.mapper.js";

const PAYABLE_INVOICE_G_DECIMAL_FIELDS = [
  "PIGSaldo",
  "PIGTotalIVA",
  "PIGValorTotalBruto",
  "PIGValorTotalNeto",
] as const;

const PAYABLE_INVOICE_U_DECIMAL_FIELDS = [
  "PIUCantidadPedida",
  "PIUCantidadRecibida",
  "PIUVrBruto",
  "PIUVrNeto",
  "PIUVrUnitario",
] as const;

const MOV_CXP_DECIMAL_FIELDS = ["MCPValor"] as const;

const COST_VARIANCE_DECIMAL_FIELDS = [
  "CVCantidadEnMano",
  "CVCantidadRecibida",
  "CVValorGasto",
  "CVValorInventario",
] as const;

const PACKAGE_LIST_U_DECIMAL_FIELDS = ["PLUCantidad"] as const;

/** Map a CXP movement (payment / credit note / debit note) for API responses. */
export function mapMovCXPToApi<T extends Record<string, unknown>>(mov: T): T {
  const mapped = mapDecimalFields(mov, MOV_CXP_DECIMAL_FIELDS) as T & {
    checkPayment?: null | { CHPFechaCheque?: Date | null | string };
    MCPFecha?: Date | null | string;
  };

  if (mapped.MCPFecha != null) {
    mapped.MCPFecha = toIsoDateOnly(mapped.MCPFecha);
  }

  if (mapped.checkPayment?.CHPFechaCheque != null) {
    mapped.checkPayment.CHPFechaCheque = toIsoDateOnly(
      mapped.checkPayment.CHPFechaCheque,
    );
  }

  return mapped;
}

/** Map an array of CXP movements for API/JSON responses. */
export function mapMovCXPListToApi<T extends Record<string, unknown>>(
  movs: T[],
): T[] {
  return movs.map(mapMovCXPToApi);
}

/** Map a cost variance for API/JSON responses. */
export function mapCostVarianceToApi<T extends Record<string, unknown>>(
  variance: T,
): T {
  return mapDecimalFields(variance, COST_VARIANCE_DECIMAL_FIELDS);
}

type PayableInvoiceULike = Record<string, unknown> & {
  costVariance?: null | Record<string, unknown>;
  invcaruni?: null | Record<string, unknown>;
  packageListU?:
    | null
    | (Record<string, unknown> & {
        packageListG?: null | Record<string, unknown>;
      });
};

/** Map a payable invoice line for API/JSON responses. */
export function mapPayableInvoiceUToApi<T extends PayableInvoiceULike>(
  item: T,
): T {
  const mapped = mapDecimalFields(item, PAYABLE_INVOICE_U_DECIMAL_FIELDS);

  if (mapped.invcaruni != null) {
    mapped.invcaruni = mapInvcaruniToApi(mapped.invcaruni);
  }
  if (mapped.packageListU != null) {
    const reception = mapDecimalFields(
      mapped.packageListU,
      PACKAGE_LIST_U_DECIMAL_FIELDS,
    );
    // `headerInclude` reaches the reception's HEADER through this line
    // (payableInvoiceU -> packageListU -> packageListG), and that header carries
    // `PLGFechaRecepcion`, a calendar day. Delegate to the package-list mapper
    // so this copy leaves as `YYYY-MM-DD` exactly like the invoice's top-level
    // `packageLists` do — the client parses both with the same `z.iso.date()`.
    mapped.packageListU =
      reception.packageListG == null
        ? reception
        : {
            ...reception,
            packageListG: mapPackageListGToApi(reception.packageListG),
          };
  }
  if (mapped.costVariance != null) {
    mapped.costVariance = mapCostVarianceToApi(mapped.costVariance);
  }

  return mapped;
}

type PayableInvoiceGLike = Record<string, unknown> & {
  packageLists?: Record<string, unknown>[];
  payableInvoiceU?: PayableInvoiceULike[];
  PIGFechaCreado?: Date | string;
  PIGFechaVencimiento?: Date | null | string;
  purchaseOrderG?: null | Record<string, unknown>;
  purchaseOrders?: { purchaseOrderG?: null | Record<string, unknown> }[];
};

/** Map a payable invoice header (+ relations) for API/JSON responses. */
export function mapPayableInvoiceGToApi<T extends PayableInvoiceGLike>(
  invoice: T,
): T {
  const mapped = mapDecimalFields(invoice, PAYABLE_INVOICE_G_DECIMAL_FIELDS);

  if (mapped.PIGFechaCreado != null) {
    mapped.PIGFechaCreado = toIsoDateOnly(mapped.PIGFechaCreado);
  }
  if (mapped.PIGFechaVencimiento != null) {
    mapped.PIGFechaVencimiento = toIsoDateOnly(mapped.PIGFechaVencimiento);
  }

  if (Array.isArray(mapped.payableInvoiceU)) {
    mapped.payableInvoiceU = mapped.payableInvoiceU.map(
      mapPayableInvoiceUToApi,
    );
  }
  if (mapped.purchaseOrderG != null) {
    mapped.purchaseOrderG = mapPurchaseOrderGToApi(mapped.purchaseOrderG);
  }
  if (Array.isArray(mapped.purchaseOrders)) {
    mapped.purchaseOrders = mapped.purchaseOrders.map((link) =>
      link.purchaseOrderG == null
        ? link
        : {
            ...link,
            purchaseOrderG: mapPurchaseOrderGToApi(link.purchaseOrderG),
          },
    );
  }
  if (Array.isArray(mapped.packageLists)) {
    mapped.packageLists = mapped.packageLists.map(mapPackageListGToApi);
  }

  return mapped;
}

/** Map an array of payable invoices for API/JSON responses. */
export function mapPayableInvoiceGListToApi<T extends PayableInvoiceGLike>(
  invoices: T[],
): T[] {
  return invoices.map(mapPayableInvoiceGToApi);
}
