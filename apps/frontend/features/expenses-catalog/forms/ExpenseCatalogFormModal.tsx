"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExpenseCatalogForm } from "./ExpenseCatalogForm";
import { LoadingComponent } from "@/components/loading-component";
import type { UseFormReturn } from "react-hook-form";
import type { ExpenseCatalogFormData } from "../schemas/expenses-catalog-form-schema";
import { ErrorBoundary } from "@/components/error-boundary";
import { cn } from "@/lib/utils";

interface ExpenseCatalogFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  form: UseFormReturn<ExpenseCatalogFormData>;
  onSubmit: (e?: React.BaseSyntheticEvent) => Promise<void>;
  isLoading?: boolean;
  isLoadingExpense?: boolean;
  expenseError?: Error | null;
}

const dialogContentClassName = cn(
  "flex max-h-[90vh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0",
  "sm:max-w-lg",
);

function ExpenseCatalogFormModalBody({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4">
      {children}
    </div>
  );
}

export function ExpenseCatalogFormModal({
  isOpen,
  onClose,
  mode,
  form,
  onSubmit,
  isLoading = false,
  isLoadingExpense = false,
  expenseError = null,
}: ExpenseCatalogFormModalProps) {
  const modalTitle =
    mode === "create" ? "Create New Expense" : "Edit Expense";

  if (expenseError && mode === "edit") {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className={dialogContentClassName}
        >
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle>{modalTitle}</DialogTitle>
          </DialogHeader>
          <ExpenseCatalogFormModalBody>
            <ErrorBoundary
              error={expenseError}
              entityName="Expense"
              url={{
                path: "/expense-catalog",
                displayText: "Back to Expense Catalog",
              }}
            />
          </ExpenseCatalogFormModalBody>
        </DialogContent>
      </Dialog>
    );
  }

  if (isLoadingExpense && mode === "edit") {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          className={dialogContentClassName}
        >
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <DialogTitle>{modalTitle}</DialogTitle>
          </DialogHeader>
          <ExpenseCatalogFormModalBody>
            <LoadingComponent variant="form" rows={3} />
          </ExpenseCatalogFormModalBody>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className={dialogContentClassName}
      >
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{modalTitle}</DialogTitle>
        </DialogHeader>

        <ExpenseCatalogFormModalBody>
          <ExpenseCatalogForm
            form={form}
            mode={mode}
            onSubmit={onSubmit}
            onCancel={onClose}
            isLoading={isLoading}
          />
        </ExpenseCatalogFormModalBody>
      </DialogContent>
    </Dialog>
  );
}
