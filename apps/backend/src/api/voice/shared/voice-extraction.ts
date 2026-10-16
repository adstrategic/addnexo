import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { z } from "zod";

import type {
  AgenticRunnerOptions,
  AgenticRunResult,
} from "../../../lib/ai/agentic-runner.js";

import { EntityValidationError } from "../../../errors/EntityErrors.js";
import { VOICE_EXTRACTION_MODEL } from "../../../lib/ai/anthropic.js";
import { withProviderErrors } from "../../../lib/ai/provider-errors.js";

// One call is the goal; the extra rounds let the model fix header errors.
const MAX_TOOL_ROUNDS = 3;

export type RunExtraction = (
  opts: AgenticRunnerOptions,
  executeTool: (name: string, input: unknown) => Promise<unknown>,
) => Promise<AgenticRunResult>;

/** Outcome shape every voice validator returns for header problems. */
export interface HeaderInvalidOutcome {
  headerErrors: Record<string, string[]>;
  /**
   * False when re-asking the model cannot help (e.g. data missing from the
   * selected client). Defaults to retryable.
   */
  retryable?: boolean;
  status: "header_invalid";
}

/**
 * Runs one Claude extraction with a single submit tool.
 *
 * Each call is parsed with `inputSchema` and judged by `validate`. A
 * retryable header error is sent back so the model can fix it; any other
 * outcome is final and ends the conversation. Returns the last outcome.
 * Throws the user-facing "could not build" error when the model refused or
 * never produced a usable call.
 */
export async function runSingleToolExtraction<
  TInput,
  TOutcome extends HeaderInvalidOutcome | { status: string },
>(opts: {
  documentLabel: string;
  inputSchema: z.ZodType<TInput>;
  run: RunExtraction;
  system: string;
  tool: BetaTool;
  transcript: string;
  validate: (input: TInput) => TOutcome;
}): Promise<TOutcome> {
  let outcome: null | TOutcome = null;
  const isRetryable = (o: TOutcome) =>
    o.status === "header_invalid" &&
    (o as HeaderInvalidOutcome).retryable !== false;

  const executeTool = (name: string, input: unknown): Promise<unknown> => {
    if (name !== opts.tool.name) {
      return Promise.resolve({ error: `Unknown tool: ${name}`, ok: false });
    }
    if (outcome && !isRetryable(outcome)) {
      return Promise.resolve({
        message: "Already submitted. Do not call the tool again.",
        ok: true,
      });
    }

    const parsed = opts.inputSchema.safeParse(input);
    if (!parsed.success) {
      return Promise.resolve({
        error: "Arguments do not match the tool schema.",
        issues: parsed.error.issues.map((i) => i.message),
        ok: false,
      });
    }

    const next = opts.validate(parsed.data);
    outcome = next;
    if (isRetryable(next)) {
      return Promise.resolve({
        headerErrors: (next as HeaderInvalidOutcome).headerErrors,
        message:
          "Fix these header fields (or set them to null if the speaker did not clearly say them) and call the tool again.",
        ok: false,
      });
    }
    return Promise.resolve({ message: "Received. Stop now.", ok: true });
  };

  const result = await withProviderErrors(
    "anthropic",
    `Could not process the ${opts.documentLabel} right now. Please try again in a moment.`,
    () =>
      opts.run(
        {
          maxRounds: MAX_TOOL_ROUNDS,
          model: VOICE_EXTRACTION_MODEL,
          system: opts.system,
          tools: [opts.tool],
          userMessage: opts.transcript,
        },
        executeTool,
      ),
  );

  // TS narrows `outcome` to null here; it is assigned inside the callback.
  const final = outcome as null | TOutcome;
  if (result.refused || !final) {
    throw new EntityValidationError(
      `Could not build a ${opts.documentLabel} from the recording. Say the products, quantities and prices clearly.`,
    );
  }
  return final;
}
