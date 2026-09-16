import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { mapPurchaseOrderGListToApi } from "../purchase-order/purchase-order.mapper.js";

/**
 * Wire contract for GET /payable-invoices/eligible-purchase-orders.
 *
 * The frontend parses this payload with `PLGFechaRecepcion: z.iso.date()`, which
 * accepts ONLY `YYYY-MM-DD` (see CIVIL_DATE_CONTRACT.md). A Prisma `@db.Date`
 * serializes to a full ISO instant unless a mapper converts it, and Zod rejects
 * the whole array on the first bad day — so one unmapped reception empties the
 * entire purchase-order selector and the form reports "no eligible purchase
 * orders" for receptions that are demonstrably pending.
 *
 * `listEligiblePurchaseOrders` builds its payload by hand (it attaches
 * `entryPeriod` and `receptionPrice` from the kardex), which is how it came to
 * be the one endpoint in the module returning raw Prisma rows.
 */

/** Exactly what `z.iso.date()` accepts: a calendar day, no time, no zone. */
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A civil day as Prisma hands back a `@db.Date` column (UTC midnight). */
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * One purchase order shaped as `listEligiblePurchaseOrders` builds it: the raw
 * Prisma row plus the two fields the service computes from the kardex entries.
 */
const eligiblePurchaseOrder = () => ({
  POGId: 1,
  POGOrgSecuencia: 1,
  POGNro: 1,
  POGProveedorId: 7,
  POGFechaCreado: day("2026-09-01"),
  mproved: { MPId: 7, MPDescripcion: "Supplier S.A." },
  packageLists: [
    {
      PLGId: 10,
      PLGNro: "PL-2026-04A",
      PLGOrgSecuencia: 3,
      PLGFechaRecepcion: day("2026-09-03"),
      PLGObservaciones: null,
      entryPeriod: { mes: 9, ano: 26 },
      packageListU: [
        {
          PLUId: 99,
          PLUNro: 1,
          PLUInvcaruniId: 5,
          PLUDescripcion: "Widget",
          PLUCantidad: 10,
          receptionPrice: 12.5,
          invcaruni: {
            CKId: 5,
            CKDescripcion: "Widget",
            unidadDeMedida: { UMDescripcion: "UND" },
          },
        },
      ],
    },
  ],
});

/** What the client actually receives: `res.json` of whatever the service returns. */
const overTheWire = (payload: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify({ data: payload })) as Record<string, unknown>;

interface WirePackageList {
  entryPeriod: null | { ano: number; mes: number };
  packageListU: { receptionPrice: number }[];
  PLGFechaRecepcion: string;
}
interface WirePurchaseOrder {
  packageLists: WirePackageList[];
  POGFechaCreado: string;
}

const firstPackageList = (wire: Record<string, unknown>): WirePackageList => {
  const [po] = wire.data as WirePurchaseOrder[];
  assert.ok(po, "expected one purchase order on the wire");
  const [pl] = po.packageLists;
  assert.ok(pl, "expected one package list on the wire");
  return pl;
};

describe("eligible purchase orders wire contract", () => {
  it("rejects the unmapped payload — this is the bug the mapper fixes", () => {
    const wire = overTheWire([eligiblePurchaseOrder()]);

    assert.doesNotMatch(
      firstPackageList(wire).PLGFechaRecepcion,
      CIVIL_DATE,
      "a raw Prisma @db.Date must NOT satisfy the civil-date contract; if it does, this test no longer proves anything",
    );
  });

  it("sends PLGFechaRecepcion as a calendar day once mapped", () => {
    const wire = overTheWire(mapPurchaseOrderGListToApi([eligiblePurchaseOrder()]));

    assert.equal(firstPackageList(wire).PLGFechaRecepcion, "2026-09-03");
    assert.match(firstPackageList(wire).PLGFechaRecepcion, CIVIL_DATE);
  });

  it("sends POGFechaCreado as a calendar day once mapped", () => {
    const wire = overTheWire(mapPurchaseOrderGListToApi([eligiblePurchaseOrder()]));
    const [po] = wire.data as WirePurchaseOrder[];

    assert.equal(po?.POGFechaCreado, "2026-09-01");
  });

  it("carries the kardex-derived fields through the mapper untouched", () => {
    // The mapper is shared with the purchase-order endpoints, which know nothing
    // about `entryPeriod` / `receptionPrice`. Both must survive the round trip,
    // or the invoice form loses its period warning and its default prices.
    const pl = firstPackageList(
      overTheWire(mapPurchaseOrderGListToApi([eligiblePurchaseOrder()])),
    );

    assert.deepEqual(pl.entryPeriod, { mes: 9, ano: 26 });
    assert.equal(pl.packageListU[0]?.receptionPrice, 12.5);
  });
});
