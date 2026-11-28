// Which part of the app wants YouTube on screen, and in which shape. YouTube is persistent WebViews at the root (YoutubeSiteHost):
// the BROWSE page (home, search, channels; never plays) and ONE WATCH page (plays; a new video switches inside it with YouTube's
// own in-page navigation, like Safari / Video Lite). Created once (pre-warmed after launch) and never unmounted: hiding the YouTube
// screen only slides / fades them out, so the song keeps playing and opening YouTube again is instant.
import { useSyncExternalStore } from "react";

import { SITE_HOME, openAction, siteUrlForRequest, type SiteRequest } from "@/src/youtube-site-core";
import { isWatchUrl, watchIdOf } from "@/src/youtube-split-core";
import { chooseYoutube } from "@/src/youtube-player-store";
import { loadYoutubeSession } from "@/src/youtube-session";

export type SiteMode = "browse" | "watch" | "mini";

export type YoutubeSiteState = {
  mounted: boolean; // the browse WebView has been created (stays true until the app closes)
  visible: boolean; // drawn over the app
  initialUrl: string; // what the browse page's first load shows
  navUrl: string; // a later request to navigate the live browse page
  navNonce: number;
  navAutoplay: boolean; // after a search navigation, open the first result
  navSearch: boolean; // open the browse page's search box instead of navigating
  watchMounted: boolean; // a watch page exists (a video was opened and not closed with X)
  watchUrl: string; // the video the watch page was last asked to play
  watchNonce: number; // bumps for every new video request
  watchThumb: string; // poster for a cold start
  watchTitle: string; // title of the video being opened (shown at once by the song-change skeleton)
  mode: SiteMode;
};

const initial = (): YoutubeSiteState => ({
  mounted: false, visible: false, initialUrl: SITE_HOME, navUrl: "", navNonce: 0, navAutoplay: false, navSearch: false,
  watchMounted: false, watchUrl: "", watchNonce: 0, watchThumb: "", watchTitle: "", mode: "browse",
});

let state: YoutubeSiteState = initial();
let browseUrl = SITE_HOME;
let watchUrlNow = "";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getYoutubeSiteState = () => state;
export const subscribeYoutubeSite = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const useYoutubeSite = () => useSyncExternalStore(subscribeYoutubeSite, getYoutubeSiteState, getYoutubeSiteState);

/** Start the last-browse-url read (cheap, cached). Call during the 1.5 s wait so pre-warm does not stall on storage. */
export function prepareYoutubeSite() {
  void loadYoutubeSession();
}

/**
 * Pre-warm: create the browse page and a blank watch spare hidden (after Home has painted), so tapping YouTube only reveals
 * an already loaded browse page and the first song can use a WebView that is already running.
 * Does nothing once YouTube exists.
 */
export function prewarmYoutubeSite() {
  prepareYoutubeSite();
  if (state.mounted) return;
  state = { ...state, mounted: true };
  emit();
}

/** The browse page reports its live URL so a repeat open of the same page does not reload it. */
export function setYoutubeSiteCurrentUrl(url: string) {
  if (url) browseUrl = url;
}

/** The watch page reports its live URL (YouTube's autoplay / related videos move on inside it), so picking that song does nothing. */
export function setYoutubeWatchCurrentUrl(url: string) {
  if (url) watchUrlNow = url;
}

export function getYoutubeWatchCurrentUrl(): string {
  return watchUrlNow;
}

/**
 * Play a video in the watch page. Nothing open yet: the page opens full screen. Already open: YouTube's own in-page navigation
 * switches it (same page, same player). `user: false` (lock screen / wheel / CarPlay) never changes what is on screen.
 * The video that is already playing is only expanded, never reloaded.
 */
export function openYoutubeWatch(url: string, thumb = "", opts: { user?: boolean; title?: string } = {}) {
  const user = opts.user !== false;
  // An explicit choice (a tap, the library / voice, or next / previous): the page that ends up playing may take the sound.
  chooseYoutube();
  const same = state.watchMounted && !!watchIdOf(url) && watchIdOf(url) === watchIdOf(watchUrlNow || state.watchUrl);
  const cold = !state.watchMounted;
  if (cold) watchUrlNow = url;
  state = {
    ...state,
    mounted: true,
    watchMounted: true,
    ...(user || cold ? { visible: true, mode: "watch" as SiteMode } : {}),
    watchThumb: same ? state.watchThumb : thumb,
    watchTitle: same ? state.watchTitle : opts.title ?? "",
    ...(same ? {} : { watchUrl: url, watchNonce: state.watchNonce + 1 }),
  };
  emit();
}

/** Every way into YouTube (library, queue, voice, Home, /browser) lands here. A video goes to the watch page, anything else to browse. */
export function openYoutubeSite(req?: SiteRequest | string | null) {
  const requested = typeof req === "string" ? siteUrlForRequest({ url: req }) : siteUrlForRequest(req);
  const autoplay = typeof req === "object" && !!req?.autoplay;
  if (isWatchUrl(requested)) {
    openYoutubeWatch(requested);
    return;
  }
  const action = openAction({ mounted: state.mounted, requested, currentUrl: browseUrl });
  // Browsing while a video is open means the video steps aside into the floating rectangle.
  const mode: SiteMode = state.watchMounted ? (action === "show" ? state.mode : "mini") : "browse";
  if (action === "load-first") state = { ...state, mounted: true, visible: true, initialUrl: requested, navAutoplay: autoplay, navSearch: false, mode };
  else if (action === "navigate") state = { ...state, visible: true, navUrl: requested, navNonce: state.navNonce + 1, navAutoplay: autoplay, navSearch: false, mode };
  else if (!state.visible) state = { ...state, visible: true };
  else return;
  emit();
}

/** The watch page handed a non-watch page (channel, hashtag, search) to the browse page: show it, video steps aside. */
export function browseYoutube(url: string, opts: { autoplay?: boolean; search?: boolean } = {}) {
  state = { ...state, mounted: true, visible: true, navUrl: url, navNonce: state.navNonce + 1, navAutoplay: !!opts.autoplay, navSearch: !!opts.search, mode: state.watchMounted ? "mini" : "browse" };
  emit();
}

export function minimizeYoutubeWatch() {
  if (!state.watchMounted || state.mode === "mini") return;
  state = { ...state, mode: "mini" };
  emit();
}

export function expandYoutubeWatch() {
  if (!state.watchMounted || state.mode === "watch") return;
  state = { ...state, mode: "watch", visible: true };
  emit();
}

/** X on the floating rectangle: the watch page goes away (the caller stops playback first). */
export function closeYoutubeWatch() {
  if (!state.watchMounted) return;
  watchUrlNow = "";
  state = { ...state, watchMounted: false, watchThumb: "", watchTitle: "", mode: "browse" };
  emit();
}

export function hideYoutubeSite() {
  if (!state.visible) return;
  state = { ...state, visible: false };
  emit();
}

export function resetYoutubeSiteForTests() {
  state = initial();
  browseUrl = SITE_HOME;
  watchUrlNow = "";
  emit();
}
