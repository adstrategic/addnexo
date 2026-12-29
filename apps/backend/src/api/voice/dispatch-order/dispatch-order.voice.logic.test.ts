import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AgenticRunResult } from "../../../lib/ai/agentic-runner.js";
import type { VoiceDispatchItemOutcome } from "../../dispatch-order/dispatch-order.service.js";

import { FieldValidationError } from "../../../errors/EntityErrors.js";
import {
  normalizeLot,
  validateVoiceDispatchOrder,
  type VoiceClient,
  type VoiceDispatchContext,
  type VoiceDispatchItemInput,
  type VoiceDispatchOrderInput,
  type VoiceStockProduct,
  type VoiceVendor,
} from "./dispatch-order.voice.logic.js";
import {
  createDispatchOrderFromVoice,
  type VoiceDispatchOrderDeps,
} from "./dispatch-order.voice.service.js";

const JULY = { ano: 26, mes: 7 };

const CLIENT: VoiceClient = {
  address: "Calle 10 # 4-21",
  cityId: 55,
  email: "compras@fruver.co",
  id: 9,
  name: "Fruver La 10",
  phone: "+57 300 123 4567",
  vendorId: 3,
  vendorName: "Ana Gómez",
};

const VENDORS: VoiceVendor[] = [
  { id: 3, name: "Ana Gómez" },
  { id: 4, name: "Luis Pérez" },
];

const LIME_MX: VoiceStockProduct = {
  id: 201,
  lots: ["118", "120"],
  name: "LIMA TAHITI 175G",
  origin: "Mexico",
  unit: "CAJA",
};
const LIME_BR: VoiceStockProduct = {
  id: 202,
  lots: ["131"],
  name: "LIMA TAHITI 175G",
  origin: "Brasil",
  unit: "CAJA",
};
const MANGO: VoiceStockProduct = {
  id: 203,
  lots: ["125"],
  name: "MANGO ATAULFO",
  origin: "Mexico",
  unit: "CAJA",
};

function ctx(
  overrides: Partial<VoiceDispatchContext> = {},
): VoiceDispatchContext {
  return {
    client: CLIENT,
    period: JULY,
    productsById: new Map(
      [LIME_MX, LIME_BR, MANGO].map((p) => [p.id, p] as const),
    ),
    todayIso: "2026-07-15",
    vendorsById: new Map(VENDORS.map((v) => [v.id, v] as const)),
    ...overrides,
  };
}

function item(
  overrides: Partial<VoiceDispatchItemInput> = {},
): VoiceDispatchItemInput {
  return {
    candidateProductIds: [],
    discountPercent: null,
    documentNumber: null,
    lot: null,
    matchStatus: "matched",
    productId: LIME_MX.id,
    quantity: 10,
    spokenText: "lima Tahiti de México",
    unitPrice: 30,
    withTax: null,
    ...overrides,
  };
}

function input(
  overrides: Partial<VoiceDispatchOrderInput> = {},
): VoiceDispatchOrderInput {
  return {
    DOGCondicion1: null,
    DOGCondicion2: null,
    DOGCondicion3: null,
    DOGCorreo2: null,
    DOGDireccionEntrega: null,
    DOGFechaCreado: null,
    DOGPurchaseOrder: null,
    DOGTelefono2: null,
    items: [item()],
    vendorId: null,
    vendorMatchStatus: "not_mentioned",
    vendorSpokenName: null,
    ...overrides,
  };
}

void describe("normalizeLot", () => {
  void it("strips a spoken 'lote' / 'lot' prefix", () => {
    assert.equal(normalizeLot("lote 118"), "118");
    assert.equal(normalizeLot("Lot #120"), "120");
    assert.equal(normalizeLot("118"), "118");
    assert.equal(normalizeLot("  "), null);
  });
});

void describe("validateVoiceDispatchOrder — header", () => {
  void it("copies client fields and the client's vendor", () => {
    const outcome = validateVoiceDispatchOrder(input(), ctx());
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.header.DOGClienteId, CLIENT.id);
    assert.equal(outcome.header.DOGCiudadId, CLIENT.cityId);
    assert.equal(outcome.header.DOGCorreo1, CLIENT.email);
    assert.equal(outcome.header.DOGTelefono1, "+573001234567");
    assert.equal(outcome.header.DOGDireccionEntrega, CLIENT.address);
    assert.equal(outcome.header.DOGVendedorId, CLIENT.vendorId);
  });

  void it("uses a vendor the speaker named over the client's", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ vendorId: 4, vendorMatchStatus: "matched" }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.header.DOGVendedorId, 4);
  });

  void it("fails without retry when the client has no vendor and none was named", () => {
    const outcome = validateVoiceDispatchOrder(
      input(),
      ctx({ client: { ...CLIENT, vendorId: null, vendorName: null } }),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.equal(outcome.retryable, false);
    assert.match(outcome.headerErrors.DOGVendedorId?.[0] ?? "", /No vendor/);
  });

  void it("reports a named vendor that is not registered", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ vendorMatchStatus: "not_found", vendorSpokenName: "Carlos" }),
      ctx(),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.equal(outcome.retryable, false);
    assert.match(outcome.headerErrors.DOGVendedorId?.[0] ?? "", /“Carlos”/);
  });

  void it("flags an invalid client phone as a client-record problem", () => {
    const outcome = validateVoiceDispatchOrder(
      input(),
      ctx({ client: { ...CLIENT, phone: "n/a" } }),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.equal(outcome.retryable, false);
    assert.match(
      outcome.headerErrors.DOGTelefono1?.[0] ?? "",
      /client's phone is invalid/,
    );
  });

  void it("cuts a spoken delivery address to the 200-character column", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ DOGDireccionEntrega: "x".repeat(250) }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.header.DOGDireccionEntrega.length, 200);
  });

  void it("rejects a spoken date outside the active period for retry", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ DOGFechaCreado: "2026-08-02" }),
      ctx(),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.notEqual(outcome.retryable, false);
  });
});

void describe("validateVoiceDispatchOrder — items", () => {
  void it("an item without a lot is automatic; with a lot it is manual", () => {
    const outcome = validateVoiceDispatchOrder(
      input({
        items: [item(), item({ lot: "lote 120", spokenText: "lima lote 120" })],
      }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.deepEqual(
      outcome.valid.map((v) => v.lot),
      [null, "120"],
    );
  });

  void it("defaults tax to true and discount to 0", () => {
    const outcome = validateVoiceDispatchOrder(input(), ctx());
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.valid[0]?.withTax, true);
    assert.equal(outcome.valid[0].discountPercent, 0);
  });

  void it("requires a spoken price and quantity", () => {
    const outcome = validateVoiceDispatchOrder(
      input({
        items: [
          item({ spokenText: "lima", unitPrice: null }),
          item({ productId: MANGO.id, quantity: null, spokenText: "mango" }),
          item({ productId: LIME_BR.id, spokenText: "lima de Brasil" }),
        ],
      }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.deepEqual(
      outcome.failed.map((f) => f.reason),
      [
        "“lima”: unit price was not mentioned.",
        "“mango”: quantity was not mentioned.",
      ],
    );
    assert.equal(outcome.valid.length, 1);
  });

  void it("rejects a lot that has no stock for the product", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ items: [item({ lot: "131" })] }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
    assert.match(outcome.failed[0]?.reason ?? "", /lot 131 has no stock/);
  });

  void it("lists origin countries for ambiguous products", () => {
    const outcome = validateVoiceDispatchOrder(
      input({
        items: [
          item({
            candidateProductIds: [LIME_MX.id, LIME_BR.id],
            matchStatus: "ambiguous",
            productId: null,
            spokenText: "lima Tahiti",
          }),
        ],
      }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
    assert.match(
      outcome.failed[0]?.reason ?? "",
      /LIMA TAHITI 175G \(Mexico\), LIMA TAHITI 175G \(Brasil\)/,
    );
  });

  void it("rejects a discount over 100%", () => {
    const outcome = validateVoiceDispatchOrder(
      input({ items: [item({ discountPercent: 150 })] }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
  });

  void it("reports not-found products and no items", () => {
    const notFound = validateVoiceDispatchOrder(
      input({
        items: [item({ matchStatus: "not_found", productId: null })],
      }),
      ctx(),
    );
    assert.equal(notFound.status, "no_valid_items");
    assert.match(notFound.failed[0]?.reason ?? "", /among products in stock/);

    const none = validateVoiceDispatchOrder(input({ items: [] }), ctx());
    assert.equal(none.status, "no_items");
  });
});

// ===== Service orchestration with injected dependencies =====

type CreateArgs = Parameters<
  VoiceDispatchOrderDeps["createDispatchOrderWithItems"]
>;

function fakeDeps(
  toolInputs: unknown[],
  allocate: (requests: CreateArgs[1]) => VoiceDispatchItemOutcome[],
): { calls: CreateArgs[]; deps: VoiceDispatchOrderDeps } {
  const calls: CreateArgs[] = [];
  const deps: VoiceDispatchOrderDeps = {
    createDispatchOrderWithItems: (...args) => {
      calls.push(args);
      const outcomes = allocate(args[1]);
      if (!outcomes.some((o) => o.ok)) {
        return Promise.reject(
          new FieldValidationError({
            fields: Object.fromEntries(
              outcomes.map((o) => [
                `items.${String(o.index)}`,
                [o.ok ? "" : o.reason],
              ]),
            ),
            message:
              "No dispatch order was created. None of the items could be added.",
            statusCode: 400,
          }),
        );
      }
      return Promise.resolve({ DOGNro: 57, DOGOrgSecuencia: 57, outcomes });
    },
    isAnthropicConfigured: () => true,
    loadClient: () => Promise.resolve(CLIENT),
    loadStockProducts: () => Promise.resolve([LIME_MX, LIME_BR, MANGO]),
    loadVendors: () => Promise.resolve(VENDORS),
    runExtraction: async (_opts, executeTool) => {
      const result: AgenticRunResult = { refused: false, toolResults: [] };
      for (const toolInput of toolInputs) {
        const out = await executeTool("submit_dispatch_order", toolInput);
        result.toolResults.push({
          input: toolInput,
          name: "submit_dispatch_order",
          ok: true,
          result: out,
        });
      }
      return result;
    },
    today: () => Promise.resolve("2026-07-15"),
  };
  return { calls, deps };
}

const PARAMS = {
  clienteId: CLIENT.id,
  organizationId: "org_1",
  period: JULY,
  transcript:
    "10 cajas de lima Tahiti de México a 30 y 5 de mango lote 125 a 40",
  usuario: "user@example.com",
};

void describe("createDispatchOrderFromVoice", () => {
  void it("passes lot requests through and merges allocation failures in spoken order", async () => {
    const { calls, deps } = fakeDeps(
      [
        input({
          items: [
            item({ spokenText: "lima" }),
            item({ spokenText: "sin precio", unitPrice: null }),
            item({
              lot: "125",
              productId: MANGO.id,
              quantity: 5,
              spokenText: "mango lote 125",
              unitPrice: 40,
            }),
          ],
        }),
      ],
      (requests) =>
        requests.map((r) =>
          r.lote
            ? {
                index: r.index,
                ok: false,
                reason: `${r.label}: Not enough stock in lot 125.`,
              }
            : {
                index: r.index,
                lots: [
                  { cantidad: 6, lote: "118", nroDocumento: "12" },
                  { cantidad: 4, lote: "120", nroDocumento: "14" },
                ],
                mode: "AUTOMATICO",
                ok: true,
              },
        ),
    );

    const result = await createDispatchOrderFromVoice(PARAMS, deps);

    assert.equal(calls.length, 1);
    const requests = calls[0]?.[1] ?? [];
    assert.deepEqual(
      requests.map((r) => ({ index: r.index, lote: r.lote })),
      [
        { index: 0, lote: null },
        { index: 2, lote: "125" },
      ],
    );
    assert.equal(requests[0]?.item.DOUTieneImpuesto, true);
    assert.deepEqual(result.dispatchOrder, { DOGNro: 57, DOGOrgSecuencia: 57 });
    assert.equal(result.addedItems.length, 1);
    assert.equal(result.addedItems[0]?.lots.length, 2);
    assert.deepEqual(
      result.failedItems.map((f) => f.spokenText),
      ["sin precio", "mango lote 125"],
    );
  });

  void it("reports classification and allocation reasons together when nothing is added", async () => {
    const { deps } = fakeDeps(
      [
        input({
          items: [
            item({ spokenText: "sin precio", unitPrice: null }),
            item({ spokenText: "lima" }),
          ],
        }),
      ],
      (requests) =>
        requests.map((r) => ({
          index: r.index,
          ok: false,
          reason: `${r.label}: Not enough stock for this item.`,
        })),
    );

    await assert.rejects(
      createDispatchOrderFromVoice(PARAMS, deps),
      (err: unknown) => {
        assert.ok(err instanceof FieldValidationError);
        assert.deepEqual(Object.keys(err.fields ?? {}).sort(), [
          "items.0",
          "items.1",
        ]);
        return true;
      },
    );
  });

  void it("does not persist when the model never calls the tool", async () => {
    const { calls, deps } = fakeDeps([], () => []);
    await assert.rejects(
      createDispatchOrderFromVoice(PARAMS, deps),
      /Could not build a dispatch order/,
    );
    assert.equal(calls.length, 0);
  });

  void it("does not persist when the order has no vendor", async () => {
    const { calls, deps } = fakeDeps([input()], () => []);
    deps.loadClient = () =>
      Promise.resolve({ ...CLIENT, vendorId: null, vendorName: null });
    await assert.rejects(
      createDispatchOrderFromVoice(PARAMS, deps),
      /order details are invalid/,
    );
    assert.equal(calls.length, 0);
  });

  void it("fails when nothing is in stock", async () => {
    const { deps } = fakeDeps([input()], () => []);
    deps.loadStockProducts = () => Promise.resolve([]);
    await assert.rejects(
      createDispatchOrderFromVoice(PARAMS, deps),
      /no stock available to dispatch/,
    );
  });
});
