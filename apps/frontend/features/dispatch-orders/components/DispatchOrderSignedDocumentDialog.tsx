"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUploadSignedDocument } from "../hooks/useDispatchOrderDocuments";
import { DispatchOrderDocumentUpload } from "./DispatchOrderDocumentUpload";

interface DispatchOrderSignedDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dispatchOrderSequence: number;
  dispatchOrderNumber: number;
}

/** Uploads the signed proof of delivery of an order dispatched without it. */
export function DispatchOrderSignedDocumentDialog({
  open,
  onOpenChange,
  dispatchOrderSequence,
  dispatchOrderNumber,
}: DispatchOrderSignedDocumentDialogProps) {
  const [files, setFiles] = useState<File[]>([]);
  const upload = useUploadSignedDocument();

  const close = () => {
    setFiles([]);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (upload.isPending) return;
        if (!next) setFiles([]);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload signed document</DialogTitle>
          <DialogDescription>
            The signed proof of delivery of dispatch order #
            {dispatchOrderNumber}. The order&apos;s status doesn&apos;t change.
          </DialogDescription>
        </DialogHeader>

        <DispatchOrderDocumentUpload
          files={files}
          onFilesChange={setFiles}
          disabled={upload.isPending}
        />

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={upload.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={upload.isPending || files.length === 0}
            onClick={() =>
              upload.mutate(
                { files, sequence: dispatchOrderSequence },
                { onSuccess: close },
              )
            }
          >
            {upload.isPending && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            )}
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
