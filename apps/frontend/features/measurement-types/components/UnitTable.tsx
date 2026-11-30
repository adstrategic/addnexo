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
import { getPageNumbers, cn } from "@/lib/utils";
import type { UnitResponse } from "../schemas/units.schema";
import { unitListPadding } from "./layout/unit-list-layout";
import { UnitEmptyState } from "./UnitEmptyState";
import { UnitMobileCard } from "./UnitMobileCard";
import { UnitRowActions } from "./UnitRowActions";
import { UnitTableSkeleton } from "./UnitTableSkeleton";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import type { UnitSortKey } from "../schemas/units.schema";

interface UnitTableProps {
  units: UnitResponse[];
  isLoading: boolean;
  isFetching?: boolean;
  onEdit: (sequence: number) => void;
  onDelete: (unit: UnitResponse) => void;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onCreate?: () => void;
  sortBy: UnitSortKey;
  sortOrder: SortOrder;
  onSort: (key: UnitSortKey) => void;
}

function UnitPagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  UnitTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        unitListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "unit" : "units"}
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

export function UnitTable({
  units,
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
}: UnitTableProps) {
  const sortProps = { sortBy, sortOrder, onSort };

  if (isLoading) {
    return <UnitTableSkeleton />;
  }

  if (units.length === 0) {
    return (
      <UnitEmptyState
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
      <div className={cn("space-y-3 py-4 md:hidden", unitListPadding.x)}>
        {units.map((unit) => (
          <UnitMobileCard
            key={unit.UMId}
            unit={unit}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", unitListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Code"
                  columnKey="code"
                  className="pl-0"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Description"
                  columnKey="description"
                  {...sortProps}
                />
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {units.map((unit) => (
                <TableRow
                  key={unit.UMId}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="pl-0">
                    <Link
                      href={`/measurement-types/${unit.UMOrgSecuencia}`}
                      className="font-medium text-foreground transition-colors hover:text-primary"
                    >
                      {unit.UMNombre}
                    </Link>
                  </TableCell>
                  <TableCell>{unit.UMDescripcion}</TableCell>
                  <TableCell className="pr-0">
                    <UnitRowActions
                      sequence={unit.UMOrgSecuencia}
                      unit={unit}
                      unitName={unit.UMNombre}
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

      <UnitPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />
    </div>
  );
}
