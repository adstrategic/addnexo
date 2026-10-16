import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { purchaseOrderKeys } from "@/features/purchase-orders/hooks/usePurchaseOrders";
import { voiceService } from "../service/voice.service";
import { showVoiceCreatedToasts, showVoiceErrorToast } from "../lib/voice-toasts";

/**
 * Audio → DRAFT purchase order. On success it opens the new order for editing
 * and reports any spoken items that could not be added.
 */
export function useCreatePurchaseOrderFromVoice(options: {
  onCreated: () => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: voiceService.createPurchaseOrderFromAudio,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.lists(),
      });
      options.onCreated();
      showVoiceCreatedToasts({
        documentLabel: "Purchase order",
        documentNumber: result.purchaseOrder.POGNro,
        addedCount: result.addedItems.length,
        failedReasons: result.failedItems.map((f) => f.reason),
      });
      router.push(
        `/purchase-orders/${result.purchaseOrder.POGOrgSecuencia}/edit`,
      );
    },
    onError: showVoiceErrorToast,
  });
}
