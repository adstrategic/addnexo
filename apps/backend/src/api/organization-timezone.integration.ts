/**
 * Two organizations at the SAME instant but on different calendar days. Each one
 * dates, reserves, invoices and closes its month on its own day, against a REAL
 * (disposable) Postgres. Run with `pnpm test:dispatch-integration` from apps/backend.
 */
import assert from "node:assert/strict";
import { after, before, describe, it, type TestContext } from "node:test";

import {
  addItem,
  ctx,
  emit,
  getOrder,
  makeProduct,
  newOrder,
  orderMovements,
  periodService,
  prisma,
  reservations,
  reservationsService,
  seed,
  service,
  USER,
} from "./dispatch-order/dispatch-order.integration-harness.js";

// Loaded after the harness has mocked the queue, email and storage modules.
const { createFactura } = await import("./invoices/invoices.service.js");
const { runMarkInvoicesOverdue } =
  await import("./invoices/mark-invoices-overdue.service.js");
const { crearMovimiento } = await import("./movkar/movkar.service.js");
const { getOrganizationSettings, updateOrganizationSettings } =
  await import("./organization-settings/organization-settings.service.js");

/** Dec 31, 7:30 pm in Los Angeles; Jan 1, half past midnight in Sao Paulo. */
const NEW_YEAR = new Date("2027-01-01T03:30:00.000Z");
const DECEMBER = { ano: 26, mes: 12 };
const JANUARY = { ano: 27, mes: 1 };

interface Case {
  day: string;
  dueDay: string;
  org: typeof ctx;
  period: typeof DECEMBER;
  zone: string;
}

const losAngeles: Case = {
  day: "2026-12-31",
  dueDay: "2027-01-30",
  org: { ...ctx },
  period: DECEMBER,
  zone: "America/Los_Angeles",
};
const saoPaulo: Case = {
  day: "2027-01-01",
  dueDay: "2027-01-31",
  org: { ...ctx },
  period: JANUARY,
  zone: "America/Sao_Paulo",
};
const CASES = [losAngeles, saoPaulo];

const isoDay = (date: Date | null | undefined) =>
  date?.toISOString().slice(0, 10);
const at = (t: TestContext, now: Date) => {
  t.mock.timers.enable({ apis: ["Date"], now });
};
/** The harness acts on `ctx`: point it at one organization. */
const useOrganization = (c: Case) => Object.assign(ctx, c.org);

before(async () => {
  for (const c of CASES) {
    await seed();
    await updateOrganizationSettings(ctx.org, { timezone: c.zone }, USER);
    c.org = { ...ctx };
  }
});
after(() => prisma.$disconnect());

/** An order for `qty` units with its stock received in `period`. */
async function draftOrder(period: typeof DECEMBER, qty: number) {
  const date = new Date(Date.UTC(2000 + period.ano, period.mes - 1, 1));
  const product = await makeProduct([{ qty: 10 }], period, date);
  const lot = product.lots[0];
  assert.ok(lot);
  const seq = await newOrder();
  await addItem(seq, product.id, lot, qty, 10, period);
  const itemId = (await getOrder(seq)).dispatchOrderU[0]?.DOUId ?? 0;
  return { itemId, seq };
}

void describe("each organization on its own day", () => {
  for (const c of CASES) {
    void it(`dispatch, return, void and invoice in ${c.zone}`, async (t) => {
      useOrganization(c);
      at(t, NEW_YEAR);
      assert.deepEqual(await periodService.currentPeriod(ctx.org), c.period);

      const invoiced = await draftOrder(c.period, 4);
      await emit(invoiced.seq, c.period);
      await service.dispatchOrder(invoiced.seq, [], ctx.org, USER, c.period);
      await service.crearDevoluciones(
        invoiced.seq,
        [{ DOUCantidad: 1, DOUId: invoiced.itemId }],
        ctx.org,
        USER,
        c.period,
      );
      const voided = await draftOrder(c.period, 2);
      await emit(voided.seq, c.period);
      await service.dispatchOrder(voided.seq, [], ctx.org, USER, c.period);
      await service.anularDispatchOrder(
        voided.seq,
        ctx.org,
        USER,
        c.period,
        "test",
      );

      const movements = [
        ...(await orderMovements(invoiced.seq)),
        ...(await orderMovements(voided.seq)),
      ];
      assert.equal(movements.length, 4); // two exits, one return, one void
      for (const m of movements) assert.equal(isoDay(m.MVFecha), c.day);
      for (const r of await reservations(invoiced.seq)) {
        assert.equal(isoDay(r.IRFechaLiberacion), c.day);
      }

      const factura = await createFactura(
        {
          diasParaVencimiento: 30,
          dispatchOrderId: (await getOrder(invoiced.seq)).DOGId,
          pago: "CREDITO",
        } as never,
        ctx.org,
        USER,
      );
      const saved = await prisma.facturag.findUniqueOrThrow({
        where: { FGId: factura.FGId },
      });
      assert.equal(isoDay(saved.FGFechaCreado), c.day);
      assert.equal(isoDay(saved.FGFechaVencimiento), c.dueDay);
    });
  }

  void it("only the one already in January is asked to close December", async (t) => {
    for (const c of CASES) {
      useOrganization(c);
      await draftOrder(DECEMBER, 1); // stock in December
    }
    at(t, NEW_YEAR);

    const pending = async (c: Case) =>
      (
        await periodService.checkClosingStatus(c.org.org)
      ).periodsNeedingClose.map((p) => p.label);
    assert.deepEqual(await pending(losAngeles), []);
    assert.deepEqual(await pending(saoPaulo), ["December 2026"]);
    assert.ok(
      (await periodService.listAvailablePeriods(saoPaulo.org.org)).some(
        (p) => p.mes === 1 && p.ano === 27,
      ),
    );
  });

  void it("Los Angeles is asked too once its own December is over", async (t) => {
    at(t, new Date("2027-01-01T08:00:00.000Z"));
    const { periodsNeedingClose } = await periodService.checkClosingStatus(
      losAngeles.org.org,
    );
    assert.deepEqual(
      periodsNeedingClose.map((p) => p.label),
      ["December 2026"],
    );
  });

  void it("a manual movement of Jan 1 is future only where it is still December", async (t) => {
    at(t, NEW_YEAR);
    const enterOnJanuary1 = async (c: Case) => {
      useOrganization(c);
      const { itemId } = await draftOrder(DECEMBER, 1);
      const { DOUInvcaruniId } = await prisma.dispatchOrderU.findUniqueOrThrow({
        where: { DOUId: itemId },
      });
      return crearMovimiento(
        {
          almacenId: ctx.almacenId,
          ciudadId: ctx.ciudadId,
          invcaruniId: DOUInvcaruniId,
          MVCantidad: 1,
          MVClienteId: null,
          MVCostoPrecio: 4,
          MVCostoSalida: 0,
          MVDescuento: 0,
          MVEsCostoTemporalCero: false,
          MVFecha: new Date("2027-01-01T00:00:00.000Z"),
          MVImpuesto: 0,
          MVLote: "JAN",
          MVNroDocumento: "JAN-1",
          MVProveedorId: null,
          MVTipoMovimientoId: ctx.adjInTypeId,
          organizationId: ctx.org,
        } as never,
        USER,
        false,
        JANUARY,
      );
    };
    await assert.rejects(enterOnJanuary1(losAngeles), /future/);
    await enterOnJanuary1(saoPaulo);
  });

  void it("reservations and invoices expire on each organization's day", async (t) => {
    const drafts = new Map<Case, number>();
    const invoices = new Map<Case, number>();
    for (const c of CASES) {
      useOrganization(c);
      const draft = await draftOrder(c.period, 1);
      await service.updateDispatchOrderItem(
        draft.seq,
        draft.itemId,
        { DOUReservar: true } as never,
        ctx.org,
        USER,
        c.period,
      );
      const { count } = await prisma.inventoryReservation.updateMany({
        data: { IRFechaExpiracion: new Date("2027-01-01T00:00:00.000Z") },
        where: { dispatchOrderU: { DOUId: draft.itemId }, IREstado: "ACTIVE" },
      });
      assert.equal(count, 1);
      drafts.set(c, draft.seq);

      const invoice = await prisma.facturag.findFirstOrThrow({
        where: { FGOrganizationId: ctx.org },
      });
      await prisma.facturag.update({
        data: { FGFechaVencimiento: new Date("2026-12-31T00:00:00.000Z") },
        where: { FGId: invoice.FGId },
      });
      invoices.set(c, invoice.FGId);
    }

    at(t, NEW_YEAR);
    await reservationsService.releaseExpiredReservations();
    await runMarkInvoicesOverdue();

    const status = async (c: Case) => {
      useOrganization(c);
      const invoice = await prisma.facturag.findUniqueOrThrow({
        where: { FGId: invoices.get(c) ?? 0 },
      });
      const states = (await reservations(drafts.get(c) ?? 0)).map(
        (r) => r.IREstado,
      );
      return { invoice: invoice.FGEstado, reserved: states.includes("ACTIVE") };
    };
    // Due "today" is not overdue yet.
    assert.deepEqual(await status(losAngeles), {
      invoice: "ACTIVE",
      reserved: true,
    });
    assert.deepEqual(await status(saoPaulo), {
      invoice: "OVERDUE",
      reserved: false,
    });
  });
});

void describe("settings", () => {
  void it("an existing organization stays on Bogota time until it confirms", async () => {
    await seed();
    const initial = await getOrganizationSettings(ctx.org);
    assert.equal(initial.timezone, "America/Bogota");
    assert.equal(initial.timezoneConfirmed, false);

    await updateOrganizationSettings(
      ctx.org,
      { internalCopyEmails: ["office@example.test"] },
      USER,
    );
    const saved = await updateOrganizationSettings(
      ctx.org,
      { timezone: "America/Mexico_City" },
      USER,
    );
    assert.equal(saved.timezone, "America/Mexico_City");
    assert.equal(saved.timezoneConfirmed, true);
    // Saving one setting never erases the other.
    assert.deepEqual(saved.internalCopyEmails, ["office@example.test"]);
  });
});
