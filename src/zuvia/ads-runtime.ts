// AdMob runtime (react-native-google-mobile-ads), TEST ad units only. No AdMob account exists.
// Order: UMP consent form (EU / US states, via Google) -> App Tracking Transparency prompt -> SDK initialize -> ads may load.
// Loaded lazily: where the native module is missing (web, Expo Go, tests) every function does nothing and no ad shows.
import { AppState, Platform } from "react-native";
import { requestTrackingPermissionsAsync } from "expo-tracking-transparency";

import { createStore } from "./store-kit";
import { getYoutubePlayerState } from "@/src/youtube-player-store";
import { getYoutubeSiteState } from "@/src/youtube-site-store";
import { TEST_UNIT_IDS, canShowAd, interstitialDecision, EMPTY_INTERSTITIAL_STATE, type AdGate, type AdPlacement, type Moment, type Surface } from "./ads-core.ts";
import { adFreeNow } from "./entitlement";
import { hydratedStore } from "./entitlement";
import { pageMediaPlaying } from "./playback-guard";

type Gma = typeof import("react-native-google-mobile-ads");
let gma: Gma | null | undefined;
export function loadGma(): Gma | null {
  if (gma !== undefined) return gma;
  try {
    gma = Platform.OS === "ios" ? (require("react-native-google-mobile-ads") as Gma) : null;
  } catch {
    gma = null;
  }
  return gma;
}

export type AdsStatus = "idle" | "gathering" | "ready" | "blocked" | "unavailable";
export const adsStatus = createStore<{ status: AdsStatus; canRequestAds: boolean; privacyOptions: boolean; att: string }>({ status: "idle", canRequestAds: false, privacyOptions: false, att: "unknown" });

/** The ad unit IDs. Test units only; swapped for real ones after Deep creates the AdMob account. */
export const UNIT = TEST_UNIT_IDS.ios;

let initializing: Promise<void> | null = null;

/** Run once per launch for free users. Never called for Ad Free users, so they see no consent form and no prompt. */
export function initAds(): Promise<void> {
  if (initializing) return initializing;
  initializing = (async () => {
    const m = loadGma();
    if (!m) {
      adsStatus.set({ ...adsStatus.get(), status: "unavailable" });
      return;
    }
    adsStatus.set({ ...adsStatus.get(), status: "gathering" });
    try {
      // 1. UMP: Google's consent form, shown only where the law needs it.
      await m.AdsConsent.gatherConsent();
    } catch {
      // consent info could not be fetched (offline): fall through, canRequestAds below decides
    }
    // 2. ATT: Apple's tracking prompt (iOS 14.5+). Allowed or denied, ads still show; denied means non-personalised.
    let att = "unavailable";
    try {
      att = (await requestTrackingPermissionsAsync()).status;
    } catch {}
    let canRequestAds = false;
    let privacyOptions = false;
    try {
      const info = await m.AdsConsent.getConsentInfo();
      canRequestAds = !!info.canRequestAds;
      privacyOptions = info.privacyOptionsRequirementStatus === "REQUIRED";
    } catch {}
    if (!canRequestAds) {
      adsStatus.set({ status: "blocked", canRequestAds: false, privacyOptions, att });
      return;
    }
    try {
      await m.default().setRequestConfiguration({ maxAdContentRating: m.MaxAdContentRating.PG, tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
      await m.default().initialize();
      adsStatus.set({ status: "ready", canRequestAds: true, privacyOptions, att });
      void preloadInterstitial();
    } catch {
      adsStatus.set({ status: "unavailable", canRequestAds: false, privacyOptions, att });
    }
  })();
  return initializing;
}

/** Settings > Privacy > Ad Privacy: Google's UMP privacy-options form (required entry point where UMP says so). */
export async function showAdPrivacyOptions(): Promise<void> {
  const m = loadGma();
  if (!m) return;
  try {
    await m.AdsConsent.showPrivacyOptionsForm();
  } catch {}
}

// ---------- Interstitials ----------

type Interstitial = ReturnType<Gma["InterstitialAd"]["createForAdRequest"]>;
let ad: Interstitial | null = null;
let loaded = false;
let showing = false;
let istate = EMPTY_INTERSTITIAL_STATE;
let currentSurface: Surface = "start";
let lockedNow = false;
export const setAdSurface = (s: Surface) => void (currentSurface = s);
export const setAdLocked = (l: boolean) => void (lockedNow = l);

async function preloadInterstitial() {
  const m = loadGma();
  if (!m || ad || adFreeNow() || !adsStatus.get().canRequestAds) return;
  const next = m.InterstitialAd.createForAdRequest(UNIT.interstitial, { requestNonPersonalizedAdsOnly: adsStatus.get().att !== "granted" });
  ad = next;
  loaded = false;
  next.addAdEventListener(m.AdEventType.LOADED, () => {
    loaded = true;
  });
  next.addAdEventListener(m.AdEventType.CLOSED, () => {
    showing = false;
    ad = null;
    loaded = false;
    setTimeout(() => void preloadInterstitial(), 1000); // warm the next one; policy decides whether it is ever shown
  });
  next.addAdEventListener(m.AdEventType.ERROR, () => {
    showing = false;
    ad = null;
    loaded = false;
  });
  next.load();
}

export function gateNow(surface: Surface = currentSurface): AdGate {
  return {
    adFree: adFreeNow(),
    hydrated: hydratedStore.get(),
    canRequestAds: adsStatus.get().canRequestAds,
    surface,
    youtubeVisible: getYoutubeSiteState().visible,
    locked: lockedNow,
  };
}

/** Call at a natural pause (a page opened from the start page, or back to the start page). Shows at most one skippable interstitial. */
export function maybeShowInterstitial(moment: Moment): boolean {
  const g = gateNow();
  const d = interstitialDecision(istate, moment, {
    ...g,
    appActive: AppState.currentState === "active",
    youtubePlaying: getYoutubePlayerState().playing,
    pageMediaPlaying: pageMediaPlaying.get(),
    now: Date.now(),
    loaded: loaded && !showing,
  });
  istate = d.next;
  if (!d.show || !ad) return false;
  showing = true;
  ad.show().catch(() => {
    showing = false;
  });
  return true;
}

export const bannerPlacements: Record<AdPlacement, "banner"> = { "start-banner": "banner", "start-native": "banner", "browser-banner": "banner" };
export { canShowAd };
