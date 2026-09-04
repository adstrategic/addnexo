import fs from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { PurchaseOrderPdfPayload } from "../../../pdf/pdf-contracts.js";

import { EntityValidationError } from "../../../errors/EntityErrors.js";
import { toIsoDateOnly } from "../../../lib/civil-date.js";
import { requestPurchaseOrderPdf } from "../../../pdf/pdf-service.client.js";
import { getPurchaseOrderBySecuencia } from "../purchase-order.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

function getLogoDataUrl(): string {
  const logoPath = path.join(__dirname, "../../../assets/addnexo.png");
  const logoBase64 = fs.readFileSync(logoPath).toString("base64");
  return `data:image/png;base64,${logoBase64}`;
}

// Organization stores only a name, so the rest of the letterhead lives here —
// same shape the invoice and statement PDFs use.
const PURCHASE_ORDER_COMPANY = {
  address: "1309 Diner Dr, Cedar Park",
  contact: "",
  dumsNo: "000000000",
  email: "adstrategicbusiness@gmail.com",
  name: "ADDNEXO",
  pacaNo: "00000000",
  phone: "+1 754 254 9069",
};

const FOOTER_NOTE =
  "Product is to satisfy a US#1 or equivalent when inspected on arrival. Shipper will put a temperature recorder next to product in the truck and write the recorder number on the bill of landing. Any claims may be made in Miami-Dade County, Florida.";

export async function buildPurchaseOrderPdfPayload(
  secuencia: number,
  organizationId: string,
): Promise<PurchaseOrderPdfPayload> {
  const purchaseOrder = await getPurchaseOrderBySecuencia(
    secuencia,
    organizationId,
  );

  if (purchaseOrder.purchaseOrderU.length === 0) {
    throw new EntityValidationError("Purchase order has no items");
  }

  const items = purchaseOrder.purchaseOrderU.map((item, index) => {
    // SECONDARY service lines carry no quantity, so the negotiated price IS the
    // line amount on its own.
    const quantity = Number(item.POUCantidad ?? 1);
    const unitPrice = Number(item.POUValorUnitario ?? 0);
    // A MAIN line names its catalog product (`invcaruni`); a SECONDARY line
    // names its expense-catalog item (`catalogoGastos`). One of the two is
    // always present by construction.
    const lineName =
      item.invcaruni?.CKDescripcion ??
      item.catalogoGastos?.CGDescripcion ??
      "";
    return {
      amount: quantity * unitPrice,
      description: lineName,
      index: index + 1,
      quantity,
      unitPrice,
    };
  });

  return {
    company: {
      ...PURCHASE_ORDER_COMPANY,
      logoDataUrl: getLogoDataUrl(),
    },
    footerNote: FOOTER_NOTE,
    items,
    orderDate: formatDate(
      toIsoDateOnly(purchaseOrder.POGFechaCreado as Date | string),
    ),
    purchaseOrderNumber: String(purchaseOrder.POGNro),
    terms: {
      negotiation: purchaseOrder.POGTerminosNegociacion ?? "",
      payment: purchaseOrder.POGTerminosPago ?? "",
      sale: purchaseOrder.POGTerminoVenta ?? "",
      ship: purchaseOrder.POGFechaEnvio ?? "",
    },
    total: items.reduce((sum, item) => sum + item.amount, 0),
    vendor: {
      contact: purchaseOrder.POGContacto ?? "",
      email: purchaseOrder.POGCorreo1,
      name: purchaseOrder.mproved.MPDescripcion,
      phone: purchaseOrder.POGTelefono1 ?? "",
    },
  };
}

export async function generatePurchaseOrderPDF(
  secuencia: number,
  organizationId: string,
): Promise<Buffer> {
  const payload = await buildPurchaseOrderPdfPayload(secuencia, organizationId);
  return requestPurchaseOrderPdf(payload);
}
