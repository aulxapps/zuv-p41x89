// Bookmarks. Pure list operations; the store (stores.ts) persists the result.
import { isHttpUrl, normalizeUrl } from "./omnibox-core.ts";

export type Bookmark = { id: string; title: string; url: string; addedAt: number };
export const MAX_BOOKMARKS = 500;

export function addBookmark(list: Bookmark[], input: { title: string; url: string }, now: number): Bookmark[] {
  if (!isHttpUrl(input.url)) return list;
  const key = normalizeUrl(input.url);
  const existing = list.find((b) => normalizeUrl(b.url) === key);
  if (existing) return list; // already saved
  const title = (input.title || "").trim() || new URL(input.url).hostname.replace(/^www\./, "");
  const next: Bookmark = { id: `b${now.toString(36)}${list.length.toString(36)}`, title, url: input.url, addedAt: now };
  return [next, ...list].slice(0, MAX_BOOKMARKS);
}

export function removeBookmark(list: Bookmark[], id: string): Bookmark[] {
  return list.filter((b) => b.id !== id);
}

export function isBookmarked(list: Bookmark[], url: string): boolean {
  const key = normalizeUrl(url);
  return list.some((b) => normalizeUrl(b.url) === key);
}

export function renameBookmark(list: Bookmark[], id: string, title: string): Bookmark[] {
  const t = title.trim();
  if (!t) return list;
  return list.map((b) => (b.id === id ? { ...b, title: t } : b));
}

export function normalizeBookmarks(raw: unknown): Bookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: Bookmark[] = [];
  for (const r of raw) {
    if (r && typeof r === "object" && typeof (r as any).url === "string" && isHttpUrl((r as any).url)) {
      const b = r as Partial<Bookmark>;
      out.push({ id: String(b.id ?? `b${out.length}`), title: String(b.title ?? ""), url: b.url as string, addedAt: Number(b.addedAt) || 0 });
    }
  }
  return out.slice(0, MAX_BOOKMARKS);
}
