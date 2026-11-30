import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";

import { buildOrderBy, type SortMap, sortParamsSchema } from "./list-sort.js";

const KEYS = ["date", "client"] as const;
const schema = z.object({
  page: z.coerce.number().optional().default(1),
  ...sortParamsSchema(KEYS, "date", "desc"),
});

void describe("sortParamsSchema", () => {
  void it("applies the defaults when params are missing", () => {
    assert.deepEqual(schema.parse({}), {
      page: 1,
      sortBy: "date",
      sortOrder: "desc",
    });
  });

  void it("accepts whitelisted keys and orders", () => {
    const parsed = schema.parse({ sortBy: "client", sortOrder: "asc" });
    assert.equal(parsed.sortBy, "client");
    assert.equal(parsed.sortOrder, "asc");
  });

  void it("rejects unknown keys and orders", () => {
    assert.equal(schema.safeParse({ sortBy: "DOGId" }).success, false);
    assert.equal(schema.safeParse({ sortOrder: "sideways" }).success, false);
  });
});

void describe("buildOrderBy", () => {
  type OrderBy = Record<string, unknown>;
  const map: SortMap<"client" | "date", OrderBy> = {
    date: (o) => ({ createdAt: o }),
    client: (o) => ({ client: { name: o } }),
  };

  void it("maps the key and appends the tiebreaker", () => {
    assert.deepEqual(buildOrderBy(map, "client", "asc", { id: "desc" }), [
      { client: { name: "asc" } },
      { id: "desc" },
    ]);
  });

  void it("passes the direction through", () => {
    assert.deepEqual(buildOrderBy(map, "date", "desc", { id: "desc" }), [
      { createdAt: "desc" },
      { id: "desc" },
    ]);
  });
});
