"use client";

import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ClienteSelector,
  ProveedorSelector,
} from "@/components/shared/selectors";
import { useRole } from "@/hooks/useRole";
import { usePeriod } from "@/lib/context/period-context";
import { useCreateDispatchOrderFromVoice } from "../hooks/useCreateDispatchOrderFromVoice";
import { useCreatePurchaseOrderFromVoice } from "../hooks/useCreatePurchaseOrderFromVoice";
import {
  VOICE_FEATURES,
  type VoiceFeature,
  type VoiceFeatureKey,
} from "../voice-features";
import { VoiceAudioRecorder } from "./VoiceAudioRecorder";

type VoiceCreateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type PartyForm = { partyId: number };

/**
 * Global create-by-voice modal: pick what to create, pick the supplier or
 * client it belongs to, then record. Radix unmounts the content when closed,
 * so every selection starts fresh on the next open.
 */
export function VoiceCreateDialog({
  open,
  onOpenChange,
}: VoiceCreateDialogProps) {
  const [isBusy, setIsBusy] = useState(false);

  const handleOpenChange = (next: boolean) => {
    // Don't let a stray Escape abandon a request that is creating a record.
    if (!next && isBusy) return;
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <VoiceCreateDialogBody
          onBusyChange={setIsBusy}
          onClose={() => {
            setIsBusy(false);
            onOpenChange(false);
          }}
          open={open}
        />
      </DialogContent>
    </Dialog>
  );
}

function VoiceCreateDialogBody({
  onBusyChange,
  onClose,
  open,
}: {
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  open: boolean;
}) {
  const [featureKey, setFeatureKey] = useState<VoiceFeatureKey | "">("");
  const feature: VoiceFeature | undefined = VOICE_FEATURES.find(
    (f) => f.key === featureKey,
  );

  const form = useForm<PartyForm>({ defaultValues: { partyId: 0 } });
  const partyId = form.watch("partyId");

  const { can } = useRole();
  const { inventoryWritable, inventoryReadOnlyReason } = usePeriod();
  const isBlockedByPeriod = (f: VoiceFeature) =>
    Boolean(f.movesInventory) && !inventoryWritable;
  const isAvailable = (f: VoiceFeature) =>
    f.enabled && can(f.permission) && !isBlockedByPeriod(f);
  const blockedByPeriod = VOICE_FEATURES.some(
    (f) => f.enabled && can(f.permission) && isBlockedByPeriod(f),
  );

  const purchaseOrderMutation = useCreatePurchaseOrderFromVoice({
    onCreated: onClose,
  });
  const dispatchOrderMutation = useCreateDispatchOrderFromVoice({
    onCreated: onClose,
  });
  const isSubmitting =
    purchaseOrderMutation.isPending || dispatchOrderMutation.isPending;

  const [isRecording, setIsRecording] = useState(false);
  const handleRecordingChange = useCallback(
    (recording: boolean) => {
      setIsRecording(recording);
      onBusyChange(recording);
    },
    [onBusyChange],
  );

  const busy = isSubmitting || isRecording;
  const canRecord =
    feature !== undefined && isAvailable(feature) && partyId > 0 && !isSubmitting;

  const handleSubmitAudio = useCallback(
    ({ audio, mimeType }: { audio: Blob; mimeType: string }) => {
      const selectedPartyId = form.getValues("partyId");
      if (!selectedPartyId) return;
      const settled = { onSettled: () => onBusyChange(false) };
      if (featureKey === "purchase-order") {
        onBusyChange(true);
        purchaseOrderMutation.mutate(
          { audio, mimeType, proveedorId: selectedPartyId },
          settled,
        );
      } else if (featureKey === "dispatch-order") {
        onBusyChange(true);
        dispatchOrderMutation.mutate(
          { audio, mimeType, clienteId: selectedPartyId },
          settled,
        );
      }
    },
    [
      dispatchOrderMutation,
      featureKey,
      form,
      onBusyChange,
      purchaseOrderMutation,
    ],
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Create by voice</DialogTitle>
        <DialogDescription>
          Choose what to create and who it is for, then record. You can review
          and edit the draft afterwards.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <Field>
          <FieldLabel>Create *</FieldLabel>
          <Select
            value={featureKey}
            onValueChange={(value) => {
              setFeatureKey(value as VoiceFeatureKey);
              form.reset({ partyId: 0 });
            }}
            disabled={busy}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select what to create..." />
            </SelectTrigger>
            <SelectContent>
              {VOICE_FEATURES.map((f) => (
                <SelectItem
                  key={f.key}
                  value={f.key}
                  disabled={!isAvailable(f)}
                >
                  {f.label}
                  {!f.enabled ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      Coming soon
                    </span>
                  ) : !can(f.permission) ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      No permission
                    </span>
                  ) : (
                    isBlockedByPeriod(f) && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        Read-only period
                      </span>
                    )
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {blockedByPeriod && inventoryReadOnlyReason && (
            <p className="text-xs text-muted-foreground">
              {inventoryReadOnlyReason}
            </p>
          )}
        </Field>

        {feature?.party === "supplier" && (
          <fieldset disabled={busy} className="contents">
            <Controller
              // Remount per feature so the selector's own search state resets.
              key={feature.key}
              control={form.control}
              name="partyId"
              render={({ field, fieldState }) => (
                <ProveedorSelector
                  field={{
                    value: field.value || undefined,
                    onChange: field.onChange,
                  }}
                  fieldState={fieldState}
                  initialSupplier={null}
                />
              )}
            />
          </fieldset>
        )}
        {feature?.party === "client" && (
          <fieldset disabled={busy} className="contents">
            <Controller
              // Remount per feature so the selector's own search state resets.
              key={feature.key}
              control={form.control}
              name="partyId"
              render={({ field, fieldState }) => (
                <ClienteSelector
                  field={{
                    value: field.value || undefined,
                    onChange: field.onChange,
                  }}
                  fieldState={fieldState}
                  initialClient={null}
                />
              )}
            />
          </fieldset>
        )}
      </div>

      {feature && isAvailable(feature) && (
        <>
          <VoiceAudioRecorder
            open={open}
            canRecord={canRecord}
            isSubmitting={isSubmitting}
            creatingLabel={feature.creatingLabel}
            stopLabel={`Stop & create ${feature.label.toLowerCase()}`}
            onRecordingChange={handleRecordingChange}
            onSubmitAudio={handleSubmitAudio}
          />
          <p className="text-center text-xs text-muted-foreground">
            {partyId > 0
              ? feature.hint
              : `Select a ${feature.party === "client" ? "client" : "supplier"} to enable recording.`}
          </p>
        </>
      )}

      <DialogFooter className="pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isSubmitting}
        >
          {isRecording ? "Discard" : "Cancel"}
        </Button>
      </DialogFooter>
    </>
  );
}
