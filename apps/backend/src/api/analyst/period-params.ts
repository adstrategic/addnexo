import { z } from "zod";

/**
 * Optional period override. Prefer nullable (LiveKit/OpenAI strict-mode
 * friendly). When null/omitted the tool uses the trusted active period.
 */
export const optionalPeriodFields = {
  mes: z
    .number()
    .int()
    .min(1)
    .max(12)
    .nullable()
    .describe(
      "Accounting month 1-12. Null = use the active period from the session.",
    ),
  ano: z
    .number()
    .int()
    .min(0)
    .max(99)
    .nullable()
    .describe(
      "Two-digit accounting year (e.g. 26 = 2026). Null = use the active period.",
    ),
};
