import type { UseFormSetError } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMutationError } from "@/lib/errors/handle-error";
import { purchaseOrderKeys } from "@/features/purchase-orders/hooks/usePurchaseOrders";
import { movementsKeys } from "@/features/movements/services/movements.services";
// Imported from the service module, not the feature index: that index pulls in
// the payable-invoice hooks, which import this file back.
import { payableInvoiceKeys } from "@/features/payable-invoices/services/payable-invoice-api";
import {
  packageListsService,
  type RegisterPackageListData,
} from "../service/package-lists.service";
import type { PackageListFormData } from "../schemas/package-list-schema";

export const packageListKeys = {
  all: ["package-lists"] as const,
  lists: () => [...packageListKeys.all, "list"] as const,
  byPurchaseOrder: (secuencia: number) =>
    [...packageListKeys.lists(), "by-purchase-order", secuencia] as const,
  details: () => [...packageListKeys.all, "detail"] as const,
  detail: (secuencia: number) =>
    [...packageListKeys.details(), secuencia] as const,
};

export function usePackageListsByPurchaseOrder(
  secuencia: number,
  enabled = true,
) {
  return useQuery({
    queryKey: packageListKeys.byPurchaseOrder(secuencia),
    queryFn: () => packageListsService.listByPurchaseOrder(secuencia),
    enabled: enabled && !!secuencia,
    staleTime: 30 * 1000,
  });
}

export function usePackageList(secuencia: number, enabled = true) {
  return useQuery({
    queryKey: packageListKeys.detail(secuencia),
    queryFn: () => packageListsService.getBySecuencia(secuencia),
    enabled: enabled && !!secuencia,
    staleTime: 0,
    refetchOnMount: true,
  });
}

/**
 * Registers a package list (reception) against an issued MAIN purchase order.
 * Receiving goods changes the PO detail (arrived/remaining) and the list's
 * invoice/status cells, so both purchase-order caches are invalidated. The
 * reception also creates one inventory entry movement per line, so the
 * movements lists are invalidated too.
 *
 * A reception is exactly what makes its purchase order invoiceable, so the
 * payable-invoice form's eligible-PO list is invalidated as well — without it
 * the form can serve a cached list for up to `staleTime` and claim the order
 * has nothing pending.
 */
export function useRegisterPackageList(
  setError?: UseFormSetError<PackageListFormData>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      data,
    }: {
      secuencia: number;
      data: RegisterPackageListData;
    }) => packageListsService.register(secuencia, data),
    onSuccess: (packageList, variables) => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.secuencia),
      });
      queryClient.invalidateQueries({
        queryKey: packageListKeys.byPurchaseOrder(variables.secuencia),
      });
      queryClient.invalidateQueries({ queryKey: movementsKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: payableInvoiceKeys.all,
        predicate: (query) => query.queryKey[1] === "eligible-purchase-orders",
      });
      toast.success(
        `Package list #${packageList.PLGNro} registered — inventory received and costed, pending invoice`,
      );
    },
    onError: (err) => handleMutationError(err, setError),
  });
}
