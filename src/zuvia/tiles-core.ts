// The start page's app tiles. Pure data + the launch plan; the RN side (launch-service.ts) only executes the plan.
//
// Rules from PLAN.md:
//  * YouTube opens the persistent YouTube stack (the persistent youtube.com page), not a plain WebView.
//  * Netflix, Kayo and Prime Video are DRM services (Widevine / FairPlay): a third-party WKWebView cannot play them, so they
//    open the official app (URL scheme if known and installed, otherwise the https universal link) and fall back to Safari.
//    They are NEVER loaded inside Zuvia's WebView.
//  * Google, Facebook and Reddit open in Zuvia's in-app browser.
//  * Tiles are neutral letter tiles with the service name, not official logos (trademarks, PLAN.md 4.3).
//  * Not included, by Deep's decision: TikTok, Rumble, Twitch.

export type TileKind = "youtube" | "drm-app" | "web";

export type Tile = {
  id: string;
  label: string;
  letter: string;
  color: string; // tile fill colour (white letter on top). Zuvia's own palette, not a brand colour or logo
  kind: TileKind;
  /** https page: the web destination, or the universal link / Safari fallback for an app tile. */
  url: string;
  /** Optional custom URL scheme of the official app (must also be listed in LSApplicationQueriesSchemes). */
  scheme?: string;
  /** Hosts that belong to the service (typing one of these links in the bar routes the same way as the tile). */
  hosts: string[];
  /** True when the scheme / universal link has not been confirmed on a device yet. */
  unverified?: boolean;
};

export const TILES: Tile[] = [
  { id: "youtube", label: "YouTube", letter: "Y", color: "#E5484D", kind: "youtube", url: "https://m.youtube.com", hosts: ["youtube.com", "youtu.be", "youtube-nocookie.com"] },
  { id: "netflix", label: "Netflix", letter: "N", color: "#F76B15", kind: "drm-app", url: "https://www.netflix.com", scheme: "nflx://", hosts: ["netflix.com"] },
  // Kayo Sports: no custom scheme is documented. The https link is a universal link if the app claims it, otherwise Safari.
  { id: "kayo", label: "Kayo", letter: "K", color: "#12A594", kind: "drm-app", url: "https://kayosports.com.au", hosts: ["kayosports.com.au"], unverified: true },
  { id: "prime", label: "Prime Video", letter: "P", color: "#0091FF", kind: "drm-app", url: "https://www.primevideo.com", scheme: "aiv://", hosts: ["primevideo.com", "app.primevideo.com"] },
  { id: "google", label: "Google", letter: "G", color: "#E5A00D", kind: "web", url: "https://www.google.com", hosts: [] },
  { id: "facebook", label: "Facebook", letter: "F", color: "#6E56CF", kind: "web", url: "https://www.facebook.com", hosts: [] },
  { id: "reddit", label: "Reddit", letter: "R", color: "#D6409F", kind: "web", url: "https://www.reddit.com", hosts: [] },
];

export const EXCLUDED_SERVICES = ["TikTok", "Rumble", "Twitch"];

export type LaunchStep = { type: "scheme"; url: string } | { type: "https"; url: string };

/** What to try, in order, for an app tile. The last step is always an https URL, which iOS hands to the app (universal
 *  link) or to Safari. Never an in-app WebView. */
export function launchSteps(tile: Tile): LaunchStep[] {
  const steps: LaunchStep[] = [];
  if (tile.kind === "drm-app" && tile.scheme) steps.push({ type: "scheme", url: tile.scheme });
  steps.push({ type: "https", url: tile.url });
  return steps;
}

export type Destination =
  | { kind: "youtube"; url: string }
  | { kind: "drm-app"; tile: Tile; url: string }
  | { kind: "web"; url: string };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith("." + domain);
}

/** Where a URL (tile, address bar, link tapped in a page) should go. */
export function destinationFor(url: string): Destination {
  const host = hostOf(url);
  if (host) {
    for (const t of TILES) {
      if (t.hosts.some((h) => hostMatches(host, h))) {
        if (t.kind === "youtube") return { kind: "youtube", url };
        if (t.kind === "drm-app") return { kind: "drm-app", tile: t, url };
      }
    }
  }
  return { kind: "web", url };
}

export function tileDestination(tile: Tile): Destination {
  if (tile.kind === "youtube") return { kind: "youtube", url: tile.url };
  if (tile.kind === "drm-app") return { kind: "drm-app", tile, url: tile.url };
  return { kind: "web", url: tile.url };
}

/** Honest label shown under / after the tap for app tiles. */
export function tileHint(tile: Tile): string | null {
  return tile.kind === "drm-app" ? `Opens the ${tile.label} app` : null;
}

/** Every URL scheme the app asks iOS about (goes into Info.plist LSApplicationQueriesSchemes). */
export function querySchemes(): string[] {
  return TILES.flatMap((t) => (t.scheme ? [t.scheme.replace(/:\/\/.*$/, "").replace(/:$/, "")] : []));
}
