import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";
import type {
  CreatePurchaseOrderHeaderData,
  PurchaseOrderItem,
  UpdatePurchaseOrderData,
} from "../schemas/purchase-order-schema";
import {
  mainPurchaseOrdersResponseSchema,
  nextPurchaseOrderNumberSchema,
  purchaseOrderItemsEnvelopeSchema,
  purchaseOrderListResponseSchema,
  purchaseOrderResponseEnvelopeSchema,
  type ListPurchaseOrdersParams,
  type PurchaseOrderItemResponse,
  type PurchaseOrderListResponse,
  type PurchaseOrderResponse,
} from "../schemas/purchase-order-response.schema";

const BASE_URL = "/purchase-orders";

function parsePurchaseOrder(payload: unknown): PurchaseOrderResponse {
  return purchaseOrderResponseEnvelopeSchema.parse(payload).data;
}

function parsePurchaseOrderItems(
  payload: unknown,
): PurchaseOrderItemResponse[] {
  return purchaseOrderItemsEnvelopeSchema.parse(payload).data;
}

async function list(
  params?: ListPurchaseOrdersParams,
): Promise<PurchaseOrderListResponse> {
  try {
    const { data } = await apiClient.get(BASE_URL, {
      params: {
        page: params?.page ?? 1,
        search: params?.search,
        estado: params?.estado,
        estadoExcluido: params?.estadoExcluido,
        tipo: params?.tipo,
        proveedorId: params?.proveedorId,
        dateFrom: params?.dateFrom,
        dateTo: params?.dateTo,
      },
    });
    return purchaseOrderListResponseSchema.parse(data);
  } catch (error) {
    console.error(error);
    handleApiError(error);
  }
}

async function getBySequence(
  secuencia: number,
): Promise<PurchaseOrderResponse> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}`);
    return parsePurchaseOrder(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function getNextNumber(): Promise<number> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/next-number`);
    return nextPurchaseOrderNumberSchema.parse(data).data.nextNumber;
  } catch (error) {
    handleApiError(error);
  }
}

async function listMainOrders(
  search?: string,
): Promise<PurchaseOrderResponse[]> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/main-orders`, {
      params: { search },
    });
    return mainPurchaseOrdersResponseSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function createHeader(
  dto: CreatePurchaseOrderHeaderData,
): Promise<PurchaseOrderResponse> {
  try {
    const body = {
      ...dto,
      POGFechaCreado:
        dto.POGFechaCreado instanceof Date
          ? dto.POGFechaCreado.toISOString()
          : dto.POGFechaCreado,
    };
    const { data } = await apiClient.post(`${BASE_URL}/headers`, body);
    return parsePurchaseOrder(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function updateHeader(
  secuencia: number,
  dto: UpdatePurchaseOrderData,
): Promise<PurchaseOrderResponse> {
  try {
    const body = {
      ...dto,
      ...(dto.POGFechaCreado != null
        ? {
            POGFechaCreado:
              dto.POGFechaCreado instanceof Date
                ? dto.POGFechaCreado.toISOString()
                : dto.POGFechaCreado,
          }
        : {}),
    };
    const { data } = await apiClient.put(`${BASE_URL}/${secuencia}`, body);
    return parsePurchaseOrder(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function remove(secuencia: number): Promise<void> {
  try {
    await apiClient.delete(`${BASE_URL}/${secuencia}`);
  } catch (error) {
    handleApiError(error);
  }
}

async function addItem(
  secuencia: number,
  itemData: Omit<PurchaseOrderItem, "POUId">,
): Promise<PurchaseOrderItemResponse[]> {
  try {
    const { data } = await apiClient.post(
      `${BASE_URL}/${secuencia}/items`,
      itemData,
    );
    return parsePurchaseOrderItems(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function updateItem(
  secuencia: number,
  itemId: number,
  updateData: Partial<Omit<PurchaseOrderItem, "POUId">>,
): Promise<PurchaseOrderItemResponse[]> {
  try {
    const { data } = await apiClient.put(
      `${BASE_URL}/${secuencia}/items/${itemId}`,
      updateData,
    );
    return parsePurchaseOrderItems(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function removeItem(
  secuencia: number,
  itemId: number,
): Promise<PurchaseOrderItemResponse[]> {
  try {
    const { data } = await apiClient.delete(
      `${BASE_URL}/${secuencia}/items/${itemId}`,
    );
    return parsePurchaseOrderItems(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function issue(
  secuencia: number,
  dto: UpdatePurchaseOrderData = {},
): Promise<PurchaseOrderResponse> {
  try {
    const { data } = await apiClient.patch(
      `${BASE_URL}/${secuencia}/issue`,
      dto,
    );
    return parsePurchaseOrder(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function reissue(secuencia: number): Promise<PurchaseOrderResponse> {
  try {
    const { data } = await apiClient.patch(
      `${BASE_URL}/${secuencia}/reissue`,
      {},
    );
    return parsePurchaseOrder(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function downloadPdf(secuencia: number): Promise<void> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}/pdf`, {
      responseType: "blob",
    });
    const blob = data instanceof Blob ? data : new Blob([data]);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `purchase-order-${secuencia}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  } catch (error) {
    handleApiError(error);
  }
}

export const purchaseOrdersService = {
  list,
  getBySequence,
  getNextNumber,
  listMainOrders,
  createHeader,
  updateHeader,
  remove,
  addItem,
  updateItem,
  removeItem,
  issue,
  reissue,
  downloadPdf,
};
