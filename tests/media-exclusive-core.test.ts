// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { radioUsesSharedNativePlayer, stopsForExclusiveStart } from "../src/media-exclusive-core.ts";

test("starting one source always stops the other two", () => {
  assert.deepEqual(stopsForExclusiveStart("radio"), { stopYoutube: true, stopRadio: false, stopLocal: true });
  assert.deepEqual(stopsForExclusiveStart("youtube"), { stopYoutube: false, stopRadio: true, stopLocal: true });
  assert.deepEqual(stopsForExclusiveStart("local"), { stopYoutube: true, stopRadio: true, stopLocal: false });
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("iOS Live Radio uses the same native player as CarPlay when the module is present", () => {
  assert.equal(radioUsesSharedNativePlayer(true), true);
  assert.equal(radioUsesSharedNativePlayer(false), false);
  const player = readFileSync(new URL("../src/live-radio-player.ts", import.meta.url), "utf8");
  const store = readFileSync(new URL("../src/youtube-player-store.ts", import.meta.url), "utf8");
  const exclusive = readFileSync(new URL("../src/media-exclusive.ts", import.meta.url), "utf8");
  const appPlayer = readFileSync(new URL("../app/player.tsx", import.meta.url), "utf8");
  const native = readFileSync(new URL("../modules/zuvia-media/ios/ZuviaMediaModule.swift", import.meta.url), "utf8");
  const swiftPlayer = readFileSync(new URL("../carplay/carvee-carplay/ios/CarVeePlayer.swift", import.meta.url), "utf8");
  const host = readFileSync(new URL("../src/components/youtube-persistent-host.tsx", import.meta.url), "utf8");
  assert.match(native, /Function\("playRadio"\)/);
  assert.match(native, /Function\("stopNativePlayback"\)/);
  assert.match(native, /Events\([^)]*onNativePlayback/);
  assert.match(player, /playNativeRadio/);
  assert.match(player, /radioUsesSharedNativePlayer/);
  assert.match(store, /exclusiveStart\("youtube"\)/);
  assert.match(exclusive, /stopNativePlayback/);
  assert.match(appPlayer, /exclusiveStart\("local"\)/);
  assert.match(host, /radio-mini-player/);
  assert.match(swiftPlayer, /func play\(_ item: CVItem, queue items: \[CVItem\]/);
});
