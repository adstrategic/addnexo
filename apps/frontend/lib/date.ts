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
 */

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

/** Strip the time component, returning a Date at local midnight (for date-only comparisons). */
export function toDateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Combine a calendar date with the current time-of-day in UTC and return it as
 * an ISO string. Used when submitting `@db.Date` fields so the stored day is
 * stable regardless of the client timezone.
 */
export function combineDateWithCurrentTimeUTC(date: Date): string {
  const now = new Date();
  const combined = new Date(
    Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
  return combined.toISOString();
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
