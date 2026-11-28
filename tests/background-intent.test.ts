// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
import test from "node:test";
import assert from "node:assert/strict";

import { createPlaybackIntent } from "../src/background-intent.ts";

function fakeClock() {
  let now = 0;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let id = 0;
  return {
    clock: {
      setTimeout: (fn: () => void, ms: number) => (timers.push({ at: now + ms, fn, id: ++id }), id),
      clearTimeout: (h: unknown) => {
        const i = timers.findIndex((t) => t.id === h);
        if (i >= 0) timers.splice(i, 1);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const t of timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)) {
        timers.splice(timers.indexOf(t), 1);
        t.fn();
      }
    },
  };
}

test("playing, call comes in (system pauses first), call ends: resume", () => {
  const f = fakeClock();
  const i = createPlaybackIntent(1500, f.clock);
  i.playingChanged(true);
  i.playingChanged(false); // system pause arrives just before "began"
  assert.equal(i.interruption({ type: "began" }), false);
  f.advance(5000);
  assert.equal(i.interruption({ type: "ended", shouldResume: true }), true);
});

test("system pause arrives after 'began': still resumes", () => {
  const f = fakeClock();
  const i = createPlaybackIntent(1500, f.clock);
  i.playingChanged(true);
  i.interruption({ type: "began" });
  i.playingChanged(false);
  f.advance(60_000);
  assert.equal(i.interruption({ type: "ended", shouldResume: true }), true);
});

test("user paused before the call: stay paused", () => {
  const f = fakeClock();
  const i = createPlaybackIntent(1500, f.clock);
  i.playingChanged(true);
  i.playingChanged(false);
  f.advance(3000); // explicit pause settled
  i.interruption({ type: "began" });
  assert.equal(i.interruption({ type: "ended", shouldResume: true }), false);
});

test("system says do not resume: do not", () => {
  const i = createPlaybackIntent();
  i.playingChanged(true);
  i.interruption({ type: "began" });
  assert.equal(i.interruption({ type: "ended", shouldResume: false }), false);
});
