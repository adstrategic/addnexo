"use client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, X } from "lucide-react";
import { PaisFilterSelector } from "@/components/shared/selectors/PaisFilterSelector";
import { GroupFilterSelector } from "../selectors/GroupFilterSelector";
import { UnitFilterSelector } from "../selectors/UnitFilterSelector";

interface CatalogListToolbarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  originId?: number;
  onOriginChange: (value: number | undefined) => void;
  unitId?: number;
  onUnitChange: (value: number | undefined) => void;
  grupoId?: number;
  onGrupoChange: (value: number | undefined) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

export function CatalogListToolbar({
  searchTerm,
  onSearchChange,
  originId,
  onOriginChange,
  unitId,
  onUnitChange,
  grupoId,
  onGrupoChange,
  onClearFilters,
  hasActiveFilters,
}: CatalogListToolbarProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="relative min-w-0 flex-1 xl:min-w-56">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="text"
            inputMode="search"
            autoComplete="off"
            role="searchbox"
            aria-label="Search products"
            placeholder="Search by description or origin country..."
            className="h-10 w-full pr-10 pl-9"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {searchTerm ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute top-1/2 right-1 size-8 -translate-y-1/2 cursor-pointer"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <PaisFilterSelector
            value={originId}
            onChange={onOriginChange}
            placeholder="All origins"
          />
          <UnitFilterSelector
            value={unitId}
            onChange={onUnitChange}
            placeholder="All units"
          />
          <GroupFilterSelector
            value={grupoId}
            onChange={onGrupoChange}
            placeholder="All groups"
          />

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              className="h-10 cursor-pointer"
              onClick={onClearFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
