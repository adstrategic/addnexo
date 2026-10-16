import { type Period, periodSortKey } from "../period/period.service.js";

/** Anything stored per period with Kardex/KardexLote-style month columns. */
export interface PeriodRow {
  KAno: number;
  KMes: number;
}

/**
 * For returns: the row of `period` itself, otherwise the latest row from an
 * EARLIER period (a sold-out lot is not carried into later months, but goods
 * can still be returned into it). Never a row from a later period.
 */
export function pickReturnPeriodRow<T extends PeriodRow>(
  rows: T[],
  period: Period,
): T | undefined {
  const target = periodSortKey(period.mes, period.ano);
  let best: T | undefined;
  let bestKey = -Infinity;
  for (const row of rows) {
    const key = periodSortKey(row.KMes, row.KAno);
    if (key > target) continue;
    if (key > bestKey) {
      best = row;
      bestKey = key;
    }
  }
  return best;
}
