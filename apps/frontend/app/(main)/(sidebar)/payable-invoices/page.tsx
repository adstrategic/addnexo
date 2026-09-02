import { Suspense } from "react";
import { PayableInvoicesContent } from "@/features/payable-invoices";
import LoadingComponent from "@/components/loading-component";

export default function AccountsPayablePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-7xl p-4 md:p-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PayableInvoicesContent />
    </Suspense>
  );
}
