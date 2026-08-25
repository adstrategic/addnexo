import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import Link from "next/link";

export function PurchaseOrderActions() {
  return (
    <Button asChild className="w-full cursor-pointer sm:w-auto">
      <Link href="/purchase-orders/create">
        <Plus className="mr-2 size-4" aria-hidden />
        <span className="sm:inline">New Purchase Order</span>
      </Link>
    </Button>
  );
}
