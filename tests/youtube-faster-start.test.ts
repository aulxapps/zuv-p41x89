// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Make YouTube lighter and start songs faster on a weak connection: earlier spare warm-up / preconnect, no delayed spare,
// official low quality when minimised or audio-only, smaller injected scripts, adblock compiled before the first request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  leanJs,
  YOUTUBE_PRECONNECT_HOSTS,
  YOUTUBE_PRECONNECT_HTML,
  YOUTUBE_PRECONNECT_SCRIPT,
  WATCH_QUALITY_SCRIPT,
  watchQualityScript,
  WATCH_PAGE_SCRIPT,
  MEDIA_SESSION_SCRIPT,
  BROWSE_PAGE_SCRIPT,
  FADE_SCRIPT,
  AUTONAV_SCRIPT,
  PAINTED_SCRIPT,
  AUDIBLE_SCRIPT,
  KEEP_PLAYING_SCRIPT,
} from "../src/youtube-split-core.ts";
import { YOUTUBE_MEDIA_SCRIPT } from "../src/youtube-page-core.ts";
import { ADBLOCK_PAGE_SCRIPT } from "../src/youtube-adblock-core.ts";
import { SITE_DARK_BG_SCRIPT } from "../src/youtube-site-core.ts";
import { YOUTUBE_OPEN_APP_BLOCK_SCRIPT } from "../src/youtube-nav-guard-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const host = read("../src/components/youtube-site-host.tsx");
const store = read("../src/youtube-site-store.ts");
const layout = read("../app/_layout.tsx");
const session = read("../src/youtube-session.ts");
const watch = host.slice(host.indexOf("function WatchPage"), host.indexOf("function SlotLayer"));

test("preconnect html and script target the watch document, posters and media redirector only", () => {
  assert.deepEqual([...YOUTUBE_PRECONNECT_HOSTS], [
    "https://m.youtube.com",
    "https://i.ytimg.com",
    "https://s.ytimg.com",
    "https://redirector.googlevideo.com",
  ]);
  for (const h of YOUTUBE_PRECONNECT_HOSTS) {
    assert.match(YOUTUBE_PRECONNECT_HTML, new RegExp(`<link rel="preconnect" href="${h}" crossorigin>`));
    assert.match(YOUTUBE_PRECONNECT_SCRIPT, new RegExp(h.replace(/[./]/g, "\\$&")));
  }
  assert.match(YOUTUBE_PRECONNECT_HTML, /<link rel="dns-prefetch" href="\/\/googlevideo.com">/);
  assert.match(YOUTUBE_PRECONNECT_SCRIPT, /rel='dns-prefetch'/);
  assert.doesNotMatch(YOUTUBE_PRECONNECT_HTML, /rr\d+\.googlevideo|www\.youtube/);
  new Function(YOUTUBE_PRECONNECT_SCRIPT);
});

test("the spare watch slot is a preconnect document (never a host-less URL) and does not run the full watch bundle", () => {
  assert.match(host, /const SPARE_SOURCE = \{ html: YOUTUBE_PRECONNECT_HTML \}/);
  assert.match(host, /const SPARE_SCRIPT = leanJs\(YOUTUBE_PRECONNECT_SCRIPT\)/);
  assert.match(watch, /injectedJavaScriptBeforeContentLoaded=\{slot\.uri === SPARE_URI \? SPARE_SCRIPT : script\}/);
  assert.match(host, /source=\{slot\.uri === SPARE_URI \? SPARE_SOURCE : \{ uri: webUri\(slot\.uri\) \}\}/);
  assert.doesNotMatch(host, /uri: "about:blank"/);
});

test("browse WebView starts on the preconnect document so it exists while the session URL is read", () => {
  const browse = host.slice(host.indexOf("function BrowsePage"), host.indexOf("function WatchPage"));
  assert.match(browse, /useState<\{ uri: string \} \| \{ html: string \}>\(SPARE_SOURCE\)/);
  assert.doesNotMatch(browse, /if \(!source\) return/);
  assert.match(browse, /YOUTUBE_PRECONNECT_SCRIPT \+ BROWSE_PAGE_SCRIPT/);
});

test("the watch slot is pre-warmed with the browse page; the first song reuses that spare in place", () => {
  assert.match(host, /site\.watchMounted \? containerStyle : styles\.watchWarm/);
  assert.match(host, /watchWarm: \{ opacity: 0, width: 1, height: 1, overflow: "hidden" \}/);
  assert.match(watch, /site\.watchUrl \? \[\{ id: 1, uri: site\.watchUrl, key: 0 \}\] : \[\{ id: 1, uri: SPARE_URI, key: 0, spare: true \}\]/);
  assert.match(watch, /if \(spare && !playing\) \{\n\s+setSlots\(\(s\) => s\.map\(\(x\) => \(x\.id === spare\.id \? \{ id: x\.id, uri: site\.watchUrl, key: x\.key \} : x\)\)\);/);
  assert.match(watch, /if \(site\.watchMounted\) return;/, "X keeps the WebView as a blank spare");
  assert.match(store, /export function prepareYoutubeSite\(\)/);
  assert.match(store, /prepareYoutubeSite\(\);\n\s+if \(state\.mounted\) return;/);
  assert.match(layout, /prepareYoutubeSite\(\);/);
  assert.match(session, /if \(!loaded\) \{/);
  assert.match(session, /loaded = Promise\.resolve\(session\)/);
});

test("a new spare is created as the old slot is dropped, never 2 s later, and never during a switch", () => {
  assert.match(watch, /const ensureSpare = \(delayMs = 0\) => \{/);
  assert.match(watch, /if \(s\.filter\(\(x\) => !x\.spare\)\.length !== 1\) return s;/);
  assert.match(watch, /next\.push\(\{ id: \+\+seq\.current, uri: SPARE_URI, key: 0, spare: true \}\)/);
  assert.doesNotMatch(watch, /, 2000\)/);
  assert.match(watch, /ensureSpare\(400\)/);
});

test("minimised or audio-only quality uses only the official player API, and is restored in the full window", () => {
  assert.match(WATCH_QUALITY_SCRIPT, /setPlaybackQualityRange\('tiny','small'\)/);
  assert.match(WATCH_QUALITY_SCRIPT, /setPlaybackQuality\('tiny'\)/);
  assert.match(WATCH_QUALITY_SCRIPT, /setPlaybackQualityRange\('tiny','highres'\)/);
  assert.match(WATCH_QUALITY_SCRIPT, /setPlaybackQuality\('auto'\)/);
  assert.doesNotMatch(WATCH_QUALITY_SCRIPT, /ytInitialPlayerResponse|adaptiveFormats|itag|dash|audio.?only|removeAttribute|src\s*=/);
  assert.equal(watchQualityScript(true), "try{window.__carveeQ&&window.__carveeQ(1)}catch(e){};true;");
  assert.equal(watchQualityScript(false), "try{window.__carveeQ&&window.__carveeQ(0)}catch(e){};true;");
  assert.match(host, /injectWatch\(watchQualityScript\(site\.mode === "mini" \|\| background\)\)/);
  assert.match(host, /WATCH_QUALITY_SCRIPT \+\n\s+YOUTUBE_PRECONNECT_SCRIPT \+/);

  const ranges = [];
  const qualities = [];
  const listeners = {};
  const player = {
    setPlaybackQualityRange(a, b) { ranges.push([a, b]); },
    setPlaybackQuality(q) { qualities.push(q); },
  };
  const env = {
    window: { movie_player: player },
    document: { addEventListener(n, f) { (listeners[n] ??= []).push(f); } },
  };
  new Function("window", "document", WATCH_QUALITY_SCRIPT)(env.window, env.document);
  new Function("window", watchQualityScript(true))(env.window);
  assert.deepEqual(ranges, [["tiny", "small"]]);
  assert.deepEqual(qualities, ["tiny"]);
  listeners.playing[0]();
  assert.equal(ranges.length, 2, "re-applied when the next song starts while still low");
  new Function("window", watchQualityScript(false))(env.window);
  assert.deepEqual(ranges.at(-1), ["tiny", "highres"]);
  assert.equal(qualities.at(-1), "auto");
});

test("the native content-blocker is compiled when the YouTube host mounts, before the first request", () => {
  assert.match(host, /useEffect\(\(\) => \{\n\s+attachAdBlock\(\);\n\s+\}, \[\]\);/);
  assert.match(host, /onLoadStart=\{attachAdBlock\}/);
});

test("leanJs still produces valid, smaller document-start bundles", () => {
  const watchBundle =
    "window.__carveeFresh=true;" +
    YOUTUBE_MEDIA_SCRIPT +
    MEDIA_SESSION_SCRIPT +
    WATCH_PAGE_SCRIPT +
    FADE_SCRIPT +
    AUTONAV_SCRIPT +
    WATCH_QUALITY_SCRIPT +
    YOUTUBE_PRECONNECT_SCRIPT +
    PAINTED_SCRIPT +
    AUDIBLE_SCRIPT +
    KEEP_PLAYING_SCRIPT +
    SITE_DARK_BG_SCRIPT +
    YOUTUBE_OPEN_APP_BLOCK_SCRIPT +
    ADBLOCK_PAGE_SCRIPT;
  const lean = leanJs(watchBundle);
  new Function(lean);
  new Function(leanJs(YOUTUBE_PRECONNECT_SCRIPT + BROWSE_PAGE_SCRIPT + SITE_DARK_BG_SCRIPT + YOUTUBE_OPEN_APP_BLOCK_SCRIPT + ADBLOCK_PAGE_SCRIPT + PAINTED_SCRIPT));
  assert.ok(lean.length < watchBundle.length);
  assert.ok(lean.length < 36000, `watch bundle should stay light, got ${lean.length}`);
  assert.doesNotMatch(lean, /^[ \t]/m);
  assert.doesNotMatch(lean, /\/\*drop\*\//);
});
