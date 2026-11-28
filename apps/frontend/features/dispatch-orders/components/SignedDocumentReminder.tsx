"use client";

import { FileWarning, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DispatchOrderResponse } from "../schemas/dispatch-order-response.schema";

/** Dispatched (or invoiced) without the signed proof of delivery. */
export function isSignedDocumentMissing(
  order: Pick<DispatchOrderResponse, "DOGEstado" | "hasSignedDocument">,
): boolean {
  return (
    (order.DOGEstado === "DISPATCHED" || order.DOGEstado === "INVOICED") &&
    order.hasSignedDocument === false
  );
}

interface SignedDocumentReminderProps {
  onUpload: () => void;
  canUpload: boolean;
}

export function SignedDocumentReminder({
  onUpload,
  canUpload,
}: SignedDocumentReminderProps) {
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <div className="flex items-start gap-3">
        <FileWarning className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-medium">Signed document missing</p>
          <p className="text-sm">
            This order was dispatched without the signed proof of delivery.
            Upload it when you have it.
          </p>
        </div>
      </div>
      {canUpload && (
        <Button type="button" variant="outline" size="sm" onClick={onUpload}>
          <Upload className="mr-2 size-4" aria-hidden />
          Upload signed document
        </Button>
      )}
    </div>
  );
}

/** Compact flag for lists: dispatched without the signed document. */
export function SignedDocumentMissingBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
      <FileWarning className="size-3" aria-hidden />
      Signed document missing
    </span>
  );
}
