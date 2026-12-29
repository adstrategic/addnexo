"use client";

import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Controller, type UseFormReturn } from "react-hook-form";
import type { CreditNoteFormData } from "../schemas/mov-cxc-schema";
import { usePeriod } from "@/lib/context/period-context";
import { NumericFormat } from "react-number-format";
import { numericFormatSelectAllIfZero } from "@/lib/numeric-format";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { DateOnlyField } from "@/components/date-only-picker/DateOnlyPicker";

interface CreditNoteFormProps {
  form: UseFormReturn<CreditNoteFormData>;
  onSubmit: (e?: React.BaseSyntheticEvent) => Promise<void>;
  onCancel?: () => void;
  isLoading?: boolean;
  invoiceCreatedAt?: string | null;
}

export function CreditNoteForm({
  form,
  onSubmit,
  onCancel,
  isLoading = false,
  invoiceCreatedAt,
}: CreditNoteFormProps) {
  const { todayIso } = usePeriod();
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Amount */}
      <Controller
        control={form.control}
        name="MCValor"
        render={({ field, fieldState }) => (
          <Field>
            <FieldLabel>Amount *</FieldLabel>
            <NumericFormat
              value={field.value}
              onValueChange={(values) => {
                field.onChange(values.floatValue);
              }}
              disabled={isLoading}
              placeholder="0,00"
              thousandSeparator="."
              decimalSeparator=","
              decimalScale={2}
              prefix="$"
              customInput={Input}
              {...numericFormatSelectAllIfZero(field.value)}
            />

            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />

      {/* Document Number */}
      <Controller
        control={form.control}
        name="MCNroDocumento"
        render={({ field, fieldState }) => (
          <Field>
            <FieldLabel>Document Number *</FieldLabel>

            <Input
              type="text"
              placeholder="Enter document number..."
              disabled={isLoading}
              {...field}
              onChange={field.onChange}
            />

            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />

      {/* Description */}
      <Controller
        control={form.control}
        name="MCDescripcion"
        render={({ field, fieldState }) => (
          <Field>
            <FieldLabel>Description *</FieldLabel>

            <Textarea
              placeholder="Enter description..."
              disabled={isLoading}
              rows={3}
              {...field}
            />

            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />

      {/* Date of Registration */}
      <Controller
        control={form.control}
        name="MCFecha"
        render={({ field, fieldState }) => (
          <DateOnlyField
            label="Date of Registration *"
            value={field.value}
            onChange={(value) => field.onChange(value ?? "")}
            fieldState={fieldState}
            disabled={isLoading}
            fromDate={invoiceCreatedAt ?? undefined}
            toDate={todayIso()}
          />
        )}
      />

      {/* Form Actions */}
      <div className="flex justify-end gap-3 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isLoading}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading} className="min-w-[120px]">
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Register Credit Note
        </Button>
      </div>
    </form>
  );
}
