// Pure transport rules for YouTube and Live Radio (unit-tested with `node --test`).
// Next/previous are track (or station) moves, never 10-second jumps. Searching
// or browsing must not interrupt the current item; a new pick only replaces it
// once it has actually started, and a failed pick leaves the old one playing.

/** Apple Music-style: Previous restarts the current item if playback has gone past this many seconds. */
export const PREVIOUS_RESTART_AFTER_SEC = 3;

export function shouldRestartOnPrevious(
  elapsedSec: number,
  opts: { live?: boolean; hasPrevious?: boolean } = {},
): boolean {
  if (opts.live) return false;
  const elapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  if (elapsed > PREVIOUS_RESTART_AFTER_SEC) return true;
  return opts.hasPrevious === false;
}

export type SearchBrowseEvent = "focus" | "blur" | "type" | "suggest" | "submit" | "results" | "keyboard";

/** Typing, the keyboard, suggestions, submitting a search or loading results must never stop playback. */
export function shouldKeepPlayingOnSearchEvent(_event: SearchBrowseEvent): boolean {
  return true;
}

export type PlaybackSwitchEvent = "search" | "browse" | "selected" | "started" | "failed";
export type PlaybackSwitchDecision = "keep-current" | "prepare-next" | "commit-next" | "drop-next";

/**
 * Keep the current YouTube song or radio station until the newly selected item
 * is actually playing. A failed start drops the pending item only.
 */
export function playbackSwitchDecision(input: {
  hasCurrent: boolean;
  event: PlaybackSwitchEvent;
}): PlaybackSwitchDecision {
  if (input.event === "search" || input.event === "browse") return "keep-current";
  if (input.event === "failed") return "drop-next";
  if (input.event === "started") return "commit-next";
  if (input.event === "selected") return input.hasCurrent ? "prepare-next" : "commit-next";
  return "keep-current";
}

/** Search / results / preview pages must not steal a song that is already playing in the host. */
export function youtubeHandoffDecision(input: {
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
