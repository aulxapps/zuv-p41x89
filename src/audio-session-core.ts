// Pure rules for the playback audio session (unit-tested with `node --test`).
// Re-setting AVAudioSession mid-play (lock / background) causes a brief silence and a volume dip.

/** Options that duck or mix other audio and can lower volume when the phone locks. */
export const DISALLOWED_PLAYBACK_OPTIONS = [
  "mixWithOthers",
  "duckOthers",
  "interruptSpokenAudioAndMixWithOthers",
] as const;

export type PlaybackSessionSnapshot = {
  category: string;
  mode: string;
  options: string[];
  active: boolean;
};

export type PlaybackSessionMode = "moviePlayback" | "default";

/** True when setCategory / setActive would change an already-correct `.playback` session. */
export function playbackSessionNeedsUpdate(
  current: PlaybackSessionSnapshot | null | undefined,
  mode: PlaybackSessionMode,
): boolean {
  if (!current) return true;
  if (current.category !== "playback") return true;
  if (current.mode !== mode) return true;
  if (!current.active) return true;
  if (current.options.some((o) => (DISALLOWED_PLAYBACK_OPTIONS as readonly string[]).includes(o))) return true;
  return false;
}
