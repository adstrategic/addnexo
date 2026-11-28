import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";

import type { Period } from "../../period/period.service.js";
import type {
  VoiceClient,
  VoiceStockProduct,
  VoiceVendor,
} from "./dispatch-order.voice.logic.js";

import { periodBounds } from "../shared/voice-dates.js";
import { optionalText } from "../shared/voice-tool-schema.js";

export const SUBMIT_DISPATCH_ORDER_TOOL_NAME = "submit_dispatch_order";

/**
 * Single extraction tool. Client, phone 1, email 1, city and warehouse are
 * NOT here: the server owns them. `strict` guarantees the arguments match.
 */
export const SUBMIT_DISPATCH_ORDER_TOOL: BetaTool = {
  description:
    "Submit the dispatch order the speaker described, for the client already selected in the app. Call it exactly once.",
  input_schema: {
    additionalProperties: false,
    properties: {
      DOGCondicion1: optionalText(
        "Payment condition line 1, max 40 characters.",
      ),
      DOGCondicion2: optionalText(
        "Payment condition line 2, max 40 characters.",
      ),
      DOGCondicion3: optionalText(
        "Payment condition line 3, max 40 characters.",
      ),
      DOGCorreo2: optionalText("Secondary email."),
      DOGDireccionEntrega: optionalText(
        "Delivery address only if the speaker gave one different from the client's; empty keeps the client's address.",
      ),
      DOGFechaCreado: optionalText(
        "Order date as YYYY-MM-DD only if the speaker said one; empty uses the default.",
      ),
      DOGPurchaseOrder: optionalText(
        "The client's purchase order reference, if mentioned.",
      ),
      DOGTelefono2: optionalText("Secondary phone number."),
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
            discountPercent: {
              description:
                "Discount percentage (0-100) only if the speaker gave one, else null.",
              type: ["number", "null"],
            },
            documentNumber: optionalText(
              "Document (reception) number inside the lot, only if the speaker said it.",
            ),
            lot: optionalText(
              "Lot number only if the speaker named one (e.g. 'lote 118' → '118').",
            ),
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
              description: "Quantity exactly as spoken, or null if not said.",
              type: ["number", "null"],
            },
            spokenText: {
              description:
                "The product as the speaker said it, e.g. 'lima Tahiti de Brasil'.",
              type: "string",
            },
            unitPrice: {
              description:
                "Unit sale price exactly as spoken (a number, no currency), or null if not said.",
              type: ["number", "null"],
            },
            withTax: {
              description:
                "no only if the speaker said without tax / sin IVA; yes if they said with tax; else unspecified.",
              enum: ["yes", "no", "unspecified"],
              type: "string",
            },
          },
          required: [
            "spokenText",
            "matchStatus",
            "productId",
            "candidateProductIds",
            "quantity",
            "unitPrice",
            "discountPercent",
            "withTax",
            "lot",
            "documentNumber",
          ],
          type: "object",
        },
        type: "array",
      },
      vendorId: {
        description:
          "Id from the vendor list when vendorMatchStatus is matched, else null.",
        type: ["integer", "null"],
      },
      vendorMatchStatus: {
        description:
          "not_mentioned: the speaker named no vendor. matched: they named one that is in the list. not_found: they named one that is not in the list.",
        enum: ["not_mentioned", "matched", "not_found"],
        type: "string",
      },
      vendorSpokenName: optionalText("The vendor name as spoken, if any."),
    },
    required: [
      "items",
      "vendorMatchStatus",
      "vendorId",
      "vendorSpokenName",
      "DOGFechaCreado",
      "DOGPurchaseOrder",
      "DOGCondicion1",
      "DOGCondicion2",
      "DOGCondicion3",
      "DOGTelefono2",
      "DOGCorreo2",
      "DOGDireccionEntrega",
    ],
    type: "object",
  },
  name: SUBMIT_DISPATCH_ORDER_TOOL_NAME,
  strict: true,
};

export function buildDispatchOrderVoicePrompt(params: {
  client: VoiceClient;
  period: Period;
  products: VoiceStockProduct[];
  todayIso: string;
  vendors: VoiceVendor[];
}): string {
  const { first, last } = periodBounds(params.period);
  const productLines = params.products
    .map(
      (p) =>
        `${String(p.id)} | ${p.name} | ${p.unit} | ${p.origin} | lots: ${p.lots.join(", ")}`,
    )
    .join("\n");
  const vendorLines = params.vendors
    .map((v) => `${String(v.id)} | ${v.name}`)
    .join("\n");
  const defaultVendor = params.client.vendorName
    ? `${params.client.vendorName} (used unless the speaker names another vendor)`
    : "none — the speaker must name a vendor";

  return `You turn a spoken description of a dispatch order (goods sent to a client) into a call to ${SUBMIT_DISPATCH_ORDER_TOOL_NAME}. The transcript comes from speech recognition, so expect misspellings and numbers written as words.

The client is already chosen in the app and cannot change: ${params.client.name}. Ignore any other client name the speaker mentions.
Client's default vendor: ${defaultVendor}.

Today is ${params.todayIso}. The active accounting period runs from ${first} to ${last}.

Vendors (id | name):
${vendorLines || "(none registered)"}

Products in stock (id | name | unit | origin country | lots with stock):
${productLines}

How to fill the call:
- Call ${SUBMIT_DISPATCH_ORDER_TOOL_NAME} exactly once, then stop.
- Add one item for every product the speaker mentions, even when details are missing. Never drop an item.
- Match each item only against the product list. Sizes, weights and varieties (for example "175 g") are part of the name. Tolerate small spelling or recognition differences (Taiti and Tahiti are the same word). When the same product exists from several origin countries, use the country the speaker said; if they named a lot that only one of them has, that also decides it.
- If exactly one product fits, set matchStatus "matched" and its productId. If none fits, set "not_found". If more than one fits and nothing the speaker said decides it, set "ambiguous" and list every candidate id. Never guess.
- Quantity and unitPrice must come from what was said. If either was not said, use null. Never invent or reuse another item's numbers. Convert numbers said as words into digits; a decimal comma is a decimal point.
- lot: only when the speaker named a lot for that product ("lote 118", "del lote 120"), as the bare number. Otherwise an empty string — the oldest stock is used automatically. documentNumber only if they also said a document number.
- discountPercent only when the speaker said one, otherwise null. withTax is "unspecified" unless the speaker said with or without tax.
- Vendor: set vendorMatchStatus "not_mentioned" unless the speaker named a vendor. If they did, match it against the vendor list ("matched" with its id) or use "not_found" and copy what they said into vendorSpokenName.
- Every other field is optional: use an empty string "" unless the speaker clearly gave a value. Keep free text in the language it was spoken.`;
}
