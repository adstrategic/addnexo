import type {
  PurchaseOrderItemResponse,
  PurchaseOrderResponse,
  PurchaseOrderStatus,
  PurchaseOrderTipo,
} from "../schemas/purchase-order-response.schema";

const toNumber = (value: string | number | null | undefined): number => {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export interface ItemReceipt {
  ordered: number;
  arrived: number;
  remaining: number;
}

export const purchaseOrderUtils = {
  estadoLabel: (estado: PurchaseOrderStatus): string =>
    estado === "DRAFT" ? "Draft" : "Issued",

  tipoLabel: (tipo: PurchaseOrderTipo): string =>
    tipo === "MAIN" ? "Main" : "Secondary",

  /**
   * Display name for a line — one source per line type, no snapshot fallback:
   *   MAIN      → catalog product (`invcaruni.CKDescripcion`)
   *   SECONDARY → expense-catalog item (`catalogoGastos.CGDescripcion`)
   */
  lineName: (
    item: Pick<PurchaseOrderItemResponse, "invcaruni" | "catalogoGastos">,
    tipo: PurchaseOrderTipo,
  ): string => {
    if (tipo === "MAIN") {
      return item.invcaruni?.CKDescripcion ?? "N/A";
    }
    return item.catalogoGastos?.CGDescripcion ?? "N/A";
  },

  /**
   * Negotiated amount of a line: quantity × unit price. SECONDARY service lines
   * carry no quantity, so the price alone is the amount.
   */
  lineAmount: (item: {
    POUCantidad?: string | number | null;
    POUValorUnitario?: string | number | null;
  }): number => {
    const quantity = item.POUCantidad == null ? 1 : toNumber(item.POUCantidad);
    return quantity * toNumber(item.POUValorUnitario);
  },

  /** Negotiated total of a purchase order. */
  itemsTotal: (
    items?: Array<{
      POUCantidad?: string | number | null;
      POUValorUnitario?: string | number | null;
    }> | null,
  ): number =>
    (items ?? []).reduce(
      (sum, item) => sum + purchaseOrderUtils.lineAmount(item),
      0,
    ),

  /**
   * Rolls up how much of each PO line has physically arrived across every
   * package list. `remaining = ordered - arrived` (can be negative if over-received).
   */
  computeItemReceipts: (
    po?: PurchaseOrderResponse | null,
  ): Map<number, ItemReceipt> => {
    const receipts = new Map<number, ItemReceipt>();
    if (!po) return receipts;

    const arrivedByItem = new Map<number, number>();
    for (const pl of po.packageLists ?? []) {
      const lines = (pl as { packageListU?: Array<Record<string, unknown>> })
        .packageListU;
      for (const line of lines ?? []) {
        const linkId = line.PLUPurchaseOrderUId;
        if (linkId == null) continue;
        const id = Number(linkId);
        arrivedByItem.set(
          id,
          (arrivedByItem.get(id) ?? 0) + toNumber(line.PLUCantidad as number),
        );
      }
    }

    for (const item of po.purchaseOrderU ?? []) {
      const ordered = toNumber(item.POUCantidad);
      const arrived = arrivedByItem.get(item.POUId) ?? 0;
      receipts.set(item.POUId, {
        ordered,
        arrived,
        remaining: ordered - arrived,
      });
    }
    return receipts;
  },
};
