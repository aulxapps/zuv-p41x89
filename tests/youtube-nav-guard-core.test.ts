// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

import {
  OPEN_APP_LINK_SELECTOR,
  YOUTUBE_OPEN_APP_BLOCK_SCRIPT,
  isBlockedExternalUrl,
  shouldAllowBrowserNavigation,
  shouldAllowEmbedNavigation,
} from "../src/youtube-nav-guard-core.ts";

// The exact href YouTube's mobile site puts on its "Open App" button (captured from m.youtube.com).
const OPEN_APP_HREF =
  "vnd.youtube://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=mweb_c3_open_app_51888860&itc_campaign=mweb_c3_open_app_51888860&redirect_app_store_ios=1&app=desktop";

test("the YouTube 'Open App' link and every app hand-off is blocked", () => {
  assert.equal(isBlockedExternalUrl(OPEN_APP_HREF), true);
  assert.equal(isBlockedExternalUrl("youtube://watch?v=abc"), true);
  assert.equal(isBlockedExternalUrl("itms-apps://apps.apple.com/app/youtube/id544007664"), true);
  assert.equal(isBlockedExternalUrl("https://apps.apple.com/app/youtube/id544007664"), true);
  assert.equal(isBlockedExternalUrl("https://youtube.onelink.me/abc"), true);
  assert.equal(isBlockedExternalUrl("https://m.youtube.com/watch?v=abc&redirect_app_store_ios=1"), true);
  assert.equal(isBlockedExternalUrl("mailto:a@b.c"), true);
});

test("normal YouTube pages stay allowed in the in-app browser", () => {
  for (const u of [
    "https://m.youtube.com/",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://m.youtube.com/results?search_query=tesla",
    "https://accounts.google.com/signin",
    "about:blank",
  ]) {
    assert.equal(shouldAllowBrowserNavigation(u), true, u);
  }
  assert.equal(shouldAllowBrowserNavigation(OPEN_APP_HREF), false);
});

test("the player WebView can only ever show our own player page", () => {
  const base = "https://api.example.com/api/yt/player/";
  assert.equal(shouldAllowEmbedNavigation(`${base}abc123XYZ_-`, base, true), true);
  assert.equal(shouldAllowEmbedNavigation("https://www.youtube.com/embed/abc?enablejsapi=1", base, false), true, "YouTube's own iframe loads");
  assert.equal(shouldAllowEmbedNavigation("https://www.youtube.com/watch?v=abc", base, true), false, "Watch on YouTube link in the top frame");
  assert.equal(shouldAllowEmbedNavigation("https://m.youtube.com/", base, true), false);
  assert.equal(shouldAllowEmbedNavigation(OPEN_APP_HREF, base, false), false);
  assert.equal(shouldAllowEmbedNavigation("https://apps.apple.com/x", base, false), false);
  assert.equal(shouldAllowEmbedNavigation("about:blank", base, true), true);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("both WebViews use the guards", () => {
  const browser = readFileSync(new URL("../app/browser.tsx", import.meta.url), "utf8");
  const embed = readFileSync(new URL("../src/components/youtube-embed.tsx", import.meta.url), "utf8");
  assert.match(browser, /shouldAllowBrowserNavigation\(r\.url\)/);
  assert.match(browser, /YOUTUBE_OPEN_APP_BLOCK_SCRIPT/);
  assert.match(embed, /shouldAllowEmbedNavigation\(/);
  assert.match(embed, /onOpenWindow=/);
});

// Runs the injected script against a tiny fake DOM to prove it hides and swallows the Open App link, only on YouTube.
function run(hostname) {
  const listeners = {};
  const appended = [];
  const doc = {
    addEventListener: (t, f) => ((listeners[t] ||= []).push(f)),
    getElementById: () => null,
    createElement: () => ({}),
    head: { appendChild: (n) => appended.push(n) },
    documentElement: { appendChild: (n) => appended.push(n) },
  };
  vm.runInNewContext(YOUTUBE_OPEN_APP_BLOCK_SCRIPT, { document: doc, location: { hostname } });
  return { listeners, appended };
}

test("injected script hides the Open App link and swallows its taps on youtube.com", () => {
  const { listeners, appended } = run("m.youtube.com");
  assert.equal(appended.length, 1);
  assert.equal(appended[0].textContent, `${OPEN_APP_LINK_SELECTOR}{display:none!important}`);
  const calls = [];
  const a = { tagName: "A", getAttribute: () => OPEN_APP_HREF, parentNode: null };
  const ev = { target: { tagName: "SPAN", parentNode: a }, preventDefault: () => calls.push("p"), stopPropagation: () => calls.push("s"), stopImmediatePropagation: () => calls.push("i") };
  for (const t of ["click", "touchend", "pointerup"]) listeners[t][0](ev);
  assert.deepEqual(calls.slice(0, 3), ["p", "s", "i"]);
  // A normal link is left alone.
  const calls2 = [];
  const ok = { tagName: "A", getAttribute: () => "https://m.youtube.com/watch?v=abc", parentNode: null };
  listeners.click[0]({ target: ok, preventDefault: () => calls2.push(1), stopPropagation: () => {}, stopImmediatePropagation: () => {} });
  assert.equal(calls2.length, 0);
});

test("injected script does nothing on other sites", () => {
  const { listeners, appended } = run("example.com");
  assert.equal(appended.length, 0);
  assert.equal(Object.keys(listeners).length, 0);
});

test("the selector matches the real Open App anchor markup", () => {
  assert.match(OPEN_APP_HREF, /^vnd\.youtube/);
  assert.ok(OPEN_APP_LINK_SELECTOR.includes('a[href^="vnd.youtube"]'));
});
