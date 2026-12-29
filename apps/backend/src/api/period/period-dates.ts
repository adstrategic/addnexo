/**
 * Pure calendar helpers for accounting periods (no DB access), so read
 * queries can be scoped to the user's working period.
 */
import { toPrismaDateOnly } from "../../lib/civil-date.js";

export interface PeriodRef {
  ano: number;
  mes: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Two-digit `ano` (26) → full year (2026). Full years pass through. */
export function expandAno(ano: number): number {
  return ano >= 100 ? ano : 2000 + ano;
}

/** Accounting period a civil date `YYYY-MM-DD` belongs to. */
export function periodOfIsoDate(iso: string): PeriodRef {
  const [year, month] = iso.split("-").map(Number);
  return { ano: (year ?? 0) % 100, mes: month ?? 0 };
}

/** First and last civil day (YYYY-MM-DD) of an accounting period. */
export function periodBounds(period: PeriodRef): { first: string; last: string } {
  const year = expandAno(period.ano);
  const lastDay = new Date(Date.UTC(year, period.mes, 0)).getUTCDate();
  return {
    first: `${String(year)}-${pad(period.mes)}-01`,
    last: `${String(year)}-${pad(period.mes)}-${pad(lastDay)}`,
  };
}

/** Inclusive Prisma `@db.Date` range covering the whole period. */
export function periodPrismaRange(period: PeriodRef): { gte: Date; lte: Date } {
  const { first, last } = periodBounds(period);
  return { gte: toPrismaDateOnly(first), lte: toPrismaDateOnly(last) };
}

/**
 * Intersects an optional client date range with the period range. The client
 * can narrow the window but never widen it past the period. When the ranges do
 * not overlap, `gte > lte` and the query matches nothing.
 */
export function clampRangeToPeriod(
  period: PeriodRef,
  from?: Date,
  to?: Date,
): { gte: Date; lte: Date } {
  const range = periodPrismaRange(period);
  return {
    gte: from && from > range.gte ? from : range.gte,
    lte: to && to < range.lte ? to : range.lte,
  };
}

/** Whole days in an inclusive civil date range (1 for a single day). */
export function inclusiveDays(range: { gte: Date; lte: Date }): number {
  const ms = range.lte.getTime() - range.gte.getTime();
  return Math.max(Math.round(ms / 86_400_000) + 1, 0);
}
