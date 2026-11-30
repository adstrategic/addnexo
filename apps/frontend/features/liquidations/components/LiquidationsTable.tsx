"use client";

import Link from "next/link";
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
import { Badge } from "@/components/ui/badge";
import { cn, formatearFecha, getPageNumbers } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "@/features/purchase-orders/components/PurchaseOrderStatusBadge";
import type { PurchaseOrderListItem } from "@/features/purchase-orders/schemas/purchase-order-response.schema";
import { LiquidationEmptyState } from "./LiquidationEmptyState";
import { LiquidationMobileCard } from "./LiquidationMobileCard";
import { LiquidationRowActions } from "./LiquidationRowActions";
import { LiquidationTableSkeleton } from "./LiquidationTableSkeleton";
import { liquidationListPadding } from "./layout/liquidation-list-layout";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import type { PurchaseOrderSortKey } from "@/features/purchase-orders/schemas/purchase-order-response.schema";

interface LiquidationsTableProps {
  purchaseOrders: PurchaseOrderListItem[];
  isLoading: boolean;
  isFetching?: boolean;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  sortBy: PurchaseOrderSortKey;
  sortOrder: SortOrder;
  onSort: (key: PurchaseOrderSortKey) => void;
}

function LiquidationPagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  LiquidationsTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        liquidationListPadding.x,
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

export function LiquidationsTable({
  purchaseOrders,
  isLoading,
  isFetching = false,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  hasActiveFilters,
  onClearFilters,
  sortBy,
  sortOrder,
  onSort,
}: LiquidationsTableProps) {
  const sortProps = { sortBy, sortOrder, onSort };

  if (isLoading) {
    return <LiquidationTableSkeleton />;
  }

  if (purchaseOrders.length === 0) {
    return (
      <LiquidationEmptyState
        hasFilters={hasActiveFilters}
        onClearFilters={onClearFilters}
      />
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div className={cn("space-y-3 py-4 md:hidden", liquidationListPadding.x)}>
        {purchaseOrders.map((purchaseOrder) => (
          <LiquidationMobileCard
            key={purchaseOrder.POGId}
            purchaseOrder={purchaseOrder}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", liquidationListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Purchase Order"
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
                  label="Created"
                  columnKey="date"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Status"
                  columnKey="status"
                  {...sortProps}
                />
                <TableHead>Receptions</TableHead>
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchaseOrders.map((purchaseOrder) => {
                const receptions = purchaseOrder.packageLists?.length ?? 0;
                return (
                  <TableRow
                    key={purchaseOrder.POGId}
                    className="transition-colors hover:bg-muted/40"
                  >
                    <TableCell className="pl-0">
                      <Link
                        href={`/liquidations/${purchaseOrder.POGOrgSecuencia}`}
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
                      {formatearFecha(purchaseOrder.POGFechaCreado)}
                    </TableCell>
                    <TableCell>
                      <PurchaseOrderStatusBadge
                        status={purchaseOrder.POGEstado}
                      />
                    </TableCell>
                    <TableCell>
                      {receptions > 0 ? (
                        <Badge variant="outline">
                          {receptions} package list{receptions === 1 ? "" : "s"}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="pr-0">
                      <LiquidationRowActions purchaseOrder={purchaseOrder} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>

      <LiquidationPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />
    </div>
  );
}
