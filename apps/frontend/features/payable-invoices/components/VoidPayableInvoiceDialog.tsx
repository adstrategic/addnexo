"use client";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface VoidPayableInvoiceDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  invoiceNumber: number;
  isVoiding?: boolean;
}

export function VoidPayableInvoiceDialog({
  isOpen,
  onClose,
  onConfirm,
  invoiceNumber,
  isVoiding = false,
}: VoidPayableInvoiceDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Void payable invoice</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to void payable invoice #{invoiceNumber}? This
            action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isVoiding}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isVoiding}
          >
            {isVoiding ? "Voiding…" : "Void invoice"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
