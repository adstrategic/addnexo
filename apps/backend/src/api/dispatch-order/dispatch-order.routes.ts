import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import {
  optionalRecipientsBodySchema,
  resendDocumentBodySchema,
} from "../../lib/resend-document.validator.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import { uploadMultiple } from "../../middleware/upload.middleware.js";
import { requireInventoryWritablePeriod } from "../period/inventory-period.guard.js";
import * as controller from "./dispatch-order.controller.js";
import {
  actualizarCantidadDevueltaSchema,
  actualizarDispatchOrderItemSchema,
  actualizarDispatchOrderSchema,
  agregarDispatchOrderItemSchema,
  anularDispatchOrderSchema,
  crearDevolucionesSchema,
  crearDispatchOrderHeaderSchema,
  emitirDispatchOrderSchema,
} from "./dispatch-order.validator.js";

const router: Router = Router();

// Mount-level requireRole(["admin", "warehouse_manager"]) is applied in protected.routes.ts.
// Per-verb requirePermission below enforces the action-level split: warehouse_manager has
// create/read/update/dispatch; emit, delete and void (anular) are admin-only.
//
// Every write that changes a dispatch order or the inventory behind it also
// requires the active period to be the current, open period
// (requireInventoryWritablePeriod). Other periods are read-only here.

router.get(
  "/",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.listDispatchOrdersHandler,
);

router.get(
  "/:secuencia",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.getDispatchOrderBySecuenciaHandler,
);

router.put(
  "/:id",
  requirePermission({ dispatchOrder: ["update"] }),
  requireInventoryWritablePeriod,
  validateRequest(actualizarDispatchOrderSchema),
  controller.updateDispatchOrderHandler,
);

router.patch(
  "/:id/emit",
  requirePermission({ dispatchOrder: ["emit"] }),
  requireInventoryWritablePeriod,
  validateRequest(emitirDispatchOrderSchema),
  controller.emitDispatchOrderHandler,
);

router.post(
  "/:secuencia/dispatch",
  requirePermission({ dispatchOrder: ["dispatch"] }),
  requireInventoryWritablePeriod,
  uploadMultiple,
  controller.dispatchOrderHandler,
);

// Re-emit: optional { emails } chooses the client recipients.
router.post(
  "/:secuencia/regenerate-emitted-pdf",
  requirePermission({ dispatchOrder: ["create"] }),
  // Re-emit re-syncs reservations on the active period's lot rows.
  requireInventoryWritablePeriod,
  validateRequest(optionalRecipientsBodySchema),
  controller.regenerateEmittedDispatchOrderPdfHandler,
);

// Signed document of an order dispatched without it (no state change, no stock).
router.post(
  "/:secuencia/signed-document",
  requirePermission({ dispatchOrder: ["dispatch"] }),
  uploadMultiple,
  controller.uploadSignedDocumentHandler,
);

// Send the dispatch order by email to chosen recipients.
router.post(
  "/:secuencia/resend",
  requirePermission({ dispatchOrder: ["read"] }),
  validateRequest(resendDocumentBodySchema),
  controller.resendDispatchOrderHandler,
);

router.get(
  "/:secuencia/documents",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.listDispatchOrderDocumentsHandler,
);

router.get(
  "/documents/:documentId/download",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.getDocumentDownloadUrlHandler,
);

router.delete(
  "/documents/:documentId",
  requirePermission({ dispatchOrder: ["delete"] }),
  controller.deleteDocumentHandler,
);

router.delete(
  "/:id",
  requirePermission({ dispatchOrder: ["delete"] }),
  requireInventoryWritablePeriod,
  controller.deleteDispatchOrderHandler,
);

router.post(
  "/headers",
  requirePermission({ dispatchOrder: ["create"] }),
  requireInventoryWritablePeriod,
  validateRequest(crearDispatchOrderHeaderSchema),
  controller.createDispatchOrderHeaderHandler,
);

router.post(
  "/:id/items",
  requirePermission({ dispatchOrder: ["create"] }),
  requireInventoryWritablePeriod,
  validateRequest(agregarDispatchOrderItemSchema),
  controller.addDispatchOrderItemHandler,
);

router.put(
  "/:id/items/:itemId",
  requirePermission({ dispatchOrder: ["update"] }),
  requireInventoryWritablePeriod,
  validateRequest(actualizarDispatchOrderItemSchema),
  controller.updateDispatchOrderItemHandler,
);

router.delete(
  "/:id/items/:itemId",
  requirePermission({ dispatchOrder: ["delete"] }),
  requireInventoryWritablePeriod,
  controller.deleteDispatchOrderItemHandler,
);

router.patch(
  "/:secuencia/items/:itemId/cantidad-devuelta",
  requirePermission({ dispatchOrder: ["update"] }),
  requireInventoryWritablePeriod,
  validateRequest(actualizarCantidadDevueltaSchema),
  controller.updateCantidadDevueltaHandler,
);

router.get(
  "/:secuencia/movimientos-salida",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.obtenerMovimientosSalidaHandler,
);

router.get(
  "/:secuencia/pdf",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.generatePDFHandler,
);

router.get(
  "/:secuencia/devoluciones/items-disponibles",
  requirePermission({ dispatchOrder: ["read"] }),
  controller.obtenerItemsDisponiblesDevolucionHandler,
);

router.post(
  "/:secuencia/devoluciones",
  requirePermission({ dispatchOrder: ["create"] }),
  requireInventoryWritablePeriod,
  validateRequest(crearDevolucionesSchema),
  controller.crearDevolucionesHandler,
);

router.patch(
  "/:secuencia/anular",
  requirePermission({ dispatchOrder: ["void"] }),
  requireInventoryWritablePeriod,
  validateRequest(anularDispatchOrderSchema),
  controller.anularDispatchOrderHandler,
);

export default router;
