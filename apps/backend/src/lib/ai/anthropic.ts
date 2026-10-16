import Anthropic from "@anthropic-ai/sdk";

// Lazy singleton — ANTHROPIC_API_KEY is optional, so a missing key must not
// crash server startup. Voice services check isAnthropicConfigured() first.
let client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

export function isAnthropicConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/** Model used to turn a voice transcript into a structured record. */
export const VOICE_EXTRACTION_MODEL = "claude-sonnet-5-5";
