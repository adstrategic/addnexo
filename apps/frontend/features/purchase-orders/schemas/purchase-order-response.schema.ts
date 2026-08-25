import { cityResponseSchema } from "@/features/geography/schemas/cities.schema";
import { supplierResponseSchema } from "@/features/suppliers/schemas/SupplierSchemas";
import { paginationMetaSchema } from "@/lib/api/types";
import {
  prismaDateTimeNullableSchema,
  prismaDateTimeSchema,
} from "@/lib/date.schema";
import { z } from "zod";
import { purchaseOrderHeaderSchema } from "./purchase-order-schema";

/** Prisma `EstadoPurchaseOrder`. */
export const purchaseOrderStatusSchema = z.enum(["DRAFT", "ISSUED"]);

/** Prisma `TipoPurchaseOrder`. */
export const purchaseOrderTipoSchema = z.enum(["MAIN", "SECONDARY"]);

export const listPurchaseOrdersParamsSchema = z.object({
  page: z.coerce.number().int().optional(),
  search: z.string().optional(),
  estado: purchaseOrderStatusSchema.optional(),
  estadoExcluido: purchaseOrderStatusSchema.optional(),
  tipo: purchaseOrderTipoSchema.optional(),
  proveedorId: z.coerce.number().int().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

/** Parsed purchase order line item from the API (Prisma `PurchaseOrderU`). */
export const purchaseOrderItemResponseSchema = z
  .object({
    POUId: z.number().int().positive(),
    POUPurchaseOrderGId: z.number().int().positive().optional(),
    POUInvcaruniId: z.number().int().positive().nullable().optional(),
    POUCatalogoGastosId: z.number().int().positive().nullable().optional(),
    POUNro: z.number().int().optional(),
    // Prisma Decimal fields can arrive as numeric strings; coerce to be safe.
    POUCantidad: z.coerce.number().nullable().optional(),
    POUValorUnitario: z.coerce.number().nullable().optional(),
    POUDescripcion: z.string(),
    creadoOModificado: prismaDateTimeNullableSchema,
    // Nested relations vary by include; keep them loose so parse never breaks.
    invcaruni: z.record(z.string(), z.unknown()).nullish(),
    catalogoGastos: z.record(z.string(), z.unknown()).nullish(),
  })
  .loose();

/** Full purchase order from list/detail/mutation APIs. */
export const purchaseOrderResponseSchema = purchaseOrderHeaderSchema
  .extend({
    POGId: z.number().int().positive(),
    POGOrgSecuencia: z.number().int().positive(),
    POGNro: z.number().int(),
    POGEstado: purchaseOrderStatusSchema,
    // `POGFechaCreado` / `POGFechaEmision` are Prisma `DateTime` (NOT `@db.Date`).
    POGFechaCreado: prismaDateTimeSchema,
    POGFechaEmision: prismaDateTimeNullableSchema,
    creadoOModificado: prismaDateTimeNullableSchema,
    usuario: z.string().optional(),
    mproved: supplierResponseSchema.optional(),
    ciudad: cityResponseSchema.optional().nullable(),
    purchaseOrderU: z.array(purchaseOrderItemResponseSchema).optional(),
    // Hierarchy / receptions / invoices — present on detail; keep loose.
    children: z.array(z.record(z.string(), z.unknown())).optional(),
    packageLists: z.array(z.record(z.string(), z.unknown())).optional(),
    payableInvoices: z.array(z.record(z.string(), z.unknown())).optional(),
    parent: z.record(z.string(), z.unknown()).nullish(),
  })
  .loose();

export const purchaseOrderListResponseSchema = z.object({
  data: z.array(purchaseOrderResponseSchema),
  pagination: paginationMetaSchema,
});

/** Backend wraps single entities as `{ data: T }`. */
export const purchaseOrderResponseEnvelopeSchema = z.object({
  data: purchaseOrderResponseSchema,
});

export const purchaseOrderItemsEnvelopeSchema = z.object({
  data: z.array(purchaseOrderItemResponseSchema),
});

export const nextPurchaseOrderNumberSchema = z.object({
  data: z.object({
    nextNumber: z.number(),
  }),
});

export const mainPurchaseOrdersResponseSchema = z.object({
  data: z.array(purchaseOrderResponseSchema),
});

export type ListPurchaseOrdersParams = z.infer<
  typeof listPurchaseOrdersParamsSchema
>;
export type PurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;
export type PurchaseOrderTipo = z.infer<typeof purchaseOrderTipoSchema>;
export type PurchaseOrderItemResponse = z.infer<
  typeof purchaseOrderItemResponseSchema
>;
export type PurchaseOrderResponse = z.infer<typeof purchaseOrderResponseSchema>;
export type PurchaseOrderListResponse = z.infer<
  typeof purchaseOrderListResponseSchema
>;
