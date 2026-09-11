import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  computeBoxesLeftToArrive,
  computeUninvoicedReceptionCost,
  sumNotesByInvoice,
} from "./liquidation.utils.js";

describe("computeBoxesLeftToArrive", () => {
  it("returns 0 when nothing was ordered", () => {
    assert.equal(computeBoxesLeftToArrive([], []), 0);
  });

  it("returns ordered amount when nothing has arrived", () => {
    assert.equal(computeBoxesLeftToArrive([{ POUCantidad: 100, POUId: 1 }], []), 100);
  });

  it("returns remaining when partially arrived", () => {
    assert.equal(
      computeBoxesLeftToArrive(
        [{ POUCantidad: 100, POUId: 1 }],
        [{ packageListU: [{ PLUCantidad: 40, PLUPurchaseOrderUId: 1 }] }],
      ),
      60,
    );
  });

  it("returns 0 when fully received", () => {
    assert.equal(
      computeBoxesLeftToArrive(
        [{ POUCantidad: 50, POUId: 1 }],
        [{ packageListU: [{ PLUCantidad: 50, PLUPurchaseOrderUId: 1 }] }],
      ),
      0,
    );
  });

  it("returns 0 when over-received (does not go negative)", () => {
    assert.equal(
      computeBoxesLeftToArrive(
        [{ POUCantidad: 50, POUId: 1 }],
        [{ packageListU: [{ PLUCantidad: 60, PLUPurchaseOrderUId: 1 }] }],
      ),
      0,
    );
  });

  it("clamps after totaling across lines (over on one, short on another)", () => {
    // Line A: +2 over, Line B: 5 short → net 3 left to arrive
    assert.equal(
      computeBoxesLeftToArrive(
        [
          { POUCantidad: 10, POUId: 1 },
          { POUCantidad: 10, POUId: 2 },
        ],
        [
          {
            packageListU: [
              { PLUCantidad: 12, PLUPurchaseOrderUId: 1 },
              { PLUCantidad: 5, PLUPurchaseOrderUId: 2 },
            ],
          },
        ],
      ),
      3,
    );
  });

  it("ignores package-list lines not linked to a PO line", () => {
    assert.equal(
      computeBoxesLeftToArrive(
        [{ POUCantidad: 20, POUId: 1 }],
        [
          {
            packageListU: [
              { PLUCantidad: 20, PLUPurchaseOrderUId: null },
              { PLUCantidad: 5, PLUPurchaseOrderUId: 1 },
            ],
          },
        ],
      ),
      15,
    );
  });

  it("sums arrivals across multiple package lists", () => {
    assert.equal(
      computeBoxesLeftToArrive(
        [{ POUCantidad: 100, POUId: 1 }],
        [
          { packageListU: [{ PLUCantidad: 30, PLUPurchaseOrderUId: 1 }] },
          { packageListU: [{ PLUCantidad: 25, PLUPurchaseOrderUId: 1 }] },
        ],
      ),
      45,
    );
  });
});

describe("sumNotesByInvoice", () => {
  it("returns an empty map for no movements", () => {
    assert.equal(sumNotesByInvoice([]).size, 0);
  });

  it("accumulates credit notes per invoice", () => {
    const result = sumNotesByInvoice([
      { MCPMovementType: "CREDIT_NOTE", MCPPayableInvoiceId: 1, MCPValor: 100 },
      { MCPMovementType: "CREDIT_NOTE", MCPPayableInvoiceId: 1, MCPValor: 50 },
    ]);
    assert.deepEqual(result.get(1), { credit: 150, debit: 0 });
  });

  it("accumulates debit notes per invoice", () => {
    const result = sumNotesByInvoice([
      { MCPMovementType: "DEBIT_NOTE", MCPPayableInvoiceId: 7, MCPValor: 25 },
    ]);
    assert.deepEqual(result.get(7), { credit: 0, debit: 25 });
  });

  it("keeps invoices separate", () => {
    const result = sumNotesByInvoice([
      { MCPMovementType: "CREDIT_NOTE", MCPPayableInvoiceId: 1, MCPValor: 10 },
      { MCPMovementType: "DEBIT_NOTE", MCPPayableInvoiceId: 2, MCPValor: 20 },
    ]);
    assert.deepEqual(result.get(1), { credit: 10, debit: 0 });
    assert.deepEqual(result.get(2), { credit: 0, debit: 20 });
  });

  it("ignores payments, which move the balance rather than the cost of goods", () => {
    const result = sumNotesByInvoice([
      { MCPMovementType: "PAYMENT", MCPPayableInvoiceId: 1, MCPValor: 900 },
      { MCPMovementType: "CREDIT_NOTE", MCPPayableInvoiceId: 1, MCPValor: 40 },
    ]);
    assert.deepEqual(result.get(1), { credit: 40, debit: 0 });
  });

  it("accepts Decimal-like string values from Prisma", () => {
    const result = sumNotesByInvoice([
      {
        MCPMovementType: "DEBIT_NOTE",
        MCPPayableInvoiceId: 3,
        MCPValor: "12.75",
      },
    ]);
    assert.deepEqual(result.get(3), { credit: 0, debit: 12.75 });
  });
});

describe("computeUninvoicedReceptionCost", () => {
  it("returns 0 when no reception is pending an invoice", () => {
    assert.equal(computeUninvoicedReceptionCost([], new Map(), new Map()), 0);
  });

  it("values a reception at the cost its kardex entry carries", () => {
    assert.equal(
      computeUninvoicedReceptionCost(
        [{ PLUCantidad: 10, PLUMovkarId: 5, PLUPurchaseOrderUId: 1 }],
        new Map([[5, 12.5]]),
        new Map([[1, 99]]),
      ),
      125,
    );
  });

  it("falls back to the negotiated PO price when the entry cost is unavailable", () => {
    assert.equal(
      computeUninvoicedReceptionCost(
        [{ PLUCantidad: 4, PLUMovkarId: null, PLUPurchaseOrderUId: 1 }],
        new Map(),
        new Map([[1, 7.25]]),
      ),
      29,
    );
  });

  it("contributes nothing for a line with no cost source at all", () => {
    assert.equal(
      computeUninvoicedReceptionCost(
        [{ PLUCantidad: 6, PLUMovkarId: null, PLUPurchaseOrderUId: null }],
        new Map(),
        new Map(),
      ),
      0,
    );
  });

  it("sums across lines and rounds the total to two decimals", () => {
    assert.equal(
      computeUninvoicedReceptionCost(
        [
          { PLUCantidad: 3, PLUMovkarId: 1, PLUPurchaseOrderUId: 1 },
          { PLUCantidad: 3, PLUMovkarId: 2, PLUPurchaseOrderUId: 2 },
        ],
        new Map([
          [1, 1.005],
          [2, 2.005],
        ]),
        new Map(),
      ),
      9.03,
    );
  });

  it("accepts Decimal-like string quantities from Prisma", () => {
    assert.equal(
      computeUninvoicedReceptionCost(
        [{ PLUCantidad: "2.50", PLUMovkarId: 9, PLUPurchaseOrderUId: null }],
        new Map([[9, 4]]),
        new Map(),
      ),
      10,
    );
  });
});
