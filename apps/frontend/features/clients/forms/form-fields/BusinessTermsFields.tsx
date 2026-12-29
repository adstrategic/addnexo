"use client";

import { Control, Controller } from "react-hook-form";
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DateOnlyField } from "@/components/date-only-picker/DateOnlyPicker";
import { usePeriod } from "@/lib/context/period-context";
import { ClientFormData } from "../../schemas/ClientSchema";

interface BusinessTermsFieldsProps {
  control: Control<ClientFormData>;
  isLoading?: boolean;
}

export function BusinessTermsFields({
  control,
  isLoading = false,
}: BusinessTermsFieldsProps) {
  const { todayIso } = usePeriod();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Días para vencer factura */}
        <Controller
          control={control}
          name="CDiasParaVencerFactura"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Payment Terms (Days)</FieldLabel>
              <FieldContent>
                <Input
                  type="number"
                  placeholder="30"
                  min="1"
                  disabled={isLoading}
                  {...field}
                  onChange={field.onChange}
                  value={field.value}
                />
              </FieldContent>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        {/* Recordatorio post vencido */}
        <Controller
          control={control}
          name="CRecordatorioPostVencido"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Overdue Reminder (Days)</FieldLabel>
              <FieldContent>
                <Input
                  type="number"
                  placeholder="5"
                  min="1"
                  disabled={isLoading}
                  {...field}
                  onChange={field.onChange}
                  value={field.value}
                />
              </FieldContent>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        {/* Cupo autorizado */}
        <Controller
          control={control}
          name="CCupoAutorizado"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Credit Limit</FieldLabel>
              <FieldContent>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none">
                    $
                  </span>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    min="0"
                    disabled={isLoading}
                    {...field}
                    onChange={field.onChange}
                    value={field.value}
                    className="pl-7"
                  />
                </div>
              </FieldContent>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        {/* Abonos */}
        <Controller
          control={control}
          name="CAbonos"
          render={({ field, fieldState }) => (
            <Field>
              <FieldLabel>Current Balance</FieldLabel>
              <FieldContent>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none">
                    $
                  </span>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    min="0"
                    disabled={isLoading}
                    {...field}
                    onChange={field.onChange}
                    value={field.value}
                    className="pl-7"
                  />
                </div>
              </FieldContent>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />

        {/* Fecha de ingreso */}
        <Controller
          control={control}
          name="CFechaIngreso"
          render={({ field, fieldState }) => (
            <DateOnlyField
              label="Registration Date"
              value={field.value}
              onChange={field.onChange}
              fieldState={fieldState}
              disabled={isLoading}
              fromDate="1900-01-01"
              toDate={todayIso()}
            />
          )}
        />
      </div>
    </div>
  );
}
