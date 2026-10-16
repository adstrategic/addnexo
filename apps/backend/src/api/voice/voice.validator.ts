import { z } from "zod";

// Multipart form fields arrive as strings, so ids are coerced.
export const voicePurchaseOrderAudioBodySchema = z.object({
  proveedorId: z.coerce
    .number({ error: "Supplier is required" })
    .int()
    .positive("Supplier is required"),
});

export const voicePurchaseOrderTranscriptBodySchema =
  voicePurchaseOrderAudioBodySchema.extend({
    transcript: z
      .string()
      .trim()
      .min(8, "Transcript is too short")
      .max(16_000, "Transcript is too long"),
  });

export type VoicePurchaseOrderAudioBody = z.infer<
  typeof voicePurchaseOrderAudioBodySchema
>;
export type VoicePurchaseOrderTranscriptBody = z.infer<
  typeof voicePurchaseOrderTranscriptBodySchema
>;

export const voiceDispatchOrderAudioBodySchema = z.object({
  clienteId: z.coerce
    .number({ error: "Customer is required" })
    .int()
    .positive("Customer is required"),
});

export const voiceDispatchOrderTranscriptBodySchema =
  voiceDispatchOrderAudioBodySchema.extend({
    transcript: z
      .string()
      .trim()
      .min(8, "Transcript is too short")
      .max(16_000, "Transcript is too long"),
  });

export type VoiceDispatchOrderAudioBody = z.infer<
  typeof voiceDispatchOrderAudioBodySchema
>;
export type VoiceDispatchOrderTranscriptBody = z.infer<
  typeof voiceDispatchOrderTranscriptBodySchema
>;
