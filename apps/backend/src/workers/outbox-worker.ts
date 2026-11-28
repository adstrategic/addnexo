import {
  DocumentType,
  type OutboxEvent,
  OutboxStatus,
  prisma,
  type Prisma,
} from "@repo/db";

import { generateDispatchOrderDocument } from "../api/dispatch-order/pdf/dispatch-order-pdf.service.js";
import { uploadDocumentBuffer } from "../api/documents/documents.service.js";
import { generateInvoicePDF } from "../api/invoices/pdf/invoice-pdf.service.js";
import { generatePurchaseOrderPDF } from "../api/purchase-order/pdf/purchase-order-pdf.service.js";
import {
  type BatchEmailResult,
  type DispatchOrderEmailSummary,
  sendAdminInvoiceFailureNotification,
  sendDispatchOrderEmailBatch,
  sendDispatchOrderIssuedClientEmailBatch,
  sendInvoiceEmailBatch,
  sendPurchaseOrderEmailBatch,
} from "../lib/email.service.js";
import {
  getOrganizationMemberEmails,
  getOrgBranding,
  type OrgBranding,
} from "../lib/org-branding.js";
import {
  filterPendingEmails,
  normalizeDispatchRecipientEmails,
} from "./outbox-worker.helpers.js";

interface ClientEmailResults {
  /** Every client address was processed (sent or permanently failed). */
  done?: boolean;
  permanentFailed?: { email: string; error: string }[];
  sent?: string[];
}

// Type for email results stored in outbox event
interface EmailResults {
  adminNotified?: boolean;
  /** Dispatch order emitted only: the client copy, tracked apart from the warehouse. */
  client?: ClientEmailResults;
  permanentFailed?: { email: string; error: string }[];
  sent?: string[];
}

/** emailResults is a Json column: cast the typed results for Prisma. */
function toJson(results: EmailResults): Prisma.InputJsonValue {
  return results as Prisma.InputJsonValue;
}

/**
 * Helper function to send admin notification if there are permanent failures
 * Returns the updated adminNotified status
 */
async function notifyAdminIfNeeded(
  existingResults: EmailResults,
  permanentFailures: { email: string; error: string }[],
  invoiceNumber: number,
  clienteNombre: string,
  organizationId: string,
): Promise<boolean> {
  // Skip if no permanent failures or already notified
  if (permanentFailures.length === 0 || existingResults.adminNotified) {
    return existingResults.adminNotified ?? false;
  }

  try {
    const [adminEmails, branding] = await Promise.all([
      getOrganizationMemberEmails(organizationId, "admin"),
      getOrgBranding(organizationId),
    ]);
    await sendAdminInvoiceFailureNotification(
      adminEmails,
      invoiceNumber,
      clienteNombre,
      permanentFailures,
      branding,
    );
    return true; // Notification sent successfully
  } catch (error) {
    // Log error but don't throw - notification failure shouldn't break the worker
    console.error(
      `Failed to send admin notification for invoice #${String(invoiceNumber)}:`,
      error,
    );
    return false; // Notification failed, but we continue
  }
}

/**
 * Process pending outbox events
 */
export async function processOutboxEvents() {
  const events = await prisma.outboxEvent.findMany({
    where: {
      status: OutboxStatus.PENDING,
      processAfter: { lte: new Date() },
      attempts: { lt: 3 }, // maxAttempts is 3
    },
    take: 10, // Process in batches
    orderBy: { createdAt: "asc" },
  });

  for (const event of events) {
    try {
      // Optimistic concurrency control - claim event only if still PENDING
      const claimed = await prisma.outboxEvent.updateMany({
        where: {
          id: event.id,
          status: OutboxStatus.PENDING, // Only claim if still pending
        },
        data: {
          status: OutboxStatus.PROCESSING,
          attempts: { increment: 1 },
        },
      });

      // If count is 0, another worker already claimed it - skip
      if (claimed.count === 0) {
        continue;
      }

      await handleEvent(event);

      // Mark as processed
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          status: OutboxStatus.PROCESSED,
          processedAt: new Date(),
        },
      });
    } catch (error) {
      const nextAttempt = event.attempts + 1;
      const isMaxed = nextAttempt >= event.maxAttempts;

      // Exponential backoff: 1min, 5min, 15min
      const delayMs = Math.pow(3, nextAttempt) * 60000;

      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          status: isMaxed ? OutboxStatus.FAILED : OutboxStatus.PENDING,
          lastError: errorMessage.substring(0, 500),
          processAfter: new Date(Date.now() + delayMs),
        },
      });
    }
  }
}

async function handleEvent(event: OutboxEvent) {
  try {
    switch (event.eventType) {
      case "DISPATCH_ORDER_EMITTED":
        await processDispatchOrderEmitted(event);
        break;
      case "INVOICE_CREATED":
        await processInvoiceCreated(event);
        break;
      case "PURCHASE_ORDER_ISSUED":
        await processPurchaseOrderIssued(event);
        break;
      default:
        throw new Error(`Unknown event type: ${String(event.eventType)}`);
    }
  } catch (error) {
    console.error("Error handling event:", error);
    throw error;
  }
}

async function processInvoiceCreated(event: OutboxEvent) {
  const {
    secuencia,
    clienteEmail,
    clienteEmail2,
    emails: chosenEmails,
    nro,
    clienteNombre,
    usuario,
  } = event.payload as {
    clienteEmail: string;
    clienteEmail2: string;
    clienteNombre: string;
    /** Recipients chosen when creating the invoice; default: the two above. */
    emails?: string[];
    nro: number;
    secuencia: number;
    usuario: string;
  };

  // Step 1: Generate PDF
  const pdfBuffer: Buffer = await generateInvoicePDF(
    secuencia,
    event.organizationId,
  );

  // Step 2: Upload to S3 (if not done)
  if (!event.s3Uploaded) {
    await uploadDocumentBuffer(
      pdfBuffer,
      `invoice-${String(nro)}.pdf`,
      DocumentType.INVOICE,
      event.aggregateId,
      event.organizationId,
      usuario,
    );
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { s3Uploaded: true },
    });
  }

  // Step 3: Send emails in batch (if not done and not skipped)
  if (!event.emailSent && !event.emailSkipped) {
    // Collect all valid emails
    let emails = (
      chosenEmails?.length ? chosenEmails : [clienteEmail, clienteEmail2]
    ).filter((email) => email && email !== "N/A");

    // Filter out emails that already permanently failed or were successfully sent
    const existingResults: EmailResults =
      (event.emailResults as EmailResults) || {};

    if (existingResults.permanentFailed) {
      const permanentFailedEmails = new Set(
        existingResults.permanentFailed.map((f) => f.email),
      );
      emails = emails.filter((email) => !permanentFailedEmails.has(email));
    }

    if (existingResults.sent) {
      const sentEmails = new Set(existingResults.sent);
      emails = emails.filter((email) => !sentEmails.has(email));
    }

    if (emails.length > 0) {
      const result: BatchEmailResult = await sendInvoiceEmailBatch(
        emails,
        nro,
        clienteNombre || "Valued Customer",
        pdfBuffer,
        await getOrgBranding(event.organizationId),
        // A retry only re-sends pending addresses: the internal copy already
        // went out with the first successful batch.
        { skipInternalCopy: (existingResults.sent?.length ?? 0) > 0 },
      );

      // Merge new results with existing results
      const mergedSent = [...(existingResults.sent ?? []), ...result.success];
      const mergedPermanentFailed = [
        ...(existingResults.permanentFailed ?? []),
        ...result.permanentFailures,
      ];

      // Check if there are transient failures - these should trigger retry
      if (result.transientFailures.length > 0) {
        // Store partial progress before throwing
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            emailResults: {
              sent: mergedSent,
              permanentFailed: mergedPermanentFailed,
              adminNotified: existingResults.adminNotified ?? false,
            },
          },
        });
        // Throw error to trigger retry for transient failures
        throw new Error(
          `Transient email failures: ${result.transientFailures
            .map((f) => `${f.email} (${f.error})`)
            .join(", ")}`,
        );
      }

      // Send admin notification if there are permanent failures
      const adminNotified = await notifyAdminIfNeeded(
        existingResults,
        mergedPermanentFailed,
        nro,
        clienteNombre || "Valued Customer",
        event.organizationId,
      );

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          emailSent: mergedSent.length > 0,
          emailSkipped:
            mergedSent.length === 0 && mergedPermanentFailed.length > 0,
          emailResults: {
            sent: mergedSent,
            permanentFailed: mergedPermanentFailed,
            adminNotified,
          },
        },
      });
    } else {
      // All emails either sent or permanently failed - mark as complete
      const adminNotified = await notifyAdminIfNeeded(
        existingResults,
        existingResults.permanentFailed ?? [],
        nro,
        clienteNombre || "Valued Customer",
        event.organizationId,
      );

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          emailSent: (existingResults.sent?.length ?? 0) > 0,
          emailSkipped: true,
          emailResults: toJson({
            ...existingResults,
            adminNotified,
          }),
        },
      });
    }
  }
}

async function processDispatchOrderEmitted(event: OutboxEvent) {
  const { emails, nro, secuencia, usuario } = event.payload as {
    /** Client recipients chosen when emitting; falls back to DOGCorreo1/2. */
    emails?: string[];
    nro: number;
    organizationId: string;
    secuencia: number;
    usuario: string;
  };

  // Step 1: the single document (client variant), plus the pick list that goes in the
  // warehouse email body only.
  const { pdfBuffer, pickList } = await generateDispatchOrderDocument(
    secuencia,
    event.organizationId,
  );

  // Step 2: archive it once.
  if (!event.s3Uploaded) {
    await uploadDocumentBuffer(
      pdfBuffer,
      `dispatch-order-${String(nro)}.pdf`,
      DocumentType.DISPATCH_ORDER,
      event.aggregateId,
      event.organizationId,
      usuario,
    );
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { s3Uploaded: true },
    });
  }

  const dispatchOrder = await prisma.dispatchOrderG.findUnique({
    where: { DOGId: event.aggregateId },
    select: {
      cltemae: { select: { CNombreCliente: true, CRazonSocial: true } },
      DOGCorreo1: true,
      DOGCorreo2: true,
    },
  });
  const clientName =
    dispatchOrder?.cltemae.CRazonSocial?.trim() ||
    dispatchOrder?.cltemae.CNombreCliente ||
    "Client";
  const branding = await getOrgBranding(event.organizationId);

  // Steps 3 and 4 send the same document and are independent: a failing client email
  // must not keep the warehouse from getting its pick list (and vice versa). Both run,
  // then any error triggers a retry that only re-sends what is still pending.
  const errors: unknown[] = [];
  try {
    await sendWarehouseEmails(event, {
      branding,
      nro,
      pdfBuffer,
      summary: { ...pickList, clientName },
    });
  } catch (err) {
    errors.push(err);
  }
  try {
    await sendClientCopy(event, {
      branding,
      clientEmails: normalizeDispatchRecipientEmails(
        emails?.length
          ? emails
          : [dispatchOrder?.DOGCorreo1, dispatchOrder?.DOGCorreo2],
      ),
      clientName,
      nro,
      pdfBuffer,
    });
  } catch (err) {
    errors.push(err);
  }
  if (errors.length > 0) throw errors[0];
}

/**
 * Step 3: the warehouse managers get the pick list in the body and the document to be
 * signed. Tracked in the event's top-level emailSent / emailSkipped / emailResults.
 */
async function sendWarehouseEmails(
  event: OutboxEvent,
  params: {
    branding: OrgBranding;
    nro: number;
    pdfBuffer: Buffer;
    summary: DispatchOrderEmailSummary;
  },
) {
  if (event.emailSent || event.emailSkipped) return;

  const warehouseManagerEmails = normalizeDispatchRecipientEmails(
    await getOrganizationMemberEmails(
      event.organizationId,
      "warehouse_manager",
    ),
  );
  const existingResults: EmailResults =
    (event.emailResults as EmailResults | null) ?? {};
  const emails = filterPendingEmails(warehouseManagerEmails, existingResults);

  if (emails.length === 0) {
    // No managers, or everyone was already processed.
    const allPermanentlyFailed =
      (existingResults.permanentFailed?.length ?? 0) > 0 &&
      (existingResults.sent?.length ?? 0) === 0;
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        emailSent: (existingResults.sent?.length ?? 0) > 0,
        emailSkipped:
          warehouseManagerEmails.length === 0 || allPermanentlyFailed,
      },
    });
    return;
  }

  const result: BatchEmailResult = await sendDispatchOrderEmailBatch(
    emails,
    params.nro,
    params.pdfBuffer,
    params.summary,
    params.branding,
    // Internal copies ride on the client copy: one copy per order.
    { skipInternalCopy: true },
  );

  const mergedSent = [...(existingResults.sent ?? []), ...result.success];
  const mergedPermanentFailed = [
    ...(existingResults.permanentFailed ?? []),
    ...result.permanentFailures,
  ];

  // Re-read so the client results saved by the other step are not overwritten.
  const latest = await prisma.outboxEvent.findUnique({
    where: { id: event.id },
    select: { emailResults: true },
  });
  const nextResults: EmailResults = {
    ...((latest?.emailResults as EmailResults | null) ?? {}),
    adminNotified: existingResults.adminNotified ?? false,
    permanentFailed: mergedPermanentFailed,
    sent: mergedSent,
  };

  if (result.transientFailures.length > 0) {
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { emailResults: toJson(nextResults) },
    });
    throw new Error(
      `Transient email failures: ${result.transientFailures
        .map((f) => `${f.email} (${f.error})`)
        .join(", ")}`,
    );
  }

  await prisma.outboxEvent.update({
    where: { id: event.id },
    data: {
      emailResults: toJson(nextResults),
      emailSent: mergedSent.length > 0,
      emailSkipped: mergedSent.length === 0 && mergedPermanentFailed.length > 0,
    },
  });
}

/**
 * Step 4: the client gets the same document. Tracked apart from the warehouse in
 * `emailResults.client`, so a retry only emails whoever is still pending.
 */
async function sendClientCopy(
  event: OutboxEvent,
  params: {
    branding: OrgBranding;
    clientEmails: string[];
    clientName: string;
    nro: number;
    pdfBuffer: Buffer;
  },
) {
  const fresh = await prisma.outboxEvent.findUnique({
    where: { id: event.id },
    select: { emailResults: true },
  });
  const existingResults: EmailResults =
    (fresh?.emailResults as EmailResults | null) ?? {};
  const clientResults = existingResults.client ?? {};
  if (clientResults.done) return;

  const pending = filterPendingEmails(params.clientEmails, clientResults);
  if (pending.length === 0) {
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        emailResults: toJson({
          ...existingResults,
          client: { ...clientResults, done: true },
        }),
      },
    });
    return;
  }

  const result = await sendDispatchOrderIssuedClientEmailBatch(
    pending,
    params.nro,
    params.clientName,
    params.pdfBuffer,
    params.branding,
    // The internal copy goes out once, with the first client batch that got through.
    { skipInternalCopy: (clientResults.sent?.length ?? 0) > 0 },
  );

  const nextClient: ClientEmailResults = {
    done: result.transientFailures.length === 0,
    permanentFailed: [
      ...(clientResults.permanentFailed ?? []),
      ...result.permanentFailures,
    ],
    sent: [...(clientResults.sent ?? []), ...result.success],
  };

  // Re-read once more: the warehouse step may have written while we were sending.
  const latest = await prisma.outboxEvent.findUnique({
    where: { id: event.id },
    select: { emailResults: true },
  });
  await prisma.outboxEvent.update({
    where: { id: event.id },
    data: {
      emailResults: toJson({
        ...((latest?.emailResults as EmailResults | null) ?? {}),
        client: nextClient,
      }),
    },
  });

  if (result.transientFailures.length > 0) {
    throw new Error(
      `Transient client email failures: ${result.transientFailures
        .map((f) => `${f.email} (${f.error})`)
        .join(", ")}`,
    );
  }
}

/**
 * Generates the purchase order PDF, archives it, and emails it to the supplier.
 *
 * Recipients come from the purchase order itself (POGCorreo1/POGCorreo2), which
 * default from the supplier but are editable per order — unlike the dispatch
 * flow, which notifies internal warehouse managers.
 *
 * The s3Uploaded / emailSent / emailSkipped guards are per EVENT, not per
 * purchase order. That is what makes re-issue work: it creates a fresh event, so
 * the PDF is archived as a new version and the email always goes out again.
 */
async function processPurchaseOrderIssued(event: OutboxEvent) {
  const {
    emails: chosenEmails,
    nro,
    secuencia,
    usuario,
  } = event.payload as {
    /** Recipients chosen when issuing; default: POGCorreo1/2. */
    emails?: string[];
    nro: number;
    organizationId: string;
    secuencia: number;
    usuario: string;
  };

  // Step 1: Generate the PDF from the CURRENT items.
  const pdfBuffer: Buffer = await generatePurchaseOrderPDF(
    secuencia,
    event.organizationId,
  );

  // Step 2: Archive to S3 (if not done).
  if (!event.s3Uploaded) {
    await uploadDocumentBuffer(
      pdfBuffer,
      `purchase-order-${String(nro)}.pdf`,
      DocumentType.PURCHASE_ORDER,
      event.aggregateId,
      event.organizationId,
      usuario,
    );
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { s3Uploaded: true },
    });
  }

  // Step 3: Email the supplier (if not done and not skipped).
  if (!event.emailSent && !event.emailSkipped) {
    const purchaseOrder = await prisma.purchaseOrderG.findUnique({
      where: { POGId: event.aggregateId },
      select: { POGCorreo1: true, POGCorreo2: true },
    });

    const supplierEmails = normalizeDispatchRecipientEmails(
      chosenEmails?.length
        ? chosenEmails
        : [purchaseOrder?.POGCorreo1, purchaseOrder?.POGCorreo2],
    );

    // emailResults is a nullable Json column, so the cast has to admit null —
    // otherwise the ?? below looks dead to the type checker.
    const existingResults: EmailResults =
      (event.emailResults as EmailResults | null) ?? {};
    const emails = filterPendingEmails(supplierEmails, existingResults);

    if (emails.length > 0) {
      const result: BatchEmailResult = await sendPurchaseOrderEmailBatch(
        emails,
        nro,
        pdfBuffer,
        await getOrgBranding(event.organizationId),
        { skipInternalCopy: (existingResults.sent?.length ?? 0) > 0 },
      );

      const mergedSent = [...(existingResults.sent ?? []), ...result.success];
      const mergedPermanentFailed = [
        ...(existingResults.permanentFailed ?? []),
        ...result.permanentFailures,
      ];

      // Transient failures must retry, so store partial progress and throw:
      // the retry picks up only the addresses that have not gone out yet.
      if (result.transientFailures.length > 0) {
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            emailResults: {
              sent: mergedSent,
              permanentFailed: mergedPermanentFailed,
              adminNotified: existingResults.adminNotified ?? false,
            },
          },
        });

        throw new Error(
          `Transient email failures: ${result.transientFailures
            .map((f) => `${f.email} (${f.error})`)
            .join(", ")}`,
        );
      }

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          emailSent: mergedSent.length > 0,
          emailSkipped:
            mergedSent.length === 0 && mergedPermanentFailed.length > 0,
          emailResults: {
            sent: mergedSent,
            permanentFailed: mergedPermanentFailed,
            adminNotified: existingResults.adminNotified ?? false,
          },
        },
      });
    } else {
      // Nothing left to send: either the order carries no usable address, or
      // every address was already handled on a previous attempt.
      const hasNoRecipients = supplierEmails.length === 0;
      const allPermanentlyFailed =
        (existingResults.permanentFailed?.length ?? 0) > 0 &&
        (existingResults.sent?.length ?? 0) === 0;

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          emailSent: (existingResults.sent?.length ?? 0) > 0,
          emailSkipped: hasNoRecipients || allPermanentlyFailed,
          emailResults: toJson({
            ...existingResults,
            adminNotified: existingResults.adminNotified ?? false,
          }),
        },
      });
    }
  }
}

/**
 * Processes a single OutboxEvent by ID, called from the BullMQ worker.
 * Uses the same optimistic-claim pattern as processOutboxEvents() to be
 * safe against concurrent cron and BullMQ runs.
 */
export async function processSingleOutboxEvent(eventId: number): Promise<void> {
  const event = await prisma.outboxEvent.findUnique({
    where: { id: eventId },
  });

  if (!event) {
    // Deleted or never existed - no-op so BullMQ marks the job complete.
    console.warn(
      `[outbox-worker] Event ${String(eventId)} not found; skipping.`,
    );
    return;
  }

  // Already processed (cron ran first) - skip silently.
  if (event.status === OutboxStatus.PROCESSED) {
    console.log(
      `[outbox-worker] Event ${String(eventId)} already PROCESSED; skipping.`,
    );
    return;
  }

  // Optimistic claim: PENDING -> PROCESSING
  const claimed = await prisma.outboxEvent.updateMany({
    where: { id: event.id, status: OutboxStatus.PENDING },
    data: {
      status: OutboxStatus.PROCESSING,
      attempts: { increment: 1 },
    },
  });

  if (claimed.count === 0) {
    // Another worker beat us to it.
    console.log(
      `[outbox-worker] Event ${String(eventId)} already claimed by another worker; skipping.`,
    );
    return;
  }

  try {
    await handleEvent(event);

    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { status: OutboxStatus.PROCESSED, processedAt: new Date() },
    });
  } catch (error) {
    const nextAttempt = event.attempts + 1;
    const isMaxed = nextAttempt >= event.maxAttempts;
    const delayMs = Math.pow(3, nextAttempt) * 60_000; // 1min, 5min, 15min

    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";

    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        status: isMaxed ? OutboxStatus.FAILED : OutboxStatus.PENDING,
        lastError: errorMessage.substring(0, 500),
        processAfter: new Date(Date.now() + delayMs),
      },
    });

    // Re-throw so BullMQ knows the job failed and applies its own retry.
    throw error;
  }
}
