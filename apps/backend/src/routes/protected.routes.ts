import { Router } from "express";

import almacenesRoutes from "../api/almacenes/almacenes.routes.js";
// Conversational analyst paused (work in progress): uncomment with its route below.
// import analystRoutes from "../api/analyst/analyst.routes.js";
import balanceInvoicesRoutes from "../api/balance-invoices/balance-invoices.routes.js";
import banksRoutes from "../api/banks/banks.routes.js";
import catalogoGastosRoutes from "../api/catalogo-gastos/catalogo-gastos.routes.js";
import catalogoRoutes from "../api/catalogo/catalogo.routes.js";
import clientsRoutes from "../api/clientes/clientes.routes.js";
import dashboardRoutes from "../api/dashboard/dashboard.routes.js";
import dispatchOrderRoutes from "../api/dispatch-order/dispatch-order.routes.js";
import documentsRoutes from "../api/documents/documents.routes.js";
import geographyRoutes from "../api/geography/geography.routes.js";
import gruposRoutes from "../api/grupos/grupos.routes.js";
import invoicesRoutes from "../api/invoices/invoices.routes.js";
import kardexRoutes from "../api/kardex/kardex.routes.js";
import liquidationRoutes from "../api/liquidation/liquidation.routes.js";
import movCxcRoutes from "../api/mov-cxc/mov-cxc.routes.js";
import movkarRoutes from "../api/movkar/movkar.routes.js";
import organizationSettingsRoutes from "../api/organization-settings/organization-settings.routes.js";
import packageListRoutes from "../api/package-list/package-list.routes.js";
import payableInvoiceRoutes from "../api/payable-invoice/payable-invoice.routes.js";
import periodRoutes from "../api/period/period.routes.js";
import suppliersRoutes from "../api/proveedores/proveedores.routes.js";
import purchaseOrderRoutes from "../api/purchase-order/purchase-order.routes.js";
import reminderConfigRoutes from "../api/reminder-config/reminder-config.routes.js";
import movementTypesRoutes from "../api/tmovkar/tmovkar.routes.js";
import unidadesRoutes from "../api/unidades/unidades.routes.js";
import vendorsRoutes from "../api/vendedores/vendedores.routes.js";
import voiceRoutes from "../api/voice/voice.routes.js";
import {
  requireActiveOrganization,
  requireRole,
  requireSession,
} from "../middleware/auth.middleware.js";
import { contextMiddleware } from "../middleware/context.middleware.js";

export const apiRouter: Router = Router();

// Layer 1: All /api/v1 routes require an authenticated session
apiRouter.use(requireSession());

// Layer 2: All tenant-scoped routes require an active organization
apiRouter.use(requireActiveOrganization());

// Layer 3: Resolve active period per request
apiRouter.use(contextMiddleware);

// Feature routes with role-based access (requireRole is the common rule):
// - Admin-only features use requireRole(["admin"]).
// - warehouse_manager is limited to /dispatch-orders (its actions are gated per-verb
//   with requirePermission inside the router) plus /period (read) for the closing guard.
apiRouter.use("/measurement-types", requireRole(["admin"]), unidadesRoutes);
apiRouter.use("/warehouses", requireRole(["admin"]), almacenesRoutes);
apiRouter.use("/inventory-groups", requireRole(["admin"]), gruposRoutes);
apiRouter.use("/catalog", requireRole(["admin"]), catalogoRoutes);
apiRouter.use("/suppliers", requireRole(["admin"]), suppliersRoutes);
apiRouter.use("/clients", requireRole(["admin"]), clientsRoutes);
apiRouter.use("/vendors", requireRole(["admin"]), vendorsRoutes);
apiRouter.use("/geography", requireRole(["admin"]), geographyRoutes);
apiRouter.use("/movement-types", requireRole(["admin"]), movementTypesRoutes);
apiRouter.use("/movements", requireRole(["admin"]), movkarRoutes);
apiRouter.use("/dashboard", requireRole(["admin"]), dashboardRoutes);
// Conversational analyst paused (work in progress). To resume it, also uncomment
// AnalystButton in the frontend's layout-wrapper.tsx and `analyst` in compose.dev.yml.
// apiRouter.use("/analyst", requireRole(["admin"]), analystRoutes);
apiRouter.use(
  "/period",
  requireRole(["admin", "warehouse_manager"]),
  periodRoutes,
);
apiRouter.use(
  "/dispatch-orders",
  requireRole(["admin", "warehouse_manager"]),
  dispatchOrderRoutes,
);
apiRouter.use("/reminder-config", requireRole(["admin"]), reminderConfigRoutes);
apiRouter.use(
  "/organization-settings",
  requireRole(["admin"]),
  organizationSettingsRoutes,
);
apiRouter.use("/invoices", requireRole(["admin"]), invoicesRoutes);
apiRouter.use(
  "/balance-invoices",
  requireRole(["admin"]),
  balanceInvoicesRoutes,
);
apiRouter.use("/documents", requireRole(["admin"]), documentsRoutes);
apiRouter.use("/banks", requireRole(["admin"]), banksRoutes);
apiRouter.use("/mov-cxc", requireRole(["admin"]), movCxcRoutes);
apiRouter.use("/kardex", requireRole(["admin"]), kardexRoutes);

// Purchasing chain. warehouse_manager reaches purchase orders and package lists
// because registering a reception is warehouse-floor work; the action-level
// split is enforced per-verb with requirePermission inside each router.
// Payable invoices are admin-only — they create the accounts-payable balance.
apiRouter.use("/expense-catalog", requireRole(["admin"]), catalogoGastosRoutes);
apiRouter.use(
  "/purchase-orders",
  requireRole(["admin", "warehouse_manager"]),
  purchaseOrderRoutes,
);
apiRouter.use(
  "/package-lists",
  requireRole(["admin", "warehouse_manager"]),
  packageListRoutes,
);
apiRouter.use(
  "/payable-invoices",
  requireRole(["admin"]),
  payableInvoiceRoutes,
);

// A liquidation is a derived P&L view over a MAIN purchase order. It exposes
// supplier cost and margin, so it is admin-only even though its per-verb gate
// reuses the purchaseOrder permission.
apiRouter.use("/liquidations", requireRole(["admin"]), liquidationRoutes);

// Create by voice (global mic in the app header). Same roles as the features it
// creates; each sub-route re-checks that feature's create permission, so a
// warehouse_manager only reaches what its role may create.
apiRouter.use(
  "/voice",
  requireRole(["admin", "warehouse_manager"]),
  voiceRoutes,
);

apiRouter.get("/", (req, res) => {
  res.json({ message: "API v1 is running" });
});
