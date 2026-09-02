"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { SortOrder } from "../hooks/usePayableInvoiceListParams";

interface SortableTableHeadProps<T extends string> {
  label: string;
  columnKey: T;
  sortBy: T;
  sortOrder: SortOrder;
  onSort: (key: T, order?: SortOrder) => void;
  className?: string;
}

export function SortableTableHead<T extends string>({
  label,
  columnKey,
  sortBy,
  sortOrder,
  onSort,
  className,
}: SortableTableHeadProps<T>) {
  const isActive = sortBy === columnKey;

  return (
    <TableHead className={className}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn("-ml-3 h-8 px-2 font-medium", isActive && "text-foreground")}
        onClick={() => onSort(columnKey)}
      >
        {label}
        {isActive ? (
          sortOrder === "asc" ? (
            <ArrowUp className="ml-1 h-3.5 w-3.5" />
          ) : (
            <ArrowDown className="ml-1 h-3.5 w-3.5" />
          )
        ) : (
          <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-40" />
        )}
      </Button>
    </TableHead>
  );
}
