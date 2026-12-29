"use client";

import { useState } from "react";
import { DefaultValues, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  payableDebitNoteFormSchema,
  type PayableDebitNoteFormData,
} from "../schemas/mov-cxp-schema";
import { useRegistrarNotaDebitoPayable } from "./useMovCXP";
import { handleMutationError } from "@/lib/errors/handle-error";
import { toast } from "sonner";
import { usePeriod } from "@/lib/context/period-context";

interface UseDebitNoteManagerOptions {
  onAfterSubmit?: () => void;
}

export function useDebitNoteManager(options?: UseDebitNoteManagerOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [secuencia, setSecuencia] = useState<number | null>(null);
  const [invoiceCreatedAt, setInvoiceCreatedAt] = useState<string | null>(null);

  const registrarMutation = useRegistrarNotaDebitoPayable();

  const { todayIso } = usePeriod();
  const buildDefaultValues = (): DefaultValues<PayableDebitNoteFormData> => ({
    MCPNroDocumento: "",
    MCPDescripcion: "",
    MCPFecha: todayIso(),
  });

  const form = useForm<PayableDebitNoteFormData>({
    resolver: zodResolver(payableDebitNoteFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: buildDefaultValues(),
  });

  const open = (invoiceSecuencia: number, invoiceCreatedAtDate: string) => {
    setSecuencia(invoiceSecuencia);
    setInvoiceCreatedAt(invoiceCreatedAtDate);
    form.reset(buildDefaultValues());
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setSecuencia(null);
    setInvoiceCreatedAt(null);
    form.reset(buildDefaultValues());
  };

  const onSubmit = form.handleSubmit(async (data) => {
    if (secuencia == null) {
      toast.error("No payable invoice selected");
      return;
    }
    if (invoiceCreatedAt != null && data.MCPFecha < invoiceCreatedAt) {
      form.setError("MCPFecha", {
        message: "Date cannot be before the invoice date",
      });
      return;
    }
    try {
      await registrarMutation.mutateAsync({
        secuencia,
        data,
      });
      toast.success("Debit note registered successfully");
      close();
      options?.onAfterSubmit?.();
    } catch (error) {
      handleMutationError(error, form.setError);
    }
  });

  return {
    isOpen,
    open,
    close,
    invoiceCreatedAt,
    form,
    onSubmit,
    isMutating: registrarMutation.isPending,
  };
}
