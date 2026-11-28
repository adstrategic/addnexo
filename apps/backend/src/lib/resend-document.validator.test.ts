import assert from "node:assert/strict";
import test from "node:test";

import {
  emailRecipientsSchema,
  MAX_DOCUMENT_RECIPIENTS,
} from "./resend-document.validator.js";

void test("trims and dedupes recipients case-insensitively", () => {
  assert.deepEqual(
    emailRecipientsSchema.parse([" a@x.com", "A@X.com", "b@y.com "]),
    ["a@x.com", "b@y.com"],
  );
});

void test("rejects an empty list and invalid emails", () => {
  assert.equal(emailRecipientsSchema.safeParse([]).success, false);
  assert.equal(emailRecipientsSchema.safeParse(["nope"]).success, false);
});

void test(`accepts up to ${String(MAX_DOCUMENT_RECIPIENTS)} recipients`, () => {
  const emails = (n: number) =>
    Array.from({ length: n }, (_, i) => `u${String(i)}@x.com`);
  assert.equal(
    emailRecipientsSchema.safeParse(emails(MAX_DOCUMENT_RECIPIENTS)).success,
    true,
  );
  assert.equal(
    emailRecipientsSchema.safeParse(emails(MAX_DOCUMENT_RECIPIENTS + 1))
      .success,
    false,
  );
  // Duplicates don't count against the limit.
  assert.equal(
    emailRecipientsSchema.safeParse([
      ...emails(MAX_DOCUMENT_RECIPIENTS),
      "U0@X.COM",
    ]).success,
    true,
  );
});
