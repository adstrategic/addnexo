/**
 * Internal (BCC) copies of document emails. The addresses come from each
 * organization's settings — nothing is hard-coded.
 */

/** Copies are suppressed in local development so testing never emails real people. */
export function internalEmailCopiesEnabled(): boolean {
  return process.env.NODE_ENV !== "development";
}

/**
 * BCC list for one payload of a batch send. A batch sends one email per recipient,
 * so the copies go on the FIRST payload only: each copy address receives exactly one
 * email per document. Resends pass `skipInternalCopy`.
 */
export function internalCopyBcc(
  copyEmails: readonly string[] | undefined,
  options: { isFirstPayload: boolean; skipInternalCopy?: boolean },
  recipients: readonly string[] = [],
): string[] {
  if (!options.isFirstPayload || options.skipInternalCopy) return [];
  if (!internalEmailCopiesEnabled()) return [];
  const already = new Set(recipients.map((e) => e.trim().toLowerCase()));
  return (copyEmails ?? []).filter((e) => !already.has(e.trim().toLowerCase()));
}
