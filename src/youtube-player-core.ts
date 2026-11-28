// Pure YouTube persistent-player state (unit-tested with `node --test`).
// One module-level session is owned by the root host so search, results and other
// routes never unmount or replace the playing video.

export type YoutubeTrack = {
  id: string;
  title: string;
  channel?: string;
  thumbnail?: string;
  duration?: number | null;
};

export type YoutubePlayerState = {
  current: YoutubeTrack | null;
  pending: YoutubeTrack | null;
  docked: boolean;
  playing: boolean;
  related: YoutubeTrack[];
  relatedCache: YoutubeTrack[];
  history: YoutubeTrack[];
  failedIds: string[];
  pausedByUser: boolean;
  elapsed: number;
};

export const EMPTY_YOUTUBE_PLAYER_STATE: YoutubePlayerState = {
  current: null,
  pending: null,
  docked: false,
  playing: false,
  related: [],
  relatedCache: [],
  history: [],
  failedIds: [],
  pausedByUser: false,
  elapsed: 0,
};

export function youtubeVideoIdFromUrl(url: string): string | null {
  const u = (url ?? "").trim();
  if (!u) return null;
  const m = u.match(/(?:[?&]v=|youtu\.be\/|\/(?:embed|shorts|live)\/)([A-Za-z0-9_-]{6,20})/);
  return m ? m[1] : null;
}

export function isYoutubeWatchUrl(url: string): boolean {
  return youtubeVideoIdFromUrl(url) != null;
}

export function mergeRelatedCache(cache: YoutubeTrack[], incoming: YoutubeTrack[], cap = 40): YoutubeTrack[] {
  const out: YoutubeTrack[] = [];
  const seen = new Set<string>();
  for (const v of [...(incoming ?? []), ...(cache ?? [])]) {
    if (!v?.id || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push(v);
    if (out.length >= cap) break;
  }
  return out;
}

export function rememberPlayedTrack(history: YoutubeTrack[], track: YoutubeTrack, cap = 40): YoutubeTrack[] {
  if (!track?.id) return history ?? [];
  return [track, ...(history ?? []).filter((h) => h.id !== track.id)].slice(0, cap);
}

export function tracksFromHistoryItems(
  items: Array<{ url?: string; title?: string; thumbnail?: string | null; source?: string }> | null | undefined,
): YoutubeTrack[] {
  const out: YoutubeTrack[] = [];
  const seen = new Set<string>();
  for (const it of items ?? []) {
    if (it.source && it.source !== "youtube") continue;
    const id = youtubeVideoIdFromUrl(it.url || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title: it.title || "YouTube",
      thumbnail: it.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    });
  }
  return out;
}

export function playYoutubeTrackState(
  state: YoutubePlayerState,
  track: YoutubeTrack,
  opts?: { docked?: boolean },
): YoutubePlayerState {
  if (!track?.id) return state;
  const same = state.current?.id === track.id;
  const next: YoutubeTrack = {
    id: track.id,
    title: track.title || state.current?.title || "YouTube",
    channel: track.channel ?? state.current?.channel ?? "",
    thumbnail: track.thumbnail || state.current?.thumbnail || `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`,
    duration: track.duration ?? state.current?.duration ?? null,
  };
  return {
    ...state,
    current: next,
    pending: null,
    playing: true,
    docked: opts?.docked ?? (same ? state.docked : state.current ? state.docked : false),
    related: same ? state.related : [],
    relatedCache: state.relatedCache ?? [],
    history: rememberPlayedTrack(state.history ?? [], next),
    failedIds: (state.failedIds ?? []).filter((id) => id !== track.id),
    pausedByUser: false,
    elapsed: same ? (state.elapsed ?? 0) : 0,
  };
}

export function closeYoutubePlayerState(_state: YoutubePlayerState): YoutubePlayerState {
  return { ...EMPTY_YOUTUBE_PLAYER_STATE };
}

export function setYoutubeDockedState(state: YoutubePlayerState, docked: boolean): YoutubePlayerState {
  if (!state.current || state.docked === docked) return state;
  return { ...state, docked };
}

export function setYoutubePlayingState(state: YoutubePlayerState, playing: boolean): YoutubePlayerState {
  // Same value → same object, so the store does not wake every subscriber for a no-op state report.
  if (!state.current || state.playing === playing) return state;
  return { ...state, playing };
}

export function setYoutubePausedByUserState(state: YoutubePlayerState, pausedByUser: boolean): YoutubePlayerState {
  if (!state.current) return state;
  return { ...state, pausedByUser, playing: pausedByUser ? false : state.playing };
}

export function setYoutubeRelatedState(state: YoutubePlayerState, related: YoutubeTrack[]): YoutubePlayerState {
  const list = related ?? [];
  return { ...state, related: list, relatedCache: mergeRelatedCache(state.relatedCache ?? [], list) };
}

export function seedYoutubeHistoryState(state: YoutubePlayerState, items: YoutubeTrack[]): YoutubePlayerState {
  let history = state.history ?? [];
  // Older history first so the newest incoming items end up at the front.
  for (const t of [...items].reverse()) history = rememberPlayedTrack(history, t);
  return { ...state, history };
}

// Browse / search / lock-screen / other CarVee screens must never clear the current track.
export function playerStateAfterRouteChange(state: YoutubePlayerState, _route: string): YoutubePlayerState {
  return state;
}


export function setYoutubeElapsedState(state: YoutubePlayerState, elapsed: number): YoutubePlayerState {
  if (!state.current) return state;
  const next = Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : 0;
  if (state.elapsed === next) return state;
  return { ...state, elapsed: next };
}

/** Queue a newly picked track beside the one that is still playing. */
export function requestYoutubeTrackState(
  state: YoutubePlayerState,
  track: YoutubeTrack,
  opts?: { docked?: boolean },
): YoutubePlayerState {
  if (!track?.id) return state;
  if (!state.current || state.current.id === track.id || state.pausedByUser) {
    return playYoutubeTrackState(state, track, opts);
  }
  return { ...state, pending: track, pausedByUser: false };
}

export function commitYoutubePendingState(state: YoutubePlayerState): YoutubePlayerState {
  if (!state.pending) return state;
  return playYoutubeTrackState({ ...state, pending: null }, state.pending);
}

export function dropYoutubePendingState(state: YoutubePlayerState, failedId?: string): YoutubePlayerState {
  if (!state.pending) return state;
  const failedIds = failedId ? Array.from(new Set([...(state.failedIds ?? []), failedId].filter(Boolean))) : (state.failedIds ?? []);
  return { ...state, pending: null, failedIds };
}

export function pickPreviousYoutubeTrack(
  state: YoutubePlayerState,
  queuePrev?: YoutubeTrack | null,
): YoutubeTrack | null {
  if (queuePrev?.id && queuePrev.id !== state.current?.id) return queuePrev;
  return (state.history ?? []).find((h) => h.id && h.id !== state.current?.id) ?? null;
}

// Kept in sync with youtubeHandoffDecision in media-transport-core.ts (no sibling import: Node tests need a .ts suffix, tsc forbids one).
function youtubeHandoffDecision(input: {
  currentId?: string | null;
  incomingId?: string | null;
  incomingUrl?: string | null;
  isWatchUrl: boolean;
}): "ignore" | "same" | "pending" | "commit" {
  const incoming = (input.incomingId ?? "").trim();
  if (!incoming) return "ignore";
  const current = (input.currentId ?? "").trim();
  if (current && current === incoming) return "same";
  if (current && !input.isWatchUrl) return "ignore";
  if (current) return "pending";
  if (!input.isWatchUrl) return "ignore";
  return "commit";
}

export function handoffFromYoutubePage(
  state: YoutubePlayerState,
  meta: { videoId?: string; title?: string; artist?: string; artworkUrl?: string; url?: string; playing?: boolean },
): { state: YoutubePlayerState; shouldPausePage: boolean; started: boolean } {
  const id = (meta.videoId || (meta.url ? youtubeVideoIdFromUrl(meta.url) : "") || "").trim();
  if (!id) return { state, shouldPausePage: false, started: false };
  const url = meta.url || "";
  const decision = youtubeHandoffDecision({
    currentId: state.current?.id ?? null,
    incomingId: id,
    incomingUrl: url,
    isWatchUrl: isYoutubeWatchUrl(url),
  });
  if (decision === "ignore") return { state, shouldPausePage: false, started: false };
  if (decision === "same") return { state, shouldPausePage: true, started: false };
  const track = {
    id,
    title: meta.title || "YouTube",
    channel: meta.artist || "",
    thumbnail: meta.artworkUrl || `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
  };
  if (decision === "pending") {
    return { state: requestYoutubeTrackState(state, track), shouldPausePage: true, started: false };
  }
  return {
    state: playYoutubeTrackState(state, track),
    shouldPausePage: true,
    started: true,
  };
}

export type AutoplayPick = { id: string; title: string; channel?: string; thumbnail?: string; duration?: number | null };

export type AutoplayChooser = (
  endedId: string,
  options: {
    queueNext?: AutoplayPick | null;
    related?: YoutubeTrack[] | null;
    cachedRelated?: YoutubeTrack[] | null;
    history?: YoutubeTrack[] | null;
    excludeIds?: string[] | null;
    allowRepeat?: boolean;
  },
) => AutoplayPick | null;

function pickFromState(
  state: YoutubePlayerState,
  endedId: string,
  pickNext: AutoplayChooser,
  queueNext?: AutoplayPick | null,
  allowRepeat = false,
): AutoplayPick | null {
  return pickNext(endedId, {
    queueNext,
    related: state.related,
    cachedRelated: state.relatedCache,
    history: state.history,
    excludeIds: state.failedIds,
    allowRepeat,
  });
}

export function applyYoutubeEnded(
  state: YoutubePlayerState,
  endedId: string,
  pickNext: (endedId: string, related: YoutubeTrack[]) => AutoplayPick | null,
): { state: YoutubePlayerState; next: AutoplayPick | null } {
  const currentId = state.current?.id;
  if (!currentId || currentId !== endedId) {
    return { state, next: null };
  }
  const next = pickNext(endedId, state.related);
  if (!next) {
    return { state: { ...state, playing: false }, next: null };
  }
  return {
    state: playYoutubeTrackState(state, next, { docked: state.docked }),
    next,
  };
}

// Advance after a natural end, an embed error, or a stall that could not recover.
// queue → related → cached related → history; failed ids are skipped. If nothing
// else is left, allowRepeat will replay a non-failed track so audio does not die.
export function applyYoutubeAdvance(
  state: YoutubePlayerState,
  endedId: string,
  opts: { pickNext: AutoplayChooser; queueNext?: AutoplayPick | null; markFailed?: boolean },
): { state: YoutubePlayerState; next: AutoplayPick | null } {
  const currentId = state.current?.id;
  if (!currentId || (endedId && currentId !== endedId)) {
    return { state, next: null };
  }
  const failedIds = opts.markFailed
    ? Array.from(new Set([...(state.failedIds ?? []), endedId].filter(Boolean)))
    : (state.failedIds ?? []);
  const marked = { ...state, failedIds };
  const next = pickFromState(marked, endedId, opts.pickNext, opts.queueNext, true);
  if (!next) {
    return { state: { ...marked, playing: false }, next: null };
  }
  return {
    state: playYoutubeTrackState(marked, next, { docked: state.docked }),
    next,
  };
}
