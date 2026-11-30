"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type SortOrder = "asc" | "desc";

const SORT_BY = "sortBy";
const SORT_ORDER = "sortOrder";

/**
 * URL-synced server-side sort state for a paginated list.
 *
 * Reads `sortBy` / `sortOrder` from the URL (falling back to the defaults when
 * missing or not whitelisted). Clicking a new column sorts it descending,
 * clicking the active column flips the direction; every change resets to
 * page 1 so the user sees the start of the newly ordered list.
 */
export function useListSort<K extends string>(
  allowedKeys: readonly K[],
  defaultKey: K,
  defaultOrder: SortOrder = "desc",
) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isKey = (value: string | null): value is K =>
    value != null && allowedKeys.includes(value as K);

  const sortByParam = searchParams.get(SORT_BY);
  const sortBy: K = isKey(sortByParam) ? sortByParam : defaultKey;
  const sortOrderParam = searchParams.get(SORT_ORDER);
  const sortOrder: SortOrder =
    sortOrderParam === "asc" || sortOrderParam === "desc"
      ? sortOrderParam
      : sortBy === defaultKey
        ? defaultOrder
        : "desc";

  const handleSort = useCallback(
    (key: K, order?: SortOrder) => {
      const nextOrder =
        order ?? (key === sortBy && sortOrder === "desc" ? "asc" : "desc");
      const params = new URLSearchParams(searchParams.toString());
      params.set(SORT_BY, key);
      params.set(SORT_ORDER, nextOrder);
      params.set("page", "1");
      router.replace(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams, sortBy, sortOrder],
  );

  return { sortBy, sortOrder, handleSort };
}
