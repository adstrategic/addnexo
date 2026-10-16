import { TipoPurchaseOrder } from "@repo/db";
import { z } from "zod";

import type { Period } from "../../period/period.service.js";

import {
  agregarPurchaseOrderItemSchema,
  crearPurchaseOrderHeaderSchema,
  type CreatePurchaseOrderHeaderDto,
} from "../../purchase-order/purchase-order.validator.js";
import { resolveCreatedDate } from "../shared/voice-dates.js";
import {
  blankToNull,
  issuesToFields,
  normalizePhone,
  quoteSpoken,
} from "../shared/voice-text.js";

// ===== Context the server owns =====

export interface VoiceSupplier {
  countryName: string;
  email: string;
  id: number;
  name: string;
  paisId: number;
}

export interface VoiceProduct {
  id: number;
  name: string;
  unit: string;
}

export interface VoiceValidationContext {
  period: Period;
  productsById: Map<number, VoiceProduct>;
  supplier: VoiceSupplier;
  /** Today's civil date (YYYY-MM-DD) in the business timezone. */
  todayIso: string;
}

// ===== Tool input (what the model sends) =====

// Optional free text arrives as "" when not said (strict tools allow only a
// few nullable fields); blank or null both mean "not said" downstream.
const nullableString = z
  .string()
  .nullable()
  .default(null)
  .transform((value) => (value?.trim() ? value : null));

export const voiceItemInputSchema = z.object({
  candidateProductIds: z.array(z.number().int()).default([]),
  matchStatus: z.enum(["matched", "not_found", "ambiguous"]),
  productId: z.number().int().nullable().default(null),
  quantity: z.number().nullable().default(null),
  spokenText: z.string().default(""),
  unitPrice: z.number().nullable().default(null),
});

export const voicePurchaseOrderInputSchema = z.object({
  items: z.array(voiceItemInputSchema).default([]),
  POGContacto: nullableString,
  POGCorreo1: nullableString,
  POGCorreo2: nullableString,
  POGFechaCreado: nullableString,
  POGFechaEnvio: nullableString,
  POGObservaciones: nullableString,
  POGTelefono1: nullableString,
  POGTerminosNegociacion: nullableString,
  POGTerminosPago: nullableString,
  POGTerminoVenta: nullableString,
});

export type VoiceItemInput = z.infer<typeof voiceItemInputSchema>;
export type VoicePurchaseOrderInput = z.infer<
  typeof voicePurchaseOrderInputSchema
>;

// ===== Results =====

export interface ResolvedVoiceItem {
  productId: number;
  productName: string;
  quantity: number;
  spokenText: string;
  unitPrice: number;
}

export interface FailedVoiceItem {
  /** Position in the spoken list, so the UI can key messages. */
  index: number;
  reason: string;
  spokenText: string;
}

export type VoiceValidationOutcome =
  | {
      failed: FailedVoiceItem[];
      header: CreatePurchaseOrderHeaderDto;
      status: "ok";
      valid: ResolvedVoiceItem[];
    }
  | { failed: FailedVoiceItem[]; status: "no_valid_items" }
  | { headerErrors: Record<string, string[]>; status: "header_invalid" }
  | { status: "no_items" };

// ===== Header =====

/**
 * Builds the header DTO from the model's input. Server-owned fields (supplier,
 * type, parent, city) are always overwritten — the prompt is not an
 * authorization boundary.
 */
export function buildVoiceHeader(
  input: VoicePurchaseOrderInput,
  ctx: VoiceValidationContext,
):
  | { data: CreatePurchaseOrderHeaderDto; ok: true }
  | { fields: Record<string, string[]>; ok: false } {
  const createdDate = resolveCreatedDate(
    blankToNull(input.POGFechaCreado),
    ctx.period,
    ctx.todayIso,
  );
  if (!createdDate.ok) {
    return { fields: { POGFechaCreado: [createdDate.error] }, ok: false };
  }

  const body = {
    POGCiudadId: null,
    POGContacto: input.POGContacto,
    POGCorreo1: blankToNull(input.POGCorreo1) ?? ctx.supplier.email,
    POGCorreo2: blankToNull(input.POGCorreo2),
    POGFechaCreado: createdDate.value,
    POGFechaEnvio: input.POGFechaEnvio,
    POGObservaciones: input.POGObservaciones,
    POGParentPurchaseOrderId: null,
    POGProveedorId: ctx.supplier.id,
    POGTelefono1: normalizePhone(input.POGTelefono1),
    POGTerminosNegociacion: input.POGTerminosNegociacion,
    POGTerminosPago: input.POGTerminosPago,
    POGTerminoVenta: input.POGTerminoVenta,
    POGTipo: TipoPurchaseOrder.MAIN,
  };

  const parsed = crearPurchaseOrderHeaderSchema.safeParse(body);
  if (!parsed.success) {
    return { fields: issuesToFields(parsed.error.issues), ok: false };
  }
  return { data: parsed.data, ok: true };
}

// ===== Items =====

/**
 * Classifies one spoken item. Item failures are final: re-asking the model
 * cannot invent a price the speaker never said.
 */
export function classifyVoiceItem(
  item: VoiceItemInput,
  index: number,
  ctx: VoiceValidationContext,
): { failed: FailedVoiceItem; ok: false } | { item: ResolvedVoiceItem; ok: true } {
  const label = quoteSpoken(item.spokenText, index);
  const fail = (reason: string) => ({
    failed: { index, reason: `${label}: ${reason}`, spokenText: item.spokenText },
    ok: false as const,
  });

  if (item.matchStatus === "ambiguous") {
    const names = item.candidateProductIds
      .map((id) => ctx.productsById.get(id)?.name)
      .filter((name): name is string => Boolean(name));
    return fail(
      names.length > 0
        ? `matches several products (${names.join(", ")}). Be more specific.`
        : "matches several products. Be more specific.",
    );
  }

  const product =
    item.matchStatus === "matched" && item.productId !== null
      ? ctx.productsById.get(item.productId)
      : undefined;
  if (!product) {
    return fail(
      `no product with that name for ${ctx.supplier.countryName}. Check the name or be more specific.`,
    );
  }

  const { quantity } = item;
  // A spoken price of zero is treated as "not given": the order's unit price
  // becomes the inventory cost, so a 0 here is almost always a missed price.
  const unitPrice =
    item.unitPrice !== null && item.unitPrice > 0 ? item.unitPrice : null;
  if (quantity === null && unitPrice === null) {
    return fail("quantity and unit price were not mentioned.");
  }
  if (quantity === null) return fail("quantity was not mentioned.");
  if (unitPrice === null) return fail("unit price was not mentioned.");

  const parsed = agregarPurchaseOrderItemSchema.safeParse({
    POUCantidad: quantity,
    POUDescripcion: "",
    POUInvcaruniId: product.id,
    POUValorUnitario: unitPrice,
  });
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid item.");
  }

  return {
    item: {
      productId: product.id,
      productName: product.name,
      quantity,
      spokenText: item.spokenText,
      unitPrice,
    },
    ok: true,
  };
}

/**
 * Validates the model's tool input. Header problems are returned for a retry;
 * item problems are final and reported back to the user.
 */
export function validateVoicePurchaseOrder(
  input: VoicePurchaseOrderInput,
  ctx: VoiceValidationContext,
): VoiceValidationOutcome {
  const header = buildVoiceHeader(input, ctx);
  if (!header.ok) {
    return { headerErrors: header.fields, status: "header_invalid" };
  }

  if (input.items.length === 0) return { status: "no_items" };

  const valid: ResolvedVoiceItem[] = [];
  const failed: FailedVoiceItem[] = [];
  input.items.forEach((item, index) => {
    const result = classifyVoiceItem(item, index, ctx);
    if (result.ok) valid.push(result.item);
    else failed.push(result.failed);
  });

  if (valid.length === 0) return { failed, status: "no_valid_items" };
  return { failed, header: header.data, status: "ok", valid };
}
