import type {
  BetaMessageParam,
  BetaTool,
  BetaToolResultBlockParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

import { getAnthropic } from "./anthropic.js";

const DEFAULT_MAX_ROUNDS = 4;

export interface AgenticToolResult {
  /** Raw input passed by the model. */
  input: unknown;
  /** Name of the tool that was called. */
  name: string;
  /** True when executeTool resolved without throwing. */
  ok: boolean;
  /** Value returned (or error object) from executeTool. */
  result: unknown;
}

export interface AgenticRunResult {
  /** True when the model (and any fallback) declined the request. */
  refused: boolean;
  /** Every tool invocation, in order. */
  toolResults: AgenticToolResult[];
}

export interface AgenticRunnerOptions {
  /**
   * Maximum number of model↔tool round-trips. Keep low for single-tool
   * extraction flows.
   */
  maxRounds?: number;
  model: string;
  system: string;
  tools: BetaTool[];
  userMessage: string;
}

/**
 * Runs a Claude tool-use loop until the model stops requesting tools or
 * maxRounds is reached.
 *
 * - tool_choice is left on "auto": current models reject forced tool choice,
 *   so the system prompt is what asks for the call. Tools should set
 *   `strict: true` so arguments always match their schema.
 * - The assistant content is appended unchanged every round so thinking blocks
 *   stay valid (history must be append-only).
 * - Server-side fallback ("default") re-runs a declined request on a fallback
 *   model inside the same call. A final `refusal` stop reason means the whole
 *   chain declined.
 * - If executeTool throws, the error is sent back to the model as a tool_result
 *   with is_error so it can recover. Validation problems should be RETURNED
 *   (not thrown) so the caller can tell them apart.
 */
export async function runAgenticToolLoop(
  opts: AgenticRunnerOptions,
  executeTool: (name: string, input: unknown) => Promise<unknown>,
): Promise<AgenticRunResult> {
  const { maxRounds = DEFAULT_MAX_ROUNDS, model, system, tools } = opts;

  const messages: BetaMessageParam[] = [
    { content: opts.userMessage, role: "user" },
  ];
  const toolResults: AgenticToolResult[] = [];

  for (let round = 0; round < maxRounds; round++) {
    const response = await getAnthropic().beta.messages.create({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 16000,
      messages,
      model,
      output_config: { effort: "low" },
      system,
      tools,
    });

    if (response.stop_reason === "refusal") {
      return { refused: true, toolResults };
    }
    if (response.stop_reason !== "tool_use") break;

    messages.push({ content: response.content, role: "assistant" });

    const roundResults: BetaToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;

      let result: unknown;
      let ok: boolean;
      try {
        result = await executeTool(block.name, block.input);
        ok = true;
      } catch (err) {
        result = {
          error: err instanceof Error ? err.message : String(err),
          ok: false,
        };
        ok = false;
      }

      toolResults.push({ input: block.input, name: block.name, ok, result });
      roundResults.push({
        content: JSON.stringify(result),
        ...(ok ? {} : { is_error: true }),
        tool_use_id: block.id,
        type: "tool_result",
      });
    }

    if (roundResults.length === 0) break;
    messages.push({ content: roundResults, role: "user" });
  }

  return { refused: false, toolResults };
}
