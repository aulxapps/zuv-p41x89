// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// CarVee's own YouTube mini-player: two WebViews (browse + watch), the watch page shrinks to a floating rectangle.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  BROWSE_PAGE_SCRIPT,
  MEDIA_SESSION_CLAIM_SCRIPT,
  MEDIA_SESSION_RELEASE_SCRIPT,
  MEDIA_SESSION_SCRIPT,
  MINI_BAR_HEIGHT,
  NEXT_SCRIPT,
  PREV_SCRIPT,
  barFade,
  leanJs,
  watchSwitchScript,
  MINI_NAV_HEIGHT,
  WATCH_PAGE_SCRIPT,
  browseUrlForLeave,
  isWatchUrl,
  miniClassScript,
  MINI_DOCK_MOTION,
  miniDockFrame,
  miniDockRelease,
  miniDockTx,
  miniGeometry,
  miniProgress,
  miniSnap,
  pageForUrl,
  parseSplitMessage,
  watchIdOf,
} from "../src/youtube-split-core.ts";
import { siteBackButtonPosition } from "../src/youtube-immersive-layout.ts";

const __si = globalThis.setInterval;
const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("which page loads what: videos go to the watch page, everything else to the browse page", () => {
  for (const u of ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/shorts/abcdefghijk", "https://youtu.be/dQw4w9WgXcQ", "https://m.youtube.com/live/xyzxyzxyzxy"]) {
    assert.equal(isWatchUrl(u), true, u);
    assert.equal(pageForUrl(u), "watch");
  }
  for (const u of ["https://m.youtube.com/", "https://m.youtube.com/results?search_query=lofi", "https://m.youtube.com/@RickAstleyYT", "https://example.com/watch?v=x", "not a url"]) {
    assert.equal(isWatchUrl(u), false, u);
  }
  assert.equal(watchIdOf("https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=RD1"), "dQw4w9WgXcQ");
  assert.equal(watchIdOf("https://youtu.be/dQw4w9WgXcQ?t=3"), "dQw4w9WgXcQ");
  assert.equal(watchIdOf("https://m.youtube.com/shorts/abcdefghijk"), "abcdefghijk");
  assert.equal(watchIdOf("https://m.youtube.com/"), "");
  assert.equal(browseUrlForLeave("https://m.youtube.com/@x"), "https://m.youtube.com/@x");
  assert.equal(browseUrlForLeave("https://evil.example/"), "https://m.youtube.com");
});

test("docked bar: full width just above YouTube's tab bar (like YouTube's / Video Lite's); the video travels straight down", () => {
  for (const [W, H, top, bottom] of [[390, 844, 47, 34], [393, 852, 59, 34], [430, 932, 59, 34], [375, 667, 20, 0]]) {
    const videoH = (W * 9) / 16;
    const g = miniGeometry({ W, H, top, bottomInset: bottom, videoH });
    assert.equal(g.barTop, H - bottom - MINI_NAV_HEIGHT - MINI_BAR_HEIGHT, "bar sits right on top of Home / Shorts / You");
    assert.equal(g.tx, (W - g.miniW) / 2, "the shrinking video ends on the midline, not the left thumbnail");
    assert.equal(miniDockTx(W, g.miniW, "left"), 0);
    assert.equal(miniDockTx(W, g.miniW, "center"), (W - g.miniW) / 2);
    assert.equal(g.miniW, Math.round((MINI_BAR_HEIGHT * 16) / 9));
    assert.ok(Math.abs(g.miniH - MINI_BAR_HEIGHT) <= 1, "a 16:9 video matches the bar's height");
    assert.ok(Math.abs(top + g.ty + g.miniH / 2 - (g.barTop + MINI_BAR_HEIGHT / 2)) < 0.5, "centred vertically in the bar");
    const back = siteBackButtonPosition({ top, bottom, left: 0, right: 0 });
    assert.ok(H - back.bottom <= g.barTop, "the back button sits above the bar");
  }
  assert.equal(barFade(0), 0);
  assert.equal(barFade(0.8), 0);
  assert.equal(barFade(1), 1, "bar fully there when the video has landed (the video has faded out)");
  // YouTube's nav measured by the browse page (e.g. 57 pt in Chrome's m.youtube.com): the bar sits on it, not over it
  const g = miniGeometry({ W: 390, H: 844, top: 47, bottomInset: 57 + 34 - MINI_NAV_HEIGHT, videoH: 219 });
  assert.equal(g.barTop, 844 - 34 - 57 - MINI_BAR_HEIGHT);
});

test("swipe-down interpolates X, Y and scale together down the midline (no sideways drift to the left)", () => {
  const W = 390, H = 844, top = 47, playerTop = 48, videoH = (W * 9) / 16;
  const g = miniGeometry({ W, H, top: top + playerTop, bottomInset: 34, videoH });
  const start = miniDockFrame({ W, geometry: g, playerTop, progress: 0 });
  const end = miniDockFrame({ W, geometry: g, playerTop, progress: 1 });
  const mid = miniDockFrame({ W, geometry: g, playerTop, progress: 0.5 });
  assert.equal(start.left, 0);
  assert.equal(start.right, W);
  assert.equal(start.centerX, W / 2);
  assert.equal(start.translateY, playerTop);
  assert.ok(Math.abs(end.left - (W - g.miniW) / 2) < 1e-6, "ends centred on the midline");
  assert.ok(Math.abs(end.right - (W + g.miniW) / 2) < 1);
  assert.ok(Math.abs(end.centerX - W / 2) < 1e-6, "the visual centre never leaves the midline");
  assert.ok(Math.abs(mid.centerX - W / 2) < 1e-6, "mid-swipe is still centred: no drift left");
  assert.ok(Math.abs(end.translateY - (playerTop + g.ty)) < 1e-6);
  // Midpoint is halfway on every axis at once (the old left-top shrink looked like left first, then down).
  assert.ok(Math.abs(mid.scale - (start.scale + end.scale) / 2) < 1e-6, "scale is linear with progress");
  assert.ok(Math.abs(mid.translateY - (start.translateY + end.translateY) / 2) < 1e-6, "Y is linear with progress");
  assert.ok(Math.abs(mid.right - (start.right + end.right) / 2) < 1, "width/X is linear with progress");
  assert.ok(mid.translateY > start.translateY && mid.translateY < end.translateY);
  assert.equal(MINI_DOCK_MOTION.endAlign, "center");
  assert.equal(MINI_DOCK_MOTION.origin, "left top");
});

test("release snaps in 0.2-0.3 s, inherits swipe speed, and a drag back up returns to full screen", () => {
  const travel = 600;
  const dock = miniDockRelease(0.5, 0, travel);
  assert.equal(dock.to, 1);
  assert.equal(dock.durationMs, MINI_DOCK_MOTION.durationMs);
  const flick = miniDockRelease(0.2, 2, travel);
  assert.equal(flick.to, 1, "a downward flick docks even before a third of the way");
  assert.ok(flick.durationMs >= MINI_DOCK_MOTION.durationMinMs && flick.durationMs <= MINI_DOCK_MOTION.durationMaxMs);
  assert.ok(flick.durationMs < dock.durationMs, "a faster swipe shortens the snap");
  const back = miniDockRelease(0.2, -0.2, travel);
  assert.equal(back.to, 0, "a slow drag back up cancels");
  assert.ok(back.durationMs >= MINI_DOCK_MOTION.durationMinMs && back.durationMs <= MINI_DOCK_MOTION.durationMaxMs);
  assert.ok(MINI_DOCK_MOTION.durationMs >= 200 && MINI_DOCK_MOTION.durationMs <= 300);
});

test("swipe-down follows the finger 1:1, docks past a third or on a flick, otherwise springs back", () => {
  const ty = 600;
  assert.equal(miniProgress(0, ty), 0);
  assert.equal(miniProgress(150, ty), 0.25);
  assert.equal(miniProgress(300, ty), 0.5, "the video has moved down exactly as far as the finger");
  assert.equal(miniProgress(900, ty), 1);
  assert.equal(miniProgress(-50, ty), 0);
  assert.equal(miniProgress(100, 0), 0);
  assert.equal(miniSnap(0.5, 0), "dock");
  assert.equal(miniSnap(0.1, 0), "full");
  assert.equal(miniSnap(0.1, 1.2), "dock", "a quick flick down docks");
  assert.equal(miniSnap(0.9, -1.2), "full", "a quick flick back up restores");
});

test("messages from the pages are validated", () => {
  assert.deepEqual(parseSplitMessage(JSON.stringify({ t: "open", url: "https://m.youtube.com/watch?v=dQw4w9WgXcQ", thumb: "x" })), { t: "open", url: "https://m.youtube.com/watch?v=dQw4w9WgXcQ", thumb: "x" });
  assert.equal(parseSplitMessage(JSON.stringify({ t: "open", url: "https://m.youtube.com/@x" })), null, "only videos open in the watch page");
  assert.deepEqual(parseSplitMessage(JSON.stringify({ t: "mini", phase: "move", dy: 12, vy: "x", h: 220, top: 48 })), { t: "mini", phase: "move", dy: 12, vy: 0, h: 220, top: 48 });
  assert.deepEqual(parseSplitMessage(JSON.stringify({ t: "open", url: "https://m.youtube.com/watch?v=dQw4w9WgXcQ", via: "next" })), { t: "open", url: "https://m.youtube.com/watch?v=dQw4w9WgXcQ", thumb: "", via: "next" });
  assert.deepEqual(parseSplitMessage('{"t":"rect","top":48,"h":220}'), { t: "rect", top: 48, h: 220 });
  assert.equal(parseSplitMessage('{"t":"rect","top":48,"h":10}'), null);
  assert.deepEqual(parseSplitMessage('{"t":"user-play"}'), { t: "user-play" });
  assert.equal(parseSplitMessage(JSON.stringify({ t: "mini", phase: "bogus" })), null);
  assert.deepEqual(parseSplitMessage('{"t":"own-mini"}'), { t: "own-mini" });
  assert.equal(parseSplitMessage('{"type":"yt-meta"}'), null, "player messages fall through to the playback handler");
  assert.equal(parseSplitMessage("nope"), null);
});

// ---- a tiny fake DOM for the injected scripts ----
function fakePage({ path = "/watch", search = "?v=aaaaaaaaaaa", box = { top: 48, bottom: 268, left: 0, right: 390, height: 220 }, extra = {}, video = null, links = [] } = {}) {
  const listeners = {};
  const opts = {};
  const winListeners = {};
  const posted = [];
  const classes = new Set();
  const nodes = { miniplayer: false };
  const appended = [];
  const intervals = [];
  const loc = {
    hostname: "m.youtube.com", pathname: path, search, href: "https://m.youtube.com" + path + search,
    assign: (u) => (loc.assigned = u),
  };
  const history = { pushState: (s, t, u) => (history.pushed = u), replaceState: () => {} };
  const doc = {
    documentElement: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) }, appendChild() {} },
    head: { appendChild() {} },
    body: { appendChild: (n) => appended.push(n) },
    addEventListener: (n, f, o) => { (listeners[n] ??= []).push(f); (opts[n] ??= []).push(o); },
    getElementById: (id) => (id === "player-container-id" ? { getBoundingClientRect: () => box } : null),
    querySelector: (sel) => (/miniplayer/.test(sel) && nodes.miniplayer ? {} : sel === "video" ? video : null),
    querySelectorAll: (sel) => (/video,audio/.test(sel) ? (video ? [video] : []) : links),
    createElement: (tag) => ({ tag, style: {}, setAttribute() {}, click() { doc.clicked = this.href; }, remove() {} }),
  };
  const win = { ReactNativeWebView: { postMessage: (s) => posted.push(JSON.parse(s)) }, addEventListener: (n, f) => (winListeners[n] ??= []).push(f) };
  win.top = win;
  const timers = [];
  const env = {
    window: win, document: doc, location: loc, history,
    setInterval: (f, ms) => (intervals.push(f), intervals.length),
    setTimeout: (f, ms) => (timers.push([f, ms]), timers.length),
    clearTimeout: () => {},
    clearInterval: () => {},
    URL, Date, JSON, Math, Promise,
    HTMLMediaElement: extra.HTMLMediaElement,
  };
  return { env, listeners, opts, winListeners, posted, classes, nodes, appended, intervals, timers, loc, history, doc, win };
}
function run(script, p) {
  const names = Object.keys(p.env);
  new Function(...names, script.replace(/;true;$/, ""))(...names.map((n) => p.env[n]));
}
const touch = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }], preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} });
const fire = (p, n, e) => (p.listeners[n] ?? []).forEach((f) => f(e));

test("watch page: a downward drag that starts ON the video is claimed and reported; elsewhere / sideways it is left to YouTube", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  // starts on the video, moves down
  fire(p, "touchstart", touch(195, 150));
  const m1 = touch(196, 170);
  fire(p, "touchmove", m1);
  assert.equal(p.posted[0].t, "mini");
  assert.equal(p.posted[0].phase, "start");
  assert.equal(p.posted[0].top, 48, "where the video sits, so CarVee clips the WebView to it");
  assert.equal(p.win.__carveeDragging, true, "the page's own pause hooks stand down while the finger drags");
  assert.equal(p.classes.size, 0, "the page layout is never touched (YouTube's player sees nothing happen)");
  const m2 = touch(197, 450);
  fire(p, "touchmove", m2);
  assert.equal(m2.prevented, undefined, "passive: scrolling never waits for this script (the video area has touch-action:none instead)");
  for (const n of ["touchstart", "touchmove", "touchend", "touchcancel"]) assert.ok(p.opts[n].every((o) => o && o.passive === true), n + " listener is passive");
  assert.equal(p.intervals.length, 0, "no timers / polling");
  fire(p, "touchend", touch(197, 650));
  const end = p.posted.at(-1);
  assert.equal(end.phase, "end");
  assert.equal(end.dy, 500, "finger travel, 1:1");
  p.timers.filter(([, ms]) => ms === 900).forEach(([f]) => f());
  assert.equal(p.win.__carveeDragging, false, "released shortly after the finger lifts");

  // starts below the video (comments): never claimed
  const q = fakePage();
  run(WATCH_PAGE_SCRIPT, q);
  fire(q, "touchstart", touch(195, 500));
  fire(q, "touchmove", touch(195, 560));
  assert.equal(q.posted.length, 0);
  // sideways on the video (YouTube's own seek / swipe): not claimed
  const r = fakePage();
  run(WATCH_PAGE_SCRIPT, r);
  fire(r, "touchstart", touch(100, 150));
  fire(r, "touchmove", touch(130, 152));
  fire(r, "touchmove", touch(200, 170));
  assert.equal(r.posted.length, 0);
});

test("watch page never leaves the video: channel / search / home are handed to the browse page", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  p.env.history.pushState({}, "", "/@RickAstleyYT");
  assert.equal(p.history.pushed, undefined, "the watch page stays put");
  assert.deepEqual(p.posted.at(-1), { t: "leave", url: "https://m.youtube.com/@RickAstleyYT" });
  p.env.history.pushState({}, "", "/watch?v=bbbbbbbbbbb");
  assert.equal(p.history.pushed, undefined, "a different video does not navigate this page (the current song must keep playing)");
  assert.deepEqual(p.posted.at(-1), { t: "open", url: "https://m.youtube.com/watch?v=bbbbbbbbbbb", thumb: "" });
  p.env.history.pushState({}, "", "/watch?v=aaaaaaaaaaa&t=30");
  assert.equal(p.history.pushed, "/watch?v=aaaaaaaaaaa&t=30", "the same video (timestamp / params) stays inside the page");
});

test("YouTube's own mini-player appears: ours stands down (no drag, no docked look), so two are never shown", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  p.win.__carveeSplit.mini(true);
  p.nodes.miniplayer = true;
  (p.winListeners["yt-navigate-finish"] ?? []).forEach((f) => f());
  assert.ok(p.posted.some((m) => m.t === "own-mini"));
  assert.equal(p.win.__carveeSplit.on, false);
  fire(p, "touchstart", touch(195, 150));
  fire(p, "touchmove", touch(195, 300));
  assert.equal(p.posted.filter((m) => m.t === "mini").length, 0);
});

test("browse page reports where YouTube's bottom nav starts (a few events, no polling); scripts are shipped without comments", () => {
  const p = fakePage({ path: "/" });
  p.nodes.pivot = { getBoundingClientRect: () => ({ top: 706, height: 57 }) };
  const qs = p.doc.querySelector;
  p.doc.querySelector = (sel) => (/ytm-pivot-bar-renderer/.test(sel) ? p.nodes.pivot : qs(sel));
  p.win.innerHeight = 763;
  run(BROWSE_PAGE_SCRIPT, p);
  (p.winListeners.load ?? []).forEach((f) => f());
  assert.deepEqual(p.posted.filter((m) => m.t === "nav"), [{ t: "nav", h: 57 }]);
  (p.winListeners.resize ?? []).forEach((f) => f());
  assert.equal(p.posted.filter((m) => m.t === "nav").length, 1, "unchanged: not re-sent");
  assert.deepEqual(parseSplitMessage(JSON.stringify({ t: "nav", h: 57 })), { t: "nav", h: 57 });
  assert.equal(parseSplitMessage(JSON.stringify({ t: "nav", h: 900 })), null);
  assert.equal(p.intervals.length, 0);
  const lean = leanJs(WATCH_PAGE_SCRIPT + MEDIA_SESSION_SCRIPT + "/* drop */\n// gone\n  var a=1;");
  new Function(lean);
  assert.ok(lean.length < (WATCH_PAGE_SCRIPT + MEDIA_SESSION_SCRIPT).length);
  assert.doesNotMatch(lean, /^\/\//m);
  assert.doesNotMatch(lean, /\/\*/);
  assert.match(lean, /var a=1;/);
});

test("browse page never plays and hands a tapped video to the watch page", () => {
  let paused = 0;
  const proto = { play() { return "played"; }, pause() { paused++; } };
  const p = fakePage({ path: "/results", search: "?search_query=lofi", extra: { HTMLMediaElement: { prototype: proto } } });
  p.env.window.HTMLMediaElement = p.env.HTMLMediaElement;
  run(BROWSE_PAGE_SCRIPT, p);
  proto.play.call({ pause: () => paused++ });
  assert.equal(paused, 1, "inline previews are paused");
  const a = { getAttribute: () => "/watch?v=ccccccccccc", closest: () => null, querySelector: () => ({ src: "https://i.ytimg.com/x.jpg" }) };
  const e = { target: { closest: (s) => (/a\[href\]/.test(s) ? a : null) }, preventDefault() { this.p = true; }, stopImmediatePropagation() {} };
  fire(p, "click", e);
  assert.equal(e.p, true, "the browse page does not navigate to the video");
  assert.deepEqual({ ...p.posted.at(-1), title: undefined }, { t: "open", url: "https://m.youtube.com/watch?v=ccccccccccc", thumb: "https://i.ytimg.com/x.jpg", title: undefined });
});

test("watch page: a related / up-next tap is handed to CarVee like the browse page (current song keeps playing)", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  const a = { getAttribute: () => "/watch?v=bbbbbbbbbbb", hasAttribute: () => false, closest: () => null, querySelector: () => ({ src: "https://i.ytimg.com/x.jpg" }) };
  const e = { target: { closest: (s) => (/a\[href\]/.test(s) ? a : null) }, preventDefault() { this.p = true; }, stopImmediatePropagation() {} };
  fire(p, "click", e);
  assert.equal(e.p, true, "YouTube's in-page switch is not taken (it would stop the current song)");
  assert.deepEqual({ ...p.posted.at(-1), title: undefined }, { t: "open", url: "https://m.youtube.com/watch?v=bbbbbbbbbbb", thumb: "https://i.ytimg.com/x.jpg", title: undefined });
  // a timestamp / same-video link is left to YouTube (seek in the song that is playing)
  const same = { getAttribute: () => "/watch?v=aaaaaaaaaaa&t=12", closest: () => null, querySelector: () => null };
  const e2 = { target: { closest: (s) => (/a\[href\]/.test(s) ? same : null) }, preventDefault() { this.p = true; }, stopImmediatePropagation() {} };
  fire(p, "click", e2);
  assert.equal(e2.p, undefined, "same video is not intercepted");
  // a video chosen in the browse page / library on the single page: YouTube's own router takes it (hidden link click), full load only as a fallback
  const q = fakePage();
  run(watchSwitchScript("https://m.youtube.com/watch?v=ddddddddddd"), q);
  assert.equal(q.doc.clicked, "https://m.youtube.com/watch?v=ddddddddddd");
  assert.equal(q.loc.assigned, undefined);
  q.timers.find(([, ms]) => ms === 2500)[0]();
  assert.equal(q.loc.assigned, "https://m.youtube.com/watch?v=ddddddddddd");
  const r = fakePage({ search: "?v=eeeeeeeeeee" });
  run(watchSwitchScript("https://m.youtube.com/watch?v=eeeeeeeeeee"), r);
  assert.equal(r.doc.clicked, undefined, "the playing video is never restarted");
});

test("watch page: search in the full window is handed to the browse page (ytm-searchbox too), comments are not", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  const box = {
    closest(s) {
      if (s === "ytm-mobile-topbar-renderer") return null;
      if (String(s).includes("ytm-searchbox")) return this;
      return null;
    },
  };
  const e = { target: box, preventDefault() { this.p = true; }, stopImmediatePropagation() {} };
  fire(p, "click", e);
  assert.equal(e.p, true);
  assert.deepEqual(p.posted.at(-1), { t: "search" });
  const input = { tagName: "INPUT", closest: (s) => (String(s).includes("ytm-searchbox") ? input : null) };
  fire(p, "focusin", { target: input });
  assert.equal(p.posted.filter((m) => m.t === "search").length, 1, "click + focus within 1s is one request");
  const comment = { tagName: "TEXTAREA", closest: () => null };
  fire(p, "focusin", { target: comment });
  assert.equal(p.posted.filter((m) => m.t === "search").length, 1, "a comment box is not search");
});

test("lock screen / Control Centre / wheel / CarPlay: previous & next plus back / forward 10 s (the page's Media Session is ours)", () => {
  const handlers = {};
  const set = [];
  const ms = { setActionHandler: (a, h) => { set.push(a); handlers[a] = h; } };
  const p = fakePage();
  p.env.navigator = { mediaSession: ms };
  let next = 0, prev = 0;
  p.win.__carveeYt = { next: () => next++, prev: () => prev++ };
  run(MEDIA_SESSION_SCRIPT, p);
  assert.equal(typeof handlers.nexttrack, "function");
  assert.equal(typeof handlers.previoustrack, "function");
  assert.equal(typeof handlers.seekforward, "function", "+10 s (Deep)");
  assert.equal(typeof handlers.seekbackward, "function", "-10 s (Deep)");
  const ours = handlers.seekforward;
  // YouTube tries to put its own back: ignored
  ms.setActionHandler("seekforward", () => {});
  ms.setActionHandler("nexttrack", () => {});
  assert.equal(handlers.seekforward, ours);
  // play / pause are CarVee's (a deliberate pause the background guard lets through and nothing resumes); YouTube's are ignored
  let paused = 0, played = 0;
  p.win.__carveeYt.pause = () => paused++;
  p.win.__carveeYt.play = () => played++;
  ms.setActionHandler("play", () => "yt");
  ms.setActionHandler("pause", () => "yt");
  assert.notEqual(handlers.pause(), "yt");
  assert.equal(paused, 1);
  assert.equal(p.win.__carveeAllowPause, true, "lock-screen pause is deliberate");
  handlers.nexttrack();
  assert.equal(next, 1);
  // the same press arriving twice (WebKit + the native command centre) moves only once
  run(NEXT_SCRIPT, p);
  assert.equal(next, 1);
  // re-applied when a video starts (WebKit reads the handlers then)
  const back = handlers.seekbackward;
  handlers.seekbackward = () => {};
  fire(p, "playing", {});
  assert.equal(handlers.seekbackward, back);
  assert.match(PREV_SCRIPT, /__carveeRemote\.prev\(\)/);
  // radio chosen after YouTube: the page offers nothing, so a press can only reach the radio; YouTube chosen again: back
  run(MEDIA_SESSION_RELEASE_SCRIPT, p);
  for (const a of ["nexttrack", "previoustrack", "play", "pause", "seekforward", "seekbackward"]) assert.equal(handlers[a], null, a);
  ms.setActionHandler("play", () => "yt2");
  assert.equal(handlers.play, null, "YouTube cannot re-register while released");
  fire(p, "playing", {});
  assert.equal(handlers.nexttrack, null, "a late 'playing' does not take them back");
  run(NEXT_SCRIPT, p);
  assert.equal(next, 1, "native next while released does nothing in the page");
  run(MEDIA_SESSION_CLAIM_SCRIPT, p);
  assert.equal(typeof handlers.nexttrack, "function");
  assert.equal(typeof handlers.play, "function", "CarVee's play / pause restored");
  assert.notEqual(handlers.play(), "yt2", "never YouTube's own (its pause would be ignored by the background guard)");
  assert.equal(typeof handlers.seekforward, "function");
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /if \(!youtubeOwnsRemote\(getMediaOwner\(\)\)\) inject\(MEDIA_SESSION_RELEASE_SCRIPT\);/);
  const pb = read("../src/youtube-browser-playback.ts");
  assert.match(pb, /if \(!youtubeOwnsRemote\(owner\)\) \{\n\s+inject\(MEDIA_SESSION_RELEASE_SCRIPT\);\n\s+return;\n\s+\}\n\s+inject\(MEDIA_SESSION_CLAIM_SCRIPT\);/);
  void prev;
});

test("watch page: YouTube's own play button pressed by hand counts as choosing YouTube; autoplay does not", () => {
  const p = fakePage();
  run(WATCH_PAGE_SCRIPT, p);
  fire(p, "play", { target: {} });
  assert.equal(p.posted.filter((m) => m.t === "user-play").length, 0);
  fire(p, "touchstart", touch(10, 600));
  fire(p, "play", { target: {} });
  assert.equal(p.posted.filter((m) => m.t === "user-play").length, 1);
  assert.match(miniClassScript(true), /mini\(true\)/);
});

test("host wiring: drag drives the video into the bar, tap restores, X stops, back keeps playing, nothing restarts on minimize / restore", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /else if \(split\.t === "mini"\) onDrag\(split\);/);
  assert.match(host, /progress\.set\(miniProgress\(m\.dy, g\.ty\)\);/, "follows the finger 1:1");
  assert.match(host, /const release = miniDockRelease\(p, m\.vy, g\.ty\);/);
  assert.match(host, /duration: release\.durationMs, easing: dockEase/);
  assert.match(host, /onPress=\{expandYoutubeWatch\} accessibilityRole="button" accessibilityLabel="Open video" testID="yt-mini-tap"/);
  assert.match(host, /const onX = \(\) => \{\n\s+injectWatch\(STOP_SCRIPT\);/);
  assert.match(host, /closeYoutubePlayer\(\);\n\s+closeYoutubeWatch\(\);/);
  assert.match(host, /site\.watchMounted \? containerStyle : styles\.watchWarm/, "watch page stays mounted (pre-warmed spare); hidden until a video is open");
  assert.match(host, /pointerEvents=\{site\.mode === "watch" && site\.watchMounted \? "auto" : "none"\}/);
  assert.match(host, /opacity: 1 - barFade\(p\)/, "the video gives way to the bar as it lands");
  assert.match(host, /miniDockFrame\(\{ W, geometry: g, playerTop: pt, progress: p \}\)/, "X, Y and scale come from one progress lerp");
  assert.match(host, /transform: \[\{ translateX: f\.translateX \}, \{ translateY: f\.translateY \}, \{ scale: f\.scale \}\]/);
  assert.match(host, /transformOrigin: MINI_DOCK_MOTION\.origin/);
  assert.doesNotMatch(host, /withSpring|LayoutAnimation|Animated\.sequence/, "transform-only, no sequenced animations");
  const store = read("../src/youtube-site-store.ts");
  assert.match(store, /export function minimizeYoutubeWatch\(\) \{\n\s+if \(!state\.watchMounted \|\| state\.mode === "mini"\) return;\n\s+state = \{ \.\.\.state, mode: "mini" \};/);
  assert.equal((store.match(/watchMounted: false/g) ?? []).length, 2, "initial state + X");
  assert.match(store, /mode: state\.watchMounted \? "mini" : "browse"/);
  assert.match(store, /\.\.\.\(same \? \{\} : \{ watchUrl: url, watchNonce: state\.watchNonce \+ 1 \}\)/);
  assert.doesNotMatch(host, /STANDBY|TAKEOVER|RETIRE|slot-/, "no pre-loading third page any more");
  // scripts: background audio only on the page that plays; Media Session + player reports always; ad blocking behind its switch
  assert.match(host, /\(background \? scopedVisibilityScript\(YOUTUBE_VISIBILITY_SCRIPT\) : ""\) \+\n\s+scopedVisibilityScript\(YOUTUBE_MEDIA_SCRIPT\) \+\n\s+MEDIA_SESSION_SCRIPT \+\n\s+WATCH_PAGE_SCRIPT/);
  assert.match(host, /leanJs\(YOUTUBE_PRECONNECT_SCRIPT \+ BROWSE_PAGE_SCRIPT \+ SITE_DARK_BG_SCRIPT \+ YOUTUBE_OPEN_APP_BLOCK_SCRIPT \+ ADBLOCK_JS \+ PAINTED_SCRIPT\)/);
  assert.match(host, /WATCH_QUALITY_SCRIPT \+\n\s+YOUTUBE_PRECONNECT_SCRIPT \+/);
  assert.match(host, /else if \(m\?\.t === "nav"\) onNav\(m\.h\);/);
  assert.match(host, /return \{ top: H - navBottom\.value - MINI_BAR_HEIGHT, opacity: f/);
  assert.match(host, /const DockedBar = memo\(/, "the bar re-renders only when the song changes");
  assert.doesNotMatch(host.slice(host.indexOf("function SiteView"), host.indexOf("const DockedBar")), /useSyncExternalStore/, "the YouTube screen never re-renders on player reports");
  assert.equal((host.match(/webviewDebuggingEnabled=\{__DEV__\}/g) ?? []).length, 3, "Web Inspector off in release (single page + the two fallback pages)");
  assert.match(host, /const ADBLOCK = youtubeAdblockEnabled\(process\.env\.EXPO_PUBLIC_YOUTUBE_ADBLOCK\);/);
  assert.equal((host.match(/decelerationRate="normal"/g) ?? []).length, 3, "Safari's scroll feel on every page");
  // reveal on the UI thread; pre-warmed at launch
  assert.match(host, /shown\.set\(withTiming\(1, \{ duration: REVEAL_MS, easing: ease \}\)\)/);
  assert.match(read("../app/_layout.tsx"), /prewarmYoutubeSite\(\)/);
});
