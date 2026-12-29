import { toPrismaDateOnly } from "./civil-date.js";

/**
 * Calendar helpers for a given timezone. The timezone is always required: each
 * organization has its own, see organization-clock.ts for "today".
 */

/** Used for organizations that have not confirmed their timezone yet. */
export const DEFAULT_TIMEZONE = "America/Bogota";

/**
 * Whether `timeZone` is an IANA name this server knows. Fixed offsets such as
 * "-05:00" are rejected because they ignore daylight saving time.
 */
export function isValidTimezone(timeZone: string): boolean {
  if (/^[+-]/.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Calendar date YYYY-MM-DD of an instant in the given timezone. */
export function toDateStringInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Whether a civil date (YYYY-MM-DD) is a Monday or a Thursday. */
export function isMondayOrThursday(isoDate: string): boolean {
  const weekday = toPrismaDateOnly(isoDate).getUTCDay();
  return weekday === 1 || weekday === 4;
}

/** Calendar date of an instant as dd-mm-yyyy in the given timezone. */
export function formatDateDdMmYyyyInTimezone(
  date: Date,
  timeZone: string,
): string {
  const [year, month, day] = toDateStringInTimezone(date, timeZone).split("-");
  return `${day}-${month}-${year}`;
}
