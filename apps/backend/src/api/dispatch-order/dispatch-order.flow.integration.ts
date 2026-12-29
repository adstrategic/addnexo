/* eslint-disable @typescript-eslint/no-non-null-assertion -- fixture lots always exist: makeProduct creates them */
/**
 * End-to-end dispatch-order inventory flow against a REAL (disposable) Postgres.
 * Run with `pnpm test:dispatch-integration` from apps/backend; see the harness for the
 * safety rails (localhost:55432 only, every external call faked).
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import {
  activeReservations,
  addFifoItem,
  addItem,
  CLIENT_EMAIL,
  ctx,
  deleteItem,
  dispatch,
  emit,
  fifoExit,
  getOrder,
  makeProduct,
  manualExit,
  newOrder,
  orderMovements,
  PERIOD,
  periodService,
  PREV_DATE,
  PREV_PERIOD,
  prisma,
  queued,
  reemit,
  reservations,
  reservationsService,
  seed,
  sentEmails,
  service,
  stock,
  updateItem,
  USER,
  voidOrder,
} from "./dispatch-order.integration-harness.js";

before(seed);
after(() => prisma.$disconnect());

const firstItemId = async (seq: number) =>
  (await getOrder(seq)).dispatchOrderU[0]?.DOUId ?? 0;

void describe("common flow", () => {
  void it("C1 emit: no movement, every item reserved, signature saved, outbox queued", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    const queuedBefore = queued.length;

    await emit(seq);

    const order = await getOrder(seq);
    assert.equal(order.DOGEstado, "EMITTED");
    assert.equal(order.DOGEmittedItemsSignature?.length, 64);
    assert.equal(order.DOGEmittedPdfNeedsWarehouseRefresh, false);
    assert.equal((await orderMovements(seq)).length, 0);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
    const active = await activeReservations(seq);
    assert.equal(active.length, 1);
    assert.equal(Number(active[0]?.IRCantidadReservada), 4);
    assert.equal(queued.length, queuedBefore + 1);
  });

  void it("C2 dispatch: creates the exits, lowers stock, stores cost, consumes reservations", async () => {
    const p = await makeProduct([{ cost: 6, qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);

    await dispatch(seq);

    const order = await getOrder(seq);
    assert.equal(order.DOGEstado, "DISPATCHED");
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);
    assert.equal((await orderMovements(seq, ctx.dispatchTypeId)).length, 1);
    assert.equal(Number(order.dispatchOrderU[0]?.DOUCostoPromedio), 6);
    assert.equal((await activeReservations(seq)).length, 0);
    assert.ok(
      (await reservations(seq)).every((r) => r.IREstado === "CONSUMED"),
    );
  });

  void it("C3 more quantity on an emitted order: re-emit required, then the new quantity ships", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);

    await updateItem(seq, await firstItemId(seq), { DOUCantidad: 6 });
    assert.equal(
      (await getOrder(seq)).DOGEmittedPdfNeedsWarehouseRefresh,
      true,
    );
    assert.equal(
      Number((await activeReservations(seq))[0]?.IRCantidadReservada),
      6,
    );
    await assert.rejects(dispatch(seq), /Re-emit/);

    const sentBefore = sentEmails.length;
    await reemit(seq, ["chosen@example.test"]);
    const sent = sentEmails.slice(sentBefore);
    assert.ok(
      sent.some(
        (e) =>
          e.fn === "sendDispatchOrderIssuedClientEmailBatch" &&
          e.to.includes("chosen@example.test"),
      ),
    );
    assert.equal(
      (await getOrder(seq)).DOGEmittedPdfNeedsWarehouseRefresh,
      false,
    );

    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 4);
  });

  void it("C4 less quantity frees stock for other orders immediately", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const a = await newOrder();
    await addItem(a, p.id, p.lots[0]!, 8);
    await emit(a);

    const b = await newOrder();
    await assert.rejects(addItem(b, p.id, p.lots[0]!, 5), /Not enough stock/);

    await updateItem(a, await firstItemId(a), { DOUCantidad: 5 });
    await addItem(b, p.id, p.lots[0]!, 5);
    await emit(b);
    assert.equal((await activeReservations(b)).length, 1);
  });

  void it("C5 change and revert (5 -> 6 -> 5) is not a change", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 5);
    await emit(seq);
    const itemId = await firstItemId(seq);

    await updateItem(seq, itemId, { DOUCantidad: 6 });
    await updateItem(seq, itemId, { DOUCantidad: 5 });

    assert.equal(
      (await getOrder(seq)).DOGEmittedPdfNeedsWarehouseRefresh,
      false,
    );
    await assert.rejects(reemit(seq), /no changes since the last emission/);
    await dispatch(seq);
  });

  void it("C6 add a new lot and delete a line on an emitted order", async () => {
    const p = await makeProduct([{ qty: 10 }, { qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 3);
    await emit(seq);

    await addItem(seq, p.id, p.lots[1]!, 2);
    assert.equal((await activeReservations(seq)).length, 2);
    await deleteItem(seq, await firstItemId(seq));
    const active = await activeReservations(seq);
    assert.equal(active.length, 1);
    assert.equal(Number(active[0]?.IRCantidadReservada), 2);

    await reemit(seq);
    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
    assert.equal(await stock(p.id, p.lots[1]!.lote), 8);
  });

  void it("C7 void EMITTED: releases reservations, no movements, totals 0", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);

    await voidOrder(seq);

    const order = await getOrder(seq);
    assert.equal(order.DOGEstado, "ANULATED");
    assert.equal(Number(order.DOGValorTotalNeto), 0);
    assert.equal((await activeReservations(seq)).length, 0);
    assert.equal((await orderMovements(seq)).length, 0);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
  });

  void it("C8 void DISPATCHED: entry movements restore the stock", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);

    await voidOrder(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
  });

  void it("C9 returns are allowed on DISPATCHED and rejected on EMITTED", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    const itemId = await firstItemId(seq);

    await assert.rejects(
      service.crearDevoluciones(
        seq,
        [{ DOUCantidad: 1, DOUId: itemId }],
        ctx.org,
        USER,
        PERIOD,
      ),
      /only be created for DISPATCHED/,
    );

    await dispatch(seq);
    await service.crearDevoluciones(
      seq,
      [{ DOUCantidad: 1, DOUId: itemId }],
      ctx.org,
      USER,
      PERIOD,
    );
    assert.equal(await stock(p.id, p.lots[0]!.lote), 7);
  });
});

void describe("edge cases", () => {
  void it("R1/R7 two orders competing for one lot: the second emit fails atomically", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const a = await newOrder();
    const b = await newOrder();
    await addItem(a, p.id, p.lots[0]!, 8);
    await addItem(b, p.id, p.lots[0]!, 8); // DRAFT lines hold no stock
    await emit(a);

    await assert.rejects(emit(b), /Not enough stock|Available/);
    const orderB = await getOrder(b);
    assert.equal(orderB.DOGEstado, "DRAFT");
    assert.equal(orderB.DOGEmittedItemsSignature, null);
    assert.equal((await activeReservations(b)).length, 0);
  });

  void it("R2 two lines of the same lot on an emitted order", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4, 10);
    await addItem(seq, p.id, p.lots[0]!, 5, 12);
    await emit(seq);
    assert.equal((await activeReservations(seq)).length, 2);
    // 9 of 10 held by this order: its own lines are not counted twice.
    await updateItem(seq, await firstItemId(seq), { DOUCantidad: 5 });
    await reemit(seq);
    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
  });

  void it("R3 a price-only change flags re-emit but keeps the same reservation", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    const before = await activeReservations(seq);

    await updateItem(seq, await firstItemId(seq), { DOUVrUnitario: 15 });

    assert.equal(
      (await getOrder(seq)).DOGEmittedPdfNeedsWarehouseRefresh,
      true,
    );
    const afterUpdate = await activeReservations(seq);
    assert.deepEqual(
      afterUpdate.map((r) => r.IRId),
      before.map((r) => r.IRId),
    );
  });

  void it("R4 a no-op update (numbers as strings) writes nothing", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    const itemBefore = (await getOrder(seq)).dispatchOrderU[0];

    await updateItem(seq, itemBefore?.DOUId ?? 0, {
      DOUCantidad: "4",
      DOUVrUnitario: "10.00",
    });

    const itemAfter = (await getOrder(seq)).dispatchOrderU[0];
    assert.deepEqual(
      itemAfter?.creadoOModificado,
      itemBefore?.creadoOModificado,
    );
    assert.equal(
      (await getOrder(seq)).DOGEmittedPdfNeedsWarehouseRefresh,
      false,
    );
  });

  void it("R5 the last item of an emitted order cannot be deleted", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await assert.rejects(
      deleteItem(seq, await firstItemId(seq)),
      /must keep at least one item/,
    );
  });

  void it("R6 the header cannot be edited once emitted", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await assert.rejects(
      service.updateDispatchOrder(
        seq,
        { DOGDireccionEntrega: "Elsewhere" } as never,
        ctx.org,
      ),
      /Can only update DRAFT/,
    );
  });

  void it("R8 a manual exit can't take reserved units; free units can still go out", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 7);
    await emit(seq);

    const nro = (await getOrder(seq)).DOGNro;
    await assert.rejects(
      manualExit(p.id, [{ cantidad: 4, lot: p.lots[0]! }]),
      new RegExp(
        `only 3 of 10 units are free; 7 are reserved by dispatch order\\(s\\) #${String(nro)}`,
      ),
    );
    await manualExit(p.id, [{ cantidad: 3, lot: p.lots[0]! }]);
    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
  });

  void it("R9 an order cannot be dispatched twice", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await dispatch(seq);
    await assert.rejects(dispatch(seq), /Order must be EMITTED/);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);
  });

  void it("R10 the expiry job releases old DRAFT reservations, never EMITTED ones", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const draft = await newOrder();
    await addItem(draft, p.id, p.lots[0]!, 2);
    await updateItem(draft, await firstItemId(draft), { DOUReservar: true });
    const emitted = await newOrder();
    await addItem(emitted, p.id, p.lots[0]!, 3);
    await emit(emitted);

    const longAgo = new Date(Date.now() - 10 * 86_400_000);
    for (const seq of [draft, emitted]) {
      const ids = (await activeReservations(seq)).map((r) => r.IRId);
      await prisma.inventoryReservation.updateMany({
        data: { IRFechaExpiracion: longAgo },
        where: { IRId: { in: ids } },
      });
    }

    await reservationsService.releaseExpiredReservations();
    assert.equal((await activeReservations(draft)).length, 0);
    assert.equal((await activeReservations(emitted)).length, 1);
  });

  void it("R12 dispatch is blocked when items differ from the emitted ones, even with the flag off", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await updateItem(seq, await firstItemId(seq), { DOUCantidad: 5 });
    await prisma.dispatchOrderG.update({
      data: { DOGEmittedPdfNeedsWarehouseRefresh: false },
      where: { DOGId: (await getOrder(seq)).DOGId },
    });
    await assert.rejects(dispatch(seq), /Re-emit/);
  });

  void it("R13 re-emit only works on EMITTED orders", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await assert.rejects(reemit(seq), /EMITTED state/);
  });

  void it("R14 legacy emitted order: dispatch only changes the state, edits rejected", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    const order = await getOrder(seq);
    // Emitted under the old behaviour: stock left at emit, no signature.
    await manualExitAsDispatch(order.DOGNro, p, 4);
    await prisma.dispatchOrderG.update({
      data: { DOGEstado: "EMITTED", DOGFechaEmision: new Date() },
      where: { DOGId: order.DOGId },
    });
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);

    await assert.rejects(
      updateItem(seq, await firstItemId(seq), { DOUCantidad: 3 }),
      /emitted before inventory moved/,
    );
    await assert.rejects(reemit(seq), /emitted before inventory moved/);

    await dispatch(seq);
    assert.equal((await getOrder(seq)).DOGEstado, "DISPATCHED");
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);
    assert.equal((await orderMovements(seq, ctx.dispatchTypeId)).length, 1);
  });

  void it("R14b voiding a legacy emitted order gives its stock back", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    const order = await getOrder(seq);
    await manualExitAsDispatch(order.DOGNro, p, 4);
    await prisma.dispatchOrderG.update({
      data: { DOGEstado: "EMITTED" },
      where: { DOGId: order.DOGId },
    });

    await voidOrder(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
  });

  void it("R15 a FIFO item added to an emitted order splits, reserves every split and never over-commits", async () => {
    const p = await makeProduct([{ qty: 5 }, { qty: 5 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 3);
    await emit(seq);

    // 2 free in lot 1 (3 already held by this order) + 4 from lot 2.
    await addFifoItem(seq, p.id, 6);
    const active = await activeReservations(seq);
    assert.equal(
      active.reduce((sum, r) => sum + r.IRCantidadReservada, 0),
      9,
    );
    await assert.rejects(addFifoItem(seq, p.id, 2), /Not enough stock/);

    await reemit(seq);
    await dispatch(seq);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
    assert.equal(await stock(p.id, p.lots[1]!.lote), 1);
  });

  void it("R16 a matching DRAFT reservation is kept on emit (no churn)", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await updateItem(seq, await firstItemId(seq), { DOUReservar: true });
    const draftIds = (await activeReservations(seq)).map((r) => r.IRId);

    await emit(seq);
    assert.deepEqual(
      (await activeReservations(seq)).map((r) => r.IRId),
      draftIds,
    );
  });

  void it("R17 re-emit without chosen recipients falls back to the order's emails", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    await updateItem(seq, await firstItemId(seq), { DOUCantidad: 5 });

    const before = sentEmails.length;
    await reemit(seq);
    assert.ok(
      sentEmails
        .slice(before)
        .some(
          (e) =>
            e.fn === "sendDispatchOrderIssuedClientEmailBatch" &&
            e.to.includes(CLIENT_EMAIL),
        ),
    );
  });

  void it("R18 the invoice uses the cost fixed at dispatch", async () => {
    const { createFactura } = await import("../invoices/invoices.service.js");
    const p = await makeProduct([{ cost: 7, qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4, 20);
    await emit(seq);
    await dispatch(seq);
    const order = await getOrder(seq);

    await createFactura(
      {
        diasParaVencimiento: 30,
        dispatchOrderId: order.DOGId,
        pago: "CREDITO",
      } as never,
      ctx.org,
      USER,
    );

    const line = await prisma.facturau.findFirstOrThrow({
      where: { FUInvcaruniId: p.id, FUOrganizationId: ctx.org },
    });
    assert.equal(Number(line.FUCostoPromedio), 7);
    assert.equal(
      Number(line.FUCostoPromedio),
      Number(order.dispatchOrderU[0]?.DOUCostoPromedio),
    );
  });
});

void describe("manual exits vs reservations", () => {
  void it("M1 a FIFO exit skips reserved units and takes from the next lot", async () => {
    const p = await makeProduct([{ qty: 5 }, { qty: 5 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);

    await fifoExit(p.id, 3); // 1 free in lot 1, then 2 from lot 2
    assert.equal(await stock(p.id, p.lots[0]!.lote), 4);
    assert.equal(await stock(p.id, p.lots[1]!.lote), 3);
  });

  void it("M2 a FIFO exit larger than the free stock fails and names the order", async () => {
    const p = await makeProduct([{ qty: 5 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    const nro = (await getOrder(seq)).DOGNro;
    await assert.rejects(
      fifoExit(p.id, 2),
      new RegExp(`Insufficient free inventory.*#${String(nro)}`),
    );
  });

  void it("M3 several lines of one manual exit on the same lot add up", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 6);
    await emit(seq);
    await assert.rejects(
      manualExit(p.id, [
        { cantidad: 3, lot: p.lots[0]! },
        { cantidad: 3, lot: p.lots[0]! },
      ]),
      /only 1 of 7 units are free/,
    );
    assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
  });

  void it("M4 DRAFT orders without reservations hold no stock", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 8);
    await manualExit(p.id, [{ cantidad: 10, lot: p.lots[0]! }]);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
  });

  void it("M5 voiding the emitted order frees its units for manual exits", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 8);
    await emit(seq);
    await assert.rejects(manualExit(p.id, [{ cantidad: 5, lot: p.lots[0]! }]));
    await voidOrder(seq);
    await manualExit(p.id, [{ cantidad: 10, lot: p.lots[0]! }]);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
  });
});

void describe("periods", () => {
  void it("P2 on the last evening of the month, dispatch, return and void keep that day", async (t) => {
    // 11 pm in Bogota on the last day of PERIOD: in UTC it is already next month.
    const lastEvening = new Date(
      Date.UTC(2000 + PERIOD.ano, PERIOD.mes, 1, 4),
    );
    const lastDay = new Date(
      Date.UTC(2000 + PERIOD.ano, PERIOD.mes, 0),
    ).toISOString();
    const p = await makeProduct([{ qty: 10 }]);
    const returned = await newOrder();
    await addItem(returned, p.id, p.lots[0]!, 4);
    await emit(returned);
    const voided = await newOrder();
    await addItem(voided, p.id, p.lots[0]!, 2);
    await emit(voided);

    t.mock.timers.enable({ apis: ["Date"], now: lastEvening });
    await dispatch(returned);
    await service.crearDevoluciones(
      returned,
      [{ DOUCantidad: 1, DOUId: await firstItemId(returned) }],
      ctx.org,
      USER,
      PERIOD,
    );
    await dispatch(voided);
    await voidOrder(voided);
    t.mock.timers.reset();

    const movements = [
      ...(await orderMovements(returned)),
      ...(await orderMovements(voided)),
    ];
    assert.equal(movements.length, 4); // two exits, one return, one void
    for (const m of movements) assert.equal(m.MVFecha.toISOString(), lastDay);
  });

  void it("P1 emitted in month N, N closed, dispatched in N+1: the reservation carries over", async () => {
    const p = await makeProduct([{ qty: 10 }], PREV_PERIOD, PREV_DATE);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4, 10, PREV_PERIOD);
    await emit(seq, PREV_PERIOD);

    await periodService.closePeriod(
      ctx.org,
      PREV_PERIOD.mes,
      PREV_PERIOD.ano,
      USER,
    );

    const reservation = (await activeReservations(seq))[0];
    const lot = await prisma.kardexLote.findUniqueOrThrow({
      where: { KLId: reservation?.IRKardexLoteId ?? 0 },
    });
    assert.equal(lot.KLMes, PERIOD.mes);

    // The carried reservation still protects the stock in the new month.
    await assert.rejects(manualExit(p.id, [{ cantidad: 7, lot: p.lots[0]! }]));

    await dispatch(seq, PERIOD);
    assert.equal(await stock(p.id, p.lots[0]!.lote, PERIOD), 6);
  });
});

/** Old-behaviour exit of an order (what emit used to do), for legacy fixtures. */
async function manualExitAsDispatch(
  nro: number,
  p: Awaited<ReturnType<typeof makeProduct>>,
  qty: number,
) {
  const { crearMovimientoConTx } = await import("../movkar/movkar.service.js");
  await prisma.$transaction((tx) =>
    crearMovimientoConTx(
      tx,
      {
        almacenId: ctx.almacenId,
        ciudadId: ctx.ciudadId,
        invcaruniId: p.id,
        lotesManual: [
          {
            cantidad: qty,
            lote: p.lots[0]!.lote,
            nroDocumento: p.lots[0]!.doc,
          },
        ],
        modoSalida: "manual",
        MVCantidad: qty,
        MVClienteId: ctx.clienteId,
        MVCostoPrecio: 10,
        MVCostoSalida: 0,
        MVDescuento: 0,
        MVEsCostoTemporalCero: false,
        MVFecha: new Date(),
        MVImpuesto: 0,
        MVNroDocumento: String(nro),
        MVProveedorId: null,
        MVTipoMovimientoId: ctx.dispatchTypeId,
        organizationId: ctx.org,
      } as never,
      USER,
      false,
      PERIOD,
    ),
  );
}

void describe("documents and recipients", () => {
  const emittedOrder = async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await service.emitInvoice(seq, ctx.org, {} as never, PERIOD, [
      "buyer@example.test",
    ]);
    return seq;
  };

  void it("D1 recipients chosen on emit go in the outbox payload", async () => {
    const seq = await emittedOrder();
    const order = await getOrder(seq);
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: order.DOGId, eventType: "DISPATCH_ORDER_EMITTED" },
    });
    assert.deepEqual((event.payload as { emails?: string[] }).emails, [
      "buyer@example.test",
    ]);
  });

  void it("D2 resend: rejected on a draft, sent to the chosen recipients otherwise", async () => {
    const draft = await newOrder();
    await assert.rejects(
      service.resendDispatchOrder(draft, ctx.org, ["x@example.test"]),
      /Only emitted dispatch orders/,
    );

    const seq = await emittedOrder();
    const before = sentEmails.length;
    const result = await service.resendDispatchOrder(seq, ctx.org, [
      "x@example.test",
      "y@example.test",
    ]);
    assert.match(result.message, /x@example\.test, y@example\.test/);
    const sent = sentEmails.slice(before);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.fn, "sendDispatchOrderIssuedClientEmailBatch");
    assert.deepEqual(sent.at(0)?.to, ["x@example.test", "y@example.test"]);
  });

  void it("D3 signed document: only after dispatch; auto PDFs don't count as signed", async () => {
    const seq = await emittedOrder();
    await assert.rejects(
      service.uploadSignedDocument(seq, [{} as never], ctx.org, USER),
      /must be DISPATCHED or INVOICED/,
    );

    await dispatch(seq); // continues without the signed document
    const order = await getOrder(seq);
    const doc = (name: string) =>
      prisma.document.create({
        data: {
          DOCDocumentId: order.DOGId,
          DOCDocumentType: "DISPATCH_ORDER",
          DOCFileKey: `fake/${name}`,
          DOCFileName: name,
          DOCFileSize: 1,
          DOCMimeType: "application/pdf",
          DOCOrganizationId: ctx.org,
          DOCOriginalFileName: name,
          DOCUploadedBy: USER,
        },
      });

    await doc(`dispatch-order-${String(order.DOGNro)}.pdf`);
    let detail = await service.getDispatchOrderBySecuencia(seq, ctx.org);
    assert.equal(detail.hasSignedDocument, false);

    await doc("signed-proof.jpg");
    detail = await service.getDispatchOrderBySecuencia(seq, ctx.org);
    assert.equal(detail.hasSignedDocument, true);
    const list = await service.listDispatchOrders({
      limit: 100,
      organizationId: ctx.org,
      page: 1,
    });
    assert.equal(
      list.dispatchOrders.find((o) => o.DOGOrgSecuencia === seq)
        ?.hasSignedDocument,
      true,
    );
  });

  void it("D4 an invoice can't be created from another organization's order", async () => {
    const { createFactura } = await import("../invoices/invoices.service.js");
    const seq = await emittedOrder();
    await dispatch(seq);
    const order = await getOrder(seq);
    await assert.rejects(
      createFactura(
        {
          diasParaVencimiento: 30,
          dispatchOrderId: order.DOGId,
          pago: "CREDITO",
        } as never,
        "another-organization",
        USER,
      ),
      /not found|not dispatched/i,
    );
  });

  void it("D5 invoice resend goes to the chosen recipients only", async () => {
    const { createFactura } = await import("../invoices/invoices.service.js");
    const { resendInvoice } =
      await import("../invoices/invoice-resend.service.js");
    const seq = await emittedOrder();
    await dispatch(seq);
    const order = await getOrder(seq);
    const factura = await createFactura(
      {
        diasParaVencimiento: 30,
        dispatchOrderId: order.DOGId,
        emails: ["ap@example.test"],
        pago: "CREDITO",
      } as never,
      ctx.org,
      USER,
    );
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { aggregateId: factura.FGId, eventType: "INVOICE_CREATED" },
    });
    assert.deepEqual((event.payload as { emails?: string[] }).emails, [
      "ap@example.test",
    ]);

    const before = sentEmails.length;
    await resendInvoice(factura.FGOrgSecuencia, ctx.org, ["ap2@example.test"]);
    const sent = sentEmails.slice(before);
    assert.equal(sent[0]?.fn, "sendInvoiceEmailBatch");
    assert.deepEqual(sent.at(0)?.to, ["ap2@example.test"]);
  });
});

void describe("dispatch-as substitution", () => {
  void it("S1 the detail read carries the substitute: documents use its name", async () => {
    const { buildClientLines, buildWarehouseLines } =
      await import("./pdf/build-dispatch-order-lines.js");
    const real = await makeProduct([{ qty: 10 }]);
    const promised = await makeProduct([{ qty: 10 }]);
    const promisedName = (
      await prisma.invcaruni.findUniqueOrThrow({ where: { CKId: promised.id } })
    ).CKDescripcion;
    const realName = (
      await prisma.invcaruni.findUniqueOrThrow({ where: { CKId: real.id } })
    ).CKDescripcion;

    const seq = await newOrder();
    await addItem(seq, real.id, real.lots[0]!, 3);
    await updateItem(seq, await firstItemId(seq), {
      DOUDispatchAsInvcaruniId: promised.id,
    });

    const detail = await service.getDispatchOrderBySecuencia(seq, ctx.org);
    const line = detail.dispatchOrderU.at(0);
    const substitute = detail.dispatchOrderU.at(0)?.dispatchAsInvcaruni;
    assert.equal(line?.DOUDispatchAsInvcaruniId, promised.id);
    assert.equal(substitute?.CKDescripcion, promisedName);

    const client = buildClientLines(detail.dispatchOrderU);
    assert.equal(client.at(0)?.product, promisedName);
    assert.ok(!JSON.stringify(client).includes(realName));

    const warehouse = buildWarehouseLines(detail.dispatchOrderU);
    assert.equal(warehouse.at(0)?.product, realName);
    assert.equal(warehouse.at(0)?.dispatchAsDescription, promisedName);
  });
});
