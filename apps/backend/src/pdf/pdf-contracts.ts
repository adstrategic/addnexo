export interface InvoicePdfPayload {
  client: {
    address: string;
    contact: string;
    email: string;
    name: string;
    phone: string;
  };
  company: {
    address: string;
    email: string;
    logoDataUrl: string;
    name: string;
    phone: string;
    /** Draw the faded logo watermark (false when the logo is the initials fallback). */
    showWatermark?: boolean;
  };
  invoice: {
    dueDate: string;
    issueDate: string;
    message?: string;
    number: string;
    purchaseOrder?: string;
  };
  items: {
    amount: number;
    description: string;
    index: number;
    quantity: number;
    unitPrice: number;
  }[];
  pacaTerms: string;
  totals: {
    discount: number;
    subtotal: number;
    total: number;
  };
  wireTransferInstructions: string;
}

export interface DispatchOrderPdfPayload {
  /** Client's business name (CRazonSocial, falling back to the client name). */
  businessName: string;
  cityInfo: string;
  /** Client's contact name (CNombreCliente). */
  clientName: string;
  company: {
    logoDataUrl: string;
  };
  /** e.g. "WAREHOUSE COPY"; absent on the client copy. */
  copyLabel?: string;
  dispatchOrderNumber: string;
  /** Delivery address (DOGDireccionEntrega). */
  dropOffAddress: string;
  issueDate: string;
  items: {
    /** Warehouse copy only: description the line is dispatched under. */
    dispatchAsDescription?: string;
    lot: string;
    product: string;
    quantity: number;
    totalWeightKg: number;
  }[];
  pacaTerms: string;
  pickUpAddress: string;
  /** The client's own P.O. number (DOGPurchaseOrder). */
  purchaseOrderRef?: string;
  totalQuantity: number;
  totalWeightKg: number;
  vendorName: string;
}

export interface PurchaseOrderPdfPayload {
  company: {
    address: string;
    contact: string;
    dumsNo: string;
    email: string;
    logoDataUrl: string;
    name: string;
    pacaNo: string;
    phone: string;
  };
  footerNote: string;
  items: {
    amount: number;
    description: string;
    index: number;
    quantity: number;
    unitPrice: number;
  }[];
  orderDate: string;
  purchaseOrderNumber: string;
  /** Free-text negotiated terms; blank entries are dropped from the PDF. */
  terms: {
    negotiation: string;
    payment: string;
    sale: string;
    ship: string;
  };
  total: number;
  vendor: {
    contact: string;
    email: string;
    name: string;
    phone: string;
  };
}

export interface LiquidationPdfPayload {
  /** Calendar date as mm/dd/yyyy; null when the lot has no reception yet. */
  arrivalDate: null | string;
  boxesLeft: number;
  boxesLeftToArrive: number;
  company: {
    address: string;
    dumsNo: string;
    email: string;
    logoDataUrl: string;
    name: string;
    pacaNo: string;
    phone: string;
  };
  expenses: {
    amount: number;
    label: string;
  }[];
  expensesSubtotal: number;
  grandTotal: number;
  /** Prints the "estimated cost" caveat under the inventory subtotal. */
  inventoryCostIsEstimated: boolean;
  inventorySubtotal: number;
  notes: null | string;
  purchaseOrderNumber: string;
  sales: {
    amount: number;
    invoiceNumber: string;
  }[];
  totalBoxes: number;
  /** inventorySubtotal + expensesSubtotal. */
  totalExpenses: number;
  totalSales: number;
}

export interface StatementPdfPayload {
  clientName: string;
  company: {
    address: string;
    dumsNo: string;
    email: string;
    logoDataUrl: string;
    name: string;
    pacaNo: string;
    phone: string;
  };
  rows: {
    amount: number;
    dueDate: string;
    invoiceNumber: string;
    isPastDue: boolean;
    issueDate: string;
  }[];
  statementDate: string;
  total: number;
}
