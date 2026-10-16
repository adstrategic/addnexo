import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import { UpstreamServiceError } from "../../errors/EntityErrors.js";

/**
 * Runs a call to an AI provider and turns the provider's own API errors into
 * a 502 with a user-facing message. The provider message and request id are
 * logged for debugging; anything else (our own errors, bugs) is rethrown.
 */
export async function withProviderErrors<T>(
  provider: "anthropic" | "openai",
  userMessage: string,
  call: () => Promise<T>,
): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (err instanceof Anthropic.APIError || err instanceof OpenAI.APIError) {
      console.error(
        `[voice] ${provider} API error ${String(err.status)} (request ${String(err.requestID)}): ${err.message}`,
      );
      throw new UpstreamServiceError(userMessage);
    }
    throw err;
  }
}
