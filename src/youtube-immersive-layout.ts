/** YouTube mobile header / app chrome. Fills the status-bar strip so the page still looks edge to edge. */
export const YOUTUBE_CHROME_BG = "#0f0f0f";

/** m.youtube.com bottom pivot bar (Home / Shorts / Subscriptions / You), in points. */
export const YOUTUBE_PIVOT_BAR_HEIGHT = 48;

/** Gap between the floating back button and the pivot bar. */
export const IMMERSIVE_BACK_GAP = 12;

export const IMMERSIVE_BACK_SIZE = 44;

/** Left-edge hit width for swipe-to-leave when the WebView has no in-page history. */
export const IMMERSIVE_SWIPE_EDGE_WIDTH = 20;

export type SafeInsets = { top: number; bottom: number; left: number; right: number };

/** WebView content starts exactly this far below the top of the screen. Bottom is not inset. */
export function immersiveStatusStripHeight(safeTop: number): number {
  return Math.max(0, safeTop);
}

/** Bottom-left, just above YouTube's tab bar, clear of Home / Shorts / You and the home indicator. */
export function immersiveBackButtonPosition(insets: SafeInsets): { bottom: number; left: number; width: number; height: number } {
  return {
    bottom: Math.max(0, insets.bottom) + YOUTUBE_PIVOT_BAR_HEIGHT + IMMERSIVE_BACK_GAP,
    left: Math.max(insets.left, 8) + 8,
    width: IMMERSIVE_BACK_SIZE,
    height: IMMERSIVE_BACK_SIZE,
  };
}

/** Typical iPhone safe-area tops used to check notch vs Dynamic Island layout. */
export const IPHONE_SAFE_TOP = {
  homeButton: 20,
  notch: 47,
  dynamicIsland: 59,
} as const;

/** Docked YouTube mini-player (thumbnail, title, play / pause, close) sits right above the pivot bar, roughly this tall. */
export const YOUTUBE_MINI_PLAYER_HEIGHT = 64;

/** Left offset of CarVee's floating back button: clear of the 20 pt iOS edge-swipe zone that goes back inside YouTube. */
export const SITE_BACK_LEFT = 28;

/**
 * CarVee's floating back button for the persistent YouTube page. It must never cover YouTube's own controls, so it floats ABOVE the
 * bottom stack (home indicator, pivot bar, docked mini-player) and stays on the left, away from the mini-player's play / pause / close
 * on the right and out of the left edge-swipe zone.
 */
export function siteBackButtonPosition(insets: SafeInsets): { bottom: number; left: number; width: number; height: number } {
  return {
    bottom: Math.max(0, insets.bottom) + YOUTUBE_PIVOT_BAR_HEIGHT + YOUTUBE_MINI_PLAYER_HEIGHT + IMMERSIVE_BACK_GAP,
    left: Math.max(insets.left, 0) + SITE_BACK_LEFT,
    width: IMMERSIVE_BACK_SIZE,
    height: IMMERSIVE_BACK_SIZE,
  };
}
