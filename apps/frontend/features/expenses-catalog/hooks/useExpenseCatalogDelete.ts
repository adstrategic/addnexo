"use client";

import { useState } from "react";
import { useExpenseCatalogActions } from "./useExpenseCatalogActions";

interface UseExpenseCatalogDeleteOptions {
  onAfterDelete?: () => void;
}

export function useExpenseCatalogDelete(
  options?: UseExpenseCatalogDeleteOptions,
) {
  const actions = useExpenseCatalogActions();

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<{
    id: number;
    description: string;
  } | null>(null);

  const openDeleteModal = (id: number, description: string) => {
    setExpenseToDelete({ id, description });
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setExpenseToDelete(null);
  };

  const handleDeleteConfirm = () => {
    if (!expenseToDelete) return;
    actions.handleDelete(expenseToDelete.id, {
      onSuccess: () => {
        closeDeleteModal();
        options?.onAfterDelete?.();
      },
    });
  };

  return {
    isDeleteModalOpen,
    expenseToDelete,
    openDeleteModal,
    closeDeleteModal,
    handleDeleteConfirm,
    isDeleting: actions.isDeleting,
  };
}
