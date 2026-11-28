"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EmailRecipientsFields,
  initialRecipients,
  validateRecipients,
} from "./email-recipients-fields";

/** Must match the backend MAX_DOCUMENT_RECIPIENTS. */
export const MAX_DOCUMENT_RECIPIENTS = 10;

export const RECIPIENTS_HINT =
  "Each recipient gets their own copy; they won't see who else received it.";

interface EmailRecipientsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  /** e.g. "dispatch order": used in the fallback error message. */
  documentLabel: string;
  /** Pre-filled recipients (the document's own emails). */
  defaultRecipients: ReadonlyArray<string | null | undefined>;
  /** Rejects on failure: the dialog then stays open with the error. */
  onConfirm: (emails: string[]) => Promise<unknown>;
  /** Extra content above the recipients (e.g. what the action will do). */
  children?: ReactNode;
}

/**
 * Asks who should receive a document before sending it. Resets to the defaults
 * every time it opens, can't be closed while sending, and stays open on error.
 */
export function EmailRecipientsDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  documentLabel,
  defaultRecipients,
  onConfirm,
  children,
}: EmailRecipientsDialogProps) {
  const [recipients, setRecipients] = useState<string[]>(() =>
    initialRecipients(defaultRecipients),
  );
  const [sending, setSending] = useState(false);

  const defaultsKey = defaultRecipients.join("\n");
  useEffect(() => {
    if (open) setRecipients(initialRecipients(defaultRecipients));
  }, [open, defaultsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = validateRecipients(recipients);

  const confirm = async () => {
    if (!valid) return;
    setSending(true);
    try {
      await onConfirm(valid);
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : `Could not send the ${documentLabel}`,
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="size-5" aria-hidden />
            {title}
          </DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        {children}

        <EmailRecipientsFields
          idPrefix="document-recipient"
          max={MAX_DOCUMENT_RECIPIENTS}
          value={recipients}
          onChange={setRecipients}
          disabled={sending}
          hint={RECIPIENTS_HINT}
        />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={sending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!valid || sending}
            onClick={() => void confirm()}
          >
            {sending ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Sending…
              </>
            ) : (
              confirmLabel
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ResendDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** e.g. "invoice", "dispatch order", "purchase order". */
  documentLabel: string;
  defaultRecipients: ReadonlyArray<string | null | undefined>;
  send: (emails: string[]) => Promise<unknown>;
}

/** "Resend by email": the current document to chosen recipients, no internal copies. */
export function ResendDocumentDialog({
  open,
  onOpenChange,
  documentLabel,
  defaultRecipients,
  send,
}: ResendDocumentDialogProps) {
  return (
    <EmailRecipientsDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Resend ${documentLabel}`}
      description={`Send the current ${documentLabel} PDF to the addresses below.`}
      confirmLabel="Send"
      documentLabel={documentLabel}
      defaultRecipients={defaultRecipients}
      onConfirm={async (emails) => {
        await send(emails);
        toast.success(`The ${documentLabel} was sent to ${emails.join(", ")}`);
      }}
    />
  );
}
