// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pickAutoplayNext, relatedSearchQuery } from "../src/youtube-autoplay-core.ts";
import { YOUTUBE_MEDIA_SCRIPT } from "../src/youtube-page-core.ts";

// The injected page script starts timers; never let them keep the test process alive.
const __si = globalThis.setInterval;
globalThis.setInterval = ((f, ms) => { const t = __si(f, ms); (t as any)?.unref?.(); return t; }) as any;


const a = { id: "aaa", title: "Song A", channel: "One", thumbnail: "https://i.ytimg.com/vi/aaa/hqdefault.jpg" };
const b = { id: "bbb", title: "Song B", channel: "Two", thumbnail: "https://i.ytimg.com/vi/bbb/hqdefault.jpg" };
const c = { id: "ccc", title: "Song C" };

test("playlist next wins over related, and the ended video is never repeated", () => {
  assert.equal(pickAutoplayNext("aaa", { queueNext: b, related: [c] })?.id, "bbb");
  assert.equal(pickAutoplayNext("aaa", { queueNext: a, related: [a, c] })?.id, "ccc");
  assert.equal(pickAutoplayNext("aaa", { related: [a, b] })?.id, "bbb");
  assert.equal(pickAutoplayNext("aaa", { related: [a], queueNext: null }), null);
  assert.equal(pickAutoplayNext("aaa", {}), null);
});

test("falls back to cached related then history when the live related list is empty", () => {
  const cached = { id: "ddd", title: "Cached" };
  const hist = { id: "eee", title: "History" };
  assert.equal(pickAutoplayNext("aaa", { related: [], cachedRelated: [cached], history: [hist] })?.id, "ddd");
  assert.equal(pickAutoplayNext("aaa", { related: [], cachedRelated: [], history: [hist] })?.id, "eee");
  assert.equal(pickAutoplayNext("aaa", { related: [b], excludeIds: ["bbb"], history: [hist] })?.id, "eee");
});

test("related search query uses the title and channel and stays short", () => {
  assert.equal(relatedSearchQuery("  Evening Raag Mix  ", "Mira"), "Evening Raag Mix Mira");
  assert.ok(relatedSearchQuery("x".repeat(200)).length <= 100);
});

test("when a video ends and YouTube's own autoplay did not move on, the page asks for the next one (no double skip)", () => {
  const ended = [];
  const timers = [];
  const video = {
    paused: true, ended: true, currentTime: 90, duration: 90,
    play() {}, pause() {},
    addEventListener(name, fn) { if (name === "ended") ended.push(fn); },
  };
  const calls = [];
  const win = {
    movie_player: { nextVideo() { calls.push("next"); }, previousVideo() {} },
    addEventListener() {},
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    ReactNativeWebView: { postMessage() {} },
  };
  const loc = { hostname: "m.youtube.com", href: "https://m.youtube.com/watch?v=aaaaaaaaaaa", search: "?v=aaaaaaaaaaa", pathname: "/watch" };
  new Function("document", "window", "location", YOUTUBE_MEDIA_SCRIPT)(
    { title: "A - YouTube", querySelector: (sel) => (sel === "video" ? video : null) },
    win,
    loc,
  );
  if (win.__carveeYt?._t) clearInterval(win.__carveeYt._t);
  assert.ok(ended.length >= 1, "ended listener installed");
  ended.forEach((fn) => fn());
  assert.deepEqual(calls, [], "nothing happens immediately: YouTube's autoplay gets the first chance");
  assert.equal(timers[0].ms, 2000, "2 s grace so YouTube autoplay can advance first");
  timers[0].fn();
  assert.deepEqual(calls, ["next"], "still ended after the grace period: go to the next video");
});

test("previous goes to the video that played before (history), next falls back to the first related video", () => {
  const store = {};
  const nav = [];
  const video = { paused: false, ended: false, currentTime: 1, duration: 200, play() {}, pause() {}, addEventListener() {} };
  const doc = (id) => ({
    title: "T - YouTube",
    querySelector: (sel) => (sel === "video" ? video : null),
    querySelectorAll: () => [{ getAttribute: () => `/watch?v=${id === "aaaaaaaaaaa" ? "ccccccccccc" : "bbbbbbbbbbb"}` }],
  });
  const make = (id) => {
    const win = {
      addEventListener() {},
      ReactNativeWebView: { postMessage() {} },
      localStorage: store,
    };
    const loc = { hostname: "m.youtube.com", href: `https://m.youtube.com/watch?v=${id}`, search: `?v=${id}`, pathname: "/watch", assign: (u) => nav.push(u) };
    const g = {
      localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) },
    };
    new Function("document", "window", "location", "localStorage", YOUTUBE_MEDIA_SCRIPT)(doc(id), win, loc, g.localStorage);
    if (win.__carveeYt?._t) clearInterval(win.__carveeYt._t);
    return win.__carveeYt;
  };
  let yt = make("aaaaaaaaaaa");
  yt.meta();
  // play history: a, then b
  store.__carveeHist = JSON.stringify(["aaaaaaaaaaa", "bbbbbbbbbbb"]);
  yt = make("bbbbbbbbbbb");
  yt.prev();
  assert.deepEqual(nav, ["/watch?v=aaaaaaaaaaa"], "previous track = the one before in this session");
  // next with no player API and no button: first related video
  nav.length = 0;
  yt = make("aaaaaaaaaaa");
  yt.next();
  assert.deepEqual(nav, ["/watch?v=ccccccccccc"]);
});

test("autoplay never depends on a CarVee search box or on typing", () => {
  const screen = readFileSync(new URL("../app/youtube.tsx", import.meta.url), "utf8");
  const site = readFileSync(new URL("../src/components/youtube-site-host.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screen, /TextInput|YoutubeEmbed|YoutubeMiniStage/);
  assert.doesNotMatch(screen, /pause/);
  assert.match(site, /mediaPlaybackRequiresUserAction=\{false\}/);
  assert.match(site, /YOUTUBE_MEDIA_SCRIPT/);
});
