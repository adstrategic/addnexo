import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AgenticRunResult } from "../../../lib/ai/agentic-runner.js";

import { FieldValidationError } from "../../../errors/EntityErrors.js";
import { defaultCreatedDate } from "../shared/voice-dates.js";
import {
  validateVoicePurchaseOrder,
  type VoiceItemInput,
  type VoiceProduct,
  type VoicePurchaseOrderInput,
  type VoiceSupplier,
  type VoiceValidationContext,
} from "./purchase-order.voice.logic.js";
import {
  createPurchaseOrderFromVoice,
  type VoicePurchaseOrderDeps,
} from "./purchase-order.voice.service.js";

const JULY = { ano: 26, mes: 7 };

const SUPPLIER: VoiceSupplier = {
  countryName: "Mexico",
  email: "ventas@citricos.mx",
  id: 7,
  name: "Cítricos del Valle",
  paisId: 3,
};

const LIME: VoiceProduct = { id: 101, name: "LIMA TAHITI 175G", unit: "CAJA" };
const LIME_LARGE: VoiceProduct = {
  id: 102,
  name: "LIMA TAHITI 250G",
  unit: "CAJA",
};
const MANGO: VoiceProduct = { id: 103, name: "MANGO ATAULFO", unit: "CAJA" };

function ctx(overrides: Partial<VoiceValidationContext> = {}) {
  return {
    period: JULY,
    productsById: new Map(
      [LIME, LIME_LARGE, MANGO].map((p) => [p.id, p] as const),
    ),
    supplier: SUPPLIER,
    todayIso: "2026-07-15",
    ...overrides,
  };
}

function item(overrides: Partial<VoiceItemInput> = {}): VoiceItemInput {
  return {
    candidateProductIds: [],
    matchStatus: "matched",
    productId: LIME.id,
    quantity: 10,
    spokenText: "lima Tahiti 175 g",
    unitPrice: 12.5,
    ...overrides,
  };
}

function input(
  overrides: Partial<VoicePurchaseOrderInput> = {},
): VoicePurchaseOrderInput {
  return {
    items: [item()],
    POGContacto: null,
    POGCorreo1: null,
    POGCorreo2: null,
    POGFechaCreado: null,
    POGFechaEnvio: null,
    POGObservaciones: null,
    POGTelefono1: null,
    POGTerminosNegociacion: null,
    POGTerminosPago: null,
    POGTerminoVenta: null,
    ...overrides,
  };
}

void describe("defaultCreatedDate", () => {
  void it("uses today when today is inside the active period", () => {
    assert.equal(defaultCreatedDate(JULY, "2026-07-15"), "2026-07-15");
  });

  void it("uses the last day of a past period", () => {
    assert.equal(defaultCreatedDate(JULY, "2026-09-02"), "2026-07-31");
  });

  void it("uses the first day of a future period", () => {
    assert.equal(defaultCreatedDate(JULY, "2026-06-30"), "2026-07-01");
  });
});

void describe("validateVoicePurchaseOrder — header", () => {
  void it("defaults email to the supplier's and locks supplier, type and parent", () => {
    const outcome = validateVoicePurchaseOrder(input(), ctx());
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.header.POGProveedorId, SUPPLIER.id);
    assert.equal(outcome.header.POGTipo, "MAIN");
    assert.equal(outcome.header.POGParentPurchaseOrderId, null);
    assert.equal(outcome.header.POGCorreo1, SUPPLIER.email);
  });

  void it("keeps a dictated email and normalizes a spoken phone", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ POGCorreo1: "compras@otro.mx", POGTelefono1: "+52 55 1234-5678" }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.equal(outcome.header.POGCorreo1, "compras@otro.mx");
    assert.equal(outcome.header.POGTelefono1, "+525512345678");
  });

  void it("rejects a spoken date outside the active period", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ POGFechaCreado: "2026-08-03" }),
      ctx(),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.ok(outcome.headerErrors.POGFechaCreado?.[0]?.includes("outside"));
  });

  void it("returns schema errors for an invalid dictated email", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ POGCorreo1: "not an email" }),
      ctx(),
    );
    assert.equal(outcome.status, "header_invalid");
    assert.ok(outcome.headerErrors.POGCorreo1);
  });
});

void describe("validateVoicePurchaseOrder — items", () => {
  void it("keeps valid items when another item has no price", () => {
    const outcome = validateVoicePurchaseOrder(
      input({
        items: [
          item(),
          item({
            productId: MANGO.id,
            quantity: 5,
            spokenText: "mango Ataulfo",
            unitPrice: null,
          }),
        ],
      }),
      ctx(),
    );
    assert.equal(outcome.status, "ok");
    assert.deepEqual(
      outcome.valid.map((v) => v.productId),
      [LIME.id],
    );
    assert.equal(outcome.failed.length, 1);
    assert.equal(outcome.failed[0]?.index, 1);
    assert.equal(
      outcome.failed[0].reason,
      "“mango Ataulfo”: unit price was not mentioned.",
    );
  });

  void it("treats a zero price as missing", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ items: [item({ unitPrice: 0 })] }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
  });

  void it("reports a missing quantity", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ items: [item({ quantity: null })] }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
    assert.match(outcome.failed[0]?.reason ?? "", /quantity was not mentioned/);
  });

  void it("explains not-found items with the supplier's country", () => {
    const outcome = validateVoicePurchaseOrder(
      input({
        items: [
          item({ matchStatus: "not_found", productId: null, spokenText: "kiwi" }),
        ],
      }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
    assert.match(outcome.failed[0]?.reason ?? "", /“kiwi”: no product .* Mexico/);
  });

  void it("lists candidate names for ambiguous items", () => {
    const outcome = validateVoicePurchaseOrder(
      input({
        items: [
          item({
            candidateProductIds: [LIME.id, LIME_LARGE.id],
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
      /LIMA TAHITI 175G, LIMA TAHITI 250G\)\. Be more specific/,
    );
  });

  void it("rejects a product id that is not in the supplier's country list", () => {
    const outcome = validateVoicePurchaseOrder(
      input({ items: [item({ productId: 999 })] }),
      ctx(),
    );
    assert.equal(outcome.status, "no_valid_items");
  });

  void it("reports when no items were mentioned", () => {
    const outcome = validateVoicePurchaseOrder(input({ items: [] }), ctx());
    assert.equal(outcome.status, "no_items");
  });
});

// ===== Service orchestration with injected dependencies =====

type CreateCall = Parameters<VoicePurchaseOrderDeps["createPurchaseOrderWithItems"]>;

function fakeDeps(toolInputs: unknown[]): {
  calls: CreateCall[];
  deps: VoicePurchaseOrderDeps;
} {
  const calls: CreateCall[] = [];
  const deps: VoicePurchaseOrderDeps = {
    createPurchaseOrderWithItems: (...args) => {
      calls.push(args);
      return Promise.resolve({ POGNro: 118, POGOrgSecuencia: 42 });
    },
    isAnthropicConfigured: () => true,
    loadProducts: () => Promise.resolve([LIME, LIME_LARGE, MANGO]),
    loadSupplier: () => Promise.resolve(SUPPLIER),
    // Simulates the model calling the tool once per provided input.
    runExtraction: async (_opts, executeTool) => {
      const result: AgenticRunResult = { refused: false, toolResults: [] };
      for (const toolInput of toolInputs) {
        const out = await executeTool("submit_purchase_order", toolInput);
        result.toolResults.push({
          input: toolInput,
          name: "submit_purchase_order",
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
  organizationId: "org_1",
  period: JULY,
  proveedorId: SUPPLIER.id,
  transcript: "10 cajas de lima Tahiti 175 g a 12.50 y 5 de mango",
  usuario: "user@example.com",
};

void describe("createPurchaseOrderFromVoice", () => {
  void it("persists only the valid items and returns the failed ones", async () => {
    const { calls, deps } = fakeDeps([
      input({
        items: [
          item(),
          item({ productId: MANGO.id, spokenText: "mango", unitPrice: null }),
        ],
      }),
    ]);

    const result = await createPurchaseOrderFromVoice(PARAMS, deps);

    assert.equal(calls.length, 1);
    const [header, items, organizationId] = calls[0] ?? [];
    assert.equal(header?.POGProveedorId, SUPPLIER.id);
    assert.deepEqual(items, [
      { POUCantidad: 10, POUInvcaruniId: LIME.id, POUValorUnitario: 12.5 },
    ]);
    assert.equal(organizationId, "org_1");
    assert.deepEqual(result.purchaseOrder, { POGNro: 118, POGOrgSecuencia: 42 });
    assert.equal(result.addedItems.length, 1);
    assert.equal(result.failedItems.length, 1);
  });

  void it("lets the model fix a header error on a second call", async () => {
    const { calls, deps } = fakeDeps([
      input({ POGCorreo1: "not an email" }),
      input(),
    ]);
    await createPurchaseOrderFromVoice(PARAMS, deps);
    assert.equal(calls.length, 1);
  });

  void it("writes nothing and lists every reason when no item resolves", async () => {
    const { calls, deps } = fakeDeps([
      input({ items: [item({ unitPrice: null }), item({ quantity: null })] }),
    ]);

    await assert.rejects(
      createPurchaseOrderFromVoice(PARAMS, deps),
      (err: unknown) => {
        assert.ok(err instanceof FieldValidationError);
        assert.deepEqual(Object.keys(err.fields ?? {}), ["items.0", "items.1"]);
        return true;
      },
    );
    assert.equal(calls.length, 0);
  });

  void it("fails without persisting when the model never calls the tool", async () => {
    const { calls, deps } = fakeDeps([]);
    await assert.rejects(
      createPurchaseOrderFromVoice(PARAMS, deps),
      /Could not build a purchase order/,
    );
    assert.equal(calls.length, 0);
  });

  void it("returns 503 when the Anthropic key is missing", async () => {
    const { calls, deps } = fakeDeps([input()]);
    deps.isAnthropicConfigured = () => false;
    await assert.rejects(
      createPurchaseOrderFromVoice(PARAMS, deps),
      (err: unknown) =>
        typeof err === "object" &&
        err !== null &&
        "statusCode" in err &&
        err.statusCode === 503,
    );
    assert.equal(calls.length, 0);
  });
});
