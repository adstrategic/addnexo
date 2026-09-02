import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Building2, Calendar, ClipboardList, Tag } from "lucide-react";
import { formatearFecha } from "@/lib/utils";
import type { PurchaseOrderListItem } from "../schemas/purchase-order-response.schema";
import { purchaseOrderUtils } from "../lib/utils";
import { PurchaseOrderRowActions } from "./PurchaseOrderRowActions";
import { PurchaseOrderStatusBadge } from "./PurchaseOrderStatusBadge";

interface PurchaseOrderMobileCardProps {
  purchaseOrder: PurchaseOrderListItem;
  onDelete?: (payload: { sequence: number; number: number }) => void;
}

export function PurchaseOrderMobileCard({
  purchaseOrder,
  onDelete,
}: PurchaseOrderMobileCardProps) {
  const supplierName = purchaseOrder.mproved?.MPDescripcion || "N/A";

  return (
    <Card className="transition-colors hover:bg-muted/30">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
          <ClipboardList className="size-5" aria-hidden />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <Link
                href={`/purchase-orders/${purchaseOrder.POGOrgSecuencia}`}
                className="font-medium text-foreground transition-colors hover:text-primary"
              >
                Purchase Order #{purchaseOrder.POGNro}
              </Link>
            </div>

            <PurchaseOrderRowActions
              purchaseOrder={purchaseOrder}
              onDelete={onDelete}
            />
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
              <Tag className="size-3.5 shrink-0" aria-hidden />
              {purchaseOrderUtils.tipoLabel(purchaseOrder.POGTipo)}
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
