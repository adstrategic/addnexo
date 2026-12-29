import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateInventoryPeriodWrite } from "./inventory-period.guard.js";
import { periodOfIsoDate } from "./period-dates.js";

const JUNE = { ano: 26, mes: 6 };
const JULY = { ano: 26, mes: 7 };
const AUGUST = { ano: 26, mes: 8 };

const base = {
  earlierNeedingClose: [],
  isClosed: false,
  period: AUGUST,
  todayIso: "2026-08-03",
};

void describe("periodOfIsoDate", () => {
  void it("reads the calendar month of a civil date", () => {
    assert.deepEqual(periodOfIsoDate("2026-08-03"), AUGUST);
    assert.deepEqual(periodOfIsoDate("2027-01-31"), { ano: 27, mes: 1 });
  });
});

void describe("evaluateInventoryPeriodWrite", () => {
  void it("allows the current, open period with nothing left to close", () => {
    assert.deepEqual(evaluateInventoryPeriodWrite(base), { ok: true });
  });

  void it("blocks a closed period", () => {
    const check = evaluateInventoryPeriodWrite({
      ...base,
      isClosed: true,
      period: JULY,
    });
    assert.deepEqual(check, {
      ok: false,
      reason: "July 2026 is closed. Inventory can't change in a closed period.",
    });
  });

  void it("blocks a past open period and says to close it and switch", () => {
    const check = evaluateInventoryPeriodWrite({ ...base, period: JULY });
    assert.deepEqual(check, {
      ok: false,
      reason:
        "Inventory can only change in the current period (August 2026). Close July 2026 and switch to August 2026.",
    });
  });

  void it("blocks a future period and says to switch", () => {
    const check = evaluateInventoryPeriodWrite({
      ...base,
      period: { ano: 26, mes: 9 },
    });
    assert.ok(!check.ok);
    assert.match(check.reason, /Switch to August 2026\.$/);
  });

  void it("blocks while an earlier month still needs closing", () => {
    const check = evaluateInventoryPeriodWrite({
      ...base,
      earlierNeedingClose: [JUNE, JULY],
    });
    assert.deepEqual(check, {
      ok: false,
      reason: "Close June 2026 before changing inventory.",
    });
  });

  void it("uses the organization's date it is given at a month boundary", () => {
    // 2026-08-01 02:00 UTC is still July 31 in all of America: July is current.
    assert.deepEqual(
      evaluateInventoryPeriodWrite({
        ...base,
        period: JULY,
        todayIso: "2026-07-31",
      }),
      { ok: true },
    );
  });
});
