import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Building2, Calendar, Calculator, PackageCheck } from "lucide-react";
import { formatearFecha } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "@/features/purchase-orders/components/PurchaseOrderStatusBadge";
import type { PurchaseOrderListItem } from "@/features/purchase-orders/schemas/purchase-order-response.schema";
import { LiquidationRowActions } from "./LiquidationRowActions";

interface LiquidationMobileCardProps {
  purchaseOrder: PurchaseOrderListItem;
}

export function LiquidationMobileCard({
  purchaseOrder,
}: LiquidationMobileCardProps) {
  const supplierName = purchaseOrder.mproved?.MPDescripcion || "N/A";
  const receptions = purchaseOrder.packageLists?.length ?? 0;

  return (
    <Card className="transition-colors hover:bg-muted/30">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
          <Calculator className="size-5" aria-hidden />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <Link
                href={`/liquidations/${purchaseOrder.POGOrgSecuencia}`}
                className="font-medium text-foreground transition-colors hover:text-primary"
              >
                Purchase Order #{purchaseOrder.POGNro}
              </Link>
            </div>

            <LiquidationRowActions purchaseOrder={purchaseOrder} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PurchaseOrderStatusBadge status={purchaseOrder.POGEstado} />
          </div>

          <div className="space-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-1">{supplierName}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <PackageCheck className="size-3.5 shrink-0" aria-hidden />
              {receptions === 0
                ? "No receptions"
                : `${String(receptions)} package list${receptions === 1 ? "" : "s"}`}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3.5 shrink-0" aria-hidden />
              {formatearFecha(purchaseOrder.POGFechaCreado, {
                conTiempo: true,
              })}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
