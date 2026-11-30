import { EstadoPurchaseOrder, TipoPurchaseOrder } from "@repo/db";
import { z } from "zod";

import {
  civilDateToPrismaSchema,
  optionalCivilDateToPrismaSchema,
} from "../../lib/civil-date.schema.js";
import { sortParamsSchema } from "../../lib/list-sort.js";
import { emailRecipientsSchema } from "../../lib/resend-document.validator.js";
import { nullableOptional, patchNullable } from "../../lib/utils.js";

// ===== LISTADO =====

export const PURCHASE_ORDER_SORT_KEYS = [
  "date",
  "number",
  "status",
  "supplier",
  "type",
] as const;

export type PurchaseOrderSortKey = (typeof PURCHASE_ORDER_SORT_KEYS)[number];

export const listPurchaseOrdersSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  search: z.string().optional(),
  estado: z.enum(EstadoPurchaseOrder).optional(),
  // Excludes a single status instead of pinning one — lets a caller ask for
  // "anything but drafts" without having to enumerate the other statuses.
  estadoExcluido: z.enum(EstadoPurchaseOrder).optional(),
  tipo: z.enum(TipoPurchaseOrder).optional(),
  proveedorId: z.coerce.number().int().positive().optional(),
  dateFrom: optionalCivilDateToPrismaSchema,
  dateTo: optionalCivilDateToPrismaSchema,
  ...sortParamsSchema(PURCHASE_ORDER_SORT_KEYS, "date", "desc"),
});

// ===== HEADER =====

const purchaseOrderHeaderBaseSchema = z.object({
  POGProveedorId: z.coerce
    .number({ error: "Supplier is required" })
    .int()
    .positive("Supplier must be a positive number"),

  POGTipo: z.enum(TipoPurchaseOrder, {
    error: "Purchase order type is required",
  }),

  // Required when POGTipo = SECONDARY: the related MAIN purchase order.
  POGParentPurchaseOrderId: nullableOptional(
    z.coerce.number().int().positive(),
  ),

  POGCorreo1: z.email("Email 1 must be a valid email"),
  POGCorreo2: nullableOptional(z.email("Email 2 must be a valid email")),
  POGTelefono1: nullableOptional(
    z.string().regex(/^\+?[1-9]\d{1,14}$/, "Please enter a valid phone number"),
  ),
  POGCiudadId: nullableOptional(z.coerce.number().int().positive()),
  POGContacto: z
    .string()
    .max(100, "Contact must be 100 characters or less")
    .nullish(),
  POGObservaciones: z
    .string()
    .max(255, "Notes must be 255 characters or less")
    .nullish(),
  POGFechaCreado: civilDateToPrismaSchema,

  // Negotiated terms printed on the purchase order PDF — all free text.
  POGFechaEnvio: z
    .string()
    .max(150, "Ship date must be 150 characters or less")
    .nullish(),
  POGTerminosPago: z
    .string()
    .max(50, "Pay terms must be 50 characters or less")
    .nullish(),
  POGTerminoVenta: z
    .string()
    .max(50, "Sale term must be 50 characters or less")
    .nullish(),
  POGTerminosNegociacion: z
    .string()
    .max(50, "Negotiation terms must be 50 characters or less")
    .nullish(),
});

export const crearPurchaseOrderHeaderSchema =
  purchaseOrderHeaderBaseSchema.refine(
    // A SECONDARY purchase order must reference a parent MAIN purchase order.
    (data) =>
      data.POGTipo !== TipoPurchaseOrder.SECONDARY ||
      Boolean(data.POGParentPurchaseOrderId),
    {
      message: "A secondary purchase order requires a main purchase order",
      path: ["POGParentPurchaseOrderId"],
    },
  );

export const actualizarPurchaseOrderSchema =
  purchaseOrderHeaderBaseSchema.partial();

// ===== ITEMS =====

// POUValorUnitario is Decimal(11, 2); POUCantidad is Decimal(9, 2).
const CANTIDAD_MAX = 999999;
const VALOR_UNITARIO_MAX = 9999999;

// MAIN items require a catalog product; SECONDARY items only a description.
export const agregarPurchaseOrderItemSchema = z
  .object({
    POUInvcaruniId: nullableOptional(z.coerce.number().int().positive()),
    POUCatalogoGastosId: nullableOptional(z.coerce.number().int().positive()),
    POUDescripcion: z
      .string()
      .max(100, "Description must be 100 characters or less")
      .default(""),
    POUCantidad: nullableOptional(
      z
        .number()
        .positive("Quantity must be greater than 0")
        .max(CANTIDAD_MAX, `Quantity cannot exceed ${String(CANTIDAD_MAX)}`),
    ),
    POUValorUnitario: nullableOptional(
      z
        .number()
        .nonnegative("Unit price cannot be negative")
        .max(
          VALOR_UNITARIO_MAX,
          `Unit price cannot exceed ${String(VALOR_UNITARIO_MAX)}`,
        ),
    ),
  })
  .refine(
    (data) => Boolean(data.POUInvcaruniId) || Boolean(data.POUCatalogoGastosId),
    {
      message: "A catalog product or an expense-catalog item is required",
      path: ["POUCatalogoGastosId"],
    },
  );

export const actualizarPurchaseOrderItemSchema = z
  .object({
    // patchNullable preserves undefined (omitted) so a partial update does not
    // null out fields the caller never mentioned — unlike nullableOptional.
    POUInvcaruniId: patchNullable(z.coerce.number().int().positive()),
    POUCatalogoGastosId: patchNullable(z.coerce.number().int().positive()),
    POUDescripcion: z
      .string()
      .max(100, "Description must be 100 characters or less")
      .optional(),
    POUCantidad: patchNullable(
      z
        .number()
        .positive("Quantity must be greater than 0")
        .max(CANTIDAD_MAX, `Quantity cannot exceed ${String(CANTIDAD_MAX)}`),
    ),
    POUValorUnitario: patchNullable(
      z
        .number()
        .nonnegative("Unit price cannot be negative")
        .max(
          VALOR_UNITARIO_MAX,
          `Unit price cannot exceed ${String(VALOR_UNITARIO_MAX)}`,
        ),
    ),
  })
  .refine(
    (data) =>
      data.POUInvcaruniId !== undefined ||
      data.POUCatalogoGastosId !== undefined ||
      data.POUDescripcion !== undefined ||
      data.POUCantidad !== undefined ||
      data.POUValorUnitario !== undefined,
    { message: "At least one field must be provided for update" },
  );

// Issue (DRAFT -> ISSUED). The body carries optional header overrides so the
// user can correct terms on the way out without a separate update call.
// Type and parent are omitted deliberately: changing what KIND of order this is
// while issuing it would silently rewrite the document being sent.
export const issuePurchaseOrderSchema = purchaseOrderHeaderBaseSchema
  .omit({ POGTipo: true, POGParentPurchaseOrderId: true })
  .partial()
  .extend({
    // Supplier recipients of the PDF; default: POGCorreo1/2.
    emails: emailRecipientsSchema.optional(),
  });

// ===== TIPOS =====

export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersSchema>;
export type CreatePurchaseOrderHeaderDto = z.infer<
  typeof crearPurchaseOrderHeaderSchema
>;
export type IssuePurchaseOrderDto = z.infer<typeof issuePurchaseOrderSchema>;
export type UpdatePurchaseOrderDto = z.infer<
  typeof actualizarPurchaseOrderSchema
>;
export type AddPurchaseOrderItemDto = z.infer<
  typeof agregarPurchaseOrderItemSchema
>;
export type UpdatePurchaseOrderItemDto = z.infer<
  typeof actualizarPurchaseOrderItemSchema
>;
