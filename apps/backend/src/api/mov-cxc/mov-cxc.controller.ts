import type { Request, Response } from "express";

import { MovCXCType } from "@repo/db";

import { getContext } from "../../middleware/context.middleware.js";
import { mapMovCXCToApi } from "../invoices/invoices.mapper.js";
import * as service from "./mov-cxc.service.js";
import { listMovCxcSchema } from "./mov-cxc.validator.js";

/**
 * Handler para listar credit notes con paginación y filtros
 */
export const listCreditNotesHandler = async (req: Request, res: Response) => {
  const { organizationId } = getContext(req);

  const query = listMovCxcSchema.parse(req.query);
  const limit = 10;

  const { movimientos, total } = await service.listMovCXC({
    page: query.page,
    limit,
    search: query.search,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    estado: query.estado,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    organizationId,
    movementTypes: [MovCXCType.CREDIT_NOTE, MovCXCType.CREDIT_NOTE_WITH_RETURN],
  });

  res.status(200).json({
    data: movimientos.map(mapMovCXCToApi),
    pagination: {
      page: query.page,
      limit,
      totalItems: total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * Handler para listar debit notes con paginación y filtros
 */
export const listDebitNotesHandler = async (req: Request, res: Response) => {
  const { organizationId } = getContext(req);

  const query = listMovCxcSchema.parse(req.query);
  const limit = 10;

  const { movimientos, total } = await service.listMovCXC({
    page: query.page,
    limit,
    search: query.search,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    estado: query.estado,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    organizationId,
    movementTypes: [MovCXCType.DEBIT_NOTE],
  });

  res.status(200).json({
    data: movimientos.map(mapMovCXCToApi),
    pagination: {
      page: query.page,
      limit,
      totalItems: total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * Handler para obtener un credit note por su secuencia
 */
export const getCreditNoteBySecuenciaHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  const { secuencia } = req.params;

  const creditNote = await service.getMovCXCBySecuencia(
    Number(secuencia),
    organizationId,
    [MovCXCType.CREDIT_NOTE, MovCXCType.CREDIT_NOTE_WITH_RETURN],
  );

  if (!creditNote) {
    return res.status(404).json({ message: "Credit note not found." });
  }

  res.status(200).json(mapMovCXCToApi(creditNote));
};

/**
 * Handler para obtener un debit note por su secuencia
 */
export const getDebitNoteBySecuenciaHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  const { secuencia } = req.params;

  const debitNote = await service.getMovCXCBySecuencia(
    Number(secuencia),
    organizationId,
    [MovCXCType.DEBIT_NOTE],
  );

  if (!debitNote) {
    return res.status(404).json({ message: "Debit note not found." });
  }

  res.status(200).json(mapMovCXCToApi(debitNote));
};
