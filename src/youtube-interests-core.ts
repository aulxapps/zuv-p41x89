// Pure logic for on-device YouTube Smart Picks (no React Native, no API keys).
// Interests come only from searches and videos the user opened in CarVee's YouTube WebView.

export const YOUTUBE_INTERESTS_KEY = "carvee.youtube.interests_v1";
export const YOUTUBE_INTEREST_PICKS_KEY = "carvee.youtube.interest_picks_v1";
export const QUICK_FIVE_SECONDS = 5 * 60;
export const SMART_PICKS_EMPTY_PROMPT = "Search on YouTube to get Smart Picks";

const MAX_SEARCHES = 50;
const MAX_WATCHES = 100;
const MAX_QUERY_PICKS = 16;

export type YoutubeSearchRec = { query: string; at: number; count: number };
export type YoutubeWatchRec = {
  id: string;
  title: string;
  channel?: string;
  thumbnail?: string;
  duration?: number | null;
  at: number;
};
export type YoutubeInterests = { searches: YoutubeSearchRec[]; watches: YoutubeWatchRec[] };

export type InterestPick = {
  id: string;
  title: string;
  channel?: string;
  thumbnail?: string | null;
  duration?: number | null;
  source: "youtube";
  url: string;
  query?: string;
  watched?: boolean;
  short?: boolean;
};

export const emptyYoutubeInterests = (): YoutubeInterests => ({ searches: [], watches: [] });

const hostOf = (url: string) => (url.match(/^https?:\/\/([^/:?#]+)/i)?.[1] ?? "").toLowerCase();
const isYtHost = (h: string) => h === "youtube.com" || h.endsWith(".youtube.com") || h === "youtu.be" || h === "youtube-nocookie.com" || h.endsWith(".youtube-nocookie.com");

export function isYoutubeHttps(url: string): boolean {
  return /^https:\/\//i.test((url || "").trim());
}

export function youtubeSearchQueryFromUrl(url: string): string | null {
  if (!isYoutubeHttps(url) || !isYtHost(hostOf(url))) return null;
  try {
    const u = new URL(url);
    const path = (u.pathname || "/").replace(/\/+$/, "") || "/";
    if (path !== "/results" && path !== "/search") return null;
    const raw = u.searchParams.get("search_query") || u.searchParams.get("q") || "";
    return normalizeQuery(raw);
  } catch {
    return null;
  }
}

export function youtubeWatchFromUrl(url: string, title?: string): { id: string; title: string; short: boolean } | null {
  if (!isYoutubeHttps(url) || !isYtHost(hostOf(url))) return null;
  const short = /\/shorts\//i.test(url);
  const m = url.match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{6,20})/);
  if (!m) return null;
  const cleaned = cleanVideoTitle(title || "");
  return { id: m[1], title: cleaned, short };
}

export function normalizeQuery(raw: string): string | null {
  const q = (raw || "").replace(/\+/g, " ").replace(/\s+/g, " ").trim();
  if (q.length < 2) return null;
  return q.slice(0, 80);
}

export function cleanVideoTitle(title: string): string {
  return (title || "")
    .replace(/^\(\d+\)\s*/, "")
    .replace(/\s*-\s*YouTube$/i, "")
    .trim();
}

const TITLE_NOISE =
  /\b(official|music|video|audio|lyrics?|lyrical|visuali[sz]er|4k|hd|hq|mv|m\/v|full\s+song|new\s+\w+\s+songs?(\s+\d{4})?|latest\s+\w+\s+songs?(\s+\d{4})?)\b/gi;

/**
 * A short, one-line search phrase for a played song, like a person's own YouTube search: "song artist", lower case.
 * "SNAKE (Official Music Video) Cheema Y | Gur Sidhu | New Punjabi Song 2024" -> "snake cheema y";
 * "Luis Fonsi - Despacito ft. Daddy Yankee" -> "despacito luis fonsi". Without "Artist - Song" the channel is added
 * (VEVO / "- Topic" / Official / Music removed) unless the title already names it.
 */
export function shortSongQuery(title: string, channel?: string): string {
  let t = cleanVideoTitle(title || "")
    .replace(/[\[({【「][^\])}】」]*[\])}】」]/g, " ")
    .split(/\s[|｜]\s?|\s\/\/\s|#/)[0]
    .replace(/\s+(ft\.?|feat\.?|featuring)\s.*$/i, "");
  let song = t;
  let artist = "";
  const dash = t.split(/\s[-–—]\s/);
  if (dash.length >= 2) {
    artist = dash[0];
    song = dash.slice(1).join(" ");
  } else if (channel) {
    artist = channel
      .replace(/\s*-\s*topic$/i, "")
      .replace(/vevo$/i, "")
      .replace(/\b(official|music|records?|channel)\b/gi, " ");
  }
  const tidy = (x: string) => x.replace(TITLE_NOISE, " ").replace(/["“”'‘’]/g, "").replace(/[^\p{L}\p{N}&.\s-]/gu, " ").replace(/(^|\s)-+|-+(\s|$)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  song = tidy(song);
  artist = tidy(artist);
  let q = artist && !song.includes(artist) ? `${song} ${artist}` : song || artist;
  if (!q) q = tidy(cleanVideoTitle(title || ""));
  if (q.length > 40) q = q.slice(0, 41).replace(/\s+\S*$/, "");
  return q.trim();
}

export function parseDurationText(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = String(text).trim();
  if (!t) return null;
  const parts = t.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 1 && t.endsWith("s")) return Number(t.slice(0, -1)) || null;
  return null;
}

export function isQuickFive(pick: { duration?: number | null; short?: boolean }): boolean {
  if (typeof pick.duration === "number" && Number.isFinite(pick.duration) && pick.duration > 0) {
    return pick.duration <= QUICK_FIVE_SECONDS;
  }
  return !!pick.short;
}

export function parseYoutubeInterests(raw: unknown): YoutubeInterests {
  const empty = emptyYoutubeInterests();
  if (!raw || typeof raw !== "object") return empty;
  const obj = raw as Partial<YoutubeInterests>;
  const searches: YoutubeSearchRec[] = [];
  if (Array.isArray(obj.searches)) {
    for (const s of obj.searches) {
      if (!s || typeof s.query !== "string") continue;
      const query = normalizeQuery(s.query);
      if (!query) continue;
      searches.push({
        query,
        at: Number.isFinite(s.at) ? Number(s.at) : 0,
        count: Math.max(1, Math.floor(Number(s.count) || 1)),
      });
      if (searches.length >= MAX_SEARCHES) break;
    }
  }
  const watches: YoutubeWatchRec[] = [];
  if (Array.isArray(obj.watches)) {
    for (const w of obj.watches) {
      if (!w || typeof w.id !== "string" || !/^[A-Za-z0-9_-]{6,20}$/.test(w.id)) continue;
      const title = cleanVideoTitle(String(w.title || ""));
      if (!title) continue;
      watches.push({
        id: w.id,
        title,
        channel: typeof w.channel === "string" && w.channel.trim() ? w.channel.trim() : undefined,
        thumbnail: typeof w.thumbnail === "string" && /^https:\/\//i.test(w.thumbnail) ? w.thumbnail : undefined,
        duration: typeof w.duration === "number" && w.duration > 0 ? Math.floor(w.duration) : null,
        at: Number.isFinite(w.at) ? Number(w.at) : 0,
      });
      if (watches.length >= MAX_WATCHES) break;
    }
  }
  return { searches, watches };
}

export function hasYoutubeInterests(state: YoutubeInterests): boolean {
  return state.searches.length > 0 || state.watches.length > 0;
}

export function rememberYoutubeActivity(
  state: YoutubeInterests,
  url: string,
  title?: string,
  extra?: { duration?: number; channel?: string; thumbnail?: string },
  now = Date.now(),
): YoutubeInterests {
  const query = youtubeSearchQueryFromUrl(url);
  const watch = youtubeWatchFromUrl(url, title);
  let searches = state.searches;
  let watches = state.watches;
  if (query) {
    const existing = searches.find((s) => s.query.toLowerCase() === query.toLowerCase());
    if (existing) {
      searches = [{ query: existing.query, at: now, count: existing.count + 1 }, ...searches.filter((s) => s !== existing)];
    } else {
      searches = [{ query, at: now, count: 1 }, ...searches].slice(0, MAX_SEARCHES);
    }
  }
  if (watch) {
    const prev = watches.find((w) => w.id === watch.id);
    const nextTitle = watch.title && !looksLikeGenericTitle(watch.title) ? watch.title : prev?.title || watch.title;
    if (!nextTitle) {
      // ignore untitled watches
    } else {
      const rec: YoutubeWatchRec = {
        id: watch.id,
        title: nextTitle,
        channel: (extra?.channel || prev?.channel || "").trim() || undefined,
        thumbnail: httpsOr(extra?.thumbnail, prev?.thumbnail),
        duration:
          typeof extra?.duration === "number" && extra.duration > 0
            ? Math.floor(extra.duration)
            : prev?.duration ?? null,
        at: now,
      };
      watches = [rec, ...watches.filter((w) => w.id !== watch.id)].slice(0, MAX_WATCHES);
    }
  }
  return { searches, watches };
}

function looksLikeGenericTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  return !t || t === "youtube" || t === "youTube music".toLowerCase();
}

function httpsOr(a?: string, b?: string): string | undefined {
  if (a && /^https:\/\//i.test(a)) return a;
  if (b && /^https:\/\//i.test(b)) return b;
  return undefined;
}

// Queries we are allowed to look up: the user's own search phrases first, then titles of videos they watched.
// Never invents trending / generic topics they didn't search or watch.
export function topInterestQueries(state: YoutubeInterests, limit = 5, now = Date.now()): string[] {
  const scored = state.searches.map((s) => {
    const ageDays = Math.max(0, (now - (s.at || 0)) / 86_400_000);
    const recency = 1 / (1 + ageDays);
    return { query: s.query, score: s.count * 2 + recency * 3, at: s.at };
  });
  scored.sort((a, b) => b.score - a.score || b.at - a.at);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of scored) {
    const key = s.query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s.query);
    if (out.length >= limit) return out;
  }
  for (const w of state.watches) {
    // A watched song is looked up the way a person types it ("snake cheema y"), never as its full video title: the hidden
    // lookup page shares YouTube's cookies, so whatever it searches shows in YouTube's own search history.
    const q = normalizeQuery(shortSongQuery(w.title, w.channel));
    if (!q || looksLikeGenericTitle(q)) continue;
    const key = q.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= limit) break;
  }
  return out;
}

export function watchToPick(w: YoutubeWatchRec): InterestPick {
  return {
    id: w.id,
    title: w.title,
    channel: w.channel,
    thumbnail: w.thumbnail ?? `https://i.ytimg.com/vi/${w.id}/hqdefault.jpg`,
    duration: w.duration ?? null,
    source: "youtube",
    url: `https://m.youtube.com/watch?v=${encodeURIComponent(w.id)}`,
    watched: true,
  };
}

export function youtubeSearchUrl(query: string): string {
  return `https://m.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export type ExtractedVideo = {
  id?: string;
  title?: string;
  channel?: string;
  thumbnail?: string;
  durationText?: string;
  duration?: number;
  short?: boolean;
};

export function normalizeExtractedVideos(raw: unknown, query?: string): InterestPick[] {
  if (!Array.isArray(raw)) return [];
  const out: InterestPick[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const v = item as ExtractedVideo;
    const id = typeof v.id === "string" && /^[A-Za-z0-9_-]{6,20}$/.test(v.id) ? v.id : "";
    const title = cleanVideoTitle(String(v.title || ""));
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const duration = typeof v.duration === "number" && v.duration > 0 ? Math.floor(v.duration) : parseDurationText(v.durationText);
    const thumb = typeof v.thumbnail === "string" && /^https:\/\//i.test(v.thumbnail) ? v.thumbnail : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    out.push({
      id,
      title,
      channel: typeof v.channel === "string" && v.channel.trim() ? v.channel.trim() : undefined,
      thumbnail: thumb,
      duration,
      source: "youtube",
      url: `https://m.youtube.com/watch?v=${encodeURIComponent(id)}`,
      query,
      short: !!v.short,
    });
    if (out.length >= MAX_QUERY_PICKS) break;
  }
  return out;
}

export function parseExtractMessage(raw: string): { type: string; videos: InterestPick[]; query?: string; url?: string } | null {
  try {
    const msg = JSON.parse(raw);
    if (!msg || msg.type !== "yt-search-results") return null;
    const url = typeof msg.url === "string" ? msg.url : "";
    const query = youtubeSearchQueryFromUrl(url) || (typeof msg.query === "string" ? normalizeQuery(msg.query) : null) || undefined;
    return { type: msg.type, videos: normalizeExtractedVideos(msg.videos, query), query, url };
  } catch {
    return null;
  }
}

export function buildSmartPicks(
  state: YoutubeInterests,
  relatedByQuery: Record<string, InterestPick[]>,
  limit = 16,
): { picks: InterestPick[]; quick: InterestPick[]; queries: string[] } {
  const queries = topInterestQueries(state);
  const seen = new Set<string>();
  const picks: InterestPick[] = [];
  const push = (list: InterestPick[], item: InterestPick) => {
    if (!item.id || seen.has(item.id)) return;
    seen.add(item.id);
    list.push(item);
  };
  for (const w of state.watches) push(picks, watchToPick(w));
  for (const q of queries) {
    for (const v of relatedByQuery[q] || relatedByQuery[q.toLowerCase()] || []) {
      push(picks, { ...v, query: q });
      if (picks.length >= limit) break;
    }
    if (picks.length >= limit) break;
  }
  const quick: InterestPick[] = [];
  const qSeen = new Set<string>();
  const consider = (item: InterestPick) => {
    if (!isQuickFive(item) || qSeen.has(item.id)) return;
    qSeen.add(item.id);
    quick.push(item);
  };
  // Prefer short related videos for the interest queries, then short watched videos.
  for (const q of queries) {
    for (const v of relatedByQuery[q] || relatedByQuery[q.toLowerCase()] || []) consider(v);
  }
  for (const w of state.watches) consider(watchToPick(w));
  return { picks: picks.slice(0, limit), quick: quick.slice(0, limit), queries };
}
