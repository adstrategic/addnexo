"use client";

import { Card, CardContent } from "@/components/ui/card";
import { useExpenseCatalogs } from "../hooks/useExpenseCatalogs";
import { useExpenseCatalogManager } from "../hooks/useExpenseCatalogManager";
import { useExpenseCatalogDelete } from "../hooks/useExpenseCatalogDelete";
import { useExpenseCatalogListParams } from "../hooks/useExpenseCatalogListParams";
import { ExpenseCatalogTable } from "./ExpenseCatalogTable";
import { ExpenseCatalogListToolbar } from "./ExpenseCatalogListToolbar";
import { ExpenseCatalogActions } from "./ExpenseCatalogActions";
import { ExpenseCatalogPageHeader } from "./layout/ExpenseCatalogPageHeader";
import { expenseCatalogListPadding } from "./layout/expense-catalog-list-layout";
import { ErrorBoundary } from "@/components/error-boundary";
import { EntityDeleteModal } from "@/components/shared/EntityDeleteModal";
import { ExpenseCatalogFormModal } from "../forms/ExpenseCatalogFormModal";

export function ExpenseCatalogContent() {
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
  } = useExpenseCatalogListParams();

  const expenseManager = useExpenseCatalogManager();
  const expenseDelete = useExpenseCatalogDelete();

  const { data, isLoading, isFetching, error } = useExpenseCatalogs({
    page: currentPage,
    search: debouncedSearch,
    sortBy,
    sortOrder,
  });

  if (error) {
    return <ErrorBoundary error={error} entityName="Expenses" />;
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-8">
      <ExpenseCatalogPageHeader
        title="Expense Catalog"
        description="Manage the services and expenses used on secondary purchase orders"
        actions={
          <ExpenseCatalogActions
            onOpenCreateModal={expenseManager.openCreate}
          />
        }
      />

      <Card className="overflow-hidden border-border shadow-sm">
        <CardContent className="space-y-0 p-0">
          <div
            className={`border-b border-border ${expenseCatalogListPadding.toolbar}`}
          >
            <ExpenseCatalogListToolbar
              searchTerm={searchTerm}
              onSearchChange={setSearch}
            />
          </div>

          <ExpenseCatalogTable
            expenses={data?.data ?? []}
            isLoading={isLoading}
            isFetching={isFetching && !isLoading}
            onEdit={expenseManager.openEdit}
            onDelete={expenseDelete.openDeleteModal}
            currentPage={currentPage}
            totalPages={data?.pagination?.totalPages ?? 1}
            totalItems={data?.pagination?.totalItems ?? 0}
            onPageChange={setPage}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={handleSort}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            onCreate={expenseManager.openCreate}
          />
        </CardContent>
      </Card>

      <ExpenseCatalogFormModal
        isOpen={expenseManager.isOpen}
        onClose={expenseManager.close}
        mode={expenseManager.mode}
        form={expenseManager.form}
        onSubmit={expenseManager.onSubmit}
        isLoading={expenseManager.isMutating}
        isLoadingExpense={expenseManager.isLoadingExpense}
        expenseError={expenseManager.expenseError}
      />

      <EntityDeleteModal
        isOpen={expenseDelete.isDeleteModalOpen}
        onClose={expenseDelete.closeDeleteModal}
        onConfirm={expenseDelete.handleDeleteConfirm}
        entity="expense"
        entityName={expenseDelete.expenseToDelete?.description ?? ""}
        isDeleting={expenseDelete.isDeleting}
      />
    </div>
  );
}
