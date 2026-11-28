/* eslint-disable @typescript-eslint/no-non-null-assertion -- fixture lots always exist: makeProduct creates them */
/**
 * Races on the dispatch-order inventory flow against a REAL (disposable) Postgres: the
 * row locks must make concurrent operations behave as if they ran one after the other.
 * Run with `pnpm test:dispatch-integration` from apps/backend.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import {
  activeReservations,
  addItem,
  ctx,
  dispatch,
  emit,
  getOrder,
  makeProduct,
  manualExit,
  newOrder,
  orderMovements,
  prisma,
  seed,
  stock,
  updateItem,
} from "./dispatch-order.integration-harness.js";

before(seed);
after(() => prisma.$disconnect());

const outcomes = async (promises: Promise<unknown>[]) => {
  const results = await Promise.allSettled(promises);
  return {
    fulfilled: results.filter((r) => r.status === "fulfilled").length,
    rejected: results.filter((r) => r.status === "rejected").length,
  };
};

async function twoOrdersEmittingTheSameStock() {
  const p = await makeProduct([{ qty: 10 }]);
  const a = await newOrder();
  const b = await newOrder();
  await addItem(a, p.id, p.lots[0]!, 8);
  await addItem(b, p.id, p.lots[0]!, 8);

  const { fulfilled, rejected } = await outcomes([emit(a), emit(b)]);
  assert.equal(fulfilled, 1, "exactly one emit wins");
  assert.equal(rejected, 1);
  const reserved = [
    ...(await activeReservations(a)),
    ...(await activeReservations(b)),
  ].reduce((sum, r) => sum + r.IRCantidadReservada, 0);
  assert.equal(reserved, 8);
}

void describe("concurrency", () => {
  void it("K1 two orders emitted at once for 8 + 8 of a 10-unit lot: one fails", async () => {
    await twoOrdersEmittingTheSameStock();
  });

  void it("K2 two orders (5 + 5 of 10) dispatched at once both succeed", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const a = await newOrder();
    const b = await newOrder();
    await addItem(a, p.id, p.lots[0]!, 5);
    await addItem(b, p.id, p.lots[0]!, 5);
    await emit(a);
    await emit(b);

    const { fulfilled } = await outcomes([dispatch(a), dispatch(b)]);
    assert.equal(fulfilled, 2);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 0);
  });

  void it("K3 the same order dispatched twice at once discharges exactly once", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);

    const { fulfilled, rejected } = await outcomes([
      dispatch(seq),
      dispatch(seq),
    ]);
    assert.equal(fulfilled, 1);
    assert.equal(rejected, 1);
    assert.equal((await orderMovements(seq, ctx.dispatchTypeId)).length, 1);
    assert.equal(await stock(p.id, p.lots[0]!.lote), 6);
  });

  void it("K4 an item edit and a dispatch at once never ship unannounced content", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 4);
    await emit(seq);
    const itemId = (await getOrder(seq)).dispatchOrderU[0]?.DOUId ?? 0;

    await Promise.allSettled([
      updateItem(seq, itemId, { DOUCantidad: 6 }),
      dispatch(seq),
    ]);

    const order = await getOrder(seq);
    if (order.DOGEstado === "DISPATCHED") {
      // Dispatch won: it shipped the emitted 4, and the edit was refused.
      assert.equal(await stock(p.id, p.lots[0]!.lote), 6);
      assert.equal(Number(order.dispatchOrderU[0]?.DOUCantidad), 4);
    } else {
      // The edit won: the order now needs a re-emit and nothing left the warehouse.
      assert.equal(order.DOGEstado, "EMITTED");
      assert.equal(order.DOGEmittedPdfNeedsWarehouseRefresh, true);
      assert.equal(await stock(p.id, p.lots[0]!.lote), 10);
    }
  });

  void it("K5 two re-edits of the same emitted order at once never over-reserve", async () => {
    const p = await makeProduct([{ qty: 10 }]);
    const seq = await newOrder();
    await addItem(seq, p.id, p.lots[0]!, 2);
    await emit(seq);
    const itemId = (await getOrder(seq)).dispatchOrderU[0]?.DOUId ?? 0;

    await Promise.allSettled([
      updateItem(seq, itemId, { DOUCantidad: 7 }),
      updateItem(seq, itemId, { DOUCantidad: 9 }),
    ]);

    const active = await activeReservations(seq);
    assert.equal(active.length, 1);
    const item = (await getOrder(seq)).dispatchOrderU[0];
    assert.equal(
      Number(active[0]?.IRCantidadReservada),
      Number(item?.DOUCantidad),
    );
  });

  void it("K6 race detector: K1 repeated 10 times", async () => {
    for (let i = 0; i < 10; i++) {
      await twoOrdersEmittingTheSameStock();
    }
  });

  void it("K7 a manual exit and an emit racing for the same units never over-commit", async () => {
    for (let i = 0; i < 5; i++) {
      const p = await makeProduct([{ qty: 10 }]);
      const seq = await newOrder();
      await addItem(seq, p.id, p.lots[0]!, 8);

      await Promise.allSettled([
        emit(seq),
        manualExit(p.id, [{ cantidad: 5, lot: p.lots[0]! }]),
      ]);

      const onHand = await stock(p.id, p.lots[0]!.lote);
      const reserved = (await activeReservations(seq)).reduce(
        (sum, r) => sum + r.IRCantidadReservada,
        0,
      );
      assert.ok(onHand >= 0);
      assert.ok(
        reserved <= onHand,
        `reserved ${String(reserved)} > on hand ${String(onHand)}`,
      );
    }
  });
});
