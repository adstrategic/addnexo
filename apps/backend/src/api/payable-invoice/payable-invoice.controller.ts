import type { EstadoPayableInvoice, Prisma } from "@repo/db";
import type { Request, Response } from "express";

import type {
  PayableInvoiceSortField,
  RegisterPayableCreditNoteDto,
  RegisterPayableDebitNoteDto,
  RegisterPayableInvoiceDto,
  RegisterPayableInvoiceFromPackageListsDto,
  RegisterPayablePaymentDto,
} from "./payable-invoice.validator.js";

import { getContext } from "../../middleware/context.middleware.js";
import * as service from "./payable-invoice.service.js";

// Express constrains its query generic to ParsedQs, which requires an implicit
// index signature. Interfaces do not get one; type aliases do.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type ListPayableInvoicesQueryParams = {
  dateFrom?: string;
  dateTo?: string;
  estado?: EstadoPayableInvoice;
  page?: string;
  proveedorId?: string;
  search?: string;
  sortBy?: PayableInvoiceSortField;
  sortOrder?: Prisma.SortOrder;
};

export const listPayableInvoicesHandler = async (
  req: Request<
    Record<string, never>,
    unknown,
    unknown,
    ListPayableInvoicesQueryParams
  >,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const {
    dateFrom,
    dateTo,
    estado,
    page = "1",
    proveedorId,
    search,
    sortBy = "PIGFechaCreado",
    sortOrder = "desc",
  } = req.query;
  const limit = 10;

  const { payableInvoices, total } = await service.listPayableInvoices({
    limit,
    organizationId,
    page: Number(page),
    search,
    estado,
    proveedorId: proveedorId ? Number(proveedorId) : undefined,
    dateFrom: dateFrom ? new Date(dateFrom) : undefined,
    dateTo: dateTo ? new Date(dateTo) : undefined,
    sortBy,
    sortOrder,
  });

  res.status(200).json({
    data: payableInvoices,
    pagination: {
      page: Number(page),
      limit,
      totalItems: total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * Feeds the invoice form: MAIN purchase orders with receptions still awaiting an
 * invoice, each line carrying the period it entered in and the price it entered
 * at.
 */
export const listEligiblePurchaseOrdersHandler = async (
  req: Request<
    Record<string, never>,
    unknown,
    unknown,
    { limit?: string; search?: string }
  >,
  res: Response,
) => {
  const { organizationId } = getContext(req);
  const { limit, search } = req.query;

  const purchaseOrders = await service.listEligiblePurchaseOrders(
    organizationId,
    search,
    limit ? Number(limit) : undefined,
  );

  res.status(200).json({ data: purchaseOrders });
};

export const getPayableInvoicesByPurchaseOrderHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const payableInvoices = await service.getPayableInvoicesByPurchaseOrder(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: payableInvoices });
};

export const getPayableInvoiceBySecuenciaHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const payableInvoice = await service.getPayableInvoiceBySecuencia(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: payableInvoice });
};

export const listPayableInvoiceMovementsHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const movimientos = await service.listPayableInvoiceMovements(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: movimientos });
};

/**
 * The MAIN path: registers an invoice covering package lists and reconciles the
 * invoiced prices against the prices the goods were received at.
 */
export const registerPayableInvoiceFromPackageListsHandler = async (
  req: Request<
    Record<string, never>,
    unknown,
    RegisterPayableInvoiceFromPackageListsDto
  >,
  res: Response,
) => {
  const { ano, mes, organizationId, userEmail } = getContext(req);

  const payableInvoice = await service.registerPayableInvoiceFromPackageLists(
    req.body,
    organizationId,
    userEmail,
    { mes, ano },
  );

  res.status(201).json({ data: payableInvoice });
};

/** The SECONDARY path: service amounts against a single purchase order. */
export const registerPayableInvoiceFromPurchaseOrderHandler = async (
  req: Request<{ secuencia: string }, unknown, RegisterPayableInvoiceDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const payableInvoice =
    await service.registerPayableInvoiceFromPurchaseOrder(
      Number(req.params.secuencia),
      req.body,
      organizationId,
      userEmail,
    );

  res.status(201).json({ data: payableInvoice });
};

export const registerPayablePaymentHandler = async (
  req: Request<{ secuencia: string }, unknown, RegisterPayablePaymentDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const payableInvoice = await service.registerPayablePayment(
    Number(req.params.secuencia),
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: payableInvoice });
};

export const registerPayableCreditNoteHandler = async (
  req: Request<{ secuencia: string }, unknown, RegisterPayableCreditNoteDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const payableInvoice = await service.registerPayableCreditNote(
    Number(req.params.secuencia),
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: payableInvoice });
};

export const registerPayableDebitNoteHandler = async (
  req: Request<{ secuencia: string }, unknown, RegisterPayableDebitNoteDto>,
  res: Response,
) => {
  const { organizationId, userEmail } = getContext(req);

  const payableInvoice = await service.registerPayableDebitNote(
    Number(req.params.secuencia),
    req.body,
    organizationId,
    userEmail,
  );

  res.status(201).json({ data: payableInvoice });
};

export const voidPayableInvoiceHandler = async (
  req: Request<{ secuencia: string }>,
  res: Response,
) => {
  const { organizationId } = getContext(req);

  const payableInvoice = await service.voidPayableInvoice(
    Number(req.params.secuencia),
    organizationId,
  );

  res.status(200).json({ data: payableInvoice });
};
