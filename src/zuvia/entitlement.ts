// Ad Free state for the UI: the saved StoreKit answer plus the clock. Ads stay hidden until the saved status has been read.
import { useEffect, useState } from "react";

import { entitlementStore } from "./stores";
import { isAdFree, statusLabel, type Entitlement } from "./products-core.ts";
import { createStore } from "./store-kit";

/** True once the saved Ad Free status has been read from disk. */
export const hydratedStore = createStore(false);
void entitlementStore.ready.then(() => hydratedStore.set(true));

export function useEntitlement(): Entitlement {
  return entitlementStore.use();
}

export function useHydrated(): boolean {
  return hydratedStore.use();
}

/** Re-renders at the exact moment a subscription runs out. */
function useNow(expiresAt: number | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (expiresAt == null) return;
    const ms = expiresAt - Date.now();
    if (ms <= 0 || ms > 2_000_000_000) return;
    const id = setTimeout(() => setNow(Date.now()), ms + 50);
    return () => clearTimeout(id);
  }, [expiresAt]);
  return now;
}

export function useAdFree(): boolean {
  const e = useEntitlement();
  return isAdFree(e, useNow(e.expiresAt));
}

export function useAdFreeStatus(): "Active" | "Expired" {
  const e = useEntitlement();
  return statusLabel(e, useNow(e.expiresAt));
}

export function adFreeNow(): boolean {
  return isAdFree(entitlementStore.get(), Date.now());
}
