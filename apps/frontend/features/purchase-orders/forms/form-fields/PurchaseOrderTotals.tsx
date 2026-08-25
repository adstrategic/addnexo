"use client";

import { useMemo } from "react";
import type { PurchaseOrderResponse } from "../../schemas/purchase-order-response.schema";
import { purchaseOrderUtils } from "../../lib/utils";
import { formatearMoneda } from "@/lib/utils";

interface PurchaseOrderTotalsProps {
  purchaseOrder?: PurchaseOrderResponse;
}

export function PurchaseOrderTotals({
  purchaseOrder,
}: PurchaseOrderTotalsProps) {
  const negotiatedTotal = useMemo(
    () => purchaseOrderUtils.itemsTotal(purchaseOrder?.purchaseOrderU),
    [purchaseOrder?.purchaseOrderU],
  );

  return (
    <div className="space-y-2">
      <div className="flex justify-between border-t pt-2">
        <span className="font-semibold text-base">Negotiated Total:</span>
        <span className="font-bold text-lg">
          {formatearMoneda(negotiatedTotal)}
        </span>
      </div>
    </div>
  );
}
