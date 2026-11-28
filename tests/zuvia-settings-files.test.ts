import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, normalizeSettings, homeUrl, LANGUAGE_LABEL } from "../src/zuvia/settings-core.ts";
import { SLEEP_OPTIONS_MIN, sleepDeadline, remainingMs, isExpired, formatRemaining, optionLabel, PAUSE_ALL_MEDIA_SCRIPT } from "../src/zuvia/sleep-timer-core.ts";
import { isBlockedByFilter, blockedPageHtml, filterLabel } from "../src/zuvia/content-filter-core.ts";
import { fileKind, formatBytes, uniqueFileName, fileNameFromUrl, isDownloadAllowed, sortFiles, photoFileName } from "../src/zuvia/files-core.ts";
import { LINKS, PLACEHOLDER_BUNDLE_ID } from "../src/zuvia/config.ts";

test("settings: defaults match the mock (history on, lock off, dark theme on, sleep timer off)", () => {
  assert.equal(DEFAULT_SETTINGS.keepHistory, true);
  assert.equal(DEFAULT_SETTINGS.privacyLock, false);
  assert.equal(DEFAULT_SETTINGS.darkTheme, true);
  assert.equal(DEFAULT_SETTINGS.contentFilter, "off");
  assert.equal(DEFAULT_SETTINGS.sleepTimerMin, 0);
  assert.equal(DEFAULT_SETTINGS.homePage, "start");
  assert.equal(LANGUAGE_LABEL.system, "System");
});

test("settings: bad stored data falls back safely; custom home needs a real URL", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings("x"), DEFAULT_SETTINGS);
  const s = normalizeSettings({ homePage: "custom", customHomeUrl: "javascript:1", language: "xx", contentFilter: "all", sleepTimerMin: 99999, darkTheme: false });
  assert.equal(s.homePage, "start");
  assert.equal(s.language, "system");
  assert.equal(s.contentFilter, "off");
  assert.equal(s.sleepTimerMin, 0);
  assert.equal(s.darkTheme, true, "v1 is dark only");
  const t = normalizeSettings({ homePage: "custom", customHomeUrl: " https://example.com ", privacyLock: true, keepHistory: false, sleepTimerMin: 30 });
  assert.equal(t.homePage, "custom");
  assert.equal(homeUrl(t), "https://example.com");
  assert.equal(t.privacyLock, true);
  assert.equal(t.keepHistory, false);
  assert.equal(homeUrl(DEFAULT_SETTINGS), null, "start page = no URL");
  assert.equal(homeUrl({ ...DEFAULT_SETTINGS, homePage: "google" }), "https://www.google.com");
});

test("sleep timer: deadlines, countdown, labels, and the script that pauses pages", () => {
  assert.deepEqual([...SLEEP_OPTIONS_MIN], [0, 15, 30, 45, 60, 90]);
  assert.equal(sleepDeadline(1000, 0), null);
  assert.equal(sleepDeadline(1000, -5), null);
  assert.equal(sleepDeadline(1000, 15), 1000 + 15 * 60_000);
  assert.equal(remainingMs(null, 5), 0);
  assert.equal(remainingMs(10_000, 4_000), 6_000);
  assert.equal(remainingMs(10_000, 20_000), 0);
  assert.equal(isExpired(10_000, 10_000), true);
  assert.equal(isExpired(10_000, 9_999), false);
  assert.equal(isExpired(null, 9_999), false);
  assert.equal(formatRemaining(61_000), "1:01");
  assert.equal(formatRemaining(3_725_000), "1:02:05");
  assert.equal(formatRemaining(0), "0:00");
  assert.deepEqual([0, 15, 60, 90, 120].map(optionLabel), ["Off", "15 minutes", "1 hour", "1 h 30 min", "2 hours"]);
  new Function(PAUSE_ALL_MEDIA_SCRIPT);
  assert.match(PAUSE_ALL_MEDIA_SCRIPT, /pause\(\)/);
});

test("content filter: off allows everything; adult blocks matching hosts only", () => {
  assert.equal(isBlockedByFilter("https://pornhub.com/x", "off"), false);
  assert.equal(isBlockedByFilter("https://www.pornhub.com/x", "adult"), true);
  assert.equal(isBlockedByFilter("https://example.com/porn", "adult"), false, "only the host is checked");
  assert.equal(isBlockedByFilter("https://en.wikipedia.org/wiki/Essex", "adult"), false);
  assert.equal(isBlockedByFilter("not a url", "adult"), false);
  assert.equal(filterLabel("off"), "Off");
  assert.match(blockedPageHtml('<b>evil"</b>.com'), /Blocked by Content Filters/);
  assert.doesNotMatch(blockedPageHtml('<b>evil"</b>.com'), /<b>evil/);
});

test("files: kinds, sizes, unique names, sorting", () => {
  assert.equal(fileKind("a.MP4"), "video");
  assert.equal(fileKind("a.bin", "audio/mpeg"), "audio");
  assert.equal(fileKind("a.heic"), "image");
  assert.equal(fileKind("a.pdf"), "document");
  assert.equal(fileKind("noext"), "other");
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(-1), "—");
  assert.equal(uniqueFileName("clip.mp4", []), "clip.mp4");
  assert.equal(uniqueFileName("clip.mp4", ["Clip.MP4"]), "clip 2.mp4");
  assert.equal(uniqueFileName("clip.mp4", ["clip.mp4", "clip 2.mp4"]), "clip 3.mp4");
  assert.equal(uniqueFileName("../a/b:c.txt", []), "_a_b_c.txt");
  assert.equal(uniqueFileName("", []), "file");
  assert.equal(fileNameFromUrl("https://x.com/a/b%20c.pdf?x=1"), "b c.pdf");
  assert.equal(fileNameFromUrl("https://x.com/"), "download");
  const rows = [{ name: "b", size: 1, modified: 5 }, { name: "a10", size: 9, modified: 1 }, { name: "a2", size: 3, modified: 9 }];
  assert.deepEqual(sortFiles(rows, "name").map((r) => r.name), ["a2", "a10", "b"]);
  assert.deepEqual(sortFiles(rows, "size").map((r) => r.name), ["a10", "a2", "b"]);
  assert.deepEqual(sortFiles(rows, "date").map((r) => r.name), ["a2", "b", "a10"]);
});

test("files: downloads from YouTube and the DRM services are refused (5.2.3)", () => {
  for (const u of ["https://www.youtube.com/x.mp4", "https://rr1---sn.googlevideo.com/videoplayback", "https://i.ytimg.com/a.jpg", "https://www.netflix.com/a", "https://x.nflxvideo.net/a", "https://www.primevideo.com/a", "https://watch.kayosports.com.au/a"]) {
    assert.equal(isDownloadAllowed(u), false, u);
  }
  assert.equal(isDownloadAllowed("https://example.com/report.pdf"), true);
  assert.equal(isDownloadAllowed("blob:https://example.com/1"), false);
  assert.equal(isDownloadAllowed("javascript:1"), false);
});

test("nothing is registered: placeholder bundle ID and no live links", () => {
  assert.equal(PLACEHOLDER_BUNDLE_ID, "com.zuvia.app");
  for (const v of Object.values(LINKS)) assert.equal(v, "");
});

test("files: photos and videos from the Photos library get a sensible, safe name", () => {
  const at = new Date(2026, 10, 28, 14, 3, 9);
  assert.equal(photoFileName({ fileName: "IMG_0042.HEIC" }, at), "IMG_0042.HEIC");
  assert.equal(photoFileName({ fileName: "  ", uri: "file:///tmp/a.png", type: "image" }, at), "Photo 2026-11-28 14.03.09.png");
  assert.equal(photoFileName({ uri: "file:///tmp/x", mimeType: "image/jpeg" }, at), "Photo 2026-11-28 14.03.09.jpg");
  assert.equal(photoFileName({ uri: "file:///tmp/x", type: "video" }, at), "Video 2026-11-28 14.03.09.mov");
  assert.equal(photoFileName({ uri: "file:///tmp/x?y=1.zzzzzz", mimeType: "video/mp4" }, at), "Video 2026-11-28 14.03.09.mp4");
  assert.equal(photoFileName({}, at), "Photo 2026-11-28 14.03.09.jpg");
});
