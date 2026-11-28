import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const has = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

test("native: one YouTube-only module (ZuviaMedia), autolinked from ./modules; no CarPlay, radio or voice code", () => {
  assert.equal(has("carplay"), false, "the copied CarVee CarPlay module is gone");
  assert.equal(JSON.parse(read("package.json")).expo.autolinking.nativeModulesDir, "./modules");
  assert.deepEqual(JSON.parse(read("modules/zuvia-media/expo-module.config.json")).apple.modules, ["ZuviaMediaModule"]);
  const swift = read("modules/zuvia-media/ios/ZuviaMediaModule.swift");
  assert.match(swift, /Name\("ZuviaMedia"\)/);
  assert.match(read("src/background.ts"), /requireOptionalNativeModule<NativeBg>\("ZuviaMedia"\)/);
  const fns = [...swift.matchAll(/Function\("(\w+)"\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(fns, ["activateAudioSession", "holdTrackSwitch", "setJSNowPlaying", "setJSPlayerActive", "setPhoneQueue", "setYoutubeAdBlock"]);
  const all = readdirSync(new URL("../modules/zuvia-media/ios", import.meta.url)).map((f) => read(`modules/zuvia-media/ios/${f}`)).join("\n");
  assert.doesNotMatch(all, /import CarPlay|CPTemplate|CarVee[A-Z]|StoreKit|Speech|FoundationModels|CPTemplateApplicationScene/);
  assert.doesNotMatch(JSON.stringify(JSON.parse(read("app.json"))), /carplay/i, "no CarPlay plugin or entitlement in app.json");
});

test("no DJ option or bass boost in Zuvia: no button, effects, audio chain, sound assets or licence file anywhere", () => {
  for (const f of ["src/dj-effects.ts", "src/dj-effects-core.ts", "src/dj-bass.ts", "src/dj-bass-core.ts", "src/components/dj-button.tsx", "assets/sounds", "tests/dj-effects-core.test.ts", "tests/dj-bass-core.test.ts"]) assert.equal(has(f), false, f);
  for (const f of ["src/components/youtube-site-host.tsx", "src/youtube-page-core.ts", "src/youtube-split-core.ts", "app/browser.tsx", "app/youtube.tsx"]) {
    assert.doesNotMatch(read(f), /\bDj[A-Z]|noteYoutubeDj|isDjButtonVisible|dj-effects|dj-button|dj-bass|BiquadFilter|createBiquad|bassBoost/i, f);
  }
});

test("Photos import: Files offers Photos and the Files app via the system picker", () => {
  const store = read("src/zuvia/files-store.ts");
  assert.match(store, /import \* as ImagePicker from "expo-image-picker"/);
  assert.match(store, /export async function pickPhotosAndImport/);
  assert.match(store, /mediaTypes: \["images", "videos"\]/);
  assert.match(store, /allowsMultipleSelection: true/);
  assert.match(store, /importFromUri\(a\.uri, photoFileName\(a\)\)/);
  const ui = read("app/files.tsx");
  assert.match(ui, /text: "Photos", onPress: \(\) => importFrom\(pickPhotosAndImport\)/);
  assert.match(ui, /text: "Files app", onPress: \(\) => importFrom\(pickAndImport\)/);
  const app = JSON.parse(read("app.json"));
  assert.ok(app.expo.plugins.some((p: unknown) => Array.isArray(p) && p[0] === "expo-image-picker"));
  assert.ok(app.expo.ios.infoPlist.NSPhotoLibraryUsageDescription);
});

test("launch-crash fix ported (CarVee e1f6292): miniDockTx has no default parameter and the worklet test is present", () => {
  const core = read("src/youtube-split-core.ts");
  assert.match(core, /export function miniDockTx\(W: number, miniW: number, align\?: MiniDockAlign\): number/);
  assert.match(core, /const a = align \?\? MINI_DOCK_MOTION\.endAlign;/);
  assert.equal(has("tests/worklet-ui-runtime.test.ts"), true);
});

test("placeholders agree everywhere: version, bundle ID, product IDs; nothing registered", async () => {
  const { APP_VERSION, PLACEHOLDER_BUNDLE_ID } = await import("../src/zuvia/config.ts");
  const app = JSON.parse(read("app.json")).expo;
  assert.equal(app.version, APP_VERSION);
  assert.equal(JSON.parse(read("package.json")).version, APP_VERSION);
  assert.equal(app.ios.bundleIdentifier, PLACEHOLDER_BUNDLE_ID);
  assert.equal(PLACEHOLDER_BUNDLE_ID, "com.zuvia.app");
  const products = read("src/zuvia/products-core.ts");
  assert.match(products, /zuvia\.removeads\.1m/);
  assert.match(products, /zuvia\.removeads\.3m/);
  assert.match(JSON.stringify(app.plugins), /ca-app-pub-3940256099942544~1458002511/);
  assert.equal(/ca-app-pub-(?!3940256099942544)\d{10,}/.test(read("app.json") + read("src/zuvia/ads-core.ts")), false, "no real AdMob IDs");
});
