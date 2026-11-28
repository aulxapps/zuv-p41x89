// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// YouTube ad blocking (Video Lite style): native content rules + small CSS + player-data pruning, behind a kill switch.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ADBLOCK_PAGE_SCRIPT, AD_URL_FILTERS, adblockRuleList, youtubeAdblockEnabled } from "../src/youtube-adblock-core.ts";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("kill switch: on by default, off with EXPO_PUBLIC_YOUTUBE_ADBLOCK=0 / false / off", () => {
  assert.equal(youtubeAdblockEnabled(undefined), true);
  assert.equal(youtubeAdblockEnabled(""), true);
  for (const off of ["0", "false", "off", "OFF", " no "]) assert.equal(youtubeAdblockEnabled(off), false, off);
});

test("native rules: valid WebKit content-rule JSON, only ever applied on youtube.com (CarVee's own ads are untouched)", () => {
  const rules = JSON.parse(adblockRuleList());
  assert.ok(rules.length >= 10);
  for (const r of rules) {
    assert.deepEqual(r.trigger["if-domain"], ["*youtube.com"]);
    assert.ok(["block", "css-display-none"].includes(r.action.type));
    new RegExp(r.trigger["url-filter"]);
  }
  const hit = (u) => AD_URL_FILTERS.some((f) => new RegExp(f).test(u));
  for (const u of ["https://googleads.g.doubleclick.net/pagead/id", "https://www.youtube.com/api/stats/ads?x=1", "https://www.youtube.com/pagead/adview?x", "https://www.youtube.com/ptracking?x", "https://pagead2.googlesyndication.com/x", "https://www.googleadservices.com/pagead/conversion"]) assert.ok(hit(u), u);
  for (const u of ["https://m.youtube.com/watch?v=abc", "https://rr3---sn-x.googlevideo.com/videoplayback?id=1", "https://m.youtube.com/youtubei/v1/player?key=x", "https://i.ytimg.com/vi/abc/mqdefault.jpg", "https://www.youtube.com/api/stats/watchtime?x", "https://www.youtube.com/s/player/abc/base.js"]) assert.ok(!hit(u), "never blocks the video itself: " + u);
});

function page() {
  const listeners = {};
  const win = {};
  const doc = { addEventListener: (n, f) => (listeners[n] ??= []).push(f), getElementById: () => null, querySelector: () => null, createElement: () => ({}), head: { appendChild() {} } };
  win.top = win;
  class Resp { constructor(o) { this.o = o; } json() { return Promise.resolve(this.o); } }
  win.Response = Resp;
  const J = { parse: JSON.parse, stringify: JSON.stringify };
  const env = { window: win, document: doc, location: { hostname: "m.youtube.com" }, JSON: J };
  return { win, doc, env, listeners, J, Resp };
}
const run = (p) => new Function(...Object.keys(p.env), ADBLOCK_PAGE_SCRIPT)(...Object.values(p.env));

test("player data: ad placements are stripped from the first video and from every later one (JSON.parse / Response.json); the video data is kept", async () => {
  const p = page();
  run(p);
  p.win.ytInitialPlayerResponse = { videoDetails: { videoId: "a" }, adPlacements: [1], playerAds: [1] };
  assert.deepEqual(p.win.ytInitialPlayerResponse, { videoDetails: { videoId: "a" } });
  const body = { videoDetails: { videoId: "abc" }, streamingData: { x: 1 }, adPlacements: [1], playerAds: [2], adSlots: [3] };
  assert.deepEqual(p.J.parse(JSON.stringify(body)), { videoDetails: { videoId: "abc" }, streamingData: { x: 1 } });
  assert.deepEqual(p.J.parse(JSON.stringify({ playerResponse: body, x: 1 })), { playerResponse: { videoDetails: { videoId: "abc" }, streamingData: { x: 1 } }, x: 1 });
  const viaJson = await new p.Resp({ ...body }).json();
  assert.deepEqual(viaJson, { videoDetails: { videoId: "abc" }, streamingData: { x: 1 } });
  assert.deepEqual(p.J.parse('{"a":1}'), { a: 1 }, "anything else is untouched");
  assert.equal(p.J.parse("3"), 3);
});

test("safety net: an ad that still starts is skipped on media events only, the real video is never touched; not on other sites", () => {
  const p = page();
  const video = { tagName: "VIDEO", duration: 15, currentTime: 1 };
  let cls = "html5-video-player ad-showing";
  p.doc.getElementById = (id) => (id === "movie_player" ? { className: cls } : null);
  run(p);
  p.listeners.loadedmetadata[0]({ target: video });
  assert.equal(video.currentTime, 15, "jumped to the end of the ad (ends it at once; never parked just before the end)");
  cls = "html5-video-player playing-mode";
  const real = { tagName: "VIDEO", duration: 200, currentTime: 3 };
  p.listeners.playing[0]({ target: real });
  assert.equal(real.currentTime, 3);
  const q = page();
  q.env.location.hostname = "example.com";
  run(q);
  assert.equal(q.win.__carveeAdb, undefined);
  assert.doesNotMatch(ADBLOCK_PAGE_SCRIPT, /setInterval|MutationObserver/, "event-driven, no polling");
});

test("wired on both YouTube pages and natively, only on youtube.com web views", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /const ADBLOCK_JS = ADBLOCK \? ADBLOCK_PAGE_SCRIPT : "";/);
  assert.equal((host.match(/attachAdBlock\(\)/g) ?? []).length >= 2, true);
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /Function\("setYoutubeAdBlock"\)/);
  assert.match(swift, /compileContentRuleList\(forIdentifier: "zuvia-youtube-adblock-v1"/);
  assert.match(swift, /youtube\.com/);
});
