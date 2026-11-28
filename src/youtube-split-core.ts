// CarVee's YouTube = TWO pages that never share a player (pure rules + injected scripts, unit-tested with `node --test`).
//
//  * the WATCH page: one persistent WebView that only ever shows a youtube.com watch page (the video, its description, comments and
//    related videos). It plays the music. It never navigates away from a watch page, so YouTube never gets the chance to re-use or
//    destroy its player (which is what it does when you leave a watch page in a single WebView). A tap on a related / up-next video
//    is handed to CarVee the same way as a tap on the browse page: a fresh watch slot loads the new song while the one that is
//    playing keeps playing until the new one is really heard.
//  * the BROWSE page: a second WebView for the home feed, search, channels, playlists. It never plays media. Tapping a video there
//    opens it in the watch page.
//
// At most these two WebViews, ever (the 5fffb42 pre-loading third page is gone: two video decoders at once cost memory and speed).
// Minimized = the watch WebView shrunk to a floating rectangle (video only) at the bottom right, over the browse page. No React Native
// imports and no sibling imports in this file (Node runs it directly).

const WATCH_PATH = /^\/(watch|shorts\/|live\/|embed\/)/;

/** True for youtube.com / youtu.be pages that play a video (the watch page's job). */
export function isWatchUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return true;
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return false;
    return WATCH_PATH.test(u.pathname);
  } catch {
    return false;
  }
}

/** Video id of a watch / shorts / youtu.be URL ("" if none). */
export function watchIdOf(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0] ?? "";
    const v = u.searchParams.get("v");
    if (v) return v;
    const m = /^\/(shorts|live|embed)\/([^/?#]+)/.exec(u.pathname);
    return m ? m[2] : "";
  } catch {
    return "";
  }
}

/** Which of the two pages may load this top-level URL. */
export function pageForUrl(url: string): "watch" | "browse" {
  return isWatchUrl(url) ? "watch" : "browse";
}

export type MiniGeometry = {
  scale: number; // mini width / full width
  miniW: number;
  miniH: number;
  tx: number; // end visual left of the shrinking video (0 = bar thumbnail at the left)
  ty: number; // how far the video's top edge travels downward
  barTop: number; // screen y of the docked bar
};

export const MINI_MARGIN = 12;
/** m.youtube.com bottom tab bar height (Home / Shorts / You), above the home indicator. */
export const MINI_NAV_HEIGHT = 48;
/** The docked bar (like YouTube's / Video Lite's): full width, just above the bottom tab bar. */
export const MINI_BAR_HEIGHT = 56;

/**
 * Tunable swipe-down dock motion (official YouTube iOS: one progress value drives X, Y and scale together).
 * Change these — not the host — to match a reference: path, end position, duration, easing.
 */
export const MINI_DOCK_MOTION = {
  /** Where the shrinking live video ends. "center" = straight down the midline (no sideways drift). "left" = the bar's thumbnail. */
  endAlign: "center" as const,
  /** RN transform origin (x then y). "left top" + the box lerp in miniDockFrame keeps the visual rect on the path. */
  origin: "left top" as const,
  /** Typical snap / programmatic minimize duration (ms). Official YouTube is about 0.2-0.3 s. */
  durationMs: 250,
  durationMinMs: 200,
  durationMaxMs: 300,
  /** Ease-out, no overshoot. Host: Easing.bezier(...easing). */
  easing: [0.22, 1, 0.36, 1] as const,
} as const;

export type MiniDockAlign = "left" | "center";

/**
 * End visual left of the shrinking video for a given alignment.
 * No default parameter here: in a worklet, a default value is evaluated before the closure is unpacked on the
 * UI runtime, so `align = MINI_DOCK_MOTION.endAlign` threw a ReferenceError there and aborted the app (build 150).
 */
export function miniDockTx(W: number, miniW: number, align?: MiniDockAlign): number {
  "worklet";
  const a = align ?? MINI_DOCK_MOTION.endAlign;
  return a === "left" ? 0 : (W - miniW) / 2;
}

/**
 * Where the shrinking video is aimed when it docks. With endAlign "center" it stays on the vertical midline
 * (no sideways drift to the left). The docked bar is still full width just above YouTube's bottom nav, with its
 * thumbnail on the left; the live video fades out as the bar appears (title, play / pause and close stay on the bar).
 * W,H: screen; top: where the video starts on screen (status strip + the player's offset in the page); videoH: video height.
 * miniW / miniH: the thumbnail size (16:9, the bar's height). tx / ty: the end visual top-left, relative to the start.
 */
export function miniGeometry(input: { W: number; H: number; top: number; bottomInset: number; videoH: number }): MiniGeometry {
  "worklet";
  const { W, H, top, bottomInset } = input;
  const miniW = Math.round((MINI_BAR_HEIGHT * 16) / 9);
  const scale = miniW / W;
  const miniH = Math.round(input.videoH * scale);
  const tx = miniDockTx(W, miniW);
  const barTop = H - Math.max(0, bottomInset) - MINI_NAV_HEIGHT - MINI_BAR_HEIGHT;
  const ty = barTop + (MINI_BAR_HEIGHT - miniH) / 2 - top;
  return { scale, miniW, miniH, tx, ty, barTop };
}

export type MiniDockFrame = {
  scale: number;
  translateX: number;
  translateY: number;
  left: number;
  right: number;
  top: number;
  centerX: number;
};

/**
 * Visual box of the shrinking watch video at a dock progress: the start rect (full player) and the end rect (bar
 * thumbnail) are interpolated together, so X, Y and scale always move in the same gesture — never left, then down.
 */
export function miniDockFrame(input: { W: number; geometry: MiniGeometry; playerTop: number; progress: number }): MiniDockFrame {
  "worklet";
  const p = Math.min(1, Math.max(0, input.progress));
  const { W, geometry: g, playerTop } = input;
  const scale = 1 + (g.scale - 1) * p;
  const left = g.tx * p;
  const top = playerTop + g.ty * p;
  // Convert the lerped visual box into a transform, for origin "left top" of the (W x videoH) view.
  const translateX = left;
  const translateY = top;
  const width = W * scale;
  return { scale, translateX, translateY, left, right: left + width, top, centerX: left + width / 2 };
}

/** While docking, the moving video gives way to the bar over the last part of the travel (0..1 for the bar, 1..0 for the video). */
export function barFade(progress: number): number {
  "worklet";
  return progress >= 1 ? 1 : Math.min(1, Math.max(0, (progress - 0.8) * 5));
}

/** 0 = full screen, 1 = docked. A finger moving down by dy moves the video down by exactly dy (1:1) until it docks. */
export function miniProgress(dy: number, ty: number): number {
  "worklet";
  if (!(ty > 0)) return 0;
  return Math.min(1, Math.max(0, dy / ty));
}

export const MINI_SNAP_PROGRESS = 0.33;
export const MINI_SNAP_VELOCITY = 0.8; // px per ms

/** On release: dock when pulled a third of the way or flicked down; otherwise spring back to full screen. */
export function miniSnap(progress: number, velocityY: number): "dock" | "full" {
  "worklet";
  if (velocityY > MINI_SNAP_VELOCITY) return "dock";
  if (velocityY < -MINI_SNAP_VELOCITY) return "full";
  return progress >= MINI_SNAP_PROGRESS ? "dock" : "full";
}

/**
 * On finger-up: dock or return, in 0.2-0.3 s. A faster swipe shortens the snap (inherits velocity); never a bounce.
 */
export function miniDockRelease(progress: number, velocityY: number, travelY: number): { to: 0 | 1; durationMs: number } {
  "worklet";
  const to: 0 | 1 = miniSnap(progress, velocityY) === "dock" ? 1 : 0;
  const remain = Math.abs(to - progress);
  const speed = travelY > 0 ? Math.abs(velocityY) / travelY : 0;
  const fromVel = speed > 0 ? remain / speed : MINI_DOCK_MOTION.durationMs;
  const durationMs = Math.min(MINI_DOCK_MOTION.durationMaxMs, Math.max(MINI_DOCK_MOTION.durationMinMs, fromVel));
  return { to, durationMs };
}

export type SplitMessage =
  | { t: "open"; url: string; thumb: string; title?: string; via?: "next" } // a video was tapped in the browse page
  | { t: "mini"; phase: "start" | "move" | "end"; dy: number; vy: number; h: number; top: number } // watch page: swipe-down on the video
  | { t: "rect"; top: number; h: number } // watch page: where the player sits
  | { t: "user-play" } // watch page: YouTube's play button pressed by hand
  | { t: "minimize" } // watch page: YouTube's own minimize button / back arrow
  | { t: "leave"; url: string } // watch page tried to go to a non-watch page (channel, hashtag, results)
  | { t: "search" } // watch page header search icon
  | { t: "searching" } // the browse page's search box got the focus / its search button was tapped
  | { t: "home" } // watch page header logo
  | { t: "own-mini" } // YouTube's own mini-player appeared: ours stands down
  | { t: "painted" } // the page has painted its content (CarVee's loading cover / the new watch page may fade over)
  | { t: "ready" } // a new watch page has drawn its title / details / first related videos (it may take the screen: no blank frame)
  | { t: "nav"; h: number }; // browse page: YouTube's bottom nav starts h pt above the page's bottom edge

export function parseSplitMessage(raw: string): SplitMessage | null {
  try {
    const m = JSON.parse(raw);
    if (!m || typeof m !== "object") return null;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
    switch (m.t) {
      case "open":
        return typeof m.url === "string" && isWatchUrl(m.url)
          ? { t: "open", url: m.url, thumb: typeof m.thumb === "string" ? m.thumb : "", ...(typeof m.title === "string" && m.title ? { title: m.title.slice(0, 200) } : {}), ...(m.via === "next" ? { via: "next" as const } : {}) }
          : null;
      case "mini":
        return m.phase === "start" || m.phase === "move" || m.phase === "end" ? { t: "mini", phase: m.phase, dy: num(m.dy), vy: num(m.vy), h: num(m.h), top: num(m.top) } : null;
      case "rect":
        return num(m.h) > 40 ? { t: "rect", top: num(m.top), h: num(m.h) } : null;
      case "minimize":
      case "search":
      case "searching":
      case "home":
      case "own-mini":
      case "painted":
      case "ready":
      case "user-play":
        return { t: m.t };
      case "leave":
        return typeof m.url === "string" ? { t: "leave", url: m.url } : null;
      case "nav":
        return num(m.h) > 20 && num(m.h) < 200 ? { t: "nav", h: num(m.h) } : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Where a "leave the watch page" request goes in the browse page. */
export function browseUrlForLeave(url: string): string {
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) return u.href;
  } catch {}
  return "https://m.youtube.com";
}

const HOST = String.raw`var h=location.hostname;if(!/(^|\.)youtube\.com$/.test(h))return;try{if(window.top!==window)return}catch(e){return}`;

/**
 * BROWSE page (injected at document start). Never plays media; a tap on a video link does not navigate, it asks CarVee to open the
 * video in the watch page. Also covers YouTube navigating to a watch URL by itself (history API).
 */
export const BROWSE_PAGE_SCRIPT =
  String.raw`(function(){try{` +
  HOST +
  String.raw`
if(window.__carveeBrowse)return;window.__carveeBrowse=1;window.__carveeStandby=true;window.__carveeAllowPause=true;
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
var WATCH=/^\/(watch|shorts\/|live\/)/;
try{var P=window.HTMLMediaElement&&HTMLMediaElement.prototype;if(P){var op=P.play;P.play=function(){try{this.pause()}catch(e){}return Promise.resolve()}}}catch(e){}
try{document.addEventListener('play',function(e){try{e.target.muted=true;e.target.pause()}catch(x){}},true)}catch(e){}
// Build 146: YouTube's top bar (logo + search) must always be on screen on the browse page, whatever YouTube does with it while
// scrolling / with a player docked (it was gone, leaving an empty black band). Its contents are left to YouTube (search mode etc.).
try{var hc=document.createElement('style');hc.id='carvee-topbar';hc.textContent='ytm-mobile-topbar-renderer{transform:none!important;visibility:visible!important;opacity:1!important;top:0!important}ytm-mobile-topbar-renderer[hidden]{display:block!important}';(document.head||document.documentElement).appendChild(hc)}catch(e){}
// searching here (the search box gets the focus, or its button is tapped): the app keeps the song playing through it
try{var sAt=0;function srch(){var n=Date.now();if(n-sAt<1000)return;sAt=n;post({t:'searching'})}document.addEventListener('focusin',function(e){var t=e.target;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'))srch()},true);document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('button.topbar-button-search-button,[aria-label="Search YouTube"],ytm-searchbox,.searchbox-input'))srch()},true)}catch(e){}
// No media is ever loaded here: YouTube's muted inline previews ("TAP TO UNMUTE") would download video next to the song that is
// playing (slow starts) and take the tap meant to open the video. Assigning a source or calling load() does nothing on this page.
try{var MP=window.HTMLMediaElement&&HTMLMediaElement.prototype;if(MP){['src','srcObject'].forEach(function(k){var D=Object.getOwnPropertyDescriptor(MP,k);if(D&&D.set&&D.configurable!==false)Object.defineProperty(MP,k,{configurable:true,enumerable:D.enumerable,get:D.get,set:function(){}})});MP.load=function(){}}}catch(e){}
try{var SA=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if(this instanceof HTMLMediaElement&&String(n).toLowerCase()==='src')return;return SA.apply(this,arguments)}}catch(e){}
var ITEM='ytm-media-item,ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-rich-item-renderer,ytm-reel-item-renderer';
function absUrl(u){try{return new URL(u,location.href).href}catch(e){return ''}}
function isWatch(u){try{var x=new URL(u,location.href);return /(^|\.)youtube\.com$/.test(x.hostname)&&WATCH.test(x.pathname)}catch(e){return false}}
document.addEventListener('click',function(e){
  var t=e.target;var a=t&&t.closest?t.closest('a[href]'):null;
  // a tap on the inline-preview area / thumbnail overlay of a feed item (no link under the finger): the item's own watch link
  if(!a||!isWatch(a.getAttribute('href')||'')){var it=t&&t.closest?t.closest(ITEM):null;if(it&&!(t.closest('button,[role="button"]')&&!t.closest('ytm-thumbnail-cover,.media-item-thumbnail-container,.inline-player-container')))a=it.querySelector('a[href*="/watch?v="],a[href^="/shorts/"]')}
  if(!a)return;
  var href=a.getAttribute('href')||'';if(!isWatch(href))return;
  var box=a.closest&&a.closest('ytm-media-item,ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-reel-item-renderer')||a;
  var img=a.querySelector('img')||box.querySelector('img');
  e.preventDefault();e.stopImmediatePropagation();
  var hl=box.querySelector&&box.querySelector('h3,h4,.media-item-headline,[class*=headline]');
  post({t:'open',url:absUrl(href),thumb:img&&img.src?img.src:'',title:hl?(hl.textContent||'').trim().slice(0,200):''});
},true);
['pushState','replaceState'].forEach(function(n){var o=history[n];history[n]=function(s,t,u){try{if(u!=null&&isWatch(String(u))){post({t:'open',url:absUrl(String(u)),thumb:''});return}}catch(e){}return o.apply(this,arguments)}});
// YouTube's own back arrow (playlist / podcast / channel pages) does history.back(). A page CarVee opened directly (the page
// restored at launch, a link from CarVee, a reload after iOS freed memory) has nothing before it in this WebView, so the arrow did
// nothing. Then it goes to YouTube Home (its own Home tab: in-page, no reload; the song in the watch page is never touched).
var root=false;try{root=!sessionStorage.getItem('__cvDoc');sessionStorage.setItem('__cvDoc','1')}catch(e){}
var depth=0;function stamp(s){try{var o=s&&typeof s==='object'?Object.assign({},s):{};o.__cvDepth=depth;return o}catch(e){return s}}
['pushState'].forEach(function(n){var o=history[n];history[n]=function(s,t,u){depth++;return o.call(this,stamp(s),t,u)}});
window.addEventListener('popstate',function(){try{depth=(history.state&&history.state.__cvDepth)||0}catch(e){depth=0}});
function canBack(){return !root||depth>0}
document.addEventListener('click',function(e){try{var t=e.target;var b=t&&t.closest&&t.closest('ytm-mobile-topbar-renderer button[aria-label="Back"],ytm-mobile-topbar-renderer [aria-label="Back"]');if(!b||canBack())return;e.preventDefault();e.stopImmediatePropagation();var h=document.querySelector('.pivot-bar-item-tab.pivot-w2w')||document.querySelector('ytm-pivot-bar-item-renderer .pivot-bar-item-tab');if(h&&typeof h.click==='function')h.click();else location.assign('/')}catch(x){}},true);
// where YouTube's bottom nav (Home / Shorts / You) starts, measured from the bottom of the page, so CarVee's docked bar sits
// exactly on top of it (a few events, no polling)
var lastNav=0;function nav(){try{var e=document.querySelector('ytm-pivot-bar-renderer');if(!e)return;var r=e.getBoundingClientRect();if(r.height<20)return;var h=Math.round(window.innerHeight-r.top);if(h!==lastNav&&h>20&&h<200){lastNav=h;post({t:'nav',h:h})}}catch(x){}}
['load','resize','yt-navigate-finish','state-navigateend'].forEach(function(n){window.addEventListener(n,function(){nav();setTimeout(nav,800)},{passive:true})});
document.addEventListener('DOMContentLoaded',function(){setTimeout(nav,300);setTimeout(nav,1500)});
}catch(e){}})();true;`;

/**
 * WATCH page (injected at document start, top frame). Kept as light as possible: no timers, no polling, no observers, and every
 * touch listener is PASSIVE, so it never holds up scrolling. Adds:
 *  * swipe-down on the video: reports the drag (with the video's position) to CarVee, which moves and clips the whole WebView 1:1
 *    and docks it. The video area has `touch-action:none` (CSS), so the browser itself does not scroll from there and our
 *    listener does not need preventDefault. The page is never re-laid-out. While dragging (and 0.9 s after) no page pause is allowed;
 *  * guards that keep the page on a watch page (header search / logo, YouTube's minimize button and any navigation to another kind
 *    of page are handed to CarVee, which shows them in the browse page). A related / up-next tap, or YouTube navigating to a
 *    different video, is also handed to CarVee (same `{t:'open'}` as the browse page) so the song that is playing is not stopped;
 *  * YouTube's own play button pressed by hand is reported (it counts as choosing YouTube again after radio).
 */
export const WATCH_PAGE_SCRIPT =
  String.raw`(function(){try{` +
  HOST +
  String.raw`
if(window.__carveeSplit)return;
var CID='player-container-id';
var S=window.__carveeSplit={on:false,disabled:false};
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function box(){return document.getElementById(CID)}
function isWatchPath(p){return /^\/(watch|shorts\/|live\/|embed\/)/.test(p)}
function pathOf(u){try{return new URL(u,location.href).pathname}catch(e){return ''}}
function absUrl(u){try{return new URL(u,location.href).href}catch(e){return ''}}
function idOf(u){try{var y=new URL(u,location.href);var v=y.searchParams.get('v');if(v)return v;var m=/^\/(shorts|live|embed)\/([^/?#]+)/.exec(y.pathname);return m?m[2]:''}catch(e){return ''}}
var SEARCH='.topbar-button-search-button,[aria-label="Search YouTube"],yt-searchbox,ytm-searchbox,.searchbox-input';
var ITEM='ytm-media-item,ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-rich-item-renderer,ytm-reel-item-renderer,ytm-video-card-renderer';
S.mini=function(on){S.on=!!on};
// the video area never scrolls the page (the swipe-down there is ours); YouTube's taps / double-taps on it are untouched
function css(){try{if(document.getElementById('carvee-watch-css'))return;var st=document.createElement('style');st.id='carvee-watch-css';st.textContent='#'+CID+'{touch-action:none}';(document.head||document.documentElement).appendChild(st)}catch(e){}}
css();document.addEventListener('DOMContentLoaded',css);
// YouTube's own mini-player (if it ever shows inside the watch page): ours stands down. Checked on YouTube's navigation event only.
window.addEventListener('yt-navigate-finish',function(){try{if(!S.disabled&&document.querySelector('ytm-miniplayer,ytm-mini-player,.ytm-miniplayer')){S.disabled=true;S.on=false;post({t:'own-mini'})}}catch(e){}});
// YouTube's own play button pressed by hand (a touch just before 'play'): that is the user choosing YouTube again
var lastTouch=0;
document.addEventListener('play',function(){try{if(Date.now()-lastTouch<1500)post({t:'user-play'})}catch(x){}},true);
// swipe-down on the video: report the drag; CarVee moves the WebView. All passive: scrolling never waits for this script.
var d=null,dragOff=0;
function dragging(on){if(on){clearTimeout(dragOff);window.__carveeDragging=true}else{clearTimeout(dragOff);dragOff=setTimeout(function(){window.__carveeDragging=false},900)}}
function inFullscreen(){return !!(document.fullscreenElement||document.webkitFullscreenElement||document.webkitIsFullScreen)}
document.addEventListener('touchstart',function(e){
  lastTouch=Date.now();
  try{if(S.disabled||S.on||inFullscreen()||e.touches.length!==1){d=null;return}
  var b=box();if(!b||!isWatchPath(location.pathname)){d=null;return}
  var r=b.getBoundingClientRect(),t=e.touches[0];
  if(t.clientY<r.top||t.clientY>r.bottom||t.clientX<r.left||t.clientX>r.right||r.height<40){d=null;return}
  d={x:t.clientX,y:t.clientY,h:r.height,top:r.top,claimed:false,last:0,lastY:t.clientY,lastT:Date.now(),vy:0}}catch(x){d=null}
},{capture:true,passive:true});
document.addEventListener('touchmove',function(e){
  if(!d)return;try{
  var t=e.touches[0],dy=t.clientY-d.y,dx=t.clientX-d.x,now=Date.now();
  if(!d.claimed){
    if(dy>10&&dy>1.5*Math.abs(dx)){d.claimed=true;dragging(true);post({t:'mini',phase:'start',dy:0,vy:0,h:d.h,top:d.top})}
    else if(Math.abs(dx)>14||dy<-14){d=null;return}
    else return;
  }
  var dt=Math.max(1,now-d.lastT);d.vy=(t.clientY-d.lastY)/dt;d.lastY=t.clientY;d.lastT=now;
  e.stopImmediatePropagation();
  if(now-d.last>=16){d.last=now;post({t:'mini',phase:'move',dy:Math.max(0,dy),vy:d.vy,h:d.h,top:d.top})}
  }catch(x){}
},{capture:true,passive:true});
function endDrag(e){
  if(!d)return;var c=d;d=null;if(!c.claimed)return;
  try{var t=(e.changedTouches&&e.changedTouches[0])||null;var dy=t?t.clientY-c.y:0;
  // the release is NOT swallowed: YouTube must see the finger lift, or its long-press 2x (started by the hold before the drag was
  // recognised) stays on for good: the "fast forwarding that stays" of build 142. The moves were ours, so it never scrubs.
  post({t:'mini',phase:'end',dy:Math.max(0,dy),vy:c.vy,h:c.h,top:c.top})}catch(x){}
  dragging(false);
}
document.addEventListener('touchend',endDrag,{capture:true,passive:true});
document.addEventListener('touchcancel',endDrag,{capture:true,passive:true});
// the player's position for a minimize without a drag (only when the layout changes)
window.addEventListener('resize',function(){try{var b=box();if(b){var r=b.getBoundingClientRect();if(r.height>40)post({t:'rect',top:r.top,h:r.height})}}catch(e){}},{passive:true});
// Seeking and speed belong to the time bar only (Deep, build 142). A touch anywhere else on the player (a swipe-down, a long press,
// a double tap) must never move the song or change its speed: YouTube's long-press 2x and double-tap +-10 s are undone at once.
// Only while such a touch is down and 0.7 s after it; our own seeks (lock screen, previous = restart) have no touch and pass.
var BAR='ytm-progress-bar,.ytm-progress-bar,[class*="progress-bar"],[class*="ProgressBar"],[class*="progressBar"],.ytp-progress-bar,[role="slider"]';
var g={on:false,until:0,t:0,at:0,id:'',dur:0,fix:false};
function vidEl(){return document.querySelector('video')}
function curId(){try{var p=window.movie_player;var d=p&&p.getVideoData&&p.getVideoData();if(d&&d.video_id)return String(d.video_id)}catch(e){}var m=location.search.match(/[?&]v=([^&]+)/);return m?m[1]:''}
function guarded(){return g.on||Date.now()<g.until||window.__carveeDragging===true||S.on===true}
document.addEventListener('touchstart',function(e){try{var t=e.target;var b=box();if(!b||!t||!t.closest||!b.contains(t)||t.closest(BAR)){g.on=false;return}var v=vidEl();g.on=true;g.t=v?v.currentTime:0;g.at=Date.now();g.id=curId();g.dur=v?v.duration:0}catch(x){}},{capture:true,passive:true});
function endG(){if(g.on){g.on=false;g.until=Date.now()+700}}
document.addEventListener('touchend',endG,{capture:true,passive:true});
document.addEventListener('touchcancel',endG,{capture:true,passive:true});
document.addEventListener('ratechange',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||!guarded())return;if(v.playbackRate!==1)v.playbackRate=1}catch(x){}},true);
document.addEventListener('seeking',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||g.fix||!guarded())return;if(curId()!==g.id||Math.abs((v.duration||0)-(g.dur||0))>1)return;var want=g.t+(v.paused?0:(Date.now()-g.at)/1000);if(Math.abs(v.currentTime-want)<1.5)return;g.fix=true;v.currentTime=want;setTimeout(function(){g.fix=false},0)}catch(x){g.fix=false}},true);
// The header search / logo are CarVee's: YouTube's own handlers never see the touch (some act on touchend / pointerup, before the
// click), so YouTube can't open its search overlay on the watch page or stop the song for it. Propagation only: nothing is prevented.
function headerTarget(t){try{if(!t||!t.closest)return false;if(t.closest(SEARCH))return true;if(!t.closest('ytm-mobile-topbar-renderer'))return false;return !!t.closest('ytm-home-logo,[aria-label="YouTube Home"],a[href="/"]')}catch(e){return false}}
['touchstart','touchend','pointerdown','pointerup','mousedown','mouseup'].forEach(function(n){document.addEventListener(n,function(e){if(headerTarget(e.target))e.stopImmediatePropagation()},{capture:true,passive:true})});
// taps: header / search / minimize / a different video -> CarVee (same handover as the browse page: the song keeps playing)
var sAt=0;function askSearch(){var n=Date.now();if(n-sAt<1000)return;sAt=n;post({t:'search'})}
try{document.addEventListener('focusin',function(e){var t=e.target;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA')&&t.closest&&t.closest(SEARCH))askSearch()},true)}catch(e){}
document.addEventListener('click',function(e){
  try{var t=e.target;if(!t||!t.closest)return;
  var min=t.closest('[aria-label="Minimize"],[aria-label="Minimise"]');
  if(min){e.preventDefault();e.stopImmediatePropagation();post({t:'minimize'});return}
  var hdr=t.closest('ytm-mobile-topbar-renderer');
  if(hdr){
    var logo=t.closest('ytm-home-logo,[aria-label="YouTube Home"],a[href="/"]');
    if(logo){e.preventDefault();e.stopImmediatePropagation();post({t:'home'});return}
  }
  if(t.closest(SEARCH)){e.preventDefault();e.stopImmediatePropagation();askSearch();return}
  if(t.closest('[data-carvee-switch]'))return;
  var a=t.closest('a[href]');
  if(!a||!isWatchPath(pathOf(a.getAttribute('href')||''))){var it=t.closest(ITEM);if(it&&!(t.closest('button,[role="button"]')&&!t.closest('ytm-thumbnail-cover,.media-item-thumbnail-container,.inline-player-container')))a=it.querySelector('a[href*="/watch?v="],a[href^="/shorts/"]')}
  if(!a)return;
  var href=a.getAttribute('href')||'';if(!isWatchPath(pathOf(href)))return;
  var next=idOf(href);if(!next||next===idOf(location.href))return;
  var box=a.closest&&a.closest(ITEM)||a;
  var img=a.querySelector&&a.querySelector('img')||(box.querySelector&&box.querySelector('img'));
  e.preventDefault();e.stopImmediatePropagation();
  var hl=box.querySelector&&box.querySelector('h3,h4,.media-item-headline,[class*=headline]');
  post({t:'open',url:absUrl(href),thumb:img&&img.src?img.src:'',title:hl?(hl.textContent||'').trim().slice(0,200):''});
  }catch(x){}
},true);
// YouTube navigating itself: a non-watch page is shown in the browse page; a different video is opened as a fresh watch slot
['pushState','replaceState'].forEach(function(n){var o=history[n];history[n]=function(s,t,u){try{if(u!=null){var p=pathOf(String(u));if(p&&!isWatchPath(p)){post({t:'leave',url:absUrl(String(u))});return}if(p&&isWatchPath(p)){var next=idOf(String(u));if(next&&next!==idOf(location.href)){post({t:'open',url:absUrl(String(u)),thumb:''});return}}}}catch(e){}return o.apply(this,arguments)}});
}catch(e){}})();true;`;

/**
 * Lock screen / Control Centre / steering wheel / CarPlay show PREVIOUS / NEXT, never +-10 s.
 *
 * In a WKWebView the <video> that is playing makes WebKit publish its own Now Playing session (through MediaRemote, for the app),
 * and WebKit decides which remote buttons exist from the page's Media Session action handlers. m.youtube.com registers
 * seekforward / seekbackward, so iOS showed +-10 s whatever CarVee set in MPRemoteCommandCenter. This script (document start, top
 * frame) owns navigator.mediaSession.setActionHandler: seek forward / backward are always removed, next / previous track are always
 * CarVee's (YouTube's in-page next video / previous), and any later attempt by YouTube to change them is ignored. Play / pause are
 * CarVee's too (a deliberate pause / resume, see rpause); the scrubber stays YouTube's. A double press (WebKit and the native command centre both delivering it) is ignored for 1.2 s.
 */
export const MEDIA_SESSION_SCRIPT =
  String.raw`(function(){try{` +
  HOST +
  String.raw`
var ms=navigator.mediaSession;if(!ms||!ms.setActionHandler||ms.__carvee)return;ms.__carvee=1;
var orig=ms.setActionHandler.bind(ms);var at=0;var theirs={};
// Released = radio / local media was chosen after YouTube: this page offers the lock screen nothing (no next / previous / play / pause),
// so a press can never reach YouTube while the radio owns the buttons. CarVee claims it back when YouTube is chosen again.
function own(){return window.__carveeMsReleased!==true}
function once(){var n=Date.now();if(n-at<1200)return false;at=n;try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('{"type":"yt-skip"}')}catch(e){}return true}
function next(){if(!own()||!once())return;try{window.__carveeRemoteAt=Date.now();window.__carveeAllowPause=false;if(window.__carveeYt&&window.__carveeYt.next)window.__carveeYt.next()}catch(e){}}
function prev(){if(!own()||!once())return;try{window.__carveeRemoteAt=Date.now();window.__carveeAllowPause=false;if(window.__carveeYt&&window.__carveeYt.prev)window.__carveeYt.prev()}catch(e){}}
// Lock-screen play / pause reach the page through WebKit. YouTube's own handler calls pause(), which CarVee's background guard
// ignores when it is not a deliberate pause (that guard keeps the song going when the phone locks), so the pause button did
// nothing. Ours mark the pause as deliberate (nothing resumes it: every keep-alive / retry respects it) and tell CarVee.
var pp=0;function tell(c){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'yt-remote',cmd:c}))}catch(e){}}
function rpause(){if(!own())return;var n=Date.now();if(n-pp<400)return;pp=n;try{window.__carveeAllowPause=true;window.__carveeWant='';if(window.__carveeYt&&window.__carveeYt.pause)window.__carveeYt.pause();else{var v=document.querySelector('video');v&&v.pause()}}catch(e){}tell('pause')}
function rplay(){if(!own())return;var n=Date.now();if(n-pp<400)return;pp=n;try{window.__carveeAllowPause=false;if(window.__carveeYt&&window.__carveeYt.play)window.__carveeYt.play();else{var v=document.querySelector('video');v&&v.play()}}catch(e){}tell('play')}
// Lock screen back 10 s / forward 10 s (Deep): seek inside the song. One press may arrive twice (WebKit's Media Session 'w' and the
// native command centre 'n'): each source counts its presses and a press is applied only the first time its number is seen; after
// 1.5 s quiet the counts line up again, so a source that does not deliver never swallows the other's presses.
var sk={w:0,n:0,done:0,at:0};function rseek(d,src){if(!own())return;d=Number(d);if(!isFinite(d)||!d)return;var n=Date.now();if(n-sk.at>1500){sk.w=sk.n=sk.done}sk.at=n;src=src==='w'?'w':'n';sk[src]++;if(sk[src]<=sk.done)return;sk.done=sk[src];try{if(window.__carveeYt&&window.__carveeYt.seekBy)window.__carveeYt.seekBy(d)}catch(e){}}
function sfwd(e){rseek(e&&e.seekOffset>0?e.seekOffset:10,'w')}function sback(e){rseek(-(e&&e.seekOffset>0?e.seekOffset:10),'w')}
function set(a,h){try{orig(a,h)}catch(e){}}
function apply(){if(!own()){release();return}set('nexttrack',next);set('previoustrack',prev);set('seekforward',sfwd);set('seekbackward',sback);for(var a in theirs)set(a,theirs[a]);set('play',rplay);set('pause',rpause)}
function release(){window.__carveeMsReleased=true;['nexttrack','previoustrack','seekforward','seekbackward','play','pause','stop','seekto'].forEach(function(a){set(a,null)});try{ms.metadata=null}catch(e){}try{ms.playbackState='none'}catch(e){}}
function claim(){window.__carveeMsReleased=false;apply()}
window.__carveeRemote={next:next,prev:prev,play:rplay,pause:rpause,seekBy:rseek,release:release,claim:claim};
ms.setActionHandler=function(action,handler){
  if(action==='seekforward'||action==='seekbackward'||action==='nexttrack'||action==='previoustrack'||action==='play'||action==='pause')return;
  theirs[action]=handler;
  if(!own())return;
  return orig(action,handler);
};
apply();
// WebKit re-reads the handlers when a media element starts: make sure ours are the ones it sees.
document.addEventListener('playing',apply,true);
// WebKit's own Now Playing for this page and CarVee's native one must tell the same truth: the state and position come only from the
// real <video> events (never a clock). Paused, ended, loading or stalled = "paused", so iOS never runs the timeline over silence.
var lastPos=0;function truth(e){try{if(!own())return;var v=e&&e.target&&e.target.tagName==='VIDEO'?e.target:document.querySelector('video');if(!v)return;if(e&&e.type==='timeupdate'){var n=Date.now();if(n-lastPos<5000)return;lastPos=n}var real=!v.paused&&!v.ended&&v.readyState>=3;try{ms.playbackState=real?'playing':'paused'}catch(x){}if(ms.setPositionState&&isFinite(v.duration)&&v.duration>0){try{ms.setPositionState({duration:v.duration,position:Math.min(Math.max(0,v.currentTime||0),v.duration),playbackRate:v.playbackRate>0?v.playbackRate:1})}catch(x){}}}catch(x){}}
['playing','pause','waiting','stalled','seeked','ratechange','durationchange','loadedmetadata','emptied','ended','timeupdate'].forEach(function(n){document.addEventListener(n,truth,true)});
}catch(e){}})();true;`;

// Warm connections the watch page will need (document + poster + media redirector). Not a YouTube page: no player, no decoder.
// Used as the spare slot's first document and as the browse WebView's first document while the session URL is read.
export const YOUTUBE_PRECONNECT_HOSTS = [
  "https://m.youtube.com",
  "https://i.ytimg.com",
  "https://s.ytimg.com",
  "https://redirector.googlevideo.com",
] as const;

export function youtubePreconnectHtml(): string {
  const links =
    YOUTUBE_PRECONNECT_HOSTS.map((h) => `<link rel="preconnect" href="${h}" crossorigin>`).join("") +
    `<link rel="dns-prefetch" href="//googlevideo.com">`;
  return `<!doctype html><html><head>${links}</head><body></body></html>`;
}

export const YOUTUBE_PRECONNECT_HTML = youtubePreconnectHtml();

/** Document-start: add the same preconnect / dns-prefetch hints on a live YouTube page (idempotent). */
export const YOUTUBE_PRECONNECT_SCRIPT = String.raw`(function(){try{if(window.__carveePc)return;window.__carveePc=1;var h=` +
  JSON.stringify([...YOUTUBE_PRECONNECT_HOSTS]) +
  String.raw`;var d=document,head=d.head||d.documentElement;for(var i=0;i<h.length;i++){if(d.querySelector('link[rel=preconnect][href="'+h[i]+'"]'))continue;var l=d.createElement('link');l.rel='preconnect';l.href=h[i];l.crossOrigin='anonymous';head.appendChild(l)}if(!d.querySelector('link[rel="dns-prefetch"][href="//googlevideo.com"]')){var p=d.createElement('link');p.rel='dns-prefetch';p.href='//googlevideo.com';head.appendChild(p)}}catch(e){}})();true;`;

// Official IFrame / HTML5 player API only (setPlaybackQuality / setPlaybackQualityRange). When the watch page is minimised or
// the app is audio-only (locked / background), ask for 144p-240p so the song stays cheap on a weak connection; restore Auto when
// the full window is on screen again. Re-applied on the next video's own media events (no polling).
export const WATCH_QUALITY_SCRIPT = String.raw`(function(){try{if(window.__carveeQ)return;
function apply(){try{var low=!!window.__carveeLowQ;var p=window.movie_player;if(!p)return;
if(low){if(p.setPlaybackQualityRange)try{p.setPlaybackQualityRange('tiny','small')}catch(e){}if(p.setPlaybackQuality)try{p.setPlaybackQuality('tiny')}catch(e){}}
else{if(p.setPlaybackQualityRange)try{p.setPlaybackQualityRange('tiny','highres')}catch(e){}if(p.setPlaybackQuality)try{p.setPlaybackQuality('auto')}catch(e){}}}catch(e){}}
window.__carveeQ=function(low){window.__carveeLowQ=!!low;apply()};
document.addEventListener('playing',function(){if(window.__carveeLowQ)apply()},true);
document.addEventListener('loadedmetadata',function(){if(window.__carveeLowQ)apply()},true);
}catch(e){}})();true;`;

export function watchQualityScript(low: boolean): string {
  return `try{window.__carveeQ&&window.__carveeQ(${low ? 1 : 0})}catch(e){};true;`;
}

/** Injected once per page load: drop comments, leading indentation and blank lines (less to parse at document start). */
export function leanJs(js: string): string {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/[^\n]*\n/gm, "")
    .replace(/^[ \t]+/gm, "")
    .replace(/\n{2,}/g, "\n");
}

/** Radio / local media was chosen after YouTube: the page lets go of the lock-screen buttons (see MEDIA_SESSION_SCRIPT). */
export const MEDIA_SESSION_RELEASE_SCRIPT = String.raw`try{window.__carveeMsReleased=true;window.__carveeRemote&&window.__carveeRemote.release()}catch(e){};true;`;
/** YouTube chosen again: previous / next (never +-10 s) back on the lock screen. */
export const MEDIA_SESSION_CLAIM_SCRIPT = String.raw`try{window.__carveeMsReleased=false;window.__carveeRemote&&window.__carveeRemote.claim()}catch(e){};true;`;

/** Lock screen / wheel / CarPlay "next" from the native side: same path as the Media Session one (and the same double-press guard). */
// Tells CarVee once the page has painted its content (YouTube's skeleton / feed / watch page), two frames after it is on screen.
// Polls every 50 ms only until then (at most 15 s); top frame only.
export const PAINTED_SCRIPT = String.raw`(function(){try{if(window.top!==window)return;var t0=Date.now();function ok(){var e=document.querySelector('.page-container,ytm-watch,ytm-browse ytm-rich-grid-renderer,ytm-search,ytm-slim-video-metadata-section-renderer');return !!(e&&e.getBoundingClientRect().height>0)}function tick(){if(ok()){requestAnimationFrame(function(){requestAnimationFrame(function(){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('{"t":"painted"}')}catch(e){}})});return}if(Date.now()-t0<15000)setTimeout(tick,50)}tick()}catch(e){}})();`;

// A new watch page whose song is heard takes the screen only once YouTube has drawn its title, details and first related
// videos (never an empty / half-drawn frame at the swap); 2.5 s at most. Two animation frames after, so it is on screen.
export const WATCH_READY_SCRIPT = String.raw`(function(){try{if(window.top!==window)return;var t0=Date.now();function vis(s){var e=document.querySelector(s);return !!(e&&e.getBoundingClientRect().height>0)}function ok(){var h=document.querySelector('ytm-slim-video-metadata-section-renderer h2,h2.ytVideoMetadataViewModelTitle');return !!(h&&(h.textContent||'').trim()&&h.getBoundingClientRect().height>0)&&(vis('ytm-video-with-context-renderer,ytm-media-item,ytm-compact-video-renderer')||Date.now()-t0>1200)}function post(){requestAnimationFrame(function(){requestAnimationFrame(function(){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('{"t":"ready"}')}catch(e){}})})}function tick(){if(ok()||Date.now()-t0>2500){post();return}setTimeout(tick,50)}tick()}catch(e){}})();true;`;

// A fresh watch page (in the app) starts its first video silent, so it cannot take the sound from the song that is playing
// (iOS lets one page's sound stop another's) while YouTube holds the new video at its start for seconds (loading / an ad slot).
// YouTube still sees the video as not muted (nothing it shows or saves changes); its "Tap to unmute" pill / muted icon is hidden
// meanwhile. When the sound comes back the video is always heard (no tap needed; YouTube's player is unmuted too if it had muted itself). The app gives the sound back
// (UNHOLD_SCRIPT) the moment the page reports it really plays; the page does it itself 0.4 s later if no word comes, and AT ONCE
// when the app is in the background / the phone is locked (no round trip: iOS may suspend the app meanwhile). A page that
// starts while locked / in the background is never made silent; songs changed inside the same page are never made silent.
// Locked / in the background a playing video is never left muted (YouTube mutes its own autoplay when it thinks it must):
// nobody can see or undo that on the lock screen, so its sound is put back at once.
// While silent, the page reports itself as not playing (no lock-screen timeline without sound). When its sound comes on it
// tells the other pages (localStorage) so the old page drops its keep-playing guard.
// A fresh watch page tells the app when its song is really heard: its time has moved on 0.25 s past where playback started (not
// just "playing": YouTube holds a new video at its start for seconds while it loads / waits out an ad slot, and the old song must
// keep playing through all of that). Once per video; never on an ad.
export const AUDIBLE_SCRIPT = String.raw`(function(){try{if(window.top!==window||window.__carveeAudible)return;window.__carveeAudible=1;var d=document,t0=null,src='',sent='',held=null,want=false,P=HTMLMediaElement.prototype,MD=Object.getOwnPropertyDescriptor(P,'muted');
function vid(){try{var s=new URLSearchParams(location.search);return s.get('v')||''}catch(e){return ''}}
function away(){try{if(window.__carveeBackground===true)return true;return window.__carveeRealHidden?!!window.__carveeRealHidden():!!d.hidden}catch(e){return false}}
function realMute(v,m){try{MD.set.call(v,m)}catch(e){}}
function pill(on){try{if(on&&!d.getElementById('carvee-hold-css')){var st=d.createElement('style');st.id='carvee-hold-css';st.textContent='html.carvee-hold .ytp-unmute,html.carvee-hold .ytp-muted-autoplay-overlay,html.carvee-hold .ytp-muted-autoplay-endscreen-overlay{display:none!important}';(d.head||d.documentElement).appendChild(st)}d.documentElement.classList[on?'add':'remove']('carvee-hold')}catch(e){}}
function hold(v){if(held||window.__carveeHoldDone||!MD||!MD.set||away())return;held=v;window.__carveeHoldDone=1;window.__carveeHeld=true;want=MD.get.call(v);pill(true);try{Object.defineProperty(v,'muted',{configurable:true,get:function(){return want},set:function(x){want=!!x;if(!want&&away())window.__carveeUnhold()}})}catch(e){}realMute(v,true)}
window.__carveeUnhold=function(){var v=held;if(!v)return;held=null;window.__carveeHeld=false;try{delete v.muted}catch(e){}realMute(v,false);if(want){try{var p=window.movie_player;p&&p.unMute&&p.unMute()}catch(e){}}pill(false);try{localStorage.setItem('carvee-heard',vid()+':'+Date.now())}catch(e){}try{window.__carveeYt&&window.__carveeYt.sync&&window.__carveeYt.sync()}catch(e){}};
window.__carveeOnVis=function(h){if(h&&held)window.__carveeUnhold()};
d.addEventListener('play',function(e){var v=e.target;if(v&&v.tagName==='VIDEO')hold(v)},true);
d.addEventListener('playing',function(e){var v=e.target;if(!v||v.tagName!=='VIDEO')return;if(v.currentSrc!==src){src=v.currentSrc;t0=null}if(t0===null)t0=v.currentTime},true);
d.addEventListener('timeupdate',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||v.paused||v.ended||t0===null)return;if(held&&away()){window.__carveeUnhold();}else if(!held&&away()&&MD.get.call(v)&&!d.querySelector('.ad-showing,.ad-interrupting')){realMute(v,false);try{var mp=window.movie_player;mp&&mp.isMuted&&mp.isMuted()&&mp.unMute&&mp.unMute()}catch(x){}}var id=vid();if(!id||sent===id)return;if(d.querySelector('.ad-showing,.ad-interrupting'))return;if(v.currentTime-t0>=0.25){sent=id;window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({t:'audible',id:id}));if(held)setTimeout(window.__carveeUnhold,400)}}catch(x){}},true)}catch(e){}})();`;

// Deep: "the song must NEVER stop when I press search, while I search, or while the new song loads — only once the new one plays".
// Every pause the page itself asks for is already refused (pause guard); what is left are pauses WebKit makes on its own (iOS
// stops one page's sound when another page of the app starts sound). While the app has armed it (search, typing, results, a new
// song loading), such a pause is undone at once. A deliberate pause (player tap, lock screen / car / mini-bar pause, the old song's
// fade-out), an ended song and a muted standby page are never undone. It only ever calls play() on the same <video> where it
// stopped: never a seek, never a restart from 0, never a reload (a video whose source or position was changed, that has no data
// yet, or that is seeking is left alone).
export const KEEP_PLAYING_SCRIPT = String.raw`(function(){try{if(window.top!==window||window.__carveeKeepHook)return;window.__carveeKeepHook=1;var lt=new WeakMap();document.addEventListener('timeupdate',function(e){var v=e.target;if(v&&v.tagName==='VIDEO'&&!v.seeking)lt.set(v,v.currentTime)},true);try{window.addEventListener('storage',function(e){if(e&&e.key==='carvee-heard')window.__carveeKeepUntil=0})}catch(x){}document.addEventListener('pause',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||v.ended||!(Date.now()<(window.__carveeKeepUntil||0)))return;if(window.__carveeAllowPause===true||window.__carveeStandby===true||window.__carveeDragging)return;if(!v.currentSrc||v.readyState<2||v.seeking)return;var last=lt.get(v);if(typeof last!=='number'||Math.abs(v.currentTime-last)>2)return;var r=v.play();if(r&&r.catch)r.catch(function(){})}catch(x){}},true)}catch(e){}})();`;
export function keepPlayingScript(ms: number): string {
  const n = Math.max(0, Math.min(180000, Math.round(Number(ms) || 0)));
  return `try{window.__carveeKeepUntil=Date.now()+${n}}catch(e){};true;`;
}

export const UNHOLD_SCRIPT = `try{window.__carveeUnhold&&window.__carveeUnhold()}catch(e){};true;`;

/** True for the AUDIBLE_SCRIPT message of the expected video (any video when none is expected). */
export function isAudible(raw: string, vid?: string): boolean {
  try {
    const m = JSON.parse(raw);
    return !!m && m.t === "audible" && typeof m.id === "string" && (!vid || m.id === vid);
  } catch {
    return false;
  }
}

// Song change, made like YouTube's own (Deep's Video Lite reference, measured at 60 fps): at once the page jumps to the top, the
// player turns black, the NEW title is shown, and everything below becomes YouTube's flat grey rounded bars (no pulsing); the new
// page then fades in over it (its picture ~0.5 s later, see the delayed poster). CSS only, nothing moves, the song keeps playing.
export function skeletonOnScript(title = "", thumb = ""): string {
  const pic = /^https:\/\/i\d?\.ytimg\.com\/[\w/.-]+$/.test(thumb) ? thumb : "";
  return String.raw`try{var d=document,id='carvee-skel',T=` + JSON.stringify(title.slice(0, 200)) + ",P=" + JSON.stringify(pic) + String.raw`;if(!d.getElementById(id)){var R='ytm-single-column-watch-next-results-renderer',B='rgba(255,255,255,.12)',st=d.createElement('style');st.id=id;st.textContent='html.carvee-skel #player-container-id{background:#000!important}html.carvee-skel #player-container-id>*{opacity:0!important}html.carvee-skel '+R+' :is(h1,h2,h3,h4,p,span,a,button,yt-formatted-string,div){color:transparent!important;-webkit-text-fill-color:transparent!important}html.carvee-skel '+R+' :is(h1,h2,h3,h4,p,button,.yt-core-attributed-string):not(:empty){background-color:'+B+'!important;border-radius:999px!important;box-shadow:none!important;border-color:transparent!important}html.carvee-skel '+R+' :is(img,svg,yt-icon,c3-icon,.yt-spec-avatar-shape,ytm-thumbnail-overlay-time-status-renderer,badge-shape,.badge-shape-wiz,[class*=badge]){opacity:0!important}html.carvee-skel '+R+' :is(.media-item-thumbnail-container,ytm-comments-entry-point-header-renderer){background-color:'+B+'!important;border-radius:12px!important}html.carvee-skel '+R+' .media-item-thumbnail-container :is(ytm-thumbnail-cover,.video-thumbnail-container-large,div){background:none!important}html.carvee-skel '+R+' :is(.yt-spec-avatar-shape__button,ytm-profile-icon){background-color:'+B+'!important;border-radius:50%!important}html.carvee-skel '+R+' h2[data-carvee-title],html.carvee-skel '+R+' h2[data-carvee-title] *{background:none!important;color:#f1f1f1!important;-webkit-text-fill-color:#f1f1f1!important}';(d.head||d.documentElement).appendChild(st)}var h=d.querySelector('h2.ytVideoMetadataViewModelTitle,ytm-slim-video-metadata-section-renderer h2');if(h&&T){if(!h.hasAttribute('data-carvee-title'))h.setAttribute('data-carvee-old',h.textContent||'');h.setAttribute('data-carvee-title','1');var sp=h.querySelector('span')||h;sp.textContent=T}d.documentElement.classList.add('carvee-skel');try{window.scrollTo(0,0)}catch(e){}var pc=d.getElementById('player-container-id');if(pc&&P){pc.style.removeProperty('background');clearTimeout(window.__carveeSkelPic);window.__carveeSkelPic=setTimeout(function(){if(d.documentElement.classList.contains('carvee-skel'))pc.style.setProperty('background','#000 url("'+P+'") center/cover no-repeat','important')},500)}}catch(e){};true;`;
}
export const SKELETON_ON_SCRIPT = skeletonOnScript();
export const SKELETON_OFF_SCRIPT = String.raw`try{var d=document,pc=d.getElementById('player-container-id');clearTimeout(window.__carveeSkelPic);if(pc)pc.style.removeProperty('background');h=d.querySelector('h2[data-carvee-title]');if(h){var sp=h.querySelector('span')||h;sp.textContent=h.getAttribute('data-carvee-old')||'';h.removeAttribute('data-carvee-title');h.removeAttribute('data-carvee-old')}d.documentElement.classList.remove('carvee-skel')}catch(e){};true;`;

// Song change: the old song fades out (1.5 s, ease-out) before it stops. `video.volume` where the browser lets it be set; iOS
// keeps it read-only, so there (when `webAudio` is allowed: only a page that is about to be thrown away) a Web Audio gain does it.
// YouTube never sees the fade (its own volume setting is not touched or saved). `cb` runs when the fade is over (at once if no fade
// is possible), with the volume back at 1. `keep` (same <video> reused for the next song): no pause; the volume comes back at 1 as
// soon as the element starts loading the next song.
export const FADE_SCRIPT = String.raw`(function(){try{if(window.__carveeFadeOut)return;
document.addEventListener('volumechange',function(e){if(window.__carveeFading){e.stopImmediatePropagation();e.stopPropagation()}},true);
window.__carveeFadeOut=function(ms,webAudio,cb,keep){var done=false;function end(){if(done)return;done=true;window.__carveeFading=false;try{cb&&cb()}catch(e){}}
try{var v=document.querySelector('video');if(!v||v.paused||v.ended){end();return}
window.__carveeFading=true;var set=null,o=v.volume;
try{v.volume=0.5;if(Math.abs(v.volume-0.5)<0.01)set=function(x){v.volume=x};v.volume=o}catch(e){}
if(!set&&webAudio){try{var C=window.AudioContext||window.webkitAudioContext;var c=new C();if(c.state!=='running'&&c.resume)c.resume();if(c.state==='running'){var g=c.createGain();c.createMediaElementSource(v).connect(g);g.connect(c.destination);set=function(x){g.gain.value=x}}}catch(e){}}
if(!set){end();return}
var t0=Date.now();(function step(){var k=Math.min(1,(Date.now()-t0)/ms);set(Math.max(0,1-(1-Math.pow(1-k,3))));if(k<1){setTimeout(step,30);return}
if(keep){var back=function(){v.removeEventListener('loadstart',back);v.removeEventListener('emptied',back);window.__carveeFading=false;set(1)};v.addEventListener('loadstart',back);v.addEventListener('emptied',back);setTimeout(back,2000);end();return}
try{window.__carveeAllowPause=true;(HTMLMediaElement.prototype.__carveeRealPause||HTMLMediaElement.prototype.pause).call(v)}catch(e){}set(1);end()})()}catch(e){end()}}}catch(e){}})();`;

// YouTube's "Autoplay" (play the next video when one ends) is always on. YouTube keeps the switch in its PREF cookie (`f5=30000` =
// off, `f5=20000` = on), sent with every page load: it is set back to on at document start, and a switch showing "off" is turned back on whenever a
// video starts or the page changes (events only, no polling). CarVee's own end-of-video step plays the next song either way.
export const AUTONAV_SCRIPT = String.raw`(function(){try{` +
  HOST +
  String.raw`
function ck(){try{var m=document.cookie.match(/(?:^|; )PREF=([^;]*)/);var pref=m?m[1]:'';if(/(^|&)f5=20000(&|$)/.test(pref))return;if(/(^|&)f5=\d+(&|$)/.test(pref))pref=pref.replace(/(^|&)f5=\d+(?=&|$)/,'$1f5=20000');else pref=pref?(pref+'&f5=20000'):'f5=20000';document.cookie='PREF='+pref+'; domain=.youtube.com; path=/; max-age=63072000; secure'}catch(e){}}
function btn(){try{var b=document.querySelector('.ytwAutonavToggleButtonHost[aria-pressed="false"]');if(b)b.click()}catch(e){}}
ck();['yt-navigate-finish','state-navigateend'].forEach(function(n){window.addEventListener(n,function(){ck();setTimeout(btn,600)})});
document.addEventListener('playing',function(){ck();btn()},true);
// the switch is only drawn while the player's controls show (after a tap on the video)
document.addEventListener('touchend',function(){setTimeout(btn,500)},{capture:true,passive:true});
}catch(e){}})();true;`;

export const NEXT_SCRIPT = String.raw`try{window.__carveeRemote?window.__carveeRemote.next():(window.__carveeYt&&window.__carveeYt.next())}catch(e){};true;`;
export const PREV_SCRIPT = String.raw`try{window.__carveeRemote?window.__carveeRemote.prev():(window.__carveeYt&&window.__carveeYt.prev())}catch(e){};true;`;

/**
 * Play another video in the (one) watch page: YouTube's own in-page navigation (a link click, same page, same player), like a tap on
 * a related video. Falls back to a normal load only if YouTube's router did not take it within 2.5 s. The same video does nothing.
 */
export function watchSwitchScript(url: string): string {
  const u = JSON.stringify(url);
  return (
    String.raw`try{window.__carveeAllowPause=false;var u=` +
    u +
    String.raw`;var idOf=function(x){try{var y=new URL(x,location.href);var v=y.searchParams.get('v');if(v)return v;var m=/^\/(shorts|live|embed)\/([^/?#]+)/.exec(y.pathname);return m?m[2]:''}catch(e){return ''}};var want=idOf(u);if(want&&want===idOf(location.href)){}else{var a=document.createElement('a');a.href=u;a.setAttribute('data-carvee-switch','1');a.style.cssText='position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';(document.querySelector('ytm-app')||document.body||document.documentElement).appendChild(a);a.click();setTimeout(function(){try{a.remove()}catch(e){}},0);setTimeout(function(){try{if(want&&idOf(location.href)!==want)location.assign(u)}catch(e){}},2500)}}catch(e){try{location.assign(` +
    u +
    String.raw`)}catch(x){}};true;`
  );
}

/** Docked (true) or full screen (false): while docked the page takes no swipe-down of its own. The page layout is never changed. */
export function miniClassScript(on: boolean): string {
  return `try{window.__carveeSplit&&window.__carveeSplit.mini(${on ? "true" : "false"})}catch(e){};true;`;
}

// ---------------------------------------------------------------------------------------------------------------------
// SINGLE-PAGE mode (the default, like Video Lite): ONE WebView is YouTube's whole mobile site. YouTube's own watch page, its own
// in-page navigation and its own mini-bar above Home / Shorts / You; CarVee draws nothing over it except the back-to-CarVee button.
// Not the default any more (no swipe-down bar on m.youtube.com): only with EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE=true.
export function youtubeSinglePage(singlePageFlag: string | undefined): boolean {
  // Build 143 showed m.youtube.com has NO mini-player of its own (none in its code): one page cannot keep the song while browsing.
  // The two-page layout is the default again; the single page only with EXPO_PUBLIC_YOUTUBE_SINGLE_PAGE=true.
  return String(singlePageFlag ?? "").trim().toLowerCase() === "true";
}

/**
 * Document-start script for the single page. Event-driven, passive listeners only, no timers:
 *  - a tap anywhere on a feed / results item (thumbnail, inline-preview overlay, "Tap to unmute") opens that video's normal watch
 *    page straight away (YouTube's own in-page navigation via the item's link), never the muted inline preview;
 *  - muted inline previews never play off the watch page (they would download video next to the song and take the tap);
 *  - a hold or swipe on the player never changes the speed (YouTube's long-press 2x) or jumps (double-tap ±10 s): only the
 *    progress bar seeks, and the speed menu still works (it is not on the video surface);
 *  - a hand-picked video tells CarVee (user-play) so it may take over from the radio.
 */
export const SINGLE_PAGE_SCRIPT = String.raw`(function(){try{
if(window.__carveeSingle)return;window.__carveeSingle=1;
function post(o){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function onWatch(){return /^\/(watch|shorts|live)/.test(location.pathname)}
var ITEM='ytm-media-item,ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-rich-item-renderer,ytm-video-card-renderer';
var lastTouch=0;
document.addEventListener('click',function(e){try{var t=e.target;if(!t||!t.closest)return;var it=t.closest(ITEM);if(!it)return;lastTouch=Date.now();
  var a=t.closest('a[href]');if(a&&/\/watch\?|\/shorts\//.test(a.getAttribute('href')||''))return;
  if(t.closest('button,[role="button"]')&&!t.closest('ytm-thumbnail-cover,.media-item-thumbnail-container,.inline-player-container,ytm-inline-playback-renderer,.video-thumbnail-container-large'))return;
  var link=it.querySelector('a[href*="/watch?v="],a[href^="/shorts/"]');if(!link)return;
  e.preventDefault();e.stopImmediatePropagation();link.click()}catch(x){}},true);
var lastTap=0;document.addEventListener('click',function(){lastTap=Date.now()},true);
// a muted start off the watch page with no tap just before it = an inline preview (a tap that opens a video is never touched)
function preview(v){return !onWatch()&&v.muted&&Date.now()-lastTap>4000&&!document.querySelector('ytm-miniplayer video,.ytm-miniplayer video')}
['play','playing','volumechange','timeupdate'].forEach(function(n){document.addEventListener(n,function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO')return;if(preview(v)){if(!v.paused)(HTMLMediaElement.prototype.__carveeRealPause||HTMLMediaElement.prototype.pause).call(v);return}if(n==='play'&&Date.now()-lastTouch<2500)post({t:'user-play'})}catch(x){}},true)});
var PLAYER='#player-container-id,#player,#movie_player,.html5-video-player,ytm-miniplayer';
var BAR='ytm-progress-bar,.ytm-progress-bar,[class*="progress-bar"],[class*="ProgressBar"],[class*="progressBar"],.ytp-progress-bar,[role="slider"]';
var g={on:false,until:0,t:0,at:0,id:'',fix:false};
function curId(){var m=location.search.match(/[?&]v=([^&]+)/);return m?m[1]:location.pathname}
function guarded(){return g.on||Date.now()<g.until}
document.addEventListener('touchstart',function(e){try{lastTouch=Date.now();var t=e.target;if(!t||!t.closest||!t.closest(PLAYER)||t.closest(BAR)){g.on=false;return}var v=document.querySelector('video');g.on=true;g.t=v?v.currentTime:0;g.at=Date.now();g.id=curId()}catch(x){}},{capture:true,passive:true});
function endG(){if(g.on){g.on=false;g.until=Date.now()+700}}
document.addEventListener('touchend',endG,{capture:true,passive:true});
document.addEventListener('touchcancel',endG,{capture:true,passive:true});
document.addEventListener('ratechange',function(e){try{var v=e.target;if(v&&v.tagName==='VIDEO'&&guarded()&&v.playbackRate!==1)v.playbackRate=1}catch(x){}},true);
document.addEventListener('seeking',function(e){try{var v=e.target;if(!v||v.tagName!=='VIDEO'||g.fix||!guarded()||curId()!==g.id)return;var want=g.t+(v.paused?0:(Date.now()-g.at)/1000);if(Math.abs(v.currentTime-want)<1.5)return;g.fix=true;v.currentTime=want;setTimeout(function(){g.fix=false},0)}catch(x){g.fix=false}},true);
}catch(e){}})();true;`;
