// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { SITE_BG, SITE_DARK_BG_SCRIPT, FIRST_RESULT_SCRIPT, shouldAllowSiteLoad, siteNavigateScript } from "../src/youtube-site-core.ts";
import { YOUTUBE_MEDIA_SCRIPT } from "../src/youtube-page-core.ts";
import { YOUTUBE_VISIBILITY_SCRIPT } from "../src/background-core.ts";
import { shouldAllowBrowserNavigation } from "../src/youtube-nav-guard-core.ts";
import {
  IMMERSIVE_SWIPE_EDGE_WIDTH,
  IMMERSIVE_BACK_SIZE,
  SITE_BACK_LEFT,
  YOUTUBE_MINI_PLAYER_HEIGHT,
  YOUTUBE_PIVOT_BAR_HEIGHT,
  siteBackButtonPosition,
} from "../src/youtube-immersive-layout.ts";

// The injected page script starts timers; never let them keep the test process alive.
const __si = globalThis.setInterval;
globalThis.setInterval = ((f, ms) => { const t = __si(f, ms); (t as any)?.unref?.(); return t; }) as any;


const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

// --- 1. edge swipe goes back inside YouTube -------------------------------------------------------------------------------

test("browse page: the iOS edge swipe goes back in YouTube's history; watch page: the edge swipe only minimizes (never leaves the video)", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const browse = host.slice(host.indexOf("function BrowsePage"), host.indexOf("function WatchPage"));
  const watch = host.slice(host.indexOf("function WatchPage"));
  assert.match(browse, /allowsBackForwardNavigationGestures\n/);
  assert.doesNotMatch(browse, /PanResponder/, "no CarVee overlay on the browse page's left edge");
  assert.match(watch, /allowsBackForwardNavigationGestures=\{false\}/, "no history swipe on the playing page: it can never kill the song");
  assert.match(watch, /onPanResponderRelease: \(_, g\) => \{\n\s+if \(g\.dx > 48 \|\| g\.vx > 0\.5\) onMinimize\(\);/, "the edge swipe on the video page = minimize");
  assert.doesNotMatch(host, /yt-site-swipe-back|swipeClose/);
  const layout = read("../app/_layout.tsx");
  // A plain in-stack screen with a quick native fade (the pre-warmed page fades in above it at the same time).
  assert.match(layout, /name="youtube" options=\{o\(nav\.fade, \{ animationDuration: duration\.fast, gestureEnabled: false, fullScreenGestureEnabled: false, contentStyle: \{ backgroundColor: YOUTUBE_CHROME_BG \} \}\)\}/);
  // Build 141 froze: the route was an iOS modal (transparentModal), which sits ABOVE the root-level YouTube page and swallows every
  // touch. The routes that show the YouTube page must never be presented modally.
  for (const name of ["youtube", "browser"]) {
    const line = layout.split("\n").find((l) => l.includes(`name="${name}"`));
    assert.ok(line, name);
    assert.doesNotMatch(line, /presentation:/, `${name} must stay a normal stack screen under the YouTube page`);
  }
  assert.match(layout, /name="browser" options=\{o\(nav\.modal, \{ gestureEnabled: false, fullScreenGestureEnabled: false/);
  // Only the floating button leaves YouTube for CarVee home.
  assert.match(host, /testID="yt-site-back"/);
  assert.match(host, /onPress=\{onBack\}/);
});

// --- 2. no blank flash ----------------------------------------------------------------------------------------------------

test("dark behind the WebView and from the first paint; no reloads of our own on tap", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /web: \{ flex: 1, backgroundColor: YOUTUBE_CHROME_BG \}/);
  assert.match(host, /style=\{styles\.web\}/);
  assert.equal(SITE_BG, "#0f0f0f");
  assert.match(host, /SITE_DARK_BG_SCRIPT/);
  // The only things that change the page: first load, a library / voice request, a crash. Never on re-render or on a tap.
  const browse = host.slice(host.indexOf("function BrowsePage"), host.indexOf("function WatchPage"));
  const watch = host.slice(host.indexOf("function WatchPage"));
  assert.equal((browse.match(/setSource\(/g) ?? []).length, 2, "browse: first load + crash recovery only");
  // watch: every chosen video is a fresh page in a new slot (the old one keeps playing until it starts); crash = same slot reloads
  assert.equal((watch.match(/setSource\(/g) ?? []).length, 0);
  assert.match(watch, /setSlots\(\(s\) => \[\.\.\.s\.filter\(\(x\) => x\.id === audioId\.current\), \{ id, uri: site\.watchUrl, key: 0 \}\]\);/);
  assert.doesNotMatch(host, /\.reload\(/);
  assert.match(host, /onShouldStartLoadWithRequest=/);
  assert.match(host, /if \(!shouldAllowBrowserNavigation\(r\.url\)\) return false;/, "Open App / app hand-offs are still refused on both pages");
  assert.doesNotMatch(host, /stopLoading|goBack\(\)|goForward\(\)/);
});

test("YouTube's own SPA navigation is used for CarVee's next / previous / first result (anchor click, full load only as fallback)", () => {
  const clicked = [];
  const assigned = [];
  const video = { paused: false, ended: false, currentTime: 1, duration: 200, play() {}, pause() {}, addEventListener() {} };
  const anchor = { click: () => clicked.push("a"), getAttribute: () => "/watch?v=ccccccccccc" };
  const doc = {
    title: "T - YouTube",
    querySelector: (sel) => (sel === "video" ? video : /watch\?v=ccccccccccc/.test(sel) ? anchor : null),
    querySelectorAll: () => [anchor],
  };
  const store = {};
  const win = { addEventListener() {}, ReactNativeWebView: { postMessage() {} } };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/watch?v=aaaaaaaaaaa", search: "?v=aaaaaaaaaaa", pathname: "/watch", assign: (u) => assigned.push(u) };
  new Function("document", "window", "location", "sessionStorage", YOUTUBE_MEDIA_SCRIPT)(doc, win, loc, { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) });
  clearInterval(win.__carveeYt._t);
  win.__carveeYt.next();
  assert.deepEqual(clicked, ["a"], "tapped YouTube's own link: no full page load");
  assert.deepEqual(assigned, []);
  assert.match(FIRST_RESULT_SCRIPT, /a\.click\(\)/);
});

test("dark background script: only on YouTube, only when dark, survives a missing <html> at document start", () => {
  const run = ({ hostname, dark, rootAtStart }) => {
    const appended = [];
    const root = { appendChild: (n) => appended.push(n) };
    let observer;
    const doc = {
      documentElement: rootAtStart ? root : null,
      getElementById: () => null,
      createElement: () => ({}),
    };
    const win = { matchMedia: () => ({ matches: dark }) };
    class MO { constructor(cb) { observer = cb; } observe() {} disconnect() {} }
    new Function("document", "window", "location", "MutationObserver", SITE_DARK_BG_SCRIPT)(doc, win, { hostname }, MO);
    if (!rootAtStart && observer) { doc.documentElement = root; observer(); }
    return appended;
  };
  assert.equal(run({ hostname: "m.youtube.com", dark: true, rootAtStart: true }).length, 1);
  assert.match(run({ hostname: "m.youtube.com", dark: true, rootAtStart: true })[0].textContent, /background-color:#0f0f0f/);
  assert.equal(run({ hostname: "m.youtube.com", dark: true, rootAtStart: false }).length, 1, "added as soon as <html> exists");
  assert.equal(run({ hostname: "example.com", dark: true, rootAtStart: true }).length, 0);
  assert.equal(run({ hostname: "m.youtube.com", dark: false, rootAtStart: true }).length, 0, "a light page is never darkened");
});

// --- 3. back button placement ---------------------------------------------------------------------------------------------

test("the floating back button floats above YouTube's tab bar and docked mini-player, on the left, outside the edge-swipe zone", () => {
  const screen = { w: 393, h: 852 };
  for (const insets of [{ top: 59, bottom: 34, left: 0, right: 0 }, { top: 47, bottom: 34, left: 0, right: 0 }, { top: 20, bottom: 0, left: 0, right: 0 }]) {
    const p = siteBackButtonPosition(insets);
    // YouTube's bottom stack from the bottom edge: home indicator, pivot bar, then the docked mini-player.
    const stackTop = insets.bottom + YOUTUBE_PIVOT_BAR_HEIGHT + YOUTUBE_MINI_PLAYER_HEIGHT;
    assert.ok(p.bottom >= stackTop, "never over the pivot bar or the mini-player (thumbnail, play / pause, close)");
    assert.ok(p.left >= IMMERSIVE_SWIPE_EDGE_WIDTH + 4, "never in the iOS edge-swipe zone");
    assert.ok(p.left + IMMERSIVE_BACK_SIZE < screen.w / 4, "left side only: the right side holds the mini-player's play / close");
    assert.equal(p.width, 44);
    assert.ok(SITE_BACK_LEFT >= 24);
  }
});

test("only the floating back button and the docked bar (tap, expand, X — like YouTube's own mini-bar) are added: AirPlay sits at the top-right of the playing video, not on the swipe-down bar", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const ids = [...new Set([...host.matchAll(/<Pressable[\s\S]*?testID="([^"]+)"/g)].map((m) => m[1]))].sort();
  assert.deepEqual(ids, ["yt-mini-close", "yt-mini-expand", "yt-mini-tap", "yt-site-back"]);
  assert.doesNotMatch(host, /yt-mini-airplay/, "no AirPlay on the docked swipe-down bar");
  const bar = host.slice(host.indexOf("const DockedBar"), host.indexOf("function BrowsePage"));
  assert.doesNotMatch(bar, /AirPlayRouteButton/);
  assert.match(host, /testID="yt-watch-airplay"/);
  assert.match(host, /AirPlayRouteButton/);
  assert.match(host, /site\.mode === "watch"/);
  assert.match(host, /watchAirPlay/);
  assert.match(host, /top: WATCH_PLAYER_TOP \+ 10/);
  // The back button sits on the left, above the bar; the bar only exists while docked (miniVisible), like YouTube's / Video Lite's.
  assert.doesNotMatch(/floatBack: \{[^}]*\}/.exec(host)[0], /right:/);
  assert.match(host, /\{miniVisible \? <DockedBar style=\{barStyle\} onClose=\{onX\} \/> : null\}/);
  assert.match(host, /<Animated\.View style=\{\[styles\.bar, \{ height: MINI_BAR_HEIGHT \}, style\]\} testID="yt-mini-player">/);
  // a static thumbnail, never the live video: the watch page is fully faded out once docked
  assert.match(host, /<Image source=\{\{ uri: thumb \|\| \(id \? `https:\/\/i\.ytimg\.com\/vi\/\$\{id\}\/mqdefault\.jpg` : undefined\) \}\} style=\{styles\.barThumb\}/);
  assert.doesNotMatch(host, /yt-mini-playpause|yt-mini-next/);
  assert.doesNotMatch(host, /menu|ellipsis|fab|TabBar|BottomBar/i);
  const watch = host.slice(host.indexOf("function WatchPage"));
  assert.match(watch, /allowsAirPlayForMediaPlayback/);
  assert.match(watch, /mediaPlaybackRequiresUserAction=\{false\}/);
});

// --- 4. searching while a video plays ------------------------------------------------------------------------------------

test("injected scripts never pause the song while the user searches or browses", () => {
  // The page's own pause() (what YouTube would call when the page changes under it) is blocked without a real touch on it.
  const listeners = {};
  let pauses = 0;
  const proto = { pause() { pauses++; } };
  const win = {
    addEventListener: (n, f) => ((listeners[n] ??= []).push(f)),
    HTMLMediaElement: { prototype: proto },
  };
  const doc = { addEventListener: (n, f) => ((listeners[n] ??= []).push(f)), hidden: false };
  new Function("document", "window", "HTMLMediaElement", YOUTUBE_VISIBILITY_SCRIPT)(doc, win, win.HTMLMediaElement);
  proto.pause();
  assert.equal(pauses, 0, "no gesture: a page-originated pause is ignored");
  assert.ok(!YOUTUBE_MEDIA_SCRIPT.includes("onfocus") && !/\.pause\(\)/.test(YOUTUBE_MEDIA_SCRIPT.replace(/function pause\(\)[^\n]*/, "")), "the media script pauses only through its own pause()");
});

test("search results, watch pages and in-page links pass the navigation guard; app hand-offs do not", () => {
  for (const ok of ["https://m.youtube.com/results?search_query=lofi", "https://m.youtube.com/watch?v=abc&pp=x", "https://m.youtube.com/", "about:blank"]) {
    assert.equal(shouldAllowBrowserNavigation(ok), true, ok);
  }
  for (const no of ["vnd.youtube://watch?v=abc", "youtube://x", "https://apps.apple.com/app/youtube/id544007664", "https://m.youtube.com/watch?v=a&redirect_app_store_ios=1"]) {
    assert.equal(shouldAllowBrowserNavigation(no), false, no);
  }
});

test("the end-of-video watchdog never takes over the page while the user is browsing results or search", () => {
  const timers = [];
  const ended = [];
  const video = { paused: true, ended: true, currentTime: 90, duration: 90, play() {}, pause() {}, addEventListener(n, f) { if (n === "ended") ended.push(f); } };
  const calls = [];
  const win = { movie_player: { nextVideo: () => calls.push("next"), getVideoData: () => ({ video_id: "aaaaaaaaaaa", title: "A" }) }, addEventListener() {}, setTimeout: (fn, ms) => timers.push(fn), ReactNativeWebView: { postMessage() {} } };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/results?search_query=x", search: "?search_query=x", pathname: "/results" };
  new Function("document", "window", "location", "sessionStorage", YOUTUBE_MEDIA_SCRIPT)({ title: "x - YouTube", querySelector: (s) => (s === "video" ? video : null), querySelectorAll: () => [] }, win, loc, { getItem: () => null, setItem() {} });
  clearInterval(win.__carveeYt._t);
  ended.forEach((f) => f());
  timers.forEach((f) => f());
  assert.deepEqual(calls, []);
});

// --- Recording 4: a newly chosen video must start playing; YouTube's own mini-player must work --------------------------------

function mediaEnv(pathname, id) {
  const timers = [];
  const played = [];
  const video = { paused: true, ended: false, readyState: 4, currentTime: 0, duration: 200, addEventListener() {}, play() { played.push("play"); video.paused = false; return Promise.resolve(); }, pause() { video.paused = true; } };
  const win = {
    addEventListener() {},
    ReactNativeWebView: { postMessage() {} },
    movie_player: { getVideoData: () => ({ video_id: id, title: "T" }) },
  };
  const loc = { hostname: "m.youtube.com", href: `https://m.youtube.com${pathname}?v=${id}`, search: `?v=${id}`, pathname };
  const fakeInterval = (fn) => { timers.push(fn); return timers.length; };
  const doc = { title: "T - YouTube", querySelector: (s) => (s === "video" ? video : null), querySelectorAll: () => [] };
  new Function("document", "window", "location", "sessionStorage", "setInterval", "clearInterval", YOUTUBE_MEDIA_SCRIPT)(
    doc, win, loc, { getItem: () => null, setItem() {} }, fakeInterval, () => {},
  );
  return { win, video, played, timers, doc, loc };
}

test("a video the user just chose that YouTube left paused is started (arming happens once per new video)", () => {
  const { win, video, played, timers } = mediaEnv("/watch", "aaaaaaaaaaa");
  assert.equal(win.__carveeAllowPause, false, "a previous user pause never blocks a new choice");
  // no 1 s tracker any more (event-driven): timers[0] = the autoplay retry armed for this video (bounded, stops once playing)
  assert.equal(timers.length, 1, "retry armed, nothing else polls");
  timers[0]();
  assert.deepEqual(played, ["play"], "paused after load -> play()");
  timers[0]();
  assert.deepEqual(played, ["play"], "already playing: no second play()");
});

test("autoplay retry gives way to the user: a pause (touch / lock screen / car) ends it", () => {
  const { win, video, played, timers } = mediaEnv("/watch", "bbbbbbbbbbb");
  win.__carveeAllowPause = true; // set by the pause hook / the media script's own pause()
  timers[0]();
  assert.deepEqual(played, [], "a deliberate pause is never undone");
});

test("no autoplay arming away from watch pages (results, home, mini-player browsing)", () => {
  const { timers, played } = mediaEnv("/results", "ccccccccccc");
  assert.equal(timers.length, 0, "nothing polls (event-driven)");
  timers.forEach((t) => t());
  assert.deepEqual(played, []);
});

test("a request for a video taps YouTube's own link when it is on the page (song keeps playing until the new one starts)", () => {
  const run = (hasLink) => {
    const clicked = [];
    const assigned = [];
    const doc = { querySelector: (sel) => (hasLink && /v=dQw4w9WgXcQ/.test(sel) ? { click: () => clicked.push("a") } : null) };
    new Function("document", "window", "location", siteNavigateScript("https://m.youtube.com/watch?v=dQw4w9WgXcQ"))(doc, {}, { assign: (u) => assigned.push(u) });
    return { clicked, assigned };
  };
  assert.deepEqual(run(true), { clicked: ["a"], assigned: [] });
  assert.deepEqual(run(false), { clicked: [], assigned: ["https://m.youtube.com/watch?v=dQw4w9WgXcQ"] });
  assert.match(read("../src/components/youtube-site-host.tsx"), /inject\(siteNavigateScript\(site\.navUrl\)\)/);
});

test("nothing of ours can block YouTube's own mini-player (bar, play / pause, next, X, expand)", () => {
  // Touch / pointer listeners we add are passive observers: no preventDefault, no stopPropagation, no gesture handler over the page.
  const touchPart = YOUTUBE_VISIBILITY_SCRIPT.slice(YOUTUBE_VISIBILITY_SCRIPT.indexOf("var touched"));
  const touchLine = touchPart.split("\n")[0] + touchPart.split("\n")[1];
  assert.match(touchLine, /passive:true/);
  assert.doesNotMatch(touchLine, /preventDefault|stopPropagation|stopImmediatePropagation/);
  for (const script of [YOUTUBE_MEDIA_SCRIPT]) assert.doesNotMatch(script, /preventDefault|stopPropagation|touchstart|touchmove/);
  // The only events we swallow are lifecycle ones, never touch / pointer / click.
  const swallowed = /\['visibilitychange'[^\]]*\]/.exec(YOUTUBE_VISIBILITY_SCRIPT)[0];
  assert.doesNotMatch(swallowed, /touch|pointer|click|mouse/);
  const host = read("../src/components/youtube-site-host.tsx");
  // No gesture layer over the page: the swipe-down is read by the watch page itself; the only RN responder is the thin left edge.
  assert.doesNotMatch(host, /GestureDetector|usePanGesture|onStartShouldSetResponder|onTouchStart/);
  assert.equal((host.match(/PanResponder\.create/g) ?? []).length, 1);
  // If YouTube's own mini-player ever shows, ours stands down (see youtube-split-core.test.ts).
  // The mini-player's own pause / close (a real touch) goes through; a pause with no touch does not.
  const listeners = {};
  let pauses = 0;
  const proto = { pause() { pauses++; } };
  const win = { addEventListener: (n, f) => ((listeners[n] ??= []).push(f)), HTMLMediaElement: { prototype: proto } };
  const doc = { addEventListener: (n, f) => ((listeners[n] ??= []).push(f)), hidden: false };
  new Function("document", "window", "HTMLMediaElement", YOUTUBE_VISIBILITY_SCRIPT)(doc, win, win.HTMLMediaElement);
  listeners.touchstart.forEach((f) => f({}));
  proto.pause();
  assert.equal(pauses, 1, "tap on the mini-player's pause / X: allowed");
  assert.equal(win.__carveeAllowPause, true);
  listeners.playing.forEach((f) => f({}));
  assert.equal(win.__carveeAllowPause, false, "playing again re-arms the lock protection");
});

test("back-swipe never kills the song: a whole-document back is refused while playing, in-page history and everything else is untouched", () => {
  const allow = (o) => shouldAllowSiteLoad({ allowedByGuard: true, ...o });
  assert.equal(allow({ navigationType: "backforward", isTopFrame: true, playing: true }), false);
  assert.equal(allow({ navigationType: "backforward", isTopFrame: true, playing: false }), true, "nothing playing: normal back");
  assert.equal(allow({ navigationType: "backforward", isTopFrame: false, playing: true }), true, "frames are not the page");
  assert.equal(allow({ navigationType: "click", isTopFrame: true, playing: true }), true);
  assert.equal(allow({ navigationType: "other", isTopFrame: true, playing: true }), true);
  assert.equal(shouldAllowSiteLoad({ allowedByGuard: false, navigationType: "click", isTopFrame: true, playing: false }), false, "the app hand-off guard still wins");
});
