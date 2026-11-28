// "Was the listener playing?" across an audio interruption (call, Siri, alarm), as a tiny state machine with no React or
// native imports so it is unit-tested. The system pauses the player itself around an interruption, so the player's own
// state cannot answer it: an explicit pause BEFORE the interruption means "stay paused", the system's pause DURING it
// does not.
export type IntentClock = { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (h: unknown) => void };
const realClock: IntentClock = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as any) };

export function createPlaybackIntent(settleMs = 1500, clock: IntentClock = realClock) {
  let intended = false;
  let interrupted = false;
  let pending: unknown = null;
  const clear = () => {
    if (pending != null) clock.clearTimeout(pending);
    pending = null;
  };
  return {
    // The player reported playing / not playing.
    playingChanged(isPlaying: boolean) {
      if (isPlaying) {
        clear();
        intended = true;
        return;
      }
      if (interrupted) return; // the system paused it for the interruption
      clear();
      // A pause caused by an interruption arrives just before the "began" event; wait to see if one follows.
      pending = clock.setTimeout(() => {
        intended = false;
        pending = null;
      }, settleMs);
    },
    // An audio interruption began or ended. Returns true when playback should resume now.
    interruption(ev: { type: string; shouldResume?: boolean }): boolean {
      if (ev.type === "began") {
        clear();
        interrupted = true;
        return false;
      }
      if (ev.type === "ended") {
        interrupted = false;
        return ev.shouldResume === true && intended;
      }
      return false;
    },
    get intended() {
      return intended;
    },
  };
}
