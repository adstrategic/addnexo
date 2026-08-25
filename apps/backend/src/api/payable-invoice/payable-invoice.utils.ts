import type { EstadoPayableInvoice, Prisma } from "@repo/db";

import type { PayableInvoiceSortField } from "./payable-invoice.validator.js";

/** Money rounding used across every payable-invoice amount. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

interface BuildWhereOptions {
  dateFrom?: Date;
  dateTo?: Date;
  estado?: EstadoPayableInvoice;
  organizationId: string;
  proveedorId?: number;
  search?: string;
}

/**
 * Filter clause for the payable-invoice listing. Search matches the supplier's
 * own invoice number, the supplier name, and — when the term is numeric — the
 * internal invoice number.
 */
export const buildPayableInvoiceWhere = ({
  dateFrom,
  dateTo,
  estado,
  organizationId,
  proveedorId,
  search,
}: BuildWhereOptions): Prisma.PayableInvoiceGWhereInput => {
  const where: Prisma.PayableInvoiceGWhereInput = {
    PIGOrganizationId: organizationId,
  };

  if (estado) where.PIGEstado = estado;
  if (proveedorId) where.PIGProveedorId = proveedorId;

  if (dateFrom || dateTo) {
    let nextDay: Date | undefined;
    if (dateTo) {
      // The filter sends a calendar day (midnight), so the range closes on the
      // NEXT day's midnight — otherwise invoices dated later that same day would
      // fall outside the selected range.
      nextDay = new Date(dateTo);
      nextDay.setDate(nextDay.getDate() + 1);
    }
    where.PIGFechaCreado = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(nextDay ? { lt: nextDay } : {}),
    };
  }

  if (search) {
    const searchNumber = Number.parseInt(search, 10);
    where.OR = [
      { PIGNroFactura: { contains: search, mode: "insensitive" } },
      { mproved: { MPDescripcion: { contains: search, mode: "insensitive" } } },
      ...(Number.isNaN(searchNumber) ? [] : [{ PIGNro: searchNumber }]),
    ];
  }

  return where;
};

/**
 * Sort clause for the payable-invoice listing. Always ends with a stable
 * tiebreaker so pagination cannot repeat or skip rows on ties.
 */
export const buildPayableInvoiceOrderBy = (
  sortBy: PayableInvoiceSortField = "PIGFechaCreado",
  sortOrder: Prisma.SortOrder = "desc",
): Prisma.PayableInvoiceGOrderByWithRelationInput[] => {
  const tiebreaker: Prisma.PayableInvoiceGOrderByWithRelationInput = {
    PIGId: "desc",
  };

  if (sortBy === "supplier") {
    return [{ mproved: { MPDescripcion: sortOrder } }, tiebreaker];
  }
  return [{ [sortBy]: sortOrder }, tiebreaker];
};

/**
 * Header totals for an invoice. Payable invoices carry no tax of their own —
 * net, gross and the opening balance are all the sum of the line nets.
 */
export const calculatePayableInvoiceTotal = (netos: number[]) =>
  round2(netos.reduce((sum, neto) => sum + neto, 0));

/**
 * New balance after a CXP movement. Payments and credit notes reduce it, debit
 * notes increase it.
 */
export const calculateNewBalance = (
  saldoActual: number | Prisma.Decimal | string,
  valor: number | Prisma.Decimal | string,
  direccion: "increase" | "reduce",
) => {
  const saldo = Number(saldoActual);
  const monto = Number(valor);
  return round2(direccion === "reduce" ? saldo - monto : saldo + monto);
};

/**
 * Confines a date to a period so a CostVariance always has a well-defined
 * position in that period's chronological replay.
 *
 * Clamping is correct HERE and only here: CVFecha is an internal replay-ordering
 * key with no business meaning. A package list's PLGFechaRecepcion is the
 * opposite — user-entered data transcribed from a physical document — so that
 * one is rejected when out of period, never rewritten.
 */
export const clampToPeriod = (fecha: Date, mes: number, ano: number): Date => {
  const first = new Date(2000 + ano, mes - 1, 1);
  const last = new Date(2000 + ano, mes, 0, 23, 59, 59, 999);
  if (fecha < first) return first;
  if (fecha > last) return last;
  return fecha;
};
