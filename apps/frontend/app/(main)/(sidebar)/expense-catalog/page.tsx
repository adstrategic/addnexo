"use client";

import { Suspense } from "react";
import { ExpenseCatalogContent } from "@/features/expenses-catalog";
import LoadingComponent from "@/components/loading-component";

export default function ExpenseCatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <ExpenseCatalogContent />
    </Suspense>
  );
}
