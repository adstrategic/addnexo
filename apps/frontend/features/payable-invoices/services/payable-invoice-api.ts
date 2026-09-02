import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";
import {
  serverEligiblePurchaseOrdersEnvelopeSchema,
  serverPayableInvoiceListEnvelopeSchema,
  serverPayableInvoiceResponseEnvelopeSchema,
  serverPayableInvoicesResponseSchema,
  type EstadoPayableInvoice,
  type ServerEligiblePurchaseOrder,
  type ServerPayableInvoice,
  type ServerPayableInvoicesResponse,
} from "../schemas/payable-invoice-response.schema";

const BASE_URL = "/payable-invoices";

/** Columns the list endpoint can sort by (mirrors the backend enum). */
export type PayableInvoiceSortKey =
  | "PIGFechaCreado"
  | "PIGNro"
  | "PIGNroFactura"
  | "supplier"
  | "PIGSaldo"
  | "PIGFechaVencimiento"
  | "PIGEstado";

export interface ListPayableInvoicesParams {
  page?: number;
  search?: string;
  estado?: EstadoPayableInvoice;
  proveedorId?: number;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: PayableInvoiceSortKey;
  sortOrder?: "asc" | "desc";
}

// SECONDARY purchase orders: service lines + amounts.
export interface RegisterPayableInvoiceLine {
  POUId?: number | null;
  descripcion: string;
  vrUnitario: number;
}

export interface RegisterPayableInvoiceData {
  /** The supplier's own invoice number — mandatory, it identifies the document. */
  PIGNroFactura: string;
  PIGFechaCreado: string;
  PIGFechaVencimiento?: string | null;
  lineas: RegisterPayableInvoiceLine[];
}

// MAIN purchase orders: the invoice covers package lists and prices every item.
export interface RegisterFromPackageListsLine {
  PLUId: number;
  vrUnitario: number;
}

export interface RegisterFromPackageListsEntry {
  PLGId: number;
  lineas: RegisterFromPackageListsLine[];
}

export interface RegisterFromPackageListsData {
  /** The supplier's own invoice number — mandatory, it identifies the document. */
  PIGNroFactura: string;
  PIGFechaCreado: string;
  PIGFechaVencimiento?: string | null;
  packageLists: RegisterFromPackageListsEntry[];
}

function parsePayableInvoice(payload: unknown): ServerPayableInvoice {
  return serverPayableInvoiceResponseEnvelopeSchema.parse(payload).data;
}

export const payableInvoiceApi = {
  async list(
    params?: ListPayableInvoicesParams,
  ): Promise<ServerPayableInvoicesResponse> {
    try {
      const { data } = await apiClient.get(BASE_URL, {
        params: {
          page: params?.page,
          search: params?.search,
          estado: params?.estado,
          proveedorId: params?.proveedorId,
          dateFrom: params?.dateFrom,
          dateTo: params?.dateTo,
          sortBy: params?.sortBy,
          sortOrder: params?.sortOrder,
        },
      });
      return serverPayableInvoicesResponseSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  async getBySecuencia(secuencia: number): Promise<ServerPayableInvoice> {
    try {
      const { data } = await apiClient.get(`${BASE_URL}/${secuencia}`);
      return parsePayableInvoice(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  // A PO's package lists can be spread across several invoices → array.
  async getByPurchaseOrder(
    purchaseOrderSecuencia: number,
  ): Promise<ServerPayableInvoice[]> {
    try {
      const { data } = await apiClient.get(
        `${BASE_URL}/by-purchase-order/${purchaseOrderSecuencia}`,
      );
      return serverPayableInvoiceListEnvelopeSchema.parse(data).data;
    } catch (error) {
      handleApiError(error);
    }
  },

  // MAIN POs (issued, with at least one pending package list) for the
  // register-invoice selector.
  async eligiblePurchaseOrders(
    search?: string,
  ): Promise<ServerEligiblePurchaseOrder[]> {
    try {
      const { data } = await apiClient.get(
        `${BASE_URL}/eligible-purchase-orders`,
        { params: { search } },
      );
      return serverEligiblePurchaseOrdersEnvelopeSchema.parse(data).data;
    } catch (error) {
      handleApiError(error);
    }
  },

  // SECONDARY purchase orders only.
  async register(
    purchaseOrderSecuencia: number,
    data: RegisterPayableInvoiceData,
  ): Promise<ServerPayableInvoice> {
    try {
      const { data: responseData } = await apiClient.post(
        `${BASE_URL}/purchase-order/${purchaseOrderSecuencia}`,
        data,
      );
      return parsePayableInvoice(responseData);
    } catch (error) {
      handleApiError(error);
    }
  },

  // MAIN purchase orders: register from package lists (re-costs inventory).
  async registerFromPackageLists(
    data: RegisterFromPackageListsData,
  ): Promise<ServerPayableInvoice> {
    try {
      const { data: responseData } = await apiClient.post(BASE_URL, data);
      return parsePayableInvoice(responseData);
    } catch (error) {
      handleApiError(error);
    }
  },

  // SECONDARY invoices only (backend rejects MAIN / package-list invoices).
  async void(secuencia: number): Promise<ServerPayableInvoice> {
    try {
      const { data } = await apiClient.patch(`${BASE_URL}/${secuencia}/void`);
      return parsePayableInvoice(data);
    } catch (error) {
      handleApiError(error);
    }
  },
};

// React Query key factory for the payable-invoices feature.
export const payableInvoiceKeys = {
  all: ["payableInvoices"] as const,
  lists: () => [...payableInvoiceKeys.all, "list"] as const,
  list: (params?: ListPayableInvoicesParams) =>
    [...payableInvoiceKeys.lists(), params] as const,
  details: () => [...payableInvoiceKeys.all, "detail"] as const,
  detail: (secuencia: number) =>
    [...payableInvoiceKeys.details(), secuencia] as const,
  movimientos: (secuencia: number) =>
    [...payableInvoiceKeys.all, "movimientos", secuencia] as const,
  eligiblePurchaseOrders: (search?: string) =>
    [
      ...payableInvoiceKeys.all,
      "eligible-purchase-orders",
      search ?? "",
    ] as const,
  byPurchaseOrder: (purchaseOrderSecuencia: number) =>
    [
      ...payableInvoiceKeys.all,
      "by-purchase-order",
      purchaseOrderSecuencia,
    ] as const,
};

// Utility functions
export const payableInvoiceUtils = {
  estadoLabel: (estado: EstadoPayableInvoice): string => {
    if (estado === "ACTIVE") return "Active";
    if (estado === "PAID") return "Paid";
    return "Voided";
  },

  /** Badge styling per status, following the dispatch-order colour convention. */
  estadoBadgeClassName: (estado: EstadoPayableInvoice): string => {
    if (estado === "PAID") return "bg-green-600 text-white";
    if (estado === "VOIDED") return "bg-gray-600 text-white";
    return "border-yellow-500 text-yellow-700";
  },

  estadoBadgeVariant: (estado: EstadoPayableInvoice): "default" | "outline" =>
    estado === "ACTIVE" ? "outline" : "default",
};

export default payableInvoiceApi;
