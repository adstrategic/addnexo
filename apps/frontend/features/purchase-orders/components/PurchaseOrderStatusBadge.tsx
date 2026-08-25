import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { purchaseOrderUtils } from "../lib/utils";
import type { PurchaseOrderStatus } from "../schemas/purchase-order-response.schema";

const STATUS_STYLES: Record<
  PurchaseOrderStatus,
  {
    className: string;
    variant: "default" | "secondary" | "outline" | "destructive";
  }
> = {
  DRAFT: {
    variant: "outline",
    className:
      "border-amber-500/50 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-300",
  },
  ISSUED: {
    variant: "secondary",
    className:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
};

interface PurchaseOrderStatusBadgeProps {
  status: PurchaseOrderStatus;
  className?: string;
}

export function PurchaseOrderStatusBadge({
  status,
  className,
}: PurchaseOrderStatusBadgeProps) {
  const style = STATUS_STYLES[status];

  return (
    <Badge
      variant={style.variant}
      className={cn("font-medium", style.className, className)}
    >
      {purchaseOrderUtils.estadoLabel(status)}
    </Badge>
  );
}
