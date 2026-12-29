"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  creditNoteWithReturnFormSchema,
  type CreditNoteWithReturnFormData,
} from "../schemas/mov-cxc-schema";
import { useRegistrarNotaCreditoConDevolucion } from "./useMovCXC";
import { handleMutationError } from "@/lib/errors/handle-error";
import { toast } from "sonner";
import { usePeriod } from "@/lib/context/period-context";

interface UseCreditNoteWithReturnManagerOptions {
  onAfterSubmit?: () => void;
}

export function useCreditNoteWithReturnManager(
  options?: UseCreditNoteWithReturnManagerOptions,
) {
  // === UI STATE ===
  const [isOpen, setIsOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [invoiceCreatedAt, setInvoiceCreatedAt] = useState<string | null>(null);

  // A return puts goods back into inventory: only in the current, open
  // period (the server enforces the same rule).
  const { inventoryWritable, inventoryReadOnlyReason, todayIso } =
    usePeriod();

  // === MUTATIONS ===
  const registrarNotaCreditoConDevolucionMutation =
    useRegistrarNotaCreditoConDevolucion();

  // === FORM CONFIGURATION ===
  const buildDefaultValues = (): CreditNoteWithReturnFormData => ({
    MCNroDocumento: "",
    MCDescripcion: "",
    MCFecha: todayIso(),
    items: [],
  });

  const form = useForm<CreditNoteWithReturnFormData>({
    resolver: zodResolver(creditNoteWithReturnFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: buildDefaultValues(),
  });

  // === HANDLERS ===

  // Open modal for a specific invoice
  const open = (invoiceId: number, invoiceCreatedAtDate: string) => {
    if (!inventoryWritable) {
      toast.error("Inventory returns are unavailable in this period", {
        description: inventoryReadOnlyReason ?? undefined,
      });
      return;
    }
    setInvoiceId(invoiceId);
    setInvoiceCreatedAt(invoiceCreatedAtDate);
    form.reset(buildDefaultValues());
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setInvoiceId(null);
    setInvoiceCreatedAt(null);
    form.reset(buildDefaultValues());
  };

  // Form submission
  const onSubmit = form.handleSubmit(
    async (data) => {
      if (!invoiceId) {
        toast.error("No invoice selected");
        return;
      }

      if (invoiceCreatedAt != null && data.MCFecha < invoiceCreatedAt) {
        form.setError("MCFecha", {
          message: "Date cannot be before the invoice creation date",
        });
        return;
      }

      try {
        await registrarNotaCreditoConDevolucionMutation.mutateAsync({
          invoiceId,
          data,
        });

        toast.success("Credit note with return registered successfully");
        close();
        options?.onAfterSubmit?.();
      } catch (error) {
        handleMutationError(error, form.setError);
      }
    },
    (errors) => {
      // Scroll to first error field if needed
      const firstErrorField = Object.keys(errors)[0];
      if (firstErrorField) {
        const element = document.querySelector(
          `[name="${firstErrorField}"]`,
        ) as HTMLElement;
        element?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
  );

  return {
    // Modal state
    isOpen,
    open,
    close,
    invoiceId,
    invoiceCreatedAt,

    // Form
    form,
    onSubmit,
    isMutating: registrarNotaCreditoConDevolucionMutation.isPending,
  };
}
