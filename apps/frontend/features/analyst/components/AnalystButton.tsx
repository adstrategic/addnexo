"use client";

import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useRole } from "@/hooks/useRole";
import { AnalystPanel } from "./AnalystPanel";

/**
 * Global analyst entry point in the app header. Admin-only (matches the
 * /api/v1/analyst/token gate).
 */
export function AnalystButton() {
  const [open, setOpen] = useState(false);
  const { role, isLoading } = useRole();

  if (isLoading || role !== "admin") return null;

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Open business analyst"
        title="Business analyst"
        onClick={() => setOpen(true)}
      >
        <MessageCircleQuestion className="size-5" />
      </Button>
      <AnalystPanel open={open} onOpenChange={setOpen} />
    </>
  );
}
