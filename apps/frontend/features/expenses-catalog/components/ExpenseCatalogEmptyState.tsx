import { Receipt, Plus, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ExpenseCatalogEmptyStateProps {
  hasFilters: boolean;
  onClearFilters?: () => void;
  onCreate?: () => void;
}

export function ExpenseCatalogEmptyState({
  hasFilters,
  onClearFilters,
  onCreate,
}: ExpenseCatalogEmptyStateProps) {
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
            No expenses match your search
          </h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            Try a different description.
          </p>
        </div>
        {onClearFilters ? (
          <Button variant="outline" onClick={onClearFilters}>
            Clear search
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
        <Receipt className="size-6 text-primary" aria-hidden />
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-medium text-foreground">
          No expenses yet
        </h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          Add your first expense to use on secondary purchase order lines
          (freight, customs, inspection).
        </p>
      </div>
      {onCreate ? (
        <Button onClick={onCreate}>
          <Plus className="mr-2 size-4" aria-hidden />
          New Expense
        </Button>
      ) : null}
    </div>
  );
}
