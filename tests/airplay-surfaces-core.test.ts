// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { airplayAdvice, STREAMING_AIRPLAY_SAMPLES, MATERIAL_CAST_PATH, AIRPLAY_HIT_SIZE } from "../src/airplay-surfaces-core.ts";
import { carKind } from "../src/browser-shortcuts-core.ts";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("AirPlay advice is honest: YouTube is unverified, DRM services are blocked, direct files can send video", () => {
  assert.equal(airplayAdvice("youtube").outcome, "youtube-unverified");
  assert.equal(airplayAdvice("drm").outcome, "drm-blocked");
  assert.equal(airplayAdvice("direct").outcome, "direct-video");
  assert.equal(airplayAdvice("page").outcome, "page-uncertain");
  const netflix = airplayAdvice("drm");
  assert.match(netflix.short, /own app/i);
  assert.match(netflix.detail, /cannot unlock|does not bypass DRM|do not bypass DRM/i);
  assert.equal(airplayAdvice("youtube").short, "");
});

test("every named streaming sample has a documented AirPlay outcome that matches carKind", () => {
  for (const sample of STREAMING_AIRPLAY_SAMPLES) {
    assert.equal(carKind(sample.url), sample.kind, sample.name);
    assert.equal(airplayAdvice(sample.kind).outcome, sample.outcome, sample.name);
  }
  const names = STREAMING_AIRPLAY_SAMPLES.map((s) => s.name);
  for (const required of ["YouTube", "Netflix", "Kayo", "Disney+", "Prime Video"]) {
    assert.ok(names.includes(required), required);
  }
});

test("YouTube AirPlay sits at the top-right of the playing video, never on the docked bar; browse still does not play", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const btn = read("../src/components/airplay-route-button.tsx");
  assert.match(btn, /VideoAirPlayButton/);
  assert.match(btn, /prioritizeVideoDevices/);
  assert.doesNotMatch(btn, /<Pressable/, "the system picker must be tapped directly");
  assert.match(btn, /react-native-svg/);
  assert.match(btn, /MATERIAL_CAST_PATH/);
  assert.match(btn, /AIRPLAY_HIT_SIZE/);
  assert.match(btn, /Math\.max\(AIRPLAY_HIT_SIZE, size\)/);
  assert.match(btn, /tint="transparent"/);
  assert.match(btn, /activeTint="transparent"/);
  assert.match(btn, /absoluteFill/);
  assert.match(btn, /pointerEvents="none"/);
  assert.doesNotMatch(btn, /\.png|\.jpg|\.jpeg|Image source/, "icon must be a vector, not a raster");
  assert.doesNotMatch(host, /yt-mini-airplay/);
  assert.match(host, /testID="yt-watch-airplay"/);
  assert.match(host, /watchAirPlay/);
  assert.match(host, /top: WATCH_PLAYER_TOP \+ 10/);
  const bar = host.slice(host.indexOf("const DockedBar"), host.indexOf("function BrowsePage"));
  assert.doesNotMatch(bar, /AirPlayRouteButton/);
  const browse = host.slice(host.indexOf("function BrowsePage"), host.indexOf("function WatchPage"));
  const watch = host.slice(host.indexOf("function WatchPage"));
  assert.match(watch, /allowsAirPlayForMediaPlayback/);
  assert.match(watch, /mediaPlaybackRequiresUserAction=\{false\}/);
  assert.doesNotMatch(browse, /allowsAirPlayForMediaPlayback/, "the browse page never plays");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("the in-app browser shows AirPlay on every streaming page, with an honest DRM note, and never wraps the picker in a Pressable", () => {
  const browser = read("../app/browser.tsx");
  assert.match(browser, /allowsAirPlayForMediaPlayback/);
  assert.match(browser, /mediaPlaybackRequiresUserAction=\{false\}/);
  assert.match(browser, /testID="browser-airplay"/);
  assert.match(browser, /testID="browser-immersive-airplay"/);
  assert.match(browser, /testID="browser-full-airplay"/);
  assert.match(browser, /styles\.videoAirPlay/);
  assert.match(browser, /top: \(statusStrip \|\| insets\.top\) \+ spacing\.sm, right: spacing\.lg \+ insets\.right/);
  assert.match(browser, /styles\.exitFull, \{ top: insets\.top \+ spacing\.sm, right: spacing\.lg \+ 48 \}/);
  assert.match(browser, /testID="browser-drm-airplay-note"/);
  assert.match(browser, /airplayAdvice/);
  assert.match(browser, /AirPlayRouteButton/);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("Screen Mirror, the library player and Drive already (or now) expose an AirPlay control", () => {
  const mirror = read("../app/mirror.tsx");
  const player = read("../app/player.tsx");
  const drive = read("../app/drive.tsx");
  assert.match(mirror, /testID="mirror-airplay"/);
  assert.match(mirror, /AirPlayRouteButton|VideoAirPlayButton/);
  assert.match(player, /VideoAirPlayButton/);
  assert.match(player, /allowsExternalPlayback = allowExternalVideo/);
  assert.match(drive, /VideoAirPlayButton/);
  assert.match(drive, /allowsExternalPlayback = true/);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("Live Radio is unchanged: no AirPlay button and no new imports in radio files", () => {
  const radio = read("../app/live-radio.tsx");
  const bar = read("../src/components/youtube-persistent-host.tsx");
  const player = read("../src/live-radio-player.ts");
  const web = read("../src/components/live-radio-web-audio-host.tsx");
  for (const [name, src] of [
    ["live-radio.tsx", radio],
    ["youtube-persistent-host.tsx", bar],
    ["live-radio-player.ts", player],
  ]) {
    assert.doesNotMatch(src, /AirPlayRouteButton|VideoAirPlayButton|airplay-route-button|airplay-surfaces-core/, name);
  }
  // The hidden radio fallback WebView may already allow AirPlay for the audio session; it must not grow a visible button.
  assert.doesNotMatch(web, /AirPlayRouteButton|VideoAirPlayButton/);
});

test("the shared AirPlay button draws the Material outlined Cast path as a vector over a 44 pt picker", () => {
  assert.match(MATERIAL_CAST_PATH, /M21 3H3c-1\.1 0-2 \.9-2 2v3h2V5h18v14h-7v2h7/);
  assert.match(MATERIAL_CAST_PATH, /M1 18v3h3c0-1\.66-1\.34-3-3-3/);
  assert.match(MATERIAL_CAST_PATH, /c4\.97 0 9 4\.03 9 9h2c0-6\.08/);
  assert.equal(AIRPLAY_HIT_SIZE, 44);
  const btn = read("../src/components/airplay-route-button.tsx");
  assert.match(btn, /from "react-native-svg"/);
  assert.match(btn, /<Svg /);
  assert.match(btn, /<Path d=\{MATERIAL_CAST_PATH\}/);
  assert.match(btn, /viewBox="0 0 24 24"/);
});
