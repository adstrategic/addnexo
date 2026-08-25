import { Suspense } from "react";
import { PurchaseOrderForm } from "@/features/purchase-orders";
import LoadingComponent from "@/components/loading-component";

interface IssuePurchaseOrderPageProps {
  params: Promise<{
    secuencia: string;
  }>;
}

export default async function IssuePurchaseOrderPage({
  params,
}: IssuePurchaseOrderPageProps) {
  const { secuencia } = await params;

  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PurchaseOrderForm mode="issue" sequence={Number(secuencia)} />
    </Suspense>
  );
}
