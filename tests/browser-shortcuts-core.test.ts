// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";

import { addShortcut, carKind, DEFAULT_SHORTCUTS, EMPTY_SHORTCUTS, hasShortcut, removeShortcut, shortcutList } from "../src/browser-shortcuts-core.ts";

test("default row has the 12 requested services in order", () => {
  assert.deepEqual(
    shortcutList(EMPTY_SHORTCUTS).map((s) => s.title),
    ["YouTube", "Netflix", "Prime Video", "Disney+", "Stan", "Binge", "Kayo", "9Now", "7plus", "10 Play", "ABC iview", "SBS On Demand"],
  );
  assert.ok(DEFAULT_SHORTCUTS.every((s) => s.url.startsWith("https://")));
});

test("remove a default, add it back; add and remove custom", () => {
  let s = removeShortcut(EMPTY_SHORTCUTS, "netflix");
  assert.equal(shortcutList(s).length, 11);
  s = addShortcut(s, "Netflix", "https://www.netflix.com/");
  assert.equal(shortcutList(s).length, 12);
  s = addShortcut(s, "My site", "https://example.com/videos", 42);
  assert.equal(shortcutList(s).at(-1)?.title, "My site");
  assert.equal(hasShortcut(s, "https://example.com/videos/"), true);
  s = addShortcut(s, "dup", "https://example.com/videos");
  assert.equal(shortcutList(s).length, 13, "no duplicates");
  s = removeShortcut(s, "c42");
  assert.equal(shortcutList(s).length, 12);
});

test("only http(s) pages can be added", () => {
  assert.deepEqual(addShortcut(EMPTY_SHORTCUTS, "x", "javascript:alert(1)"), EMPTY_SHORTCUTS);
});

test("car screen eligibility: direct media only; DRM and YouTube never", () => {
  assert.equal(carKind("https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4"), "direct");
  assert.equal(carKind("https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov"), "direct");
  assert.equal(carKind("https://example.com/live/index.m3u8?token=1"), "direct");
  assert.equal(carKind("http://example.com/a.mp4"), "page", "https only");
  assert.equal(carKind("https://www.youtube.com/watch?v=abc"), "youtube");
  assert.equal(carKind("https://youtu.be/abc"), "youtube");
  for (const u of ["https://www.netflix.com/watch/1", "https://www.primevideo.com/detail/x", "https://www.disneyplus.com/", "https://www.stan.com.au/", "https://binge.com.au/", "https://kayosports.com.au/", "https://www.9now.com.au/", "https://7plus.com.au/", "https://10play.com.au/", "https://iview.abc.net.au/", "https://www.sbs.com.au/ondemand"]) {
    assert.equal(carKind(u), "drm", u);
  }
  assert.equal(carKind("https://netflix.com.evil.example/a.mp4"), "direct", "look-alike host is not treated as Netflix");
  assert.equal(carKind("https://news.example.com/article"), "page");
});
