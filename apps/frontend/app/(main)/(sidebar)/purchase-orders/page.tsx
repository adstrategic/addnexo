"use client";

import { Suspense } from "react";
import { PurchaseOrdersContent } from "@/features/purchase-orders";
import LoadingComponent from "@/components/loading-component";

export default function PurchaseOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl p-4 md:p-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PurchaseOrdersContent />
    </Suspense>
  );
}
