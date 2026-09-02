"use client";

import { useEffect, useState } from "react";
import { type DefaultValues, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  expenseCatalogFormSchema,
  type ExpenseCatalogFormData,
  type UpdateExpenseCatalogFormData,
  transformFromApiFormat,
} from "../schemas/expenses-catalog-form-schema";
import { useExpenseCatalogBySequence } from "./useExpenseCatalogs";
import { useExpenseCatalogActions } from "./useExpenseCatalogActions";
import { useDirtyFields } from "@/hooks/useDirtyValues";
import { useFormScroll } from "@/hooks/useFormScroll";
import { handleMutationError } from "@/lib/errors/handle-error";

interface UseExpenseCatalogManagerOptions {
  onAfterSubmit?: () => void;
}

export function useExpenseCatalogManager(
  options?: UseExpenseCatalogManagerOptions,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [expenseSequence, setExpenseSequence] = useState<number | null>(null);

  const {
    data: existingExpense,
    isLoading: isLoadingExpense,
    error: expenseError,
  } = useExpenseCatalogBySequence(
    expenseSequence,
    mode === "edit" && !!expenseSequence,
  );

  const defaultValues: DefaultValues<ExpenseCatalogFormData> = {
    CGDescripcion: "",
    CGPrecioPublico: 0,
  };

  const form = useForm<ExpenseCatalogFormData>({
    resolver: zodResolver(expenseCatalogFormSchema),
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues,
  });
  const actions = useExpenseCatalogActions(form.setError);

  useEffect(() => {
    if (mode === "edit" && existingExpense) {
      form.reset(transformFromApiFormat(existingExpense));
    }
  }, [existingExpense, mode, form]);

  const { getDirtyValues } = useDirtyFields(form);
  const { scrollToField } = useFormScroll();

  const openCreate = () => {
    setMode("create");
    setExpenseSequence(null);
    form.reset(defaultValues);
    setIsOpen(true);
  };

  const openEdit = (sequence: number) => {
    setMode("edit");
    setExpenseSequence(sequence);
    setIsOpen(true);
  };

  const close = () => {
    setIsOpen(false);
    setExpenseSequence(null);
  };

  const onSuccessCallback = () => {
    close();
    options?.onAfterSubmit?.();
  };

  const onSubmit = form.handleSubmit(
    (data) => {
      if (mode === "edit") {
        if (!existingExpense) {
          handleMutationError(new Error("No expense data loaded"));
          return;
        }
        const dirtyData = getDirtyValues(data) as UpdateExpenseCatalogFormData;
        actions.handleUpdate(existingExpense.CGId, dirtyData, {
          onSuccess: onSuccessCallback,
        });
      } else {
        actions.handleCreate(data, { onSuccess: onSuccessCallback });
      }
    },
    (errors) => {
      const firstErrorField = Object.keys(errors)[0];
      if (firstErrorField) {
        scrollToField(firstErrorField);
      }
    },
  );

  return {
    isOpen,
    mode,
    openCreate,
    openEdit,
    close,
    expense: existingExpense,
    isLoadingExpense,
    expenseError,
    form,
    onSubmit,
    isMutating: actions.isMutating,
  };
}
