// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";

import {
  SMART_PICKS_EMPTY_PROMPT,
  buildSmartPicks,
  emptyYoutubeInterests,
  hasYoutubeInterests,
  isQuickFive,
  normalizeExtractedVideos,
  parseDurationText,
  parseExtractMessage,
  parseYoutubeInterests,
  rememberYoutubeActivity,
  shortSongQuery,
  topInterestQueries,
  youtubeSearchQueryFromUrl,
  youtubeSearchUrl,
  youtubeWatchFromUrl,
} from "../src/youtube-interests-core.ts";
import { YOUTUBE_SEARCH_EXTRACT_SCRIPT } from "../src/youtube-interest-extract.ts";

test("reads search queries and watch ids only from YouTube https URLs", () => {
  assert.equal(youtubeSearchQueryFromUrl("https://m.youtube.com/results?search_query=punjabi+songs"), "punjabi songs");
  assert.equal(youtubeSearchQueryFromUrl("https://www.youtube.com/results?q=bollywood%20hits"), "bollywood hits");
  assert.equal(youtubeSearchQueryFromUrl("https://m.youtube.com/"), null);
  assert.equal(youtubeSearchQueryFromUrl("https://m.youtube.com/feed/trending"), null);
  assert.equal(youtubeSearchQueryFromUrl("http://m.youtube.com/results?search_query=nope"), null);
  assert.equal(youtubeWatchFromUrl("https://m.youtube.com/watch?v=abcdefghijk", "My Video - YouTube").id, "abcdefghijk");
  assert.equal(youtubeWatchFromUrl("https://m.youtube.com/watch?v=abcdefghijk", "My Video - YouTube").title, "My Video");
  assert.equal(youtubeWatchFromUrl("https://m.youtube.com/shorts/ShortsId1234").short, true);
  assert.equal(youtubeWatchFromUrl("https://example.com/watch?v=abcdefghijk"), null);
});

test("remembers searches and watches, newest first, and never invents interests", () => {
  let s = emptyYoutubeInterests();
  assert.equal(hasYoutubeInterests(s), false);
  s = rememberYoutubeActivity(s, "https://m.youtube.com/results?search_query=punjabi+songs", "", {}, 100);
  s = rememberYoutubeActivity(s, "https://m.youtube.com/watch?v=abcdefghijk", "Amrinder Gill – Song", {}, 200);
  s = rememberYoutubeActivity(s, "https://m.youtube.com/results?search_query=Punjabi+Songs", "", {}, 300);
  assert.equal(hasYoutubeInterests(s), true);
  assert.equal(s.searches[0].query, "punjabi songs");
  assert.equal(s.searches[0].count, 2);
  assert.equal(s.watches[0].id, "abcdefghijk");
  assert.deepEqual(topInterestQueries(s), ["punjabi songs", "song amrinder gill"]);
  // Home / trending are not interests.
  const same = rememberYoutubeActivity(s, "https://m.youtube.com/feed/trending", "Trending");
  assert.deepEqual(topInterestQueries(same), topInterestQueries(s));
  assert.equal(topInterestQueries(emptyYoutubeInterests()).length, 0);
  assert.equal(SMART_PICKS_EMPTY_PROMPT, "Search on YouTube to get Smart Picks");
});

test("quick 5 min is only videos at most five minutes (or marked shorts)", () => {
  assert.equal(parseDurationText("4:59"), 299);
  assert.equal(parseDurationText("5:00"), 300);
  assert.equal(parseDurationText("5:01"), 301);
  assert.equal(parseDurationText("1:02:03"), 3723);
  assert.equal(isQuickFive({ duration: 300 }), true);
  assert.equal(isQuickFive({ duration: 301 }), false);
  assert.equal(isQuickFive({ short: true }), true);
  assert.equal(isQuickFive({}), false);
});

test("Smart Picks rows are only watched videos and results for the user's own queries", () => {
  let s = emptyYoutubeInterests();
  s = rememberYoutubeActivity(s, "https://m.youtube.com/results?search_query=diljit", "", {}, 1);
  s = rememberYoutubeActivity(s, "https://m.youtube.com/watch?v=watched12345", "Diljit concert", { duration: 240 }, 2);
  const related = {
    diljit: normalizeExtractedVideos([
      { id: "related123456", title: "Diljit new song", durationText: "3:20", thumbnail: "https://i.ytimg.com/vi/related123456/hqdefault.jpg" },
      { id: "toolong123456", title: "Full concert", durationText: "1:12:00" },
      { id: "watched12345", title: "duplicate of watched" },
    ], "diljit"),
  };
  const { picks, quick, queries } = buildSmartPicks(s, related);
  assert.deepEqual(queries, ["diljit", "diljit concert"]);
  assert.equal(picks[0].id, "watched12345");
  assert.equal(picks[0].watched, true);
  assert.ok(picks.some((p) => p.id === "related123456" && p.query === "diljit"));
  assert.ok(picks.some((p) => p.id === "toolong123456"));
  assert.deepEqual(quick.map((p) => p.id), ["related123456", "watched12345"]);
  assert.ok(!quick.some((p) => p.id === "toolong123456"));
  // Results for a query the user never searched must not appear.
  const extra = buildSmartPicks(s, { ...related, trending: [{ id: "trend1234567", title: "Trending", url: "https://m.youtube.com/watch?v=trend1234567", source: "youtube" }] });
  assert.ok(!extra.picks.some((p) => p.id === "trend1234567"));
  assert.equal(buildSmartPicks(emptyYoutubeInterests(), related).picks.length, 0);
});

test("extract script is valid JS and parseExtractMessage keeps https YouTube videos", () => {
  assert.doesNotThrow(() => new Function(YOUTUBE_SEARCH_EXTRACT_SCRIPT));
  const msg = parseExtractMessage(JSON.stringify({
    type: "yt-search-results",
    query: "punjabi songs",
    url: "https://m.youtube.com/results?search_query=punjabi+songs",
    videos: [{ id: "abcdefghijk", title: "Clip", durationText: "2:05", thumbnail: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg" }],
  }));
  assert.equal(msg.videos[0].id, "abcdefghijk");
  assert.equal(msg.videos[0].duration, 125);
  assert.equal(msg.query, "punjabi songs");
  assert.equal(youtubeSearchUrl("punjabi songs"), "https://m.youtube.com/results?search_query=punjabi%20songs");
  assert.equal(parseYoutubeInterests({ searches: [{ query: "  " }], watches: [{ id: "x" }] }).searches.length, 0);
});

test("a played song is looked up (and so lands in YouTube's search history) as a short 'song artist' line, never its full title", () => {
  const cases = [
    ["SNAKE (Official Music Video) Cheema Y | Gur Sidhu | New Punjabi Song 2024", "Cheema Y", "snake cheema y"],
    ["Luis Fonsi - Despacito ft. Daddy Yankee", "LuisFonsiVEVO", "despacito luis fonsi"],
    ["Ed Sheeran - Shape of You (Official Music Video)", "Ed Sheeran", "shape of you ed sheeran"],
    ["Blinding Lights", "The Weeknd - Topic", "blinding lights the weeknd"],
    ["Imagine Dragons - Believer [4K]", "ImagineDragonsVEVO", "believer imagine dragons"],
    ["Dil Nu (Official Video) | AP Dhillon | Shinda Kahlon", "AP Dhillon", "dil nu ap dhillon"],
    ["Taylor Swift - Anti-Hero (Official Music Video)", "TaylorSwiftVEVO", "anti-hero taylor swift"],
    ["(12) PSY - GANGNAM STYLE(강남스타일) M/V - YouTube", "officialpsy", "gangnam style psy"],
    ["Daft Punk – Get Lucky (Official Audio) ft. Pharrell Williams", "Daft Punk", "get lucky daft punk"],
    ["Bohemian Rhapsody", "Queen Official", "bohemian rhapsody queen"],
  ];
  for (const [title, channel, want] of cases) assert.equal(shortSongQuery(title, channel), want, title);
  for (const [title, channel] of cases) assert.ok(shortSongQuery(title, channel).length <= 40);
  assert.ok(shortSongQuery("A Very Long Song Name That Goes On And On Forever And Ever More Words", "").length <= 40);
  let s = emptyYoutubeInterests();
  s = rememberYoutubeActivity(s, "https://m.youtube.com/watch?v=abcdefghijk", "SNAKE (Official Music Video) Cheema Y | Gur Sidhu | New Punjabi Song 2024", { channel: "Cheema Y" }, 1);
  assert.deepEqual(topInterestQueries(s), ["snake cheema y"]);
});
