"use client";

import { useState } from "react";
import { usePurchaseOrderActions } from "./usePurchaseOrderActions";

interface UsePurchaseOrderDeleteOptions {
  onAfterDelete?: () => void;
}

export function usePurchaseOrderDelete(
  options?: UsePurchaseOrderDeleteOptions,
) {
  const actions = usePurchaseOrderActions();

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [purchaseOrderAEliminar, setPurchaseOrderAEliminar] = useState<{
    sequence: number;
    number: number;
  } | null>(null);

  const openDeleteModal = (sequence: number, number: number) => {
    setPurchaseOrderAEliminar({ sequence, number });
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setPurchaseOrderAEliminar(null);
  };

  const handleDeleteConfirm = () => {
    if (!purchaseOrderAEliminar) return;
    actions.handleDelete(purchaseOrderAEliminar.sequence, {
      onSuccess: () => {
        closeDeleteModal();
        options?.onAfterDelete?.();
      },
    });
  };

  return {
    isDeleteModalOpen,
    purchaseOrderAEliminar,
    openDeleteModal,
    closeDeleteModal,
    handleDeleteConfirm,
    isDeleting: actions.isDeleting,
  };
}
