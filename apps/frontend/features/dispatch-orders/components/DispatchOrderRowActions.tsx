"use client";

import Link from "next/link";
import { useRole } from "@/hooks/useRole";
import { usePeriod } from "@/lib/context/period-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Edit,
  Eye,
  FileText,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Truck,
  Upload,
  ListChecks,
  XCircle,
} from "lucide-react";
import { isSignedDocumentMissing } from "./SignedDocumentReminder";
import type { DispatchOrderResponse } from "../schemas/dispatch-order-response.schema";
import { INVOICE_CONVERSION_ENABLED } from "../lib/utils";

interface DispatchOrderRowActionsProps {
  dispatchOrder: DispatchOrderResponse;
  onDelete?: (payload: { sequence: number; number: number }) => void;
  onDispatch: (sequence: number) => void;
  onReturn: (dispatchOrder: DispatchOrderResponse) => void;
  onConvertToInvoice: (dispatchOrder: DispatchOrderResponse) => void;
  onAnnul: (dispatchOrder: DispatchOrderResponse) => void;
  /** Opens the re-emit (recipients) dialog. */
  onRegeneratePdf: (sequence: number) => void;
  onUploadSignedDocument: (dispatchOrder: DispatchOrderResponse) => void;
  isRegeneratingPdf?: boolean;
}

export function DispatchOrderRowActions({
  dispatchOrder,
  onDelete,
  onDispatch,
  onReturn,
  onConvertToInvoice,
  onAnnul,
  onRegeneratePdf,
  onUploadSignedDocument,
  isRegeneratingPdf = false,
}: DispatchOrderRowActionsProps) {
  const { can } = useRole();
  // Inventory only changes in the current, open period; any other active
  // period is read-only here (the server enforces the same rule).
  const { inventoryWritable: canWrite } = usePeriod();
  // Action-level gating: warehouse_manager lacks emit/void/delete.
  const canEmit = canWrite && can({ dispatchOrder: ["emit"] });
  const canVoid = canWrite && can({ dispatchOrder: ["void"] });
  const canDelete = canWrite && can({ dispatchOrder: ["delete"] });
  const canEditItems = canWrite && can({ dispatchOrder: ["update"] });
  const canReemit = canWrite && can({ dispatchOrder: ["create"] });
  const canUploadSigned = can({ dispatchOrder: ["dispatch"] });

  const isDraft = dispatchOrder.DOGEstado === "DRAFT";
  const isEmitted = dispatchOrder.DOGEstado === "EMITTED";
  const isDispatched = dispatchOrder.DOGEstado === "DISPATCHED";
  const isAnulated = dispatchOrder.DOGEstado === "ANULATED";
  // Emitted before inventory moved to dispatch time: items can't be edited.
  const isLegacyEmitted = isEmitted && !dispatchOrder.DOGEmittedItemsSignature;
  // The items changed since the last emission: re-emit before dispatching.
  const needsPdfRefresh =
    Boolean(dispatchOrder.DOGEmittedPdfNeedsWarehouseRefresh) &&
    !isLegacyEmitted;
  const signedDocumentMissing = isSignedDocumentMissing(dispatchOrder);
  const sequence = dispatchOrder.DOGOrgSecuencia;
  const label = `Actions for dispatch order #${dispatchOrder.DOGNro}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 cursor-pointer"
          aria-label={label}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          asChild
          className="cursor-pointer text-blue-800 focus:text-blue-800 dark:text-blue-400 dark:focus:text-blue-400"
        >
          <Link
            href={`/dispatch-orders/${sequence}`}
            className="flex items-center gap-2"
          >
            <Eye
              className="size-4 text-blue-800 dark:text-blue-400"
              aria-hidden
            />
            View details
          </Link>
        </DropdownMenuItem>

        {!isAnulated ? (
          <>
            {isDraft && canWrite ? (
              <>
                <DropdownMenuItem
                  asChild
                  className="cursor-pointer text-amber-600 focus:text-amber-600 dark:text-amber-400 dark:focus:text-amber-400"
                >
                  <Link
                    href={`/dispatch-orders/${sequence}/edit`}
                    className="flex items-center gap-2"
                  >
                    <Edit
                      className="size-4 text-amber-600 dark:text-amber-400"
                      aria-hidden
                    />
                    Edit
                  </Link>
                </DropdownMenuItem>
                {canEmit ? (
                  <DropdownMenuItem
                    asChild
                    className="cursor-pointer text-violet-600 focus:text-violet-600 dark:text-violet-400 dark:focus:text-violet-400"
                  >
                    <Link
                      href={`/dispatch-orders/${sequence}/emit`}
                      className="flex items-center gap-2"
                    >
                      <Send
                        className="size-4 text-violet-600 dark:text-violet-400"
                        aria-hidden
                      />
                      Emit
                    </Link>
                  </DropdownMenuItem>
                ) : null}
              </>
            ) : null}

            {isEmitted && canEditItems && !isLegacyEmitted ? (
              <DropdownMenuItem
                asChild
                className="cursor-pointer text-amber-600 focus:text-amber-600 dark:text-amber-400 dark:focus:text-amber-400"
              >
                <Link
                  href={`/dispatch-orders/${sequence}/edit`}
                  className="flex items-center gap-2"
                >
                  <ListChecks
                    className="size-4 text-amber-600 dark:text-amber-400"
                    aria-hidden
                  />
                  Edit items
                </Link>
              </DropdownMenuItem>
            ) : null}

            {isEmitted && canWrite ? (
              <>
                <DropdownMenuItem
                  className="cursor-pointer text-blue-600 focus:text-blue-600 dark:text-blue-400 dark:focus:text-blue-400"
                  disabled={needsPdfRefresh}
                  title={
                    needsPdfRefresh
                      ? "The items changed after the last emission. Re-emit the order before dispatching."
                      : undefined
                  }
                  onClick={() => {
                    if (!needsPdfRefresh) onDispatch(sequence);
                  }}
                >
                  <Truck
                    className="size-4 text-blue-600 dark:text-blue-400"
                    aria-hidden
                  />
                  Dispatch
                </DropdownMenuItem>
                {needsPdfRefresh && canReemit ? (
                  <DropdownMenuItem
                    className="cursor-pointer text-amber-700 focus:text-amber-700 dark:text-amber-400 dark:focus:text-amber-400"
                    disabled={isRegeneratingPdf}
                    onClick={() => onRegeneratePdf(sequence)}
                  >
                    <RefreshCw className="size-4" aria-hidden />
                    Re-emit & notify
                  </DropdownMenuItem>
                ) : null}
              </>
            ) : null}

            {INVOICE_CONVERSION_ENABLED && isDispatched ? (
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={() => onConvertToInvoice(dispatchOrder)}
              >
                <FileText className="size-4" aria-hidden />
                Convert to Invoice
              </DropdownMenuItem>
            ) : null}

            {signedDocumentMissing && canUploadSigned ? (
              <DropdownMenuItem
                className="cursor-pointer text-amber-700 focus:text-amber-700 dark:text-amber-400 dark:focus:text-amber-400"
                onClick={() => onUploadSignedDocument(dispatchOrder)}
              >
                <Upload className="size-4" aria-hidden />
                Upload signed document
              </DropdownMenuItem>
            ) : null}

            {/* Returns only after dispatch: an emitted order hasn't left the warehouse. */}
            {isDispatched && canWrite ? (
              <DropdownMenuItem
                className="cursor-pointer text-orange-600 focus:text-orange-600 dark:text-orange-400 dark:focus:text-orange-400"
                onClick={() => onReturn(dispatchOrder)}
              >
                <RotateCcw className="size-4" aria-hidden />
                Return Inventory
              </DropdownMenuItem>
            ) : null}

            {(isEmitted || isDispatched) && canVoid ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  className="cursor-pointer"
                  onClick={() => onAnnul(dispatchOrder)}
                >
                  <XCircle className="size-4" aria-hidden />
                  Annul
                </DropdownMenuItem>
              </>
            ) : null}

            {isDraft && onDelete && canDelete ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  className="cursor-pointer"
                  onClick={() =>
                    onDelete({
                      sequence,
                      number: dispatchOrder.DOGNro,
                    })
                  }
                >
                  <Trash2 className="size-4" aria-hidden />
                  Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
