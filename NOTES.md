# Zuvia app: build notes (local only)

Private GitHub repo `deepaul781-svg/zuvia-app`, EAS project `@deepaul/zuvia`, bundle ID `com.deepaul.zuvia` (the first choice `com.zuvia.app` is taken by another Apple developer) and EAS-managed iOS credentials exist. Not created: App Store Connect app record (needs Deep), AdMob account (Google TEST ids only), IAP products. Builds: TestFlight internal only, via `.github/workflows/ios-testflight.yml` (one manual macOS run, then `eas submit` from the box).

## What is reused from CarVee (branch `carplay-nowplaying-fix`, synced to e1f6292 = build 151, 28 Nov 2026)
YouTube stack: `app/youtube.tsx`, `src/youtube-*` (autoplay-always + ended fallback, old-song continuity, centred swipe, persisted session, faster start, the launch-crash fix), `src/components/youtube-site-host.tsx`, `youtube-mini-player.tsx`, `youtube-loading.tsx`, `airplay-route-button.tsx`, `src/background*`, `media-*`, `now-playing-*`, `remote-commands-core`, `audio-session-core`, `airplay-surfaces-core`, `browser-shortcuts-core`, `src/api.ts`, `src/queue.ts`, `src/auth/token-store.ts`, `src/utils/storage/*`, `src/theme/motion.ts`.
Launch-crash fix (e1f6292): `miniDockTx` in `src/youtube-split-core.ts` has no default parameter (a worklet default is evaluated before its closure exists on the UI runtime, which aborted build 150), and `tests/worklet-ui-runtime.test.ts` compiles the app with the real worklets plugin and runs the worklets as the UI runtime does.
Edits to copied files (all deliberate):
- `src/theme.ts`: re-tinted to Zuvia black / sage green.
- `src/components/youtube-site-host.tsx`: CarVee's DJ hooks are stripped (three imports, two `DjFrontPageOverlay` blocks, four `noteYoutubeDjMessage` calls, one `useWindowDimensions` line). Deep: NO DJ option in Zuvia. Re-apply this strip on every future sync.
- `src/background.ts`: native module name `CarveeCarPlay` -> `ZuviaMedia`.
- Tests that read the native Swift now read `modules/zuvia-media/` (paths, the `ZuviaRemote` command enables, `zuvia-youtube-adblock-v1`, `ZuviaTrackSwitch`).
Not ported: the DJ button, DJ effects, 30 DJ sound assets and licence (913ca6d, 7d4f2aa, d8ec604, f15435e) and the heavy-bass / treble "DJ" audio chain (8c7a76a). `tests/zuvia-native-photos.test.ts` fails if any DJ or bass code appears.
Pending (not ported): CarVee's radio-silence-151 worktree has UNCOMMITTED, unfinished radio work (radio search history, probes, `tests/one-media-at-a-time.test.ts`). Nothing there is committed as a YouTube change; re-check once it lands. Committed radio commits after e1f6292 (65289d4, eff7957) are radio-only and not needed.
Internal names kept from CarVee on purpose (renaming them would break the pages' injected scripts and their tests): the `window.__carvee*` flags and `CARVEE_` consts in the YouTube page scripts.

## Native module (`modules/zuvia-media/`, YouTube only)
CarVee's `carplay/` module (CarPlay scenes, radio player, voice, foundation model, safety, navigator, StoreKit offer sheet) is removed: Zuvia has no CarPlay (no entitlement, no plugin). What stays is carved from `CarveeCarPlayModule.swift`: `ZuviaMediaModule.swift` (audio session, lock-screen Now Playing, remote commands play / pause / seek / skip 10 s / next / previous, track-switch background hold, locked-screen keep-alive, interruption events, YouTube ad rule list) plus `ZuviaMediaSupport.swift` (command enables, thumbnail artwork). Six JS functions: `activateAudioSession`, `setJSPlayerActive`, `setJSNowPlaying`, `holdTrackSwitch`, `setYoutubeAdBlock`, `setPhoneQueue`; events `onRemoteCommand`, `onAudioInterruption`. Autolinked via `expo.autolinking.nativeModulesDir: ./modules`.
Checked with `swiftc -parse` only (syntax). It has NOT been compiled against ExpoModulesCore / UIKit or run on a device: do that first when a build is allowed.
`src/background.ts` still carries CarVee's radio helpers (`playRadio`, `*NativePlayback`, `onCarPlaybackStarted`); they call optional members and do nothing without the native functions.

## What is new (all under `app/` and `src/zuvia/`)
Pure logic (unit-tested): omnibox, tiles + launch plans, bookmarks, history, tabs, sleep timer, content filter, settings, files, info pages.
RN: persisted stores, launch service (Linking), sleep-timer runtime, files store (expo-file-system), Privacy Lock (expo-local-authentication), UI kit.
Screens: start page, browser (tabs, address bar, bookmark, history), bookmarks, history, files, settings + sub-pages, remove-ads placeholder, info pages.

## Known gaps
- Native module `modules/zuvia-media` is syntax-checked only (see above).
- Kayo has no confirmed URL scheme: only its https link is used (`unverified: true`). `nflx://` and `aiv://` are community-sourced. Test all three on a device.
- Remove Ads: StoreKit calls exist (react-native-iap) but the placeholder products do not exist yet, so buying explains "not available yet".
- Rate / Contact / Terms / Privacy: `LINKS` in `src/zuvia/config.ts` is empty, rows say "Available after launch".
- Language only stores the choice (UI is English). App Icons: Default only. Content filter is a basic host list. Files imports from the Files app and from Photos.
- Player Settings page shows the build flags (background play, ad blocking); there is no runtime switch.
- Nothing has been run on a simulator or device: only typecheck and node tests.
- YouTube risk (App Review 4.2/5.2.x, YouTube Developer Policies) is accepted by Deep; fallback is the official IFrame player (see ../PLAN.md).

## Round 2: ads, My Account, wall tiles (all local; nothing created anywhere)
- **Ads (AdMob, TEST ids only):** `src/zuvia/ads-core.ts` (ids + rules), `ads-runtime.ts` (UMP consent, then ATT, then SDK init; interstitial preload/show), `ads.tsx` (banner + native views), `playback-guard.ts` (browser-page media detection). `app.json` has the Google sample app IDs (`ca-app-pub-3940256099942544~...`), the ATT text and one SKAdNetwork id (Google's full list is needed before release).
  - Banner + native on the start page, banner on browser pages. Occasional interstitials: first 3 moments never, then 1 in 4, at least 5 min apart, max 3 per session, never while YouTube or a page video is playing, never while the YouTube page is up. No ad code touches the YouTube files (a test enforces it).
  - Remove Ads (or not yet read from disk, no consent, Privacy Lock up) means nothing renders and ads/consent never start.
  - Settings > Privacy shows "Ad Privacy" (UMP privacy options) only where UMP says it is required.
- **My Account** (`app/account.tsx`): react-native-iap (StoreKit 2) with placeholder ids `zuvia.removeads.1m` / `.3m` (auto-renewable, one group, Family Sharing on is the assumption). Prices come from StoreKit when it answers; fallback text is $1.99 / $2.99 from the brief. Buy/restore explain "not available yet" while the products do not exist. Entitlement = latest expiry from StoreKit, cached locally, re-read on launch and foreground. No server-side receipt check.
- **Wall tiles:** `wall-core.ts` (add/edit/remove/reorder, monograms, palette, Most Visited from history), `wall-tile.tsx`, `tile-editor.tsx`, start page. Reorder is by arrow buttons in Edit mode (no drag-and-drop yet).
- **Screenshots:** `/workspace/zuvia/screenshots/` (see `render_screenshots.py`): design renders, not simulator captures. Replace with real captures before submission.
- Not verified: `expo install --check` (needs an Expo login), any device or simulator run, real ad fill, StoreKit sandbox.
