"use client";

import { useEffect } from "react";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import { Field, FieldContent, FieldLabel } from "@/components/ui/field";

import { cn, formatearMoneda } from "@/lib/utils";
import { useGastoSelector } from "./hooks/useGastoSelector";
import type { ExpenseCatalog } from "@/features/expenses-catalog";

interface GastoSelectorProps {
  field: {
    value: number | undefined;
    onChange: (value: number | null) => void;
  };
  initialGasto: ExpenseCatalog | null;
  onGastoSelect?: (gasto: ExpenseCatalog) => void;
  /** When true, render a FieldLabel (e.g. standalone form). Default false for table cells. */
  showLabel?: boolean;
  label?: string;
  placeholder?: string;
  searchPlaceholder?: string;
}

export const GastoSelector = ({
  field,
  initialGasto,
  onGastoSelect,
  showLabel = false,
  label = "Service *",
  placeholder = "Select service...",
  searchPlaceholder = "Search service...",
}: GastoSelectorProps) => {
  const {
    gastoQuery,
    openGastos,
    gastos,
    loadingGastos,
    isFetched,
    selectedGasto,
    handleGastoSearch,
    handleGastoSelect,
    clearSelectedGasto,
    toggleGastoPopover,
  } = useGastoSelector(initialGasto);

  const handleSelect = (gasto: ExpenseCatalog) => {
    field.onChange(gasto.CGId);
    handleGastoSelect(gasto);
    onGastoSelect?.(gasto);
  };

  useEffect(() => {
    const hasInvalidValue =
      field.value == null ||
      (typeof field.value === "number" && field.value <= 0);

    if (hasInvalidValue && selectedGasto) {
      clearSelectedGasto();
    }
  }, [field.value, selectedGasto, clearSelectedGasto]);

  const popover = (
    <Popover open={openGastos} onOpenChange={toggleGastoPopover}>
      <PopoverTrigger asChild>
        <div>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={openGastos}
            className={cn(
              "w-full justify-between text-left font-normal",
              !selectedGasto && "text-muted-foreground",
            )}
            type="button"
          >
            {selectedGasto ? selectedGasto.CGDescripcion : placeholder}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </div>
      </PopoverTrigger>
      <PopoverContent className="w-full p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchPlaceholder}
            value={gastoQuery}
            onValueChange={handleGastoSearch}
          />
          {(loadingGastos || isFetched) && (
            <CommandEmpty>
              {loadingGastos ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="ml-2">Loading...</span>
                </div>
              ) : (
                "No services found."
              )}
            </CommandEmpty>
          )}
          <CommandGroup className="max-h-64 overflow-auto">
            {!loadingGastos &&
              gastos.map((gasto) => (
                <CommandItem
                  key={gasto.CGId}
                  value={gasto.CGId.toString()}
                  onSelect={() => handleSelect(gasto)}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      selectedGasto?.CGId === gasto.CGId
                        ? "opacity-100"
                        : "opacity-0",
                    )}
                  />
                  <div className="flex flex-col">
                    <span className="font-medium">{gasto.CGDescripcion}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatearMoneda(Number(gasto.CGPrecioPublico))}
                    </span>
                  </div>
                </CommandItem>
              ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );

  if (showLabel) {
    return (
      <Field>
        <FieldLabel>{label}</FieldLabel>
        <FieldContent>{popover}</FieldContent>
      </Field>
    );
  }

  return popover;
};
