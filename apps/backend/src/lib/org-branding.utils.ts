/**
 * Pure branding helpers (no DB / S3 imports) so they can be unit tested.
 * The loader that reads an organization's settings lives in org-branding.ts.
 */

/** Max addresses an organization can set as internal (BCC) copies. */
export const MAX_INTERNAL_COPY_EMAILS = 5;

/**
 * Logo upload rules. 2 MB is ~2.7 MB once base64-encoded into each PDF request:
 * the pdf-service JSON body limit (apps/pdf-service/src/server.ts) must stay above it.
 */
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MAX_LABEL = "2 MB";
export const LOGO_ALLOWED_MIME_TYPES = ["image/png", "image/jpeg"] as const;
export type LogoMimeType = (typeof LOGO_ALLOWED_MIME_TYPES)[number];

/**
 * Up to two letters from the business name: first letter of the first two words
 * ("Acme Foods LLC" -> "AF"), or the first two letters of a single word ("Acme" -> "AC").
 */
export function computeInitials(name: null | string | undefined): string {
  const [first = "", second = ""] = (name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!first) return "?";
  if (!second) return first.slice(0, 2).toUpperCase();
  return (first.charAt(0) + second.charAt(0)).toUpperCase();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Initials tile as an SVG data URL, used by the PDFs when the organization has no
 * logo (Chromium renders SVG). Same 3:1 proportion as the recommended logo.
 */
export function initialsSvgDataUrl(initials: string): string {
  const text = escapeXml(initials);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60" viewBox="0 0 180 60"><rect x="0" y="0" width="60" height="60" rx="10" fill="#1f2937"/><text x="30" y="31" text-anchor="middle" dominant-baseline="central" font-family="Helvetica, Arial, sans-serif" font-size="24" font-weight="700" fill="#ffffff">${text}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function bufferToDataUrl(buffer: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

/** Trims, drops empties and removes case-insensitive duplicates (keeps first spelling). */
export function normalizeEmailList(emails: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of emails) {
    const email = raw.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}
