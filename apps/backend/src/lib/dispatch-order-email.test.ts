import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDispatchOrderEmailHtml,
  buildDispatchOrderEmailText,
  type DispatchOrderEmailSummary,
  type EmailBranding,
} from "./email.service.js";

const branding: EmailBranding = {
  initials: "AF",
  internalCopyEmails: [],
  logo: null,
  name: "Acme Foods",
  timezone: "America/Bogota",
};

const summary: DispatchOrderEmailSummary = {
  cityInfo: "Miami, Florida, USA",
  clientName: "Fresh <Foods> & Co",
  issueDate: "11/18/2026",
  items: [
    {
      lot: "L-1",
      product: "Hass Avocado 48",
      quantity: 20,
      totalWeightKg: 300,
    },
    {
      dispatchAsDescription: "Hass Avocado 48",
      lot: "L-2",
      product: "Hass Avocado 60",
      quantity: 10,
      totalWeightKg: 150.5,
    },
  ],
  pickUpAddress: "123 Dock St",
  totalQuantity: 30,
  totalWeightKg: 450.5,
  vendorName: "Jane",
};

void test("warehouse email html lists every line, escapes input and explains the signature step", () => {
  const html = buildDispatchOrderEmailHtml(42, summary, branding);

  assert.match(html, /Dispatch Order #42/);
  assert.match(html, /Hass Avocado 60/);
  assert.match(html, /Dispatch as: Hass Avocado 48/);
  assert.match(html, /Fresh &lt;Foods&gt; &amp; Co/);
  assert.doesNotMatch(html, /<Foods>/);
  assert.match(html, /123 Dock St/);
  assert.match(html, /signed document/i);
  assert.match(html, /Acme Foods/);
});

void test("warehouse email text mirrors the lines and totals", () => {
  const text = buildDispatchOrderEmailText(42, summary, branding);

  assert.match(text, /1\. Hass Avocado 48 \| Lot: L-1 \| Qty: 20/);
  assert.match(text, /2\. Hass Avocado 60 \[dispatch as: Hass Avocado 48\]/);
  assert.match(text, /Total: 30 units/);
  assert.match(text, /Upload the signed document/);
});

void test("a re-emitted order is flagged as updated", () => {
  assert.match(
    buildDispatchOrderEmailHtml(42, summary, branding, true),
    /Updated, ready to pick/,
  );
  assert.match(
    buildDispatchOrderEmailText(42, summary, branding, true),
    /UPDATED, READY TO PICK/,
  );
});
