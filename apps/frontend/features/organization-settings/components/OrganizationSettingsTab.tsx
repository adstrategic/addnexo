"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useOrganizationSettings } from "../hooks/useOrganizationSettings";
import { InternalCopiesCard } from "./InternalCopiesCard";
import { OrganizationLogoCard } from "./OrganizationLogoCard";
import { TimezoneCard } from "./TimezoneCard";

/** Branding, time zone and email settings of the active organization (admins only). */
export function OrganizationSettingsTab() {
  const { data, isLoading, isError, error } = useOrganizationSettings();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <p className="text-sm text-destructive">
        {error instanceof Error
          ? error.message
          : "Could not load the organization settings."}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <OrganizationLogoCard settings={data} />
      <TimezoneCard settings={data} />
      <InternalCopiesCard settings={data} />
    </div>
  );
}
