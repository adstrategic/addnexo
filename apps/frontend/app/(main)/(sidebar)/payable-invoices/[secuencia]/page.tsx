import { Suspense } from "react";
import { PayableInvoiceDetails } from "@/features/payable-invoices";
import LoadingComponent from "@/components/loading-component";

interface PayableInvoiceDetailPageProps {
  params: Promise<{
    secuencia: string;
  }>;
}

export default async function PayableInvoiceDetailPage({
  params,
}: PayableInvoiceDetailPageProps) {
  const { secuencia } = await params;

  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PayableInvoiceDetails secuencia={Number(secuencia)} />
    </Suspense>
  );
}
