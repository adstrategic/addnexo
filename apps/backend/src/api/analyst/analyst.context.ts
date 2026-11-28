import { z } from "zod";

/**
 * Trusted session identity for the ERP analyst agent.
 * Minted server-side into LiveKit job metadata — never accepted from the model.
 */
export const analystContextSchema = z.object({
  organizationId: z.string().min(1),
  userId: z.string().min(1),
  userEmail: z.string().email().or(z.string().min(1)),
  mes: z.number().int().min(1).max(12),
  ano: z.number().int().min(0).max(99),
});

export type AnalystContext = z.infer<typeof analystContextSchema>;

export const ANALYST_AGENT_NAME = "erp-analyst";

export function parseAnalystContext(raw: string | undefined): AnalystContext {
  if (!raw || raw.trim() === "") {
    throw new Error("Missing analyst job metadata");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid analyst job metadata JSON");
  }
  return analystContextSchema.parse(parsed);
}

/** Resolve optional period args, defaulting to the trusted active period. */
export function resolvePeriod(
  ctx: AnalystContext,
  mes?: number | null,
  ano?: number | null,
): { mes: number; ano: number } {
  return {
    mes: mes ?? ctx.mes,
    ano: ano ?? ctx.ano,
  };
}
