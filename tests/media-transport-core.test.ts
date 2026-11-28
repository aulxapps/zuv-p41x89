// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PREVIOUS_RESTART_AFTER_SEC,
  playbackSwitchDecision,
  shouldKeepPlayingOnSearchEvent,
  shouldRestartOnPrevious,
  youtubeHandoffDecision,
} from "../src/media-transport-core.ts";
import { isYoutubeWatchUrl } from "../src/youtube-player-core.ts";

test("previous restarts after 3 seconds, like Apple Music; radio always goes to the previous station", () => {
  assert.equal(PREVIOUS_RESTART_AFTER_SEC, 3);
  assert.equal(shouldRestartOnPrevious(0, { hasPrevious: true }), false);
  assert.equal(shouldRestartOnPrevious(3, { hasPrevious: true }), false);
  assert.equal(shouldRestartOnPrevious(3.01, { hasPrevious: true }), true);
  assert.equal(shouldRestartOnPrevious(42, { hasPrevious: true }), true);
  assert.equal(shouldRestartOnPrevious(1, { hasPrevious: false }), true, "first track restarts even before 3s");
  assert.equal(shouldRestartOnPrevious(90, { live: true, hasPrevious: true }), false);
});

test("typing, keyboard, suggestions, submit and results never stop the current song or station", () => {
  for (const event of ["focus", "blur", "type", "suggest", "submit", "results", "keyboard"]) {
    assert.equal(shouldKeepPlayingOnSearchEvent(event), true, event);
    assert.equal(playbackSwitchDecision({ hasCurrent: true, event }), "keep-current", event);
  }
});

test("a new pick is prepared next to the current item and only commits once it has started", () => {
  assert.equal(playbackSwitchDecision({ hasCurrent: false, event: "selected" }), "commit-next");
  assert.equal(playbackSwitchDecision({ hasCurrent: true, event: "selected" }), "prepare-next");
  assert.equal(playbackSwitchDecision({ hasCurrent: true, event: "started" }), "commit-next");
  assert.equal(playbackSwitchDecision({ hasCurrent: true, event: "failed" }), "drop-next");
  assert.equal(playbackSwitchDecision({ hasCurrent: false, event: "failed" }), "drop-next");
});

test("YouTube handoff ignores search and preview pages, and only pending-replaces a playing song from a watch URL", () => {
  const watch = "https://m.youtube.com/watch?v=abc1234";
  const search = "https://m.youtube.com/results?search_query=jazz";
  assert.equal(isYoutubeWatchUrl(watch), true);
  assert.equal(isYoutubeWatchUrl(search), false);
  assert.equal(youtubeHandoffDecision({ currentId: null, incomingId: "abc1234", incomingUrl: watch, isWatchUrl: true }), "commit");
  assert.equal(youtubeHandoffDecision({ currentId: "abc1234", incomingId: "abc1234", incomingUrl: watch, isWatchUrl: true }), "same");
  assert.equal(
    youtubeHandoffDecision({ currentId: "oldSong1", incomingId: "preview1", incomingUrl: search, isWatchUrl: false }),
    "ignore",
    "a results-page preview must not steal the host song",
  );
  assert.equal(
    youtubeHandoffDecision({ currentId: "oldSong1", incomingId: "newSong1", incomingUrl: watch, isWatchUrl: true }),
    "pending",
    "a newly picked watch URL waits until it actually starts",
  );
  assert.equal(youtubeHandoffDecision({ currentId: null, incomingId: "preview1", incomingUrl: search, isWatchUrl: false }), "ignore");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("YouTube is one persistent page: no CarVee search screen, nothing pauses on type/search, failed radio picks keep the current station", () => {
  const yt = readFileSync(new URL("../app/youtube.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(yt, /pause/);
  assert.doesNotMatch(yt, /TextInput|yt-input/);
  const host = readFileSync(new URL("../src/components/youtube-site-host.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(host, /onFocus|onBlur|Keyboard\.addListener/);
  assert.match(host, /pullToRefreshEnabled=\{false\}/);
  const browser = readFileSync(new URL("../app/browser.tsx", import.meta.url), "utf8");
  assert.match(browser, /openYoutubeSite\(r\.url\)/);
  const radio = readFileSync(new URL("../src/live-radio-player.ts", import.meta.url), "utf8");
  assert.match(radio, /loadIncoming|prepareIncoming|pendingPlayer/);
  assert.match(radio, /drop-next|keep current|keepCurrent|pendingStation/);
  const player = readFileSync(new URL("../carplay/carvee-carplay/ios/CarVeePlayer.swift", import.meta.url), "utf8");
  assert.match(player, /prepareIncoming/);
});
