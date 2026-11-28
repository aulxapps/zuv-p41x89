import { useSyncExternalStore } from "react";

import { getYoutubePlayerState, subscribeYoutubePlayer } from "@/src/youtube-player-store";

export function useYoutubePlayer() {
  return useSyncExternalStore(subscribeYoutubePlayer, getYoutubePlayerState, getYoutubePlayerState);
}

export {
  playYoutubeTrack,
  closeYoutubePlayer,
  setYoutubeDocked,
  setYoutubePlaying,
  pauseYoutubePlayer,
  resumeYoutubePlayer,
  toggleYoutubePlayPause,
  yieldYoutubeToOtherMedia,
  handoffYoutubePage,
  endYoutubeTrack,
  skipYoutubeTrack,
  advanceYoutubeTrack,
  getYoutubePlayerState,
  commitYoutubePending,
  dropYoutubePending,
  setYoutubeElapsed,
} from "@/src/youtube-player-store";
