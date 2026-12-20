#!/usr/bin/env node
/* Healthy-image performance measurement (2026-12-20 Kota):
   lightness measured while images are missing/broken is not lightness.
   This script measures the IMAGE half under one stated condition:
   a deterministic sample of upcoming image-bearing events from the
   bundled shards, fetched at the exact card URL the app requests
   (kgThumbUrl(url,400) extracted from index.html), counting
   requests / success rate / bytes. Image-less share is reported
   separately and never counted as success.
   Operation timings (startup white screen, scroll, search, detail,
   PWA resume) cannot be measured here; they must come from a real
   device/browser run in the same condition and be merged via
   --ops <file.json>. Without them the record stays unverified and
   stability_gate.js FAILs it. This script never fabricates ops.
   Usage: node guide-docs/perf_measure.js [--from YYYY-MM-DD] [--n 60]
          [--ops ops.json] [--out guide-docs/perf-measurement.json] */
const fs=require('fs'), path=require('path');
const root=path.resolve(__dirname,'..');
const arg=(k,d)=>{ const i=process.argv.indexOf(k); return i>=0?process.argv[i+1]:d; };
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const shell=(html.match(/__kgShell='(v\d+)'/)||[])[1]||'unknown';
/* Extract the app's own thumbnail logic so the measured URL is the
   requested URL, not a reimplementation. */
const s1=html.indexOf('function kgSetImgParam'), s2=html.indexOf('function loadProfiles()');
if(s1<0||s2<=s1){ console.error('kgThumbUrl extract failed'); process.exit(2); }
const kgThumbUrl=new Function(html.slice(s1,s2)+';return kgThumbUrl;')();
const from=arg('--from', new Date().toISOString().slice(0,10));
const N=Math.max(1,parseInt(arg('--n','60'),10)||60);
const lite=[];
for(const lf of fs.readdirSync(path.join(root,'data')).filter(f=>/^lite_\d{4}-\d{2}\.json$/.test(f)).sort()){
  const rows=JSON.parse(fs.readFileSync(path.join(root,'data',lf),'utf8')).table.rows
    .map(r=>r.c.map(c=>c&&c.v));
  const head=rows[0];
  for(const r of rows.slice(1)) lite.push(Object.fromEntries(head.map((h,i)=>[h,r[i]])));
}
const windowRows=lite.filter(x=>String(x.date||'')>=from)
  .sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.id).localeCompare(String(b.id)));
const withImg=windowRows.filter(x=>typeof x.imageUrl==='string'&&/^https?:\/\//.test(x.imageUrl.trim()));
/* Deterministic stride sample across the whole window (host mix kept). */
const step=Math.max(1,Math.floor(withImg.length/N));
const sample=[]; for(let i=0;i<withImg.length&&sample.length<N;i+=step) sample.push(withImg[i]);
(async()=>{
  let requests=0, success=0, bytes=0; const sizes=[], failures=[];
  let idx=0;
  async function worker(){
    while(idx<sample.length){
      const ev=sample[idx++]; const url=kgThumbUrl(ev.imageUrl.trim(),400);
      requests++;
      try{
        const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),15000);
        /* Browser <img> approximation: Node's default UA gets 403 from
           Notion's image CDN while Safari succeeds (measured 2026-12-20).
           Same headers the app effectively sends (no Referer). */
        const r=await fetch(url,{signal:ctl.signal,redirect:'follow',headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1','Accept':'image/avif,image/webp,image/*,*/*;q=0.8'}});
        const buf=Buffer.from(await r.arrayBuffer()); clearTimeout(tm);
        const ct=(r.headers.get('content-type')||'').toLowerCase();
        const okImg=r.status===200&&buf.length>0&&(ct.startsWith('image/')||ct.startsWith('application/octet-stream'));
        if(okImg){ success++; bytes+=buf.length; sizes.push(buf.length); }
        else failures.push({id:String(ev.id),host:(()=>{try{return new URL(url).hostname}catch(e){return ''}})(),status:r.status,contentType:ct,bytes:buf.length});
      }catch(e){
        failures.push({id:String(ev.id),host:(()=>{try{return new URL(url).hostname}catch(_){return ''}})(),status:0,error:String(e&&e.name||e)});
      }
    }
  }
  await Promise.all([worker(),worker(),worker(),worker()]);
  sizes.sort((a,b)=>a-b);
  const rec={
    version:shell, measuredAt:new Date().toISOString(),
    condition:{device:arg('--device','sandbox-node (image fetch only; NOT a device)'),
      network:arg('--network','sandbox egress (seconds not representative)'),
      viewport:arg('--viewport','card 400px thumb'), from, windowDays:null},
    image:{windowRows:windowRows.length, withImage:withImg.length,
      coverage:windowRows.length?+(withImg.length/windowRows.length).toFixed(4):0,
      sample:sample.length, requests, success,
      successRate:sample.length?+(success/sample.length).toFixed(4):0,
      bytes, bytesPerSuccess:success?Math.round(bytes/success):0,
      medianBytes:sizes.length?sizes[Math.floor(sizes.length/2)]:0,
      failures},
    ops:null
  };
  const opsFile=arg('--ops',null);
  if(opsFile) rec.ops=JSON.parse(fs.readFileSync(opsFile,'utf8'));
  const out=arg('--out',null);
  const txt=JSON.stringify(rec,null,2);
  if(out) fs.writeFileSync(out,txt+'\n');
  console.log(txt);
})();
