"use client";

import { useState } from "react";
import {
  useDispatchOrder,
  useRegenerateEmittedDispatchPdf,
  useDownloadDispatchPdf,
  useResendDispatchOrder,
} from "../hooks/useDispatchOrders";
import {
  EmailRecipientsDialog,
  ResendDocumentDialog,
} from "@/components/shared/email-recipients-dialog";
import { DispatchOrderSignedDocumentDialog } from "./DispatchOrderSignedDocumentDialog";
import {
  isSignedDocumentMissing,
  SignedDocumentReminder,
} from "./SignedDocumentReminder";
import { useDispatchOrderDelete } from "../hooks/useDispatchOrderDelete";
import { DocumentList } from "@/features/documents/components/DocumentList";
import type { GetDocumentUrl } from "@/features/documents/components/document-list-types";
import {
  useDispatchOrderDocuments,
  useDocumentDownloadUrl,
} from "../hooks/useDispatchOrderDocuments";
import { DispatchOrderReturnDialog } from "./DispatchOrderReturnDialog";
import { DispatchOrderDialog } from "./DispatchOrderDialog";
import { DispatchOrderToInvoiceModal } from "./DispatchOrderToInvoiceModal";
import { EntityDeleteModal } from "@/components/shared/EntityDeleteModal";
import {
  EntityDetails,
  EntitySection,
  EntityField,
  EntityAction,
} from "@/components/shared/EntityDetails";
import {
  FileText,
  Building2,
  User,
  MapPin,
  Phone,
  Calendar,
  DollarSign,
  ArrowLeft,
  Send,
  Edit,
  Trash2,
  Package,
  Mail,
  RotateCcw,
  Truck,
  XCircle,
  RefreshCw,
  Download,
  ListChecks,
  Upload,
  Tag,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { dispatchOrderUtils } from "../lib/utils";
import { useDispatchOrderToInvoice } from "../hooks/useDispatchOrderToInvoice";
import { useDispatchOrderAnnulment } from "../hooks/useDispatchOrderAnnulment";
import { DispatchOrderAnnulModal } from "./DispatchOrderAnnulModal";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatearFecha, formatearMoneda } from "@/lib/utils";
import { TipoPropositoMovkar } from "@/features/movement-types";
import { useRole } from "@/hooks/useRole";
import { usePeriod } from "@/lib/context/period-context";
import { InventoryReadOnlyBanner } from "@/components/period/InventoryReadOnlyBanner";
import { INVOICE_CONVERSION_ENABLED } from "../lib/utils";

interface DispatchOrderDetailsProps {
  dispatchOrderSequence: string;
}

export function DispatchOrderDetails({
  dispatchOrderSequence,
}: DispatchOrderDetailsProps) {
  const {
    data: dispatchOrder,
    isLoading,
    error,
  } = useDispatchOrder(parseInt(dispatchOrderSequence));

  const router = useRouter();
  const dispatchOrderDelete = useDispatchOrderDelete({
    onAfterDelete: () => router.push("/dispatch-orders"),
  });
  const { can } = useRole();
  // Inventory only changes in the current, open period; any other active
  // period is read-only here (the server enforces the same rule).
  const { inventoryWritable: canWrite, timezone } = usePeriod();
  // Action-level gating: warehouse_manager lacks emit/void/delete.
  const canEmit = canWrite && can({ dispatchOrder: ["emit"] });
  const canVoid = canWrite && can({ dispatchOrder: ["void"] });
  const canDelete = canWrite && can({ dispatchOrder: ["delete"] });
  const canViewPrices = can({ dispatchOrder: ["read"] });
  const canEditItems = canWrite && can({ dispatchOrder: ["update"] });
  const canReemit = canWrite && can({ dispatchOrder: ["create"] });
  const canUploadSigned = can({ dispatchOrder: ["dispatch"] });
  const isDraft = dispatchOrder?.DOGEstado === "DRAFT";
  const isEmitted = dispatchOrder?.DOGEstado === "EMITTED";
  const isDispatched = dispatchOrder?.DOGEstado === "DISPATCHED";
  const isInvoiced = dispatchOrder?.DOGEstado === "INVOICED";
  const isAnulated = dispatchOrder?.DOGEstado === "ANULATED";
  // Emitted before inventory moved to dispatch time: its stock already left, so
  // its items can't be edited or re-emitted.
  const isLegacyEmitted =
    Boolean(isEmitted) && !dispatchOrder?.DOGEmittedItemsSignature;
  // The items changed since the last emission: re-emit before dispatching.
  const needsReemit =
    Boolean(isEmitted) &&
    Boolean(dispatchOrder?.DOGEmittedPdfNeedsWarehouseRefresh) &&
    !isLegacyEmitted;
  const signedDocumentMissing = dispatchOrder
    ? isSignedDocumentMissing(dispatchOrder)
    : false;

  const regenerateEmittedPdf = useRegenerateEmittedDispatchPdf();
  const resendDispatchOrder = useResendDispatchOrder();
  const downloadPdf = useDownloadDispatchPdf();
  const [isReemitOpen, setIsReemitOpen] = useState(false);
  const [isResendOpen, setIsResendOpen] = useState(false);
  const [isSignedDocumentOpen, setIsSignedDocumentOpen] = useState(false);

  // State for return dialog
  const [isReturnDialogOpen, setIsReturnDialogOpen] = useState(false);
  // State for dispatch dialog
  const [isDispatchDialogOpen, setIsDispatchDialogOpen] = useState(false);

  // Hook for invoice conversion
  const invoiceConversion = useDispatchOrderToInvoice();
  // Hook for annulment
  const annulment = useDispatchOrderAnnulment();

  // Documents exist from emission on (the generated PDF). While EMITTED, poll until
  // the first one appears: the background worker generates it after the emit.
  const { data: documentsData } = useDispatchOrderDocuments(
    parseInt(dispatchOrderSequence),
    Boolean(isEmitted || isDispatched || isInvoiced) && !!dispatchOrder,
    Boolean(isEmitted),
  );

  // Dispatch documents stay on the /dispatch-orders route: it admits
  // warehouse_manager, while the shared /documents route is admin-only.
  const dispatchDocumentDownload = useDocumentDownloadUrl();
  const getDispatchDocumentUrl: GetDocumentUrl = (documentId, download) =>
    dispatchDocumentDownload
      .mutateAsync({ documentId, download })
      .then((result) => result.url);

  // Prepare information sections
  const sections: EntitySection[] = dispatchOrder
    ? [
        {
          title: "Dispatch Order Information",
          icon: <FileText className="h-5 w-5" />,
          fields: [
            {
              label: "Dispatch Order Number",
              value: `#${dispatchOrder.DOGNro}`,
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Purchase Order",
              value: dispatchOrder.DOGPurchaseOrder || "N/A",
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Status",
              value: dispatchOrderUtils.obtenerEstadoLabel(
                dispatchOrder.DOGEstado,
              ),
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Created Date",
              value: formatearFecha(dispatchOrder.DOGFechaCreado),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Issue Date",
              value: formatearFecha(dispatchOrder.DOGFechaEmision ?? null, {
                conTiempo: true,
                timeZone: timezone,
              }),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
            ...(dispatchOrder.DOGFechaDespacho
              ? [
                  {
                    label: "Dispatch Date",
                    value: formatearFecha(dispatchOrder.DOGFechaDespacho, {
                      conTiempo: true,
                      timeZone: timezone,
                    }),
                    icon: (
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                    ),
                  },
                ]
              : []),
            {
              label: "Due Date",
              value: formatearFecha(dispatchOrder.DOGFechaVencimiento ?? null, {
                conTiempo: true,
                timeZone: timezone,
              }),
              icon: <Calendar className="h-4 w-4 text-muted-foreground" />,
            },
          ],
        },
        {
          title: "Client Information",
          icon: <Building2 className="h-5 w-5" />,
          fields: [
            {
              label: "Business Name",
              value: dispatchOrder.cltemae?.CRazonSocial || "N/A",
              icon: <Building2 className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Contact Name",
              value: dispatchOrder.cltemae?.CNombreCliente || "N/A",
              icon: <User className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "NIT/ID",
              value: dispatchOrder.cltemae?.CNitCedula || "N/A",
              icon: <FileText className="h-4 w-4 text-muted-foreground" />,
            },
          ],
        },
        ...(dispatchOrder.vendedor
          ? [
              {
                title: "Vendor Information",
                icon: <User className="h-5 w-5" />,
                fields: [
                  {
                    label: "Vendor Name",
                    value: `${dispatchOrder.vendedor.VNombre}`,
                    icon: <User className="h-4 w-4 text-muted-foreground" />,
                  },
                ],
              },
            ]
          : []),
        {
          title: "Delivery Information",
          icon: <MapPin className="h-5 w-5" />,
          fields: [
            {
              label: "Pick-up Address",
              value: dispatchOrder.DOGPickup || "N/A",
              icon: <MapPin className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Delivery Address",
              value: dispatchOrder.DOGDireccionEntrega || "N/A",
              icon: <MapPin className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Delivery City",
              value: dispatchOrder.ciudad?.nombre || "N/A",
              icon: <MapPin className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Phone 1",
              value: dispatchOrder.DOGTelefono1 || "N/A",
              icon: <Phone className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Phone 2",
              value: dispatchOrder.DOGTelefono2 || "N/A",
              icon: <Phone className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Email 1",
              value: dispatchOrder.DOGCorreo1 || "N/A",
              icon: <Mail className="h-4 w-4 text-muted-foreground" />,
            },
            {
              label: "Email 2",
              value: dispatchOrder.DOGCorreo2 || "N/A",
              icon: <Mail className="h-4 w-4 text-muted-foreground" />,
            },
          ],
        },
        {
          title: "Dispatch Order Items",
          icon: <FileText className="h-5 w-5" />,
          fields: [],
          customContent: (
            <div className="mt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Lot #</TableHead>
                    <TableHead>Package list #</TableHead>
                    <TableHead>Quantity</TableHead>
                    {canViewPrices && (
                      <>
                        <TableHead>Unit Price</TableHead>
                        <TableHead>Discount</TableHead>
                        <TableHead>IVA</TableHead>
                        <TableHead>Total</TableHead>
                      </>
                    )}

                    <TableHead>Avg KG/Unit</TableHead>
                    <TableHead>Total KG</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dispatchOrder.dispatchOrderU?.map((item, index) => {
                    const subtotal =
                      Number(item.DOUCantidad) *
                      Number(item.DOUVrUnitario || 0);
                    const descuento =
                      subtotal * (Number(item.DOUDescuento) / 100);
                    const subtotalConDescuento = subtotal - descuento;
                    const iva = Number(item.DOUDetalle);
                    const total = subtotalConDescuento + iva;

                    return (
                      <TableRow key={index}>
                        <TableCell>
                          {item.invcaruni?.CKDescripcion || "N/A"}
                          {item.DOUDispatchAsInvcaruniId != null && (
                            <div className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-500">
                              <Tag className="size-3 shrink-0" aria-hidden />
                              Dispatched as:{" "}
                              {item.dispatchAsInvcaruni?.CKDescripcion ??
                                "another product"}
                            </div>
                          )}
                          {item.invcaruni?.origenPais?.nombre && (
                            <div className="text-xs text-muted-foreground">
                              Origin: {item.invcaruni.origenPais.nombre}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>{item.DOULote}</TableCell>
                        <TableCell>{item.DOUNroDocumento || "N/A"}</TableCell>
                        <TableCell>{item.DOUCantidad}</TableCell>
                        {canViewPrices && (
                          <>
                            <TableCell>
                              {formatearMoneda(Number(item.DOUVrUnitario || 0))}
                            </TableCell>
                            <TableCell>{item.DOUDescuento}%</TableCell>
                            <TableCell>
                              {item.DOUTieneImpuesto
                                ? formatearMoneda(iva)
                                : "N/A"}
                            </TableCell>
                            <TableCell className="font-medium">
                              {formatearMoneda(Number(item.DOUVrNeto ?? 0))}
                            </TableCell>
                            <TableCell>
                              {Number(
                                item.invcaruni?.CKPesoPromedioKg ?? 0,
                              ).toFixed(2)}
                            </TableCell>
                            <TableCell>
                              {Number(item.DOUPesoTotalKg ?? 0).toFixed(2)}
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {canViewPrices && (
                <div className="mt-4 flex justify-end">
                  <div className="w-64 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subtotal:</span>
                      <span className="font-medium">
                        {formatearMoneda(
                          Number(dispatchOrder.DOGValorTotalBruto ?? 0),
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Total Discounts:
                      </span>
                      <span className="font-medium">
                        -{" "}
                        {formatearMoneda(
                          Number(dispatchOrder.DOGTotalDescuento ?? 0),
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">IVA:</span>
                      <span className="font-medium">
                        {formatearMoneda(
                          Number(dispatchOrder.DOGTotalIVA ?? 0),
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between border-t pt-2">
                      <span className="font-semibold">Total:</span>
                      <span className="font-bold text-lg">
                        {formatearMoneda(
                          Number(dispatchOrder.DOGValorTotalNeto ?? 0),
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <div className="mt-4 flex justify-end">
                <div className="w-64">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Total Weight (KG):
                    </span>
                    <span className="font-medium">
                      {Number(dispatchOrder.DOGPesoTotalKg ?? 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ),
        },
        ...(dispatchOrder.dispatchOrderReturns &&
        dispatchOrder.dispatchOrderReturns.length > 0
          ? [
              {
                title: "Inventory Returns",
                icon: <RotateCcw className="h-5 w-5" />,
                fields: [],
                customContent: (() => {
                  const returns = dispatchOrder.dispatchOrderReturns.filter(
                    (item) =>
                      item.tipoMovimiento?.TProposito ===
                      TipoPropositoMovkar.DISPATCH_ORDER_DEVOLUCION,
                  );

                  const totalReturns = returns.reduce(
                    (sum, r) => sum + Number(r.DOUVrNeto),
                    0,
                  );
                  const totalQuantityReturned = returns.reduce(
                    (sum, r) => sum + Number(r.DOUCantidad),
                    0,
                  );

                  return (
                    <div className="mt-4 space-y-6">
                      {/* Returns Table */}
                      <div>
                        <h4 className="text-sm font-semibold mb-2">
                          Returned Items
                        </h4>
                        {returns.length > 0 ? (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Product</TableHead>
                                <TableHead>Lot #</TableHead>
                                <TableHead>Package list #</TableHead>
                                <TableHead>Quantity</TableHead>
                                {canViewPrices && (
                                  <>
                                    <TableHead>Unit Price</TableHead>
                                    <TableHead>Total Value</TableHead>
                                  </>
                                )}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {returns.map((returnItem) => (
                                <TableRow key={returnItem.DOUId}>
                                  <TableCell>
                                    {returnItem.creadoOModificado
                                      ? formatearFecha(
                                          returnItem.creadoOModificado,
                                        )
                                      : "N/A"}
                                  </TableCell>
                                  <TableCell>
                                    {returnItem.invcaruni?.CKDescripcion ||
                                      "N/A"}
                                    {returnItem.invcaruni?.origenPais
                                      ?.nombre && (
                                      <div className="text-xs text-muted-foreground">
                                        Ref:{" "}
                                        {returnItem.invcaruni.origenPais.nombre}
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {returnItem.DOULote || "N/A"}
                                  </TableCell>
                                  <TableCell>
                                    {returnItem.DOUNroDocumento || "N/A"}
                                  </TableCell>
                                  <TableCell>
                                    {returnItem.DOUCantidad}
                                  </TableCell>
                                  {canViewPrices && (
                                    <>
                                      <TableCell>
                                        {formatearMoneda(
                                          Number(returnItem.DOUVrUnitario || 0),
                                        )}
                                      </TableCell>
                                      <TableCell className="font-medium text-red-600">
                                        {formatearMoneda(
                                          Number(returnItem.DOUVrNeto),
                                        )}
                                      </TableCell>
                                    </>
                                  )}
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No returns recorded
                          </p>
                        )}
                      </div>

                      {/* Summary Section */}
                      {canViewPrices && (
                        <div className="mt-4 flex justify-end">
                          <div className="w-64 space-y-2">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">
                                Total Items Returned:
                              </span>
                              <span className="font-medium">
                                {totalQuantityReturned}
                              </span>
                            </div>
                            <div className="flex justify-between border-t pt-2">
                              <span className="font-semibold">
                                Total Value of Returns:
                              </span>
                              <span className="font-bold text-lg text-red-600">
                                {formatearMoneda(totalReturns)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })(),
              },
            ]
          : []),
        ...(documentsData?.documents
          ? [
              {
                title: "Dispatch Documents",
                icon: <Package className="h-5 w-5" />,
                fields: [],
                customContent: (
                  <div className="mt-4">
                    <DocumentList
                      documents={documentsData.documents}
                      getDownloadUrl={getDispatchDocumentUrl}
                    />
                  </div>
                ),
              },
            ]
          : []),
      ]
    : [];

  // Prepare quick actions
  const quickActions: EntityAction[] = [
    ...(dispatchOrder
      ? [
          {
            label: downloadPdf.isPending ? "Downloading…" : "Download PDF",
            icon: <Download className="h-6 w-6" />,
            onClick: () => {
              downloadPdf.mutate(dispatchOrder.DOGOrgSecuencia);
            },
          },
        ]
      : []),
    ...(dispatchOrder && (isEmitted || isDispatched || isInvoiced)
      ? [
          {
            label: "Resend by email",
            icon: <Mail className="h-6 w-6" />,
            onClick: () => {
              setIsResendOpen(true);
            },
          },
        ]
      : []),
    ...(dispatchOrder && (isDispatched || isInvoiced) && canUploadSigned
      ? [
          {
            label: "Upload signed document",
            icon: <Upload className="h-6 w-6" />,
            onClick: () => {
              setIsSignedDocumentOpen(true);
            },
          },
        ]
      : []),
    ...(isAnulated || !canWrite
      ? [] // No write actions for anulated orders or in a read-only period
      : [
          ...(isDraft
            ? [
                {
                  label: "Edit Dispatch Order",
                  icon: <Edit className="h-6 w-6" />,
                  onClick: () => {
                    router.push(
                      `/dispatch-orders/${dispatchOrderSequence}/edit`,
                    );
                  },
                },
                ...(canEmit
                  ? [
                      {
                        label: "Emit Dispatch Order",
                        icon: <Send className="h-6 w-6" />,
                        onClick: () => {
                          router.push(
                            `/dispatch-orders/${dispatchOrderSequence}/emit`,
                          );
                        },
                      },
                    ]
                  : []),
                ...(canDelete
                  ? [
                      {
                        label: "Delete Dispatch Order",
                        icon: <Trash2 className="h-6 w-6" />,
                        onClick: () => {
                          dispatchOrder &&
                            dispatchOrderDelete.openDeleteModal(
                              dispatchOrder.DOGOrgSecuencia,
                              dispatchOrder.DOGNro,
                            );
                        },
                      },
                    ]
                  : []),
              ]
            : []),
          ...(isEmitted && dispatchOrder
            ? [
                ...(canEditItems && !isLegacyEmitted
                  ? [
                      {
                        label: "Edit Items",
                        icon: <ListChecks className="h-6 w-6" />,
                        onClick: () => {
                          router.push(
                            `/dispatch-orders/${dispatchOrderSequence}/edit`,
                          );
                        },
                      },
                    ]
                  : []),
                {
                  label: "Dispatch",
                  icon: <Truck className="h-6 w-6" />,
                  onClick: () => {
                    setIsDispatchDialogOpen(true);
                  },
                  disabled: needsReemit,
                  tooltip: needsReemit
                    ? "The items changed after the last emission. Re-emit the order before dispatching."
                    : undefined,
                },
                ...(needsReemit && canReemit
                  ? [
                      {
                        label: "Re-emit & notify",
                        icon: <RefreshCw className="h-6 w-6" />,
                        onClick: () => {
                          setIsReemitOpen(true);
                        },
                        variant: "default" as const,
                      },
                    ]
                  : []),
              ]
            : []),
          ...((isDispatched || isEmitted) && dispatchOrder
            ? [
                ...(INVOICE_CONVERSION_ENABLED && isDispatched
                  ? [
                      {
                        label: "Convert to Invoice",
                        icon: <FileText className="h-6 w-6" />,
                        onClick: () => {
                          dispatchOrder &&
                            invoiceConversion.openModal(dispatchOrder);
                        },
                      },
                    ]
                  : []),
                // Returns only after dispatch: on an emitted order nothing has
                // left the warehouse (edit its items and re-emit instead).
                ...(isDispatched
                  ? [
                      {
                        label: "Return Inventory",
                        icon: <RotateCcw className="h-6 w-6" />,
                        onClick: () => {
                          setIsReturnDialogOpen(true);
                        },
                      },
                    ]
                  : []),
                ...(canVoid
                  ? [
                      {
                        label: "Annul",
                        icon: <XCircle className="h-6 w-6" />,
                        onClick: () => {
                          dispatchOrder && annulment.openModal(dispatchOrder);
                        },
                        variant: "destructive" as const,
                      },
                    ]
                  : []),
              ]
            : []),
        ]),
  ];

  return (
    <>
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 pt-4 md:px-8">
        <InventoryReadOnlyBanner />
        {signedDocumentMissing && (
          <SignedDocumentReminder
            canUpload={canUploadSigned}
            onUpload={() => setIsSignedDocumentOpen(true)}
          />
        )}
        {needsReemit && (
          <div
            role="status"
            className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
          >
            The items changed after the last emission. Re-emit the order so the
            warehouse and the client get the updated document; it can&apos;t be
            dispatched until then.
          </div>
        )}
      </div>
      <EntityDetails
        title={
          dispatchOrder
            ? `Dispatch Order #${dispatchOrder.DOGNro}`
            : "Dispatch Order Details"
        }
        subtitle={
          dispatchOrder?.cltemae
            ? `Client: ${dispatchOrder.cltemae.CRazonSocial}`
            : ""
        }
        sections={sections}
        isLoading={isLoading}
        error={error}
        quickActions={quickActions}
        notFoundMessage="The dispatch order you are looking for does not exist or has been deleted."
        notFoundIcon={<FileText className="h-12 w-12 text-muted-foreground" />}
        onBack={() => router.push("/dispatch-orders")}
      />

      <EntityDeleteModal
        isOpen={dispatchOrderDelete.isDeleteModalOpen}
        onClose={dispatchOrderDelete.closeDeleteModal}
        onConfirm={dispatchOrderDelete.handleDeleteConfirm}
        entity="dispatch order"
        entityName={
          dispatchOrderDelete.dispatchOrderAEliminar
            ? `Dispatch Order #${dispatchOrderDelete.dispatchOrderAEliminar.number}`
            : ""
        }
        isDeleting={dispatchOrderDelete.isDeleting}
      />
      {dispatchOrder && (
        <DispatchOrderReturnDialog
          open={isReturnDialogOpen}
          onOpenChange={setIsReturnDialogOpen}
          dispatchOrder={dispatchOrder}
        />
      )}

      {/* Dispatch Dialog */}
      {dispatchOrder && isEmitted && (
        <DispatchOrderDialog
          open={isDispatchDialogOpen}
          onOpenChange={setIsDispatchDialogOpen}
          dispatchOrderSequence={dispatchOrder.DOGOrgSecuencia}
          onSuccess={() => {
            // Optionally refresh or navigate
          }}
        />
      )}

      {/* Convert to Invoice Modal */}
      {INVOICE_CONVERSION_ENABLED &&
        invoiceConversion.selectedDispatchOrder && (
          <DispatchOrderToInvoiceModal
            isOpen={invoiceConversion.isModalOpen}
            onClose={invoiceConversion.closeModal}
            onConfirm={invoiceConversion.handleConfirm}
            dispatchOrder={invoiceConversion.selectedDispatchOrder}
            isCreating={invoiceConversion.isCreating}
          />
        )}

      {dispatchOrder && (
        <>
          <EmailRecipientsDialog
            open={isReemitOpen}
            onOpenChange={setIsReemitOpen}
            title="Re-emit dispatch order"
            description="The warehouse gets the updated pick list and the client the updated document."
            confirmLabel="Re-emit & send"
            documentLabel="dispatch order"
            defaultRecipients={[
              dispatchOrder.DOGCorreo1,
              dispatchOrder.DOGCorreo2,
            ]}
            onConfirm={(emails) =>
              regenerateEmittedPdf.mutateAsync({
                emails,
                secuencia: dispatchOrder.DOGOrgSecuencia,
              })
            }
          />
          <ResendDocumentDialog
            open={isResendOpen}
            onOpenChange={setIsResendOpen}
            documentLabel="dispatch order"
            defaultRecipients={[
              dispatchOrder.DOGCorreo1,
              dispatchOrder.DOGCorreo2,
            ]}
            send={(emails) =>
              resendDispatchOrder.mutateAsync({
                emails,
                secuencia: dispatchOrder.DOGOrgSecuencia,
              })
            }
          />
          <DispatchOrderSignedDocumentDialog
            open={isSignedDocumentOpen}
            onOpenChange={setIsSignedDocumentOpen}
            dispatchOrderSequence={dispatchOrder.DOGOrgSecuencia}
            dispatchOrderNumber={dispatchOrder.DOGNro}
          />
        </>
      )}

      {/* Annul Modal */}
      {annulment.selectedDispatchOrder && (
        <DispatchOrderAnnulModal
          isOpen={annulment.isModalOpen}
          onClose={annulment.closeModal}
          onConfirm={annulment.handleConfirm}
          dispatchOrder={annulment.selectedDispatchOrder}
          isAnulling={annulment.isAnulling}
        />
      )}
    </>
  );
}
