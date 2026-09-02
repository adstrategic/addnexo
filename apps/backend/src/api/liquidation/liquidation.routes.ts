import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import * as controller from "./liquidation.controller.js";
import { updateLiquidationNotesSchema } from "./liquidation.validator.js";

const router: Router = Router();

// Mount-level requireRole(["admin"]) is applied in protected.routes.ts.
// A liquidation is a read-only view over purchase-order data, so it reuses the
// purchase-order permissions instead of introducing a new resource.

// GET /api/v1/liquidations/:secuencia - Datos de la liquidación (JSON)
router.get(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.getLiquidationHandler,
);

// PATCH /api/v1/liquidations/:secuencia/notes - Notas de la liquidación
router.patch(
  "/:secuencia/notes",
  requirePermission({ purchaseOrder: ["update"] }),
  validateRequest(updateLiquidationNotesSchema),
  controller.updateNotesHandler,
);

// GET /api/v1/liquidations/:secuencia/pdf - Documento de liquidación
router.get(
  "/:secuencia/pdf",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.generatePDFHandler,
);

export default router;
