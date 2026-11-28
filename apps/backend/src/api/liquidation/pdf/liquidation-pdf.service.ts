import type { LiquidationPdfPayload } from "../../../pdf/pdf-contracts.js";

import { toIsoDateOnly } from "../../../lib/civil-date.js";
import { getOrgBranding } from "../../../lib/org-branding.js";
import { requestLiquidationPdf } from "../../../pdf/pdf-service.client.js";
import { getLiquidationBySecuencia } from "../liquidation.service.js";

function formatCivilMmDdYyyy(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

// Same header the statement PDF prints.
const LIQUIDATION_COMPANY = {
  address: "1309 Diner Dr, Cedar Park",
  dumsNo: "000000000",
  email: "adstrategicbusiness@gmail.com",
  name: "ADDNEXO",
  pacaNo: "00000000",
  phone: "+1 754 254 9069",
};

export async function buildLiquidationPdfPayload(
  secuencia: number,
  organizationId: string,
): Promise<LiquidationPdfPayload> {
  const liquidation = await getLiquidationBySecuencia(
    secuencia,
    organizationId,
  );

  return {
    // arrivalDate is already a civil `YYYY-MM-DD` from the liquidation service;
    // toIsoDateOnly is idempotent for that shape.
    arrivalDate: liquidation.arrivalDate
      ? formatCivilMmDdYyyy(toIsoDateOnly(liquidation.arrivalDate))
      : null,
    boxesLeft: liquidation.boxesLeft,
    boxesLeftToArrive: liquidation.boxesLeftToArrive,
    company: {
      ...LIQUIDATION_COMPANY,
      logoDataUrl: (await getOrgBranding(organizationId)).logoOrInitialsDataUrl,
    },
    expenses: liquidation.expenses,
    expensesSubtotal: liquidation.expensesSubtotal,
    grandTotal: liquidation.grandTotal,
    inventoryCostIsEstimated: liquidation.inventoryCostIsEstimated,
    inventorySubtotal: liquidation.inventorySubtotal,
    notes: liquidation.notes,
    purchaseOrderNumber: String(liquidation.purchaseOrderNumber),
    sales: liquidation.sales,
    totalBoxes: liquidation.totalBoxes,
    totalExpenses: liquidation.totalExpenses,
    totalSales: liquidation.totalSales,
  };
}

export async function generateLiquidationPDF(
  secuencia: number,
  organizationId: string,
): Promise<Buffer> {
  const payload = await buildLiquidationPdfPayload(secuencia, organizationId);
  return requestLiquidationPdf(payload);
}
