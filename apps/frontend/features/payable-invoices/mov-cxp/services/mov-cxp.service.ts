import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";
import {
  serverMovimientosCXPEnvelopeSchema,
  serverPayableInvoiceResponseEnvelopeSchema,
  type ServerMovimientoCXP,
  type ServerPayableInvoice,
} from "../../schemas/payable-invoice-response.schema";
import type {
  PayablePaymentSubmitData,
  PayableDebitNoteSubmitData,
  PayableCreditNoteSubmitData,
} from "../schemas/mov-cxp-schema";

const BASE_URL = "/payable-invoices";

function parsePayableInvoice(payload: unknown): ServerPayableInvoice {
  return serverPayableInvoiceResponseEnvelopeSchema.parse(payload).data;
}

// API functions for MovCXP (payable-invoice payments, credit & debit notes).
// Payable invoices are addressed by their org sequence (secuencia).
export const movCxpApi = {
  async registrarPago(
    secuencia: number,
    data: PayablePaymentSubmitData,
  ): Promise<ServerPayableInvoice> {
    try {
      const { data: responseData } = await apiClient.post(
        `${BASE_URL}/${secuencia}/payments`,
        data,
      );
      return parsePayableInvoice(responseData);
    } catch (error) {
      handleApiError(error);
    }
  },

  async registrarNotaCredito(
    secuencia: number,
    data: PayableCreditNoteSubmitData,
  ): Promise<ServerPayableInvoice> {
    try {
      const { data: responseData } = await apiClient.post(
        `${BASE_URL}/${secuencia}/credit-notes`,
        data,
      );
      return parsePayableInvoice(responseData);
    } catch (error) {
      handleApiError(error);
    }
  },

  async registrarNotaDebito(
    secuencia: number,
    data: PayableDebitNoteSubmitData,
  ): Promise<ServerPayableInvoice> {
    try {
      const { data: responseData } = await apiClient.post(
        `${BASE_URL}/${secuencia}/debit-notes`,
        data,
      );
      return parsePayableInvoice(responseData);
    } catch (error) {
      handleApiError(error);
    }
  },

  async getMovimientos(secuencia: number): Promise<ServerMovimientoCXP[]> {
    try {
      const { data } = await apiClient.get(
        `${BASE_URL}/${secuencia}/movements`,
      );
      return serverMovimientosCXPEnvelopeSchema.parse(data).data;
    } catch (error) {
      handleApiError(error);
    }
  },
};

export default movCxpApi;
