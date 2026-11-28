"use client";

import { useEffect, useRef, useState } from "react";
import { FormProvider } from "react-hook-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useDispatchOrderFormLogic } from "./hooks/useDispatchOrderFormLogic";
import { useDispatchOrderRealTime } from "./hooks/useDispatchOrderRealTime";
import { DispatchOrderHeaderFields } from "./form-fields/DispatchOrderHeaderFields";
import { DispatchOrderTotals } from "./form-fields/DispatchOrderTotals";
import { DispatchOrderItemsSection } from "./form-fields/DispatchOrderItemsSection";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import { InventoryReadOnlyBanner } from "@/components/period/InventoryReadOnlyBanner";
import { usePeriod } from "@/lib/context/period-context";
import { EmailRecipientsDialog } from "@/components/shared/email-recipients-dialog";
import { useRegenerateEmittedDispatchPdf } from "../hooks/useDispatchOrders";
import { cn } from "@/lib/utils";

interface DispatchOrderFormProps {
  mode: "create" | "edit" | "emit";
  sequence?: number;
}

export function DispatchOrderForm({ mode, sequence }: DispatchOrderFormProps) {
  const router = useRouter();
  // Inventory only changes in the current, open period: in any other active
  // period the whole form is shown read-only.
  const { inventoryWritable } = usePeriod();

  const {
    dispatchOrder: currentDispatchOrder,
    isLoading: isLoadingDispatchOrder,
    isError,
    error,
    isHeaderCreated,
    currentOrderId,
  } = useDispatchOrderRealTime({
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
    emitDialog,
  } = useDispatchOrderFormLogic({
    initialData: currentDispatchOrder,
    mode,
  });

  const initialEstadoRef = useRef<
    "DRAFT" | "EMITTED" | "DISPATCHED" | "INVOICED" | "ANULATED" | null
  >(null);
  if (
    (mode === "edit" || mode === "emit") &&
    currentDispatchOrder &&
    initialEstadoRef.current === null
  ) {
    initialEstadoRef.current = currentDispatchOrder.DOGEstado;
  }

  // Edit accepts DRAFT and (items only) EMITTED orders; emit only DRAFT ones. Orders
  // emitted before inventory moved to dispatch time can't be edited.
  const isLegacyEmitted =
    currentDispatchOrder?.DOGEstado === "EMITTED" &&
    !currentDispatchOrder.DOGEmittedItemsSignature;
  const editableState =
    initialEstadoRef.current === "DRAFT" ||
    (mode === "edit" &&
      initialEstadoRef.current === "EMITTED" &&
      !isLegacyEmitted);
  const shouldRedirect =
    (mode === "edit" || mode === "emit") &&
    currentDispatchOrder &&
    initialEstadoRef.current !== null &&
    !editableState;
  // Editing the items of an emitted order: the header stays locked.
  const isEmittedEdit =
    mode === "edit" && currentDispatchOrder?.DOGEstado === "EMITTED";

  const regenerateEmittedPdf = useRegenerateEmittedDispatchPdf();
  const [isReemitOpen, setIsReemitOpen] = useState(false);

  useEffect(() => {
    if (!shouldRedirect) return;
    toast.info(
      mode === "edit"
        ? "This order can no longer be edited"
        : "This order has already been emitted or dispatched",
    );
    router.replace("/dispatch-orders");
  }, [shouldRedirect, mode, router]);

  if (shouldRedirect) {
    return null;
  }

  const formTitle = isEmittedEdit
    ? "Edit Items of Emitted Dispatch Order"
    : mode === "create"
      ? "Create Dispatch Order"
      : mode === "emit"
        ? "Emit Dispatch Order"
        : "Edit Dispatch Order";

  const formDescription = isEmittedEdit
    ? "Items save automatically and their stock stays reserved. The header can't be changed once emitted."
    : mode === "create"
      ? "Fill in the information below to create a new dispatch order. After creating the header, you can add items."
      : mode === "emit"
        ? "Review and update the dispatch order. All products must have a cost greater than 0 to emit."
        : "Update the dispatch order header information below. Items are saved automatically in real-time.";

  const submitButtonText =
    mode === "create"
      ? "Create Order"
      : mode === "edit"
        ? "Update Header"
        : "Emit Dispatch Order";

  if (isLoadingDispatchOrder) {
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
        entityName="Dispatch Orders"
        url={{
          path: "/dispatch-orders",
          displayText: "Back to Dispatch Orders",
        }}
      />
    );
  }

  return (
    <form
      onSubmit={(event) => {
        // An emitted order's header is locked: nothing to submit.
        if (isEmittedEdit) {
          event.preventDefault();
          return;
        }
        void handleSubmit(event);
      }}
      className="container mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      <div className="space-y-1">
        <Button variant="ghost" size="sm" className="-ml-2 mb-2" asChild>
          <Link href="/dispatch-orders">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dispatch Orders
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">{formTitle}</h1>
        <p className="text-sm text-muted-foreground">{formDescription}</p>
      </div>

      <Separator />

      <InventoryReadOnlyBanner />

      {rootError?.message && (
        <Alert variant="destructive">
          <AlertDescription>{rootError.message}</AlertDescription>
        </Alert>
      )}

      {isEmittedEdit && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertDescription>
            This order was already sent to the warehouse and the client. After
            changing items, re-emit it so they get the updated document: it
            can&apos;t be dispatched until then.
          </AlertDescription>
        </Alert>
      )}

      <fieldset disabled={!inventoryWritable} className="min-w-0 space-y-6">
        <fieldset
          disabled={isEmittedEdit}
          className={cn(
            "min-w-0",
            isEmittedEdit && "pointer-events-none opacity-70",
          )}
        >
          <Card>
            <CardHeader>
              <CardTitle>Dispatch Order Information</CardTitle>
            </CardHeader>
            <CardContent>
              <DispatchOrderHeaderFields
                setValue={form.setValue}
                control={form.control}
                dispatchOrder={currentDispatchOrder}
              />
            </CardContent>
          </Card>
        </fieldset>

        {mode === "create" && !isHeaderCreated && (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              <p>Please create the order header first to add items</p>
            </CardContent>
          </Card>
        )}

        {(mode !== "create" || (isHeaderCreated && currentOrderId)) && (
          <FormProvider {...itemsForm}>
            <DispatchOrderItemsSection
              orderId={currentOrderId || sequence || 0}
              fields={fields}
              DOGPago="CONTADO"
              details={currentDispatchOrder?.dispatchOrderU}
              onAppend={appendDraftRow}
              onRemove={remove}
              isEmitted={isEmittedEdit}
            />
          </FormProvider>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Totals</CardTitle>
          </CardHeader>
          <CardContent>
            <DispatchOrderTotals dispatchOrder={currentDispatchOrder} />
          </CardContent>
        </Card>
      </fieldset>

      {isEmittedEdit && currentDispatchOrder ? (
        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link
              href={`/dispatch-orders/${currentDispatchOrder.DOGOrgSecuencia}`}
            >
              Back to order
            </Link>
          </Button>
          <Button
            type="button"
            disabled={!inventoryWritable}
            onClick={() => setIsReemitOpen(true)}
          >
            Re-emit & notify
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || !inventoryWritable}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {submitButtonText}
          </Button>
        </div>
      )}

      {mode === "emit" && (
        <EmailRecipientsDialog
          open={emitDialog.open}
          onOpenChange={(open) => {
            if (!open) emitDialog.close();
          }}
          title="Emit dispatch order"
          description="The warehouse gets the pick list and the client the dispatch order. Every item's stock is reserved; inventory only leaves the warehouse when the order is dispatched."
          confirmLabel="Emit & send"
          documentLabel="dispatch order"
          defaultRecipients={[
            form.getValues("DOGCorreo1"),
            form.getValues("DOGCorreo2"),
          ]}
          onConfirm={emitDialog.confirm}
        />
      )}

      {isEmittedEdit && currentDispatchOrder && (
        <EmailRecipientsDialog
          open={isReemitOpen}
          onOpenChange={setIsReemitOpen}
          title="Re-emit dispatch order"
          description="The warehouse gets the updated pick list and the client the updated document. Changes that are still saving are included once they finish."
          confirmLabel="Re-emit & send"
          documentLabel="dispatch order"
          defaultRecipients={[
            currentDispatchOrder.DOGCorreo1,
            currentDispatchOrder.DOGCorreo2,
          ]}
          onConfirm={async (emails) => {
            await regenerateEmittedPdf.mutateAsync({
              emails,
              secuencia: currentDispatchOrder.DOGOrgSecuencia,
            });
            router.push(
              `/dispatch-orders/${currentDispatchOrder.DOGOrgSecuencia}`,
            );
          }}
        />
      )}
    </form>
  );
}
