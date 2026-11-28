"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  EmailRecipientsFields,
  normalizeRecipients,
  validateRecipients,
} from "@/components/shared/email-recipients-fields";
import { useUpdateInternalCopyEmails } from "../hooks/useOrganizationSettings";
import {
  MAX_INTERNAL_COPY_EMAILS,
  type OrganizationSettings,
} from "../services/organization-settings.api";

export function InternalCopiesCard({
  settings,
}: {
  settings: OrganizationSettings;
}) {
  const [emails, setEmails] = useState<string[]>(settings.internalCopyEmails);
  const update = useUpdateInternalCopyEmails();

  // Reset the editor when the saved list changes (after saving or a refetch).
  const savedKey = settings.internalCopyEmails.join("\n");
  useEffect(() => {
    setEmails(settings.internalCopyEmails);
  }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = validateRecipients(emails, { allowEmpty: true });
  const dirty = useMemo(
    () =>
      normalizeRecipients(emails).join("\n").toLowerCase() !==
      savedKey.toLowerCase(),
    [emails, savedKey],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Internal copies</CardTitle>
        <CardDescription>
          Up to {MAX_INTERNAL_COPY_EMAILS} addresses that receive a hidden copy
          (BCC) of every document email sent to clients, suppliers and the
          warehouse: invoices, statements, purchase orders and dispatch orders.
          One copy per document, even when it goes to several recipients.
          Resends are not copied.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <EmailRecipientsFields
          allowEmpty
          idPrefix="internal-copy"
          max={MAX_INTERNAL_COPY_EMAILS}
          value={emails}
          onChange={setEmails}
          disabled={update.isPending}
        />
        <div className="flex justify-end">
          <Button
            type="button"
            disabled={!dirty || !valid || update.isPending}
            onClick={() => valid && update.mutate(valid)}
          >
            {update.isPending && (
              <Loader2 className="mr-2 size-4 animate-spin" />
            )}
            Save copies
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
