import { z } from "zod";
import type { ExpenseCatalog } from "./expense-catalog-response.schema";
import { updateExpenseCatalogSchema } from "./expense-catalog-response.schema";

/**
 * Form schema for create/edit. Uses coerce.number so NumericFormat float
 * values validate cleanly against the backend Decimal(9,2) bounds.
 */
export const expenseCatalogFormSchema = z.object({
  CGDescripcion: z
    .string({ message: "Description is required" })
    .trim()
    .min(1, "Description is required")
    .max(40, "Description cannot exceed 40 characters"),

  CGPrecioPublico: z.coerce
    .number<number>({
      message: "Public price is required",
    })
    .nonnegative("Public price cannot be negative")
    .max(9999999.99, "Public price cannot exceed 9999999.99"),
});

export type ExpenseCatalogFormData = z.infer<typeof expenseCatalogFormSchema>;
export type UpdateExpenseCatalogFormData = z.infer<
  typeof updateExpenseCatalogSchema
>;

/** Transform API data to form format (for editing). */
export function transformFromApiFormat(
  apiData: ExpenseCatalog,
): ExpenseCatalogFormData {
  return {
    CGDescripcion: apiData.CGDescripcion,
    CGPrecioPublico: Number(apiData.CGPrecioPublico),
  };
}
