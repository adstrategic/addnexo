import { EstadoPayableInvoice, TipoPago } from "@repo/db";
import { z } from "zod";

import {
  civilDateToPrismaSchema,
  optionalCivilDateToPrismaSchema,
} from "../../lib/civil-date.schema.js";
import { nullableOptional } from "../../lib/utils.js";

export const PAYABLE_INVOICE_SORT_FIELDS = [
  "PIGFechaCreado",
  "PIGNro",
  "PIGNroFactura",
  "supplier",
  "PIGSaldo",
  "PIGFechaVencimiento",
  "PIGEstado",
] as const;

export const listPayableInvoicesSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  search: z.string().optional(),
  estado: z.enum(EstadoPayableInvoice).optional(),
  proveedorId: z.coerce.number().int().positive().optional(),
  dateFrom: optionalCivilDateToPrismaSchema,
  dateTo: optionalCivilDateToPrismaSchema,
  sortBy: z
    .enum(PAYABLE_INVOICE_SORT_FIELDS)
    .optional()
    .default("PIGFechaCreado"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});

// The supplier's own invoice number identifies the document being registered,
// so it is mandatory on both registration paths.
const supplierInvoiceNumberSchema = z
  .string({ error: "Supplier invoice number is required" })
  .trim()
  .min(1, "Supplier invoice number is required")
  .max(50, "Invoice number must be 50 characters or less");

// Bounded by PIUVrUnitario Decimal(13, 2). The header columns are the same
// width, and the header is a SUM of line nets, so a line cap alone would not
// stop a legal set of lines from overflowing the total.
const VR_UNITARIO_MAX = 9999999.99;

// One invoice line for a SECONDARY purchase order: a service amount, no
// quantity. MAIN purchase orders are invoiced from their package lists (see
// below), never through this shape.
const payableInvoiceLineSchema = z.object({
  POUId: nullableOptional(z.coerce.number().int().positive()),
  descripcion: z
    .string()
    .max(100, "Description must be 100 characters or less")
    .default(""),
  vrUnitario: z
    .number({ error: "Amount is required" })
    .positive("Amount must be greater than 0")
    .max(VR_UNITARIO_MAX, `Amount cannot exceed ${String(VR_UNITARIO_MAX)}`),
});

export const registrarPayableInvoiceSchema = z.object({
  PIGNroFactura: supplierInvoiceNumberSchema,
  PIGFechaCreado: civilDateToPrismaSchema,
  PIGFechaVencimiento: civilDateToPrismaSchema.nullish(),
  lineas: z
    .array(payableInvoiceLineSchema)
    .min(1, "At least one line is required"),
});

// Registration from package lists (MAIN purchase orders): the invoice covers
// 1..N package lists — possibly from different purchase orders of the SAME
// supplier — and prices EVERY item of each covered package list, because a
// package list is the atomic invoicing unit.
const packageListPricingSchema = z.object({
  PLGId: z.coerce.number().int().positive(),
  lineas: z
    .array(
      z.object({
        PLUId: z.coerce.number().int().positive(),
        vrUnitario: z
          .number({ error: "Unit price is required" })
          .positive("Unit price must be greater than 0")
          .max(
            VR_UNITARIO_MAX,
            `Unit price cannot exceed ${String(VR_UNITARIO_MAX)}`,
          ),
      }),
    )
    .min(1, "At least one line is required"),
});

export const registrarPayableInvoiceFromPackageListsSchema = z.object({
  PIGNroFactura: supplierInvoiceNumberSchema,
  PIGFechaCreado: civilDateToPrismaSchema,
  PIGFechaVencimiento: civilDateToPrismaSchema.nullish(),
  packageLists: z
    .array(packageListPricingSchema)
    .min(1, "Select at least one package list"),
});

// ===== MOVEMENTS (CXP): payments, credit notes, debit notes =====
// Mirrors the accounts-receivable (MovCXC) schemas. Credit notes here are
// financial balance adjustments only — no inventory return path.

const walletPaymentDetailsSchema = z.object({
  WPBancoId: z.coerce.number().int().positive("Bank is required"),
  WPNombreWallet: z.string().min(1, "Wallet name is required").max(100),
  WPTelefonoOClave: z.string().min(1, "Phone or key is required").max(50),
});

const creditCardPaymentDetailsSchema = z.object({
  CCPBancoId: z.coerce.number().int().positive("Bank is required"),
  CCPMarca: z.enum(["VISA", "MASTERCARD", "AMEX", "DISCOVER", "OTHER"], {
    error: "Card brand is required",
  }),
  CCPUltimos4Digitos: z
    .string()
    .length(4, "Must be exactly 4 digits")
    .regex(/^\d{4}$/, "Must contain only digits"),
});

const transferPaymentDetailsSchema = z.object({
  TPBancoId: z.coerce.number().int().positive("Bank is required"),
  TPTipoCuenta: z.enum(["CHECKING", "SAVINGS", "OTHER"], {
    error: "Account type is required",
  }),
  TPNumeroCuenta: z.string().min(1, "Account number is required").max(50),
});

const checkPaymentDetailsSchema = z.object({
  CHPBancoId: z.coerce.number().int().positive("Bank is required"),
  CHPNumeroCheque: z.string().min(1, "Check number is required").max(50),
  CHPFechaCheque: civilDateToPrismaSchema,
});

// Bounded by MCPValor Decimal(13, 2).
const MOVIMIENTO_VALOR_MAX = 9999999.99;

export const registrarPagoPayableSchema = z
  .object({
    MCPValor: z.coerce
      .number({ error: "Payment amount is required" })
      .positive("Payment amount must be greater than 0")
      .max(
        MOVIMIENTO_VALOR_MAX,
        `Payment amount cannot exceed ${String(MOVIMIENTO_VALOR_MAX)}`,
      ),
    MCPTipoPago: z.enum(TipoPago, { error: "Payment type is required" }),
    MCPNroDocumento: z
      .string({ error: "Document number is required" })
      .trim()
      .min(1, "Document number is required")
      .max(40, "Document number cannot exceed 40 characters"),
    MCPDescripcion: z
      .string()
      .min(1, "Description is required")
      .max(255, "Description cannot exceed 255 characters"),
    MCPFecha: civilDateToPrismaSchema,
    walletDetails: walletPaymentDetailsSchema.optional(),
    creditCardDetails: creditCardPaymentDetailsSchema.optional(),
    transferDetails: transferPaymentDetailsSchema.optional(),
    checkDetails: checkPaymentDetailsSchema.optional(),
  })
  // The detail object matching MCPTipoPago is mandatory: a WALLET payment with
  // no wallet details would record a payment nobody can trace.
  .superRefine((data, ctx) => {
    const required: Partial<Record<TipoPago, [string, unknown]>> = {
      [TipoPago.WALLET]: ["walletDetails", data.walletDetails],
      [TipoPago.CREDIT_CARD]: ["creditCardDetails", data.creditCardDetails],
      [TipoPago.TRANSFER]: ["transferDetails", data.transferDetails],
      [TipoPago.CHECK]: ["checkDetails", data.checkDetails],
    };

    const entry = required[data.MCPTipoPago];
    if (entry && !entry[1]) {
      ctx.addIssue({
        code: "custom",
        message: `${entry[0]} are required for this payment type`,
        path: [entry[0]],
      });
    }
  });

const notaMovimientoSchema = z.object({
  MCPValor: z.coerce
    .number({ error: "Amount is required" })
    .positive("Amount must be greater than 0")
    .max(
      MOVIMIENTO_VALOR_MAX,
      `Amount cannot exceed ${String(MOVIMIENTO_VALOR_MAX)}`,
    ),
  MCPNroDocumento: z
    .string({ error: "Document number is required" })
    .trim()
    .min(1, "Document number is required")
    .max(40, "Document number cannot exceed 40 characters"),
  MCPDescripcion: z
    .string()
    .min(1, "Description is required")
    .max(255, "Description cannot exceed 255 characters"),
  MCPFecha: civilDateToPrismaSchema,
});

export const registrarNotaCreditoPayableSchema = notaMovimientoSchema;
export const registrarNotaDebitoPayableSchema = notaMovimientoSchema;

// ===== TIPOS =====

export type ListPayableInvoicesQuery = z.infer<
  typeof listPayableInvoicesSchema
>;
export type PayableInvoiceLineDto = z.infer<typeof payableInvoiceLineSchema>;
export type PayableInvoiceSortField =
  (typeof PAYABLE_INVOICE_SORT_FIELDS)[number];
export type RegisterPayableCreditNoteDto = z.infer<
  typeof registrarNotaCreditoPayableSchema
>;
export type RegisterPayableDebitNoteDto = z.infer<
  typeof registrarNotaDebitoPayableSchema
>;
export type RegisterPayableInvoiceDto = z.infer<
  typeof registrarPayableInvoiceSchema
>;
export type RegisterPayableInvoiceFromPackageListsDto = z.infer<
  typeof registrarPayableInvoiceFromPackageListsSchema
>;
export type RegisterPayablePaymentDto = z.infer<
  typeof registrarPagoPayableSchema
>;
