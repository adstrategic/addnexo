import { Router } from "express";

import { validateRequest } from "../../core/validateRequest.js";
import { uploadLogo } from "../../middleware/logo-upload.middleware.js";
import * as controller from "./organization-settings.controller.js";
import { updateOrganizationSettingsSchema } from "./organization-settings.validator.js";

// Mounted admin-only in protected.routes.ts.
const router: Router = Router();

router.get("/", controller.getOrganizationSettingsHandler);

router.patch(
  "/",
  validateRequest(updateOrganizationSettingsSchema),
  controller.updateOrganizationSettingsHandler,
);

router.put("/logo", uploadLogo, controller.uploadOrganizationLogoHandler);

router.delete("/logo", controller.deleteOrganizationLogoHandler);

export default router;
