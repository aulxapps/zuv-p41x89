// The "Search or enter website" bar: turns what the user typed into a page to load. Pure.
import { SEARCH_ENGINE_URL } from "./config.ts";

export type OmniboxResult = { kind: "url" | "search"; url: string };

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const SAFE_SCHEMES = new Set(["http", "https"]);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/;
const HOSTLIKE = /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,})(:\d+)?([/?#].*)?$/i;

export function searchUrl(query: string, engine: string = SEARCH_ENGINE_URL): string {
  return engine + encodeURIComponent(query.trim());
}

/** null for an empty box. javascript:, data:, file: and other schemes are never loaded: they become a search. */
export function resolveOmnibox(input: string, engine: string = SEARCH_ENGINE_URL): OmniboxResult | null {
  const text = (input ?? "").trim();
  if (!text) return null;
  const m = SCHEME.exec(text);
  const isHostPort = m && /^[a-z0-9.-]+:\d+/i.test(text); // "localhost:3000" looks like a scheme, is a host
  if (m && !isHostPort) {
    if (SAFE_SCHEMES.has(m[1].toLowerCase()) && /^https?:\/\/[^\s/]+/i.test(text)) return { kind: "url", url: text };
    return { kind: "search", url: searchUrl(text, engine) };
  }
  if (!/\s/.test(text) && (HOSTLIKE.test(text) || IPV4.test(text))) {
    const local = /^(localhost|\d{1,3}(\.\d{1,3}){3})/i.test(text);
    return { kind: "url", url: (local ? "http://" : "https://") + text };
  }
  return { kind: "search", url: searchUrl(text, engine) };
}

/** Short label for the address bar: host without "www.", or the search words for a search page. */
export function displayHost(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s/]+/i.test(url ?? "");
}

/** Stable form used to compare pages (bookmarks, history): no fragment, no trailing slash, lower-case host. */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    let s = u.toString();
    if (s.endsWith("/") && u.pathname === "/" && !u.search) s = s.slice(0, -1);
    return s;
  } catch {
    return (url ?? "").trim();
  }
}
