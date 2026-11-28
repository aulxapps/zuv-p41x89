// Browsing History. Pure list operations; honours the "Browsing History" privacy switch.
import { isHttpUrl, normalizeUrl } from "./omnibox-core.ts";

export type HistoryEntry = { id: string; url: string; title: string; visitedAt: number };
export const MAX_HISTORY = 1000;

/** `enabled` is the Settings > Privacy > Browsing History switch: when off, nothing is recorded. */
export function recordVisit(list: HistoryEntry[], visit: { url: string; title: string }, opts: { enabled: boolean; now: number }): HistoryEntry[] {
  if (!opts.enabled || !isHttpUrl(visit.url)) return list;
  const key = normalizeUrl(visit.url);
  const top = list[0];
  if (top && normalizeUrl(top.url) === key) {
    // the same page reporting again (title arrived late, reload): update in place, never a duplicate row
    const title = visit.title.trim() || top.title;
    if (title === top.title && opts.now - top.visitedAt < 1000) return list;
    return [{ ...top, title, visitedAt: opts.now }, ...list.slice(1)];
  }
  const title = visit.title.trim() || new URL(visit.url).hostname.replace(/^www\./, "");
  const next: HistoryEntry = { id: `h${opts.now.toString(36)}${list.length.toString(36)}`, url: visit.url, title, visitedAt: opts.now };
  return [next, ...list].slice(0, MAX_HISTORY);
}

export function removeEntry(list: HistoryEntry[], id: string): HistoryEntry[] {
  return list.filter((h) => h.id !== id);
}

export function clearHistory(): HistoryEntry[] {
  return [];
}

export type HistoryGroup = { label: string; entries: HistoryEntry[] };

const DAY = 86_400_000;

/** Today / Yesterday / "Mon 24 Nov" groups, newest first. `tzOffsetMin` = minutes east of UTC (Adelaide = 630). */
export function groupByDay(list: HistoryEntry[], now: number, tzOffsetMin = 0): HistoryGroup[] {
  const local = (t: number) => t + tzOffsetMin * 60_000;
  const dayOf = (t: number) => Math.floor(local(t) / DAY);
  const today = dayOf(now);
  const groups: HistoryGroup[] = [];
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (const e of [...list].sort((a, b) => b.visitedAt - a.visitedAt)) {
    const d = dayOf(e.visitedAt);
    const label =
      d === today
        ? "Today"
        : d === today - 1
          ? "Yesterday"
          : (() => {
              const dt = new Date(local(e.visitedAt));
              return `${names[dt.getUTCDay()]} ${dt.getUTCDate()} ${months[dt.getUTCMonth()]}`;
            })();
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.entries.push(e);
    else groups.push({ label, entries: [e] });
  }
  return groups;
}

export function normalizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (const r of raw) {
    if (r && typeof r === "object" && typeof (r as any).url === "string" && isHttpUrl((r as any).url)) {
      const h = r as Partial<HistoryEntry>;
      out.push({ id: String(h.id ?? `h${out.length}`), url: h.url as string, title: String(h.title ?? ""), visitedAt: Number(h.visitedAt) || 0 });
    }
  }
  return out.slice(0, MAX_HISTORY);
}
