import type { NextFunction, Request, Response } from "express";

import { EntityValidationError } from "../../errors/EntityErrors.js";
import { toDateStringInTimezone } from "../../lib/business-dates.js";
import { getContext } from "../../middleware/context.middleware.js";
import {
  buildPeriodLabel,
  checkClosingStatus,
  comparePeriods,
  isPeriodOpen,
  type Period,
} from "./period.service.js";

/**
 * Inventory may only change in the CURRENT period: the active period must be
 * open, be the current calendar month (business timezone), and every earlier
 * month must be closed. Any other active period is read-only for inventory —
 * that is what closing periods is for.
 */
export type InventoryPeriodCheck = { ok: false; reason: string } | { ok: true };

/** Calendar period of a civil date `YYYY-MM-DD`. */
export function periodOfIsoDate(iso: string): Period {
  const [year, month] = iso.split("-").map(Number);
  return { ano: (year ?? 0) % 100, mes: month ?? 0 };
}

/** Pure decision, so the rule can be tested without a database. */
export function evaluateInventoryPeriodWrite(input: {
  /** Months before `period` that still need closing, oldest first. */
  earlierNeedingClose: Period[];
  isClosed: boolean;
  period: Period;
  /** Today's civil date in the business timezone. */
  todayIso: string;
}): InventoryPeriodCheck {
  const label = buildPeriodLabel(input.period.mes, input.period.ano);
  if (input.isClosed) {
    return {
      ok: false,
      reason: `${label} is closed. Inventory can't change in a closed period.`,
    };
  }

  const current = periodOfIsoDate(input.todayIso);
  const currentLabel = buildPeriodLabel(current.mes, current.ano);
  const order = comparePeriods(input.period, current);
  if (order < 0) {
    return {
      ok: false,
      reason: `Inventory can only change in the current period (${currentLabel}). Close ${label} and switch to ${currentLabel}.`,
    };
  }
  if (order > 0) {
    return {
      ok: false,
      reason: `Inventory can only change in the current period (${currentLabel}). Switch to ${currentLabel}.`,
    };
  }

  const blocking = input.earlierNeedingClose.find(
    (p) => comparePeriods(p, input.period) < 0,
  );
  if (blocking) {
    return {
      ok: false,
      reason: `Close ${buildPeriodLabel(blocking.mes, blocking.ano)} before changing inventory.`,
    };
  }

  return { ok: true };
}

/** Loads what the rule needs and evaluates it for an organization's period. */
export async function checkInventoryPeriodWritable(
  organizationId: string,
  period: Period,
  now: Date = new Date(),
): Promise<InventoryPeriodCheck> {
  const [open, status] = await Promise.all([
    isPeriodOpen(organizationId, period.mes, period.ano),
    checkClosingStatus(organizationId),
  ]);
  return evaluateInventoryPeriodWrite({
    earlierNeedingClose: status.periodsNeedingClose,
    isClosed: !open,
    period,
    todayIso: toDateStringInTimezone(now),
  });
}

/** Throws a 400 with the user-facing reason when inventory can't change. */
export async function assertInventoryPeriodWritable(
  organizationId: string,
  period: Period,
): Promise<void> {
  const check = await checkInventoryPeriodWritable(organizationId, period);
  if (!check.ok) throw new EntityValidationError(check.reason);
}

/**
 * Route guard for endpoints that change inventory (or documents that will):
 * the user's active period must be the current, open period.
 */
export async function requireInventoryWritablePeriod(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { ano, mes, organizationId } = getContext(req);
    await assertInventoryPeriodWritable(organizationId, { ano, mes });
    next();
  } catch (err) {
    next(err);
  }
}
