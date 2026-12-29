import { EstadoFactura, prisma } from "@repo/db";

import { toPrismaDateOnly } from "../../../lib/civil-date.js";
import { getOrganizationToday } from "../../../lib/organization-clock.js";
import { roundTo } from "../../dashboard/dio.js";

export interface AgingBucket {
  amount: number;
  count: number;
  label: string;
}

export interface ReceivablesAgingResult {
  asOf: string;
  buckets: AgingBucket[];
  byClient: {
    clientId: number;
    clientName: string;
    overdue: number;
    total: number;
  }[];
  overdueAmount: number;
  totalOutstanding: number;
}

const bucketForDays = (daysPastDue: number): string => {
  if (daysPastDue <= 0) return "current";
  if (daysPastDue <= 30) return "1_30";
  if (daysPastDue <= 60) return "31_60";
  if (daysPastDue <= 90) return "61_90";
  return "90_plus";
};

const BUCKET_LABELS: Record<string, string> = {
  current: "Current (not yet due)",
  "1_30": "1–30 days overdue",
  "31_60": "31–60 days overdue",
  "61_90": "61–90 days overdue",
  "90_plus": "90+ days overdue",
};

/**
 * Accounts-receivable aging from open invoices (saldo > 0, not anulated).
 * Period is not applied — AR is a live snapshot as of today.
 */
export async function getReceivablesAging(
  organizationId: string,
): Promise<ReceivablesAgingResult> {
  const invoices = await prisma.facturag.findMany({
    where: {
      FGOrganizationId: organizationId,
      FGSaldo: { gt: 0 },
      FGEstado: { not: EstadoFactura.ANULATED },
    },
    select: {
      FGClienteId: true,
      FGSaldo: true,
      FGFechaVencimiento: true,
      FGEstado: true,
      cltemae: {
        select: { CRazonSocial: true, CNombreCliente: true },
      },
    },
  });

  const bucketTotals = new Map<string, { amount: number; count: number }>();
  for (const key of Object.keys(BUCKET_LABELS)) {
    bucketTotals.set(key, { amount: 0, count: 0 });
  }

  const byClientMap = new Map<
    number,
    { clientName: string; overdue: number; total: number }
  >();

  let totalOutstanding = 0;
  let overdueAmount = 0;
  const asOf = await getOrganizationToday(organizationId);
  const asOfMs = toPrismaDateOnly(asOf).getTime();

  for (const inv of invoices) {
    const balance = Number(inv.FGSaldo);
    if (balance <= 0) continue;

    totalOutstanding += balance;
    const dueMs = inv.FGFechaVencimiento.getTime();
    const daysPastDue = Math.floor((asOfMs - dueMs) / (1000 * 60 * 60 * 24));
    const key = bucketForDays(daysPastDue);
    const bucket = bucketTotals.get(key)!;
    bucket.amount += balance;
    bucket.count += 1;

    if (daysPastDue > 0 || inv.FGEstado === EstadoFactura.OVERDUE) {
      overdueAmount += balance;
    }

    const clientName =
      inv.cltemae.CRazonSocial || inv.cltemae.CNombreCliente || "Unknown";
    const client = byClientMap.get(inv.FGClienteId) ?? {
      clientName,
      overdue: 0,
      total: 0,
    };
    client.total += balance;
    if (daysPastDue > 0 || inv.FGEstado === EstadoFactura.OVERDUE) {
      client.overdue += balance;
    }
    byClientMap.set(inv.FGClienteId, client);
  }

  const buckets: AgingBucket[] = Object.keys(BUCKET_LABELS).map((key) => {
    const b = bucketTotals.get(key)!;
    return {
      label: BUCKET_LABELS[key]!,
      amount: roundTo(b.amount, 2),
      count: b.count,
    };
  });

  const byClient = Array.from(byClientMap.entries())
    .map(([clientId, c]) => ({
      clientId,
      clientName: c.clientName,
      total: roundTo(c.total, 2),
      overdue: roundTo(c.overdue, 2),
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 25);

  return {
    asOf,
    totalOutstanding: roundTo(totalOutstanding, 2),
    overdueAmount: roundTo(overdueAmount, 2),
    buckets,
    byClient,
  };
}
