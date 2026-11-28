// Pure helpers for where CarVee shows a system AirPlay route button, and what that button
// can honestly do. No React Native imports; unit-tested with `node --test`.
//
// CarVee never bypasses DRM. The route picker (AVRoutePickerView) only offers the system
// AirPlay sheet. Whether picture actually appears on an Apple TV depends on the player
// behind the button, not on the button itself.

export type AirPlayKind = "youtube" | "drm" | "direct" | "page";

export type AirPlayOutcome =
  | "youtube-unverified" // WKWebView YouTube: video is possible, not confirmed without a device
  | "direct-video" // AVPlayer / expo-video, or a plain https file in a WebView
  | "drm-blocked" // protected streaming apps: typically no video from a WKWebView
  | "page-uncertain"; // other websites: depends on the page's own player

export type AirPlayAdvice = {
  kind: AirPlayKind;
  outcome: AirPlayOutcome;
  // One line for the in-app browser (DRM pages only).
  short: string;
  // Fuller note for docs / review.
  detail: string;
};

const YOUTUBE_DETAIL =
  "YouTube in CarVee's WKWebView has AirPlay for media turned on. Picking an Apple TV may send video, or only audio, depending on YouTube's current web player. This has not been verified on a device in this change.";

const DRM_SHORT =
  "This service protects its films. Use its own app to AirPlay, or Screen Mirroring from Control Centre. CarVee cannot unlock it.";
const DRM_DETAIL =
  "Services such as Netflix, Kayo, Disney+, Prime Video, Max, Stan and Apple TV+ use FairPlay or Widevine. Their films usually will not play inside a mobile WKWebView (a 'use the app' page, a black screen, or no picture). The AirPlay button still opens the system picker, but there is typically no protected video to send. CarVee does not bypass DRM. The honest options are the service's own app (which may AirPlay itself) or iOS Screen Mirroring, which often also shows a black screen for protected titles.";

const DIRECT_DETAIL =
  "A plain https video or HLS file can be sent as video through AirPlay from CarVee's player (and often from a WebView) when the system picker is used.";

const PAGE_DETAIL =
  "Other web pages: if the site plays an ordinary HTML5 video, AirPlay may send video; if it uses DRM or a blocked WebView player, expect audio only, a black screen, or no playback. Not verified per site without a device.";

export function airplayAdvice(kind: AirPlayKind): AirPlayAdvice {
  if (kind === "youtube") return { kind, outcome: "youtube-unverified", short: "", detail: YOUTUBE_DETAIL };
  if (kind === "drm") return { kind, outcome: "drm-blocked", short: DRM_SHORT, detail: DRM_DETAIL };
  if (kind === "direct") return { kind, outcome: "direct-video", short: "", detail: DIRECT_DETAIL };
  return { kind, outcome: "page-uncertain", short: "", detail: PAGE_DETAIL };
}

/** Hosts CarVee opens as streaming shortcuts or home tiles (for tests and the audit). */
export const STREAMING_AIRPLAY_SAMPLES: { name: string; url: string; kind: AirPlayKind; outcome: AirPlayOutcome }[] = [
  { name: "YouTube", url: "https://m.youtube.com/watch?v=dQw4w9WgXcQ", kind: "youtube", outcome: "youtube-unverified" },
  { name: "Netflix", url: "https://www.netflix.com/title/80057281", kind: "drm", outcome: "drm-blocked" },
  { name: "Prime Video", url: "https://www.primevideo.com", kind: "drm", outcome: "drm-blocked" },
  { name: "Disney+", url: "https://www.disneyplus.com", kind: "drm", outcome: "drm-blocked" },
  { name: "Apple TV", url: "https://tv.apple.com", kind: "drm", outcome: "drm-blocked" },
  { name: "Stan", url: "https://www.stan.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "Kayo", url: "https://kayosports.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "Paramount+", url: "https://www.paramountplus.com", kind: "drm", outcome: "drm-blocked" },
  { name: "Max", url: "https://www.max.com", kind: "drm", outcome: "drm-blocked" },
  { name: "Binge", url: "https://binge.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "9Now", url: "https://www.9now.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "7plus", url: "https://7plus.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "10 Play", url: "https://10play.com.au", kind: "drm", outcome: "drm-blocked" },
  { name: "ABC iview", url: "https://iview.abc.net.au", kind: "drm", outcome: "drm-blocked" },
  { name: "SBS On Demand", url: "https://www.sbs.com.au/ondemand", kind: "drm", outcome: "drm-blocked" },
  { name: "Tubi", url: "https://tubitv.com", kind: "page", outcome: "page-uncertain" },
  { name: "Direct file", url: "https://example.com/film.mp4", kind: "direct", outcome: "direct-video" },
];

/** Official Material Icons "cast" (outlined) 24dp path. Apache-2.0, Google. */
export const MATERIAL_CAST_PATH =
  "M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z";

/** Minimum tappable size for the AirPlay control, in points. */
export const AIRPLAY_HIT_SIZE = 44;
