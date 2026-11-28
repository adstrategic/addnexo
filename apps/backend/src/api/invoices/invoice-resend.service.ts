import { prisma } from "@repo/db";

import {
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import {
  assertEmailDelivered,
  sendInvoiceEmailBatch,
} from "../../lib/email.service.js";
import { getOrgBranding } from "../../lib/org-branding.js";
import { generateInvoicePDF } from "./pdf/invoice-pdf.service.js";

/**
 * Sends the current invoice PDF to the chosen recipients, synchronously and without
 * internal copies. Fails listing every address that did not get it.
 */
export async function resendInvoice(
  secuencia: number,
  organizationId: string,
  emails: string[],
): Promise<{ message: string }> {
  const factura = await prisma.facturag.findUnique({
    include: {
      cltemae: { select: { CNombreCliente: true, CRazonSocial: true } },
    },
    where: {
      FGOrganizationId_FGOrgSecuencia: {
        FGOrganizationId: organizationId,
        FGOrgSecuencia: secuencia,
      },
    },
  });
  if (!factura) {
    throw new EntityNotFoundError("Invoice not found");
  }
  if (factura.FGEstado === "ANULATED") {
    throw new EntityValidationError("A voided invoice cannot be sent.");
  }

  const pdfBuffer = await generateInvoicePDF(secuencia, organizationId);
  const clientName =
    factura.cltemae.CRazonSocial.trim() ||
    factura.cltemae.CNombreCliente.trim() ||
    "Valued Customer";
  const result = await sendInvoiceEmailBatch(
    emails,
    factura.FGNro,
    clientName,
    pdfBuffer,
    await getOrgBranding(organizationId),
    { skipInternalCopy: true },
  );
  assertEmailDelivered(result, emails);
  return { message: `Invoice sent to ${emails.join(", ")}.` };
}
