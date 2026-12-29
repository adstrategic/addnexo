import { GetObjectCommand } from "@aws-sdk/client-s3";
import { prisma, type Prisma } from "@repo/db";

import { S3_BUCKET_NAME, s3Client } from "../config/aws.config.js";
import { DEFAULT_TIMEZONE } from "./business-dates.js";
import {
  bufferToDataUrl,
  computeInitials,
  initialsSvgDataUrl,
} from "./org-branding.utils.js";

export interface OrgLogo {
  buffer: Buffer;
  dataUrl: string;
  mimeType: string;
}

export interface OrgBranding {
  initials: string;
  /** Addresses that get a hidden copy of document emails (already normalized). */
  internalCopyEmails: string[];
  /** Null when the organization has not uploaded a logo. */
  logo: null | OrgLogo;
  /** For PDFs: the logo, or an initials tile when there is none. */
  logoOrInitialsDataUrl: string;
  name: string;
  /** Timezone of the dates printed on documents and emails. */
  timezone: string;
}

/**
 * Logo bytes cached per organization. The key includes OSLogoUpdatedAt, so a new
 * upload is picked up on the next read in every process (API and worker) without
 * any cross-process invalidation.
 */
const logoCache = new Map<string, { key: string; logo: OrgLogo }>();

async function readS3Object(key: string): Promise<Buffer> {
  const response = await s3Client.send(
    new GetObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key }),
  );
  if (!response.Body) {
    throw new Error(`S3 GetObject returned empty body for key: ${key}`);
  }
  return Buffer.from(await response.Body.transformToByteArray());
}

/** Settings row of an organization, created with defaults on first use. */
export async function getOrCreateOrganizationSettings(
  organizationId: string,
  tx: Prisma.TransactionClient = prisma,
  usuario = "system",
) {
  const existing = await tx.organizationSettings.findUnique({
    where: { OSOrganizationId: organizationId },
  });
  if (existing) return existing;
  return tx.organizationSettings.upsert({
    where: { OSOrganizationId: organizationId },
    create: { OSOrganizationId: organizationId, usuario },
    update: {},
  });
}

async function loadLogo(
  organizationId: string,
  settings: {
    OSLogoFileKey: null | string;
    OSLogoMimeType: null | string;
    OSLogoUpdatedAt: Date | null;
  },
): Promise<null | OrgLogo> {
  if (!settings.OSLogoFileKey || !settings.OSLogoMimeType) return null;
  const cacheKey = `${settings.OSLogoFileKey}|${settings.OSLogoUpdatedAt?.getTime() ?? 0}`;
  const cached = logoCache.get(organizationId);
  if (cached?.key === cacheKey) return cached.logo;

  try {
    const buffer = await readS3Object(settings.OSLogoFileKey);
    const logo: OrgLogo = {
      buffer,
      dataUrl: bufferToDataUrl(buffer, settings.OSLogoMimeType),
      mimeType: settings.OSLogoMimeType,
    };
    logoCache.set(organizationId, { key: cacheKey, logo });
    return logo;
  } catch (err) {
    // A missing/unreadable logo must never block a PDF or an email: fall back to initials.
    console.error(
      `[org-branding] Could not load logo for organization ${organizationId}:`,
      err,
    );
    return null;
  }
}

/**
 * Everything a PDF or email needs to brand a document for one organization.
 * Read-only: does not create the settings row.
 */
export async function getOrgBranding(
  organizationId: string,
): Promise<OrgBranding> {
  const [organization, settings] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
    prisma.organizationSettings.findUnique({
      where: { OSOrganizationId: organizationId },
      select: {
        OSInternalCopyEmails: true,
        OSLogoFileKey: true,
        OSLogoMimeType: true,
        OSLogoUpdatedAt: true,
        OSTimezone: true,
      },
    }),
  ]);

  const name = organization?.name.trim() ?? "";
  const initials = computeInitials(name);
  const logo = settings ? await loadLogo(organizationId, settings) : null;

  return {
    initials,
    internalCopyEmails: settings?.OSInternalCopyEmails ?? [],
    logo,
    logoOrInitialsDataUrl: logo?.dataUrl ?? initialsSvgDataUrl(initials),
    name,
    timezone: settings?.OSTimezone ?? DEFAULT_TIMEZONE,
  };
}

/** Emails of the organization's members with the given role (e.g. "admin"). */
export async function getOrganizationMemberEmails(
  organizationId: string,
  role: "admin" | "warehouse_manager",
): Promise<string[]> {
  const members = await prisma.member.findMany({
    where: { organizationId, role },
    select: { user: { select: { email: true } } },
  });
  return [
    ...new Set(
      members
        .map((m) => m.user.email.trim())
        .filter((email): email is string => Boolean(email)),
    ),
  ];
}
