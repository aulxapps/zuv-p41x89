// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { pickAutoplayNext } from "../src/youtube-autoplay-core.ts";
import {
  EMPTY_YOUTUBE_PLAYER_STATE,
  applyYoutubeEnded,
  closeYoutubePlayerState,
  handoffFromYoutubePage,
  playYoutubeTrackState,
  playerStateAfterRouteChange,
  setYoutubeDockedState,
  youtubeVideoIdFromUrl,
} from "../src/youtube-player-core.ts";

const A = { id: "aaa111", title: "Song A", channel: "Ch A", thumbnail: "https://i.ytimg.com/vi/aaa111/hqdefault.jpg" };
const B = { id: "bbb222", title: "Song B", channel: "Ch B", thumbnail: "https://i.ytimg.com/vi/bbb222/hqdefault.jpg" };

test("youtubeVideoIdFromUrl reads watch, shorts, embed and youtu.be links", () => {
  assert.equal(youtubeVideoIdFromUrl("https://m.youtube.com/watch?v=dQw4w9wgkc8"), "dQw4w9wgkc8");
  assert.equal(youtubeVideoIdFromUrl("https://youtu.be/dQw4w9wgkc8"), "dQw4w9wgkc8");
  assert.equal(youtubeVideoIdFromUrl("https://www.youtube.com/shorts/dQw4w9wgkc8"), "dQw4w9wgkc8");
  assert.equal(youtubeVideoIdFromUrl("https://www.youtube.com/embed/dQw4w9wgkc8"), "dQw4w9wgkc8");
  assert.equal(youtubeVideoIdFromUrl("https://m.youtube.com/results?search_query=hello"), null);
});

test("the persistent player session is not cleared when the route changes to search", () => {
  let state = playYoutubeTrackState(EMPTY_YOUTUBE_PLAYER_STATE, A);
  assert.equal(state.current.id, A.id);
  assert.equal(state.playing, true);
  state = playerStateAfterRouteChange(state, "/youtube");
  assert.equal(state.current.id, A.id, "search route must not unmount or replace the playing track");
  assert.equal(state.playing, true);
  state = playerStateAfterRouteChange(state, "/");
  assert.equal(state.current.id, A.id);
  state = setYoutubeDockedState(state, true);
  state = playerStateAfterRouteChange(state, "/settings");
  assert.equal(state.current.id, A.id);
  assert.equal(state.docked, true);
  state = closeYoutubePlayerState(state);
  assert.equal(state.current, null);
});

test("ended event starts the next related (or queue) track", () => {
  let state = playYoutubeTrackState(EMPTY_YOUTUBE_PLAYER_STATE, A);
  state = { ...state, related: [B] };
  const { state: nextState, next } = applyYoutubeEnded(state, A.id, (endedId, related) =>
    pickAutoplayNext(endedId, { related }),
  );
  assert.equal(next?.id, B.id);
  assert.equal(nextState.current.id, B.id);
  assert.equal(nextState.playing, true);
  const again = applyYoutubeEnded(nextState, A.id, (endedId, related) => pickAutoplayNext(endedId, { related }));
  assert.equal(again.next, null, "a stale ended id for a previous track must not skip the new one");
  const last = applyYoutubeEnded(nextState, B.id, (endedId, related) => pickAutoplayNext(endedId, { related: [] }));
  assert.equal(last.next, null);
  assert.equal(last.state.current.id, B.id);
  assert.equal(last.state.playing, false);
});

test("m.youtube.com watch handoff starts the persistent player and asks to pause the page", () => {
  const first = handoffFromYoutubePage(EMPTY_YOUTUBE_PLAYER_STATE, {
    url: "https://m.youtube.com/watch?v=aaa111",
    title: "Song A",
    artist: "Ch A",
    playing: true,
  });
  assert.equal(first.started, true);
  assert.equal(first.shouldPausePage, true);
  assert.equal(first.state.current.id, "aaa111");
  const same = handoffFromYoutubePage(first.state, { videoId: "aaa111", url: "https://m.youtube.com/watch?v=aaa111" });
  assert.equal(same.started, false);
  assert.equal(same.shouldPausePage, true);
  const search = handoffFromYoutubePage(first.state, { url: "https://m.youtube.com/results?search_query=hello" });
  assert.equal(search.started, false);
  assert.equal(search.shouldPausePage, false);
  assert.equal(search.state.current.id, "aaa111");
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("component tree: the YouTube page and the radio host live above navigation; the route only shows / hides the page", () => {
  const layout = readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
  const host = readFileSync(new URL("../src/components/youtube-persistent-host.tsx", import.meta.url), "utf8");
  const site = readFileSync(new URL("../src/components/youtube-site-host.tsx", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../app/youtube.tsx", import.meta.url), "utf8");
  const browser = readFileSync(new URL("../app/browser.tsx", import.meta.url), "utf8");

  const afterChildren = layout.split("{children}").slice(1).join("{children}");
  assert.match(afterChildren, /<YoutubePersistentHost/, "radio host must be a sibling after {children} (the stack), not inside a screen");
  assert.match(afterChildren, /<YoutubeSiteHost/, "YouTube page must be a sibling after {children}");
  assert.match(host, /testID="yt-persistent-host"/);
  assert.doesNotMatch(screen, /YoutubeEmbed|YoutubeMiniStage|TextInput/);
  assert.match(screen, /openYoutubeSite/);
  assert.match(screen, /hideYoutubeSite/);
  assert.match(browser, /YoutubeSiteRoute/);
  assert.match(site, /testID="yt-site-host"/);
  // Hiding the page only slides / fades it out (UI thread): the WebView is never unmounted once it exists.
  assert.match(site, /return \{ opacity: Math\.min\(1, s \* 1\.6\), transform: \[\{ translateY: \(1 - s\) \* 12 \}, \{ scale: 0\.97 \+ 0\.03 \* s \}\] \};/);
  assert.match(site, /if \(!site\.mounted\) return null/);
  assert.doesNotMatch(site, /mounted: false/);
});

test("page-meta parser keeps videoId so the browser can hand off", () => {
  const page = readFileSync(new URL("../src/youtube-page-core.ts", import.meta.url), "utf8");
  assert.match(page, /videoId: typeof msg\.videoId/);
});

test("no-op player state reports return the same object so subscribers are not re-rendered", async () => {
  const core = await import("../src/youtube-player-core.ts");
  const s = core.playYoutubeTrackState({ ...core.EMPTY_YOUTUBE_PLAYER_STATE }, { id: "abcdefghijk", title: "t", channel: "c" });
  assert.equal(core.setYoutubePlayingState(s, true), s);
  assert.notEqual(core.setYoutubePlayingState(s, false), s);
  assert.equal(core.setYoutubeDockedState(s, false), s);
  assert.notEqual(core.setYoutubeDockedState(s, true), s);
});
