import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";

import { FieldValidationError } from "../errors/EntityErrors.js";
import {
  buildOrderBy,
  parseSortQuery,
  type SortMap,
  sortParamsSchema,
} from "./list-sort.js";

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
  const map: SortMap<"client" | "code" | "date", OrderBy> = {
    client: (o) => ({ client: { name: o } }),
    code: (o) => [{ group: o }, { code: o }],
    date: (o) => ({ createdAt: o }),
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

  void it("flattens multi-column keys before the tiebreaker", () => {
    assert.deepEqual(buildOrderBy(map, "code", "asc", { id: "desc" }), [
      { group: "asc" },
      { code: "asc" },
      { id: "desc" },
    ]);
  });
});

void describe("parseSortQuery", () => {
  const keys = ["name", "phone"] as const;

  void it("defaults when the query has no sort params", () => {
    assert.deepEqual(parseSortQuery({ page: "2" }, keys, "name", "asc"), {
      sortBy: "name",
      sortOrder: "asc",
    });
  });

  void it("throws a 400 FieldValidationError for unknown keys", () => {
    assert.throws(
      () => parseSortQuery({ sortBy: "CPassword" }, keys, "name", "asc"),
      (err) => err instanceof FieldValidationError && err.statusCode === 400,
    );
  });
});
