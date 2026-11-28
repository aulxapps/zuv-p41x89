// Pure lock-screen / Control Center / CarPlay remote-command policy (unit-tested with `node --test`).
// One owner at a time: the native CarPlay player when it has an item, otherwise the phone's JS player.

export type RemoteCommandOwnerState = {
  nativeHasItem: boolean;
  jsActive: boolean;
  nativeLive: boolean;
  jsLive: boolean;
  nativeHasNext: boolean;
  nativeHasPrevious: boolean;
  jsHasNext: boolean;
  jsHasPrevious: boolean;
};

export type RemoteCommandEnables = {
  play: boolean;
  pause: boolean;
  toggle: boolean;
  next: boolean;
  previous: boolean;
  seekPosition: boolean;
  /** 10-second skip (back 10 s / forward 10 s). On for any seekable item: YouTube and seekable native video; never live radio. */
  skip: boolean;
  shuffle: boolean;
  repeat: boolean;
};

export function remoteCommandEnables(state: RemoteCommandOwnerState): RemoteCommandEnables {
  const native = state.nativeHasItem;
  const js = !native && state.jsActive;
  const owned = native || js;
  const live = native ? state.nativeLive : state.jsLive;
  const seek = owned && !live;
  return {
    play: owned,
    pause: owned,
    toggle: owned,
    next: native ? state.nativeHasNext : js && state.jsHasNext,
    previous: native ? state.nativeHasPrevious : js && state.jsHasPrevious,
    seekPosition: seek,
    // Deep: the lock screen shows back 10 s / forward 10 s for YouTube (seeking inside the song works while locked). iOS shows
    // the skip buttons instead of Next / Previous when skip is on; Next / Previous stay ENABLED so car steering-wheel, Bluetooth
    // and headphone next / previous presses (which only send next / previous track) still change the song. Live radio: no skip.
    skip: seek,
    shuffle: native && !state.nativeLive,
    repeat: native && !state.nativeLive,
  };
}
