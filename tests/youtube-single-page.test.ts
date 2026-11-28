// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Build 142 follow-ups (Deep, Nov 24): Video Lite's approach is the default: ONE plain m.youtube.com page, YouTube's own watch page
// and mini-bar, nothing of ours over it except back, AirPlay, ad blocking, the Open-App block, background play, lock-screen
// next / previous, no 2x / no jumps from a hold, and no muted inline previews. The two-page split stays behind a flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { SINGLE_PAGE_SCRIPT, BROWSE_PAGE_SCRIPT, WATCH_PAGE_SCRIPT, youtubeSinglePage } from "../src/youtube-split-core.ts";
import { YOUTUBE_MEDIA_SCRIPT } from "../src/youtube-page-core.ts";
import { YOUTUBE_VISIBILITY_SCRIPT } from "../src/background-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

function sandbox(path = "/results") {
  const L = {};
  const posted = [];
  const realPaused = [];
  const video = { tagName: "VIDEO", playbackRate: 1, currentTime: 30, duration: 200, paused: false, muted: false };
  const player = { closest: (s) => (/#movie_player|html5-video-player|#player/.test(s) ? player : null) };
  class HTMLMediaElement {}
  HTMLMediaElement.prototype.pause = function () {};
  HTMLMediaElement.prototype.__carveeRealPause = function () { realPaused.push(this); this.paused = true; };
  const document = {
    addEventListener: (n, f) => { (L[n] ||= []).push(f); },
    querySelector: (s) => (/video/.test(s) && !/miniplayer/.test(s) ? video : null),
  };
  const window = { ReactNativeWebView: { postMessage: (m) => posted.push(JSON.parse(m)) } };
  const location = { pathname: path, search: path.startsWith("/watch") ? "?v=abc" : "" };
  new Function("window", "document", "location", "HTMLMediaElement", "setTimeout", SINGLE_PAGE_SCRIPT)(window, document, location, HTMLMediaElement, (f) => f());
  const fire = (n, e) => (L[n] || []).forEach((f) => f(e));
  return { L, fire, video, player, posted, realPaused, location };
}

test("two-page is the default again (m.youtube.com has no mini-player); EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE=true is the only way to the single page", () => {
  assert.equal(youtubeSinglePage(undefined), false);
  assert.equal(youtubeSinglePage(""), false);
  assert.equal(youtubeSinglePage("false"), false);
  assert.equal(youtubeSinglePage("true"), true);
  assert.equal(youtubeSinglePage(" TRUE "), true);
});

test("a hold on the player never turns on YouTube's 2x and never jumps; the speed menu still works afterwards", () => {
  const s = sandbox("/watch");
  s.fire("touchstart", { target: s.player });
  s.video.playbackRate = 2;
  s.fire("ratechange", { target: s.video });
  assert.equal(s.video.playbackRate, 1, "long-press 2x put back to 1");
  s.video.currentTime = 40; // double-tap +10 s
  s.fire("seeking", { target: s.video });
  assert.ok(Math.abs(s.video.currentTime - 30) < 1.5, "double-tap jump undone");
  s.fire("touchend", {});
  // long after the touch: a deliberate speed from YouTube's settings menu stays
  const s2 = sandbox("/watch");
  s2.video.playbackRate = 1.5;
  s2.fire("ratechange", { target: s2.video });
  assert.equal(s2.video.playbackRate, 1.5);
});

test("the progress bar still seeks", () => {
  const s = sandbox("/watch");
  const bar = { closest: (sel) => (/progress-bar|slider/.test(sel) ? bar : /#movie_player|html5-video-player/.test(sel) ? bar : null) };
  s.fire("touchstart", { target: bar });
  s.video.currentTime = 120;
  s.fire("seeking", { target: s.video });
  assert.equal(s.video.currentTime, 120);
});

test("muted inline previews in the feed are stopped for real (past the pause guard); a video the user tapped is never touched", () => {
  const s = sandbox("/results");
  s.video.muted = true;
  s.fire("play", { target: s.video });
  assert.equal(s.realPaused.length, 1, "preview stopped with the real pause");
  const t = sandbox("/results");
  t.video.muted = true;
  t.fire("click", { target: { closest: () => null } });
  t.fire("play", { target: t.video });
  assert.equal(t.realPaused.length, 0, "a tap just before = the user's video");
  const w = sandbox("/watch");
  w.video.muted = true;
  w.fire("play", { target: w.video });
  assert.equal(w.realPaused.length, 0, "never on a watch page");
  assert.match(YOUTUBE_VISIBILITY_SCRIPT, /proto\.__carveeRealPause=orig;/);
});

test("a tap on a feed item's preview area opens the item's own watch link (never the muted preview)", () => {
  const s = sandbox("/results");
  let clicked = 0;
  const link = { click: () => clicked++ };
  const item = { querySelector: () => link };
  const overlay = { closest: (sel) => (sel.startsWith("ytm-media-item") ? item : /ytm-thumbnail-cover|inline-player/.test(sel) ? overlay : sel.startsWith("button") ? overlay : null) };
  let prevented = 0;
  s.fire("click", { target: overlay, preventDefault: () => prevented++, stopImmediatePropagation: () => {} });
  assert.equal(clicked, 1);
  assert.equal(prevented, 1);
  // the item's ⋮ menu is left alone
  const menu = { closest: (sel) => (sel.startsWith("ytm-media-item") ? item : sel.startsWith("button") ? menu : null) };
  s.fire("click", { target: menu, preventDefault: () => prevented++, stopImmediatePropagation: () => {} });
  assert.equal(clicked, 1);
});

test("a hand-picked video tells CarVee (so it may take over from the radio)", () => {
  const s = sandbox("/watch");
  s.fire("touchstart", { target: { closest: () => null } });
  s.fire("play", { target: s.video });
  assert.deepEqual(s.posted.at(-1), { t: "user-play" });
});

test("host: the single-page path (flag) is one WebView with only back + AirPlay over it; crash recovery", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /const SINGLE = youtubeSinglePage\(process\.env\.EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE\);/);
  assert.match(host, /return SINGLE \? <SingleSiteView \/> : <SiteView \/>;/);
  const single = host.slice(host.indexOf("function SingleSiteView"), host.indexOf("const barKey"));
  assert.equal((single.match(/^\s+<WebView<\{\}>$/gm) ?? []).length, 1, "exactly one WebView");
  assert.doesNotMatch(single, /DockedBar|WatchPage|BrowsePage|WATCH_PAGE_SCRIPT|BROWSE_PAGE_SCRIPT|miniClassScript/);
  assert.match(single, /SINGLE_PAGE_SCRIPT \+/);
  assert.match(single, /YOUTUBE_OPEN_APP_BLOCK_SCRIPT \+\n\s+ADBLOCK_JS/);
  assert.match(single, /scopedVisibilityScript\(YOUTUBE_MEDIA_SCRIPT\) \+\n\s+MEDIA_SESSION_SCRIPT/);
  assert.match(single, /onContentProcessDidTerminate=\{\(\) => \{[\s\S]*planCrashRecovery/);
  assert.match(single, /testID="yt-site-back"/);
  assert.match(single, /testID="yt-watch-airplay"/);
  assert.match(single, /onNext: \(\) => inject\(NEXT_SCRIPT\), onPrevious: \(\) => inject\(PREV_SCRIPT\)/);
  assert.match(single, /shouldAllowSiteLoad\(/, "a back-swipe that would reload the page while playing is not taken");
  assert.doesNotMatch(single, /useSyncExternalStore/, "no re-renders from player reports");
});

test("two-page fallback: the browse page never loads media and a tap anywhere on an item opens it", () => {
  assert.match(BROWSE_PAGE_SCRIPT, /\['src','srcObject'\]\.forEach/);
  assert.match(BROWSE_PAGE_SCRIPT, /MP\.load=function\(\)\{\}/);
  assert.match(BROWSE_PAGE_SCRIPT, /var it=t&&t\.closest\?t\.closest\(ITEM\):null/);
  // the drag's release reaches YouTube so its long-press 2x always ends
  assert.match(WATCH_PAGE_SCRIPT, /post\(\{t:'mini',phase:'end',dy:Math\.max\(0,dy\),vy:c\.vy,h:c\.h,top:c\.top\}\)\}catch/);
  assert.match(WATCH_PAGE_SCRIPT, /function guarded\(\)\{return g\.on\|\|Date\.now\(\)<g\.until\|\|window\.__carveeDragging===true\|\|S\.on===true\}/);
});

test("no reload watchdog: YouTube holds a new video back 8-16 s, and reloading in that window restarted the hold (build 143)", () => {
  assert.doesNotMatch(YOUTUBE_MEDIA_SCRIPT, /watchdog|location\.assign\('\/watch\?v='\+encodeURIComponent\(target\)\)/);
  assert.match(YOUTUBE_MEDIA_SCRIPT, /function next\(\)\{window\.__carveeWant='\*';var p=player\(\);if\(window\.__carveeFresh===true/);
});

// --- build 144 candidate: fresh watch pages, the old song plays on until the new one starts --------------------------------
import { parseYoutubePageMessage } from "../src/youtube-page-core.ts";

test("next on a two-page watch page asks CarVee for a fresh page (yt-open with the related video); playlists keep YouTube's own next", () => {
  const posted = [];
  const rel = { getAttribute: () => "/watch?v=bbbbbbbbbbb" };
  const doc = {
    readyState: "complete",
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: (s) => (/watch\?v=/.test(s) ? [rel] : []),
    title: "x",
  };
  const win = { __carveeFresh: true, ReactNativeWebView: { postMessage: (m) => posted.push(JSON.parse(m)) }, addEventListener() {}, history: { pushState() {}, replaceState() {} } };
  const loc = { hostname: "m.youtube.com", pathname: "/watch", search: "?v=aaaaaaaaaaa", href: "https://m.youtube.com/watch?v=aaaaaaaaaaa" };
  const store = {};
  const ls = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
  new Function("document", "window", "location", "localStorage", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "MutationObserver", YOUTUBE_MEDIA_SCRIPT)(doc, win, loc, ls, () => 0, () => {}, () => 0, () => {}, undefined);
  win.__carveeYt.next();
  assert.deepEqual(posted.filter((m) => m.type === "yt-open"), [{ type: "yt-open", id: "bbbbbbbbbbb" }]);
  assert.deepEqual(parseYoutubePageMessage('{"type":"yt-open","id":"bbbbbbbbbbb"}'), { type: "yt-open", videoId: "bbbbbbbbbbb" });
  assert.equal(parseYoutubePageMessage('{"type":"yt-open","id":"bad id!"}'), null);
  assert.deepEqual(parseYoutubePageMessage('{"type":"yt-open","id":"bbbbbbbbbbb","list":"RDbbbbbbbbbbb"}'), { type: "yt-open", videoId: "bbbbbbbbbbb", list: "RDbbbbbbbbbbb" });
});

test("watch slots: a chosen video opens as a fresh page shown at once; it takes over (sound, lock screen, commands) only when it really plays", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const watch = host.slice(host.indexOf("function WatchPage"), host.indexOf("const styles"));
  assert.match(watch, /"window\.__carveeFresh=true;" \+/);
  // "really plays" = its time is moving (the page's 'audible' message), not "playing" during YouTube's start hold (build 145 fix)
  assert.match(watch, /if \(isAudible\(raw, p\.vid\)\) \{\n\s+(noteYoutubeDjMessage\(raw\);\n\s+)?promote\(id\);/);
  // crossfade: the old song fades out (then stops) only once the new one plays
  assert.match(watch, /webRef\.current = refs\.current\[id\] \?\? null;\n(\s+\/\/.*\n)*\s+injectTo\(old, keepPlayingScript\(0\) \+ FADE_OUT_STOP_SCRIPT\);/, "old page faded / stopped only after the new one plays");
  assert.match(watch, /openYoutubeWatch\(`\$\{SITE_HOME\}\/watch\?v=\$\{msg\.videoId\}\$\{msg\.list \? `&list=\$\{msg\.list\}` : ""\}`, "", \{ user: false, title: msg\.title \}\)/);
  assert.match(watch, /if \(AppState\.currentState === "active"\) promote\(p\.id\);/, "locked: a page that never starts never silences the old song");
  assert.doesNotMatch(watch, /watchSwitchScript/);
});

test("native: the post-skip keep-awake covers YouTube's hold (~27 s, play nudges up to 24 s)", () => {
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /for delay in \[1\.0, 2\.5, 4\.0, 6\.0, 9\.0, 12\.0, 15\.0, 18\.0, 21\.0, 24\.0\] \{/);
  assert.match(swift, /DispatchQueue\.main\.asyncAfter\(deadline: \.now\(\) \+ 27\.0, execute: done\)/);
});
