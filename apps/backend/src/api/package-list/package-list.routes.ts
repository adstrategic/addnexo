import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import * as controller from "./package-list.controller.js";
import { registrarPackageListSchema } from "./package-list.validator.js";

const router: Router = Router();

// Package lists reuse the `purchaseOrder` resource rather than getting one of
// their own: a reception form has to read its purchase order anyway, so a
// separate packageList:read would be permission theater. `update` gates the
// reception POST, which is what lets warehouse_manager receive goods.

// GET /api/v1/package-lists/by-purchase-order/:secuencia - Receptions of a PO
// Registered before /:secuencia so the param route does not swallow it.
router.get(
  "/by-purchase-order/:secuencia",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.listPackageListsByPurchaseOrderHandler,
);

// GET /api/v1/package-lists/:secuencia - Detail
router.get(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.getPackageListBySecuenciaHandler,
);

// POST /api/v1/package-lists/purchase-order/:secuencia
// Registers the reception — this is what creates the costed kardex entries.
router.post(
  "/purchase-order/:secuencia",
  requirePermission({ purchaseOrder: ["update"] }),
  validateRequest(registrarPackageListSchema),
  controller.registerPackageListHandler,
);

export default router;
