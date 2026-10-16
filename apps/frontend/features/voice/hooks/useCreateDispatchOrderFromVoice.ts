import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { dispatchOrderKeys } from "@/features/dispatch-orders/hooks/useDispatchOrders";
import { voiceService } from "../service/voice.service";
import { showVoiceCreatedToasts, showVoiceErrorToast } from "../lib/voice-toasts";

/**
 * Audio → DRAFT dispatch order. Items without a lot were allocated oldest lot
 * first; items with a lot used that lot. On success it opens the order for
 * editing and reports any spoken items that could not be added.
 */
export function useCreateDispatchOrderFromVoice(options: {
  onCreated: () => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: voiceService.createDispatchOrderFromAudio,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: dispatchOrderKeys.lists(),
      });
      options.onCreated();
      showVoiceCreatedToasts({
        documentLabel: "Dispatch order",
        documentNumber: result.dispatchOrder.DOGNro,
        addedCount: result.addedItems.length,
        failedReasons: result.failedItems.map((f) => f.reason),
      });
      router.push(
        `/dispatch-orders/${result.dispatchOrder.DOGOrgSecuencia}/edit`,
      );
    },
    onError: showVoiceErrorToast,
  });
}
