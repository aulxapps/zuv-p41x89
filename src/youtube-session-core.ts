// Pure logic for resuming the last YouTube page in the in-app browser (no React Native imports;
// unit-tested with `node --test`).
//
// YouTube's own site (m.youtube.com) holds signed-in cookies and signed-out guest state
// (e.g. VISITOR_INFO1_LIVE) in WKWebView's default data store. This module only decides which
// URL to open and how to remember it. It never clears website data.

export const YOUTUBE_HOME = "https://m.youtube.com";
export const YOUTUBE_SESSION_KEY = "youtube_session_v1";

export type YoutubeSession = { url: string; position: number; at: number };

const hostOf = (url: string) => (url.match(/^https?:\/\/([^/:?#]+)/i)?.[1] ?? "").toLowerCase();
const hostIs = (h: string, d: string) => h === d || h.endsWith(`.${d}`);

export function isYoutubeUrl(url: string): boolean {
  if (!/^https:\/\//i.test(url)) return false;
  const h = hostOf(url);
  return hostIs(h, "youtube.com") || hostIs(h, "youtu.be") || hostIs(h, "youtube-nocookie.com");
}

// The YouTube "home" landing (no video / search / channel path) — opening this should resume the last session.
export function isYoutubeLanding(url: string): boolean {
  if (!isYoutubeUrl(url)) return false;
  try {
    const u = new URL(url);
    const path = (u.pathname || "/").replace(/\/+$/, "") || "/";
    return path === "/" && !u.searchParams.get("v") && !u.searchParams.get("q") && !u.hash;
  } catch {
    return false;
  }
}

export function youtubeVideoId(url: string): string | null {
  if (!isYoutubeUrl(url)) return null;
  const m = url.match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{6,20})/);
  return m ? m[1] : null;
}

export function parseYoutubeSession(raw: string | null | undefined): YoutubeSession | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<YoutubeSession>;
    if (!v || typeof v.url !== "string" || !isYoutubeUrl(v.url)) return null;
    const position = Number.isFinite(v.position) ? Math.max(0, Math.floor(Number(v.position))) : 0;
    const at = Number.isFinite(v.at) ? Number(v.at) : 0;
    return { url: v.url, position, at };
  } catch {
    return null;
  }
}

export function serializeYoutubeSession(session: YoutubeSession): string {
  return JSON.stringify({ url: session.url, position: Math.max(0, Math.floor(session.position)), at: session.at });
}

// If the user asked for YouTube's landing page (or an empty request), reopen the last YouTube URL.
// A specific watch / search / channel URL always wins.
export function resumeYoutubeUrl(session: YoutubeSession | null, requested: string): string {
  const req = (requested || "").trim();
  if (req && isYoutubeUrl(req) && !isYoutubeLanding(req)) return req;
  if (session && isYoutubeUrl(session.url)) return session.url;
  if (req && isYoutubeUrl(req)) return YOUTUBE_HOME;
  return req || YOUTUBE_HOME;
}

// Attach a resume point for the same video (`t=` seconds). Leaves non-watch URLs unchanged.
export function applyYoutubePosition(url: string, position: number): string {
  const t = Math.floor(position);
  const id = youtubeVideoId(url);
  if (!id || t < 1) return url;
  try {
    const u = new URL(url);
    u.searchParams.delete("t");
    u.searchParams.delete("start");
    u.searchParams.set("t", `${t}`);
    return u.toString();
  } catch {
    return url;
  }
}

// Persist a clean URL (no resume `t=`) plus any already-known position for this video.
export function sessionAfterNav(prev: YoutubeSession | null, url: string, now = Date.now()): YoutubeSession | null {
  if (!isYoutubeUrl(url)) return prev;
  let clean = url;
  try {
    const u = new URL(url);
    u.searchParams.delete("t");
    u.searchParams.delete("start");
    clean = u.toString();
  } catch {
    clean = url;
  }
  const same = prev && youtubeVideoId(prev.url) && youtubeVideoId(prev.url) === youtubeVideoId(clean);
  return { url: clean, position: same ? prev.position : 0, at: now };
}

export function sessionAfterTime(prev: YoutubeSession | null, url: string, position: number, now = Date.now()): YoutubeSession | null {
  if (!isYoutubeUrl(url) || !Number.isFinite(position) || position < 1) return prev;
  const base = sessionAfterNav(prev, url, now);
  if (!base) return prev;
  return { ...base, position: Math.floor(position), at: now };
}

export function startingYoutubeUrl(session: YoutubeSession | null, requested: string): string {
  const url = resumeYoutubeUrl(session, requested);
  if (!session) return url;
  if (youtubeVideoId(url) && youtubeVideoId(session.url) === youtubeVideoId(url)) {
    return applyYoutubePosition(url, session.position);
  }
  // Resuming the exact last URL (including a search or channel page).
  if (session.url === url || isYoutubeLanding(requested) || !requested) {
    return applyYoutubePosition(url, session.position);
  }
  return url;
}

export function isImmersiveBrowserChrome(chrome?: string | string[] | null): boolean {
  const v = Array.isArray(chrome) ? chrome[0] : chrome;
  return v === "0" || v === "off" || v === "false";
}

/** In-app YouTube: persistent WebView, no address bar / shortcut tabs / browser toolbar. */
export function youtubeBrowserParams(url = YOUTUBE_HOME): { url: string; name: string; ink: string; chrome: string } {
  return { url: url || YOUTUBE_HOME, name: "YouTube", ink: "#FF3355", chrome: "0" };
}

/**
 * Open CarVee's YouTube (the pre-warmed page at the root). The /youtube route does not animate a screen of its own: the page
 * slides / fades in over Home on the UI thread, so there is no blank screen or jump first.
 */
export function youtubeSiteRoute(url = YOUTUBE_HOME) {
  return { pathname: "/youtube" as const, params: { url: url || YOUTUBE_HOME } };
}

export function youtubeBrowserRoute(url = YOUTUBE_HOME) {
  return { pathname: "/browser" as const, params: youtubeBrowserParams(url) };
}

