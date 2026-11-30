import { paginationMetaSchema } from "@/lib/api/types";
import { z } from "zod";

/**
 * Schema for listing expense catalog items (query params).
 */
/** Columns the list endpoint can sort by (mirrors the backend enum). */
export const EXPENSE_SORT_KEYS = ["description", "price"] as const;

export type ExpenseSortKey = (typeof EXPENSE_SORT_KEYS)[number];

export const listExpenseCatalogsSchema = z.object({
  page: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().max(30).optional(),
  search: z.string().optional(),
  sortBy: z.enum(EXPENSE_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
});

/**
 * Create expense catalog validation schema.
 * Matches backend catalogo-gastos.validator.ts crearCatalogoGastoSchema.
 */
export const createExpenseCatalogSchema = z.object({
  CGDescripcion: z
    .string({ message: "Description is required" })
    .trim()
    .min(1, "Description is required")
    .max(40, "Description cannot exceed 40 characters"),
  CGPrecioPublico: z
    .number({ message: "Public price is required" })
    .nonnegative("Public price cannot be negative")
    .max(9999999.99, "Public price cannot exceed 9999999.99"),
});

/**
 * Update expense catalog schema (partial of create).
 */
export const updateExpenseCatalogSchema = createExpenseCatalogSchema.partial();

/** Expense catalog item (Prisma `CatalogoGastos`, serialized). */
export const expenseCatalogResponseSchema = createExpenseCatalogSchema.extend({
  CGId: z.number().int().positive(),
  CGOrganizationId: z.string(),
  CGOrgSecuencia: z.number().int().positive(),
  creadoOModificado: z.string(),
  usuario: z.string(),
});

/**
 * List response: { data: ExpenseCatalogResponse[], pagination: PaginationMeta }
 */
export const expenseCatalogListResponseSchema = z.object({
  data: z.array(expenseCatalogResponseSchema),
  pagination: paginationMetaSchema,
});

/** Backend wraps single entities as `{ data: T }`. */
export const expenseCatalogResponseEnvelopeSchema = z.object({
  data: expenseCatalogResponseSchema,
});

export type CreateExpenseCatalogDto = z.infer<
  typeof createExpenseCatalogSchema
>;
export type UpdateExpenseCatalogDto = z.infer<
  typeof updateExpenseCatalogSchema
>;
export type ExpenseCatalogResponse = z.infer<
  typeof expenseCatalogResponseSchema
>;
export type ExpenseCatalogsResponse = z.infer<
  typeof expenseCatalogListResponseSchema
>;
export type ListExpenseCatalogParams = z.infer<
  typeof listExpenseCatalogsSchema
>;

/** Alias for consumers that import `ExpenseCatalog`. */
export type ExpenseCatalog = ExpenseCatalogResponse;
