import assert from "node:assert/strict";
import test from "node:test";

import { isDispatchOrderAutoPdfName } from "./dispatch-order-auto-pdf-name.js";

void test("recognises the PDFs generated on emit", () => {
  assert.equal(isDispatchOrderAutoPdfName("dispatch-order-12.pdf"), true);
  assert.equal(
    isDispatchOrderAutoPdfName("dispatch-order-12-client.pdf"),
    true,
  );
});

void test("anything else is a user upload (signed document)", () => {
  assert.equal(isDispatchOrderAutoPdfName("signed.pdf"), false);
  assert.equal(isDispatchOrderAutoPdfName("dispatch-order-12.jpg"), false);
  assert.equal(
    isDispatchOrderAutoPdfName("dispatch-order-12 signed.pdf"),
    false,
  );
  assert.equal(isDispatchOrderAutoPdfName("scan-dispatch-order-12.pdf"), false);
});
