import assert from "node:assert/strict";
import test from "node:test";

import {
  parseAnalystContext,
  resolvePeriod,
} from "./analyst.context.js";

const sample = {
  organizationId: "org_abc",
  userId: "user_1",
  userEmail: "admin@example.com",
  mes: 6,
  ano: 26,
};

void test("parseAnalystContext accepts valid JSON metadata", () => {
  const ctx = parseAnalystContext(JSON.stringify(sample));
  assert.deepEqual(ctx, sample);
});

void test("parseAnalystContext rejects missing metadata", () => {
  assert.throws(() => parseAnalystContext(undefined), /Missing/);
  assert.throws(() => parseAnalystContext(""), /Missing/);
});

void test("parseAnalystContext rejects invalid JSON", () => {
  assert.throws(() => parseAnalystContext("{not-json"), /Invalid/);
});

void test("parseAnalystContext rejects spoofed shape (missing org)", () => {
  assert.throws(
    () =>
      parseAnalystContext(
        JSON.stringify({ userId: "x", userEmail: "a@b.c", mes: 1, ano: 26 }),
      ),
  );
});

void test("resolvePeriod defaults to trusted active period when omitted", () => {
  const ctx = parseAnalystContext(JSON.stringify(sample));
  assert.deepEqual(resolvePeriod(ctx), { mes: 6, ano: 26 });
  assert.deepEqual(resolvePeriod(ctx, null, null), { mes: 6, ano: 26 });
  assert.deepEqual(resolvePeriod(ctx, undefined, undefined), {
    mes: 6,
    ano: 26,
  });
});

void test("resolvePeriod uses explicit period for comparisons", () => {
  const ctx = parseAnalystContext(JSON.stringify(sample));
  assert.deepEqual(resolvePeriod(ctx, 1, 26), { mes: 1, ano: 26 });
  assert.deepEqual(resolvePeriod(ctx, 2, 26), { mes: 2, ano: 26 });
});
