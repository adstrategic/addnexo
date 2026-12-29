import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  lastSelectableDay,
  periodOfIsoDate,
  toIsoDateInTimeZone,
} from "./date";
import { formatearFecha, getDaysFromDueDate } from "./utils";

/** The last evening of a month or year is where a wrong clock shows. */
const CASES: [instant: string, days: Record<string, string>][] = [
  // New Year's Eve moves west: Sao Paulo, then Bogota/New York, Mexico, Los Angeles.
  [
    "2027-01-01T02:30:00Z",
    {
      "America/Bogota": "2026-12-31",
      "America/Los_Angeles": "2026-12-31",
      "America/Mexico_City": "2026-12-31",
      "America/New_York": "2026-12-31",
      "America/Sao_Paulo": "2026-12-31",
    },
  ],
  [
    "2027-01-01T04:30:00Z",
    {
      "America/Bogota": "2026-12-31",
      "America/Los_Angeles": "2026-12-31",
      "America/Mexico_City": "2026-12-31",
      "America/New_York": "2026-12-31",
      "America/Sao_Paulo": "2027-01-01",
    },
  ],
  [
    "2027-01-01T05:30:00Z",
    {
      "America/Bogota": "2027-01-01",
      "America/Los_Angeles": "2026-12-31",
      "America/Mexico_City": "2026-12-31",
      "America/New_York": "2027-01-01",
      "America/Sao_Paulo": "2027-01-01",
    },
  ],
  [
    "2027-01-01T08:00:00Z",
    { "America/Los_Angeles": "2027-01-01", "America/Mexico_City": "2027-01-01" },
  ],
  // Summer time: New York is one hour ahead of Bogota, Mexico no longer changes.
  [
    "2026-08-01T04:00:00Z",
    {
      "America/Bogota": "2026-07-31",
      "America/Los_Angeles": "2026-07-31",
      "America/Mexico_City": "2026-07-31",
      "America/New_York": "2026-08-01",
    },
  ],
  // The clocks change on Nov 1 2026: that day starts at 04:00Z and ends at 05:00Z.
  ["2026-11-01T03:59:59Z", { "America/New_York": "2026-10-31" }],
  ["2026-11-01T04:00:00Z", { "America/New_York": "2026-11-01" }],
  ["2026-11-02T04:59:59Z", { "America/New_York": "2026-11-01" }],
  ["2026-11-02T05:00:00Z", { "America/New_York": "2026-11-02" }],
  // Leap day.
  ["2028-03-01T04:59:00Z", { "America/Bogota": "2028-02-29" }],
];

describe("toIsoDateInTimeZone", () => {
  for (const machineZone of ["UTC", "America/Bogota", "Asia/Tokyo"]) {
    it(`gives each zone its own day with the device in ${machineZone}`, () => {
      const previous = process.env.TZ;
      process.env.TZ = machineZone;
      try {
        for (const [instant, days] of CASES) {
          for (const [zone, day] of Object.entries(days)) {
            assert.equal(
              toIsoDateInTimeZone(new Date(instant), zone),
              day,
              `${zone} at ${instant}`,
            );
          }
        }
      } finally {
        if (previous === undefined) delete process.env.TZ;
        else process.env.TZ = previous;
      }
    });
  }
});

describe("working period", () => {
  it("gets the period of a day", () => {
    assert.deepEqual(periodOfIsoDate("2026-12-31"), { mes: 12, ano: 26 });
    assert.deepEqual(periodOfIsoDate("2027-01-01"), { mes: 1, ano: 27 });
  });

  it("stops at today only in the current month", () => {
    assert.equal(lastSelectableDay(12, 26, "2026-12-29"), "2026-12-29");
    assert.equal(lastSelectableDay(12, 26, "2027-01-01"), "2026-12-31");
    assert.equal(lastSelectableDay(2, 28, "2028-05-10"), "2028-02-29");
  });
});

describe("due dates", () => {
  it("counts days from the organization's today", () => {
    assert.equal(getDaysFromDueDate("2026-12-31", "2026-12-31").days, 0);
    assert.equal(getDaysFromDueDate("2026-12-31", "2027-01-01").days, 1);
    assert.equal(getDaysFromDueDate("2027-01-05", "2026-12-31").days, -5);
    assert.deepEqual(getDaysFromDueDate("2026-12-31", "2027-01-30"), {
      days: 30,
      isOverdue30: true,
    });
    assert.equal(getDaysFromDueDate(null, "2026-12-31").days, null);
  });

  it("counts exact days across a clock change", () => {
    assert.equal(getDaysFromDueDate("2026-10-31", "2026-11-02").days, 2);
    assert.equal(getDaysFromDueDate("2026-03-07", "2026-03-09").days, 2);
  });
});

describe("formatearFecha", () => {
  it("shows an exact moment on the organization's day", () => {
    const moment = "2027-01-01T04:30:00.000Z";
    const show = (timeZone: string) =>
      formatearFecha(moment, { conTiempo: true, timeZone });
    assert.equal(show("America/Los_Angeles"), "Dec 31, 2026");
    assert.equal(show("America/Sao_Paulo"), "Jan 1, 2027");
  });

  it("never moves a calendar day", () => {
    assert.equal(formatearFecha("2026-12-31"), "Dec 31, 2026");
  });
});
