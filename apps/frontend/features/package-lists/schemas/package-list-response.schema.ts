import {
  prismaDateTimeNullableSchema,
  prismaDateTimeSchema,
} from "@/lib/date.schema";
import { z } from "zod";

/** Prisma `EstadoPackageList`. */
export const packageListStatusSchema = z.enum([
  "PENDING_INVOICE",
  "INVOICED",
]);

/** Parsed package list line item from the API (Prisma `PackageListU`). */
export const packageListItemResponseSchema = z
  .object({
    PLUId: z.number().int().positive(),
    PLUNro: z.number().int(),
    PLUInvcaruniId: z.number().int().positive(),
    PLUPurchaseOrderUId: z.number().int().positive().nullable(),
    PLUDescripcion: z.string(),
    // Prisma Decimal fields can arrive as numeric strings; coerce to be safe.
    PLUCantidad: z.coerce.number(),
    PLUMovkarId: z.number().int().nullable(),
    // Nested relations vary by include; keep them loose so parse never breaks.
    invcaruni: z.record(z.string(), z.unknown()).nullish(),
  })
  .loose();

/** Full package list from list/detail/mutation APIs. */
export const packageListResponseSchema = z
  .object({
    PLGId: z.number().int().positive(),
    PLGNro: z.string(),
    PLGOrgSecuencia: z.number().int().positive(),
    PLGPurchaseOrderGId: z.number().int().positive(),
    PLGPayableInvoiceId: z.number().int().positive().nullable(),
    PLGEstado: packageListStatusSchema,
    // `PLGFechaRecepcion` / `creadoOModificado` are Prisma `DateTime` (NOT `@db.Date`).
    PLGFechaRecepcion: prismaDateTimeSchema,
    PLGObservaciones: z.string().nullable(),
    creadoOModificado: prismaDateTimeNullableSchema.optional(),
    usuario: z.string().optional(),
    // Nested relations — present on detail; keep loose.
    purchaseOrderG: z.record(z.string(), z.unknown()).nullish(),
    payableInvoice: z.record(z.string(), z.unknown()).nullish(),
    packageListU: z.array(packageListItemResponseSchema).optional(),
  })
  .loose();

/** Backend wraps single entities as `{ data: T }`. */
export const packageListResponseEnvelopeSchema = z.object({
  data: packageListResponseSchema,
});

/** Backend wraps list responses as `{ data: T[] }`. */
export const packageListsResponseSchema = z.object({
  data: z.array(packageListResponseSchema),
});

export type PackageListStatus = z.infer<typeof packageListStatusSchema>;
export type PackageListItemResponse = z.infer<
  typeof packageListItemResponseSchema
>;
export type PackageListResponse = z.infer<typeof packageListResponseSchema>;
