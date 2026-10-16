import type { Request, Response } from "express";

import type {
  VoiceDispatchOrderAudioBody,
  VoiceDispatchOrderTranscriptBody,
  VoicePurchaseOrderAudioBody,
  VoicePurchaseOrderTranscriptBody,
} from "./voice.validator.js";

import {
  EntityValidationError,
  ServiceUnavailableError,
} from "../../errors/EntityErrors.js";
import { isAnthropicConfigured } from "../../lib/ai/anthropic.js";
import { withProviderErrors } from "../../lib/ai/provider-errors.js";
import {
  buildTranscriptionHint,
  isTranscriptionConfigured,
  transcribeAudio,
} from "../../lib/ai/transcribe.js";
import { getContext } from "../../middleware/context.middleware.js";
import {
  createDispatchOrderFromVoice,
  loadVoiceDispatchContext,
} from "./dispatch-order/dispatch-order.voice.service.js";
import {
  createPurchaseOrderFromVoice,
  loadVoicePurchaseOrderContext,
} from "./purchase-order/purchase-order.voice.service.js";

const MIN_TRANSCRIPT_LENGTH = 8;

/**
 * Checks that an audio upload can be processed at all: file present and both
 * AI keys configured. Run before loading context or spending a transcription.
 */
function assertAudioRequestReady(req: Request): Express.Multer.File {
  if (!req.file) {
    throw new EntityValidationError("An audio recording is required.");
  }
  if (!isTranscriptionConfigured()) {
    throw new ServiceUnavailableError(
      "Create by voice requires OPENAI_API_KEY to be configured on the server.",
    );
  }
  if (!isAnthropicConfigured()) {
    throw new ServiceUnavailableError(
      "Create by voice requires ANTHROPIC_API_KEY to be configured on the server.",
    );
  }
  return req.file;
}

/**
 * Transcribes the recording, biasing spelling toward `vocabulary` (names the
 * speaker is likely to say), and rejects empty or near-empty results.
 */
async function transcribeOrThrow(
  file: Express.Multer.File,
  vocabulary: string[],
): Promise<string> {
  const transcript = (
    await withProviderErrors(
      "openai",
      "Could not transcribe the recording right now. Please try again in a moment.",
      () =>
        transcribeAudio(
          file.buffer,
          file.mimetype,
          buildTranscriptionHint(vocabulary),
        ),
    )
  ).trim();
  if (transcript.length < MIN_TRANSCRIPT_LENGTH) {
    throw new EntityValidationError(
      "Could not understand the recording, or it was too short.",
    );
  }
  return transcript;
}

// ===== Purchase orders =====

/**
 * POST /api/v1/voice/purchase-orders (multipart: audio, proveedorId)
 * Transcribes the recording, then creates a DRAFT purchase order from it.
 */
export const createPurchaseOrderFromAudioHandler = async (
  req: Request<Record<string, never>, unknown, VoicePurchaseOrderAudioBody>,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);
  const file = assertAudioRequestReady(req);

  const context = await loadVoicePurchaseOrderContext(
    organizationId,
    req.body.proveedorId,
  );
  const transcript = await transcribeOrThrow(file, [
    context.supplier.name,
    ...context.products.map((p) => p.name),
  ]);

  const result = await createPurchaseOrderFromVoice(
    {
      organizationId,
      period: { ano, mes },
      proveedorId: req.body.proveedorId,
      transcript,
      usuario: userEmail,
    },
    undefined,
    context,
  );
  res.status(201).json({ data: result });
};

/**
 * POST /api/v1/voice/purchase-orders/transcript (JSON: proveedorId, transcript)
 * Same flow without Whisper — for testing extraction from text.
 */
export const createPurchaseOrderFromTranscriptHandler = async (
  req: Request<Record<string, never>, unknown, VoicePurchaseOrderTranscriptBody>,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);

  const result = await createPurchaseOrderFromVoice({
    organizationId,
    period: { ano, mes },
    proveedorId: req.body.proveedorId,
    transcript: req.body.transcript,
    usuario: userEmail,
  });
  res.status(201).json({ data: result });
};

// ===== Dispatch orders =====

/**
 * POST /api/v1/voice/dispatch-orders (multipart: audio, clienteId)
 * Transcribes the recording, then creates a DRAFT dispatch order from it.
 */
export const createDispatchOrderFromAudioHandler = async (
  req: Request<Record<string, never>, unknown, VoiceDispatchOrderAudioBody>,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);
  const file = assertAudioRequestReady(req);

  const context = await loadVoiceDispatchContext(
    organizationId,
    req.body.clienteId,
    { ano, mes },
  );
  const transcript = await transcribeOrThrow(file, [
    context.client.name,
    ...context.vendors.map((v) => v.name),
    ...context.products.map((p) => p.name),
  ]);

  const result = await createDispatchOrderFromVoice(
    {
      clienteId: req.body.clienteId,
      organizationId,
      period: { ano, mes },
      transcript,
      usuario: userEmail,
    },
    undefined,
    context,
  );
  res.status(201).json({ data: result });
};

/**
 * POST /api/v1/voice/dispatch-orders/transcript (JSON: clienteId, transcript)
 * Same flow without Whisper — for testing extraction from text.
 */
export const createDispatchOrderFromTranscriptHandler = async (
  req: Request<Record<string, never>, unknown, VoiceDispatchOrderTranscriptBody>,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);

  const result = await createDispatchOrderFromVoice({
    clienteId: req.body.clienteId,
    organizationId,
    period: { ano, mes },
    transcript: req.body.transcript,
    usuario: userEmail,
  });
  res.status(201).json({ data: result });
};
