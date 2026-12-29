"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { todayInTimeZone } from "@/lib/date";
import { formatearFecha } from "@/lib/utils";
import { useUpdateTimezone } from "../hooks/useOrganizationSettings";
import type { OrganizationSettings } from "../services/organization-settings.api";
import { TimezoneSelect } from "./TimezoneSelect";

export function TimezoneCard({ settings }: { settings: OrganizationSettings }) {
  const [timezone, setTimezone] = useState(settings.timezone);
  const update = useUpdateTimezone();

  // Follow the saved value after saving, a refetch or switching organization.
  useEffect(() => {
    setTimezone(settings.timezone);
  }, [settings.timezone]);

  const pending =
    timezone !== settings.timezone || !settings.timezoneConfirmed;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time zone</CardTitle>
        <CardDescription>
          Decides what day it is for your business: the date of new documents,
          when an invoice is due and when a month ends. It is the same for every
          user and warehouse. Changing it does not modify documents already
          saved.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <TimezoneSelect
          value={timezone}
          onChange={setTimezone}
          disabled={update.isPending}
          className="max-w-md"
        />
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            Today there: {formatearFecha(todayInTimeZone(timezone))}
          </p>
          <Button
            type="button"
            disabled={!pending || update.isPending}
            onClick={() => update.mutate(timezone)}
          >
            {update.isPending && (
              <Loader2 className="mr-2 size-4 animate-spin" />
            )}
            {timezone === settings.timezone && !settings.timezoneConfirmed
              ? "Confirm time zone"
              : "Save time zone"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
