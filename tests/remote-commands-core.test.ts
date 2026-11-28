// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { remoteCommandEnables } from "../src/remote-commands-core.ts";

const jsYoutube = {
  nativeHasItem: false,
  jsActive: true,
  nativeLive: false,
  jsLive: false,
  nativeHasNext: false,
  nativeHasPrevious: false,
  jsHasNext: true,
  jsHasPrevious: true,
};

test("YouTube gets back / forward 10 s on the lock screen and keeps next / previous track enabled (wheel, headphones)", () => {
  const e = remoteCommandEnables(jsYoutube);
  assert.equal(e.play, true);
  assert.equal(e.pause, true);
  assert.equal(e.next, true);
  assert.equal(e.previous, true);
  assert.equal(e.seekPosition, true, "scrubber stays");
  assert.equal(e.skip, true, "Deep: back 10 s / forward 10 s for YouTube");
  assert.equal(e.shuffle, false);
  assert.equal(e.repeat, false);
});

test("JS next/previous follow the player's queue flags", () => {
  const none = remoteCommandEnables({ ...jsYoutube, jsHasNext: false, jsHasPrevious: false });
  assert.equal(none.next, false);
  assert.equal(none.previous, false);
  assert.equal(none.skip, true, "seeking inside the song does not need a queue");
});

test("phone live radio keeps next/previous stations and has no skip", () => {
  const e = remoteCommandEnables({ ...jsYoutube, jsLive: true });
  assert.equal(e.next, true);
  assert.equal(e.previous, true);
  assert.equal(e.seekPosition, false);
  assert.equal(e.skip, false);
});

test("native live radio keeps next/previous stations and has no skip", () => {
  const e = remoteCommandEnables({
    nativeHasItem: true,
    jsActive: true, // ignored while native owns the commands
    nativeLive: true,
    jsLive: false,
    nativeHasNext: true,
    nativeHasPrevious: true,
    jsHasNext: true,
    jsHasPrevious: true,
  });
  assert.equal(e.next, true);
  assert.equal(e.previous, true);
  assert.equal(e.skip, false);
  assert.equal(e.seekPosition, false);
  assert.equal(e.shuffle, false);
});

test("native seekable video may skip; JS player does not own the commands then", () => {
  const e = remoteCommandEnables({
    nativeHasItem: true,
    jsActive: false,
    nativeLive: false,
    jsLive: false,
    nativeHasNext: true,
    nativeHasPrevious: false,
    jsHasNext: true,
    jsHasPrevious: true,
  });
  assert.equal(e.next, true);
  assert.equal(e.previous, false);
  assert.equal(e.skip, true);
  assert.equal(e.seekPosition, true);
});

test("nothing enabled when no player is active", () => {
  const e = remoteCommandEnables({
    nativeHasItem: false,
    jsActive: false,
    nativeLive: false,
    jsLive: false,
    nativeHasNext: true,
    nativeHasPrevious: true,
    jsHasNext: true,
    jsHasPrevious: true,
  });
  assert.equal(e.play, false);
  assert.equal(e.next, false);
  assert.equal(e.skip, false);
});

test("native ZuviaRemote applies the same skip / next policy on the main thread", () => {
  const swift = readFileSync(new URL("../modules/zuvia-media/ios/ZuviaMediaSupport.swift", import.meta.url), "utf8");
  const apply = swift.slice(swift.indexOf("static func refresh"), swift.indexOf("enum ZuviaArtwork"));
  assert.match(apply, /c\.skipForwardCommand\.isEnabled = seek\n/);
  assert.match(apply, /c\.skipBackwardCommand\.isEnabled = seek\n/);
  assert.match(apply, /c\.nextTrackCommand\.isEnabled = active && hasNext/);
  assert.match(apply, /c\.previousTrackCommand\.isEnabled = active && hasPrevious/);
  assert.match(swift, /if Thread\.isMainThread \{ apply\(\) \} else \{ DispatchQueue\.main\.async\(execute: apply\) \}/);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("YouTube browser and embed wire lock-screen next/previous into the page queue", () => {
  const browser = readFileSync(new URL("../src/youtube-browser-playback.ts", import.meta.url), "utf8");
  assert.match(browser, /setJSRemoteQueue\(true, true\)/);
  // next / previous switch seamlessly through the host (pre-load, hand over); the in-page player is only the fallback
  // (the lock-screen clock is stopped first: the song that was playing ends at the press)
  assert.match(browser, /e\.command === "next" \|\| e\.command === "previous"\) \{\s*stopLockScreenClock\(gate\.current, meta\);/);
  assert.match(browser, /if \(e\.command === "next"\) \{ if \(t\?\.onNext\) t\.onNext\(\); else inject\(youtubeCommand\("next"\)\); \}/);
  assert.match(browser, /else if \(t\?\.onPrevious\) t\.onPrevious\(\); else inject\(youtubeCommand\("prev"\)\);/);
  // only the media chosen last answers the lock screen / wheel / CarPlay
  assert.match(browser, /if \(!youtubeOwnsRemote\(getMediaOwner\(\)\)\) return;/);
  const embed = readFileSync(new URL("../src/components/youtube-embed.tsx", import.meta.url), "utf8");
  assert.match(embed, /setJSRemoteQueue\(true, true\)/);
  assert.match(embed, /onJSRemoteCommand/);
  assert.match(embed, /nextVideo/);
  assert.match(embed, /previousVideo/);
  const radio = readFileSync(new URL("../src/live-radio-player.ts", import.meta.url), "utf8");
  assert.match(radio, /e\.command === "next"\) skipLiveRadio\(1\)/);
  assert.match(radio, /e\.command === "previous"\) skipLiveRadio\(-1\)/);
});
