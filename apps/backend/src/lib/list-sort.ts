import { z } from "zod";

import { zodErrorToFieldValidationError } from "./zodError.js";

/**
 * Server-side sorting for paginated list endpoints.
 *
 * Each module declares a whitelist that maps readable sort keys (as they
 * appear in the URL, e.g. `date`, `client`) to Prisma `orderBy` clauses.
 * Unknown keys fail validation, so raw column names never reach the query.
 */

export type SortOrder = "asc" | "desc";

/** Zod fields for `sortBy` / `sortOrder`, to spread into a list query schema. */
export const sortParamsSchema = <
  const K extends readonly [string, ...string[]],
>(
  keys: K,
  defaultKey: K[number],
  defaultOrder: SortOrder,
) => ({
  sortBy: z
    .enum(keys)
    .optional()
    .default(defaultKey as never),
  sortOrder: z.enum(["asc", "desc"]).optional().default(defaultOrder),
});

/**
 * Parse only `sortBy` / `sortOrder` from a raw query, for handlers that read
 * `req.query` without a full schema. Invalid values become a 400
 * FieldValidationError instead of an unhandled ZodError (500).
 */
export const parseSortQuery = <const K extends readonly [string, ...string[]]>(
  query: unknown,
  keys: K,
  defaultKey: K[number],
  defaultOrder: SortOrder,
): { sortBy: K[number]; sortOrder: SortOrder } => {
  const parsed = z
    .object(sortParamsSchema(keys, defaultKey, defaultOrder))
    .safeParse(query);
  if (!parsed.success) throw zodErrorToFieldValidationError(parsed.error);
  return parsed.data as { sortBy: K[number]; sortOrder: SortOrder };
};

/** A sort key maps to one orderBy clause, or several for multi-column sorts. */
export type SortMap<K extends string, T> = Record<
  K,
  (order: SortOrder) => T | T[]
>;

/**
 * Build the `orderBy` array for a sort key, always ending with a stable
 * tiebreaker so pagination cannot repeat or skip rows on ties.
 */
export const buildOrderBy = <K extends string, T>(
  map: SortMap<K, T>,
  sortBy: K,
  sortOrder: SortOrder,
  tiebreaker: T,
): T[] => [map[sortBy](sortOrder), tiebreaker].flat() as T[];
