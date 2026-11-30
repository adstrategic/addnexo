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
import Link from "next/link";
import { useState } from "react";
import { formatearFecha, formatearMoneda, getPageNumbers } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { SortableTableHead } from "@/components/shared/SortableTableHead";
import type { SortOrder } from "@/hooks/useListSort";
import { useRole } from "@/hooks/useRole";
import type {
  DispatchOrderResponse,
  DispatchOrderSortKey,
} from "../schemas/dispatch-order-response.schema";
import { useDispatchOrderToInvoice } from "../hooks/useDispatchOrderToInvoice";
import { useDispatchOrderAnnulment } from "../hooks/useDispatchOrderAnnulment";
import { useRegenerateEmittedDispatchPdf } from "../hooks/useDispatchOrders";
import { DispatchOrderDialog } from "./DispatchOrderDialog";
import { DispatchOrderReturnDialog } from "./DispatchOrderReturnDialog";
import { DispatchOrderToInvoiceModal } from "./DispatchOrderToInvoiceModal";
import { DispatchOrderAnnulModal } from "./DispatchOrderAnnulModal";
import { DispatchOrderEmptyState } from "./DispatchOrderEmptyState";
import { DispatchOrderMobileCard } from "./DispatchOrderMobileCard";
import { DispatchOrderRowActions } from "./DispatchOrderRowActions";
import { DispatchOrderStatusBadge } from "./DispatchOrderStatusBadge";
import { EmailRecipientsDialog } from "@/components/shared/email-recipients-dialog";
import { DispatchOrderSignedDocumentDialog } from "./DispatchOrderSignedDocumentDialog";
import {
  isSignedDocumentMissing,
  SignedDocumentMissingBadge,
} from "./SignedDocumentReminder";
import { DispatchOrderTableSkeleton } from "./DispatchOrderTableSkeleton";
import { dispatchOrderListPadding } from "./layout/dispatch-order-list-layout";

interface DispatchOrdersTableProps {
  dispatchOrders: DispatchOrderResponse[];
  isLoading: boolean;
  isFetching?: boolean;
  onDelete?: (payload: { sequence: number; number: number }) => void;
  onDispatch?: () => void;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  sortBy: DispatchOrderSortKey;
  sortOrder: SortOrder;
  onSort: (key: DispatchOrderSortKey) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

function DispatchOrderPagination({
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
}: Pick<
  DispatchOrdersTableProps,
  "currentPage" | "totalPages" | "totalItems" | "onPageChange"
>) {
  if (totalItems === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 border-t border-border py-4 sm:flex-row",
        dispatchOrderListPadding.x,
      )}
    >
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages} · {totalItems}{" "}
        {totalItems === 1 ? "dispatch order" : "dispatch orders"}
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

export function DispatchOrdersTable({
  dispatchOrders,
  isLoading,
  isFetching = false,
  onDelete,
  onDispatch,
  currentPage,
  totalPages,
  totalItems,
  onPageChange,
  sortBy,
  sortOrder,
  onSort,
  hasActiveFilters,
  onClearFilters,
}: DispatchOrdersTableProps) {
  const [dispatchDialogOpen, setDispatchDialogOpen] = useState(false);
  const [selectedDispatchOrderSequence, setSelectedDispatchOrderSequence] =
    useState<number | null>(null);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [selectedDispatchOrderForReturn, setSelectedDispatchOrderForReturn] =
    useState<DispatchOrderResponse | null>(null);
  // Order being re-emitted (recipients dialog) / getting its signed document.
  const [reemitOrder, setReemitOrder] = useState<DispatchOrderResponse | null>(
    null,
  );
  const [signedDocumentOrder, setSignedDocumentOrder] =
    useState<DispatchOrderResponse | null>(null);

  const invoiceConversion = useDispatchOrderToInvoice();
  const annulment = useDispatchOrderAnnulment();
  const regenerateEmittedPdf = useRegenerateEmittedDispatchPdf();
  const { can } = useRole();
  const canViewPrices = can({ dispatchOrder: ["read"] });
  const sortProps = { sortBy, sortOrder, onSort };

  const handleDispatch = (sequence: number) => {
    setSelectedDispatchOrderSequence(sequence);
    setDispatchDialogOpen(true);
  };

  const handleReturn = (dispatchOrder: DispatchOrderResponse) => {
    setSelectedDispatchOrderForReturn(dispatchOrder);
    setReturnDialogOpen(true);
  };

  const handleRegeneratePdf = (sequence: number) => {
    setReemitOrder(
      dispatchOrders.find((o) => o.DOGOrgSecuencia === sequence) ?? null,
    );
  };

  const isReemitting = (order: DispatchOrderResponse) =>
    regenerateEmittedPdf.isPending &&
    reemitOrder?.DOGOrgSecuencia === order.DOGOrgSecuencia;

  if (isLoading) {
    return <DispatchOrderTableSkeleton />;
  }

  if (dispatchOrders.length === 0) {
    return (
      <DispatchOrderEmptyState
        hasFilters={hasActiveFilters}
        onClearFilters={onClearFilters}
      />
    );
  }

  return (
    <div
      className={cn("relative", isFetching && "opacity-70 transition-opacity")}
    >
      <div
        className={cn("space-y-3 py-4 md:hidden", dispatchOrderListPadding.x)}
      >
        {dispatchOrders.map((dispatchOrder) => (
          <DispatchOrderMobileCard
            key={dispatchOrder.DOGId}
            dispatchOrder={dispatchOrder}
            canViewPrices={canViewPrices}
            onDelete={onDelete}
            onDispatch={handleDispatch}
            onReturn={handleReturn}
            onConvertToInvoice={invoiceConversion.openModal}
            onAnnul={annulment.openModal}
            onRegeneratePdf={handleRegeneratePdf}
            onUploadSignedDocument={setSignedDocumentOrder}
            isRegeneratingPdf={isReemitting(dispatchOrder)}
          />
        ))}
      </div>

      <div className={cn("hidden md:block", dispatchOrderListPadding.x)}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  label="Order"
                  columnKey="number"
                  className="pl-0"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Client"
                  columnKey="client"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Date"
                  columnKey="date"
                  {...sortProps}
                />
                <SortableTableHead
                  label="Vendor"
                  columnKey="vendor"
                  {...sortProps}
                />
                {canViewPrices ? (
                  <SortableTableHead
                    label="Total"
                    columnKey="total"
                    {...sortProps}
                  />
                ) : null}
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
              {dispatchOrders.map((dispatchOrder) => (
                <TableRow
                  key={dispatchOrder.DOGId}
                  className="transition-colors hover:bg-muted/40"
                >
                  <TableCell className="pl-0">
                    <div className="space-y-1">
                      <Link
                        href={`/dispatch-orders/${dispatchOrder.DOGOrgSecuencia}`}
                        className="font-medium text-foreground transition-colors hover:text-primary"
                      >
                        #{dispatchOrder.DOGNro}
                      </Link>
                      {dispatchOrder.DOGPurchaseOrder ? (
                        <p className="text-xs text-muted-foreground">
                          PO {dispatchOrder.DOGPurchaseOrder}
                        </p>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="line-clamp-2">
                      {dispatchOrder.cltemae?.CRazonSocial || "N/A"}
                    </span>
                  </TableCell>
                  <TableCell>
                    {formatearFecha(dispatchOrder.DOGFechaCreado)}
                  </TableCell>
                  <TableCell>
                    {dispatchOrder.vendedor?.VNombre || "N/A"}
                  </TableCell>
                  {canViewPrices ? (
                    <TableCell>
                      {formatearMoneda(
                        Number(dispatchOrder.DOGValorTotalNeto ?? 0),
                      )}
                    </TableCell>
                  ) : null}
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <DispatchOrderStatusBadge
                        status={dispatchOrder.DOGEstado}
                      />
                      {isSignedDocumentMissing(dispatchOrder) ? (
                        <SignedDocumentMissingBadge />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="pr-0">
                    <DispatchOrderRowActions
                      dispatchOrder={dispatchOrder}
                      onDelete={onDelete}
                      onDispatch={handleDispatch}
                      onReturn={handleReturn}
                      onConvertToInvoice={invoiceConversion.openModal}
                      onAnnul={annulment.openModal}
                      onRegeneratePdf={handleRegeneratePdf}
                      onUploadSignedDocument={setSignedDocumentOrder}
                      isRegeneratingPdf={isReemitting(dispatchOrder)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <DispatchOrderPagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={onPageChange}
      />

      {selectedDispatchOrderSequence !== null ? (
        <DispatchOrderDialog
          open={dispatchDialogOpen}
          onOpenChange={(open) => {
            setDispatchDialogOpen(open);
            if (!open) setSelectedDispatchOrderSequence(null);
          }}
          dispatchOrderSequence={selectedDispatchOrderSequence}
          onSuccess={() => onDispatch?.()}
        />
      ) : null}

      {selectedDispatchOrderForReturn ? (
        <DispatchOrderReturnDialog
          open={returnDialogOpen}
          onOpenChange={(open) => {
            setReturnDialogOpen(open);
            if (!open) setSelectedDispatchOrderForReturn(null);
          }}
          dispatchOrder={selectedDispatchOrderForReturn}
        />
      ) : null}

      {invoiceConversion.selectedDispatchOrder ? (
        <DispatchOrderToInvoiceModal
          isOpen={invoiceConversion.isModalOpen}
          onClose={invoiceConversion.closeModal}
          onConfirm={invoiceConversion.handleConfirm}
          dispatchOrder={invoiceConversion.selectedDispatchOrder}
          isCreating={invoiceConversion.isCreating}
        />
      ) : null}

      {reemitOrder ? (
        <EmailRecipientsDialog
          open
          onOpenChange={(open) => {
            if (!open) setReemitOrder(null);
          }}
          title={`Re-emit dispatch order #${String(reemitOrder.DOGNro)}`}
          description="The warehouse gets the updated pick list and the client the updated document."
          confirmLabel="Re-emit & send"
          documentLabel="dispatch order"
          defaultRecipients={[reemitOrder.DOGCorreo1, reemitOrder.DOGCorreo2]}
          onConfirm={(emails) =>
            regenerateEmittedPdf.mutateAsync({
              emails,
              secuencia: reemitOrder.DOGOrgSecuencia,
            })
          }
        />
      ) : null}

      {signedDocumentOrder ? (
        <DispatchOrderSignedDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) setSignedDocumentOrder(null);
          }}
          dispatchOrderSequence={signedDocumentOrder.DOGOrgSecuencia}
          dispatchOrderNumber={signedDocumentOrder.DOGNro}
        />
      ) : null}

      {annulment.selectedDispatchOrder ? (
        <DispatchOrderAnnulModal
          isOpen={annulment.isModalOpen}
          onClose={annulment.closeModal}
          onConfirm={annulment.handleConfirm}
          dispatchOrder={annulment.selectedDispatchOrder}
          isAnulling={annulment.isAnulling}
        />
      ) : null}
    </div>
  );
}
