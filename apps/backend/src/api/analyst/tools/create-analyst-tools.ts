import { llm } from "@livekit/agents";
import { z } from "zod";

import { getBillingDashboard } from "../../dashboard/billing-dashboard.service.js";
import { getInventoryDashboard } from "../../dashboard/inventory-dashboard.service.js";
import { getLiquidationBySecuencia } from "../../liquidation/liquidation.service.js";
import { buildPeriodLabel } from "../../period/period.service.js";
import {
  type AnalystContext,
  resolvePeriod,
} from "../analyst.context.js";
import { comparePeriods } from "../services/compare-periods.service.js";
import {
  lookupClient,
  lookupInvoice,
  lookupProduct,
} from "../services/lookups.service.js";
import { getPartnerRanking } from "../services/partner-ranking.service.js";
import { getReceivablesAging } from "../services/receivables-aging.service.js";
import { getSalesSummary } from "../services/sales-summary.service.js";
import { getSupplierBalances } from "../services/supplier-balances.service.js";
import { optionalPeriodFields } from "../period-params.js";

/** Optional service overrides for unit tests (never used in production). */
export type AnalystToolDeps = {
  getBillingDashboard?: typeof getBillingDashboard;
  getInventoryDashboard?: typeof getInventoryDashboard;
  getLiquidationBySecuencia?: typeof getLiquidationBySecuencia;
  getReceivablesAging?: typeof getReceivablesAging;
  getSupplierBalances?: typeof getSupplierBalances;
  lookupInvoice?: typeof lookupInvoice;
  lookupClient?: typeof lookupClient;
  lookupProduct?: typeof lookupProduct;
  getSalesSummary?: typeof getSalesSummary;
  comparePeriods?: typeof comparePeriods;
  getPartnerRanking?: typeof getPartnerRanking;
};

const speakStatus = (
  ctx: { session: { generateReply: (opts: { instructions: string }) => unknown } },
  message: string,
) => {
  try {
    // generateReply returns a SpeechHandle — fire-and-forget status update.
    ctx.session.generateReply({ instructions: message });
  } catch {
    // Status update is best-effort; never fail the tool for it.
  }
};

/**
 * Build the read-only analytics tool set closed over the trusted AnalystContext.
 * organizationId is never taken from the model.
 */
export function createAnalystTools(
  trusted: AnalystContext,
  deps: AnalystToolDeps = {},
) {
  const billingDashboard = deps.getBillingDashboard ?? getBillingDashboard;
  const inventoryDashboard =
    deps.getInventoryDashboard ?? getInventoryDashboard;
  const liquidationBySecuencia =
    deps.getLiquidationBySecuencia ?? getLiquidationBySecuencia;
  const receivablesAging = deps.getReceivablesAging ?? getReceivablesAging;
  const supplierBalances = deps.getSupplierBalances ?? getSupplierBalances;
  const doLookupInvoice = deps.lookupInvoice ?? lookupInvoice;
  const doLookupClient = deps.lookupClient ?? lookupClient;
  const doLookupProduct = deps.lookupProduct ?? lookupProduct;
  const salesSummary = deps.getSalesSummary ?? getSalesSummary;
  const doComparePeriods = deps.comparePeriods ?? comparePeriods;
  const partnerRanking = deps.getPartnerRanking ?? getPartnerRanking;

  const getBillingSummary = llm.tool({
    name: "getBillingSummary",
    description:
      "Accounts-receivable / billing KPIs: total revenue, paid, outstanding, invoice counts by status (paid/pending/overdue), payment-method mix, and monthly revenue vs collections. Use for questions about collections, cash from customers, or billing overview. Optional dateFrom/dateTo (YYYY-MM-DD) filter issue dates.",
    parameters: z.object({
      status: z
        .enum(["All", "paid", "pending", "overdue"])
        .nullable()
        .describe("Filter by invoice status; null = All."),
      dateFrom: z
        .string()
        .nullable()
        .describe("Issue date from YYYY-MM-DD, or null."),
      dateTo: z
        .string()
        .nullable()
        .describe("Issue date to YYYY-MM-DD, or null."),
    }),
    execute: async ({ status, dateFrom, dateTo }) => {
      const data = await billingDashboard({
        organizationId: trusted.organizationId,
        page: 1,
        pageSize: 5,
        search: "",
        status: status ?? "All",
        dateFrom: dateFrom ? new Date(`${dateFrom}T00:00:00.000Z`) : undefined,
        dateTo: dateTo ? new Date(`${dateTo}T00:00:00.000Z`) : undefined,
      });
      return {
        kpis: data.kpis,
        statusStats: data.statusStats,
        methodData: data.methodData,
        monthlyData: data.monthlyData,
        sampleRows: data.rows.slice(0, 5),
      };
    },
  });

  const getInventoryOverview = llm.tool({
    name: "getInventoryOverview",
    description:
      "Inventory valuation and rotation for an accounting period: stock units, value at average cost, average unit cost, global DIO (days inventory outstanding), origin-country mix, and products below min stock. Defaults to the active period. Use for stock, valuation, slow-moving, or low-stock questions.",
    parameters: z.object({
      ...optionalPeriodFields,
      country: z
        .string()
        .nullable()
        .describe("Origin country filter, or null for all."),
      group: z
        .string()
        .nullable()
        .describe("Inventory group name filter, or null for all."),
      search: z
        .string()
        .nullable()
        .describe("Product name/code search, or null."),
    }),
    execute: async ({ mes, ano, country, group, search }, { ctx }) => {
      const period = resolvePeriod(trusted, mes, ano);
      speakStatus(
        ctx,
        `You are looking up inventory for ${buildPeriodLabel(period.mes, period.ano)}. Say briefly that you are checking stock.`,
      );
      const data = await inventoryDashboard({
        organizationId: trusted.organizationId,
        mes: period.mes,
        ano: period.ano,
        dateRange: "6m",
        country: country ?? "All",
        product: "All",
        group: group ?? "All",
        search: search ?? "",
        productPage: 1,
        productLimit: 15,
        lotPage: 1,
        lotLimit: 10,
        lotSearch: "",
      });
      const lowStock = data.productSummaries.filter(
        (p) => p.minStock > 0 && p.invEnd < p.minStock,
      );
      return {
        period: {
          mes: period.mes,
          ano: period.ano,
          label: buildPeriodLabel(period.mes, period.ano),
        },
        kpis: {
          stockUnits: data.kpis.stockUnits,
          totalValueAtAvgCostUsd: data.kpis.totalValueAtAvgCostUsd,
          avgCostUsd: data.kpis.avgCostUsd,
          globalDio: data.kpis.globalDio,
        },
        originBreakdown: data.originBreakdown.slice(0, 10),
        lowStock: lowStock.slice(0, 15).map((p) => ({
          code: p.code,
          product: p.product,
          stock: p.invEnd,
          minStock: p.minStock,
        })),
        topProductsByValue: [...data.productSummaries]
          .sort((a, b) => b.stockValue - a.stockValue)
          .slice(0, 10)
          .map((p) => ({
            code: p.code,
            product: p.product,
            stock: p.invEnd,
            stockValue: p.stockValue,
            avgCost: p.avgCost,
          })),
      };
    },
  });

  const getLotProfitability = llm.tool({
    name: "getLotProfitability",
    description:
      "P&L liquidation for a MAIN purchase order lot: sales, inventory/expense costs, and profit (grandTotal) / margin. Pass the purchase order business number (nro) or its internal secuencia.",
    parameters: z.object({
      purchaseOrderSecuencia: z
        .number()
        .int()
        .positive()
        .nullable()
        .describe("Internal org sequence of the purchase order, or null."),
      purchaseOrderNumber: z
        .number()
        .int()
        .positive()
        .nullable()
        .describe("Business document number (POGNro / lot), or null."),
    }),
    execute: async ({ purchaseOrderSecuencia, purchaseOrderNumber }) => {
      let secuencia = purchaseOrderSecuencia;
      if (secuencia == null && purchaseOrderNumber != null) {
        const { prisma } = await import("@repo/db");
        const po = await prisma.purchaseOrderG.findFirst({
          where: {
            POGOrganizationId: trusted.organizationId,
            POGNro: purchaseOrderNumber,
          },
          select: { POGOrgSecuencia: true },
        });
        if (!po) {
          throw new llm.ToolError(
            `No purchase order found with number ${String(purchaseOrderNumber)}.`,
          );
        }
        secuencia = po.POGOrgSecuencia;
      }
      if (secuencia == null) {
        throw new llm.ToolError(
          "Provide purchaseOrderSecuencia or purchaseOrderNumber.",
        );
      }
      try {
        const data = await liquidationBySecuencia(
          secuencia,
          trusted.organizationId,
        );
        const marginPct =
          data.totalSales > 0
            ? Math.round((data.grandTotal / data.totalSales) * 10000) / 100
            : 0;
        return {
          purchaseOrderNumber: data.purchaseOrderNumber,
          purchaseOrderSecuencia: data.purchaseOrderSecuencia,
          supplierName: data.supplierName,
          arrivalDate: data.arrivalDate,
          totalBoxes: data.totalBoxes,
          boxesLeft: data.boxesLeft,
          totalSales: data.totalSales,
          totalExpenses: data.totalExpenses,
          inventorySubtotal: data.inventorySubtotal,
          expensesSubtotal: data.expensesSubtotal,
          profit: data.grandTotal,
          marginPercent: marginPct,
          inventoryCostIsEstimated: data.inventoryCostIsEstimated,
        };
      } catch {
        throw new llm.ToolError(
          `Could not load liquidation for purchase order secuencia ${String(secuencia)}.`,
        );
      }
    },
  });

  const getReceivablesAgingTool = llm.tool({
    name: "getReceivablesAging",
    description:
      "How much customers owe right now, split into aging buckets (current, 1-30, 31-60, 61-90, 90+ days overdue), plus top clients by outstanding balance. Use for 'who owes me', DSO-style follow-ups, or overdue chase lists.",
    parameters: z.object({}),
    execute: async () => {
      const data = await receivablesAging(trusted.organizationId);
      if (data.totalOutstanding === 0) {
        throw new llm.ToolError(
          "There are no open receivables right now — nothing outstanding.",
        );
      }
      return data;
    },
  });

  const getSupplierBalancesTool = llm.tool({
    name: "getSupplierBalances",
    description:
      "Open accounts-payable balances: total owed to suppliers, breakdown by supplier, and open payable invoices with due dates. Use for 'what do I owe suppliers' or cash-out planning.",
    parameters: z.object({}),
    execute: async () => {
      const data = await supplierBalances(trusted.organizationId);
      if (data.totalOutstanding === 0) {
        throw new llm.ToolError(
          "There are no open payable invoices — nothing owed to suppliers.",
        );
      }
      return data;
    },
  });

  const lookupInvoiceTool = llm.tool({
    name: "lookupInvoice",
    description:
      "Look up a customer invoice by its business number (FGNro). Returns status, balances, client, vendor, and recent payments/notes.",
    parameters: z.object({
      invoiceNumber: z
        .number()
        .int()
        .positive()
        .describe("Invoice business number."),
    }),
    execute: async ({ invoiceNumber }) => {
      const data = await doLookupInvoice(trusted.organizationId, invoiceNumber);
      if (!data) {
        throw new llm.ToolError(
          `Invoice #${String(invoiceNumber)} was not found.`,
        );
      }
      return data;
    },
  });

  const lookupClientTool = llm.tool({
    name: "lookupClient",
    description:
      "Find a client by name, tax id, or secuencia. Returns credit limit, outstanding balance, and credit available.",
    parameters: z.object({
      search: z.string().min(1).describe("Client name, NIT, or secuencia."),
    }),
    execute: async ({ search }) => {
      const data = await doLookupClient(trusted.organizationId, search);
      if (!data) {
        throw new llm.ToolError(`No client matched "${search}".`);
      }
      return data;
    },
  });

  const lookupProductTool = llm.tool({
    name: "lookupProduct",
    description:
      "Find a catalog product by name or code and return prices, margin, and stock/cost for the accounting period (defaults to active period).",
    parameters: z.object({
      search: z.string().min(1).describe("Product name or code."),
      ...optionalPeriodFields,
    }),
    execute: async ({ search, mes, ano }) => {
      const period = resolvePeriod(trusted, mes, ano);
      const data = await doLookupProduct(
        trusted.organizationId,
        search,
        period.mes,
        period.ano,
      );
      if (!data) {
        throw new llm.ToolError(`No product matched "${search}".`);
      }
      return data;
    },
  });

  const getSalesSummaryTool = llm.tool({
    name: "getSalesSummary",
    description:
      "Sales for an accounting month: invoice count, revenue, outstanding from those invoices, and top clients / vendors / products (with estimated margin). Defaults to the active period. Prefer this over getBillingSummary when comparing months.",
    parameters: z.object({
      ...optionalPeriodFields,
    }),
    execute: async ({ mes, ano }) => {
      const period = resolvePeriod(trusted, mes, ano);
      const data = await salesSummary(
        trusted.organizationId,
        period.mes,
        period.ano,
      );
      if (data.totals.invoiceCount === 0) {
        throw new llm.ToolError(
          `No sales invoices found for ${data.period.label}.`,
        );
      }
      return data;
    },
  });

  const comparePeriodsTool = llm.tool({
    name: "comparePeriods",
    description:
      "Compare the same metric across two explicit accounting periods (e.g. January vs February). metric=sales compares revenue; metric=inventory compares stock valuation/DIO; metric=billing returns the live AR snapshot (period labels are narrative only — prefer sales for month-over-month).",
    parameters: z.object({
      metric: z.enum(["sales", "inventory", "billing"]),
      aMes: z.number().int().min(1).max(12),
      aAno: z.number().int().min(0).max(99),
      bMes: z.number().int().min(1).max(12),
      bAno: z.number().int().min(0).max(99),
    }),
    execute: async ({ metric, aMes, aAno, bMes, bAno }, { ctx }) => {
      speakStatus(
        ctx,
        "You are comparing two periods. Briefly say you are calculating the difference.",
      );
      return doComparePeriods({
        organizationId: trusted.organizationId,
        metric,
        aMes,
        aAno,
        bMes,
        bAno,
      });
    },
  });

  const getPartnerRankingTool = llm.tool({
    name: "getPartnerRanking",
    description:
      "Rank top partners by purchase/sales volume. side=suppliers answers 'which supplier do I buy the most from'; side=clients answers 'which client buys the most from me'. Pass mes/ano for a specific month, or null for all-time. If the user did not specify a range, ask them first before calling this tool.",
    parameters: z.object({
      side: z
        .enum(["suppliers", "clients"])
        .describe(
          "suppliers = who we buy from; clients = who buys from us.",
        ),
      ...optionalPeriodFields,
    }),
    execute: async ({ side, mes, ano }) => {
      const data = await partnerRanking(trusted.organizationId, {
        side,
        mes: mes ?? null,
        ano: ano ?? null,
      });
      if (data.top.length === 0) {
        throw new llm.ToolError(
          `No ${side} invoices found for ${data.scopeLabel}.`,
        );
      }
      return data;
    },
  });

  return [
    getBillingSummary,
    getInventoryOverview,
    getLotProfitability,
    getReceivablesAgingTool,
    getSupplierBalancesTool,
    lookupInvoiceTool,
    lookupClientTool,
    lookupProductTool,
    getSalesSummaryTool,
    comparePeriodsTool,
    getPartnerRankingTool,
  ];
}
