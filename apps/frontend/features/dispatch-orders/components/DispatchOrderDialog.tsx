"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useDispatchOrderWithFiles } from "../hooks/useDispatchOrderDocuments";
import { DispatchOrderDocumentUpload } from "./DispatchOrderDocumentUpload";

interface DispatchOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dispatchOrderSequence: number;
  onSuccess?: () => void;
}

export function DispatchOrderDialog({
  open,
  onOpenChange,
  dispatchOrderSequence,
  onSuccess,
}: DispatchOrderDialogProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [skipSignedDocument, setSkipSignedDocument] = useState(false);
  const dispatchMutation = useDispatchOrderWithFiles();
  const pending = dispatchMutation.isPending;

  const reset = () => {
    setFiles([]);
    setSkipSignedDocument(false);
  };

  const handleSubmit = async () => {
    try {
      await dispatchMutation.mutateAsync({
        sequence: dispatchOrderSequence,
        files: skipSignedDocument ? [] : files,
        skipSignedDocument,
      });
      if (skipSignedDocument) {
        toast.info("Signed document pending", {
          description:
            "Upload it from the order when you have it. The order shows a reminder until then.",
        });
      }
      reset();
      onOpenChange(false);
      onSuccess?.();
    } catch {
      // useDispatchOrderWithFiles already shows the error.
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dispatch Order</DialogTitle>
          <DialogDescription>
            Dispatching takes the inventory out of the warehouse and releases
            this order&apos;s reservations. Upload the signed proof of delivery,
            or continue without it and upload it later.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-4 rounded-md border p-3">
          <Label
            htmlFor="skip-signed-document"
            className="cursor-pointer text-sm font-normal"
          >
            Continue without uploading the signed document
          </Label>
          <Switch
            id="skip-signed-document"
            checked={skipSignedDocument}
            onCheckedChange={setSkipSignedDocument}
            disabled={pending}
          />
        </div>

        <div className="py-2">
          {skipSignedDocument ? (
            <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="size-5 shrink-0" aria-hidden />
              <p>
                The signed document is still pending. You can upload it later
                from the order&apos;s page; the order is flagged as &quot;Signed
                document missing&quot; until you do.
              </p>
            </div>
          ) : (
            <DispatchOrderDocumentUpload
              files={files}
              onFilesChange={setFiles}
              disabled={pending}
            />
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              reset();
              onOpenChange(false);
            }}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={pending || (!skipSignedDocument && files.length === 0)}
          >
            {pending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Dispatching...
              </>
            ) : (
              "Dispatch Order"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
