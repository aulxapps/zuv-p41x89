// YouTube ad / tracker blocking for CarVee's m.youtube.com pages (owner's decision, 23 Nov 2026, accepting the App Store / YouTube
// terms risk). Pure: no React Native imports (unit-tested with `node --test`).
//
// Three light layers, none of them polling:
//  1. NATIVE (WKContentRuleList, compiled once by iOS): ad and ad-tracking requests are never made (DoubleClick, AdSense / pagead,
//     ad stats, ptracking, mid-roll fetches). Scoped to youtube.com pages only (CarVee's own AdMob ads are never touched).
//  2. CSS (in the same rule list + a document-start style): promoted cards and ad slots in the feeds are not drawn.
//  3. PAGE SCRIPT (document start): removes the ad schedule (adPlacements / playerAds / adSlots) from the player data YouTube
//     receives, so pre-roll and mid-roll ads are never scheduled. If an ad still starts (YouTube changed something), it is skipped
//     on the media events themselves: jump to its end / press "Skip". The real video is never paused or seeked.
// Kill switch: EXPO_PUBLIC_YOUTUBE_ADBLOCK=false turns all three off.

export function youtubeAdblockEnabled(flag: string | undefined): boolean {
  const v = (flag ?? "").trim().toLowerCase();
  return !(v === "false" || v === "0" || v === "off" || v === "no");
}

/** Requests that are only ads or ad measurement. Each is a WebKit url-filter (a simple regex: no alternation). */
export const AD_URL_FILTERS = [
  "^https?://([^/]+\\.)?doubleclick\\.net/",
  "^https?://([^/]+\\.)?googlesyndication\\.com/",
  "^https?://([^/]+\\.)?googleadservices\\.com/",
  "^https?://([^/]+\\.)?2mdn\\.net/",
  "^https?://imasdk\\.googleapis\\.com/",
  "^https?://([^/]+\\.)?youtube\\.com/api/stats/ads",
  "^https?://([^/]+\\.)?youtube\\.com/pagead/",
  "^https?://([^/]+\\.)?youtube\\.com/ptracking",
  "^https?://([^/]+\\.)?youtube\\.com/get_midroll_",
  "^https?://([^/]+\\.)?youtube\\.com/pcs/activeview",
  "^https?://([^/]+\\.)?google\\.com/pagead/",
];

/** Ad slots / promoted cards in m.youtube.com feeds, search and watch pages. */
export const AD_SELECTORS = [
  "ytm-promoted-sparkles-web-renderer",
  "ytm-promoted-video-renderer",
  "ytm-companion-ad-renderer",
  "ytm-ad-slot-renderer",
  "ad-slot-renderer",
  "ytm-in-feed-ad-layout-renderer",
  "ytm-display-ad-renderer",
  "ytm-statement-banner-renderer",
  ".ytp-ad-overlay-container",
  ".ytp-ad-image-overlay",
  "ytm-rich-item-renderer:has(> ad-slot-renderer)",
  "ytm-rich-item-renderer:has(ytm-ad-slot-renderer)",
];

const YT_DOMAIN = ["*youtube.com"];

/** WKContentRuleList JSON (compiled natively once). Every rule only applies on youtube.com pages. */
export function adblockRuleList(): string {
  const rules: object[] = AD_URL_FILTERS.map((f) => ({ trigger: { "url-filter": f, "if-domain": YT_DOMAIN }, action: { type: "block" } }));
  rules.push({ trigger: { "url-filter": ".*", "if-domain": YT_DOMAIN }, action: { type: "css-display-none", selector: AD_SELECTORS.join(", ") } });
  return JSON.stringify(rules);
}

const HOST = String.raw`var h=location.hostname;if(!/(^|\.)youtube\.com$/.test(h))return;try{if(window.top!==window)return}catch(e){return}`;

/** Document-start script for every CarVee YouTube page (browse + watch). Event-driven only. */
export const ADBLOCK_PAGE_SCRIPT =
  String.raw`(function(){try{` +
  HOST +
  String.raw`
if(window.__carveeAdb)return;window.__carveeAdb=1;
var KEYS=['adPlacements','playerAds','adSlots','adBreakHeartbeatParams'];
function prune(o){try{if(o&&typeof o==='object'){for(var i=0;i<KEYS.length;i++){if(Object.prototype.hasOwnProperty.call(o,KEYS[i]))delete o[KEYS[i]]}if(o.playerResponse&&typeof o.playerResponse==='object')prune(o.playerResponse)}}catch(e){}return o}
window.__carveeAdPrune=prune;
// first video of a page load: the player data embedded in the HTML
var ipr;try{var d0=Object.getOwnPropertyDescriptor(window,'ytInitialPlayerResponse');if(!d0||d0.configurable){Object.defineProperty(window,'ytInitialPlayerResponse',{configurable:true,enumerable:true,get:function(){return ipr},set:function(v){ipr=prune(v)}})}}catch(e){}
// every later video (YouTube's in-page navigation, XHR or fetch): the player data is parsed with JSON.parse or Response.json.
// One cheap property check per parse; nothing is cloned or parsed twice.
function hasAds(o){return !!o&&typeof o==='object'&&(KEYS.some(function(k){return k in o})||(!!o.playerResponse&&typeof o.playerResponse==='object'&&KEYS.some(function(k){return k in o.playerResponse})))}
try{var JP=JSON.parse;if(!JP.__carvee){var jp=function(){var r=JP.apply(this,arguments);try{if(hasAds(r))prune(r)}catch(e){}return r};jp.__carvee=1;JSON.parse=jp}}catch(e){}
try{var RP=window.Response&&window.Response.prototype,RJ=RP&&RP.json;if(RJ&&!RJ.__carvee){var rj=function(){return RJ.apply(this,arguments).then(function(o){try{if(hasAds(o))prune(o)}catch(e){}return o})};rj.__carvee=1;RP.json=rj}}catch(e){}
// ad slots in feeds (also covered natively)
function css(){try{if(document.getElementById('carvee-adb-css'))return;var s=document.createElement('style');s.id='carvee-adb-css';s.textContent=` +
  "'" +
  AD_SELECTORS.join(",").replace(/'/g, "\\'") +
  "{display:none!important}'" +
  String.raw`;(document.head||document.documentElement).appendChild(s)}catch(e){}}
css();document.addEventListener('DOMContentLoaded',css);
// safety net: an ad that still starts is skipped on its own media events (never touches the real video)
function adShowing(){var p=document.getElementById('movie_player')||document.querySelector('.html5-video-player');return !!p&&/(^|\s)ad-(showing|interrupting)(\s|$)/.test(p.className||'')}
function skip(e){try{if(!adShowing())return;var b=document.querySelector('.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button,.ytp-ad-skip-button-container button');if(b){b.click();return}var v=e&&e.target&&e.target.tagName==='VIDEO'?e.target:document.querySelector('video');if(v&&isFinite(v.duration)&&v.duration>0&&v.currentTime<v.duration)v.currentTime=v.duration}catch(x){}}
['loadedmetadata','durationchange','playing'].forEach(function(n){document.addEventListener(n,skip,true)});
}catch(e){}})();true;`;
