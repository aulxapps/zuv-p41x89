// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Build 145: "the song stops when we click the search bar … it should only stop when the new song has started playing".
// The app handed the sound to the new page on its first "playing" report, but YouTube holds a new video at 0:00 for seconds
// (loading / ad slot) while already "playing": the old song was faded out seconds before the new one was heard. And on iOS a
// page that starts sound stops the sound of another page, so the new page now starts silent until it is really heard.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AUDIBLE_SCRIPT, KEEP_PLAYING_SCRIPT, SKELETON_OFF_SCRIPT, UNHOLD_SCRIPT, isAudible, keepPlayingScript, parseSplitMessage, skeletonOnScript } from "../src/youtube-split-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

function env({ hidden = false, ad = false } = {}) {
  const listeners = {};
  const posted = [];
  const timers = [];
  const HTMLMediaElement = function () {};
  Object.defineProperty(HTMLMediaElement.prototype, "muted", { configurable: true, get() { return !!this._m; }, set(x) { this._m = !!x; } });
  const cls = new Set();
  let css = "";
  const el = { style: null, id: "", set textContent(x) { css = x; } };
  const d = { hidden, addEventListener: (n, f) => ((listeners[n] ??= []).push(f)), querySelector: () => (ad ? {} : null), getElementById: () => (css ? el : null), createElement: () => el, head: { appendChild() {} }, documentElement: { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) } } };
  const win = { ReactNativeWebView: { postMessage: (m) => posted.push(JSON.parse(m)) } };
  win.top = win;
  const location = { search: "?v=NEW123" };
  const setTimeout = (f, ms) => timers.push({ f, ms });
  const run = (js) => new Function("document", "window", "HTMLMediaElement", "location", "setTimeout", "URLSearchParams", js)(d, win, HTMLMediaElement, location, setTimeout, URLSearchParams);
  run(AUDIBLE_SCRIPT);
  const v = Object.create(HTMLMediaElement.prototype);
  Object.assign(v, { tagName: "VIDEO", paused: false, ended: false, currentTime: 0, currentSrc: "blob:a" });
  const real = () => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted").get.call(v);
  const fire = (n) => (listeners[n] ?? []).forEach((f) => f({ type: n, target: v }));
  return { v, real, fire, posted, timers, run, win, cls, css: () => css };
}

test("a fresh page in the app starts its video silent (YouTube still sees it as not muted), until the app gives the sound back", () => {
  const e = env();
  e.fire("play");
  assert.equal(e.real(), true, "really silent: cannot take the sound from the song that is playing");
  assert.equal(e.v.muted, false, "YouTube sees its own setting");
  e.v.muted = false; // YouTube writes its setting: kept for later, the video stays silent
  assert.equal(e.real(), true);
  e.run(UNHOLD_SCRIPT);
  assert.equal(e.real(), false, "heard now");
  assert.equal(Object.getOwnPropertyNames(e.v).includes("muted"), false, "the element is back to normal");
});

test("the sound always comes back, no tap needed (YouTube's own player unmuted too if it had muted itself)", () => {
  const e = env();
  let unMuted = 0;
  e.win.movie_player = { unMute: () => unMuted++ };
  e.fire("play");
  e.v.muted = true; // e.g. YouTube's muted-autoplay fallback
  e.run(UNHOLD_SCRIPT);
  assert.equal(e.real(), false);
  assert.equal(unMuted, 1);
});

test("'Tap to unmute' pill / muted icon hidden while the page starts silent, back to normal after", () => {
  const e = env();
  e.fire("play");
  assert.equal(e.cls.has("carvee-hold"), true);
  assert.match(e.css(), /html\.carvee-hold \.ytp-unmute[^{]*\{display:none!important\}/);
  e.run(UNHOLD_SCRIPT);
  assert.equal(e.cls.has("carvee-hold"), false);
});

test("held at 0:00 while 'playing' = not heard yet: no takeover; time moving 0.25 s = heard -> one 'audible' message", () => {
  const e = env();
  e.fire("play");
  e.fire("playing");
  for (const t of [0, 0, 0.1, 0.2]) { e.v.currentTime = t; e.fire("timeupdate"); }
  assert.equal(e.posted.length, 0, "YouTube's start hold: the old song must keep playing");
  e.v.currentTime = 0.3;
  e.fire("timeupdate");
  e.v.currentTime = 0.8;
  e.fire("timeupdate");
  assert.deepEqual(e.posted, [{ t: "audible", id: "NEW123" }]);
  assert.equal(e.timers.length, 1, "the page gives itself its sound back if the app never answers");
  e.timers[0].f();
  assert.equal(e.real(), false);
});

test("a song resumed mid-way counts from where it started, not from 0", () => {
  const e = env();
  e.v.currentTime = 95;
  e.fire("play");
  e.fire("playing");
  e.fire("timeupdate");
  assert.equal(e.posted.length, 0);
  e.v.currentTime = 95.4;
  e.fire("timeupdate");
  assert.equal(e.posted.length, 1);
});

test("never 'audible' during an ad or while paused; a page that starts hidden (locked) is never made silent", () => {
  const a = env({ ad: true });
  a.fire("play"); a.fire("playing"); a.v.currentTime = 3; a.fire("timeupdate");
  assert.equal(a.posted.length, 0);
  const b = env();
  b.fire("play"); b.fire("playing"); b.v.paused = true; b.v.currentTime = 3; b.fire("timeupdate");
  assert.equal(b.posted.length, 0);
  const c = env({ hidden: true });
  c.fire("play");
  assert.equal(c.real(), false);
});

test("isAudible: only the page's audible message for the expected video", () => {
  assert.equal(isAudible('{"t":"audible","id":"A"}', "A"), true);
  assert.equal(isAudible('{"t":"audible","id":"A"}'), true);
  assert.equal(isAudible('{"t":"audible","id":"B"}', "A"), false);
  assert.equal(isAudible('{"type":"yt-meta","playing":true,"videoId":"A"}', "A"), false);
  assert.equal(isAudible("nope"), false);
});

test("app: the new page takes the sound only on 'audible' (never on 'playing' alone), then is given its sound back", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const branch = host.slice(host.indexOf("const onSlotMessage"), host.indexOf("const posterUri"));
  assert.match(branch, /if \(isAudible\(raw, p\.vid\)\) \{\s*(noteYoutubeDjMessage\(raw\);\s*)?promote\(id\);[\s\S]{0,400}if \(AppState\.currentState !== "active"\) injectTo\(id, UNHOLD_SCRIPT\);\s*else setTimeout\(\(\) => injectTo\(id, UNHOLD_SCRIPT\), 150\);/);
  assert.doesNotMatch(branch, /msg\.playing && \(!p\.vid[^)]*\)\) \{\s*promote/, "no takeover on 'playing'");
  assert.match(branch, /if \(isAudible\(raw\)\) \{\s*(noteYoutubeDjMessage\(raw\);\s*)?injectTo\(id, UNHOLD_SCRIPT\);/, "a first page with nothing else playing is heard at once");
  // the old song is faded out only by promote() (after 'audible') or the 25 s fallback
  assert.equal((host.match(/FADE_OUT_STOP_SCRIPT\)/g) ?? []).length, 1);
  assert.match(host, /PAINTED_SCRIPT \+\s*AUDIBLE_SCRIPT \+/);
});

test("Deep: no floating back button on the YouTube loading screen; it shows once YouTube has loaded", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /const showBack = browsePainted \|\| loadSlow \|\| site\.mode === "watch";/);
  assert.match(host, /\{showBack \? \(\s*<Pressable\s*testID="yt-site-back"/);
  assert.match(host, /setTimeout\(\(\) => setLoadSlow\(true\), 8000\)/);
});


function keepEnv() {
  const listeners = {};
  const d = { addEventListener: (n, f) => ((listeners[n] ??= []).push(f)) };
  const win = {};
  win.top = win;
  let now = 1000;
  const D = { now: () => now };
  const run = (js) => new Function("document", "window", "Date", js)(d, win, D);
  run(KEEP_PLAYING_SCRIPT);
  const plays = [];
  const v = { tagName: "VIDEO", paused: true, ended: false, currentSrc: "blob:a", readyState: 4, seeking: false, currentTime: 50, play() { plays.push(now); return Promise.resolve(); } };
  const fire = (n) => (listeners[n] ?? []).forEach((f) => f({ target: v }));
  fire("timeupdate");
  const pause = () => fire("pause");
  return { win, v, plays, pause, fire, run, tick: (ms) => (now += ms) };
}

test("search / loading armed: a pause WebKit makes on its own is undone at once (song never stops)", () => {
  const e = keepEnv();
  e.run(keepPlayingScript(120000));
  e.pause();
  assert.equal(e.plays.length, 1);
  e.tick(60000);
  e.pause();
  assert.equal(e.plays.length, 2, "still searching a minute later");
  e.tick(61000);
  e.pause();
  assert.equal(e.plays.length, 2, "the window ends");
});

test("never undone: not armed, deliberate pauses, the old song's fade-out (guard off first), ended, standby, a drag", () => {
  const a = keepEnv();
  a.pause();
  assert.equal(a.plays.length, 0, "not armed: nothing changes");
  const b = keepEnv();
  b.run(keepPlayingScript(30000));
  b.win.__carveeAllowPause = true;
  b.pause();
  assert.equal(b.plays.length, 0, "player tap / lock screen / mini-bar pause");
  const c = keepEnv();
  c.run(keepPlayingScript(30000));
  c.run(keepPlayingScript(0));
  c.pause();
  assert.equal(c.plays.length, 0, "the new song is heard: the old one may stop");
  const d = keepEnv();
  d.run(keepPlayingScript(30000));
  d.v.ended = true;
  d.pause();
  d.v.ended = false;
  d.win.__carveeStandby = true;
  d.pause();
  d.win.__carveeStandby = false;
  d.win.__carveeDragging = true;
  d.pause();
  assert.equal(d.plays.length, 0);
});

test("the app arms it on the watch page's search icon, the browse page's search box, and a new song loading; drops it at takeover", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /split\.t === "search"\) \{\s*keepSongPlaying\(SEARCH_KEEP_MS\);/);
  assert.match(host, /split\.t === "open"\) \{\s*\/\/.*\n\s*openYoutubeWatch\(split\.url, split\.thumb, \{ title: split\.title \}\);/);
  assert.match(host, /m\?\.t === "searching"\) keepSongPlaying\(SEARCH_KEEP_MS\);/);
  assert.match(host, /injectTo\(audioId\.current, keepPlayingScript\(LOAD_KEEP_MS\)\);/);
  assert.match(host, /injectTo\(old, keepPlayingScript\(0\) \+ FADE_OUT_STOP_SCRIPT\);/);
  assert.match(host, /AUDIBLE_SCRIPT \+\s*KEEP_PLAYING_SCRIPT \+/);
  assert.deepEqual(parseSplitMessage('{"t":"searching"}'), { t: "searching" });
});

test("song change skeleton (Video Lite reference): top of the page, black player, the NEW title at once; restored if dropped", () => {
  const js = skeletonOnScript('Song "B" </script>');
  assert.match(js, /window\.scrollTo\(0,0\)/);
  assert.match(js, /#player-container-id\{background:#000!important\}/);
  assert.match(js, /T="Song \\"B\\" <\/script>"/);
  assert.match(js, /border-radius:999px/);
  assert.doesNotMatch(js, /@keyframes/, "flat bars, no pulsing");
  assert.match(SKELETON_OFF_SCRIPT, /data-carvee-old/);
  const host = read("../src/components/youtube-site-host.tsx");
  assert.match(host, /if \(m\?\.t === "open"\) openYoutubeWatch\(m\.url, m\.thumb, \{ title: m\.title \}\);/);
  assert.equal(parseSplitMessage('{"t":"open","url":"https://m.youtube.com/watch?v=abcdefghijk","thumb":"","title":"Hello"}')?.title, "Hello");
});

test("keep-playing only resumes in place: never from 0, never after the source / position changed, never without data", () => {
  const e = keepEnv();
  e.run(keepPlayingScript(120000));
  e.v.currentTime = 50.2;
  e.pause();
  assert.equal(e.plays.length, 1, "same spot: play() only (no seek)");
  e.v.currentTime = 0;
  e.pause();
  assert.equal(e.plays.length, 1, "position reset to 0: not restarted");
  const f = keepEnv();
  f.run(keepPlayingScript(120000));
  f.v.currentSrc = "";
  f.pause();
  f.v.currentSrc = "blob:a";
  f.v.readyState = 1;
  f.pause();
  f.v.readyState = 4;
  f.v.seeking = true;
  f.pause();
  assert.equal(f.plays.length, 0);
  assert.doesNotMatch(KEEP_PLAYING_SCRIPT, /currentTime\s*=|\.load\(|location\.|\.src\s*=/, "never seeks, reloads or navigates");
});

// Build 146: "lock screen does not play the song at all, only the timeline runs". A page made silent in the app and then locked
// waited for the app's round trip (which iOS may never run once the old song has stopped) and reported itself as playing.
test("locked / background: a page never starts silent; a silent page gets its sound at once when the phone locks", () => {
  const a = env();
  a.win.__carveeRealHidden = () => true;
  a.fire("play");
  assert.equal(a.real(), false, "starts with sound when the page is really hidden (the page itself always claims visible)");
  const b = env();
  b.win.__carveeBackground = true;
  b.fire("play");
  assert.equal(b.real(), false, "starts with sound when the app is in the background");
  const c = env();
  let hidden = false;
  c.win.__carveeRealHidden = () => hidden;
  c.fire("play");
  assert.equal(c.real(), true);
  hidden = true;
  c.win.__carveeOnVis(true);
  assert.equal(c.real(), false, "locked: sound at once, from the page itself");
  const d2 = env();
  let h2 = false;
  d2.win.__carveeRealHidden = () => h2;
  d2.fire("play");
  h2 = true;
  d2.fire("playing");
  d2.v.currentTime = 0.1;
  d2.fire("timeupdate");
  assert.equal(d2.real(), false, "first time update while hidden: sound on");
  const e2 = env();
  let h3 = false;
  e2.win.__carveeRealHidden = () => h3;
  e2.fire("play");
  h3 = true;
  e2.v.muted = false; // the app's lock-time resume script
  assert.equal(e2.real(), false);
});

test("locked / background: a video YouTube muted by itself is given its sound back at once (lock screen never silent)", () => {
  const a = env();
  a.win.__carveeBackground = true;
  let unmuted = 0;
  a.win.movie_player = { isMuted: () => true, unMute: () => unmuted++ };
  a.fire("play");
  a.fire("playing");
  a.v.muted = true; // YouTube's own muted autoplay
  a.v.currentTime = 0.1;
  a.fire("timeupdate");
  assert.equal(a.real(), false);
  assert.equal(unmuted, 1, "YouTube's player unmuted too");
  // in the app (on screen) a muted video is left as it is
  const b = env();
  b.fire("play");
  b.run(UNHOLD_SCRIPT);
  b.v.muted = true;
  b.fire("playing");
  b.v.currentTime = 0.1;
  b.fire("timeupdate");
  assert.equal(b.real(), true);
  // never during an ad
  const c = env({ ad: true });
  c.win.__carveeBackground = true;
  c.fire("play");
  c.fire("playing");
  c.v.muted = true;
  c.v.currentTime = 0.1;
  c.fire("timeupdate");
  assert.equal(c.real(), true);
});

test("audible in the app: the page gives itself its sound 0.4 s later even if the app never answers", () => {
  const e = env();
  e.fire("play");
  e.fire("playing");
  e.v.currentTime = 0.3;
  e.fire("timeupdate");
  assert.equal(e.timers[0].ms, 400);
  e.timers[0].f();
  assert.equal(e.real(), false);
});

test("while silent the page reports 'not playing' (no lock-screen timeline without sound); the old page drops its guard", async () => {
  const { YOUTUBE_MEDIA_SCRIPT } = await import("../src/youtube-page-core.ts");
  assert.match(YOUTUBE_MEDIA_SCRIPT, /playing:!!\(v&&!v\.paused&&!v\.ended&&window\.__carveeHeld!==true\),rate:v&&!v\.paused&&!v\.ended&&window\.__carveeHeld!==true&&/);
  assert.match(AUDIBLE_SCRIPT, /localStorage\.setItem\('carvee-heard'/);
  assert.match(KEEP_PLAYING_SCRIPT, /addEventListener\('storage',function\(e\)\{if\(e&&e\.key==='carvee-heard'\)window\.__carveeKeepUntil=0\}\)/);
  const { YOUTUBE_VISIBILITY_SCRIPT } = await import("../src/background-core.ts");
  assert.match(YOUTUBE_VISIBILITY_SCRIPT, /window\.__carveeRealHidden=realHidden;/);
  assert.match(YOUTUBE_VISIBILITY_SCRIPT, /window\.__carveeOnVis&&window\.__carveeOnVis\(h\)/);
});

test("browse page: YouTube's top bar (logo + search) is always pinned on screen", async () => {
  const { BROWSE_PAGE_SCRIPT, WATCH_PAGE_SCRIPT } = await import("../src/youtube-split-core.ts");
  assert.match(BROWSE_PAGE_SCRIPT, /ytm-mobile-topbar-renderer\{transform:none!important;visibility:visible!important;opacity:1!important;top:0!important\}/);
  assert.doesNotMatch(WATCH_PAGE_SCRIPT, /carvee-topbar/, "watch page untouched");
});
