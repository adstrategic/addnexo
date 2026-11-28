import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { usePurchaseOrderForm } from "./usePurchaseOrderForm";
import { usePurchaseOrderItemsForm } from "./usePurchaseOrderItemsForm";
import { useFormScroll } from "@/hooks/useFormScroll";
import { handleMutationError } from "@/lib/errors/handle-error";
import type { PurchaseOrderResponse } from "../../schemas/purchase-order-response.schema";
import type {
  CreatePurchaseOrderHeaderData,
  UpdatePurchaseOrderData,
} from "../../schemas/purchase-order-schema";
import { usePurchaseOrderActions } from "../../hooks/usePurchaseOrderActions";

interface UsePurchaseOrderFormLogicProps {
  initialData?: PurchaseOrderResponse;
  mode: "create" | "edit" | "issue";
}

export function usePurchaseOrderFormLogic({
  initialData,
  mode,
}: UsePurchaseOrderFormLogicProps) {
  const router = useRouter();

  const { form, processFormData, isDirty } = usePurchaseOrderForm({
    initialData,
    mode,
  });

  const actions = usePurchaseOrderActions(form.setError);

  const {
    form: itemsForm,
    fields,
    appendDraftRow,
    remove,
  } = usePurchaseOrderItemsForm({ purchaseOrder: initialData });

  const { scrollToField } = useFormScroll();

  // Issue asks for the supplier recipients first: the validated data waits here.
  const [pendingIssueData, setPendingIssueData] =
    useState<null | UpdatePurchaseOrderData>(null);

  const confirmIssue = async (emails: string[]) => {
    if (!initialData || !pendingIssueData) return;
    try {
      await actions.handleIssue(
        initialData.POGOrgSecuencia,
        pendingIssueData,
        emails,
        {
          onSuccess: (order) => {
            toast.success(
              `Purchase order issued and sent to ${emails.join(", ")}`,
            );
            router.push(`/purchase-orders/${order.POGOrgSecuencia}`);
          },
        },
      );
    } catch {
      // The mutation reported the error (and set field errors) on the form.
    } finally {
      setPendingIssueData(null);
    }
  };

  const handleSubmit = form.handleSubmit(
    (data) => {
      const apiData = processFormData(data);

      if (mode === "create") {
        actions.handleCreate(apiData as CreatePurchaseOrderHeaderData, {
          onSuccess: (order) => {
            router.push(`/purchase-orders/${order.POGOrgSecuencia}/edit`);
          },
        });
        return;
      }

      if (!initialData) {
        handleMutationError(new Error("No purchase order data loaded"));
        return;
      }

      const secuencia = initialData.POGOrgSecuencia;

      if (mode === "edit") {
        actions.handleUpdate(secuencia, apiData as UpdatePurchaseOrderData, {
          onSuccess: (order) => {
            router.push(`/purchase-orders/${order.POGOrgSecuencia}`);
          },
        });
        return;
      }

      if (mode === "issue") {
        if ((initialData.purchaseOrderU?.length ?? 0) === 0) {
          toast.error("Add at least one item before issuing");
          return;
        }
        setPendingIssueData(apiData as UpdatePurchaseOrderData);
      }
    },
    (errors) => {
      const firstErrorField = Object.keys(errors)[0];
      if (firstErrorField) {
        scrollToField(firstErrorField);
      }
    },
  );

  return {
    form,
    itemsForm,
    fields,
    appendDraftRow,
    remove,
    handleSubmit,
    isDirty,
    rootError: form.formState.errors.root,
    isSubmitting: actions.isMutating,
    issueDialog: {
      close: () => setPendingIssueData(null),
      confirm: confirmIssue,
      open: pendingIssueData !== null,
    },
  };
}
