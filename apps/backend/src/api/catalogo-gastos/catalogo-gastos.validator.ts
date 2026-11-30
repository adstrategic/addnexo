import { z } from "zod";

export const EXPENSE_SORT_KEYS = ["description", "price"] as const;

export type ExpenseSortKey = (typeof EXPENSE_SORT_KEYS)[number];

export const listCatalogoGastosSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  search: z.string().optional(),
});

export const crearCatalogoGastoSchema = z.object({
  CGDescripcion: z
    .string({ error: "Description is required" })
    .trim()
    .min(1, "Description is required")
    .max(40, "Description cannot exceed 40 characters"),
  CGPrecioPublico: z
    .number({ error: "Public price is required" })
    .nonnegative("Public price cannot be negative")
    // Matches CGPrecioPublico Decimal(9, 2).
    .max(9999999.99, "Public price cannot exceed 9999999.99"),
});

export const actualizarCatalogoGastoSchema = crearCatalogoGastoSchema.partial();

// ===== DTOs (para el servicio) =====

export type ListCatalogoGastosQuery = z.infer<typeof listCatalogoGastosSchema>;
export type CreateCatalogoGastoDto = z.infer<typeof crearCatalogoGastoSchema>;
export type UpdateCatalogoGastoDto = z.infer<
  typeof actualizarCatalogoGastoSchema
>;
