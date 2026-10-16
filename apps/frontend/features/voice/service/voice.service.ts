import { z } from "zod";
import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";

const BASE_URL = "/voice";

export const voicePurchaseOrderResultSchema = z.object({
  purchaseOrder: z.object({
    POGNro: z.number(),
    POGOrgSecuencia: z.number(),
  }),
  addedItems: z.array(
    z.object({
      spokenText: z.string(),
      productName: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
    }),
  ),
  failedItems: z.array(
    z.object({
      spokenText: z.string(),
      reason: z.string(),
    }),
  ),
});

export type VoicePurchaseOrderResult = z.infer<
  typeof voicePurchaseOrderResultSchema
>;

const failedItemSchema = z.object({
  spokenText: z.string(),
  reason: z.string(),
});

export const voiceDispatchOrderResultSchema = z.object({
  dispatchOrder: z.object({
    DOGNro: z.number(),
    DOGOrgSecuencia: z.number(),
  }),
  addedItems: z.array(
    z.object({
      spokenText: z.string(),
      productName: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
      mode: z.enum(["AUTOMATICO", "MANUAL"]),
      lots: z.array(
        z.object({
          lote: z.string(),
          nroDocumento: z.string(),
          cantidad: z.number(),
        }),
      ),
    }),
  ),
  failedItems: z.array(failedItemSchema),
});

export type VoiceDispatchOrderResult = z.infer<
  typeof voiceDispatchOrderResultSchema
>;

const purchaseOrderEnvelopeSchema = z.object({
  data: voicePurchaseOrderResultSchema,
});
const dispatchOrderEnvelopeSchema = z.object({
  data: voiceDispatchOrderResultSchema,
});

export interface VoiceAudioPayload {
  audio: Blob;
  mimeType: string;
}

/** The backend picks Whisper's decoder from this extension. */
function recordingFileName(mimeType: string): string {
  return `recording.${mimeType.includes("mp4") ? "mp4" : "webm"}`;
}

/** Posts a recording plus form fields to a voice endpoint. */
async function postRecording(
  path: string,
  audio: VoiceAudioPayload,
  fields: Record<string, string>,
): Promise<unknown> {
  const formData = new FormData();
  formData.append("audio", audio.audio, recordingFileName(audio.mimeType));
  for (const [key, value] of Object.entries(fields)) {
    formData.append(key, value);
  }
  // The client defaults to JSON; multipart lets the browser set the boundary.
  const { data } = await apiClient.post(`${BASE_URL}${path}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

async function createPurchaseOrderFromAudio(
  params: VoiceAudioPayload & { proveedorId: number },
): Promise<VoicePurchaseOrderResult> {
  try {
    const data = await postRecording("/purchase-orders", params, {
      proveedorId: String(params.proveedorId),
    });
    return purchaseOrderEnvelopeSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

async function createDispatchOrderFromAudio(
  params: VoiceAudioPayload & { clienteId: number },
): Promise<VoiceDispatchOrderResult> {
  try {
    const data = await postRecording("/dispatch-orders", params, {
      clienteId: String(params.clienteId),
    });
    return dispatchOrderEnvelopeSchema.parse(data).data;
  } catch (error) {
    handleApiError(error);
  }
}

export const voiceService = {
  createDispatchOrderFromAudio,
  createPurchaseOrderFromAudio,
};
