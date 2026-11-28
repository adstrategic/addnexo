import { EstadoPurchaseOrder, prisma } from "@repo/db";

import {
  EntityNotFoundError,
  EntityValidationError,
} from "../../errors/EntityErrors.js";
import {
  assertEmailDelivered,
  sendPurchaseOrderEmailBatch,
} from "../../lib/email.service.js";
import { getOrgBranding } from "../../lib/org-branding.js";
import { generatePurchaseOrderPDF } from "./pdf/purchase-order-pdf.service.js";

/**
 * Sends the purchase order PDF (current items) to the chosen recipients,
 * synchronously and without internal copies. A draft must be issued first.
 */
export async function resendPurchaseOrder(
  secuencia: number,
  organizationId: string,
  emails: string[],
): Promise<{ message: string }> {
  const purchaseOrder = await prisma.purchaseOrderG.findUnique({
    select: { POGEstado: true, POGNro: true },
    where: {
      POGOrganizationId_POGOrgSecuencia: {
        POGOrganizationId: organizationId,
        POGOrgSecuencia: secuencia,
      },
    },
  });
  if (!purchaseOrder) {
    throw new EntityNotFoundError("Purchase order not found");
  }
  if (purchaseOrder.POGEstado === EstadoPurchaseOrder.DRAFT) {
    throw new EntityValidationError(
      "A draft purchase order cannot be sent. Issue it first.",
    );
  }

  const pdfBuffer = await generatePurchaseOrderPDF(secuencia, organizationId);
  const result = await sendPurchaseOrderEmailBatch(
    emails,
    purchaseOrder.POGNro,
    pdfBuffer,
    await getOrgBranding(organizationId),
    { skipInternalCopy: true },
  );
  assertEmailDelivered(result, emails);
  return { message: `Purchase order sent to ${emails.join(", ")}.` };
}
