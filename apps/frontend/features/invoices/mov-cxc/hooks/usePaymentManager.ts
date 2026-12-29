"use client";

import { useState } from "react";
import { DefaultValues, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  paymentFormSchema,
  type PaymentFormData,
} from "../schemas/mov-cxc-schema";
import type { TipoPago } from "../../schemas/invoices-response.schema";
import { useRegistrarPago } from "./useMovCXC";
import { handleMutationError } from "@/lib/errors/handle-error";
import { toast } from "sonner";
import { usePeriod } from "@/lib/context/period-context";

interface UsePaymentManagerOptions {
  onAfterSubmit?: () => void;
}

export function usePaymentManager(options?: UsePaymentManagerOptions) {
  // === UI STATE ===
  const [isOpen, setIsOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [invoiceCreatedAt, setInvoiceCreatedAt] = useState<string | null>(null);

  // === MUTATIONS ===
  const registrarPagoMutation = useRegistrarPago();

  // === FORM CONFIGURATION ===
  const { todayIso } = usePeriod();
  const buildDefaultValues = (): DefaultValues<PaymentFormData> => ({
    MCTipoPago: "CONTADO",
    MCNroDocumento: "",
    MCDescripcion: "",
    MCFecha: todayIso(),
    walletDetails: undefined,
    creditCardDetails: undefined,
    transferDetails: undefined,
    checkDetails: undefined,
  });

  const form = useForm<PaymentFormData>({
    resolver: zodResolver(paymentFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: buildDefaultValues(),
  });

  // === HANDLERS ===

  // Open modal for a specific invoice (invoicePaymentType defaults the payment type selector)
  const open = (
    invoiceId: number,
    invoiceCreatedAtDate: string,
    invoicePaymentType?: TipoPago,
  ) => {
    setInvoiceId(invoiceId);
    setInvoiceCreatedAt(invoiceCreatedAtDate);
    const defaults = buildDefaultValues();
    form.reset({
      ...defaults,
      MCTipoPago: invoicePaymentType ?? defaults.MCTipoPago,
    });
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
        await registrarPagoMutation.mutateAsync({
          invoiceId,
          data,
        });

        toast.success("Payment registered successfully");
        close();
        options?.onAfterSubmit?.();
      } catch (error) {
        handleMutationError(error, form.setError);
      }
    },
    (errors) => {
      console.log(errors);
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
    isMutating: registrarPagoMutation.isPending,
  };
}
