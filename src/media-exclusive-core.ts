// Pure exclusive-media rules: only one source may make sound. Starting YouTube,
// Live Radio or Local audio must stop the others first, whether the request
// came from the phone or from CarPlay.

export type MediaSource = "youtube" | "radio" | "local";

export type ExclusiveStop = {
  stopYoutube: boolean;
  stopRadio: boolean;
  stopLocal: boolean;
};

export function stopsForExclusiveStart(starting: MediaSource): ExclusiveStop {
  return {
    stopYoutube: starting !== "youtube",
    stopRadio: starting !== "radio",
    stopLocal: starting !== "local",
  };
}

// A car-started station must replace phone Live Radio in the same native player
// immediately. Depending on a JS event is not enough: JS may be suspended while
// CarPlay is in the foreground, which is how two stations could play at once.
export function radioUsesSharedNativePlayer(hasNativePlayRadio: boolean): boolean {
  return hasNativePlayRadio;
}

// The shared native player (CarVeePlayer) posts "native started" for EVERY station it begins, including one the phone
// itself just asked it to play. Phone radio must therefore never answer that event with a full stop: on iOS that stop
// goes to the same native player and kills the station that was just started (1.0.5 builds 136-139: Live Radio
// connected, flashed the mini-player and went silent). Only leftover phone-side audio (expo-audio / WebView fallback)
// stands down; the native player keeps playing.
export type NativeStartAction = "keep-native" | "stop-phone-radio";
export function phoneRadioOnNativeStart(input: { hasSharedNativePlayer: boolean }): NativeStartAction {
  return input.hasSharedNativePlayer ? "keep-native" : "stop-phone-radio";
}
