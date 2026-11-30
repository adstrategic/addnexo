"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useListSort } from "@/hooks/useListSort";
import { INVOICE_SORT_KEYS } from "@/features/invoices/schemas/invoices-response.schema";

const DEBOUNCE_MS = 300;

export const BALANCE_INVOICE_TABS = [
  "active",
  "paid",
  "overdue",
  "anulated",
] as const;

export type BalanceInvoiceTab = (typeof BALANCE_INVOICE_TABS)[number];

function isBalanceInvoiceTab(value: string): value is BalanceInvoiceTab {
  return BALANCE_INVOICE_TABS.includes(value as BalanceInvoiceTab);
}

/**
 * URL-synced list params for the balance invoices module.
 */
export function useBalanceInvoiceListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get("page") ?? 1) || 1;
  const searchTerm = searchParams.get("search") ?? "";
  const tabParam = searchParams.get("tab") ?? "active";
  const selectedTab: BalanceInvoiceTab = isBalanceInvoiceTab(tabParam)
    ? tabParam
    : "active";

  const sort = useListSort(INVOICE_SORT_KEYS, "issuedDate", "desc");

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
      const nextTab = isBalanceInvoiceTab(value) ? value : "active";
      replaceParams((params) => {
        if (nextTab === "active") params.delete("tab");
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
