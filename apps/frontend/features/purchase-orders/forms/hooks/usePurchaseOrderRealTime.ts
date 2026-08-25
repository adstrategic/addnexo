import { useState, useEffect, useMemo } from "react";
import { usePurchaseOrder } from "../../hooks/usePurchaseOrders";

interface UsePurchaseOrderRealTimeProps {
  mode: "create" | "edit" | "issue";
  sequence?: number;
}

export function usePurchaseOrderRealTime({
  mode,
  sequence,
}: UsePurchaseOrderRealTimeProps) {
  const [isHeaderCreated, setIsHeaderCreated] = useState(
    mode === "edit" || mode === "issue",
  );
  const [currentOrderId, setCurrentOrderId] = useState<number | null>(
    mode === "edit" || mode === "issue" ? (sequence ?? null) : null,
  );

  const purchaseOrderQueryEdit = usePurchaseOrder(
    mode === "edit" || mode === "issue" ? (sequence ?? 0) : 0,
    mode === "edit" || mode === "issue",
  );

  const purchaseOrderQueryCreate = usePurchaseOrder(
    currentOrderId || 0,
    mode === "create" ? !!currentOrderId : false,
  );

  const purchaseOrder = useMemo(() => {
    if (mode === "edit" || mode === "issue") {
      return purchaseOrderQueryEdit.data;
    }
    return purchaseOrderQueryCreate.data;
  }, [mode, purchaseOrderQueryEdit.data, purchaseOrderQueryCreate.data]);

  const isLoading = useMemo(() => {
    if (mode === "edit" || mode === "issue") {
      return purchaseOrderQueryEdit.isLoading;
    }
    return purchaseOrderQueryCreate.isLoading;
  }, [
    mode,
    purchaseOrderQueryEdit.isLoading,
    purchaseOrderQueryCreate.isLoading,
  ]);

  const isError = useMemo(() => {
    if (mode === "edit" || mode === "issue") {
      return purchaseOrderQueryEdit.isError;
    }
    return purchaseOrderQueryCreate.isError;
  }, [mode, purchaseOrderQueryEdit.isError, purchaseOrderQueryCreate.isError]);

  const error = useMemo(() => {
    if (mode === "edit" || mode === "issue") {
      return purchaseOrderQueryEdit.error;
    }
    return purchaseOrderQueryCreate.error;
  }, [mode, purchaseOrderQueryEdit.error, purchaseOrderQueryCreate.error]);

  useEffect(() => {
    if ((mode === "edit" || mode === "issue") && purchaseOrder) {
      setCurrentOrderId(purchaseOrder.POGOrgSecuencia);
      setIsHeaderCreated(true);
    }
  }, [mode, purchaseOrder]);

  return {
    purchaseOrder,
    isLoading,
    isError,
    error,
    isHeaderCreated,
    currentOrderId,
  };
}
