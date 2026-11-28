"use client";

import { useEffect, useRef } from "react";
import { FormProvider } from "react-hook-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { usePurchaseOrderFormLogic } from "./hooks/usePurchaseOrderFormLogic";
import { usePurchaseOrderRealTime } from "./hooks/usePurchaseOrderRealTime";
import { PurchaseOrderHeaderFields } from "./form-fields/PurchaseOrderHeaderFields";
import { PurchaseOrderTotals } from "./form-fields/PurchaseOrderTotals";
import { PurchaseOrderItemsSection } from "./form-fields/PurchaseOrderItemsSection";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import type { PurchaseOrderStatus } from "../schemas/purchase-order-response.schema";
import { EmailRecipientsDialog } from "@/components/shared/email-recipients-dialog";

interface PurchaseOrderFormProps {
  mode: "create" | "edit" | "issue";
  sequence?: number;
}

export function PurchaseOrderForm({ mode, sequence }: PurchaseOrderFormProps) {
  const router = useRouter();

  const {
    purchaseOrder: currentPurchaseOrder,
    isLoading: isLoadingPurchaseOrder,
    isError,
    error,
    isHeaderCreated,
    currentOrderId,
  } = usePurchaseOrderRealTime({
    mode,
    sequence,
  });

  const {
    form,
    itemsForm,
    fields,
    appendDraftRow,
    remove,
    handleSubmit,
    rootError,
    isSubmitting,
    issueDialog,
  } = usePurchaseOrderFormLogic({
    initialData: currentPurchaseOrder,
    mode,
  });

  const initialEstadoRef = useRef<PurchaseOrderStatus | null>(null);
  if (
    (mode === "edit" || mode === "issue") &&
    currentPurchaseOrder &&
    initialEstadoRef.current === null
  ) {
    initialEstadoRef.current = currentPurchaseOrder.POGEstado;
  }

  const shouldRedirect =
    (mode === "edit" || mode === "issue") &&
    currentPurchaseOrder &&
    initialEstadoRef.current !== null &&
    initialEstadoRef.current !== "DRAFT";

  useEffect(() => {
    if (!shouldRedirect) return;
    toast.info(
      mode === "edit"
        ? "This purchase order can no longer be edited"
        : "This purchase order has already been issued",
    );
    router.replace("/purchase-orders");
  }, [shouldRedirect, mode, router]);

  if (shouldRedirect) {
    return null;
  }

  const formTitle =
    mode === "create"
      ? "Create Purchase Order"
      : mode === "issue"
        ? "Issue Purchase Order"
        : "Edit Purchase Order";

  const formDescription =
    mode === "create"
      ? "Fill in the information below to create a new purchase order. After creating the header, you can add items."
      : mode === "issue"
        ? "Review and update the purchase order before issuing it to the supplier."
        : "Update the purchase order header information below. Items are saved automatically in real-time.";

  const submitButtonText =
    mode === "create"
      ? "Create Order"
      : mode === "edit"
        ? "Update Header"
        : "Issue Purchase Order";

  const orderTipo = currentPurchaseOrder?.POGTipo ?? form.watch("POGTipo");
  const paisId = currentPurchaseOrder?.mproved?.ciudad?.estado?.pais?.id;

  if (isLoadingPurchaseOrder) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError && error) {
    return (
      <ErrorBoundary
        error={error}
        entityName="Purchase Orders"
        url={{
          path: "/purchase-orders",
          displayText: "Back to Purchase Orders",
        }}
      />
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="container mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      <div className="space-y-1">
        <Button variant="ghost" size="sm" className="-ml-2 mb-2" asChild>
          <Link href="/purchase-orders">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Purchase Orders
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">{formTitle}</h1>
        <p className="text-sm text-muted-foreground">{formDescription}</p>
      </div>

      <Separator />

      {rootError?.message && (
        <Alert variant="destructive">
          <AlertDescription>{rootError.message}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Purchase Order Information</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderHeaderFields
            setValue={form.setValue}
            control={form.control}
            purchaseOrder={currentPurchaseOrder}
          />
        </CardContent>
      </Card>

      {mode === "create" && !isHeaderCreated && (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            <p>Please create the order header first to add items</p>
          </CardContent>
        </Card>
      )}

      {(mode !== "create" || (isHeaderCreated && currentOrderId)) && (
        <FormProvider {...itemsForm}>
          <PurchaseOrderItemsSection
            orderId={currentOrderId || sequence || 0}
            orderTipo={orderTipo}
            fields={fields}
            details={currentPurchaseOrder?.purchaseOrderU}
            onAppend={appendDraftRow}
            onRemove={remove}
            paisId={paisId}
          />
        </FormProvider>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Totals</CardTitle>
        </CardHeader>
        <CardContent>
          <PurchaseOrderTotals purchaseOrder={currentPurchaseOrder} />
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitButtonText}
        </Button>
      </div>
      {mode === "issue" && (
        <EmailRecipientsDialog
          open={issueDialog.open}
          onOpenChange={(open) => {
            if (!open) issueDialog.close();
          }}
          title="Issue purchase order"
          description="The supplier gets the purchase order PDF."
          confirmLabel="Issue & send"
          documentLabel="purchase order"
          defaultRecipients={[
            form.getValues("POGCorreo1"),
            form.getValues("POGCorreo2"),
          ]}
          onConfirm={issueDialog.confirm}
        />
      )}
    </form>
  );
}
