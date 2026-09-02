import { apiClient } from "@/lib/api/client";
import { handleApiBlobError, handleApiError } from "@/lib/errors/handler";

import {
  serverLiquidationEnvelopeSchema,
  type ServerLiquidation,
} from "../schemas/liquidation-response.schema";

// apiClient's baseURL already ends in /api/v1.
const BASE_URL = "/liquidations";

function parseLiquidation(payload: unknown): ServerLiquidation {
  return serverLiquidationEnvelopeSchema.parse(payload).data;
}

async function getBySequence(secuencia: number): Promise<ServerLiquidation> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}`);
    return parseLiquidation(data);
  } catch (error) {
    handleApiError(error);
  }
}

/** Saves the note; the backend returns the refreshed figures. */
async function saveNotes(
  secuencia: number,
  notes: string,
): Promise<ServerLiquidation> {
  try {
    const { data } = await apiClient.patch(`${BASE_URL}/${secuencia}/notes`, {
      notes,
    });
    return parseLiquidation(data);
  } catch (error) {
    handleApiError(error);
  }
}

/**
 * Returns the Blob rather than an object URL so the caller owns the URL's
 * lifetime (create on render, revoke on unmount) — see useLiquidationPdfUrl.
 */
async function fetchPdfBlob(secuencia: number): Promise<Blob> {
  try {
    const { data } = await apiClient.get(`${BASE_URL}/${secuencia}/pdf`, {
      responseType: "blob",
    });
    return data instanceof Blob ? data : new Blob([data]);
  } catch (error) {
    // Returned rather than awaited: it always throws, and returning its
    // Promise<never> lets TS see this branch as terminating.
    return handleApiBlobError(error);
  }
}

async function downloadPdf(secuencia: number): Promise<void> {
  const blob = await fetchPdfBlob(secuencia);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `liquidation-${secuencia}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

export const liquidationsService = {
  getBySequence,
  saveNotes,
  fetchPdfBlob,
  downloadPdf,
};
