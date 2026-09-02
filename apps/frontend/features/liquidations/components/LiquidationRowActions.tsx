"use client";

import Link from "next/link";
import { Calculator, Eye, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PurchaseOrderListItem } from "@/features/purchase-orders/schemas/purchase-order-response.schema";

interface LiquidationRowActionsProps {
  purchaseOrder: PurchaseOrderListItem;
}

export function LiquidationRowActions({
  purchaseOrder,
}: LiquidationRowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 cursor-pointer">
          <MoreHorizontal className="size-4" />
          <span className="sr-only">
            Open actions for purchase order {purchaseOrder.POGNro}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/liquidations/${purchaseOrder.POGOrgSecuencia}`}>
            <Calculator className="mr-2 size-4" aria-hidden />
            Liquidate
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/purchase-orders/${purchaseOrder.POGOrgSecuencia}`}>
            <Eye className="mr-2 size-4" aria-hidden />
            View purchase order
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
