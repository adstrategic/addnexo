"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useListSort } from "@/hooks/useListSort";
import { PURCHASE_ORDER_SORT_KEYS } from "../schemas/purchase-order-response.schema";
import type { PurchaseOrderStatus } from "../schemas/purchase-order-response.schema";

const DEBOUNCE_MS = 300;

export const PURCHASE_ORDER_TABS = ["all", "draft", "issued"] as const;

export type PurchaseOrderTab = (typeof PURCHASE_ORDER_TABS)[number];

export function isPurchaseOrderTab(value: string): value is PurchaseOrderTab {
  return PURCHASE_ORDER_TABS.includes(value as PurchaseOrderTab);
}

/** Map list tab → API `estado` filter (undefined = all). */
export function purchaseOrderTabToEstado(
  tab: PurchaseOrderTab,
): PurchaseOrderStatus | undefined {
  if (tab === "draft") return "DRAFT";
  if (tab === "issued") return "ISSUED";
  return undefined;
}

/**
 * URL-synced list params for the purchase orders module.
 * Pattern aligned with dispatch-orders list pages.
 */
export function usePurchaseOrderListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get("page") ?? 1) || 1;
  const searchTerm = searchParams.get("search") ?? "";
  const tabParam = searchParams.get("tab") ?? "all";
  const selectedTab: PurchaseOrderTab = isPurchaseOrderTab(tabParam)
    ? tabParam
    : "all";

  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const replaceParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      router.replace(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams],
  );

  const setPage = useCallback(
    (page: number) => {
      replaceParams((params) => {
        params.set("page", String(Math.max(1, page)));
      });
    },
    [replaceParams],
  );

  const setSearch = useCallback(
    (value: string) => {
      replaceParams((params) => {
        if (value) params.set("search", value);
        else params.delete("search");
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const setTab = useCallback(
    (value: string) => {
      const nextTab = isPurchaseOrderTab(value) ? value : "all";
      replaceParams((params) => {
        if (nextTab === "all") params.delete("tab");
        else params.set("tab", nextTab);
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const clearFilters = useCallback(() => {
    replaceParams((params) => {
      params.delete("search");
      params.set("page", "1");
    });
  }, [replaceParams]);

  const hasActiveFilters = Boolean(searchTerm);

  const sort = useListSort(PURCHASE_ORDER_SORT_KEYS, "date", "desc");

  return {
    currentPage,
    setPage,
    searchTerm,
    debouncedSearch: debouncedSearch || undefined,
    setSearch,
    selectedTab,
    setTab,
    clearFilters,
    hasActiveFilters,
    ...sort,
  };
}
