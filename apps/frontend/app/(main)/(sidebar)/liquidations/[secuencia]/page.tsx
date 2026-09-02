import { Suspense } from "react";
import { LiquidationDocument } from "@/features/liquidations";
import LoadingComponent from "@/components/loading-component";

interface LiquidationDetailPageProps {
  params: Promise<{
    secuencia: string;
  }>;
}

export default async function LiquidationDetailPage({
  params,
}: LiquidationDetailPageProps) {
  const { secuencia } = await params;

  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <LiquidationDocument secuencia={Number(secuencia)} />
    </Suspense>
  );
}
