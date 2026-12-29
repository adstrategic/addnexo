import { prisma } from "@repo/db";

import type { Period } from "../../period/period.service.js";
import type { ResolvedMainItem } from "../../purchase-order/purchase-order.service.js";
import type { CreatePurchaseOrderHeaderDto } from "../../purchase-order/purchase-order.validator.js";

import {
  EntityNotFoundError,
  EntityValidationError,
  FieldValidationError,
  ServiceUnavailableError,
} from "../../../errors/EntityErrors.js";
import { runAgenticToolLoop } from "../../../lib/ai/agentic-runner.js";
import { isAnthropicConfigured } from "../../../lib/ai/anthropic.js";
import { getOrganizationToday } from "../../../lib/organization-clock.js";
import {
  type RunExtraction,
  runSingleToolExtraction,
} from "../shared/voice-extraction.js";
import { failedItemsToFields } from "../shared/voice-text.js";
import {
  validateVoicePurchaseOrder,
  type VoiceProduct,
  voicePurchaseOrderInputSchema,
  type VoiceSupplier,
  type VoiceValidationContext,
} from "./purchase-order.voice.logic.js";
import {
  buildPurchaseOrderVoicePrompt,
  SUBMIT_PURCHASE_ORDER_TOOL,
} from "./purchase-order.voice.prompt.js";

// The whole country catalog goes into the prompt. Past this size the list
// stops being a reliable thing to pick from, so fail loudly instead of
// silently truncating (the user would get "not found" for real products).
export const MAX_PROMPT_PRODUCTS = 600;

// Mirrors the product selector in the purchase order form.
const EXCLUDED_GRUPO_NRO = 999;

export interface VoicePurchaseOrderParams {
  organizationId: string;
  period: Period;
  proveedorId: number;
  transcript: string;
  usuario: string;
}

export interface VoicePurchaseOrderResult {
  addedItems: {
    productName: string;
    quantity: number;
    spokenText: string;
    unitPrice: number;
  }[];
  failedItems: { reason: string; spokenText: string }[];
  purchaseOrder: { POGNro: number; POGOrgSecuencia: number };
}

export interface VoicePurchaseOrderDeps {
  createPurchaseOrderWithItems: (
    header: CreatePurchaseOrderHeaderDto,
    items: ResolvedMainItem[],
    organizationId: string,
    usuario: string,
  ) => Promise<{ POGNro: number; POGOrgSecuencia: number }>;
  isAnthropicConfigured: () => boolean;
  /** Returns at most `limit` products of the country. */
  loadProducts: (
    organizationId: string,
    paisId: number,
    limit: number,
  ) => Promise<VoiceProduct[]>;
  loadSupplier: (
    organizationId: string,
    proveedorId: number,
  ) => Promise<null | VoiceSupplier>;
  runExtraction: RunExtraction;
  /** Today's civil date, YYYY-MM-DD, in the business timezone. */
  today: (organizationId: string) => Promise<string>;
}

export const defaultVoicePurchaseOrderDeps: VoicePurchaseOrderDeps = {
  // Imported lazily: the purchase order service pulls in the BullMQ queue,
  // which opens a Redis connection at import time.
  createPurchaseOrderWithItems: async (...args) => {
    const service = await import(
      "../../purchase-order/purchase-order.service.js"
    );
    return service.createPurchaseOrderWithItems(...args);
  },
  isAnthropicConfigured,
  loadProducts: async (organizationId, paisId, limit) => {
    const rows = await prisma.invcaruni.findMany({
      orderBy: { CKDescripcion: "asc" },
      select: {
        CKDescripcion: true,
        CKId: true,
        unidadDeMedida: { select: { UMNombre: true } },
      },
      take: limit,
      where: {
        CKOrganizationId: organizationId,
        CKOrigenId: paisId,
        grupo: { GNro: { not: EXCLUDED_GRUPO_NRO } },
      },
    });
    return rows.map((r) => ({
      id: r.CKId,
      name: r.CKDescripcion,
      unit: r.unidadDeMedida.UMNombre,
    }));
  },
  loadSupplier: async (organizationId, proveedorId) => {
    const row = await prisma.mproved.findFirst({
      select: {
        ciudad: {
          select: {
            estado: { select: { pais: { select: { id: true, nombre: true } } } },
          },
        },
        MPCorreo1: true,
        MPDescripcion: true,
        MPId: true,
      },
      where: { MPId: proveedorId, MPOrganizationId: organizationId },
    });
    if (!row) return null;
    return {
      countryName: row.ciudad.estado.pais.nombre,
      email: row.MPCorreo1,
      id: row.MPId,
      name: row.MPDescripcion,
      paisId: row.ciudad.estado.pais.id,
    };
  },
  runExtraction: runAgenticToolLoop,
  today: (organizationId) => getOrganizationToday(organizationId),
};

/**
 * Loads what the speaker can refer to: the supplier (scoped to the org) and
 * the products of the supplier's country. Shared by the audio route, which
 * uses the product names as a transcription hint.
 */
export async function loadVoicePurchaseOrderContext(
  organizationId: string,
  proveedorId: number,
  deps: VoicePurchaseOrderDeps = defaultVoicePurchaseOrderDeps,
): Promise<{ products: VoiceProduct[]; supplier: VoiceSupplier }> {
  const supplier = await deps.loadSupplier(organizationId, proveedorId);
  if (!supplier) {
    throw new EntityNotFoundError(
      "Supplier not found or does not belong to organization",
    );
  }

  const products = await deps.loadProducts(
    organizationId,
    supplier.paisId,
    MAX_PROMPT_PRODUCTS + 1,
  );
  if (products.length === 0) {
    throw new EntityValidationError(
      `No products are registered for ${supplier.countryName}, the supplier's country.`,
    );
  }
  if (products.length > MAX_PROMPT_PRODUCTS) {
    throw new EntityValidationError(
      `${supplier.countryName} has more than ${String(MAX_PROMPT_PRODUCTS)} products, which is too many for voice ordering. Use the form instead.`,
    );
  }

  return { products, supplier };
}

/**
 * Turns a transcript into a DRAFT MAIN purchase order for a fixed supplier.
 *
 * Claude picks products from the supplier country's catalog and reports what
 * it could not match. The server validates everything, saves the items that
 * resolved (header + items in one transaction) and returns the ones that did
 * not, so the user learns exactly what to repeat. Nothing is written when no
 * item resolves.
 */
export async function createPurchaseOrderFromVoice(
  params: VoicePurchaseOrderParams,
  deps: VoicePurchaseOrderDeps = defaultVoicePurchaseOrderDeps,
  preloaded?: { products: VoiceProduct[]; supplier: VoiceSupplier },
): Promise<VoicePurchaseOrderResult> {
  if (!deps.isAnthropicConfigured()) {
    throw new ServiceUnavailableError(
      "Create by voice requires ANTHROPIC_API_KEY to be configured on the server.",
    );
  }

  const { products, supplier } =
    preloaded ??
    (await loadVoicePurchaseOrderContext(
      params.organizationId,
      params.proveedorId,
      deps,
    ));

  const todayIso = await deps.today(params.organizationId);
  const ctx: VoiceValidationContext = {
    period: params.period,
    productsById: new Map(products.map((p) => [p.id, p])),
    supplier,
    todayIso,
  };

  const final = await runSingleToolExtraction({
    documentLabel: "purchase order",
    inputSchema: voicePurchaseOrderInputSchema,
    run: deps.runExtraction,
    system: buildPurchaseOrderVoicePrompt({
      period: params.period,
      products,
      supplier,
      todayIso,
    }),
    tool: SUBMIT_PURCHASE_ORDER_TOOL,
    transcript: params.transcript,
    validate: (input) => validateVoicePurchaseOrder(input, ctx),
  });

  switch (final.status) {
    case "header_invalid":
      throw new FieldValidationError({
        fields: final.headerErrors,
        message: "No purchase order was created. Some order details are invalid.",
        statusCode: 400,
      });
    case "no_items":
      throw new EntityValidationError(
        "No items were mentioned. Say each product with its quantity and price.",
      );
    case "no_valid_items":
      throw new FieldValidationError({
        fields: failedItemsToFields(final.failed),
        message: "No purchase order was created. None of the items could be added.",
        statusCode: 400,
      });
    case "ok": {
      const purchaseOrder = await deps.createPurchaseOrderWithItems(
        final.header,
        final.valid.map((item) => ({
          POUCantidad: item.quantity,
          POUInvcaruniId: item.productId,
          POUValorUnitario: item.unitPrice,
        })),
        params.organizationId,
        params.usuario,
      );
      return {
        addedItems: final.valid.map((item) => ({
          productName: item.productName,
          quantity: item.quantity,
          spokenText: item.spokenText,
          unitPrice: item.unitPrice,
        })),
        failedItems: final.failed.map((f) => ({
          reason: f.reason,
          spokenText: f.spokenText,
        })),
        purchaseOrder,
      };
    }
  }
}
