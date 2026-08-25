import { Skeleton } from "@/components/ui/skeleton";
import { purchaseOrderListPadding } from "./layout/purchase-order-list-layout";
import { cn } from "@/lib/utils";

export function PurchaseOrderTableSkeleton() {
  return (
    <div
      className={cn("space-y-3 py-4", purchaseOrderListPadding.x)}
      aria-busy="true"
      aria-label="Loading purchase orders"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 rounded-lg border border-border p-4"
        >
          <Skeleton className="size-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-56 max-w-full" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <Skeleton className="size-8 rounded-md" />
        </div>
      ))}
    </div>
  );
}
