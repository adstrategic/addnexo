import { z } from "zod";

import {
  MAX_INTERNAL_COPY_EMAILS,
  normalizeEmailList,
} from "../../lib/org-branding.utils.js";

export const updateOrganizationSettingsSchema = z.object({
  internalCopyEmails: z
    .array(z.string().trim().pipe(z.email("Enter a valid email address")))
    .transform((emails) => normalizeEmailList(emails))
    .refine((emails) => emails.length <= MAX_INTERNAL_COPY_EMAILS, {
      message: `You can add up to ${MAX_INTERNAL_COPY_EMAILS} copy addresses`,
    }),
});

export type UpdateOrganizationSettingsBody = z.infer<
  typeof updateOrganizationSettingsSchema
>;
