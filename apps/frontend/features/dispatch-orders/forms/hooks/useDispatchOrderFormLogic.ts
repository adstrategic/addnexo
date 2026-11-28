import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useDispatchOrderForm } from "./useDispatchOrderForm";
import { useDispatchOrderItemsForm } from "./useDispatchOrderItemsForm";
import { useFormScroll } from "@/hooks/useFormScroll";
import { handleMutationError } from "@/lib/errors/handle-error";
import type { DispatchOrderResponse } from "../../schemas/dispatch-order-response.schema";
import type {
  CreateDispatchOrderHeaderData,
  UpdateDispatchOrderData,
} from "../../schemas/dispatch-order-schema";
import { useDispatchOrderActions } from "../../hooks/useDispatchOrderActions";

interface UseDispatchOrderFormLogicProps {
  initialData?: DispatchOrderResponse;
  mode: "create" | "edit" | "emit";
}

export function useDispatchOrderFormLogic({
  initialData,
  mode,
}: UseDispatchOrderFormLogicProps) {
  const router = useRouter();

  const { form, processFormData, isDirty } = useDispatchOrderForm({
    initialData,
    mode,
  });

  const actions = useDispatchOrderActions(form.setError);

  const {
    form: itemsForm,
    fields,
    appendDraftRow,
    remove,
  } = useDispatchOrderItemsForm({ dispatchOrder: initialData });

  const { scrollToField } = useFormScroll();

  // Emit asks for the client recipients first: the validated header data waits here.
  const [pendingEmitData, setPendingEmitData] =
    useState<UpdateDispatchOrderData | null>(null);

  const confirmEmit = async (emails: string[]) => {
    if (!initialData || !pendingEmitData) return;
    try {
      await actions.handleEmit(
        initialData.DOGOrgSecuencia,
        pendingEmitData,
        emails,
        {
          onSuccess: (order) => {
            router.push(`/dispatch-orders/${order.DOGOrgSecuencia}`);
          },
        },
      );
      setPendingEmitData(null);
    } catch {
      // The mutation already reported the error (and set field errors): close the
      // dialog so they are visible on the form.
      setPendingEmitData(null);
    }
  };

  const handleSubmit = form.handleSubmit(
    (data) => {
      const apiData = processFormData(data);

      if (mode === "create") {
        actions.handleCreate(apiData as CreateDispatchOrderHeaderData, {
          onSuccess: (order) => {
            router.push(`/dispatch-orders/${order.DOGOrgSecuencia}/edit`);
          },
        });
        return;
      }

      if (!initialData) {
        handleMutationError(new Error("No dispatch order data loaded"));
        return;
      }

      const secuencia = initialData.DOGOrgSecuencia;

      if (mode === "edit") {
        // Items save as you edit; only header changes need this button.
        if (Object.keys(apiData).length === 0) {
          toast.info("No changes to save");
          router.push(`/dispatch-orders/${String(secuencia)}`);
          return;
        }
        actions.handleUpdate(secuencia, apiData as UpdateDispatchOrderData, {
          onSuccess: (order) => {
            router.push(`/dispatch-orders/${order.DOGOrgSecuencia}`);
          },
        });
        return;
      }

      if (mode === "emit") {
        setPendingEmitData(apiData as UpdateDispatchOrderData);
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
    emitDialog: {
      close: () => setPendingEmitData(null),
      confirm: confirmEmit,
      open: pendingEmitData !== null,
    },
  };
}
