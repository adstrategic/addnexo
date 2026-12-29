"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  ChevronRight,
  DollarSign,
  Download,
  FileText,
  Mail,
  Package,
  PackageOpen,
  Pencil,
  RefreshCw,
  Send,
  Ship,
  Trash2,
  Truck,
} from "lucide-react";
import {
  EntityDetails,
  type EntityAction,
  type EntitySection,
} from "@/components/shared/EntityDetails";
import { EntityDeleteModal } from "@/components/shared/EntityDeleteModal";
import {
  EmailRecipientsDialog,
  ResendDocumentDialog,
} from "@/components/shared/email-recipients-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DocumentList } from "@/features/documents/components/DocumentList";
import { useDocumentsForDocument } from "@/features/documents/hooks/useDocuments";
import { usePeriod } from "@/lib/context/period-context";
import { formatearFecha, formatearMoneda } from "@/lib/utils";
import { useRole } from "@/hooks/useRole";
import {
  useDownloadPurchaseOrderPdf,
  usePurchaseOrder,
  useReissuePurchaseOrder,
  useResendPurchaseOrder,
} from "../hooks/usePurchaseOrders";
import { usePurchaseOrderDelete } from "../hooks/usePurchaseOrderDelete";
import { purchaseOrderUtils } from "../lib/utils";
import type {
  PurchaseOrderItemResponse,
  PurchaseOrderResponse,
  PurchaseOrderStatus,
} from "../schemas/purchase-order-response.schema";
import { PurchaseOrderStatusBadge } from "./PurchaseOrderStatusBadge";

/** Loose nested child PO from detail payload — fields accessed defensively. */
type LooseChildPo = {
  POGId?: number;
  POGNro?: number;
  POGOrgSecuencia?: number;
  POGEstado?: PurchaseOrderStatus;
  POGFechaCreado?: string;
  purchaseOrderU?: PurchaseOrderItemResponse[];
};

/** Loose package list from detail payload — fields accessed defensively. */
type LoosePackageList = {
  PLGId?: number;
  PLGNro?: string;
  PLGFechaRecepcion?: string | null;
  PLGEstado?: string;
  packageListU?: Array<{
    PLUId?: number;
    PLUCantidad?: number | string | null;
    PLUDescripcion?: string | null;
    PLUInvcaruniId?: number | null;
    PLUPurchaseOrderUId?: number | null;
  }>;
  payableInvoice?: {
    PIGOrgSecuencia?: number;
    PIGNro?: number;
  } | null;
};

function asChildPos(
  children: PurchaseOrderResponse["children"],
): LooseChildPo[] {
  if (!Array.isArray(children)) return [];
  return children as LooseChildPo[];
}

function asPackageLists(
  lists: PurchaseOrderResponse["packageLists"],
): LoosePackageList[] {
  if (!Array.isArray(lists)) return [];
  return lists as LoosePackageList[];
}

function formatDate(value?: string | Date | null): string {
  if (!value) return "N/A";
  return formatearFecha(value);
}

export function PurchaseOrderDetails({ secuencia }: { secuencia: number }) {
  const { timezone } = usePeriod();
  const router = useRouter();
  const { data: po, isLoading, error } = usePurchaseOrder(secuencia);
  const purchaseOrderDelete = usePurchaseOrderDelete({
    onAfterDelete: () => router.push("/purchase-orders"),
  });
  const { can } = useRole();
  const canIssue = can({ purchaseOrder: ["issue"] });
  const canDelete = can({ purchaseOrder: ["delete"] });
  const canRegisterPackageList = can({ purchaseOrder: ["update"] });

  const downloadPdf = useDownloadPurchaseOrderPdf();
  const reissue = useReissuePurchaseOrder();
  const resend = useResendPurchaseOrder();
  const [isReissueOpen, setIsReissueOpen] = useState(false);
  const [isResendOpen, setIsResendOpen] = useState(false);

  const { data: documentsData } = useDocumentsForDocument(
    "purchase-order",
    secuencia,
    !!po,
  );

  const isDraft = po?.POGEstado === "DRAFT";
  const isIssued = po?.POGEstado === "ISSUED";
  const isMain = po?.POGTipo === "MAIN";
  const items = po?.purchaseOrderU ?? [];
  const packageLists = asPackageLists(po?.packageLists);
  const secondaryOrders = asChildPos(po?.children);
  const ownTotal = purchaseOrderUtils.itemsTotal(items);
  const secondaryTotal = secondaryOrders.reduce(
    (sum, child) => sum + purchaseOrderUtils.itemsTotal(child.purchaseOrderU),
    0,
  );
  const receipts = purchaseOrderUtils.computeItemReceipts(po);
  const itemsById = new Map(items.map((it) => [it.POUId, it]));
  const supplierOrigin =
    (
      po?.mproved as
        | { ciudad?: { estado?: { pais?: { nombre?: string } } } }
        | undefined
    )?.ciudad?.estado?.pais?.nombre ?? null;

  const parentNro =
    po?.parent && typeof po.parent === "object" && "POGNro" in po.parent
      ? Number((po.parent as { POGNro?: number }).POGNro)
      : null;

  const sections: EntitySection[] = po
    ? [
        {
          title: "Purchase Order Information",
          icon: <FileText className="h-5 w-5" />,
          fields: [
            {
              label: "Number",
              value: `#${po.POGNro}`,
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Type",
              value: purchaseOrderUtils.tipoLabel(po.POGTipo),
              icon: <Package className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Status",
              value: purchaseOrderUtils.estadoLabel(po.POGEstado),
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Supplier",
              value: po.mproved?.MPDescripcion || "N/A",
              icon: <Truck className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Supplier email",
              value: po.POGCorreo1,
              icon: <Mail className="h-4 w-4 text-muted-foreground" />,
            },
            ...(po.POGCorreo2
              ? [
                  {
                    label: "Secondary email",
                    value: po.POGCorreo2,
                    icon: <Mail className="h-4 w-4 text-muted-foreground" />,
                  },
                ]
              : []),
            {
              label: "Created Date",
              value: formatDate(po.POGFechaCreado),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Issue Date",
              value: formatearFecha(po.POGFechaEmision ?? null, {
                conTiempo: true,
                timeZone: timezone,
              }),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            ...(po.POGTipo === "SECONDARY" && parentNro != null
              ? [
                  {
                    label: "Main Purchase Order",
                    value: `#${parentNro}`,
                    icon: (
                      <FileText className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
            ...(po.POGContacto
              ? [
                  {
                    label: "Contact person",
                    value: po.POGContacto,
                    icon: <Truck className="h-4 w-4 text-muted-foreground" />,
                  },
                ]
              : []),
            ...(po.POGFechaEnvio
              ? [
                  {
                    label: "Ship date",
                    value: po.POGFechaEnvio,
                    icon: <Ship className="h-4 w-4 text-muted-foreground" />,
                  },
                ]
              : []),
            ...(po.POGTerminosPago
              ? [
                  {
                    label: "Pay terms",
                    value: po.POGTerminosPago,
                    icon: (
                      <DollarSign className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
            ...(po.POGTerminoVenta
              ? [
                  {
                    label: "Sale term",
                    value: po.POGTerminoVenta,
                    icon: (
                      <FileText className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
            ...(po.POGTerminosNegociacion
              ? [
                  {
                    label: "Negotiation terms",
                    value: po.POGTerminosNegociacion,
                    icon: (
                      <FileText className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
            ...(po.POGObservaciones
              ? [
                  {
                    label: "Notes",
                    value: po.POGObservaciones,
                    icon: (
                      <FileText className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
          ],
        },
        {
          title: "Items",
          icon: <Package className="h-5 w-5" />,
          fields: [],
          customContent: (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>{isMain ? "Product" : "Service"}</TableHead>
                  {isMain ? (
                    <>
                      <TableHead className="text-right">Ordered</TableHead>
                      <TableHead className="text-right">Arrived</TableHead>
                      <TableHead className="text-right">Remaining</TableHead>
                    </>
                  ) : null}
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isMain ? 7 : 4}
                      className="py-6 text-center"
                    >
                      No items
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => {
                    const receipt = receipts.get(item.POUId);
                    const remaining = receipt?.remaining ?? 0;
                    return (
                      <TableRow key={item.POUId}>
                        <TableCell>{item.POUNro}</TableCell>
                        <TableCell>
                          {purchaseOrderUtils.lineName(item, po.POGTipo)}
                        </TableCell>
                        {isMain ? (
                          <>
                            <TableCell className="text-right">
                              {receipt?.ordered ?? "N/A"}
                            </TableCell>
                            <TableCell className="text-right">
                              {receipt?.arrived ?? 0}
                            </TableCell>
                            <TableCell className="text-right">
                              {remaining < 0 ? (
                                <span className="text-amber-600">
                                  0
                                  <span className="ml-1 text-xs text-muted-foreground">
                                    (+{Math.abs(remaining)} over)
                                  </span>
                                </span>
                              ) : (
                                remaining
                              )}
                            </TableCell>
                          </>
                        ) : null}
                        <TableCell className="text-right tabular-nums">
                          {item.POUValorUnitario != null
                            ? formatearMoneda(Number(item.POUValorUnitario))
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {item.POUValorUnitario != null
                            ? formatearMoneda(
                                purchaseOrderUtils.lineAmount(item),
                              )
                            : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
                {items.length > 0 ? (
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableCell
                      colSpan={isMain ? 6 : 3}
                      className="text-right font-medium"
                    >
                      Negotiated total
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatearMoneda(ownTotal)}
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          ),
        },
        ...(isMain && secondaryOrders.length > 0
          ? [
              {
                title: "Secondary Purchase Orders",
                icon: <Ship className="h-5 w-5" />,
                fields: [],
                customContent: (
                  <div className="space-y-3">
                    {secondaryOrders.map((child) => {
                      const lines = child.purchaseOrderU ?? [];
                      const childKey =
                        child.POGId ?? child.POGOrgSecuencia ?? child.POGNro;
                      return (
                        <div
                          key={childKey}
                          className="overflow-hidden rounded-md border"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-muted/40 px-4 py-2">
                            <div className="flex items-center gap-2">
                              <Ship className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">
                                PO #{child.POGNro ?? "—"}
                              </span>
                              <span className="text-sm text-muted-foreground">
                                · {formatDate(child.POGFechaCreado)}
                              </span>
                              {child.POGEstado ? (
                                <PurchaseOrderStatusBadge
                                  status={child.POGEstado}
                                />
                              ) : null}
                            </div>
                            {child.POGOrgSecuencia != null ? (
                              <Button
                                variant="link"
                                className="h-auto p-0"
                                onClick={() =>
                                  router.push(
                                    `/purchase-orders/${child.POGOrgSecuencia}`,
                                  )
                                }
                              >
                                View
                                <ChevronRight className="h-4 w-4" />
                              </Button>
                            ) : null}
                          </div>

                          {lines.length === 0 ? (
                            <p className="px-4 py-3 text-sm text-muted-foreground">
                              No service lines yet
                            </p>
                          ) : (
                            <Table>
                              <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                  <TableHead>Service</TableHead>
                                  <TableHead className="text-right">
                                    Unit price
                                  </TableHead>
                                  <TableHead className="text-right">
                                    Amount
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {lines.map((line) => (
                                  <TableRow key={line.POUId}>
                                    <TableCell>
                                      {purchaseOrderUtils.lineName(
                                        line,
                                        "SECONDARY",
                                      ) || "—"}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {line.POUValorUnitario != null
                                        ? formatearMoneda(
                                            Number(line.POUValorUnitario),
                                          )
                                        : "—"}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {line.POUValorUnitario != null
                                        ? formatearMoneda(
                                            purchaseOrderUtils.lineAmount(line),
                                          )
                                        : "—"}
                                    </TableCell>
                                  </TableRow>
                                ))}
                                <TableRow className="hover:bg-transparent">
                                  <TableCell
                                    colSpan={2}
                                    className="text-right text-sm text-muted-foreground"
                                  >
                                    Subtotal
                                  </TableCell>
                                  <TableCell className="text-right font-medium tabular-nums">
                                    {formatearMoneda(
                                      purchaseOrderUtils.itemsTotal(lines),
                                    )}
                                  </TableCell>
                                </TableRow>
                              </TableBody>
                            </Table>
                          )}
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t pt-3 text-sm">
                      <span className="text-muted-foreground">
                        Main order {formatearMoneda(ownTotal)} + Secondary
                        orders {formatearMoneda(secondaryTotal)}
                      </span>
                      <span className="font-medium">
                        Landed order total{" "}
                        <span className="tabular-nums">
                          {formatearMoneda(ownTotal + secondaryTotal)}
                        </span>
                      </span>
                    </div>
                  </div>
                ),
              },
            ]
          : []),
        ...(isMain && !isDraft
          ? [
              {
                title: "Package Lists",
                icon: <PackageOpen className="h-5 w-5" />,
                fields: [],
                customContent: (
                  <div className="space-y-3">
                    {packageLists.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">
                        No package lists yet. Register one when the goods
                        physically arrive.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Product</TableHead>
                            <TableHead className="text-right">
                              Quantity received
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {packageLists.map((pl, plIndex) => {
                            const lines = pl.packageListU ?? [];
                            const plKey = pl.PLGId ?? plIndex;
                            return (
                              <Fragment key={plKey}>
                                <TableRow className="bg-muted/50 hover:bg-muted/50">
                                  <TableCell
                                    colSpan={2}
                                    className="font-medium"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                      <span className="flex items-center gap-2">
                                        <PackageOpen className="h-4 w-4 text-muted-foreground" />
                                        Package list #{pl.PLGNro ?? "—"} ·{" "}
                                        {formatDate(pl.PLGFechaRecepcion)}
                                        <Badge
                                          variant={
                                            pl.PLGEstado === "INVOICED"
                                              ? "default"
                                              : "secondary"
                                          }
                                        >
                                          {pl.PLGEstado === "INVOICED"
                                            ? "Invoiced"
                                            : "Pending invoice"}
                                        </Badge>
                                      </span>
                                      {pl.payableInvoice?.PIGOrgSecuencia !=
                                        null &&
                                      pl.payableInvoice.PIGNro != null ? (
                                        <Button
                                          variant="link"
                                          className="h-auto p-0"
                                          onClick={() =>
                                            router.push(
                                              `/payable-invoices/${pl.payableInvoice!.PIGOrgSecuencia}`,
                                            )
                                          }
                                        >
                                          Invoice #{pl.payableInvoice.PIGNro}
                                        </Button>
                                      ) : null}
                                    </div>
                                  </TableCell>
                                </TableRow>
                                {lines.length === 0 ? (
                                  <TableRow>
                                    <TableCell
                                      colSpan={2}
                                      className="pl-8 text-sm text-muted-foreground"
                                    >
                                      No items recorded
                                    </TableCell>
                                  </TableRow>
                                ) : (
                                  lines.map((line, lineIndex) => {
                                    const item =
                                      line.PLUPurchaseOrderUId != null
                                        ? itemsById.get(
                                            Number(line.PLUPurchaseOrderUId),
                                          )
                                        : undefined;
                                    const product = item?.invcaruni;
                                    const productName =
                                      product?.CKDescripcion ??
                                      (line.PLUInvcaruniId != null
                                        ? `Product #${line.PLUInvcaruniId}`
                                        : "N/A");
                                    const unit =
                                      product?.unidadDeMedida?.UMDescripcion;
                                    return (
                                      <TableRow key={line.PLUId ?? lineIndex}>
                                        <TableCell className="pl-8">
                                          <div className="flex flex-col">
                                            <span className="font-medium text-foreground">
                                              {productName}
                                            </span>
                                            {supplierOrigin ? (
                                              <span className="text-xs text-muted-foreground">
                                                Origin: {supplierOrigin}
                                              </span>
                                            ) : null}
                                          </div>
                                        </TableCell>
                                        <TableCell className="text-right align-middle tabular-nums">
                                          <span className="font-medium">
                                            {line.PLUCantidad ?? "—"}
                                          </span>
                                          {unit ? (
                                            <span className="ml-1 text-xs text-muted-foreground">
                                              {unit}
                                            </span>
                                          ) : null}
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })
                                )}
                              </Fragment>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                  </div>
                ),
              },
            ]
          : []),
        {
          title: "Purchase Order Documents",
          icon: <FileText className="h-5 w-5" />,
          fields: [],
          customContent: (
            <div className="mt-4">
              <DocumentList documents={documentsData?.documents ?? []} />
            </div>
          ),
        },
      ]
    : [];

  const quickActions: EntityAction[] = po
    ? [
        ...(isDraft
          ? [
              {
                label: "Edit Purchase Order",
                icon: <Pencil className="h-6 w-6" />,
                onClick: () => {
                  router.push(`/purchase-orders/${secuencia}/edit`);
                },
              },
              ...(canIssue
                ? [
                    {
                      label: "Issue Purchase Order",
                      icon: <Send className="h-6 w-6" />,
                      onClick: () => {
                        router.push(`/purchase-orders/${secuencia}/issue`);
                      },
                    },
                  ]
                : []),
              ...(canDelete
                ? [
                    {
                      label: "Delete Purchase Order",
                      icon: <Trash2 className="h-6 w-6" />,
                      onClick: () => {
                        purchaseOrderDelete.openDeleteModal(
                          po.POGOrgSecuencia,
                          po.POGNro,
                        );
                      },
                    },
                  ]
                : []),
            ]
          : []),
        ...(isIssued
          ? [
              ...(isMain && canRegisterPackageList
                ? [
                    {
                      label: "Register Package List",
                      icon: <PackageOpen className="h-6 w-6" />,
                      onClick: () => {
                        router.push(
                          `/purchase-orders/${secuencia}/register-package-list`,
                        );
                      },
                    },
                  ]
                : []),
              ...(canIssue
                ? [
                    {
                      label: "Reissue",
                      icon: <RefreshCw className="h-6 w-6" />,
                      onClick: () => {
                        setIsReissueOpen(true);
                      },
                    },
                  ]
                : []),
              {
                label: "Resend by email",
                icon: <Mail className="h-6 w-6" />,
                onClick: () => {
                  setIsResendOpen(true);
                },
              },
              {
                label: downloadPdf.isPending ? "Downloading…" : "Download PDF",
                icon: <Download className="h-6 w-6" />,
                onClick: () => {
                  if (downloadPdf.isPending || reissue.isPending) return;
                  downloadPdf.mutate(secuencia);
                },
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      <EntityDetails
        title={po ? `Purchase Order #${po.POGNro}` : "Purchase Order Details"}
        subtitle={po?.mproved ? `Supplier: ${po.mproved.MPDescripcion}` : ""}
        sections={sections}
        isLoading={isLoading}
        error={error as Error | null}
        quickActions={quickActions}
        notFoundMessage="The purchase order you are looking for does not exist or has been deleted."
        notFoundIcon={<FileText className="h-12 w-12 text-muted-foreground" />}
        onBack={() => router.push("/purchase-orders")}
      />

      {po && (
        <>
          <EmailRecipientsDialog
            open={isReissueOpen}
            onOpenChange={setIsReissueOpen}
            title="Re-issue purchase order"
            description="Regenerates the PDF from the current items and sends it again."
            confirmLabel="Re-issue & send"
            documentLabel="purchase order"
            defaultRecipients={[po.POGCorreo1, po.POGCorreo2]}
            onConfirm={(emails) => reissue.mutateAsync({ emails, secuencia })}
          />
          <ResendDocumentDialog
            open={isResendOpen}
            onOpenChange={setIsResendOpen}
            documentLabel="purchase order"
            defaultRecipients={[po.POGCorreo1, po.POGCorreo2]}
            send={(emails) => resend.mutateAsync({ emails, secuencia })}
          />
        </>
      )}

      <EntityDeleteModal
        isOpen={purchaseOrderDelete.isDeleteModalOpen}
        onClose={purchaseOrderDelete.closeDeleteModal}
        onConfirm={purchaseOrderDelete.handleDeleteConfirm}
        entity="purchase order"
        entityName={
          purchaseOrderDelete.purchaseOrderAEliminar
            ? `Purchase Order #${purchaseOrderDelete.purchaseOrderAEliminar.number}`
            : ""
        }
        isDeleting={purchaseOrderDelete.isDeleting}
      />
    </>
  );
}
