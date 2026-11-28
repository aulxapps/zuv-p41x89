// StoreKit through react-native-iap (no third-party account needed). PLACEHOLDER product IDs: nothing exists in App Store Connect,
// so on a real device the store answers "product not found" and Remove Ads stays unavailable until Deep creates the products.
// The module is loaded lazily: where the native module is missing (web, Expo Go, tests) everything quietly does nothing.
//
// Security note: Ad Free is decided on the device from StoreKit 2's signed transactions (react-native-iap returns the expiry date).
// A server-side receipt check is not built; ads are low-stakes, but add one before charging real money if fraud matters.
import { AppState, Platform } from "react-native";

import { entitlementStore } from "./stores";
import { createStore } from "./store-kit";
import { PRODUCT_SKUS, entitlementFrom, type PurchaseLike, type StoreProductLike } from "./products-core.ts";

type Iap = typeof import("react-native-iap");
let iap: Iap | null | undefined;
function lib(): Iap | null {
  if (iap !== undefined) return iap;
  try {
    iap = Platform.OS === "ios" ? (require("react-native-iap") as Iap) : null;
  } catch {
    iap = null;
  }
  return iap;
}

export type StoreStatus = "idle" | "connecting" | "ready" | "unavailable";
export const storeStatus = createStore<StoreStatus>("idle");
export const storeProducts = createStore<StoreProductLike[]>([]);
export const purchaseBusy = createStore<string | null>(null); // productId being bought, "restore", or null

let started = false;
let subs: { remove(): void }[] = [];

function apply(purchases: PurchaseLike[]) {
  entitlementStore.set((prev) => entitlementFrom(purchases, prev));
}

/** Connect to StoreKit, load prices, read what the Apple ID owns, and keep listening for new purchases. Safe to call repeatedly. */
export async function startStore(): Promise<void> {
  if (started) return;
  const m = lib();
  if (!m) {
    storeStatus.set("unavailable");
    return;
  }
  started = true;
  storeStatus.set("connecting");
  try {
    await m.initConnection();
    subs.push(
      m.purchaseUpdatedListener(async (p) => {
        if (!PRODUCT_SKUS.includes(p.productId)) return;
        try {
          await m.finishTransaction({ purchase: p, isConsumable: false });
        } catch {}
        await refreshEntitlement();
      }),
      m.purchaseErrorListener(() => purchaseBusy.set(null)),
    );
    storeStatus.set("ready");
    await Promise.all([loadProducts(), refreshEntitlement()]);
    subs.push(AppState.addEventListener("change", (s) => s === "active" && void refreshEntitlement()));
  } catch {
    started = false;
    storeStatus.set("unavailable");
  }
}

export async function loadProducts(): Promise<void> {
  const m = lib();
  if (!m) return;
  try {
    const items = await m.fetchProducts({ skus: PRODUCT_SKUS, type: "subs" });
    storeProducts.set((items ?? []).map((p) => ({ id: p.id, displayPrice: p.displayPrice })));
  } catch {
    storeProducts.set([]);
  }
}

/** What the Apple ID owns right now. If StoreKit cannot answer (offline) the saved status stays until its own expiry date. */
export async function refreshEntitlement(): Promise<boolean> {
  const m = lib();
  if (!m) return false;
  try {
    const owned = await m.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
    apply((owned ?? []).map((p) => ({ productId: p.productId, expirationDateIOS: (p as { expirationDateIOS?: number | null }).expirationDateIOS ?? null })));
    return true;
  } catch {
    return false;
  }
}

export type BuyResult = "started" | "unavailable" | "error";

export async function buy(productId: string): Promise<BuyResult> {
  const m = lib();
  if (!m || storeStatus.get() !== "ready") return "unavailable";
  if (!storeProducts.get().some((p) => p.id === productId)) return "unavailable"; // not in App Store Connect (yet)
  purchaseBusy.set(productId);
  try {
    await m.requestPurchase({ request: { apple: { sku: productId } }, type: "subs" });
    return "started"; // the result arrives through purchaseUpdatedListener
  } catch {
    return "error";
  } finally {
    purchaseBusy.set(null);
  }
}

export async function restore(): Promise<"restored" | "nothing" | "unavailable" | "error"> {
  const m = lib();
  if (!m || storeStatus.get() !== "ready") return "unavailable";
  purchaseBusy.set("restore");
  try {
    await m.restorePurchases(); // asks StoreKit to sync with the App Store (may show the Apple ID prompt)
    const ok = await refreshEntitlement();
    if (!ok) return "error";
    return entitlementStore.get().expiresAt != null && entitlementStore.get().expiresAt! > Date.now() ? "restored" : "nothing";
  } catch {
    return "error";
  } finally {
    purchaseBusy.set(null);
  }
}

export function stopStore() {
  subs.forEach((s) => s.remove());
  subs = [];
  started = false;
  lib()?.endConnection().catch(() => {});
}
