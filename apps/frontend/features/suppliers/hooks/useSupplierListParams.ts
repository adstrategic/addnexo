"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useListSort } from "@/hooks/useListSort";
import { SUPPLIER_SORT_KEYS } from "../schemas/SupplierSchemas";

const DEBOUNCE_MS = 300;

/**
 * URL-synced list params for the suppliers module.
 * Pattern to replicate across other entity list pages.
 */
export function useSupplierListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get("page") ?? 1) || 1;
  const searchTerm = searchParams.get("search") ?? "";
  const countryIdParam = searchParams.get("countryId");
  const countryId = countryIdParam ? Number(countryIdParam) : undefined;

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

  const setCountryId = useCallback(
    (value: number | undefined) => {
      replaceParams((params) => {
        if (value) params.set("countryId", String(value));
        else params.delete("countryId");
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const clearFilters = useCallback(() => {
    replaceParams((params) => {
      params.delete("search");
      params.delete("countryId");
      params.set("page", "1");
    });
  }, [replaceParams]);

  const hasActiveFilters = Boolean(searchTerm || countryId);

  const sort = useListSort(SUPPLIER_SORT_KEYS, "sequence", "asc");

  return {
    currentPage,
    setPage,
    searchTerm,
    debouncedSearch: debouncedSearch || undefined,
    setSearch,
    countryId: countryId && !Number.isNaN(countryId) ? countryId : undefined,
    setCountryId,
    clearFilters,
    hasActiveFilters,
    ...sort,
  };
}
