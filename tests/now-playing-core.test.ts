// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { mapRadioNowPlaying, mapYoutubeNowPlaying, youtubeArtworkCandidates, youtubeArtworkUrl } from "../src/now-playing-core.ts";

test("YouTube Now Playing maps title, channel, hi-res artwork, elapsed and duration — not a live stream", () => {
  const info = mapYoutubeNowPlaying({
    title: "Night Drive",
    channel: "Lo-Fi Channel",
    id: "dQw4w9wgxcq",
    playing: true,
    elapsed: 12.5,
    duration: 240,
  });
  assert.equal(info.title, "Night Drive");
  assert.equal(info.artist, "Lo-Fi Channel");
  assert.equal(info.album, "CarVee");
  assert.equal(info.artworkUrl, "https://i.ytimg.com/vi/dQw4w9wgxcq/maxresdefault.jpg");
  assert.deepEqual(info.artworkFallbacks, youtubeArtworkCandidates("dQw4w9wgxcq"));
  assert.equal(info.playing, true);
  assert.equal(info.playbackRate, 1);
  assert.equal(info.elapsed, 12.5);
  assert.equal(info.duration, 240);
  assert.equal(info.isLiveStream, false);
  assert.equal(info.mediaType, "audio");
});

test("YouTube Now Playing uses fallbacks when paused and prefers a higher-res thumbnail than hqdefault", () => {
  const paused = mapYoutubeNowPlaying({
    title: "",
    channel: "",
    id: "abcdef1",
    thumbnail: "https://i.ytimg.com/vi/abcdef1/hqdefault.jpg",
    playing: false,
    elapsed: 3,
  });
  assert.equal(paused.title, "YouTube");
  assert.equal(paused.artist, "YouTube");
  assert.equal(paused.playbackRate, 0);
  assert.equal(paused.playing, false);
  assert.equal(paused.artworkUrl, youtubeArtworkUrl("abcdef1"));
  assert.ok(paused.artworkFallbacks.includes("https://i.ytimg.com/vi/abcdef1/hqdefault.jpg"));
});

test("Live Radio Now Playing is a live stream with station title, description and https artwork or no art", () => {
  const info = mapRadioNowPlaying({
    title: "ABC Jazz",
    subtitle: "Australia · Jazz",
    thumbnail: "https://example.com/logo.png",
    playing: true,
  });
  assert.equal(info.title, "ABC Jazz");
  assert.equal(info.artist, "Australia · Jazz");
  assert.equal(info.album, "CarVee Live Radio");
  assert.equal(info.artworkUrl, "https://example.com/logo.png");
  assert.equal(info.isLiveStream, true);
  assert.equal(info.elapsed, undefined);
  assert.equal(info.duration, undefined);
  assert.equal(info.playbackRate, 1);
  const bare = mapRadioNowPlaying({ title: "", subtitle: "", thumbnail: "http://insecure", playing: false });
  assert.equal(bare.title, "Live Radio");
  assert.equal(bare.artist, "Live Radio");
  assert.equal(bare.artworkUrl, undefined);
  assert.equal(bare.playbackRate, 0);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("JS and native Now Playing publishers send the mapped keys for the Dashboard widget", () => {
  const payload = readFileSync(new URL("../src/background-core.ts", import.meta.url), "utf8");
  assert.match(payload, /nowPlayingPayload/);
  const embed = readFileSync(new URL("../src/components/youtube-embed.tsx", import.meta.url), "utf8");
  assert.match(embed, /mapYoutubeNowPlaying|elapsed/);
  const radio = readFileSync(new URL("../src/live-radio-player.ts", import.meta.url), "utf8");
  assert.match(radio, /mapRadioNowPlaying|live: true/);
  const swift = readFileSync(new URL("../carplay/carvee-carplay/ios/CarVeePlayer.swift", import.meta.url), "utf8");
  assert.match(swift, /MPMediaItemPropertyTitle/);
  assert.match(swift, /MPMediaItemPropertyArtist/);
  assert.match(swift, /MPNowPlayingInfoPropertyPlaybackRate/);
  assert.match(swift, /MPNowPlayingInfoPropertyElapsedPlaybackTime/);
  assert.match(swift, /MPNowPlayingInfoPropertyIsLiveStream/);
  assert.match(swift, /playbackState = intendedPlaying \? \.playing : \.paused/);
  const mod = readFileSync(new URL("../modules/zuvia-media/ios/ZuviaMediaModule.swift", import.meta.url), "utf8");
  assert.match(mod, /MPNowPlayingInfoPropertyElapsedPlaybackTime/);
  assert.match(mod, /MPNowPlayingInfoPropertyIsLiveStream/);
  assert.match(mod, /center\.playbackState = playing \? \.playing : \.paused/);
});
