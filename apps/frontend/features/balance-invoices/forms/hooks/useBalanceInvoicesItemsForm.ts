import { useEffect, useMemo } from "react";
import { useForm, useFieldArray, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  balanceExceedsTotalMessage,
  balanceInvoiceItemFormSchema,
} from "../../schemas/BalanceInvoicesSchema";
import type { Factura } from "../../schemas/BalanceInvoicesResponseSchema";

import { serverItemsToFormItems } from "../../lib/BalanceInvoicesMappers";

interface UseBalanceInvoicesItemsFormProps {
  dbItems?: Factura["facturau"]; // Items guardados en DB (de React Query)
  enabled?: boolean; // Solo habilitar cuando header esté creado
  FGValorTotal?: number; // Total amount from header form for validation
}

// Schema factory para validar items con FGValorTotal
const createItemsFormSchema = (FGValorTotal?: number) => {
  const baseSchema = z.object({
    items: z
      .array(balanceInvoiceItemFormSchema)
      .min(1, "At least one item is required")
      .max(1, "Manual invoices can only have 1 item"), // Para facturas manuales
  });

  // Add validation that each item's FUVrUnitario is less than FGValorTotal.
  // The rule itself lives in `balanceExceedsTotalMessage` because the row's
  // autosave gate applies the same check before firing a save.
  if (FGValorTotal !== undefined && FGValorTotal !== null) {
    return baseSchema.superRefine((data, ctx) => {
      data.items.forEach((item, index) => {
        const message = balanceExceedsTotalMessage(
          item.FUVrUnitario,
          FGValorTotal,
        );
        if (message) {
          ctx.addIssue({
            code: "custom",
            message,
            path: ["items", index, "FUVrUnitario"],
          });
        }
      });
    });
  }

  return baseSchema;
};

// Type will be inferred from the schema created by the factory
export type ItemsFormData = {
  items: Array<{
    /** Form-only row identity; present once the row is persisted. */
    FUId?: number;
    FUInvcaruniId: number;
    FUVrUnitario: number;
  }>;
};

/**
 * Hook independiente para gestionar el formulario de items.
 * Separado completamente del formulario del header.
 *
 * Solo posee el estado del formulario: cada fila guarda su propio campo
 * (debounce + mutación optimista) desde `BalanceInvoiceItemRow`.
 */
export function useBalanceInvoicesItemsForm({
  dbItems,
  enabled = true,
  FGValorTotal,
}: UseBalanceInvoicesItemsFormProps) {
  // Create schema with FGValorTotal validation
  const itemsFormSchema = useMemo(
    () => createItemsFormSchema(FGValorTotal),
    [FGValorTotal],
  );

  // Inicializar formulario INDEPENDIENTE
  const form = useForm<ItemsFormData>({
    resolver: zodResolver(itemsFormSchema) as Resolver<ItemsFormData>,
    mode: "onChange", // Validar en tiempo real
    defaultValues: {
      items: [],
    },
  });

  // Re-validate when FGValorTotal changes
  useEffect(() => {
    if (FGValorTotal !== undefined && FGValorTotal !== null) {
      form.trigger("items");
    }
  }, [FGValorTotal, form]);

  // Field array para items
  const { fields, replace } = useFieldArray({
    control: form.control,
    name: "items",
  });

  // Sincronizar con items de DB cuando cambian
  useEffect(() => {
    if (!enabled) return;

    const serverItems = dbItems ?? [];
    const currentRows = form.getValues("items") ?? [];

    if (serverItems.length === 0) {
      // Guarded: an unconditional replace([]) would re-run on every dbItems
      // identity change, even when the form is already empty.
      if (currentRows.length > 0) replace([]);
      return;
    }

    if (!currentRows.length) {
      replace(serverItemsToFormItems(serverItems));
      return;
    }

    // Reseed only when the SET of persisted items changed. Pure value edits
    // (per-field autosave) also update the detail cache, but rebuilding the
    // field array on those would reset the row the user is actively editing and
    // steal input focus. Value reconciliation is handled focus-aware in the row.
    //
    // Note: unlike dispatch-orders, there is no `merged` reconciliation step
    // here. That feature preserves local draft rows (DOUId == null); balance
    // invoices have no add-item UI and therefore no drafts, so a plain replace
    // on genuine change is correct. Do not "restore parity" by adding one.
    const serverIds = new Set(serverItems.map((item) => item.FUId));
    const currentServerIds = currentRows
      .map((row) => row.FUId)
      .filter((id): id is number => id != null);

    const sameServerItemSet =
      currentServerIds.length === serverIds.size &&
      currentServerIds.every((id) => serverIds.has(id));

    if (sameServerItemSet) return;

    replace(serverItemsToFormItems(serverItems));
  }, [dbItems, enabled, replace, form]);

  return {
    form,
    fields,
    errors: form.formState.errors,
    isValid: form.formState.isValid,
  };
}
