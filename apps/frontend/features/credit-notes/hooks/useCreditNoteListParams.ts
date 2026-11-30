"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useListSort } from "@/hooks/useListSort";
import { MOV_CXC_SORT_KEYS } from "@/lib/schemas/mov-cxc-note-response.schema";

const DEBOUNCE_MS = 300;

export const CREDIT_NOTE_TABS = [
  "all",
  "active",
  "paid",
  "overdue",
  "anulated",
] as const;

export type CreditNoteTab = (typeof CREDIT_NOTE_TABS)[number];

function isCreditNoteTab(value: string): value is CreditNoteTab {
  return CREDIT_NOTE_TABS.includes(value as CreditNoteTab);
}

export function useCreditNoteListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get("page") ?? 1) || 1;
  const searchTerm = searchParams.get("search") ?? "";
  const tabParam = searchParams.get("tab") ?? "all";
  const selectedTab: CreditNoteTab = isCreditNoteTab(tabParam)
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
      const nextTab = isCreditNoteTab(value) ? value : "all";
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

  const sort = useListSort(MOV_CXC_SORT_KEYS, "created", "desc");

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
