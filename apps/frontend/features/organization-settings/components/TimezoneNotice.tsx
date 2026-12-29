"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRole } from "@/hooks/useRole";
import { usePeriod } from "@/lib/context/period-context";
import { useUpdateTimezone } from "../hooks/useOrganizationSettings";
import { TimezoneSelect } from "./TimezoneSelect";

/**
 * Asks the admins of organizations created before timezones existed to confirm
 * theirs. Until then those organizations keep running on the default one.
 */
export function TimezoneNotice() {
  const { timezone, timezoneConfirmed } = usePeriod();
  const { role } = useRole();
  const update = useUpdateTimezone();
  const [choice, setChoice] = useState<string | null>(null);

  if (timezoneConfirmed || role !== "admin") return null;

  const value = choice ?? timezone;
  return (
    <section
      aria-label="Confirm your time zone"
      className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950"
    >
      <Clock aria-hidden className="size-4 shrink-0" />
      <p className="min-w-60 flex-1">
        Confirm your business time zone. It decides the date of new documents
        and when each month ends.
      </p>
      <TimezoneSelect
        value={value}
        onChange={setChoice}
        disabled={update.isPending}
        className="w-80 max-w-full bg-background"
      />
      <Button
        type="button"
        size="sm"
        disabled={update.isPending}
        onClick={() => update.mutate(value)}
      >
        Confirm
      </Button>
    </section>
  );
}
