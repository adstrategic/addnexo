import type { Period } from "../../period/period.service.js";

import { expandAno } from "../../period/period.service.js";

const pad = (n: number) => String(n).padStart(2, "0");

/** First and last civil day (YYYY-MM-DD) of an accounting period. */
export function periodBounds(period: Period): { first: string; last: string } {
  const year = expandAno(period.ano);
  const lastDay = new Date(Date.UTC(year, period.mes, 0)).getUTCDate();
  return {
    first: `${String(year)}-${pad(period.mes)}-01`,
    last: `${String(year)}-${pad(period.mes)}-${pad(lastDay)}`,
  };
}

/**
 * Default created date for a voice-created document: today when today is
 * inside the active period (the forms' default), otherwise the period day
 * nearest to today — the last day of a past period, the first day of a future
 * one.
 */
export function defaultCreatedDate(period: Period, todayIso: string): string {
  const { first, last } = periodBounds(period);
  if (todayIso < first) return first;
  if (todayIso > last) return last;
  return todayIso;
}

export function isDateInPeriod(iso: string, period: Period): boolean {
  const { first, last } = periodBounds(period);
  return iso >= first && iso <= last;
}

/**
 * Resolves the created date: the spoken one when it is inside the active
 * period, the default when none was spoken, or an error message.
 */
export function resolveCreatedDate(
  spoken: null | string,
  period: Period,
  todayIso: string,
): { error: string; ok: false } | { ok: true; value: string } {
  if (!spoken) return { ok: true, value: defaultCreatedDate(period, todayIso) };
  if (!isDateInPeriod(spoken, period)) {
    const { first, last } = periodBounds(period);
    return {
      error: `Created date ${spoken} is outside the active period (${first} to ${last}).`,
      ok: false,
    };
  }
  return { ok: true, value: spoken };
}
