import { EstadoFactura } from "@repo/db";
import { z } from "zod";

import { optionalCivilDateToPrismaSchema } from "../../lib/civil-date.schema.js";

export const listMovCxcSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  search: z.string().optional(),
  estado: z.enum(EstadoFactura).optional(),
  dateFrom: optionalCivilDateToPrismaSchema,
  dateTo: optionalCivilDateToPrismaSchema,
});

export type ListMovCxcQuery = z.infer<typeof listMovCxcSchema>;
