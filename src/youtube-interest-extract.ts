// Injected into m.youtube.com search pages (and only those) to read video id, title, thumbnail and duration
// from ytInitialData or the DOM. Posts {type:"yt-search-results", videos, url}. Does not send data off-device.
export const YOUTUBE_SEARCH_EXTRACT_SCRIPT = `(function(){try{
  var h=location.hostname;
  if(!/(^|\\.)youtube(-nocookie)?\\.com$/.test(h)&&h!=='youtu.be')return;
  function textOf(t){
    if(!t)return'';
    if(typeof t==='string')return t;
    if(t.simpleText)return t.simpleText;
    if(t.accessibility&&t.accessibility.accessibilityData&&t.accessibility.accessibilityData.label)return t.accessibility.accessibilityData.label;
    if(Array.isArray(t.runs))return t.runs.map(function(r){return r&&r.text||'';}).join('');
    return'';
  }
  function thumbOf(t,id){
    try{
      var list=(t&&t.thumbnails)||(t&&t.thumbnail&&t.thumbnail.thumbnails)||[];
      for(var i=list.length-1;i>=0;i--){var u=list[i]&&list[i].url;if(u&&/^https:\\/\\//i.test(u))return u;}
    }catch(e){}
    return id?'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg':'';
  }
  function push(out,seen,rec){
    if(!rec||!rec.id||!rec.title||seen[rec.id])return;
    seen[rec.id]=1;
    out.push(rec);
  }
  function fromRenderer(v,short){
    if(!v)return null;
    var id=v.videoId||v.video_id||(v.navigationEndpoint&&v.navigationEndpoint.watchEndpoint&&v.navigationEndpoint.watchEndpoint.videoId)||'';
    if(!id&&v.onTap&&v.onTap.innertubeCommand&&v.onTap.innertubeCommand.reelWatchEndpoint)id=v.onTap.innertubeCommand.reelWatchEndpoint.videoId||'';
    var title=textOf(v.title)||textOf(v.headline)||textOf(v.overlayMetadata&&v.overlayMetadata.primaryText)||textOf(v.accessibilityText)||'';
    var length=textOf(v.lengthText)||textOf(v.lengthText2)||textOf(v.thumbnailOverlays&&v.thumbnailOverlays[0]&&v.thumbnailOverlays[0].thumbnailOverlayTimeStatusRenderer&&v.thumbnailOverlays[0].thumbnailOverlayTimeStatusRenderer.text)||'';
    var ch=textOf(v.ownerText)||textOf(v.shortBylineText)||textOf(v.longBylineText)||textOf(v.subtitle)||'';
    if(!id||!title)return null;
    return{id:id,title:title,channel:ch,thumbnail:thumbOf(v.thumbnail||v,id),durationText:length,short:!!short};
  }
  function walk(n,out,seen){
    if(!n||typeof n!=='object')return;
    if(Array.isArray(n)){n.forEach(function(x){walk(x,out,seen);});return;}
    if(n.videoRenderer)push(out,seen,fromRenderer(n.videoRenderer,false));
    if(n.compactVideoRenderer)push(out,seen,fromRenderer(n.compactVideoRenderer,false));
    if(n.gridVideoRenderer)push(out,seen,fromRenderer(n.gridVideoRenderer,false));
    if(n.reelItemRenderer)push(out,seen,fromRenderer(n.reelItemRenderer,true));
    if(n.shortsLockupViewModel)push(out,seen,fromRenderer(n.shortsLockupViewModel,true));
    for(var k in n){if(k==='videoRenderer'||k==='compactVideoRenderer'||k==='gridVideoRenderer'||k==='reelItemRenderer'||k==='shortsLockupViewModel')continue;walk(n[k],out,seen);}
  }
  function initial(){
    if(window.ytInitialData)return window.ytInitialData;
    var scripts=document.getElementsByTagName('script');
    for(var i=0;i<scripts.length;i++){
      var t=scripts[i].textContent||'';
      var idx=t.indexOf('ytInitialData');
      if(idx<0)continue;
      var eq=t.indexOf('=',idx);
      if(eq<0)continue;
      var start=t.indexOf('{',eq);
      if(start<0)continue;
      var depth=0;
      for(var j=start;j<t.length;j++){
        var c=t.charCodeAt(j);
        if(c===123)depth++;
        else if(c===125){depth--;if(depth===0){try{return JSON.parse(t.slice(start,j+1));}catch(e){break;}}}
      }
    }
    return null;
  }
  function fromDom(){
    var out=[],seen={};
    var links=document.querySelectorAll('a[href*="/watch?v="],a[href*="/shorts/"]');
    for(var i=0;i<links.length;i++){
      var a=links[i];
      var href=a.getAttribute('href')||'';
      var m=href.match(/[?&]v=([A-Za-z0-9_-]{6,20})/)||href.match(/\\/shorts\\/([A-Za-z0-9_-]{6,20})/);
      if(!m)continue;
      var title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.textContent||'').trim();
      title=title.replace(/\\s+/g,' ').replace(/ - YouTube$/i,'');
      if(!title||title.length<2)continue;
      var short=/\\/shorts\\//.test(href);
      push(out,seen,{id:m[1],title:title,channel:'',thumbnail:'https://i.ytimg.com/vi/'+m[1]+'/hqdefault.jpg',durationText:'',short:short});
    }
    return out;
  }
  var out=[],seen={};
  walk(initial(),out,seen);
  if(!out.length)out=fromDom();
  if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'yt-search-results',videos:out,url:location.href,query:(function(){try{return new URLSearchParams(location.search).get('search_query')||new URLSearchParams(location.search).get('q')||'';}catch(e){return'';}})()}));
}catch(e){}}());true;`;
