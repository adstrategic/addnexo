"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, PackageOpen } from "lucide-react";
import { Form } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { usePayableInvoiceFormLogic } from "./hooks/usePayableInvoiceFormLogic";
import { PayableInvoicePurchaseOrderSection } from "./form-fields/PayableInvoicePurchaseOrderSection";
import { PayableInvoiceHeaderFields } from "./form-fields/PayableInvoiceHeaderFields";
import { PayableInvoicePricingTable } from "./form-fields/PayableInvoicePricingTable";
import { PayableInvoiceTotals } from "./form-fields/PayableInvoiceTotals";

/**
 * Registers a payable invoice for MAIN purchase orders by selecting their
 * package lists (receptions pending cost). The invoice can cover package
 * lists from SEVERAL purchase orders of the same supplier. On submit the
 * zero-cost inventory entries of the covered package lists are re-costed with
 * the invoice unit prices (which also corrects the cost of dispatches already
 * made from that stock).
 */
export function RegisterPayableInvoiceForm() {
  const router = useRouter();

  const {
    form,
    fields,
    selectedPOs,
    selectedPlgIds,
    togglePurchaseOrder,
    togglePackageList,
    handleSubmit,
    rootError,
    isSubmitting,
  } = usePayableInvoiceFormLogic();

  // Root-level error of the field array (e.g. "select at least one package list")
  const packageListsError = form.formState.errors.packageLists as
    | { root?: { message?: string }; message?: string }
    | undefined;
  const packageListsRootMessage =
    packageListsError?.root?.message ?? packageListsError?.message;

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="space-y-1">
        <Button variant="ghost" size="sm" className="-ml-2 mb-2" asChild>
          <Link href="/payable-invoices">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to payable invoices
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">Register invoice</h1>
        <p className="text-sm text-muted-foreground">
          Select the purchase orders and package lists this supplier invoice
          covers, then set the unit prices. Submitting re-costs the received
          inventory (and any dispatches already made from it).
        </p>
      </div>

      <Separator />

      <Form {...form}>
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {rootError?.message && (
            <Alert variant="destructive">
              <AlertDescription>{rootError.message}</AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Purchase orders</CardTitle>
            </CardHeader>
            <CardContent>
              <PayableInvoicePurchaseOrderSection
                selectedPOs={selectedPOs}
                selectedPlgIds={selectedPlgIds}
                onTogglePurchaseOrder={togglePurchaseOrder}
                onTogglePackageList={togglePackageList}
                error={packageListsRootMessage}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invoice details</CardTitle>
            </CardHeader>
            <CardContent>
              <PayableInvoiceHeaderFields control={form.control} />
            </CardContent>
          </Card>

          {fields.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                <PackageOpen className="h-8 w-8 mx-auto mb-2 opacity-50" />
                Select purchase orders (and their package lists) to load the
                items to price.
              </CardContent>
            </Card>
          ) : (
            <PayableInvoicePricingTable
              control={form.control}
              setValue={form.setValue}
              groups={fields}
            />
          )}

          <Card>
            <CardHeader>
              <CardTitle>Totals</CardTitle>
            </CardHeader>
            <CardContent>
              <PayableInvoiceTotals control={form.control} />
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/payable-invoices")}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="min-w-45">
              {isSubmitting ? "Registering..." : "Register invoice"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
