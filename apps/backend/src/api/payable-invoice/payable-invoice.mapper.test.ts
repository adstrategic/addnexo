import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Prisma } from "@repo/db";

import { mapPayableInvoiceGToApi } from "./payable-invoice.mapper.js";

/**
 * Wire contract for every endpoint that answers with `headerInclude`: the
 * register POST, the detail GET, and the by-purchase-order GET.
 *
 * `headerInclude` reaches a package list header by TWO paths — the invoice's own
 * `packageLists`, and `payableInvoiceU -> packageListU -> packageListG`. Both
 * carry `PLGFechaRecepcion`, a calendar day the client parses with
 * `z.iso.date()`; see CIVIL_DATE_CONTRACT.md. The mapper long covered only the
 * first, so a successful registration came back unparseable and the form
 * reported failure for an invoice that had already committed.
 */

/** Exactly what `z.iso.date()` accepts: a calendar day, no time, no zone. */
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A civil day as Prisma hands back a `@db.Date` column (UTC midnight). */
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** A freshly registered MAIN invoice, shaped as `headerInclude` returns it. */
const registeredInvoice = () => ({
  PIGId: 5,
  PIGOrgSecuencia: 5,
  PIGNro: 5,
  PIGNroFactura: "F-001",
  PIGFechaCreado: day("2026-09-10"),
  PIGFechaVencimiento: day("2026-10-10"),
  PIGSaldo: new Prisma.Decimal("125.00"),
  packageLists: [
    {
      PLGId: 10,
      PLGNro: "PL-2026-04A",
      PLGFechaRecepcion: day("2026-09-03"),
    },
  ],
  payableInvoiceU: [
    {
      PIUId: 1,
      PIUNro: 1,
      PIUDescripcion: "Widget",
      PIUVrUnitario: new Prisma.Decimal("12.50"),
      packageListU: {
        PLUId: 99,
        PLUCantidad: new Prisma.Decimal("10"),
        // The same reception header, reached through the invoice line.
        packageListG: {
          PLGId: 10,
          PLGNro: "PL-2026-04A",
          PLGFechaRecepcion: day("2026-09-03"),
        },
      },
    },
  ],
});

/** What the client actually receives: `res.json` of whatever the service returns. */
const overTheWire = (payload: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify({ data: payload })) as Record<string, unknown>;

interface WireInvoice {
  packageLists: { PLGFechaRecepcion: string }[];
  payableInvoiceU: {
    packageListU: {
      packageListG: null | { PLGFechaRecepcion: string; PLGNro: string };
      PLUCantidad: number;
    };
    PIUVrUnitario: number;
  }[];
  PIGFechaCreado: string;
  PIGFechaVencimiento: string;
}

const mapped = (): WireInvoice =>
  overTheWire(mapPayableInvoiceGToApi(registeredInvoice()))
    .data as WireInvoice;

describe("mapPayableInvoiceGToApi", () => {
  it("sends the reception date reached through an invoice line as a calendar day", () => {
    const reception = mapped().payableInvoiceU[0]?.packageListU.packageListG;

    assert.equal(reception?.PLGFechaRecepcion, "2026-09-03");
    assert.match(reception.PLGFechaRecepcion, CIVIL_DATE);
  });

  it("sends the invoice's own package list dates as calendar days", () => {
    // The path that always worked — kept so a refactor cannot trade one for the
    // other. Both copies describe the same reception and must agree.
    const wire = mapped();

    assert.equal(wire.packageLists[0]?.PLGFechaRecepcion, "2026-09-03");
    assert.equal(
      wire.packageLists[0].PLGFechaRecepcion,
      wire.payableInvoiceU[0]?.packageListU.packageListG?.PLGFechaRecepcion,
    );
  });

  it("sends the header dates as calendar days", () => {
    const wire = mapped();

    assert.equal(wire.PIGFechaCreado, "2026-09-10");
    assert.equal(wire.PIGFechaVencimiento, "2026-10-10");
  });

  it("still coerces the Decimals on and under an invoice line", () => {
    // Delegating the nested header to the package-list mapper must not drop the
    // line's own Decimal handling.
    const line = mapped().payableInvoiceU[0];

    assert.equal(line?.PIUVrUnitario, 12.5);
    assert.equal(line.packageListU.PLUCantidad, 10);
    assert.equal(line.packageListU.packageListG?.PLGNro, "PL-2026-04A");
  });

  it("leaves an invoice line with no linked reception alone", () => {
    const invoice = registeredInvoice();
    invoice.payableInvoiceU[0]!.packageListU =
      null as unknown as (typeof invoice.payableInvoiceU)[number]["packageListU"];

    const line = (overTheWire(mapPayableInvoiceGToApi(invoice)).data as WireInvoice)
      .payableInvoiceU[0];

    assert.equal(line?.packageListU, null);
    assert.equal(line.PIUVrUnitario, 12.5);
  });
});
