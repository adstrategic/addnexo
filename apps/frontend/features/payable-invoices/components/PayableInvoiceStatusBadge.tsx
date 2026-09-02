import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { payableInvoiceUtils } from "../services/payable-invoice-api";
import type { ServerPayableInvoice } from "../types/server-types";

interface PayableInvoiceStatusBadgeProps {
  status: ServerPayableInvoice["PIGEstado"];
  className?: string;
}

export function PayableInvoiceStatusBadge({
  status,
  className,
}: PayableInvoiceStatusBadgeProps) {
  return (
    <Badge
      variant={payableInvoiceUtils.estadoBadgeVariant(status)}
      className={cn(
        "font-medium",
        payableInvoiceUtils.estadoBadgeClassName(status),
        className,
      )}
    >
      {payableInvoiceUtils.estadoLabel(status)}
    </Badge>
  );
}
