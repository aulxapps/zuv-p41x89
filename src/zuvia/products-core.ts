// Remove Ads products and entitlement rules (pure). PLACEHOLDER product IDs: nothing exists in App Store Connect yet.
// Prices below are Deep's brief (US$1.99 / US$2.99), shown only until StoreKit returns the real localized price.
// Both are meant to be auto-renewable subscriptions in one group with Family Sharing on (needs Deep's approval first).

export const PRODUCT_IDS = { month1: "zuvia.removeads.1m", month3: "zuvia.removeads.3m" } as const;

export type ProductInfo = { id: string; title: string; months: number; fallbackPrice: string };
export const PRODUCTS: ProductInfo[] = [
  { id: PRODUCT_IDS.month1, title: "Remove Ads (1 Month)", months: 1, fallbackPrice: "$1.99" },
  { id: PRODUCT_IDS.month3, title: "Remove Ads (3 Months)", months: 3, fallbackPrice: "$2.99" },
];
export const PRODUCT_SKUS: string[] = PRODUCTS.map((p) => p.id);

export type Entitlement = { productId: string | null; expiresAt: number | null; everPurchased: boolean };
export const NO_ENTITLEMENT: Entitlement = { productId: null, expiresAt: null, everPurchased: false };

/** The slice of a StoreKit purchase this app reads. */
export type PurchaseLike = { productId: string; expirationDateIOS?: number | null };

/** The latest-expiring Remove Ads purchase wins. Other products are ignored. A purchase without an expiry date counts as not valid. */
export function entitlementFrom(purchases: PurchaseLike[], previous: Entitlement = NO_ENTITLEMENT): Entitlement {
  let best: { productId: string; expiresAt: number } | null = null;
  let any = previous.everPurchased;
  for (const p of purchases) {
    if (!PRODUCT_SKUS.includes(p.productId)) continue;
    any = true;
    const exp = typeof p.expirationDateIOS === "number" && Number.isFinite(p.expirationDateIOS) ? p.expirationDateIOS : null;
    if (exp == null) continue;
    if (!best || exp > best.expiresAt) best = { productId: p.productId, expiresAt: exp };
  }
  if (best) return { productId: best.productId, expiresAt: best.expiresAt, everPurchased: true };
  return { productId: null, expiresAt: null, everPurchased: any };
}

export function isAdFree(e: Entitlement, now: number): boolean {
  return e.expiresAt != null && e.expiresAt > now;
}

/** "Active" or "Expired" (the My Account row). A user who never bought shows "Expired" too, as in the reference design. */
export function statusLabel(e: Entitlement, now: number): "Active" | "Expired" {
  return isAdFree(e, now) ? "Active" : "Expired";
}

export function normalizeEntitlement(raw: unknown): Entitlement {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const productId = typeof r.productId === "string" && PRODUCT_SKUS.includes(r.productId) ? r.productId : null;
  const expiresAt = typeof r.expiresAt === "number" && Number.isFinite(r.expiresAt) && productId ? r.expiresAt : null;
  return { productId: expiresAt == null ? null : productId, expiresAt, everPurchased: r.everPurchased === true || expiresAt != null };
}

export type StoreProductLike = { id: string; displayPrice?: string | null };

/** StoreKit's localized price when loaded, else the placeholder from the brief. */
export function priceLabel(productId: string, store: StoreProductLike[]): string {
  const live = store.find((p) => p.id === productId)?.displayPrice;
  if (live) return live;
  return PRODUCTS.find((p) => p.id === productId)?.fallbackPrice ?? "";
}

export const ACCOUNT_COPY = {
  adFreeNote:
    "You can still access all the features after the trial expires. The only difference is that you will see a little bit ads.\nDon't worry, our ads are user-friendly and skippable.",
  restoreNote: "You can restore all the purchases you have previously made using the same Apple ID.",
  familyNote: "Family Sharing allows you and up to five other family members to share access to your subscriptions.",
} as const;
