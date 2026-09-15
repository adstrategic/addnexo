"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, FileText, Image } from "lucide-react";
import { useDocumentDownloadUrl } from "@/features/documents/hooks/useDocuments";
import type { DocumentListItem, GetDocumentUrl } from "./document-list-types";

interface DocumentViewerDialogProps {
  document: DocumentListItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * How to obtain a signed URL. Defaults to the shared /documents endpoint;
   * pass an override for entities served by their own route (see GetDocumentUrl).
   */
  getDownloadUrl?: GetDocumentUrl;
}

export function DocumentViewerDialog({
  document,
  open,
  onOpenChange,
  getDownloadUrl,
}: DocumentViewerDialogProps) {
  const [documentUrl, setDocumentUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const fallbackDownload = useDocumentDownloadUrl();

  const isImage = document?.DOCMimeType?.startsWith("image/") ?? false;
  const isPdf = document?.DOCMimeType === "application/pdf";

  useEffect(() => {
    if (!open || !document) {
      setDocumentUrl(null);
      setIsLoading(false);
      return;
    }

    // Guard against a stale response winning when the user opens one document
    // and then another before the first signed URL comes back.
    let cancelled = false;
    setDocumentUrl(null);
    setIsLoading(true);

    const resolve: GetDocumentUrl =
      getDownloadUrl ??
      ((documentId, download) =>
        fallbackDownload
          .mutateAsync({ documentId, download })
          .then((result) => result.url));

    resolve(document.DOCId, false)
      .then((url) => {
        if (!cancelled) setDocumentUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDocumentUrl(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, document?.DOCId]);

  const showLoading = isLoading || (open && !documentUrl);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="lg:max-w-5xl! h-[80vh] flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-4 border-b">
          <DialogTitle className="flex items-center gap-2">
            {isImage && <Image className="h-5 w-5 text-blue-500" />}
            {isPdf && <FileText className="h-5 w-5 text-red-500" />}
            {document?.DOCOriginalFileName ||
              document?.DOCFileName ||
              "View Document"}{" "}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 w-full h-full min-h-0 bg-muted/20 rounded-md overflow-hidden">
          {showLoading ? (
            <div className="flex items-center justify-center min-h-[400px]">
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Loading document...
                </p>
              </div>
            </div>
          ) : documentUrl ? (
            <iframe
              src={documentUrl}
              className="w-full h-full border-none"
              title="Document Preview"
            />
          ) : (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
              <FileText className="h-12 w-12 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Failed to load document
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
