"use client";

import { Lock } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { usePeriod } from "@/lib/context/period-context";

/**
 * Explains why inventory actions are unavailable: inventory only changes in
 * the current, open period. Renders nothing when the active period is
 * writable. The server enforces the same rule.
 */
export function InventoryReadOnlyBanner() {
  const { inventoryWritable, inventoryReadOnlyReason, label } = usePeriod();
  if (inventoryWritable) return null;

  return (
    <Alert>
      <Lock className="size-4" aria-hidden />
      <AlertTitle>{label} is read-only for inventory</AlertTitle>
      <AlertDescription>
        {inventoryReadOnlyReason ??
          "Inventory can only change in the current, open period."}
      </AlertDescription>
    </Alert>
  );
}
