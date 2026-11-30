import { EstadoFactura } from "@repo/db";
import { z } from "zod";

import { optionalCivilDateToPrismaSchema } from "../../lib/civil-date.schema.js";
import { sortParamsSchema } from "../../lib/list-sort.js";

export const MOV_CXC_SORT_KEYS = [
  "amount",
  "client",
  "created",
  "date",
  "invoice",
  "invoiceStatus",
  "number",
] as const;

export type MovCxcSortKey = (typeof MOV_CXC_SORT_KEYS)[number];

export const listMovCxcSchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  search: z.string().optional(),
  estado: z.enum(EstadoFactura).optional(),
  dateFrom: optionalCivilDateToPrismaSchema,
  dateTo: optionalCivilDateToPrismaSchema,
  ...sortParamsSchema(MOV_CXC_SORT_KEYS, "created", "desc"),
});

export type ListMovCxcQuery = z.infer<typeof listMovCxcSchema>;
