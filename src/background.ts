import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

import { API_BASE } from "@/src/api";
import { isPlaybackCommand, nowPlayingPayload, parseRemoteEvent, shouldResumeAfterInterruption, youtubeBackgroundEnabled, type JSRemoteEvent } from "@/src/background-core";
import { publishNowPlaying } from "@/src/now-playing-store";

// Bridge to the native ZuviaMedia module for background playback (audio session, interruptions, lock-screen play/pause
// for JS-driven players). Null on web / builds without the module: everything here then does nothing.
type NativeBg = {
  activateAudioSession?(): boolean;
  activateRadioAudioSession?(): boolean;
  setJSPlayerActive?(active: boolean): void;
  setJSNowPlaying?(json: string): void;
  holdTrackSwitch?(): void;
  setYoutubeAdBlock?(rules: string, enabled: boolean): void;
  setPhoneQueue?(hasPrevious: boolean, hasNext: boolean): void;
  playRadio?(json: string): void;
  stopNativePlayback?(): void;
  toggleNativePlayback?(): void;
  advanceNativePlayback?(step: number): void;
  addListener?(event: string, cb: (e: any) => void): { remove(): void };
};
const Native = Platform.OS === "ios" ? requireOptionalNativeModule<NativeBg>("ZuviaMedia") : null;

const BUILD_FLAG = process.env.EXPO_PUBLIC_YOUTUBE_BACKGROUND;

// One switch for YouTube background playback: the build flag, overridden by the server flag when it answers.
let remoteFlag: boolean | null = null;
let remoteLoaded = false;
export function youtubeBackgroundNow(): boolean {
  return youtubeBackgroundEnabled(BUILD_FLAG, remoteFlag);
}
async function loadRemoteFlag() {
  if (remoteLoaded || !API_BASE) return;
  remoteLoaded = true;
  try {
    const r = await fetch(`${API_BASE}/api/flags`, { headers: { Accept: "application/json" } });
    if (!r.ok) return;
    const j = await r.json();
    if (typeof j?.youtubeBackground === "boolean") remoteFlag = j.youtubeBackground;
  } catch {}
}
export function useYoutubeBackground(): boolean {
  const [on, setOn] = useState(youtubeBackgroundNow());
  useEffect(() => {
    let alive = true;
    loadRemoteFlag().then(() => alive && setOn(youtubeBackgroundNow()));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}

// Playback audio session, active before playback starts (safe to call repeatedly).
export function activateAudioSession(): boolean {
  try {
    return !!Native?.activateAudioSession?.();
  } catch {
    return false;
  }
}

// Audio-only live streams: `.playback` + `.default`. Do not use the video/YouTube `.moviePlayback` session.
export function activateRadioAudioSession(): boolean {
  try {
    if (Native?.activateRadioAudioSession) return !!Native.activateRadioAudioSession();
    return activateAudioSession();
  } catch {
    return false;
  }
}

export function setJSPlayerActive(active: boolean) {
  try {
    Native?.setJSPlayerActive?.(active);
  } catch {}
}

/** Next / previous while locked: keep the app and its pages awake until the next song really plays (native, ~12 s at most). */
export function holdTrackSwitch() {
  try {
    Native?.holdTrackSwitch?.();
  } catch {}
}

export function setJSNowPlaying(p: { title?: string; artist?: string; artworkUrl?: string; playing: boolean; rate?: number; elapsed?: number; duration?: number; live?: boolean; userPaused?: boolean }) {
  publishNowPlaying(p);
  try {
    Native?.setJSNowPlaying?.(nowPlayingPayload(p));
  } catch {}
}

// YouTube pages: attach (or remove) the native ad / tracker rule list. Cheap to call on every page load: native compiles once and
// attaches once per WebView, and only to WebViews showing youtube.com.
export function applyYoutubeAdBlock(rules: string, enabled: boolean) {
  try {
    Native?.setYoutubeAdBlock?.(rules, enabled);
  } catch {}
}

// Enable lock-screen / CarPlay next and previous while a JS player (YouTube, live radio) is active.
export function setJSRemoteQueue(hasPrevious: boolean, hasNext: boolean) {
  try {
    Native?.setPhoneQueue?.(hasPrevious, hasNext);
  } catch {}
}

// Lock screen / Control Center / steering wheel play + pause for the JS player that is active.
export function onRemotePlayback(cb: (command: "play" | "pause") => void): () => void {
  try {
    const sub = Native?.addListener?.("onRemoteCommand", (e: { command: string }) => isPlaybackCommand(e.command) && cb(e.command));
    return () => sub?.remove();
  } catch {
    return () => {};
  }
}

// JS-side listeners for lock-screen commands and on-device Hey CarVee transport (pause/next/…).
const jsRemoteHandlers = new Set<(event: JSRemoteEvent) => void>();

// Play, pause, next, previous, seek and skip from the lock screen, Control Center or CarPlay, for the active JS player.
export function onJSRemoteCommand(cb: (event: JSRemoteEvent) => void): () => void {
  jsRemoteHandlers.add(cb);
  try {
    const sub = Native?.addListener?.("onRemoteCommand", (e: { command: string; position?: number; delta?: number }) => {
      const ev = parseRemoteEvent(e);
      if (ev) cb(ev);
    });
    return () => {
      jsRemoteHandlers.delete(cb);
      sub?.remove();
    };
  } catch {
    return () => {
      jsRemoteHandlers.delete(cb);
    };
  }
}

/** Issue a transport command to the active JS player (YouTube or radio) if one is mounted. */
export function dispatchJSRemoteCommand(command: JSRemoteEvent["command"]): boolean {
  const ev = parseRemoteEvent({ command });
  if (!ev || jsRemoteHandlers.size === 0) return false;
  jsRemoteHandlers.forEach((cb) => {
    try {
      cb(ev);
    } catch {}
  });
  return true;
}

// The car's own player (a CarPlay station) started something: the phone's players stand down instead of playing
// underneath it. Returns an unsubscribe.

export function canPlayNativeRadio(): boolean {
  return typeof Native?.playRadio === "function";
}

export function playNativeRadio(item: object, queue?: object[]): boolean {
  if (typeof Native?.playRadio !== "function") return false;
  try {
    const payload = queue && queue.length ? JSON.stringify({ item, queue }) : JSON.stringify(item);
    Native.playRadio(payload);
    return true;
  } catch {
    return false;
  }
}

export function stopNativePlayback() {
  try {
    Native?.stopNativePlayback?.();
  } catch {}
}

export function toggleNativePlayback() {
  try {
    Native?.toggleNativePlayback?.();
  } catch {}
}

export function advanceNativePlayback(step: number) {
  try {
    Native?.advanceNativePlayback?.(step);
  } catch {}
}

export function onNativePlayback(cb: (e: {
  stopped?: boolean;
  playing?: boolean;
  title?: string;
  subtitle?: string;
  url?: string;
  thumbnail?: string;
  id?: string;
  radio?: boolean;
  failed?: boolean;
  buffering?: boolean;
}) => void): () => void {
  try {
    const sub = Native?.addListener?.("onNativePlayback", (e) => cb(e || {}));
    return () => { try { sub?.remove(); } catch {} };
  } catch {
    return () => {};
  }
}

export function onCarPlaybackStarted(cb: () => void): () => void {
  try {
    const sub = Native?.addListener?.("onCarPlaybackStarted", () => cb());
    return () => sub?.remove();
  } catch {
    return () => {};
  }
}

// A station the car started, as JSON, so the phone can add it to the shared Recently Played list. Returns an unsubscribe.
export function onCarRadioPlayed(cb: (stationJson: string) => void): () => void {
  try {
    const sub = Native?.addListener?.("onCarRadioPlayed", (e: { station?: string }) => {
      if (typeof e?.station === "string") cb(e.station);
    });
    return () => sub?.remove();
  } catch {
    return () => {};
  }
}

// Call / Siri / alarm interruption ended and the system says playback may resume. `wasPlaying` is read when it fires.
export function onInterruptionResume(wasPlaying: () => boolean, resume: () => void): () => void {
  try {
    const sub = Native?.addListener?.("onAudioInterruption", (e: { type: string; shouldResume?: boolean }) => {
      if (shouldResumeAfterInterruption(e, wasPlaying())) resume();
    });
    return () => sub?.remove();
  } catch {
    return () => {};
  }
}

// Raw interruption events (began / ended).
export function onAudioInterruption(cb: (e: { type: string; shouldResume?: boolean }) => void): () => void {
  try {
    const sub = Native?.addListener?.("onAudioInterruption", cb);
    return () => sub?.remove();
  } catch {
    return () => {};
  }
}
