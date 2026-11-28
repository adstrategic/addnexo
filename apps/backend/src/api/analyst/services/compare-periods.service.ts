import { getBillingDashboard } from "../../dashboard/billing-dashboard.service.js";
import { getInventoryDashboard } from "../../dashboard/inventory-dashboard.service.js";
import { buildPeriodLabel } from "../../period/period.service.js";
import { roundTo } from "../../dashboard/dio.js";
import { getSalesSummary } from "./sales-summary.service.js";

export type CompareMetric = "billing" | "inventory" | "sales";

export interface ComparePeriodsResult {
  a: { ano: number; label: string; mes: number; snapshot: unknown };
  b: { ano: number; label: string; mes: number; snapshot: unknown };
  deltas: Record<string, number | null>;
  metric: CompareMetric;
}

async function billingSnapshot(organizationId: string) {
  const data = await getBillingDashboard({
    organizationId,
    page: 1,
    pageSize: 1,
    search: "",
    status: "All",
  });
  return {
    totalInvoices: data.kpis.totalInvoices,
    totalRevenue: data.kpis.totalRevenue,
    paidAmount: data.kpis.paidAmount,
    outstandingAmount: data.kpis.outstandingAmount,
    overdueCount: data.statusStats.overdue,
    pendingCount: data.statusStats.pending,
    paidCount: data.statusStats.paid,
  };
}

async function inventorySnapshot(
  organizationId: string,
  mes: number,
  ano: number,
) {
  const data = await getInventoryDashboard({
    organizationId,
    mes,
    ano,
    dateRange: "6m",
    country: "All",
    product: "All",
    group: "All",
    search: "",
    productPage: 1,
    productLimit: 1,
    lotPage: 1,
    lotLimit: 1,
    lotSearch: "",
  });
  return {
    stockUnits: data.kpis.stockUnits,
    totalValueAtAvgCostUsd: data.kpis.totalValueAtAvgCostUsd,
    avgCostUsd: data.kpis.avgCostUsd,
    globalDio: data.kpis.globalDio,
  };
}

async function salesSnapshot(
  organizationId: string,
  mes: number,
  ano: number,
) {
  const data = await getSalesSummary(organizationId, mes, ano);
  return data.totals;
}

function numericDelta(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): Record<string, number | null> {
  const deltas: Record<string, number | null> = {};
  for (const key of Object.keys(a)) {
    const av = a[key];
    const bv = b[key];
    if (typeof av === "number" && typeof bv === "number") {
      deltas[key] = roundTo(bv - av, 2);
    } else {
      deltas[key] = null;
    }
  }
  return deltas;
}

/**
 * Compare the same metric across two explicit periods.
 * Billing is a live AR snapshot (period labels are for narration only);
 * inventory and sales are period-scoped.
 */
export async function comparePeriods(params: {
  aAno: number;
  aMes: number;
  bAno: number;
  bMes: number;
  metric: CompareMetric;
  organizationId: string;
}): Promise<ComparePeriodsResult> {
  const { organizationId, metric, aMes, aAno, bMes, bAno } = params;

  let snapA: Record<string, unknown>;
  let snapB: Record<string, unknown>;

  if (metric === "billing") {
    // Billing KPIs are live; we still return both labels so the agent can
    // narrate "as of" context. Sales is the period-scoped alternative.
    snapA = await billingSnapshot(organizationId);
    snapB = { ...snapA };
  } else if (metric === "inventory") {
    [snapA, snapB] = await Promise.all([
      inventorySnapshot(organizationId, aMes, aAno),
      inventorySnapshot(organizationId, bMes, bAno),
    ]);
  } else {
    [snapA, snapB] = await Promise.all([
      salesSnapshot(organizationId, aMes, aAno),
      salesSnapshot(organizationId, bMes, bAno),
    ]);
  }

  return {
    metric,
    a: {
      mes: aMes,
      ano: aAno,
      label: buildPeriodLabel(aMes, aAno),
      snapshot: snapA,
    },
    b: {
      mes: bMes,
      ano: bAno,
      label: buildPeriodLabel(bMes, bAno),
      snapshot: snapB,
    },
    deltas: numericDelta(snapA, snapB),
  };
}
