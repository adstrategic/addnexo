import { z } from "zod";

import { isValidTimezone } from "../../lib/business-dates.js";
import {
  MAX_INTERNAL_COPY_EMAILS,
  normalizeEmailList,
} from "../../lib/org-branding.utils.js";

/** Partial update: fields left out keep their stored value. */
export const updateOrganizationSettingsSchema = z.object({
  internalCopyEmails: z
    .array(z.string().trim().pipe(z.email("Enter a valid email address")))
    .transform((emails) => normalizeEmailList(emails))
    .refine((emails) => emails.length <= MAX_INTERNAL_COPY_EMAILS, {
      message: `You can add up to ${MAX_INTERNAL_COPY_EMAILS} copy addresses`,
    })
    .optional(),
  timezone: z
    .string()
    .trim()
    .max(64)
    .refine(isValidTimezone, "Select a valid time zone")
    .optional(),
});

export type UpdateOrganizationSettingsBody = z.infer<
  typeof updateOrganizationSettingsSchema
>;
