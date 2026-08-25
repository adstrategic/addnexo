import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import * as controller from "./catalogo-gastos.controller.js";
import {
  actualizarCatalogoGastoSchema,
  crearCatalogoGastoSchema,
} from "./catalogo-gastos.validator.js";

const router: Router = Router();

// Expense categories exist only to classify SECONDARY purchase-order lines
// (freight, customs, inspection), so they ride on the `purchaseOrder` resource
// rather than getting a resource of their own.

// GET /api/v1/expense-catalog - List expense categories
router.get(
  "/",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.listCatalogoGastosHandler,
);

// GET /api/v1/expense-catalog/:secuencia - Get one by sequence
router.get(
  "/:secuencia",
  requirePermission({ purchaseOrder: ["read"] }),
  controller.getCatalogoGastoHandler,
);

// POST /api/v1/expense-catalog - Create
router.post(
  "/",
  requirePermission({ purchaseOrder: ["create"] }),
  validateRequest(crearCatalogoGastoSchema),
  controller.createCatalogoGastoHandler,
);

// PATCH /api/v1/expense-catalog/:id - Update
router.patch(
  "/:id",
  requirePermission({ purchaseOrder: ["update"] }),
  validateRequest(actualizarCatalogoGastoSchema),
  controller.updateCatalogoGastoHandler,
);

// DELETE /api/v1/expense-catalog/:id - Delete
router.delete(
  "/:id",
  requirePermission({ purchaseOrder: ["delete"] }),
  controller.deleteCatalogoGastoHandler,
);

export default router;
