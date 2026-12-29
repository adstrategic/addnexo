import { EstadoFactura, prisma } from "@repo/db";

import { toIsoDateOnly } from "../../lib/civil-date.js";
import { getTodayByOrganization } from "../../lib/organization-clock.js";

export function parseMarkOverdueDryRun(): boolean {
  const v = (process.env.MARK_INVOICES_OVERDUE_DRY_RUN ?? "")
    .trim()
    .toLowerCase();
  return ["1", "true", "yes"].includes(v);
}

export interface MarkOverdueRunStats {
  candidates: number;
  dryRun: boolean;
  flipped: number;
}

export async function runMarkInvoicesOverdue(): Promise<MarkOverdueRunStats> {
  const dryRun = parseMarkOverdueDryRun();
  const now = new Date();

  console.log(
    `[mark-overdue] starting now=${now.toISOString()} dryRun=${dryRun}`,
  );

  // Permissive narrowing: any ACTIVE invoice with outstanding balance and a due date
  // strictly before "now" is a candidate. The calendar-day check below filters out
  // invoices whose due date is today for their organization (so today stays ACTIVE,
  // tomorrow flips). Due dates are @db.Date (UTC midnight); compare civil strings
  // via toIsoDateOnly.
  const candidates = await prisma.facturag.findMany({
    where: {
      FGEstado: EstadoFactura.ACTIVE,
      FGSaldo: { gt: 0 },
      FGFechaVencimiento: { lt: now },
    },
    select: {
      FGId: true,
      FGOrganizationId: true,
      FGNro: true,
      FGFechaVencimiento: true,
    },
  });

  const todayByOrganization = await getTodayByOrganization(
    candidates.map((c) => c.FGOrganizationId),
  );
  const idsToFlip = candidates
    .filter(
      (c) =>
        toIsoDateOnly(c.FGFechaVencimiento) <
        (todayByOrganization.get(c.FGOrganizationId) ?? ""),
    )
    .map((c) => c.FGId);

  console.log(
    `[mark-overdue] candidates=${candidates.length} toFlip=${idsToFlip.length}`,
  );

  if (dryRun) {
    if (idsToFlip.length > 0) {
      const previewIds = idsToFlip.slice(0, 20);
      console.log(
        `[mark-overdue] DRY_RUN would flip FGId(s) preview=[${previewIds.join(",")}]${
          idsToFlip.length > previewIds.length
            ? ` ... (+${idsToFlip.length - previewIds.length} more)`
            : ""
        }`,
      );
    } else {
      console.log("[mark-overdue] DRY_RUN nothing to flip");
    }
    return {
      dryRun,
      candidates: candidates.length,
      flipped: idsToFlip.length,
    };
  }

  let flipped = 0;
  if (idsToFlip.length === 0) {
    console.log("[mark-overdue] nothing to flip");
  } else {
    try {
      const res = await prisma.facturag.updateMany({
        where: { FGId: { in: idsToFlip } },
        data: { FGEstado: EstadoFactura.OVERDUE },
      });
      flipped = res.count;
      const previewIds = idsToFlip.slice(0, 20);
      console.log(
        `[mark-overdue] flipped count=${flipped} FGId(s) preview=[${previewIds.join(",")}]${
          idsToFlip.length > previewIds.length
            ? ` ... (+${idsToFlip.length - previewIds.length} more)`
            : ""
        }`,
      );
    } catch (err) {
      console.error(
        `[mark-overdue] updateMany failed for ${idsToFlip.length} FGId(s):`,
        err,
      );
      throw err;
    }
  }

  return {
    dryRun,
    candidates: candidates.length,
    flipped,
  };
}
