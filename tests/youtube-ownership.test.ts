// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Who owns the sound and the lock-screen buttons: the media chosen last.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("only the media chosen last answers the lock screen; previews / pre-loading / self-resumed pages never take the sound", () => {
  const ex = read("../src/media-exclusive.ts");
  assert.match(ex, /owner = starting;\n\s+for \(const fn of ownerListeners\)/, "the owner is set after the others were stopped");
  assert.match(ex, /onCarPlaybackStarted\(\(\) => claimMediaOwner\("radio"\)\)/, "a station the car started owns the buttons too");
  const radio = read("../src/live-radio-player.ts");
  assert.match(radio, /if \(owner !== null && owner !== "radio"\) return;\n\s+if \(e\.command === "play"\) play\(\);/);
  const pb = read("../src/youtube-browser-playback.ts");
  assert.match(pb, /if \(msg\.playing && !youtubeMayTakeOver\(\)\) return msg;/, "nothing reaches setJSNowPlaying (which stops the car's station) unless YouTube may take over");
  assert.match(pb, /const offOwner = onMediaOwnerChange\(\(owner\) => \{\n\s+if \(!youtubeOwnsRemote\(owner\)\) \{\n\s+inject\(MEDIA_SESSION_RELEASE_SCRIPT\);\n\s+return;\n\s+\}\n\s+inject\(MEDIA_SESSION_CLAIM_SCRIPT\);\n\s+setJSPlayerActive\(true\);/);
  const store = read("../src/youtube-player-store.ts");
  assert.match(store, /return owner === null \|\| owner === "youtube" \|\| chosen;/);
  assert.match(store, /onMediaOwnerChange\(\(\) => \{\n?\s*chosen = false;/);
  const site = read("../src/youtube-site-store.ts");
  assert.match(site, /chooseYoutube\(\);\n\s+const same/, "a tap / library / voice / next / previous is a choice");
  // keep-alive (lock) never un-mutes / starts a pre-loading, retiring or browse page
  const bg = read("../src/background-core.ts");
  assert.match(bg, /window\.__carveeStandby===true/, "the browse page is marked standby");
  assert.match(bg, /if\(window\.__carveeDragging\)return;/, "the finger dragging the video never lets the page pause");
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /if\(window\.__carveeStandby===true\)return;/);
});
