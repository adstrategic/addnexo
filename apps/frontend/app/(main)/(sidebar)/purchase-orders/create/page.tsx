import { Suspense } from "react";
import { PurchaseOrderForm } from "@/features/purchase-orders";
import LoadingComponent from "@/components/loading-component";

export default function CreatePurchaseOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PurchaseOrderForm mode="create" />
    </Suspense>
  );
}
