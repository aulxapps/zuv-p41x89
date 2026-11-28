// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";

import {
  YOUTUBE_HOME,
  applyYoutubePosition,
  isYoutubeLanding,
  isYoutubeUrl,
  parseYoutubeSession,
  resumeYoutubeUrl,
  serializeYoutubeSession,
  sessionAfterNav,
  sessionAfterTime,
  startingYoutubeUrl,
  isImmersiveBrowserChrome,
  youtubeBrowserParams,
  youtubeBrowserRoute,
  youtubeVideoId,
} from "../src/youtube-session-core.ts";

test("only https YouTube hosts count", () => {
  assert.equal(isYoutubeUrl("https://m.youtube.com"), true);
  assert.equal(isYoutubeUrl("https://www.youtube.com/watch?v=abc1234"), true);
  assert.equal(isYoutubeUrl("https://youtu.be/abc1234"), true);
  assert.equal(isYoutubeUrl("https://www.youtube-nocookie.com/embed/abc1234"), true);
  assert.equal(isYoutubeUrl("http://m.youtube.com"), false);
  assert.equal(isYoutubeUrl("https://www.google.com"), false);
  assert.equal(isYoutubeUrl("https://notyoutube.com"), false);
});

test("landing pages are YouTube home, not a video or search", () => {
  assert.equal(isYoutubeLanding("https://m.youtube.com"), true);
  assert.equal(isYoutubeLanding("https://m.youtube.com/"), true);
  assert.equal(isYoutubeLanding("https://www.youtube.com"), true);
  assert.equal(isYoutubeLanding("https://www.youtube.com/watch?v=abc1234"), false);
  assert.equal(isYoutubeLanding("https://m.youtube.com/results?q=punjabi+songs"), false);
  assert.equal(isYoutubeLanding("https://m.youtube.com/feed/subscriptions"), false);
});

test("opening the YouTube tile resumes the last page, including a search", () => {
  const session = { url: "https://m.youtube.com/results?q=punjabi+songs", position: 0, at: 1 };
  assert.equal(resumeYoutubeUrl(session, "https://m.youtube.com"), session.url);
  assert.equal(resumeYoutubeUrl(session, "https://www.youtube.com/"), session.url);
  assert.equal(resumeYoutubeUrl(null, "https://m.youtube.com"), YOUTUBE_HOME);
});

test("a specific watch or search URL is not replaced by the saved session", () => {
  const session = { url: "https://m.youtube.com/results?q=old", position: 40, at: 1 };
  const watch = "https://m.youtube.com/watch?v=abcdefghijk";
  assert.equal(resumeYoutubeUrl(session, watch), watch);
  assert.equal(resumeYoutubeUrl(session, "https://m.youtube.com/results?q=jazz"), "https://m.youtube.com/results?q=jazz");
});

test("resume point is applied only for the same video", () => {
  const watch = "https://m.youtube.com/watch?v=abcdefghijk";
  const session = { url: watch, position: 87, at: 1 };
  assert.equal(startingYoutubeUrl(session, "https://m.youtube.com"), "https://m.youtube.com/watch?v=abcdefghijk&t=87");
  assert.equal(startingYoutubeUrl(session, "https://m.youtube.com/watch?v=otherxyz"), "https://m.youtube.com/watch?v=otherxyz");
  assert.equal(applyYoutubePosition(watch, 0), watch);
  assert.equal(youtubeVideoId("https://youtu.be/abcdefghijk"), "abcdefghijk");
});

test("session JSON ignores junk and keeps position when the same video is opened", () => {
  assert.equal(parseYoutubeSession(""), null);
  assert.equal(parseYoutubeSession("nope"), null);
  assert.equal(parseYoutubeSession(JSON.stringify({ url: "https://example.com" })), null);
  const s = { url: "https://m.youtube.com/watch?v=abcdefghijk&t=20", position: 20, at: 5 };
  const round = parseYoutubeSession(serializeYoutubeSession(s));
  assert.deepEqual(round, s);
  const after = sessionAfterNav(s, "https://m.youtube.com/watch?v=abcdefghijk&t=20");
  assert.equal(after?.position, 20);
  assert.ok(!after?.url.includes("t="));
  const moved = sessionAfterNav(s, "https://m.youtube.com/watch?v=otherxyzabc");
  assert.equal(moved?.position, 0);
  const timed = sessionAfterTime(s, "https://m.youtube.com/watch?v=abcdefghijk", 125);
  assert.equal(timed?.position, 125);
  assert.equal(sessionAfterTime(s, "https://www.google.com", 10), s);
});

test("YouTube opens the persistent browser without chrome", () => {
  assert.equal(isImmersiveBrowserChrome("0"), true);
  assert.equal(isImmersiveBrowserChrome("off"), true);
  assert.equal(isImmersiveBrowserChrome(undefined), false);
  assert.equal(isImmersiveBrowserChrome("1"), false);
  const params = youtubeBrowserParams();
  assert.equal(params.url, YOUTUBE_HOME);
  assert.equal(params.name, "YouTube");
  assert.equal(params.chrome, "0");
  const route = youtubeBrowserRoute("https://m.youtube.com/watch?v=abcdefghijk");
  assert.equal(route.pathname, "/browser");
  assert.equal(route.params.chrome, "0");
  assert.equal(route.params.url, "https://m.youtube.com/watch?v=abcdefghijk");
});
