import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { businessDateOnly } from "./business-dates.js";

void describe("businessDateOnly", () => {
  void it("keeps the Bogota day on the last evening of a month", () => {
    // 11 pm on Nov 30 in Bogota is already Dec 1 in UTC.
    const lateEvening = new Date("2026-12-01T04:00:00.000Z");
    assert.equal(
      businessDateOnly(lateEvening).toISOString(),
      "2026-11-30T00:00:00.000Z",
    );
  });

  void it("moves to the next day at midnight in Bogota", () => {
    assert.equal(
      businessDateOnly(new Date("2026-12-01T05:00:00.000Z")).toISOString(),
      "2026-12-01T00:00:00.000Z",
    );
  });
});
