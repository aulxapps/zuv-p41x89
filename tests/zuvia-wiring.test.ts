// Source-reading checks for Zuvia's own screens and for how they plug into CarVee's (unchanged) YouTube stack.
// Replaces the CarVee tests that read CarVee-only screens (see tests/SKIPPED.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const layout = read("app/_layout.tsx");

test("layout: YouTube site host is a sibling after the stack; YouTube is prepared and pre-warmed at launch", () => {
  const afterStack = layout.split("</Stack>").slice(1).join("</Stack>");
  assert.match(afterStack, /<YoutubeSiteHost \/>/);
  assert.match(layout, /prepareYoutubeSite\(\);/);
  assert.match(layout, /prewarmYoutubeSite\(\);/);
  assert.match(layout, /name="youtube" options=\{o\(nav\.fade, \{ animationDuration: duration\.fast, gestureEnabled: false, fullScreenGestureEnabled: false, contentStyle: \{ backgroundColor: YOUTUBE_CHROME_BG \} \}\)\}/);
  assert.match(layout, /name="browser" options=\{o\(nav\.modal, \{ gestureEnabled: false, fullScreenGestureEnabled: false/);
  for (const line of layout.split("\n").filter((l) => l.includes("<Stack.Screen"))) assert.doesNotMatch(line, /presentation:/, line);
});

test("layout: every screen file has a Stack.Screen entry and the audio session allows background play", () => {
  for (const f of readdirSync(new URL("../app", import.meta.url)).filter((n) => /\.tsx$/.test(n) && n !== "_layout.tsx")) {
    assert.match(layout, new RegExp(`name="${f.replace(/\.tsx$/, "")}"`), f);
  }
  assert.match(layout, /shouldPlayInBackground: true/);
  assert.match(layout, /playsInSilentMode: true/);
  assert.match(layout, /<PrivacyLockGate>/);
});

test("YouTube route is CarVee's, unchanged: it only shows / hides the persistent page", () => {
  const yt = read("app/youtube.tsx");
  assert.match(yt, /openYoutubeSite/);
  assert.match(yt, /hideYoutubeSite/);
  assert.doesNotMatch(yt, /TextInput/);
  const host = read("src/components/youtube-site-host.tsx");
  assert.match(host, /testID="yt-site-host"/);
  assert.match(host, /testID="yt-site-back"/);
  assert.match(host, /if \(!site\.mounted\) return null/);
  assert.match(host, /router\.replace\("\/"\)/, "back from YouTube lands on Zuvia's start page");
  // the spare watch page is a blank HTML string, never an about: uri (build 145 crash)
  assert.match(host, /const SPARE_SOURCE = \{ html: YOUTUBE_PRECONNECT_HTML \};/);
});

test("no Zuvia WebView is given an about: / host-less uri (iOS crash guard)", () => {
  assert.doesNotMatch(read("app/browser.tsx"), /uri: ["']about:/);
});

test("browser: YouTube and the DRM services are handed off, never loaded; downloads go through the guard", () => {
  const b = read("app/browser.tsx");
  assert.match(b, /router\.replace\(youtubeSiteRoute\(url\)\)/);
  assert.match(b, /dest\.kind === "drm-app"/);
  assert.match(b, /openOfficialApp\(dest\.tile\)/);
  assert.match(b, /onShouldStartLoadWithRequest=\{allow\}/);
  assert.match(b, /isBlockedByFilter\(url, level\)/);
  assert.match(b, /downloadToFiles\(url\)/);
  assert.match(b, /recordPageVisit/);
  assert.match(b, /registerPagePauser/, "sleep timer reaches the browser page");
});

test("start page: tile wall, search bar, four shortcuts, bottom bar", () => {
  const i = read("app/index.tsx");
  assert.match(i, /tiles\.map/);
  assert.match(i, /resolveWallEntry/);
  assert.match(i, /placeholder="Search or enter website"/);
  for (const id of ["bookmarks", "history", "files", "settings"]) assert.match(i, new RegExp(`id: "${id}"`));
  assert.match(i, /zuvia-logo\.png/);
});

test("settings screen has every row from mock/settings.png, in order", () => {
  const s = read("app/settings.tsx");
  const labels = [...s.matchAll(/label="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels.filter((l, i) => labels.indexOf(l) === i), [
    "Ad Free", "Remove Ads", "Home Page", "Language", "Browsing History", "Privacy Lock", "Content Filters", "Ad Privacy", "Dark Theme", "App Icons",
    "Player Settings", "Sleep Timer", "Rate Zuvia", "Tutorials", "FAQ", "Contact", "Release Notes", "Version", "Terms of Use", "Privacy Policy",
  ]);
  for (const t of ["Ad Free", "General", "Privacy", "Appearance", "Video Player", "Support", "About"]) assert.match(s, new RegExp(`<Section title="${t}"`));
});

test("prices and product ids live only in products-core; no RevenueCat, no CarVee backend", () => {
  for (const f of ["app/account.tsx", "app/settings.tsx", "app/index.tsx", "app/browser.tsx", "src/zuvia/config.ts", "src/zuvia/iap-service.ts"]) {
    const src = read(f);
    assert.doesNotMatch(src, /[$£€]\s?\d|A\$\s?\d|\d+\.\d\d\s*(AUD|USD)/, `${f}: no hard-coded price`);
    assert.doesNotMatch(src, /zuvia\.removeads\./, `${f}: product ids only in products-core`);
    assert.doesNotMatch(src, /react-native-purchases|revenuecat/i, f);
  }
  assert.doesNotMatch(read("src/api.ts"), /https?:\/\/[a-z0-9.-]*carvee/i);
});

test("placeholders only: app.json uses com.deepaul.zuvia, no extra paid services", () => {
  const app = JSON.parse(read("app.json")).expo;
  assert.equal(app.ios.bundleIdentifier, "com.deepaul.zuvia");
  assert.deepEqual(app.ios.infoPlist.LSApplicationQueriesSchemes.sort(), ["aiv", "nflx"]);
  const eas = JSON.parse(read("eas.json"));
  assert.equal(eas.submit.production.ios.ascApiKeyPath, "$EXPO_ASC_API_KEY_PATH", "the .p8 path comes from the environment, never committed");
  assert.deepEqual(eas.submit.production.ios.groups, ["Zuvia Internal"], "TestFlight internal only");
  assert.doesNotMatch(read("app.json"), /googleServicesFile|GOOGLE_API|youtube.*api.?key/i);
});

test("ads: test ids only, consent before init, nothing in the YouTube player, Remove Ads gates everything", () => {
  const rt = read("src/zuvia/ads-runtime.ts");
  const ui = read("src/zuvia/ads.tsx");
  // no ad unit / app id literal outside ads-core and app.json (those are Google's test ids)
  for (const f of ["src/zuvia/ads-runtime.ts", "src/zuvia/ads.tsx", "app/index.tsx", "app/browser.tsx", "app/_layout.tsx", "src/zuvia/iap-service.ts"]) assert.doesNotMatch(read(f), /ca-app-pub-(?!3940256099942544)/, f);
  assert.match(rt, /TEST_UNIT_IDS/);
  // order: UMP, then ATT, then initialize
  const ump = rt.indexOf("gatherConsent()"), att = rt.indexOf("requestTrackingPermissionsAsync()"), init = rt.indexOf(".initialize()");
  assert.ok(ump > 0 && att > ump && init > att, "UMP -> ATT -> initialize");
  assert.match(rt, /canRequestAds/);
  assert.match(rt, /requestNonPersonalizedAdsOnly: adsStatus\.get\(\)\.att !== "granted"/);
  assert.match(ui, /canShowAd\(placement/);
  assert.match(ui, /useYoutubeSite\(\)/, "ads read whether the YouTube page is drawn");
  assert.match(rt, /youtubePlaying: getYoutubePlayerState\(\)\.playing/);
  assert.match(rt, /pageMediaPlaying: pageMediaPlaying\.get\(\)/);
  assert.match(read("app/_layout.tsx"), /if \(hydrated && !adFree\) void initAds\(\);/, "Remove Ads users never start ads or consent");
  assert.match(read("app/_layout.tsx"), /<Monetization \/>/);
  // no ad code inside CarVee's YouTube files
  for (const f of ["app/youtube.tsx", "src/components/youtube-site-host.tsx", "src/components/youtube-mini-player.tsx"]) assert.doesNotMatch(read(f), /zuvia\/ads|AdBanner|AdNative|maybeShowInterstitial|google-mobile-ads/, f);
  // interstitials only at the two natural moments and the policy lives in ads-core
  assert.match(read("src/zuvia/open-url.ts"), /maybeShowInterstitial\("browser-open"\)/);
  assert.match(read("app/browser.tsx"), /maybeShowInterstitial\("home-return"\)/);
  assert.match(read("app/browser.tsx"), /<AdBanner placement="browser-banner" surface="browser" \/>/);
  assert.match(read("app/browser.tsx"), /injectedJavaScript=\{MEDIA_WATCH_SCRIPT\}/);
  assert.match(read("app/index.tsx"), /<AdBanner placement="start-banner"/);
  assert.match(read("app/index.tsx"), /<AdNative placement="start-native"/);
  const app = JSON.parse(read("app.json")).expo;
  const gma = app.plugins.find((p: any) => Array.isArray(p) && p[0] === "react-native-google-mobile-ads");
  assert.equal(gma[1].iosAppId, "ca-app-pub-3940256099942544~1458002511");
  assert.match(gma[1].userTrackingUsageDescription, /ads/i);
  assert.ok(app.plugins.some((p: any) => Array.isArray(p) && p[0] === "expo-tracking-transparency"));
});

test("My Account: the rows from the reference, StoreKit through react-native-iap, nothing created anywhere", () => {
  const a = read("app/account.tsx");
  for (const t of ['label="Ad Free"', 'label="Restore Previous Purchases"', 'label="Family Sharing"', 'value="On"', "ACCOUNT_COPY.adFreeNote", "ACCOUNT_COPY.restoreNote", "ACCOUNT_COPY.familyNote", "PRODUCTS.map", "priceLabel("]) assert.ok(a.includes(t), t);
  assert.match(a, /title="My Account"/);
  assert.doesNotMatch(a, /<Section title="/, "no section headers (the reference has none, including no AD FREE)");
  // The two Remove Ads rows and Restore sit in one Section (the restore note is that group's footer).
  const start = a.indexOf("<Section footer={ACCOUNT_COPY.restoreNote}>");
  const group = a.slice(start, a.indexOf("</Section>", start));
  assert.match(group, /PRODUCTS\.map/, "price rows are in the restore group");
  assert.match(group, /account-restore/, "Restore is in the same group as the prices");
  assert.doesNotMatch(a, /value=\{priceLabel\([^)]*\)\}[^\n]*valueColor=\{colors\.brand\}/, "prices are grey, not green");
  const iap = read("src/zuvia/iap-service.ts");
  assert.match(iap, /require\("react-native-iap"\)/);
  assert.match(iap, /type: "subs"/);
  assert.match(iap, /finishTransaction/);
  assert.doesNotMatch(iap, /apiKey|API_KEY|appl_/i);
});
