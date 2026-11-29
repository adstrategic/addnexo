import { Resend } from "resend";

import { UpstreamServiceError } from "../errors/EntityErrors.js";
import { BUSINESS_TZ } from "./business-dates.js";
import { internalCopyBcc } from "./internal-email-copies.js";

let resendClient: null | Resend = null;

export function getResendClient(): null | Resend {
  if (!process.env.RESEND_API_KEY) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  }
  return resendClient;
}

const resend = {
  emails: {
    send: (...args: Parameters<Resend["emails"]["send"]>) => {
      const client = getResendClient();
      if (!client) {
        throw new Error("Missing API key. Pass RESEND_API_KEY in environment.");
      }
      return client.emails.send(...args);
    },
  },
};

// Types for batch email results
export interface BatchEmailResult {
  permanentFailures: { email: string; error: string }[];
  success: string[];
  transientFailures: { email: string; error: string }[];
}

/**
 * For synchronous sends (resend by email): throws unless every recipient got the
 * email, listing each failed address with its error. Also throws when nothing was
 * sent at all (e.g. the email service is not configured).
 */
export function assertEmailDelivered(
  result: BatchEmailResult,
  emails: readonly string[],
): void {
  const failures = [...result.permanentFailures, ...result.transientFailures];
  if (failures.length > 0) {
    throw new UpstreamServiceError(
      `Could not send the email to ${failures
        .map((f) => `${f.email} (${f.error})`)
        .join(", ")}`,
    );
  }
  if (result.success.length === 0 && emails.length > 0) {
    throw new UpstreamServiceError(
      `Could not send the email to ${emails.join(", ")}`,
    );
  }
}

const TRANSIENT_ERROR_NAMES = new Set([
  "internal_server_error",
  "rate_limit_exceeded",
]);
const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
/** Node / undici network failures: the request never got an answer. */
const NETWORK_ERROR_CODES = new Set([
  "EAI_AGAIN",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
]);

/**
 * Whether a failed send is worth retrying (temporary) rather than final (e.g. an
 * invalid or rejected address). Temporary failures make the outbox retry only the
 * pending addresses; permanent ones are recorded and never retried.
 *
 * Temporary: rate limits, Resend 5xx/timeouts, and any network problem, including
 * Resend's "couldn't reach the API" result: the SDK does not throw then, it returns
 * `{ name: "application_error", statusCode: null }` (e.g. DNS failing in Docker).
 */
export function isTransientError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  const { cause, code, name, statusCode } = error as {
    cause?: unknown;
    code?: unknown;
    name?: unknown;
    statusCode?: unknown;
  };

  if (typeof name === "string" && TRANSIENT_ERROR_NAMES.has(name)) return true;
  if (
    typeof statusCode === "number" &&
    TRANSIENT_STATUS_CODES.has(statusCode)
  ) {
    return true;
  }
  // Resend could not be reached at all: nothing was sent, so it is safe to retry.
  if (name === "application_error" && statusCode == null) return true;
  if (typeof code === "string" && NETWORK_ERROR_CODES.has(code)) return true;
  // fetch() wraps the network error: TypeError("fetch failed", { cause }).
  return isTransientError(cause, depth + 1);
}

export interface AuthEmailTemplate {
  html: string;
  subject: string;
  text: string;
}

interface BuildAuthResetPasswordEmailParams {
  appName?: string;
  resetUrl: string;
  userEmail: string;
  userName?: null | string;
}

interface BuildAuthOrganizationInvitationEmailParams {
  appName?: string;
  inviteId: string;
  inviterName?: null | string;
  organizationName: string;
  role: string;
}

export function buildAuthResetPasswordEmail({
  appName = "Inventory System",
  resetUrl,
  userEmail,
  userName,
}: BuildAuthResetPasswordEmailParams): AuthEmailTemplate {
  const safeName = userName?.trim() || userEmail;
  return {
    subject: `${appName} password reset request`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">Reset your password</h2>
        <p>Hello ${safeName},</p>
        <p>We received a request to reset the password for <strong>${userEmail}</strong>.</p>
        <p>Use the button below to set a new password:</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #111827; color: #fff; padding: 12px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">
            Reset password
          </a>
        </p>
        <p>If you didn't request this, you can safely ignore this email.</p>
        <p>Regards,<br>${appName}</p>
      </div>
    `,
    text: `Reset your password\n\nHello ${safeName},\n\nWe received a request to reset the password for ${userEmail}.\n\nReset link: ${resetUrl}\n\nIf you didn't request this, you can safely ignore this email.\n\nRegards,\n${appName}`,
  };
}

export function buildAuthOrganizationInvitationEmail({
  appName = "Inventory System",
  inviteId,
  inviterName,
  organizationName,
  role,
}: BuildAuthOrganizationInvitationEmailParams): AuthEmailTemplate {
  const actorName = inviterName?.trim() || "An admin";
  const inviteUrl = `${process.env.FRONTEND_URL ?? ""}/invite/${inviteId}`;

  return {
    subject: `Invitation to join ${organizationName} on ${appName}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">You're invited to join ${organizationName}</h2>
        <p>${actorName} invited you to join <strong>${organizationName}</strong> as <strong>${role}</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${inviteUrl}" style="background: #111827; color: #fff; padding: 12px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">
            Accept invitation
          </a>
        </p>
        <p>If you did not expect this invitation, you can ignore this email.</p>
        <p>Regards,<br>${appName}</p>
      </div>
    `,
    text: `You're invited to join ${organizationName}\n\n${actorName} invited you to join ${organizationName} as ${role}.\n\nAccept invitation: ${inviteUrl}\n\nIf you did not expect this invitation, you can ignore this email.\n\nRegards,\n${appName}`,
  };
}

export async function sendAuthResetPasswordEmail({
  appName,
  resetUrl,
  to,
  userName,
}: {
  appName?: string;
  resetUrl: string;
  to: string;
  userName?: null | string;
}): Promise<{ error?: string; success: boolean }> {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return { error: "Email service not configured", success: false };
  }

  const email = buildAuthResetPasswordEmail({
    appName,
    resetUrl,
    userEmail: to,
    userName,
  });

  try {
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL,
      html: email.html,
      subject: email.subject,
      text: email.text,
      to,
    });
    return { success: true };
  } catch (error: any) {
    return { error: error?.message ?? "Unknown email error", success: false };
  }
}

export async function sendAuthOrganizationInvitationEmail({
  appName,
  inviteId,
  inviterName,
  organizationName,
  role,
  to,
}: {
  appName?: string;
  inviteId: string;
  inviterName?: null | string;
  organizationName: string;
  role: string;
  to: string;
}): Promise<{ error?: string; success: boolean }> {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return { error: "Email service not configured", success: false };
  }

  const email = buildAuthOrganizationInvitationEmail({
    appName,
    inviteId,
    inviterName,
    organizationName,
    role,
  });

  try {
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL,
      html: email.html,
      subject: email.subject,
      text: email.text,
      to,
    });
    return { success: true };
  } catch (error: any) {
    return { error: error?.message ?? "Unknown email error", success: false };
  }
}

// ===============================================
// BRANDING (per organization)
// ===============================================

/** What a document email needs from the sending organization's settings. */
export interface EmailBranding {
  initials: string;
  /** Hidden copies (BCC) configured by the organization. */
  internalCopyEmails: readonly string[];
  logo: null | { buffer: Buffer; mimeType: string };
  /** Organization name: subject prefix, header and sign-off. */
  name: string;
}

export interface SendDocumentEmailOptions {
  /** Resends go only to the chosen recipients, without the internal copies. */
  skipInternalCopy?: boolean;
}

/** Content-ID of the inline logo attachment referenced as `cid:` in the header. */
export const EMAIL_LOGO_CID = "org-logo";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Subject prefixed with the organization name ("Acme Foods Invoice #12 - ..."). */
export function brandedSubject(
  branding: EmailBranding,
  subject: string,
): string {
  const name = branding.name.trim();
  return name ? `${name} ${subject}` : subject;
}

/**
 * Email header: the organization logo inline (CID attachment), or an initials badge
 * built from plain HTML (SVG and data URLs are blocked by Gmail/Outlook).
 */
export function emailHeaderHtml(branding: EmailBranding): string {
  const name = escapeHtml(branding.name);
  if (branding.logo) {
    return `<div style="margin: 0 0 24px;"><img src="cid:${EMAIL_LOGO_CID}" alt="${name}" width="140" style="display: block; width: 140px; max-width: 140px; height: auto; border: 0;" /></div>`;
  }
  const nameCell = name
    ? `<td style="padding-left: 12px; font-family: Arial, sans-serif; font-size: 18px; font-weight: 700; color: #111827;">${name}</td>`
    : "";
  return `<div style="margin: 0 0 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="width: 48px; height: 48px; background: #1f2937; border-radius: 8px; color: #ffffff; font-family: Arial, sans-serif; font-size: 20px; font-weight: 700; text-align: center; vertical-align: middle;">${escapeHtml(branding.initials)}</td>${nameCell}</tr></table></div>`;
}

function brandingAttachments(branding: EmailBranding) {
  if (!branding.logo) return [];
  const ext = branding.logo.mimeType === "image/png" ? "png" : "jpg";
  return [
    {
      content: branding.logo.buffer.toString("base64"),
      contentId: EMAIL_LOGO_CID,
      filename: `logo.${ext}`,
    },
  ];
}

/** Standard document email body: header, content and sign-off with the organization name. */
function brandedLayout(branding: EmailBranding, innerHtml: string): string {
  const signOff = escapeHtml(branding.name.trim() || "The team");
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #111827;">
      ${emailHeaderHtml(branding)}
      ${innerHtml}
      <p>Regards,<br>${signOff}</p>
    </div>
  `;
}

function signOffText(branding: EmailBranding): string {
  return `Regards,\n${branding.name.trim() || "The team"}`;
}

// ===============================================
// BATCH SENDER (one email per recipient)
// ===============================================

function emptyBatchResult(): BatchEmailResult {
  return { permanentFailures: [], success: [], transientFailures: [] };
}

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const { message, name } = error as { message?: unknown; name?: unknown };
    if (typeof message === "string" && message) return message;
    if (typeof name === "string" && name) return name;
  }
  return fallback;
}

/**
 * Sends the same document email to each recipient separately (recipients never see
 * each other). The organization's internal copies go as BCC on the first payload
 * only, so each copy address gets one email per document.
 */
async function sendBrandedBatch(params: {
  attachments: { content: string; filename: string }[];
  branding: EmailBranding;
  emails: string[];
  html: string;
  label: string;
  options?: SendDocumentEmailOptions;
  subject: string;
  text: string;
}): Promise<BatchEmailResult> {
  const { branding, emails, label, options } = params;

  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    console.warn(`Email service not configured. ${label} emails not sent.`);
    return {
      permanentFailures: emails.map((email) => ({
        email,
        error: "Email service not configured",
      })),
      success: [],
      transientFailures: [],
    };
  }

  const validEmails = emails.filter((email) => email && email !== "N/A");
  if (validEmails.length === 0) return emptyBatchResult();

  const fromEmail = process.env.RESEND_FROM_EMAIL;
  const subject = brandedSubject(branding, params.subject);
  const attachments = [...params.attachments, ...brandingAttachments(branding)];

  const payloads = validEmails.map((email, index) => {
    const bcc = internalCopyBcc(
      branding.internalCopyEmails,
      {
        isFirstPayload: index === 0,
        skipInternalCopy: options?.skipInternalCopy,
      },
      validEmails,
    );
    return {
      attachments,
      from: fromEmail,
      html: params.html,
      subject,
      text: params.text,
      to: email,
      ...(bcc.length > 0 ? { bcc } : {}),
    };
  });

  const results = await Promise.allSettled(
    payloads.map((payload) => resend.emails.send(payload)),
  );

  const outcome = emptyBatchResult();
  results.forEach((result, index) => {
    const email = validEmails[index] ?? "unknown";
    if (result.status === "rejected") {
      const error: unknown = result.reason;
      if (isTransientError(error)) {
        outcome.transientFailures.push({
          email,
          error: errorMessage(error, "Transient error"),
        });
      } else {
        outcome.permanentFailures.push({
          email,
          error: errorMessage(error, "Permanent error"),
        });
      }
      return;
    }
    // The Resend SDK reports API errors in the resolved value instead of throwing.
    const apiError: unknown = (result.value as undefined | { error?: unknown })
      ?.error;
    if (apiError) {
      if (isTransientError(apiError)) {
        outcome.transientFailures.push({
          email,
          error: errorMessage(apiError, "Transient error"),
        });
      } else {
        outcome.permanentFailures.push({
          email,
          error: errorMessage(apiError, "Permanent error"),
        });
      }
      return;
    }
    outcome.success.push(email);
  });
  return outcome;
}

function pdfAttachment(buffer: Buffer, filename: string) {
  return { content: buffer.toString("base64"), filename };
}

// ===============================================
// STATEMENTS
// ===============================================

/** Calendar day the statement is sent (business timezone), same as the PDF statement date. */
function formatStatementSendDate(sentAt: Date = new Date()): string {
  return sentAt.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone: BUSINESS_TZ,
    year: "numeric",
  });
}

function formatStatementAmount(total: number): string {
  return Number(total.toFixed(2)).toLocaleString("en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });
}

function statementPdfFilename(
  clientName: string,
  sentAt: Date = new Date(),
): string {
  const safeName = clientName.replace(/[^a-zA-Z0-9]/g, "-");
  const datePart = formatStatementSendDate(sentAt).replace(/\//g, "-");
  return `statement-${safeName}-${datePart}.pdf`;
}

/**
 * Sends the account statement PDF to one client address. Throws on failure (instead
 * of returning) so queue jobs fail visibly rather than completing without an email.
 */
export async function sendStatementEmail(
  toEmail: string,
  clientName: string,
  amount: number,
  pdfBuffer: Buffer,
  branding: EmailBranding,
  options?: SendDocumentEmailOptions,
): Promise<void> {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    throw new Error(
      "Email service not configured: RESEND_API_KEY and/or RESEND_FROM_EMAIL are missing. Statement email not sent.",
    );
  }
  if (!toEmail || toEmail === "N/A") {
    throw new Error(
      `No valid email address for statement to ${clientName} (received "${toEmail}").`,
    );
  }

  const sentAt = new Date();
  const date = formatStatementSendDate(sentAt);
  const name = clientName.trim() || "Customer";
  const balance = formatStatementAmount(amount);

  const result = await sendBrandedBatch({
    attachments: [
      pdfAttachment(pdfBuffer, statementPdfFilename(clientName, sentAt)),
    ],
    branding,
    emails: [toEmail.trim()],
    html: brandedLayout(
      branding,
      `<h2 style="color: #333;">Account statement</h2>
      <p>Dear ${escapeHtml(name)},</p>
      <p>Please find attached your account statement as of ${date}.</p>
      <p><strong>Balance:</strong> $${balance}</p>
      <p>If you have any questions, please don't hesitate to contact us.</p>`,
    ),
    label: "Statement",
    options,
    subject: `Statement - ${date}`,
    text: `Dear ${name},\n\nPlease find attached your account statement as of ${date}.\n\nBalance: $${balance}\n\nIf you have any questions, please don't hesitate to contact us.\n\n${signOffText(branding)}`,
  });

  const failure = [...result.permanentFailures, ...result.transientFailures][0];
  if (failure) {
    throw new Error(
      `Statement email to ${failure.email} failed: ${failure.error}`,
    );
  }
  console.info(`[statement-email] sent to ${toEmail}`);
}

/** Scheduled reminder: same email as {@link sendStatementEmail}. */
export const sendStatementScheduledReminderEmail = sendStatementEmail;

// ===============================================
// INVOICES
// ===============================================

/** Sends the invoice PDF to each client address. */
export async function sendInvoiceEmailBatch(
  emails: string[],
  invoiceNumber: number,
  clienteNombre: string,
  pdfBuffer: Buffer,
  branding: EmailBranding,
  options?: SendDocumentEmailOptions,
): Promise<BatchEmailResult> {
  const name = escapeHtml(clienteNombre);
  return sendBrandedBatch({
    attachments: [pdfAttachment(pdfBuffer, `invoice-${invoiceNumber}.pdf`)],
    branding,
    emails,
    html: brandedLayout(
      branding,
      `<h2 style="color: #333;">Invoice #${invoiceNumber}</h2>
      <p>Dear ${name},</p>
      <p>Please find attached your invoice #${invoiceNumber}.</p>
      <p>If you have any questions, please don't hesitate to contact us.</p>`,
    ),
    label: "Invoice",
    options,
    subject: `Invoice #${invoiceNumber} - ${clienteNombre}`,
    text: `Dear ${clienteNombre},\n\nPlease find attached your invoice #${invoiceNumber}.\n\nIf you have any questions, please don't hesitate to contact us.\n\n${signOffText(branding)}`,
  });
}

/** Invoice PDF with copy saying payment is due today (cron). */
export async function sendInvoiceDueTodayEmailBatch(
  emails: string[],
  invoiceNumber: number,
  clienteNombre: string,
  pdfBuffer: Buffer,
  branding: EmailBranding,
  options?: SendDocumentEmailOptions,
): Promise<BatchEmailResult> {
  const name = escapeHtml(clienteNombre);
  return sendBrandedBatch({
    attachments: [pdfAttachment(pdfBuffer, `invoice-${invoiceNumber}.pdf`)],
    branding,
    emails,
    html: brandedLayout(
      branding,
      `<h2 style="color: #333;">Invoice #${invoiceNumber} — payment due today</h2>
      <p>Dear ${name},</p>
      <p>This invoice is <strong>due for payment today</strong>. Please find your invoice #${invoiceNumber} attached.</p>
      <p>If you have any questions, please don't hesitate to contact us.</p>`,
    ),
    label: "Invoice due-today",
    options,
    subject: `Invoice #${invoiceNumber} — due today - ${clienteNombre}`,
    text: `Dear ${clienteNombre},\n\nThis invoice is due for payment today. Please find attached your invoice #${invoiceNumber}.\n\n${signOffText(branding)}`,
  });
}

// ===============================================
// DISPATCH ORDERS
// ===============================================

/**
 * What the warehouse email body needs to list the order: a subset of the warehouse
 * variant of `DispatchOrderPdfPayload` plus the client's display name, so the email and
 * the PDF always show the same lines.
 */
export interface DispatchOrderEmailSummary {
  cityInfo: string;
  clientName: string;
  issueDate: string;
  items: {
    dispatchAsDescription?: string;
    lot: string;
    product: string;
    quantity: number;
    totalWeightKg: number;
  }[];
  pickUpAddress: string;
  purchaseOrderRef?: string;
  totalQuantity: number;
  totalWeightKg: number;
  vendorName: string;
}

export interface DispatchOrderEmailOptions extends SendDocumentEmailOptions {
  /** The order was re-emitted after its items changed. */
  revised?: boolean;
}

function formatKg(value: number): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} kg`;
}

/**
 * Warehouse email body: the pick list (real products to pick, with the description a
 * substituted line ships under) plus what to do with the attached document.
 */
export function buildDispatchOrderEmailHtml(
  dispatchOrderNumber: number,
  summary: DispatchOrderEmailSummary,
  branding: EmailBranding,
  revised = false,
): string {
  const cell = "padding: 8px 10px; border-bottom: 1px solid #e5e7eb;";
  const head =
    "padding: 8px 10px; background: #f3f4f6; text-align: left; font-size: 12px; text-transform: uppercase; color: #4b5563;";

  const rows = summary.items
    .map((item) => {
      const substituted = item.dispatchAsDescription
        ? `<div style="font-size: 12px; color: #b45309;">Dispatch as: ${escapeHtml(item.dispatchAsDescription)}</div>`
        : "";
      return `<tr>
        <td style="${cell}">${escapeHtml(item.product)}${substituted}</td>
        <td style="${cell}">${escapeHtml(item.lot)}</td>
        <td style="${cell} text-align: right;">${String(item.quantity)}</td>
        <td style="${cell} text-align: right;">${formatKg(item.totalWeightKg)}</td>
      </tr>`;
    })
    .join("");

  const detail = (label: string, value: string) =>
    `<tr><td style="padding: 2px 12px 2px 0; color: #6b7280;">${label}</td><td style="padding: 2px 0;"><strong>${escapeHtml(value)}</strong></td></tr>`;

  return brandedLayout(
    branding,
    `<h2 style="margin-bottom: 4px;">Dispatch Order #${String(dispatchOrderNumber)} — ${revised ? "Updated, ready to pick" : "Ready to pick"}</h2>
      <p style="margin-top: 0; color: #6b7280;">${revised ? "The items changed since the previous version. Prepare this version." : "A new dispatch order was issued."}</p>

      <table style="font-size: 14px; margin: 16px 0;">
        ${detail("Client", summary.clientName)}
        ${detail("Issue date", summary.issueDate)}
        ${detail("Pick-up address", summary.pickUpAddress || "N/A")}
        ${detail("City", summary.cityInfo)}
        ${detail("Salesperson", summary.vendorName)}
        ${summary.purchaseOrderRef ? detail("PO reference", summary.purchaseOrderRef) : ""}
      </table>

      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <thead>
          <tr>
            <th style="${head}">Product</th>
            <th style="${head}">Lot</th>
            <th style="${head} text-align: right;">Qty</th>
            <th style="${head} text-align: right;">Weight</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr>
            <td style="${cell} font-weight: bold;" colspan="2">Total</td>
            <td style="${cell} text-align: right; font-weight: bold;">${String(summary.totalQuantity)}</td>
            <td style="${cell} text-align: right; font-weight: bold;">${formatKg(summary.totalWeightKg)}</td>
          </tr>
        </tfoot>
      </table>

      <div style="margin: 24px 0; padding: 12px 16px; background: #fffbeb; border-left: 4px solid #f59e0b; font-size: 14px;">
        <strong>What to do:</strong>
        <ol style="margin: 8px 0 0 18px; padding: 0;">
          <li>Prepare the order exactly as listed above.</li>
          <li>Print the attached document and have it signed on delivery.</li>
          <li>Upload the signed document to the system. It is the proof of delivery.</li>
        </ol>
      </div>`,
  );
}

export function buildDispatchOrderEmailText(
  dispatchOrderNumber: number,
  summary: DispatchOrderEmailSummary,
  branding: EmailBranding,
  revised = false,
): string {
  const lines = summary.items
    .map((item, index) => {
      const substituted = item.dispatchAsDescription
        ? ` [dispatch as: ${item.dispatchAsDescription}]`
        : "";
      return `${String(index + 1)}. ${item.product}${substituted} | Lot: ${item.lot} | Qty: ${String(item.quantity)} | ${formatKg(item.totalWeightKg)}`;
    })
    .join("\n");

  return [
    `DISPATCH ORDER #${String(dispatchOrderNumber)} — ${revised ? "UPDATED, READY TO PICK" : "READY TO PICK"}`,
    "",
    `Client: ${summary.clientName}`,
    `Issue date: ${summary.issueDate}`,
    `Pick-up address: ${summary.pickUpAddress || "N/A"}`,
    `City: ${summary.cityInfo}`,
    `Salesperson: ${summary.vendorName}`,
    ...(summary.purchaseOrderRef
      ? [`PO reference: ${summary.purchaseOrderRef}`]
      : []),
    "",
    "ITEMS",
    lines,
    "",
    `Total: ${String(summary.totalQuantity)} units | ${formatKg(summary.totalWeightKg)}`,
    "",
    "WHAT TO DO",
    "1. Prepare the order exactly as listed above.",
    "2. Print the attached document and have it signed on delivery.",
    "3. Upload the signed document to the system. It is the proof of delivery.",
    "",
    signOffText(branding),
  ].join("\n");
}

/**
 * Warehouse email: the pick list in the body and the client document attached (to be
 * signed on delivery). Internal copies go with the client copy instead, so staff get
 * one copy per order: pass `skipInternalCopy` here.
 */
export async function sendDispatchOrderEmailBatch(
  emails: string[],
  dispatchOrderNumber: number,
  pdfBuffer: Buffer,
  summary: DispatchOrderEmailSummary,
  branding: EmailBranding,
  options?: DispatchOrderEmailOptions,
): Promise<BatchEmailResult> {
  const revised = options?.revised ?? false;
  return sendBrandedBatch({
    attachments: [
      pdfAttachment(
        pdfBuffer,
        `dispatch-order-${String(dispatchOrderNumber)}.pdf`,
      ),
    ],
    branding,
    emails,
    html: buildDispatchOrderEmailHtml(
      dispatchOrderNumber,
      summary,
      branding,
      revised,
    ),
    label: "Dispatch order warehouse",
    options,
    subject: revised
      ? `Dispatch Order #${String(dispatchOrderNumber)} — Updated, ready to pick`
      : `New Dispatch Order Issued - #${String(dispatchOrderNumber)}`,
    text: buildDispatchOrderEmailText(
      dispatchOrderNumber,
      summary,
      branding,
      revised,
    ),
  });
}

/** Client copy of the issued (or re-issued) dispatch order, sent at emit / re-emit. */
export async function sendDispatchOrderIssuedClientEmailBatch(
  emails: string[],
  dispatchOrderNumber: number,
  clientName: string,
  pdfBuffer: Buffer,
  branding: EmailBranding,
  options?: DispatchOrderEmailOptions,
): Promise<BatchEmailResult> {
  const revised = options?.revised ?? false;
  const nro = String(dispatchOrderNumber);
  const status = revised
    ? "has been updated and is being prepared"
    : "has been issued and is being prepared";
  return sendBrandedBatch({
    attachments: [pdfAttachment(pdfBuffer, `dispatch-order-${nro}.pdf`)],
    branding,
    emails,
    html: brandedLayout(
      branding,
      `<h2 style="color: #333;">Dispatch Order #${nro}</h2>
      <p>Dear ${escapeHtml(clientName)},</p>
      <p>Your dispatch order #${nro} ${status}.</p>
      <p>Please find ${revised ? "the updated" : "a"} copy of the dispatch order document attached.</p>
      <p>If you have any questions, please don't hesitate to contact us.</p>`,
    ),
    label: "Dispatch order client",
    options,
    subject: `Dispatch Order #${nro} — ${revised ? "Updated" : "Issued"}`,
    text: `Dear ${clientName},\n\nYour dispatch order #${nro} ${status}.\n\nPlease find ${revised ? "the updated" : "a"} copy of the dispatch order document attached.\n\nIf you have any questions, please don't hesitate to contact us.\n\n${signOffText(branding)}`,
  });
}

// ===============================================
// PURCHASE ORDERS
// ===============================================

/** Issued purchase order PDF to the supplier address(es). */
export async function sendPurchaseOrderEmailBatch(
  emails: string[],
  purchaseOrderNumber: number,
  pdfBuffer: Buffer,
  branding: EmailBranding,
  options?: SendDocumentEmailOptions,
): Promise<BatchEmailResult> {
  const org = branding.name.trim();
  const orgLine = org ? ` from ${org}` : "";
  return sendBrandedBatch({
    attachments: [
      pdfAttachment(pdfBuffer, `purchase-order-${purchaseOrderNumber}.pdf`),
    ],
    branding,
    emails,
    html: brandedLayout(
      branding,
      `<h2 style="color: #333;">New Purchase Order #${purchaseOrderNumber}</h2>
      <p>Hello,</p>
      <p>A new purchase order${escapeHtml(orgLine)} has been issued. The details are attached as a PDF.</p>`,
    ),
    label: "Purchase order",
    options,
    subject: `New Purchase Order Issued - #${purchaseOrderNumber}`,
    text: `New Purchase Order #${purchaseOrderNumber}\n\nA new purchase order${orgLine} has been issued. The details are attached as a PDF.\n\n${signOffText(branding)}`,
  });
}

// ===============================================
// INTERNAL NOTIFICATIONS
// ===============================================

/**
 * Tells the organization's admins that invoice delivery failed permanently.
 * Never throws: a notification failure must not break the worker.
 */
export async function sendAdminInvoiceFailureNotification(
  adminEmails: string[],
  invoiceNumber: number,
  clienteNombre: string,
  failedEmails: { email: string; error: string }[],
  branding: EmailBranding,
): Promise<void> {
  if (adminEmails.length === 0) {
    console.warn(
      `[invoice-email] No admins to notify about failed delivery of invoice #${invoiceNumber}.`,
    );
    return;
  }

  const timestamp = new Date().toLocaleString("en-US", {
    timeZone: BUSINESS_TZ,
  });
  const rows = failedEmails
    .map(
      (f) => `
    <tr>
      <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(f.email)}</td>
      <td style="padding: 8px; border-bottom: 1px solid #ddd;">${escapeHtml(f.error)}</td>
    </tr>`,
    )
    .join("");

  try {
    const result = await sendBrandedBatch({
      attachments: [],
      // Internal message: no hidden copies.
      branding,
      emails: adminEmails,
      html: brandedLayout(
        branding,
        `<h2 style="color: #d32f2f;">Invoice Email Delivery Failed</h2>
        <p>The system was unable to deliver invoice emails to the following recipients:</p>
        <div style="margin: 20px 0;">
          <p><strong>Invoice Number:</strong> #${invoiceNumber}</p>
          <p><strong>Client Name:</strong> ${escapeHtml(clienteNombre)}</p>
          <p><strong>Timestamp:</strong> ${timestamp}</p>
        </div>
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <thead>
            <tr style="background-color: #f5f5f5;">
              <th style="padding: 12px; text-align: left; border-bottom: 2px solid #ddd;">Email Address</th>
              <th style="padding: 12px; text-align: left; border-bottom: 2px solid #ddd;">Error</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="color: #666; font-size: 14px;"><strong>Action Required:</strong> Please verify the email addresses for this client and update them if necessary.</p>`,
      ),
      label: "Admin invoice failure",
      options: { skipInternalCopy: true },
      subject: `Invoice Email Delivery Failed - Invoice #${invoiceNumber}`,
      text: `Invoice Email Delivery Failed\n\nInvoice Number: #${invoiceNumber}\nClient Name: ${clienteNombre}\nTimestamp: ${timestamp}\n\nFailed Email Addresses:\n${failedEmails.map((f) => `  - ${f.email}: ${f.error}`).join("\n")}\n\nAction Required: Please verify the email addresses for this client and update them if necessary.\n\n${signOffText(branding)}`,
    });
    const failed = [...result.permanentFailures, ...result.transientFailures];
    if (failed.length > 0) {
      console.error(
        `Failed to send admin notification for invoice #${invoiceNumber}:`,
        failed,
      );
    }
  } catch (error: any) {
    console.error(
      `Failed to send admin notification for invoice #${invoiceNumber}:`,
      error,
    );
  }
}

export async function sendClienteRegistroInviteEmail(params: {
  inviteUrl: string;
  organizationName: string;
  to: string;
}): Promise<boolean> {
  const client = getResendClient();
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!client || !fromEmail) {
    return false;
  }
  const { inviteUrl, organizationName, to } = params;
  try {
    await client.emails.send({
      from: fromEmail,
      to,
      subject: `Complete your registration — ${organizationName}`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0e5829;">${organizationName}</h2>
        <p>You have been invited to complete your customer registration.</p>
        <p><a href="${inviteUrl}" style="display:inline-block;padding:12px 20px;background:#2c854d;color:#fff;text-decoration:none;border-radius:6px;">Complete registration</a></p>
        <p style="font-size:12px;color:#666;">If the button does not work, copy this link:<br/>${inviteUrl}</p>
      </div>`,
      text: `${organizationName} — Complete your customer registration:\n${inviteUrl}`,
    });
    return true;
  } catch (e) {
    console.error("sendClienteRegistroInviteEmail", e);
    return false;
  }
}
export async function sendVendorRegistroInviteEmail(params: {
  inviteUrl: string;
  organizationName: string;
  to: string;
}): Promise<boolean> {
  const client = getResendClient();
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!client || !fromEmail) {
    return false;
  }
  const { inviteUrl, organizationName, to } = params;
  try {
    await client.emails.send({
      from: fromEmail,
      to,
      subject: `Complete your registration — ${organizationName}`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0e5829;">${organizationName}</h2>
        <p>You have been invited to complete your vendor registration.</p>
        <p><a href="${inviteUrl}" style="display:inline-block;padding:12px 20px;background:#2c854d;color:#fff;text-decoration:none;border-radius:6px;">Complete registration</a></p>
        <p style="font-size:12px;color:#666;">If the button does not work, copy this link:<br/>${inviteUrl}</p>
      </div>`,
      text: `${organizationName} — Complete your vendor registration:\n${inviteUrl}`,
    });
    return true;
  } catch (e) {
    console.error("sendVendorRegistroInviteEmail", e);
    return false;
  }
}
export async function sendSupplierRegistroInviteEmail(params: {
  inviteUrl: string;
  organizationName: string;
  to: string;
}): Promise<boolean> {
  const client = getResendClient();
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!client || !fromEmail) {
    return false;
  }
  const { inviteUrl, organizationName, to } = params;
  try {
    await client.emails.send({
      from: fromEmail,
      to,
      subject: `Complete your registration — ${organizationName}`,
      html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0e5829;">${organizationName}</h2>
        <p>You have been invited to complete your supplier registration.</p>
        <p><a href="${inviteUrl}" style="display:inline-block;padding:12px 20px;background:#2c854d;color:#fff;text-decoration:none;border-radius:6px;">Complete registration</a></p>
        <p style="font-size:12px;color:#666;">If the button does not work, copy this link:<br/>${inviteUrl}</p>
      </div>`,
      text: `${organizationName} — Complete your supplier registration:\n${inviteUrl}`,
    });
    return true;
  } catch (e) {
    console.error("sendSupplierRegistroInviteEmail", e);
    return false;
  }
}
