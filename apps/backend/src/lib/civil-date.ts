const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a civil date `YYYY-MM-DD` into UTC midnight for Prisma `@db.Date`. */
export function toPrismaDateOnly(isoDate: string): Date {
  const m = ISO_DATE.exec(isoDate);
  if (!m) throw new Error(`Invalid civil date: ${isoDate}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Serialize a Prisma `@db.Date` (or civil string) to `YYYY-MM-DD` using UTC calendar parts. */
export function toIsoDateOnly(value: Date | string): string {
  if (typeof value === "string" && ISO_DATE.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  const y = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${month}-${day}`;
}

/** The civil date `days` after `isoDate` (`YYYY-MM-DD`). */
export function addCalendarDays(isoDate: string, days: number): string {
  const date = toPrismaDateOnly(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDateOnly(date);
}
