// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Build 142: after next / previous from the lock screen the lock-screen clock kept running while the app showed the new video
// "never started". These pin the fix: the page starts the skipped-to song from its own media events, the lock screen follows the
// real <video> (rate 0 until it really plays), the app re-syncs on return, and native keeps the app awake through the gap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { YOUTUBE_MEDIA_SCRIPT, createYoutubeMetaGate, parseYoutubePageMessage, lockScreenRate } from "../src/youtube-page-core.ts";
import { MEDIA_SESSION_SCRIPT, NEXT_SCRIPT } from "../src/youtube-split-core.ts";
import { nowPlayingPayload } from "../src/background-core.ts";
import { YOUTUBE_RESYNC_SCRIPT, nowPlayingAfterSkip } from "../src/youtube-playback-truth.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

function page(id = "aaaaaaaaaaa") {
  const listeners = {};
  const posted = [];
  const played = [];
  const video = {
    paused: true, ended: false, readyState: 4, currentTime: 12, duration: 200, playbackRate: 1,
    addEventListener: (n, f) => ((listeners[n] ??= []).push(f)),
    play() { played.push("play"); video.paused = false; return Promise.resolve(); },
    pause() { video.paused = true; },
  };
  let vid = id;
  const win = {
    addEventListener() {},
    ReactNativeWebView: { postMessage: (s) => posted.push(JSON.parse(s)) },
    movie_player: { getVideoData: () => ({ video_id: vid, title: "Song " + vid, author: "Ch" }), nextVideo: () => { vid = "bbbbbbbbbbb"; } },
  };
  const loc = { hostname: "m.youtube.com", href: `https://m.youtube.com/watch?v=${id}`, search: `?v=${id}`, pathname: "/watch" };
  const doc = { title: "T - YouTube", addEventListener() {}, querySelector: (s) => (s === "video" ? video : null), querySelectorAll: () => [] };
  const timeouts = [];
  new Function("document", "window", "location", "sessionStorage", "setInterval", "clearInterval", "setTimeout", YOUTUBE_MEDIA_SCRIPT)(
    doc, win, loc, { getItem: () => null, setItem() {} }, () => 1, () => {}, (f) => { timeouts.push(f); return 1; },
  );
  const fire = (n) => (listeners[n] ?? []).forEach((f) => f({ type: n }));
  const flush = () => { while (timeouts.length) timeouts.shift()(); };
  return { win, video, played, posted, fire, flush };
}

test("a skipped-to video is started by its own media events (no timer needed while locked)", () => {
  const p = page();
  p.video.paused = false; p.fire("playing"); // the old song was playing
  p.played.length = 0;
  p.win.__carveeYt.next();
  assert.equal(p.win.__carveeWant, "*", "next marks that the user wants the next song to play");
  p.video.paused = true; p.video.readyState = 1;
  p.fire("loadedmetadata");
  assert.deepEqual(p.played, ["play"], "held-back new video is started as soon as it can");
  p.fire("playing");
  assert.equal(p.win.__carveeWant, "", "once it really plays nothing else is forced");
  p.video.paused = true; p.fire("canplay");
  assert.deepEqual(p.played, ["play"], "a later pause is never undone");
});

test("a deliberate pause is never undone by the skip helper", () => {
  const p = page();
  p.win.__carveeYt.next();
  p.win.__carveeAllowPause = true;
  p.video.paused = true;
  p.fire("canplay");
  assert.deepEqual(p.played, []);
});

test("the page reports the real <video> speed and the event behind each report", () => {
  const p = page();
  p.video.paused = false; p.video.readyState = 4; p.video.playbackRate = 1.5;
  p.fire("playing"); p.flush();
  assert.equal(p.posted.at(-1).rate, 1.5);
  assert.equal(p.posted.at(-1).ev, "playing");
  p.video.readyState = 2; p.fire("waiting"); p.flush();
  assert.equal(p.posted.at(-1).rate, 0, "stalled / loading: the clock must not run");
  assert.equal(p.posted.at(-1).playing, true);
  p.video.paused = true; p.fire("pause"); p.flush();
  assert.equal(p.posted.at(-1).rate, 0);
  assert.equal(p.posted.at(-1).playing, false);
  const parsed = parseYoutubePageMessage(JSON.stringify(p.posted.at(-1)));
  assert.equal(parsed?.ev, "pause");
  assert.equal(parsed?.rate, 0);
});

test("on return to the app the page re-syncs: starts a wanted song and reports at once", () => {
  const p = page();
  p.win.__carveeYt.next();
  p.video.paused = true; p.video.readyState = 3;
  const before = p.posted.length;
  new Function("window", YOUTUBE_RESYNC_SCRIPT)(p.win);
  assert.deepEqual(p.played, ["play"]);
  assert.equal(p.posted.length, before + 1);
  assert.equal(p.posted.at(-1).ev, "resync");
  assert.match(read("../src/youtube-browser-playback.ts"), /state === "active"\) \{\s*gate\.current\.reset\(\);\s*inject\(YOUTUBE_RESYNC_SCRIPT\);/);
});

const base = { title: "Old", artist: "Ch", artworkUrl: "a", duration: 200 };

test("lock screen: a skip stops the clock at once; the new title shows only when it really plays", () => {
  const g = createYoutubeMetaGate();
  assert.equal(g.accept({ ...base, playing: true, rate: 1, elapsed: 10 }, 0, "playing"), true);
  assert.equal(g.freeze(5000), 15, "clock stopped where the song was");
  // page between videos: new title, not playing yet -> nothing new (the lock screen already shows rate 0)
  assert.equal(g.accept({ ...base, title: "New", playing: true, rate: 0, elapsed: 0 }, 5200, "emptied"), false);
  // the new <video> really plays -> published at once (no second report needed)
  assert.equal(g.accept({ ...base, title: "New", playing: true, rate: 1, elapsed: 0.2 }, 6000, "playing"), true);
});

test("lock screen: a real stop while the page already names the next video keeps the title and stops the clock", () => {
  const g = createYoutubeMetaGate();
  g.accept({ ...base, playing: true, rate: 1, elapsed: 10 }, 0, "playing");
  assert.deepEqual(g.accept({ ...base, title: "New", playing: false, rate: 0, elapsed: 0 }, 4000, "pause"), { stateOnly: true, playing: false, rate: 0, elapsed: 14 });
});

test("lock screen: real play / pause flips go through at once; timed reports keep the flicker guard", () => {
  const g = createYoutubeMetaGate();
  g.accept({ ...base, playing: true, rate: 1, elapsed: 10 }, 0, "playing");
  assert.equal(g.accept({ ...base, playing: false, rate: 0, elapsed: 11 }, 1000, "pause"), true, "a real pause is not held back");
  assert.equal(g.accept({ ...base, title: "Blip", playing: false, rate: 0, elapsed: 11 }, 3000), false, "a timed title blip still has to be seen twice");
  assert.equal(lockScreenRate({ playing: true }), 1, "older reports without a rate: 1 while playing");
  assert.equal(lockScreenRate({ playing: false, rate: 1 }), 0);
});

test("the lock-screen payload carries the real rate (0 while paused or loading); radio unchanged", () => {
  assert.equal(JSON.parse(nowPlayingPayload({ title: "x", playing: true, rate: 0, elapsed: 3, duration: 9 })).rate, 0);
  assert.equal(JSON.parse(nowPlayingPayload({ title: "x", playing: false, rate: 1 })).rate, 0);
  assert.equal(JSON.parse(nowPlayingPayload({ title: "x", playing: true, rate: 1.25 })).rate, 1.25);
  assert.equal(JSON.parse(nowPlayingPayload({ title: "x", playing: true, live: true, rate: 1 })).rate, undefined);
  // build 144: paused at 0:00 while the new song loads (never a moving clock over silence)
  assert.deepEqual(nowPlayingAfterSkip({ ...base }), { title: "Old", artist: "Ch", artworkUrl: "a", playing: false, rate: 0, elapsed: 0, duration: 0 });
});

test("next / previous delivered straight to the page (WebKit's own buttons) still stop the clock and hold the app awake", () => {
  const posted = [];
  const handlers = {};
  const ms = { setActionHandler: (a, h) => { handlers[a] = h; } };
  const win = { ReactNativeWebView: { postMessage: (s) => posted.push(s) }, __carveeYt: { next() {}, prev() {} } };
  win.top = win;
  new Function("navigator", "window", "location", "document", MEDIA_SESSION_SCRIPT)({ mediaSession: ms }, win, { hostname: "m.youtube.com" }, { addEventListener() {} });
  handlers.nexttrack();
  handlers.nexttrack(); // WebKit + native both delivering one press
  assert.deepEqual(posted, ['{"type":"yt-skip"}'], "one press, one skip report");
  assert.equal(parseYoutubePageMessage(posted[0])?.type, "yt-skip");
  assert.match(NEXT_SCRIPT, /__carveeRemote\.next\(\)/);
  assert.match(read("../src/youtube-browser-playback.ts"), /msg\.type === "yt-skip"\) \{[\s\S]*?stopLockScreenClock\(gate\.current, meta\);\s*holdTrackSwitch\(\);/);
});

test("native: lock-screen rate follows the page, and a skip while locked keeps the app awake until the song plays", () => {
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /obj\["rate"\] as\? NSNumber/);
  assert.match(swift, /MPNowPlayingInfoPropertyPlaybackRate\] = playing && !live \? rate : \(playing \? 1\.0 : 0\.0\)/);
  assert.match(swift, /beginBackgroundTask\(withName: "ZuviaTrackSwitch"\)/);
  assert.match(swift, /nextTrackCommand\.addTarget \{[\s\S]{0,200}?self\.holdForTrackSwitch\(\)\s*self\.sendEvent\("onRemoteCommand", \["command": "next"\]\)/);
  assert.match(swift, /previousTrackCommand\.addTarget \{[\s\S]{0,200}?self\.holdForTrackSwitch\(\)\s*self\.sendEvent\("onRemoteCommand", \["command": "previous"\]\)/);
  assert.match(swift, /if playing && rate > 0 \{ self\.endTrackSwitch\(\) \}/);
  assert.match(swift, /cancelResumeWork\(\)\s*self\?\.endTrackSwitch\(\)/, "foreground ends the hold");
  const hold = swift.slice(swift.indexOf("private func holdForTrackSwitch()"), swift.indexOf("private func holdTrackSwitchSoon()"));
  assert.match(hold, /guard !appInForeground, jsPlayerActive, !jsLiveStream/, "never for live streams or in the foreground");
  assert.doesNotMatch(hold, /setPlaybackSession|setCategory/, "no audio-session churn");
  assert.match(hold, /12\.0/, "bounded");
});

test("locking never changes the volume: the lock path leaves a playing .playback session exactly as it is", () => {
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  const keep = swift.slice(swift.indexOf("private func keepJsPlaybackAlive()"), swift.indexOf("private func holdForTrackSwitch()"));
  assert.match(keep, /if !\(current\.category == \.playback && current\.categoryOptions\.isEmpty\) \{\n\s+_ = setPlaybackSession\(mode: jsLiveStream \? \.default : \.moviePlayback\)\n\s+\}/);
  assert.equal((keep.match(/setPlaybackSession\(/g) ?? []).length, 1, "no unconditional mode switch / re-activation on lock");
  assert.doesNotMatch(swift, /\.duckOthers|\.mixWithOthers/);
});

test("in-app next / previous: the old song keeps playing until the new one plays, then fades out (never stopped at the press)", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const watch = host.slice(host.indexOf("function WatchPage"), host.indexOf("const styles"));
  assert.doesNotMatch(watch, /skipping|SKIP_STOP_SCRIPT/);
  assert.match(watch, /\/\/ In the app \(next button \/ end of video\)[^\n]*\n\s+openYoutubeWatch\(/);
  assert.match(host, /const FADE_OUT_STOP_SCRIPT = `try\{window\.__carveeAllowPause=true;if\(window\.__carveeFadeOut\)window\.__carveeFadeOut\(1500,true,/);
  const pb = read("../src/youtube-browser-playback.ts");
  assert.match(pb, /meta\.current = \{ \.\.\.m, elapsed: 0, duration: 0, rate: 0 \};\n\s+setJSNowPlaying\(nowPlayingAfterSkip\(m\)\);/);
});

test("lock screen / CarPlay / wheel next & previous change the song INSIDE the playing page (same <video>), never in a new WebView", async () => {
  const { YOUTUBE_MEDIA_SCRIPT } = await import("../src/youtube-page-core.ts");
  const { MEDIA_SESSION_SCRIPT } = await import("../src/youtube-split-core.ts");
  // remote presses (WebKit's own lock-screen buttons and the native ones via NEXT_SCRIPT / PREV_SCRIPT) mark the skip as remote
  assert.match(MEDIA_SESSION_SCRIPT, /function next\(\)\{if\(!own\(\)\|\|!once\(\)\)return;try\{window\.__carveeRemoteAt=Date\.now\(\);/);
  assert.match(MEDIA_SESSION_SCRIPT, /function prev\(\)\{if\(!own\(\)\|\|!once\(\)\)return;try\{window\.__carveeRemoteAt=Date\.now\(\);/);
  // a remote skip never asks for a fresh page: YouTube's in-page link, else the player's loadVideoById on the same element
  assert.match(YOUTUBE_MEDIA_SCRIPT, /if\(window\.__carveeFresh===true&&!\(Date\.now\(\)-\(window\.__carveeRemoteAt\|\|0\)<4000\)\)\{/);
  assert.match(YOUTUBE_MEDIA_SCRIPT, /if\(window\.__carveeFresh===true&&p&&typeof p\.loadVideoById==='function'\)\{p\.loadVideoById\(String\(id\)\);return\}/);
  assert.match(YOUTUBE_MEDIA_SCRIPT, /sync:sync,go:go\};/);
  // locked / in the background (e.g. end of a song): the host sends it back into the same page instead of opening a new WebView
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /if \(AppState\.currentState !== "active"\) \{\n\s+inject\(inPageGoScript\(msg\.videoId, msg\.list\)\);\n\s+return;\n\s+\}/);
  assert.match(host, /window\.__carveeRemoteAt=Date\.now\(\);window\.__carveeAllowPause=false;window\.__carveeYt&&window\.__carveeYt\.go\(/);
});
