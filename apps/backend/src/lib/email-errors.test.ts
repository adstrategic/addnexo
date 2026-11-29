import assert from "node:assert/strict";
import test from "node:test";

import { isTransientError } from "./email.service.js";

void test("Resend unreachable (DNS / network) is temporary", () => {
  // What resend@6 returns when fetch() fails: it does not throw.
  assert.equal(
    isTransientError({
      message: "Unable to fetch data. The request could not be resolved.",
      name: "application_error",
      statusCode: null,
    }),
    true,
  );
});

void test("rate limits, timeouts and server errors are temporary", () => {
  assert.equal(isTransientError({ name: "rate_limit_exceeded" }), true);
  assert.equal(isTransientError({ name: "internal_server_error" }), true);
  for (const statusCode of [408, 429, 500, 502, 503, 504]) {
    assert.equal(
      isTransientError({ name: "application_error", statusCode }),
      true,
    );
  }
});

void test("network errors are temporary, also when wrapped by fetch()", () => {
  assert.equal(isTransientError({ code: "EAI_AGAIN" }), true);
  assert.equal(isTransientError({ code: "ECONNRESET" }), true);
  const fetchFailed = new TypeError("fetch failed", {
    cause: Object.assign(new Error("getaddrinfo EAI_AGAIN api.resend.com"), {
      code: "EAI_AGAIN",
    }),
  });
  assert.equal(isTransientError(fetchFailed), true);
});

void test("rejected requests are permanent", () => {
  assert.equal(
    isTransientError({ name: "validation_error", statusCode: 422 }),
    false,
  );
  assert.equal(
    isTransientError({ name: "invalid_from_address", statusCode: 403 }),
    false,
  );
  assert.equal(
    isTransientError({ name: "application_error", statusCode: 400 }),
    false,
  );
  assert.equal(isTransientError(new Error("boom")), false);
  assert.equal(isTransientError(null), false);
  assert.equal(isTransientError("oops"), false);
});
