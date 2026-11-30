import type { Request, Response } from "express";

import type {
  OptionalRecipientsBody,
  ResendDocumentBody,
} from "../../lib/resend-document.validator.js";

import { getContext } from "../../middleware/context.middleware.js";
import { generatePurchaseOrderPDF } from "./pdf/purchase-order-pdf.service.js";
import { resendPurchaseOrder } from "./purchase-order-resend.service.js";
import * as service from "./purchase-order.service.js";
import {
  type AddPurchaseOrderItemDto,
  type CreatePurchaseOrderHeaderDto,
  type IssuePurchaseOrderDto,
  listPurchaseOrdersSchema,
  type UpdatePurchaseOrderDto,
  type UpdatePurchaseOrderItemDto,
} from "./purchase-order.validator.js";

export const listPurchaseOrdersHandler = async (
  req: Request,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const query = listPurchaseOrdersSchema.parse(req.query);
  const limit = 10;

  const { purchaseOrders, total } = await service.listPurchaseOrders({
    limit,
    organizationId,
    page: query.page,
    search: query.search,
    estado: query.estado,
    estadoExcluido: query.estadoExcluido,
    tipo: query.tipo,
    proveedorId: query.proveedorId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  });

  res.status(200).json({
    data: purchaseOrders,
    pagination: {
      page: query.page,
      limit,
      totalItems: total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

export const getPurchaseOrderBySecuenciaHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const purchaseOrder = await service.getPurchaseOrderBySecuencia(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: purchaseOrder });
};

export const getNextNumberHandler = async (req: Request, res: Response) => {
  const { organizationId } = getContext(req);

  const nextNumber = await service.getNextPurchaseOrderNumber(organizationId);

  res.status(200).json({ data: { nextNumber } });
};

export const listMainPurchaseOrdersHandler = async (
  req: Request<{}, {}, {}, { search?: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const purchaseOrders = await service.listMainPurchaseOrders(
    organizationId,
    req.query.search,
  );

  res.status(200).json({ data: purchaseOrders });
};

export const createPurchaseOrderHeaderHandler = async (
  req: Request<Record<string, never>, unknown, CreatePurchaseOrderHeaderDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const purchaseOrder = await service.createPurchaseOrderHeader(
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: purchaseOrder });
};

export const updatePurchaseOrderHandler = async (
  req: Request<{ secuencia: string }, unknown, UpdatePurchaseOrderDto>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const purchaseOrder = await service.updatePurchaseOrder(
    Number(req.params.secuencia),
    req.body,
    organizationId,
  );

  res.status(200).json({ data: purchaseOrder });
};

export const deletePurchaseOrderHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  await service.deletePurchaseOrder(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(204).send();
};

export const addPurchaseOrderItemHandler = async (
  req: Request<{ secuencia: string }, unknown, AddPurchaseOrderItemDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const items = await service.addPurchaseOrderItem(
    Number(req.params.secuencia),
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: items });
};

export const updatePurchaseOrderItemHandler = async (
  req: Request<
    { itemId: string; secuencia: string },
    unknown,
    UpdatePurchaseOrderItemDto
  >,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const items = await service.updatePurchaseOrderItem(
    Number(req.params.secuencia),
    Number(req.params.itemId),
    req.body,
    organizationId,
  );

  res.status(200).json({ data: items });
};

export const deletePurchaseOrderItemHandler = async (
  req: Request<{ itemId: string; secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const items = await service.deletePurchaseOrderItem(
    Number(req.params.secuencia),
    Number(req.params.itemId),
    organizationId,
  );

  res.status(200).json({ data: items });
};

export const issuePurchaseOrderHandler = async (
  req: Request<{ secuencia: string }, unknown, IssuePurchaseOrderDto>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const purchaseOrder = await service.issuePurchaseOrder(
    Number(req.params.secuencia),
    req.body,
    organizationId,
  );

  res.status(200).json({ data: purchaseOrder });
};

export const reissuePurchaseOrderHandler = async (
  req: Request<{ secuencia: string }, unknown, OptionalRecipientsBody>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const purchaseOrder = await service.reissuePurchaseOrder(
    Number(req.params.secuencia),
    organizationId,
    req.body?.emails,
  );

  res.status(200).json({ data: purchaseOrder });
};

/** Sends the purchase order to the chosen recipients (no internal copies). */
export const resendPurchaseOrderHandler = async (
  req: Request<{ secuencia: string }, unknown, ResendDocumentBody>,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  res
    .status(200)
    .json(
      await resendPurchaseOrder(
        Number(req.params.secuencia),
        organizationId,
        req.body.emails,
      ),
    );
};

export const generatePDFHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  const secuencia = Number(req.params.secuencia);

  const pdfBuffer = await generatePurchaseOrderPDF(secuencia, organizationId);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="purchase-order-${String(secuencia)}.pdf"`,
  );
  res.status(200).send(pdfBuffer);
};
