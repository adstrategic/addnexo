import assert from "node:assert/strict";
import test from "node:test";

import { buildAnalystSystemPrompt } from "./prompt.js";

void test("system prompt embeds active period and read-only boundary", () => {
  const prompt = buildAnalystSystemPrompt(
    {
      organizationId: "org_1",
      userId: "u_1",
      userEmail: "boss@co.com",
      mes: 7,
      ano: 26,
    },
    "2026-07-15",
  );

  assert.match(prompt, /READ-ONLY/);
  assert.match(prompt, /July 2026/);
  assert.match(prompt, /2026-07-15/);
  assert.match(prompt, /boss@co\.com/);
  assert.match(prompt, /never invent/i);
});

void test("system prompt refusal guard blocks mutations", () => {
  const prompt = buildAnalystSystemPrompt(
    {
      organizationId: "org_1",
      userId: "u_1",
      userEmail: "boss@co.com",
      mes: 6,
      ano: 26,
    },
    "2026-06-01",
  );

  // Guardrail language the model must follow when asked to mutate.
  assert.match(prompt, /never create, update, delete, pay, email/i);
  assert.match(prompt, /only analyze and suggest/i);
  assert.match(prompt, /not commit changes/i);
});

void test("system prompt routes partner rankings and asks for range", () => {
  const prompt = buildAnalystSystemPrompt(
    {
      organizationId: "org_1",
      userId: "u_1",
      userEmail: "boss@co.com",
      mes: 7,
      ano: 26,
    },
    "2026-07-15",
  );

  assert.match(prompt, /getPartnerRanking/);
  assert.match(prompt, /ASK first/i);
  assert.match(prompt, /all-time/);
});
