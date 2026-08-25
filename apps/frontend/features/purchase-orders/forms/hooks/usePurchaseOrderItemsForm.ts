import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import type { PurchaseOrderItem } from "../../schemas/purchase-order-schema";
import type { PurchaseOrderResponse } from "../../schemas/purchase-order-response.schema";
import {
  serverItemToFormItem,
  serverItemsToFormItems,
} from "../../lib/purchase-order-mappers";

export type PurchaseOrderItemsFormValues = {
  purchaseOrderU: PurchaseOrderItem[];
};

const emptyDraftItem = (): PurchaseOrderItem => ({
  POUInvcaruniId: null,
  POUCatalogoGastosId: null,
  POUDescripcion: "",
  POUCantidad: 1,
  POUValorUnitario: 0,
});

interface UsePurchaseOrderItemsFormProps {
  purchaseOrder?: PurchaseOrderResponse;
}

/**
 * Items table form — separate from header form.
 * Rows sync from server query data; drafts (no POUId) stay local until saved via API.
 */
export function usePurchaseOrderItemsForm({
  purchaseOrder,
}: UsePurchaseOrderItemsFormProps) {
  const form = useForm<PurchaseOrderItemsFormValues>({
    defaultValues: { purchaseOrderU: [] },
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "purchaseOrderU",
  });

  useEffect(() => {
    if (!purchaseOrder?.purchaseOrderU) return;

    const serverItems = purchaseOrder.purchaseOrderU;
    const serverMap = new Map(serverItems.map((i) => [i.POUId, i]));
    const currentRows = form.getValues("purchaseOrderU") ?? [];

    if (!currentRows.length) {
      replace(serverItemsToFormItems(serverItems));
      return;
    }

    // Reseed only when the set of persisted items changed (added/removed). Pure
    // value edits (the per-field autosave) trigger a refetch too, but rebuilding
    // the field array on those would reset the row the user is actively editing
    // and steal input focus. In that case the form already holds the latest
    // values locally, so we leave it untouched.
    const currentServerIds = currentRows
      .map((row) => row.POUId)
      .filter((id): id is number => id != null);

    const sameServerItemSet =
      currentServerIds.length === serverMap.size &&
      currentServerIds.every((id) => serverMap.has(id));

    if (sameServerItemSet) {
      return;
    }

    let merged = currentRows.filter(
      (row) => row.POUId == null || serverMap.has(row.POUId),
    );
    merged = merged.map((row) =>
      row.POUId != null && serverMap.has(row.POUId)
        ? serverItemToFormItem(serverMap.get(row.POUId)!)
        : row,
    );

    for (const id of serverMap.keys()) {
      if (!merged.some((m) => m.POUId === id)) {
        merged.push(serverItemToFormItem(serverMap.get(id)!));
      }
    }

    replace(merged);
  }, [purchaseOrder, replace, form]);

  const appendDraftRow = () => append(emptyDraftItem());

  return {
    form,
    fields,
    appendDraftRow,
    remove,
  };
}
