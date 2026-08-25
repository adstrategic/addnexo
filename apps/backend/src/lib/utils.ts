import { z } from "zod";

export type { RequestContext } from "../middleware/context.middleware.js";

// Generic helper for nullable optional fields that converts empty strings to null
export const nullableOptional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (val) => (val === "" || val === undefined ? null : val),
    schema.nullable().optional(),
  );

/**
 * Partial-update (PATCH) helper: maps empty string → null, but preserves
 * `undefined` so an omitted field stays untouched. Use this in update schemas
 * where the service guards writes with `data.X !== undefined`.
 */
export const patchNullable = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (val) => (val === "" ? null : val),
    schema.nullable().optional(),
  );
