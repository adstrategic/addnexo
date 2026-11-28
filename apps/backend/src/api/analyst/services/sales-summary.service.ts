import { EstadoFactura, prisma } from "@repo/db";

import { roundTo } from "../../dashboard/dio.js";
import { buildPeriodLabel } from "../../period/period.service.js";

export interface SalesSummaryResult {
  period: { ano: number; label: string; mes: number };
  topClients: { amount: number; clientId: number; name: string }[];
  topProducts: {
    amount: number;
    code: number;
    marginEstimate: number;
    name: string;
    qty: number;
  }[];
  topVendors: { amount: number; name: string; vendorId: number }[];
  totals: {
    invoiceCount: number;
    outstanding: number;
    revenue: number;
  };
}

/**
 * Sales summary for a calendar period. Invoices are matched by issue month/year
 * (FGFechaCreado), not the inventory period, because AR is date-driven.
 */
export async function getSalesSummary(
  organizationId: string,
  mes: number,
  ano: number,
): Promise<SalesSummaryResult> {
  const fullYear = ano >= 100 ? ano : 2000 + ano;
  const start = new Date(Date.UTC(fullYear, mes - 1, 1));
  const end =
    mes === 12
      ? new Date(Date.UTC(fullYear + 1, 0, 1))
      : new Date(Date.UTC(fullYear, mes, 1));

  const invoices = await prisma.facturag.findMany({
    where: {
      FGOrganizationId: organizationId,
      FGEstado: { not: EstadoFactura.ANULATED },
      FGFechaCreado: { gte: start, lt: end },
    },
    select: {
      FGId: true,
      FGValorTotalNeto: true,
      FGSaldo: true,
      FGClienteId: true,
      FGVendedorId: true,
      cltemae: {
        select: { CRazonSocial: true, CNombreCliente: true },
      },
      vendedor: { select: { VNombre: true } },
      facturau: {
        select: {
          FUCantidad: true,
          FUVrNeto: true,
          FUCostoPromedio: true,
          invcaruni: {
            select: { CKCodigo: true, CKDescripcion: true },
          },
        },
      },
    },
  });

  let revenue = 0;
  let outstanding = 0;
  const clientMap = new Map<number, { amount: number; name: string }>();
  const vendorMap = new Map<number, { amount: number; name: string }>();
  const productMap = new Map<
    string,
    { amount: number; code: number; cost: number; name: string; qty: number }
  >();

  for (const inv of invoices) {
    const total = Number(inv.FGValorTotalNeto);
    revenue += total;
    outstanding += Math.max(Number(inv.FGSaldo), 0);

    const clientName =
      inv.cltemae.CRazonSocial || inv.cltemae.CNombreCliente || "Unknown";
    const c = clientMap.get(inv.FGClienteId) ?? {
      name: clientName,
      amount: 0,
    };
    c.amount += total;
    clientMap.set(inv.FGClienteId, c);

    const v = vendorMap.get(inv.FGVendedorId) ?? {
      name: inv.vendedor.VNombre,
      amount: 0,
    };
    v.amount += total;
    vendorMap.set(inv.FGVendedorId, v);

    for (const line of inv.facturau) {
      const key = `${line.invcaruni.CKCodigo}|${line.invcaruni.CKDescripcion}`;
      const p = productMap.get(key) ?? {
        code: line.invcaruni.CKCodigo,
        name: line.invcaruni.CKDescripcion,
        qty: 0,
        amount: 0,
        cost: 0,
      };
      const qty = Number(line.FUCantidad);
      p.qty += qty;
      p.amount += Number(line.FUVrNeto);
      p.cost += qty * Number(line.FUCostoPromedio);
      productMap.set(key, p);
    }
  }

  const topClients = Array.from(clientMap.entries())
    .map(([clientId, c]) => ({
      clientId,
      name: c.name,
      amount: roundTo(c.amount, 2),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  const topVendors = Array.from(vendorMap.entries())
    .map(([vendorId, v]) => ({
      vendorId,
      name: v.name,
      amount: roundTo(v.amount, 2),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  const topProducts = Array.from(productMap.values())
    .map((p) => ({
      code: p.code,
      name: p.name,
      qty: roundTo(p.qty, 2),
      amount: roundTo(p.amount, 2),
      marginEstimate: roundTo(p.amount - p.cost, 2),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  return {
    period: { mes, ano, label: buildPeriodLabel(mes, ano) },
    totals: {
      invoiceCount: invoices.length,
      revenue: roundTo(revenue, 2),
      outstanding: roundTo(outstanding, 2),
    },
    topClients,
    topVendors,
    topProducts,
  };
}
