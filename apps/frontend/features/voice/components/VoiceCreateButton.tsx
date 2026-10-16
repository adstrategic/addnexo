"use client";

import { useState } from "react";
import { Mic } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useRole } from "@/hooks/useRole";
import { VOICE_FEATURES } from "../voice-features";
import { VoiceCreateDialog } from "./VoiceCreateDialog";

/**
 * Global mic in the app header. Hidden for roles that cannot create any of
 * the voice-enabled records. The backend enforces
 * the same rule; this only avoids showing a button that would fail.
 */
export function VoiceCreateButton() {
  const [open, setOpen] = useState(false);
  const { can, isLoading } = useRole();

  const canUseAny = VOICE_FEATURES.some(
    (f) => f.enabled && can(f.permission),
  );
  if (isLoading || !canUseAny) return null;

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Create by voice"
        title="Create by voice"
        onClick={() => setOpen(true)}
      >
        <Mic className="size-5" />
      </Button>
      <VoiceCreateDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
