"use client";

import { Button } from "@/components/ui/button";
import { usePeriod } from "@/lib/context/period-context";
import { Plus } from "lucide-react";
import Link from "next/link";

export function DispatchOrderActions() {
  // New orders only in the current, open period (read-only otherwise).
  const { inventoryWritable, inventoryReadOnlyReason } = usePeriod();

  if (!inventoryWritable) {
    return (
      <Button
        className="w-full sm:w-auto"
        disabled
        title={inventoryReadOnlyReason ?? undefined}
      >
        <Plus className="mr-2 size-4" aria-hidden />
        <span className="sm:inline">New Dispatch Order</span>
      </Button>
    );
  }

  return (
    <Button asChild className="w-full cursor-pointer sm:w-auto">
      <Link href="/dispatch-orders/create">
        <Plus className="mr-2 size-4" aria-hidden />
        <span className="sm:inline">New Dispatch Order</span>
      </Link>
    </Button>
  );
}
