import { Suspense } from "react";
import { PackageListForm } from "@/features/package-lists";
import LoadingComponent from "@/components/loading-component";

interface RegisterPackageListPageProps {
  params: Promise<{
    secuencia: string;
  }>;
}

export default async function RegisterPackageListPage({
  params,
}: RegisterPackageListPageProps) {
  const { secuencia } = await params;

  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <LoadingComponent variant="dashboard" rows={8} />
        </div>
      }
    >
      <PackageListForm secuencia={Number(secuencia)} />
    </Suspense>
  );
}
