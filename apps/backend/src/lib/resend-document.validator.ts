import { z } from "zod";

/** Most addresses a document can be sent to in one go (each gets its own email). */
export const MAX_DOCUMENT_RECIPIENTS = 10;

/**
 * Recipients chosen when sending a document: trimmed valid emails, 1 to 10,
 * deduplicated case-insensitively (the first spelling is kept).
 */
export const emailRecipientsSchema = z
  .array(z.string().trim().pipe(z.email("Enter a valid email address")))
  .min(1, "Add at least one recipient")
  .transform((emails) => {
    const seen = new Set<string>();
    return emails.filter((email) => {
      const key = email.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  })
  .refine((emails) => emails.length <= MAX_DOCUMENT_RECIPIENTS, {
    message: `You can send to up to ${String(MAX_DOCUMENT_RECIPIENTS)} recipients`,
  });

/** Body of the "resend by email" endpoints. */
export const resendDocumentBodySchema = z.object({
  emails: emailRecipientsSchema,
});

/** Body of endpoints where choosing recipients is optional (emit, re-emit, issue...). */
export const optionalRecipientsBodySchema = z
  .object({ emails: emailRecipientsSchema.optional() })
  .optional();

export type ResendDocumentBody = z.infer<typeof resendDocumentBodySchema>;
export type OptionalRecipientsBody = z.infer<
  typeof optionalRecipientsBodySchema
>;
