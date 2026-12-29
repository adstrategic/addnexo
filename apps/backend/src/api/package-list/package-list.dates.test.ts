import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assertReceptionDateAllowed } from "./package-list.dates.js";

/** A civil day as Prisma hands back a `@db.Date` column (UTC midnight). */
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** A real instant, as `POGFechaEmision` is stored (plain `DateTime`). */
const instant = (isoDateTime: string) => new Date(isoDateTime);

/**
 * Midday in Bogota on the given day, as an instant. `today` and `poFechaEmision`
 * are instants, so a fixture must not reuse `day()`: UTC midnight on July 20 is
 * still 19:00 on July 19 where the business is.
 */
const businessNoon = (iso: string) => new Date(`${iso}T17:00:00.000Z`);

const JULY = { mes: 7, ano: 26 };

type ReceptionInput = Parameters<typeof assertReceptionDateAllowed>[0];

/**
 * Defers the call so assert can run it, with braces so nothing is returned.
 * The organization is in Bogota unless the case says otherwise.
 */
const check =
  (input: Omit<ReceptionInput, "timeZone"> & { timeZone?: string }) => () => {
    assertReceptionDateAllowed({ timeZone: "America/Bogota", ...input });
  };

/** Issued mid-period, well clear of any timezone boundary. */
const issuedJuly10 = {
  poFechaCreado: day("2026-07-08"),
  poFechaEmision: instant("2026-07-10T14:00:00.000Z"),
};

/** Issued in a period long since closed. */
const issuedInMay = {
  poFechaCreado: day("2026-05-12"),
  poFechaEmision: instant("2026-05-14T14:00:00.000Z"),
};

describe("assertReceptionDateAllowed", () => {
  describe("the active period bounds the window", () => {
    it("rejects a date in the month before the active period", () => {
      assert.throws(
        check({
          ...issuedInMay,
          fechaRecepcion: day("2026-06-30"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
        /must be dated within July 2026/,
      );
    });

    it("rejects a date in the month after the active period", () => {
      assert.throws(
        check({
          ...issuedInMay,
          fechaRecepcion: day("2026-08-01"),
          period: JULY,
          today: businessNoon("2026-08-20"),
        }),
        /must be dated within July 2026/,
      );
    });
  });

  describe("a purchase order issued before the active period", () => {
    // The closed-period case from the spec: the floor falls back to day 1 of
    // the active period, since no earlier date is reachable anyway.
    it("allows the first day of the active period", () => {
      assert.doesNotThrow(
        check({
          ...issuedInMay,
          fechaRecepcion: day("2026-07-01"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
      );
    });
  });

  describe("a purchase order issued inside the active period", () => {
    it("rejects a reception dated before the purchase order", () => {
      assert.throws(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-09"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
        /earlier than the purchase order's issue date \(2026-07-10\)/,
      );
    });

    it("allows a reception dated on the purchase order's issue date", () => {
      assert.doesNotThrow(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-10"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
      );
    });

    it("falls back to the creation day when the order carries no issue date", () => {
      assert.throws(
        check({
          poFechaCreado: day("2026-07-08"),
          poFechaEmision: null,
          fechaRecepcion: day("2026-07-07"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
        /earlier than the purchase order's issue date \(2026-07-08\)/,
      );
    });
  });

  describe("no future dates", () => {
    it("rejects a date after today even though it is inside the period", () => {
      assert.throws(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-21"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
        /cannot be in the future/,
      );
    });

    it("allows today itself", () => {
      assert.doesNotThrow(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-20"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
      );
    });

    it("allows the period's last day once the period is in the past", () => {
      assert.doesNotThrow(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-31"),
          period: JULY,
          today: businessNoon("2026-09-09"),
        }),
      );
    });

    // An active period that has not started yet: every day in it is future.
    it("rejects the first day of an active period that has not started", () => {
      assert.throws(
        check({
          ...issuedInMay,
          fechaRecepcion: day("2026-07-01"),
          period: JULY,
          today: businessNoon("2026-06-15"),
        }),
        /cannot be in the future/,
      );
    });
  });

  describe("civil days come from the business timezone", () => {
    // 2026-07-21T02:30Z is still July 20 in Bogota (UTC-5). Reading `today` as
    // UTC would hand the user a free extra day every evening.
    it("treats a late-evening Bogota instant as that same local day", () => {
      assert.throws(
        check({
          ...issuedJuly10,
          fechaRecepcion: day("2026-07-21"),
          period: JULY,
          today: instant("2026-07-21T02:30:00.000Z"),
        }),
        /cannot be in the future/,
      );
    });

    it("reads the issue instant as its Bogota day, not its UTC day", () => {
      // Issued 2026-07-10 21:00 Bogota = 2026-07-11T02:00Z. Receiving on
      // July 10 is valid: the order was placed that day where the business is.
      assert.doesNotThrow(
        check({
          poFechaCreado: day("2026-07-08"),
          poFechaEmision: instant("2026-07-11T02:00:00.000Z"),
          fechaRecepcion: day("2026-07-10"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
      );
    });

    it("uses the day of the organization's own timezone", () => {
      // 05:30Z on July 21: July 20 in Los Angeles, already July 21 in Sao Paulo.
      const receivedOn21 = {
        ...issuedJuly10,
        fechaRecepcion: day("2026-07-21"),
        period: JULY,
        today: instant("2026-07-21T05:30:00.000Z"),
      };
      assert.throws(
        check({ ...receivedOn21, timeZone: "America/Los_Angeles" }),
        /cannot be in the future/,
      );
      assert.doesNotThrow(
        check({ ...receivedOn21, timeZone: "America/Sao_Paulo" }),
      );
    });

    it("reads the creation day straight from its UTC parts", () => {
      // POGFechaCreado is UTC midnight. Converting it to Bogota would move it
      // to the previous day and quietly widen the window.
      assert.throws(
        check({
          poFechaCreado: day("2026-07-08"),
          poFechaEmision: null,
          fechaRecepcion: day("2026-07-07"),
          period: JULY,
          today: businessNoon("2026-07-20"),
        }),
        /\(2026-07-08\)/,
      );
    });
  });
});
