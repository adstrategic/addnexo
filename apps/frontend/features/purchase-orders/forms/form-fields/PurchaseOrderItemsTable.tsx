"use client";

import type { FieldArrayWithId } from "react-hook-form";
import { useWatch, useFormContext } from "react-hook-form";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PurchaseOrderItemResponse } from "../../schemas/purchase-order-response.schema";
import type { PurchaseOrderItemsFormValues } from "../hooks/usePurchaseOrderItemsForm";
import { PurchaseOrderItemRow } from "./PurchaseOrderItemRow";

interface PurchaseOrderItemsTableProps {
  orderId: number;
  orderTipo: "MAIN" | "SECONDARY";
  fields: FieldArrayWithId<
    PurchaseOrderItemsFormValues,
    "purchaseOrderU",
    "id"
  >[];
  onRemove: (index: number) => void;
  details?: PurchaseOrderItemResponse[];
  paisId?: number;
}

export function PurchaseOrderItemsTable({
  orderId,
  orderTipo,
  fields,
  onRemove,
  details,
  paisId,
}: PurchaseOrderItemsTableProps) {
  const { control } = useFormContext<PurchaseOrderItemsFormValues>();
  const formItems = useWatch({ control, name: "purchaseOrderU" });
  const isMain = orderTipo === "MAIN";

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[280px]">
              {isMain ? "Product" : "Description"}
            </TableHead>
            <TableHead className="w-[120px]">Quantity</TableHead>
            <TableHead className="w-[140px]">Unit Price</TableHead>
            <TableHead className="w-[140px]">Line Amount</TableHead>
            <TableHead className="w-[80px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fields.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={5}
                className="text-center text-muted-foreground"
              >
                No items added yet
              </TableCell>
            </TableRow>
          ) : (
            fields.map((field, index) => {
              const formRow = formItems?.[index];
              const existingItem: PurchaseOrderItemResponse | undefined =
                formRow?.POUId != null
                  ? details?.find((d) => d.POUId === formRow.POUId)
                  : undefined;
              const stableKey = existingItem?.POUId
                ? `item-${existingItem.POUId}`
                : field.id;

              return (
                <PurchaseOrderItemRow
                  key={stableKey}
                  orderId={orderId}
                  orderTipo={orderTipo}
                  field={field}
                  index={index}
                  onRemove={onRemove}
                  details={details}
                  existingItem={existingItem}
                  paisId={paisId}
                />
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
