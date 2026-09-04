import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Building2, Calendar, ClipboardList, FileText } from "lucide-react";
import { formatearFecha, formatearMoneda } from "@/lib/utils";
import { coveredPurchaseOrders } from "../lib/utils";
import type { ServerPayableInvoice } from "../types/server-types";
import { PayableInvoiceRowActions } from "./PayableInvoiceRowActions";
import { PayableInvoiceStatusBadge } from "./PayableInvoiceStatusBadge";

interface PayableInvoiceMobileCardProps {
  invoice: ServerPayableInvoice;
  isPeriodClosed: boolean;
  isVoiding: boolean;
  onRegisterPayment: (secuencia: number, invoiceDate: string) => void;
  onCreditNote: (secuencia: number, invoiceDate: string) => void;
  onDebitNote: (secuencia: number, invoiceDate: string) => void;
  onVoid: (invoice: ServerPayableInvoice) => void;
}

export function PayableInvoiceMobileCard({
  invoice,
  isPeriodClosed,
  isVoiding,
  onRegisterPayment,
  onCreditNote,
  onDebitNote,
  onVoid,
}: PayableInvoiceMobileCardProps) {
  const supplierName = invoice.mproved?.MPDescripcion || "N/A";

  return (
    <Card className="transition-colors hover:bg-muted/30">
      <CardContent className="flex items-start gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
          <FileText className="size-5" aria-hidden />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <Link
                href={`/payable-invoices/${invoice.PIGOrgSecuencia}`}
                className="font-medium text-foreground transition-colors hover:text-primary"
              >
                Invoice #{invoice.PIGNro}
              </Link>
              {invoice.PIGNroFactura ? (
                <p className="text-xs text-muted-foreground">
                  Supplier inv. {invoice.PIGNroFactura}
                </p>
              ) : null}
            </div>

            <PayableInvoiceRowActions
              invoice={invoice}
              isPeriodClosed={isPeriodClosed}
              isVoiding={isVoiding}
              onRegisterPayment={onRegisterPayment}
              onCreditNote={onCreditNote}
              onDebitNote={onDebitNote}
              onVoid={onVoid}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PayableInvoiceStatusBadge status={invoice.PIGEstado} />
            <span className="text-sm font-medium text-foreground">
              {formatearMoneda(Number(invoice.PIGSaldo))}
            </span>
          </div>

          <div className="space-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-1">{supplierName}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <ClipboardList className="size-3.5 shrink-0" aria-hidden />
              PO {coveredPurchaseOrders(invoice)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3.5 shrink-0" aria-hidden />
              {formatearFecha(invoice.PIGFechaCreado)}
              {invoice.PIGFechaVencimiento
                ? ` · due ${formatearFecha(invoice.PIGFechaVencimiento)}`
                : ""}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
