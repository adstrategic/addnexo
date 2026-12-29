import { z } from "zod";
import { apiClient } from "@/lib/api/client";
import { handleApiError } from "@/lib/errors/handler";

const BASE_URL = "/organization-settings";

/** Must match the backend limits (apps/backend/src/lib/org-branding.utils.ts). */
export const MAX_INTERNAL_COPY_EMAILS = 5;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MAX_LABEL = "2 MB";
export const LOGO_ALLOWED_TYPES = ["image/png", "image/jpeg"] as const;

export const organizationSettingsSchema = z.object({
  initials: z.string(),
  internalCopyEmails: z.array(z.string()),
  logoUpdatedAt: z.string().nullable(),
  logoUrl: z.string().nullable(),
  organizationName: z.string(),
  timezone: z.string(),
  timezoneConfirmed: z.boolean(),
});
export type OrganizationSettings = z.infer<typeof organizationSettingsSchema>;

export const organizationSettingsKeys = {
  all: ["organization-settings"] as const,
};

export const organizationSettingsApi = {
  async get(): Promise<OrganizationSettings> {
    try {
      const { data } = await apiClient.get(BASE_URL);
      return organizationSettingsSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  async updateInternalCopyEmails(
    internalCopyEmails: string[],
  ): Promise<OrganizationSettings> {
    try {
      const { data } = await apiClient.patch(BASE_URL, { internalCopyEmails });
      return organizationSettingsSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  async updateTimezone(timezone: string): Promise<OrganizationSettings> {
    try {
      const { data } = await apiClient.patch(BASE_URL, { timezone });
      return organizationSettingsSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  async uploadLogo(file: File): Promise<OrganizationSettings> {
    try {
      const formData = new FormData();
      formData.append("logo", file);
      const { data } = await apiClient.put(`${BASE_URL}/logo`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return organizationSettingsSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },

  async deleteLogo(): Promise<OrganizationSettings> {
    try {
      const { data } = await apiClient.delete(`${BASE_URL}/logo`);
      return organizationSettingsSchema.parse(data);
    } catch (error) {
      handleApiError(error);
    }
  },
};
