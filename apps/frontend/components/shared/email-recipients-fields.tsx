"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

/** Drops empty and "N/A" entries and case-insensitive duplicates (keeps first spelling). */
export function normalizeRecipients(
  emails: ReadonlyArray<string | null | undefined>,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of emails) {
    const email = (raw ?? "").trim();
    if (!email || email.toUpperCase() === "N/A") continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}

/**
 * The valid, deduplicated list, or null when any filled entry is invalid.
 * With `allowEmpty` an empty list is valid (e.g. "no internal copies").
 */
export function validateRecipients(
  emails: readonly string[],
  options: { allowEmpty?: boolean } = {},
): null | string[] {
  const filled = emails.map((e) => e.trim()).filter(Boolean);
  if (filled.some((e) => !isValidEmail(e))) return null;
  const normalized = normalizeRecipients(filled);
  if (normalized.length === 0 && !options.allowEmpty) return null;
  return normalized;
}

/** Rows to start editing from: the defaults, or one empty row. */
export function initialRecipients(
  defaults: ReadonlyArray<string | null | undefined>,
): string[] {
  const list = normalizeRecipients(defaults);
  return list.length > 0 ? list : [""];
}

interface EmailRecipientsFieldsProps {
  /** Allow removing the last row (an empty list is a valid value). */
  allowEmpty?: boolean;
  disabled?: boolean;
  hint?: string;
  idPrefix?: string;
  max: number;
  onChange: (value: string[]) => void;
  value: string[];
}

/** Editable list of email addresses with an "Add recipient" button. */
export function EmailRecipientsFields({
  allowEmpty = false,
  disabled = false,
  hint,
  idPrefix = "recipient",
  max,
  onChange,
  value,
}: EmailRecipientsFieldsProps) {
  const rows = value.length > 0 ? value : [""];
  const canRemove = allowEmpty || rows.length > 1;

  const update = (index: number, next: string) =>
    onChange(rows.map((row, i) => (i === index ? next : row)));

  const remove = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : allowEmpty ? [] : [""]);
  };

  return (
    <div className="space-y-2">
      {rows.map((email, index) => {
        const invalid = email.trim() !== "" && !isValidEmail(email);
        return (
          <div key={index} className="flex items-start gap-2">
            <div className="flex-1">
              <Input
                id={`${idPrefix}-${index}`}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                disabled={disabled}
                aria-invalid={invalid}
                onChange={(e) => update(index, e.target.value)}
              />
              {invalid && (
                <p className="mt-1 text-xs text-destructive">
                  Enter a valid email address.
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled || !canRemove}
              onClick={() => remove(index)}
              aria-label="Remove recipient"
            >
              <X className="size-4" />
            </Button>
          </div>
        );
      })}

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || rows.length >= max}
          onClick={() => onChange([...rows, ""])}
        >
          <Plus className="mr-1 size-4" />
          Add recipient
        </Button>
        <span className="text-xs text-muted-foreground">
          {rows.filter((r) => r.trim()).length}/{max}
        </span>
      </div>

      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
