// features/payable-invoices/hooks/usePayableInvoices.ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { packageListKeys } from "@/features/package-lists";
import { purchaseOrderKeys } from "@/features/purchase-orders";
import {
  payableInvoiceApi,
  payableInvoiceKeys,
  type ListPayableInvoicesParams,
  type RegisterFromPackageListsData,
  type RegisterPayableInvoiceData,
} from "../services/payable-invoice-api";

// Hook to get the paginated list of payable invoices
export function usePayableInvoices(
  params?: ListPayableInvoicesParams & { enabled?: boolean },
) {
  const { enabled = true, ...queryParams } = params || {};

  return useQuery({
    queryKey: payableInvoiceKeys.list(queryParams),
    queryFn: () => payableInvoiceApi.list(queryParams),
    enabled,
  });
}

// Hook to get a specific payable invoice
export function usePayableInvoice(secuencia: number, enabled = true) {
  return useQuery({
    queryKey: payableInvoiceKeys.detail(secuencia),
    queryFn: () => payableInvoiceApi.getBySecuencia(secuencia),
    enabled: enabled && Number.isFinite(secuencia),
  });
}

// Hook to get the payable invoices covering a purchase order
export function usePayableInvoicesByPurchaseOrder(
  purchaseOrderSecuencia: number,
  enabled = true,
) {
  return useQuery({
    queryKey: payableInvoiceKeys.byPurchaseOrder(purchaseOrderSecuencia),
    queryFn: () => payableInvoiceApi.getByPurchaseOrder(purchaseOrderSecuencia),
    enabled: enabled && Number.isFinite(purchaseOrderSecuencia),
  });
}

// Hook to get MAIN purchase orders eligible for invoicing
export function useEligiblePurchaseOrders(search?: string, enabled = true) {
  return useQuery({
    queryKey: payableInvoiceKeys.eligiblePurchaseOrders(search),
    queryFn: () => payableInvoiceApi.eligiblePurchaseOrders(search),
    enabled,
  });
}

/**
 * Registering an invoice re-costs the covered package lists, which changes the
 * source purchase orders too — both caches are invalidated.
 */
function useInvalidateAfterRegister() {
  const queryClient = useQueryClient();

  return () => {
    queryClient.invalidateQueries({ queryKey: payableInvoiceKeys.lists() });
    queryClient.invalidateQueries({
      queryKey: payableInvoiceKeys.all,
      predicate: (query) => query.queryKey[1] === "eligible-purchase-orders",
    });
    queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
    queryClient.invalidateQueries({ queryKey: packageListKeys.all });
  };
}

// Hook to register a payable invoice from package lists (MAIN purchase orders)
export function useRegisterPayableInvoiceFromPackageLists() {
  const invalidate = useInvalidateAfterRegister();

  return useMutation({
    mutationFn: (data: RegisterFromPackageListsData) =>
      payableInvoiceApi.registerFromPackageLists(data),
    onSuccess: invalidate,
  });
}

// Hook to register a payable invoice for a SECONDARY purchase order
export function useRegisterPayableInvoice() {
  const invalidate = useInvalidateAfterRegister();

  return useMutation({
    mutationFn: ({
      purchaseOrderSecuencia,
      data,
    }: {
      purchaseOrderSecuencia: number;
      data: RegisterPayableInvoiceData;
    }) => payableInvoiceApi.register(purchaseOrderSecuencia, data),
    onSuccess: invalidate,
  });
}

/** Void a SECONDARY payable invoice (no package lists, no movements). */
export function useVoidPayableInvoice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (secuencia: number) => payableInvoiceApi.void(secuencia),
    onSuccess: (_invoice, secuencia) => {
      queryClient.invalidateQueries({ queryKey: payableInvoiceKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: payableInvoiceKeys.detail(secuencia),
      });
      queryClient.invalidateQueries({
        queryKey: payableInvoiceKeys.movimientos(secuencia),
      });
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
    },
  });
}
