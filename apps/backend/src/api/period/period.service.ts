import { EstadoPackageList, prisma, type Prisma } from "@repo/db";

import {
  ConflictError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";

export interface Period {
  ano: number;
  mes: number;
}

export type PeriodWithLabel = Period & { label: string };

export type AvailablePeriod = Period & {
  closed: boolean;
  label: string;
};

export interface ZeroCostEntry {
  cantidad: number;
  esCostoTemporalCero: boolean;
  fecha: string;
  movimientoId: number;
  producto: string;
  secuencial: number;
}

/**
 * Advisory only — a warning never blocks the close. It tells the user what will
 * happen if they close anyway, so the consequence is a choice rather than a
 * surprise.
 */
export interface PreCloseWarning {
  count: number;
  message: string;
  type: "PENDING_PACKAGE_LISTS";
}

export type PreCloseResult =
  | {
      entries: ZeroCostEntry[];
      message: string;
      valid: false;
      warnings: PreCloseWarning[];
    }
  | { valid: true; warnings: PreCloseWarning[] };

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function periodSortKey(mes: number, ano: number): number {
  return ano * 100 + mes;
}

export function comparePeriods(a: Period, b: Period): number {
  return periodSortKey(a.mes, a.ano) - periodSortKey(b.mes, b.ano);
}

export function expandAno(ano: number): number {
  return ano >= 100 ? ano : 2000 + ano;
}

export function currentPeriod(): Period {
  const now = new Date();
  return {
    mes: now.getMonth() + 1,
    ano: now.getFullYear() % 100,
  };
}

export function nextPeriod(mes: number, ano: number): Period {
  if (mes === 12) {
    return { mes: 1, ano: ano + 1 };
  }
  return { mes: mes + 1, ano };
}

export function buildPeriodLabel(mes: number, ano: number): string {
  const monthName = MONTH_NAMES[mes - 1] ?? String(mes);
  return `${monthName} ${expandAno(ano)}`;
}

export function periodFromDate(date: Date): Period {
  return {
    mes: date.getMonth() + 1,
    ano: date.getFullYear() % 100,
  };
}

export async function assertPriorPeriodsClosed(
  organizationId: string,
  target: Period,
): Promise<void> {
  const { periodsNeedingClose } = await checkClosingStatus(organizationId);
  const blocking = periodsNeedingClose.filter(
    (p) => comparePeriods(p, target) < 0,
  );

  if (blocking.length > 0) {
    const first = blocking[0]!;
    throw new EntityValidationError(
      `You must close ${first.label} before registering movements dated ${buildPeriodLabel(target.mes, target.ano)}.`,
    );
  }
}

async function getLastClosedPeriod(
  organizationId: string,
): Promise<null | Period> {
  const closings = await prisma.periodoCierre.findMany({
    where: { organizationId },
    select: { mes: true, ano: true },
    orderBy: [{ ano: "desc" }, { mes: "desc" }],
    take: 1,
  });

  const latest = closings[0];
  return latest ? { mes: latest.mes, ano: latest.ano } : null;
}

export async function getActivePeriod(
  userId: string,
  organizationId: string,
): Promise<Period> {
  const active = await prisma.periodoActivo.findUnique({
    where: {
      userId_organizationId: { userId, organizationId },
    },
    select: { mes: true, ano: true },
  });

  if (active) {
    return { mes: active.mes, ano: active.ano };
  }

  const lastClosed = await getLastClosedPeriod(organizationId);
  if (lastClosed) {
    return nextPeriod(lastClosed.mes, lastClosed.ano);
  }

  return currentPeriod();
}

export async function setActivePeriod(
  userId: string,
  organizationId: string,
  mes: number,
  ano: number,
): Promise<Period> {
  const row = await prisma.periodoActivo.upsert({
    where: {
      userId_organizationId: { userId, organizationId },
    },
    create: {
      userId,
      organizationId,
      mes,
      ano,
    },
    update: {
      mes,
      ano,
    },
    select: { mes: true, ano: true },
  });

  return { mes: row.mes, ano: row.ano };
}

async function getDistinctKardexPeriods(
  organizationId: string,
): Promise<Period[]> {
  const rows = await prisma.kardex.findMany({
    where: { KOrganizationId: organizationId },
    select: { KMes: true, KAno: true },
    distinct: ["KMes", "KAno"],
  });

  return rows
    .map((row) => ({ mes: row.KMes, ano: row.KAno }))
    .sort(comparePeriods);
}

export async function listAvailablePeriods(
  organizationId: string,
): Promise<AvailablePeriod[]> {
  const periods = await getDistinctKardexPeriods(organizationId);
  const current = currentPeriod();

  const hasCurrent = periods.some(
    (p) => p.mes === current.mes && p.ano === current.ano,
  );
  if (!hasCurrent) {
    periods.push(current);
    periods.sort(comparePeriods);
  }

  const closings = await prisma.periodoCierre.findMany({
    where: { organizationId },
    select: { mes: true, ano: true },
  });
  const closedSet = new Set(closings.map((c) => `${c.mes}-${c.ano}`));

  return periods.map((period) => ({
    ...period,
    label: buildPeriodLabel(period.mes, period.ano),
    closed: closedSet.has(`${period.mes}-${period.ano}`),
  }));
}

export async function checkClosingStatus(organizationId: string): Promise<{
  lastClosedPeriod: null | Period;
  periodsNeedingClose: PeriodWithLabel[];
}> {
  const kardexPeriods = await getDistinctKardexPeriods(organizationId);
  const current = currentPeriod();
  const lastClosedPeriod = await getLastClosedPeriod(organizationId);

  if (kardexPeriods.length === 0) {
    return { periodsNeedingClose: [], lastClosedPeriod };
  }

  const oldest = kardexPeriods[0]!;
  const periodsWithKardex = new Set(
    kardexPeriods.map((p) => `${p.mes}-${p.ano}`),
  );

  const closings = await prisma.periodoCierre.findMany({
    where: { organizationId },
    select: { mes: true, ano: true },
  });
  const closedSet = new Set(closings.map((c) => `${c.mes}-${c.ano}`));

  const periodsNeedingClose: PeriodWithLabel[] = [];
  let cursor = { ...oldest };

  // Strictly before the current calendar month: the in-progress month has not
  // ended yet, so it is never asked to close (closing rolls balances into the
  // next month). A past month is flagged once the calendar advances past it.
  while (comparePeriods(cursor, current) < 0) {
    const key = `${cursor.mes}-${cursor.ano}`;
    if (periodsWithKardex.has(key) && !closedSet.has(key)) {
      periodsNeedingClose.push({
        mes: cursor.mes,
        ano: cursor.ano,
        label: buildPeriodLabel(cursor.mes, cursor.ano),
      });
    }
    cursor = nextPeriod(cursor.mes, cursor.ano);
  }

  return { periodsNeedingClose, lastClosedPeriod };
}

/**
 * Package lists received in this period whose supplier invoice has not arrived
 * yet. Advisory, never blocking: the goods already entered at the purchase
 * order's negotiated price, so the period's numbers are correct as they stand.
 * Closing simply means that if the invoice later disagrees with that price, the
 * difference is recognised in a LATER period via a CostVariance instead of
 * retroactively.
 */
async function collectPendingPackageListWarnings(
  organizationId: string,
  mes: number,
  ano: number,
): Promise<PreCloseWarning[]> {
  const pending = await prisma.packageListG.count({
    where: {
      PLGOrganizationId: organizationId,
      PLGEstado: EstadoPackageList.PENDING_INVOICE,
      // Receptions are forced into the active period by
      // assertMovementDateInPeriod, so the reception date identifies the period
      // the kardex entries landed in.
      PLGFechaRecepcion: {
        gte: new Date(expandAno(ano), mes - 1, 1),
        lt: new Date(expandAno(ano), mes, 1),
      },
    },
  });

  if (pending === 0) return [];

  return [
    {
      type: "PENDING_PACKAGE_LISTS",
      count: pending,
      message: `${String(pending)} package list${pending === 1 ? "" : "s"} received in ${buildPeriodLabel(mes, ano)} ${pending === 1 ? "is" : "are"} still awaiting a supplier invoice. You can close anyway — any price difference will then be applied to a later period instead of this one.`,
    },
  ];
}

export async function validatePreClose(
  organizationId: string,
  mes: number,
  ano: number,
): Promise<PreCloseResult> {
  const warnings = await collectPendingPackageListWarnings(
    organizationId,
    mes,
    ano,
  );

  const movements = await prisma.movkar.findMany({
    where: {
      MVOrganizationId: organizationId,
      kardexDet: {
        KDMes: mes,
        KDAno: ano,
      },
      tmovkar: {
        TTipo: 1,
        TAjusteInventario: false,
      },
      // MVCostoUltimo, not MVCostoPrecio: procesarEntrada stores the purchase
      // cost of an entry in MVCostoUltimo and hardcodes MVCostoPrecio to 0, so
      // testing MVCostoPrecio flags EVERY entry as uncosted and makes closing a
      // period with any reception in it impossible.
      OR: [{ MVCostoUltimo: 0 }, { MVEsCostoTemporalCero: true }],
    },
    include: {
      invcaruni: {
        select: { CKDescripcion: true },
      },
    },
    orderBy: [{ MVFecha: "asc" }, { MVSecuencial: "asc" }],
  });

  if (movements.length === 0) {
    return { valid: true, warnings };
  }

  const entries: ZeroCostEntry[] = movements.map((mv) => ({
    movimientoId: mv.MVId,
    secuencial: mv.MVSecuencial,
    producto: mv.invcaruni.CKDescripcion,
    fecha: mv.MVFecha.toISOString().slice(0, 10),
    cantidad: Number(mv.MVCantidad),
    esCostoTemporalCero: mv.MVEsCostoTemporalCero,
  }));

  return {
    valid: false,
    entries,
    warnings,
    message:
      "Cannot close the period: there are entry movements with zero inventory cost. Resolve them before closing.",
  };
}

async function obtenerSiguienteSecuenciaKardex(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  const ultimoKardex = await tx.kardex.findFirst({
    where: { KOrganizationId: organizationId },
    orderBy: { KOrgSecuencia: "desc" },
  });

  return (ultimoKardex?.KOrgSecuencia || 0) + 1;
}

type KardexWithLots = Prisma.KardexGetPayload<{
  include: { kardexLotes: true };
}>;

/**
 * Carries one Kardex (and its non-empty lots) into the following period:
 * closing existence becomes opening existence, costs are frozen, movement
 * counters reset.
 *
 * Idempotent. The target row may already exist because ensureKardexForPeriod
 * created it early to receive a CostVariance, in which case it is refreshed
 * rather than duplicated — the period being closed is the authority on the
 * balances being carried.
 */
/**
 * Reservations point at one month's lot row. When a lot is carried into the
 * next period its ACTIVE reservations move with it, so the reserved stock
 * keeps counting against the new month's balance. Lots with no balance are
 * not carried, and an active reservation can never exceed the balance, so
 * nothing is left behind.
 */
async function moveActiveReservations(
  tx: Prisma.TransactionClient,
  fromKardexLoteId: number,
  toKardexLoteId: number,
): Promise<void> {
  await tx.inventoryReservation.updateMany({
    data: { IRKardexLoteId: toKardexLoteId },
    where: { IREstado: "ACTIVE", IRKardexLoteId: fromKardexLoteId },
  });
}

async function carryKardexForward(
  tx: Prisma.TransactionClient,
  kardex: KardexWithLots,
  nextMes: number,
  nextAno: number,
  usuario: string,
): Promise<{ kardexCreated: boolean; lotsCreated: number }> {
  // Exact closing pool of the period being closed. Carried verbatim so the next
  // period opens on the same value, rather than rebuilding it as
  // units x rounded average — which leaks a few cents at every boundary.
  const closingPool =
    Number(kardex.KValorInicial) +
    Number(kardex.KValorEntradas) -
    Number(kardex.KValorSalidas) +
    Number(kardex.KValorAjustes);

  // What the next period INHERITS. Always applied, whether the row is new or
  // already exists.
  const opening = {
    KExistenciaInicial: kardex.KExistenciaFin,
    KValorInicial: closingPool,
  };

  // What a period that has seen no activity of its own looks like: counters at
  // zero, closing balance equal to the opening one.
  //
  // Unit costs are carried even when the product closed at zero stock. They stay
  // meaningful with nothing on hand — they are what an inventory adjustment
  // falls back to — and the value fields are already zero, so nothing is
  // overstated.
  const freshPeriod = {
    ...opening,
    KEntradas: 0,
    KValorEntradas: 0,
    KSalidas: 0,
    KValorSalidas: 0,
    KValorAjustes: 0,
    KExistenciaFin: kardex.KExistenciaFin,
    KCostoUltimo: kardex.KCostoUltimo,
    KCostoPromedio: kardex.KCostoPromedio,
    KLValorCostoUltimo: kardex.KLValorCostoUltimo,
    KLValorCostoPromedio: kardex.KLValorCostoPromedio,
  };

  const existing = await tx.kardex.findUnique({
    where: {
      kardex_business_key: {
        KOrganizationId: kardex.KOrganizationId,
        KInvcaruniId: kardex.KInvcaruniId,
        KAlmacenId: kardex.KAlmacenId,
        KMes: nextMes,
        KAno: nextAno,
      },
    },
  });

  let targetKardex;
  let kardexCreated = false;

  if (existing) {
    // The target period may ALREADY have movements — a reception can be
    // registered in August before July is closed. Blindly applying freshPeriod
    // would zero those counters and silently erase that activity, so only the
    // inherited opening balances are written and the closing balance is
    // recomputed from the period's own entries and exits.
    const hasOwnActivity =
      Number(existing.KEntradas) !== 0 ||
      Number(existing.KSalidas) !== 0 ||
      Number(existing.KValorAjustes) !== 0;

    targetKardex = await tx.kardex.update({
      where: { KId: existing.KId },
      data: hasOwnActivity
        ? {
            ...opening,
            KExistenciaFin:
              Number(kardex.KExistenciaFin) +
              Number(existing.KEntradas) -
              Number(existing.KSalidas),
            usuario,
          }
        : { ...freshPeriod, usuario },
    });
  } else {
    targetKardex = await tx.kardex.create({
      data: {
        KOrganizationId: kardex.KOrganizationId,
        KInvcaruniId: kardex.KInvcaruniId,
        KAlmacenId: kardex.KAlmacenId,
        ...freshPeriod,
        KFechaUltimoConteo: null,
        KUltimoConteo: 0,
        KMes: nextMes,
        KAno: nextAno,
        KExistenciaMin: kardex.KExistenciaMin,
        KExistenciaMax: kardex.KExistenciaMax,
        KTiempoReposicion: kardex.KTiempoReposicion,
        KNroTarjeta: kardex.KNroTarjeta,
        KUltimoDetalle: "",
        KOrgSecuencia: await obtenerSiguienteSecuenciaKardex(
          tx,
          kardex.KOrganizationId,
        ),
        usuario,
      },
    });
    kardexCreated = true;
  }

  let lotsCreated = 0;

  for (const lote of kardex.kardexLotes) {
    // A lot with no balance left is not worth carrying.
    if (Number(lote.KLExistenciaFin) <= 0) continue;

    const carriedLote = {
      KLExistenciaInicial: lote.KLExistenciaFin,
      KLEntradas: 0,
      KLValorEntradas: 0,
      KLSalidas: 0,
      KLValorSalidas: 0,
      KLExistenciaFin: lote.KLExistenciaFin,
      KLCostoUltimo: lote.KLCostoUltimo,
      KLCostoPromedio: lote.KLCostoPromedio,
      KLValorCostoUltimo: lote.KLValorCostoUltimo,
      KLValorCostoPromedio: lote.KLValorCostoPromedio,
      KLFechaUltimaEntrada: lote.KLFechaUltimaEntrada,
    };

    const existingLote = await tx.kardexLote.findUnique({
      where: {
        kardex_lote_business_key: {
          KLKardexId: targetKardex.KId,
          KLCiudadId: lote.KLCiudadId,
          KLLote: lote.KLLote,
          KLNroDocumento: lote.KLNroDocumento,
          KLMes: nextMes,
          KLAno: nextAno,
        },
      },
    });

    if (existingLote) {
      // Same hazard as the parent kardex: the lot may already have movements in
      // the target period, so preserve them and only re-seed the opening.
      const loteHasOwnActivity =
        Number(existingLote.KLEntradas) !== 0 ||
        Number(existingLote.KLSalidas) !== 0;

      await tx.kardexLote.update({
        where: { KLId: existingLote.KLId },
        data: loteHasOwnActivity
          ? {
              KLExistenciaInicial: lote.KLExistenciaFin,
              KLExistenciaFin:
                Number(lote.KLExistenciaFin) +
                Number(existingLote.KLEntradas) -
                Number(existingLote.KLSalidas),
              usuario,
            }
          : { ...carriedLote, usuario },
      });
      await moveActiveReservations(tx, lote.KLId, existingLote.KLId);
      continue;
    }

    const createdLote = await tx.kardexLote.create({
      data: {
        KLKardexId: targetKardex.KId,
        KLOrganizationId: lote.KLOrganizationId,
        KLCiudadId: lote.KLCiudadId,
        KLInvcaruniId: lote.KLInvcaruniId,
        KAlmacenId: lote.KAlmacenId,
        KLLote: lote.KLLote,
        KLNroDocumento: lote.KLNroDocumento,
        ...carriedLote,
        KLFechaUltimoConteo: null,
        KLUltimoConteo: 0,
        KLMes: nextMes,
        KLAno: nextAno,
        usuario,
      },
    });
    await moveActiveReservations(tx, lote.KLId, createdLote.KLId);
    lotsCreated += 1;
  }

  return { kardexCreated, lotsCreated };
}

/**
 * Guarantees a Kardex exists for (product, warehouse) in the target period,
 * seeded from the balances it should have inherited.
 *
 * Needed because only closePeriod carries balances forward, so a period that has
 * seen no movement for a product has no Kardex or lot rows at all. Dropping a
 * CostVariance into such a period without seeding it first would replay against
 * a zero opening balance, and the on-hand lookup used to split that variance
 * would report zero units for stock that is physically in the warehouse.
 *
 * Walks forward from the most recent period that does have a Kardex, one period
 * at a time — the gap may span months. A product that has never moved has
 * nothing to inherit, so nothing is created.
 */
export async function ensureKardexForPeriod(
  tx: Prisma.TransactionClient,
  organizationId: string,
  invcaruniId: number,
  almacenId: number,
  mes: number,
  ano: number,
  usuario: string,
): Promise<void> {
  const target = periodSortKey(mes, ano);

  for (;;) {
    const existing = await tx.kardex.findUnique({
      where: {
        kardex_business_key: {
          KOrganizationId: organizationId,
          KInvcaruniId: invcaruniId,
          KAlmacenId: almacenId,
          KMes: mes,
          KAno: ano,
        },
      },
      select: { KId: true },
    });
    if (existing) return;

    // Most recent period strictly before the target that does have a Kardex.
    const priorPeriods = await tx.kardex.findMany({
      where: {
        KOrganizationId: organizationId,
        KInvcaruniId: invcaruniId,
        KAlmacenId: almacenId,
      },
      include: { kardexLotes: true },
      orderBy: [{ KAno: "desc" }, { KMes: "desc" }],
    });

    const source = priorPeriods.find(
      (k) => periodSortKey(k.KMes, k.KAno) < target,
    );
    // Never moved: nothing to carry forward.
    if (!source) return;

    const next = nextPeriod(source.KMes, source.KAno);
    await carryKardexForward(tx, source, next.mes, next.ano, usuario);
  }
}

export async function closePeriod(
  organizationId: string,
  mes: number,
  ano: number,
  closedBy: string,
): Promise<{
  kardexCreated: number;
  lotsCreated: number;
  newPeriod: Period;
}> {
  const existing = await prisma.periodoCierre.findUnique({
    where: {
      organizationId_mes_ano: { organizationId, mes, ano },
    },
  });

  if (existing) {
    throw new ConflictError("This period is already closed.");
  }

  const validation = await validatePreClose(organizationId, mes, ano);
  if (!validation.valid) {
    throw new EntityValidationError(validation.message);
  }

  const newPeriod = nextPeriod(mes, ano);

  const kardexRows = await prisma.kardex.findMany({
    where: {
      KOrganizationId: organizationId,
      KMes: mes,
      KAno: ano,
    },
    include: {
      kardexLotes: true,
    },
  });

  return prisma.$transaction(async (tx) => {
    let kardexCreated = 0;
    let lotsCreated = 0;

    for (const kardex of kardexRows) {
      const carried = await carryKardexForward(
        tx,
        kardex,
        newPeriod.mes,
        newPeriod.ano,
        closedBy,
      );
      if (carried.kardexCreated) kardexCreated++;
      lotsCreated += carried.lotsCreated;
    }

    await tx.periodoCierre.create({
      data: {
        organizationId,
        mes,
        ano,
        cerradoPor: closedBy,
      },
    });

    return { kardexCreated, lotsCreated, newPeriod };
  });
}

export async function isPeriodOpen(
  organizationId: string,
  mes: number,
  ano: number,
): Promise<boolean> {
  const closing = await prisma.periodoCierre.findUnique({
    where: {
      organizationId_mes_ano: { organizationId, mes, ano },
    },
    select: { id: true },
  });

  return !closing;
}
