import { EntityValidationError } from "../../errors/EntityErrors.js";
import { toDateStringInTimezone } from "../../lib/business-dates.js";
import { toIsoDateOnly } from "../../lib/civil-date.js";
import { buildPeriodLabel, expandAno, type Period } from "../period/period.service.js";

export interface ReceptionDateCheck {
  /** `PLGFechaRecepcion` — a `@db.Date` calendar day at UTC midnight. */
  fechaRecepcion: Date;
  /** The user's active accounting period, resolved server-side per request. */
  period: Period;
  /** `POGFechaCreado` — a `@db.Date` calendar day at UTC midnight. */
  poFechaCreado: Date;
  /** `POGFechaEmision` — a real instant, null until the order is issued. */
  poFechaEmision: Date | null;
  /** The organization's timezone: decides the day of `today` and of the issue. */
  timeZone: string;
  /** Injectable for tests; a real instant. */
  today?: Date;
}

/**
 * Rejects a reception date outside the window a package list may be dated in:
 *
 *     max(purchase order issue date, first day of active period)
 *       .. min(today, last day of active period)
 *
 * The active period is the hard frame — receptions file into it regardless of
 * the date typed, so a date outside it would put (say) a June date on a July
 * kardex row and sort ahead of every genuine July movement when
 * `recomputarCostosPeriodo` replays the month. See
 * RECEPTION_DATE_PERIOD_CONSTRAINT.md.
 *
 * Within that frame the purchase order raises the floor (goods cannot arrive
 * before they were ordered) and today lowers the ceiling (they cannot arrive
 * tomorrow). An order issued in an earlier — typically closed — period pushes
 * the floor nowhere, so the window simply opens on day 1 of the active period.
 *
 * Rejecting rather than clamping is deliberate: `PLGFechaRecepcion` is
 * transcribed from a physical packing document, and silently rewriting it would
 * make the kardex disagree with the paper in the warehouse.
 */
export function assertReceptionDateAllowed({
  fechaRecepcion,
  period,
  poFechaCreado,
  poFechaEmision,
  timeZone,
  today = new Date(),
}: ReceptionDateCheck): void {
  // Every comparison below is on `YYYY-MM-DD` strings, which order
  // lexicographically — no Date arithmetic, no timezone drift mid-comparison.
  const recepcion = toIsoDateOnly(fechaRecepcion);
  const { periodEnd, periodStart } = periodBounds(period);

  // 1. Inside the active period's calendar month.
  if (recepcion < periodStart || recepcion > periodEnd) {
    throw new EntityValidationError(
      `Movements for this period must be dated within ${buildPeriodLabel(period.mes, period.ano)}.`,
    );
  }

  // 2. Not in the future. `today` is an instant, so it collapses to a civil day
  //    in the organization's timezone: read as UTC it would roll over in the
  //    evening and let users date a reception tomorrow.
  const hoy = toDateStringInTimezone(today, timeZone);
  if (recepcion > hoy) {
    throw new EntityValidationError(
      `Reception date cannot be in the future. Today is ${hoy}.`,
    );
  }

  // 3. Not before the order was placed. Only bites when the order was issued
  //    inside the active period — an earlier issue date already sits below
  //    periodStart, which check 1 enforces.
  const emision = purchaseOrderIssueDay(poFechaEmision, poFechaCreado, timeZone);
  if (recepcion < emision) {
    throw new EntityValidationError(
      `Reception date cannot be earlier than the purchase order's issue date (${emision}).`,
    );
  }
}

/** First and last calendar day of a period, as `YYYY-MM-DD`. */
function periodBounds(period: Period): { periodEnd: string; periodStart: string } {
  const year = expandAno(period.ano);
  const mes = String(period.mes).padStart(2, "0");
  return {
    periodStart: `${String(year)}-${mes}-01`,
    // Day 0 of the following month is the last day of this one.
    periodEnd: toIsoDateOnly(new Date(Date.UTC(year, period.mes, 0))),
  };
}

/**
 * The day the order was placed, as `YYYY-MM-DD`.
 *
 * The two columns need different treatment and must not be collapsed into one
 * `Date` before reaching here: `POGFechaEmision` is an instant, so it takes the
 * organization's timezone, while `POGFechaCreado` is a `@db.Date` already anchored at
 * UTC midnight — running that one through a timezone would shift it a day back
 * and quietly widen the window.
 */
function purchaseOrderIssueDay(
  poFechaEmision: Date | null,
  poFechaCreado: Date,
  timeZone: string,
): string {
  return poFechaEmision
    ? toDateStringInTimezone(poFechaEmision, timeZone)
    : toIsoDateOnly(poFechaCreado);
}
