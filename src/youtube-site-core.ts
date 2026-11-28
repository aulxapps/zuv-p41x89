// Pure rules for the persistent m.youtube.com page that is now CarVee's YouTube (unit-tested with `node --test`).
// One WKWebView at the root hosts YouTube's own site; YouTube's page plays the video and owns search, its mini-player and
// autoplay. This file decides: which URL to show, what a page report means for the rest of the app, and how to recover
// when iOS kills the WebView's web-content process. No React Native imports, no sibling imports.

export const SITE_HOME = "https://m.youtube.com";

/**
 * Every YouTube WKWebView must pass these props so iOS uses the default persistent data store.
 *
 * react-native-webview (RNCWebViewImpl): incognito, or sharedCookiesEnabled with cacheEnabled off,
 * assigns WKWebsiteDataStore.nonPersistentDataStore — a private in-memory store discarded when the
 * view goes away, so YouTube watch history and recommendations start fresh on the next launch.
 * cacheEnabled and incognito={false} use WKWebsiteDataStore.defaultDataStore, which keeps cookies
 * and localStorage (VISITOR_INFO1_LIVE and a signed-in session). useSharedProcessPool keeps the
 * browse and watch slots on one process pool so they share that store. We never store credentials
 * ourselves, and we never clear website data.
 */
export const YOUTUBE_WEBVIEW_PERSISTENCE = {
  incognito: false,
  cacheEnabled: true,
  sharedCookiesEnabled: true,
  useSharedProcessPool: true,
} as const;

/** What WKWebView would send if it were Mobile Safari. YouTube serves its normal mobile layout (incl. its own mini-player) to it. */
export function safariUserAgent(osVersion?: string | number | null): string {
  const raw = String(osVersion ?? "").trim();
  const m = /^(\d+)(?:[._](\d+))?/.exec(raw);
  const major = m ? Number(m[1]) : 18;
  const minor = m && m[2] ? Number(m[2]) : 0;
  const os = `${major}_${minor}`;
  return `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${major}.${minor} Mobile/15E148 Safari/604.1`;
}

export type SiteRequest = { id?: string; q?: string; url?: string; autoplay?: boolean };

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** The page URL for something another part of the app wants to play or search (library, queue, voice, playlists). */
export function siteUrlForRequest(req?: SiteRequest | null): string {
  if (!req) return SITE_HOME;
  if (req.id && VIDEO_ID.test(req.id)) return `${SITE_HOME}/watch?v=${req.id}`;
  if (req.q && req.q.trim()) return `${SITE_HOME}/results?search_query=${encodeURIComponent(req.q.trim())}`;
  if (req.url && /^https:\/\/([a-z0-9-]+\.)*youtube\.com(\/|$)/i.test(req.url)) return req.url;
  return SITE_HOME;
}

const isLanding = (url: string) => {
  try {
    const u = new URL(url);
    return (u.pathname.replace(/\/+$/, "") || "/") === "/" && !u.search && !u.hash;
  } catch {
    return false;
  }
};

/**
 * Opening the YouTube screen again must never reload the page (that would stop the song): the landing just reveals what
 * is already there. A specific watch / search request navigates the existing page.
 */
export function openAction(input: { mounted: boolean; requested: string; currentUrl: string }): "load-first" | "show" | "navigate" {
  if (!input.mounted) return "load-first";
  if (isLanding(input.requested)) return "show";
  if (input.requested === input.currentUrl) return "show";
  return "navigate";
}

export type PageMeta = { videoId?: string; title?: string; artist?: string; artworkUrl?: string; playing?: boolean; url?: string };
export type SiteTrack = { id: string; title: string; channel: string; thumbnail: string };

/** A track only exists once the page knows the video id and a real title (not the bare "YouTube" between pages). */
export function trackFromMeta(meta: PageMeta): SiteTrack | null {
  const id = (meta.videoId ?? "").trim();
  const title = (meta.title ?? "").trim();
  if (!VIDEO_ID.test(id) || !title || title.toLowerCase() === "youtube") return null;
  return { id, title, channel: (meta.artist ?? "").trim(), thumbnail: meta.artworkUrl || `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
}

export type PlayEdge = "none" | "started" | "paused" | "new-track";

/** What a page report means: it began playing (stop radio), paused, or moved on to another video (autoplay / user tap). */
export function playEdge(prev: { id: string; playing: boolean }, next: { id: string; playing: boolean }): PlayEdge {
  if (next.id && next.id !== prev.id && next.playing) return "new-track";
  if (next.playing && !prev.playing) return "started";
  if (!next.playing && prev.playing) return "paused";
  return "none";
}

export const YIELD_GUARD_MS = 2000;

/**
 * Last-chosen-wins guard. After the page was paused for other media (radio, local, car), a stale "playing" report that was
 * already on its way must not restart YouTube and stop what the user just chose.
 */
export function shouldAcceptPagePlaying(input: { pausedByUser: boolean; msSinceYield: number }): boolean {
  if (!input.pausedByUser) return true;
  return input.msSinceYield > YIELD_GUARD_MS;
}

/** Same URL with a start time, so a reloaded page resumes (YouTube honours ?t=). */
export function withStartTime(url: string, seconds: number): string {
  const t = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!t || !/[?&]v=/.test(url)) return url;
  const base = url.replace(/([?&])t=\d+s?&?/, "$1").replace(/[?&]$/, "");
  return `${base}${base.includes("?") ? "&" : "?"}t=${t}`;
}

export const CRASH_WINDOW_MS = 60_000;
export const CRASH_MAX_RELOADS = 3;

export type CrashLog = number[];

/**
 * iOS can kill the WebView's web-content process (memory pressure). Reload the page where it was and resume the time, unless it
 * keeps dying (3 times in a minute), in which case start from YouTube's home so the app never loops.
 */
export function planCrashRecovery(input: { url: string; elapsed: number; userPaused: boolean; log: CrashLog; now: number }): {
  url: string;
  autoplay: boolean;
  log: CrashLog;
  fellBack: boolean;
} {
  const log = [...input.log.filter((t) => input.now - t < CRASH_WINDOW_MS), input.now];
  if (log.length > CRASH_MAX_RELOADS) return { url: SITE_HOME, autoplay: false, log: [], fellBack: true };
  const url = /youtube\.com/i.test(input.url) ? withStartTime(input.url, input.elapsed) : SITE_HOME;
  return { url, autoplay: !input.userPaused, log, fellBack: false };
}

/**
 * "Hey CarVee, play X": after the results page loads, open the first real video result (YouTube's own link on the page).
 * Polls for a few seconds because the mobile site renders results after load. Does nothing on any other page.
 */
export const FIRST_RESULT_SCRIPT = `(function(){try{
if(!/\\/results/.test(location.pathname))return;
var tries=0;var t=setInterval(function(){tries++;
var a=document.querySelector('ytm-video-with-context-renderer a[href*="/watch?v="],ytm-compact-video-renderer a[href*="/watch?v="],a.media-item-thumbnail-container[href*="/watch?v="]');
if(a){clearInterval(t);window.__carveeAllowPause=false;if(typeof a.click==='function')a.click();else location.assign(a.getAttribute('href'));}
else if(tries>40)clearInterval(t)},250);
}catch(e){}})();true;`;

/** YouTube's dark page colour, also used behind the WebView so a page change never flashes white or gray. */
export const SITE_BG = "#0f0f0f";

/**
 * Runs at document start of every page: the html element is dark from the first paint, so a full page load (voice / library request,
 * crash reload) shows dark, never white. Only when the system is dark (CarVee is dark-only), so a light YouTube page is never darkened.
 */
export const SITE_DARK_BG_SCRIPT = `(function(){try{
if(!/(^|\\.)youtube\\.com$/.test(location.hostname))return;
if(!window.matchMedia||!window.matchMedia('(prefers-color-scheme: dark)').matches)return;
function put(){try{
  if(document.getElementById('carvee-dark-bg'))return true;
  var root=document.documentElement;if(!root)return false;
  var s=document.createElement('style');s.id='carvee-dark-bg';s.textContent='html,body{background-color:${SITE_BG}}';
  root.appendChild(s);return true;
}catch(e){return true}}
if(!put()){var mo=new MutationObserver(function(){if(put())mo.disconnect()});mo.observe(document,{childList:true,subtree:true})}
}catch(e){}})();true;`;

/**
 * A library / voice / playlist request for a page. If YouTube's own link to that video is on the page, tap it: that is YouTube's in-page
 * (SPA) navigation, so the song that is playing keeps playing until the new one starts. Otherwise load the URL (a full load stops the old
 * audio the moment the old page goes away, which only happens when nothing on the page links to the video).
 */
export function siteNavigateScript(url: string): string {
  return `try{window.__carveeAllowPause=false;var u=${JSON.stringify(url)};var m=u.match(/[?&]v=([\\w-]{6,20})/);var a=m&&document.querySelector('a[href*="v='+m[1]+'"]');if(a&&typeof a.click==='function')a.click();else location.assign(u)}catch(e){};true;`;
}

/**
 * Back-swipe guard. YouTube's own in-page (SPA) history steps never reach the native load callback; YouTube handles those itself and
 * keeps the video in its mini-player. A back / forward that WOULD reload a whole document (an earlier page from a previous load)
 * destroys the player and the song with it, so while something is playing that one is simply not taken: the swipe does nothing and
 * the audio goes on. Everything else (links, search, other frames, a paused or idle page) follows the normal navigation guard.
 */
export function shouldAllowSiteLoad(input: { allowedByGuard: boolean; navigationType?: string; isTopFrame?: boolean; playing: boolean }): boolean {
  if (!input.allowedByGuard) return false;
  if (input.playing && input.isTopFrame !== false && input.navigationType === "backforward") return false;
  return true;
}
