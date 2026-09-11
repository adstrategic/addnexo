import { z } from "zod";

/** One expense row: a SECONDARY-order invoice line, a note, or a quality loss. */
export const serverLiquidationLineSchema = z.object({
  amount: z.number(),
  label: z.string(),
});

/** One sales-invoice row carrying the lot, netted of returns. */
export const serverLiquidationSalesRowSchema = z.object({
  amount: z.number(),
  invoiceNumber: z.string(),
});

/**
 * The liquidation of a MAIN purchase order, as returned by
 * `GET /api/v1/liquidations/:secuencia`. Mirrors `LiquidationData` in
 * apps/backend/src/api/liquidation/liquidation.service.ts.
 */
export const serverLiquidationSchema = z.object({
  /** First package-list reception (`YYYY-MM-DD`); null when the lot has none yet. */
  arrivalDate: z.iso.date().nullable(),
  /** Physical boxes still in stock; 0 means fully liquidated. */
  boxesLeft: z.number(),
  /** max(0, Σ ordered − Σ arrived). Over-receiving clamps to 0. */
  boxesLeftToArrive: z.number(),
  expenses: z.array(serverLiquidationLineSchema),
  expensesSubtotal: z.number(),
  /** totalSales − totalExpenses. */
  grandTotal: z.number(),
  /**
   * True when part of `inventorySubtotal` is the price the goods entered
   * inventory at, because a reception has no payable invoice yet.
   */
  inventoryCostIsEstimated: z.boolean(),
  inventorySubtotal: z.number(),
  notes: z.string().nullable(),
  /** User-facing document number (POGNro), not the URL sequence. */
  purchaseOrderNumber: z.number(),
  purchaseOrderSecuencia: z.number(),
  sales: z.array(serverLiquidationSalesRowSchema),
  supplierName: z.string(),
  totalBoxes: z.number(),
  /** inventorySubtotal + expensesSubtotal. */
  totalExpenses: z.number(),
  totalSales: z.number(),
});

/** The backend wraps single entities as `{ data: T }`. */
export const serverLiquidationEnvelopeSchema = z.object({
  data: serverLiquidationSchema,
});

export type ServerLiquidationLine = z.infer<typeof serverLiquidationLineSchema>;
export type ServerLiquidationSalesRow = z.infer<
  typeof serverLiquidationSalesRowSchema
>;
export type ServerLiquidation = z.infer<typeof serverLiquidationSchema>;
