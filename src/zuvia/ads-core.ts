// Ads policy (pure, no React Native imports). TEST ad units only: Google's public sample IDs. No AdMob account exists.
// Real app / unit IDs replace these only after Deep creates an AdMob account and approves it (see NOTES.md).

/** Google's published sample publisher. Every ID below starts with it; the tests refuse anything else. */
export const TEST_PUBLISHER = "ca-app-pub-3940256099942544";

export const TEST_APP_IDS = {
  ios: `${TEST_PUBLISHER}~1458002511`,
  android: `${TEST_PUBLISHER}~3347511713`,
} as const;

export const TEST_UNIT_IDS = {
  ios: {
    banner: `${TEST_PUBLISHER}/2934735716`,
    adaptiveBanner: `${TEST_PUBLISHER}/2435281174`,
    interstitial: `${TEST_PUBLISHER}/4411468910`,
    native: `${TEST_PUBLISHER}/3986624511`,
  },
  android: {
    banner: `${TEST_PUBLISHER}/6300978111`,
    adaptiveBanner: `${TEST_PUBLISHER}/9214589741`,
    interstitial: `${TEST_PUBLISHER}/1033173712`,
    native: `${TEST_PUBLISHER}/2247696110`,
  },
} as const;

export type AdPlacement = "start-banner" | "start-native" | "browser-banner";
export const PLACEMENTS: AdPlacement[] = ["start-banner", "start-native", "browser-banner"];

/** Where an ad may be drawn. The YouTube page, the sign-in lock screen and DRM hand-offs never get one. */
export type Surface = "start" | "browser" | "youtube" | "settings" | "other";

export type AdGate = {
  adFree: boolean; // Remove Ads active
  hydrated: boolean; // the saved Ad Free status has been read (never flash an ad at a paying user)
  canRequestAds: boolean; // UMP consent allows ad requests
  surface: Surface;
  youtubeVisible: boolean; // the YouTube page is drawn over the app
  locked: boolean; // Privacy Lock cover is up
};

/** Banner / native placements. Free users only, after consent, never over YouTube. */
export function canShowAd(placement: AdPlacement, g: AdGate): boolean {
  if (g.adFree || !g.hydrated || !g.canRequestAds || g.locked || g.youtubeVisible) return false;
  if (placement === "browser-banner") return g.surface === "browser";
  return g.surface === "start"; // start-banner, start-native
}

// ---- Interstitials: occasional, skippable (Google's close button), frequency-capped, never during playback ----

export type InterstitialPolicy = {
  graceOpportunities: number; // opportunities at the start of a session that never show one
  everyNth: number; // then one of every Nth opportunity
  minGapMs: number; // minimum time between two interstitials
  maxPerSession: number;
};

export const INTERSTITIAL_POLICY: InterstitialPolicy = {
  graceOpportunities: 3,
  everyNth: 4,
  minGapMs: 5 * 60_000,
  maxPerSession: 3,
};

/** A natural pause in use: a page opened from the start page, or going back to the start page. */
export type Moment = "browser-open" | "home-return";

export type InterstitialState = { opportunities: number; shown: number; lastShownAt: number | null };
export const EMPTY_INTERSTITIAL_STATE: InterstitialState = { opportunities: 0, shown: 0, lastShownAt: null };

export type InterstitialContext = AdGate & {
  appActive: boolean;
  youtubePlaying: boolean; // the YouTube player reports playing (including background / locked play)
  pageMediaPlaying: boolean; // a video / audio is playing in a browser page
  now: number;
  loaded: boolean; // an interstitial is ready
};

export type InterstitialDecision = { show: boolean; reason: string; next: InterstitialState };

export function interstitialDecision(state: InterstitialState, moment: Moment, ctx: InterstitialContext, policy: InterstitialPolicy = INTERSTITIAL_POLICY): InterstitialDecision {
  const opportunities = state.opportunities + 1;
  const counted: InterstitialState = { ...state, opportunities };
  const no = (reason: string): InterstitialDecision => ({ show: false, reason, next: counted });

  if (ctx.adFree) return no("ad-free");
  if (!ctx.hydrated) return no("not-hydrated");
  if (!ctx.canRequestAds) return no("no-consent");
  if (ctx.locked) return no("locked");
  if (!ctx.appActive) return no("app-not-active");
  if (ctx.surface === "youtube" || ctx.youtubeVisible) return no("youtube-page");
  if (ctx.youtubePlaying) return no("youtube-playing");
  if (ctx.pageMediaPlaying) return no("media-playing");
  if (!ctx.loaded) return no("not-loaded");
  if (opportunities <= policy.graceOpportunities) return no("grace");
  if ((opportunities - policy.graceOpportunities) % policy.everyNth !== 0) return no("not-nth");
  if (state.shown >= policy.maxPerSession) return no("session-cap");
  if (state.lastShownAt != null && ctx.now - state.lastShownAt < policy.minGapMs) return no("too-soon");
  void moment;
  return { show: true, reason: "ok", next: { opportunities, shown: state.shown + 1, lastShownAt: ctx.now } };
}
