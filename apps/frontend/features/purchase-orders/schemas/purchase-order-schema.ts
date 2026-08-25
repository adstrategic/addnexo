import { z } from "zod";

/** Single purchase order line (for item-level operations / form rows). */
export const purchaseOrderItemSchema = z.object({
  // Optional stable key for merging server data (not sent on create).
  POUId: z.number().int().positive().optional(),
  POUInvcaruniId: z.number().int().positive().nullish(),
  POUCatalogoGastosId: z.number().int().positive().nullish(),
  POUDescripcion: z.string().max(100).default(""),
  POUCantidad: z.number().positive().max(999999).nullish(),
  POUValorUnitario: z.number().nonnegative().max(9999999).nullish(),
});

/**
 * Plain header field shape. Kept free of cross-field `.refine()` so it stays a
 * `ZodObject` and can be composed with `.extend()` / `.partial()` — both by the
 * form schemas below and by the response schema.
 */
export const purchaseOrderHeaderSchema = z.object({
  POGProveedorId: z
    .number({ error: "Supplier is required" })
    .int()
    .positive("Supplier is required"),
  POGTipo: z.enum(["MAIN", "SECONDARY"], {
    error: "Purchase order type is required",
  }),
  POGParentPurchaseOrderId: z.number().int().positive().nullish(),
  POGCorreo1: z.email("Must be a valid email"),
  POGCorreo2: z.email("Must be a valid email").nullish(),
  POGTelefono1: z.string().nullish().or(z.literal("")),
  POGCiudadId: z.number().int().positive().nullish(),
  POGContacto: z.string().max(100).nullish(),
  POGObservaciones: z.string().max(255).nullish(),
  POGFechaCreado: z.coerce.date({ error: "Created date is required" }),
  // Negotiated terms printed on the purchase order PDF — all free text.
  POGFechaEnvio: z.string().max(150).nullish(),
  POGTerminosPago: z.string().max(50).nullish(),
  POGTerminoVenta: z.string().max(50).nullish(),
  POGTerminosNegociacion: z.string().max(50).nullish(),
});

// A SECONDARY purchase order must reference a parent MAIN purchase order.
const secondaryRequiresParent = (data: {
  POGTipo: "MAIN" | "SECONDARY";
  POGParentPurchaseOrderId?: number | null;
}) => data.POGTipo !== "SECONDARY" || Boolean(data.POGParentPurchaseOrderId);

const secondaryRefineOptions = {
  message: "A secondary purchase order requires a main purchase order",
  path: ["POGParentPurchaseOrderId"],
};

/** Header-only schema used by the create/edit form resolver. */
export const createPurchaseOrderHeaderSchema =
  purchaseOrderHeaderSchema.refine(
    secondaryRequiresParent,
    secondaryRefineOptions,
  );

/** Alias kept for existing call sites that imported the form schema name. */
export const purchaseOrderHeaderFormSchema = createPurchaseOrderHeaderSchema;

/** Partial header update (DRAFT only). Items are updated via the items API. */
export const updatePurchaseOrderSchema = purchaseOrderHeaderSchema.partial();

/**
 * @deprecated Prefer createPurchaseOrderHeaderSchema + per-item API.
 * Kept for reference / one-shot validation of a full payload.
 */
export const purchaseOrderBaseSchema = purchaseOrderHeaderSchema
  .extend({
    purchaseOrderU: z
      .array(purchaseOrderItemSchema)
      .min(1, "At least one item is required")
      .max(999, "Cannot exceed 999 purchaseOrderU"),
  })
  .refine(secondaryRequiresParent, secondaryRefineOptions);

/** Items-only react-hook-form (managed separately from header submit). */
export const purchaseOrderItemsFormSchema = z.object({
  purchaseOrderU: z.array(purchaseOrderItemSchema),
});

// =============================================================================
// TYPE EXPORTS - Single source of truth from Zod schemas
// =============================================================================

export type PurchaseOrderItem = z.infer<typeof purchaseOrderItemSchema>;

export type CreatePurchaseOrderHeaderData = z.infer<
  typeof createPurchaseOrderHeaderSchema
>;

export type UpdatePurchaseOrderData = z.infer<typeof updatePurchaseOrderSchema>;

/** Header-only react-hook-form values */
export type PurchaseOrderHeaderFormData = CreatePurchaseOrderHeaderData;

export type PurchaseOrderItemsFormData = z.infer<
  typeof purchaseOrderItemsFormSchema
>;

export type PurchaseOrderItemFormData = PurchaseOrderItem;

/**
 * @deprecated Use CreatePurchaseOrderHeaderData + items API.
 */
export type PurchaseOrderBaseFormData = z.infer<typeof purchaseOrderBaseSchema>;
