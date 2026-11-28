import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultWall, addCustomTile, editCustomTile, removeWallEntry, moveWallEntry, normalizeWall, resolveWallEntry, monogram, colorFor, mostVisited, TILE_PALETTE, MAX_WALL,
} from "../src/zuvia/wall-core.ts";

test("wall: default is Deep's seven tiles in order, resolving to the right destinations", () => {
  const w = defaultWall();
  assert.deepEqual(w.map((e) => resolveWallEntry(e)!.label), ["YouTube", "Netflix", "Kayo", "Prime Video", "Google", "Facebook", "Reddit"]);
  assert.deepEqual(w.map((e) => resolveWallEntry(e)!.destination.kind), ["youtube", "drm-app", "drm-app", "drm-app", "web", "web", "web"]);
  assert.equal(resolveWallEntry(w[1])!.hint, "Opens the Netflix app");
});

test("wall: monograms and colours", () => {
  assert.equal(monogram("Hot Star"), "HS");
  assert.equal(monogram("reddit"), "R");
  assert.equal(monogram("  "), "?");
  assert.equal(monogram("", "example.com"), "E");
  assert.equal(monogram("ਪੰਜਾਬੀ ਗੀਤ").length >= 1, true);
  assert.equal(colorFor("Abc"), colorFor("abc"));
  assert.ok(TILE_PALETTE.includes(colorFor("anything") as never));
});

test("wall: add custom tiles (address normalised, label optional, duplicates and bad addresses refused)", () => {
  let w = defaultWall();
  const a = addCustomTile(w, { label: "My Blog", address: "example.com/path/" }, "c-1");
  assert.ok(a.ok);
  if (!a.ok) return;
  w = a.list;
  assert.equal(w.length, 8);
  assert.equal(w[7].kind === "custom" && w[7].url, "https://example.com/path/");
  const r = resolveWallEntry(w[7])!;
  assert.equal(r.letter, "MB");
  assert.equal(r.destination.kind, "web");
  assert.deepEqual(addCustomTile(w, { label: "dup", address: "https://example.com/path/#x" }), { ok: false, error: "duplicate" });
  assert.deepEqual(addCustomTile(w, { label: "x", address: "best songs" }), { ok: false, error: "address" });
  assert.deepEqual(addCustomTile(w, { label: "x", address: "javascript:alert(1)" }), { ok: false, error: "address" });
  const b = addCustomTile(w, { label: "", address: "news.site.org", color: "#0091FF" }, "c-2");
  assert.ok(b.ok && b.list[8].kind === "custom" && b.list[8].label === "news.site.org" && b.list[8].color === "#0091FF");
  // a custom tile for a streaming service routes like the built-in one: official app, not a WebView
  const nf = addCustomTile(w, { label: "Movies", address: "https://www.netflix.com/browse" }, "c-3");
  assert.ok(nf.ok);
  if (nf.ok) assert.equal(resolveWallEntry(nf.list[8])!.destination.kind, "drm-app");
  const yt = addCustomTile(w, { label: "Clips", address: "https://www.youtube.com/@x" }, "c-4");
  if (yt.ok) assert.equal(resolveWallEntry(yt.list[8])!.destination.kind, "youtube");
});

test("wall: cap", () => {
  let w = defaultWall();
  for (let i = 0; w.length < MAX_WALL; i++) {
    const r = addCustomTile(w, { label: `t${i}`, address: `https://s${i}.com` }, `c-${i}`);
    assert.ok(r.ok);
    if (r.ok) w = r.list;
  }
  assert.deepEqual(addCustomTile(w, { label: "x", address: "https://over.com" }), { ok: false, error: "full" });
});

test("wall: edit only custom tiles; remove any tile; reorder with clamping", () => {
  let w = defaultWall();
  const a = addCustomTile(w, { label: "A", address: "https://a.com" }, "c-a");
  if (!a.ok) throw new Error("add");
  w = a.list;
  assert.deepEqual(editCustomTile(w, "b-youtube", { label: "x", address: "https://x.com" }), { ok: false, error: "missing" });
  const e = editCustomTile(w, "c-a", { label: "Alpha", address: "https://alpha.com", color: "#E5484D" });
  assert.ok(e.ok);
  if (e.ok) {
    const t = e.list.find((x) => x.id === "c-a")!;
    assert.ok(t.kind === "custom" && t.label === "Alpha" && t.url === "https://alpha.com/" || t.kind === "custom" && t.url === "https://alpha.com");
  }
  assert.equal(removeWallEntry(w, "b-netflix").length, 7);
  assert.ok(!removeWallEntry(w, "b-netflix").some((x) => x.id === "b-netflix"));
  assert.deepEqual(removeWallEntry(w, "nope"), w);
  assert.deepEqual(moveWallEntry(w, "b-youtube", 2).map((x) => x.id).slice(0, 3), ["b-netflix", "b-kayo", "b-youtube"]);
  assert.equal(moveWallEntry(w, "b-youtube", -5), w, "already first: unchanged");
  assert.equal(moveWallEntry(w, "c-a", 99).at(-1)!.id, "c-a");
  assert.equal(moveWallEntry(w, "zzz", 1), w);
});

test("wall: stored data is cleaned; unknown / duplicate / unsafe entries are dropped; non-array resets", () => {
  assert.deepEqual(normalizeWall(undefined), defaultWall());
  assert.deepEqual(normalizeWall([]), []);
  const w = normalizeWall([
    { id: "b-reddit", kind: "builtin", tileId: "reddit" },
    { id: "b-reddit2", kind: "builtin", tileId: "reddit" },
    { id: "b-x", kind: "builtin", tileId: "tiktok" },
    { id: "c-1", kind: "custom", label: "Ok", url: "https://ok.com", color: "#12A594" },
    { id: "c-2", kind: "custom", label: "Bad", url: "javascript:1", color: "#12A594" },
    { id: "c-1", kind: "custom", label: "Dup id", url: "https://dup.com", color: "#12A594" },
    null, 5,
  ]);
  assert.deepEqual(w.map((x) => x.id), ["b-reddit", "c-1"]);
});

test("wall: no official logos anywhere (letters / monograms only)", () => {
  const blob = JSON.stringify(defaultWall()).toLowerCase();
  assert.ok(!/logo|favicon|\.png|\.svg|icon/.test(blob));
  for (const e of defaultWall()) assert.match(resolveWallEntry(e)!.letter, /^\p{L}{1,2}$/u);
});

test("most visited: counted by site, ties by recency, junk ignored", () => {
  const h = (url: string, t: number, title = "") => ({ id: `${url}${t}`, url, title, visitedAt: t });
  const list = [
    h("https://www.reddit.com/r/a", 10, "Reddit A"), h("https://www.reddit.com/r/b", 30, "Reddit B"), h("https://reddit.com/", 50),
    h("https://news.com/x", 40), h("https://news.com/y", 20),
    h("https://solo.com/", 60),
    h("about:blank", 70), h("not a url", 80),
  ];
  const m = mostVisited(list, 3);
  assert.deepEqual(m.map((x) => [x.host, x.count]), [["reddit.com", 3], ["news.com", 2], ["solo.com", 1]]);
  assert.equal(m[0].url, "https://www.reddit.com", "uses the latest visit's origin");
  assert.equal(m[0].letter, "R");
  assert.equal(mostVisited(list, 1).length, 1);
  assert.deepEqual(mostVisited([], 4), []);
});

import { shadeHex, TILE_ERRORS } from "../src/zuvia/wall-core.ts";
test("shadeHex darkens and lightens, ignores bad input; every error has a message", () => {
  assert.equal(shadeHex("#FF8000", -0.5), "#804000");
  assert.equal(shadeHex("#000000", 0.5), "#808080");
  assert.equal(shadeHex("red", 0.5), "red");
  assert.equal(shadeHex("#FFFFFF", 0.5), "#FFFFFF");
  for (const k of ["address", "full", "duplicate", "missing"] as const) assert.ok(TILE_ERRORS[k].length > 5);
});
