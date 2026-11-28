// "Is a video or audio playing in a browser page right now?" Reported by a small script injected into Zuvia's browser pages.
// Used so no interstitial interrupts playback.
import { createStore } from "./store-kit";

export const pageMediaPlaying = createStore(false);

/** Injected into browser pages. Reports every 2 s while a media element is playing, and once when it stops. */
export const MEDIA_WATCH_SCRIPT = `(function(){try{if(window.__zuviaMedia)return;window.__zuviaMedia=1;var last=null;function playing(){var m=document.querySelectorAll('video,audio');for(var i=0;i<m.length;i++){var e=m[i];if(!e.paused&&!e.ended&&e.readyState>2)return true}return false}function tick(){var p=playing();if(p!==last||p){last=p;window.ReactNativeWebView.postMessage(JSON.stringify({zuviaMedia:p}))}}setInterval(tick,2000);document.addEventListener('pause',tick,true);document.addEventListener('playing',tick,true);document.addEventListener('ended',tick,true)}catch(e){}})();true;`;

/** Parse a WebView message; returns true / false for a media report, null for anything else. */
export function parseMediaMessage(data: string): boolean | null {
  try {
    const v = JSON.parse(data) as { zuviaMedia?: unknown };
    return typeof v?.zuviaMedia === "boolean" ? v.zuviaMedia : null;
  } catch {
    return null;
  }
}
