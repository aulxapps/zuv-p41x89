// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Batch after build 144: song-change transition (skeleton + fade, no black), YouTube-open loading cover, crossfade, faster start,
// YouTube's back arrow on a page with nothing before it, lock-screen play / pause.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FADE_SCRIPT, PAINTED_SCRIPT, SKELETON_OFF_SCRIPT,
  skeletonOnScript, WATCH_READY_SCRIPT, BROWSE_PAGE_SCRIPT, MEDIA_SESSION_SCRIPT, parseSplitMessage } from "../src/youtube-split-core.ts";
import { parseYoutubePageMessage } from "../src/youtube-page-core.ts";
import { nowPlayingPayload } from "../src/background-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const host = read("../src/components/youtube-site-host.tsx");
const watch = host.slice(host.indexOf("function WatchPage"), host.indexOf("function SlotLayer"));

test("song change (v5, Video Lite measured): an in-place hard cut on the page on screen, then the new page replaces it in one frame once heard", () => {
  assert.equal(parseSplitMessage('{"t":"painted"}')?.t, "painted");
  assert.match(PAINTED_SCRIPT, /if\(window\.top!==window\)return;/);
  assert.match(SKELETON_OFF_SCRIPT, /classList\.remove\('carvee-skel'\)/);
  // at the tap, the page on screen changes in place (top of page, black player, new title, grey bars); its song plays on
  assert.match(watch, /if \(shownId === audioId\.current\) injectTo\(shownId, skeletonOnScript\(site\.watchTitle, /);
  // the new page is NOT shown while it loads (no whole-screen swap / fade before it is heard) ...
  const effect = watch.slice(watch.indexOf("// A different video was chosen"), watch.indexOf("// A new page that never starts"));
  assert.doesNotMatch(effect, /setShownId\(/);
  assert.doesNotMatch(watch, /setPoster\(true\)/);
  // ... it takes the screen in promote(), when its song is really heard; it has painted long before (opacity already 1)
  assert.match(watch, /audioId\.current = id;[\s\S]{0,600}revealing\.current = id;\n\s+injectTo\(id, WATCH_READY_SCRIPT\);\n\s+setTimeout\(\(\) => reveal\(id\), 2600\);/);
  assert.match(watch, /if \(sm\?\.t === "ready"\) \{\n\s+reveal\(id\);/);
  assert.match(watch, /if \(audioId\.current === id\) setShownId\(id\);/);
  // the old page (still on screen until then) is never removed before the swap
  assert.match(watch, /if \(\(!paintedRef\.current\[id\] \|\| shownRef\.current === old\) && tries > 0\) \{/);
  assert.equal(parseSplitMessage('{"t":"ready"}')?.t, "ready");
  new Function(WATCH_READY_SCRIPT);
  assert.match(WATCH_READY_SCRIPT, /Date\.now\(\)-t0>2500\)\{post\(\);return\}/);
  assert.match(watch, /<SlotLayer key=\{slot\.id\} shown=\{slot\.id === shownId\} spare=\{!!slot\.spare\} visible=\{slot\.id !== shownId \|\| !!painted\[slot\.id\]\}>/);
  assert.match(watch, /const coldStart = !slots\.some\(\(x\) => !x\.spare && x\.id !== shownId\);/);
  assert.match(watch, /setTimeout\(\(\) => ids\.forEach\(markPainted\), 4000\)/, "never stuck hidden");
  // like Video Lite, the new picture appears in the black player ~0.5 s after the tap (YouTube image hosts only), and goes with SKELETON_OFF
  const sk = skeletonOnScript("T", "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
  assert.match(sk, /P="https:\/\/i\.ytimg\.com\/vi\/abcdefghijk\/hqdefault\.jpg"/);
  assert.match(sk, /center\/cover no-repeat','important'\)\},500\)/);
  assert.match(skeletonOnScript("T", "javascript:alert(1)"), /P="";/);
  assert.match(SKELETON_OFF_SCRIPT, /clearTimeout\(window\.__carveeSkelPic\);if\(pc\)pc\.style\.removeProperty\('background'\);/);
  new Function(sk); new Function(SKELETON_OFF_SCRIPT);
});

test("crossfade: the old song plays on until the new one plays, then fades out over 1.5 s; volume is restored and YouTube never sees it", () => {
  assert.match(watch, /injectTo\(old, keepPlayingScript\(0\) \+ FADE_OUT_STOP_SCRIPT\);/);
  assert.doesNotMatch(watch, /SKIP_STOP_SCRIPT|skipping\.current/);
  assert.match(FADE_SCRIPT, /if\(window\.__carveeFading\)\{e\.stopImmediatePropagation\(\);e\.stopPropagation\(\)\}/);
  assert.match(FADE_SCRIPT, /1-\(1-Math\.pow\(1-k,3\)\)/, "ease-out");
  assert.match(FADE_SCRIPT, /set\(1\);end\(\)/, "volume back to 1");
  // same <video> reused (locked): no pause, volume back as the next song starts loading
  assert.match(FADE_SCRIPT, /if\(keep\)\{var back=function\(\)\{/);
  assert.match(read("../src/youtube-page-core.ts"), /window\.__carveeFadeOut\(1500,false,function\(\)\{window\.__carveeGoFaded=true;try\{go\(id,list\)\}finally\{window\.__carveeGoFaded=false\}\},true\);return\}/);
});

test("faster start: a blank spare watch page is made ready after a song change and reused for the next one", () => {
  assert.match(watch, /\{ id: \+\+seq\.current, uri: SPARE_URI, key: 0, spare: true \}/);
  assert.match(watch, /const spare = slots\.find\(\(x\) => x\.spare\);/);
  assert.match(watch, /const id = spare \? spare\.id : \+\+seq\.current;/);
  assert.match(watch, /if \(spare && !playing\)/, "first song reuses the pre-warmed spare in place");
  assert.doesNotMatch(watch, /setTimeout\(\(\) => setSlots\(\(s\) => \(s\.some\(\(x\) => x\.spare\)/);
  assert.match(watch, /next\.push\(\{ id: \+\+seq\.current, uri: SPARE_URI, key: 0, spare: true \}\)/, "spare is created as the old slot is dropped, not 2 s later");
});

test("YouTube-open loading cover: Deep's design (option A default), only until the browse page has painted", () => {
  const ld = read("../src/components/youtube-loading.tsx");
  assert.match(ld, /export const YT_LOADING_STYLE: "A" \| "B" \| "C" = "B";/);
  assert.match(ld, /bg: "#1E1E1F"/);
  assert.match(host, /<YoutubeLoading done=\{browsePainted\} \/>/);
  assert.match(host, /else if \(m\?\.t === "painted"\) onPainted\(\);/);
});

test("YouTube's back arrow on a page with nothing before it (restored / opened directly) goes to YouTube Home in-page", () => {
  assert.match(BROWSE_PAGE_SCRIPT, /root=!sessionStorage\.getItem\('__cvDoc'\)/);
  assert.match(BROWSE_PAGE_SCRIPT, /function canBack\(\)\{return !root\|\|depth>0\}/);
  assert.match(BROWSE_PAGE_SCRIPT, /document\.querySelector\('\.pivot-bar-item-tab\.pivot-w2w'\)/);
});

test("lock-screen play / pause: CarVee's handlers (deliberate pause), the store, native keep-alive and lock screen follow", () => {
  assert.match(MEDIA_SESSION_SCRIPT, /function rpause\(\)\{if\(!own\(\)\)return;[^\n]*window\.__carveeAllowPause=true;window\.__carveeWant='';/);
  assert.match(MEDIA_SESSION_SCRIPT, /set\('play',rplay\);set\('pause',rpause\)\}/);
  assert.deepEqual(parseYoutubePageMessage('{"type":"yt-remote","cmd":"pause"}'), { type: "yt-remote", ev: "pause" });
  assert.equal(JSON.parse(nowPlayingPayload({ title: "a", playing: false, userPaused: true })).userPaused, true);
  assert.equal(JSON.parse(nowPlayingPayload({ title: "a", playing: true, userPaused: true })).userPaused, undefined);
  const pb = read("../src/youtube-browser-playback.ts");
  assert.match(pb, /if \(msg\.ev === "pause"\) \{\n\s+playing\.current = false;\n\s+pauseYoutubePlayer\(\);/);
  const swift = read("../modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /if userPaused \{ self\.cancelResumeWork\(\); self\.endTrackSwitch\(\) \}\n\s+if playing \{ self\.jsWantsPlayback = true \} else if self\.appInForeground \|\| userPaused \{ self\.jsWantsPlayback = false \}/);
});
