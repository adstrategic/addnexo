/**
 * Server-side sorting of the dispatch-order list against a REAL (disposable) Postgres:
 * the database sorts before paginating, so page 1 holds the true first rows of the
 * whole list and pages never repeat or skip rows (even on ties).
 * Run with `pnpm test:dispatch-integration` from apps/backend.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import type { DispatchOrderSortKey } from "./dispatch-order.validator.js";

import {
  ctx,
  newOrder,
  prisma,
  seed,
  service,
} from "./dispatch-order.integration-harness.js";

const LIMIT = 10;
const ORDERS = 23; // three pages, the last one partial

before(async () => {
  await seed();
  for (let i = 0; i < ORDERS; i++) {
    const seq = await newOrder();
    // Dates repeat every 5 orders (ties), totals are scrambled.
    await prisma.dispatchOrderG.update({
      where: {
        DOGOrganizationId_DOGOrgSecuencia: {
          DOGOrganizationId: ctx.org,
          DOGOrgSecuencia: seq,
        },
      },
      data: {
        DOGFechaCreado: new Date(Date.UTC(2026, 0, 1 + (i % 5))),
        DOGValorTotalNeto: (i * 37) % 101,
      },
    });
  }
});
after(() => prisma.$disconnect());

async function allPages(sortBy: DispatchOrderSortKey, sortOrder: "asc" | "desc") {
  const rows = [];
  for (let page = 1; ; page++) {
    const { dispatchOrders } = await service.listDispatchOrders({
      organizationId: ctx.org,
      page,
      limit: LIMIT,
      sortBy,
      sortOrder,
    });
    rows.push(...dispatchOrders);
    if (dispatchOrders.length < LIMIT) return rows;
  }
}

const isSorted = (values: number[], order: "asc" | "desc") =>
  values.slice(1).every((v, i) => {
    const prev = values[i] ?? v;
    return order === "asc" ? prev <= v : prev >= v;
  });

void describe("dispatch-order list sorting", () => {
  void it("S1 date asc: page 1 starts with the globally oldest order", async () => {
    const rows = await allPages("date", "asc");
    const days = rows.map((r) => new Date(r.DOGFechaCreado).getTime());
    assert.ok(isSorted(days, "asc"));
    assert.equal(days[0], Date.UTC(2026, 0, 1));
  });

  void it("S2 pages never repeat or skip rows, even with tied dates", async () => {
    const rows = await allPages("date", "desc");
    const ids = rows.map((r) => r.DOGId);
    assert.equal(ids.length, ORDERS);
    assert.equal(new Set(ids).size, ORDERS);
  });

  void it("S3 total desc: sorted across all pages, highest first", async () => {
    const rows = await allPages("total", "desc");
    const totals = rows.map((r) => Number(r.DOGValorTotalNeto));
    assert.ok(isSorted(totals, "desc"));
    assert.equal(totals[0], Math.max(...totals));
  });

  void it("S4 number asc matches the database's own ordering", async () => {
    const rows = await allPages("number", "asc");
    assert.ok(isSorted(rows.map((r) => r.DOGNro), "asc"));
  });
});
