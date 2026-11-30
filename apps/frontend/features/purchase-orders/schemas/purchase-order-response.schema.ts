import { cityResponseSchema } from "@/features/geography/schemas/cities.schema";
import {
  supplierResponseSchema,
  supplierResponseSchemaWithoutCity,
} from "@/features/suppliers/schemas/SupplierSchemas";
import { paginationMetaSchema } from "@/lib/api/types";
import {
  prismaDateTimeNullableSchema,
} from "@/lib/date.schema";
import { z } from "zod";
import { purchaseOrderHeaderSchema } from "./purchase-order-schema";

/** Prisma `EstadoPurchaseOrder`. */
export const purchaseOrderStatusSchema = z.enum(["DRAFT", "ISSUED"]);

/** Prisma `TipoPurchaseOrder`. */
export const purchaseOrderTipoSchema = z.enum(["MAIN", "SECONDARY"]);

/** Columns the list endpoint can sort by (mirrors the backend enum). */
export const PURCHASE_ORDER_SORT_KEYS = [
  "date",
  "number",
  "status",
  "supplier",
  "type",
] as const;

export type PurchaseOrderSortKey = (typeof PURCHASE_ORDER_SORT_KEYS)[number];

export const listPurchaseOrdersParamsSchema = z.object({
  page: z.coerce.number().int().optional(),
  search: z.string().optional(),
  estado: purchaseOrderStatusSchema.optional(),
  estadoExcluido: purchaseOrderStatusSchema.optional(),
  tipo: purchaseOrderTipoSchema.optional(),
  proveedorId: z.coerce.number().int().optional(),
  dateFrom: z.iso.date().optional(),
  dateTo: z.iso.date().optional(),
  sortBy: z.enum(PURCHASE_ORDER_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

/**
 * Catalog product (Prisma `Invcaruni`) as included on a MAIN line. The name is
 * the single source of truth for a MAIN product label — no snapshot fallback.
 */
export const invcaruniLineRelationSchema = z
  .object({
    CKId: z.number().int().positive().optional(),
    CKDescripcion: z.string(),
    unidadDeMedida: z
      .object({
        UMDescripcion: z.string().optional(),
        UMNombre: z.string().optional(),
      })
      .loose()
      .nullish(),
  })
  .loose();

/**
 * Expense-catalog item (Prisma `CatalogoGastos`) as included on a SECONDARY
 * line — the source of truth for a service label once wired in the UI.
 */
export const catalogoGastosLineRelationSchema = z
  .object({
    CGId: z.number().int().positive().optional(),
    CGDescripcion: z.string(),
  })
  .loose();

/** Parsed purchase order line item from the API (Prisma `PurchaseOrderU`). */
export const purchaseOrderItemResponseSchema = z.object({
  POUId: z.number().int().positive(),
  POUPurchaseOrderGId: z.number().int().positive().optional(),
  POUInvcaruniId: z.number().int().positive().nullable().optional(),
  POUCatalogoGastosId: z.number().int().positive().nullable().optional(),
  POUNro: z.number().int().optional(),
  // Prisma Decimal fields can arrive as numeric strings; coerce to be safe.
  POUCantidad: z.coerce.number().nullable().optional(),
  POUValorUnitario: z.coerce.number().nullable().optional(),
  // Legacy line snapshot. Retained on the wire (non-null DB column) but no
  // longer the source of a product label — MAIN reads `invcaruni`.
  POUDescripcion: z.string(),
  creadoOModificado: prismaDateTimeNullableSchema,
  // Typed relations. Present on detail/mutation responses per line type;
  // absent on list rows and nested children (nullish keeps those valid).
  invcaruni: invcaruniLineRelationSchema.nullish(),
  catalogoGastos: catalogoGastosLineRelationSchema.nullish(),
});

// =============================================================================
// Shared scalar base
// =============================================================================
// The header scalars are identical on every endpoint (Prisma always returns
// them). List and detail differ only in which *relations* are included, so both
// response schemas extend this base and add the relations they actually receive.
const purchaseOrderCoreSchema = purchaseOrderHeaderSchema.extend({
  POGId: z.number().int().positive(),
  POGOrgSecuencia: z.number().int().positive(),
  POGNro: z.number().int(),
  POGEstado: purchaseOrderStatusSchema,
  // Calendar day on the wire (`YYYY-MM-DD`). Instants keep timestamps.
  POGFechaCreado: z.iso.date(),
  POGFechaEmision: prismaDateTimeNullableSchema,
  creadoOModificado: prismaDateTimeNullableSchema,
  usuario: z.string().optional(),
});

// =============================================================================
// LIST contract — GET /purchase-orders (and /main-orders)
// =============================================================================
// The list include is skinny: supplier WITHOUT city, flat lines, package lists
// as status stubs, no `ciudad`, no `children`. The schema asserts exactly that
// so parsing validates the real contract instead of a lowest-common-denominator.

/** Package list stub returned on the list (`{ PLGId, PLGEstado }`). */
export const purchaseOrderPackageListStubSchema = z.object({
  PLGId: z.number().int().positive(),
  PLGEstado: z.string(),
});

/** Purchase order row as returned by the paginated list. */
export const purchaseOrderListItemSchema = purchaseOrderCoreSchema.extend({
  mproved: supplierResponseSchemaWithoutCity.optional(),
  purchaseOrderU: z.array(purchaseOrderItemResponseSchema).optional(),
  packageLists: z.array(purchaseOrderPackageListStubSchema).optional(),
  parent: z.record(z.string(), z.unknown()).nullish(),
  payableInvoices: z.array(z.record(z.string(), z.unknown())).optional(),
});

// =============================================================================
// DETAIL contract — GET /purchase-orders/:secuencia + all mutations
// =============================================================================
// The detail include (headerInclude) is rich: supplier WITH city, the PO's own
// `ciudad`, typed children/receptions/invoices. Because every detail and
// mutation path uses headerInclude, the supplier (and its required city) is
// always present — so `mproved` is required here, which is what lets the form
// read `mproved.ciudad` without casts.

/** A reception line nested under a package list (detail only). */
export const purchaseOrderPackageListLineSchema = z.object({
  PLUId: z.number().int().positive().optional(),
  PLUInvcaruniId: z.number().int().positive().nullable().optional(),
  PLUPurchaseOrderUId: z.number().int().positive().nullable().optional(),
  PLUDescripcion: z.string().nullable().optional(),
  PLUCantidad: z.coerce.number().nullable().optional(),
});

/** Invoice summary linked to a package list (detail only). */
export const purchaseOrderPayableInvoiceSummarySchema = z.object({
  PIGId: z.number().int().positive().optional(),
  PIGNro: z.number().int().optional(),
  PIGOrgSecuencia: z.number().int().optional(),
});

/** A reception (package list) with its lines (detail only). */
export const purchaseOrderPackageListSchema = z.object({
  PLGId: z.number().int().positive().optional(),
  PLGNro: z.string().optional(),
  PLGFechaRecepcion: z.iso.date().nullable().optional(),
  PLGEstado: z.string().optional(),
  packageListU: z.array(purchaseOrderPackageListLineSchema).optional(),
  payableInvoice: purchaseOrderPayableInvoiceSummarySchema.nullish(),
});

/** A SECONDARY purchase order nested under its MAIN parent (detail only). */
export const purchaseOrderChildSchema = z.object({
  POGId: z.number().int().positive().optional(),
  POGNro: z.number().int().optional(),
  POGOrgSecuencia: z.number().int().optional(),
  POGEstado: purchaseOrderStatusSchema.optional(),
  POGTipo: purchaseOrderTipoSchema.optional(),
  POGFechaCreado: z.iso.date().optional(),
  purchaseOrderU: z.array(purchaseOrderItemResponseSchema).optional(),
});

/** Full purchase order from the detail endpoint and every mutation response. */
export const purchaseOrderDetailSchema = purchaseOrderCoreSchema.extend({
  mproved: supplierResponseSchema,
  ciudad: cityResponseSchema.optional().nullable(),
  purchaseOrderU: z.array(purchaseOrderItemResponseSchema).optional(),
  children: z.array(purchaseOrderChildSchema).optional(),
  packageLists: z.array(purchaseOrderPackageListSchema).optional(),
  payableInvoices: z.array(z.record(z.string(), z.unknown())).optional(),
  parent: z.object({ POGNro: z.number().int().optional() }).nullish(),
});

/**
 * @deprecated Prefer `purchaseOrderDetailSchema` (detail/mutations) or
 * `purchaseOrderListItemSchema` (list rows). Kept as an alias so existing
 * detail-oriented consumers keep working.
 */
export const purchaseOrderResponseSchema = purchaseOrderDetailSchema;

export const purchaseOrderListResponseSchema = z.object({
  data: z.array(purchaseOrderListItemSchema),
  pagination: paginationMetaSchema,
});

/** Backend wraps single entities as `{ data: T }`. */
export const purchaseOrderResponseEnvelopeSchema = z.object({
  data: purchaseOrderDetailSchema,
});

export const purchaseOrderItemsEnvelopeSchema = z.object({
  data: z.array(purchaseOrderItemResponseSchema),
});

export const nextPurchaseOrderNumberSchema = z.object({
  data: z.object({
    nextNumber: z.number(),
  }),
});

// `main-orders` uses the same skinny include as the list (supplier without city).
export const mainPurchaseOrdersResponseSchema = z.object({
  data: z.array(purchaseOrderListItemSchema),
});

export type ListPurchaseOrdersParams = z.infer<
  typeof listPurchaseOrdersParamsSchema
>;
export type PurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;
export type PurchaseOrderTipo = z.infer<typeof purchaseOrderTipoSchema>;
export type PurchaseOrderItemResponse = z.infer<
  typeof purchaseOrderItemResponseSchema
>;
export type PurchaseOrderListItem = z.infer<typeof purchaseOrderListItemSchema>;
export type PurchaseOrderDetail = z.infer<typeof purchaseOrderDetailSchema>;
/**
 * @deprecated Use `PurchaseOrderDetail` (detail/mutations) or
 * `PurchaseOrderListItem` (list rows).
 */
export type PurchaseOrderResponse = PurchaseOrderDetail;
export type PurchaseOrderListResponse = z.infer<
  typeof purchaseOrderListResponseSchema
>;
