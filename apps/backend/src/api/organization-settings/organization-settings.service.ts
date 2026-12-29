import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "@repo/db";

import type { UpdateOrganizationSettingsBody } from "./organization-settings.validator.js";

import { S3_BUCKET_NAME, s3Client } from "../../config/aws.config.js";
import { EntityValidationError } from "../../errors/EntityErrors.js";
import { DEFAULT_TIMEZONE } from "../../lib/business-dates.js";
import { getOrCreateOrganizationSettings } from "../../lib/org-branding.js";
import {
  computeInitials,
  LOGO_ALLOWED_MIME_TYPES,
  LOGO_MAX_BYTES,
  LOGO_MAX_LABEL,
} from "../../lib/org-branding.utils.js";
import { deleteS3ObjectsBestEffort } from "../documents/documents.service.js";

/** Signed preview URLs are short-lived; the settings page refetches on focus. */
const LOGO_URL_TTL_SECONDS = 15 * 60;

export interface OrganizationSettingsDto {
  initials: string;
  internalCopyEmails: string[];
  logoUpdatedAt: null | string;
  logoUrl: null | string;
  organizationName: string;
  timezone: string;
  /** False while the organization still runs on the default timezone. */
  timezoneConfirmed: boolean;
}

async function toDto(organizationId: string): Promise<OrganizationSettingsDto> {
  const [organization, settings] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
    prisma.organizationSettings.findUnique({
      where: { OSOrganizationId: organizationId },
    }),
  ]);

  const logoUrl = settings?.OSLogoFileKey
    ? await getSignedUrl(
        s3Client,
        new GetObjectCommand({
          Bucket: S3_BUCKET_NAME,
          Key: settings.OSLogoFileKey,
        }),
        { expiresIn: LOGO_URL_TTL_SECONDS },
      )
    : null;

  const organizationName = organization?.name ?? "";
  return {
    initials: computeInitials(organizationName),
    internalCopyEmails: settings?.OSInternalCopyEmails ?? [],
    logoUpdatedAt: settings?.OSLogoUpdatedAt?.toISOString() ?? null,
    logoUrl,
    organizationName,
    timezone: settings?.OSTimezone ?? DEFAULT_TIMEZONE,
    timezoneConfirmed: Boolean(settings?.OSTimezone),
  };
}

export const getOrganizationSettings = (organizationId: string) =>
  toDto(organizationId);

export async function updateOrganizationSettings(
  organizationId: string,
  data: UpdateOrganizationSettingsBody,
  usuario: string,
): Promise<OrganizationSettingsDto> {
  await getOrCreateOrganizationSettings(organizationId, prisma, usuario);
  await prisma.organizationSettings.update({
    where: { OSOrganizationId: organizationId },
    data: {
      OSInternalCopyEmails: data.internalCopyEmails,
      OSTimezone: data.timezone,
      usuario,
    },
  });
  return toDto(organizationId);
}

function logoExtension(mimeType: string): string {
  return mimeType === "image/png" ? "png" : "jpg";
}

/**
 * Stores a new logo in S3 and points the settings at it. The previous object is
 * deleted only after the row is updated, so a failure never leaves the
 * organization without a readable logo.
 */
export async function uploadOrganizationLogo(
  organizationId: string,
  file: Express.Multer.File | undefined,
  usuario: string,
): Promise<OrganizationSettingsDto> {
  if (!file) {
    throw new EntityValidationError("Select a logo image to upload.");
  }
  if (!(LOGO_ALLOWED_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
    throw new EntityValidationError("Only PNG and JPEG logos are allowed.");
  }
  if (file.size > LOGO_MAX_BYTES) {
    throw new EntityValidationError(
      `The logo is too large. The maximum size is ${LOGO_MAX_LABEL}.`,
    );
  }

  const settings = await getOrCreateOrganizationSettings(
    organizationId,
    prisma,
    usuario,
  );
  const key = `${organizationId}/branding/logo-${Date.now()}.${logoExtension(file.mimetype)}`;

  await s3Client.send(
    new PutObjectCommand({
      Body: file.buffer,
      Bucket: S3_BUCKET_NAME,
      ContentType: file.mimetype,
      Key: key,
      Metadata: { organizationId, uploadedBy: usuario },
    }),
  );

  try {
    await prisma.organizationSettings.update({
      where: { OSOrganizationId: organizationId },
      data: {
        OSLogoFileKey: key,
        OSLogoMimeType: file.mimetype,
        OSLogoUpdatedAt: new Date(),
        usuario,
      },
    });
  } catch (err) {
    await deleteS3ObjectsBestEffort([key]);
    throw err;
  }

  if (settings.OSLogoFileKey && settings.OSLogoFileKey !== key) {
    await deleteS3ObjectsBestEffort([settings.OSLogoFileKey]);
  }
  return toDto(organizationId);
}

/** Removes the logo; documents and emails fall back to the business initials. */
export async function deleteOrganizationLogo(
  organizationId: string,
  usuario: string,
): Promise<OrganizationSettingsDto> {
  const settings = await prisma.organizationSettings.findUnique({
    where: { OSOrganizationId: organizationId },
  });
  if (settings?.OSLogoFileKey) {
    await prisma.organizationSettings.update({
      where: { OSOrganizationId: organizationId },
      data: {
        OSLogoFileKey: null,
        OSLogoMimeType: null,
        OSLogoUpdatedAt: new Date(),
        usuario,
      },
    });
    await deleteS3ObjectsBestEffort([settings.OSLogoFileKey]);
  }
  return toDto(organizationId);
}
