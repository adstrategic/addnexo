"use client";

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
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useState } from "react";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import invoiceApi from "../services/invoices.api";
import { usePeriod } from "@/lib/context/period-context";
import {
  cn,
  formatearFecha,
  formatearMoneda,
  getDaysFromDueDate,
  getPageNumbers,
} from "@/lib/utils";
import {
  EstadoInvoice,
  type InvoiceSortKey,
  type ServerInvoice,
} from "../schemas/invoices-response.schema";
import {
  usePaymentManager,
  useDebitNoteManager,
  useCreditNoteManager,
  useCreditNoteWithReturnManager,
  PaymentFormModal,
  DebitNoteFormModal,
  CreditNoteFormModal,
  CreditNoteWithReturnDialog,
} from "../mov-cxc";
import { InvoiceEmptyState } from "./InvoiceEmptyState";
import { InvoiceDueIndicator } from "./InvoiceDueIndicator";
import { InvoiceLoadTypeBadge } from "./InvoiceLoadTypeBadge";
import { InvoiceMobileCard } from "./InvoiceMobileCard";
import { InvoiceRowActions } from "./InvoiceRowActions";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";
import { InvoiceTableSkeleton } from "./InvoiceTableSkeleton";
import { invoiceListPadding } from "./layout/invoice-list-layout";

interface InvoicesTableProps {
  invoices: ServerInvoice[];
  isLoading: boolean;
  isFetching?: boolean;
  showTestInvoicePdfDownload?: boolean;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  sortBy: InvoiceSortKey;
  sortOrder: SortOrder;
  onSort: (key: InvoiceSortKey) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

function InvoicePagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  InvoicesTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        invoiceListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "invoice" : "invoices"}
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

export function InvoicesTable({
  invoices,
  isLoading,
  isFetching = false,
  showTestInvoicePdfDownload = false,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  sortBy,
  sortOrder,
  onSort,
  hasActiveFilters,
  onClearFilters,
}: InvoicesTableProps) {
  const [invoicePdfDownloadingSecuencia, setInvoicePdfDownloadingSecuencia] =
    useState<number | null>(null);

  const today = usePeriod().todayIso();
  const paymentManager = usePaymentManager();
  const debitNoteManager = useDebitNoteManager();
  const creditNoteManager = useCreditNoteManager();
  const creditNoteWithReturnManager = useCreditNoteWithReturnManager();

  const sortProps = { sortBy, sortOrder, onSort };

  const handleAddPayment = (invoice: ServerInvoice) => {
    paymentManager.open(invoice.FGId, invoice.FGFechaCreado, invoice.FGPago);
  };

  const handleDebitNote = (invoice: ServerInvoice) => {
    debitNoteManager.open(invoice.FGId, invoice.FGFechaCreado);
  };

  const handleCreditNote = (invoice: ServerInvoice) => {
    creditNoteManager.open(invoice.FGId, invoice.FGFechaCreado);
  };

  const handleReturnInventory = (invoice: ServerInvoice) => {
    creditNoteWithReturnManager.open(invoice.FGId, invoice.FGFechaCreado);
  };

  const handleDownloadPdf = async (sequence: number) => {
    try {
      setInvoicePdfDownloadingSecuencia(sequence);
      await invoiceApi.downloadInvoicePDF(sequence);
    } catch (err) {
      console.error("Test invoice PDF download failed:", err);
    } finally {
      setInvoicePdfDownloadingSecuencia(null);
    }
  };

  if (isLoading) {
    return <InvoiceTableSkeleton />;
  }

  if (invoices.length === 0) {
    return (
      <InvoiceEmptyState
        hasFilters={hasActiveFilters}
        onClearFilters={onClearFilters}
      />
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div className={cn("space-y-3 py-4 md:hidden", invoiceListPadding.x)}>
        {invoices.map((invoice) => (
          <InvoiceMobileCard
            key={invoice.FGId}
            invoice={invoice}
            showTestInvoicePdfDownload={showTestInvoicePdfDownload}
            isDownloadingPdf={
              invoicePdfDownloadingSecuencia === invoice.FGOrgSecuencia
            }
            onDownloadPdf={handleDownloadPdf}
            onAddPayment={handleAddPayment}
            onDebitNote={handleDebitNote}
            onCreditNote={handleCreditNote}
            onReturnInventory={handleReturnInventory}
          />
        ))}
      </div>

      <div className={cn("hidden py-4 md:block", invoiceListPadding.x)}>
        <ScrollArea>
          <Table className="w-max min-w-full">
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Invoice"
                  columnKey="invoiceNumber"
                  className="pl-0"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Type"
                  columnKey="originalLoad"
                  {...sortProps}
                />
                <SortableTableHead
                  label="PO"
                  columnKey="purchaseOrder"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Client"
                  columnKey="client"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Vendor"
                  columnKey="vendor"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Issued"
                  columnKey="issuedDate"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Due date"
                  columnKey="dueDate"
                  {...sortProps}
                />
                <TableHead>Due</TableHead>
                <SortableTableHead
                  label="Total"
                  columnKey="totalAmount"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Balance"
                  columnKey="balance"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Status"
                  columnKey="status"
                  {...sortProps}
                />
                <TableHead className="w-[72px] pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => {
                const isActive = invoice.FGEstado === EstadoInvoice.ACTIVE;
                const isOverdue = invoice.FGEstado === EstadoInvoice.OVERDUE;
                const { isOverdue30 } = getDaysFromDueDate(
                  invoice.FGFechaVencimiento,
                  today,
                );
                const showRedAmounts = (isActive || isOverdue) && isOverdue30;

                return (
                  <TableRow
                    key={invoice.FGId}
                    className="transition-colors hover:bg-muted/40"
                  >
                    <TableCell className="pl-0">
                      <span className="font-medium">#{invoice.FGNro}</span>
                    </TableCell>
                    <TableCell>
                      <InvoiceLoadTypeBadge
                        isBalanceInvoice={Boolean(invoice.FGFacturaDeSaldo)}
                      />
                    </TableCell>
                    <TableCell>{invoice.FGPurchaseOrder || "—"}</TableCell>
                    <TableCell>
                      <span className="line-clamp-2">
                        {invoice.cltemae?.CRazonSocial || "—"}
                      </span>
                    </TableCell>
                    <TableCell>{invoice.vendedor?.VNombre || "—"}</TableCell>
                    <TableCell>
                      {formatearFecha(invoice.FGFechaCreado)}
                    </TableCell>
                    <TableCell>
                      {formatearFecha(invoice.FGFechaVencimiento)}
                    </TableCell>
                    <TableCell>
                      <InvoiceDueIndicator
                        dueDate={invoice.FGFechaVencimiento}
                        status={invoice.FGEstado}
                      />
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          showRedAmounts
                            ? "font-medium text-red-600 dark:text-red-400"
                            : "text-muted-foreground",
                        )}
                      >
                        {formatearMoneda(invoice.FGValorTotalNeto)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "font-medium",
                          showRedAmounts
                            ? "text-red-600 dark:text-red-400"
                            : "text-foreground",
                        )}
                      >
                        {formatearMoneda(invoice.FGSaldo)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge status={invoice.FGEstado} />
                    </TableCell>
                    <TableCell className="pr-0">
                      <InvoiceRowActions
                        invoice={invoice}
                        showTestInvoicePdfDownload={showTestInvoicePdfDownload}
                        isDownloadingPdf={
                          invoicePdfDownloadingSecuencia ===
                          invoice.FGOrgSecuencia
                        }
                        onDownloadPdf={handleDownloadPdf}
                        onAddPayment={handleAddPayment}
                        onDebitNote={handleDebitNote}
                        onCreditNote={handleCreditNote}
                        onReturnInventory={handleReturnInventory}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>

      <InvoicePagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />

      <PaymentFormModal
        isOpen={paymentManager.isOpen}
        onClose={paymentManager.close}
        form={paymentManager.form}
        onSubmit={paymentManager.onSubmit}
        isLoading={paymentManager.isMutating}
        invoiceCreatedAt={paymentManager.invoiceCreatedAt}
      />

      <DebitNoteFormModal
        isOpen={debitNoteManager.isOpen}
        onClose={debitNoteManager.close}
        form={debitNoteManager.form}
        onSubmit={debitNoteManager.onSubmit}
        isLoading={debitNoteManager.isMutating}
        invoiceCreatedAt={debitNoteManager.invoiceCreatedAt}
      />

      <CreditNoteFormModal
        isOpen={creditNoteManager.isOpen}
        onClose={creditNoteManager.close}
        form={creditNoteManager.form}
        onSubmit={creditNoteManager.onSubmit}
        isLoading={creditNoteManager.isMutating}
        invoiceCreatedAt={creditNoteManager.invoiceCreatedAt}
      />

      {invoices.length > 0 ? (
        <CreditNoteWithReturnDialog
          open={creditNoteWithReturnManager.isOpen}
          onOpenChange={creditNoteWithReturnManager.close}
          invoiceId={creditNoteWithReturnManager.invoiceId || 0}
          form={creditNoteWithReturnManager.form}
          onSubmit={creditNoteWithReturnManager.onSubmit}
          isLoading={creditNoteWithReturnManager.isMutating}
          invoiceCreatedAt={creditNoteWithReturnManager.invoiceCreatedAt}
        />
      ) : null}
    </div>
  );
}
