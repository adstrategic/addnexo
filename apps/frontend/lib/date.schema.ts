import { z } from "zod";

import { fromDateParam, fromPrismaDateOnly } from "./date";

/**
 * Zod building blocks for parsing API dates. Pick the one that matches the
 * Prisma column so date handling stays consistent across features:
 *
 *   Prisma `DateTime @db.Date`  → `prismaDateOnlySchema` / `prismaDateOnlyNullableSchema`
 *   Prisma `DateTime`           → `prismaDateTimeSchema`  / `prismaDateTimeNullableSchema`
 *
 * Only calendar-day (`@db.Date`) fields are normalized to a local `Date`.
 * Instant fields are passed through untouched so their time is preserved.
 */

/** A required `@db.Date` calendar field, normalized to a local `Date`. */
export const prismaDateOnlySchema = z
  .union([z.string(), z.date()])
  .transform(fromPrismaDateOnly);

/** An optional/nullable `@db.Date` field. Missing values become `null`. */
export const prismaDateOnlyNullableSchema = z
  .union([z.string(), z.date()])
  .nullish()
  .transform((val) => (val == null ? null : fromPrismaDateOnly(val)));

/**
 * A real `DateTime` instant. Left as-is (string or Date) so the time component
 * is preserved; format at the display layer with `formatearFecha`.
 */
export const prismaDateTimeSchema = z.union([z.string(), z.date()]);

/** An optional/nullable `DateTime` instant, passed through untouched. */
export const prismaDateTimeNullableSchema = z
  .union([z.string(), z.date()])
  .nullish();

/**
 * Civil date on the wire (`YYYY-MM-DD`) → local `Date` at midnight for calendar UIs.
 * Use for API responses that already serialize `@db.Date` as an ISO date string.
 */
export const isoDateOnlyToLocalDateSchema = z.iso.date().transform(fromDateParam);
