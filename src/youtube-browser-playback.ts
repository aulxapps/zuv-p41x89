import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import type { WebView } from "react-native-webview";

import {
  activateAudioSession,
  holdTrackSwitch,
  onCarPlaybackStarted,
  onInterruptionResume,
  onJSRemoteCommand,
  setJSNowPlaying,
  setJSPlayerActive,
  setJSRemoteQueue,
} from "@/src/background";
import { YOUTUBE_RESUME_PLAY_SCRIPT } from "@/src/background-core";
import { YOUTUBE_RESYNC_SCRIPT, nowPlayingAfterSkip } from "@/src/youtube-playback-truth";
import { isYoutubeUrl } from "@/src/youtube-session-core";
import { getYoutubePlayerState, pauseYoutubePlayer, resumeYoutubePlayer, yieldYoutubeToOtherMedia, youtubeMayTakeOver } from "@/src/youtube-player-store";
import { getMediaOwner, onMediaOwnerChange } from "@/src/media-exclusive";
import { MEDIA_SESSION_CLAIM_SCRIPT, MEDIA_SESSION_RELEASE_SCRIPT } from "@/src/youtube-split-core";
import {
  createYoutubeMetaGate,
  parseYoutubePageMessage,
  youtubeCommand,
  youtubeRemoteSeekByCommand,
  youtubeSeekCommand,
} from "@/src/youtube-page-core";

type WebRef = { current: WebView<{}> | null };
export type YoutubeTransport = { onNext?: () => void; onPrevious?: () => void };

/** Lock screen / wheel / CarPlay buttons reach YouTube only while YouTube is the media chosen last (never while radio plays). */
export function youtubeOwnsRemote(owner: string | null): boolean {
  return owner === null || owner === "youtube";
}

type MetaRef = { current: { title: string; artist: string; artworkUrl: string; elapsed: number; duration: number; rate: number } };

// The song that was playing stops at a skip: stop the lock-screen clock where it is (rate 0) until the new one really plays.
function stopLockScreenClock(gate: ReturnType<typeof createYoutubeMetaGate>, meta: MetaRef) {
  const at = gate.freeze(Date.now());
  const m = meta.current;
  if (at === null || !m.title) return;
  meta.current = { ...m, elapsed: 0, duration: 0, rate: 0 };
  setJSNowPlaying(nowPlayingAfterSkip(m));
}

// Lock-screen / Control Center / CarPlay Now Playing for the m.youtube.com WebView. Publishes title, channel and
// artwork, and forwards play / pause / next / previous / seek into the page player. Does nothing on other sites.
export function useYoutubeBrowserPlayback(web: WebRef, enabled: boolean, url: string, transport?: YoutubeTransport) {
  const playing = useRef(false);
  const transportRef = useRef(transport);
  useEffect(() => {
    transportRef.current = transport;
  }, [transport]);
  const meta = useRef({ title: "", artist: "", artworkUrl: "", elapsed: 0, duration: 0, rate: 0 });
  const gate = useRef(createYoutubeMetaGate());
  const active = enabled && isYoutubeUrl(url);

  useEffect(() => {
    gate.current.reset();
    if (!active) {
      if (!getYoutubePlayerState().current) setJSPlayerActive(false);
      return;
    }
    activateAudioSession();
    setJSPlayerActive(true);
    setJSRemoteQueue(true, true);
    const inject = (js: string) => {
      try {
        web.current?.injectJavaScript(js);
      } catch {}
    };
    const offRemote = onJSRemoteCommand((e) => {
      // Radio (or local media) was chosen after YouTube: its buttons are not ours, or both would act on one press.
      if (!youtubeOwnsRemote(getMediaOwner())) return;
      // play / pause also go through the shared store so "paused by the user" is remembered (nothing resumes it behind their back).
      if (e.command === "play") { inject(youtubeCommand("play")); resumeYoutubePlayer(); }
      else if (e.command === "pause") { inject(youtubeCommand("pause")); pauseYoutubePlayer(); }
      // Next / previous switch seamlessly (the host pre-loads the new video; the current song plays until it starts).
      // The song that was playing stops at this press: the lock-screen clock stops with it (rate 0) and only runs again when the
      // new video's <video> really plays (its "playing" event), so it can never tick over silence.
      else if (e.command === "next" || e.command === "previous") {
        stopLockScreenClock(gate.current, meta);
        const t = transportRef.current;
        if (e.command === "next") { if (t?.onNext) t.onNext(); else inject(youtubeCommand("next")); }
        else if (t?.onPrevious) t.onPrevious(); else inject(youtubeCommand("prev"));
      }
      else if (e.command === "seek" && typeof e.position === "number") inject(youtubeSeekCommand(e.position));
      else if (e.command === "seekBy" && typeof e.delta === "number") inject(youtubeRemoteSeekByCommand(e.delta));
    });
    // The car started its own station: pause the page so YouTube does not play underneath it.
    // Last chosen wins: the car started its own station, so YouTube yields (and a late "playing" report cannot undo that).
    const offCar = onCarPlaybackStarted(() => { inject(youtubeCommand("pause")); yieldYoutubeToOtherMedia(); });
    const offInterrupt = onInterruptionResume(
      () => playing.current,
      () => {
        activateAudioSession();
        inject(youtubeCommand("play"));
      },
    );
    const onApp = (state: AppStateStatus) => {
      // Never pause on lock / background. Do not re-configure the audio session here: doing
      // that mid-play causes a dropout and a volume dip. Native keepJsPlaybackAlive also
      // injects play-if-paused; this is a single JS-side complement, not a retry spray.
      if ((state === "background" || state === "inactive") && playing.current) {
        inject(YOUTUBE_RESUME_PLAY_SCRIPT);
      }
      // Back in the app: the page reports what its <video> is really doing (and starts a skipped-to song that iOS held back),
      // so the lock screen, the watch page and the bar all show the same song at the same position.
      if (state === "active") {
        gate.current.reset();
        inject(YOUTUBE_RESYNC_SCRIPT);
      }
    };
    const sub = AppState.addEventListener("change", onApp);
    // YouTube took over from radio / local: stopping those switched the native "JS player" off and cleared the lock screen.
    // Claim it back (after their stop, which is queued first) and show the current song again.
    // Radio / local media chosen after YouTube: the page also lets go of WebKit's own lock-screen buttons, so next / previous can
    // only ever reach the radio. They come back when YouTube is chosen again.
    if (!youtubeOwnsRemote(getMediaOwner())) inject(MEDIA_SESSION_RELEASE_SCRIPT);
    const offOwner = onMediaOwnerChange((owner) => {
      if (!youtubeOwnsRemote(owner)) {
        inject(MEDIA_SESSION_RELEASE_SCRIPT);
        return;
      }
      inject(MEDIA_SESSION_CLAIM_SCRIPT);
      setJSPlayerActive(true);
      setJSRemoteQueue(true, true);
      gate.current.reset();
      const m = meta.current;
      if (m.title) setJSNowPlaying({ title: m.title, artist: m.artist || "YouTube", artworkUrl: m.artworkUrl, playing: true, rate: m.rate, elapsed: m.elapsed, duration: m.duration });
    });
    return () => {
      offOwner();
      offRemote();
      offCar();
      offInterrupt();
      sub.remove();
      if (!getYoutubePlayerState().current) setJSPlayerActive(false);
    };
  }, [active, web]);

  const publish = (next: Partial<typeof meta.current> & { playing?: boolean }) => {
    meta.current = { ...meta.current, ...next };
    const m = meta.current;
    setJSNowPlaying({
      title: m.title,
      artist: m.artist || "YouTube",
      artworkUrl: m.artworkUrl,
      playing: next.playing ?? playing.current,
      rate: m.rate,
      elapsed: m.elapsed,
      duration: m.duration,
    });
  };

  return {
    /** Hand-over to a newly chosen video: the lock screen / CarPlay switch at once (no confirm delay), with the new song. */
    handover(m: { title?: string; artist?: string; artworkUrl?: string; elapsed?: number; duration?: number }) {
      if (!active) return;
      playing.current = true;
      gate.current.reset();
      // Chosen, not yet heard: the clock waits (rate 0) for the page's "playing" report.
      const next = { title: m.title ?? "", artist: m.artist ?? "", artworkUrl: m.artworkUrl, elapsed: m.elapsed ?? 0, duration: m.duration ?? 0, rate: 0, playing: true };
      if (next.title.trim()) gate.current.accept(next, Date.now());
      publish(next);
    },
    handleMessage(raw: string): ReturnType<typeof parseYoutubePageMessage> {
      const msg = parseYoutubePageMessage(raw);
      if (!msg || !active) return msg;
      if (msg.type === "yt-remote") {
        // Lock-screen play / pause delivered by WebKit to the page (it has already paused / played): the store, native's keep-alive
        // and the lock screen follow at once. A deliberate pause is never undone by a keep-alive or a retry.
        if (!youtubeOwnsRemote(getMediaOwner())) return msg;
        if (msg.ev === "pause") {
          playing.current = false;
          pauseYoutubePlayer();
          meta.current = { ...meta.current, rate: 0 };
          setJSNowPlaying({ title: meta.current.title, artist: meta.current.artist || "YouTube", artworkUrl: meta.current.artworkUrl, playing: false, rate: 0, elapsed: meta.current.elapsed, duration: meta.current.duration, userPaused: true });
        } else {
          resumeYoutubePlayer();
        }
        return msg;
      }
      if (msg.type === "yt-skip") {
        // Next / previous reached the page itself (WebKit can deliver the lock-screen buttons straight to it).
        if (!youtubeOwnsRemote(getMediaOwner())) return msg;
        stopLockScreenClock(gate.current, meta);
        holdTrackSwitch();
        return msg;
      }
      if (msg.type === "yt-meta") {
        // A page playing that the user did not choose (radio was chosen after YouTube) never reaches the lock screen / CarPlay:
        // the native side would read a new "playing" title as the user switching to YouTube and stop the station.
        if (msg.playing && !youtubeMayTakeOver()) return msg;
        if (typeof msg.playing === "boolean") playing.current = msg.playing;
        // Title, channel and thumbnail follow the video that is playing (they change with every track). The page
        // reports each second; only a change worth showing goes on to the car and the lock screen.
        const next = {
          title: msg.title ?? "",
          artist: msg.artist ?? "",
          artworkUrl: msg.artworkUrl,
          elapsed: msg.elapsed ?? 0,
          duration: msg.duration ?? 0,
          rate: typeof msg.rate === "number" ? msg.rate : playing.current ? 1 : 0,
          playing: playing.current,
        };
        const d = gate.current.accept(next, Date.now(), msg.ev);
        if (d === true) publish(next);
        else if (d) publish({ playing: d.playing, rate: d.rate, elapsed: d.elapsed });
      }
      return msg;
    },
  };
}
