// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  MINI_BAR_HEIGHT,
  MINI_DOCK_GAP,
  browseContentInsets,
  chromeOpacity,
  expandedVideoSize,
  isDockedMiniPlayerVisible,
  miniPlayerScrollPadding,
  miniPlayerTravel,
  miniPlayerTransform,
  miniVideoSize,
  progressFromDrag,
  snapMiniProgress,
  videoGestureZoneHeight,
  VIDEO_CONTROLS_STRIP,
} from "../src/youtube-mini-player-core.ts";

test("expanded video is 16:9 of the screen width", () => {
  const s = expandedVideoSize(390);
  assert.equal(s.width, 390);
  assert.ok(Math.abs(s.height - 390 * 9 / 16) < 0.001);
});

test("drag progress and snap: fling or halfway decides minimize vs expand", () => {
  const travel = 400;
  assert.equal(progressFromDrag(0, travel, "expanded"), 0);
  assert.equal(progressFromDrag(400, travel, "expanded"), 1);
  assert.equal(progressFromDrag(-200, travel, "minimized"), 0.5);
  assert.equal(snapMiniProgress(0.2, 0), 0, "less than a third: springs back");
  assert.equal(snapMiniProgress(0.4, 0), 1, "past a third: minimizes");
  assert.equal(snapMiniProgress(0.6, 0), 1);
  assert.equal(snapMiniProgress(0.8, 0, "minimized"), 1, "small drag up from the mini-player springs back");
  assert.equal(snapMiniProgress(0.6, 0, "minimized"), 0, "a third of the way up expands");
  assert.equal(snapMiniProgress(0.2, 900), 1, "downward fling minimizes");
  assert.equal(snapMiniProgress(0.8, -900), 0, "upward fling expands");
});

test("minimized transform lands the video in the bottom-left mini slot", () => {
  const layout = { screenWidth: 390, screenHeight: 844, expandedTop: 0, bottomInset: 34 };
  const z = miniPlayerTransform(0, layout);
  assert.equal(z.scale, 1);
  assert.equal(z.translateX, 0);
  assert.equal(z.translateY, 0);
  const m = miniPlayerTransform(1, layout);
  const full = expandedVideoSize(390);
  const mini = miniVideoSize();
  assert.ok(Math.abs(m.scale - mini.width / full.width) < 0.0001);
  const originX = (full.width / 2) * (1 - m.scale);
  const originY = (full.height / 2) * (1 - m.scale);
  const miniTop = 844 - 34 - MINI_BAR_HEIGHT + (MINI_BAR_HEIGHT - mini.height) / 2;
  assert.ok(Math.abs(m.translateX + originX - 8) < 0.5);
  assert.ok(Math.abs(m.translateY + originY - miniTop) < 0.5);
  assert.ok(miniPlayerTravel(844, 0, 34) > 100);
});

test("browse area grows as the player docks; chrome crossfades", () => {
  const open = browseContentInsets(0, 300, 34);
  const docked = browseContentInsets(1, 300, 34);
  assert.equal(open.paddingTop, 300);
  assert.equal(open.paddingBottom, 0);
  assert.equal(docked.paddingTop, 0);
  assert.ok(docked.paddingBottom >= MINI_BAR_HEIGHT + 34);
  assert.equal(chromeOpacity(0).expanded, 1);
  assert.equal(chromeOpacity(0).mini, 0);
  assert.equal(chromeOpacity(1).expanded, 0);
  assert.ok(Math.abs(chromeOpacity(1).mini - 1) < 1e-9);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("the mini-player stage is radio-only; YouTube is its own page with no CarVee player or gesture layer over it", () => {
  const screen = readFileSync(new URL("../app/youtube.tsx", import.meta.url), "utf8");
  const host = readFileSync(new URL("../src/components/youtube-persistent-host.tsx", import.meta.url), "utf8");
  const stage = readFileSync(new URL("../src/components/youtube-mini-player.tsx", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(screen, /YoutubeEmbed|YoutubeMiniStage/);
  assert.doesNotMatch(host, /YoutubeEmbed|yt-minimize|yt-skip-prev|tapToggles/, "no CarVee embed player UI for YouTube");
  // Radio has no expanded player any more (Deep, 23 Nov): the host is a compact bar only, never the expandable stage.
  assert.doesNotMatch(host, /YoutubeMiniStage|radio-minimize|setLiveRadioDocked/);
  assert.match(host, /testID="radio-mini-player"/);
  assert.match(layout, /\{children\}\s*<YoutubePersistentHost/, "radio host must sit above the stack as a sibling of {children}");
  assert.match(stage, /usePanGesture/);
  assert.match(stage, /testID="yt-mini-player"/);
  assert.match(stage, /testID="yt-mini-play"/);
  assert.match(stage, /testID="yt-mini-close"/);
  assert.match(stage, /testID="yt-mini-expand"/);
  assert.match(stage, /testID="yt-mini-drag"/);
  assert.doesNotMatch(stage, /yt-mini-rail-left/, "thin edge rails replaced by a full-width gesture zone");
  assert.match(stage, /never remounted/);
});

test("docked mini-player adds bar height plus a gap, and nothing when hidden", () => {
  assert.equal(miniPlayerScrollPadding(false), 0);
  assert.equal(miniPlayerScrollPadding(true), MINI_BAR_HEIGHT + MINI_DOCK_GAP);
  assert.equal(MINI_DOCK_GAP, 8);
});

test("only Live Radio shows a docked CarVee bar; YouTube never does", () => {
  assert.equal(isDockedMiniPlayerVisible({ radioStation: false, radioDocked: true }), false);
  assert.equal(isDockedMiniPlayerVisible({ radioStation: true, radioDocked: true }), true);
  assert.equal(isDockedMiniPlayerVisible({ radioStation: true, radioDocked: false }), false);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("home, Live Radio, Local and Settings use the shared scroll-padding hook", () => {
  const hook = "useMiniPlayerScrollPadding";
  const screens = ["../app/index.tsx", "../app/live-radio.tsx", "../app/local.tsx", "../app/settings.tsx"];
  for (const rel of screens) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.match(src, new RegExp(hook), `${rel} must use the shared mini-player scroll padding hook`);
    assert.doesNotMatch(src, /MINI_BAR_HEIGHT/, `${rel} must not hardcode the mini-player bar height`);
  }
});


test("gesture zone covers the video except YouTube's controls strip; docked it covers the thumbnail", () => {
  assert.equal(videoGestureZoneHeight(220, false), 220 - VIDEO_CONTROLS_STRIP);
  assert.equal(videoGestureZoneHeight(220, true), 220);
  assert.equal(videoGestureZoneHeight(10, false), 0);
});

test("radio stage owns the drag: pan over a native zone, below the status bar, opaque backdrop; WebView-free", () => {
  const stage = readFileSync(new URL("../src/components/youtube-mini-player.tsx", import.meta.url), "utf8");
  assert.match(stage, /videoGestureZoneHeight/);
  assert.match(stage, /const top = insets\.top/);
  assert.match(stage, /testID="yt-player-backdrop"/);
  assert.match(stage, /onPress=\{\(\) => \(docked \? onDockedChange\(false\)/);
});
