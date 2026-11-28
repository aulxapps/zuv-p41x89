import test from "node:test";
import assert from "node:assert/strict";
import { resolveOmnibox, displayHost, normalizeUrl, isHttpUrl } from "../src/zuvia/omnibox-core.ts";
import { TILES, EXCLUDED_SERVICES, launchSteps, destinationFor, tileDestination, querySchemes, tileHint } from "../src/zuvia/tiles-core.ts";

test("omnibox: websites, searches and unsafe schemes", () => {
  assert.equal(resolveOmnibox(""), null);
  assert.equal(resolveOmnibox("   "), null);
  assert.deepEqual(resolveOmnibox("example.com"), { kind: "url", url: "https://example.com" });
  assert.deepEqual(resolveOmnibox("www.example.com/a?b=1"), { kind: "url", url: "https://www.example.com/a?b=1" });
  assert.deepEqual(resolveOmnibox("https://example.com/x"), { kind: "url", url: "https://example.com/x" });
  assert.deepEqual(resolveOmnibox("localhost:3000"), { kind: "url", url: "http://localhost:3000" });
  assert.deepEqual(resolveOmnibox("192.168.1.1"), { kind: "url", url: "http://192.168.1.1" });
  const s = resolveOmnibox("best punjabi songs");
  assert.equal(s?.kind, "search");
  assert.equal(s?.url, "https://www.google.com/search?q=best%20punjabi%20songs");
  assert.equal(resolveOmnibox("hello")?.kind, "search");
  // never load script / data / file schemes: they become a search
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "ftp://x.com", "intent://x"]) {
    assert.equal(resolveOmnibox(bad)?.kind, "search", bad);
  }
  assert.equal(resolveOmnibox("a b.com")?.kind, "search", "spaces mean search");
});

test("omnibox: helpers", () => {
  assert.equal(displayHost("https://www.reddit.com/r/x"), "reddit.com");
  assert.equal(normalizeUrl("https://Example.com/#top"), "https://example.com");
  assert.equal(normalizeUrl("https://example.com/a/"), "https://example.com/a/");
  assert.equal(isHttpUrl("https://x.com"), true);
  assert.equal(isHttpUrl("javascript:1"), false);
});

test("tiles: exactly Deep's seven, in order, and never TikTok / Rumble / Twitch", () => {
  assert.deepEqual(TILES.map((t) => t.label), ["YouTube", "Netflix", "Kayo", "Prime Video", "Google", "Facebook", "Reddit"]);
  assert.deepEqual(EXCLUDED_SERVICES, ["TikTok", "Rumble", "Twitch"]);
  const blob = JSON.stringify(TILES).toLowerCase();
  for (const x of ["tiktok", "rumble", "twitch"]) assert.ok(!blob.includes(x), x);
  assert.equal(TILES.length, 7);
});

test("tiles: letter tiles only (no logo assets, no remote images)", () => {
  for (const t of TILES) {
    assert.match(t.letter, /^[A-Z]$/);
    assert.equal(t.letter, t.label[0].toUpperCase());
    assert.match(t.color, /^#[0-9A-F]{6}$/i);
    assert.ok(!("icon" in t) && !("logo" in t) && !("image" in t));
  }
});

test("DRM tiles open the official app, then https (universal link / Safari); never Zuvia's WebView", () => {
  for (const id of ["netflix", "kayo", "prime"]) {
    const t = TILES.find((x) => x.id === id)!;
    assert.equal(t.kind, "drm-app", id);
    const steps = launchSteps(t);
    assert.equal(steps[steps.length - 1].type, "https", `${id} ends with an https URL (universal link or Safari)`);
    assert.match(steps[steps.length - 1].url, /^https:\/\//);
    assert.equal(tileDestination(t).kind, "drm-app");
    assert.match(tileHint(t)!, /^Opens the .+ app$/);
  }
  assert.deepEqual(launchSteps(TILES.find((x) => x.id === "netflix")!), [{ type: "scheme", url: "nflx://" }, { type: "https", url: "https://www.netflix.com" }]);
  assert.deepEqual(launchSteps(TILES.find((x) => x.id === "prime")!), [{ type: "scheme", url: "aiv://" }, { type: "https", url: "https://www.primevideo.com" }]);
  // Kayo has no documented scheme: https only, and flagged for a device check
  const kayo = TILES.find((x) => x.id === "kayo")!;
  assert.deepEqual(launchSteps(kayo), [{ type: "https", url: "https://kayosports.com.au" }]);
  assert.equal(kayo.unverified, true);
});

test("YouTube tile uses CarVee's YouTube stack; Google / Facebook / Reddit open in the in-app browser", () => {
  assert.equal(tileDestination(TILES[0]).kind, "youtube");
  for (const id of ["google", "facebook", "reddit"]) assert.equal(tileDestination(TILES.find((t) => t.id === id)!).kind, "web");
  assert.equal(tileHint(TILES[0]), null);
});

test("links typed in the bar or tapped in a page route like the tiles", () => {
  assert.equal(destinationFor("https://www.youtube.com/watch?v=abc").kind, "youtube");
  assert.equal(destinationFor("https://youtu.be/abc").kind, "youtube");
  assert.equal(destinationFor("https://m.youtube.com/results?search_query=x").kind, "youtube");
  const n = destinationFor("https://www.netflix.com/title/80100172");
  assert.equal(n.kind, "drm-app");
  assert.equal(destinationFor("https://app.primevideo.com/detail?gti=1").kind, "drm-app");
  assert.equal(destinationFor("https://watch.kayosports.com.au/").kind, "drm-app");
  assert.equal(destinationFor("https://example.com").kind, "web");
  assert.equal(destinationFor("https://notyoutube.com").kind, "web", "suffix match is on a dot boundary");
  assert.equal(destinationFor("not a url").kind, "web");
});

test("Info.plist query schemes cover the app-scheme tiles", () => {
  assert.deepEqual(querySchemes().sort(), ["aiv", "nflx"]);
});
