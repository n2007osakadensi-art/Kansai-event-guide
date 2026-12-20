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
for(const k of ['imgTags','imgNoLazyOrPriority','imgNoOnerror','imgNoReferrer']){
  const lim=(budget.image||{})[k];
  if(lim!=null&&metrics[k]>lim) fail('image-tags',`${k} ${metrics[k]} > budget ${lim}`);
}
/* No display surface may request wider than detail 1200 via kgThumbUrl. */
const widths=[...html.matchAll(/kgThumbUrl\([^,]+,\s*(\d+)\)/g)].map(m=>+m[1]);
metrics.thumbWidths=[...new Set(widths)].sort((a,b)=>a-b);
if(widths.some(w=>w>1200)) fail('image-width',`kgThumbUrl width >1200: ${widths.filter(w=>w>1200)}`);
if(widths.filter(w=>w>400).length>(budget.image||{}).thumbCallsOver400)
  fail('image-width',`kgThumbUrl calls >400px ${widths.filter(w=>w>400).length} > budget ${(budget.image||{}).thumbCallsOver400}`);
/* Slow images must not be resent; opaque/error responses must not poison cache. */
if(!html.includes('遅いだけの画像を同じURLで再送しない')) fail('image-resend','slow-image no-resend guard missing');
if(/resp\.type==='opaque'\)\{\s*try\{ await cache\.put/.test(worker))
  fail('image-cache-poison','PWA caches opaque responses (possible error page) as images');
if(!worker.includes('imgRevalQueue.length>=20')||!worker.includes('imgRevalActive<1'))
  fail('image-revalidate','PWA image revalidation queue/concurrency cap missing');
if(!html.includes('img[data-fbk]:not([data-kg-img-done])'))
  fail('image-watch','image watch rescans completed images');

/* Ownership audit over bundled shards (--data). Definite failures:
   duplicate IDs, tombstoned IDs present. Shared-image suspects are
   budget-capped so the count can only shrink. */
if(process.argv.includes('--data')){
  const lite=[];
  for(const m of ['2026-11','2026-12']){
    const d=JSON.parse(read(`data/lite_${m}.json`)).table;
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
    if(rows.length<2) continue;
    shared++;
    const venues=new Set(rows.map(x=>x.venue)), titles=new Set(rows.map(x=>norm(x.title)));
    if(venues.size>1&&titles.size>1) suspect++;
    const om=url.match(/\/ev(\d+)-\d+\./);
    if(om&&!rows.some(x=>String(x.id)===om[1])) ownerMismatch++;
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
const report={version:shell,metrics,warnings,failures};
if(process.argv.includes('--json')) console.log(JSON.stringify(report,null,2));
else{
  console.log(`stability gate: version=${shell} bytes=${JSON.stringify(metrics.bytes)}`);
  console.log(`counts=${JSON.stringify(metrics.counts)} fastIntervals=${JSON.stringify(metrics.fastIntervals)}`);
  console.log(`images tags=${metrics.imgTags} noLazy=${metrics.imgNoLazyOrPriority} noOnerror=${metrics.imgNoOnerror} noReferrer=${metrics.imgNoReferrer} widths=${JSON.stringify(metrics.thumbWidths)}`);
  if(metrics.dataRows) console.log(`data rows=${metrics.dataRows} dupIds=${metrics.duplicateIds} shared=${metrics.sharedImageUrls} suspects=${metrics.sharedImageSuspects} ownerMismatch=${metrics.ownerIdMismatchUrls} originalUrls=${metrics.originalSizeUrls}`);
  for(const w of warnings) console.log(`WARN ${w.id}: ${w.msg}`);
  for(const f of failures) console.log(`FAIL ${f.id}: ${f.msg}`);
  console.log(failures.length?`RESULT FAIL (${failures.length}) — feature additions and publishing are blocked`:'RESULT PASS');
}
process.exit(failures.length?1:0);
