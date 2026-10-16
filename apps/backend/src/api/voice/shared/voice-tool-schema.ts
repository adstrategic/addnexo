/**
 * JSON-schema helpers for strict voice tools.
 *
 * Strict tools are compiled into a grammar, and the API rejects schemas with
 * more than 16 union-typed parameters (`type: [..., "null"]` or `anyOf`),
 * counting nested item fields too. Optional free text therefore uses an empty
 * string for "not said" instead of null; only numbers keep a real null.
 */

/** Limit the API enforces for strict tool schemas. */
export const MAX_STRICT_UNION_PARAMS = 16;

/** Optional free text: a plain string, "" when the speaker did not say it. */
export const optionalText = (description: string) => ({
  description: `${description} Use an empty string "" when not said.`,
  type: "string",
});

/** Counts union-typed parameters the way the API does, across nesting. */
export function countUnionParams(schema: unknown): number {
  if (Array.isArray(schema)) {
    return schema.reduce<number>((sum, s) => sum + countUnionParams(s), 0);
  }
  if (typeof schema !== "object" || schema === null) return 0;
  const node = schema as Record<string, unknown>;
  let count = Array.isArray(node.type) || Array.isArray(node.anyOf) ? 1 : 0;
  for (const value of Object.values(node)) {
    if (typeof value === "object" && value !== null) {
      count += countUnionParams(value);
    }
  }
  return count;
}
