import type { SortOrder } from "../../lib/list-sort.js";

export const DOCUMENT_SORT_KEYS = [
  "date",
  "files",
  "name",
  "number",
  "uploaded",
] as const;

export type DocumentSortKey = (typeof DOCUMENT_SORT_KEYS)[number];

interface SortableGroupedDocument {
  clientName?: string;
  date: Date;
  documentCount: number;
  number: number;
  supplierName?: string;
}

/**
 * Sort the grouped documents listing. The whole grouped set is in memory
 * before pagination, so sorting here is correct across pages.
 *
 * `docs` must arrive newest-upload first: the "uploaded" key sorts by that
 * arrival order, and every other key falls back to it on ties so the result
 * is stable.
 */
export function sortGroupedDocuments<T extends SortableGroupedDocument>(
  docs: T[],
  sortBy: DocumentSortKey,
  sortOrder: SortOrder,
): T[] {
  const direction = sortOrder === "asc" ? 1 : -1;

  const value = (doc: T, uploadRank: number): number | string => {
    switch (sortBy) {
      case "date":
        return doc.date.getTime();
      case "files":
        return doc.documentCount;
      case "name":
        return (doc.clientName ?? doc.supplierName ?? "").toLowerCase();
      case "number":
        return doc.number;
      case "uploaded":
        // Index 0 is the newest upload, so a smaller rank means "later".
        return -uploadRank;
    }
  };

  return docs
    .map((doc, rank) => ({ doc, rank, value: value(doc, rank) }))
    .sort((a, b) => {
      const cmp =
        typeof a.value === "string" && typeof b.value === "string"
          ? a.value.localeCompare(b.value)
          : Number(a.value) - Number(b.value);
      return cmp * direction || a.rank - b.rank;
    })
    .map(({ doc }) => doc);
}
