import { EstadoFactura } from "@repo/db";
import fs from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { StatementPdfPayload } from "../../../pdf/pdf-contracts.js";

import {
  BUSINESS_TZ,
  formatDateDdMmYyyyInTimezone,
} from "../../../lib/business-dates.js";
import { toIsoDateOnly } from "../../../lib/civil-date.js";
import { requestStatementPdf } from "../../../pdf/pdf-service.client.js";
import { getStatementData } from "../invoices.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function formatCivilDdMmYyyy(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}-${month}-${year}`;
}

function getLogoDataUrl(): string {
  const logoPath = path.join(__dirname, "../../../assets/addnexo.png");
  const logoBase64 = fs.readFileSync(logoPath).toString("base64");
  return `data:image/png;base64,${logoBase64}`;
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

  return {
    clientName,
    company: {
      ...STATEMENT_COMPANY,
      logoDataUrl: getLogoDataUrl(),
    },
    rows: rows.map((row) => ({
      amount: row.amount,
      dueDate: formatCivilDdMmYyyy(toIsoDateOnly(row.dueDate)),
      invoiceNumber: row.invoiceNumber.toString(),
      isPastDue: row.estado === EstadoFactura.OVERDUE,
      issueDate: formatCivilDdMmYyyy(toIsoDateOnly(row.issueDate)),
    })),
    statementDate: formatDateDdMmYyyyInTimezone(new Date(), BUSINESS_TZ),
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
