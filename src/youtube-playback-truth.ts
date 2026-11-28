// Pure helpers (no React Native): keep the lock screen, the watch page and the bar telling the same truth about the YouTube song.

/**
 * Injected into the watch page when CarVee comes back to the foreground (and when YouTube takes the sound back): the page starts a
 * song it was asked to play that iOS held back while locked (never one the user paused), then reports its <video> as it really is.
 */
export const YOUTUBE_RESYNC_SCRIPT = `try{window.__carveeYt&&window.__carveeYt.sync&&window.__carveeYt.sync()}catch(e){};true;`;

/**
 * Lock-screen payload right after next / previous: the old song has stopped and the new one is loading, so the lock screen shows
 * PAUSED at 0:00 (rate 0, no duration yet). The new title, its real position and rate 1 arrive only once its <video> really plays.
 */
export function nowPlayingAfterSkip(
  m: { title: string; artist: string; artworkUrl?: string },
): { title: string; artist: string; artworkUrl?: string; playing: boolean; rate: number; elapsed: number; duration: number } {
  return { title: m.title, artist: m.artist || "YouTube", artworkUrl: m.artworkUrl, playing: false, rate: 0, elapsed: 0, duration: 0 };
}
