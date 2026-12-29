import assert from "node:assert/strict";
import test from "node:test";

import {
  brandedSubject,
  EMAIL_LOGO_CID,
  type EmailBranding,
  emailHeaderHtml,
} from "./email.service.js";
import {
  internalCopyBcc,
  internalEmailCopiesEnabled,
} from "./internal-email-copies.js";
import {
  computeInitials,
  initialsSvgDataUrl,
  normalizeEmailList,
} from "./org-branding.utils.js";

function withNodeEnv<T>(value: string | undefined, fn: () => T): T {
  const previous = process.env.NODE_ENV;
  if (value === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

const branding = (overrides: Partial<EmailBranding> = {}): EmailBranding => ({
  initials: "AF",
  internalCopyEmails: [],
  logo: null,
  name: "Acme Foods",
  timezone: "America/Bogota",
  ...overrides,
});

void test("computeInitials uses the first letter of the first two words", () => {
  assert.equal(computeInitials("Acme Foods LLC"), "AF");
  assert.equal(computeInitials("  café  andino "), "CA");
  assert.equal(computeInitials("Acme"), "AC");
  assert.equal(computeInitials("A"), "A");
  assert.equal(computeInitials(""), "?");
  assert.equal(computeInitials(null), "?");
  assert.equal(computeInitials("3M & Co."), "3C");
});

void test("initialsSvgDataUrl is a base64 SVG with escaped initials", () => {
  const url = initialsSvgDataUrl("A&B");
  assert.ok(url.startsWith("data:image/svg+xml;base64,"));
  const svg = Buffer.from(url.split(",")[1] ?? "", "base64").toString("utf8");
  assert.ok(svg.includes(">A&amp;B</text>"));
});

void test("normalizeEmailList trims, drops empties and dedupes case-insensitively", () => {
  assert.deepEqual(
    normalizeEmailList([" A@x.com ", "a@X.com", "", "b@y.com"]),
    ["A@x.com", "b@y.com"],
  );
});

void test("internalCopyBcc only copies on the first payload", () => {
  withNodeEnv("production", () => {
    const copies = ["sales@org.com", "boss@org.com"];
    assert.deepEqual(
      internalCopyBcc(copies, { isFirstPayload: true }, ["client@x.com"]),
      copies,
    );
    assert.deepEqual(
      internalCopyBcc(copies, { isFirstPayload: false }, ["client@x.com"]),
      [],
    );
  });
});

void test("internalCopyBcc is skipped on resends and never duplicates a recipient", () => {
  withNodeEnv("production", () => {
    const copies = ["sales@org.com", "boss@org.com"];
    assert.deepEqual(
      internalCopyBcc(copies, { isFirstPayload: true, skipInternalCopy: true }),
      [],
    );
    assert.deepEqual(
      internalCopyBcc(copies, { isFirstPayload: true }, ["SALES@org.com"]),
      ["boss@org.com"],
    );
  });
});

void test("internal copies are suppressed only in development", () => {
  withNodeEnv("development", () => {
    assert.equal(internalEmailCopiesEnabled(), false);
    assert.deepEqual(
      internalCopyBcc(["sales@org.com"], { isFirstPayload: true }),
      [],
    );
  });
  withNodeEnv(undefined, () => {
    assert.equal(internalEmailCopiesEnabled(), true);
  });
  withNodeEnv("test", () => {
    assert.equal(internalEmailCopiesEnabled(), true);
  });
});

void test("brandedSubject prefixes the organization name", () => {
  assert.equal(
    brandedSubject(branding(), "Invoice #12"),
    "Acme Foods Invoice #12",
  );
  assert.equal(
    brandedSubject(branding({ name: "  " }), "Invoice #12"),
    "Invoice #12",
  );
});

void test("emailHeaderHtml uses the inline logo when there is one", () => {
  const html = emailHeaderHtml(
    branding({ logo: { buffer: Buffer.from("x"), mimeType: "image/png" } }),
  );
  assert.ok(html.includes(`src="cid:${EMAIL_LOGO_CID}"`));
  assert.ok(html.includes('width="140"'));
});

void test("emailHeaderHtml falls back to an escaped initials badge", () => {
  const html = emailHeaderHtml(
    branding({ initials: "A<", name: "<script>Acme</script>" }),
  );
  assert.ok(!html.includes("cid:"));
  assert.ok(html.includes("A&lt;"));
  assert.ok(html.includes("&lt;script&gt;Acme&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
});

void test("assertEmailDelivered lists every failed recipient", async () => {
  const { assertEmailDelivered } = await import("./email.service.js");
  assert.throws(() => {
    assertEmailDelivered(
      {
        permanentFailures: [{ email: "a@x.com", error: "bounced" }],
        success: ["c@x.com"],
        transientFailures: [{ email: "b@x.com", error: "rate limit" }],
      },
      ["a@x.com", "b@x.com", "c@x.com"],
    );
  }, /a@x\.com \(bounced\), b@x\.com \(rate limit\)/);
  assert.throws(() => {
    assertEmailDelivered(
      { permanentFailures: [], success: [], transientFailures: [] },
      ["a@x.com"],
    );
  }, /Could not send/);
  assertEmailDelivered(
    { permanentFailures: [], success: ["a@x.com"], transientFailures: [] },
    ["a@x.com"],
  );
});
