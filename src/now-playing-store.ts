import { useSyncExternalStore } from "react";

// What the phone is playing right now (title, artist, artwork), so Car Mode's music bar can show it live.
// Fed by setJSNowPlaying (the YouTube embed, browser media); empty when nothing reports.
export type NowPlayingSnapshot = { title?: string; artist?: string; artworkUrl?: string; playing: boolean } | null;
let snap: NowPlayingSnapshot = null;
const subs = new Set<() => void>();

export function publishNowPlaying(next: NowPlayingSnapshot) {
  snap = next && next.title ? next : null;
  subs.forEach((s) => s());
}
export const useNowPlaying = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => snap,
    () => null,
  );
