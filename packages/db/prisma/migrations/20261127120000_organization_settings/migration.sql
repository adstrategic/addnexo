-- Per-organization branding (logo) and internal email copies (BCC).
CREATE TABLE "business"."organization_settings" (
    "OSId" SERIAL NOT NULL,
    "OSOrganizationId" TEXT NOT NULL,
    "OSLogoFileKey" VARCHAR(500),
    "OSLogoMimeType" VARCHAR(50),
    "OSLogoUpdatedAt" TIMESTAMP(3),
    "OSInternalCopyEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "creadoOModificado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" VARCHAR(50) NOT NULL,

    CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("OSId")
);

CREATE UNIQUE INDEX "organization_settings_OSOrganizationId_key" ON "business"."organization_settings"("OSOrganizationId");

ALTER TABLE "business"."organization_settings" ADD CONSTRAINT "organization_settings_OSOrganizationId_fkey" FOREIGN KEY ("OSOrganizationId") REFERENCES "auth"."organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
