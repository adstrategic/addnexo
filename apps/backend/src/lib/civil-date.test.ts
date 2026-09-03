import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { toIsoDateOnly, toPrismaDateOnly } from "./civil-date.js";
import { civilDateToPrismaSchema } from "./civil-date.schema.js";

describe("toPrismaDateOnly", () => {
  it("parses YYYY-MM-DD to UTC midnight of that civil day", () => {
    const d = toPrismaDateOnly("2026-03-15");
    assert.equal(d.toISOString(), "2026-03-15T00:00:00.000Z");
  });

  it("rejects non-padded month/day", () => {
    assert.throws(() => toPrismaDateOnly("2026-3-15"), /Invalid civil date/);
  });

  it("rejects ISO datetime strings", () => {
    assert.throws(
      () => toPrismaDateOnly("2026-03-15T05:00:00.000Z"),
      /Invalid civil date/,
    );
  });
});

describe("toIsoDateOnly", () => {
  it("returns civil strings unchanged", () => {
    assert.equal(toIsoDateOnly("2026-03-15"), "2026-03-15");
  });

  it("formats Prisma UTC-midnight Date as the same civil day", () => {
    assert.equal(
      toIsoDateOnly(new Date("2026-03-15T00:00:00.000Z")),
      "2026-03-15",
    );
  });

  it("formats Prisma-style ISO strings via UTC parts", () => {
    assert.equal(toIsoDateOnly("2026-03-15T00:00:00.000Z"), "2026-03-15");
  });
});

describe("civilDateToPrismaSchema", () => {
  it("parses YYYY-MM-DD to a Prisma Date at UTC midnight", () => {
    const d = civilDateToPrismaSchema.parse("2026-03-15");
    assert.equal(d.toISOString(), "2026-03-15T00:00:00.000Z");
  });

  it("rejects ISO datetime strings", () => {
    assert.throws(() =>
      civilDateToPrismaSchema.parse("2026-03-15T05:00:00.000Z"),
    );
  });
});
