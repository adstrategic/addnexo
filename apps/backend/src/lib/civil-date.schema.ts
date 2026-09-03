import { z } from "zod";

import { toPrismaDateOnly } from "./civil-date.js";

/**
 * Wire `YYYY-MM-DD` → Prisma-ready `Date` for `@db.Date` columns.
 * Use in request/query validators so services receive `Date`, not civil strings.
 */
export const civilDateToPrismaSchema = z.iso
  .date()
  .transform(toPrismaDateOnly);

/** Optional civil date filter (list queries). */
export const optionalCivilDateToPrismaSchema =
  civilDateToPrismaSchema.optional();
