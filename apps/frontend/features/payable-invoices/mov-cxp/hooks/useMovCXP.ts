import { useMutation, useQueryClient } from "@tanstack/react-query";
import { movCxpApi } from "../services/mov-cxp.service";
import { payableInvoiceKeys } from "../../services/payable-invoice-api";
import type {
  PayablePaymentSubmitData,
  PayableDebitNoteSubmitData,
  PayableCreditNoteSubmitData,
} from "../schemas/mov-cxp-schema";

// Payable invoices are keyed by org sequence throughout the feature; the list,
// the specific detail and its movements are all invalidated after a movement.
function useInvalidate() {
  const queryClient = useQueryClient();

  return (secuencia: number) => {
    queryClient.invalidateQueries({ queryKey: payableInvoiceKeys.lists() });
    queryClient.invalidateQueries({
      queryKey: payableInvoiceKeys.detail(secuencia),
    });
    queryClient.invalidateQueries({
      queryKey: payableInvoiceKeys.movimientos(secuencia),
    });
  };
}

export function useRegistrarPagoPayable() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      secuencia,
      data,
    }: {
      secuencia: number;
      data: PayablePaymentSubmitData;
    }) => movCxpApi.registrarPago(secuencia, data),
    onSuccess: (_res, { secuencia }) => invalidate(secuencia),
  });
}

export function useRegistrarNotaCreditoPayable() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      secuencia,
      data,
    }: {
      secuencia: number;
      data: PayableCreditNoteSubmitData;
    }) => movCxpApi.registrarNotaCredito(secuencia, data),
    onSuccess: (_res, { secuencia }) => invalidate(secuencia),
  });
}

export function useRegistrarNotaDebitoPayable() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      secuencia,
      data,
    }: {
      secuencia: number;
      data: PayableDebitNoteSubmitData;
    }) => movCxpApi.registrarNotaDebito(secuencia, data),
    onSuccess: (_res, { secuencia }) => invalidate(secuencia),
  });
}
