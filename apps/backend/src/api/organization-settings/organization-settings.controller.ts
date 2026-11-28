import type { Request, Response } from "express";

import type { UpdateOrganizationSettingsBody } from "./organization-settings.validator.js";

import { getContext } from "../../middleware/context.middleware.js";
import * as service from "./organization-settings.service.js";

export const getOrganizationSettingsHandler = async (
  req: Request,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  res.status(200).json(await service.getOrganizationSettings(organizationId));
};

export const updateOrganizationSettingsHandler = async (
  req: Request<Record<string, string>, unknown, UpdateOrganizationSettingsBody>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);
  res
    .status(200)
    .json(
      await service.updateOrganizationSettings(
        organizationId,
        req.body,
        userEmail,
      ),
    );
};

export const uploadOrganizationLogoHandler = async (
  req: Request,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);
  res
    .status(200)
    .json(
      await service.uploadOrganizationLogo(organizationId, req.file, userEmail),
    );
};

export const deleteOrganizationLogoHandler = async (
  req: Request,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);
  res
    .status(200)
    .json(await service.deleteOrganizationLogo(organizationId, userEmail));
};
