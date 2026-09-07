"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ServerBalanceInvoicesItem } from "../../schemas/BalanceInvoicesResponseSchema";
import { BalanceInvoiceItemRow } from "./BalanceInvoicesItemRow";
import type { ItemsFormData } from "../hooks/useBalanceInvoicesItemsForm";
import { useFormContext, useWatch, type FieldArrayWithId } from "react-hook-form";

interface BalanceInvoicesItemsTableProps {
  facturaId: number | null;
  fields: FieldArrayWithId<ItemsFormData, "items", "id">[];
  dbItems?: ServerBalanceInvoicesItem[];
  FGValorTotal?: number;
}

export function BalanceInvoicesItemsTable({
  facturaId,
  fields,
  dbItems,
  FGValorTotal,
}: BalanceInvoicesItemsTableProps) {
  const { control } = useFormContext<ItemsFormData>();
  const formItems = useWatch({ control, name: "items" });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Product (Group 999)</TableHead>
          <TableHead>Quantity</TableHead>
          <TableHead>Balance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.length === 0 ? (
          <TableRow>
            <TableCell
              colSpan={3}
              className="text-center text-muted-foreground py-6"
            >
              No items added yet
            </TableCell>
          </TableRow>
        ) : (
          fields.map((field, index) => {
            // Resolve by FUId, not array position, so a row can never autosave
            // into a different item's id if form and server order diverge.
            const formRow = formItems?.[index];
            const existingItem =
              formRow?.FUId != null
                ? dbItems?.find((item) => item.FUId === formRow.FUId)
                : undefined;
            // useFieldArray regenerates `field.id` on every replace(); keying on
            // the server id keeps persisted rows mounted across a reseed.
            const stableKey = existingItem?.FUId
              ? `item-${existingItem.FUId}`
              : field.id;

            return (
              <BalanceInvoiceItemRow
                key={stableKey}
                index={index}
                field={field}
                facturaId={facturaId}
                existingItem={existingItem}
                FGValorTotal={FGValorTotal}
              />
            );
          })
        )}
      </TableBody>
    </Table>
  );
}
