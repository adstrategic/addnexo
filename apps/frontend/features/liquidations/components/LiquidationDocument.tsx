"use client";

import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Download,
  FileText,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  useDownloadLiquidationPdf,
  useLiquidation,
  useLiquidationPdfUrl,
} from "../hooks/useLiquidations";
import { LiquidationNotesDialog } from "./LiquidationNotesDialog";

interface Props {
  secuencia: number;
}

/**
 * Renders the liquidation document for a MAIN purchase order in the browser's
 * native PDF viewer. Nothing is persisted — requesting the page generates the
 * document from current invoice and sales data.
 */
export function LiquidationDocument({ secuencia }: Props) {
  const router = useRouter();
  // A non-numeric URL segment leaves the query disabled, which would otherwise
  // stay `pending` forever and spin.
  const isValidSecuencia = Number.isFinite(secuencia);
  const { url, isPending, error } = useLiquidationPdfUrl(
    secuencia,
    isValidSecuencia,
  );
  // Figures drive the Notes affordance: it's only offered once the lot is fully
  // liquidated (no boxes left), matching the backend's edit condition.
  const { data: liquidation } = useLiquidation(secuencia, isValidSecuencia);
  const download = useDownloadLiquidationPdf();

  return (
    <div className="flex flex-col gap-4 p-4 md:p-8 h-[calc(100vh-4rem)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">Back</span>
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Liquidation</h1>
            <p className="text-sm text-muted-foreground">
              {liquidation
                ? `Purchase order #${liquidation.purchaseOrderNumber}`
                : "Purchase order"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {liquidation && liquidation.boxesLeft === 0 && (
            <LiquidationNotesDialog
              secuencia={secuencia}
              notes={liquidation.notes}
            />
          )}
          <Button
            variant="outline"
            // Deliberately not gated on the preview blob: a user whose browser
            // cannot render the iframe must still be able to download.
            disabled={!isValidSecuencia || download.isPending}
            onClick={() => download.mutate(secuencia)}
          >
            <Download className="mr-2 h-4 w-4" />
            Download
          </Button>
        </div>
      </div>

      {liquidation?.inventoryCostIsEstimated && (
        // The goods are costed on arrival at the PO's negotiated price, so the
        // inventory subtotal is a real figure even with no invoice registered —
        // just not the final one. The PDF prints the same caveat.
        <Alert>
          <TriangleAlert />
          <AlertDescription>
            Estimated cost: some receptions on this lot have no payable invoice
            yet, so their inventory is valued at the price it entered at.
            Register the payable invoices for the final cost.
          </AlertDescription>
        </Alert>
      )}

      <Card className="flex-1 min-h-0">
        <CardContent className="h-full p-0">
          {!isValidSecuencia ? (
            <div className="flex h-full min-h-[400px] flex-col items-center justify-center gap-4 px-6 text-center">
              <FileText className="h-12 w-12 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Invalid purchase order reference
              </p>
            </div>
          ) : isPending ? (
            <div className="flex h-full min-h-[400px] flex-col items-center justify-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Generating document...
              </p>
            </div>
          ) : error ? (
            <div className="flex h-full min-h-[400px] flex-col items-center justify-center gap-4 px-6 text-center">
              <FileText className="h-12 w-12 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {error instanceof Error
                  ? error.message
                  : "Failed to generate the liquidation document"}
              </p>
            </div>
          ) : url ? (
            <iframe
              src={url}
              className="h-full w-full rounded-md border-none"
              title="Liquidation document"
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
