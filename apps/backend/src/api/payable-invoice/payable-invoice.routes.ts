import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { requirePermission } from "../../middleware/auth.middleware.js";
import * as controller from "./payable-invoice.controller.js";
import {
  registrarNotaCreditoPayableSchema,
  registrarNotaDebitoPayableSchema,
  registrarPagoPayableSchema,
  registrarPayableInvoiceFromPackageListsSchema,
  registrarPayableInvoiceSchema,
} from "./payable-invoice.validator.js";

const router: Router = Router();

// GET /api/v1/payable-invoices - List, paginated and sortable
router.get(
  "/",
  requirePermission({ payableInvoice: ["read"] }),
  controller.listPayableInvoicesHandler,
);

// ORDERING MATTERS: these two literal paths must be registered BEFORE
// /:secuencia, or Express matches secuencia = "eligible-purchase-orders",
// Number() yields NaN, and Prisma throws something opaque instead of a 404.

// GET /api/v1/payable-invoices/eligible-purchase-orders
router.get(
  "/eligible-purchase-orders",
  requirePermission({ payableInvoice: ["read"] }),
  controller.listEligiblePurchaseOrdersHandler,
);

// GET /api/v1/payable-invoices/by-purchase-order/:secuencia
router.get(
  "/by-purchase-order/:secuencia",
  requirePermission({ payableInvoice: ["read"] }),
  controller.getPayableInvoicesByPurchaseOrderHandler,
);

// GET /api/v1/payable-invoices/:secuencia - Detail
router.get(
  "/:secuencia",
  requirePermission({ payableInvoice: ["read"] }),
  controller.getPayableInvoiceBySecuenciaHandler,
);

// GET /api/v1/payable-invoices/:secuencia/movements - CXP ledger
router.get(
  "/:secuencia/movements",
  requirePermission({ payableInvoice: ["read"] }),
  controller.listPayableInvoiceMovementsHandler,
);

// POST /api/v1/payable-invoices - Register from package lists (MAIN)
router.post(
  "/",
  requirePermission({ payableInvoice: ["create"] }),
  validateRequest(registrarPayableInvoiceFromPackageListsSchema),
  controller.registerPayableInvoiceFromPackageListsHandler,
);

// POST /api/v1/payable-invoices/purchase-order/:secuencia - Register from a SECONDARY PO
router.post(
  "/purchase-order/:secuencia",
  requirePermission({ payableInvoice: ["create"] }),
  validateRequest(registrarPayableInvoiceSchema),
  controller.registerPayableInvoiceFromPurchaseOrderHandler,
);

// POST /api/v1/payable-invoices/:secuencia/payments
router.post(
  "/:secuencia/payments",
  requirePermission({ payableInvoice: ["create"] }),
  validateRequest(registrarPagoPayableSchema),
  controller.registerPayablePaymentHandler,
);

// POST /api/v1/payable-invoices/:secuencia/credit-notes
router.post(
  "/:secuencia/credit-notes",
  requirePermission({ payableInvoice: ["create"] }),
  validateRequest(registrarNotaCreditoPayableSchema),
  controller.registerPayableCreditNoteHandler,
);

// POST /api/v1/payable-invoices/:secuencia/debit-notes
router.post(
  "/:secuencia/debit-notes",
  requirePermission({ payableInvoice: ["create"] }),
  validateRequest(registrarNotaDebitoPayableSchema),
  controller.registerPayableDebitNoteHandler,
);

// PATCH /api/v1/payable-invoices/:secuencia/void - SECONDARY invoices only
router.patch(
  "/:secuencia/void",
  requirePermission({ payableInvoice: ["void"] }),
  controller.voidPayableInvoiceHandler,
);

export default router;
