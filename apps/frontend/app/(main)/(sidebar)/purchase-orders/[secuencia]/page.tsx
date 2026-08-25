import { Suspense } from "react";
import { PurchaseOrderDetails } from "@/features/purchase-orders";
import LoadingComponent from "@/components/loading-component";

interface PurchaseOrderDetailPageProps {
  params: Promise<{
    secuencia: string;
  }>;
}

export default async function PurchaseOrderDetailPage({
  params,
}: PurchaseOrderDetailPageProps) {
  const { secuencia } = await params;

  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PurchaseOrderDetails secuencia={Number(secuencia)} />
    </Suspense>
  );
}
