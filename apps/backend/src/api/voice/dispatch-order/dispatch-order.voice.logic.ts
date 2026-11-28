import { z } from "zod";

import type { Period } from "../../period/period.service.js";
import type { HeaderInvalidOutcome } from "../shared/voice-extraction.js";

import {
  agregarDispatchOrderItemSchema,
  type CrearDispatchOrderHeaderDto,
  crearDispatchOrderHeaderSchema,
} from "../../dispatch-order/dispatch-order.validator.js";
import { resolveCreatedDate } from "../shared/voice-dates.js";
import {
  blankToNull,
  type IndexedReason,
  issuesToFields,
  normalizePhone,
  quoteSpoken,
} from "../shared/voice-text.js";

// DispatchOrderG.DOGDireccionEntrega is VarChar(200) in the database.
const MAX_ADDRESS_LENGTH = 200;

// ===== Context the server owns =====

export interface VoiceClient {
  address: string;
  cityId: number;
  email: string;
  id: number;
  name: string;
  phone: string;
  vendorId: null | number;
  vendorName: null | string;
}

export interface VoiceVendor {
  id: number;
  name: string;
}

export interface VoiceStockProduct {
  id: number;
  /** Lot numbers (KLLote) that currently hold stock for this product. */
  lots: string[];
  name: string;
  /** Origin country name, to tell same-named products apart. */
  origin: string;
  unit: string;
}

export interface VoiceDispatchContext {
  client: VoiceClient;
  period: Period;
  productsById: Map<number, VoiceStockProduct>;
  /** Today's civil date (YYYY-MM-DD) in the business timezone. */
  todayIso: string;
  vendorsById: Map<number, VoiceVendor>;
}

// ===== Tool input (what the model sends) =====

// Optional free text arrives as "" when not said (strict tools allow only a
// few nullable fields); blank or null both mean "not said" downstream.
const nullableString = z
  .string()
  .nullable()
  .default(null)
  .transform((value) => (value?.trim() ? value : null));

export const voiceDispatchItemInputSchema = z.object({
  candidateProductIds: z.array(z.number().int()).default([]),
  discountPercent: z.number().nullable().default(null),
  documentNumber: nullableString,
  lot: nullableString,
  matchStatus: z.enum(["matched", "not_found", "ambiguous"]),
  productId: z.number().int().nullable().default(null),
  quantity: z.number().nullable().default(null),
  spokenText: z.string().default(""),
  unitPrice: z.number().nullable().default(null),
  // "yes" / "no" / "unspecified" (an enum keeps the strict schema small);
  // booleans are still accepted.
  withTax: z
    .union([z.boolean(), z.enum(["yes", "no", "unspecified"])])
    .nullable()
    .default(null)
    .transform((value) =>
      value === "yes"
        ? true
        : value === "no"
          ? false
          : value === "unspecified"
            ? null
            : value,
    ),
});

export const voiceDispatchOrderInputSchema = z.object({
  DOGCondicion1: nullableString,
  DOGCondicion2: nullableString,
  DOGCondicion3: nullableString,
  DOGCorreo2: nullableString,
  DOGDireccionEntrega: nullableString,
  DOGFechaCreado: nullableString,
  DOGPurchaseOrder: nullableString,
  DOGTelefono2: nullableString,
  items: z.array(voiceDispatchItemInputSchema).default([]),
  vendorId: z.number().int().nullable().default(null),
  vendorMatchStatus: z
    .enum(["not_mentioned", "matched", "not_found"])
    .default("not_mentioned"),
  vendorSpokenName: nullableString,
});

export type VoiceDispatchItemInput = z.infer<
  typeof voiceDispatchItemInputSchema
>;
export type VoiceDispatchOrderInput = z.infer<
  typeof voiceDispatchOrderInputSchema
>;

// ===== Results =====

export interface ResolvedVoiceDispatchItem {
  discountPercent: number;
  documentNumber: null | string;
  index: number;
  /** Quoted spoken text, used to prefix allocation failures. */
  label: string;
  /** Lot the user named; null → automatic (FIFO) allocation. */
  lot: null | string;
  productId: number;
  productName: string;
  quantity: number;
  spokenText: string;
  unitPrice: number;
  withTax: boolean;
}

export interface FailedVoiceDispatchItem extends IndexedReason {
  spokenText: string;
}

export type VoiceDispatchOutcome =
  | HeaderInvalidOutcome
  | {
      failed: FailedVoiceDispatchItem[];
      header: CrearDispatchOrderHeaderDto;
      status: "ok";
      valid: ResolvedVoiceDispatchItem[];
    }
  | { failed: FailedVoiceDispatchItem[]; status: "no_valid_items" }
  | { status: "no_items" };

// ===== Header =====

// Header fields copied from the selected client. When one is invalid, the
// client record needs fixing — asking the model again cannot help.
const CLIENT_OWNED_FIELDS = new Set([
  "DOGCiudadId",
  "DOGClienteId",
  "DOGCorreo1",
  "DOGTelefono1",
]);

const CLIENT_FIELD_LABELS: Record<string, string> = {
  DOGCiudadId: "city",
  DOGClienteId: "record",
  DOGCorreo1: "email",
  DOGTelefono1: "phone",
};

type HeaderResult =
  | { data: CrearDispatchOrderHeaderDto; ok: true }
  | { fields: Record<string, string[]>; ok: false; retryable: boolean };

function resolveVendor(
  input: VoiceDispatchOrderInput,
  ctx: VoiceDispatchContext,
): HeaderResult | { ok: true; vendorId: number } {
  if (input.vendorMatchStatus === "matched") {
    if (input.vendorId !== null && ctx.vendorsById.has(input.vendorId)) {
      return { ok: true, vendorId: input.vendorId };
    }
    return {
      fields: {
        DOGVendedorId: ["vendorId must be an id from the vendor list."],
      },
      ok: false,
      retryable: true,
    };
  }
  if (input.vendorMatchStatus === "not_found") {
    const spoken = blankToNull(input.vendorSpokenName);
    return {
      fields: {
        DOGVendedorId: [
          spoken
            ? `Vendor “${spoken}” was not found. Say the vendor's name as registered.`
            : "The vendor you named was not found. Say the vendor's name as registered.",
        ],
      },
      ok: false,
      retryable: false,
    };
  }
  if (ctx.client.vendorId !== null) {
    return { ok: true, vendorId: ctx.client.vendorId };
  }
  return {
    fields: {
      DOGVendedorId: [
        "No vendor: this client has no default vendor. Say the vendor's name.",
      ],
    },
    ok: false,
    retryable: false,
  };
}

/**
 * Builds the header DTO. Client-owned fields (client, phone 1, email 1, city)
 * always come from the selected client — the prompt is not an authorization
 * boundary. The vendor is the one the speaker named, else the client's.
 */
export function buildVoiceDispatchHeader(
  input: VoiceDispatchOrderInput,
  ctx: VoiceDispatchContext,
): HeaderResult {
  const vendor = resolveVendor(input, ctx);
  if (!("vendorId" in vendor)) return vendor;

  const createdDate = resolveCreatedDate(
    blankToNull(input.DOGFechaCreado),
    ctx.period,
    ctx.todayIso,
  );
  if (!createdDate.ok) {
    return {
      fields: { DOGFechaCreado: [createdDate.error] },
      ok: false,
      retryable: true,
    };
  }

  const address =
    blankToNull(input.DOGDireccionEntrega) ?? blankToNull(ctx.client.address);

  const body = {
    DOGCiudadId: ctx.client.cityId,
    DOGClienteId: ctx.client.id,
    // Stored as "" when not said, exactly like the form does.
    DOGCondicion1: blankToNull(input.DOGCondicion1) ?? "",
    DOGCondicion2: blankToNull(input.DOGCondicion2) ?? "",
    DOGCondicion3: blankToNull(input.DOGCondicion3) ?? "",
    DOGCorreo1: ctx.client.email.trim(),
    DOGCorreo2: blankToNull(input.DOGCorreo2),
    DOGDireccionEntrega: (address ?? "").slice(0, MAX_ADDRESS_LENGTH),
    DOGFechaCreado: createdDate.value,
    DOGPurchaseOrder: blankToNull(input.DOGPurchaseOrder),
    DOGTelefono1: normalizePhone(ctx.client.phone) ?? "",
    DOGTelefono2: normalizePhone(input.DOGTelefono2),
    DOGVendedorId: vendor.vendorId,
  };

  const parsed = crearDispatchOrderHeaderSchema.safeParse(body);
  if (parsed.success) return { data: parsed.data, ok: true };

  const fields = issuesToFields(parsed.error.issues);
  const clientKeys = Object.keys(fields).filter((k) =>
    CLIENT_OWNED_FIELDS.has(k),
  );
  if (clientKeys.length === 0) {
    return { fields, ok: false, retryable: true };
  }
  // Rewrite client-owned errors so the user knows to fix the client record.
  for (const key of clientKeys) {
    fields[key] = (fields[key] ?? []).map(
      (message) =>
        `The client's ${CLIENT_FIELD_LABELS[key] ?? key} is invalid (${message}). Update the client and try again.`,
    );
  }
  return { fields, ok: false, retryable: false };
}

// ===== Items =====

/** "lote 118", "Lot 118" → "118". */
export function normalizeLot(value: null | string): null | string {
  const raw = blankToNull(value);
  if (!raw) return null;
  return blankToNull(raw.replace(/^(lote|lot)\b[\s.:#-]*/i, ""));
}

/**
 * Classifies one spoken item. Failures here are final: re-asking the model
 * cannot invent a missing price. Stock is checked later, during allocation.
 */
export function classifyVoiceDispatchItem(
  item: VoiceDispatchItemInput,
  index: number,
  ctx: VoiceDispatchContext,
):
  | { failed: FailedVoiceDispatchItem; ok: false }
  | { item: ResolvedVoiceDispatchItem; ok: true } {
  const label = quoteSpoken(item.spokenText, index);
  const fail = (reason: string) => ({
    failed: {
      index,
      reason: `${label}: ${reason}`,
      spokenText: item.spokenText,
    },
    ok: false as const,
  });

  if (item.matchStatus === "ambiguous") {
    const names = item.candidateProductIds
      .map((id) => ctx.productsById.get(id))
      .filter((p): p is VoiceStockProduct => Boolean(p))
      .map((p) => `${p.name} (${p.origin})`);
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
      "no product with that name among products in stock. Check the name or be more specific.",
    );
  }

  const { quantity } = item;
  // A spoken price of zero is treated as "not given".
  const unitPrice =
    item.unitPrice !== null && item.unitPrice > 0 ? item.unitPrice : null;
  if (quantity === null && unitPrice === null) {
    return fail("quantity and unit price were not mentioned.");
  }
  if (quantity === null) return fail("quantity was not mentioned.");
  if (unitPrice === null) return fail("unit price was not mentioned.");

  const discountPercent = item.discountPercent ?? 0;
  if (discountPercent < 0 || discountPercent > 100) {
    return fail("discount must be between 0 and 100%.");
  }

  const lot = normalizeLot(item.lot);
  if (lot && !product.lots.includes(lot)) {
    return fail(`lot ${lot} has no stock for ${product.name}.`);
  }
  const documentNumber = lot ? blankToNull(item.documentNumber) : null;
  const withTax = item.withTax ?? true; // The form's default.

  const parsed = agregarDispatchOrderItemSchema.safeParse({
    DOUCantidad: quantity,
    DOUDescuento: discountPercent,
    DOUInvcaruniId: product.id,
    DOULote: lot,
    DOUModoSalida: lot ? "MANUAL" : "AUTOMATICO",
    DOUNroDocumento: documentNumber,
    DOUTieneImpuesto: withTax,
    DOUVrUnitario: unitPrice,
  });
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "invalid item.");
  }

  return {
    item: {
      discountPercent,
      documentNumber,
      index,
      label,
      lot,
      productId: product.id,
      productName: product.name,
      quantity,
      spokenText: item.spokenText,
      unitPrice,
      withTax,
    },
    ok: true,
  };
}

/**
 * Validates the model's tool input. Retryable header problems go back to the
 * model; item problems are final and reported to the user.
 */
export function validateVoiceDispatchOrder(
  input: VoiceDispatchOrderInput,
  ctx: VoiceDispatchContext,
): VoiceDispatchOutcome {
  const header = buildVoiceDispatchHeader(input, ctx);
  if (!header.ok) {
    return {
      headerErrors: header.fields,
      retryable: header.retryable,
      status: "header_invalid",
    };
  }

  if (input.items.length === 0) return { status: "no_items" };

  const valid: ResolvedVoiceDispatchItem[] = [];
  const failed: FailedVoiceDispatchItem[] = [];
  input.items.forEach((item, index) => {
    const result = classifyVoiceDispatchItem(item, index, ctx);
    if (result.ok) valid.push(result.item);
    else failed.push(result.failed);
  });

  if (valid.length === 0) return { failed, status: "no_valid_items" };
  return { failed, header: header.data, status: "ok", valid };
}
