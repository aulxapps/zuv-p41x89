// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// The YouTube page lives at the root (YoutubeSiteHost). A native modal (fullScreenModal / transparentModal / modal) sits above the
// root, so YouTube must never be pushed on top of one: the page would be hidden under the modal (blank, every touch swallowed),
// the same class of bug as build 141's transparentModal /youtube route. Screens that are native modals open YouTube with replace.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("the youtube and browser routes are plain stack screens, not native modals", () => {
  const layout = read("../app/_layout.tsx");
  for (const name of ["youtube", "browser"]) {
    const line = layout.split("\n").find((l) => l.includes(`name="${name}"`));
    assert.ok(line, name);
    assert.doesNotMatch(line, /presentation:/, name);
  }
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("Car Mode (fullScreenModal) replaces itself with YouTube instead of pushing on top", () => {
  const layout = read("../app/_layout.tsx");
  assert.match(layout, /name="carmode"[^\n]*fullScreenModal/);
  assert.match(read("../app/carmode.tsx"), /t\.id === "youtube" \? router\.replace\(t\.route as any\) : router\.push\(t\.route as any\)/);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("Drive (fullScreenModal) opens YouTube with replace", () => {
  assert.match(read("../app/_layout.tsx"), /name="drive"[^\n]*fullScreenModal/);
  const embed = read("../src/components/youtube-embed.tsx");
  assert.match(embed, /router\.replace\(youtubeSiteRoute\(url\)\)/);
  assert.doesNotMatch(embed, /router\.push\(youtubeSiteRoute/);
});

// SKIPPED in Zuvia: reads CarVee-only files (radio / embed / persistent host / assistant / mirror / carmode / CarVee browser). See tests/SKIPPED.md.
test.skip("the assistant and the queue (opened from modals) already use replace", () => {
  assert.match(read("../app/assistant.tsx"), /router\.replace\(youtubeSiteRoute\(p\.url\)\)/);
  assert.match(read("../src/queue.ts"), /playItem\(router, next, \{ replace: true/);
});
