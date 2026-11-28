// Pure layout and gesture math for the YouTube-style mini-player (unit-tested with `node --test`).
// progress 0 = expanded player, 1 = docked mini-player. Worklet-annotated so Reanimated can run these on the UI thread.

export const VIDEO_ASPECT = 16 / 9;
export const MINI_BAR_HEIGHT = 64;
export const MINI_VIDEO_HEIGHT = 56;
export const MINI_SIDE_PAD = 8;
export const MINI_DRAG_HANDLE_HEIGHT = 56;
export const FLING_VELOCITY = 800;
/** Release past this fraction of the way down (or up from the mini-player) to snap to the other state, like the YouTube app. */
export const SNAP_FRACTION = 1 / 3;
/** Bottom strip of the video left untouched so YouTube's own seek bar / fullscreen button stay usable. */
export const VIDEO_CONTROLS_STRIP = 44;

export function clamp01(n: number): number {
  "worklet";
  return Math.min(1, Math.max(0, n));
}

export function lerp(a: number, b: number, t: number): number {
  "worklet";
  return a + (b - a) * t;
}

export function expandedVideoSize(screenWidth: number): { width: number; height: number } {
  "worklet";
  const width = Math.max(0, screenWidth);
  return { width, height: width / VIDEO_ASPECT };
}

export function miniVideoSize(): { width: number; height: number } {
  "worklet";
  return { width: MINI_VIDEO_HEIGHT * VIDEO_ASPECT, height: MINI_VIDEO_HEIGHT };
}

/** Distance the video's top-left travels from the expanded position to the mini-player slot. */
export function miniPlayerTravel(screenHeight: number, expandedTop: number, bottomInset: number): number {
  "worklet";
  const mini = miniVideoSize();
  const miniTop = screenHeight - bottomInset - MINI_BAR_HEIGHT + (MINI_BAR_HEIGHT - mini.height) / 2;
  return Math.max(1, miniTop - expandedTop);
}

/** Drag from the expanded or minimized rest position to a 0–1 progress. */
export function progressFromDrag(translationY: number, travel: number, from: "expanded" | "minimized"): number {
  "worklet";
  const t = Math.max(1, travel);
  if (from === "expanded") return clamp01(translationY / t);
  return clamp01(1 + translationY / t);
}

/** Snap to expanded (0) or minimized (1) from the current progress and fling velocity (down is positive). */
export function snapMiniProgress(progress: number, velocityY: number, from: "expanded" | "minimized" = "expanded"): 0 | 1 {
  "worklet";
  if (velocityY > FLING_VELOCITY) return 1;
  if (velocityY < -FLING_VELOCITY) return 0;
  // A third of the way is enough in either direction; otherwise it springs back to where it started.
  return from === "expanded" ? (progress >= SNAP_FRACTION ? 1 : 0) : progress <= 1 - SNAP_FRACTION ? 0 : 1;
}

/**
 * The transparent native layer that sits over the video. The embed's WebView swallows vertical drags, so this
 * layer (not the WebView) owns the drag. Expanded: everything except the bottom controls strip. Docked: the whole thumbnail.
 */
export function videoGestureZoneHeight(videoHeight: number, docked: boolean, controlsStrip = VIDEO_CONTROLS_STRIP): number {
  if (docked) return Math.max(0, videoHeight);
  return Math.max(0, videoHeight - controlsStrip);
}

export function miniPlayerTransform(
  progress: number,
  layout: { screenWidth: number; screenHeight: number; expandedTop: number; bottomInset: number },
): { translateX: number; translateY: number; scale: number } {
  "worklet";
  const full = expandedVideoSize(layout.screenWidth);
  const mini = miniVideoSize();
  const scale = lerp(1, mini.width / Math.max(1, full.width), progress);
  const miniTop = layout.screenHeight - layout.bottomInset - MINI_BAR_HEIGHT + (MINI_BAR_HEIGHT - mini.height) / 2;
  // React Native scales around the view's center; compensate so the top-left lands on the mini slot.
  const originShiftX = (full.width / 2) * (1 - scale);
  const originShiftY = (full.height / 2) * (1 - scale);
  return {
    translateX: lerp(0, MINI_SIDE_PAD, progress) - originShiftX,
    translateY: lerp(0, miniTop - layout.expandedTop, progress) - originShiftY,
    scale,
  };
}

export function browseContentInsets(
  progress: number,
  expandedBlockHeight: number,
  bottomInset: number,
): { paddingTop: number; paddingBottom: number } {
  "worklet";
  return {
    paddingTop: lerp(Math.max(0, expandedBlockHeight), 0, progress),
    paddingBottom: lerp(0, MINI_BAR_HEIGHT + Math.max(0, bottomInset) + 8, progress),
  };
}

export function chromeOpacity(progress: number): { expanded: number; mini: number } {
  "worklet";
  return {
    expanded: clamp01(1 - progress / 0.45),
    mini: clamp01((progress - 0.55) / 0.45),
  };
}

/** Gap between the last scrollable content and the top of the docked mini-player bar. */
export const MINI_DOCK_GAP = 8;

/**
 * Extra bottom padding for a screen's ScrollView/list so content can scroll
 * clear of the shared docked mini-player. Does not include the safe-area
 * inset — screens already add `insets.bottom` themselves.
 */
export function miniPlayerScrollPadding(dockedVisible: boolean): number {
  return dockedVisible ? MINI_BAR_HEIGHT + MINI_DOCK_GAP : 0;
}

/** True when the Live Radio mini-player bar is on screen (docked). YouTube is its own page and never shows a CarVee bar. */
export function isDockedMiniPlayerVisible(input: { radioStation: boolean; radioDocked: boolean }): boolean {
  return input.radioStation ? input.radioDocked : false;
}
