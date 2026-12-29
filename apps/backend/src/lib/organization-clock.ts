/**
 * The only source of "today" for business dates. An organization's day and
 * accounting month follow ITS timezone, wherever the server or the user are.
 * Exact moments (audit, emission, payment time) keep using `new Date()`.
 */
import { prisma, type Prisma } from "@repo/db";

import { DEFAULT_TIMEZONE, toDateStringInTimezone } from "./business-dates.js";
import { toPrismaDateOnly } from "./civil-date.js";

/** The timezone the organization confirmed, or null when it has not yet. */
export async function getConfirmedTimezone(
  organizationId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<null | string> {
  const settings = await db.organizationSettings.findUnique({
    select: { OSTimezone: true },
    where: { OSOrganizationId: organizationId },
  });
  return settings?.OSTimezone ?? null;
}

export async function getOrganizationTimezone(
  organizationId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<string> {
  return (await getConfirmedTimezone(organizationId, db)) ?? DEFAULT_TIMEZONE;
}

/** Today's civil date (`YYYY-MM-DD`) for the organization. */
export async function getOrganizationToday(
  organizationId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<string> {
  const timeZone = await getOrganizationTimezone(organizationId, db);
  return toDateStringInTimezone(new Date(), timeZone);
}

/**
 * The organization's today for Prisma `@db.Date` columns (UTC midnight). A plain
 * `new Date()` there stores the UTC day, which is tomorrow every evening in America.
 */
export async function getOrganizationTodayDateOnly(
  organizationId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<Date> {
  return toPrismaDateOnly(await getOrganizationToday(organizationId, db));
}

/** Today's civil date of several organizations, for jobs that span all of them. */
export async function getTodayByOrganization(
  organizationIds: Iterable<string>,
  db: Prisma.TransactionClient = prisma,
): Promise<Map<string, string>> {
  const ids = [...new Set(organizationIds)];
  const settings = await db.organizationSettings.findMany({
    select: { OSOrganizationId: true, OSTimezone: true },
    where: { OSOrganizationId: { in: ids } },
  });
  const timezones = new Map(
    settings.map((s) => [s.OSOrganizationId, s.OSTimezone]),
  );
  const now = new Date();
  return new Map(
    ids.map((id) => [
      id,
      toDateStringInTimezone(now, timezones.get(id) ?? DEFAULT_TIMEZONE),
    ]),
  );
}
