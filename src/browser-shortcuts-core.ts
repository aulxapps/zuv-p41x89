// Pure logic for the browser's shortcut row and the "can this go on the car screen?" decision (no React Native imports;
// unit-tested with `node --test`).

export type Shortcut = { id: string; title: string; url: string; custom?: boolean };

// Default row, in the order the owner listed them. All are https landing pages; none is opened outside the in-app browser.
export const DEFAULT_SHORTCUTS: Shortcut[] = [
  { id: "youtube", title: "YouTube", url: "https://m.youtube.com" },
  { id: "netflix", title: "Netflix", url: "https://www.netflix.com" },
  { id: "prime", title: "Prime Video", url: "https://www.primevideo.com" },
  { id: "disney", title: "Disney+", url: "https://www.disneyplus.com" },
  { id: "stan", title: "Stan", url: "https://www.stan.com.au" },
  { id: "binge", title: "Binge", url: "https://binge.com.au" },
  { id: "kayo", title: "Kayo", url: "https://kayosports.com.au" },
  { id: "9now", title: "9Now", url: "https://www.9now.com.au" },
  { id: "7plus", title: "7plus", url: "https://7plus.com.au" },
  { id: "10play", title: "10 Play", url: "https://10play.com.au" },
  { id: "iview", title: "ABC iview", url: "https://iview.abc.net.au" },
  { id: "sbs", title: "SBS On Demand", url: "https://www.sbs.com.au/ondemand" },
];

export type ShortcutState = { removed: string[]; custom: Shortcut[] };
export const EMPTY_SHORTCUTS: ShortcutState = { removed: [], custom: [] };

export function shortcutList(state: ShortcutState): Shortcut[] {
  return [...DEFAULT_SHORTCUTS.filter((s) => !state.removed.includes(s.id)), ...state.custom];
}

const norm = (u: string) => u.replace(/\/+$/, "").toLowerCase();

export function addShortcut(state: ShortcutState, title: string, url: string, now = Date.now()): ShortcutState {
  if (!/^https?:\/\//i.test(url)) return state;
  if (shortcutList(state).some((s) => norm(s.url) === norm(url))) return state;
  const clean = title.trim() || (url.match(/^https?:\/\/(?:www\.)?([^/]+)/i)?.[1] ?? url);
  // A default that was removed and is added again simply comes back.
  const def = DEFAULT_SHORTCUTS.find((s) => norm(s.url) === norm(url));
  if (def) return { ...state, removed: state.removed.filter((id) => id !== def.id) };
  return { ...state, custom: [...state.custom, { id: `c${now}`, title: clean.slice(0, 24), url, custom: true }] };
}

export function removeShortcut(state: ShortcutState, id: string): ShortcutState {
  if (DEFAULT_SHORTCUTS.some((s) => s.id === id)) return state.removed.includes(id) ? state : { ...state, removed: [...state.removed, id] };
  return { ...state, custom: state.custom.filter((s) => s.id !== id) };
}

export const hasShortcut = (state: ShortcutState, url: string) => shortcutList(state).some((s) => norm(s.url) === norm(url));

// ---- What may go on the car screen ---------------------------------------------------------------------------------

const DRM_HOSTS = [
  "netflix.com", "primevideo.com", "amazon.", "disneyplus.com", "stan.com.au", "binge.com.au", "kayosports.com.au",
  "9now.com.au", "7plus.com.au", "10play.com.au", "iview.abc.net.au", "sbs.com.au", "hulu.com", "max.com", "hbomax.com",
  "paramountplus.com", "apple.com", "tv.apple.com",
];
export const hostOf = (url: string) => (url.match(/^https?:\/\/([^/:?#]+)/i)?.[1] ?? "").toLowerCase();
const hostIs = (h: string, d: string) => h === d || h.endsWith(`.${d}`) || (d.endsWith(".") && h.includes(d));

// "direct": a plain https media file / HLS playlist AVPlayer can open (CarPlay video path, no DRM involved).
// "youtube": YouTube cannot be played natively (its terms); "drm": a streaming service that protects its video with
// FairPlay / Widevine (never sent to the car, no workaround); "page": any other web page.
export type CarKind = "direct" | "youtube" | "drm" | "page";
export function carKind(url: string): CarKind {
  const h = hostOf(url);
  if (!h) return "page";
  if (hostIs(h, "youtube.com") || hostIs(h, "youtu.be") || hostIs(h, "youtube-nocookie.com")) return "youtube";
  if (DRM_HOSTS.some((d) => hostIs(h, d))) return "drm";
  if (/^https:\/\//i.test(url) && /\.(mp4|m4v|mov|m3u8)$/i.test(url.split(/[?#]/)[0])) return "direct";
  return "page";
}

// The browser injects the YouTube visibility override into every frame, but it only acts on YouTube hosts: other sites
// keep their own behaviour (and may pause themselves in the background, which is their choice).
export function scopedVisibilityScript(inner: string): string {
  return `(function(){try{var h=location.hostname;if(!/(^|\\.)youtube(-nocookie)?\\.com$/.test(h))return;}catch(e){return}\n${inner}\n})();true;`;
}
