/**
 * Every whitelisted sort key of every paginated list runs against a REAL (disposable)
 * Postgres in both directions: catches orderBy shapes the database rejects (relation
 * sorts, nulls ordering) that the Prisma types alone let through.
 * Run with `pnpm test:dispatch-integration` from apps/backend.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { WAREHOUSE_SORT_KEYS } from "./almacenes/almacenes.validator.js";
import { BANK_SORT_KEYS } from "./banks/banks.validator.js";
import { EXPENSE_SORT_KEYS } from "./catalogo-gastos/catalogo-gastos.validator.js";
import { PRODUCT_SORT_KEYS } from "./catalogo/catalogo.validator.js";
import { CLIENT_SORT_KEYS } from "./clientes/clientes.validator.js";
import {
  ctx,
  PERIOD,
  prisma,
  seed,
  service,
} from "./dispatch-order/dispatch-order.integration-harness.js";
import { DISPATCH_ORDER_SORT_KEYS } from "./dispatch-order/dispatch-order.validator.js";
import { GROUP_SORT_KEYS } from "./grupos/grupos.validator.js";
import { INVOICE_SORT_KEYS } from "./invoices/invoices.validator.js";
import { MOV_CXC_SORT_KEYS } from "./mov-cxc/mov-cxc.validator.js";
import { MOVEMENT_SORT_KEYS } from "./movkar/movkar.validator.js";
import { SUPPLIER_SORT_KEYS } from "./proveedores/proveedores.validator.js";
import { PURCHASE_ORDER_SORT_KEYS } from "./purchase-order/purchase-order.validator.js";
import { MOVEMENT_TYPE_SORT_KEYS } from "./tmovkar/tmovkar.validator.js";
import { UNIT_SORT_KEYS } from "./unidades/unidades.validator.js";
import { VENDOR_SORT_KEYS } from "./vendedores/vendedores.validator.js";

// Services load only after the harness has mocked the queue and email modules
// (a static import would be hoisted above it and open a real Redis connection).
const { listSaldosFacturas } =
  await import("./balance-invoices/balance-invoices.service.js");
const { listFacturas } = await import("./invoices/invoices.service.js");
const { listarMovimientos } = await import("./movkar/movkar.service.js");
const { listPurchaseOrders } =
  await import("./purchase-order/purchase-order.service.js");

const { listClientes } = await import("./clientes/clientes.service.js");
const { listProveedores } =
  await import("./proveedores/proveedores.service.js");
const { listVendedores } = await import("./vendedores/vendedores.service.js");
const { listAlmacenes } = await import("./almacenes/almacenes.service.js");
const { listBanks } = await import("./banks/banks.service.js");
const { listProductos } = await import("./catalogo/catalogo.service.js");
const { listCatalogoGastos } =
  await import("./catalogo-gastos/catalogo-gastos.service.js");
const { listGrupos } = await import("./grupos/grupos.service.js");
const { listUnidades } = await import("./unidades/unidades.service.js");
const { listTiposMovimiento } = await import("./tmovkar/tmovkar.service.js");

const { listMovCXC } = await import("./mov-cxc/mov-cxc.service.js");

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
  {
    keys: MOV_CXC_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listMovCXC({
        ...base(),
        movementTypes: ["CREDIT_NOTE", "DEBIT_NOTE"],
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "credit and debit notes",
  },
  {
    keys: CLIENT_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listClientes({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "clients",
  },
  {
    keys: SUPPLIER_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listProveedores({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "suppliers",
  },
  {
    keys: VENDOR_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listVendedores({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "vendors",
  },
  {
    keys: WAREHOUSE_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listAlmacenes({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "warehouses",
  },
  {
    keys: BANK_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listBanks({ ...base(), search: "", sortBy: sortBy as never, sortOrder }),
    name: "banks",
  },
  {
    keys: PRODUCT_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listProductos({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "catalog",
  },
  {
    keys: EXPENSE_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listCatalogoGastos({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "expense catalog",
  },
  {
    keys: GROUP_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listGrupos({ ...base(), search: "", sortBy: sortBy as never, sortOrder }),
    name: "inventory groups",
  },
  {
    keys: UNIT_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listUnidades({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "units",
  },
  {
    keys: MOVEMENT_TYPE_SORT_KEYS,
    list: (sortBy, sortOrder) =>
      listTiposMovimiento({
        ...base(),
        search: "",
        sortBy: sortBy as never,
        sortOrder,
      }),
    name: "movement types",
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
