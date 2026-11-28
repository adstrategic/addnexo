import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import {
  optionalRecipientsBodySchema,
  resendDocumentBodySchema,
} from "../../lib/resend-document.validator.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import * as controller from "./purchase-order.controller.js";
import {
  actualizarPurchaseOrderItemSchema,
  actualizarPurchaseOrderSchema,
  agregarPurchaseOrderItemSchema,
  crearPurchaseOrderHeaderSchema,
  issuePurchaseOrderSchema,
} from "./purchase-order.validator.js";

const router: Router = Router();

// Mount-level requireRole(["admin", "warehouse_manager"]) is applied in
// protected.routes.ts. warehouse_manager holds read/update so it can look up an
// order and receive against it; issue/create/delete are admin-only.

// GET /api/v1/purchase-orders - List, paginated
router.get(
  "/",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.listPurchaseOrdersHandler,
);

// GET /api/v1/purchase-orders/next-number - Next POGNro
// Registered before /:secuencia so the param route does not swallow it.
router.get(
  "/next-number",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.getNextNumberHandler,
);

// GET /api/v1/purchase-orders/main-orders - MAIN orders for the parent selector
router.get(
  "/main-orders",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.listMainPurchaseOrdersHandler,
);

// GET /api/v1/purchase-orders/:secuencia - Full detail
router.get(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.getPurchaseOrderBySecuenciaHandler,
);

// GET /api/v1/purchase-orders/:secuencia/pdf - Generate PDF
router.get(
  "/:secuencia/pdf",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.generatePDFHandler,
);

// POST /api/v1/purchase-orders/headers - Create DRAFT header
router.post(
  "/headers",
  requirePermission({ purchaseOrder: ["create"] }),
  validateRequest(crearPurchaseOrderHeaderSchema),
  controller.createPurchaseOrderHeaderHandler,
);

// PUT /api/v1/purchase-orders/:secuencia - Update header (DRAFT only)
router.put(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["update"] }),
  validateRequest(actualizarPurchaseOrderSchema),
  controller.updatePurchaseOrderHandler,
);

// DELETE /api/v1/purchase-orders/:secuencia - Delete (DRAFT only)
router.delete(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["delete"] }),
  controller.deletePurchaseOrderHandler,
);

// PATCH /api/v1/purchase-orders/:secuencia/issue - DRAFT -> ISSUED + outbox event
router.patch(
  "/:secuencia/issue",
  requirePermission({ purchaseOrder: ["issue"] }),
  validateRequest(issuePurchaseOrderSchema),
  controller.issuePurchaseOrderHandler,
);

// PATCH /api/v1/purchase-orders/:secuencia/reissue - Re-emit PDF + email
router.patch(
  "/:secuencia/reissue",
  requirePermission({ purchaseOrder: ["issue"] }),
  validateRequest(optionalRecipientsBodySchema),
  controller.reissuePurchaseOrderHandler,
);

// POST /api/v1/purchase-orders/:secuencia/resend - Send the PDF to chosen recipients
router.post(
  "/:secuencia/resend",
  requirePermission({ purchaseOrder: ["read"] }),
  validateRequest(resendDocumentBodySchema),
  controller.resendPurchaseOrderHandler,
);

// POST /api/v1/purchase-orders/:secuencia/items - Add item
router.post(
  "/:secuencia/items",
  requirePermission({ purchaseOrder: ["create"] }),
  validateRequest(agregarPurchaseOrderItemSchema),
  controller.addPurchaseOrderItemHandler,
);

// PUT /api/v1/purchase-orders/:secuencia/items/:itemId - Update item
router.put(
  "/:secuencia/items/:itemId",
  requirePermission({ purchaseOrder: ["update"] }),
  validateRequest(actualizarPurchaseOrderItemSchema),
  controller.updatePurchaseOrderItemHandler,
);

// DELETE /api/v1/purchase-orders/:secuencia/items/:itemId - Delete item
router.delete(
  "/:secuencia/items/:itemId",
  requirePermission({ purchaseOrder: ["delete"] }),
  controller.deletePurchaseOrderItemHandler,
);

export default router;
