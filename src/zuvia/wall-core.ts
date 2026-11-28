// "Wall tiles": the start-page tile wall (pure). Built-in tiles come from tiles-core; users add their own, edit, reorder and
// remove them. Tiles are coloured letters or monograms only: never an official logo or a fetched favicon.
import { displayHost, normalizeUrl, resolveOmnibox } from "./omnibox-core.ts";
import { TILES, destinationFor, tileDestination, type Destination, type Tile } from "./tiles-core.ts";
import type { HistoryEntry } from "./history-core.ts";

export const MAX_WALL = 24;

/** Vivid but dark-theme friendly tile colours (white letter on top). */
export const TILE_PALETTE = ["#E5484D", "#F76B15", "#E5A00D", "#30A46C", "#12A594", "#0091FF", "#6E56CF", "#D6409F", "#7EC47C", "#8D8D99"] as const;

export type WallEntry =
  | { id: string; kind: "builtin"; tileId: string }
  | { id: string; kind: "custom"; label: string; url: string; color: string };

export function defaultWall(): WallEntry[] {
  return TILES.map((t) => ({ id: `b-${t.id}`, kind: "builtin" as const, tileId: t.id }));
}

/** One or two capital letters for a tile. "Hot Star" -> "HS", "reddit" -> "R", "" -> "?". */
export function monogram(label: string, fallbackHost = ""): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  const letters = (s: string) => (s.match(/\p{L}|\p{N}/u)?.[0] ?? "").toUpperCase();
  const first = words.length ? letters(words[0]) : "";
  const second = words.length > 1 ? letters(words[1]) : "";
  const m = `${first}${second}`;
  if (m) return m;
  return letters(fallbackHost) || "?";
}

/** Stable colour for a name (same name, same colour; different names spread across the palette). */
export function colorFor(seed: string): string {
  let h = 0;
  for (const ch of seed.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILE_PALETTE[h % TILE_PALETTE.length];
}

export type TileInput = { label: string; address: string; color?: string };
export type TileResult = { ok: true; list: WallEntry[]; id: string } | { ok: false; error: "address" | "full" | "duplicate" | "missing" };

function parseAddress(address: string): string | null {
  const r = resolveOmnibox(address);
  if (!r || r.kind !== "url") return null;
  return normalizeUrl(r.url);
}

const isPaletteColor = (c: unknown): c is string => typeof c === "string" && /^#[0-9A-F]{6}$/i.test(c);

let seq = 0;
export const newWallId = (now = Date.now()) => `c-${now.toString(36)}-${(seq++).toString(36)}`;

export function addCustomTile(list: WallEntry[], input: TileInput, id = newWallId()): TileResult {
  if (list.length >= MAX_WALL) return { ok: false, error: "full" };
  const url = parseAddress(input.address);
  if (!url) return { ok: false, error: "address" };
  if (list.some((e) => e.kind === "custom" && e.url === url)) return { ok: false, error: "duplicate" };
  const label = input.label.trim() || displayHost(url);
  const color = isPaletteColor(input.color) ? input.color : colorFor(label);
  return { ok: true, id, list: [...list, { id, kind: "custom", label: label.slice(0, 24), url, color }] };
}

export function editCustomTile(list: WallEntry[], id: string, input: TileInput): TileResult {
  const cur = list.find((e) => e.id === id);
  if (!cur || cur.kind !== "custom") return { ok: false, error: "missing" };
  const url = parseAddress(input.address);
  if (!url) return { ok: false, error: "address" };
  if (list.some((e) => e.id !== id && e.kind === "custom" && e.url === url)) return { ok: false, error: "duplicate" };
  const label = (input.label.trim() || displayHost(url)).slice(0, 24);
  const color = isPaletteColor(input.color) ? input.color : cur.color;
  return { ok: true, id, list: list.map((e) => (e.id === id ? { id, kind: "custom" as const, label, url, color } : e)) };
}

export function removeWallEntry(list: WallEntry[], id: string): WallEntry[] {
  return list.filter((e) => e.id !== id);
}

/** Move one tile by `delta` places (negative = earlier). Clamped; unknown id changes nothing. */
export function moveWallEntry(list: WallEntry[], id: string, delta: number): WallEntry[] {
  const from = list.findIndex((e) => e.id === id);
  if (from < 0) return list;
  const to = Math.max(0, Math.min(list.length - 1, from + delta));
  if (to === from) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function normalizeWall(raw: unknown): WallEntry[] {
  if (!Array.isArray(raw)) return defaultWall();
  const out: WallEntry[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id || seen.has(r.id)) continue;
    if (r.kind === "builtin" && typeof r.tileId === "string" && TILES.some((t) => t.id === r.tileId) && !out.some((x) => x.kind === "builtin" && x.tileId === r.tileId)) {
      out.push({ id: r.id, kind: "builtin", tileId: r.tileId });
    } else if (r.kind === "custom" && typeof r.url === "string" && typeof r.label === "string") {
      const url = parseAddress(r.url);
      if (!url) continue;
      out.push({ id: r.id, kind: "custom", label: r.label.slice(0, 24) || displayHost(url), url, color: isPaletteColor(r.color) ? r.color : colorFor(r.label) });
    } else continue;
    seen.add(r.id);
    if (out.length >= MAX_WALL) break;
  }
  return out;
}

export type ResolvedTile = { id: string; label: string; letter: string; color: string; url: string; destination: Destination; builtin: boolean; hint: string | null };

export function resolveWallEntry(e: WallEntry): ResolvedTile | null {
  if (e.kind === "builtin") {
    const t: Tile | undefined = TILES.find((x) => x.id === e.tileId);
    if (!t) return null;
    return { id: e.id, label: t.label, letter: t.letter, color: t.color, url: t.url, destination: tileDestination(t), builtin: true, hint: t.kind === "drm-app" ? `Opens the ${t.label} app` : null };
  }
  return { id: e.id, label: e.label, letter: monogram(e.label, displayHost(e.url)), color: e.color, url: e.url, destination: destinationFor(e.url), builtin: false, hint: null };
}

export type MostVisitedItem = { host: string; url: string; title: string; count: number; letter: string; color: string };

/** The pages visited most (by site), from Browsing History. Ties go to the most recent visit. Empty when history is off or empty. */
export function mostVisited(history: HistoryEntry[], limit = 4): MostVisitedItem[] {
  const by = new Map<string, { count: number; last: number; url: string; title: string }>();
  for (const h of history) {
    let origin: string;
    try {
      origin = new URL(h.url).origin;
    } catch {
      continue;
    }
    if (!/^https?:/i.test(origin)) continue;
    const host = displayHost(h.url);
    const cur = by.get(host);
    if (!cur) by.set(host, { count: 1, last: h.visitedAt, url: origin, title: h.title });
    else {
      cur.count += 1;
      if (h.visitedAt > cur.last) {
        cur.last = h.visitedAt;
        if (h.title && h.title !== host) cur.title = h.title;
      }
    }
  }
  return [...by.entries()]
    .sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)
    .slice(0, Math.max(0, limit))
    .map(([host, v]) => ({ host, url: v.url, title: v.title || host, count: v.count, letter: monogram("", host), color: colorFor(host) }));
}

/** Lighten (amount > 0) or darken (amount < 0) a #RRGGBB colour. Used for the tile gradient. */
export function shadeHex(hex: string, amount: number): string {
  const m = /^#([0-9A-F]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1).toUpperCase()}`;
}

export const TILE_ERRORS: Record<"address" | "full" | "duplicate" | "missing", string> = {
  address: "Enter a website address, like example.com",
  full: `The wall is full (${MAX_WALL} tiles). Remove one first.`,
  duplicate: "You already have a tile for that site.",
  missing: "That tile no longer exists.",
};
