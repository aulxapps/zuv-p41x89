// Pure "never stop" rules for the persistent YouTube host (unit-tested with `node --test`).
// Playback stops only when the user pauses, closes the player, or starts other media.

export const EMBED_SKIP_ERROR_CODES = [2, 5, 100, 101, 150, 152, 153] as const;
export const STALL_TIMEOUT_MS = 8000;
export const STALL_MAX_RETRIES = 3;

export function shouldSkipOnEmbedError(code: number): boolean {
  return (EMBED_SKIP_ERROR_CODES as readonly number[]).includes(Number(code));
}

export type StallDecision = "wait" | "retry" | "skip";

export function nextStallAction(opts: {
  bufferingMs: number;
  retries: number;
  timeoutMs?: number;
  maxRetries?: number;
}): StallDecision {
  const timeout = opts.timeoutMs ?? STALL_TIMEOUT_MS;
  const maxRetries = opts.maxRetries ?? STALL_MAX_RETRIES;
  const waited = Number(opts.bufferingMs);
  const retries = Number(opts.retries);
  if (!Number.isFinite(waited) || waited < timeout) return "wait";
  if (!Number.isFinite(retries) || retries < maxRetries) return "retry";
  return "skip";
}

// After a call / Siri / other-app interruption ends, resume if the user did not
// press pause and a track is still loaded. Do not require the player to still
// report "playing" — the system often pauses it first.
export function shouldResumeYoutubeAfterInterruption(
  ev: { type: string; shouldResume?: boolean },
  opts: { pausedByUser: boolean; hasCurrent: boolean },
): boolean {
  if (!opts.hasCurrent || opts.pausedByUser) return false;
  if (ev.type !== "ended") return false;
  return ev.shouldResume !== false;
}

export function shouldKeepPlayingOnRouteChange(route: string): boolean {
  const r = (route ?? "").split("?")[0];
  // Opening these screens must not stop YouTube. Starting media on them is a
  // separate, explicit yield (yieldYoutubeToOtherMedia).
  return r === "/" || r === "/settings" || r === "/assistant" || r === "/local" || r === "/live-radio" || r === "/youtube" || r === "/browser";
}
