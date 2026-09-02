import { Calculator, ClipboardList, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

interface LiquidationEmptyStateProps {
  hasFilters: boolean;
  onClearFilters?: () => void;
}

/**
 * A liquidation is never created directly — it is derived from a MAIN purchase
 * order — so the unfiltered state points at the purchasing module rather than
 * offering a "create" action.
 */
export function LiquidationEmptyState({
  hasFilters,
  onClearFilters,
}: LiquidationEmptyStateProps) {
  if (hasFilters) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center"
        role="status"
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <SearchX className="size-6 text-muted-foreground" aria-hidden />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-medium text-foreground">
            No liquidations match your search
          </h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            Try a different purchase order number or supplier name.
          </p>
        </div>
        {onClearFilters ? (
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center"
      role="status"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
        <Calculator className="size-6 text-primary" aria-hidden />
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-medium text-foreground">
          Nothing to liquidate yet
        </h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          Issue a main purchase order and register its receptions to settle the
          lot here.
        </p>
      </div>
      <Button asChild variant="outline">
        <Link href="/purchase-orders">
          <ClipboardList className="mr-2 size-4" aria-hidden />
          Go to purchase orders
        </Link>
      </Button>
    </div>
  );
}
