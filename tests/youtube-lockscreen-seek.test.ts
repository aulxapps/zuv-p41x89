// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Deep: the lock screen shows back 10 s / forward 10 s for YouTube (seek inside the song, works while locked); next / previous
// song stay in the app, and stay enabled for car steering-wheel / Bluetooth / headphone presses. Radio unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MEDIA_SESSION_SCRIPT } from "../src/youtube-split-core.ts";
import { YOUTUBE_MEDIA_SCRIPT, youtubeRemoteSeekByCommand, youtubeSeekByCommand } from "../src/youtube-page-core.ts";
import { remoteCommandEnables } from "../src/remote-commands-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

function page() {
  const handlers = {};
  const seeks = [];
  const listeners = {};
  const win = { addEventListener() {}, ReactNativeWebView: { postMessage() {} }, __carveeYt: { seekBy: (d) => seeks.push(d) } };
  win.top = win;
  const doc = { addEventListener: (n, f) => ((listeners[n] ??= []).push(f)), querySelector: () => null };
  const navigator = { mediaSession: { setActionHandler: (a, h) => (handlers[a] = h) } };
  new Function("window", "document", "navigator", "location", MEDIA_SESSION_SCRIPT.replace(/;true;$/, ""))(win, doc, navigator, { hostname: "m.youtube.com" });
  return { handlers, seeks, win };
}

test("one press that reaches both WebKit and the native command centre seeks once", () => {
  const p = page();
  p.handlers.seekforward({ action: "seekforward" });
  run(youtubeRemoteSeekByCommand(10), p.win);
  assert.deepEqual(p.seeks, [10]);
  // native first, then WebKit
  run(youtubeRemoteSeekByCommand(-10), p.win);
  p.handlers.seekbackward({ action: "seekbackward" });
  assert.deepEqual(p.seeks, [10, -10]);
});

test("quick repeated presses all count, whichever way they arrive", () => {
  const p = page();
  for (let i = 0; i < 3; i++) run(youtubeRemoteSeekByCommand(10), p.win);
  assert.deepEqual(p.seeks, [10, 10, 10], "native only");
  const q = page();
  for (let i = 0; i < 2; i++) { q.handlers.seekbackward({}); run(youtubeRemoteSeekByCommand(-10), q.win); }
  assert.deepEqual(q.seeks, [-10, -10], "both paths, two presses");
});

test("the interval iOS sends is used (the button shows what it does); 10 s when none is given", () => {
  const p = page();
  p.handlers.seekforward({ seekOffset: 15 });
  assert.deepEqual(p.seeks, [15]);
  const q = page();
  q.handlers.seekbackward({});
  assert.deepEqual(q.seeks, [-10]);
});

test("while radio owns the buttons the page ignores a seek", () => {
  const p = page();
  p.win.__carveeRemote.release();
  run(youtubeRemoteSeekByCommand(10), p.win);
  assert.deepEqual(p.seeks, []);
});

function run(script, win) {
  new Function("window", script)(win);
}

function mediaPage(currentTime, duration) {
  const sought = [];
  const video = { paused: false, ended: false, readyState: 4, currentTime, duration, addEventListener() {}, play() {}, pause() {} };
  const win = { addEventListener() {}, ReactNativeWebView: { postMessage() {} }, movie_player: { seekTo: (t) => sought.push(t), getVideoData: () => ({ video_id: "aaaaaaaaaaa" }) } };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/watch?v=aaaaaaaaaaa", search: "?v=aaaaaaaaaaa", pathname: "/watch" };
  const doc = { title: "A - YouTube", querySelector: (s) => (s === "video" ? video : null), querySelectorAll: () => [], addEventListener() {} };
  const store = { getItem: () => null, setItem() {} };
  new Function("document", "window", "location", "sessionStorage", "localStorage", "setInterval", "clearInterval", "setTimeout", YOUTUBE_MEDIA_SCRIPT)(doc, win, loc, store, store, () => 0, () => {}, () => 0);
  return { win, sought };
}

test("back 10 s near the start goes to 0:00; forward 10 s near the end stops at the end (then the next song, autoplay)", () => {
  const a = mediaPage(4, 200);
  a.win.__carveeYt.seekBy(-10);
  assert.deepEqual(a.sought, [0], "before: a negative target was dropped and nothing happened");
  const b = mediaPage(195, 200);
  b.win.__carveeYt.seekBy(10);
  assert.deepEqual(b.sought, [200]);
  const c = mediaPage(60, 200);
  c.win.__carveeYt.seekBy(-10);
  c.win.__carveeYt.seekBy(-10);
  assert.deepEqual(c.sought, [50, 40], "two quick presses = -20 s (the second counts from where the first is going, not the old position)");
  assert.match(youtubeSeekByCommand(10), /__carveeYt\.seekBy\(10\)/, "in-app seek buttons unchanged");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("policy: YouTube = back / forward 10 s + next / previous enabled; live radio = no skip, its next / previous stations stay", () => {
  const yt = remoteCommandEnables({ nativeHasItem: false, jsActive: true, nativeLive: false, jsLive: false, nativeHasNext: false, nativeHasPrevious: false, jsHasNext: true, jsHasPrevious: true });
  assert.equal(yt.skip, true);
  assert.equal(yt.next, true);
  assert.equal(yt.previous, true);
  const phoneRadio = remoteCommandEnables({ nativeHasItem: false, jsActive: true, nativeLive: false, jsLive: true, nativeHasNext: false, nativeHasPrevious: false, jsHasNext: true, jsHasPrevious: true });
  assert.equal(phoneRadio.skip, false);
  assert.equal(phoneRadio.next, true);
  const carRadio = remoteCommandEnables({ nativeHasItem: true, jsActive: true, nativeLive: true, jsLive: false, nativeHasNext: true, nativeHasPrevious: true, jsHasNext: true, jsHasPrevious: true });
  assert.equal(carRadio.skip, false);
  assert.equal(carRadio.next, true);
  assert.match(read("../src/live-radio-player.ts"), /setJSNowPlaying\(\{[\s\S]{0,200}?live: true,/, "phone radio always reports live");
});

test("native: 10 s intervals, Now Playing position moves at once (clamped), the page seeks through the one remote seek", () => {
  const mod = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(mod, /center\.skipForwardCommand\.preferredIntervals = \[10\]/);
  assert.match(mod, /center\.skipBackwardCommand\.preferredIntervals = \[10\]/);
  assert.match(mod, /self\.moveJSElapsed\(by: step\)\n\s+self\.sendEvent\("onRemoteCommand", \["command": "seekBy", "delta": step\]\)/);
  assert.match(mod, /self\.moveJSElapsed\(by: -step\)\n\s+self\.sendEvent\("onRemoteCommand", \["command": "seekBy", "delta": -step\]\)/);
  const move = mod.slice(mod.indexOf("private func moveJSElapsed"), mod.indexOf("// Records the JS player's facts"));
  assert.match(move, /max\(0, elapsed \+ ran \+ delta\)/);
  assert.match(move, /t = min\(t, duration\)/);
  assert.match(move, /guard delta\.isFinite/);
  const player = read("../modules/zuvia-media/ios/ZuviaMediaSupport.swift");
  assert.match(player, /c\.nextTrackCommand\.isEnabled = active && hasNext/, "wheel next still reaches YouTube");
  const pb = read("../src/youtube-browser-playback.ts");
  assert.match(pb, /e\.command === "seekBy" && typeof e\.delta === "number"\) inject\(youtubeRemoteSeekByCommand\(e\.delta\)\)/);
  assert.match(pb, /e\.command === "next"/);
});
