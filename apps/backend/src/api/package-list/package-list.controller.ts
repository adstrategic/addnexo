import type { Request, Response } from "express";

import type { RegisterPackageListDto } from "./package-list.validator.js";

import { getContext } from "../../middleware/context.middleware.js";
import * as service from "./package-list.service.js";

export const listPackageListsByPurchaseOrderHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const packageLists = await service.listPackageListsByPurchaseOrder(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: packageLists });
};

export const getPackageListBySecuenciaHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const packageList = await service.getPackageListBySecuencia(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: packageList });
};

/**
 * Registers a reception. This is the endpoint that writes to the kardex: each
 * line enters stock at the purchase order's negotiated unit price, in the
 * user's ACTIVE period.
 */
export const registerPackageListHandler = async (
  req: Request<{ secuencia: string }, unknown, RegisterPackageListDto>,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);

  const packageList = await service.registerPackageList(
    Number(req.params.secuencia),
    req.body,
    organizationId,
    userEmail,
    { mes, ano },
  );

  res.status(201).json({ data: packageList });
};
