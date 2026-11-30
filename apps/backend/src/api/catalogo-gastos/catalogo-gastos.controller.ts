import type { Request, Response } from "express";

import { parseSortQuery } from "../../lib/list-sort.js";
import { getContext } from "../../middleware/context.middleware.js";
import * as service from "./catalogo-gastos.service.js";
import {
  type CreateCatalogoGastoDto,
  EXPENSE_SORT_KEYS,
  type UpdateCatalogoGastoDto,
} from "./catalogo-gastos.validator.js";

export const listCatalogoGastosHandler = async (
  req: Request<
    Record<string, never>,
    unknown,
    unknown,
    { page?: string; search?: string }
  >,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const { page = "1", search } = req.query;
  const sort = parseSortQuery(
    req.query,
    EXPENSE_SORT_KEYS,
    "description",
    "asc",
  );
  const limit = 10;

  const { gastos, total } = await service.listCatalogoGastos({
    limit,
    organizationId,
    page: Number(page),
    search,
    ...sort,
  });

  res.status(200).json({
    data: gastos,
    pagination: {
      page: Number(page),
      limit,
      totalItems: total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

export const getCatalogoGastoHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const gasto = await service.getCatalogoGastoBySecuencia(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: gasto });
};

export const createCatalogoGastoHandler = async (
  req: Request<Record<string, never>, unknown, CreateCatalogoGastoDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const gasto = await service.createCatalogoGasto(
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: gasto });
};

export const updateCatalogoGastoHandler = async (
  req: Request<{ id: string }, unknown, UpdateCatalogoGastoDto>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const gasto = await service.updateCatalogoGasto(
    Number(req.params.id),
    req.body,
    organizationId,
  );

  res.status(200).json({ data: gasto });
};

export const deleteCatalogoGastoHandler = async (
  req: Request<{ id: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  await service.deleteCatalogoGasto(Number(req.params.id), organizationId);

  res.status(204).send();
};
