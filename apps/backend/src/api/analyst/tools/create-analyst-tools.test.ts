import assert from "node:assert/strict";
import test from "node:test";

import { llm } from "@livekit/agents";

import { createAnalystTools } from "./create-analyst-tools.js";

const trusted = {
  organizationId: "org_test",
  userId: "user_test",
  userEmail: "admin@test.com",
  mes: 6,
  ano: 26,
};

const toolCtx = {
  ctx: { session: { generateReply: () => undefined } },
};

/**
 * The tool with that id. Looking it up in the mixed list makes TypeScript ask for
 * every tool's parameters at once, so each test passes just its own tool's.
 */
function findTool(tools: ReturnType<typeof createAnalystTools>, id: string) {
  const tool = tools.find((t) => t.id === id);
  assert.ok(tool, `tool ${id} not found`);
  return tool as unknown as {
    execute: (args: unknown, ctx: unknown) => Promise<unknown>;
  };
}

void test("createAnalystTools exposes the MVP + phase-3 catalog", () => {
  const tools = createAnalystTools(trusted);
  const names = tools.map((t) => t.id).sort();
  assert.deepEqual(names, [
    "comparePeriods",
    "getBillingSummary",
    "getInventoryOverview",
    "getLotProfitability",
    "getPartnerRanking",
    "getReceivablesAging",
    "getSalesSummary",
    "getSupplierBalances",
    "lookupClient",
    "lookupInvoice",
    "lookupProduct",
  ]);
});

void test("tools never accept organizationId from the model schema", () => {
  const tools = createAnalystTools(trusted);
  for (const tool of tools) {
    // Function tools expose parameters via the underlying schema when present.
    const schema = (
      tool as { parameters?: { shape?: Record<string, unknown> } }
    ).parameters;
    if (schema?.shape) {
      assert.equal(
        "organizationId" in schema.shape,
        false,
        `${tool.id} must not expose organizationId`,
      );
    }
  }
});

void test("lookupInvoice throws ToolError when invoice is missing (failure path)", async () => {
  const tools = createAnalystTools(trusted, {
    lookupInvoice: async () => null,
  });
  const tool = findTool(tools, "lookupInvoice");
  await assert.rejects(
    () => tool.execute({ invoiceNumber: 42 }, toolCtx),
    (err: unknown) => {
      assert.ok(err instanceof llm.ToolError);
      assert.match(String(err.message), /Invoice #42 was not found/);
      return true;
    },
  );
});

void test("getReceivablesAging throws ToolError on empty outstanding (failure path)", async () => {
  const tools = createAnalystTools(trusted, {
    getReceivablesAging: async () => ({
      asOf: "2026-07-15",
      totalOutstanding: 0,
      overdueAmount: 0,
      buckets: [],
      byClient: [],
    }),
  });
  const tool = findTool(tools, "getReceivablesAging");
  await assert.rejects(
    () => tool.execute({}, toolCtx),
    (err: unknown) => {
      assert.ok(err instanceof llm.ToolError);
      assert.match(String(err.message), /no open receivables/i);
      return true;
    },
  );
});

void test("getReceivablesAging happy path injects trusted organizationId", async () => {
  const seen: string[] = [];
  const tools = createAnalystTools(trusted, {
    getReceivablesAging: async (organizationId) => {
      seen.push(organizationId);
      return {
        asOf: "2026-07-15",
        totalOutstanding: 1500,
        overdueAmount: 200,
        buckets: [
          { label: "Current (not yet due)", amount: 1300, count: 2 },
          { label: "1–30 days overdue", amount: 200, count: 1 },
        ],
        byClient: [
          {
            clientId: 1,
            clientName: "Acme",
            overdue: 200,
            total: 1500,
          },
        ],
      };
    },
  });
  const tool = findTool(tools, "getReceivablesAging");
  const result = (await tool.execute({}, toolCtx)) as {
    totalOutstanding: number;
  };
  assert.deepEqual(seen, ["org_test"]);
  assert.equal(result.totalOutstanding, 1500);
});

void test("getSalesSummary defaults omitted period to trusted active period", async () => {
  const seen: { org: string; mes: number; ano: number }[] = [];
  const tools = createAnalystTools(trusted, {
    getSalesSummary: async (organizationId, mes, ano) => {
      seen.push({ org: organizationId, mes, ano });
      return {
        period: { mes, ano, label: "June 2026" },
        totals: {
          invoiceCount: 3,
          revenue: 1000,
          outstanding: 100,
        },
        topClients: [],
        topVendors: [],
        topProducts: [],
      };
    },
  });
  const tool = findTool(tools, "getSalesSummary");
  await tool.execute({ mes: null, ano: null }, toolCtx);
  assert.deepEqual(seen, [{ org: "org_test", mes: 6, ano: 26 }]);
});

void test("getSalesSummary passes explicit period for comparisons", async () => {
  const seen: { mes: number; ano: number }[] = [];
  const tools = createAnalystTools(trusted, {
    getSalesSummary: async (_organizationId, mes, ano) => {
      seen.push({ mes, ano });
      return {
        period: { mes, ano, label: "January 2026" },
        totals: {
          invoiceCount: 1,
          revenue: 50,
          outstanding: 0,
        },
        topClients: [],
        topVendors: [],
        topProducts: [],
      };
    },
  });
  const tool = findTool(tools, "getSalesSummary");
  await tool.execute({ mes: 1, ano: 26 }, toolCtx);
  assert.deepEqual(seen, [{ mes: 1, ano: 26 }]);
});

void test("getSalesSummary throws ToolError when period has no invoices", async () => {
  const tools = createAnalystTools(trusted, {
    getSalesSummary: async (_organizationId, mes, ano) => ({
      period: { mes, ano, label: "June 2026" },
      totals: { invoiceCount: 0, revenue: 0, outstanding: 0 },
      topClients: [],
      topVendors: [],
      topProducts: [],
    }),
  });
  const tool = findTool(tools, "getSalesSummary");
  await assert.rejects(
    () => tool.execute({ mes: null, ano: null }, toolCtx),
    (err: unknown) => {
      assert.ok(err instanceof llm.ToolError);
      assert.match(String(err.message), /No sales invoices found/);
      return true;
    },
  );
});

void test("getPartnerRanking all-time when period omitted; injects orgId", async () => {
  const seen: {
    org: string;
    side: string;
    mes: null | number | undefined;
    ano: null | number | undefined;
  }[] = [];
  const tools = createAnalystTools(trusted, {
    getPartnerRanking: async (organizationId, params) => {
      seen.push({
        org: organizationId,
        side: params.side,
        mes: params.mes,
        ano: params.ano,
      });
      return {
        side: params.side,
        scopeLabel: "all-time",
        totalAmount: 5000,
        top: [
          {
            id: 1,
            name: "Proveedor Top",
            amount: 5000,
            invoiceCount: 3,
          },
        ],
      };
    },
  });
  const tool = findTool(tools, "getPartnerRanking");
  const result = (await tool.execute(
    { side: "suppliers", mes: null, ano: null },
    toolCtx,
  )) as { scopeLabel: string };
  assert.deepEqual(seen, [
    { org: "org_test", side: "suppliers", mes: null, ano: null },
  ]);
  assert.equal(result.scopeLabel, "all-time");
});

void test("getPartnerRanking passes explicit period", async () => {
  const seen: { mes: null | number | undefined; ano: null | number | undefined }[] =
    [];
  const tools = createAnalystTools(trusted, {
    getPartnerRanking: async (_organizationId, params) => {
      seen.push({ mes: params.mes, ano: params.ano });
      return {
        side: params.side,
        scopeLabel: "January 2026",
        totalAmount: 100,
        top: [
          { id: 9, name: "Cliente A", amount: 100, invoiceCount: 1 },
        ],
      };
    },
  });
  const tool = findTool(tools, "getPartnerRanking");
  await tool.execute({ side: "clients", mes: 1, ano: 26 }, toolCtx);
  assert.deepEqual(seen, [{ mes: 1, ano: 26 }]);
});

void test("getPartnerRanking throws ToolError when empty", async () => {
  const tools = createAnalystTools(trusted, {
    getPartnerRanking: async (_organizationId, params) => ({
      side: params.side,
      scopeLabel: "all-time",
      totalAmount: 0,
      top: [],
    }),
  });
  const tool = findTool(tools, "getPartnerRanking");
  await assert.rejects(
    () =>
      tool.execute({ side: "clients", mes: null, ano: null }, toolCtx),
    (err: unknown) => {
      assert.ok(err instanceof llm.ToolError);
      assert.match(String(err.message), /No clients invoices found/);
      return true;
    },
  );
});
