import { useEffect, useRef, useCallback } from "react";
import { Control, useWatch } from "react-hook-form";
import type { PurchaseOrderItemsFormValues } from "./usePurchaseOrderItemsForm";

type FieldName = "POUCantidad" | "POUValorUnitario";

interface UseDebouncedFieldUpdateOptions<T = unknown> {
  control: Control<PurchaseOrderItemsFormValues>;
  index: number;
  fieldName: FieldName;
  serverValue: T | undefined;
  itemExistsInDb: boolean;
  onUpdate: (fieldName: FieldName, value: T) => Promise<void>;
  delayMs?: number;
}

/**
 * Hook that watches a form field and triggers an update callback after a debounce delay.
 * Skips update if value hasn't changed from server value or if item doesn't exist in DB.
 */
export function useDebouncedFieldUpdate<T = unknown>({
  control,
  index,
  fieldName,
  serverValue,
  itemExistsInDb,
  onUpdate,
  delayMs = 600,
}: UseDebouncedFieldUpdateOptions<T>) {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastServerValueRef = useRef<T | undefined>(serverValue);
  const isFirstRenderRef = useRef(true);
  // Store onUpdate in a ref to avoid re-triggering effect when callback reference changes
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const currentValue = useWatch({
    control,
    name: `purchaseOrderU.${index}.${fieldName}` as const,
  });

  useEffect(() => {
    lastServerValueRef.current = serverValue;
  }, [serverValue]);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    if (!itemExistsInDb) {
      return;
    }

    const valueToUpdate = currentValue as T;

    if (Number(valueToUpdate) === Number(lastServerValueRef.current)) {
      return;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      onUpdateRef.current(fieldName, valueToUpdate);
      // Do NOT advance lastServerValueRef here. It must only move when
      // `serverValue` (the React Query cache) actually changes — i.e. after a
      // successful optimistic confirm or a rollback. Advancing it on fire
      // would suppress retry after a failed save of the same value.
    }, delayMs);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [currentValue, itemExistsInDb, fieldName, delayMs]);

  const cancelPendingUpdate = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  return { cancelPendingUpdate };
}
