import { z } from "zod";

import { civilDateToPrismaSchema } from "../../lib/civil-date.schema.js";

// One reception line: a product line of the purchase order plus the quantity
// that physically arrived. No prices — the reception is costed from the purchase
// order's negotiated POUValorUnitario, and the supplier invoice reconciles it
// later.
const packageListLineSchema = z.object({
  POUId: z.coerce.number().int().positive(),
  cantidad: z
    .number({ error: "Received quantity is required" })
    .positive("Received quantity must be greater than 0")
    // Matches PLUCantidad / MVCantidad Decimal(9, 2). Fractional quantities are
    // allowed and flow through to the kardex unchanged.
    .max(9999999.99, "Received quantity is too high"),
});

export const registrarPackageListSchema = z.object({
  // Transcribed from the physical packing document, so a string: it is not
  // always numeric (e.g. "PL-2026-04A").
  PLGNro: z
    .string({ error: "Package list number is required" })
    .trim()
    .min(1, "Package list number is required")
    .max(50, "Package list number must be 50 characters or less"),
  PLGFechaRecepcion: civilDateToPrismaSchema,
  PLGObservaciones: z
    .string()
    .max(255, "Notes must be 255 characters or less")
    .nullish(),
  lineas: z
    .array(packageListLineSchema)
    .min(1, "At least one line is required"),
});

export type PackageListLineDto = z.infer<typeof packageListLineSchema>;
export type RegisterPackageListDto = z.infer<typeof registrarPackageListSchema>;
