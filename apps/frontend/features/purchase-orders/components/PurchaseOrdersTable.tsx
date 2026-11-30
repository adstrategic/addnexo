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
import Link from "next/link";
import { formatearFecha, getPageNumbers } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import type { PurchaseOrderSortKey } from "../schemas/purchase-order-response.schema";
import type { PurchaseOrderListItem } from "../schemas/purchase-order-response.schema";
import { purchaseOrderUtils } from "../lib/utils";
import { PurchaseOrderEmptyState } from "./PurchaseOrderEmptyState";
import { PurchaseOrderMobileCard } from "./PurchaseOrderMobileCard";
import { PurchaseOrderRowActions } from "./PurchaseOrderRowActions";
import { PurchaseOrderStatusBadge } from "./PurchaseOrderStatusBadge";
import { PurchaseOrderTableSkeleton } from "./PurchaseOrderTableSkeleton";
import { purchaseOrderListPadding } from "./layout/purchase-order-list-layout";

interface PurchaseOrdersTableProps {
  purchaseOrders: PurchaseOrderListItem[];
  isLoading: boolean;
  isFetching?: boolean;
  onDelete?: (payload: { sequence: number; number: number }) => void;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  sortBy: PurchaseOrderSortKey;
  sortOrder: SortOrder;
  onSort: (key: PurchaseOrderSortKey) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

function PurchaseOrderPagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  PurchaseOrdersTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        purchaseOrderListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "purchase order" : "purchase orders"}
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

export function PurchaseOrdersTable({
  purchaseOrders,
  isLoading,
  isFetching = false,
  onDelete,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  hasActiveFilters,
  onClearFilters,
  sortBy,
  sortOrder,
  onSort,
}: PurchaseOrdersTableProps) {
  const sortProps = { sortBy, sortOrder, onSort };

  if (isLoading) {
    return <PurchaseOrderTableSkeleton />;
  }

  if (purchaseOrders.length === 0) {
    return (
      <PurchaseOrderEmptyState
        hasFilters={hasActiveFilters}
        onClearFilters={onClearFilters}
      />
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div className={cn("space-y-3 py-4 md:hidden", purchaseOrderListPadding.x)}>
        {purchaseOrders.map((purchaseOrder) => (
          <PurchaseOrderMobileCard
            key={purchaseOrder.POGId}
            purchaseOrder={purchaseOrder}
            onDelete={onDelete}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", purchaseOrderListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="#"
                  columnKey="number"
                  className="pl-0"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Supplier"
                  columnKey="supplier"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Type"
                  columnKey="type"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Status"
                  columnKey="status"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Created"
                  columnKey="date"
                  {...sortProps}
                />
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchaseOrders.map((purchaseOrder) => (
                <TableRow
                  key={purchaseOrder.POGId}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="pl-0">
                    <Link
                      href={`/purchase-orders/${purchaseOrder.POGOrgSecuencia}`}
                      className="font-medium text-foreground transition-colors hover:text-primary"
                    >
                      #{purchaseOrder.POGNro}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span className="line-clamp-2">
                      {purchaseOrder.mproved?.MPDescripcion || "N/A"}
                    </span>
                  </TableCell>
                  <TableCell>
                    {purchaseOrderUtils.tipoLabel(purchaseOrder.POGTipo)}
                  </TableCell>
                  <TableCell>
                    <PurchaseOrderStatusBadge
                      status={purchaseOrder.POGEstado}
                    />
                  </TableCell>
                  <TableCell>
                    {formatearFecha(purchaseOrder.POGFechaCreado)}
                  </TableCell>
                  <TableCell className="pr-0">
                    <PurchaseOrderRowActions
                      purchaseOrder={purchaseOrder}
                      onDelete={onDelete}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <PurchaseOrderPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />
    </div>
  );
}
