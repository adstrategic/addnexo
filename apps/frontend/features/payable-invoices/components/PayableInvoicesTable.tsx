"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { toast } from "sonner";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "../hooks/usePayableInvoiceListParams";
import { cn, formatearFecha, formatearMoneda, getPageNumbers } from "@/lib/utils";
import { handleMutationError } from "@/lib/errors/handle-error";
import { usePeriod } from "@/lib/context/period-context";
import type { PayableInvoiceSortKey } from "../services/payable-invoice-api";
import type { ServerPayableInvoice } from "../types/server-types";
import { coveredPurchaseOrders } from "../lib/utils";
import { useVoidPayableInvoice } from "../hooks/usePayableInvoices";
import { VoidPayableInvoiceDialog } from "./VoidPayableInvoiceDialog";
import { PayableInvoiceEmptyState } from "./PayableInvoiceEmptyState";
import { PayableInvoiceMobileCard } from "./PayableInvoiceMobileCard";
import { PayableInvoiceRowActions } from "./PayableInvoiceRowActions";
import { PayableInvoiceStatusBadge } from "./PayableInvoiceStatusBadge";
import { PayableInvoiceTableSkeleton } from "./PayableInvoiceTableSkeleton";
import { payableInvoiceListPadding } from "./layout/payable-invoice-list-layout";
import {
  usePaymentManager,
  useCreditNoteManager,
  useDebitNoteManager,
  PaymentFormModal,
  CreditNoteFormModal,
  DebitNoteFormModal,
} from "../mov-cxp";

interface PayableInvoicesTableProps {
  invoices: ServerPayableInvoice[];
  isLoading: boolean;
  isFetching?: boolean;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  sortBy: PayableInvoiceSortKey;
  sortOrder: SortOrder;
  onSort: (key: PayableInvoiceSortKey, order?: SortOrder) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

function PayableInvoicePagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  PayableInvoicesTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        payableInvoiceListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "payable invoice" : "payable invoices"}
      </p>

      <Pagination className="mx-0 w-auto justify-end">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              onClick={() => onPageChange(currentPage - 1)}
              className={cn(
                "cursor-pointer",
                (currentPage <= 1 || totalPages <= 1) &&
                  "pointer-events-none opacity-50",
              )}
            />
          </PaginationItem>

          {getPageNumbers(totalPages, currentPage).map((page, index) => (
            <PaginationItem key={index} className="hidden sm:list-item">
              {page === "ellipsis" ? (
                <PaginationEllipsis />
              ) : (
                <PaginationLink
                  onClick={() => onPageChange(page as number)}
                  isActive={currentPage === page}
                  className="cursor-pointer"
                >
                  {page}
                </PaginationLink>
              )}
            </PaginationItem>
          ))}

          <PaginationItem>
            <PaginationNext
              onClick={() => onPageChange(currentPage + 1)}
              className={cn(
                "cursor-pointer",
                (currentPage >= totalPages || totalPages <= 1) &&
                  "pointer-events-none opacity-50",
              )}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

export function PayableInvoicesTable({
  invoices,
  isLoading,
  isFetching = false,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  sortBy,
  sortOrder,
  onSort,
  hasActiveFilters,
  onClearFilters,
}: PayableInvoicesTableProps) {
  const { closed } = usePeriod();
  const paymentManager = usePaymentManager();
  const creditNoteManager = useCreditNoteManager();
  const debitNoteManager = useDebitNoteManager();
  const voidMutation = useVoidPayableInvoice();
  const [voidTarget, setVoidTarget] = useState<ServerPayableInvoice | null>(
    null,
  );

  const handleVoidConfirm = async () => {
    if (!voidTarget) return;
    try {
      await voidMutation.mutateAsync(voidTarget.PIGOrgSecuencia);
      toast.success("Invoice voided");
      setVoidTarget(null);
    } catch (error) {
      handleMutationError(error);
    }
  };

  const rowActionHandlers = {
    isPeriodClosed: closed,
    isVoiding: voidMutation.isPending,
    onRegisterPayment: paymentManager.open,
    onCreditNote: creditNoteManager.open,
    onDebitNote: debitNoteManager.open,
    onVoid: setVoidTarget,
  };

  // The movement modals stay mounted regardless of the list state, so a payment
  // or note opened from a row survives the list re-rendering underneath it.
  const modals = (
    <>
      <PaymentFormModal
        isOpen={paymentManager.isOpen}
        onClose={paymentManager.close}
        form={paymentManager.form}
        onSubmit={paymentManager.onSubmit}
        isLoading={paymentManager.isMutating}
        invoiceCreatedAt={paymentManager.invoiceCreatedAt}
      />
      <CreditNoteFormModal
        isOpen={creditNoteManager.isOpen}
        onClose={creditNoteManager.close}
        form={creditNoteManager.form}
        onSubmit={creditNoteManager.onSubmit}
        isLoading={creditNoteManager.isMutating}
        invoiceCreatedAt={creditNoteManager.invoiceCreatedAt}
      />
      <DebitNoteFormModal
        isOpen={debitNoteManager.isOpen}
        onClose={debitNoteManager.close}
        form={debitNoteManager.form}
        onSubmit={debitNoteManager.onSubmit}
        isLoading={debitNoteManager.isMutating}
        invoiceCreatedAt={debitNoteManager.invoiceCreatedAt}
      />
      <VoidPayableInvoiceDialog
        isOpen={voidTarget != null}
        onClose={() => setVoidTarget(null)}
        onConfirm={handleVoidConfirm}
        invoiceNumber={voidTarget?.PIGNro ?? 0}
        isVoiding={voidMutation.isPending}
      />
    </>
  );

  if (isLoading) {
    return <PayableInvoiceTableSkeleton />;
  }

  if (invoices.length === 0) {
    return (
      <>
        <PayableInvoiceEmptyState
          hasFilters={hasActiveFilters}
          onClearFilters={onClearFilters}
        />
        {modals}
      </>
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div
        className={cn("space-y-3 py-4 md:hidden", payableInvoiceListPadding.x)}
      >
        {invoices.map((invoice) => (
          <PayableInvoiceMobileCard
            key={invoice.PIGId}
            invoice={invoice}
            {...rowActionHandlers}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", payableInvoiceListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Invoice #"
                  columnKey="PIGNro"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                  className="pl-0"
                />
                <SortableTableHead
                  label="Supplier inv. #"
                  columnKey="PIGNroFactura"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                />
                <SortableTableHead
                  label="Supplier"
                  columnKey="supplier"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                />
                {/* Aggregated across the PO join — not sortable in SQL */}
                <TableHead>PO #</TableHead>
                <SortableTableHead
                  label="Date"
                  columnKey="PIGFechaCreado"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                />
                <SortableTableHead
                  label="Due date"
                  columnKey="PIGFechaVencimiento"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                />
                <SortableTableHead
                  label="Balance"
                  columnKey="PIGSaldo"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                  className="text-right"
                />
                <SortableTableHead
                  label="Status"
                  columnKey="PIGEstado"
                  sortBy={sortBy}
                  sortOrder={sortOrder}
                  onSort={onSort}
                />
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow
                  key={invoice.PIGId}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="pl-0">
                    <Link
                      href={`/payable-invoices/${invoice.PIGOrgSecuencia}`}
                      className="font-medium text-foreground transition-colors hover:text-primary"
                    >
                      #{invoice.PIGNro}
                    </Link>
                  </TableCell>
                  <TableCell>{invoice.PIGNroFactura ?? "—"}</TableCell>
                  <TableCell>
                    <span className="line-clamp-2">
                      {invoice.mproved?.MPDescripcion ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell>{coveredPurchaseOrders(invoice)}</TableCell>
                  <TableCell>
                    {formatearFecha(invoice.PIGFechaCreado)}
                  </TableCell>
                  <TableCell>
                    {invoice.PIGFechaVencimiento
                      ? formatearFecha(invoice.PIGFechaVencimiento)
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatearMoneda(Number(invoice.PIGSaldo))}
                  </TableCell>
                  <TableCell>
                    <PayableInvoiceStatusBadge status={invoice.PIGEstado} />
                  </TableCell>
                  <TableCell className="pr-0">
                    <PayableInvoiceRowActions
                      invoice={invoice}
                      {...rowActionHandlers}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <PayableInvoicePagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />

      {modals}
    </div>
  );
}
