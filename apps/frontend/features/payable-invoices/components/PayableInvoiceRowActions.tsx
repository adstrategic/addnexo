"use client";

import Link from "next/link";
import {
  Ban,
  Banknote,
  Eye,
  FileMinus,
  FilePlus,
  MoreHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ServerPayableInvoice } from "../types/server-types";

interface PayableInvoiceRowActionsProps {
  invoice: ServerPayableInvoice;
  /** The period is closed, so no new movement may be booked. */
  isPeriodClosed: boolean;
  isVoiding: boolean;
  onRegisterPayment: (secuencia: number, invoiceDate: string) => void;
  onCreditNote: (secuencia: number, invoiceDate: string) => void;
  onDebitNote: (secuencia: number, invoiceDate: string) => void;
  onVoid: (invoice: ServerPayableInvoice) => void;
}

export function PayableInvoiceRowActions({
  invoice,
  isPeriodClosed,
  isVoiding,
  onRegisterPayment,
  onCreditNote,
  onDebitNote,
  onVoid,
}: PayableInvoiceRowActionsProps) {
  const isActive = invoice.PIGEstado === "ACTIVE";
  // SECONDARY invoices only (MAIN package-list invoices have a null PO link).
  const canVoid = isActive && invoice.PIGPurchaseOrderGId != null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 cursor-pointer">
          <MoreHorizontal className="size-4" />
          <span className="sr-only">
            Open actions for invoice {invoice.PIGNro}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/payable-invoices/${invoice.PIGOrgSecuencia}`}>
            <Eye className="mr-2 size-4" aria-hidden />
            View details
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!isActive}
          onClick={() =>
            onRegisterPayment(invoice.PIGOrgSecuencia, invoice.PIGFechaCreado)
          }
        >
          <Banknote className="mr-2 size-4" aria-hidden />
          Register payment
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!isActive}
          onClick={() =>
            onCreditNote(invoice.PIGOrgSecuencia, invoice.PIGFechaCreado)
          }
        >
          <FileMinus className="mr-2 size-4" aria-hidden />
          Credit note
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!isActive}
          onClick={() =>
            onDebitNote(invoice.PIGOrgSecuencia, invoice.PIGFechaCreado)
          }
        >
          <FilePlus className="mr-2 size-4" aria-hidden />
          Debit note
        </DropdownMenuItem>
        {canVoid ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isPeriodClosed || isVoiding}
              className="text-destructive focus:text-destructive"
              onClick={() => onVoid(invoice)}
            >
              <Ban className="mr-2 size-4" aria-hidden />
              Void
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
