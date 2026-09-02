import Link from "next/link";
import { FileText, Plus, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PayableInvoiceEmptyStateProps {
  hasFilters: boolean;
  onClearFilters?: () => void;
}

export function PayableInvoiceEmptyState({
  hasFilters,
  onClearFilters,
}: PayableInvoiceEmptyStateProps) {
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
            No payable invoices match your filters
          </h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            Try a different invoice number, supplier, or date range.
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
        <FileText className="size-6 text-primary" aria-hidden />
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-medium text-foreground">
          No payable invoices yet
        </h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          Register a supplier invoice against a purchase order to start tracking
          what you owe.
        </p>
      </div>
      <Button asChild>
        <Link href="/payable-invoices/register">
          <Plus className="mr-2 size-4" aria-hidden />
          Register Invoice
        </Link>
      </Button>
    </div>
  );
}
