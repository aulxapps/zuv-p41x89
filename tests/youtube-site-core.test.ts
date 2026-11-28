// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CRASH_MAX_RELOADS,
  FIRST_RESULT_SCRIPT,
  SITE_HOME,
  YOUTUBE_WEBVIEW_PERSISTENCE,
  YIELD_GUARD_MS,
  openAction,
  planCrashRecovery,
  playEdge,
  safariUserAgent,
  shouldAcceptPagePlaying,
  siteUrlForRequest,
  trackFromMeta,
  withStartTime,
} from "../src/youtube-site-core.ts";
import { stopsForExclusiveStart } from "../src/media-exclusive-core.ts";
import { parseYoutubePageMessage, createYoutubeMetaGate } from "../src/youtube-page-core.ts";

test("Safari-style user agent so YouTube serves its normal mobile page", () => {
  const ua = safariUserAgent("18.1");
  assert.match(ua, /iPhone; CPU iPhone OS 18_1 like Mac OS X/);
  assert.match(ua, /Version\/18\.1 Mobile\/15E148 Safari\/604\.1/);
  assert.match(safariUserAgent(undefined), /OS 18_0/);
  assert.match(safariUserAgent(26), /OS 26_0/);
});

test("what each way into YouTube shows", () => {
  assert.equal(siteUrlForRequest(), SITE_HOME);
  assert.equal(siteUrlForRequest({ id: "dQw4w9WgXcQ" }), "https://m.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(siteUrlForRequest({ q: "lo fi beats" }), "https://m.youtube.com/results?search_query=lo%20fi%20beats");
  assert.equal(siteUrlForRequest({ id: "bad id!" }), SITE_HOME);
  assert.equal(siteUrlForRequest({ url: "https://evil.example/x" }), SITE_HOME, "only YouTube URLs");
});

test("reopening YouTube never reloads the page that is playing", () => {
  assert.equal(openAction({ mounted: false, requested: SITE_HOME, currentUrl: SITE_HOME }), "load-first");
  assert.equal(openAction({ mounted: true, requested: SITE_HOME, currentUrl: "https://m.youtube.com/watch?v=abc" }), "show");
  assert.equal(openAction({ mounted: true, requested: "https://m.youtube.com/", currentUrl: "https://m.youtube.com/results?search_query=x" }), "show");
  assert.equal(openAction({ mounted: true, requested: "https://m.youtube.com/watch?v=zzzzzzzzzzz", currentUrl: "https://m.youtube.com/watch?v=abc" }), "navigate");
  assert.equal(openAction({ mounted: true, requested: "https://m.youtube.com/watch?v=abc", currentUrl: "https://m.youtube.com/watch?v=abc" }), "show");
});

test("bridge: page reports become a track only when id and a real title are known", () => {
  assert.equal(trackFromMeta({ videoId: "", title: "x" }), null);
  assert.equal(trackFromMeta({ videoId: "dQw4w9WgXcQ", title: "YouTube" }), null, "bare 'YouTube' between pages");
  const t = trackFromMeta({ videoId: "dQw4w9WgXcQ", title: " Song ", artist: "Band", artworkUrl: "" });
  assert.deepEqual(t, { id: "dQw4w9WgXcQ", title: "Song", channel: "Band", thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" });
  // the real message format from the injected script round-trips
  const msg = parseYoutubePageMessage(JSON.stringify({ type: "yt-meta", title: "Song", artist: "Band", artworkUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg", playing: true, elapsed: 12.5, duration: 200, url: "https://m.youtube.com/watch?v=abcdefghijk", videoId: "abcdefghijk" }));
  assert.equal(msg.videoId, "abcdefghijk");
  assert.equal(msg.elapsed, 12.5);
  assert.equal(msg.duration, 200);
});

test("bridge: lock-screen publishes are throttled and need a confirmed change (no flicker)", () => {
  const gate = createYoutubeMetaGate();
  const base = { title: "A", artist: "B", artworkUrl: "u", playing: true, elapsed: 1, duration: 100 };
  assert.equal(gate.accept(base, 0), true);
  assert.equal(gate.accept({ ...base, elapsed: 2 }, 1000), false, "ordinary progress is not re-published");
  assert.equal(gate.accept({ ...base, playing: false }, 2000), false, "a one-message blip is held back");
  assert.equal(gate.accept({ ...base, playing: false }, 2600), true, "confirmed pause goes through");
});

test("play edges: radio is stopped only when the page starts or moves to a new playing video", () => {
  assert.equal(playEdge({ id: "", playing: false }, { id: "a", playing: true }), "new-track");
  assert.equal(playEdge({ id: "a", playing: false }, { id: "a", playing: true }), "started");
  assert.equal(playEdge({ id: "a", playing: true }, { id: "a", playing: false }), "paused");
  assert.equal(playEdge({ id: "a", playing: true }, { id: "a", playing: true }), "none");
  assert.equal(playEdge({ id: "a", playing: true }, { id: "b", playing: true }), "new-track", "autoplay moved on");
  assert.equal(playEdge({ id: "a", playing: true }, { id: "b", playing: false }), "paused");
});

test("exclusivity: last chosen wins, and a stale 'playing' report cannot undo it", () => {
  // Starting YouTube stops radio + local, never itself; starting radio stops YouTube.
  assert.deepEqual(stopsForExclusiveStart("youtube"), { stopYoutube: false, stopRadio: true, stopLocal: true });
  assert.equal(stopsForExclusiveStart("radio").stopYoutube, true);
  assert.equal(stopsForExclusiveStart("local").stopYoutube, true);
  // After YouTube yielded (radio / car / local started), a late playing report inside the guard window is ignored.
  assert.equal(shouldAcceptPagePlaying({ pausedByUser: true, msSinceYield: 200 }), false);
  assert.equal(shouldAcceptPagePlaying({ pausedByUser: true, msSinceYield: YIELD_GUARD_MS + 1 }), true, "the user pressed play on the page later");
  assert.equal(shouldAcceptPagePlaying({ pausedByUser: false, msSinceYield: 0 }), true);
  const store = readFileSync(new URL("../src/youtube-player-store.ts", import.meta.url), "utf8");
  assert.match(store, /registerExclusiveStop\("youtube", \(\) => yieldYoutubeToOtherMedia\(\)\)/);
  assert.match(store, /if \(edge === "started" \|\| edge === "new-track" \|\| takeOver\) exclusiveStart\("youtube"\)/);
  assert.match(store, /if \(playing && !youtubeMayTakeOver\(\)\) return false;/, "a page the user did not choose never takes the sound");
  assert.match(store, /shouldAcceptPagePlaying/);
});

test("crash recovery: reload where it was, resume the time, and never loop", () => {
  assert.equal(withStartTime("https://m.youtube.com/watch?v=abc", 75.9), "https://m.youtube.com/watch?v=abc&t=75");
  assert.equal(withStartTime("https://m.youtube.com/watch?v=abc&t=10", 75), "https://m.youtube.com/watch?v=abc&t=75");
  assert.equal(withStartTime("https://m.youtube.com/results?search_query=x", 75), "https://m.youtube.com/results?search_query=x");
  const a = planCrashRecovery({ url: "https://m.youtube.com/watch?v=abc", elapsed: 42, userPaused: false, log: [], now: 1000 });
  assert.equal(a.url, "https://m.youtube.com/watch?v=abc&t=42");
  assert.equal(a.autoplay, true);
  assert.equal(a.fellBack, false);
  const paused = planCrashRecovery({ url: "https://m.youtube.com/watch?v=abc", elapsed: 42, userPaused: true, log: [], now: 1000 });
  assert.equal(paused.autoplay, false, "a song the user paused stays paused after a crash");
  let log = [];
  let last;
  for (let i = 0; i <= CRASH_MAX_RELOADS; i++) {
    last = planCrashRecovery({ url: "https://m.youtube.com/watch?v=abc", elapsed: 5, userPaused: false, log, now: 1000 + i * 1000 });
    log = last.log;
  }
  assert.equal(last.fellBack, true, "keeps dying: stop reloading the same page");
  assert.equal(last.url, SITE_HOME);
  const old = planCrashRecovery({ url: "https://m.youtube.com/watch?v=abc", elapsed: 5, userPaused: false, log: [0, 1, 2], now: 200_000 });
  assert.equal(old.fellBack, false, "old crashes expire");
  assert.equal(planCrashRecovery({ url: "https://example.com/x", elapsed: 5, userPaused: false, log: [], now: 5 }).url, SITE_HOME);
});

test("YouTube WebViews use the default persistent data store, never a non-persistent or incognito one", () => {
  assert.equal(YOUTUBE_WEBVIEW_PERSISTENCE.incognito, false);
  assert.equal(YOUTUBE_WEBVIEW_PERSISTENCE.cacheEnabled, true);
  assert.equal(YOUTUBE_WEBVIEW_PERSISTENCE.sharedCookiesEnabled, true);
  assert.equal(YOUTUBE_WEBVIEW_PERSISTENCE.useSharedProcessPool, true);
  // react-native-webview assigns WKWebsiteDataStore.nonPersistentDataStore when incognito is on,
  // or when sharedCookiesEnabled is on and cacheEnabled is off (RNCWebViewImpl.m).
  assert.equal(YOUTUBE_WEBVIEW_PERSISTENCE.sharedCookiesEnabled && !YOUTUBE_WEBVIEW_PERSISTENCE.cacheEnabled, false);
});

test("the host is wired for crash recovery, lock-screen bridge, guard and the one allowed back button", () => {
  const site = readFileSync(new URL("../src/components/youtube-site-host.tsx", import.meta.url), "utf8");
  assert.match(site, /onContentProcessDidTerminate/);
  assert.match(site, /planCrashRecovery/);
  assert.match(site, /useYoutubeBrowserPlayback/);
  assert.match(site, /syncYoutubeFromPage/);
  assert.match(site, /shouldAllowBrowserNavigation\(r\.url\)/);
  assert.match(site, /YOUTUBE_OPEN_APP_BLOCK_SCRIPT/);
  assert.match(site, /testID="yt-site-back"/);
  assert.equal((site.match(/\{\.\.\.YOUTUBE_WEBVIEW_PERSISTENCE\}/g) || []).length, 3, "browse, single-page and watch slots share one persistent store");
  assert.doesNotMatch(site, /incognito=\{true\}|cacheEnabled=\{false\}|useSharedProcessPool=\{false\}/);
  assert.doesNotMatch(site, /allowsPictureInPictureMediaPlayback=\{false\}/);
  // no CarVee chrome over the page: no search box, no title row
  assert.doesNotMatch(site, /TextInput|yt-now-title/);
});

test("remote controls: YouTube shows back / forward 10 s; next / previous stay enabled for the wheel and headphones", () => {
  const swift = readFileSync(new URL("../modules/zuvia-media/ios/ZuviaMediaSupport.swift", import.meta.url), "utf8");
  assert.match(swift, /c\.nextTrackCommand\.isEnabled = active && hasNext/);
  assert.match(swift, /c\.skipForwardCommand\.isEnabled = seek\n/);
  assert.match(swift, /c\.skipBackwardCommand\.isEnabled = seek\n/);
  const hook = readFileSync(new URL("../src/youtube-browser-playback.ts", import.meta.url), "utf8");
  assert.match(hook, /setJSRemoteQueue\(true, true\)/);
  assert.match(hook, /e\.command === "next"/);
  assert.match(hook, /e\.command === "previous"/);
});

test("voice 'play X' opens the first result via the page's own link", () => {
  assert.match(FIRST_RESULT_SCRIPT, /\/watch\?v=/);
  assert.match(FIRST_RESULT_SCRIPT, /location\.assign/);
});
