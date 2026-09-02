"use client";

import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePeriod } from "@/lib/context/period-context";

export function PayableInvoiceActions() {
  const { closed } = usePeriod();

  if (closed) {
    return (
      <Button
        className="w-full cursor-pointer sm:w-auto"
        disabled
        title="This period is closed"
      >
        <Plus className="mr-2 size-4" aria-hidden />
        <span className="sm:inline">Register invoice</span>
      </Button>
    );
  }

  return (
    <Button asChild className="w-full cursor-pointer sm:w-auto">
      <Link href="/payable-invoices/register">
        <Plus className="mr-2 size-4" aria-hidden />
        <span className="sm:inline">Register invoice</span>
      </Link>
    </Button>
  );
}
