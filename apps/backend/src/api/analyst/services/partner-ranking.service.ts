import { EstadoFactura, EstadoPayableInvoice, prisma } from "@repo/db";

import { roundTo } from "../../dashboard/dio.js";
import { buildPeriodLabel } from "../../period/period.service.js";

export type PartnerSide = "clients" | "suppliers";

export interface PartnerRankingRow {
  amount: number;
  id: number;
  invoiceCount: number;
  name: string;
}

export interface PartnerRankingResult {
  scopeLabel: string;
  side: PartnerSide;
  top: PartnerRankingRow[];
  totalAmount: number;
}

export interface PartnerRankingParams {
  ano?: null | number;
  mes?: null | number;
  side: PartnerSide;
}

function periodBounds(
  mes: number,
  ano: number,
): { end: Date; start: Date } {
  const fullYear = ano >= 100 ? ano : 2000 + ano;
  const start = new Date(Date.UTC(fullYear, mes - 1, 1));
  const end =
    mes === 12
      ? new Date(Date.UTC(fullYear + 1, 0, 1))
      : new Date(Date.UTC(fullYear, mes, 1));
  return { start, end };
}

/**
 * Rank clients (who buys the most from us) or suppliers (who we buy the most
 * from). Period is optional: omit mes/ano for all-time; pass both for a month.
 */
export async function getPartnerRanking(
  organizationId: string,
  params: PartnerRankingParams,
): Promise<PartnerRankingResult> {
  const hasPeriod =
    params.mes != null &&
    params.ano != null &&
    Number.isFinite(params.mes) &&
    Number.isFinite(params.ano);

  const scopeLabel = hasPeriod
    ? buildPeriodLabel(params.mes!, params.ano!)
    : "all-time";

  if (params.side === "suppliers") {
    return rankSuppliers(organizationId, scopeLabel, hasPeriod ? params : null);
  }
  return rankClients(organizationId, scopeLabel, hasPeriod ? params : null);
}

async function rankSuppliers(
  organizationId: string,
  scopeLabel: string,
  period: null | { ano?: null | number; mes?: null | number },
): Promise<PartnerRankingResult> {
  const dateFilter =
    period?.mes != null && period.ano != null
      ? (() => {
          const { start, end } = periodBounds(period.mes, period.ano);
          return { PIGFechaCreado: { gte: start, lt: end } };
        })()
      : {};

  const invoices = await prisma.payableInvoiceG.findMany({
    where: {
      PIGOrganizationId: organizationId,
      PIGEstado: { not: EstadoPayableInvoice.VOIDED },
      ...dateFilter,
    },
    select: {
      PIGProveedorId: true,
      PIGValorTotalNeto: true,
      mproved: { select: { MPDescripcion: true } },
    },
  });

  const map = new Map<
    number,
    { amount: number; invoiceCount: number; name: string }
  >();
  let totalAmount = 0;

  for (const inv of invoices) {
    const amount = Number(inv.PIGValorTotalNeto);
    totalAmount += amount;
    const row = map.get(inv.PIGProveedorId) ?? {
      name: inv.mproved.MPDescripcion,
      amount: 0,
      invoiceCount: 0,
    };
    row.amount += amount;
    row.invoiceCount += 1;
    map.set(inv.PIGProveedorId, row);
  }

  const top = Array.from(map.entries())
    .map(([id, r]) => ({
      id,
      name: r.name,
      amount: roundTo(r.amount, 2),
      invoiceCount: r.invoiceCount,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  return {
    side: "suppliers",
    scopeLabel,
    totalAmount: roundTo(totalAmount, 2),
    top,
  };
}

async function rankClients(
  organizationId: string,
  scopeLabel: string,
  period: null | { ano?: null | number; mes?: null | number },
): Promise<PartnerRankingResult> {
  const dateFilter =
    period?.mes != null && period.ano != null
      ? (() => {
          const { start, end } = periodBounds(period.mes, period.ano);
          return { FGFechaCreado: { gte: start, lt: end } };
        })()
      : {};

  const invoices = await prisma.facturag.findMany({
    where: {
      FGOrganizationId: organizationId,
      FGEstado: { not: EstadoFactura.ANULATED },
      FGFacturaDeSaldo: false,
      ...dateFilter,
    },
    select: {
      FGClienteId: true,
      FGValorTotalNeto: true,
      cltemae: {
        select: { CRazonSocial: true, CNombreCliente: true },
      },
    },
  });

  const map = new Map<
    number,
    { amount: number; invoiceCount: number; name: string }
  >();
  let totalAmount = 0;

  for (const inv of invoices) {
    const amount = Number(inv.FGValorTotalNeto);
    totalAmount += amount;
    const name =
      inv.cltemae.CRazonSocial || inv.cltemae.CNombreCliente || "Unknown";
    const row = map.get(inv.FGClienteId) ?? {
      name,
      amount: 0,
      invoiceCount: 0,
    };
    row.amount += amount;
    row.invoiceCount += 1;
    map.set(inv.FGClienteId, row);
  }

  const top = Array.from(map.entries())
    .map(([id, r]) => ({
      id,
      name: r.name,
      amount: roundTo(r.amount, 2),
      invoiceCount: r.invoiceCount,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  return {
    side: "clients",
    scopeLabel,
    totalAmount: roundTo(totalAmount, 2),
    top,
  };
}
