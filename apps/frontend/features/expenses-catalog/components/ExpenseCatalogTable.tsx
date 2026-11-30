"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { getPageNumbers, cn, formatearMoneda } from "@/lib/utils";
import type { ExpenseCatalogResponse } from "../schemas/expense-catalog-response.schema";
import { expenseCatalogListPadding } from "./layout/expense-catalog-list-layout";
import { ExpenseCatalogEmptyState } from "./ExpenseCatalogEmptyState";
import { ExpenseCatalogMobileCard } from "./ExpenseCatalogMobileCard";
import { ExpenseCatalogRowActions } from "./ExpenseCatalogRowActions";
import { ExpenseCatalogTableSkeleton } from "./ExpenseCatalogTableSkeleton";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import type { ExpenseSortKey } from "../schemas/expense-catalog-response.schema";

interface ExpenseCatalogTableProps {
  expenses: ExpenseCatalogResponse[];
  isLoading: boolean;
  isFetching?: boolean;
  onEdit: (sequence: number) => void;
  onDelete: (id: number, description: string) => void;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onCreate?: () => void;
  sortBy: ExpenseSortKey;
  sortOrder: SortOrder;
  onSort: (key: ExpenseSortKey) => void;
}

function ExpenseCatalogPagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  ExpenseCatalogTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        expenseCatalogListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "expense" : "expenses"}
      </p>

      <Pagination className="mx-0 w-auto justify-end">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              onClick={() => onPageChange(currentPage - 1)}
              className={cn(
                "cursor-pointer",
                (currentPage <= 1 || totalPages <= 1) &&
                  "pointer-events-none opacity-50",
              )}
            />
          </PaginationItem>

          {getPageNumbers(totalPages, currentPage).map((page, index) => (
            <PaginationItem key={index} className="hidden sm:list-item">
              {page === "ellipsis" ? (
                <PaginationEllipsis />
              ) : (
                <PaginationLink
                  onClick={() => onPageChange(page as number)}
                  isActive={currentPage === page}
                  className="cursor-pointer"
                >
                  {page}
                </PaginationLink>
              )}
            </PaginationItem>
          ))}

          <PaginationItem>
            <PaginationNext
              onClick={() => onPageChange(currentPage + 1)}
              className={cn(
                "cursor-pointer",
                (currentPage >= totalPages || totalPages <= 1) &&
                  "pointer-events-none opacity-50",
              )}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

export function ExpenseCatalogTable({
  expenses,
  isLoading,
  isFetching = false,
  onEdit,
  onDelete,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  hasActiveFilters,
  onClearFilters,
  onCreate,
  sortBy,
  sortOrder,
  onSort,
}: ExpenseCatalogTableProps) {
  const sortProps = { sortBy, sortOrder, onSort };

  if (isLoading) {
    return <ExpenseCatalogTableSkeleton />;
  }

  if (expenses.length === 0) {
    return (
      <ExpenseCatalogEmptyState
        hasFilters={hasActiveFilters}
        onClearFilters={onClearFilters}
        onCreate={onCreate}
      />
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div
        className={cn("space-y-3 py-4 md:hidden", expenseCatalogListPadding.x)}
      >
        {expenses.map((expense) => (
          <ExpenseCatalogMobileCard
            key={expense.CGId}
            expense={expense}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", expenseCatalogListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Description"
                  columnKey="description"
                  className="pl-0"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Public Price"
                  columnKey="price"
                  className="text-right"
                  {...sortProps}
                />
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((expense) => (
                <TableRow
                  key={expense.CGId}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="pl-0 font-medium">
                    {expense.CGDescripcion}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearMoneda(Number(expense.CGPrecioPublico))}
                  </TableCell>
                  <TableCell className="pr-0">
                    <ExpenseCatalogRowActions
                      expense={expense}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <ExpenseCatalogPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />
    </div>
  );
}
