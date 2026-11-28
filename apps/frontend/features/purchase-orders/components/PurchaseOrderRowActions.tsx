"use client";

import Link from "next/link";
import { useRole } from "@/hooks/useRole";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Download,
  Edit,
  Eye,
  MoreHorizontal,
  PackageOpen,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import type { PurchaseOrderListItem } from "../schemas/purchase-order-response.schema";
import {
  useDownloadPurchaseOrderPdf,
  useReissuePurchaseOrder,
} from "../hooks/usePurchaseOrders";
import { useState } from "react";
import { EmailRecipientsDialog } from "@/components/shared/email-recipients-dialog";

interface PurchaseOrderRowActionsProps {
  purchaseOrder: PurchaseOrderListItem;
  onDelete?: (payload: { sequence: number; number: number }) => void;
}

export function PurchaseOrderRowActions({
  purchaseOrder,
  onDelete,
}: PurchaseOrderRowActionsProps) {
  const { can } = useRole();
  const canIssue = can({ purchaseOrder: ["issue"] });
  const canDelete = can({ purchaseOrder: ["delete"] });
  const canRegisterPackageList = can({ purchaseOrder: ["update"] });

  const downloadPdf = useDownloadPurchaseOrderPdf();
  const reissue = useReissuePurchaseOrder();

  const isDraft = purchaseOrder.POGEstado === "DRAFT";
  const isIssued = purchaseOrder.POGEstado === "ISSUED";
  const isMain = purchaseOrder.POGTipo === "MAIN";
  const sequence = purchaseOrder.POGOrgSecuencia;
  const label = `Actions for purchase order #${purchaseOrder.POGNro}`;
  const isBusy = downloadPdf.isPending || reissue.isPending;
  const [isReissueOpen, setIsReissueOpen] = useState(false);

  return (
    <>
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
              href={`/purchase-orders/${sequence}`}
              className="flex items-center gap-2"
            >
              <Eye
                className="size-4 text-blue-800 dark:text-blue-400"
                aria-hidden
              />
              View details
            </Link>
          </DropdownMenuItem>

          {isDraft ? (
            <>
              <DropdownMenuItem
                asChild
                className="cursor-pointer text-amber-600 focus:text-amber-600 dark:text-amber-400 dark:focus:text-amber-400"
              >
                <Link
                  href={`/purchase-orders/${sequence}/edit`}
                  className="flex items-center gap-2"
                >
                  <Edit
                    className="size-4 text-amber-600 dark:text-amber-400"
                    aria-hidden
                  />
                  Edit
                </Link>
              </DropdownMenuItem>
              {canIssue ? (
                <DropdownMenuItem
                  asChild
                  className="cursor-pointer text-emerald-600 focus:text-emerald-600 dark:text-emerald-400 dark:focus:text-emerald-400"
                >
                  <Link
                    href={`/purchase-orders/${sequence}/issue`}
                    className="flex items-center gap-2"
                  >
                    <Send
                      className="size-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                    Issue
                  </Link>
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}

          {isIssued ? (
            <>
              {isMain && canRegisterPackageList ? (
                <DropdownMenuItem
                  asChild
                  className="cursor-pointer text-sky-700 focus:text-sky-700 dark:text-sky-400 dark:focus:text-sky-400"
                >
                  <Link
                    href={`/purchase-orders/${sequence}/register-package-list`}
                    className="flex items-center gap-2"
                  >
                    <PackageOpen
                      className="size-4 text-sky-700 dark:text-sky-400"
                      aria-hidden
                    />
                    Register package list
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {canIssue ? (
                <DropdownMenuItem
                  className="cursor-pointer text-emerald-700 focus:text-emerald-700 dark:text-emerald-400 dark:focus:text-emerald-400"
                  disabled={isBusy}
                  onClick={() => setIsReissueOpen(true)}
                >
                  <RefreshCw className="size-4" aria-hidden />
                  Reissue
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="cursor-pointer"
                disabled={isBusy}
                onClick={() => downloadPdf.mutate(sequence)}
              >
                <Download className="size-4" aria-hidden />
                {downloadPdf.isPending ? "Downloading…" : "Download PDF"}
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
                    number: purchaseOrder.POGNro,
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden />
                Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <EmailRecipientsDialog
        open={isReissueOpen}
        onOpenChange={setIsReissueOpen}
        title={`Re-issue purchase order #${String(purchaseOrder.POGNro)}`}
        description="Regenerates the PDF from the current items and sends it again."
        confirmLabel="Re-issue & send"
        documentLabel="purchase order"
        defaultRecipients={[purchaseOrder.POGCorreo1, purchaseOrder.POGCorreo2]}
        onConfirm={(emails) =>
          reissue.mutateAsync({ emails, secuencia: sequence })
        }
      />
    </>
  );
}
