"use client";

import type { FieldArrayWithId } from "react-hook-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { PurchaseOrderItemsTable } from "./PurchaseOrderItemsTable";
import type { PurchaseOrderItem } from "../../schemas/purchase-order-schema";
import type {
  PurchaseOrderItemResponse,
  PurchaseOrderTipo,
} from "../../schemas/purchase-order-response.schema";

interface PurchaseOrderItemsSectionProps {
  orderId: number;
  orderTipo: PurchaseOrderTipo;
  fields: FieldArrayWithId<
    { purchaseOrderU: PurchaseOrderItem[] },
    "purchaseOrderU",
    "id"
  >[];
  details?: PurchaseOrderItemResponse[];
  onAppend: () => void;
  onRemove: (index: number) => void;
  /** Supplier origin country — restricts the product list for MAIN orders. */
  paisId?: number;
}

export function PurchaseOrderItemsSection({
  orderId,
  orderTipo,
  fields,
  details,
  onAppend,
  onRemove,
  paisId,
}: PurchaseOrderItemsSectionProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Purchase Order Items</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={onAppend}>
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <PurchaseOrderItemsTable
          orderId={orderId}
          orderTipo={orderTipo}
          fields={fields}
          onRemove={onRemove}
          details={details}
          paisId={paisId}
        />
      </CardContent>
    </Card>
  );
}
