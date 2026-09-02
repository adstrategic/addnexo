import { z } from "zod";

// Body for PATCH /:secuencia/notes — the free-text note printed on the
// liquidation document. Empty string clears the note.
export const updateLiquidationNotesSchema = z.object({
  notes: z
    .string()
    .max(1000, "Notes cannot exceed 1000 characters")
    .default(""),
});

export type UpdateLiquidationNotesDto = z.infer<
  typeof updateLiquidationNotesSchema
>;
