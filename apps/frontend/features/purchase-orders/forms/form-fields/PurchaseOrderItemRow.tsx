"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  FieldArrayWithId,
  useWatch,
  useFormContext,
  Controller,
  type UseFormSetError,
} from "react-hook-form";
import { TableCell, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Trash2, Loader2, Check } from "lucide-react";
import { z } from "zod";
import { purchaseOrderItemSchema } from "../../schemas/purchase-order-schema";
import type { PurchaseOrderItemResponse } from "../../schemas/purchase-order-response.schema";
import type { PurchaseOrderItemsFormValues } from "../hooks/usePurchaseOrderItemsForm";
import { ProductoSelector } from "@/components/shared/selectors/ProductoSelector";
import { useDebouncedFieldUpdate } from "../hooks/useDebouncedFieldUpdate";
import {
  useAddPurchaseOrderItem,
  useUpdatePurchaseOrderItem,
  useDeletePurchaseOrderItem,
  purchaseOrderKeys,
} from "../../hooks/usePurchaseOrders";
import { useQueryClient } from "@tanstack/react-query";
import { NumericFormat } from "react-number-format";
import { toast } from "sonner";
import { Field, FieldError } from "@/components/ui/field";
import { ApiError } from "@/lib/errors/handler";
import { purchaseOrderUtils } from "../../lib/utils";
import { formatearMoneda } from "@/lib/utils";
import type { Producto } from "@/features/catalog";

/**
 * Applies a server error to the correct row field. When the API error carries a
 * `fields` map, each key is mapped to its indexed form path. Falls back to
 * `fallbackField` when no field map is present.
 */
function applyItemServerError(
  error: unknown,
  setError: UseFormSetError<PurchaseOrderItemsFormValues>,
  index: number,
  fallbackField: string,
  fallbackMessage: string,
): string {
  const message =
    (error instanceof Error ? error.message : undefined) ?? fallbackMessage;
  const fields = error instanceof ApiError ? error.fields : undefined;

  if (fields && Object.keys(fields).length > 0) {
    for (const [fieldName, messages] of Object.entries(fields)) {
      setError(`purchaseOrderU.${index}.${fieldName}` as never, {
        type: "server",
        message: messages[0] ?? message,
      });
    }
  } else {
    setError(`purchaseOrderU.${index}.${fallbackField}` as never, {
      type: "server",
      message,
    });
  }

  return message;
}

interface PurchaseOrderItemRowProps {
  orderId: number;
  orderTipo: "MAIN" | "SECONDARY";
  field: FieldArrayWithId<PurchaseOrderItemsFormValues, "purchaseOrderU", "id">;
  index: number;
  onRemove: (index: number) => void;
  details?: PurchaseOrderItemResponse[];
  existingItem?: PurchaseOrderItemResponse;
  paisId?: number;
}

export function PurchaseOrderItemRow({
  orderId,
  orderTipo,
  field,
  index,
  onRemove,
  details,
  existingItem: existingItemProp,
  paisId,
}: PurchaseOrderItemRowProps) {
  const queryClient = useQueryClient();
  const secuencia = orderId;
  const form = useFormContext<PurchaseOrderItemsFormValues>();
  const { control, setValue, getValues } = form;

  const existingItem = existingItemProp ?? details?.[index];
  const isMain = orderTipo === "MAIN";

  const cantidad = useWatch({
    control,
    name: `purchaseOrderU.${index}.POUCantidad`,
  });
  const precioUnitario = useWatch({
    control,
    name: `purchaseOrderU.${index}.POUValorUnitario`,
  });
  const descripcion = useWatch({
    control,
    name: `purchaseOrderU.${index}.POUDescripcion`,
  });

  const itemExistsInDb = !!existingItem?.POUId;

  const [isAddingItem, setIsAddingItem] = useState(false);
  const [updatingFields, setUpdatingFields] = useState<Set<string>>(new Set());

  /** Which autosave field currently has focus — used to avoid overwriting mid-type. */
  const focusedFieldRef = useRef<"POUCantidad" | "POUValorUnitario" | null>(
    null,
  );

  const addItemMutation = useAddPurchaseOrderItem();
  const updateItemMutation = useUpdatePurchaseOrderItem();
  const deleteItemMutation = useDeletePurchaseOrderItem();

  /**
   * Sync POUCantidad / POUValorUnitario from the React Query cache into the form,
   * but never overwrite the field the user is currently focused on. Covers both
   * optimistic confirm (server items written to cache) and rollback (snapshot
   * restored) without stealing caret/focus.
   */
  useEffect(() => {
    if (!itemExistsInDb || !existingItem) return;

    if (
      focusedFieldRef.current !== "POUCantidad" &&
      existingItem.POUCantidad !== undefined &&
      Number(cantidad) !== Number(existingItem.POUCantidad)
    ) {
      setValue(
        `purchaseOrderU.${index}.POUCantidad`,
        existingItem.POUCantidad,
        {
          shouldDirty: false,
        },
      );
    }

    if (
      focusedFieldRef.current !== "POUValorUnitario" &&
      existingItem.POUValorUnitario !== undefined &&
      Number(precioUnitario) !== Number(existingItem.POUValorUnitario)
    ) {
      setValue(
        `purchaseOrderU.${index}.POUValorUnitario`,
        existingItem.POUValorUnitario,
        { shouldDirty: false },
      );
    }
  }, [
    itemExistsInDb,
    existingItem?.POUCantidad,
    existingItem?.POUValorUnitario,
    cantidad,
    precioUnitario,
    index,
    setValue,
    existingItem,
  ]);

  const reconcileFieldFromCache = useCallback(
    (fieldName: "POUCantidad" | "POUValorUnitario") => {
      if (!existingItem) return;
      const serverValue = existingItem[fieldName];
      if (serverValue === undefined) return;
      setValue(`purchaseOrderU.${index}.${fieldName}`, serverValue, {
        shouldDirty: false,
      });
    },
    [existingItem, index, setValue],
  );

  const validateField = useCallback((fieldName: string, value: unknown) => {
    try {
      const fieldSchema =
        purchaseOrderItemSchema.shape[
          fieldName as keyof typeof purchaseOrderItemSchema.shape
        ];
      if (!fieldSchema) return { success: true as const, data: value };

      return fieldSchema.safeParse(value);
    } catch (error) {
      return { success: false as const, error };
    }
  }, []);

  const handleProductSelect = useCallback(
    async (producto: Producto) => {
      if (!producto?.CKId) return;

      const precio = Number(producto.CKPrecioPublico) || 0;
      const description = producto.CKDescripcion ?? "";

      setValue(`purchaseOrderU.${index}.POUValorUnitario`, precio, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue(`purchaseOrderU.${index}.POUDescripcion`, description, {
        shouldDirty: true,
      });

      setIsAddingItem(true);
      try {
        const currentCantidad = cantidad || 1;

        await addItemMutation.mutateAsync({
          secuencia,
          itemData: {
            POUInvcaruniId: producto.CKId,
            POUCatalogoGastosId: null,
            POUDescripcion: description,
            POUCantidad: currentCantidad,
            POUValorUnitario: precio,
          },
        });

        await queryClient.invalidateQueries({
          queryKey: purchaseOrderKeys.detail(secuencia),
        });

        // Retire the local draft so the merge effect does not duplicate rows.
        onRemove(index);

        toast.success("Item added", {
          description: "Product has been added to the purchase order",
        });
      } catch (error: unknown) {
        const errorMessage = applyItemServerError(
          error,
          form.setError,
          index,
          "POUInvcaruniId",
          "Failed to add item",
        );
        toast.error("Error adding item", {
          description: errorMessage,
        });
      } finally {
        setIsAddingItem(false);
      }
    },
    [
      setValue,
      index,
      cantidad,
      addItemMutation,
      secuencia,
      queryClient,
      form,
      onRemove,
    ],
  );

  const handleSecondaryAdd = useCallback(async () => {
    if (itemExistsInDb || isMain) return;

    const row = getValues(`purchaseOrderU.${index}`);
    const desc = (row.POUDescripcion ?? "").trim();
    const price = row.POUValorUnitario;

    if (!desc || price == null || Number.isNaN(Number(price))) {
      return;
    }

    setIsAddingItem(true);
    try {
      await addItemMutation.mutateAsync({
        secuencia,
        itemData: {
          POUInvcaruniId: null,
          POUCatalogoGastosId: null,
          POUDescripcion: desc,
          POUCantidad: null,
          POUValorUnitario: Number(price),
        },
      });

      await queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(secuencia),
      });

      onRemove(index);

      toast.success("Item added", {
        description: "Service line has been added to the purchase order",
      });
    } catch (error: unknown) {
      const errorMessage = applyItemServerError(
        error,
        form.setError,
        index,
        "POUDescripcion",
        "Failed to add item",
      );
      toast.error("Error adding item", {
        description: errorMessage,
      });
    } finally {
      setIsAddingItem(false);
    }
  }, [
    itemExistsInDb,
    isMain,
    getValues,
    index,
    addItemMutation,
    secuencia,
    queryClient,
    onRemove,
    form,
  ]);

  const handleFieldUpdate = useCallback(
    async (
      fieldName: "POUCantidad" | "POUValorUnitario" | "POUDescripcion",
      newValue: unknown,
    ) => {
      if (!itemExistsInDb || !existingItem?.POUId) return;

      if (newValue === "" || newValue === null || newValue === undefined) {
        return;
      }

      const validation = validateField(fieldName, newValue);
      if (!validation.success) {
        const errorMessage =
          validation.error instanceof z.ZodError
            ? validation.error.issues[0]?.message || "Invalid value"
            : "Invalid value";

        form.setError(`purchaseOrderU.${index}.${fieldName}` as never, {
          type: "validation",
          message: errorMessage,
        });
        return;
      }

      form.clearErrors(`purchaseOrderU.${index}.${fieldName}` as never);

      const parsedValue = validation.data;

      if (fieldName === "POUCantidad") {
        if (!parsedValue || Number(parsedValue) <= 0) return;
      }

      if (fieldName === "POUValorUnitario") {
        if (
          parsedValue === undefined ||
          parsedValue === null ||
          Number.isNaN(Number(parsedValue))
        ) {
          return;
        }
      }

      const serverValue = existingItem[fieldName as keyof typeof existingItem];
      if (serverValue === parsedValue) return;

      setUpdatingFields((prev) => new Set(prev).add(fieldName));

      try {
        await updateItemMutation.mutateAsync({
          secuencia,
          itemId: existingItem.POUId,
          updateData: { [fieldName]: parsedValue },
        });

        form.clearErrors(`purchaseOrderU.${index}.${fieldName}` as never);

        // Cache is updated optimistically by useUpdatePurchaseOrderItem —
        // no detail invalidation (would reseed the form and steal focus).
      } catch (error: unknown) {
        const errorMessage = applyItemServerError(
          error,
          form.setError,
          index,
          fieldName,
          "Failed to update field",
        );

        toast.error("Error updating field", {
          description: errorMessage,
        });
      } finally {
        setUpdatingFields((prev) => {
          const next = new Set(prev);
          next.delete(fieldName);
          return next;
        });
      }
    },
    [
      itemExistsInDb,
      existingItem,
      validateField,
      updateItemMutation,
      secuencia,
      form,
      index,
    ],
  );

  const handleDebouncedUpdate = useCallback(
    async (fieldName: "POUCantidad" | "POUValorUnitario", value: unknown) => {
      await handleFieldUpdate(fieldName, value);
    },
    [handleFieldUpdate],
  );

  useDebouncedFieldUpdate({
    control,
    index,
    fieldName: "POUCantidad",
    serverValue: existingItem?.POUCantidad,
    itemExistsInDb,
    onUpdate: handleDebouncedUpdate,
    delayMs: 600,
  });

  useDebouncedFieldUpdate({
    control,
    index,
    fieldName: "POUValorUnitario",
    serverValue: existingItem?.POUValorUnitario,
    itemExistsInDb,
    onUpdate: handleDebouncedUpdate,
    delayMs: 600,
  });

  const handleDelete = useCallback(async () => {
    if (!itemExistsInDb || !existingItem?.POUId) {
      onRemove(index);
      return;
    }

    try {
      await deleteItemMutation.mutateAsync({
        secuencia,
        itemId: existingItem.POUId,
      });

      await queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(secuencia),
      });

      toast.success("Item deleted", {
        description: "Item has been removed from the purchase order",
      });
    } catch (error: unknown) {
      toast.error("Error deleting item", {
        description:
          error instanceof Error ? error.message : "Failed to delete item",
      });
    }
  }, [
    itemExistsInDb,
    existingItem,
    deleteItemMutation,
    secuencia,
    queryClient,
    onRemove,
    index,
  ]);

  const isFieldUpdating = (fieldName: string) => updatingFields.has(fieldName);
  const showEditableFields = itemExistsInDb;
  const lineAmount = purchaseOrderUtils.lineAmount({
    POUCantidad: isMain ? cantidad : null,
    POUValorUnitario: precioUnitario,
  });

  const productLabel =
    (existingItem?.invcaruni as { CKDescripcion?: string } | null | undefined)
      ?.CKDescripcion ||
    existingItem?.POUDescripcion ||
    "Unknown Product";

  const canSaveSecondaryDraft =
    !itemExistsInDb &&
    !isMain &&
    Boolean((descripcion ?? "").trim()) &&
    precioUnitario != null &&
    !Number.isNaN(Number(precioUnitario));

  return (
    <TableRow key={field.id}>
      <TableCell>
        {isMain ? (
          itemExistsInDb ? (
            <div className="flex items-center gap-2">
              {productLabel}
              {isAddingItem && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
          ) : (
            <Controller
              control={control}
              name={`purchaseOrderU.${index}.POUInvcaruniId`}
              render={({ field: controllerField }) => (
                <ProductoSelector
                  showLabel={false}
                  field={{
                    value: controllerField.value ?? undefined,
                    onChange: controllerField.onChange,
                  }}
                  initialProduct={null}
                  onProductSelect={handleProductSelect}
                  paisId={paisId}
                />
              )}
            />
          )
        ) : (
          <Controller
            control={control}
            name={`purchaseOrderU.${index}.POUDescripcion`}
            render={({ field: controllerField, fieldState }) => (
              <Field>
                <div className="flex items-center gap-2">
                  <Input
                    {...controllerField}
                    value={controllerField.value ?? ""}
                    placeholder="Service description..."
                    disabled={isAddingItem}
                    onBlur={async () => {
                      controllerField.onBlur();
                      if (itemExistsInDb) {
                        await handleFieldUpdate(
                          "POUDescripcion",
                          controllerField.value,
                        );
                      } else {
                        await handleSecondaryAdd();
                      }
                    }}
                  />
                  {!itemExistsInDb && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!canSaveSecondaryDraft || isAddingItem}
                      onClick={handleSecondaryAdd}
                      title="Save item"
                    >
                      {isAddingItem ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </Button>
                  )}
                </div>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        )}
      </TableCell>

      <TableCell>
        {isMain && showEditableFields ? (
          <Controller
            control={control}
            name={`purchaseOrderU.${index}.POUCantidad`}
            render={({ field: controllerField, fieldState }) => (
              <Field>
                <div className="relative">
                  <NumericFormat
                    value={controllerField.value ?? ""}
                    onValueChange={(values) => {
                      controllerField.onChange(values.floatValue ?? null);
                    }}
                    onFocus={() => {
                      focusedFieldRef.current = "POUCantidad";
                    }}
                    onBlur={() => {
                      focusedFieldRef.current = null;
                      controllerField.onBlur();
                      // Only pull cache after a rejected save; otherwise a
                      // pending debounced edit would be wiped before it fires.
                      const state = form.getFieldState(
                        `purchaseOrderU.${index}.POUCantidad`,
                      );
                      if (state.error?.type === "server") {
                        reconcileFieldFromCache("POUCantidad");
                        form.clearErrors(`purchaseOrderU.${index}.POUCantidad`);
                      }
                    }}
                    placeholder="0,00"
                    thousandSeparator="."
                    decimalSeparator=","
                    decimalScale={2}
                    customInput={Input}
                  />
                  {isFieldUpdating("POUCantidad") && (
                    <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin" />
                  )}
                </div>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        ) : (
          <div className="text-sm text-muted-foreground">
            {isMain ? "-" : "—"}
          </div>
        )}
      </TableCell>

      <TableCell>
        {showEditableFields || !isMain ? (
          <Controller
            control={control}
            name={`purchaseOrderU.${index}.POUValorUnitario`}
            render={({ field: controllerField, fieldState }) => (
              <Field>
                <div className="relative">
                  <NumericFormat
                    value={controllerField.value ?? ""}
                    onValueChange={(values) => {
                      controllerField.onChange(values.floatValue ?? null);
                    }}
                    onFocus={() => {
                      if (itemExistsInDb) {
                        focusedFieldRef.current = "POUValorUnitario";
                      }
                    }}
                    onBlur={async () => {
                      focusedFieldRef.current = null;
                      controllerField.onBlur();
                      if (!itemExistsInDb && !isMain) {
                        await handleSecondaryAdd();
                        return;
                      }
                      const state = form.getFieldState(
                        `purchaseOrderU.${index}.POUValorUnitario`,
                      );
                      if (state.error?.type === "server") {
                        reconcileFieldFromCache("POUValorUnitario");
                        form.clearErrors(
                          `purchaseOrderU.${index}.POUValorUnitario`,
                        );
                      }
                    }}
                    placeholder="0,00"
                    disabled={isAddingItem}
                    thousandSeparator="."
                    decimalSeparator=","
                    decimalScale={2}
                    prefix="$"
                    customInput={Input}
                  />
                  {isFieldUpdating("POUValorUnitario") && (
                    <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin" />
                  )}
                </div>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        ) : (
          <div className="text-sm text-muted-foreground">-</div>
        )}
      </TableCell>

      <TableCell>
        <div className="text-sm font-medium">
          {itemExistsInDb || (!isMain && canSaveSecondaryDraft)
            ? formatearMoneda(lineAmount)
            : "-"}
        </div>
      </TableCell>

      <TableCell>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleDelete}
          disabled={deleteItemMutation.isPending}
        >
          {deleteItemMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4 text-destructive" />
          )}
        </Button>
      </TableCell>
    </TableRow>
  );
}
