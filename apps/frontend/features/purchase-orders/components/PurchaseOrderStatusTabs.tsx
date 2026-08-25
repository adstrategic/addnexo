"use client";

import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ClipboardList, FilePen, Send } from "lucide-react";
import {
  PURCHASE_ORDER_TABS,
  type PurchaseOrderTab,
} from "../hooks/usePurchaseOrderListParams";

const TAB_META: Record<
  PurchaseOrderTab,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeClass: string;
  }
> = {
  all: {
    label: "All",
    icon: ClipboardList,
    activeClass:
      "data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-sm",
  },
  draft: {
    label: "Draft",
    icon: FilePen,
    activeClass:
      "data-[state=active]:bg-amber-50 data-[state=active]:text-amber-800 data-[state=active]:shadow-sm dark:data-[state=active]:bg-amber-950/50 dark:data-[state=active]:text-amber-300",
  },
  issued: {
    label: "Issued",
    icon: Send,
    activeClass:
      "data-[state=active]:bg-emerald-50 data-[state=active]:text-emerald-800 data-[state=active]:shadow-sm dark:data-[state=active]:bg-emerald-950/50 dark:data-[state=active]:text-emerald-300",
  },
};

const triggerBaseClass =
  "group flex-none cursor-pointer gap-1.5 rounded-lg border border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground shadow-none transition-all duration-200 after:hidden hover:text-foreground data-[state=active]:border-transparent";

export function PurchaseOrderStatusTabs() {
  return (
    <TabsList
      variant="default"
      className="inline-flex h-auto w-max min-w-full gap-1 rounded-xl border border-border/60 bg-muted/50 p-1 sm:min-w-0"
    >
      {PURCHASE_ORDER_TABS.map((value) => {
        const { label, icon: Icon, activeClass } = TAB_META[value];
        return (
          <TabsTrigger
            key={value}
            value={value}
            className={cn(triggerBaseClass, activeClass)}
          >
            <Icon className="size-4 shrink-0 opacity-60 transition-opacity group-data-[state=active]:opacity-100" />
            {label}
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}
