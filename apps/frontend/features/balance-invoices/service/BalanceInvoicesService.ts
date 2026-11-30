import type { SortOrder } from "@/hooks/useListSort";
import type { InvoiceSortKey } from "@/features/invoices/schemas/invoices-response.schema";
import { apiClient } from "@/lib/api/client";
import { handleApiBlobError, handleApiError } from "@/lib/errors/handler";
import type {
  CreateBalanceInvoiceHeaderData,
  UpdateBalanceInvoiceData,
} from "../schemas/BalanceInvoicesSchema";
import {
  balanceInvoiceResponseSchema,
  balanceInvoiceListResponseSchema,
  balanceInvoiceNextNumberResponseSchema,
  balanceInvoiceItemResponseSchema,
  type Factura,
  type ServerFacturasResponse,
  type TipoPago,
} from "../schemas/BalanceInvoicesResponseSchema";

const BASE_URL = "/balance-invoices";

/**
 * Backend handlers wrap their payload in a named key alongside `message`
 * (`{ message, factura }`, `{ message, items }`). Unwrap it, tolerating a bare
 * payload so this stays correct if a handler is ever flattened.
 */
function unwrap<K extends string>(data: unknown, key: K): unknown {
  return (data as Record<K, unknown> | null)?.[key] ?? data;
}

function parseFactura(data: unknown): Factura {
  return balanceInvoiceResponseSchema.parse(data);
}

function parseFacturaItems(data: unknown): Factura["facturau"] {
  return balanceInvoiceItemResponseSchema.array().parse(unwrap(data, "items"));
}

async function obtenerFacturas(params?: {
  page?: number;
  limit?: number;
  search?: string;
  estado?: string;
  clienteId?: number;
  vendedorId?: number;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: InvoiceSortKey;
  sortOrder?: SortOrder;
}): Promise<ServerFacturasResponse> {
  try {
    const { data } = await apiClient.get(BASE_URL, {
      params: {
        page: params?.page ?? 1,
        limit: params?.limit ?? 10,
        search: params?.search,
        estado: params?.estado,
        clienteId: params?.clienteId,
        vendedorId: params?.vendedorId,
        dateFrom: params?.dateFrom,
        dateTo: params?.dateTo,
        sortBy: params?.sortBy,
        sortOrder: params?.sortOrder,
      },
    });
    return balanceInvoiceListResponseSchema.parse(data);
  } catch (error) {
    console.error(error);
    handleApiError(error);
  }
}

async function obtenerFactura(secuencia: number): Promise<Factura> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}`);
    return parseFactura(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function obtenerSiguienteNumero(): Promise<number> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/siguiente-numero`);
    const result = balanceInvoiceNextNumberResponseSchema.parse(data);
    return result.siguienteNumero;
  } catch (error) {
    handleApiError(error);
  }
}

async function crearFacturaHeader(
  dto: CreateBalanceInvoiceHeaderData,
): Promise<Factura> {
  try {
    const { data } = await apiClient.post(`${BASE_URL}/headers`, dto);
    return parseFactura(unwrap(data, "factura"));
  } catch (error) {
    handleApiError(error);
  }
}

async function actualizarFactura(
  id: number,
  dto: UpdateBalanceInvoiceData,
): Promise<Factura> {
  try {
    const { data } = await apiClient.put(`${BASE_URL}/${id}`, dto);
    return parseFactura(unwrap(data, "factura"));
  } catch (error) {
    handleApiError(error);
  }
}

async function eliminarFactura(id: number): Promise<void> {
  try {
    await apiClient.delete(`${BASE_URL}/${id}`);
  } catch (error) {
    handleApiError(error);
  }
}

async function actualizarFacturaItem(
  facturaId: number,
  itemId: number,
  updateData: { FUVrUnitario?: number },
): Promise<Factura["facturau"]> {
  try {
    const { data } = await apiClient.put(
      `${BASE_URL}/${facturaId}/items/${itemId}`,
      updateData,
    );
    return parseFacturaItems(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function downloadFacturaPDF(secuencia: number): Promise<void> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}/pdf`, {
      responseType: "blob",
    });
    const blob = data as Blob;
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `factura-${secuencia}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  } catch (error) {
    await handleApiBlobError(error);
  }
}

export const facturaApi = {
  obtenerFacturas,
  obtenerFactura,
  obtenerSiguienteNumero,
  crearFacturaHeader,
  actualizarFactura,
  eliminarFactura,
  actualizarFacturaItem,
  downloadFacturaPDF,
  /** @internal Exported for tests — prefer service methods */
  parseFactura,
};

export const facturaUtils = {
  obtenerTipoPagoLabel: (tipo: TipoPago): string => {
    const labels: Record<TipoPago, string> = {
      CONTADO: "Cash",
      CANJE: "Exchange",
      CREDITO: "Credit",
      WALLET: "Wallet",
      CREDIT_CARD: "Credit Card",
      TRANSFER: "Transfer",
      CHECK: "Check",
    };
    return labels[tipo];
  },

  calcularTotalFactura: (factura: Factura): number => {
    if (!factura.facturau || factura.facturau.length === 0) return 0;
    return factura.facturau.reduce(
      (total, item) => total + Number(item.FUVrBruto ?? 0),
      0,
    );
  },
};

export default facturaApi;
