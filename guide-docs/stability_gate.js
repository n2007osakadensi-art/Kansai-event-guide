#!/usr/bin/env node
/* Stability gate (2026-12-20 Kota): heavy/freeze/image-fail/crossed-image
   regressions block feature additions and publishing. Code-only, no network.
   Run from guide-repo BEFORE functional smoke / feature work:
     node guide-docs/stability_gate.js [--json] [--data]
   --data also audits bundled shards for duplicate IDs, tombstoned IDs and
   shared-image ownership suspects. Baselines live in stability-budget.json;
   raising a baseline requires a written justification in that file and is
   itself a reviewable change, never a silent pass. */
const fs=require('fs'), path=require('path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const bytes=p=>fs.statSync(path.join(root,p)).size;
const budget=JSON.parse(read('guide-docs/stability-budget.json'));
const html=read('index.html'), worker=read('pwa-worker.js');
const editorSrc=read('editor.js'), profileEditorSrc=read('profile-editor.js');
const failures=[], warnings=[], metrics={};
const fail=(id,msg)=>failures.push({id,msg});
const warn=(id,msg)=>warnings.push({id,msg});
const count=(src,re)=>(src.match(re)||[]).length;

/* Version coherence: shell, PWA cache and component queries must agree,
   and the budget must have been re-verified for this exact version. */
const shell=(html.match(/__kgShell='(v\d+)'/)||[])[1];
const cache=(worker.match(/CACHE_PREFIX\+'(v\d+)'/)||[])[1];
metrics.version=shell;
if(!shell||shell!==cache) fail('version',`shell/cache mismatch shell=${shell} cache=${cache}`);
for(const f of ['account.js','editor.js','profile-editor.js']){
  const q=(html.match(new RegExp(f.replace('.','\\.')+'\\?v=(\\d+)'))||[])[1];
  if('v'+q!==shell) fail('version',`${f} query v${q} != shell ${shell}`);
}
if(budget.verifiedVersion!==shell)
  fail('budget-stale',`stability budget verified for ${budget.verifiedVersion}, current ${shell}; run gate, fix regressions, then update budget with justification`);

/* JS byte budgets: growth beyond allowance fails. */
metrics.bytes={};
for(const [file,lim] of Object.entries(budget.bytes||{})){
  const b=bytes(file); metrics.bytes[file]=b;
  if(b>lim) fail('bytes',`${file} ${b} > budget ${lim} (+${b-lim})`);
}
/* Timer/listener/render/fetch inventories: no silent growth. */
metrics.counts={
  setInterval:count(html,/setInterval\(/g),
  addEventListener:count(html,/addEventListener\(/g),
  requestAnimationFrame:count(html,/requestAnimationFrame\(/g),
  fetch:count(html,/\bfetch\(/g),
  renderCalls:count(html,/\brender\(\)/g),
  innerHTML:count(html,/\.innerHTML\s*=/g),
  localStorageSet:count(html,/localStorage\.setItem\(/g),
  querySelectorAll:count(html,/querySelectorAll\(/g),
};
for(const [k,lim] of Object.entries(budget.counts||{})){
  if(metrics.counts[k]>lim) fail('counts',`${k} ${metrics.counts[k]} > budget ${lim}`);
}
/* Sub-5s intervals are freeze/heavy risks: each must be allowlisted by a
   distinctive nearby marker and carry a hidden/surface guard. */
const intervals=[...html.matchAll(/setInterval\(function\(\)\{([\s\S]{0,400}?)\},\s*(\d+)\)/g)]
  .map(m=>({period:+m[2],head:m[1]}))
  .concat([...html.matchAll(/setInterval\(function\(\)\{([\s\S]{0,200}?)\},\s*(\d+)\*1000\)/g)]
  .map(m=>({period:+m[2]*1000,head:m[1]})));
metrics.fastIntervals=intervals.filter(i=>i.period<5000).map(i=>i.period);
const fastBudget=budget.fastIntervalPeriods||[];
if(JSON.stringify(metrics.fastIntervals.slice().sort((a,b)=>a-b))!==JSON.stringify(fastBudget.slice().sort((a,b)=>a-b)))
  fail('fast-intervals',`sub-5s interval periods ${JSON.stringify(metrics.fastIntervals)} != allowlist ${JSON.stringify(fastBudget)}`);
/* 1s now-timer must throttle when no current-performer surface is open. */
if(!html.includes('__kgNowIdleTickAt')) fail('freeze-now-timer','1s now timer lacks idle-surface throttle');
if(!html.includes("kg_hb_v1', String(Date.now())); }catch(e){} }, 60000)"))
  fail('freeze-heartbeat','heartbeat localStorage write is more frequent than 60s');

/* Image loading contracts. */
const imgTags=[...html.matchAll(/<img\b[^>]*>/g)].map(m=>m[0]);
metrics.imgTags=imgTags.length;
metrics.imgNoLazyOrPriority=imgTags.filter(t=>!/loading=/.test(t)&&!/fetchpriority=/.test(t)).length;
metrics.imgNoOnerror=imgTags.filter(t=>!/onerror=/.test(t)).length;
metrics.imgNoReferrer=imgTags.filter(t=>!/referrerpolicy=/.test(t)).length;
/* Raw esc(url) img src bypasses kgThumbUrl: avatar/icon originals
   (twimg profile originals) were fetched for 21-72px slots (v1239). */
metrics.rawEscImgSrc=count(html,/<img[^>]*src="\'\+esc\((?!kgThumbUrl)/g);
for(const k of ['imgTags','imgNoLazyOrPriority','imgNoOnerror','imgNoReferrer','rawEscImgSrc']){
  const lim=(budget.image||{})[k];
  if(lim!=null&&metrics[k]>lim) fail('image-tags',`${k} ${metrics[k]} > budget ${lim}`);
}
/* No display surface may request wider than detail 1200 via kgThumbUrl. */
const widths=[...html.matchAll(/kgThumbUrl\([^,]+,\s*(\d+)\)/g)].map(m=>+m[1]);
metrics.thumbWidths=[...new Set(widths)].sort((a,b)=>a-b);
if(widths.some(w=>w>1200)) fail('image-width',`kgThumbUrl width >1200: ${widths.filter(w=>w>1200)}`);
metrics.thumbCallsOver400=widths.filter(w=>w>400).length;
metrics.thumbCallsOver800=widths.filter(w=>w>800).length;
if(metrics.thumbCallsOver400>(budget.image||{}).thumbCallsOver400)
  fail('image-width',`kgThumbUrl calls >400px ${metrics.thumbCallsOver400} > budget ${(budget.image||{}).thumbCallsOver400}`);
if(metrics.thumbCallsOver800>(budget.image||{}).thumbCallsOver800)
  fail('image-width',`kgThumbUrl calls >800px ${metrics.thumbCallsOver800} > budget ${(budget.image||{}).thumbCallsOver800}`);
/* Slow images must not be resent; opaque/error responses must not poison cache. */
if(!html.includes('遅いだけの画像を同じURLで再送しない')) fail('image-resend','slow-image no-resend guard missing');
if(/resp\.type==='opaque'\)\{\s*try\{ await cache\.put/.test(worker))
  fail('image-cache-poison','PWA caches opaque responses (possible error page) as images');
if(!worker.includes('imgRevalQueue.length>=20')||!worker.includes('imgRevalActive<1'))
  fail('image-revalidate','PWA image revalidation queue/concurrency cap missing');
if(!html.includes('img[data-fbk]:not([data-kg-img-done])'))
  fail('image-watch','image watch rescans completed images');
/* v1239 contracts: lightbox reuses the 1200 thumb (original only on
   zoom/save), static first-paint Notion cards are width-capped, PWA
   never stores non-image 200s, shell parts revalidate once per SW
   life, editor preview does not refetch an unchanged URL list. */
if(html.includes('lbImg.src=src;')||html.includes('pre.src=lbUrls'))
  fail('image-lightbox-original','lightbox/preload fetches original size');
if(!html.includes('lbImg.src=kgThumbUrl(src,1200)'))
  fail('image-lightbox-original','lightbox 1200-thumb reuse missing');
if(html.includes('<img src="https://www.notion.so/image/'))
  fail('image-static-original','static first-paint card fetches Notion original');
if(!worker.includes('isCacheableImage')||!worker.includes("ct.indexOf('image/')===0"))
  fail('image-cache-poison','PWA image cache lacks content-type guard');
if(!worker.includes('shellRevalSeen'))
  fail('image-shell-reval','shell parts background-refetch on every view');
if(!worker.includes("url.searchParams.has('w')")||!worker.includes('/profile_images/'))
  fail('image-thumb-reval','w=/profile thumbs still background-revalidated');
if(!editorSrc.includes('kgPrevKey'))
  fail('image-editor-refetch','editor preview refetches unchanged URL list');
if(!profileEditorSrc.includes('kgThumbUrl(src, 640)'))
  fail('image-profile-original','profile editor URL preview fetches original');

/* v1239 lane D startup white-screen contracts: the main inline script
   must parse (a lane C stamp-sample edit dropped \' escapes and the
   whole app would have died on launch while string-match tests passed),
   navigation must race the network against the cached shell instead of
   waiting up to 4s + full-body text() before first paint, install must
   not precache auxiliary JSON, and cached-data display must not wait
   on mirror restore. */
try{
  const vm=require('vm');
  const lines=html.split('\n');
  const start=lines.findIndex(l=>l.trim()==='<script>'&&lines[lines.indexOf(l)+1]&&lines[lines.indexOf(l)+1].includes('(function(){'));
  const mainStart=lines.findIndex((l,i)=>i>4000&&l.trim()==='<script>');
  const mainEnd=lines.findIndex((l,i)=>i>mainStart&&l.includes('account-config.js'))-1;
  new vm.Script(lines.slice(mainStart+1,mainEnd).join('\n'));
  metrics.mainScriptParses=true;
}catch(e){
  metrics.mainScriptParses=false;
  fail('startup-main-parse',`main inline script does not parse: ${e.message}`);
}
if(!worker.includes('cachedShell')||!worker.includes('Promise.race')||worker.includes('navTxt=await response.clone'))
  fail('startup-nav-race','navigation waits on network/full body before returning cached shell');
if(/SHELL_FILES=\[[\s\S]*?assets\//.test(worker.split('];')[0]))
  fail('startup-precache','install precaches auxiliary assets JSON (bandwidth contention at launch)');
if(html.includes('mirrorWait'))
  fail('startup-mirror-gate','cached-data display gated on mirror restore wait');
if(read('pwa-ui.js').includes("if(reg&&reg.update) reg.update()"))
  fail('startup-sw-update-dup','duplicate SW update check immediately after register');

/* v1239 lane F image-less contract (2026-12-20 Kota): an event with no
   image (or an empty/invalid URL) and an image that fails to load
   (404/403/host circuit-breaker) must render the normal placeholder or
   hide on EVERY surface - never error text, a broken icon, an empty
   frame, or a leftover zoom button. Editor/profile previews hide the
   broken icon too (their validation caption is the only error text,
   and it lives in editor.js, not the display app). */
if(html.includes('画像を読み込めませんでした')||html.includes('gal-retry'))
  fail('image-error-text','display surface shows image error text / gal-retry');
if(!html.includes('function kgImgUrlOk')||!html.includes('function kgImgCleanList')
   ||!html.includes('return kgImgCleanList(ev._pendingImageUrls)')
   ||!html.includes('var mainOk=kgImgUrlOk(ev.imageUrl)&&kgImgOwnerOk(ev.id,ev.imageUrl)')
   ||!html.includes('return mainOk?[ev.imageUrl.trim()]:[]'))
  fail('image-empty-url','empty/invalid image URL is not filtered at eventImageList');
if(!html.includes('data-kg-img-failed')||!html.includes('wrap.classList.add("lp-noimg")')
   ||!html.includes('d.className="stage-card-ph"'))
  fail('image-fail-placeholder','failed image does not fall back to normal placeholder');
if(count(html,/kgAvatarErr\(this\)/g)<9)
  fail('image-avatar-placeholder','avatar/icon failure does not fall back to initial placeholder');
if(!html.includes("p.classList.remove('hidden')"))
  fail('image-static-placeholder','static first-paint card failure leaves placeholder hidden');
if(!editorSrc.includes("img.style.display = 'none'")||!profileEditorSrc.includes("this.style.display=\\'none\\'"))
  fail('image-editor-broken-icon','editor/profile preview leaves broken icon visible');
try{
  const vm=require('vm');
  new vm.Script(editorSrc); new vm.Script(profileEditorSrc);
  metrics.editorScriptsParse=true;
}catch(e){
  metrics.editorScriptsParse=false;
  fail('image-editor-parse',`editor/profile script does not parse: ${e.message}`);
}

/* Healthy-image performance contract (2026-12-20 Kota): lightness
   measured while images are missing/broken is not lightness. A
   same-condition measurement record (guide-docs/perf-measurement.json,
   produced by perf_measure.js + real-device ops) must show image
   success rate / bytes / requests TOGETHER with operation timings
   (startup white screen, scroll, search, detail, PWA resume).
   Missing/stale record, low success rate, or implausibly few bytes
   per successful image (images not actually loading) FAILs the gate
   even if the timings look fast. Budgets are not loosened to pass. */
(function(){
  const pb=budget.perfHealthyImage||{};
  const mf=process.env.KG_PERF_MEASUREMENT||path.join(root,'guide-docs','perf-measurement.json');
  let rec=null;
  try{ rec=JSON.parse(fs.readFileSync(mf,'utf8')); }catch(e){}
  if(!rec){ fail('perf-unverified','no healthy-image perf measurement record (guide-docs/perf-measurement.json); lightness is unverified'); return; }
  metrics.perf={version:rec.version,measuredAt:rec.measuredAt,
    successRate:rec.image&&rec.image.successRate,coverage:rec.image&&rec.image.coverage,
    bytesPerSuccess:rec.image&&rec.image.bytesPerSuccess,requests:rec.image&&rec.image.requests,
    ops:rec.ops||null};
  if(rec.version!==shell) fail('perf-stale',`perf measurement for ${rec.version}, current ${shell}`);
  const ageMs=Date.now()-Date.parse(rec.measuredAt||'');
  if(!(ageMs>=-86400000&&ageMs<=(pb.maxAgeDays||7)*86400000))
    fail('perf-stale',`perf measurement age ${Math.round(ageMs/3600000)}h outside 0..${pb.maxAgeDays||7}d`);
  const cond=rec.condition||{};
  if(!cond.device||!cond.network||!cond.viewport)
    fail('perf-condition','perf measurement lacks stated device/network/viewport condition');
  const im=rec.image||{};
  if(!(im.sample>=(pb.minSample||30))) fail('perf-sample',`image sample ${im.sample} < ${pb.minSample||30}`);
  if(!(im.requests>=im.sample)) fail('perf-requests',`image requests ${im.requests} < sample ${im.sample} (images not actually requested)`);
  if(!(im.successRate>=(pb.minSuccessRate||0.95)))
    fail('perf-image-success',`image success rate ${im.successRate} < ${pb.minSuccessRate||0.95}; fast timings in this state are image-failure lightness, not performance`);
  if(!(im.bytesPerSuccess>=(pb.minBytesPerSuccess||8000)))
    fail('perf-image-bytes',`bytes/successful image ${im.bytesPerSuccess} < ${pb.minBytesPerSuccess||8000}; images are not actually loading at card size`);
  if(!(typeof im.coverage==='number'&&im.coverage>=0&&im.coverage<=1))
    fail('perf-coverage','image coverage (share with image) not reported; missing-image lightness cannot be separated');
  const ops=rec.ops;
  if(!ops){ fail('perf-unverified','operation timings missing (startup/scroll/search/detail/PWA resume must be measured in the same condition as image success/bytes/requests)'); return; }
  if(/sandbox/i.test(String(cond.device)))
    fail('perf-condition','operation timings claimed under sandbox condition, not a real device/browser');
  for(const [k,cap] of Object.entries(pb.opsMaxMs||{})){
    const v=ops[k];
    if(!(typeof v==='number'&&isFinite(v)&&v>=0)) fail('perf-ops',`ops.${k} missing/not a number`);
    else if(v>cap) fail('perf-ops',`ops.${k} ${v}ms > budget ${cap}ms (healthy-image state)`);
  }
})();

/* Ownership audit over bundled shards (--data). Definite failures:
   duplicate IDs, tombstoned IDs present. Shared-image suspects are
   budget-capped so the count can only shrink. */
if(process.argv.includes('--data')){
  const lite=[];
  const liteFiles=fs.readdirSync(path.join(root,'data'))
    .filter(f=>/^lite_\d{4}-\d{2}\.json$/.test(f)).sort();
  metrics.dataShards=liteFiles;
  for(const lf of liteFiles){
    const d=JSON.parse(read(`data/${lf}`)).table;
    const rows=d.rows.map(r=>r.c.map(c=>c&&c.v));
    const head=rows[0];
    for(const r of rows.slice(1)) lite.push(Object.fromEntries(head.map((h,i)=>[h,r[i]])));
  }
  const ids=lite.map(x=>String(x.id));
  const dup=[...new Set(ids.filter((id,i)=>ids.indexOf(id)!==i))];
  metrics.dataRows=lite.length; metrics.duplicateIds=dup.length;
  if(dup.length) fail('ownership-duplicate-id',`duplicate event IDs in shards: ${dup.slice(0,20).join(',')}`);
  const tomb=(budget.tombstonedIds||[]).map(String).filter(id=>ids.includes(id));
  metrics.tombstonedPresent=tomb;
  if(tomb.length) fail('ownership-tombstone',`tombstoned IDs present in shards: ${tomb.join(',')}`);
  const byImg=new Map();
  for(const x of lite){ if(x.imageUrl){ if(!byImg.has(x.imageUrl))byImg.set(x.imageUrl,[]); byImg.get(x.imageUrl).push(x); } }
  const norm=s=>String(s||'').replace(/[\s【】\[\]（）()0-9０-９部昼夜第回volVOL.\-_/]/gi,'').toLowerCase();
  let shared=0,suspect=0,ownerMismatch=0;
  for(const [url,rows] of byImg){
    /* Owner check covers single-row URLs too (v1239): restricting it
       to shared URLs undercounted ev12420-1 on id12421. */
    const om=url.match(/\/ev(\d+)(?:[-_]\d+)?\./);
    if(om&&!rows.some(x=>String(x.id)===om[1])) ownerMismatch++;
    if(rows.length<2) continue;
    shared++;
    const venues=new Set(rows.map(x=>x.venue)), titles=new Set(rows.map(x=>norm(x.title)));
    if(venues.size>1&&titles.size>1) suspect++;
  }
  metrics.sharedImageUrls=shared; metrics.sharedImageSuspects=suspect; metrics.ownerIdMismatchUrls=ownerMismatch;
  const ob=budget.ownership||{};
  if(shared>ob.sharedImageUrls) fail('ownership-shared',`shared image URLs ${shared} > budget ${ob.sharedImageUrls}`);
  if(suspect>ob.sharedImageSuspects) fail('ownership-suspect',`shared-image suspects (diff venue+title) ${suspect} > budget ${ob.sharedImageSuspects}`);
  if(ownerMismatch>ob.ownerIdMismatchUrls) fail('ownership-owner',`ev<id> image assigned without owner row ${ownerMismatch} > budget ${ob.ownerIdMismatchUrls}`);
  const original=lite.filter(x=>x.imageUrl&&/name=4096|sz=w(1600|4096)/.test(x.imageUrl)).length;
  metrics.originalSizeUrls=original;
  if(original>ob.originalSizeUrls) fail('image-original',`original-size image URLs in data ${original} > budget ${ob.originalSizeUrls} (display must downscale)`);
}
/* 全件読み込み保証 contract (2026-12-27 1,307件停止): staged loading
   must never stop at a partial count. Stage failure/stall proceeds to the
   next stage and finally falls back to full fetch; partial counts are
   never the listing total; cache writes only on completion. Removing any
   guard FAILs the gate (counts as a new FAIL, blocks publishing). */
(function(){
  const a=html.indexOf('function kgStageLoad(');
  const b=html.indexOf('var kgLoadGen=0;',a);
  const stage=(a>=0&&b>a)?html.slice(a,b):'';
  metrics.stageLoadSlice=stage.length;
  const guards=[
    ['proceed-next-stage', stage.includes('function proceed(st)')&&stage.includes('runStage(st+1)')],
    ['stage-retry', stage.includes('attempts[st]<2')],
    ['stall-watchdog-120s', stage.includes('},120000);')],
    ['full-fallback', stage.includes('fallbackFull(new Error')],
    ['base-count-fixed', stage.includes('var baseCount=0;')&&stage.includes('baseCount*0.6')],
    ['archive-skip-1000', stage.includes('kgStageData[3].length>=1000')],
    ['cache-complete-only', stage.includes('evCachePut(kgStageUnion(),false)')],
  ];
  for(const [id,okv] of guards) if(!okv) fail('loading-stall',`staged-loading full-count guard missing: ${id} (partial-count stop can recur)`);
})();

const report={version:shell,metrics,warnings,failures};
if(process.argv.includes('--json')) console.log(JSON.stringify(report,null,2));
else{
  console.log(`stability gate: version=${shell} bytes=${JSON.stringify(metrics.bytes)}`);
  console.log(`counts=${JSON.stringify(metrics.counts)} fastIntervals=${JSON.stringify(metrics.fastIntervals)}`);
  console.log(`images tags=${metrics.imgTags} noLazy=${metrics.imgNoLazyOrPriority} noOnerror=${metrics.imgNoOnerror} noReferrer=${metrics.imgNoReferrer} widths=${JSON.stringify(metrics.thumbWidths)}`);
  if(metrics.perf) console.log(`perf version=${metrics.perf.version} successRate=${metrics.perf.successRate} coverage=${metrics.perf.coverage} bytesPerSuccess=${metrics.perf.bytesPerSuccess} requests=${metrics.perf.requests} ops=${JSON.stringify(metrics.perf.ops)}`);
  if(metrics.dataRows) console.log(`data rows=${metrics.dataRows} dupIds=${metrics.duplicateIds} shared=${metrics.sharedImageUrls} suspects=${metrics.sharedImageSuspects} ownerMismatch=${metrics.ownerIdMismatchUrls} originalUrls=${metrics.originalSizeUrls}`);
  for(const w of warnings) console.log(`WARN ${w.id}: ${w.msg}`);
  for(const f of failures) console.log(`FAIL ${f.id}: ${f.msg}`);
  console.log(failures.length?`RESULT FAIL (${failures.length}) — feature additions and publishing are blocked`:'RESULT PASS');
}
process.exit(failures.length?1:0);
