// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  YOUTUBE_MEDIA_SCRIPT,
  parseYoutubePageMessage,
  youtubeCommand,
  youtubeSeekByCommand,
  youtubeSeekCommand,
} from "../src/youtube-page-core.ts";

// The injected page script starts timers; never let them keep the test process alive.
const __si = globalThis.setInterval;
globalThis.setInterval = ((f, ms) => { const t = __si(f, ms); (t as any)?.unref?.(); return t; }) as any;


test("media script is valid JS, scoped to YouTube, and reports page metadata", () => {
  const posts = [];
  const video = {
    paused: false,
    ended: false,
    currentTime: 12,
    duration: 90,
    play() {},
    pause() {},
    addEventListener() {},
  };
  const doc = {
    title: "Evening Raag Mix - YouTube",
    querySelector(sel) {
      if (sel === "video") return video;
      if (sel === 'meta[property="og:title"]') return { getAttribute: () => "Evening Raag Mix" };
      if (sel === 'meta[name="author"]') return { getAttribute: () => "Mira Kapoor" };
      if (sel === 'meta[property="og:image"]') return { getAttribute: () => "https://i.ytimg.com/vi/abc/hqdefault.jpg" };
      return null;
    },
  };
  const win = {
    movie_player: null,
    ReactNativeWebView: { postMessage: (s) => posts.push(JSON.parse(s)) },
    addEventListener() {},
  };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/watch?v=abc", search: "?v=abc", pathname: "/watch" };
  new Function("document", "window", "location", YOUTUBE_MEDIA_SCRIPT)(doc, win, loc);
  if (win.__carveeYt?._t) clearInterval(win.__carveeYt._t);
  const meta = win.__carveeYt.meta();
  assert.equal(meta.title, "Evening Raag Mix");
  assert.equal(meta.artist, "Mira Kapoor");
  assert.equal(meta.artworkUrl, "https://i.ytimg.com/vi/abc/hqdefault.jpg");
  assert.equal(meta.playing, true);
  assert.equal(meta.elapsed, 12);
  assert.equal(meta.duration, 90);
  win.__carveeYt.seek(40);
  assert.equal(video.currentTime, 40);
  win.__carveeYt.pause();
  const other = { hidden: true, querySelector() { return video; } };
  new Function("document", "window", "location", YOUTUBE_MEDIA_SCRIPT)(other, { addEventListener() {} }, { hostname: "www.netflix.com", href: "https://www.netflix.com", search: "", pathname: "/" });
  assert.equal(other.__carveeYt, undefined);
});

test("command helpers and message parsing", () => {
  assert.match(youtubeCommand("play"), /__carveeAllowPause=false/);
  assert.match(youtubeCommand("play"), /__carveeYt&&window\.__carveeYt\.play\(\)/);
  assert.match(youtubeCommand("pause"), /__carveeAllowPause=true/);
  assert.match(youtubeSeekCommand(15.5), /seek\(15\.5\)/);
  assert.match(youtubeSeekByCommand(-10), /seekBy\(-10\)/);
  assert.equal(parseYoutubePageMessage("nope"), null);
  assert.deepEqual(parseYoutubePageMessage(JSON.stringify({ type: "yt-time", t: 9, url: "https://m.youtube.com/watch?v=a" })), {
    type: "yt-time",
    t: 9,
    url: "https://m.youtube.com/watch?v=a",
  });
  const meta = parseYoutubePageMessage(JSON.stringify({ type: "yt-meta", title: "T", artist: "A", artworkUrl: "https://i/x.jpg", playing: true, elapsed: 3, duration: 10, url: "https://m.youtube.com/watch?v=a" }));
  assert.equal(meta.title, "T");
  assert.equal(meta.playing, true);
  assert.equal(meta.duration, 10);
});

test("previous restarts the current YouTube track after 3 seconds, otherwise plays the previous track", () => {
  const calls = [];
  const video = { paused: false, ended: false, currentTime: 42, duration: 90, play() {}, pause() {}, addEventListener() {} };
  const clicks = [];
  const doc = {
    title: "Mix - YouTube",
    querySelector(sel) {
      if (sel === "video") return video;
      clicks.push(sel);
      return { click() { clicks.push("click:" + sel); } };
    },
  };
  const player = {
    nextVideo() { calls.push("next"); },
    previousVideo() { calls.push("prev"); },
    seekTo(t) { video.currentTime = t; calls.push("seek:" + t); },
  };
  const win = { movie_player: player, addEventListener() {}, ReactNativeWebView: { postMessage() {} } };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/watch?v=abc", search: "?v=abc", pathname: "/watch" };
  new Function("document", "window", "location", YOUTUBE_MEDIA_SCRIPT)(doc, win, loc);
  if (win.__carveeYt?._t) clearInterval(win.__carveeYt._t);
  win.__carveeYt.next();
  win.__carveeYt.prev();
  assert.deepEqual(calls, ["next", "seek:0"]);
  assert.equal(video.currentTime, 0, "previous restarts when the track is past 3 seconds");
  video.currentTime = 1;
  calls.length = 0;
  win.__carveeYt.prev();
  assert.deepEqual(calls, ["prev"]);
  assert.match(YOUTUBE_MEDIA_SCRIPT, /currentTime>3\)\{seek\(0\)/);
  assert.match(youtubeCommand("next"), /__carveeYt\.next\(\)/);
  assert.match(youtubeCommand("prev"), /__carveeYt\.prev\(\)/);
});

