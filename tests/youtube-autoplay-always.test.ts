// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Deep: "auto play next song should always be on youtube" + quicker lock-screen next / back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { YOUTUBE_MEDIA_SCRIPT } from "../src/youtube-page-core.ts";
import { AUTONAV_SCRIPT } from "../src/youtube-split-core.ts";
import { YOUTUBE_RESUME_PLAY_SCRIPT } from "../src/background-core.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// A finished watch page with one related video; returns what the page did when the song ended.
function endedPage(win: Record<string, unknown>) {
  const timers: { fn: () => void; ms: number }[] = [];
  const ended: (() => void)[] = [];
  const posted: string[] = [];
  const clicks: string[] = [];
  const replaced: string[] = [];
  let id = "aaaaaaaaaaa";
  const video = { paused: true, ended: true, readyState: 4, currentTime: 200, duration: 200, play() {}, pause() {}, addEventListener(n: string, f: () => void) { if (n === "ended") ended.push(f); } };
  const link = { getAttribute: () => "/watch?v=bbbbbbbbbbb", click: () => clicks.push("bbbbbbbbbbb") };
  const doc = {
    title: "A - YouTube",
    querySelector: (s: string) => (s === "video" ? video : s.includes("bbbbbbbbbbb") ? link : null),
    querySelectorAll: (s: string) => (s.includes("/watch?v=") ? [link] : []),
    addEventListener() {},
  };
  Object.assign(win, {
    __carveeFresh: true,
    addEventListener() {},
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }),
    ReactNativeWebView: { postMessage: (m: string) => posted.push(m) },
    movie_player: { getVideoData: () => ({ video_id: id, title: "A" }) },
    __carveeFadeOut: (_ms: number, _w: boolean, cb: () => void) => { posted.push("fade"); cb(); },
  });
  const loc = { hostname: "m.youtube.com", href: `https://m.youtube.com/watch?v=${id}`, search: `?v=${id}`, pathname: "/watch", replace: (u: string) => replaced.push(u), assign() {} };
  new Function("document", "window", "location", "sessionStorage", "localStorage", "setInterval", "clearInterval", YOUTUBE_MEDIA_SCRIPT)(
    doc, win, loc, { getItem: () => null, setItem() {} }, { getItem: () => null, setItem() {} }, () => 0, () => {},
  );
  ended.forEach((f) => f());
  return { timers, posted, clicks, replaced, setId: (v: string) => (id = v) };
}

test("locked / in the background: wait 2 s for YouTube autoplay, then start the next song if it has not advanced", () => {
  const win: Record<string, unknown> = { __carveeBackground: true };
  const r = endedPage(win);
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, 2000, "lets YouTube's own autoplay advance first");
  assert.ok(r.posted.includes('{"type":"yt-skip"}'), "native holds the app awake and the lock-screen clock stops at 0:00");
  r.timers[0].fn();
  assert.deepEqual(r.clicks, ["bbbbbbbbbbb"], "the same page and <video> play the next song (YouTube's own in-page navigation)");
  assert.ok(!r.posted.includes("fade"), "a song that already ended is not faded");
  assert.ok(!r.posted.some((m) => m.includes("yt-open")), "no round trip to the app, no new WebView");
  assert.equal(win.__carveeGoFaded, false);
});

test("in the app: wait 2 s for YouTube autoplay, then the next song via the app if it has not advanced", () => {
  const r = endedPage({});
  assert.equal(r.timers[0].ms, 2000);
  assert.ok(!r.posted.includes('{"type":"yt-skip"}'));
  r.timers[0].fn();
  assert.ok(r.posted.some((m) => m.includes('"yt-open"') && m.includes("bbbbbbbbbbb")));
  assert.deepEqual(r.clicks, []);
});

test("the end-of-video step does nothing if the user already moved on", () => {
  const r = endedPage({ __carveeBackground: true });
  r.setId("ccccccccccc");
  r.timers[0].fn();
  assert.deepEqual(r.clicks, []);
});

test("reload mode (off by default): a lock-screen skip loads the new watch page fresh in the same WebView", () => {
  const r = endedPage({ __carveeBackground: true, __carveeSkipReload: true });
  r.timers[0].fn();
  assert.deepEqual(r.replaced, ["/watch?v=bbbbbbbbbbb"]);
  assert.deepEqual(r.clicks, []);
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /const LOCK_SKIP_RELOAD = false;/, "stays off until checked on an iPhone");
  assert.match(host, /\(LOCK_SKIP_RELOAD \? "window\.__carveeSkipReload=true;" : ""\)/);
});

function autonav(cookie: string, pressed: string | null) {
  const listeners: Record<string, (() => void)[]> = {};
  const clicks: number[] = [];
  const btn = pressed === null ? null : { click: () => { clicks.push(1); btn!.p = "true"; }, p: pressed };
  const doc = {
    cookie,
    querySelector: (s: string) => (btn && s.includes(`aria-pressed="${btn.p}"`) ? btn : null),
    addEventListener: (n: string, f: () => void) => ((listeners[n] ??= []).push(f)),
  };
  const timers: (() => void)[] = [];
  const win = { top: null as unknown, addEventListener: (n: string, f: () => void) => ((listeners[n] ??= []).push(f)) };
  win.top = win;
  new Function("document", "window", "location", "setTimeout", AUTONAV_SCRIPT)(doc, win, { hostname: "m.youtube.com" }, (f: () => void) => timers.push(f));
  return { doc, listeners, clicks, timers };
}

test("YouTube's Autoplay switch is forced on at every page load (PREF f5=20000), including a missing or 'off' cookie", () => {
  const a = autonav("PREF=tz=Australia.Adelaide&f5=30000; VISITOR=x", null);
  assert.match(a.doc.cookie, /^PREF=tz=Australia\.Adelaide&f5=20000; domain=\.youtube\.com; path=\/; max-age=\d+; secure$/);
  const b = autonav("PREF=tz=Australia.Adelaide", null);
  assert.match(b.doc.cookie, /^PREF=tz=Australia\.Adelaide&f5=20000; domain=\.youtube\.com; path=\/; max-age=\d+; secure$/, "a cookie with no f5 gets autoplay turned on");
  const c = autonav("PREF=tz=Australia.Adelaide&f5=20000", null);
  assert.equal(c.doc.cookie, "PREF=tz=Australia.Adelaide&f5=20000", "already on: the cookie is not touched");
  const d = autonav("", null);
  assert.match(d.doc.cookie, /^PREF=f5=20000; domain=\.youtube\.com; path=\/; max-age=\d+; secure$/, "no PREF cookie: autoplay is written on");
});

test("a switch showing 'off' is turned back on when a video plays, after a navigation, or after a tap on the player", () => {
  const a = autonav("", "false");
  a.listeners.playing.forEach((f) => f());
  assert.equal(a.clicks.length, 1);
  a.listeners.playing.forEach((f) => f());
  assert.equal(a.clicks.length, 1, "already on: left alone");
  const b = autonav("", "false");
  b.listeners.touchend.forEach((f) => f());
  b.timers.forEach((f) => f());
  assert.equal(b.clicks.length, 1);
  assert.ok(!/setInterval|MutationObserver/.test(AUTONAV_SCRIPT), "events only, no polling");
});

test("the watch page and the single page both carry the Autoplay-on script", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /SINGLE_PAGE_SCRIPT \+\s*AUTONAV_SCRIPT \+/);
  assert.match(host, /FADE_SCRIPT \+\s*AUTONAV_SCRIPT \+\s*WATCH_QUALITY_SCRIPT \+\s*YOUTUBE_PRECONNECT_SCRIPT \+\s*PAINTED_SCRIPT/);
});

test("keep-alive never restarts a song that has ended (the next one is on its way)", () => {
  const played: string[] = [];
  const video = { paused: true, ended: true, muted: false, play: () => (played.push("video"), Promise.resolve()) };
  new Function("document", "window", YOUTUBE_RESUME_PLAY_SCRIPT)({ querySelector: () => video }, {});
  assert.deepEqual(played, []);
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /if\(v\.paused&&!v\.ended\)\{var r=v\.play\(\)/);
});

test("autoplay scripts sit on the same persistent store, cookies and shared process pool in every slot", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.equal((host.match(/\{\.\.\.YOUTUBE_WEBVIEW_PERSISTENCE\}/g) || []).length, 3, "browse, single-page and watch/spare slots");
  assert.match(host, /SINGLE_PAGE_SCRIPT \+\s*AUTONAV_SCRIPT \+/);
  assert.match(host, /FADE_SCRIPT \+\s*AUTONAV_SCRIPT \+/);
  assert.match(host, /YOUTUBE_MEDIA_SCRIPT/);
});
