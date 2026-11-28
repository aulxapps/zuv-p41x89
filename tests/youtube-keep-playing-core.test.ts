// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pickAutoplayNext } from "../src/youtube-autoplay-core.ts";
import {
  EMPTY_YOUTUBE_PLAYER_STATE,
  applyYoutubeAdvance,
  playYoutubeTrackState,
  setYoutubeRelatedState,
  tracksFromHistoryItems,
} from "../src/youtube-player-core.ts";
import {
  nextStallAction,
  shouldKeepPlayingOnRouteChange,
  shouldResumeYoutubeAfterInterruption,
  shouldSkipOnEmbedError,
  STALL_MAX_RETRIES,
  STALL_TIMEOUT_MS,
} from "../src/youtube-keep-playing-core.ts";

const A = { id: "aaa111", title: "Song A" };
const B = { id: "bbb222", title: "Song B" };
const C = { id: "ccc333", title: "Song C" };

test("embed errors 2, 5, 100, 101 and 150 skip immediately", () => {
  for (const code of [2, 5, 100, 101, 150]) {
    assert.equal(shouldSkipOnEmbedError(code), true, String(code));
  }
  assert.equal(shouldSkipOnEmbedError(0), false);
  assert.equal(shouldSkipOnEmbedError(1), false);
});

test("after an audio interruption ends, playback resumes unless the user paused", () => {
  const ended = { type: "ended", shouldResume: true };
  assert.equal(shouldResumeYoutubeAfterInterruption(ended, { pausedByUser: false, hasCurrent: true }), true);
  assert.equal(shouldResumeYoutubeAfterInterruption({ type: "ended" }, { pausedByUser: false, hasCurrent: true }), true);
  assert.equal(shouldResumeYoutubeAfterInterruption(ended, { pausedByUser: true, hasCurrent: true }), false);
  assert.equal(shouldResumeYoutubeAfterInterruption(ended, { pausedByUser: false, hasCurrent: false }), false);
  assert.equal(shouldResumeYoutubeAfterInterruption({ type: "began", shouldResume: true }, { pausedByUser: false, hasCurrent: true }), false);
});

test("a stall retries then skips when the track cannot recover", () => {
  assert.equal(nextStallAction({ bufferingMs: 1000, retries: 0 }), "wait");
  assert.equal(nextStallAction({ bufferingMs: STALL_TIMEOUT_MS, retries: 0 }), "retry");
  assert.equal(nextStallAction({ bufferingMs: STALL_TIMEOUT_MS, retries: STALL_MAX_RETRIES - 1 }), "retry");
  assert.equal(nextStallAction({ bufferingMs: STALL_TIMEOUT_MS, retries: STALL_MAX_RETRIES }), "skip");
});

test("empty related falls back to cached related, then history, and skips failed ids", () => {
  assert.equal(pickAutoplayNext("aaa111", { related: [], cachedRelated: [B], history: [C] })?.id, "bbb222");
  assert.equal(pickAutoplayNext("aaa111", { related: [], cachedRelated: [], history: [C] })?.id, "ccc333");
  assert.equal(pickAutoplayNext("aaa111", { related: [B], excludeIds: ["bbb222"], history: [C] })?.id, "ccc333");
  assert.equal(pickAutoplayNext("aaa111", { related: [], cachedRelated: [], history: [], allowRepeat: false }), null);
});

test("applyYoutubeAdvance uses cache or history so a song always follows, and marks failed ids on skip", () => {
  let state = playYoutubeTrackState(EMPTY_YOUTUBE_PLAYER_STATE, A);
  state = setYoutubeRelatedState(state, []);
  state = { ...state, relatedCache: [B], history: [A, C] };
  const next = applyYoutubeAdvance(state, A.id, { markFailed: true, pickNext: pickAutoplayNext });
  assert.equal(next.next?.id, B.id);
  assert.equal(next.state.current.id, B.id);
  assert.ok(next.state.failedIds.includes(A.id));
  assert.equal(next.state.playing, true);

  const noRelated = playYoutubeTrackState(EMPTY_YOUTUBE_PLAYER_STATE, A);
  const fromHistory = applyYoutubeAdvance({ ...noRelated, related: [], relatedCache: [], history: [A, C] }, A.id, { pickNext: pickAutoplayNext });
  assert.equal(fromHistory.next?.id, C.id);

  const lastResort = applyYoutubeAdvance({ ...noRelated, related: [], relatedCache: [], history: [A], failedIds: [] }, A.id, { pickNext: pickAutoplayNext });
  assert.equal(lastResort.next?.id, A.id, "replay the only non-failed track rather than going silent");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("opening other CarVee screens must not stop YouTube; only other media should yield", () => {
  for (const route of ["/", "/settings", "/assistant", "/local", "/live-radio", "/youtube", "/browser"]) {
    assert.equal(shouldKeepPlayingOnRouteChange(route), true, route);
  }
  const radio = readFileSync(new URL("../src/live-radio-player.ts", import.meta.url), "utf8");
  const player = readFileSync(new URL("../app/player.tsx", import.meta.url), "utf8");
  const local = readFileSync(new URL("../app/local.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../app/settings.tsx", import.meta.url), "utf8");
  const assistant = readFileSync(new URL("../app/assistant.tsx", import.meta.url), "utf8");
  assert.match(radio, /exclusiveStart\("radio"\)/);
  assert.match(radio, /export function playLiveStation/);
  assert.match(player, /exclusiveStart\("local"\)/);
  assert.doesNotMatch(local, /pauseYoutubePlayer|closeYoutubePlayer|yieldYoutubeToOtherMedia/);
  assert.doesNotMatch(settings, /pauseYoutubePlayer|closeYoutubePlayer|yieldYoutubeToOtherMedia/);
  assert.doesNotMatch(assistant, /pauseYoutubePlayer|closeYoutubePlayer|yieldYoutubeToOtherMedia/);
});

test("tracksFromHistoryItems keeps YouTube history ids for autoplay fallback", () => {
  const tracks = tracksFromHistoryItems([
    { url: "https://www.youtube.com/watch?v=hist001", title: "Old", source: "youtube", thumbnail: "https://i.ytimg.com/vi/hist001/hqdefault.jpg" },
    { url: "file:///local.mp3", title: "Local", source: "local" },
  ]);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].id, "hist001");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("the radio host is radio-only; the embed (Drive Mode) still skips unplayable videos; the store keeps pausedByUser and yields", () => {
  const host = readFileSync(new URL("../src/components/youtube-persistent-host.tsx", import.meta.url), "utf8");
  const embed = readFileSync(new URL("../src/components/youtube-embed.tsx", import.meta.url), "utf8");
  const store = readFileSync(new URL("../src/youtube-player-store.ts", import.meta.url), "utf8");
  assert.doesNotMatch(host, /YoutubeEmbed/);
  assert.match(host, /testID="radio-mini-player"/);
  assert.match(embed, /onUnplayable/);
  assert.match(embed, /shouldSkipOnEmbedError/);
  assert.match(embed, /nextStallAction/);
  assert.match(embed, /shouldResumeYoutubeAfterInterruption/);
  assert.match(store, /pausedByUser/);
  assert.match(store, /yieldYoutubeToOtherMedia/);
  assert.match(store, /syncYoutubeFromPage/);
});
