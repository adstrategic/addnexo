import type { UseFormSetError } from "react-hook-form";
import {
  useCreatePurchaseOrderHeader,
  useUpdatePurchaseOrder,
  useIssuePurchaseOrder,
  useReissuePurchaseOrder,
  useDeletePurchaseOrder,
} from "./usePurchaseOrders";
import type {
  CreatePurchaseOrderHeaderData,
  UpdatePurchaseOrderData,
} from "../schemas/purchase-order-schema";
import type { PurchaseOrderResponse } from "../schemas/purchase-order-response.schema";

export interface PurchaseOrderMutationCallbacks {
  onSuccess?: (data: PurchaseOrderResponse) => void;
}

export interface PurchaseOrderDeleteCallbacks {
  onSuccess?: () => void;
}

/**
 * Facade over purchase-order mutations: consistent handler APIs and aggregated loading state.
 */
export function usePurchaseOrderActions(
  setError?: UseFormSetError<CreatePurchaseOrderHeaderData>,
) {
  const createHeaderMutation = useCreatePurchaseOrderHeader(setError);
  const updateMutation = useUpdatePurchaseOrder(setError);
  const issueMutation = useIssuePurchaseOrder(setError);
  const reissueMutation = useReissuePurchaseOrder();
  const deleteMutation = useDeletePurchaseOrder();

  const handleCreate = (
    data: CreatePurchaseOrderHeaderData,
    callbacks?: PurchaseOrderMutationCallbacks,
  ) => {
    createHeaderMutation.mutate(data, {
      onSuccess: callbacks?.onSuccess,
    });
  };

  const handleUpdate = (
    secuencia: number,
    data: UpdatePurchaseOrderData,
    callbacks?: PurchaseOrderMutationCallbacks,
  ) => {
    updateMutation.mutate(
      { secuencia, data },
      { onSuccess: callbacks?.onSuccess },
    );
  };

  /** Issues with the chosen supplier recipients; resolves once issued. */
  const handleIssue = async (
    secuencia: number,
    data: UpdatePurchaseOrderData | undefined,
    emails: string[],
    callbacks?: PurchaseOrderMutationCallbacks,
  ) => {
    const order = await issueMutation.mutateAsync({ data, emails, secuencia });
    callbacks?.onSuccess?.(order);
    return order;
  };

  const handleReissue = (
    secuencia: number,
    callbacks?: PurchaseOrderMutationCallbacks,
  ) => {
    reissueMutation.mutate(
      { secuencia },
      {
        onSuccess: callbacks?.onSuccess,
      },
    );
  };

  const handleDelete = (
    secuencia: number,
    callbacks?: PurchaseOrderDeleteCallbacks,
  ) => {
    deleteMutation.mutate(secuencia, {
      onSuccess: callbacks?.onSuccess,
    });
  };

  return {
    handleCreate,
    handleUpdate,
    handleIssue,
    handleReissue,
    handleDelete,
    isCreating: createHeaderMutation.isPending,
    isUpdating: updateMutation.isPending,
    isIssuing: issueMutation.isPending,
    isReissuing: reissueMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isMutating:
      createHeaderMutation.isPending ||
      updateMutation.isPending ||
      issueMutation.isPending ||
      reissueMutation.isPending,
  };
}
