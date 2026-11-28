// Pure helpers for the in-app browser's m.youtube.com player (no React Native).
// Metadata and transport go through the page's own <video> / movie_player — no stream extraction.

export type YoutubePageMeta = {
  type: "yt-meta";
  title: string;
  artist: string;
  artworkUrl?: string;
  playing: boolean;
  /** Real speed of the <video>: playbackRate while it is actually advancing, 0 when paused, ended or still loading. */
  rate?: number;
  elapsed: number;
  duration: number;
  url?: string;
  videoId?: string;
  /** The <video> event that produced this report ("playing", "pause", ...; "resync" when CarVee asked); "" for a timed refresh. */
  ev?: string;
};

// Injected at document start, scoped to YouTube hosts by the caller. Exposes window.__carveeYt so lock-screen
// and CarPlay Now Playing commands can play, pause, seek and skip on the page player, and posts title / channel / artwork / timing.
export const YOUTUBE_MEDIA_SCRIPT = "(function(){try{\nvar h=location.hostname;\nif(!/(^|\\.)youtube(-nocookie)?\\.com$/.test(h)&&h!=='youtu.be')return;\ntry{if(window.top&&window.top!==window)return}catch(e){}\nfunction vid(){return document.querySelector('video')}\nfunction player(){return window.movie_player||null}\nfunction click(sel){var n=document.querySelector(sel);if(n){n.click();return true}return false}\nfunction play(){window.__carveeAllowPause=false;var p=player();if(p&&typeof p.playVideo==='function'){try{p.playVideo();return}catch(e){}}var v=vid();if(v){var r=v.play();if(r&&r.catch)r.catch(function(){})}}\nfunction pause(){window.__carveeAllowPause=true;var p=player();if(p&&typeof p.pauseVideo==='function'){try{p.pauseVideo();return}catch(e){}}var v=vid();if(v)v.pause()}\nfunction seek(t){t=Number(t);if(!isFinite(t)||t<0)return;var p=player();if(p&&typeof p.seekTo==='function'){try{p.seekTo(t,true);return}catch(e){}}var v=vid();if(v)v.currentTime=t}\nvar lastSeek=null;function seekBy(d){var v=vid();var n=Date.now();var base=lastSeek&&n-lastSeek.at<1500?lastSeek.t:(v?v.currentTime:0);var t=base+Number(d||0);if(!isFinite(t))return;var D=v?v.duration:0;if(isFinite(D)&&D>0)t=Math.min(t,D);t=Math.max(0,t);lastSeek={t:t,at:n};seek(t)}\nfunction related(){var id=videoId();var as=document.querySelectorAll('ytm-video-with-context-renderer a[href*=\"/watch?v=\"],ytm-compact-video-renderer a[href*=\"/watch?v=\"],ytm-media-item a[href*=\"/watch?v=\"]');for(var i=0;i<as.length;i++){var m=(as[i].getAttribute('href')||'').match(/[?&]v=([\\w-]{6,20})/);if(m&&m[1]!==id)return m[1]}return ''}\nfunction go(id,list){if(window.__carveeFadeOut&&!window.__carveeGoFaded&&window.__carveeFresh===true&&Date.now()-(window.__carveeRemoteAt||0)<4000){window.__carveeFadeOut(1500,false,function(){window.__carveeGoFaded=true;try{go(id,list)}finally{window.__carveeGoFaded=false}},true);return}try{if(window.__carveeSkipReload===true&&window.__carveeFresh===true&&Date.now()-(window.__carveeRemoteAt||0)<4000){location.replace('/watch?v='+encodeURIComponent(id)+(list?'&list='+encodeURIComponent(list):''));return}if(window.__carveeFresh===true&&!(Date.now()-(window.__carveeRemoteAt||0)<4000)){var om=list?{type:'yt-open',id:String(id),list:String(list)}:{type:'yt-open',id:String(id)};try{var oa=document.querySelector('a[href*=\"/watch?v='+id+'\"]'),oi=oa&&oa.closest('ytm-media-item,ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-rich-item-renderer'),oh=oi&&oi.querySelector('h3,h4,.media-item-headline,[class*=headline]');if(oh)om.title=(oh.textContent||'').trim().slice(0,200)}catch(e){}window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(om));return}var a=document.querySelector('a[href*=\"/watch?v='+id+'\"]');if(a&&typeof a.click==='function'){a.click();return}var p=player();if(window.__carveeFresh===true&&p&&typeof p.loadVideoById==='function'){p.loadVideoById(String(id));return}location.assign('/watch?v='+encodeURIComponent(id))}catch(e){}}\nfunction next(){window.__carveeWant='*';var p=player();if(window.__carveeFresh===true){var lm=location.search.match(/[?&]list=([\\w-]+)/);if(lm){try{var pl=p&&p.getPlaylist&&p.getPlaylist();var pi=p&&p.getPlaylistIndex?p.getPlaylistIndex():-1;var nx=pl&&pl[pi+1];if(!nx){var cur=videoId(),ids=[],as=document.querySelectorAll('a[href*=\"list='+lm[1]+'\"]');for(var k=0;k<as.length;k++){var mm=(as[k].getAttribute('href')||'').match(/[?&]v=([\\w-]{6,20})/);if(mm&&ids.indexOf(mm[1])<0)ids.push(mm[1])}var ci=ids.indexOf(cur);nx=ci>=0?ids[ci+1]:ids.filter(function(x){return x!==cur})[0]}if(nx){go(nx,lm[1]);return}}catch(e){}var r1=related();if(r1){go(r1);return}}else{var r0=related();if(r0){go(r0);return}}}if(p&&typeof p.nextVideo==='function'){try{p.nextVideo();return}catch(e){}}if(click('.ytp-next-button')||click('button[aria-label*=\"Next\"]')||click('a[aria-label*=\"Next\"]'))return;var r=related();if(r)go(r)}\nfunction hist(){try{return JSON.parse(localStorage.getItem('__carveeHist')||'[]')}catch(e){return []}}\nfunction trackHist(){try{var id=videoId();if(!id)return;var h=hist();if(h[h.length-1]!==id){h.push(id);if(h.length>40)h.shift();localStorage.setItem('__carveeHist',JSON.stringify(h))}}catch(e){}}\nfunction prev(){window.__carveeWant='*';var v=vid();if(v&&v.currentTime>3){seek(0);return}try{var h=hist(),cur=videoId();while(h.length&&h[h.length-1]===cur)h.pop();if(h.length){var back=h.pop();localStorage.setItem('__carveeHist',JSON.stringify(h));go(back);return}}catch(e){}var p=player();if(p&&typeof p.previousVideo==='function'){try{p.previousVideo();return}catch(e){}}click('.ytp-prev-button')||click('button[aria-label*=\"Previous\"]')}\nfunction attr(sel,name){var n=document.querySelector(sel);return n?(name?n.getAttribute(name):n.textContent)||'':''}\nfunction vdata(){var p=player();if(p&&typeof p.getVideoData==='function'){try{return p.getVideoData()||{}}catch(e){}}return {}}\nfunction videoId(){var d=vdata();if(d&&d.video_id)return String(d.video_id);var m=location.search.match(/[?&]v=([^&]+)/)||location.pathname.match(/\\/(shorts|embed)\\/([^/?]+)/);return m?(m[2]||m[1]):''}\nfunction meta(){\n  var d=vdata();\n  var title=(d.title||attr('meta[property=\"og:title\"]','content')||document.title||'').replace(/ - YouTube$/,'').replace(/^\\(\\d+\\)\\s*/,'').trim();\n  var artist=(d.author||attr('meta[name=\"author\"]','content')||'').trim();\n  if(!artist){var a=document.querySelector('a[href*=\"/@\"],a[href*=\"/channel/\"],.slim-owner-channel-name,yt-formatted-string.ytd-channel-name,#channel-name');if(a)artist=(a.textContent||'').trim()}\n  var id=videoId();\n  var art=id?'https://i.ytimg.com/vi/'+encodeURIComponent(id)+'/hqdefault.jpg':(attr('meta[property=\"og:image\"]','content')||'').trim();\n  var v=vid();\n  var dur=v&&isFinite(v.duration)?v.duration:0;\n  return {type:'yt-meta',title:title,artist:artist,artworkUrl:art,playing:!!(v&&!v.paused&&!v.ended&&window.__carveeHeld!==true),rate:v&&!v.paused&&!v.ended&&window.__carveeHeld!==true&&v.readyState>=3?(v.playbackRate||1):0,elapsed:v?v.currentTime:0,duration:dur,url:location.href,videoId:id,ev:lastEv};\n}\nvar lastEv='';function send(){try{trackHist();if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(meta()))}catch(e){}lastEv=''}\nvar sq=0;function sendSoon(e){if(e&&typeof e.type==='string'&&(!lastEv||e.type!=='timeupdate'))lastEv=e.type;if(sq)return;sq=1;setTimeout(function(){sq=0;send()},60)}\nvar lastId='';function watchId(){return /^\\/(watch|shorts)/.test(location.pathname)?videoId():''}function arm(id){window.__carveeAllowPause=false;if(window.__carveeArm)clearInterval(window.__carveeArm);var n=0;var me=window.__carveeArm=setInterval(function(){n++;try{if(n>24||videoId()!==id||window.__carveeAllowPause===true){clearInterval(me);return}var v=vid();if(v&&!v.paused){if(n>2)clearInterval(me);return}if(v&&!v.ended&&v.readyState>=1)play()}catch(e){clearInterval(me)}},500)}function track(){var id=watchId();if(id&&id!==lastId){lastId=id;window.__carveeWant=id;arm(id)}}\nfunction wanted(){var w=window.__carveeWant;return !!w&&window.__carveeAllowPause!==true&&(w==='*'||w===videoId())}\nfunction kick(){try{var v=vid();if(v&&v.paused&&!v.ended&&v.readyState>=1&&wanted())play()}catch(e){}}\nfunction sync(){kick();lastEv='resync';send()}\nwindow.__carveeYt={play:play,pause:pause,seek:seek,seekBy:seekBy,next:next,prev:prev,meta:meta,sync:sync,go:go};\nfunction hook(){var v=vid();if(!v||v.__carvee)return;v.__carvee=1;['play','playing','pause','ended','loadedmetadata','durationchange','emptied','seeked','waiting','ratechange'].forEach(function(n){v.addEventListener(n,sendSoon)});['loadedmetadata','loadeddata','canplay'].forEach(function(n){v.addEventListener(n,kick)});v.addEventListener('playing',function(){window.__carveeWant=''});v.addEventListener('ended',function(){var id=videoId();var bg=window.__carveeBackground===true;if(bg){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'yt-skip'}))}catch(e){}window.__carveeRemoteAt=Date.now();window.__carveeAllowPause=false}(window.setTimeout||setTimeout)(function(){try{var w=vid();if(w&&w.ended&&videoId()===id&&/^\\/(watch|shorts)/.test(location.pathname)){window.__carveeGoFaded=bg;try{next()}finally{window.__carveeGoFaded=false}}}catch(e){}},2000)});send()}\n['yt-navigate-finish','yt-page-data-updated','state-navigateend'].forEach(function(n){window.addEventListener(n,function(){setTimeout(function(){track();send()},300)})});\nvar lastTu=0;function wake(e){hook();track();sendSoon(e)}try{['loadstart','loadedmetadata','play','playing'].forEach(function(n){document.addEventListener(n,wake,true)});document.addEventListener('timeupdate',function(){var n=Date.now();if(n-lastTu<5000)return;lastTu=n;sendSoon()},true)}catch(e){}hook();track();\n}catch(e){}})();true;";

export function youtubeCommand(name: "play" | "pause" | "next" | "prev"): string {
  if (name === "pause") {
    return `try{window.__carveeAllowPause=true;window.__carveeYt&&window.__carveeYt.pause()}catch(e){}true;`;
  }
  if (name === "play") {
    return `try{window.__carveeAllowPause=false;window.__carveeYt&&window.__carveeYt.play()}catch(e){}true;`;
  }
  return `try{window.__carveeYt&&window.__carveeYt.${name}()}catch(e){}true;`;
}

export function youtubeSeekCommand(seconds: number): string {
  const n = Number.isFinite(Number(seconds)) ? Number(seconds) : 0;
  return `try{window.__carveeYt&&window.__carveeYt.seek(${n})}catch(e){}true;`;
}

// Lock-screen / CarPlay back 10 s / forward 10 s from the native command centre. WebKit may deliver the same press to the page's
// Media Session too: both go through the page's one remote seek, which applies each press once.
export function youtubeRemoteSeekByCommand(delta: number): string {
  const n = Number.isFinite(Number(delta)) ? Number(delta) : 0;
  return `try{window.__carveeRemote&&window.__carveeRemote.seekBy?window.__carveeRemote.seekBy(${n},'n'):window.__carveeYt&&window.__carveeYt.seekBy(${n})}catch(e){}true;`;
}

export function youtubeSeekByCommand(delta: number): string {
  const n = Number.isFinite(Number(delta)) ? Number(delta) : 0;
  return `try{window.__carveeYt&&window.__carveeYt.seekBy(${n})}catch(e){}true;`;
}

// Accepts yt-meta (page player) and yt-time (resume position) messages from the YouTube WebView.
export function parseYoutubePageMessage(
  raw: string,
): { type: string; list?: string; title?: string; artist?: string; artworkUrl?: string; playing?: boolean; rate?: number; elapsed?: number; duration?: number; t?: number; url?: string; videoId?: string; ev?: string } | null {
  try {
    const msg = JSON.parse(raw);
    if (!msg || typeof msg !== "object") return null;
    // Next / previous reached the page (WebKit's own lock-screen buttons or CarVee's): the playing song stops here.
    if (msg.type === "yt-skip") return { type: "yt-skip" };
    // Lock-screen play / pause that reached the page through WebKit (the page has already played / paused itself).
    if (msg.type === "yt-remote" && (msg.cmd === "play" || msg.cmd === "pause")) return { type: "yt-remote", ev: msg.cmd };
    // Two-page watch page: open this video as a fresh watch page (the playing one keeps playing until the new one has started).
    if (msg.type === "yt-open" && typeof msg.id === "string" && /^[\w-]{6,20}$/.test(msg.id)) {
      const list = typeof msg.list === "string" && /^[\w-]{2,80}$/.test(msg.list) ? msg.list : undefined;
      const title = typeof msg.title === "string" && msg.title ? { title: msg.title.slice(0, 200) } : {};
      return list ? { type: "yt-open", videoId: msg.id, list, ...title } : { type: "yt-open", videoId: msg.id, ...title };
    }
    if (msg.type === "yt-time" && typeof msg.t === "number" && Number.isFinite(msg.t)) {
      return { type: "yt-time", t: msg.t, url: typeof msg.url === "string" ? msg.url : undefined };
    }
    if (msg.type === "yt-meta") {
      const elapsed = typeof msg.elapsed === "number" && Number.isFinite(msg.elapsed) ? msg.elapsed : 0;
      const duration = typeof msg.duration === "number" && Number.isFinite(msg.duration) ? msg.duration : 0;
      return {
        type: "yt-meta",
        title: typeof msg.title === "string" ? msg.title : "",
        artist: typeof msg.artist === "string" ? msg.artist : "",
        artworkUrl: typeof msg.artworkUrl === "string" ? msg.artworkUrl : undefined,
        playing: !!msg.playing,
        rate: typeof msg.rate === "number" && Number.isFinite(msg.rate) && msg.rate >= 0 ? msg.rate : undefined,
        elapsed,
        duration,
        url: typeof msg.url === "string" ? msg.url : undefined,
        videoId: typeof msg.videoId === "string" && msg.videoId ? msg.videoId : undefined,
        ev: typeof msg.ev === "string" && msg.ev ? msg.ev.slice(0, 24) : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

// Decides whether a yt-meta message is worth sending on to the car / lock screen. The page reports once a second, but
// the system extrapolates elapsed time from the playback rate, so only a track change, a play / pause flip, a new
// duration or a seek (elapsed jumping off the extrapolated position) is published.
export type YoutubeMetaLast = { title: string; artist: string; artworkUrl: string; playing: boolean; duration: number; elapsed: number; at: number; rate?: number };

/** Speed the lock screen extrapolates with: the real <video> rate when the page reported one, else 1 while playing. */
export function lockScreenRate(m: { playing: boolean; rate?: number }): number {
  if (!m.playing) return 0;
  return typeof m.rate === "number" && Number.isFinite(m.rate) && m.rate >= 0 ? m.rate : 1;
}

export function shouldPublishYoutubeMeta(
  last: YoutubeMetaLast | null,
  next: { title: string; artist: string; artworkUrl?: string; playing: boolean; elapsed: number; duration: number; rate?: number },
  nowMs: number,
): boolean {
  if (!last) return true;
  if (last.title !== next.title || last.artist !== next.artist || last.artworkUrl !== (next.artworkUrl ?? "")) return true;
  if (last.playing !== next.playing) return true;
  if (lockScreenRate(last) > 0 !== lockScreenRate(next) > 0) return true;
  if (Math.abs(last.duration - next.duration) > 1) return true;
  const expected = last.elapsed + (lockScreenRate(last) * (nowMs - last.at)) / 1000;
  if (Math.abs(next.elapsed - expected) > 2.5) return true;
  // A slow refresh so the lock screen position never drifts for long.
  return nowMs - last.at > 15000;
}

// ---------------------------------------------------------------------------------------------------------------------
// Flicker guard (1.0.5 fix). Every publish reaches the car (CarPlay tab bar refresh) and the lock screen, so a page that
// reports two conflicting states a second apart (a pause / play fight with the page, an ad or helper frame posting its
// own idle state, a title that is briefly "YouTube" while the page navigates) must not turn into a rebuild per message.
//  * a blank title is never published (the page is between videos; the last real title stays);
//  * a change of title / channel / picture / play state must be seen again at least YT_META_CONFIRM_MS later before it is
//    published, so a one-message blip never gets through;
//  * at most one publish per YT_META_MIN_GAP_MS, and at most YT_META_STORM_MAX per YT_META_STORM_WINDOW_MS.
// ---------------------------------------------------------------------------------------------------------------------
export const YT_META_CONFIRM_MS = 450;
export const YT_META_MIN_GAP_MS = 700;
export const YT_META_STORM_WINDOW_MS = 10000;
export const YT_META_STORM_MAX = 6;

type YoutubeMetaNext = { title: string; artist: string; artworkUrl?: string; playing: boolean; elapsed: number; duration: number; rate?: number };

/**
 * What the gate decided: false = nothing to send; true = send this report; stateOnly = the <video> really stopped (or stalled)
 * while the page already names the next video, so the lock screen keeps the current title but stops its clock at `elapsed`.
 */
export type YoutubeMetaDecision = boolean | { stateOnly: true; playing: boolean; rate: number; elapsed: number };

export function createYoutubeMetaGate() {
  let last: YoutubeMetaLast | null = null;
  let pending: { key: string; since: number } | null = null;
  let published: number[] = [];

  const commit = (next: YoutubeMetaNext, now: number) => {
    last = { title: next.title, artist: next.artist, artworkUrl: next.artworkUrl ?? "", playing: next.playing, duration: next.duration, elapsed: next.elapsed, at: now, rate: lockScreenRate(next) };
    published.push(now);
    pending = null;
    return true;
  };
  const elapsedNow = (now: number) => (last ? last.elapsed + (lockScreenRate(last) * Math.max(0, now - last.at)) / 1000 : 0);

  return {
    reset() {
      last = null;
      pending = null;
      published = [];
    },
    /**
     * Next / previous was pressed (lock screen, wheel, car): the song that was playing stops now, so the lock-screen clock must
     * stop too (rate 0) until the new video really plays. Returns the position to show, or null when nothing was published yet.
     */
    freeze(now: number): number | null {
      if (!last) return null;
      const elapsed = elapsedNow(now);
      last = { ...last, elapsed, at: now, rate: 0 };
      pending = null;
      return elapsed;
    },
    // True when `next` should be sent on to the car and the lock screen. `ev` = the <video> event behind the report: those are
    // facts (the element really started / stopped), so a play-state change goes through at once instead of waiting to be seen
    // twice. Waiting for a second report is what left the lock screen "playing" after a skip while locked: no second report came.
    accept(next: YoutubeMetaNext, now: number, ev?: string): YoutubeMetaDecision {
      if (!next.title.trim()) return false;
      if (!last) return commit(next, now);
      if (ev) {
        const track = last.title !== next.title || last.artist !== next.artist || last.artworkUrl !== (next.artworkUrl ?? "");
        const flip = last.playing !== next.playing || lockScreenRate(last) > 0 !== lockScreenRate(next) > 0;
        if (!track) {
          if (flip || shouldPublishYoutubeMeta(last, next, now)) return commit(next, now);
          return false;
        }
        // The new video is really playing (or CarVee asked for the truth on return to the app): show it now.
        if ((ev === "playing" && lockScreenRate(next) > 0) || ev === "resync") return commit(next, now);
        // The page already names the next video but it is not playing yet: keep the title, stop the clock.
        if (lockScreenRate(next) === 0 && lockScreenRate(last) > 0) {
          const elapsed = elapsedNow(now);
          last = { ...last, elapsed, at: now, rate: 0, playing: next.playing };
          return { stateOnly: true, playing: next.playing, rate: 0, elapsed };
        }
      }
      if (!shouldPublishYoutubeMeta(last, next, now)) {
        pending = null;
        return false;
      }
      const stateChange =
        last.title !== next.title || last.artist !== next.artist || last.artworkUrl !== (next.artworkUrl ?? "") || last.playing !== next.playing;
      if (stateChange) {
        const key = `${next.title}|${next.artist}|${next.artworkUrl ?? ""}|${next.playing ? 1 : 0}`;
        if (!pending || pending.key !== key) {
          pending = { key, since: now };
          return false;
        }
        if (now - pending.since < YT_META_CONFIRM_MS) return false;
      }
      if (now - last.at < YT_META_MIN_GAP_MS) return false;
      published = published.filter((t) => now - t < YT_META_STORM_WINDOW_MS);
      if (published.length >= YT_META_STORM_MAX) return false;
      return commit(next, now);
    },
  };
}
