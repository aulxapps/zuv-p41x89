// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { YOUTUBE_VISIBILITY_SCRIPT, YOUTUBE_RESUME_PLAY_SCRIPT, isPlaybackCommand, isQueueCommand, isSeekCommand, nowPlayingPayload, parseRemoteEvent, shouldResumeAfterInterruption, youtubeBackgroundEnabled } from "../src/background-core.ts";
import { playbackSessionNeedsUpdate, DISALLOWED_PLAYBACK_OPTIONS } from "../src/audio-session-core.ts";
import { scopedVisibilityScript } from "../src/browser-shortcuts-core.ts";

test("feature flag: default on, build flag off, remote wins", () => {
  assert.equal(youtubeBackgroundEnabled(undefined), true);
  assert.equal(youtubeBackgroundEnabled("true"), true);
  for (const off of ["false", "0", "OFF", " no "]) assert.equal(youtubeBackgroundEnabled(off), false, off);
  assert.equal(youtubeBackgroundEnabled("true", false), false, "remote kill switch");
  assert.equal(youtubeBackgroundEnabled("false", true), true, "remote can turn on");
  assert.equal(youtubeBackgroundEnabled("false", null), false, "no answer: build flag");
});

test("visibility script is valid JS and makes a page look visible", () => {
  const listeners: Record<string, Function[]> = {};
  const doc: any = { hidden: true, webkitHidden: true, visibilityState: "hidden", addEventListener: (n: string, f: Function) => (listeners[n] ||= []).push(f) };
  function Media() {}
  Media.prototype.pause = function () { this.calls = (this.calls || 0) + 1; };
  const win: any = { addEventListener: (n: string, f: Function) => (listeners[`w:${n}`] ||= []).push(f), HTMLMediaElement: Media };
  new Function("document", "window", YOUTUBE_VISIBILITY_SCRIPT)(doc, win);
  assert.equal(doc.hidden, false);
  assert.equal(doc.webkitHidden, false);
  assert.equal(doc.visibilityState, "visible");
  assert.equal(doc.webkitVisibilityState, "visible");
  assert.equal(doc.hasFocus(), true);
  assert.ok(listeners["visibilitychange"]?.length && listeners["w:visibilitychange"]?.length, "visibilitychange swallowed");
  assert.ok(listeners["pagehide"]?.length && listeners["w:pagehide"]?.length, "pagehide swallowed");
  assert.ok(listeners["blur"]?.length && listeners["w:blur"]?.length, "blur swallowed");
  const el = new Media();
  win.__carveeBackground = true;
  win.__carveeAllowPause = false;
  el.pause();
  assert.equal(el.calls, undefined, "page pause blocked in background");
  win.__carveeAllowPause = true;
  el.pause();
  assert.equal(el.calls, 1, "user / remote pause allowed");
});

test("page pause is blocked even in the foreground (no gap on lock), but a real touch may pause", () => {
  const listeners: Record<string, Function[]> = {};
  const doc: any = { hidden: false, addEventListener() {} };
  function Media() {}
  Media.prototype.pause = function () { this.calls = (this.calls || 0) + 1; };
  const win: any = { addEventListener: (n: string, f: Function) => (listeners[n] ||= []).push(f), HTMLMediaElement: Media };
  new Function("document", "window", YOUTUBE_VISIBILITY_SCRIPT)(doc, win);
  const el = new Media();
  win.__carveeAllowPause = false;
  win.__carveeBackground = false;
  el.pause();
  assert.equal(el.calls, undefined, "a visibility / lifecycle pause from the page never reaches the video");
  listeners["touchstart"].forEach((f) => f());
  el.pause();
  assert.equal(el.calls, 1, "pause right after a touch on the page (YouTube's own button) is allowed");
  assert.equal(win.__carveeAllowPause, true, "a user pause is remembered so nothing restarts the song");
});

test("resume safety net never restarts a song the user paused", () => {
  const played = [];
  const video = { paused: true, muted: false, play: () => (played.push("video"), Promise.resolve()) };
  new Function("document", "window", YOUTUBE_RESUME_PLAY_SCRIPT)({ querySelector: () => video }, { __carveeAllowPause: true });
  assert.deepEqual(played, []);
});

test("resume-play script marks background and calls play only when paused", () => {
  assert.match(YOUTUBE_RESUME_PLAY_SCRIPT, /__carveeBackground=true/);
  assert.match(YOUTUBE_RESUME_PLAY_SCRIPT, /__carveeAllowPause=false/);
  const played = [];
  const video = { paused: true, muted: false, play: () => (played.push("video"), Promise.resolve()) };
  const doc = { querySelector: () => video };
  const win = { __carveeYt: { play: () => played.push("yt") } };
  new Function("document", "window", YOUTUBE_RESUME_PLAY_SCRIPT)(doc, win);
  assert.equal(win.__carveeBackground, true);
  assert.equal(win.__carveeAllowPause, false);
  assert.deepEqual(played, ["video"], "existing paused video is resumed, IFrame API is not also poked");
});

test("resume-play script does not restart an already-playing video and unmutes if muted", () => {
  const played = [];
  const video = { paused: false, muted: true, play: () => (played.push("video"), Promise.resolve()) };
  new Function("document", "window", YOUTUBE_RESUME_PLAY_SCRIPT)({ querySelector: () => video }, {});
  assert.equal(video.muted, false);
  assert.deepEqual(played, [], "play() must not run when the video is already playing");
});

test("resume-play script falls back to the IFrame API only when there is no video element", () => {
  const played = [];
  const win = { __carveeYt: { play: () => played.push("yt") } };
  new Function("document", "window", YOUTUBE_RESUME_PLAY_SCRIPT)({ querySelector: () => null }, win);
  assert.deepEqual(played, ["yt"]);
});

test("a correct playback session is left alone so lock does not duck or drop out", () => {
  const good = { category: "playback", mode: "moviePlayback", options: [], active: true };
  assert.equal(playbackSessionNeedsUpdate(good, "moviePlayback"), false);
  assert.equal(playbackSessionNeedsUpdate(null, "moviePlayback"), true);
  assert.equal(playbackSessionNeedsUpdate({ ...good, active: false }, "moviePlayback"), true);
  assert.equal(playbackSessionNeedsUpdate({ ...good, mode: "default" }, "moviePlayback"), true);
  assert.equal(playbackSessionNeedsUpdate({ ...good, category: "playAndRecord" }, "moviePlayback"), true);
  for (const opt of DISALLOWED_PLAYBACK_OPTIONS) {
    assert.equal(playbackSessionNeedsUpdate({ ...good, options: [opt] }, "moviePlayback"), true, opt);
  }
  assert.equal(playbackSessionNeedsUpdate({ category: "playback", mode: "default", options: [], active: true }, "default"), false);
});

test("YouTube lock / background path does not re-activate the audio session or spray play()", () => {
  const src = readFileSync(new URL("../src/youtube-browser-playback.ts", import.meta.url), "utf8");
  const onApp = src.split("const onApp")[1]?.split("const sub")[0] ?? "";
  assert.match(onApp, /YOUTUBE_RESUME_PLAY_SCRIPT/);
  assert.doesNotMatch(onApp, /activateAudioSession/);
  assert.doesNotMatch(onApp, /setTimeout/);
  assert.doesNotMatch(onApp, /150, 500, 1000, 2000/);
  assert.match(src, /activateAudioSession\(\)/, "session is still asserted on start and after a real interruption");
});

test("scoped script acts only on YouTube hosts", () => {
  const run = (hostname: string) => {
    const doc: any = { hidden: true, visibilityState: "hidden", addEventListener() {} };
    new Function("document", "window", "location", scopedVisibilityScript(YOUTUBE_VISIBILITY_SCRIPT))(doc, { addEventListener() {} }, { hostname });
    return doc.hidden;
  };
  assert.equal(run("www.youtube.com"), false);
  assert.equal(run("m.youtube.com"), false);
  assert.equal(run("www.youtube-nocookie.com"), false);
  assert.equal(run("www.netflix.com"), true, "other sites untouched");
  assert.equal(run("notyoutube.com.evil.io"), true);
});

test("interruption resume rule", () => {
  assert.equal(shouldResumeAfterInterruption({ type: "ended", shouldResume: true }, true), true);
  assert.equal(shouldResumeAfterInterruption({ type: "ended", shouldResume: true }, false), false);
  assert.equal(shouldResumeAfterInterruption({ type: "ended", shouldResume: false }, true), false);
  assert.equal(shouldResumeAfterInterruption({ type: "began" }, true), false);
});

test("remote command classes", () => {
  assert.ok(isQueueCommand("next") && isQueueCommand("previous") && !isQueueCommand("play"));
  assert.ok(isPlaybackCommand("play") && isPlaybackCommand("pause") && !isPlaybackCommand("next"));
  assert.ok(isSeekCommand("seek") && isSeekCommand("seekBy") && !isSeekCommand("play"));
  assert.equal(parseRemoteEvent({ command: "seek", position: 12.5 })?.position, 12.5);
  assert.equal(parseRemoteEvent({ command: "nope" }), null);
});

test("now playing payload: defaults, https-only artwork", () => {
  const p = JSON.parse(nowPlayingPayload({ title: " ", playing: true, artworkUrl: "http://x/y.jpg" }));
  assert.equal(p.title, "CarVee");
  assert.equal(p.artist, "YouTube");
  assert.equal(p.artworkUrl, undefined);
  const full = JSON.parse(nowPlayingPayload({ title: "T", artist: "A", artworkUrl: "https://i/y.jpg", playing: false, elapsed: 3, duration: 40 }));
  assert.equal(full.artworkUrl, "https://i/y.jpg");
  assert.equal(full.elapsed, 3);
  assert.equal(full.duration, 40);
  const live = JSON.parse(nowPlayingPayload({ title: "Punjabi Hits", artist: "India", playing: true, live: true, elapsed: 9, duration: 99 }));
  assert.equal(live.live, true);
  assert.equal(live.title, "Punjabi Hits");
  assert.equal(live.elapsed, undefined);
  assert.equal(live.duration, undefined);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("YouTube WebViews allow inline media without a user gesture and support PiP", () => {
  for (const file of ["../app/browser.tsx", "../src/components/youtube-embed.tsx"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(src, /allowsInlineMediaPlayback/, file);
    assert.match(src, /mediaPlaybackRequiresUserAction=\{false\}/, file);
    assert.match(src, /allowsPictureInPictureMediaPlayback/, file);
  }
});
