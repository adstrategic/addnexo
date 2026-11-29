import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { toIsoDateOnly, toPrismaDateOnly } from "../../lib/civil-date.js";
import {
  clampRangeToPeriod,
  inclusiveDays,
  periodBounds,
  periodPrismaRange,
} from "./period-dates.js";

const iso = (r: { gte: Date; lte: Date }) => ({
  gte: toIsoDateOnly(r.gte),
  lte: toIsoDateOnly(r.lte),
});
const d = toPrismaDateOnly;

describe("periodBounds", () => {
  it("handles two-digit years and month lengths", () => {
    assert.deepEqual(periodBounds({ mes: 9, ano: 26 }), {
      first: "2026-09-01",
      last: "2026-09-30",
    });
    assert.deepEqual(periodBounds({ mes: 12, ano: 2026 }), {
      first: "2026-12-01",
      last: "2026-12-31",
    });
  });

  it("handles February in a leap year", () => {
    assert.equal(periodBounds({ mes: 2, ano: 28 }).last, "2028-02-29");
    assert.equal(periodBounds({ mes: 2, ano: 26 }).last, "2026-02-28");
  });
});

describe("periodPrismaRange", () => {
  it("returns UTC-midnight bounds for @db.Date", () => {
    const r = periodPrismaRange({ mes: 11, ano: 26 });
    assert.equal(r.gte.toISOString(), "2026-11-01T00:00:00.000Z");
    assert.equal(r.lte.toISOString(), "2026-11-30T00:00:00.000Z");
  });
});

describe("clampRangeToPeriod", () => {
  const NOV = { mes: 11, ano: 26 };

  it("defaults to the whole period without client dates", () => {
    assert.deepEqual(iso(clampRangeToPeriod(NOV)), {
      gte: "2026-11-01",
      lte: "2026-11-30",
    });
  });

  it("keeps a client range inside the period", () => {
    assert.deepEqual(
      iso(clampRangeToPeriod(NOV, d("2026-11-05"), d("2026-11-10"))),
      { gte: "2026-11-05", lte: "2026-11-10" },
    );
  });

  it("clips a partially overlapping client range", () => {
    assert.deepEqual(
      iso(clampRangeToPeriod(NOV, d("2026-09-01"), d("2026-11-10"))),
      { gte: "2026-11-01", lte: "2026-11-10" },
    );
  });

  it("yields an empty range when the client range is outside", () => {
    const r = clampRangeToPeriod(NOV, d("2026-09-01"), d("2026-09-30"));
    assert.ok(r.gte > r.lte);
    assert.equal(inclusiveDays(r), 0);
  });
});

describe("inclusiveDays", () => {
  it("counts both ends", () => {
    assert.equal(inclusiveDays(periodPrismaRange({ mes: 11, ano: 26 })), 30);
    assert.equal(inclusiveDays({ gte: d("2026-11-29"), lte: d("2026-11-29") }), 1);
  });
});
