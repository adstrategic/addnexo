import { paginationMetaSchema } from "@/lib/api/types";
import { prismaDateTimeNullableSchema } from "@/lib/date.schema";
import { z } from "zod";

/** Payable invoice lifecycle status (Prisma `EstadoPayableInvoice`). */
export const estadoPayableInvoiceSchema = z.enum([
  "ACTIVE",
  "PAID",
  "VOIDED",
]);

/**
 * Payable invoice status. Value-and-type so call sites can use both
 * `EstadoPayableInvoice.ACTIVE` and `estado: EstadoPayableInvoice`.
 */
export const EstadoPayableInvoice = {
  ACTIVE: "ACTIVE",
  PAID: "PAID",
  VOIDED: "VOIDED",
} as const;
export type EstadoPayableInvoice =
  (typeof EstadoPayableInvoice)[keyof typeof EstadoPayableInvoice];

/** What a mov_cxp row represents. Mirrors the backend MovCXPType enum. */
export const MovCXPType = {
  PAYMENT: "PAYMENT",
  CREDIT_NOTE: "CREDIT_NOTE",
  DEBIT_NOTE: "DEBIT_NOTE",
} as const;
export type MovCXPType = (typeof MovCXPType)[keyof typeof MovCXPType];

export const movCxpTypeSchema = z.enum([
  "PAYMENT",
  "CREDIT_NOTE",
  "DEBIT_NOTE",
]);

/** Date fields: keep as string|Date so existing display helpers keep working. */
const apiDateSchema = z.union([z.string(), z.date()]);

const supplierRelationSchema = z
  .object({
    MPId: z.number().int(),
    MPDescripcion: z.string(),
  })
  .loose();

const purchaseOrderTipoSchema = z.enum(["MAIN", "SECONDARY"]);

export const serverCoveredPurchaseOrderSchema = z
  .object({
    PPOId: z.number().int(),
    PPOPurchaseOrderGId: z.number().int(),
    purchaseOrderG: z
      .object({
        POGId: z.number().int(),
        POGOrgSecuencia: z.number().int(),
        POGNro: z.number().int(),
        POGTipo: purchaseOrderTipoSchema,
        mproved: supplierRelationSchema.nullish(),
      })
      .loose()
      .nullish(),
  })
  .loose();

export const serverInvoicePackageListSchema = z
  .object({
    PLGId: z.number().int(),
    PLGNro: z.string(),
    PLGOrgSecuencia: z.number().int(),
    PLGFechaRecepcion: z.iso.date(),
    purchaseOrderG: z
      .object({
        POGId: z.number().int(),
        POGOrgSecuencia: z.number().int(),
        POGNro: z.number().int(),
      })
      .loose()
      .nullish(),
  })
  .loose();

export const serverPayableInvoiceItemSchema = z
  .object({
    PIUId: z.number().int(),
    PIUNro: z.number().int(),
    PIUInvcaruniId: z.number().int().nullable(),
    PIUDescripcion: z.string(),
    PIUCantidadPedida: z.union([z.string(), z.number()]).nullable(),
    PIUCantidadRecibida: z.union([z.string(), z.number()]).nullable(),
    PIUVrUnitario: z.union([z.string(), z.number()]),
    PIUVrNeto: z.union([z.string(), z.number()]),
    PIUVrBruto: z.union([z.string(), z.number()]),
    PIUMovkarId: z.number().int().nullable(),
    PIUPackageListUId: z.number().int().nullable(),
    invcaruni: z
      .object({
        CKId: z.number().int(),
        CKDescripcion: z.string(),
      })
      .loose()
      .nullish(),
    packageListU: z
      .object({
        PLUId: z.number().int(),
        packageListG: serverInvoicePackageListSchema.nullish(),
      })
      .loose()
      .nullish(),
  })
  .loose();

export const serverPayableInvoiceSchema = z
  .object({
    PIGId: z.number().int(),
    PIGOrgSecuencia: z.number().int(),
    PIGNro: z.number().int(),
    PIGNroFactura: z.string().nullable(),
    PIGProveedorId: z.number().int(),
    // Direct PO link (SECONDARY invoices); null for package-list (MAIN) invoices.
    PIGPurchaseOrderGId: z.number().int().nullable(),
    PIGValorTotalNeto: z.union([z.string(), z.number()]),
    PIGValorTotalBruto: z.union([z.string(), z.number()]),
    PIGTotalIVA: z.union([z.string(), z.number()]),
    PIGSaldo: z.union([z.string(), z.number()]),
    PIGEstado: estadoPayableInvoiceSchema,
    PIGFechaCreado: z.iso.date(),
    PIGFechaVencimiento: z.iso.date().nullable(),
    PIGFechaPago: prismaDateTimeNullableSchema,
    mproved: supplierRelationSchema.nullish(),
    purchaseOrderG: z
      .object({
        POGOrgSecuencia: z.number().int(),
        POGNro: z.number().int(),
        POGTipo: purchaseOrderTipoSchema,
      })
      .loose()
      .nullish(),
    purchaseOrders: z.array(serverCoveredPurchaseOrderSchema).optional(),
    packageLists: z.array(serverInvoicePackageListSchema).optional(),
    payableInvoiceU: z.array(serverPayableInvoiceItemSchema).optional(),
  })
  .loose();

/** CXP movements: payments, credit notes, debit notes. */
export const serverMovimientoCXPSchema = z
  .object({
    MCPId: z.number().int(),
    MCPNro: z.number().int(),
    MCPNroDocumento: z.string(),
    MCPDescripcion: z.string(),
    MCPValor: z.union([z.string(), z.number()]),
    MCPTipoPago: z.string(),
    MCPFecha: z.iso.date(),
    MCPSecuencia: z.number().int(),
    creadoOModificado: apiDateSchema,
    MCPMovementType: movCxpTypeSchema,
  })
  .loose();

/** GET /payable-invoices — paginated list. */
export const serverPayableInvoicesResponseSchema = z.object({
  data: z.array(serverPayableInvoiceSchema),
  pagination: paginationMetaSchema,
});

/** Backend wraps single entities as `{ data: T }`. */
export const serverPayableInvoiceResponseEnvelopeSchema = z.object({
  data: serverPayableInvoiceSchema,
});

export const serverPayableInvoiceListEnvelopeSchema = z.object({
  data: z.array(serverPayableInvoiceSchema),
});

export const serverMovimientosCXPEnvelopeSchema = z.object({
  data: z.array(serverMovimientoCXPSchema),
});

export const serverEligiblePackageListItemSchema = z
  .object({
    PLUId: z.number().int(),
    PLUNro: z.number().int(),
    PLUInvcaruniId: z.number().int(),
    PLUDescripcion: z.string(),
    PLUCantidad: z.union([z.string(), z.number()]),
    /**
     * Unit cost the goods actually entered inventory at, read from the
     * reception's kardex entry. The invoice defaults to it; typing anything
     * else triggers a recalculation. Legacy zero-cost receptions report 0.
     */
    receptionPrice: z.number(),
    invcaruni: z
      .object({
        CKId: z.number().int(),
        CKDescripcion: z.string(),
        unidadDeMedida: z
          .object({ UMDescripcion: z.string().optional() })
          .loose()
          .nullish(),
      })
      .loose()
      .nullish(),
    purchaseOrderU: z
      .object({
        POUId: z.number().int(),
        POUValorUnitario: z.union([z.string(), z.number()]).nullable(),
      })
      .loose()
      .nullish(),
  })
  .loose();

export const serverEligiblePackageListSchema = z
  .object({
    PLGId: z.number().int(),
    PLGNro: z.string(),
    PLGOrgSecuencia: z.number().int(),
    PLGFechaRecepcion: z.iso.date(),
    PLGObservaciones: z.string().nullable(),
    /**
     * Accounting period the reception's kardex entries live in. When it is
     * behind the active period, a price difference is recognised in the
     * active period instead of retroactively.
     */
    entryPeriod: z
      .object({
        mes: z.number().int(),
        ano: z.number().int(),
      })
      .nullable(),
    packageListU: z.array(serverEligiblePackageListItemSchema),
  })
  .loose();

export const serverEligiblePurchaseOrderSchema = z
  .object({
    POGId: z.number().int(),
    POGOrgSecuencia: z.number().int(),
    POGNro: z.number().int(),
    POGProveedorId: z.number().int(),
    mproved: supplierRelationSchema.nullish(),
    packageLists: z.array(serverEligiblePackageListSchema),
  })
  .loose();

export const serverEligiblePurchaseOrdersEnvelopeSchema = z.object({
  data: z.array(serverEligiblePurchaseOrderSchema),
});

export type ServerCoveredPurchaseOrder = z.infer<
  typeof serverCoveredPurchaseOrderSchema
>;
export type ServerInvoicePackageList = z.infer<
  typeof serverInvoicePackageListSchema
>;
export type ServerPayableInvoiceItem = z.infer<
  typeof serverPayableInvoiceItemSchema
>;
export type ServerPayableInvoice = z.infer<typeof serverPayableInvoiceSchema>;
export type ServerMovimientoCXP = z.infer<typeof serverMovimientoCXPSchema>;
export type ServerPayableInvoicesResponse = z.infer<
  typeof serverPayableInvoicesResponseSchema
>;
export type ServerEligiblePackageListItem = z.infer<
  typeof serverEligiblePackageListItemSchema
>;
export type ServerEligiblePackageList = z.infer<
  typeof serverEligiblePackageListSchema
>;
export type ServerEligiblePurchaseOrder = z.infer<
  typeof serverEligiblePurchaseOrderSchema
>;
