"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ErrorBoundary } from "@/components/error-boundary";
import type { SupplierResponse } from "@/features/suppliers";
import { usePayableInvoices } from "../hooks/usePayableInvoices";
import { usePayableInvoiceListParams } from "../hooks/usePayableInvoiceListParams";
import { PayableInvoicesTable } from "./PayableInvoicesTable";
import { PayableInvoiceFilter } from "./PayableInvoiceFilter";
import { PayableInvoiceActions } from "./PayableInvoiceActions";
import { PayableInvoiceStatusTabs } from "./PayableInvoiceStatusTabs";
import { PayableInvoicePageHeader } from "./layout/PayableInvoicePageHeader";
import { payableInvoiceListPadding } from "./layout/payable-invoice-list-layout";

export function PayableInvoicesContent() {
  const {
    currentPage,
    setPage,
    debouncedSearch,
    searchTerm,
    setSearch,
    selectedTab,
    setTab,
    dateRange,
    dateFrom,
    dateTo,
    setDateRange,
    sortBy,
    sortOrder,
    handleSort,
    clearFilters,
    hasActiveFilters,
  } = usePayableInvoiceListParams();

  // Supplier filter is a full entity (the combobox needs its description), so
  // it lives in local state rather than the URL.
  const [supplier, setSupplier] = useState<SupplierResponse | null>(null);

  // The supplier lives outside the URL, so it has to join the URL-derived
  // filter state for the toolbar and empty-state affordances to be accurate.
  const anyFilterActive = hasActiveFilters || supplier != null;

  const handleClearFilters = () => {
    setSupplier(null);
    clearFilters();
  };

  const sharedParams = {
    page: currentPage,
    search: debouncedSearch || undefined,
    proveedorId: supplier?.MPId,
    dateFrom: dateFrom,
    dateTo: dateTo,
    sortBy,
    sortOrder,
  };

  const isAllTab = selectedTab === "all";
  const isActiveTab = selectedTab === "active";
  const isPaidTab = selectedTab === "paid";
  const isVoidedTab = selectedTab === "voided";

  const {
    data: allData,
    error: allError,
    isLoading: isLoadingAll,
    isFetching: isFetchingAll,
  } = usePayableInvoices({ ...sharedParams, enabled: isAllTab });

  const {
    data: activeData,
    error: activeError,
    isLoading: isLoadingActive,
    isFetching: isFetchingActive,
  } = usePayableInvoices({
    ...sharedParams,
    estado: "ACTIVE",
    enabled: isActiveTab,
  });

  const {
    data: paidData,
    error: paidError,
    isLoading: isLoadingPaid,
    isFetching: isFetchingPaid,
  } = usePayableInvoices({
    ...sharedParams,
    estado: "PAID",
    enabled: isPaidTab,
  });

  const {
    data: voidedData,
    error: voidedError,
    isLoading: isLoadingVoided,
    isFetching: isFetchingVoided,
  } = usePayableInvoices({
    ...sharedParams,
    estado: "VOIDED",
    enabled: isVoidedTab,
  });

  const tabData = isAllTab
    ? allData
    : isActiveTab
      ? activeData
      : isPaidTab
        ? paidData
        : voidedData;

  const tabIsLoading = isAllTab
    ? isLoadingAll
    : isActiveTab
      ? isLoadingActive
      : isPaidTab
        ? isLoadingPaid
        : isLoadingVoided;

  const tabIsFetching = isAllTab
    ? isFetchingAll
    : isActiveTab
      ? isFetchingActive
      : isPaidTab
        ? isFetchingPaid
        : isFetchingVoided;

  const tabError = isAllTab
    ? allError
    : isActiveTab
      ? activeError
      : isPaidTab
        ? paidError
        : voidedError;

  if (tabError) {
    return <ErrorBoundary error={tabError} entityName="Payable Invoices" />;
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-8">
      <PayableInvoicePageHeader
        title="Payable Invoices"
        description="Supplier invoices you need to pay, registered against purchase orders"
        actions={<PayableInvoiceActions />}
      />

      <Card className="overflow-hidden border-border shadow-sm">
        <CardContent className="space-y-0 p-0">
          <div
            className={`border-b border-border ${payableInvoiceListPadding.toolbar}`}
          >
            <PayableInvoiceFilter
              searchTerm={searchTerm}
              onSearchChange={setSearch}
              dateRange={dateRange}
              onDateRangeChange={(from, to) => setDateRange(from, to)}
              supplier={supplier}
              onSupplierChange={(next) => {
                setSupplier(next);
                setPage(1);
              }}
            />
          </div>

          <Tabs className="w-full" value={selectedTab} onValueChange={setTab}>
            <div
              className={`overflow-x-auto border-b border-border ${payableInvoiceListPadding.toolbar}`}
            >
              <PayableInvoiceStatusTabs />
            </div>

            <TabsContent value={selectedTab} className="mt-0 p-0">
              <PayableInvoicesTable
                invoices={tabData?.data ?? []}
                isLoading={tabIsLoading}
                isFetching={tabIsFetching && !tabIsLoading}
                currentPage={currentPage}
                totalPages={tabData?.pagination.totalPages ?? 1}
                totalItems={tabData?.pagination.totalItems ?? 0}
                onPageChange={setPage}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
                hasActiveFilters={anyFilterActive}
                onClearFilters={handleClearFilters}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
