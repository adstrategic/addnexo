import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  formatDateDdMmYyyyInTimezone,
  isMondayOrThursday,
  isValidTimezone,
  toDateStringInTimezone,
} from "./business-dates.js";
import { addCalendarDays } from "./civil-date.js";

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

void describe("toDateStringInTimezone", () => {
  for (const machineZone of ["UTC", "America/Bogota", "Asia/Tokyo"]) {
    void it(`gives each zone its own day with the server in ${machineZone}`, () => {
      const previous = process.env.TZ;
      process.env.TZ = machineZone;
      try {
        for (const [instant, days] of CASES) {
          for (const [zone, day] of Object.entries(days)) {
            assert.equal(
              toDateStringInTimezone(new Date(instant), zone),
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

void describe("isValidTimezone", () => {
  void it("accepts IANA names, also the older alias a browser may send", () => {
    for (const zone of [
      "America/Argentina/Buenos_Aires",
      "America/Buenos_Aires",
      "America/New_York",
      "Pacific/Honolulu",
    ]) {
      assert.equal(isValidTimezone(zone), true, zone);
    }
  });

  void it("rejects unknown names and fixed offsets", () => {
    for (const zone of ["", "America/Springfield", "-05:00", "+03:00"]) {
      assert.equal(isValidTimezone(zone), false, zone);
    }
  });
});

void describe("civil day helpers", () => {
  void it("adds days across months, years and clock changes", () => {
    assert.equal(addCalendarDays("2026-12-31", 30), "2027-01-30");
    assert.equal(addCalendarDays("2028-02-28", 1), "2028-02-29");
    assert.equal(addCalendarDays("2026-10-31", 2), "2026-11-02");
  });

  void it("knows the statement days", () => {
    assert.equal(isMondayOrThursday("2026-12-28"), true); // Monday
    assert.equal(isMondayOrThursday("2026-12-31"), true); // Thursday
    assert.equal(isMondayOrThursday("2027-01-01"), false); // Friday
  });

  void it("prints the day of the zone", () => {
    const instant = new Date("2027-01-01T04:30:00Z");
    assert.equal(
      formatDateDdMmYyyyInTimezone(instant, "America/Bogota"),
      "31-12-2026",
    );
    assert.equal(
      formatDateDdMmYyyyInTimezone(instant, "America/Sao_Paulo"),
      "01-01-2027",
    );
  });
});
