import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";
import type {
  CreateExpenseCatalogDto,
  ExpenseCatalogResponse,
  ExpenseCatalogsResponse,
  ListExpenseCatalogParams,
  UpdateExpenseCatalogDto,
} from "../schemas/expense-catalog-response.schema";
import {
  expenseCatalogListResponseSchema,
  expenseCatalogResponseEnvelopeSchema,
} from "../schemas/expense-catalog-response.schema";

const BASE_URL = "/expense-catalog";

/**
 * Expense catalog service.
 * Handles all API calls for the expense-catalog feature.
 * GET-one uses organization sequence (`CGOrgSecuencia`).
 * Update/delete operate on the primary id (`CGId`), matching the backend routes.
 */
async function listExpenseCatalogs(
  params?: ListExpenseCatalogParams,
): Promise<ExpenseCatalogsResponse> {
  try {
    const { data } = await apiClient.get(BASE_URL, {
      params: {
        page: params?.page ?? 1,
        search: params?.search,
        sortBy: params?.sortBy,
        sortOrder: params?.sortOrder,
      },
    });

    return expenseCatalogListResponseSchema.parse(data);
  } catch (error) {
    console.error(error);
    handleApiError(error);
  }
}

async function getExpenseCatalogBySequence(
  sequence: number,
): Promise<ExpenseCatalogResponse> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${sequence}`);
    return expenseCatalogResponseEnvelopeSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function createExpenseCatalog(
  dto: CreateExpenseCatalogDto,
): Promise<ExpenseCatalogResponse> {
  try {
    const { data } = await apiClient.post(BASE_URL, dto);
    return expenseCatalogResponseEnvelopeSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function updateExpenseCatalog(
  id: number,
  dto: UpdateExpenseCatalogDto,
): Promise<ExpenseCatalogResponse> {
  try {
    const { data } = await apiClient.patch(`${BASE_URL}/${id}`, dto);
    return expenseCatalogResponseEnvelopeSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function deleteExpenseCatalog(id: number): Promise<void> {
  try {
    await apiClient.delete(`${BASE_URL}/${id}`);
  } catch (error) {
    console.error(error);
    handleApiError(error);
  }
}

export const expenseCatalogService = {
  list: listExpenseCatalogs,
  getBySequence: getExpenseCatalogBySequence,
  create: createExpenseCatalog,
  update: updateExpenseCatalog,
  delete: deleteExpenseCatalog,
};
