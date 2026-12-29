"use client";

import { useId } from "react";
import type { ControllerFieldState } from "react-hook-form";
import type { Matcher } from "react-day-picker";
import { Calendar as CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { usePeriod } from "@/lib/context/period-context";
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

/**
 * Days outside `[minDate, maxDate]`, as react-day-picker matchers.
 *
 * Returned as an ARRAY on purpose: an array is an OR of matchers, whereas a
 * single `{ before, after }` object is a `DateInterval`, which matches the days
 * BETWEEN the two — it would disable exactly the range we mean to allow.
 */
function outOfRangeMatchers(
  minDate: Date | undefined,
  maxDate: Date | undefined,
): Matcher[] | undefined {
  const matchers: Matcher[] = [];
  if (minDate) matchers.push({ before: minDate });
  if (maxDate) matchers.push({ after: maxDate });
  return matchers.length > 0 ? matchers : undefined;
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
  const { todayIso } = usePeriod();
  const selected = value ? fromDateParam(value) : undefined;
  // The bounds need BOTH props below. `startMonth`/`endMonth` gate which months
  // you can navigate to; `disabled` gates the days within a month you can see.
  // Do not "simplify" this back to react-day-picker v8's `fromDate`/`toDate`,
  // which did both: v9 keeps those names in its .d.ts as deprecated aliases with
  // no runtime implementation, so they typecheck and restrict nothing at all.
  const minDate = toCalendarDate(fromDate);
  const maxDate = toCalendarDate(toDate);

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
          today={fromDateParam(todayIso())}
          onSelect={(date) => onChange(date ? toDateParam(date) : undefined)}
          startMonth={minDate}
          endMonth={maxDate}
          disabled={outOfRangeMatchers(minDate, maxDate)}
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
