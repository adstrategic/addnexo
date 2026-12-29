import { EstadoFactura } from "@repo/db";

import type { StatementPdfPayload } from "../../../pdf/pdf-contracts.js";

import { formatDateDdMmYyyyInTimezone } from "../../../lib/business-dates.js";
import { toIsoDateOnly } from "../../../lib/civil-date.js";
import { getOrgBranding } from "../../../lib/org-branding.js";
import { requestStatementPdf } from "../../../pdf/pdf-service.client.js";
import { getStatementData } from "../invoices.service.js";

function formatCivilDdMmYyyy(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}-${month}-${year}`;
}

const STATEMENT_COMPANY = {
  address: "1309 Diner Dr, Cedar Park",
  dumsNo: "000000000",
  email: "adstrategicbusiness@gmail.com",
  name: "ADDNEXO",
  pacaNo: "00000000",
  phone: "+1 754 254 9069",
};

export async function buildStatementPdfPayload(
  clienteId: number,
  organizationId: string,
): Promise<StatementPdfPayload> {
  const { rows, clientName, total } = await getStatementData(
    clienteId,
    organizationId,
  );
  if (rows.length === 0) {
    throw new Error("No invoices with balance found for this client");
  }

  const branding = await getOrgBranding(organizationId);
  return {
    clientName,
    company: {
      ...STATEMENT_COMPANY,
      logoDataUrl: branding.logoOrInitialsDataUrl,
    },
    rows: rows.map((row) => ({
      amount: row.amount,
      dueDate: formatCivilDdMmYyyy(toIsoDateOnly(row.dueDate)),
      invoiceNumber: row.invoiceNumber.toString(),
      isPastDue: row.estado === EstadoFactura.OVERDUE,
      issueDate: formatCivilDdMmYyyy(toIsoDateOnly(row.issueDate)),
    })),
    statementDate: formatDateDdMmYyyyInTimezone(new Date(), branding.timezone),
    total,
  };
}

export async function generateStatementPDF(
  clienteId: number,
  organizationId: string,
): Promise<Buffer> {
  const payload = await buildStatementPdfPayload(clienteId, organizationId);
  return requestStatementPdf(payload);
}
