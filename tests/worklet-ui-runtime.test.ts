// @ts-nocheck — executed by Node's built-in type stripping, not part of the app's tsc project.
// Launch-crash guard (build 150 aborted ~5 s after launch).
// Reanimated runs worklets on a separate UI runtime that only sees what the worklets babel plugin captured in
// `this.__closure`. A default parameter like `align = MINI_DOCK_MOTION.endAlign` is evaluated BEFORE the closure is
// unpacked, so on the UI runtime it throws a ReferenceError, which Hermes turns into a SIGABRT. Node/JS-thread tests
// never see it. These tests compile the app with the real worklets plugin and run worklets the way the UI runtime does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const require = createRequire(join(root, "package.json"));
const babel = require("@babel/core");

function compile(file: string, cjs = false): string {
  const out = babel.transformSync(readFileSync(file, "utf8"), {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve("@babel/preset-typescript"), { allExtensions: true, isTSX: file.endsWith(".tsx") }]],
    plugins: [
      [require.resolve("react-native-worklets/plugin"), {}],
      ...(cjs ? [require.resolve("@babel/plugin-transform-modules-commonjs")] : []),
    ],
  });
  return out.code as string;
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) acc.push(p);
  }
  return acc;
}

/** UI-runtime source strings of every worklet in a compiled file. */
function workletSources(compiled: string): string[] {
  const out: string[] = [];
  const re = /\bcode: ("(?:[^"\\]|\\.)*")/g;
  for (let m = re.exec(compiled); m; m = re.exec(compiled)) out.push(JSON.parse(m[1]));
  return out;
}

/** Split "(function name(PARAMS){const[A,B]=this.__closure;..." into params and closure names. */
function paramsAndClosure(src: string): { name: string; params: string; closure: string[] } {
  const head = /^\(?function\s*([\w$]*)\s*\(/.exec(src);
  if (!head) return { name: "?", params: "", closure: [] };
  let i = head[0].length, depth = 1;
  const start = i;
  while (i < src.length && depth > 0) {
    const c = src[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    i++;
  }
  const params = src.slice(start, i - 1);
  const cl = /const\s*\[([^\]]*)\]\s*=\s*this\.__closure/.exec(src);
  const closure = cl ? cl[1].split(",").map((s) => s.trim().replace(/^.*:/, "")).filter(Boolean) : [];
  return { name: head[1], params, closure };
}

test("no worklet reads a captured variable in its parameter list (default values run before __closure)", () => {
  const files = [...walk(join(root, "src")), ...walk(join(root, "app"))];
  let count = 0;
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (!/worklet|useAnimated|useDerivedValue|Gesture\.|runOnUI|scheduleOnUI|withTiming|withSpring/.test(src)) continue;
    for (const w of workletSources(compile(f))) {
      count++;
      const { name, params, closure } = paramsAndClosure(w);
      for (const id of closure) {
        if (new RegExp(`(^|[^\\w$.])${id.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(params)) {
          bad.push(`${f.slice(root.length + 1)}: worklet ${name}(${params}) uses captured "${id}" in its parameters`);
        }
      }
    }
  }
  assert.ok(count > 20, `expected to find the app's worklets, found ${count}`);
  assert.deepEqual(bad, []);
});

test("split-core worklets run on an emulated UI runtime (closure only, no module scope)", () => {
  const file = join(root, "src", "youtube-split-core.ts");
  const mod: { exports: Record<string, unknown> } = { exports: {} };
  vm.runInNewContext(compile(file, true), { module: mod, exports: mod.exports, require, console, Math, Object, global: { Error } });
  const ex = mod.exports as Record<string, any>;

  // Re-create a JS-side worklet the way the UI runtime does: eval its code string in a context with no app globals,
  // bound to its captured closure (nested worklets converted the same way).
  const ctx = vm.createContext({ Math, Object, Number, Array, JSON });
  const plain = (v: unknown) => JSON.parse(JSON.stringify(v));
  const toUi = (v: any): any => {
    if (typeof v === "function" && v.__initData) {
      const fn = vm.runInContext(v.__initData.code, ctx);
      const closure = (v.__closure ?? []).map(toUi);
      return (...args: unknown[]) => fn.apply({ __closure: closure }, args);
    }
    if (v && typeof v === "object") return Array.isArray(v) ? v.map(toUi) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toUi(x)]));
    return v;
  };

  const worklets = Object.entries(ex).filter(([, v]) => typeof v === "function" && (v as any).__initData);
  assert.ok(worklets.some(([k]) => k === "miniGeometry"), "miniGeometry should be a worklet");

  const W = 393, H = 852;
  const g = toUi(ex.miniGeometry)({ W, H, top: 59, bottomInset: 34, videoH: Math.round((W * 9) / 16) });
  assert.deepEqual(plain(g), plain(ex.miniGeometry({ W, H, top: 59, bottomInset: 34, videoH: Math.round((W * 9) / 16) })));
  assert.equal(toUi(ex.miniDockTx)(W, g.miniW), (W - g.miniW) / 2);
  for (const p of [0, 0.5, 1]) {
    assert.deepEqual(plain(toUi(ex.miniDockFrame)({ W, geometry: g, playerTop: 59, progress: p })), plain(ex.miniDockFrame({ W, geometry: g, playerTop: 59, progress: p })));
  }
  assert.equal(toUi(ex.barFade)(0.9), ex.barFade(0.9));
  assert.equal(toUi(ex.miniProgress)(100, 400), ex.miniProgress(100, 400));
});
