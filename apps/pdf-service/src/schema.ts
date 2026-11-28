import { z } from "zod";

/**
 * The logo is interpolated into an <img src> / CSS url() unescaped, and it is now
 * uploaded by each organization, so only accept a base64 PNG/JPEG/SVG data URL.
 */
const logoDataUrlSchema = z
  .string()
  .regex(
    /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/,
    "logoDataUrl must be a base64 image data URL",
  );

export const invoicePdfPayloadSchema = z.object({
  client: z.object({
    address: z.string(),
    contact: z.string(),
    email: z.string(),
    name: z.string(),
    phone: z.string(),
  }),
  company: z.object({
    address: z.string(),
    email: z.string(),
    logoDataUrl: logoDataUrlSchema,
    name: z.string(),
    phone: z.string(),
    showWatermark: z.boolean().optional(),
  }),
  invoice: z.object({
    dueDate: z.string(),
    issueDate: z.string(),
    message: z.string().optional(),
    number: z.string(),
    purchaseOrder: z.string().optional(),
  }),
  items: z.array(
    z.object({
      amount: z.number(),
      description: z.string(),
      index: z.number(),
      quantity: z.number(),
      unitPrice: z.number(),
    }),
  ),
  pacaTerms: z.string(),
  totals: z.object({
    discount: z.number(),
    subtotal: z.number(),
    total: z.number(),
  }),
  wireTransferInstructions: z.string(),
});

export type InvoicePdfPayload = z.infer<typeof invoicePdfPayloadSchema>;

export const dispatchOrderPdfPayloadSchema = z.object({
  businessName: z.string(),
  cityInfo: z.string(),
  clientName: z.string(),
  company: z.object({
    logoDataUrl: logoDataUrlSchema,
  }),
  /** e.g. "WAREHOUSE COPY"; absent on the client copy. */
  copyLabel: z.string().optional(),
  dispatchOrderNumber: z.string(),
  issueDate: z.string(),
  items: z.array(
    z.object({
      /** Warehouse copy only: description the line is dispatched under. */
      dispatchAsDescription: z.string().optional(),
      lot: z.string(),
      product: z.string(),
      quantity: z.number(),
      totalWeightKg: z.number(),
    }),
  ),
  dropOffAddress: z.string(),
  pacaTerms: z.string(),
  pickUpAddress: z.string(),
  purchaseOrderRef: z.string().optional(),
  totalQuantity: z.number(),
  totalWeightKg: z.number(),
  vendorName: z.string(),
});

export type DispatchOrderPdfPayload = z.infer<
  typeof dispatchOrderPdfPayloadSchema
>;

export const statementPdfPayloadSchema = z.object({
  clientName: z.string(),
  company: z.object({
    address: z.string(),
    dumsNo: z.string(),
    email: z.string(),
    logoDataUrl: logoDataUrlSchema,
    name: z.string(),
    pacaNo: z.string(),
    phone: z.string(),
  }),
  rows: z.array(
    z.object({
      amount: z.number(),
      dueDate: z.string(),
      invoiceNumber: z.string(),
      isPastDue: z.boolean(),
      issueDate: z.string(),
    }),
  ),
  statementDate: z.string(),
  total: z.number(),
});

export type StatementPdfPayload = z.infer<typeof statementPdfPayloadSchema>;

export const purchaseOrderPdfPayloadSchema = z.object({
  company: z.object({
    address: z.string(),
    contact: z.string(),
    dumsNo: z.string(),
    email: z.string(),
    logoDataUrl: logoDataUrlSchema,
    name: z.string(),
    pacaNo: z.string(),
    phone: z.string(),
  }),
  footerNote: z.string(),
  items: z.array(
    z.object({
      amount: z.number(),
      description: z.string(),
      index: z.number(),
      quantity: z.number(),
      unitPrice: z.number(),
    }),
  ),
  orderDate: z.string(),
  purchaseOrderNumber: z.string(),
  // Free-text negotiated terms; blank entries are dropped from the rendered PDF.
  terms: z.object({
    negotiation: z.string(),
    payment: z.string(),
    sale: z.string(),
    ship: z.string(),
  }),
  total: z.number(),
  vendor: z.object({
    contact: z.string(),
    email: z.string(),
    name: z.string(),
    phone: z.string(),
  }),
});

export type PurchaseOrderPdfPayload = z.infer<
  typeof purchaseOrderPdfPayloadSchema
>;

export const liquidationPdfPayloadSchema = z.object({
  // Calendar date as mm/dd/yyyy; null when the lot has no reception yet.
  arrivalDate: z.string().nullable(),
  boxesLeft: z.number(),
  boxesLeftToArrive: z.number(),
  company: z.object({
    address: z.string(),
    dumsNo: z.string(),
    email: z.string(),
    logoDataUrl: logoDataUrlSchema,
    name: z.string(),
    pacaNo: z.string(),
    phone: z.string(),
  }),
  expenses: z.array(
    z.object({
      amount: z.number(),
      label: z.string(),
    }),
  ),
  expensesSubtotal: z.number(),
  grandTotal: z.number(),
  // Prints the "estimated cost" caveat under the inventory subtotal.
  inventoryCostIsEstimated: z.boolean(),
  inventorySubtotal: z.number(),
  notes: z.string().nullable(),
  purchaseOrderNumber: z.string(),
  sales: z.array(
    z.object({
      amount: z.number(),
      invoiceNumber: z.string(),
    }),
  ),
  totalBoxes: z.number(),
  // inventorySubtotal + expensesSubtotal.
  totalExpenses: z.number(),
  totalSales: z.number(),
});

export type LiquidationPdfPayload = z.infer<typeof liquidationPdfPayloadSchema>;
