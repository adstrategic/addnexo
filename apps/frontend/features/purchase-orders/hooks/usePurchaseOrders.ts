import type { UseFormSetError } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMutationError } from "@/lib/errors/handle-error";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { purchaseOrdersService } from "../service/purchase-orders.service";
import type {
  ListPurchaseOrdersParams,
  PurchaseOrderResponse,
} from "../schemas/purchase-order-response.schema";
import type {
  CreatePurchaseOrderHeaderData,
  PurchaseOrderItem,
  UpdatePurchaseOrderData,
} from "../schemas/purchase-order-schema";

type ListParams = ListPurchaseOrdersParams & {
  enabled?: boolean;
};

export const purchaseOrderKeys = {
  all: ["purchase-orders"] as const,
  lists: () => [...purchaseOrderKeys.all, "list"] as const,
  list: (params?: ListPurchaseOrdersParams) =>
    [...purchaseOrderKeys.lists(), params] as const,
  details: () => [...purchaseOrderKeys.all, "detail"] as const,
  detail: (secuencia: number) =>
    [...purchaseOrderKeys.details(), secuencia] as const,
  mainOrders: (search?: string) =>
    [...purchaseOrderKeys.all, "main-orders", search] as const,
  nextNumber: () => [...purchaseOrderKeys.all, "next-number"] as const,
};

export function usePurchaseOrders(params?: ListParams) {
  const { enabled = true, ...queryParams } = params ?? {};

  return useQuery({
    queryKey: purchaseOrderKeys.list(queryParams),
    queryFn: () => purchaseOrdersService.list(queryParams),
    enabled,
    staleTime: 30 * 1000,
    placeholderData: (previousData) => previousData,
  });
}

export function usePurchaseOrder(secuencia: number, enabled = true) {
  return useQuery({
    queryKey: purchaseOrderKeys.detail(secuencia),
    queryFn: () => purchaseOrdersService.getBySequence(secuencia),
    enabled: enabled && !!secuencia,
    staleTime: 0,
    refetchOnMount: true,
  });
}

export function useNextPurchaseOrderNumber(enabled = true) {
  return useQuery({
    queryKey: purchaseOrderKeys.nextNumber(),
    queryFn: () => purchaseOrdersService.getNextNumber(),
    enabled,
    staleTime: 0,
  });
}

export function useMainPurchaseOrders(search?: string, enabled = true) {
  return useQuery({
    queryKey: purchaseOrderKeys.mainOrders(search),
    queryFn: () => purchaseOrdersService.listMainOrders(search),
    enabled,
    staleTime: 30 * 1000,
  });
}

export function useCreatePurchaseOrderHeader(
  setError?: UseFormSetError<CreatePurchaseOrderHeaderData>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreatePurchaseOrderHeaderData) =>
      purchaseOrdersService.createHeader(data),
    onSuccess: (purchaseOrder) => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      queryClient.setQueryData(
        purchaseOrderKeys.detail(purchaseOrder.POGOrgSecuencia),
        purchaseOrder,
      );
      toast.success("Purchase order created");
    },
    onError: (err) => handleMutationError(err, setError),
  });
}

export function useUpdatePurchaseOrder(
  setError?: UseFormSetError<CreatePurchaseOrderHeaderData>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      data,
    }: {
      secuencia: number;
      data: UpdatePurchaseOrderData;
    }) => purchaseOrdersService.updateHeader(secuencia, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.secuencia),
      });
      toast.success("Purchase order updated");
    },
    onError: (err) => handleMutationError(err, setError),
  });
}

export function useIssuePurchaseOrder(
  setError?: UseFormSetError<CreatePurchaseOrderHeaderData>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      data,
      emails,
    }: {
      secuencia: number;
      data?: UpdatePurchaseOrderData;
      /** Supplier recipients of the PDF. */
      emails?: string[];
    }) => purchaseOrdersService.issue(secuencia, data ?? {}, emails),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.secuencia),
      });
      toast.success("Purchase order issued");
    },
    onError: (err) => handleMutationError(err, setError),
  });
}

/** Re-issue with chosen recipients. Errors are shown by the recipients dialog. */
export function useReissuePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      emails,
    }: {
      secuencia: number;
      emails?: string[];
    }) => purchaseOrdersService.reissue(secuencia, emails),
    onSuccess: (_, { secuencia }) => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(secuencia),
      });
      toast.success("Purchase order reissued");
    },
  });
}

/** Resend the PDF to chosen recipients. Errors are shown by the dialog. */
export function useResendPurchaseOrder() {
  return useMutation({
    mutationFn: ({
      secuencia,
      emails,
    }: {
      secuencia: number;
      emails: string[];
    }) => purchaseOrdersService.resend(secuencia, emails),
  });
}

export function useDeletePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (secuencia: number) => purchaseOrdersService.remove(secuencia),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
      toast.success("Purchase order deleted");
    },
    onError: (err) => handleMutationError(err),
  });
}

export function useAddPurchaseOrderItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      itemData,
    }: {
      secuencia: number;
      itemData: Omit<PurchaseOrderItem, "POUId">;
    }) => purchaseOrdersService.addItem(secuencia, itemData),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.secuencia),
      });
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
    },
    onError: (err) => handleMutationError(err),
  });
}

type UpdatePurchaseOrderItemVariables = {
  secuencia: number;
  itemId: number;
  updateData: Partial<Omit<PurchaseOrderItem, "POUId">>;
};

export function useUpdatePurchaseOrderItem() {
  const queryClient = useQueryClient();

  return useOptimisticMutation({
    mutationFn: ({
      secuencia,
      itemId,
      updateData,
    }: UpdatePurchaseOrderItemVariables) =>
      purchaseOrdersService.updateItem(secuencia, itemId, updateData),
    optimistic: [
      {
        queryKey: (vars) => purchaseOrderKeys.detail(vars.secuencia),
        apply: (previous, vars) => {
          const prev = previous as PurchaseOrderResponse | undefined;
          if (!prev?.purchaseOrderU) return previous;
          return {
            ...prev,
            purchaseOrderU: prev.purchaseOrderU.map((item) =>
              item.POUId === vars.itemId
                ? { ...item, ...vars.updateData }
                : item,
            ),
          };
        },
      },
    ],
    onSuccess: (data, vars) => {
      // Service returns PurchaseOrderItemResponse[] (not { items, warnings }).
      queryClient.setQueryData(
        purchaseOrderKeys.detail(vars.secuencia),
        (prev: PurchaseOrderResponse | undefined) => {
          if (!prev) return prev;
          return { ...prev, purchaseOrderU: data };
        },
      );
    },
    // List only — detail is already patched; invalidating it would refetch and
    // reseed the items form while the user is still typing.
    invalidateKeys: () => [purchaseOrderKeys.lists()],
    // Field-level errors (toast + form.setError) are handled in the row catch.
  });
}

export function useDeletePurchaseOrderItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      secuencia,
      itemId,
    }: {
      secuencia: number;
      itemId: number;
    }) => purchaseOrdersService.removeItem(secuencia, itemId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.secuencia),
      });
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists() });
    },
    onError: (err) => handleMutationError(err),
  });
}

export function useDownloadPurchaseOrderPdf() {
  return useMutation({
    mutationFn: (secuencia: number) =>
      purchaseOrdersService.downloadPdf(secuencia),
    onError: (err) => handleMutationError(err),
  });
}
