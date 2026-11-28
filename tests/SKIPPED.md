# Skipped CarVee tests (20)

These tests were copied from CarVee's `carplay-nowplaying-fix` branch. Each one reads a file Zuvia does not have (live radio, YouTube embed / Drive mode, persistent host, assistant, mirror, car mode, CarVee's browser, CarVee's home) or asserts CarVee-only screens, so it is marked `test.skip` with a comment. Their YouTube-relevant intent is covered for Zuvia by `tests/zuvia-wiring.test.ts`. Three of them (now-playing publishers, Live Radio native player, radio picks) also read CarVee's removed `carplay/` Swift files. The native-side YouTube assertions run against `modules/zuvia-media/` in other tests. Each skipped test is marked with a comment in place; list them with: `rg -n 'test.skip' tests`.

- tests/youtube-lock-gap-and-spare.test.ts: "the spare watch page is a blank HTML string, never a host-less URL (build 145 crash)"
- tests/airplay-surfaces-core.test.ts: "the in-app browser shows AirPlay on every streaming page, with an honest DRM note, and never wraps the picker in a Pressable"
- tests/airplay-surfaces-core.test.ts: "Screen Mirror, the library player and Drive already (or now) expose an AirPlay control"
- tests/airplay-surfaces-core.test.ts: "Live Radio is unchanged: no AirPlay button and no new imports in radio files"
- tests/background-core.test.ts: "YouTube WebViews allow inline media without a user gesture and support PiP"
- tests/youtube-lockscreen-seek.test.ts: "policy: YouTube = back / forward 10 s + next / previous enabled; live radio = no skip, its next / previous stations stay"
- tests/youtube-mini-player-core.test.ts: "the mini-player stage is radio-only; YouTube is its own page with no CarVee player or gesture layer over it"
- tests/youtube-mini-player-core.test.ts: "home, Live Radio, Local and Settings use the shared scroll-padding hook"
- tests/youtube-nav-guard-core.test.ts: "both WebViews use the guards"
- tests/youtube-from-modal.test.ts: "Car Mode (fullScreenModal) replaces itself with YouTube instead of pushing on top"
- tests/youtube-from-modal.test.ts: "Drive (fullScreenModal) opens YouTube with replace"
- tests/youtube-from-modal.test.ts: "the assistant and the queue (opened from modals) already use replace"
- tests/media-exclusive-core.test.ts: "iOS Live Radio uses the same native player as CarPlay when the module is present"
- tests/youtube-ownership.test.ts: "only the media chosen last answers the lock screen; previews / pre-loading / self-resumed pages never take the sound"
- tests/media-transport-core.test.ts: "YouTube is one persistent page: no CarVee search screen, nothing pauses on type/search, failed radio picks keep the current station"
- tests/now-playing-core.test.ts: "JS and native Now Playing publishers send the mapped keys for the Dashboard widget"
- tests/youtube-player-core.test.ts: "component tree: the YouTube page and the radio host live above navigation; the route only shows / hides the page"
- tests/youtube-keep-playing-core.test.ts: "opening other CarVee screens must not stop YouTube; only other media should yield"
- tests/youtube-keep-playing-core.test.ts: "the radio host is radio-only; the embed (Drive Mode) still skips unplayable videos; the store keeps pausedByUser and yields"
- tests/remote-commands-core.test.ts: "YouTube browser and embed wire lock-screen next/previous into the page queue"
