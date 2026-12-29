"use client";

import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  describeTimezone,
  listTimezones,
  type TimezoneOption,
} from "@/lib/timezones";
import { cn } from "@/lib/utils";

interface TimezoneSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** Searchable by city ("Bogota") or by zone name ("Eastern Time"). */
export function TimezoneSelect({
  value,
  onChange,
  disabled,
  id,
  className,
}: TimezoneSelectProps) {
  const [open, setOpen] = useState(false);
  const selected = describeTimezone(value);

  const renderZone = (zone: TimezoneOption) => (
    <CommandItem
      key={zone.value}
      value={zone.value}
      keywords={[zone.city, zone.detail]}
      onSelect={() => {
        onChange(zone.value);
        setOpen(false);
      }}
    >
      <Check
        aria-hidden
        className={cn(
          "size-4",
          zone.value === value ? "opacity-100" : "opacity-0",
        )}
      />
      <span>{zone.city}</span>
      <span className="ml-auto text-xs text-muted-foreground">
        {zone.detail}
      </span>
    </CommandItem>
  );

  return (
    // modal: keeps the list scrollable inside a dialog.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between font-normal", className)}
        >
          <span className="truncate">
            {selected.city} ({selected.detail})
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 max-w-[90vw] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search city or time zone..." />
          <CommandList>
            <CommandEmpty>No time zones found.</CommandEmpty>
            {open && (
              <>
                <CommandGroup heading="America">
                  {listTimezones().america.map(renderZone)}
                </CommandGroup>
                <CommandGroup heading="Rest of the world">
                  {listTimezones().other.map(renderZone)}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
