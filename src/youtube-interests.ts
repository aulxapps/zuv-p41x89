import { useEffect, useSyncExternalStore } from "react";

import { storage } from "@/src/utils/storage";
import {
  InterestPick,
  YOUTUBE_INTERESTS_KEY,
  YOUTUBE_INTEREST_PICKS_KEY,
  YoutubeInterests,
  buildSmartPicks,
  emptyYoutubeInterests,
  hasYoutubeInterests,
  parseYoutubeInterests,
  rememberYoutubeActivity,
  topInterestQueries,
} from "@/src/youtube-interests-core";

export {
  SMART_PICKS_EMPTY_PROMPT,
  hasYoutubeInterests,
  isQuickFive,
  topInterestQueries,
  youtubeSearchUrl,
  type InterestPick,
  type YoutubeInterests,
} from "@/src/youtube-interests-core";

type PicksCache = { at: number; byQuery: Record<string, InterestPick[]> };

let interests: YoutubeInterests = emptyYoutubeInterests();
let cache: PicksCache = { at: 0, byQuery: {} };
let loaded = false;
const subs = new Set<() => void>();

export type InterestPicksSnapshot = {
  interests: YoutubeInterests;
  hasInterests: boolean;
  picks: InterestPick[];
  quick: InterestPick[];
  queries: string[];
  pendingQueries: string[];
};

function computeSnapshot(): InterestPicksSnapshot {
  const built = buildSmartPicks(interests, cache.byQuery);
  return {
    interests,
    hasInterests: hasYoutubeInterests(interests),
    picks: built.picks,
    quick: built.quick,
    queries: built.queries,
    pendingQueries: queriesNeedingScrape(),
  };
}

let snap: InterestPicksSnapshot | null = null;

function getSnap(): InterestPicksSnapshot {
  if (!snap) snap = computeSnapshot();
  return snap;
}

function emit() {
  snap = computeSnapshot();
  subs.forEach((s) => s());
}

async function persistInterests() {
  await storage.setItem(YOUTUBE_INTERESTS_KEY, JSON.stringify(interests));
}

async function persistCache() {
  await storage.setItem(YOUTUBE_INTEREST_PICKS_KEY, JSON.stringify(cache));
}

export function queriesNeedingScrape(max = 3): string[] {
  const queries = topInterestQueries(interests, max);
  return queries.filter((q) => !Object.prototype.hasOwnProperty.call(cache.byQuery, q) && !Object.prototype.hasOwnProperty.call(cache.byQuery, q.toLowerCase()));
}

export async function loadYoutubeInterests(): Promise<YoutubeInterests> {
  if (loaded) return interests;
  loaded = true;
  try {
    const raw = await storage.getItem(YOUTUBE_INTERESTS_KEY, "");
    if (typeof raw === "string" && raw) interests = parseYoutubeInterests(JSON.parse(raw));
  } catch {
    interests = emptyYoutubeInterests();
  }
  try {
    const raw = await storage.getItem(YOUTUBE_INTEREST_PICKS_KEY, "");
    if (typeof raw === "string" && raw) {
      const parsed = JSON.parse(raw) as PicksCache;
      if (parsed && parsed.byQuery && typeof parsed.byQuery === "object") {
        cache = { at: Number(parsed.at) || 0, byQuery: parsed.byQuery };
      }
    }
  } catch {
    cache = { at: 0, byQuery: {} };
  }
  emit();
  return interests;
}

export function noteYoutubeActivity(
  url: string,
  title?: string,
  extra?: { duration?: number; channel?: string; thumbnail?: string },
): void {
  const next = rememberYoutubeActivity(interests, url, title, extra);
  if (next.searches === interests.searches && next.watches === interests.watches) return;
  interests = next;
  emit();
  void persistInterests();
}

export function recordInterestResults(query: string, videos: InterestPick[]): void {
  if (!query) return;
  cache = { at: Date.now(), byQuery: { ...cache.byQuery, [query]: videos, [query.toLowerCase()]: videos } };
  emit();
  void persistCache();
}

export async function clearYoutubeInterests(): Promise<void> {
  interests = emptyYoutubeInterests();
  cache = { at: 0, byQuery: {} };
  emit();
  await Promise.all([
    storage.setItem(YOUTUBE_INTERESTS_KEY, JSON.stringify(interests)),
    storage.setItem(YOUTUBE_INTEREST_PICKS_KEY, JSON.stringify(cache)),
  ]);
}

export function youtubeInterestsSnapshot(): YoutubeInterests {
  return interests;
}

export function interestPicksSnapshot() {
  return buildSmartPicks(interests, cache.byQuery);
}


export function subscribeYoutubeInterests(cb: () => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}

const emptySnap: InterestPicksSnapshot = {
  interests: emptyYoutubeInterests(),
  hasInterests: false,
  picks: [],
  quick: [],
  queries: [],
  pendingQueries: [],
};

export function useYoutubeInterestPicks() {
  useEffect(() => {
    void loadYoutubeInterests();
  }, []);
  return useSyncExternalStore(subscribeYoutubeInterests, getSnap, () => emptySnap);
}
