// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  IPHONE_SAFE_TOP,
  IMMERSIVE_BACK_GAP,
  IMMERSIVE_BACK_SIZE,
  IMMERSIVE_SWIPE_EDGE_WIDTH,
  YOUTUBE_CHROME_BG,
  YOUTUBE_PIVOT_BAR_HEIGHT,
  immersiveBackButtonPosition,
  immersiveStatusStripHeight,
} from "../src/youtube-immersive-layout.ts";

test("status strip uses the safe-area top inset only, on notch and Dynamic Island", () => {
  assert.equal(YOUTUBE_CHROME_BG, "#0f0f0f");
  assert.equal(immersiveStatusStripHeight(IPHONE_SAFE_TOP.notch), 47);
  assert.equal(immersiveStatusStripHeight(IPHONE_SAFE_TOP.dynamicIsland), 59);
  assert.equal(immersiveStatusStripHeight(IPHONE_SAFE_TOP.homeButton), 20);
  assert.equal(immersiveStatusStripHeight(0), 0);
  assert.equal(immersiveStatusStripHeight(-1), 0);
});

test("floating back button sits above the YouTube tab bar and clear of the header", () => {
  const notch = immersiveBackButtonPosition({ top: IPHONE_SAFE_TOP.notch, bottom: 34, left: 0, right: 0 });
  const island = immersiveBackButtonPosition({ top: IPHONE_SAFE_TOP.dynamicIsland, bottom: 34, left: 0, right: 0 });
  const se = immersiveBackButtonPosition({ top: IPHONE_SAFE_TOP.homeButton, bottom: 0, left: 0, right: 0 });

  for (const pos of [notch, island, se]) {
    assert.equal(pos.width, IMMERSIVE_BACK_SIZE);
    assert.equal(pos.height, IMMERSIVE_BACK_SIZE);
    assert.ok(pos.bottom >= YOUTUBE_PIVOT_BAR_HEIGHT + IMMERSIVE_BACK_GAP);
    assert.ok(pos.left >= 16);
    // Button lives at the bottom, never in the status bar or chip row.
    assert.ok(pos.bottom < 200);
  }
  assert.equal(notch.bottom, 34 + YOUTUBE_PIVOT_BAR_HEIGHT + IMMERSIVE_BACK_GAP);
  assert.equal(island.bottom, notch.bottom);
  assert.equal(se.bottom, YOUTUBE_PIVOT_BAR_HEIGHT + IMMERSIVE_BACK_GAP);
  assert.ok(IMMERSIVE_SWIPE_EDGE_WIDTH >= 16 && IMMERSIVE_SWIPE_EDGE_WIDTH <= 24);
});
