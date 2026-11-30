import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sortGroupedDocuments } from "./documents-sort.js";

// Arrival order = newest upload first.
const docs = [
  {
    clientName: "Beta",
    date: new Date("2026-03-01"),
    documentCount: 1,
    number: 7,
  },
  {
    clientName: "alpha",
    date: new Date("2026-01-01"),
    documentCount: 3,
    number: 12,
  },
  {
    date: new Date("2026-02-01"),
    documentCount: 2,
    number: 9,
    supplierName: "Gamma",
  },
];
const numbers = (list: typeof docs) => list.map((d) => d.number);

void describe("sortGroupedDocuments", () => {
  void it("uploaded desc keeps the newest-upload-first arrival order", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "uploaded", "desc")),
      [7, 12, 9],
    );
  });

  void it("uploaded asc reverses it", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "uploaded", "asc")),
      [9, 12, 7],
    );
  });

  void it("sorts by parent document date", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "date", "asc")),
      [12, 9, 7],
    );
  });

  void it("sorts numbers numerically, not as text", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "number", "asc")),
      [7, 9, 12],
    );
  });

  void it("sorts names case-insensitively across clients and suppliers", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "name", "asc")),
      [12, 7, 9],
    );
  });

  void it("sorts by file count", () => {
    assert.deepEqual(
      numbers(sortGroupedDocuments(docs, "files", "desc")),
      [12, 9, 7],
    );
  });

  void it("does not mutate the input", () => {
    sortGroupedDocuments(docs, "number", "desc");
    assert.deepEqual(numbers(docs), [7, 12, 9]);
  });
});
