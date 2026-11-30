"use client";

import { Card, CardContent } from "@/components/ui/card";
import { ErrorBoundary } from "@/components/error-boundary";
import { useLiquidationListParams } from "../hooks/useLiquidationListParams";
import { useLiquidationOrders } from "../hooks/useLiquidations";
import { LiquidationsTable } from "./LiquidationsTable";
import { LiquidationListToolbar } from "./LiquidationListToolbar";
import { LiquidationPageHeader } from "./layout/LiquidationPageHeader";
import { liquidationListPadding } from "./layout/liquidation-list-layout";

export function LiquidationsContent() {
  const {
    currentPage,
    setPage,
    debouncedSearch,
    searchTerm,
    setSearch,
    clearFilters,
    hasActiveFilters,
    sortBy,
    sortOrder,
    handleSort,
  } = useLiquidationListParams();

  const { data, error, isLoading, isFetching } = useLiquidationOrders({
    page: currentPage,
    search: debouncedSearch || undefined,
    sortBy,
    sortOrder,
  });

  if (error) {
    return <ErrorBoundary error={error} entityName="Liquidations" />;
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-8">
      <LiquidationPageHeader
        title="Liquidations"
        description="Settle a lot: what it cost, what it sold for, and the balance"
      />

      <Card className="overflow-hidden border-border shadow-sm">
        <CardContent className="space-y-0 p-0">
          <div
            className={`border-b border-border ${liquidationListPadding.toolbar}`}
          >
            <LiquidationListToolbar
              searchTerm={searchTerm}
              onSearchChange={setSearch}
              onClearFilters={clearFilters}
              hasActiveFilters={hasActiveFilters}
            />
          </div>

          <LiquidationsTable
            purchaseOrders={data?.data ?? []}
            isLoading={isLoading}
            isFetching={isFetching && !isLoading}
            currentPage={currentPage}
            totalPages={data?.pagination.totalPages ?? 1}
            totalItems={data?.pagination.totalItems ?? 0}
            onPageChange={setPage}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={handleSort}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
          />
        </CardContent>
      </Card>
    </div>
  );
}
