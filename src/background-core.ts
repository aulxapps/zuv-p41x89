// Pure logic for background playback (no React Native imports, unit-tested with `node --test`).

// ------------------------------------------------------------------------------------------------------------------
// YOUTUBE BACKGROUND PLAYBACK  (owner's explicit decision, 12 Nov 2026 — see docs/YOUTUBE_BACKGROUND.md)
//
// YouTube's API Services Developer Policies prohibit features that "play content ... from a background player, meaning a
// player that is not displayed in the page, tab, or screen that the user is viewing". Keeping the embed playing with the
// phone locked is therefore against those policies and can lead to API access being revoked and to App Store action.
// CarVee's owner was told this and chose to ship it anyway behind ONE switch:
//   * build flag   EXPO_PUBLIC_YOUTUBE_BACKGROUND=false  (anything else = on)
//   * remote flag  GET {API}/api/flags -> { "youtubeBackground": false }  (takes precedence when reachable)
// Only the official YouTube iframe player is used: no stream extraction, no download, no ad blocking, no DRM work.
// ------------------------------------------------------------------------------------------------------------------

// The remote value wins when the server sent a boolean; otherwise the build flag (default ON).
export function youtubeBackgroundEnabled(buildFlag: string | undefined, remote?: boolean | null): boolean {
  if (typeof remote === "boolean") return remote;
  const v = (buildFlag ?? "").trim().toLowerCase();
  return !(v === "false" || v === "0" || v === "off" || v === "no");
}

// Runs in every frame of the YouTube player page (WKUserScript at document start, all frames), so the page and the YouTube
// iframe both keep believing they are visible when the app is backgrounded or the screen is locked: no pause on
// `visibilitychange`. Also ignores HTMLMediaElement.pause() from the page unless the user just touched it; our own pauses go
// through __carveeAllowPause (lock-screen / remote command / another medium taking over). It changes no YouTube content, ads, or streams.
export const YOUTUBE_VISIBILITY_SCRIPT = `(function(){try{
var d=document;
function def(o,k,v){try{Object.defineProperty(o,k,{configurable:true,enumerable:true,get:function(){return v},set:function(){}})}catch(e){}}
function lockVis(){
  try{def(Document.prototype,'hidden',false);def(Document.prototype,'webkitHidden',false);def(Document.prototype,'visibilityState','visible');def(Document.prototype,'webkitVisibilityState','visible')}catch(e){}
  def(d,'hidden',false);def(d,'webkitHidden',false);def(d,'visibilityState','visible');def(d,'webkitVisibilityState','visible');
}
// The REAL page visibility (read before it is masked below). iOS WebKit itself pauses a playing <video> with sound when the app
// goes to the background / the phone locks (its "EnteringBackground" / "SuspendedUnderLock" media interruption; not a JS pause(),
// so the guard below cannot block it) and can do the same around unlock. Such a pause, within 2 s of the page really turning
// hidden or visible, is undone at once from the pause event itself (no timer), instead of waiting for the app's resume retries.
var visDesc=null;try{visDesc=Object.getOwnPropertyDescriptor(Document.prototype,'hidden')}catch(e){}
function realHidden(){try{return !!(visDesc&&visDesc.get&&visDesc.get.call(d))}catch(e){return false}}
var wasHidden=realHidden(),visAt=0,gapAt=0,gapV=null;
function unpause(v){try{if(!v||!v.paused||v.ended||!v.currentSrc||v.readyState<2||window.__carveeAllowPause===true||window.__carveeDragging||window.__carveeStandby===true)return;var r=v.play();if(r&&r.catch)r.catch(function(){})}catch(e){}}
window.__carveeRealHidden=realHidden;
function visMoved(){var h=realHidden();if(h===wasHidden)return;wasHidden=h;visAt=Date.now();try{window.__carveeOnVis&&window.__carveeOnVis(h)}catch(x){}if(gapV&&visAt-gapAt<1500){var v=gapV;gapV=null;unpause(v)}}
d.addEventListener('pause',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||v.ended||window.__carveeAllowPause===true)return;visMoved();var n=Date.now();if(n-visAt<2000){gapV=null;unpause(v)}else{gapAt=n;gapV=v}}catch(x){}},true);
lockVis();
var stop=function(e){try{if(e.type==='visibilitychange'||e.type==='webkitvisibilitychange'||e.type==='pagehide'||e.type==='pageshow')visMoved()}catch(x){}try{lockVis()}catch(x){}e.stopImmediatePropagation()};
['visibilitychange','webkitvisibilitychange','pagehide','pageshow','blur','freeze','resume'].forEach(function(n){window.addEventListener(n,stop,true);d.addEventListener(n,stop,true)});
try{d.hasFocus=function(){return true}}catch(e){}
try{
  var Media=(window.HTMLMediaElement||(typeof HTMLMediaElement!=='undefined'?HTMLMediaElement:null));
  var proto=Media&&Media.prototype;
  if(proto&&!proto.__carveePauseHook){
    var orig=proto.pause;
    // The page must never stop the song by itself (visibilitychange / pagehide / "still watching?" / lifecycle freeze). Only
    // a real touch on the page in the last 0.8 s, or our own explicit pause (lock screen, car, radio taking over), may pause.
    // Blocking BEFORE the pause happens, rather than resuming after it, is what avoids a gap when the phone locks.
    var lastTouch=0;
    // Only a touch ON THE PLAYER (its controls, YouTube's mini-player, the video) counts: tapping search, the header or the page
    // around it never lets YouTube stop the song (build 142: a tap on search paused the song through this window).
    var touched=function(e){try{var t=e&&e.target;if(t&&t.closest&&!t.closest('#player-container-id,#player,#movie_player,.html5-video-player,ytm-miniplayer,ytm-mini-player,video'))return}catch(x){}lastTouch=Date.now()};
    ['touchstart','touchend','pointerdown','pointerup','mousedown','click'].forEach(function(n){try{window.addEventListener(n,touched,{capture:true,passive:true})}catch(e){}});
    proto.pause=function(){
      if(window.__carveeAllowPause)return orig.apply(this,arguments);
      // A swipe-down on the video is never a pause: nothing of the page may pause while it is being dragged (and just after).
      if(window.__carveeDragging)return;
      // The user paused in the page: remember it, so nothing (lock, background, the resume safety net) restarts the song.
      if(Date.now()-lastTouch<800){window.__carveeAllowPause=true;return orig.apply(this,arguments)}
      return;
    };
    // Playing again (the user pressed play, or YouTube's own mini-player / autoplay started a video): page pauses are blocked once more,
    // so a pause the user made earlier can never leave the lock-gap protection switched off.
    try{document.addEventListener('playing',function(){window.__carveeAllowPause=false},true)}catch(e){}
    // CarVee's own scripts (e.g. stopping a muted inline preview in the feed) may still pause for real.
    proto.__carveeRealPause=orig;
    proto.__carveePauseHook=true;
  }
}catch(e){}
}catch(e){}})();true;`;

// Injected from native on lock / background: mark the page as backgrounded and resume only if the
// player actually paused. Calling play() on an already-playing element (or re-setting the audio
// session) is what caused a gap and a volume dip when the phone locked.
export const YOUTUBE_RESUME_PLAY_SCRIPT = `(function(){try{
if(window.__carveeAllowPause===true||window.__carveeStandby===true)return;
window.__carveeBackground=true;
if(window.__carveeAllowPause!==true)window.__carveeAllowPause=false;
var v=document.querySelector('video');
if(v){
  if(v.muted)v.muted=false;
  if(v.paused&&!v.ended){var r=v.play();if(r&&r.catch)r.catch(function(){})}
}else if(window.__carveeYt&&window.__carveeYt.play){
  window.__carveeYt.play();
}else if(window.ytp&&window.ytp.playVideo){
  window.ytp.playVideo();
}else if(window.movie_player&&window.movie_player.playVideo){
  window.movie_player.playVideo();
}
}catch(e){}})();true;`;

// What to do when the system tells us an audio interruption (call, Siri, alarm) ended.
export function shouldResumeAfterInterruption(ev: { type: string; shouldResume?: boolean }, wasPlaying: boolean): boolean {
  return ev.type === "ended" && ev.shouldResume === true && wasPlaying;
}

export type RemoteCommand = "next" | "previous" | "play" | "pause" | "seek" | "seekBy";
export const isQueueCommand = (c: string): c is "next" | "previous" => c === "next" || c === "previous";
export const isPlaybackCommand = (c: string): c is "play" | "pause" => c === "play" || c === "pause";
export const isSeekCommand = (c: string): c is "seek" | "seekBy" => c === "seek" || c === "seekBy";

export type JSRemoteEvent = { command: RemoteCommand; position?: number; delta?: number };

export function parseRemoteEvent(e: { command?: string; position?: number; delta?: number } | null | undefined): JSRemoteEvent | null {
  const c = e?.command;
  if (c !== "play" && c !== "pause" && c !== "next" && c !== "previous" && c !== "seek" && c !== "seekBy") return null;
  const ev: JSRemoteEvent = { command: c };
  if (typeof e?.position === "number" && Number.isFinite(e.position)) ev.position = e.position;
  if (typeof e?.delta === "number" && Number.isFinite(e.delta)) ev.delta = e.delta;
  return ev;
}

// Lock screen / Control Center / car Now Playing text for a JS-driven player (YouTube, live radio).
export function nowPlayingPayload(p: { title?: string; artist?: string; artworkUrl?: string; playing: boolean; rate?: number; elapsed?: number; duration?: number; live?: boolean; userPaused?: boolean }): string {
  const body: Record<string, unknown> = {
    title: (p.title ?? "").trim() || "CarVee",
    artist: (p.artist ?? "").trim() || "YouTube",
    artworkUrl: p.artworkUrl && /^https:\/\//i.test(p.artworkUrl) ? p.artworkUrl : undefined,
    playing: p.playing,
  };
  // Paused on purpose (lock-screen pause): native stops every keep-alive / retry, even while the phone is locked.
  if (!p.playing && p.userPaused) body.userPaused = true;
  if (p.live) {
    body.live = true;
    return JSON.stringify(body);
  }
  if (typeof p.elapsed === "number" && Number.isFinite(p.elapsed) && p.elapsed >= 0) body.elapsed = p.elapsed;
  if (typeof p.duration === "number" && Number.isFinite(p.duration) && p.duration > 0) body.duration = p.duration;
  // The real speed of the media (0 while it is loading or stalled): the lock screen clock only runs while the song really does.
  if (typeof p.rate === "number" && Number.isFinite(p.rate) && p.rate >= 0) body.rate = p.playing ? Math.min(p.rate, 4) : 0;
  return JSON.stringify(body);
}
