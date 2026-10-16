import type { z } from "zod";

/** Trims a model-supplied string; blank becomes null. */
export function blankToNull(value: null | string | undefined): null | string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

/** Spoken or stored phone numbers carry spaces/dashes; the schemas want digits. */
export function normalizePhone(value: null | string | undefined): null | string {
  return blankToNull(value?.replace(/[\s\-().]/g, "") ?? null);
}

/** How an item is named in user-facing reasons: its spoken text, quoted. */
export function quoteSpoken(spokenText: string, index: number): string {
  const text = spokenText.trim();
  return text ? `“${text}”` : `Item ${String(index + 1)}`;
}

export function issuesToFields(
  issues: z.core.$ZodIssue[],
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_errors";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

export interface IndexedReason {
  /** Position in the spoken list. */
  index: number;
  reason: string;
}

/** `items.N` → [reason], the shape the frontend lists in the error toast. */
export function failedItemsToFields(
  failed: IndexedReason[],
): Record<string, string[]> {
  return Object.fromEntries(
    failed.map((f) => [`items.${String(f.index)}`, [f.reason]]),
  );
}
