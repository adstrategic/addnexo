/**
 * Every whitelisted sort key of every paginated list runs against a REAL (disposable)
 * Postgres in both directions: catches orderBy shapes the database rejects (relation
 * sorts, nulls ordering) that the Prisma types alone let through.
 * Run with `pnpm test:dispatch-integration` from apps/backend.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import {
  ctx,
  PERIOD,
  prisma,
  seed,
  service,
} from "./dispatch-order/dispatch-order.integration-harness.js";
import { DISPATCH_ORDER_SORT_KEYS } from "./dispatch-order/dispatch-order.validator.js";
import { INVOICE_SORT_KEYS } from "./invoices/invoices.validator.js";
import { MOVEMENT_SORT_KEYS } from "./movkar/movkar.validator.js";
import { PURCHASE_ORDER_SORT_KEYS } from "./purchase-order/purchase-order.validator.js";

// Services load only after the harness has mocked the queue and email modules
// (a static import would be hoisted above it and open a real Redis connection).
const { listSaldosFacturas } =
  await import("./balance-invoices/balance-invoices.service.js");
const { listFacturas } = await import("./invoices/invoices.service.js");
const { listarMovimientos } = await import("./movkar/movkar.service.js");
const { listPurchaseOrders } =
  await import("./purchase-order/purchase-order.service.js");

/** Base options every list needs; sortBy is cast since each list has its own key union. */
const base = () => ({ limit: 10, organizationId: ctx.org, page: 1 });

before(seed);
after(() => prisma.$disconnect());

const ORDERS = ["asc", "desc"] as const;

type ListFn = (sortBy: string, sortOrder: "asc" | "desc") => Promise<unknown>;

const LISTS: { keys: readonly string[]; list: ListFn; name: string }[] = [
  {
    keys: DISPATCH_ORDER_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      service.listDispatchOrders({
        limit: 10,
        organizationId: ctx.org,
        page: 1,
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "dispatch orders",
  },
  {
    keys: INVOICE_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listFacturas({
        limit: 10,
        organizationId: ctx.org,
        page: 1,
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "invoices",
  },
  {
    keys: INVOICE_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listSaldosFacturas({
        limit: 10,
        organizationId: ctx.org,
        page: 1,
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "balance invoices",
  },
  {
    keys: PURCHASE_ORDER_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listPurchaseOrders({ ...base(), sortBy: sortBy as never, sortOrder }),
    name: "purchase orders",
  },
  {
    keys: MOVEMENT_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listarMovimientos({
        ...base(),
        period: { ano: PERIOD.ano, mes: PERIOD.mes },
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "movements",
  },
];

void describe("every list sort key runs on Postgres", () => {
  for (const { keys, list, name } of LISTS) {
    void it(name, async () => {
      for (const key of keys) {
        for (const order of ORDERS) {
          await assert.doesNotReject(
            list(key, order),
            `${name} ${key} ${order}`,
          );
        }
      }
    });
  }
});
