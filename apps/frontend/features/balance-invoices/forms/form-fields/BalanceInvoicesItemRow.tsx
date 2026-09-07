"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import {
  Controller,
  FieldArrayWithId,
  useFormContext,
  useWatch,
  type UseFormSetError,
} from "react-hook-form";

import { TableCell, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import type { ServerBalanceInvoicesItem } from "../../schemas/BalanceInvoicesResponseSchema";
import {
  balanceExceedsTotalMessage,
  saldosFacturaItemSchema,
} from "../../schemas/BalanceInvoicesSchema";
import { useUpdateBalanceInvoiceItem } from "../../hooks/useBalanceInvoices";
import { ItemsFormData } from "../hooks/useBalanceInvoicesItemsForm";
import { useDebouncedFieldUpdate } from "../hooks/useDebouncedFieldUpdate";
import { NumericFormat } from "react-number-format";
import { numericFormatSelectAllIfZero } from "@/lib/numeric-format";
import { Field, FieldError } from "@/components/ui/field";
import { ApiError } from "@/lib/errors/handler";

type AutosaveField = "FUVrUnitario";

/**
 * Applies a server error to the correct row field. When the API error carries a
 * `fields` map (e.g. a rejected price → { FUVrUnitario }), each key is mapped to
 * its indexed form path so the message lands on that input. Falls back to
 * `fallbackField` when no field map is present. Returns the resolved message.
 */
function applyItemServerError(
  error: unknown,
  setError: UseFormSetError<ItemsFormData>,
  index: number,
  fallbackField: string,
  fallbackMessage: string,
): string {
  const message =
    (error instanceof Error ? error.message : undefined) ?? fallbackMessage;
  const fields = error instanceof ApiError ? error.fields : undefined;

  if (fields && Object.keys(fields).length > 0) {
    for (const [fieldName, messages] of Object.entries(fields)) {
      setError(`items.${index}.${fieldName}` as never, {
        type: "server",
        message: messages[0] ?? message,
      });
    }
  } else {
    setError(`items.${index}.${fallbackField}` as never, {
      type: "server",
      message,
    });
  }

  return message;
}

interface BalanceInvoiceItemRowProps {
  index: number;
  field: FieldArrayWithId<ItemsFormData, "items", "id">;
  facturaId: number | null;
  /** Resolved by FUId from the parent, so row order need not match server order */
  existingItem?: ServerBalanceInvoicesItem;
  FGValorTotal?: number; // Total amount from header form for validation
}

/**
 * Componente simplificado para item de factura manual
 * Solo permite 1 item del grupo 999, cantidad siempre es 1 (read-only)
 * Usa el formulario de items independiente (ItemsFormData)
 *
 * El precio se guarda solo (debounce) sin perder el foco del input: la mutación
 * parchea la caché de forma optimista y nunca invalida el detalle.
 */
export function BalanceInvoiceItemRow({
  index,
  field,
  facturaId,
  existingItem,
  FGValorTotal,
}: BalanceInvoiceItemRowProps) {
  const form = useFormContext<ItemsFormData>(); // Formulario de items, no del header
  const { control, setValue } = form;
  const itemExistsInDb = !!existingItem?.FUId;

  /** Which autosave field currently has focus — used to avoid overwriting mid-type. */
  const focusedFieldRef = useRef<AutosaveField | null>(null);
  const [updatingFields, setUpdatingFields] = useState<Set<string>>(new Set());

  const updateItemMutation = useUpdateBalanceInvoiceItem();

  const precioUnitario = useWatch({
    control,
    name: `items.${index}.FUVrUnitario`,
  });

  /**
   * Sync FUVrUnitario from the React Query cache into the form, but never
   * overwrite the field the user is currently focused on. Covers both optimistic
   * confirm (server item written to cache) and rollback (snapshot restored)
   * without stealing caret/focus.
   */
  useEffect(() => {
    if (!itemExistsInDb || !existingItem) return;
    if (focusedFieldRef.current === "FUVrUnitario") return;
    if (existingItem.FUVrUnitario === undefined) return;
    if (Number(precioUnitario) === Number(existingItem.FUVrUnitario)) return;

    setValue(`items.${index}.FUVrUnitario`, Number(existingItem.FUVrUnitario), {
      shouldDirty: false,
    });
  }, [itemExistsInDb, existingItem, precioUnitario, index, setValue]);

  const reconcileFieldFromCache = useCallback(
    (fieldName: AutosaveField) => {
      if (!existingItem) return;
      const serverValue = existingItem[fieldName];
      if (serverValue === undefined) return;
      setValue(`items.${index}.${fieldName}`, Number(serverValue), {
        shouldDirty: false,
      });
    },
    [existingItem, index, setValue],
  );

  /**
   * Field-scoped save. Validates only the changed field — the full-form
   * resolver would refuse to save whenever any unrelated row state is invalid,
   * and re-runs on every debounce tick.
   */
  const handleFieldUpdate = useCallback(
    async (fieldName: AutosaveField, newValue: unknown) => {
      if (!facturaId || !existingItem?.FUId) return;

      // Check for empty value explicitly (to prevent Zod coercing "" to 0)
      if (newValue === "" || newValue === null || newValue === undefined)
        return;

      const path = `items.${index}.${fieldName}` as const;

      // 1. Intrinsic field rule, from the single field's schema.
      const parsed =
        saldosFacturaItemSchema.shape.FUVrUnitario.safeParse(newValue);
      if (!parsed.success) {
        form.setError(path, {
          type: "validation",
          message: parsed.error.issues[0]?.message ?? "Invalid value",
        });
        return;
      }
      const value = parsed.data;

      // 2. Cross-field rule — not expressible on the field schema alone. Checked
      // synchronously here rather than read off form state, which would race the
      // async resolver.
      const crossFieldMessage = balanceExceedsTotalMessage(value, FGValorTotal);
      if (crossFieldMessage) {
        form.setError(path, { type: "validation", message: crossFieldMessage });
        return;
      }

      form.clearErrors(path);

      // 3. Skip if value actually matches the confirmed server value.
      if (Number(existingItem.FUVrUnitario) === value) return;

      setUpdatingFields((prev) => new Set(prev).add(fieldName));

      try {
        await updateItemMutation.mutateAsync({
          facturaId,
          itemId: existingItem.FUId,
          updateData: { FUVrUnitario: value },
        });

        form.clearErrors(path);
        // Cache is updated optimistically by useUpdateBalanceInvoiceItem —
        // no detail invalidation (would reseed the form and steal focus).
      } catch (error) {
        // Land the error on the field the server attributed it to, falling back
        // to the field being edited when no field map is present.
        const errorMessage = applyItemServerError(
          error,
          form.setError,
          index,
          fieldName,
          "Failed to update item",
        );

        toast.error("Error updating item", { description: errorMessage });
      } finally {
        setUpdatingFields((prev) => {
          const next = new Set(prev);
          next.delete(fieldName);
          return next;
        });
      }
    },
    [facturaId, existingItem, FGValorTotal, form, index, updateItemMutation],
  );

  const handleDebouncedUpdate = useCallback(
    async (fieldName: AutosaveField, value: unknown) => {
      await handleFieldUpdate(fieldName, value);
    },
    [handleFieldUpdate],
  );

  useDebouncedFieldUpdate<ItemsFormData>({
    control,
    index,
    fieldName: "FUVrUnitario",
    serverValue: existingItem?.FUVrUnitario,
    itemExistsInDb,
    onUpdate: handleDebouncedUpdate,
    delayMs: 600,
    fieldPath: `items.${index}.FUVrUnitario`,
  });

  const isFieldUpdating = (fieldName: string) => updatingFields.has(fieldName);

  return (
    <TableRow key={field.id}>
      {/* Product Field */}
      <TableCell>
        <div className="flex items-center gap-2">
          {existingItem?.invcaruni?.CKDescripcion || "Unknown Product"}
        </div>
      </TableCell>

      {/* Quantity Field - Read-only, always 1 */}
      <TableCell>
        <div className="flex items-center">
          <Input
            value={1}
            readOnly
            disabled
            className="w-20 bg-muted"
            type="number"
          />
        </div>
      </TableCell>

      {/* Price Field */}
      <TableCell>
        <Controller
          control={control}
          name={`items.${index}.FUVrUnitario`}
          render={({ field: controllerField, fieldState }) => {
            // numericFormatSelectAllIfZero supplies its own onFocus — compose
            // with it rather than letting spread order silently drop either
            // focus tracking or select-all-if-zero.
            const selectAllProps = numericFormatSelectAllIfZero(
              controllerField.value,
            );

            return (
              <Field>
                <div className="relative">
                  <NumericFormat
                    {...selectAllProps}
                    value={controllerField.value}
                    onValueChange={(values) => {
                      controllerField.onChange(values.floatValue ?? null);
                    }}
                    onFocus={(e) => {
                      focusedFieldRef.current = "FUVrUnitario";
                      selectAllProps.onFocus(e);
                    }}
                    onBlur={() => {
                      focusedFieldRef.current = null;
                      controllerField.onBlur();
                      // Only pull cache after a rejected save; otherwise a pending
                      // debounced edit would be wiped before it fires.
                      const state = form.getFieldState(
                        `items.${index}.FUVrUnitario`,
                      );
                      if (state.error?.type === "server") {
                        reconcileFieldFromCache("FUVrUnitario");
                        form.clearErrors(`items.${index}.FUVrUnitario`);
                      }
                    }}
                    placeholder="0,00"
                    thousandSeparator="."
                    decimalSeparator=","
                    decimalScale={2}
                    prefix="$"
                    customInput={Input}
                  />
                  {isFieldUpdating("FUVrUnitario") && (
                    <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin" />
                  )}
                </div>
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            );
          }}
        />
      </TableCell>
    </TableRow>
  );
}
