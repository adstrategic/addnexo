"use client";

import { useId } from "react";
import type { ControllerFieldState } from "react-hook-form";
import { Calendar as CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { cn, formatearFecha } from "@/lib/utils";
import { fromDateParam, toDateParam } from "@/lib/date";

export type CivilDate = string;

export interface DateOnlyPickerProps {
  value?: CivilDate;
  onChange: (value: CivilDate | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Inclusive calendar bounds (local `Date` or civil `YYYY-MM-DD`). */
  fromDate?: Date | CivilDate;
  toDate?: Date | CivilDate;
  defaultMonth?: Date;
}

function toCalendarDate(value: Date | CivilDate | undefined): Date | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value : fromDateParam(value);
}

/** Popover calendar that stores a civil `YYYY-MM-DD` string. */
export function DateOnlyPicker({
  value,
  onChange,
  placeholder = "Select date",
  disabled = false,
  id,
  className,
  fromDate,
  toDate,
  defaultMonth,
}: DateOnlyPickerProps) {
  const selected = value ? fromDateParam(value) : undefined;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          disabled={disabled}
          type="button"
          className={cn(
            "w-full pl-3 text-left font-normal",
            !value && "text-muted-foreground",
            className,
          )}
        >
          {value ? formatearFecha(value) : <span>{placeholder}</span>}
          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(date) => onChange(date ? toDateParam(date) : undefined)}
          fromDate={toCalendarDate(fromDate)}
          toDate={toCalendarDate(toDate)}
          defaultMonth={defaultMonth ?? selected}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

export interface DateOnlyFieldProps extends DateOnlyPickerProps {
  label: string;
  fieldState?: ControllerFieldState;
}

/** Labeled form field around {@link DateOnlyPicker} for react-hook-form. */
export function DateOnlyField({
  label,
  fieldState,
  id,
  ...pickerProps
}: DateOnlyFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <Field data-invalid={fieldState?.invalid || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <DateOnlyPicker id={inputId} {...pickerProps} />
      {fieldState?.invalid && <FieldError errors={[fieldState.error]} />}
    </Field>
  );
}
