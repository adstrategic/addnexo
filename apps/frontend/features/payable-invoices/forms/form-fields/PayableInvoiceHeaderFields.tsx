"use client";

import { useMemo } from "react";
import { Control, Controller, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { DateOnlyField } from "@/components/date-only-picker/DateOnlyPicker";
import { usePeriod } from "@/lib/context/period-context";
import type { RegisterPayableInvoiceFormData } from "../../schemas/payable-invoice-schema";

interface PayableInvoiceHeaderFieldsProps {
  control: Control<RegisterPayableInvoiceFormData>;
}

export function PayableInvoiceHeaderFields({
  control,
}: PayableInvoiceHeaderFieldsProps) {
  // Active period — the invoice date must fall inside the open period, since
  // registering re-costs inventory movements of that period.
  const { mes: periodoMes, ano: periodoAno } = usePeriod();
  const periodoBounds = useMemo(() => {
    const year = periodoAno >= 100 ? periodoAno : 2000 + periodoAno;
    const monthIdx = periodoMes - 1; // 0-based
    return {
      fromDate: new Date(year, monthIdx, 1),
      toDate: new Date(year, periodoMes, 0), // last day of month
      defaultMonth: new Date(year, monthIdx, 1),
    };
  }, [periodoMes, periodoAno]);

  const fechaCreado = useWatch({ control, name: "PIGFechaCreado" });

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Controller
        control={control}
        name="PIGNroFactura"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel>Supplier invoice # *</FieldLabel>
            <Input
              {...field}
              value={field.value ?? ""}
              placeholder="From the supplier's invoice"
              maxLength={50}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />

      <Controller
        control={control}
        name="PIGFechaCreado"
        render={({ field, fieldState }) => (
          <DateOnlyField
            label="Invoice date *"
            value={field.value}
            onChange={field.onChange}
            fieldState={fieldState}
            fromDate={periodoBounds.fromDate}
            toDate={periodoBounds.toDate}
            defaultMonth={periodoBounds.defaultMonth}
          />
        )}
      />

      {/* Due date — may fall in a later period, so it is not period-bounded */}
      <Controller
        control={control}
        name="PIGFechaVencimiento"
        render={({ field, fieldState }) => (
          <div className="space-y-1">
            <DateOnlyField
              label="Due date"
              value={field.value ?? undefined}
              onChange={(value) => field.onChange(value ?? null)}
              fieldState={fieldState}
              fromDate={fechaCreado}
              defaultMonth={periodoBounds.defaultMonth}
              placeholder="Optional"
            />
            {field.value ? (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                className="w-full"
                onClick={() => field.onChange(null)}
              >
                Clear due date
              </Button>
            ) : null}
          </div>
        )}
      />
    </div>
  );
}
