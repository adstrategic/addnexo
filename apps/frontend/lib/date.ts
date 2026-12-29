/**
 * Date helpers shared across features.
 *
 * The backend stores two distinct kinds of columns:
 *   - `DateTime @db.Date`  → a calendar day, serialized at UTC midnight.
 *   - `DateTime`           → a real instant (audit timestamps, payment times).
 *
 * Calendar-day columns need normalization on the way in (so a day is not shifted
 * by the client timezone) and on the way out (so the stored day is stable).
 * Instant columns must be left untouched.
 *
 * For Zod schema building blocks that apply these rules, see `date.schema.ts`.
 *
 * "Today" is the organization's, never the device's: use `todayIso()` from
 * `usePeriod()`. An argless `new Date()` is only allowed in this file.
 */

/** Timezone of this device. Only a fallback until the organization's is known. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Civil day (`YYYY-MM-DD`) of an exact moment in a timezone. */
export function toIsoDateInTimeZone(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Today's civil day (`YYYY-MM-DD`) in a timezone. */
export function todayInTimeZone(timeZone: string): string {
  return toIsoDateInTimeZone(new Date(), timeZone);
}

/** Working period (two-digit year) a civil `YYYY-MM-DD` day belongs to. */
export function periodOfIsoDate(iso: string): { mes: number; ano: number } {
  const [year, month] = iso.split("-").map(Number);
  return { mes: month!, ano: year! % 100 };
}

/**
 * Last day that can be picked in a working period: today while the period is the
 * current month, its last day otherwise.
 */
export function lastSelectableDay(
  mes: number,
  ano: number,
  todayIso: string,
): string {
  const year = ano >= 100 ? ano : 2000 + ano;
  const month = `${year}-${String(mes).padStart(2, "0")}`;
  if (todayIso.startsWith(month)) return todayIso;
  const lastDay = new Date(Date.UTC(year, mes, 0)).getUTCDate();
  return `${month}-${lastDay}`;
}

/**
 * Normalize a Prisma `@db.Date` value (serialized as a DateTime at UTC midnight,
 * e.g. "2024-03-15T00:00:00.000Z") into a local `Date` at midnight for the same
 * calendar day. Interpreting the UTC midnight directly in a timezone behind UTC
 * would otherwise render the previous day.
 */
export function fixedDateFromPrisma(date: Date): Date {
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Convenience wrapper that accepts either the raw string or a `Date` (as they
 * arrive over the wire) and returns the normalized calendar `Date`. This is the
 * single transform that response schemas should use for `@db.Date` fields.
 */
export function fromPrismaDateOnly(value: string | Date): Date {
  return fixedDateFromPrisma(value instanceof Date ? value : new Date(value));
}

/**
 * Format a `Date` as a `YYYY-MM-DD` string from its local calendar parts, for
 * use in query-string filters. Unlike `toISOString().slice(0, 10)`, this does
 * not shift the day for clients behind UTC.
 */
export function toDateParam(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Parse a civil `YYYY-MM-DD` string into a local `Date` at midnight.
 * Inverse of `toDateParam` — does not interpret the string as UTC.
 */
export function fromDateParam(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year!, month! - 1, day!);
}
