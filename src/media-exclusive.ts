import { onCarPlaybackStarted, stopNativePlayback } from "@/src/background";
import { stopsForExclusiveStart, type MediaSource } from "@/src/media-exclusive-core";

let stopRadioImpl: () => void = () => {};
let stopYoutubeImpl: () => void = () => {};
let stopLocalImpl: () => void = () => {};

export function registerExclusiveStop(source: MediaSource, stop: () => void) {
  if (source === "radio") stopRadioImpl = stop;
  else if (source === "youtube") stopYoutubeImpl = stop;
  else stopLocalImpl = stop;
}

// Who was chosen last (and so owns the sound and the lock screen / wheel / CarPlay buttons).
let owner: MediaSource | null = null;
const ownerListeners = new Set<(owner: MediaSource) => void>();

export function getMediaOwner(): MediaSource | null {
  return owner;
}

/** Called after `exclusiveStart` has stopped the others, so the new owner can (re)claim the lock screen controls. */
export function onMediaOwnerChange(fn: (owner: MediaSource) => void): () => void {
  ownerListeners.add(fn);
  return () => {
    ownerListeners.delete(fn);
  };
}

export function exclusiveStart(starting: MediaSource) {
  const stops = stopsForExclusiveStart(starting);
  if (stops.stopYoutube) {
    try { stopYoutubeImpl(); } catch {}
  }
  if (stops.stopRadio) {
    try { stopRadioImpl(); } catch {}
    try { stopNativePlayback(); } catch {}
  }
  if (stops.stopLocal) {
    try { stopLocalImpl(); } catch {}
  }
  owner = starting;
  for (const fn of ownerListeners) {
    try { fn(starting); } catch {}
  }
}

/** Something else started sound without going through exclusiveStart (the car / native player started a station): it owns it now. */
export function claimMediaOwner(source: MediaSource) {
  if (owner === source) return;
  owner = source;
  for (const fn of ownerListeners) {
    try { fn(source); } catch {}
  }
}

// A station started on the shared native player (from the car, or the phone): radio is the media chosen last, so YouTube no longer
// answers the lock screen / wheel / CarPlay buttons and a YouTube page cannot take the sound back by itself.
try {
  onCarPlaybackStarted(() => claimMediaOwner("radio"));
} catch {}
