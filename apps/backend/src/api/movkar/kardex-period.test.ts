import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pickReturnPeriodRow } from "./kardex-period.js";

const AUGUST = { ano: 26, mes: 8 };
const row = (KMes: number, KAno: number) => ({ KAno, KMes, id: `${KMes}/${KAno}` });

void describe("pickReturnPeriodRow", () => {
  void it("prefers the row of the period itself", () => {
    assert.equal(
      pickReturnPeriodRow([row(6, 26), row(8, 26), row(7, 26)], AUGUST)?.id,
      "8/26",
    );
  });

  void it("falls back to the latest earlier period", () => {
    assert.equal(
      pickReturnPeriodRow([row(5, 26), row(7, 26), row(6, 26)], AUGUST)?.id,
      "7/26",
    );
  });

  void it("orders across years", () => {
    assert.equal(
      pickReturnPeriodRow([row(12, 25), row(3, 26)], { ano: 26, mes: 1 })?.id,
      "12/25",
    );
  });

  void it("never returns a later period", () => {
    assert.equal(pickReturnPeriodRow([row(9, 26)], AUGUST), undefined);
  });
});
