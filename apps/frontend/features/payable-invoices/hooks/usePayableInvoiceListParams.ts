"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { PayableInvoiceSortKey } from "../services/payable-invoice-api";

const DEBOUNCE_MS = 300;
const DATE_FROM = "dateFrom";
const DATE_TO = "dateTo";
const SORT_BY = "sortBy";
const SORT_ORDER = "sortOrder";

export const PAYABLE_INVOICE_TABS = [
  "all",
  "active",
  "paid",
  "voided",
] as const;

export type PayableInvoiceTab = (typeof PAYABLE_INVOICE_TABS)[number];

export type SortOrder = "asc" | "desc";

const SORT_KEYS: PayableInvoiceSortKey[] = [
  "PIGFechaCreado",
  "PIGNro",
  "PIGNroFactura",
  "supplier",
  "PIGSaldo",
  "PIGFechaVencimiento",
  "PIGEstado",
];

function isPayableInvoiceTab(value: string): value is PayableInvoiceTab {
  return PAYABLE_INVOICE_TABS.includes(value as PayableInvoiceTab);
}

function isSortKey(value: string | null): value is PayableInvoiceSortKey {
  return value != null && SORT_KEYS.includes(value as PayableInvoiceSortKey);
}

function parseDateParam(value: string | null): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return undefined;
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * URL-synced list params for the payable-invoices module.
 * Pattern aligned with invoices list pages, plus server-side sorting.
 */
export function usePayableInvoiceListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get("page") ?? 1) || 1;
  const searchTerm = searchParams.get("search") ?? "";
  const tabParam = searchParams.get("tab") ?? "all";
  const selectedTab: PayableInvoiceTab = isPayableInvoiceTab(tabParam)
    ? tabParam
    : "all";
  const dateFromStr = searchParams.get(DATE_FROM) ?? undefined;
  const dateToStr = searchParams.get(DATE_TO) ?? undefined;
  const sortBy: PayableInvoiceSortKey = isSortKey(searchParams.get(SORT_BY))
    ? (searchParams.get(SORT_BY) as PayableInvoiceSortKey)
    : "PIGFechaCreado";
  const sortOrderParam = searchParams.get(SORT_ORDER);
  const sortOrder: SortOrder = sortOrderParam === "asc" ? "asc" : "desc";

  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const dateRange = useMemo(() => {
    const from = parseDateParam(dateFromStr ?? null);
    const to = parseDateParam(dateToStr ?? null);
    if (!from && !to) return undefined;
    return { from, to };
  }, [dateFromStr, dateToStr]);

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
      const nextTab = isPayableInvoiceTab(value) ? value : "all";
      replaceParams((params) => {
        if (nextTab === "all") params.delete("tab");
        else params.set("tab", nextTab);
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const setDateRange = useCallback(
    (from: Date | undefined, to: Date | undefined) => {
      replaceParams((params) => {
        if (from) params.set(DATE_FROM, toLocalDateString(from));
        else params.delete(DATE_FROM);
        if (to) params.set(DATE_TO, toLocalDateString(to));
        else params.delete(DATE_TO);
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const handleSort = useCallback(
    (key: PayableInvoiceSortKey, order?: SortOrder) => {
      replaceParams((params) => {
        const currentKey = params.get(SORT_BY) ?? "PIGFechaCreado";
        const currentOrder = params.get(SORT_ORDER) === "asc" ? "asc" : "desc";
        const nextOrder =
          order ??
          (currentKey === key && currentOrder === "desc" ? "asc" : "desc");
        params.set(SORT_BY, key);
        params.set(SORT_ORDER, nextOrder);
        params.set("page", "1");
      });
    },
    [replaceParams],
  );

  const clearFilters = useCallback(() => {
    replaceParams((params) => {
      params.delete("search");
      params.delete(DATE_FROM);
      params.delete(DATE_TO);
      params.set("page", "1");
    });
  }, [replaceParams]);

  const hasActiveFilters = Boolean(searchTerm || dateFromStr || dateToStr);

  return {
    currentPage,
    setPage,
    searchTerm,
    debouncedSearch: debouncedSearch || undefined,
    setSearch,
    selectedTab,
    setTab,
    dateRange,
    dateFrom: dateFromStr,
    dateTo: dateToStr,
    setDateRange,
    sortBy,
    sortOrder,
    handleSort,
    clearFilters,
    hasActiveFilters,
  };
}
