/*
 * PWA shell cache for the Kansai Event Guide.
* v712 build refresh (2026-12-10).
 * It caches the application shell and same-origin assets. Event data itself
 * lives in the app's IndexedDB cache, not here. Event images from the known
 * image hosts are kept in a separate runtime cache (v382) so events the user
 * has viewed stay readable offline. Google Sheets responses, notifications,
 * and cloud/account sync are not cached here.
 */
'use strict';

var CACHE_PREFIX='kg-event-guide-shell-';
var CACHE_NAME=CACHE_PREFIX+'v1410';
var SHELL_FILES=[
  './index.html',
  './app.webmanifest',
  './pwa-ui.js',
  /* 編集・プロフィール編集・データ引っ越し・地図は開く時だけ読み込む
     （v1062）。初期インストールでも先取りしない。初回に開いた時に
     下のfetch処理でこの版のキャッシュへ入る */
  './account-config.js',
  './account.js',
  './editor-config.js',
  './pwa-worker.js',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './icons/icon.svg',
  /* 切り分けPWAのシェルも版と一緒に先取りする（2026-12-29）:
     軽量版/タイムライン/特集がオフラインでも起動でき、版更新で
     シェルも新しくなる。中身の本体は index.html が担う */
  './special/lite.html',
  './special/lite.webmanifest',
  './special/timeline.html',
  './special/timeline.webmanifest',
  './special/curated.html',
  './special/curated.webmanifest'
  /* 補助データJSON（artists/dict/readings/venue-supp/seasonal）と
     qrcode.js はインストール時に先取りしない（v1239 起動白画面対策）:
     更新インストールが起動直後の回線を奪い、白画面・データ取得を
     遅らせていた。初回利用時に下のfetch処理（assetsはASSETS_CACHE、
     qrcodeはシェルキャッシュ）へ入り、以後は保存済みが即返る */
];
/* 補助データJSON（会場・アーティスト・辞書・画像表など assets/*.json）の
   保存先。版数キャッシュと分け、版が上がっても消さない。起動のたびに
   venues.json（約1.9MB）等をネットワーク優先で取り直すと、タブ/PWAの
   起動が通信待ちと再解析で重くなるため、保存済みを即返して裏で
   条件付き再検証（ETag）し、次回起動から新しい写しを使う。
   正本はシート側で、プロフィールはシート取得分が上書きする。
   sheet-sources.json だけは月別ソースの有効/無効が掲載範囲に直結する
   ため対象外とし、従来どおりネットワーク優先で取る */
var ASSETS_CACHE='kg-event-guide-assets-v1';
var DATA_SHARD_CACHE='kg-event-guide-shards-v1';
var RAW_GH_BASE='https://raw.githubusercontent.com/n2007osakadensi-art/Kansai-event-guide/main/';
var assetsRevalAt={};
function isAssetsJson(url){
  return url.origin===self.location.origin&&
    url.pathname.indexOf('/assets/')>=0&&
    url.pathname.endsWith('.json')&&
    !url.pathname.endsWith('/sheet-sources.json');
}
function isDataShardJson(url){
  return url.origin===self.location.origin&&
    url.pathname.indexOf('/data/')>=0&&
    url.pathname.endsWith('.json');
}
var SCOPE_URL=new URL(self.registration.scope);
function absolute(path){return new URL(path,SCOPE_URL).href;}
function rawMirroredUrl(url){
  var sp=SCOPE_URL.pathname||'/';
  var rel=url.pathname.indexOf(sp)===0?url.pathname.slice(sp.length):url.pathname.replace(/^\/+/,'');
  return RAW_GH_BASE+rel;
}
function isAppApi(url){return url.origin===self.location.origin&&url.pathname.indexOf('/api/')===0;}
function isShellRequest(request,url){
  return request.mode==='navigate'||
    ['script','style','image','font','manifest'].indexOf(request.destination)>=0||
    url.pathname.indexOf('/assets/')>=0||
    url.pathname.endsWith('.webmanifest');
}
function cached(request,cache,isNavigation){
  return cache.match(request,{ignoreSearch:true}).then(function(found){
    if(found)return found;
    if(isNavigation){
      /* 現行キャッシュに無くても、前世代の保存済み画面へ落とす。
         公開の合間に404が返っても、GitHubの404画面を見せないため */
      return caches.match(absolute('./index.html'),{ignoreSearch:true}).then(function(index){
        return index||caches.match(absolute('./'),{ignoreSearch:true});
      });
    }
    return undefined;
  });
}
function retryPage(){
  return new Response('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>関西イベントガイド</title><body style="font-family:system-ui,sans-serif;max-width:36em;margin:12vh auto;padding:1.2em;line-height:1.7"><h1>関西イベントガイド</h1><p>サイトを更新中です。自動で再読み込みします。</p><script>setTimeout(function(){location.reload();},3000);<\/script></body></html>',{
    status:503,
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
  });
}

self.addEventListener('install',function(event){
  /* v1395 読み込み安定化（更新のたびに重たい対策）:
     版更新時、従来は全シェルファイルを cache:'reload' で取り直して
     版確定を待ってから skipWaiting していた。版が変わった更新直後の
     初回起動で、全ファイルの再取得＋index本文の読み切りが串行に集中し、
     回線と解析で重たく・取得不安定になっていた。
     ここでは版確定を待たずに early skipWaiting して、更新直後は
     保存済み（旧版）の画面を即返させる。新キャッシュは裏で
     非ブロッキングに構築し、版が確定してから次回起動で切り替える。
     旧index＋新部品の混ざり防止（版一致チェック）は、裏構築の最終段で
     満たす。版が取れなかった場合は新キャッシュを破棄し、旧SWを継続 */
  var installDone=(async function(){
    var indexVersion=null;
    /* 先にindex.htmlだけ版確認（本文を読み切る）。全ファイルの取得は
       ここを通さず、下で裏構築する */
    try{
      var idxResp=await fetch(absolute('./index.html'),{cache:'reload',credentials:'same-origin'});
      if(idxResp&&idxResp.ok&&idxResp.type==='basic'){
        var txt=await idxResp.clone().text();
        var m=txt.match(/__kgShell='(v\d+)'/);
        indexVersion=m?m[1]:null;
      }
    }catch(ignore){ indexVersion=null; }
    /* 版が取れない場合は、裏構築せず旧SW（旧キャッシュ）をそのまま
       継続させる。空の新キャッシュで置き換えると保存済み画面まで消える */
    if(!indexVersion){
      await caches.delete(CACHE_NAME);
      throw new Error('shell index unavailable');
    }
    /* early skipWaiting: 更新直後の初回表示を保存済み（旧版）で即返し、
       起動の回線集中を避ける。裏構築完了後に activate が新キャッシュへ
       切り替える */
    try{ await self.skipWaiting(); }catch(e){}
    /* 版が取れた。現行キャッシュと一致していれば既存の裏更新で良いが、
       版更新（CACHE_NAMEと異なる）の場合は新キャッシュを別名で裏構築 */
    var buildName=CACHE_PREFIX+indexVersion;
    if(buildName===CACHE_NAME){
      /* 同版（初インストール等）: 既存の通り CACHE_NAME に載せる */
      var cache=await caches.open(CACHE_NAME);
      await Promise.all(SHELL_FILES.map(async function(path){
        var url=absolute(path);
        try{
          var response=await fetch(new Request(url,{cache:'reload',credentials:'same-origin'}));
          if(response&&response.ok&&response.type==='basic'){
            await cache.put(url,response.clone());
          }
        }catch(ignore){
          /* 単一ファイルの取得失敗は裏構築を止めない。版確定はindexのみで判定 */
        }
      }));
      return;
    }
    /* 版更新: 新キャッシュを別名で裏構築（版＝indexVersion）。版一致は
       最終段で確定し、確定前に新キャッシュを載せない */
    try{ await caches.delete(buildName); }catch(e){}
    var buildCache=await caches.open(buildName);
    await Promise.all(SHELL_FILES.map(async function(path){
      var url=absolute(path);
      try{
        var response=await fetch(new Request(url,{cache:'reload',credentials:'same-origin'}));
        if(response&&response.ok&&response.type==='basic'){
          await buildCache.put(url,response.clone());
        }
      }catch(ignore){
        /* 単一ファイルの取得失敗は裏構築を止めない */
      }
    }));
    /* 裏構築中にindexが取れなかった（公開の合間の404等）場合は
       新キャッシュを破棄し、旧SWの保存済みを継続 */
    var builtIdx=await buildCache.match(absolute('./index.html'));
    if(!builtIdx){
      try{ await caches.delete(buildName); }catch(e){}
    }
  })();
  event.waitUntil(installDone);
});

self.addEventListener('activate',function(event){
  event.waitUntil((async function(){
    var names=await caches.keys();
    var shellNames=names.filter(function(n){return n.indexOf(CACHE_PREFIX)===0;});
    /* v1395: 版更新時は install が新キャッシュを別名（版付き）で裏構築した。
       activate で版番号が最も新しいキャッシュを現行（CACHE_NAME）へ
       切り替え、旧世代を消す。版が取れず裏構築されなかった場合は、
       既存の CACHE_NAME をそのまま継続 */
    var maxVer=-1, keepName=null;
    shellNames.forEach(function(n){
      var m=n.match(/^kg-event-guide-shell-v(\d+)$/);
      if(m){ var v=parseInt(m[1],10); if(v>maxVer){ maxVer=v; keepName=n; } }
    });
    if(keepName && keepName!==CACHE_NAME){
      /* 新キャッシュを現行へ。fetch側が CACHE_NAME を参照するので、
         切替後に CACHE_NAME を新名へ張り替える（var のため再代入可） */
      CACHE_NAME=keepName;
    }
    /* 現行以外のシェル世代を消す（旧index＋新部品の混ざり防止） */
    await Promise.all(shellNames.map(function(name){
      return name!==CACHE_NAME?caches.delete(name):Promise.resolve(false);
    }));
    /* opaque旧画像キャッシュを消す */
    await Promise.all(names.filter(n=>n.startsWith('kg-event-guide-imgcache-')&&n!==IMG_CACHE).map(n=>caches.delete(n)));
    await self.clients.claim();
  })());
});

var IMG_CACHE='kg-event-guide-imgcache-v2';
var IMG_HOSTS=['www.notion.so','notion.so','storage.googleapis.com','pbs.twimg.com','prod-files-secure.s3.us-west-2.amazonaws.com','n2007osakadensi-art.github.io','cdn.jsdelivr.net','drive.google.com','drive.usercontent.google.com','lh3.googleusercontent.com','d13rtcers002cb.cloudfront.net','cdn.funity.live','prcdn.freetls.fastly.net','i.ytimg.com','images.unsplash.com','raw.githubusercontent.com','images.microcms-assets.io','cdn.sanity.io','images.ctfassets.net','cdn.shopify.com'];
/* lh4/lh5等のgoogleusercontent、WordPress.com系はサブドメインが
   変わるため接尾辞で受ける（v1232） */
var IMG_HOST_SUFFIXES=['.googleusercontent.com','.files.wordpress.com','.wp.com'];
function isImgHost(hostname){
  if(IMG_HOSTS.indexOf(hostname)>=0)return true;
  for(var i=0;i<IMG_HOST_SUFFIXES.length;i++){
    var suf=IMG_HOST_SUFFIXES[i];
    if(hostname.length>suf.length&&hostname.slice(-suf.length)===suf)return true;
  }
  return false;
}
var imgTrimBusy=false;
var imgTrimLast=0;
function trimImgCache(cache){
  if(imgTrimBusy)return;
  /* keys() の全走査を毎回やらない（画像表示のたびに走っていた） */
  var now=Date.now();
  if(now-imgTrimLast<60000)return;
  imgTrimLast=now;
  imgTrimBusy=true;
  cache.keys().then(function(keys){
    if(keys.length>800){
      var extra=keys.slice(0,keys.length-720);
      return Promise.all(extra.map(function(k){return cache.delete(k);}));
    }
  }).catch(function(){}).then(function(){ imgTrimBusy=false; });
}

function isCacheableImage(resp){
  if(!resp||resp.status!==200)return false;
  var ct=(resp.headers.get('content-type')||'').toLowerCase();
  /* octet-stream は実画像の配信形態として実測あり（CloudFront等）。
     text/html 等の200エラー頁・中継画面を画像として固定化しない */
  return ct.indexOf('image/')===0||ct.indexOf('application/octet-stream')===0;
}
var shellRevalSeen={};
var imgHostFail={};
var IMG_DEAD_HOSTS=['prcdn.freetls.fastly.net','www.shochikugeino.co.jp','sites.google.com','static.wixstatic.com'];
function imgHostCircuitOpen(host){
  /* Drive/Notion/jsDelivr等で別画像が数枚落ちても、同ホストの正常な
     2枚目以降まで503にしない。遮断は403実測ホストだけ */
  if(IMG_DEAD_HOSTS.indexOf(host)<0) return false;
  var h=imgHostFail[host]; if(!h) return false;
  if(Date.now()-h.first>60000){ delete imgHostFail[host]; return false; }
  return h.n>=8 && Date.now()-h.last<30000;
}
function imgHostNote(host,ok){
  if(ok){ delete imgHostFail[host]; return; }
  var now=Date.now(), h=imgHostFail[host];
  if(!h||now-h.first>60000) imgHostFail[host]={n:1,first:now,last:now};
  else { h.n++; h.last=now; }
}
var imgRevalSeen={};
var imgRevalQueue=[];
var imgRevalActive=0;
function imgRevalidate(cache,request){
  return new Promise(function(resolve){
    if(imgRevalQueue.length>=20){ resolve(); return; }
    imgRevalQueue.push({cache:cache,request:request,resolve:resolve});
    imgRevalPump();
  });
}
function imgRevalPump(){
  while(imgRevalActive<1 && imgRevalQueue.length){
    var job=imgRevalQueue.shift();
    imgRevalActive++;
    (async function(){
      try{
        await new Promise(function(r){ setTimeout(r,10000); });
        var r2=await fetch(job.request);
        if(isCacheableImage(r2)){ await job.cache.put(job.request,r2.clone()); trimImgCache(job.cache); }
      }catch(e){}
      imgRevalActive--;
      job.resolve();
      imgRevalPump();
    })();
  }
}

self.addEventListener('fetch',function(event){
  var request=event.request;
  if(request.method!=='GET')return;
  var url=new URL(request.url);
  /* 公開プレビュー遷移（?kgpreview=1、v1409）: 管理者の端末で「未ログインの
     見え方」を確認する専用画面なのに、保存済みの古いindex.html（ignoreSearch
     一致でkgpreview対応前のHTML）が返ると管理者画面と同じ表示になり、反映確認に
     ならない（2027-01-02 Kota報告）。キャッシュを一切使わずネットワーク必須。
     オフライン時は古い管理者画面ではなく「更新中」ページを返す */
  if(request.mode==='navigate' && /(?:\?|&)kgpreview=1(?:&|$)/.test(url.search || '')){
    event.respondWith(fetch(new Request(request,{cache:'no-store'})).then(function(r){ return (r&&r.ok)?r:retryPage(); },function(){ return retryPage(); }));
    return;
  }
  /* イベント画像（既知の画像ホストのみ）: 一度表示した画像を端末に残し、
     オフラインでも見られるようにする。容量の上限として古いものから消す */
  var isSameOriginEventImage=url.origin===self.location.origin&&url.pathname.indexOf('/images/')>=0;
  if(request.destination==='image'&&(isSameOriginEventImage||(url.origin!==self.location.origin&&isImgHost(url.hostname)))){
    event.respondWith((async function(){
      var cache=await caches.open(IMG_CACHE);
      /* kgretry付きは失敗後の取り直し（v1232）: 保存済みを返さず
         ネットワークで取り直し、成功したら kgretry を外した正規URLの
         保存を置き換える。取り直しURLのまま保存すると重複が溜まる */
      var isRetry=url.searchParams.has('kgretry');
      var cacheKey=request;
      if(isRetry){
        var cu=new URL(request.url);
        cu.searchParams.delete('kgretry');
        cacheKey=cu.href;
      }
      var hit=isRetry?null:await cache.match(request);
      if(hit&&!isCacheableImage(hit)){ await cache.delete(request); hit=null; }
      if(hit){
        /* 差し替え反映（v615）: キャッシュを即返しつつ裏で取り直し、
           次に表示するときは新しい画像にする。従来はキャッシュ優先のみで、
           同じURLのまま画像が差し替わっても端末に反映されなかった。
           v1114: 一覧スクロールで画像が何十枚も出るたびに全枚を裏で
           取り直すと通信とキャッシュ書き込みが競合して引っかかるため、
           同じURLはSW起動中1回だけ・同時2件まで・少し遅らせて取り直す */
        /* v1236: 一覧サムネイル（width/name/sz付き）と同一オリジン画像は
           裏で再取得しない。スクロールで見た画像を全部取り直すと、
           まだ表示されていない画像の取得と回線を奪い合って間欠表示になる。
           差し替え確認は原寸URLだけ・同時1件・10秒遅延に限定する */
        var isThumbRequest=url.searchParams.has('width')||url.searchParams.has('name')||url.searchParams.has('sz')||url.searchParams.has('w')
          ||url.pathname.indexOf('/profile_images/')>=0||url.hostname==='i.ytimg.com'||/=[whs]\d+(-[a-z0-9-]+)?$/.test(url.pathname);
        if(!isSameOriginEventImage&&!isThumbRequest&&!imgRevalSeen[request.url]){
          imgRevalSeen[request.url]=1;
          event.waitUntil(imgRevalidate(cache,request));
        }
        return hit;
      }
      if(!isRetry&&!isSameOriginEventImage&&imgHostCircuitOpen(url.hostname)){
        return new Response('',{status:503,statusText:'Image host circuit open'});
      }
      try{
        var resp=await fetch(request);
        if(isSameOriginEventImage&&(!resp||(resp.status===429||resp.status>=500))){
          try{ var rAltImg=await fetch(rawMirroredUrl(url),{mode:'cors'}); if(isCacheableImage(rAltImg)) resp=rAltImg; }catch(ignoreAlt){}
        }
        if(!isSameOriginEventImage) imgHostNote(url.hostname, isCacheableImage(resp)||(resp.status!==403&&resp.status!==404));
        /* v1237 安定性: opaque応答はエラー頁の可能性があるため保存しない。
           保存すると壊れた画像がキャッシュに残り続け、読み込み不良が
           固定化する。表示自体はそのまま返す */
        if(isCacheableImage(resp)){
          /* 保存完了を待たずに画像を返す（v1239）: キャッシュ書き込み
             待ちが表示を遅らせていた。保存は裏で完結させる */
          var imgClone=resp.clone();
          event.waitUntil((async function(){
            try{ await cache.put(cacheKey,imgClone); trimImgCache(cache); }catch(ignore){}
          })());
        }
        return resp;
      }catch(e){
        if(isSameOriginEventImage){
          try{
            var rAltImg2=await fetch(rawMirroredUrl(url),{mode:'cors'});
            if(isCacheableImage(rAltImg2)){
              var imgClone2=rAltImg2.clone();
              event.waitUntil((async function(){ try{ await cache.put(cacheKey,imgClone2); trimImgCache(cache); }catch(ignore){} })());
              return rAltImg2;
            }
          }catch(ignoreAlt2){}
        }
        return new Response('',{status:503,statusText:'Offline'});
      }
    })());
    return;
  }
  if(isAssetsJson(url)){
    event.respondWith((async function(){
      var key=url.origin+url.pathname;
      var cache=await caches.open(ASSETS_CACHE);
      var hit=await cache.match(key);
      if(!hit) hit=await caches.match(key,{ignoreSearch:true});
      /* v1326耐負荷対策: 保存済みがある場合の裏再検証は15分クールダウンを設け、
         GitHub Pagesの429/5xxや通信障害時はraw.githubusercontent.comへ自動退避する */
      var skipReval=!!(hit && assetsRevalAt[key] && (Date.now()-assetsRevalAt[key]<15*60*1000));
      var reval=skipReval?Promise.resolve(null):(async function(){
        assetsRevalAt[key]=Date.now();
        try{
          var r=await fetch(new Request(key,{cache:'no-cache',credentials:'same-origin'}));
          if(!r||(!r.ok&&(r.status===429||r.status>=500))){
            try{ var rAlt=await fetch(rawMirroredUrl(url),{mode:'cors',cache:'no-cache'}); if(rAlt&&rAlt.ok) r=rAlt; }catch(ignoreAlt){}
          }
          if(r&&r.ok&&(r.type==='basic'||r.type==='cors')){ try{ await cache.put(key,r.clone()); }catch(ignore){} }
          return r;
        }catch(e){
          try{
            var rAlt2=await fetch(rawMirroredUrl(url),{mode:'cors',cache:'no-cache'});
            if(rAlt2&&rAlt2.ok&&(rAlt2.type==='basic'||rAlt2.type==='cors')){ try{ await cache.put(key,rAlt2.clone()); }catch(ignore){} return rAlt2; }
          }catch(ignoreAlt2){}
          return null;
        }
      })();
      if(hit){ event.waitUntil(reval); return hit; }
      var resp=await reval;
      return resp||new Response('',{status:503,statusText:'Offline'});
    })());
    return;
  }
  if(isDataShardJson(url)){
    event.respondWith((async function(){
      var shardKey=url.origin+url.pathname;
      try{
        var sr=await fetch(request);
        if(sr&&sr.ok){
          var srClone=sr.clone();
          event.waitUntil((async function(){ try{ var sc=await caches.open(DATA_SHARD_CACHE); await sc.put(shardKey,srClone); }catch(ignore){} })());
          return sr;
        }
        if(sr&&(sr.status===429||sr.status>=500)){
          try{
            var srAlt=await fetch(rawMirroredUrl(url),{mode:'cors',cache:'no-cache'});
            if(srAlt&&srAlt.ok){
              var srAltClone=srAlt.clone();
              event.waitUntil((async function(){ try{ var sc2=await caches.open(DATA_SHARD_CACHE); await sc2.put(shardKey,srAltClone); }catch(ignore){} })());
              return srAlt;
            }
          }catch(ignoreSrAlt){}
          var scHit=await caches.open(DATA_SHARD_CACHE).then(function(c){return c.match(shardKey);});
          if(scHit) return scHit;
        }
        return sr;
      }catch(e){
        try{
          var srAlt2=await fetch(rawMirroredUrl(url),{mode:'cors',cache:'no-cache'});
          if(srAlt2&&srAlt2.ok){
            var srAltClone2=srAlt2.clone();
            event.waitUntil((async function(){ try{ var sc3=await caches.open(DATA_SHARD_CACHE); await sc3.put(shardKey,srAltClone2); }catch(ignore){} })());
            return srAlt2;
          }
        }catch(ignoreSrAlt2){}
        var scHit2=await caches.open(DATA_SHARD_CACHE).then(function(c){return c.match(shardKey);}).catch(function(){return null;});
        return scHit2||new Response('',{status:503,statusText:'Offline'});
      }
    })());
    return;
  }
  /* 切り分けPWA（special/*.html）は本体シェルと混ぜない（2026-12-29
     軽量版未反映事故）: 本体SWの遷移処理は保存済みindex.htmlで代用し、
     storeNavが軽量版の応答でindexキャッシュを上書きしていたため、
     軽量版を開いても本体が出る／修正が反映されない形だった。
     special配下の画面とmanifestはネットワーク優先で取り、自分の
     URLのキャッシュだけを落ち先にする。本体indexへは落とさない */
  if(url.origin===self.location.origin&&url.pathname.indexOf('/special/')>=0&&
     (request.mode==='navigate'||request.destination==='manifest')){
    event.respondWith((async function(){
      var cache=await caches.open(CACHE_NAME);
      try{
        var r=await fetch(new Request(request,{cache:'no-cache'}));
        if(r&&r.ok&&r.type==='basic'){
          var rc=r.clone();
          event.waitUntil(cache.put(request,rc).catch(function(){}));
          return r;
        }
        var hit=await cache.match(request,{ignoreSearch:true});
        return hit||r;
      }catch(e){
        var hit2=await cache.match(request,{ignoreSearch:true});
        if(hit2)return hit2;
        if(request.mode==='navigate')return retryPage();
        return new Response('',{status:503,statusText:'Offline'});
      }
    })());
    return;
  }
  if(url.origin!==self.location.origin||isAppApi(url)||!isShellRequest(request,url))return;
  var isNavigation=request.mode==='navigate';
  event.respondWith((async function(){
    var cache=await caches.open(CACHE_NAME);
    /* コード部品（JS/CSS/フォント/マニフェスト/同一オリジン画像）は
       現行版キャッシュ優先。毎回ネットワーク優先だと遅い回線で詳細・編集が
       無反応に見え、HTTPキャッシュの旧部品と新画面が混ざることもあった。
       データJSON（assets/）と画面遷移は従来どおりネットワーク優先 */
    if(!isNavigation && ['script','style','font','manifest','image'].indexOf(request.destination)>=0){
      var hitPart=await cached(request,cache,false);
      if(hitPart){
        /* 裏で取り直して保存を新しくする（2026-12-15キャッシュ調査）:
           従来は現行キャッシュ優先のみで、SW更新が失敗した端末では
           部品・同一オリジン画像が古いまま固定された。表示は保存済みを
           即返し（速さ維持）、次回表示から新しい部品になる */
        if(!shellRevalSeen[request.url]){
          shellRevalSeen[request.url]=1;
          event.waitUntil((async function(){
            try{
              var r2=await fetch(new Request(request,{cache:'no-cache'}));
              var qv=url.searchParams.get('v');
              /* 版付き部品（editor.js?v=1247等）は現行版と一致する時だけ保存。
                 公開途中の新部品を旧版キャッシュへ混ぜない */
              if(r2&&r2.ok&&r2.type==='basic'&&(!qv||CACHE_NAME===CACHE_PREFIX+'v'+qv)) await cache.put(request,r2.clone());
            }catch(e){}
          })());
        }
        return hitPart;
      }
    }
    /* 画面遷移（v1239 起動白画面対策）: 従来はネットワーク優先で
       最大4秒待ち、さらに約3MBの本文を clone().text() で読み切って
       から返していたため、遅い回線では保存済み画面があるのに
       白画面が数秒続いた。保存済み画面がある場合はネットワークと
       700msだけ競わせ、間に合えば最新画面（従来どおり同じ起動で
       新版）、間に合わなければ保存済み画面を即返して取得は裏で
       続け、次回起動用の保存を更新する。本文の版確認とキャッシュ
       保存は常に応答を返した後の裏処理で、ストリーミングを止めない。
       条件付き再検証（no-cache＝ETag確認）は従来どおり */
    function storeNav(cloneResp){
      return (async function(){
        /* 本体シェル（index/ルート）以外の遷移応答でindexキャッシュを
           上書きしない。切り分けページは上のspecial経路で処理済み */
        if(!/(^|\/)index\.html$/.test(url.pathname)&&url.pathname!==SCOPE_URL.pathname)return;
        try{
          var navTxt=await cloneResp.clone().text();
          var navM=navTxt.match(/__kgShell='(v\d+)'/);
          if(navM && CACHE_NAME!==CACHE_PREFIX+navM[1]){
            /* 新版画面を保存したら旧世代シェルは消す（2026-12-21:
               構文エラーの旧画面が残り続け、再読み込みでも旧版へ
               戻された。404時の落ち先は新版キャッシュが担う） */
            var keepCache=await caches.open(CACHE_PREFIX+navM[1]);
            await keepCache.put(absolute('./index.html'),cloneResp);
            var names=await caches.keys();
            await Promise.all(names.filter(function(n){return n.indexOf(CACHE_PREFIX)===0&&n!==CACHE_PREFIX+navM[1];}).map(function(n){return caches.delete(n);}));
            return;
          }
          await cache.put(request,cloneResp.clone());
          await cache.put(absolute('./index.html'),cloneResp);
        }catch(ignore){}
      })();
    }
    function storePart(cloneResp){
      return (async function(){
        try{ await cache.put(request,cloneResp); }catch(ignore){}
      })();
    }
    var fetchP=(async function(){
      return fetch(new Request(request,{cache:'no-cache'}));
    })();
    if(isNavigation){
      var cachedShell=await cached(request,cache,true);
      if(cachedShell){
        var raced=await Promise.race([
          fetchP.then(function(r){ return {response:r}; },function(e){ return {error:e}; }),
          new Promise(function(res){ setTimeout(function(){ res({timeout:true}); },4000); })
        ]);
        if(raced.timeout){
          event.waitUntil(fetchP.then(function(r){
            if(r&&r.ok&&r.type==='basic') return storeNav(r.clone());
          }).catch(function(){}));
          return cachedShell;
        }
        if(raced.response&&raced.response.ok&&raced.response.type==='basic'){
          event.waitUntil(storeNav(raced.response.clone()));
          return raced.response;
        }
        /* 404/5xx・通信失敗: 保存済み画面を即返し、取り直しは裏で1回だけ */
        event.waitUntil((async function(){
          await new Promise(function(r){setTimeout(r,1500);});
          try{
            var retry=await fetch(new Request(request,{cache:'reload'}));
            if(retry&&retry.ok&&retry.type==='basic') await storeNav(retry.clone());
          }catch(ignore){}
        })());
        return cachedShell;
      }
    }
    try{
      var response=await fetchP;
      if(response&&response.ok&&response.type==='basic'){
        event.waitUntil(isNavigation?storeNav(response.clone()):storePart(response.clone()));
        return response;
      }
      if(isNavigation){
        /* 保存済み画面が無い初回だけ、公開の合間の404/5xxを待って取り直す */
        await new Promise(function(r){setTimeout(r,1500);});
        try{
          var retry2=await fetch(new Request(request,{cache:'reload'}));
          if(retry2&&retry2.ok&&retry2.type==='basic'){
            event.waitUntil(storeNav(retry2.clone()));
            return retry2;
          }
        }catch(ignore){}
        var fallback=await cached(request,cache,isNavigation);
        return fallback||retryPage();
      }
      var fallback2=await cached(request,cache,isNavigation);
      return fallback2||response;
    }catch(error){
      var offline=await cached(request,cache,isNavigation);
      if(offline)return offline;
      if(isNavigation)return retryPage();
      return new Response('',{status:503,statusText:'Offline'});
    }
  })());
});

/* プッシュ通知（v390）: 基盤（kg-push）から届いた通知を表示し、
   タップで該当ページを開く。ペイロードは {title, body, url, tag} */
self.addEventListener('push',function(event){
  var data={title:'関西イベントガイド',body:'',url:'./',tag:''};
  if(event.data){
    try{
      var j=event.data.json();
      if(j.title)data.title=j.title;
      if(j.body)data.body=j.body;
      if(j.url)data.url=j.url;
      if(j.tag)data.tag=j.tag;
    }catch(e){
      try{ data.body=event.data.text(); }catch(ignore){}
    }
  }
  event.waitUntil(self.registration.showNotification(data.title,{
    body:data.body,
    tag:data.tag||undefined,
    data:{url:data.url},
    icon:'./icons/icon-192.svg',
    badge:'./icons/icon-192.svg'
  }));
});

self.addEventListener('notificationclick',function(event){
  event.notification.close();
  var target=(event.notification.data&&event.notification.data.url)||'./';
  event.waitUntil((async function(){
    var wins=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(var i=0;i<wins.length;i++){
      var win=wins[i];
      if('focus' in win){
        try{ await win.navigate(target); }catch(ignore){}
        return win.focus();
      }
    }
    if(self.clients.openWindow)return self.clients.openWindow(target);
  })());
});
