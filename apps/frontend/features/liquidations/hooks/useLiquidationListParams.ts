"use client";

import { useCallback } from "react";

import { useDebouncedTableParams } from "@/hooks/useDebouncedTableParams";
import { useListSort } from "@/hooks/useListSort";
import { PURCHASE_ORDER_SORT_KEYS } from "@/features/purchase-orders/schemas/purchase-order-response.schema";

/**
 * URL-synced list params for the liquidations module.
 *
 * Liquidations filter on search alone (no status tabs — the list is already
 * pinned to MAIN, non-DRAFT orders), so this wraps the shared table params and
 * adds the clear-filters affordance every other list toolbar exposes.
 */
export function useLiquidationListParams() {
  const { currentPage, setPage, debouncedSearch, searchTerm, setSearch } =
    useDebouncedTableParams();

  const hasActiveFilters = searchTerm.trim().length > 0;

  const clearFilters = useCallback(() => {
    setSearch("");
    setPage(1);
  }, [setPage, setSearch]);

  const sort = useListSort(PURCHASE_ORDER_SORT_KEYS, "date", "desc");

  return {
    currentPage,
    setPage,
    debouncedSearch,
    searchTerm,
    setSearch,
    clearFilters,
    hasActiveFilters,
    ...sort,
  };
}
