import type { DispatchOrderPdfPayload } from "../../../pdf/pdf-contracts.js";

import { toIsoDateOnly } from "../../../lib/civil-date.js";
import { getOrgBranding } from "../../../lib/org-branding.js";
import { requestDispatchOrderPdf } from "../../../pdf/pdf-service.client.js";
import { getDispatchOrderBySecuencia } from "../dispatch-order.service.js";
import {
  buildClientLines,
  buildWarehouseLines,
} from "./build-dispatch-order-lines.js";

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

const PACA_TERMS =
  "PACA TERMS APPLY. ADDNEXO. Interest at 1.5% per month added to unpaid balance. Interest and attorney’s fees necessary to collect any balance due hereunder shall be considered sums owing in connection with this transaction under the PACA trust. The perishable agricultural commodities listed on this invoice are sold subject to the statutory trust authorized by Section 5 (c) of the Perishable Agricultural Commodities Act, 1930 (7 U.S.C 499e(c)). The seller of these commodities retains a trust claim over these commodities, all inventories of food or other products derived from these commodities, and any receivables or proceeds from the sale of these commodities until full payment is received. All transactions are condition only, no grade contracts and PACA good delivery standards apply, unless a grade is specifically stated. No claims will be honored unless the Buyer notifies ADDNEXO of the claim no later than 24 hours after arrival. All prices are subject to change and availability. All produce is sold FOB Good Delivery.";

/**
 * Which copy of the dispatch order to produce.
 *
 * - `client`: the document sent to the client AND the warehouse. Rows resolving to the
 *   same effective product and lot are merged, and the real product name of a
 *   substituted line never appears.
 * - `warehouse`: internal pick list. One row per line with the real product to pick,
 *   annotated with the description it ships under. Never sent to the client.
 */
export type DispatchOrderPdfVariant = "client" | "warehouse";

export async function buildDispatchOrderPdfPayload(
  secuencia: number,
  organizationId: string,
  variant: DispatchOrderPdfVariant = "client",
): Promise<DispatchOrderPdfPayload> {
  const dispatchOrder = await getDispatchOrderBySecuencia(
    secuencia,
    organizationId,
  );

  if (dispatchOrder.dispatchOrderU.length === 0) {
    throw new Error("Dispatch order has no items");
  }

  const issueDate = formatDate(
    toIsoDateOnly(dispatchOrder.DOGFechaCreado as Date | string),
  );
  const cityInfo = `${dispatchOrder.ciudad.nombre}, ${dispatchOrder.ciudad.estado.nombre}, ${dispatchOrder.ciudad.estado.pais.nombre}`;
  const totalQuantity = dispatchOrder.dispatchOrderU.reduce(
    (sum, item) => sum + Number(item.DOUCantidad),
    0,
  );
  const totalWeightKg = Number(dispatchOrder.DOGPesoTotalKg);

  const clientName = dispatchOrder.cltemae.CNombreCliente.trim();
  const businessName =
    dispatchOrder.cltemae.CRazonSocial.trim() || clientName || "N/A";

  return {
    businessName,
    cityInfo,
    clientName,
    company: {
      logoDataUrl: (await getOrgBranding(organizationId)).logoOrInitialsDataUrl,
    },
    dispatchOrderNumber: String(dispatchOrder.DOGNro),
    issueDate,
    ...(variant === "warehouse" ? { copyLabel: "WAREHOUSE COPY" } : {}),
    items:
      variant === "warehouse"
        ? buildWarehouseLines(dispatchOrder.dispatchOrderU)
        : buildClientLines(dispatchOrder.dispatchOrderU),
    dropOffAddress: dispatchOrder.DOGDireccionEntrega,
    pacaTerms: PACA_TERMS,
    // Older orders have no pick-up address: fall back to the delivery address.
    pickUpAddress: dispatchOrder.DOGPickup?.trim()
      ? dispatchOrder.DOGPickup
      : dispatchOrder.DOGDireccionEntrega,
    ...(dispatchOrder.DOGPurchaseOrder?.trim()
      ? { purchaseOrderRef: dispatchOrder.DOGPurchaseOrder.trim() }
      : {}),
    totalQuantity,
    totalWeightKg,
    vendorName: dispatchOrder.vendedor.VNombre || "N/A",
  };
}

/**
 * On-demand PDF of the dispatch order. The client variant is the document everyone
 * receives; the warehouse variant is the internal pick list.
 */
export async function generateDispatchOrderPDF(
  secuencia: number,
  organizationId: string,
  variant: DispatchOrderPdfVariant = "client",
): Promise<Buffer> {
  const payload = await buildDispatchOrderPdfPayload(
    secuencia,
    organizationId,
    variant,
  );
  return requestDispatchOrderPdf(payload);
}

/**
 * The single dispatch-order document: the client variant of the PDF, sent to both the
 * client and the warehouse. `pickList` is the warehouse payload (real product to pick,
 * lot, and the description a substituted line ships under): it goes in the warehouse
 * email body only and must never reach the client.
 */
export async function generateDispatchOrderDocument(
  secuencia: number,
  organizationId: string,
): Promise<{ pdfBuffer: Buffer; pickList: DispatchOrderPdfPayload }> {
  const [clientPayload, pickList] = await Promise.all([
    buildDispatchOrderPdfPayload(secuencia, organizationId, "client"),
    buildDispatchOrderPdfPayload(secuencia, organizationId, "warehouse"),
  ]);
  const pdfBuffer = await requestDispatchOrderPdf(clientPayload);
  return { pdfBuffer, pickList };
}
