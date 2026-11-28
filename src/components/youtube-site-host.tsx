import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Image, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { YoutubeLoading } from "@/src/components/youtube-loading";
import { scheduleOnRN } from "react-native-worklets";

import { YOUTUBE_VISIBILITY_SCRIPT } from "@/src/background-core";
import { activateAudioSession, applyYoutubeAdBlock, useYoutubeBackground } from "@/src/background";
import { scopedVisibilityScript } from "@/src/browser-shortcuts-core";
import { noteYoutubeActivity } from "@/src/youtube-interests";
import { useYoutubeBrowserPlayback, youtubeOwnsRemote } from "@/src/youtube-browser-playback";
import { getMediaOwner } from "@/src/media-exclusive";
import { YOUTUBE_MEDIA_SCRIPT, parseYoutubePageMessage, youtubeCommand } from "@/src/youtube-page-core";
import { YOUTUBE_OPEN_APP_BLOCK_SCRIPT, shouldAllowBrowserNavigation } from "@/src/youtube-nav-guard-core";
import { AirPlayRouteButton } from "@/src/components/airplay-route-button";
import { YOUTUBE_CHROME_BG, immersiveStatusStripHeight, siteBackButtonPosition } from "@/src/youtube-immersive-layout";
import { loadYoutubeSession, rememberYoutubeNav, rememberYoutubeTime, startingYoutubeUrl, type YoutubeSession } from "@/src/youtube-session";
import { CrashLog, FIRST_RESULT_SCRIPT, planCrashRecovery, safariUserAgent, SITE_DARK_BG_SCRIPT, SITE_HOME, shouldAllowSiteLoad, siteNavigateScript, YOUTUBE_WEBVIEW_PERSISTENCE } from "@/src/youtube-site-core";
import { ADBLOCK_PAGE_SCRIPT, adblockRuleList, youtubeAdblockEnabled } from "@/src/youtube-adblock-core";
import {
  BROWSE_PAGE_SCRIPT,
  MEDIA_SESSION_RELEASE_SCRIPT,
  MEDIA_SESSION_SCRIPT,
  NEXT_SCRIPT,
  PREV_SCRIPT,
  SINGLE_PAGE_SCRIPT,
  WATCH_PAGE_SCRIPT,
  MINI_BAR_HEIGHT,
  MINI_DOCK_MOTION,
  MINI_NAV_HEIGHT,
  barFade,
  browseUrlForLeave,
  isWatchUrl,
  leanJs,
  miniClassScript,
  miniDockFrame,
  miniDockRelease,
  miniGeometry,
  miniProgress,
  parseSplitMessage,
  AUTONAV_SCRIPT,
  FADE_SCRIPT,
  PAINTED_SCRIPT,
  AUDIBLE_SCRIPT,
  isAudible,
  KEEP_PLAYING_SCRIPT,
  keepPlayingScript,
  UNHOLD_SCRIPT,
  SKELETON_OFF_SCRIPT,
  skeletonOnScript,
  WATCH_READY_SCRIPT,
  WATCH_QUALITY_SCRIPT,
  YOUTUBE_PRECONNECT_HTML,
  YOUTUBE_PRECONNECT_SCRIPT,
  watchIdOf,
  watchQualityScript,
  watchSwitchScript,
  youtubeSinglePage,
} from "@/src/youtube-split-core";
import {
  browseYoutube,
  closeYoutubeWatch,
  expandYoutubeWatch,
  getYoutubeSiteState,
  hideYoutubeSite,
  minimizeYoutubeWatch,
  openYoutubeWatch,
  setYoutubeSiteCurrentUrl,
  setYoutubeWatchCurrentUrl,
  useYoutubeSite,
} from "@/src/youtube-site-store";
import {
  bindYoutubePlayerControls,
  chooseYoutube,
  closeYoutubePlayer,
  getYoutubePlayerState,
  subscribeYoutubePlayer,
  syncYoutubeFromPage,
} from "@/src/youtube-player-store";

// CarVee's YouTube: YouTube's own mobile site, light like Video Lite. At most TWO WebViews at the root of the app, created once
// (pre-warmed after launch, see app/_layout.tsx) and never unmounted (hiding YouTube only slides / fades them out, so the song keeps
// playing and opening YouTube again is instant):
//   * BROWSE: home feed, search, channels. It never plays media. A tap on a video is handed to the watch page.
//   * WATCH: only ever a watch page. It plays the music full screen; swiped down it docks into a full-width bar above YouTube's
//     Home / Shorts / You exactly like YouTube's own (static thumbnail, title, channel, expand, X; no video, audio keeps playing),
//     with the browse page fully visible and usable above it. A new video (from the browse page or a related / up-next tap in the
//     full window) opens as a fresh slot; the song that is playing keeps playing until the new one is really heard.
// Injected scripts are event-driven (no timers / polling) and every touch listener is passive. See src/youtube-split-core.ts.
const ADBLOCK = youtubeAdblockEnabled(process.env.EXPO_PUBLIC_YOUTUBE_ADBLOCK);
const ADBLOCK_RULES = ADBLOCK ? adblockRuleList() : "";
const ADBLOCK_JS = ADBLOCK ? ADBLOCK_PAGE_SCRIPT : "";
const attachAdBlock = () => {
  if (ADBLOCK) applyYoutubeAdBlock(ADBLOCK_RULES, true);
};

// Default: the two-page layout (browse page + watch page with CarVee's docked bar above Home / Shorts / You): m.youtube.com has no
// mini-player of its own, so a single page cannot keep the song while browsing (build 143). The single page stays behind
// EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE=true.
const SINGLE = youtubeSinglePage(process.env.EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE);

export function YoutubeSiteHost() {
  const site = useYoutubeSite();
  if (!site.mounted) return null;
  return SINGLE ? <SingleSiteView /> : <SiteView />;
}

const ease = Easing.out(Easing.cubic);
const dockEase = Easing.bezier(MINI_DOCK_MOTION.easing[0], MINI_DOCK_MOTION.easing[1], MINI_DOCK_MOTION.easing[2], MINI_DOCK_MOTION.easing[3]);
// m.youtube.com's watch page: the player sits (position: fixed) right under YouTube's 48 pt header.
const WATCH_PLAYER_TOP = 48;
const REVEAL_MS = 220;
const OPEN_SEARCH_SCRIPT = `try{var b=document.querySelector('button.topbar-button-search-button,button[aria-label="Search YouTube"]');if(b)b.click()}catch(e){};true;`;
// Change the song inside the page that is playing (YouTube's own in-page navigation on the same <video>).
// Lock-screen / CarPlay next & previous: false = the song changes inside the playing page (same <video>; proven to keep the sound
// alive in the background, but YouTube holds the new song at 0:00 for ~4-24 s). true = the same WebView loads the new watch page
// fresh (box WebKit, page hidden: 2.6-3.9 s instead of 4-24 s), but a brand-new <video> starting while the phone is locked is
// unproven on a real iPhone. Off until it is checked on a device.
const LOCK_SKIP_RELOAD = false;
// The blank spare watch page. Never an about:blank uri: react-native-webview hands a URL without a host to
// -[WKWebView loadFileURL:allowingReadAccessToURL:], which throws for a non-file URL and aborts the app (build 145 crash,
// RNCWebViewImpl.m:896 visitSource). An empty HTML string loads the same blank page through loadHTMLString. One constant object,
// so a re-render never reloads it.
// Search / a new song loading: the song that is playing keeps playing (see KEEP_PLAYING_SCRIPT). Set by the watch page.
let keepSongFn: ((ms: number) => void) | null = null;
function setKeepSong(f: ((ms: number) => void) | null) {
  keepSongFn = f;
}
function keepSongPlaying(ms: number) {
  keepSongFn?.(ms);
}
const SEARCH_KEEP_MS = 120000;
const LOAD_KEEP_MS = 30000;
const SPARE_URI = "carvee:spare";
const SPARE_SOURCE = { html: YOUTUBE_PRECONNECT_HTML };
const SPARE_SCRIPT = leanJs(YOUTUBE_PRECONNECT_SCRIPT);
// Every uri a WebView here is given has a host (http/https); anything else (empty, about:, a stray scheme) becomes YouTube's
// home page, so the build 145 crash class (a host-less URL sent to loadFileURL) cannot come back through any other path.
const webUri = (u: string | undefined | null, fallback = SITE_HOME) => (u && /^https?:\/\/[^/?#]+/i.test(u) ? u : fallback);
const inPageGoScript = (id: string, list?: string) =>
  `try{window.__carveeRemoteAt=Date.now();window.__carveeAllowPause=false;window.__carveeYt&&window.__carveeYt.go(${JSON.stringify(id)}${list ? `,${JSON.stringify(list)}` : ""})}catch(e){};true;`;
const STOP_SCRIPT_BODY = "try{window.__carveeAllowPause=true;window.__carveeYt&&window.__carveeYt.pause();var p=window.movie_player;p&&p.stopVideo&&p.stopVideo()}catch(e){}";
const STOP_SCRIPT = STOP_SCRIPT_BODY + ";true;";
// Crossfade: once the new song plays, the old page's song fades out over 1.5 s (ease-out), then that page is stopped for good.
const FADE_OUT_STOP_SCRIPT = `try{window.__carveeAllowPause=true;if(window.__carveeFadeOut)window.__carveeFadeOut(1500,true,function(){${STOP_SCRIPT_BODY}});else{${STOP_SCRIPT_BODY}}}catch(e){};true;`;

type Rect = { top: number; h: number };


function SiteView() {
  const site = useYoutubeSite();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const top = immersiveStatusStripHeight(insets.top);
  const back = siteBackButtonPosition(insets);
  const userAgent = useMemo(() => safariUserAgent(Platform.OS === "ios" ? Platform.Version : undefined), []);
  const background = useYoutubeBackground() && Platform.OS === "ios";

  // Docked rectangle: progress 0 = full screen, 1 = docked. clip 1 = only the video is shown: the WebView is clipped to the player
  // (the page itself is never changed, so YouTube's player sees nothing happen).
  const progress = useSharedValue(0);
  const clip = useSharedValue(0);
  const videoH = useSharedValue(Math.round((W * 9) / 16));
  const playerTop = useSharedValue(WATCH_PLAYER_TOP);
  // Where YouTube's bottom nav starts, from the bottom of the screen (measured by the browse page; until then the usual 48 pt).
  const navBottom = useSharedValue(Math.max(0, insets.bottom) + MINI_NAV_HEIGHT);
  const onNav = useCallback((h: number) => navBottom.set(h), [navBottom]);
  // Reveal: 0 = hidden (transparent, untouchable), 1 = shown. Runs on the UI thread (Reanimated), 60 fps.
  const shown = useSharedValue(site.visible ? 1 : 0);
  const watchWeb = useRef<WebView<{}> | null>(null);
  const rect = useRef<Rect | null>(null);
  const dragging = useRef(false);
  const [interactive, setInteractive] = useState(site.visible);
  const [browsePainted, setBrowsePainted] = useState(false);
  const onBrowsePainted = useCallback(() => setBrowsePainted(true), []);
  // Deep: no back button on the YouTube loading screen; it appears once YouTube has loaded (or after 8 s, so a page that never
  // reports its paint can still be left).
  const [loadSlow, setLoadSlow] = useState(false);
  useEffect(() => {
    if (browsePainted) return;
    const t = setTimeout(() => setLoadSlow(true), 8000);
    return () => clearTimeout(t);
  }, [browsePainted]);
  const showBack = browsePainted || loadSlow || site.mode === "watch";

  const injectWatch = useCallback((js: string) => {
    try {
      watchWeb.current?.injectJavaScript(js);
    } catch {}
  }, []);

  // Next / previous from the lock screen, wheel or CarPlay: in the page (YouTube's next video / CarVee's played list).
  const transport = useMemo(() => ({ onNext: () => injectWatch(NEXT_SCRIPT), onPrevious: () => injectWatch(PREV_SCRIPT) }), [injectWatch]);
  const playback = useYoutubeBrowserPlayback(watchWeb, background, site.watchUrl, transport);

  useEffect(() => {
    activateAudioSession();
  }, []);

  // Compile the native content-blocker once now, before either WebView's first request (attach on each load is then cheap).
  useEffect(() => {
    attachAdBlock();
  }, []);

  // Minimised or audio-only (locked / background): official player API asks for 144p-240p. Full window in the foreground: Auto.
  useEffect(() => {
    if (!site.watchMounted) return;
    injectWatch(watchQualityScript(site.mode === "mini" || background));
  }, [site.mode, site.watchMounted, background, injectWatch]);

  // Controls for the shared store: exclusivity (radio / car / local pausing YouTube) and the lock screen go through these.
  useEffect(() => {
    bindYoutubePlayerControls({
      play: () => injectWatch(youtubeCommand("play")),
      pause: () => injectWatch(youtubeCommand("pause")),
      seekTo: (sec) => injectWatch(`try{window.__carveeYt&&window.__carveeYt.seek(${Number(sec) || 0})}catch(e){}true;`),
    });
    return () => bindYoutubePlayerControls(null);
  }, [injectWatch]);

  // Show / hide with a short native-thread slide + fade (no mount, no reload: the pages are already there).
  const finishHide = useCallback(() => setInteractive(false), []);
  useEffect(() => {
    if (site.visible) {
      // Touchable from the first frame of the reveal; switched off only once the fade-out has finished.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInteractive(true);
      shown.set(withTiming(1, { duration: REVEAL_MS, easing: ease }));
    } else {
      shown.set(withTiming(0, { duration: 200, easing: ease }, (done) => {
        "worklet";
        if (done) scheduleOnRN(finishHide);
      }));
    }
  }, [site.visible, shown, finishHide]);
  const revealStyle = useAnimatedStyle(() => {
    const s = shown.value;
    // Fully transparent layers are skipped by the iOS compositor; the pages stay in the window so the song keeps playing.
    // Crisp, not washed out: the page is fully opaque at ~60% of the reveal (no long see-through phase over the flat route colour)
    // while it settles from 97% size and 12 pt lower, like an iOS app open. Opacity + transform only (UI thread, no layout).
    return { opacity: Math.min(1, s * 1.6), transform: [{ translateY: (1 - s) * 12 }, { scale: 0.97 + 0.03 * s }] };
  });

  // Back to full screen once the animation is done.
  const finishRestore = useCallback(() => {
    clip.set(0);
    injectWatch(miniClassScript(false));
  }, [clip, injectWatch]);

  // The store's mode drives the animation (a drag drives `progress` directly and ends by setting the mode).
  useEffect(() => {
    if (!site.watchMounted) {
      progress.set(0);
      clip.set(0);
      return;
    }
    if (site.mode === "mini") {
      clip.set(1);
      injectWatch(miniClassScript(true));
      progress.set(withTiming(1, { duration: MINI_DOCK_MOTION.durationMs, easing: dockEase }));
    } else if (site.mode === "watch") {
      if (progress.get() > 0.001) {
        progress.set(withTiming(0, { duration: MINI_DOCK_MOTION.durationMs, easing: dockEase }, (done) => {
          "worklet";
          if (done) scheduleOnRN(finishRestore);
        }));
      } else {
        finishRestore();
      }
    }
  }, [site.mode, site.watchMounted]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyRect = useCallback(
    (r: Rect | null) => {
      if (!r || r.h < 40) return;
      playerTop.set(Math.max(0, r.top));
      videoH.set(Math.min(Math.max(r.h, 100), W * 1.3));
    },
    [playerTop, videoH, W],
  );

  const startMini = useCallback(() => {
    // Programmatic minimize (left-edge swipe, YouTube's minimize button, header search / home taps).
    if (!getYoutubeSiteState().watchMounted) return;
    applyRect(rect.current);
    clip.set(1);
    minimizeYoutubeWatch();
  }, [clip, applyRect]);

  const onDrag = useCallback(
    (m: { phase: "start" | "move" | "end"; dy: number; vy: number; h: number; top: number }) => {
      if (m.phase === "start") {
        dragging.current = true;
        rect.current = { top: m.top, h: m.h };
        applyRect(rect.current);
        clip.set(1);
        progress.set(0);
        return;
      }
      const g = miniGeometry({ W, H, top: top + playerTop.get(), bottomInset: navBottom.get() - MINI_NAV_HEIGHT, videoH: videoH.get() });
      if (m.phase === "move") {
        // Official YouTube: the page follows the finger 1:1 (no laggy glide that lets axes feel sequential).
        progress.set(miniProgress(m.dy, g.ty));
        return;
      }
      dragging.current = false;
      const p = miniProgress(m.dy, g.ty);
      const release = miniDockRelease(p, m.vy, g.ty);
      if (release.to === 1) {
        minimizeYoutubeWatch();
        injectWatch(miniClassScript(true));
        progress.set(withTiming(1, { duration: release.durationMs, easing: dockEase }));
      } else {
        progress.set(withTiming(0, { duration: release.durationMs, easing: dockEase }, (done) => {
          "worklet";
          if (done) scheduleOnRN(finishRestore);
        }));
      }
    },
    [W, H, top, navBottom, videoH, playerTop, clip, progress, finishRestore, injectWatch, applyRect],
  );

  const onSplit = useCallback(
    (raw: string) => {
      const split = parseSplitMessage(raw);
      if (!split) return false;
      if (split.t === "rect") {
        rect.current = { top: split.top, h: split.h };
        if (!dragging.current) applyRect(rect.current);
      } else if (split.t === "own-mini") {
        // YouTube showed its own mini-player inside the watch page: the page script has already switched our swipe-down off.
      } else if (split.t === "user-play") chooseYoutube();
      else if (split.t === "mini") onDrag(split);
      else if (split.t === "minimize") startMini();
      else if (split.t === "search") {
        keepSongPlaying(SEARCH_KEEP_MS);
        browseYoutube(SITE_HOME, { search: true });
        startMini();
      } else if (split.t === "open") {
        // Same path as a tap on the browse page (minimised or full window): fresh slot, current song keeps playing.
        openYoutubeWatch(split.url, split.thumb, { title: split.title });
      } else if (split.t === "home") {
        browseYoutube(SITE_HOME);
        startMini();
      } else if (split.t === "leave") {
        browseYoutube(browseUrlForLeave(split.url));
        startMini();
      }
      return true;
    },
    [onDrag, startMini, applyRect],
  );

  // Watch page: full screen, or clipped to the video and moved / shrunk 1:1 with the finger, X/Y/scale together, into the bar.
  const containerStyle = useAnimatedStyle(() => {
    const pt = playerTop.value;
    const g = miniGeometry({ W, H, top: top + pt, bottomInset: navBottom.value - MINI_NAV_HEIGHT, videoH: videoH.value });
    const p = progress.value;
    if (!clip.value) return { height: H - top, opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const f = miniDockFrame({ W, geometry: g, playerTop: pt, progress: p });
    return {
      height: videoH.value,
      // No animated corner radius: rounding a layer that holds a WKWebView costs an off-screen pass on every frame of the drag.
      opacity: 1 - barFade(p),
      transform: [{ translateX: f.translateX }, { translateY: f.translateY }, { scale: f.scale }],
    };
  });
  const innerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: clip.value ? -playerTop.value : 0 }] }));
  // The docked bar (full width, just above YouTube's bottom nav): appears as the video reaches it, and leaves as it grows back.
  const barStyle = useAnimatedStyle(() => {
    const f = barFade(progress.value);
    return { top: H - navBottom.value - MINI_BAR_HEIGHT, opacity: f, transform: [{ translateY: (1 - f) * 8 }] };
  });

  const onBack = () => {
    hideYoutubeSite();
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const onX = () => {
    injectWatch(STOP_SCRIPT);
    closeYoutubePlayer();
    closeYoutubeWatch();
  };

  // The floating video stays on screen while browsing and searching (the keyboard simply draws over it if they overlap).
  const miniVisible = site.mode === "mini" && site.watchMounted;

  return (
    <Animated.View
      style={[styles.root, revealStyle]}
      pointerEvents={interactive && site.visible ? "auto" : "none"}
      accessibilityElementsHidden={!site.visible}
      importantForAccessibility={site.visible ? "auto" : "no-hide-descendants"}
      testID="yt-site-host"
    >
      {top > 0 ? <View style={{ height: top, backgroundColor: YOUTUBE_CHROME_BG }} testID="yt-site-status-bleed" /> : null}
      <View style={[styles.browse, { top }]}>
        <BrowsePage userAgent={userAgent} onNav={onNav} onPainted={onBrowsePainted} />
      </View>
      {/* Opening YouTube before its page has painted: CarVee's loading cover (never a blank / black screen), faded out in 250 ms. */}
      <YoutubeLoading done={browsePainted} />
      <Animated.View
        style={[styles.watch, { top, width: W }, site.watchMounted ? containerStyle : styles.watchWarm]}
        pointerEvents={site.mode === "watch" && site.watchMounted ? "auto" : "none"}
        testID="yt-watch-container"
      >
        <Animated.View style={[{ width: W, height: H - top }, innerStyle]}>
          <WatchPage
            userAgent={userAgent}
            background={background}
            webRef={watchWeb}
            width={W}
            height={H - top}
            onSplit={onSplit}
            onMinimize={startMini}
            onPageMessage={playback.handleMessage}
          />
          {site.mode === "watch" ? (
            <View style={[styles.watchAirPlay, { right: 10 + insets.right }]} pointerEvents="box-none">
              <AirPlayRouteButton testID="yt-watch-airplay" size={28} tint="#ffffff" activeTint="#2F8CFF" />
            </View>
          ) : null}
        </Animated.View>
      </Animated.View>
      {miniVisible ? <DockedBar style={barStyle} onClose={onX} /> : null}
      {showBack ? (
        <Pressable
          testID="yt-site-back"
          onPress={onBack}
          style={[styles.floatBack, { bottom: back.bottom, left: back.left, width: back.width, height: back.height, borderRadius: back.width / 2 }]}
          accessibilityRole="button"
          accessibilityLabel="Back to CarVee"
        >
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}


// ---------------------------------------------------------------------------------------------------------------------
// SINGLE PAGE (default). One WebView, YouTube's own site end to end: its watch page, its in-page navigation, its own mini-bar above
// Home / Shorts / You, its own search (the song keeps playing in YouTube's mini-bar). CarVee adds only: the back-to-CarVee button,
// AirPlay on a watch page, ad blocking, the Open-App block, background / locked play, lock-screen next / previous (never ±10 s),
// no 2x / no jumps from a hold or swipe on the video, and crash recovery of the page's content process.
function SingleSiteView() {
  const site = useYoutubeSite();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const top = immersiveStatusStripHeight(insets.top);
  const back = siteBackButtonPosition(insets);
  const userAgent = useMemo(() => safariUserAgent(Platform.OS === "ios" ? Platform.Version : undefined), []);
  const background = useYoutubeBackground() && Platform.OS === "ios";
  const web = useRef<WebView<{}> | null>(null);
  const shown = useSharedValue(site.visible ? 1 : 0);
  const [interactive, setInteractive] = useState(site.visible);
  const [watching, setWatching] = useState(false);
  const session = useRef<YoutubeSession | null>(null);
  const pageUrl = useRef(site.initialUrl);
  const elapsed = useRef(0);
  const playingNow = useRef(false);
  const loaded = useRef(false);
  const lastNoted = useRef("");
  const lastSave = useRef<{ url: string; at: number } | null>(null);
  const crashes = useRef<CrashLog>([]);
  const pauseAfterLoad = useRef(false);
  const autoplayFirst = useRef(site.navAutoplay);
  const firstWatchNonce = useRef(site.watchNonce);
  const [source, setSource] = useState<{ uri: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const inject = useCallback((js: string) => {
    try {
      web.current?.injectJavaScript(js);
    } catch {}
  }, []);

  const transport = useMemo(() => ({ onNext: () => inject(NEXT_SCRIPT), onPrevious: () => inject(PREV_SCRIPT) }), [inject]);
  const playback = useYoutubeBrowserPlayback(web, background, SITE_HOME, transport);

  useEffect(() => {
    activateAudioSession();
  }, []);

  useEffect(() => {
    bindYoutubePlayerControls({
      play: () => inject(youtubeCommand("play")),
      pause: () => inject(youtubeCommand("pause")),
      seekTo: (sec) => inject(`try{window.__carveeYt&&window.__carveeYt.seek(${Number(sec) || 0})}catch(e){}true;`),
    });
    return () => bindYoutubePlayerControls(null);
  }, [inject]);

  // First load: a video someone asked for, else the last browse page (a watch page is never restored by itself).
  useEffect(() => {
    let cancelled = false;
    loadYoutubeSession().then((s) => {
      if (cancelled) return;
      session.current = s;
      const st = getYoutubeSiteState();
      const start = st.watchMounted && st.watchUrl ? st.watchUrl : startingYoutubeUrl(s, st.initialUrl);
      const uri = isWatchUrl(start) && !(st.watchMounted && st.watchUrl) ? SITE_HOME : start;
      firstWatchNonce.current = st.watchNonce;
      pageUrl.current = uri;
      setSource({ uri: webUri(uri) });
    });
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A video asked for from outside (library, voice, queue, lock screen): YouTube's own in-page navigation, same page, same player.
  useEffect(() => {
    if (site.watchNonce === firstWatchNonce.current || !site.watchUrl) return;
    firstWatchNonce.current = site.watchNonce;
    pauseAfterLoad.current = false;
    if (loaded.current) inject(watchSwitchScript(site.watchUrl));
    else {
      pageUrl.current = site.watchUrl;
      setSource({ uri: webUri(site.watchUrl) });
    }
  }, [site.watchNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Browse requests (search, channel, Home tile): in the same page; search opens YouTube's own search box.
  useEffect(() => {
    if (!site.navNonce) return;
    if (site.navSearch) {
      inject(OPEN_SEARCH_SCRIPT);
      return;
    }
    if (!site.navUrl || !shouldAllowBrowserNavigation(site.navUrl)) return;
    autoplayFirst.current = site.navAutoplay;
    inject(siteNavigateScript(site.navUrl));
  }, [site.navNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show / hide: opacity + transform on the UI thread; the page is never unmounted (the song keeps playing behind CarVee).
  const finishHide = useCallback(() => setInteractive(false), []);
  useEffect(() => {
    if (site.visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInteractive(true);
      shown.set(withTiming(1, { duration: REVEAL_MS, easing: ease }));
    } else {
      shown.set(withTiming(0, { duration: 200, easing: ease }, (done) => {
        "worklet";
        if (done) scheduleOnRN(finishHide);
      }));
    }
  }, [site.visible, shown, finishHide]);
  const revealStyle = useAnimatedStyle(() => {
    const s = shown.value;
    return { opacity: Math.min(1, s * 1.6), transform: [{ translateY: (1 - s) * 12 }, { scale: 0.97 + 0.03 * s }] };
  });

  const script = useMemo(
    () =>
      leanJs(
        (background ? scopedVisibilityScript(YOUTUBE_VISIBILITY_SCRIPT) : "") +
          scopedVisibilityScript(YOUTUBE_MEDIA_SCRIPT) +
          MEDIA_SESSION_SCRIPT +
          SINGLE_PAGE_SCRIPT +
          AUTONAV_SCRIPT +
          SITE_DARK_BG_SCRIPT +
          YOUTUBE_OPEN_APP_BLOCK_SCRIPT +
          ADBLOCK_JS,
      ),
    [background],
  );

  const noteUrl = (url: string) => {
    if (!url) return;
    pageUrl.current = url;
    const w = isWatchUrl(url);
    setWatching((was) => (was === w ? was : w));
    if (w) setYoutubeWatchCurrentUrl(url);
    else setYoutubeSiteCurrentUrl(url);
  };

  const handleMessage = (raw: string) => {
    try {
      const split = parseSplitMessage(raw);
      if (split) {
        if (split.t === "user-play") chooseYoutube();
        return;
      }
      const msg = parseYoutubePageMessage(raw);
      if (!msg) return;
      const page = typeof msg.url === "string" ? msg.url : pageUrl.current;
      if (msg.type === "yt-meta") {
        if (typeof msg.elapsed === "number") elapsed.current = msg.elapsed;
        playingNow.current = !!msg.playing;
        if (isWatchUrl(page)) setYoutubeWatchCurrentUrl(page);
        const ok = syncYoutubeFromPage({ videoId: msg.videoId, title: msg.title, artist: msg.artist, artworkUrl: msg.artworkUrl, playing: msg.playing, url: page });
        if (!ok) {
          inject(youtubeCommand("pause"));
          return;
        }
        playback.handleMessage(raw);
        if (msg.videoId && lastNoted.current !== msg.videoId && msg.title) {
          lastNoted.current = msg.videoId;
          try {
            noteYoutubeActivity(page, msg.title, { duration: typeof msg.duration === "number" ? msg.duration : undefined, channel: msg.artist, thumbnail: msg.artworkUrl });
          } catch {}
        }
      } else playback.handleMessage(raw);
      const t = msg.type === "yt-time" ? msg.t : msg.type === "yt-meta" ? msg.elapsed : undefined;
      const now = Date.now();
      const last = lastSave.current;
      if (isWatchUrl(page) && typeof t === "number" && t >= 1 && (!last || last.url !== page || now - last.at >= 5000)) {
        lastSave.current = { url: page, at: now };
        rememberYoutubeTime(session.current, page, Math.floor(t)).then((s) => {
          if (s) session.current = s;
        });
      }
    } catch {}
  };

  const onBack = () => {
    hideYoutubeSite();
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <Animated.View
      style={[styles.root, revealStyle]}
      pointerEvents={interactive && site.visible ? "auto" : "none"}
      accessibilityElementsHidden={!site.visible}
      importantForAccessibility={site.visible ? "auto" : "no-hide-descendants"}
      testID="yt-site-host"
    >
      {top > 0 ? <View style={{ height: top, backgroundColor: YOUTUBE_CHROME_BG }} testID="yt-site-status-bleed" /> : null}
      <View style={[styles.browse, { top }]}>
        {source ? (
          <WebView<{}>
            key={reloadKey}
            ref={web}
            source={source}
            style={styles.web}
            userAgent={userAgent}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            allowsPictureInPictureMediaPlayback
            allowsAirPlayForMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            injectedJavaScriptBeforeContentLoaded={script}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly
            allowsBackForwardNavigationGestures
            bounces
            decelerationRate="normal"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            hideKeyboardAccessoryView
            {...YOUTUBE_WEBVIEW_PERSISTENCE}
            pullToRefreshEnabled={false}
            setSupportMultipleWindows={false}
            allowsLinkPreview={false}
            webviewDebuggingEnabled={__DEV__}
            onShouldStartLoadWithRequest={(r) =>
              shouldAllowSiteLoad({
                allowedByGuard: shouldAllowBrowserNavigation(r.url),
                navigationType: (r as { navigationType?: string }).navigationType,
                isTopFrame: r.isTopFrame,
                playing: playingNow.current,
              })
            }
            onMessage={(e) => handleMessage(e.nativeEvent.data)}
            onNavigationStateChange={(s) => {
              noteUrl(s.url);
              if (!s.loading && !isWatchUrl(s.url)) rememberYoutubeNav(session.current, s.url, s.title).then((n) => { if (n) session.current = n; });
            }}
            onLoadStart={attachAdBlock}
            onLoadEnd={() => {
              loaded.current = true;
              attachAdBlock();
              if (!youtubeOwnsRemote(getMediaOwner())) inject(MEDIA_SESSION_RELEASE_SCRIPT);
              if (autoplayFirst.current && /\/results/.test(pageUrl.current)) {
                autoplayFirst.current = false;
                inject(FIRST_RESULT_SCRIPT);
              }
              if (pauseAfterLoad.current) {
                pauseAfterLoad.current = false;
                setTimeout(() => inject(youtubeCommand("pause")), 1200);
              }
            }}
            // iOS may kill the page's web-content process (memory): reload the same page (a video at the same time), never in a loop
            // (3 kills within a minute: YouTube home, paused). The app itself never goes down with it.
            onContentProcessDidTerminate={() => {
              const st = getYoutubePlayerState();
              const plan = planCrashRecovery({ url: pageUrl.current, elapsed: elapsed.current, userPaused: st.pausedByUser, log: crashes.current, now: Date.now() });
              crashes.current = plan.log;
              loaded.current = false;
              pauseAfterLoad.current = isWatchUrl(plan.url) && !plan.autoplay;
              pageUrl.current = plan.url || SITE_HOME;
              setSource({ uri: webUri(pageUrl.current) });
              setReloadKey((k) => k + 1);
            }}
          />
        ) : (
          <View style={styles.web} />
        )}
      </View>
      {watching ? (
        <View style={[styles.floatBack, { bottom: back.bottom, right: back.left, width: back.width, height: back.height, borderRadius: back.width / 2 }]} pointerEvents="box-none">
          <AirPlayRouteButton testID="yt-watch-airplay" size={24} tint="#ffffff" activeTint="#2F8CFF" />
        </View>
      ) : null}
      <Pressable
        testID="yt-site-back"
        onPress={onBack}
        style={[styles.floatBack, { bottom: back.bottom, left: back.left, width: back.width, height: back.height, borderRadius: back.width / 2 }]}
        accessibilityRole="button"
        accessibilityLabel="Back to CarVee"
      >
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </Pressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The docked bar, like YouTube's own mobile mini-bar: static thumbnail (never the live video), title on one line, channel under it,
// expand and close. Audio keeps playing in the (invisible) watch page. Its own component: it re-renders only when the song changes,
// never on play / pause / time reports, and the rest of the YouTube screen never re-renders for it.
const barKey = () => {
  const c = getYoutubePlayerState().current;
  return c ? `${c.id}\u0000${c.title ?? ""}\u0000${c.channel ?? ""}\u0000${c.thumbnail ?? ""}` : "";
};
const DockedBar = memo(function DockedBar({ style, onClose }: { style: object; onClose: () => void }) {
  const key = useSyncExternalStore(subscribeYoutubePlayer, barKey, barKey);
  const [id, title, channel, thumb] = key.split("\u0000");
  return (
    <Animated.View style={[styles.bar, { height: MINI_BAR_HEIGHT }, style]} testID="yt-mini-player">
      <Pressable style={styles.barTap} onPress={expandYoutubeWatch} accessibilityRole="button" accessibilityLabel="Open video" testID="yt-mini-tap">
        <Image source={{ uri: thumb || (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : undefined) }} style={styles.barThumb} resizeMode="cover" />
        <View style={styles.barText}>
          <Text numberOfLines={1} style={styles.barTitle}>{title}</Text>
          <Text numberOfLines={1} style={styles.barChannel}>{channel}</Text>
        </View>
      </Pressable>
      <Pressable onPress={expandYoutubeWatch} hitSlop={6} style={styles.barBtn} accessibilityRole="button" accessibilityLabel="Expand video" testID="yt-mini-expand">
        <View style={styles.expandOuter}>
          <View style={styles.expandInner} />
        </View>
      </Pressable>
      <Pressable onPress={onClose} hitSlop={6} style={styles.barBtn} accessibilityRole="button" accessibilityLabel="Close video" testID="yt-mini-close">
        <Ionicons name="close" size={24} color="#f1f1f1" />
      </Pressable>
    </Animated.View>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// BROWSE page: never plays. A tap on a video is handed to the watch page.
function BrowsePage({ userAgent, onNav, onPainted }: { userAgent: string; onNav: (h: number) => void; onPainted: () => void }) {
  const site = useYoutubeSite();
  const web = useRef<WebView<{}>>(null);
  const session = useRef<YoutubeSession | null>(null);
  const autoplayFirst = useRef(site.navAutoplay);
  const pageUrl = useRef(site.initialUrl);
  const [source, setSource] = useState<{ uri: string } | { html: string }>(SPARE_SOURCE);
  const [reloadKey, setReloadKey] = useState(0);

  const inject = (js: string) => {
    try {
      web.current?.injectJavaScript(js);
    } catch {}
  };

  // First load: the last browse page (a watch page is never restored: nothing starts playing by itself when CarVee opens).
  useEffect(() => {
    let cancelled = false;
    loadYoutubeSession().then((s) => {
      if (cancelled) return;
      session.current = s;
      const start = startingYoutubeUrl(s, site.initialUrl);
      const uri = isWatchUrl(start) ? SITE_HOME : start;
      pageUrl.current = uri;
      setSource({ uri: webUri(uri) });
    });
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Someone (voice, library, the watch page's header or a channel link) asked the browse page to show something.
  useEffect(() => {
    if (!site.navNonce) return;
    if (site.navSearch) {
      // The watch page's search icon: open the browse page's own search box (the keyboard opens and the floating video hides).
      inject(OPEN_SEARCH_SCRIPT);
      return;
    }
    if (!site.navUrl || !shouldAllowBrowserNavigation(site.navUrl) || isWatchUrl(site.navUrl)) return;
    autoplayFirst.current = site.navAutoplay;
    inject(siteNavigateScript(site.navUrl));
  }, [site.navNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const script = useMemo(() => leanJs(YOUTUBE_PRECONNECT_SCRIPT + BROWSE_PAGE_SCRIPT + SITE_DARK_BG_SCRIPT + YOUTUBE_OPEN_APP_BLOCK_SCRIPT + ADBLOCK_JS + PAINTED_SCRIPT), []);
  return (
    <WebView<{}>
      key={reloadKey}
      ref={web}
      source={source}
      style={styles.web}
      userAgent={userAgent}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction
      injectedJavaScriptBeforeContentLoaded={script}
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
      // The standard iOS edge swipe goes back inside YouTube's browse history. The CarVee screens under this page have their own
      // swipe-back turned off (app/_layout.tsx), so the two never fight.
      allowsBackForwardNavigationGestures
      bounces
      // Safari's scroll feel (react-native-webview otherwise uses the faster, stickier deceleration).
      decelerationRate="normal"
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      {...YOUTUBE_WEBVIEW_PERSISTENCE}
      pullToRefreshEnabled={false}
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      webviewDebuggingEnabled={__DEV__}
      onShouldStartLoadWithRequest={(r) => {
        if (!shouldAllowBrowserNavigation(r.url)) return false;
        // A whole-page load of a watch URL belongs to the watch page.
        if (r.isTopFrame !== false && isWatchUrl(r.url)) {
          openYoutubeWatch(r.url);
          return false;
        }
        return true;
      }}
      onMessage={(e) => {
        const m = parseSplitMessage(e.nativeEvent.data);
        if (m?.t === "open") openYoutubeWatch(m.url, m.thumb, { title: m.title });
        else if (m?.t === "nav") onNav(m.h);
        else if (m?.t === "painted") onPainted();
        else if (m?.t === "searching") keepSongPlaying(SEARCH_KEEP_MS);
      }}
      onNavigationStateChange={(s) => {
        pageUrl.current = s.url;
        setYoutubeSiteCurrentUrl(s.url);
        if (!s.loading && !isWatchUrl(s.url)) rememberYoutubeNav(session.current, s.url, s.title).then((next) => { if (next) session.current = next; });
      }}
      onLoadStart={attachAdBlock}
      onLoadEnd={() => {
        attachAdBlock();
        if (autoplayFirst.current && /\/results/.test(pageUrl.current)) {
          autoplayFirst.current = false;
          inject(FIRST_RESULT_SCRIPT);
        }
      }}
      onContentProcessDidTerminate={() => {
        setSource({ uri: isWatchUrl(pageUrl.current) ? SITE_HOME : webUri(pageUrl.current) });
        setReloadKey((k) => k + 1);
      }}
    />
  );
}


// ---------------------------------------------------------------------------------------------------------------------
// WATCH page: plays the music. Never leaves a watch page; a new video switches inside it (YouTube's in-page navigation).
function WatchPage({
  userAgent, background, webRef, width, height, onSplit, onMinimize, onPageMessage,
}: {
  userAgent: string;
  background: boolean;
  webRef: { current: WebView<{}> | null };
  width: number;
  height: number;
  onSplit: (raw: string) => boolean;
  onMinimize: () => void;
  onPageMessage: (raw: string) => unknown;
}) {
  const site = useYoutubeSite();
  const session = useRef<YoutubeSession | null>(null);
  const lastSave = useRef<{ url: string; at: number } | null>(null);
  const lastNoted = useRef("");
  const elapsed = useRef(0);
  const pageUrl = useRef(site.watchUrl);
  const crashes = useRef<CrashLog>([]);
  const pauseAfterLoad = useRef(false);
  const firstNonce = useRef(site.watchNonce);
  // Watch slots. A chosen video always opens as a FRESH watch page (measured in WebKit: ~5 s to play vs 10-16 s for YouTube's
  // in-page switch). While it loads, the song that is playing keeps playing in the old slot; the new slot is shown at once.
  // Only when the new video really plays does it take over (lock screen, commands) and the old slot is stopped and removed.
  // At most two watch slots exist, only during a switch.
  const seq = useRef(1);
  const [slots, setSlots] = useState<{ id: number; uri: string; key: number; spare?: boolean }[]>(
    () => (site.watchUrl ? [{ id: 1, uri: site.watchUrl, key: 0 }] : [{ id: 1, uri: SPARE_URI, key: 0, spare: true }]),
  );
  const [shownId, setShownId] = useState(1);
  const audioId = useRef(1);
  const pending = useRef<{ id: number; vid: string; at: number; meta?: string } | null>(null);
  const refs = useRef<Record<number, WebView<{}> | null>>({});
  const [poster, setPoster] = useState(true);
  const shownRef = useRef(1);
  useEffect(() => {
    shownRef.current = shownId;
  }, [shownId]);
  // a new page whose song is heard takes the screen once YouTube has drawn its details (WATCH_READY_SCRIPT) or after 2.6 s
  const revealing = useRef(0);
  const reveal = (id: number) => {
    if (revealing.current !== id) return;
    revealing.current = 0;
    if (audioId.current === id) setShownId(id);
  };
  // A page fades in (250 ms) only once it has painted (YouTube's skeleton or content): never a black / blank page on screen.
  const [painted, setPainted] = useState<Record<number, boolean>>({});
  const paintedRef = useRef<Record<number, boolean>>({});
  const markPainted = (id: number) => {
    paintedRef.current[id] = true;
    setPainted((m) => (m[id] ? m : { ...m, [id]: true }));
  };

  const injectTo = (id: number, js: string) => {
    try {
      refs.current[id]?.injectJavaScript(js);
    } catch {}
  };
  const inject = (js: string) => injectTo(audioId.current, js);
  // A blank preconnect page, only when exactly one watch slot is playing (never a third decoder, never during a switch).
  const ensureSpare = (delayMs = 0) => {
    setTimeout(() => {
      setSlots((s) => {
        if (s.some((x) => x.spare)) return s;
        if (s.filter((x) => !x.spare).length !== 1) return s;
        return [...s, { id: ++seq.current, uri: SPARE_URI, key: 0, spare: true }];
      });
    }, delayMs);
  };
  useEffect(() => {
    setKeepSong((ms) => injectTo(audioId.current, keepPlayingScript(ms)));
    return () => setKeepSong(null);
  });

  useEffect(() => {
    loadYoutubeSession().then((s) => {
      session.current = s;
    });
  }, []);

  // X closed the watch page: keep this WebView as a blank spare so the next first song does not wait for a new process.
  useEffect(() => {
    if (site.watchMounted) return;
    pending.current = null;
    revealing.current = 0;
    paintedRef.current = {};
    setPainted({});
    const keepId = audioId.current;
    setSlots((s) => {
      const keep = s.find((x) => x.id === keepId) ?? s[0];
      if (keep?.spare && s.length === 1) return s;
      const id = keep?.id ?? 1;
      audioId.current = id;
      return [{ id, uri: SPARE_URI, key: 0, spare: true }];
    });
    setShownId(audioId.current);
  }, [site.watchMounted]);

  const promote = (id: number) => {
    const old = audioId.current;
    pending.current = null;
    if (old === id) {
      ensureSpare(400);
      return;
    }
    audioId.current = id;
    webRef.current = refs.current[id] ?? null;
    // crossfade: the new song is playing now; the old one (playing until this moment) fades out over 1.5 s, then stops
    // (the keep-playing guard is switched off first: from here on the old song may stop)
    injectTo(old, keepPlayingScript(0) + FADE_OUT_STOP_SCRIPT);
    // it takes the screen in a single frame once YouTube has drawn its details (never a half-drawn page; 2.5 s at most)
    revealing.current = id;
    injectTo(id, WATCH_READY_SCRIPT);
    setTimeout(() => reveal(id), 2600);
    // the old page goes away once its fade is over (its WebView, its memory and its media session with it), and never before the
    // new page has painted and faded in over it (no black frame); a blank spare page is made ready for the next song
    const drop = (tries: number) => {
      if ((!paintedRef.current[id] || shownRef.current === old) && tries > 0) {
        setTimeout(() => drop(tries - 1), 500);
        return;
      }
      setTimeout(() => {
        setSlots((s) => {
          const next = s.filter((x) => x.id !== old);
          if (!next.some((x) => x.spare) && next.filter((x) => !x.spare).length <= 1) {
            next.push({ id: ++seq.current, uri: SPARE_URI, key: 0, spare: true });
          }
          return next;
        });
      }, 300);
    };
    setTimeout(() => drop(10), 1500);
  };

  // A different video was chosen: open it as a fresh page in a new slot; the old song plays on until the new one starts.
  useEffect(() => {
    if (site.watchNonce === firstNonce.current) return;
    firstNonce.current = site.watchNonce;
    pauseAfterLoad.current = false;
    pageUrl.current = site.watchUrl;
    const spare = slots.find((x) => x.spare);
    const playing = slots.some((x) => !x.spare && x.id === audioId.current);
    // First song (or after X): the pre-warmed spare already has a WebView and open connections; navigate it in place.
    if (spare && !playing) {
      setSlots((s) => s.map((x) => (x.id === spare.id ? { id: x.id, uri: site.watchUrl, key: x.key } : x)));
      return;
    }
    // the song that is playing keeps playing through the new one's loading (until it is really heard, or the 25 s fallback)
    injectTo(audioId.current, keepPlayingScript(LOAD_KEEP_MS));
    // Deep: "feel you're on the same page" (Video Lite, measured at 60 fps: a hard cut at the tap to the page top, black player,
    // the new title and grey bars, header unchanged; the picture comes in later with no fade). The page on screen does exactly
    // that in place (CSS only, its song keeps playing underneath; the new picture shows in the black player ~0.5 s later); the new page loads hidden under it and replaces it in a single
    // frame only once its song is really heard (promote), at the top of the page like this one: black player -> picture.
    if (shownId === audioId.current) injectTo(shownId, skeletonOnScript(site.watchTitle, site.watchThumb || (watchIdOf(site.watchUrl) ? `https://i.ytimg.com/vi/${watchIdOf(site.watchUrl)}/hqdefault.jpg` : "")));
    // the song that is playing keeps playing (full volume) while the new page loads; it fades out only once the new one plays
    const id = spare ? spare.id : ++seq.current;
    pending.current = { id, vid: watchIdOf(site.watchUrl), at: Date.now() };
    setSlots((s) => [...s.filter((x) => x.id === audioId.current), { id, uri: site.watchUrl, key: 0 }]);
  }, [site.watchNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new page that never starts: in the app it takes over after 25 s (the user sees what they picked); locked / in the background
  // the old song keeps playing instead of going silent, and the new page is dropped.
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    const t = setTimeout(() => {
      if (pending.current?.id !== p.id) return;
      if (AppState.currentState === "active") promote(p.id);
      else {
        pending.current = null;
        injectTo(audioId.current, SKELETON_OFF_SCRIPT);
        setShownId(audioId.current);
        setSlots((s) => s.filter((x) => x.id === audioId.current));
      }
    }, 25000);
    return () => clearTimeout(t);
  }, [slots]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!poster) return;
    const t = setTimeout(() => setPoster(false), 6000);
    return () => clearTimeout(t);
  }, [poster]);

  // A page that never reports its paint (old WebKit, an error page) is shown anyway after 4 s.
  useEffect(() => {
    const ids = slots.filter((x) => !x.spare && !painted[x.id]).map((x) => x.id);
    if (!ids.length) return;
    const t = setTimeout(() => ids.forEach(markPainted), 4000);
    return () => clearTimeout(t);
  }, [slots]); // eslint-disable-line react-hooks/exhaustive-deps

  // Left-edge swipe on the full-screen watch page = minimize (the song keeps playing); it can never kill the page.
  const edge = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dx > 10 && Math.abs(g.dy) < 20,
        onPanResponderRelease: (_, g) => {
          if (g.dx > 48 || g.vx > 0.5) onMinimize();
        },
      }),
    [onMinimize],
  );

  const script = useMemo(
    () =>
      leanJs(
      "window.__carveeFresh=true;" +
      (LOCK_SKIP_RELOAD ? "window.__carveeSkipReload=true;" : "") +
      (background ? scopedVisibilityScript(YOUTUBE_VISIBILITY_SCRIPT) : "") +
      scopedVisibilityScript(YOUTUBE_MEDIA_SCRIPT) +
      MEDIA_SESSION_SCRIPT +
      WATCH_PAGE_SCRIPT +
      FADE_SCRIPT +
      AUTONAV_SCRIPT +
      WATCH_QUALITY_SCRIPT +
      YOUTUBE_PRECONNECT_SCRIPT +
      PAINTED_SCRIPT +
      AUDIBLE_SCRIPT +
      KEEP_PLAYING_SCRIPT +
      SITE_DARK_BG_SCRIPT +
      YOUTUBE_OPEN_APP_BLOCK_SCRIPT +
      ADBLOCK_JS),
    [background],
  );

  const handleMessage = (raw: string) => {
    try {
      const msg = parseYoutubePageMessage(raw);
      if (msg?.type === "yt-open" && msg.videoId) {
        // Locked / in the background: never a new WebView (iOS does not let a page created in the background start its sound).
        // The page that is playing changes the song itself, on its own <video>, so the sound and the media session never go idle.
        if (AppState.currentState !== "active") {
          inject(inPageGoScript(msg.videoId, msg.list));
          return;
        }
        // In the app (next button / end of video): a fresh page loads the new one; the old song plays until it starts, then fades
        openYoutubeWatch(`${SITE_HOME}/watch?v=${msg.videoId}${msg.list ? `&list=${msg.list}` : ""}`, "", { user: false, title: msg.title });
        return;
      }
      if (onSplit(raw)) return;
      if (!msg) return;
      const page = typeof msg.url === "string" ? msg.url : pageUrl.current;
      if (msg.type === "yt-meta") {
        if (typeof msg.elapsed === "number") elapsed.current = msg.elapsed;
        // only the new song playing takes the thumbnail away (the old one fading out never does)
        if (msg.playing && poster && !pending.current) setPoster(false);
        if (isWatchUrl(page)) pageUrl.current = page;
        setYoutubeWatchCurrentUrl(page);
        // The store first (it decides whether this page may take the sound), then the lock screen / CarPlay.
        const ok = syncYoutubeFromPage({ videoId: msg.videoId, title: msg.title, artist: msg.artist, artworkUrl: msg.artworkUrl, playing: msg.playing, url: page });
        if (!ok) {
          // Radio (or local) was chosen after YouTube and this page started by itself: it must not play over it.
          inject(youtubeCommand("pause"));
          return;
        }
        onPageMessage(raw);
        if (msg.videoId && lastNoted.current !== msg.videoId && msg.title) {
          lastNoted.current = msg.videoId;
          try {
            noteYoutubeActivity(page, msg.title, { duration: typeof msg.duration === "number" ? msg.duration : undefined, channel: msg.artist, thumbnail: msg.artworkUrl });
          } catch {}
        }
      } else {
        onPageMessage(raw);
      }
      const t = msg.type === "yt-time" ? msg.t : msg.type === "yt-meta" ? msg.elapsed : undefined;
      // eslint-disable-next-line react-hooks/purity -- runs in a WebView message handler, never during render
      const now = Date.now();
      const last = lastSave.current;
      if (typeof t === "number" && t >= 1 && (!last || last.url !== page || now - last.at >= 5000)) {
        lastSave.current = { url: page, at: now };
        rememberYoutubeTime(session.current, page, Math.floor(t)).then((s) => {
          if (s) session.current = s;
        });
      }
    } catch {}
  };

  // Messages per slot: the slot that has the sound drives the store / lock screen; the slot on screen drives the gestures; a new
  // slot takes over the moment its video really plays.
  const onSlotMessage = (id: number, raw: string) => {
    const sm = parseSplitMessage(raw);
    if (sm?.t === "painted") {
      markPainted(id);
      return;
    }
    if (sm?.t === "ready") {
      reveal(id);
      return;
    }
    const p = pending.current;
    if (p && p.id === id) {
      // The new song takes over only once it is really heard (its time is moving), never on "playing" alone: YouTube holds a new
      // video at its start for seconds while it loads, and the old song keeps playing (search, typing, loading) until then.
      if (isAudible(raw, p.vid)) {
        promote(id);
        // its sound comes on just after the old page has dropped its keep-playing guard (iOS: one page's sound stops the other's);
        // in the background / locked at once (no timer: iOS may suspend the app once the old song has stopped)
        if (AppState.currentState !== "active") injectTo(id, UNHOLD_SCRIPT);
        else setTimeout(() => injectTo(id, UNHOLD_SCRIPT), 150);
        if (p.meta) handleMessage(p.meta);
        return;
      }
      const msg = parseYoutubePageMessage(raw);
      if (msg?.type === "yt-meta" && (!p.vid || msg.videoId === p.vid)) {
        p.meta = raw;
        return;
      }
      if (id === shownId && !msg) onSplit(raw);
      return;
    }
    // the page that has the sound (nothing else was playing): its first video is heard at once
    if (isAudible(raw)) {
      injectTo(id, UNHOLD_SCRIPT);
      ensureSpare(400);
      return;
    }
    if (id === audioId.current) {
      if (id !== shownId) {
        // hidden old page: sound and lock screen only (no gestures from a page nobody sees)
        const msg = parseYoutubePageMessage(raw);
        if (msg) handleMessage(raw);
        return;
      }
      handleMessage(raw);
    }
  };

  // the thumbnail cover is for the very first page only (nothing on screen yet); a song change keeps the old screen instead
  const coldStart = !slots.some((x) => !x.spare && x.id !== shownId);
  const posterUri = site.watchThumb || (watchIdOf(site.watchUrl) ? `https://i.ytimg.com/vi/${watchIdOf(site.watchUrl)}/hqdefault.jpg` : "");

  return (
    <View style={{ width, height, backgroundColor: "#000" }}>
      {slots.map((slot) => (
        <SlotLayer key={slot.id} shown={slot.id === shownId} spare={!!slot.spare} visible={slot.id !== shownId || !!painted[slot.id]}>
          <WebView<{}>
            key={slot.key}
            ref={(r) => {
              refs.current[slot.id] = r;
              if (slot.id === audioId.current) webRef.current = r;
            }}
            source={slot.uri === SPARE_URI ? SPARE_SOURCE : { uri: webUri(slot.uri) }}
            style={styles.web}
            userAgent={userAgent}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            allowsPictureInPictureMediaPlayback
            allowsAirPlayForMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            injectedJavaScriptBeforeContentLoaded={slot.uri === SPARE_URI ? SPARE_SCRIPT : script}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly
            // No history gestures here: the edge swipe minimizes. Going "back" can never take the page off the video.
            allowsBackForwardNavigationGestures={false}
            bounces
            decelerationRate="normal"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            hideKeyboardAccessoryView
            {...YOUTUBE_WEBVIEW_PERSISTENCE}
            pullToRefreshEnabled={false}
            setSupportMultipleWindows={false}
            allowsLinkPreview={false}
            webviewDebuggingEnabled={__DEV__}
            onShouldStartLoadWithRequest={(r) => {
              if (!shouldAllowBrowserNavigation(r.url)) return false;
              // Only watch pages load here; anything else (channel, results) is shown by the browse page.
              if (r.isTopFrame !== false && !isWatchUrl(r.url) && !/^(about|blob|data):/i.test(r.url)) {
                if (slot.id === shownId) {
                  browseYoutube(browseUrlForLeave(r.url));
                  onMinimize();
                }
                return false;
              }
              return true;
            }}
            onMessage={(e) => onSlotMessage(slot.id, e.nativeEvent.data)}
            onNavigationStateChange={(s) => {
              if (slot.id === audioId.current && isWatchUrl(s.url)) {
                pageUrl.current = s.url;
                setYoutubeWatchCurrentUrl(s.url);
              }
            }}
            onLoadStart={attachAdBlock}
            onLoadEnd={() => {
              attachAdBlock();
              // a fresh document starts out owning the lock-screen buttons: give them straight back if the radio is the last choice
              if (!youtubeOwnsRemote(getMediaOwner())) injectTo(slot.id, MEDIA_SESSION_RELEASE_SCRIPT);
              if (pauseAfterLoad.current && slot.id === audioId.current) {
                pauseAfterLoad.current = false;
                setTimeout(() => inject(youtubeCommand("pause")), 1200);
              }
            }}
            // iOS may kill a page's web-content process (memory). The playing page reloads the same video at the same time (never in a
            // loop: after 3 kills within a minute it falls back to YouTube home, paused); a new page that dies is simply dropped.
            onContentProcessDidTerminate={() => {
              if (slot.id !== audioId.current) {
                if (pending.current?.id === slot.id) pending.current = null;
                injectTo(audioId.current, SKELETON_OFF_SCRIPT);
                setShownId(audioId.current);
                setSlots((s) => s.filter((x) => x.id !== slot.id));
                return;
              }
              const st = getYoutubePlayerState();
              const plan = planCrashRecovery({ url: pageUrl.current, elapsed: elapsed.current, userPaused: st.pausedByUser, log: crashes.current, now: Date.now() });
              crashes.current = plan.log;
              pauseAfterLoad.current = !plan.autoplay;
              const next = isWatchUrl(plan.url) ? plan.url : pageUrl.current;
              pageUrl.current = next;
              setSlots((s) => s.map((x) => (x.id === slot.id ? { ...x, uri: webUri(next), key: x.key + 1 } : x)));
            }}
          />
        </SlotLayer>
      ))}
      {(poster || !painted[shownId]) && posterUri && coldStart ? <Animated.Image exiting={FadeOut.duration(250)} source={{ uri: posterUri }} style={[styles.poster, { top: WATCH_PLAYER_TOP, width, height: Math.round((width * 9) / 16) }]} resizeMode="cover" testID="yt-watch-poster" pointerEvents="none" /> : null}
      {site.mode === "watch" ? <View testID="yt-watch-edge" style={styles.edge} {...edge.panHandlers} /> : null}
    </View>
  );
}

// One watch slot. The slot on screen fades in over 250 ms once its page has painted (until then the page under it stays visible);
// slots under it are never transparent (WebKit keeps a page in the window playing). Opacity only, on the UI thread.
function SlotLayer({ shown, spare, visible, children }: { shown: boolean; spare: boolean; visible: boolean; children: React.ReactNode }) {
  const o = useSharedValue(visible ? 1 : 0.01);
  useEffect(() => {
    o.set(visible ? withTiming(1, { duration: 250, easing: Easing.out(Easing.quad) }) : 0.01);
  }, [visible, o]);
  const fade = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, shown ? styles.slotShown : spare ? styles.slotSpare : styles.slotHidden, fade]} pointerEvents={shown ? "auto" : "none"}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, zIndex: 45, backgroundColor: YOUTUBE_CHROME_BG },
  browse: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: YOUTUBE_CHROME_BG },
  web: { flex: 1, backgroundColor: YOUTUBE_CHROME_BG },
  // A slot that only plays sound sits underneath, fully covered (never transparent: WebKit keeps a page in the window playing).
  slotShown: { zIndex: 2 },
  slotHidden: { zIndex: 1 },
  slotSpare: { zIndex: 0 },
  // Origin matches MINI_DOCK_MOTION + miniDockFrame (visual box lerps from the player to the bar thumbnail).
  watch: { position: "absolute", left: 0, overflow: "hidden", backgroundColor: "#000", transformOrigin: MINI_DOCK_MOTION.origin },
  // Pre-warmed spare before a video is open: in the window (so WebKit starts the process) but invisible and not covering browse.
  watchWarm: { opacity: 0, width: 1, height: 1, overflow: "hidden" },
  poster: { position: "absolute", left: 0 },
  edge: { position: "absolute", left: 0, top: 120, bottom: 0, width: 20 },
  // The docked bar, styled like YouTube's own (and Video Lite's): dark, full width, hairline on top, thumbnail at the left.
  bar: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", backgroundColor: YOUTUBE_CHROME_BG, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.15)" },
  barTap: { flex: 1, flexDirection: "row", alignItems: "center", height: "100%" },
  barThumb: { width: Math.round((MINI_BAR_HEIGHT * 16) / 9), height: MINI_BAR_HEIGHT, backgroundColor: "#000" },
  barText: { flex: 1, paddingHorizontal: 12, justifyContent: "center" },
  barTitle: { color: "#f1f1f1", fontSize: 14, fontWeight: "500" },
  barChannel: { color: "#aaaaaa", fontSize: 12, marginTop: 2 },
  barBtn: { width: 48, height: MINI_BAR_HEIGHT, alignItems: "center", justifyContent: "center" },
  // YouTube's "expand" mark: an outlined screen with a filled corner
  expandOuter: { width: 22, height: 17, borderWidth: 2, borderColor: "#f1f1f1", borderRadius: 2.5, alignItems: "flex-end", justifyContent: "flex-end" },
  expandInner: { width: 11, height: 8, backgroundColor: "#f1f1f1", borderTopLeftRadius: 1.5, marginRight: -2, marginBottom: -2, borderBottomRightRadius: 2.5 },
  floatBack: { position: "absolute", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  // Top-right of the playing video (just under YouTube's 48 pt header), not over the chips below or the docked bar.
  watchAirPlay: { position: "absolute", top: WATCH_PLAYER_TOP + 10, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)", zIndex: 5 },
});
