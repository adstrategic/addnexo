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
import { toDateParam } from "@/lib/date";

interface UseDebitNoteManagerOptions {
  onAfterSubmit?: () => void;
}

export function useDebitNoteManager(options?: UseDebitNoteManagerOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [secuencia, setSecuencia] = useState<number | null>(null);
  const [invoiceCreatedAt, setInvoiceCreatedAt] = useState<string | null>(null);

  const registrarMutation = useRegistrarNotaDebitoPayable();

  const defaultValues: DefaultValues<PayableDebitNoteFormData> = {
    MCPNroDocumento: "",
    MCPDescripcion: "",
    MCPFecha: toDateParam(new Date()),
  };

  const form = useForm<PayableDebitNoteFormData>({
    resolver: zodResolver(payableDebitNoteFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues,
  });

  const open = (invoiceSecuencia: number, invoiceCreatedAtDate: string) => {
    setSecuencia(invoiceSecuencia);
    setInvoiceCreatedAt(invoiceCreatedAtDate);
    form.reset(defaultValues);
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setSecuencia(null);
    setInvoiceCreatedAt(null);
    form.reset(defaultValues);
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
