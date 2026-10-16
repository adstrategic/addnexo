import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";

import type { Period } from "../../period/period.service.js";
import type { VoiceProduct, VoiceSupplier } from "./purchase-order.voice.logic.js";

import { periodBounds } from "../shared/voice-dates.js";
import { optionalText } from "../shared/voice-tool-schema.js";

export const SUBMIT_PURCHASE_ORDER_TOOL_NAME = "submit_purchase_order";


/**
 * Single extraction tool. Supplier, order type, parent order and city are NOT
 * here: the server owns them. `strict` guarantees the arguments match.
 */
export const SUBMIT_PURCHASE_ORDER_TOOL: BetaTool = {
  description:
    "Submit the purchase order the speaker described, for the supplier already selected in the app. Call it exactly once.",
  input_schema: {
    additionalProperties: false,
    properties: {
      items: {
        description: "One entry per product the speaker mentioned, in order.",
        items: {
          additionalProperties: false,
          properties: {
            candidateProductIds: {
              description:
                "When matchStatus is ambiguous: the ids of every product that could fit. Otherwise empty.",
              items: { type: "integer" },
              type: "array",
            },
            matchStatus: {
              description:
                "matched: exactly one product in the list fits. not_found: none fits. ambiguous: more than one fits.",
              enum: ["matched", "not_found", "ambiguous"],
              type: "string",
            },
            productId: {
              description: "Id from the product list when matched, else null.",
              type: ["integer", "null"],
            },
            quantity: {
              description:
                "Ordered quantity exactly as spoken, or null if not said.",
              type: ["number", "null"],
            },
            spokenText: {
              description:
                "The product as the speaker said it, e.g. 'lima Tahiti 175 g'.",
              type: "string",
            },
            unitPrice: {
              description:
                "Unit price exactly as spoken (a number, no currency), or null if not said.",
              type: ["number", "null"],
            },
          },
          required: [
            "spokenText",
            "matchStatus",
            "productId",
            "candidateProductIds",
            "quantity",
            "unitPrice",
          ],
          type: "object",
        },
        type: "array",
      },
      POGContacto: optionalText("Contact person, max 100 characters."),
      POGCorreo1: optionalText(
        "Primary email only if the speaker dictated a different one; empty keeps the supplier's email.",
      ),
      POGCorreo2: optionalText("Secondary email."),
      POGFechaCreado: optionalText(
        "Order date as YYYY-MM-DD only if the speaker said one; empty uses the default.",
      ),
      POGFechaEnvio: optionalText(
        "Ship date or shipping window as free text, max 150 characters.",
      ),
      POGObservaciones: optionalText("Notes, max 255 characters."),
      POGTelefono1: optionalText("Phone number, digits with optional +."),
      POGTerminosNegociacion: optionalText(
        "Negotiation terms, max 50 characters.",
      ),
      POGTerminosPago: optionalText("Payment terms, max 50 characters."),
      POGTerminoVenta: optionalText(
        "Sale term (e.g. FOB, CIF), max 50 characters.",
      ),
    },
    required: [
      "items",
      "POGFechaCreado",
      "POGCorreo1",
      "POGCorreo2",
      "POGTelefono1",
      "POGContacto",
      "POGObservaciones",
      "POGFechaEnvio",
      "POGTerminosPago",
      "POGTerminoVenta",
      "POGTerminosNegociacion",
    ],
    type: "object",
  },
  name: SUBMIT_PURCHASE_ORDER_TOOL_NAME,
  strict: true,
};

export function buildPurchaseOrderVoicePrompt(params: {
  period: Period;
  products: VoiceProduct[];
  supplier: VoiceSupplier;
  todayIso: string;
}): string {
  const { first, last } = periodBounds(params.period);
  const productLines = params.products
    .map((p) => `${String(p.id)} | ${p.name} | ${p.unit}`)
    .join("\n");

  return `You turn a spoken description of a purchase order into a call to ${SUBMIT_PURCHASE_ORDER_TOOL_NAME}. The transcript comes from speech recognition, so expect misspellings and numbers written as words.

The supplier is already chosen in the app and cannot change: ${params.supplier.name} (${params.supplier.countryName}). Ignore any other supplier name the speaker mentions.

Today is ${params.todayIso}. The active accounting period runs from ${first} to ${last}.

Products available from ${params.supplier.countryName} (id | name | unit):
${productLines}

How to fill the call:
- Call ${SUBMIT_PURCHASE_ORDER_TOOL_NAME} exactly once, then stop.
- Add one item for every product the speaker mentions, even when details are missing. Never drop an item.
- Match each item only against the list above. Sizes, weights and varieties (for example "175 g") are part of the product name, so use them to choose. Tolerate small spelling or recognition differences (Taiti and Tahiti are the same word).
- If exactly one product fits, set matchStatus "matched" and its productId. If none fits, set "not_found". If more than one fits and the speaker did not say enough to choose, set "ambiguous" and list every candidate id. Never guess.
- Quantity and unitPrice must come from what was said. If either was not said, use null. Never invent or reuse another item's numbers. Convert numbers said as words into digits; a decimal comma is a decimal point.
- Every other field is optional: use an empty string "" unless the speaker clearly gave a value. Keep free text in the language it was spoken.`;
}
