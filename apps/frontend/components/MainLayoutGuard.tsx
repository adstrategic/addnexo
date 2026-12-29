"use client";

import type React from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { RoleRouteGuard } from "@/components/RoleRouteGuard";
import { PeriodClosingGuard } from "@/components/period/PeriodClosingGuard";
import { LoadingComponent } from "@/components/loading-component";
import { PeriodProvider, usePeriod } from "@/lib/context/period-context";

/**
 * Forms read the working period and the organization's today once, when they
 * mount, so pages wait for both instead of starting from the device's clock.
 */
function PeriodReady({ children }: { children: React.ReactNode }) {
  const { loaded } = usePeriod();
  if (!loaded) {
    return (
      <div className="flex min-h-[200px] w-full items-center justify-center">
        <LoadingComponent variant="dashboard" rows={4} />
      </div>
    );
  }
  return <>{children}</>;
}

export function MainLayoutGuard({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth requireOrg>
      <RoleRouteGuard>
        <PeriodProvider>
          <PeriodReady>
            <PeriodClosingGuard />
            {children}
          </PeriodReady>
        </PeriodProvider>
      </RoleRouteGuard>
    </RequireAuth>
  );
}
