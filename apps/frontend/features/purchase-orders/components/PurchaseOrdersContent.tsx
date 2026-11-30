"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { usePurchaseOrders } from "../hooks/usePurchaseOrders";
import { usePurchaseOrderDelete } from "../hooks/usePurchaseOrderDelete";
import {
  purchaseOrderTabToEstado,
  usePurchaseOrderListParams,
} from "../hooks/usePurchaseOrderListParams";
import { PurchaseOrdersTable } from "./PurchaseOrdersTable";
import { PurchaseOrderListToolbar } from "./PurchaseOrderListToolbar";
import { PurchaseOrderActions } from "./PurchaseOrderActions";
import { PurchaseOrderStatusTabs } from "./PurchaseOrderStatusTabs";
import { PurchaseOrderPageHeader } from "./layout/PurchaseOrderPageHeader";
import { purchaseOrderListPadding } from "./layout/purchase-order-list-layout";
import { ErrorBoundary } from "@/components/error-boundary";
import { EntityDeleteModal } from "@/components/shared/EntityDeleteModal";

export function PurchaseOrdersContent() {
  const {
    currentPage,
    setPage,
    debouncedSearch,
    searchTerm,
    setSearch,
    selectedTab,
    setTab,
    clearFilters,
    hasActiveFilters,
    sortBy,
    sortOrder,
    handleSort,
  } = usePurchaseOrderListParams();

  const purchaseOrderDelete = usePurchaseOrderDelete();

  const isAllTab = selectedTab === "all";
  const isDraftTab = selectedTab === "draft";
  const isIssuedTab = selectedTab === "issued";

  const {
    data: allData,
    error: allError,
    isLoading: isLoadingAll,
    isFetching: isFetchingAll,
  } = usePurchaseOrders({
    page: currentPage,
    search: debouncedSearch,
    sortBy,
    sortOrder,
    enabled: isAllTab,
  });

  const {
    data: draftData,
    error: draftError,
    isLoading: isLoadingDraft,
    isFetching: isFetchingDraft,
  } = usePurchaseOrders({
    page: currentPage,
    estado: purchaseOrderTabToEstado("draft"),
    search: debouncedSearch,
    sortBy,
    sortOrder,
    enabled: isDraftTab,
  });

  const {
    data: issuedData,
    error: issuedError,
    isLoading: isLoadingIssued,
    isFetching: isFetchingIssued,
  } = usePurchaseOrders({
    page: currentPage,
    estado: purchaseOrderTabToEstado("issued"),
    search: debouncedSearch,
    sortBy,
    sortOrder,
    enabled: isIssuedTab,
  });

  const activeData = isAllTab
    ? allData
    : isDraftTab
      ? draftData
      : issuedData;

  const activeIsLoading = isAllTab
    ? isLoadingAll
    : isDraftTab
      ? isLoadingDraft
      : isLoadingIssued;

  const activeIsFetching = isAllTab
    ? isFetchingAll
    : isDraftTab
      ? isFetchingDraft
      : isFetchingIssued;

  const activeError = isAllTab
    ? allError
    : isDraftTab
      ? draftError
      : issuedError;

  if (activeError) {
    return <ErrorBoundary error={activeError} entityName="Purchase Orders" />;
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-8">
      <PurchaseOrderPageHeader
        title="Purchase Orders"
        description="Manage supplier orders from draft through issue"
        actions={<PurchaseOrderActions />}
      />

      <Card className="overflow-hidden border-border shadow-sm">
        <CardContent className="space-y-0 p-0">
          <div
            className={`border-b border-border ${purchaseOrderListPadding.toolbar}`}
          >
            <PurchaseOrderListToolbar
              searchTerm={searchTerm}
              onSearchChange={setSearch}
              onClearFilters={clearFilters}
              hasActiveFilters={hasActiveFilters}
            />
          </div>

          <Tabs className="w-full" value={selectedTab} onValueChange={setTab}>
            <div
              className={`overflow-x-auto border-b border-border ${purchaseOrderListPadding.toolbar}`}
            >
              <PurchaseOrderStatusTabs />
            </div>

            <TabsContent value={selectedTab} className="mt-0 p-0">
              <PurchaseOrdersTable
                purchaseOrders={activeData?.data ?? []}
                isLoading={activeIsLoading}
                isFetching={activeIsFetching && !activeIsLoading}
                currentPage={currentPage}
                totalPages={activeData?.pagination.totalPages ?? 1}
                totalItems={activeData?.pagination.totalItems ?? 0}
                onPageChange={setPage}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={clearFilters}
                onDelete={({ sequence, number }) =>
                  purchaseOrderDelete.openDeleteModal(sequence, number)
                }
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <EntityDeleteModal
        isOpen={purchaseOrderDelete.isDeleteModalOpen}
        onClose={purchaseOrderDelete.closeDeleteModal}
        onConfirm={purchaseOrderDelete.handleDeleteConfirm}
        entity="purchase order"
        entityName={`Purchase Order #${purchaseOrderDelete.purchaseOrderAEliminar?.number ?? ""}`}
        isDeleting={purchaseOrderDelete.isDeleting}
      />
    </div>
  );
}
