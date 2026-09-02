"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Banknote,
  Calendar,
  FileMinus,
  FilePlus,
  FileText,
  Hash,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import {
  EntityDetails,
  type EntityAction,
  type EntitySection,
} from "@/components/shared/EntityDetails";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatearFecha, formatearMoneda } from "@/lib/utils";
import { handleMutationError } from "@/lib/errors/handle-error";
import { usePeriod } from "@/lib/context/period-context";
import {
  usePayableInvoice,
  useVoidPayableInvoice,
} from "../hooks/usePayableInvoices";
import { payableInvoiceUtils } from "../services/payable-invoice-api";
import type { ServerPayableInvoiceItem } from "../types/server-types";
import { VoidPayableInvoiceDialog } from "./VoidPayableInvoiceDialog";
import {
  usePaymentManager,
  useCreditNoteManager,
  useDebitNoteManager,
  useMovimientosCXP,
  PaymentFormModal,
  CreditNoteFormModal,
  DebitNoteFormModal,
  MOV_CXP_TYPE_LABELS,
} from "../mov-cxp";

function formatDate(value?: string | Date | null): string {
  return value ? formatearFecha(value) : "—";
}

function LinesTable({
  lines,
  showQuantity,
}: {
  lines: ServerPayableInvoiceItem[];
  showQuantity: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Description</TableHead>
          {showQuantity && (
            <TableHead className="text-right">Quantity</TableHead>
          )}
          <TableHead className="text-right">Unit</TableHead>
          <TableHead className="text-right">Net</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => (
          <TableRow key={line.PIUId}>
            <TableCell>
              {line.invcaruni?.CKDescripcion || line.PIUDescripcion}
            </TableCell>
            {showQuantity && (
              <TableCell className="text-right">
                {line.PIUCantidadRecibida ?? "—"}
              </TableCell>
            )}
            <TableCell className="text-right">
              {formatearMoneda(Number(line.PIUVrUnitario))}
            </TableCell>
            <TableCell className="text-right">
              {formatearMoneda(Number(line.PIUVrNeto))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function PayableInvoiceDetails({ secuencia }: { secuencia: number }) {
  const router = useRouter();
  const { closed } = usePeriod();
  const { data: inv, isLoading, error } = usePayableInvoice(secuencia);
  const { data: movimientos } = useMovimientosCXP(secuencia);
  const voidMutation = useVoidPayableInvoice();
  const [isVoidDialogOpen, setIsVoidDialogOpen] = useState(false);

  const paymentManager = usePaymentManager();
  const creditNoteManager = useCreditNoteManager();
  const debitNoteManager = useDebitNoteManager();

  const invoiceDate = inv ? new Date(inv.PIGFechaCreado) : new Date();
  const isVoided = inv?.PIGEstado === "VOIDED";
  const isPaid = inv?.PIGEstado === "PAID";
  // SECONDARY invoices only (MAIN package-list invoices have a null PO link).
  const canVoid =
    inv?.PIGEstado === "ACTIVE" && inv.PIGPurchaseOrderGId != null && !closed;

  const lines = inv?.payableInvoiceU || [];
  const coveredOrders = inv?.purchaseOrders || [];

  const handleVoidConfirm = async () => {
    try {
      await voidMutation.mutateAsync(secuencia);
      toast.success("Invoice voided");
      setIsVoidDialogOpen(false);
    } catch (err) {
      handleMutationError(err);
    }
  };

  const groupedByPackageList = useMemo(() => {
    const map = new Map<
      number,
      { label: string; lines: ServerPayableInvoiceItem[] }
    >();
    let hasUngroupedLines = false;
    for (const line of lines) {
      const plg = line.packageListU?.packageListG;
      if (!plg) {
        hasUngroupedLines = true;
        continue;
      }
      const group = map.get(plg.PLGId) ?? {
        label: `PO #${plg.purchaseOrderG?.POGNro ?? "?"} — Package list #${plg.PLGNro} (${formatDate(plg.PLGFechaRecepcion)})`,
        lines: [],
      };
      group.lines.push(line);
      map.set(plg.PLGId, group);
    }
    return {
      groups: Array.from(map.values()),
      flatLines: hasUngroupedLines || map.size === 0 ? lines : [],
      showQuantity: lines.some((l) => l.PIUCantidadRecibida != null),
    };
  }, [lines]);

  const sections: EntitySection[] = inv
    ? [
        {
          title: "Details",
          icon: <FileText className="h-5 w-5" />,
          fields: [
            {
              label: "Status",
              value: (
                <Badge
                  variant={payableInvoiceUtils.estadoBadgeVariant(inv.PIGEstado)}
                  className={payableInvoiceUtils.estadoBadgeClassName(
                    inv.PIGEstado,
                  )}
                >
                  {payableInvoiceUtils.estadoLabel(inv.PIGEstado)}
                </Badge>
              ),
            },
            {
              label: "Supplier",
              value: inv.mproved?.MPDescripcion ?? "—",
            },
            {
              label: "Supplier invoice #",
              value: inv.PIGNroFactura ?? "—",
              icon: <Hash className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label:
                coveredOrders.length === 1
                  ? "Covered purchase order"
                  : "Covered purchase orders",
              value:
                coveredOrders.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {coveredOrders.map((link) =>
                      link.purchaseOrderG ? (
                        <Badge
                          key={link.PPOId}
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() =>
                            router.push(
                              `/purchase-orders/${link.purchaseOrderG!.POGOrgSecuencia}`,
                            )
                          }
                        >
                          PO #{link.purchaseOrderG.POGNro}
                        </Badge>
                      ) : null,
                    )}
                  </div>
                ) : inv.purchaseOrderG ? (
                  <Badge
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() =>
                      router.push(
                        `/purchase-orders/${inv.purchaseOrderG!.POGOrgSecuencia}`,
                      )
                    }
                  >
                    PO #{inv.purchaseOrderG.POGNro}
                  </Badge>
                ) : (
                  "—"
                ),
            },
            {
              label: "Invoice date",
              value: formatDate(inv.PIGFechaCreado),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Due date",
              value: formatDate(inv.PIGFechaVencimiento),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Balance",
              value: formatearMoneda(Number(inv.PIGSaldo)),
            },
            {
              label: "Total",
              value: formatearMoneda(Number(inv.PIGValorTotalBruto)),
            },
          ],
        },
        ...(groupedByPackageList.flatLines.length > 0
          ? [
              {
                title: "Lines",
                icon: <Package className="h-5 w-5" />,
                fields: [],
                customContent: (
                  <LinesTable
                    lines={groupedByPackageList.flatLines}
                    showQuantity={groupedByPackageList.showQuantity}
                  />
                ),
              },
            ]
          : groupedByPackageList.groups.map((group) => ({
              title: group.label,
              icon: <Package className="h-5 w-5" />,
              fields: [],
              customContent: (
                <LinesTable
                  lines={group.lines}
                  showQuantity={groupedByPackageList.showQuantity}
                />
              ),
            }))),
        {
          title: "Movements",
          icon: <Banknote className="h-5 w-5" />,
          fields: [],
          customContent:
            movimientos && movimientos.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movimientos.map((m) => (
                    <TableRow key={m.MCPId}>
                      <TableCell>
                        {MOV_CXP_TYPE_LABELS[m.MCPMovementType] ?? "—"}
                      </TableCell>
                      <TableCell>{m.MCPNroDocumento}</TableCell>
                      <TableCell>{m.MCPDescripcion}</TableCell>
                      <TableCell>{formatDate(m.MCPFecha)}</TableCell>
                      <TableCell className="text-right">
                        {formatearMoneda(Number(m.MCPValor))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No movements registered yet.
              </p>
            ),
        },
      ]
    : [];

  const quickActions: EntityAction[] =
    inv && !isVoided
      ? [
          ...(!isPaid
            ? [
                {
                  label: "Register payment",
                  icon: <Banknote className="h-6 w-6" />,
                  onClick: () => paymentManager.open(secuencia, invoiceDate),
                },
                {
                  label: "Credit note",
                  icon: <FileMinus className="h-6 w-6" />,
                  onClick: () =>
                    creditNoteManager.open(secuencia, invoiceDate),
                },
                {
                  label: "Debit note",
                  icon: <FilePlus className="h-6 w-6" />,
                  onClick: () => debitNoteManager.open(secuencia, invoiceDate),
                },
              ]
            : []),
          ...(canVoid
            ? [
                {
                  label: "Void invoice",
                  icon: <Ban className="h-6 w-6" />,
                  onClick: () => setIsVoidDialogOpen(true),
                  variant: "destructive" as const,
                },
              ]
            : []),
        ]
      : [];

  return (
    <>
      <EntityDetails
        title={
          inv ? `Payable Invoice #${inv.PIGNro}` : "Payable Invoice Details"
        }
        subtitle={
          inv?.mproved ? `Supplier: ${inv.mproved.MPDescripcion}` : undefined
        }
        sections={sections}
        isLoading={isLoading}
        error={error as Error | null}
        quickActions={quickActions}
        showEditButton={false}
        showDeleteButton={false}
        backButtonText="Back to Payable Invoices"
        notFoundMessage="The payable invoice you are looking for does not exist or has been deleted."
        notFoundIcon={<FileText className="h-12 w-12 text-muted-foreground" />}
        onBack={() => router.push("/payable-invoices")}
      />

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
        isOpen={isVoidDialogOpen}
        onClose={() => setIsVoidDialogOpen(false)}
        onConfirm={handleVoidConfirm}
        invoiceNumber={inv?.PIGNro ?? 0}
        isVoiding={voidMutation.isPending}
      />
    </>
  );
}
