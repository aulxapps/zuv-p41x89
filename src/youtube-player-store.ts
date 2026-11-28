// Module-level YouTube session. The root host is the only UI that renders the
// embed, so navigating to search or any other screen cannot unmount it.

import { queue, youtubeIdFrom } from "@/src/queue";
import { exclusiveStart, getMediaOwner, onMediaOwnerChange, registerExclusiveStop } from "@/src/media-exclusive";
import { pickAutoplayNext } from "@/src/youtube-autoplay-core";
import {
  EMPTY_YOUTUBE_PLAYER_STATE,
  applyYoutubeAdvance,
  closeYoutubePlayerState,
  commitYoutubePendingState,
  dropYoutubePendingState,
  handoffFromYoutubePage,
  pickPreviousYoutubeTrack,
  playYoutubeTrackState,
  playerStateAfterRouteChange,
  requestYoutubeTrackState,
  seedYoutubeHistoryState,
  setYoutubeDockedState,
  setYoutubeElapsedState,
  setYoutubePausedByUserState,
  setYoutubePlayingState,
  setYoutubeRelatedState,
  type YoutubePlayerState,
  type YoutubeTrack,
} from "@/src/youtube-player-core";
import { shouldRestartOnPrevious } from "@/src/media-transport-core";
import { playEdge, shouldAcceptPagePlaying, trackFromMeta, type PageMeta } from "@/src/youtube-site-core";

type Listener = () => void;

let state: YoutubePlayerState = { ...EMPTY_YOUTUBE_PLAYER_STATE };
const listeners = new Set<Listener>();
let endedId = "";
let pendingQueueStep: 1 | -1 | 0 = 0;

export type YoutubePlayerControls = { play: () => void; pause: () => void; load?: (id: string) => void; seekTo?: (sec: number) => void };
let controls: YoutubePlayerControls | null = null;

function emit() {
  for (const fn of listeners) fn();
}

export function getYoutubePlayerState(): YoutubePlayerState {
  return state;
}

export function subscribeYoutubePlayer(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function bindYoutubePlayerControls(next: YoutubePlayerControls | null) {
  controls = next;
}

export function getYoutubePlayerControls() {
  return controls;
}

function trackFromQueueItem(item: { id?: string; title: string; url: string; thumbnail?: string | null } | null): YoutubeTrack | null {
  if (!item) return null;
  const id = youtubeIdFrom(item.url) || item.id || "";
  if (!id) return null;
  return { id, title: item.title, channel: "", thumbnail: item.thumbnail ?? "" };
}

function queueNextTrack(): YoutubeTrack | null {
  return trackFromQueueItem(queue.advance(1));
}

function peekQueueTrack(step: 1 | -1): YoutubeTrack | null {
  return trackFromQueueItem(queue.peek(step));
}

export function playYoutubeTrack(track: YoutubeTrack, opts?: { docked?: boolean; immediate?: boolean }) {
  endedId = "";
  if (opts?.immediate) {
    exclusiveStart("youtube");
    state = playYoutubeTrackState(state, track, opts);
  } else {
    state = requestYoutubeTrackState(state, track, opts);
    if (!state.pending) exclusiveStart("youtube");
  }
  emit();
}

export function commitYoutubePending() {
  if (!state.pending) return;
  exclusiveStart("youtube");
  endedId = "";
  if (pendingQueueStep) queue.advance(pendingQueueStep);
  pendingQueueStep = 0;
  state = commitYoutubePendingState(state);
  emit();
}

export function dropYoutubePending(failedId?: string) {
  if (!state.pending) return;
  pendingQueueStep = 0;
  state = dropYoutubePendingState(state, failedId);
  emit();
}

export function setYoutubeElapsed(elapsed: number) {
  const next = setYoutubeElapsedState(state, elapsed);
  if (next === state) return;
  state = next;
  emit();
}

export function closeYoutubePlayer() {
  endedId = "";
  try {
    controls?.pause();
  } catch {}
  state = closeYoutubePlayerState(state);
  emit();
}

export function setYoutubeDocked(docked: boolean) {
  const next = setYoutubeDockedState(state, docked);
  if (next === state) return;
  state = next;
  emit();
}

export function setYoutubePlaying(playing: boolean) {
  const next = setYoutubePlayingState(state, playing);
  if (next === state) return;
  state = next;
  emit();
}

export function setYoutubeRelated(related: YoutubeTrack[]) {
  state = setYoutubeRelatedState(state, related);
  emit();
}

export function seedYoutubeHistory(items: YoutubeTrack[]) {
  state = seedYoutubeHistoryState(state, items);
  emit();
}

export function pauseYoutubePlayer() {
  try {
    controls?.pause();
  } catch {}
  state = setYoutubePausedByUserState(state, true);
  emit();
}

export function resumeYoutubePlayer() {
  try {
    controls?.play();
  } catch {}
  state = setYoutubePausedByUserState(state, false);
  state = setYoutubePlayingState(state, true);
  emit();
}

export function toggleYoutubePlayPause() {
  if (state.pausedByUser || !state.playing) resumeYoutubePlayer();
  else pauseYoutubePlayer();
}

// The user started Local / Radio / the in-app video player. YouTube yields
// until they explicitly play it again. Opening those screens without starting
// media must not call this.
let yieldedAt = 0;
export function yieldYoutubeToOtherMedia() {
  if (!state.current) return;
  yieldedAt = Date.now();
  pauseYoutubePlayer();
}

/**
 * The user (or the lock screen / wheel / CarPlay) explicitly chose a YouTube video: an earlier pause or a yield to radio no longer
 * holds it back, so the page that starts playing takes the sound (last chosen wins) as soon as it reports "playing".
 */
let chosen = false;
export function chooseYoutube() {
  yieldedAt = 0;
  chosen = true;
  if (!state.pausedByUser) return;
  state = setYoutubePausedByUserState(state, false);
  emit();
}

/**
 * May a YouTube page that reports "playing" take the sound (stop radio / local, claim the lock screen and CarPlay)? Only when
 * YouTube is already the media chosen last, or the user has just chosen a YouTube video (a tap, the library / voice, next /
 * previous, or YouTube's own play button pressed by hand). An in-feed preview, the pre-loading page, the browse page or a page
 * that resumed by itself never counts, so it can never stop a radio station the user started after YouTube.
 */
export function youtubeMayTakeOver(): boolean {
  const owner = getMediaOwner();
  return owner === null || owner === "youtube" || chosen;
}

/**
 * The persistent YouTube page reported its title / channel / state. Keeps this store (what is playing, paused by the user,
 * who owns the audio) in step with the page, and applies "last chosen wins": the page starting to play stops radio / local.
 */
export function syncYoutubeFromPage(meta: PageMeta): boolean {
  const track = trackFromMeta(meta);
  if (!track) return true;
  const playing = !!meta.playing;
  if (playing && !youtubeMayTakeOver()) return false;
  const prev = { id: state.current?.id ?? "", playing: !!state.current && state.playing };
  if (playing && !shouldAcceptPagePlaying({ pausedByUser: state.pausedByUser, msSinceYield: Date.now() - yieldedAt })) return true;
  const edge = playEdge(prev, { id: track.id, playing });
  // Playing while something else owns the sound (e.g. resumed by the user after radio): take it, whatever the store thought before.
  const takeOver = playing && getMediaOwner() !== "youtube";
  if (edge === "none" && !takeOver && state.current?.id === track.id) return true;
  if (edge === "started" || edge === "new-track" || takeOver) exclusiveStart("youtube");
  if (state.current?.id !== track.id) {
    endedId = "";
    state = playYoutubeTrackState(state, track, { docked: false });
  }
  state = playing ? setYoutubePausedByUserState(setYoutubePlayingState(state, true), false) : setYoutubePlayingState(state, false);
  emit();
  return true;
}

// Used by tests to model leaving /youtube or opening search: the session is unchanged.
export function notifyYoutubeRouteChange(route: string) {
  state = playerStateAfterRouteChange(state, route);
  emit();
}

export function handoffYoutubePage(meta: {
  videoId?: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  url?: string;
  playing?: boolean;
}): boolean {
  const result = handoffFromYoutubePage(state, meta);
  if (result.state !== state) {
    if (result.started) {
      exclusiveStart("youtube");
      endedId = "";
    }
    state = result.state;
    emit();
  }
  return result.shouldPausePage;
}

export function endYoutubeTrack(ended: string): YoutubeTrack | null {
  if (!ended || endedId === ended) return null;
  const { state: nextState, next } = applyYoutubeAdvance(state, ended, { queueNext: queueNextTrack(), markFailed: false, pickNext: pickAutoplayNext });
  endedId = ended;
  state = nextState;
  emit();
  return next;
}

export function skipYoutubeTrack(ended: string): YoutubeTrack | null {
  if (!ended || endedId === ended) return null;
  const { state: nextState, next } = applyYoutubeAdvance(state, ended, { queueNext: queueNextTrack(), markFailed: true, pickNext: pickAutoplayNext });
  endedId = ended;
  state = nextState;
  emit();
  return next;
}

export function advanceYoutubeTrack(step: 1 | -1 = 1): YoutubeTrack | null {
  const cur = state.current;
  if (!cur) return null;
  if (step === -1) {
    const queued = peekQueueTrack(-1);
    const prev = pickPreviousYoutubeTrack(state, queued);
    const hasPrevious = !!prev;
    if (shouldRestartOnPrevious(state.elapsed ?? 0, { hasPrevious })) {
      try { controls?.seekTo?.(0); } catch {}
      state = setYoutubeElapsedState(state, 0);
      emit();
      return cur;
    }
    if (!prev) return null;
    endedId = "";
    pendingQueueStep = queued?.id === prev.id ? -1 : 0;
    state = requestYoutubeTrackState(state, prev, { docked: state.docked });
    emit();
    return prev;
  }
  const queued = peekQueueTrack(1);
  const { next } = applyYoutubeAdvance(state, cur.id, { queueNext: queued, markFailed: false, pickNext: pickAutoplayNext });
  if (!next) return null;
  endedId = "";
  pendingQueueStep = queued?.id === next.id ? 1 : 0;
  state = requestYoutubeTrackState(state, next, { docked: state.docked });
  emit();
  return next;
}

export function resetYoutubePlayerStore() {
  endedId = "";
  pendingQueueStep = 0;
  controls = null;
  state = { ...EMPTY_YOUTUBE_PLAYER_STATE };
  emit();
}

registerExclusiveStop("youtube", () => yieldYoutubeToOtherMedia());
// Once YouTube owns the sound the explicit choice is used up; anything else being chosen later cancels it too.
onMediaOwnerChange(() => {
  chosen = false;
});
