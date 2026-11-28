import test from "node:test";
import assert from "node:assert/strict";
import {
  TEST_PUBLISHER, TEST_APP_IDS, TEST_UNIT_IDS, canShowAd, interstitialDecision, EMPTY_INTERSTITIAL_STATE, INTERSTITIAL_POLICY,
  type AdGate, type InterstitialContext, type InterstitialState,
} from "../src/zuvia/ads-core.ts";
import { PRODUCT_IDS, PRODUCTS, entitlementFrom, isAdFree, statusLabel, normalizeEntitlement, priceLabel, NO_ENTITLEMENT, ACCOUNT_COPY } from "../src/zuvia/products-core.ts";

test("ads: only Google's TEST ids are present", () => {
  assert.equal(TEST_PUBLISHER, "ca-app-pub-3940256099942544");
  for (const id of Object.values(TEST_APP_IDS)) assert.match(id, /^ca-app-pub-3940256099942544~\d+$/);
  for (const os of Object.values(TEST_UNIT_IDS)) for (const id of Object.values(os)) assert.match(id, /^ca-app-pub-3940256099942544\/\d+$/);
  assert.equal(TEST_UNIT_IDS.ios.banner, "ca-app-pub-3940256099942544/2934735716");
  assert.equal(TEST_UNIT_IDS.ios.interstitial, "ca-app-pub-3940256099942544/4411468910");
  assert.equal(TEST_UNIT_IDS.ios.native, "ca-app-pub-3940256099942544/3986624511");
});

const gate = (o: Partial<AdGate> = {}): AdGate => ({ adFree: false, hydrated: true, canRequestAds: true, surface: "start", youtubeVisible: false, locked: false, ...o });

test("banner / native: free users on the start page and browser pages only", () => {
  assert.equal(canShowAd("start-banner", gate()), true);
  assert.equal(canShowAd("start-native", gate()), true);
  assert.equal(canShowAd("browser-banner", gate({ surface: "browser" })), true);
  assert.equal(canShowAd("browser-banner", gate()), false, "browser banner is not on the start page");
  assert.equal(canShowAd("start-banner", gate({ surface: "browser" })), false);
  for (const surface of ["settings", "other"] as const) for (const p of ["start-banner", "start-native", "browser-banner"] as const) assert.equal(canShowAd(p, gate({ surface })), false);
});

test("Remove Ads hides every ad; nothing shows before consent, before the saved status is read, behind the lock, or over YouTube", () => {
  for (const p of ["start-banner", "start-native", "browser-banner"] as const) {
    const s = p === "browser-banner" ? "browser" : "start";
    assert.equal(canShowAd(p, gate({ surface: s, adFree: true })), false, `${p} ad-free`);
    assert.equal(canShowAd(p, gate({ surface: s, hydrated: false })), false);
    assert.equal(canShowAd(p, gate({ surface: s, canRequestAds: false })), false);
    assert.equal(canShowAd(p, gate({ surface: s, locked: true })), false);
    assert.equal(canShowAd(p, gate({ surface: s, youtubeVisible: true })), false, "never inside / over the YouTube player");
    assert.equal(canShowAd(p, gate({ surface: "youtube" })), false);
  }
});

const ictx = (o: Partial<InterstitialContext> = {}): InterstitialContext => ({ ...gate(), appActive: true, youtubePlaying: false, pageMediaPlaying: false, now: 1_000_000_000, loaded: true, ...o });

function run(n: number, ctx: (i: number) => InterstitialContext) {
  let st: InterstitialState = EMPTY_INTERSTITIAL_STATE;
  const shows: number[] = [];
  for (let i = 1; i <= n; i++) {
    const d = interstitialDecision(st, i % 2 ? "browser-open" : "home-return", ctx(i));
    st = d.next;
    if (d.show) shows.push(i);
  }
  return { shows, st };
}

test("interstitials: grace period, then one in every 4th moment, spaced by 5 minutes, max 3 a session", () => {
  assert.deepEqual(INTERSTITIAL_POLICY, { graceOpportunities: 3, everyNth: 4, minGapMs: 300000, maxPerSession: 3 });
  // each moment 6 minutes apart so the gap never blocks: moments 7, 11, 15 qualify, the 4th would be the 19th
  const r = run(30, (i) => ictx({ now: 1_000_000_000 + i * 6 * 60_000 }));
  assert.deepEqual(r.shows, [7, 11, 15]);
  assert.equal(r.st.shown, 3);
});

test("interstitials: the 5 minute gap holds", () => {
  const r = run(30, (i) => ictx({ now: 1_000_000_000 + i * 60_000 })); // a moment a minute: every 4th moment is 4 min after the last, under the 5 min gap
  assert.deepEqual(r.shows, [7, 15, 23]); // 11 and 19 are only 4 minutes after the last one
});

test("interstitials: never during YouTube or page video playback, never on the YouTube page, never when not ready", () => {
  const blocked: Partial<InterstitialContext>[] = [
    { youtubePlaying: true }, { pageMediaPlaying: true }, { youtubeVisible: true }, { surface: "youtube" }, { appActive: false },
    { loaded: false }, { adFree: true }, { canRequestAds: false }, { hydrated: false }, { locked: true },
  ];
  for (const b of blocked) {
    const r = run(40, () => ictx(b));
    assert.deepEqual(r.shows, [], JSON.stringify(b));
  }
});

test("interstitials: a blocked moment still counts toward the cadence and does not use up the cap", () => {
  const first = interstitialDecision(EMPTY_INTERSTITIAL_STATE, "browser-open", ictx({ youtubePlaying: true }));
  assert.equal(first.show, false);
  assert.equal(first.reason, "youtube-playing");
  assert.equal(first.next.opportunities, 1);
  assert.equal(first.next.shown, 0);
});

test("products: placeholder ids and the prices from Deep's brief", () => {
  assert.deepEqual([PRODUCT_IDS.month1, PRODUCT_IDS.month3], ["zuvia.removeads.1m", "zuvia.removeads.3m"]);
  assert.deepEqual(PRODUCTS.map((p) => [p.title, p.fallbackPrice]), [["Remove Ads (1 Month)", "$1.99"], ["Remove Ads (3 Months)", "$2.99"]]);
});

test("entitlement: latest valid expiry wins, unknown products are ignored, Active / Expired", () => {
  const now = 2_000_000_000_000;
  const e = entitlementFrom([
    { productId: "zuvia.removeads.1m", expirationDateIOS: now + 10_000 },
    { productId: "zuvia.removeads.3m", expirationDateIOS: now + 90_000 },
    { productId: "other.product", expirationDateIOS: now + 999_999 },
  ]);
  assert.deepEqual(e, { productId: "zuvia.removeads.3m", expiresAt: now + 90_000, everPurchased: true });
  assert.equal(isAdFree(e, now), true);
  assert.equal(statusLabel(e, now), "Active");
  assert.equal(statusLabel(e, now + 90_000), "Expired", "expiry instant is expired");
  assert.equal(statusLabel(NO_ENTITLEMENT, now), "Expired");
  const gone = entitlementFrom([], e);
  assert.equal(gone.expiresAt, null);
  assert.equal(gone.everPurchased, true, "remembers a past purchase");
  assert.equal(isAdFree(gone, now), false);
  assert.equal(entitlementFrom([{ productId: "zuvia.removeads.1m" }]).expiresAt, null, "no expiry date = not valid");
});

test("entitlement: stored data is validated; price comes from StoreKit when loaded", () => {
  assert.deepEqual(normalizeEntitlement("x"), NO_ENTITLEMENT);
  assert.deepEqual(normalizeEntitlement({ productId: "evil", expiresAt: 9e15 }), NO_ENTITLEMENT);
  assert.equal(normalizeEntitlement({ productId: "zuvia.removeads.1m", expiresAt: 5 }).expiresAt, 5);
  assert.equal(priceLabel("zuvia.removeads.1m", []), "$1.99");
  assert.equal(priceLabel("zuvia.removeads.3m", [{ id: "zuvia.removeads.3m", displayPrice: "A$4.49" }]), "A$4.49");
  assert.equal(priceLabel("nope", []), "");
});

test("account copy matches Deep's reference screenshot, word for word", () => {
  assert.equal(
    ACCOUNT_COPY.adFreeNote,
    "You can still access all the features after the trial expires. The only difference is that you will see a little bit ads.\nDon't worry, our ads are user-friendly and skippable.",
  );
  assert.equal(ACCOUNT_COPY.restoreNote, "You can restore all the purchases you have previously made using the same Apple ID.");
  assert.equal(ACCOUNT_COPY.familyNote, "Family Sharing allows you and up to five other family members to share access to your subscriptions.");
});
