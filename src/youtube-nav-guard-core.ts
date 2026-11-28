// Keeps CarVee's YouTube WebViews inside CarVee. The mobile site's "Open app" button is a plain link to
// vnd.youtube://… (with redirect_app_store_ios=1 as the App Store fallback); the embed has "Watch on YouTube" links.
// Pure functions + one injected script, unit-tested with `node --test`.

const WEB = /^(https?|about|blob|data):/i;

const APP_STORE_HOSTS = /(^|\.)(apps\.apple\.com|itunes\.apple\.com|onelink\.me|app\.adjust\.com|app\.goo\.gl|youtube\.app\.goo\.gl|page\.link)$/i;

function hostOf(url: string): string {
  const m = /^https?:\/\/([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase() : "";
}

/** True for anything that would leave CarVee: other apps' URL schemes, the App Store, YouTube's "open in app" redirects. */
export function isBlockedExternalUrl(url: string): boolean {
  if (!url) return false;
  if (!WEB.test(url)) return true; // vnd.youtube:, youtube:, itms-apps:, mailto:, tel:, …
  const host = hostOf(url);
  if (host && APP_STORE_HOSTS.test(host)) return true;
  if (/[?&]redirect_app_store_ios=/i.test(url)) return true;
  if (/[?&](feature|itc_campaign)=mweb_c3_open_app/i.test(url)) return true;
  return false;
}

/** The in-app browser (m.youtube.com and every other site): web pages only, never an app hand-off. */
export function shouldAllowBrowserNavigation(url: string): boolean {
  return WEB.test(url) && !isBlockedExternalUrl(url);
}

/**
 * The player WebView only ever shows our own player page. Frames inside it (YouTube's iframe) may load,
 * but the top frame can never navigate away, and no frame can hand off to the YouTube app or the App Store.
 */
export function shouldAllowEmbedNavigation(url: string, playerPageBase: string, isTopFrame: boolean): boolean {
  if (isBlockedExternalUrl(url)) return false;
  if (/^(about|blob|data):/i.test(url)) return true;
  if (!isTopFrame) return true;
  return url.startsWith(playerPageBase);
}

export const OPEN_APP_LINK_SELECTOR =
  'a[href^="vnd.youtube"],a[href^="youtube:"],a[href*="redirect_app_store_ios"],a[href*="mweb_c3_open_app"]';

/**
 * Injected before content loads on youtube.com only. Hides YouTube's "Open App" link and swallows its taps (a belt for the
 * native navigation block above). It does not touch the player, the video, ads, or YouTube's logo.
 */
export const YOUTUBE_OPEN_APP_BLOCK_SCRIPT = `(function(){try{var h=location.hostname;if(!/(^|\\.)youtube(-nocookie)?\\.com$/.test(h))return;}catch(e){return}
var SEL=${JSON.stringify(OPEN_APP_LINK_SELECTOR)};
function bad(a){try{var u=a.getAttribute('href')||'';return /^(vnd\\.youtube|youtube:)/i.test(u)||/redirect_app_store_ios|mweb_c3_open_app/.test(u);}catch(e){return false}}
function block(e){try{var n=e.target;while(n&&n!==document){if(n.tagName==='A'&&bad(n)){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();return}n=n.parentNode}}catch(x){}}
['click','touchend','pointerup'].forEach(function(t){document.addEventListener(t,block,true)});
function css(){try{if(document.getElementById('carvee-no-open-app'))return;var s=document.createElement('style');s.id='carvee-no-open-app';s.textContent=SEL+'{display:none!important}';(document.head||document.documentElement).appendChild(s)}catch(e){}}
css();document.addEventListener('DOMContentLoaded',css);
})();true;`;
