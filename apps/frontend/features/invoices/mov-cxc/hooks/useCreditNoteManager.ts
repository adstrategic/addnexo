"use client";

import { useState } from "react";
import { DefaultValues, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  creditNoteFormSchema,
  type CreditNoteFormData,
} from "../schemas/mov-cxc-schema";
import { useRegistrarNotaCredito } from "./useMovCXC";
import { handleMutationError } from "@/lib/errors/handle-error";
import { toast } from "sonner";
import { usePeriod } from "@/lib/context/period-context";

interface UseCreditNoteManagerOptions {
  onAfterSubmit?: () => void;
}

export function useCreditNoteManager(options?: UseCreditNoteManagerOptions) {
  // === UI STATE ===
  const [isOpen, setIsOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [invoiceCreatedAt, setInvoiceCreatedAt] = useState<string | null>(null);

  // === MUTATIONS ===
  const registrarNotaCreditoMutation = useRegistrarNotaCredito();

  // === FORM CONFIGURATION ===
  const { todayIso } = usePeriod();
  const buildDefaultValues = (): DefaultValues<CreditNoteFormData> => ({
    MCNroDocumento: "",
    MCDescripcion: "",
    MCFecha: todayIso(),
  });

  const form = useForm<CreditNoteFormData>({
    resolver: zodResolver(creditNoteFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: buildDefaultValues(),
  });

  // === HANDLERS ===

  // Open modal for a specific invoice
  const open = (invoiceId: number, invoiceCreatedAtDate: string) => {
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
        await registrarNotaCreditoMutation.mutateAsync({
          invoiceId,
          data,
        });

        toast.success("Credit note registered successfully");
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
    isMutating: registrarNotaCreditoMutation.isPending,
  };
}
