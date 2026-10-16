import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { uploadAudio } from "../../middleware/audio-upload.middleware.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import { requireInventoryWritablePeriod } from "../period/inventory-period.guard.js";
import * as controller from "./voice.controller.js";
import {
  voiceDispatchOrderAudioBodySchema,
  voiceDispatchOrderTranscriptBodySchema,
  voicePurchaseOrderAudioBodySchema,
  voicePurchaseOrderTranscriptBodySchema,
} from "./voice.validator.js";

// Global create-by-voice API. Each feature gets its own sub-path and is gated
// by the same permission as its form-based create.
const router: Router = Router();

// POST /api/v1/voice/purchase-orders - Audio → DRAFT MAIN purchase order
router.post(
  "/purchase-orders",
  requirePermission({ purchaseOrder: ["create"] }),
  uploadAudio,
  validateRequest(voicePurchaseOrderAudioBodySchema),
  controller.createPurchaseOrderFromAudioHandler,
);

// POST /api/v1/voice/purchase-orders/transcript - Text → DRAFT MAIN purchase order
router.post(
  "/purchase-orders/transcript",
  requirePermission({ purchaseOrder: ["create"] }),
  validateRequest(voicePurchaseOrderTranscriptBodySchema),
  controller.createPurchaseOrderFromTranscriptHandler,
);

// POST /api/v1/voice/dispatch-orders - Audio → DRAFT dispatch order
router.post(
  "/dispatch-orders",
  requirePermission({ dispatchOrder: ["create"] }),
  // Dispatch moves inventory: only in the current, open period. Checked
  // before any upload is transcribed.
  requireInventoryWritablePeriod,
  uploadAudio,
  validateRequest(voiceDispatchOrderAudioBodySchema),
  controller.createDispatchOrderFromAudioHandler,
);

// POST /api/v1/voice/dispatch-orders/transcript - Text → DRAFT dispatch order
router.post(
  "/dispatch-orders/transcript",
  requirePermission({ dispatchOrder: ["create"] }),
  // Dispatch moves inventory: only in the current, open period. Checked
  // before any upload is transcribed.
  requireInventoryWritablePeriod,
  validateRequest(voiceDispatchOrderTranscriptBodySchema),
  controller.createDispatchOrderFromTranscriptHandler,
);

export default router;
