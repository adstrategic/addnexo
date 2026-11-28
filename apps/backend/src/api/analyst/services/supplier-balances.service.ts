import { EstadoPayableInvoice, prisma } from "@repo/db";

import { roundTo } from "../../dashboard/dio.js";
import { toIsoDateOnly } from "../../../lib/civil-date.js";

export interface SupplierBalanceRow {
  dueDate: null | string;
  invoiceNumber: number;
  saldo: number;
  supplierId: number;
  supplierInvoiceNumber: null | string;
  supplierName: string;
  totalNet: number;
}

export interface SupplierBalancesResult {
  bySupplier: {
    invoiceCount: number;
    saldo: number;
    supplierId: number;
    supplierName: string;
  }[];
  openInvoices: SupplierBalanceRow[];
  totalOutstanding: number;
}

/**
 * Open accounts-payable balances grouped by supplier.
 */
export async function getSupplierBalances(
  organizationId: string,
): Promise<SupplierBalancesResult> {
  const invoices = await prisma.payableInvoiceG.findMany({
    where: {
      PIGOrganizationId: organizationId,
      PIGSaldo: { gt: 0 },
      PIGEstado: {
        in: [EstadoPayableInvoice.ACTIVE],
      },
    },
    select: {
      PIGNro: true,
      PIGNroFactura: true,
      PIGSaldo: true,
      PIGValorTotalNeto: true,
      PIGFechaVencimiento: true,
      PIGProveedorId: true,
      mproved: { select: { MPDescripcion: true } },
    },
    orderBy: { PIGFechaVencimiento: "asc" },
  });

  const bySupplierMap = new Map<
    number,
    { invoiceCount: number; saldo: number; supplierName: string }
  >();

  let totalOutstanding = 0;
  const openInvoices: SupplierBalanceRow[] = invoices.map((inv) => {
    const saldo = Number(inv.PIGSaldo);
    totalOutstanding += saldo;
    const supplierName = inv.mproved.MPDescripcion;
    const agg = bySupplierMap.get(inv.PIGProveedorId) ?? {
      supplierName,
      saldo: 0,
      invoiceCount: 0,
    };
    agg.saldo += saldo;
    agg.invoiceCount += 1;
    bySupplierMap.set(inv.PIGProveedorId, agg);

    return {
      invoiceNumber: inv.PIGNro,
      supplierInvoiceNumber: inv.PIGNroFactura,
      supplierId: inv.PIGProveedorId,
      supplierName,
      saldo: roundTo(saldo, 2),
      totalNet: roundTo(Number(inv.PIGValorTotalNeto), 2),
      dueDate: inv.PIGFechaVencimiento
        ? toIsoDateOnly(inv.PIGFechaVencimiento)
        : null,
    };
  });

  const bySupplier = Array.from(bySupplierMap.entries())
    .map(([supplierId, s]) => ({
      supplierId,
      supplierName: s.supplierName,
      saldo: roundTo(s.saldo, 2),
      invoiceCount: s.invoiceCount,
    }))
    .sort((a, b) => b.saldo - a.saldo);

  return {
    totalOutstanding: roundTo(totalOutstanding, 2),
    bySupplier,
    openInvoices: openInvoices.slice(0, 50),
  };
}
