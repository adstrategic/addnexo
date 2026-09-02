import type { Request, Response } from "express";

import type { UpdateLiquidationNotesDto } from "./liquidation.validator.js";

import { getContext } from "../../middleware/context.middleware.js";
import * as service from "./liquidation.service.js";
import { generateLiquidationPDF } from "./pdf/liquidation-pdf.service.js";

export const getLiquidationHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const liquidation = await service.getLiquidationBySecuencia(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: liquidation });
};

export const updateNotesHandler = async (
  req: Request<{ secuencia: string }, unknown, UpdateLiquidationNotesDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  // The service returns the refreshed figures, so the note save and the reload
  // the client needs afterwards cost a single computation.
  const liquidation = await service.updateLiquidationNotes(
    Number(req.params.secuencia),
    req.body.notes,
    organizationId,
    userEmail,
  );

  res.status(200).json({ data: liquidation });
};

export const generatePDFHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  const secuencia = Number(req.params.secuencia);

  const pdfBuffer = await generateLiquidationPDF(secuencia, organizationId);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="liquidation-${String(secuencia)}.pdf"`,
  );
  res.status(200).send(pdfBuffer);
};
