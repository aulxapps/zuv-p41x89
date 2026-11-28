// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Build 145: (1) crash — the blank spare watch page used { uri: "about:blank" }, which react-native-webview sends to
// -[WKWebView loadFileURL:allowingReadAccessToURL:] (no host) and WebKit throws -> SIGABRT. (2) a split-second pause on lock / unlock.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { YOUTUBE_VISIBILITY_SCRIPT } from "../src/background-core.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("the spare watch page is a blank HTML string, never a host-less URL (build 145 crash)", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  assert.doesNotMatch(host, /uri: "about:blank"/);
  assert.match(host, /const SPARE_SOURCE = \{ html: YOUTUBE_PRECONNECT_HTML \};/);
  assert.match(host, /source=\{slot\.uri === SPARE_URI \? SPARE_SOURCE : \{ uri: webUri\(slot\.uri\) \}\}/);
  // every other WebView uri in the host goes through webUri (host required, else YouTube home)
  assert.doesNotMatch(host, /setSource\(\{ uri: (?!webUri\(|isWatchUrl)/);
  assert.match(host, /\{ id: \+\+seq\.current, uri: SPARE_URI, key: 0, spare: true \}/);
  // no other WebView in the app is given about:blank / a file-less local URL as its uri
  for (const f of ["../src/components/youtube-interest-scraper.tsx", "../src/components/youtube-embed.tsx", "../app/browser.tsx"]) {
    assert.doesNotMatch(read(f), /uri: ["']about:/, f);
  }
});

function env() {
  let hidden = false;
  const Document = function () {};
  Object.defineProperty(Document.prototype, "hidden", { configurable: true, get() { return hidden; } });
  const listeners = {};
  const d = Object.create(Document.prototype);
  d.addEventListener = (n, f) => ((listeners[n] ??= []).push(f));
  const win = { addEventListener: (n, f) => ((listeners["w:" + n] ??= []).push(f)) };
  const plays = [];
  const HTMLMediaElement = function () {};
  HTMLMediaElement.prototype.pause = function () { this.paused = true; };
  new Function("document", "window", "HTMLMediaElement", "Document", YOUTUBE_VISIBILITY_SCRIPT)(d, win, HTMLMediaElement, Document);
  const video = { tagName: "VIDEO", paused: false, ended: false, currentSrc: "blob:a", readyState: 4, play() { plays.push(1); video.paused = false; return Promise.resolve(); } };
  const fire = (n, e = {}) => (listeners[n] ?? []).forEach((f) => f({ type: n, stopImmediatePropagation() {}, ...e }));
  return { win, video, plays, fire, setHidden: (h) => (hidden = h), d };
}

test("lock: WebKit pauses the video as the page really turns hidden -> playing again at once, from the pause event", () => {
  const e = env();
  e.setHidden(true);
  e.video.paused = true;
  e.fire("pause", { target: e.video });
  assert.equal(e.plays.length, 1);
  assert.equal(e.d.hidden, false, "the page still believes it is visible");
});

test("pause event first, visibility change just after (either order) -> playing again at once", () => {
  const e = env();
  e.video.paused = true;
  e.fire("pause", { target: e.video });
  assert.equal(e.plays.length, 0, "not hidden yet: nothing yet");
  e.setHidden(true);
  e.fire("visibilitychange");
  assert.equal(e.plays.length, 1);
});

test("unlock / back to the app: the same pause around the page turning visible is undone", () => {
  const e = env();
  e.setHidden(true);
  e.fire("visibilitychange");
  e.setHidden(false);
  e.fire("visibilitychange");
  e.video.paused = true;
  e.fire("pause", { target: e.video });
  assert.equal(e.plays.length, 1);
});

test("never undone: a deliberate pause, an ended song, a pause long after lock / unlock, a muted standby page", () => {
  const a = env();
  a.setHidden(true);
  a.win.__carveeAllowPause = true;
  a.video.paused = true;
  a.fire("pause", { target: a.video });
  assert.equal(a.plays.length, 0, "lock-screen / user / car pause");
  const b = env();
  b.setHidden(true);
  b.video.paused = true;
  b.video.ended = true;
  b.fire("pause", { target: b.video });
  assert.equal(b.plays.length, 0, "song ended: autoplay handles the next one");
  const c = env();
  c.video.paused = true;
  c.fire("pause", { target: c.video });
  assert.equal(c.plays.length, 0, "no visibility change around it (e.g. headphones unplugged): left paused");
  const s = env();
  s.setHidden(true);
  s.win.__carveeStandby = true;
  s.video.paused = true;
  s.fire("pause", { target: s.video });
  assert.equal(s.plays.length, 0);
  assert.ok(!/setInterval/.test(YOUTUBE_VISIBILITY_SCRIPT.split("visDesc")[1].split("lockVis();")[0]), "event-driven, no polling");
});

test("webUri: only a URL with a host reaches a WebView", () => {
  const host = read("../src/components/youtube-site-host.tsx");
  const m = host.match(/const webUri = \(([^)]*)\) => (.*);/);
  const webUri = new Function("SITE_HOME", `return (u, fallback = SITE_HOME) => ${m[2]}`)("https://m.youtube.com");
  for (const bad of ["", null, undefined, "about:blank", "carvee:spare", "file:///x", "https://", "javascript:alert(1)"]) assert.equal(webUri(bad), "https://m.youtube.com", String(bad));
  assert.equal(webUri("https://m.youtube.com/watch?v=abc"), "https://m.youtube.com/watch?v=abc");
});
