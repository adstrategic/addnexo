import { prisma } from "@repo/db";

import type {
  createDispatchOrderWithItems as CreateDispatchOrderWithItemsFn,
  VoiceDispatchItemOutcome,
} from "../../dispatch-order/dispatch-order.service.js";
import type { Period } from "../../period/period.service.js";

import {
  EntityNotFoundError,
  EntityValidationError,
  FieldValidationError,
  ServiceUnavailableError,
} from "../../../errors/EntityErrors.js";
import { runAgenticToolLoop } from "../../../lib/ai/agentic-runner.js";
import { isAnthropicConfigured } from "../../../lib/ai/anthropic.js";
import { getOrganizationToday } from "../../../lib/organization-clock.js";
import { getDefaultWarehouse } from "../../../lib/warehouse.js";
import { buildPeriodLabel } from "../../period/period.service.js";
import {
  type RunExtraction,
  runSingleToolExtraction,
} from "../shared/voice-extraction.js";
import { failedItemsToFields } from "../shared/voice-text.js";
import {
  type FailedVoiceDispatchItem,
  validateVoiceDispatchOrder,
  type VoiceClient,
  type VoiceDispatchContext,
  voiceDispatchOrderInputSchema,
  type VoiceStockProduct,
  type VoiceVendor,
} from "./dispatch-order.voice.logic.js";
import {
  buildDispatchOrderVoicePrompt,
  SUBMIT_DISPATCH_ORDER_TOOL,
} from "./dispatch-order.voice.prompt.js";

// The whole in-stock list goes into the prompt; past this size it stops being
// a reliable thing to pick from, so fail loudly instead of truncating.
export const MAX_PROMPT_STOCK_PRODUCTS = 600;

// Mirrors the product selector in the dispatch order form.
const EXCLUDED_GRUPO_NRO = 999;

export interface VoiceDispatchOrderParams {
  clienteId: number;
  organizationId: string;
  period: Period;
  transcript: string;
  usuario: string;
}

export interface VoiceDispatchOrderResult {
  addedItems: {
    lots: { cantidad: number; lote: string; nroDocumento: string }[];
    mode: "AUTOMATICO" | "MANUAL";
    productName: string;
    quantity: number;
    spokenText: string;
    unitPrice: number;
  }[];
  dispatchOrder: { DOGNro: number; DOGOrgSecuencia: number };
  failedItems: { reason: string; spokenText: string }[];
}

export interface VoiceDispatchContextData {
  client: VoiceClient;
  products: VoiceStockProduct[];
  vendors: VoiceVendor[];
}

export interface VoiceDispatchOrderDeps {
  createDispatchOrderWithItems: typeof CreateDispatchOrderWithItemsFn;
  isAnthropicConfigured: () => boolean;
  loadClient: (
    organizationId: string,
    clienteId: number,
  ) => Promise<null | VoiceClient>;
  /**
   * Returns at most `limit` products with stock in the default warehouse in
   * `period` — only that month's records count.
   */
  loadStockProducts: (
    organizationId: string,
    period: Period,
    limit: number,
  ) => Promise<VoiceStockProduct[]>;
  loadVendors: (organizationId: string) => Promise<VoiceVendor[]>;
  runExtraction: RunExtraction;
  /** Today's civil date, YYYY-MM-DD, in the business timezone. */
  today: (organizationId: string) => Promise<string>;
}

/** Lot numbers are PO numbers stored as strings; sort them numerically. */
const compareLots = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

export const defaultVoiceDispatchOrderDeps: VoiceDispatchOrderDeps = {
  // Imported lazily: the dispatch order service pulls in the BullMQ queues,
  // which open a Redis connection at import time.
  createDispatchOrderWithItems: async (...args) => {
    const service =
      await import("../../dispatch-order/dispatch-order.service.js");
    return service.createDispatchOrderWithItems(...args);
  },
  isAnthropicConfigured,
  loadClient: async (organizationId, clienteId) => {
    const row = await prisma.cltemae.findFirst({
      select: {
        CCiudadId: true,
        CCorreo1: true,
        CDireccion: true,
        CId: true,
        CRazonSocial: true,
        CTelefono1: true,
        CVendedorVId: true,
        vendedor: { select: { VNombre: true } },
      },
      where: { CId: clienteId, COrganizationId: organizationId },
    });
    if (!row) return null;
    return {
      address: row.CDireccion,
      cityId: row.CCiudadId,
      email: row.CCorreo1,
      id: row.CId,
      name: row.CRazonSocial,
      phone: row.CTelefono1,
      vendorId: row.CVendedorVId,
      vendorName: row.vendedor?.VNombre ?? null,
    };
  },
  loadStockProducts: async (organizationId, period, limit) => {
    const almacen = await getDefaultWarehouse(prisma, organizationId);
    // Same lot source the automatic allocator reads: the period's lots with
    // stock (KLExistenciaFin > 0). Closed months never count.
    const lots = await prisma.kardexLote.findMany({
      select: { KLInvcaruniId: true, KLLote: true },
      where: {
        KAlmacenId: almacen.ALId,
        KLAno: period.ano,
        KLExistenciaFin: { gt: 0 },
        KLMes: period.mes,
        KLOrganizationId: organizationId,
      },
    });
    const lotsByProduct = new Map<number, Set<string>>();
    for (const lot of lots) {
      const set = lotsByProduct.get(lot.KLInvcaruniId) ?? new Set<string>();
      set.add(lot.KLLote);
      lotsByProduct.set(lot.KLInvcaruniId, set);
    }
    if (lotsByProduct.size === 0) return [];

    const products = await prisma.invcaruni.findMany({
      orderBy: { CKDescripcion: "asc" },
      select: {
        CKDescripcion: true,
        CKId: true,
        origenPais: { select: { nombre: true } },
        unidadDeMedida: { select: { UMNombre: true } },
      },
      take: limit,
      where: {
        CKId: { in: [...lotsByProduct.keys()] },
        CKOrganizationId: organizationId,
        grupo: { GNro: { not: EXCLUDED_GRUPO_NRO } },
      },
    });
    return products.map((p) => ({
      id: p.CKId,
      lots: [...(lotsByProduct.get(p.CKId) ?? [])].sort(compareLots),
      name: p.CKDescripcion,
      origin: p.origenPais.nombre,
      unit: p.unidadDeMedida.UMNombre,
    }));
  },
  loadVendors: async (organizationId) => {
    const rows = await prisma.vendedor.findMany({
      orderBy: { VNombre: "asc" },
      select: { VId: true, VNombre: true },
      where: { VOrganizationId: organizationId },
    });
    return rows.map((v) => ({ id: v.VId, name: v.VNombre }));
  },
  runExtraction: runAgenticToolLoop,
  today: (organizationId) => getOrganizationToday(organizationId),
};

/**
 * Loads what the speaker can refer to: the client (scoped to the org), the
 * vendors, and the products with stock in the dispatch warehouse. Shared by
 * the audio route, which uses the names as a transcription hint.
 */
export async function loadVoiceDispatchContext(
  organizationId: string,
  clienteId: number,
  period: Period,
  deps: VoiceDispatchOrderDeps = defaultVoiceDispatchOrderDeps,
): Promise<VoiceDispatchContextData> {
  const client = await deps.loadClient(organizationId, clienteId);
  if (!client) {
    throw new EntityNotFoundError(
      "Customer not found or does not belong to organization",
    );
  }

  const [products, vendors] = await Promise.all([
    deps.loadStockProducts(
      organizationId,
      period,
      MAX_PROMPT_STOCK_PRODUCTS + 1,
    ),
    deps.loadVendors(organizationId),
  ]);
  if (products.length === 0) {
    throw new EntityValidationError(
      `There is no stock available to dispatch in ${buildPeriodLabel(period.mes, period.ano)}.`,
    );
  }
  if (products.length > MAX_PROMPT_STOCK_PRODUCTS) {
    throw new EntityValidationError(
      `More than ${String(MAX_PROMPT_STOCK_PRODUCTS)} products have stock, which is too many for voice ordering. Use the form instead.`,
    );
  }

  return { client, products, vendors };
}

/** Classification and allocation failures, in the order they were spoken. */
function mergeFailures(
  classified: FailedVoiceDispatchItem[],
  allocation: Extract<VoiceDispatchItemOutcome, { ok: false }>[],
  spokenTextByIndex: Map<number, string>,
): FailedVoiceDispatchItem[] {
  return [
    ...classified,
    ...allocation.map((a) => ({
      index: a.index,
      reason: a.reason,
      spokenText: spokenTextByIndex.get(a.index) ?? "",
    })),
  ].sort((a, b) => a.index - b.index);
}

/**
 * Turns a transcript into a DRAFT dispatch order for a fixed client.
 *
 * Claude picks products from the in-stock list. Items without a lot are
 * allocated automatically (oldest lot first); items with a lot use that lot.
 * Every item that can be added is saved in one transaction; the rest are
 * returned with a reason. Nothing is written when no item can be added.
 */
export async function createDispatchOrderFromVoice(
  params: VoiceDispatchOrderParams,
  deps: VoiceDispatchOrderDeps = defaultVoiceDispatchOrderDeps,
  preloaded?: VoiceDispatchContextData,
): Promise<VoiceDispatchOrderResult> {
  if (!deps.isAnthropicConfigured()) {
    throw new ServiceUnavailableError(
      "Create by voice requires ANTHROPIC_API_KEY to be configured on the server.",
    );
  }

  const { client, products, vendors } =
    preloaded ??
    (await loadVoiceDispatchContext(
      params.organizationId,
      params.clienteId,
      params.period,
      deps,
    ));

  const todayIso = await deps.today(params.organizationId);
  const ctx: VoiceDispatchContext = {
    client,
    period: params.period,
    productsById: new Map(products.map((p) => [p.id, p])),
    todayIso,
    vendorsById: new Map(vendors.map((v) => [v.id, v])),
  };

  const final = await runSingleToolExtraction({
    documentLabel: "dispatch order",
    inputSchema: voiceDispatchOrderInputSchema,
    run: deps.runExtraction,
    system: buildDispatchOrderVoicePrompt({
      client,
      period: params.period,
      products,
      todayIso,
      vendors,
    }),
    tool: SUBMIT_DISPATCH_ORDER_TOOL,
    transcript: params.transcript,
    validate: (input) => validateVoiceDispatchOrder(input, ctx),
  });

  switch (final.status) {
    case "header_invalid":
      throw new FieldValidationError({
        fields: final.headerErrors,
        message:
          "No dispatch order was created. Some order details are invalid.",
        statusCode: 400,
      });
    case "no_items":
      throw new EntityValidationError(
        "No items were mentioned. Say each product with its quantity and price.",
      );
    case "no_valid_items":
      throw new FieldValidationError({
        fields: failedItemsToFields(final.failed),
        message:
          "No dispatch order was created. None of the items could be added.",
        statusCode: 400,
      });
    case "ok":
      break;
  }

  const spokenTextByIndex = new Map(
    final.valid.map((v) => [v.index, v.spokenText]),
  );

  let created: Awaited<ReturnType<typeof CreateDispatchOrderWithItemsFn>>;
  try {
    created = await deps.createDispatchOrderWithItems(
      final.header,
      final.valid.map((item) => ({
        index: item.index,
        item: {
          DOUCantidad: item.quantity,
          DOUDescuento: item.discountPercent,
          DOUInvcaruniId: item.productId,
          DOUTieneImpuesto: item.withTax,
          DOUVrUnitario: item.unitPrice,
        },
        label: item.label,
        lote: item.lot,
        nroDocumento: item.documentNumber,
      })),
      params.organizationId,
      params.usuario,
      params.period,
    );
  } catch (err) {
    // Every item failed allocation: report those together with the items
    // that never got that far, so the user sees all the reasons at once.
    if (err instanceof FieldValidationError && err.fields) {
      throw new FieldValidationError({
        fields: {
          ...failedItemsToFields(final.failed),
          ...err.fields,
        },
        message: err.message,
        statusCode: err.statusCode,
      });
    }
    throw err;
  }

  const added = created.outcomes.filter(
    (o): o is Extract<VoiceDispatchItemOutcome, { ok: true }> => o.ok,
  );
  const allocationFailures = created.outcomes.filter(
    (o): o is Extract<VoiceDispatchItemOutcome, { ok: false }> => !o.ok,
  );
  const validByIndex = new Map(final.valid.map((v) => [v.index, v]));

  return {
    addedItems: added.map((o) => {
      const item = validByIndex.get(o.index);
      return {
        lots: o.lots,
        mode: o.mode,
        productName: item?.productName ?? "",
        quantity: item?.quantity ?? 0,
        spokenText: item?.spokenText ?? "",
        unitPrice: item?.unitPrice ?? 0,
      };
    }),
    dispatchOrder: {
      DOGNro: created.DOGNro,
      DOGOrgSecuencia: created.DOGOrgSecuencia,
    },
    failedItems: mergeFailures(
      final.failed,
      allocationFailures,
      spokenTextByIndex,
    ).map((f) => ({ reason: f.reason, spokenText: f.spokenText })),
  };
}
