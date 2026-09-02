import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";
import {
  packageListResponseEnvelopeSchema,
  packageListsResponseSchema,
  type PackageListResponse,
} from "../schemas/package-list-response.schema";

const BASE_URL = "/package-lists";

export interface RegisterPackageListLine {
  POUId: number;
  cantidad: number;
}

export interface RegisterPackageListData {
  PLGNro: string;
  PLGFechaRecepcion: string;
  PLGObservaciones?: string | null;
  lineas: RegisterPackageListLine[];
}

function parsePackageList(payload: unknown): PackageListResponse {
  return packageListResponseEnvelopeSchema.parse(payload).data;
}

async function listByPurchaseOrder(
  purchaseOrderSecuencia: number,
): Promise<PackageListResponse[]> {
  try {
    const { data } = await apiClient.get(
      `${BASE_URL}/by-purchase-order/${purchaseOrderSecuencia}`,
    );
    return packageListsResponseSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function getBySecuencia(secuencia: number): Promise<PackageListResponse> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}`);
    return parsePackageList(data);
  } catch (error) {
    handleApiError(error);
  }
}

async function register(
  purchaseOrderSecuencia: number,
  dto: RegisterPackageListData,
): Promise<PackageListResponse> {
  try {
    const { data } = await apiClient.post(
      `${BASE_URL}/purchase-order/${purchaseOrderSecuencia}`,
      dto,
    );
    return parsePackageList(data);
  } catch (error) {
    handleApiError(error);
  }
}

export const packageListsService = {
  listByPurchaseOrder,
  getBySecuencia,
  register,
};
