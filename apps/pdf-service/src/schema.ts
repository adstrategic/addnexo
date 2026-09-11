import { z } from "zod";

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
    logoDataUrl: z.string(),
    name: z.string(),
    phone: z.string(),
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
  cityInfo: z.string(),
  company: z.object({
    logoDataUrl: z.string(),
  }),
  dispatchOrderNumber: z.string(),
  issueDate: z.string(),
  items: z.array(
    z.object({
      lot: z.string(),
      product: z.string(),
      quantity: z.number(),
      totalWeightKg: z.number(),
    }),
  ),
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
    logoDataUrl: z.string(),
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
    logoDataUrl: z.string(),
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
    logoDataUrl: z.string(),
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
