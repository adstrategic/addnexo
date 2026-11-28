import assert from "node:assert/strict";
import test from "node:test";

import { dedupeStatementInvoices } from "./invoices.utils.js";

const inv = (FGNro: number, FGFacturaDeSaldo: boolean) => ({
  FGFacturaDeSaldo,
  FGNro,
});

void test("keeps the regular invoice when a balance invoice has the same number", () => {
  assert.deepEqual(
    dedupeStatementInvoices([inv(5, true), inv(5, false), inv(6, false)]),
    [inv(5, false), inv(6, false)],
  );
});

void test("uses the balance invoice when no regular invoice has that number", () => {
  assert.deepEqual(dedupeStatementInvoices([inv(7, true), inv(8, false)]), [
    inv(7, true),
    inv(8, false),
  ]);
});
