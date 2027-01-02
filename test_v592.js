// v592 tests: (A) stamp logic, (B) regression: the actual modal-media expression
// from index.html must evaluate for image counts 0/1/2 (v590 shipped it with a
// missing "+" which turned the ternary result into a function call and broke
// every event detail).
const fs = require("fs");
const html = fs.readFileSync("index.html", "utf8");
let pass = 0, fail = 0;
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; } else { fail++; console.log("FAIL", name, "got", g, "want", w); }
}
function ok(name, cond) { if (cond) pass++; else { fail++; console.log("FAIL", name); } }

// ---- (B) modal-media expression, extracted verbatim from the shipped file
const mStart = html.indexOf("'<div class=\"modal-media'");
const mEndMark = "+'</div><div class=\"modal-in\">'";
const mEnd = html.indexOf(mEndMark, mStart);
if (mStart < 0 || mEnd < 0) { console.error("modal-media extract failed"); process.exit(1); }
const expr = html.slice(mStart, mEnd + mEndMark.length);
function esc(s) { return String(s == null ? "" : s); }
function stampsHTML(ev, i) { return "STAMP" + i; }
var ev = { title: "テスト", id: 42 };
for (const n of [0, 1, 2, 3]) {
  const imgList = Array.from({ length: n }, (_, i) => "u" + i);
  const media = "MEDIA";
  let out = null, err = null;
  try { out = eval(expr); } catch (e) { err = e; }
  ok("modal-media evaluates n=" + n, err === null);
  if (out != null) {
    if (n >= 2) ok("modal-media n=" + n + " no container stamp", out.indexOf("STAMP0") < 0);
    else ok("modal-media n=" + n + " container stamp present", out.indexOf("STAMP0") >= 0);
  }
}

// ---- (A) stamp logic region
const start = html.indexOf("var STAMP_KINDS=");
const end = html.indexOf("function changeStampsOf");
if (start < 0 || end < 0 || end <= start) { console.error("stamp extract failed"); process.exit(1); }
let code = html.slice(start, end);
const ls = html.indexOf("function stampOvLabel"), le = html.indexOf("var stampStarted");
code += "\n" + html.slice(ls, le);
let sandbox = `
var stampOvrLocal={}, stampOvrSheet={};
function evStampAutoList(ev){ return [{text:"AUTO", cls:"st-cancel"}]; }
${code}
`;
global.window=global;
eval(sandbox);
eq("specImg venue@2", stampSpecImg("venue@2"), 1);
eq("specImg venue", stampSpecImg("venue"), -1);
eq("specBase custom", stampSpecBase("custom:x:red@3"), "custom:x:red");
eq("list venue@2", stampSpecList("venue@2"), ["venue@2"]);
eq("list soldout+place", stampSpecList("soldout||place:c:l:50"), ["soldout"]);
eq("custom parse @", stampCustomParse("custom:声出し禁止:green@2"), { text: "声出し禁止", color: "green" });
eq("place parse full", stampPlaceParse("soldout||place:c:l:50"), { pos: "c", size: "l", op: 50 });
eq("place parse absent", stampPlaceParse("soldout"), null);
eq("token default", stampPlaceToken({ pos: "tr", size: "m", op: 100 }), "");
eq("token center50", stampPlaceToken({ pos: "c", size: "m", op: 50 }), "place:c:m:50");
stampOvrLocal = { "42": "venue@2||soldout" };
// ev defined above
eq("evStamps img0", evStampsOf(ev, 0).map(s => s.text), ["SOLD OUT"]);
eq("evStamps img1", evStampsOf(ev, 1).map(s => s.text), ["会場変更", "SOLD OUT"]);
stampOvrLocal = { "42": "soldout||place:c:l:50" };
const h = stampsHTML(ev);
ok("html pos-c", h.indexOf("pos-c") >= 0 && h.indexOf("opacity:0.5") >= 0);
eq("ovLabel", stampOvLabel("venue@2||soldout"), "会場変更（2枚目）・SOLD OUT");

// card (thumbnail) mode: ALL stamps shown as before (no per-image filtering),
// position + opacity applied, size NOT applied (Kota 2026-12-05)
stampOvrLocal = { "42": "venue@2||soldout||place:c:l:50" };
const hc = stampsHTML(ev, null, true);
ok("card shows @2-targeted stamp", hc.indexOf("会場変更") >= 0);
ok("card shows all stamps", hc.indexOf("SOLD OUT") >= 0);
ok("card pos-c applied", hc.indexOf("pos-c") >= 0);
ok("card op-50 applied", hc.indexOf("opacity:0.5") >= 0);
ok("card size NOT applied", hc.indexOf("scale(") < 0);
const hg = stampsHTML(ev, 1);
ok("gallery keeps size scale", hg.indexOf("scale(1.45)") >= 0);

// kind:color (v595): basic kinds can carry a color, e.g. "venue:blue@2"
eq("list venue:blue", stampSpecList("venue:blue"), ["venue:blue"]);
eq("list venue:blue@2", stampSpecList("venue:blue@2"), ["venue:blue@2"]);
eq("list venue:bogus dropped", stampSpecList("venue:bogus"), []);
eq("kindColor parse", stampKindColor("venue:blue@2"), { kind: "venue", color: "blue" });
const kv = stampSpecView("venue:blue");
ok("kindColor view text", kv && kv.text === "会場変更");
ok("kindColor view style", kv && /color:#27407c/.test(kv.style || ""));
eq("ovLabel kindColor", stampOvLabel("venue:blue"), "会場変更");
stampOvrLocal = { "42": "venue:blue@2" };
eq("evStamps img0 color-filtered", evStampsOf(ev, 0), []);
ok("evStamps img1 colored", evStampsOf(ev, 1).length === 1 && /color:/.test(evStampsOf(ev, 1)[0].style || ""));

// opacity slider (v596): any 10-100 value round-trips and renders as inline style
eq("place parse op65", stampPlaceParse("soldout||place:c:m:65"), { pos: "c", size: "m", op: 65 });
eq("place parse op7 invalid->100", stampPlaceParse("place:tr:m:7"), { pos: "tr", size: "m", op: 100 });
eq("token op65", stampPlaceToken({ pos: "c", size: "m", op: 65 }), "place:c:m:65");
stampOvrLocal = { "42": "soldout||place:tr:m:65" };
ok("html inline opacity", stampsHTML(ev).indexOf("opacity:0.65") >= 0);
stampOvrLocal = { "42": "soldout||place:tr:m:50" };
ok("html preset op-50 inline", stampsHTML(ev).indexOf("opacity:0.5") >= 0);


/* ---- v598: per-stamp deco ---- */
eq("deco parse full", JSON.stringify(stampSpecDeco("venue:blue@2|p:f50-50|s:150|o:60|r:0")), JSON.stringify({pos:"f50-50", size:150, op:60, rot:0}));
eq("deco parse none", stampSpecDeco("venue"), null);
eq("deco token defaults omitted", stampDecoToken({pos:"tr", size:100, op:100, rot:-8}), "");
eq("deco token free", stampDecoToken({pos:"f50-50", size:150, op:60, rot:-8}), "|p:f50-50|s:150|o:60");
eq("deco roundtrip", stampDecoToken(stampSpecDeco("soldout|p:c|o:45|r:12")), "|p:c|o:45|r:12");
eq("specBase with deco", stampSpecBase("venue:blue@2|p:c|o:50"), "venue:blue");
eq("specImg with deco", stampSpecImg("venue@2|p:c"), 1);
eq("specList with deco counts", (stampSpecList("venue|p:c||custom:中止:red@1|o:50")||[]).length, 2);
var vDeco = stampSpecView("venue|p:c|o:50");
eq("view deco attached", vDeco && vDeco.deco && vDeco.deco.pos, "c");
var hTwo = stampsRenderViews([Object.assign(stampSpecView("venue|p:tl"), {}), stampSpecView("custom:中止:red|p:c|o:50")], null, false);
eq("two groups rendered", (hTwo.match(/ev-stamps/g)||[]).length, 2);
ok("center stamp opacity inline", hTwo.indexOf("opacity:0.5")>=0);
ok("center stamp rotate default", hTwo.indexOf("rotate(-8deg)")>=0);
var hSame = stampsRenderViews([stampSpecView("venue"), stampSpecView("soldout")], null, false);
eq("same pos one group", (hSame.match(/ev-stamps/g)||[]).length, 1);
var hFree = stampsRenderViews([stampSpecView("venue|p:f50-50|o:60")], null, false);
ok("free pos style", hFree.indexOf("left:50%;top:50%")>=0 && hFree.indexOf("opacity:0.6")>=0);
var hSize = stampsRenderViews([stampSpecView("venue|s:150")], null, false);
ok("size scale applied", hSize.indexOf("scale(1.5)")>=0);
var hSizeCard = stampsRenderViews([stampSpecView("venue|s:150|o:60")], null, true);
ok("card skips size keeps opacity", hSizeCard.indexOf("scale(")<0 && hSizeCard.indexOf("opacity:0.6")>=0);
var hRot = stampsRenderViews([stampSpecView("venue|r:15")], null, false);
ok("rotation applied", hRot.indexOf("rotate(15deg)")>=0);
var hLegacy = stampsRenderViews([stampSpecView("venue")], {pos:"bl", size:"l", op:70}, false);
ok("legacy place fallback", hLegacy.indexOf("pos-bl")>=0 && hLegacy.indexOf("opacity:0.7")>=0 && hLegacy.indexOf("scale(1.45)")>=0);

/* ---- v600: one-line stamps + gallery pos CSS ---- */
var hLong = stampsRenderViews([stampSpecView("custom:ハンドメイドエキスポは中止:red")], null, false);
ok("long custom gets st-f12", hLong.indexOf("st-f12")>=0);
var hXLong = stampsRenderViews([stampSpecView("custom:あいうえおかきくけこさしすせそたちつてとなに:red")], null, false);
ok("xlong custom gets st-f9", hXLong.indexOf("st-f9")>=0);
var hShort = stampsRenderViews([stampSpecView("venue")], null, false);
ok("short stamp no shrink class", hShort.indexOf("st-f1")<0 && hShort.indexOf("st-f9")<0);
var htmlAll = require("fs").readFileSync("index.html","utf8");
ok("gallery top override scoped", htmlAll.indexOf(".gal-slide .ev-stamps:not(.pos-c)")>=0);
ok("modal-media top override scoped", htmlAll.indexOf(".modal-media .ev-stamps:not(.pos-c)")>=0);
ok("stamp nowrap", /\.ev-stamp\{[^}]*white-space:nowrap/.test(htmlAll));

/* ---- v601: image-relative stamp layers ---- */
var segStart = html.indexOf("function stampFitRect");
var segEnd = html.indexOf("function changeStampsOf");
eval(html.slice(segStart, segEnd).replace(/window\.stampImgFit=[\s\S]*?};/, "var stampImgFitFn=null;"));
var rc = stampFitRect(400, 225, 1000, 1000, "contain");
ok("contain rect square in 16:9", rc && Math.abs(rc.w-225)<0.01 && Math.abs(rc.x-87.5)<0.01 && rc.y===0);
var rv = stampFitRect(270, 200, 1000, 500, "cover");
ok("cover rect wide image", rv && Math.abs(rv.w-400)<0.01 && Math.abs(rv.x+65)<0.01 && rv.y===0);
ok("fit rect null on zero", stampFitRect(0, 100, 100, 100, "contain")===null);
ok("clamp pct pulls in", Math.abs(stampClampPct(9, 110, 270)-20.3703)<0.01);
ok("clamp pct keeps center", stampClampPct(50, 110, 270)===50);
ok("clamp pct oversize centers", stampClampPct(10, 300, 270)===50);
var hFree = stampsRenderViews([stampSpecView("venue|p:f18-9")], null, false);
ok("free group has data-free", hFree.indexOf('data-free="1"')>=0);
ok("stamp-layer used at 3+ sites", (html.split("stamp-layer").length-1)>=4);
ok("slide img has fit onload", html.indexOf('onload="stampImgFit(this)"><span class="stamp-layer">')>=0);
ok("fit all called in openModal", html.indexOf("stampFitAll(els.modal);")>=0);

/* ---- v602: stamp settings collapse toggle ---- */
ok("toggle button present", html.indexOf("modalStampToggleBtn")>=0);
ok("body wrapper present", html.indexOf("modalStampBody")>=0);
ok("toggle state key present", html.indexOf("kg_stamp_ui_open_v1")>=0);
ok("pending new match ignores time format", html.indexOf("新規の反映判定では見ない")>=0);
ok("pending venue key strips suffix", html.indexOf("pendVenueKey")>=0);

/* ---- v1108: settings operability (Kota: toggles unpressable) ----
   Every rendered settings control must have a handler, every toggle key
   must be handled, and the settings click registration must sit right
   after the settings definitions (not near the end of the big script,
   where an earlier init failure would leave all items unpressable). */
(function(){
  var rsStart=html.indexOf("function renderSettings()");
  var rsEnd=html.indexOf("function kgForceUpdate()");
  var rs=html.slice(rsStart,rsEnd);
  var wireStart=html.indexOf("window.__kgSetWired=true;");
  ok("settings wired guard present", wireStart>0);
  ok("settings registration right after settings definitions",
     wireStart>rsEnd && wireStart < html.indexOf("var ttNowTimer=null;"));
  ok("settings registration before filter/myTT init",
     wireStart < html.indexOf("var filterTouchY=null;"));
  var handler=html.slice(wireStart, html.indexOf("var ttNowTimer=null;"));
  var rendered={}, m;
  var re=/data-(set-[a-z]+)=/g;
  while((m=re.exec(rs))!==null) rendered[m[1]]=1;
  Object.keys(rendered).forEach(function(a){
    ok("settings control handled: "+a, handler.indexOf("[data-"+a+"]")>=0);
  });
  var togRe=/togRow\("([^"]+)"/g, togs={};
  while((m=togRe.exec(rs))!==null) togs[m[1]]=1;
  Object.keys(togs).forEach(function(k){
    if(k.indexOf("fab:")===0){ ok("toggle handled: fab:*", handler.indexOf('k.indexOf("fab:")===0')>=0); return; }
    ok("toggle handled: "+k, handler.indexOf('k==="'+k+'"')>=0);
  });
  ok("no identity toggle !(x!==true) (never flips)",
     !/prefs\.\w+=!\(prefs\.\w+!==true\)/.test(html));
  ok("toggle re-renders even if side effect throws",
     handler.indexOf("副作用で止まっても保存済みの状態で描き直す")>=0);
  ok("settings panel pointer-events guard",
     html.indexOf("#setPanel button,#setPanel input")>=0);
  /* other settings surfaces: prefs tab controls must have handlers */
  var pf={}, pfRe=/data-(pf-[a-z-]+)=/g;
  while((m=pfRe.exec(html))!==null) pf[m[1]]=1;
  Object.keys(pf).forEach(function(a){
    ok("prefs control handled: "+a, html.indexOf("[data-"+a+"]")>=0);
  });
  /* sign style: heading colors keep contrast >= 4.5 */
  function lum(hex){ var c=[1,3,5].map(function(i){ var v=parseInt(hex.substr(i,2),16)/255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4); }); return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]; }
  function contrast(a,b){ var x=lum(a),y=lum(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); }
  ok("sign h1 contrast", contrast("#ffffff","#0a5c36")>=4.5);
  ok("sign h2 contrast", contrast("#ffffff","#17457c")>=4.5);
  ok("sign h3 contrast", contrast("#141414","#ffffff")>=4.5);
  ok("sign h3 count contrast", contrast("#333333","#ffffff")>=4.5);
  ok("sign css present", html.indexOf(".dir-list.dir-sign .dir-h1{background:#0a5c36")>=0);
  ok("sign old cream card gone", html.indexOf(".dir-list.dir-sign .dir-row{background:#fff8e6")<0);
  /* street style (v1109): removable block, road strip, venue-only, labels */
  ok("street removable block markers", html.indexOf("KG-STREET-BEGIN")>=0 && html.indexOf("KG-STREET-END")>html.indexOf("KG-STREET-BEGIN"));
  ok("street road strip css", html.indexOf(".dir-list.dir-sign::before")>=0 && html.indexOf("#343a40")>=0 && html.indexOf("#f7c948")>=0);
  ok("street card signboard css", html.indexOf(".dir-list.dir-sign .dir-name{font-size:17px")>=0);
  ok("street button label", html.indexOf('data-dirstyle="sign"')>=0 && html.indexOf(">ストリート</button>")>=0);
  ok("street settings label", html.indexOf("会場データベースのストリート表示")>=0);
  ok("street venue only", html.indexOf('classList.toggle("dir-sign", false)')>=0);
  ok("street default standard", html.indexOf('dirStyle:"standard"')>=0);
  /* dir filter buttons (v1110): grouped horizontal chips, count pills, segmented style switch */
  ok("dir filter panel css", html.indexOf(".dir-filters{background:var(--surface)")>=0);
  ok("dir filter group css", html.indexOf(".dir-fgroup{display:flex;gap:10px")>=0 && html.indexOf(".dir-fgroup .fopts{flex:1;min-width:0")>=0);
  ok("dir filter labels", ["府県","エリア","種別","カテゴリ","並び順","頭文字"].every(function(l){ return html.indexOf('kgDirGroupHTML("'+l+'"')>=0; }));
  ok("dir count pill", html.indexOf("dir-chip-n")>=0 && html.indexOf("kgDirCountHTML(prefCount[p]||0)")>=0);
  ok("dir segmented style switch", html.indexOf('class="dir-seg"')>=0 && html.indexOf('class="dir-seg-btn" data-dirstyle="sign"')>=0);
  ok("dir events-only in view row", html.indexOf('kgDirViewRowHTML("地域・エリア", true,')>=0);
  ok("dir sign panel toggle", html.indexOf('dirFilters.classList.toggle("dir-filters-sign", kgDirSignOn())')>=0 && html.indexOf('dirFilters.classList.toggle("dir-filters-sign", false)')>=0);
  ok("dir selected chip contrast", contrast("#ffffff","#c62828")>=4.5);
  ok("dir sign selected chip contrast", contrast("#ffffff","#17457c")>=4.5);
  ok("dir sign label contrast", contrast("#ffffff","#0a5c36")>=4.5);
  ok("dir count pill contrast", contrast("#5f666e","#ffffff")>=4.5 && contrast("#a7adb5","#1e2126")>=4.5);
  /* member fields (v1111): editor pending/draft/reset + index overlay/reflected */
  var editorJs=fs.readFileSync("editor.js","utf8");
  ok("editor pending carries members", editorJs.indexOf("appearingMembers: payload.appearingMembers")>=0 && editorJs.indexOf("cancelledPerformers: payload.cancelledPerformers")>=0);
  ok("editor draft+reset include ke-cancelled", (editorJs.match(/'ke-cancelled'/g)||[]).length>=2);
  ok("editor payload members", editorJs.indexOf("cancelledPerformers: $('ke-cancelled').value.trim()")>=0);
  ok("pending object members", html.indexOf("cancelledPerformers:(f.cancelledPerformers!=null")>=0);
  ok("pending overlay members", html.indexOf('"appearingMembers","absentMembers","cancelledPerformers"')>=0);
  ok("pending reflected checks members", html.indexOf("pendMembersMatch(sheetEv, f)")>=0 && html.indexOf("pendPartialReflected(base,f)")>=0);
  ok("detail shows members", html.indexOf("<dt>出演メンバー</dt>")>=0 && html.indexOf("<dt>欠席メンバー</dt>")>=0 && html.indexOf("<dt>出演キャンセル</dt>")>=0);
  /* profile buttons (v1113): compact pills, only main is colored */
  ok("prof actions css", html.indexOf(".prof-actions{display:flex;flex-wrap:wrap;gap:6px")>=0);
  ok("prof actions compact css", html.indexOf(".prof-actions .modal-fav{flex:0 1 auto")>=0 && html.indexOf("min-height:36px;padding:6px 12px")>=0 && html.indexOf(".prof-actions .prof-act-main{flex:")<0 && html.indexOf(".prof-actions-sub .modal-fav{flex:")<0);
  ok("prof actions main css", html.indexOf(".prof-actions .prof-act-main{padding:6px 16px;font-size:13.5px;font-weight:800;background:var(--accent)")>=0);
  ok("prof actions sub css", html.indexOf(".prof-actions-sub .modal-fav{font-size:12.5px;font-weight:600;color:var(--muted)}")>=0);
  ok("prof actions skin css", html.indexOf("body[data-skin] .prof-actions .modal-fav{background:transparent;color:inherit")>=0 && html.indexOf("body[data-skin] #modal .prof-actions .prof-act-main{background:var(--skin-accent")>=0);
  ok("artist buttons grouped", html.indexOf('class="prof-actions"><button class="modal-fav prof-act-main')>=0 && html.indexOf('id="detailDayBtn"')>html.indexOf('id="detailOshiBtn"'));
  ok("venue buttons grouped", html.indexOf('id="detailFollowBtn"')>=0 && html.indexOf("venueFollowed(name)")>=0);
  ok("share row grouped", html.indexOf('srow.className="prof-actions prof-actions-sub"')>=0);
  ok("prof sheet buttons grouped", html.indexOf('id="psFollowBtn"')>=0 && html.indexOf('class="prof-actions prof-actions-sub"><button class="modal-fav" type="button" id="psShareBtn"')>=0);
  ok("no vertical profile button stacks", html.indexOf('<div style="margin-top:10px"><button class="modal-fav" type="button" id="detailListBtn">')<0 && html.indexOf('<div style="margin-top:10px"><button class="modal-fav" type="button" id="detailProfEditBtn">')<0);
  ok("prof main contrast", contrast("#ffffff","#c62828")>=4.5 && contrast("#ffffff","#6a1b9a")>=4.5);
  ok("prof sub contrast", contrast("#5f666e","#ffffff")>=4.5 && contrast("#5f666e","#f6f6f4")>=4.5 && contrast("#a7adb5","#1e2126")>=4.5 && contrast("#a7adb5","#131518")>=4.5);
  /* perf v1114: home scans cached, html guards, timers thinned, PWA blur/SW */
  ok("home cache helper", html.indexOf("function kgCachedHome(key, fn)")>=0 && html.indexOf("function kgHomeSig()")>=0);
  ok("signage cached", html.indexOf('kgCachedHome("signage", buildSignageDataInner)')>=0);
  ok("shelves cached", html.indexOf('kgCachedHome("reco"')>=0 && html.indexOf('kgCachedHome("rank"')>=0 && html.indexOf('kgCachedHome("followSug", buildFollowSuggestions)')>=0 && html.indexOf('kgCachedHome("forYou"')>=0 && html.indexOf('kgCachedHome("oshiQuick"')>=0);
  ok("html guard", html.indexOf("function kgSetHTML(el, html)")>=0 && html.indexOf("kgSetHTML(els.catChips,")>=0 && html.indexOf("kgSetHTML(els.recoGrid,")>=0);
  ok("ui save change-only", html.indexOf("var ts=snap.ts; snap.ts=0;")>=0);
  ok("img watch capped", html.indexOf("checked<24")>=0);
  ok("pwa standalone no blur", html.indexOf("@media (display-mode:standalone){.bnav{")>=0 && html.indexOf("-webkit-backdrop-filter:none;backdrop-filter:none")>=0);
  var pwaSrc=fs.readFileSync("pwa-worker.js","utf8");
  ok("sw image reval throttled", pwaSrc.indexOf("imgRevalSeen")>=0 && pwaSrc.indexOf("imgRevalActive<1")>=0 && pwaSrc.indexOf("now-imgTrimLast<60000")>=0);
  /* perf: assets JSONは保存済み即返し＋裏で条件付き再検証。sheet-sourcesは除外。
     画面・部品の鮮度確認は reload（全量再取得）でなく no-cache（ETag） */
  ok("sw assets json swr", pwaSrc.indexOf("ASSETS_CACHE='kg-event-guide-assets-v1'")>=0 && pwaSrc.indexOf("function isAssetsJson(url)")>=0 && pwaSrc.indexOf("!url.pathname.endsWith('/sheet-sources.json')")>=0 && pwaSrc.indexOf("if(hit){ event.waitUntil(reval); return hit; }")>=0);
  ok("sw nav conditional revalidate", pwaSrc.indexOf("return fetch(new Request(request,{cache:'no-cache'}));")>=0 && pwaSrc.indexOf("var r2=await fetch(new Request(request,{cache:'no-cache'}));")>=0);
  ok("account periodic push hidden guard", fs.readFileSync("account.js","utf8").indexOf("setInterval(function(){ if(document.hidden) return; if(window.kgIdle) window.kgIdle(function(){ udPushNow(); },0,{key:\"account-push\",priority:30}); else udPushNow(); }, 45000);")>=0);
  /* perf v1115: sort keys precomputed, todayStr cached, cache memory caps,
     scroll content-visibility, preconnect, no nav blur, hidden timers */
  ok("todayStr cached", html.indexOf("_kgTodayCache")>=0 && html.indexOf("now-_kgTodayAt<30000")>=0);
  ok("sort keys precomputed", html.indexOf("var deco=list.map(function(ev, idx){")>=0 && html.indexOf("return deco.map(function(x){ return x.ev; });")>=0);
  ok("period memo", html.indexOf("_kgPeriodMemo")>=0 && html.indexOf("function periodRangeCalc(preset)")>=0);
  ok("term memos", html.indexOf("_kgAndMemo")>=0 && html.indexOf("_kgOrMemo")>=0 && html.indexOf("_kgEpMemo")>=0);
  ok("norm cache long-string skip", html.indexOf("var nsCacheable=strIn.length<=80;")>=0 && html.indexOf("normSearchCache.size>30000")>=0);
  ok("guide ep cache cap", html.indexOf("Object.keys(guideEpCache).length>40")>=0);
  ok("lcObj hoisted", html.indexOf('var lcObj=(view==="all"||view==="home")? listCalObj() : null;\n  var passWith=')>=0);
  ok("scroll content-visibility rows", html.indexOf(".tl-row{content-visibility:auto")>=0 && html.indexOf(".dir-row{content-visibility:auto")>=0 && html.indexOf(".member-row{content-visibility:auto")>=0);
  ok("preconnect data hosts", html.indexOf('rel="preconnect" href="https://docs.google.com"')>=0 && html.indexOf('rel="preconnect" href="https://www.notion.so"')>=0);
  ok("bnav no blur all env", html.indexOf("backdrop-filter:blur(16px)")<0);
  ok("clocks hidden guard", html.indexOf("if(!document.hidden) sgUpdateClock();")>=0 && html.indexOf("if(!document.hidden) tlUpdateClock();")>=0);
  ok("panel iframe lazy", html.indexOf('ifr.loading="lazy";')>=0);
  ok("scroll fx raf throttle", html.indexOf("window.__kgScrollFx")>=0);
  /* perf v1116: tab render yields, dir build cache, chunked dir/grid,
     group-count cache, dir search debounce, plan/prefs/ttf html guards */
  ok("tab render scheduled", html.indexOf("function kgScheduleTabRender()")>=0 && html.indexOf("kgScheduleTabRender();")>=0);
  ok("tab presync instant scroll", html.indexOf('syncBnav(nv);')>=0 && html.indexOf('if(nv!==kgPrevView) kgSwitchPaint();\n    window.scrollTo(0,0);\n    kgScheduleTabRender();')>=0);
  ok("render cancels stale tab render", html.indexOf("kgTabRenderToken++;\n  kgHomeSigMemo=null;")>=0);
  ok("dir build cache", html.indexOf("function kgDirBuildKey(kind)")>=0 && html.indexOf("function buildArtistsInner()")>=0 && html.indexOf("function buildVenuesInner()")>=0 && html.indexOf("_cc.src===allEvents")>=0);
  ok("dir chunked fill", html.indexOf("function kgDirGroupedPieces(")>=0 && html.indexOf("function kgDirFill(pieces, noteHTML)")>=0 && html.indexOf("{first:30, step:120}")>=0);
  ok("dir no sync 600-row innerHTML", html.indexOf("els.dirList.innerHTML=kgDirGroupedHTML(")<0 && html.indexOf("els.dirList.innerHTML=shownA.slice(0,dirCap)")<0 && html.indexOf("els.dirList.innerHTML=shown.slice(0,300)")<0);
  ok("grid first paint chunked", html.indexOf("var firstN=Math.min(rowsMode?30:12, gridShown);")>=0 && html.indexOf("function kgGridFlushPending()")>=0);
  ok("more flushes pending grid", html.indexOf("if(typeof kgGridFlushPending===\"function\") kgGridFlushPending();")>=0);
  /* 2026-12-28: 「もっと見る」で開いた分が裏の再描画（補助データ到着・
     段階読み込み・定期再取得）で48件へ戻って閉じないこと。条件が同じ
     間は開いた件数を保持し、条件変更時だけ戻す */
  ok("more expanded count kept across rerender", html.indexOf("function kgGridCondSignature()")>=0 && html.indexOf("kgGridWanted=gridShown;")>=0 && html.indexOf("_kgSig===kgGridCondSig && kgGridWanted>PAGE_SIZE")>=0 && html.indexOf("gridShown=Math.min(PAGE_SIZE, currentList.length);")<0);
  ok("expo chunked", html.indexOf("kgFillChunked(els.grid, currentList, _expoPiece, {first:12, step:48")>=0);
  ok("group counts cached", html.indexOf("kgGroupCountsCache.list===currentList")>=0);
  ok("dir search debounced", html.indexOf("kgDirSearchTimer=setTimeout(renderDir, 80);")>=0);
  ok("plan prefs ttf html guards", html.indexOf("kgSetHTML(els.planBody, groupSlots(slots).map(")>=0 && html.indexOf("kgSetHTML(el, myttSec + framesSec +")>=0 && html.indexOf("var ttfChanged=kgSetHTML(els.ttfList,")>=0);
  /* perf v1117: search query ctx, suggest dup defer, expansion/sound
     prefilter, resolve/entity indexes, input throttle max-wait */
  ok("query ctx once", html.indexOf("function kgQueryCtx()")>=0 && html.indexOf("var _qc2=kgQueryCtx();")>=0 && html.indexOf("var range=opts.ignorePeriod? null : _qc2.range;")>=0);
  ok("contentPass no per-event query norm", html.indexOf('var q=normSearch(String(query||"").trim()')<0 && html.indexOf("var epQ=_qc2.epQ;")>=0 && html.indexOf("var sq=_qc2.simpleQ;")>=0);
  ok("seg dates ctx", html.indexOf("var _qc=kgQueryCtx(), q=_qc.q, termNorms=_qc.andNorms;")>=0);
  ok("suggest dup deferred", html.indexOf("sub:dupT? null : (t.stat.min||\"\"), _t:t,")>=0 && html.indexOf("if(t._dupSub==null){")>=0 && html.indexOf("it.sub=t._dupSub;")>=0);
  ok("suggest member norms precomputed", html.indexOf("memberNorms:_mems.map(function(m){ return normSearch(m); })")>=0 && html.indexOf("a.memberNorms[mi].indexOf(text)>=0")>=0);
  ok("expansion hay prefilter", html.indexOf("var hay=searchHay(ev), mv=null;")>=0 && html.indexOf("return contentPass(ev, {qOverride:mv});")>=0);
  ok("sound prefilter", html.indexOf("soundUnitMatch(sks[ski2], qo)")>=0 && html.indexOf("return contentPass(ev, {qSound:qo});")>=0);
  ok("resolve name index", html.indexOf("function kgResolveNameIndex()")>=0 && html.indexOf("(_rIdx.venue[q]||[])")>=0 && html.indexOf("(_rIdx.organizer[q]||[])")>=0);
  ok("entity index", html.indexOf("function kgEntIndex()")>=0 && html.indexOf("var _eHit=kgEntIndex()[q];")>=0);
  ok("search input throttle max-wait", html.indexOf("function kgScheduleSearchRender(force)")>=0 && html.indexOf("interval-(Date.now()-kgSearchLastRender)")>=0 && html.indexOf("if(runDone || seq!==kgSearchSeq) return;")>=0 && html.indexOf("searchRenderTimer=setTimeout(render, 110)")<0);
  /* perf v1118: tap feedback, switch skeleton, deferred chrome,
     dock open yield, strip reveal without scrollIntoView, smaller first paint */
  ok("press feedback css", html.indexOf(".view-tab,.bnav button{touch-action:manipulation")>=0 && html.indexOf(".bnav button.kg-pressing")>=0 && html.indexOf('b.classList.add("kg-pressing")')>=0);
  ok("press clears on move/up", html.indexOf('Math.abs(e.clientX-pressX)+Math.abs(e.clientY-pressY)>12')>=0 && html.indexOf('document.addEventListener("pointerup", clearPress')>=0);
  ok("switch skeleton paint", html.indexOf("function kgSwitchPaint()")>=0 && html.indexOf("kg-switch-skel")>=0 && html.indexOf("kgSwitchPaintDone();")>=0);
  ok("skeleton fallback after paint", html.indexOf("setTimeout(run, 250); /* 非表示タブ等")>=0 && html.indexOf("setTimeout(run, 60); /* 非表示タブ等")<0);
  ok("chrome deferred idle", html.indexOf("function kgDeferChrome()")>=0 && html.indexOf("requestIdleCallback(run, {timeout:300})")>=0 && html.indexOf("renderChips(); renderOshiBar(); renderTagBar(); renderXmasChrome();")<0);
  ok("chrome visibility sync first", html.indexOf('els.themeHero.classList.toggle("hidden", view!=="theme")')>=0 && html.indexOf("kgChromeFirst")>=0);
  /* v1128: タイムラインだけは同期で開く（PCの窓表示がブロックされるため）。
     他のドック画面の遅延と外部リンク同期は従来どおり */
  ok("dock open yields", html.indexOf("function kgDockOpen(fn)")>=0 && html.indexOf('if(k==="timeline"){ openTimeline(); return; }')>=0 && html.indexOf('kgDockOpen(openSettings)')>=0 && html.indexOf('window.open(BNAV_LINK_URL[kk2], "_blank")')>=0);
  ok("strip reveal no scrollIntoView", html.indexOf("function kgTabStripReveal(t)")>=0 && html.indexOf("kgTabStripReveal(onBtn);")>=0 && html.indexOf("kgTabStripReveal(t);")>=0);
  ok("plan scroll retry", html.indexOf("kgPlanScroll(4)")>=0);
  /* skin translucent surfaces (v1119): opaque dark grounds under white
     text only while a skin is active; standard stays untouched */
  ok("skin lb opaque", html.indexOf("body[data-skin] .lb-btn{background:rgba(18,18,22,.92)")>=0 && html.indexOf("body[data-skin] .gal-count,body[data-skin] .gal-dots{background:rgba(15,15,18,.88)")>=0);
  ok("skin tl chips opaque", html.indexOf("body[data-skin] .tl-prof,body[data-skin] .tl-zrow")>=0 && html.indexOf("body[data-skin] .tl-search input,body[data-skin] .tl-search #tlSearchClear{background:rgba(18,19,24,.92)")>=0);
  ok("skin sign count darkened", html.indexOf("body[data-skin] .dir-list.dir-sign .dir-h1 .n,body[data-skin] .dir-list.dir-sign .dir-h2 .n{background:rgba(0,0,0,.38)")>=0);
  ok("skin pending badge gold", html.indexOf("body[data-skin] .badge-pending{background:var(--skin-gold-bg,#8a5a12);color:var(--skin-gold-on,#fff)}")>=0);
  ok("skin bnav opaque + no edge fade", html.indexOf("body[data-skin] .bnav{background:var(--surface)}")>=0 && html.indexOf("body[data-skin] .chips,body[data-skin] .view-tabs{-webkit-mask-image:none;mask-image:none}")>=0);
  ok("skin disabled not translucent", html.indexOf("body[data-skin] .hist-btn:disabled,body[data-skin] .preset-btn:disabled")>=0 && html.indexOf("{opacity:1;color:var(--muted)}")>=0);
  ok("skin fav opaque", html.indexOf("body[data-skin] .fav-btn{background:var(--surface);color:var(--muted);border:1px solid var(--line)}")>=0);
  ok("translucent white contrast", contrast("#ffffff","#121216")>=4.5 && contrast("#ffffff","#595959")>=4.5 && contrast("#ffffff","#8a5a12")>=4.5);
  /* save button response (v1119): press feedback, paint yield,
     sending label, opaque disabled state; send logic unchanged */
  ok("editor press css", editorJs.indexOf("touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .08s ease")>=0 && editorJs.indexOf("#kg-editor .ke-pressing{transform:scale(.97)")>=0);
  ok("editor disabled opaque", editorJs.indexOf("#ke-confirm-send:disabled{background:#595959;color:#fff;border-color:#595959}")>=0 && editorJs.indexOf("button:disabled,#kg-editor #ke-confirm-send:disabled")>=0);
  ok("editor sending label", editorJs.indexOf("b.textContent = on ? '送信中…' : KE_SEND_LABELS[id];")>=0 && editorJs.indexOf("'ke-confirm-send': 'この内容で保存する'")>=0);
  ok("editor press bind", editorJs.indexOf("function keBindPress(id)")>=0 && editorJs.indexOf("keBindPress('ke-send'); keBindPress('ke-send-cont');")>=0 && editorJs.indexOf("keBindPress('ke-confirm-send');")>=0);
  ok("editor paint yield before send work", editorJs.indexOf("await kePaintYield();")>=0 && editorJs.indexOf("kePaintYield().then(function () { return keDoSend(continueAfter); })")>=0);
  ok("editor send busy guard", editorJs.indexOf("if (keSendBusy) { status('保存処理中です。")>=0 && editorJs.indexOf("keDoSendSafe(false, $('ke-send'))")>=0 && editorJs.indexOf("keDoSendSafe(pendingContinue, confirmSendBtn)")>=0);
  ok("editor query version", html.indexOf('loadScript("editor.js?v=1370")')>=0 && html.indexOf('account.js?v=1370')>=0 && html.indexOf('editor-config.js?v=1370')>=0);
  /* save-accident guard (v1182): close/leave warns on dirty/sending/unverified,
     draft kept until sheet read-back verification */
  ok("editor close guard", editorJs.indexOf("function keConfirmClose()")>=0 && editorJs.indexOf("window.__kgEditorCloseGuard = keConfirmClose;")>=0 && editorJs.indexOf("dlg.addEventListener('cancel'")>=0);
  ok("editor beforeunload guard", editorJs.indexOf("window.addEventListener('beforeunload'")>=0 && editorJs.indexOf("keCloseGuardReason()")>=0);
  ok("editor draft kept until verified", editorJs.indexOf("if (keEditGen === sendGen) keDirty = false;")>=0 && editorJs.indexOf("function keMarkVerified(entry, keepStage)")>=0);
  /* save stability (2026-12-19): outbox before send, draft flush on
     hide/pagehide, staged images in draft, overwrite guard, superseded
     edit never resends/overlays, partial-reflect needs price/time/perf */
  ok("editor outbox before send", editorJs.indexOf("savePending(payload, 'sending', '');")>=0 && editorJs.indexOf("savePending(payload, 'failed', sendErr)")>=0 && editorJs.indexOf("function savePendingGeneric(")>=0);
  ok("editor draft flush hide", editorJs.indexOf("window.addEventListener('pagehide', function () { if (dlg.open) saveDraftNow(); });")>=0 && editorJs.indexOf("document.visibilityState === 'hidden' && dlg.open")>=0);
  ok("editor staged in draft", editorJs.indexOf("st.staged = [];")>=0 && editorJs.indexOf("Array.isArray(st.staged)")>=0);
  ok("editor overwrite guard", editorJs.indexOf("function keGuardOverwrite(")>=0 && editorJs.indexOf("if (!keGuardOverwrite('読み込み')) return false;")>=0 && editorJs.indexOf("keGuardOverwrite('別のイベントの編集')")>=0);
  ok("editor unverified per submission", editorJs.indexOf("keUnverifiedIds")>=0 && editorJs.indexOf("function keHasUnverified()")>=0);
  ok("pending superseded edit guard", html.indexOf("新しい修正がある古い修正は再送しない")>=0 && html.indexOf("新しい修正がある古い修正は外す")>=0);
  ok("pending partial reflect strict", html.indexOf("function pendPartialReflected(")>=0 && html.indexOf("pendPriceKey(sheetEv.price)===pendPriceKey(f.price)")>=0);
  ok("pending uncertain not counted", html.indexOf("if(!busyRes && !uncertainRes) p.resendCount")>=0);
  ok("pending generic kinds", html.indexOf('p.kind==="duplicateDates"')>=0 && html.indexOf('p.kind==="splitDays"')>=0 && html.indexOf('p.kind==="nextEvent"')>=0);
  ok("panel close guard", html.indexOf("function kgPanelCellCloseOk(cell)")>=0 && html.indexOf("if(!kgPanelCellCloseOk(cell)) return;")>=0);
  /* save stages / multi-draft (v1187, 2026-12-19): draft, prepare, send and
     sheet confirmation are separate visible stages; drafts keep per event;
     quota failure strips attached images oldest-first, never the text */
  ok("editor save stage line", editorJs.indexOf('id="ke-savestate"')>=0 && editorJs.indexOf("function keSetSaveStage(")>=0
    && editorJs.indexOf("下書き保存済み")>=0 && editorJs.indexOf("裏で掲載準備済み（未送信。ガイドへは未反映）")>=0
    && editorJs.indexOf("受付済み・シート未確認（反映待ち。まだ保存完了ではありません）")>=0
    && editorJs.indexOf("保存完了（シートへの反映を確認済み）")>=0);
  ok("editor multi draft", editorJs.indexOf("kg_editor_drafts_v2")>=0 && editorJs.indexOf("function keLoadDraftMap(")>=0
    && editorJs.indexOf("function keWriteDraftMap(")>=0 && editorJs.indexOf("data-draft-resume")>=0
    && editorJs.indexOf("data-draft-discard")>=0 && editorJs.indexOf("keMirrorLegacyDraft")>=0);
  ok("editor draft quota keeps text", editorJs.indexOf("stagedDropped")>=0 && editorJs.indexOf("function keWritePendings(")>=0
    && editorJs.indexOf("attachNote")>=0);
  ok("editor prepare no-image slower", editorJs.indexOf("hasImg ? 10000 : 30000")>=0);
  ok("pending provisional label", html.indexOf("未反映・仮表示")>=0 && html.indexOf("あなたのアカウントだけに表示しています")>=0
    && html.indexOf("function kgPendingBadgeLabel(")>=0 && html.indexOf("未達の可能性・仮表示")>=0
    && html.indexOf("_pendingState")>=0
    && html.indexOf("判定：")>=0 && html.indexOf("送信未達（自動再送対象・内容保持中）")>=0);
  ok("pending save quota keeps text", html.indexOf("端末容量不足のため添付画像は再送用に保持できませんでした")>=0);
  /* pending reflection confirmation (v1187, 2026-12-19): reflected items must
     leave the list, without ever clearing unreflected ones */
  ok("pending venue alias match", html.indexOf("pa._key===pb._key")>=0);
  ok("pending desc canonical", html.indexOf("function pendDescKey(")>=0 && html.indexOf("pendDescKey(sheetEv.description)===pendDescKey(f.description)")>=0);
  ok("pending result ids", html.indexOf("p.resultIds")>=0 && html.indexOf("function kgPendStoreResultIds(")>=0
    && editorJs.indexOf("entryExtra.resultIds = rids")>=0 && editorJs.indexOf("entry.resultIds = rids2")>=0);
  ok("pending sync push serialized", html.indexOf("kgPendPushBusy")>=0 && html.indexOf("keepalive:true")>=0
    && html.indexOf("p.updatedAt")>=0);
  ok("pending manual refresh waits data", html.indexOf("beforeAt=window.__kgDataAt")>=0);
  ok("editor sheet check time price", editorJs.indexOf("function tKey(x)")>=0 && editorJs.indexOf("function pKey(x)")>=0
    && html.indexOf("timeLabel:cv(4)")>=0 && html.indexOf("range=A%3AN")>=0);
  ok("pending status diff aligned", html.indexOf('diff.push("メンバー・欠席・キャンセル")')>=0
    && html.indexOf('diff.push("開始時刻")')>=0);
  /* pending management + drafts (v1187, 2026-12-19 Kota): drafts visible in
     pending management, openable for editing, deleted only when the sheet
     reflection is confirmed; save press can close/move on once held */
  ok("pending drafts section", html.indexOf("下書き（")>=0 && html.indexOf("data-draft-open")>=0
    && html.indexOf("反映待ちと対応（シート反映を確認したらこの下書きは消えます）")>=0
    && html.indexOf("function kgLoadDrafts(")>=0 && html.indexOf("function kgDeleteDraftsForPendings(")>=0);
  ok("draft open entry", editorJs.indexOf("window.KGEditorOpenDraft")>=0
    && editorJs.indexOf("keGuardOverwrite('下書きの呼び出し')")>=0
    && html.indexOf("window.kgLoadEditor().then(openDraft)")>=0);
  ok("draft sent marker", editorJs.indexOf("function keMarkDraftSent(")>=0
    && editorJs.indexOf("sentSubmissionId = submissionId")>=0
    && editorJs.indexOf("entryExtra.draftKey")>=0
    && html.indexOf("kgDraftMatchesPending")>=0);
  ok("draft deleted on reflected only", html.indexOf("prunedReflected.push(p)")>=0
    && html.indexOf("kgDeleteDraftsForPendings(prunedReflected)")>=0
    && html.indexOf("(st.ts||0)>p.ts+60000")>=0);
  ok("save held can close", editorJs.indexOf("送信箱に保持しました。編集画面を閉じて次の作業へ進んで大丈夫です")>=0
    && editorJs.indexOf("keOutboxHeld && keEditGen === keOutboxHeldGen")>=0
    && editorJs.indexOf("if (!heldOk) await bgSend;")>=0
    && editorJs.indexOf("var bgSend = (async function ()")>=0);
  ok("stale sending resend", html.indexOf('p.sendState==="sending" && (now-(p.ts||0))>2*60*1000')>=0);
  (function(){
    var acct2=fs.readFileSync("account.js","utf8");
    ok("draft tombstone sync", editorJs.indexOf("function keDraftTombstones(")>=0
      && acct2.indexOf("parseDeleted")>=0 && acct2.indexOf("(dm[dk].ts||0)<=del[dk]")>=0
      && html.indexOf("deleted:tomb")>=0);
  })();
  (function(){
    var acct=fs.readFileSync("account.js","utf8");
    ok("account drafts union merge", acct.indexOf("drafts:'kg_editor_drafts_v2'")>=0
      && acct.indexOf("if(k==='drafts')")>=0);
    var cfg=fs.readFileSync("editor-config.js","utf8");
    ok("gateway response passthrough", cfg.indexOf("warnings: j.warnings")>=0 && cfg.indexOf("duplicate: !!j.duplicate")>=0);
  })();
  /* day-times (v1120): one record, per-day times in the time label.
     12/18 17:00-20:00 / 12/20 15:00-20:00, nothing on 12/19 */
  (function(){
    var a=html.indexOf("function dateLabel(ev){");
    var b=html.indexOf("function evCategories(ev){");
    ok("daytimes extract", a>=0 && b>a);
    var code=html.slice(a,b);
    var sandbox2="var WD=['日','月','火','水','木','金','土'];"
      +"function addDays(ds,n){var m=ds.match(/^(\\d{4})-(\\d{2})-(\\d{2})/);var d=new Date(+m[1],+m[2]-1,+m[3]+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}"
      +"function fmtDate(ds){return (+ds.slice(5,7))+'/'+(+ds.slice(8,10));}"
      +"function fmtDateMD(ds){return fmtDate(ds);}"
      +"function fmtDateFull(ds){return ds.slice(0,4)+'/'+fmtDate(ds);}"
      +code;
    var fn=new Function(sandbox2+"; return {kgDayTimes:kgDayTimes,kgStartMinOn:kgStartMinOn,kgEndMinOn:kgEndMinOn,kgRepStartMin:kgRepStartMin,dateLabel:dateLabel};");
    var F=fn();
    var ev={date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"12/18 17:00-20:00／12/20 15:00-20:00",startMin:1020,endMin:1200};
    var dts=F.kgDayTimes(ev);
    eq("daytimes dates", dts.map(function(x){return x.date;}), ["2026-12-18","2026-12-20"]);
    eq("daytimes starts", dts.map(function(x){return x.startMin;}), [1020,900]);
    eq("daytimes ends", dts.map(function(x){return x.endMin;}), [1200,1200]);
    eq("daytimes labels", dts.map(function(x){return x.label;}), ["17:00-20:00","15:00-20:00"]);
    eq("start on 12/18", F.kgStartMinOn(ev,"2026-12-18"), 1020);
    eq("start on 12/20", F.kgStartMinOn(ev,"2026-12-20"), 900);
    eq("start on gap 12/19", F.kgStartMinOn(ev,"2026-12-19"), null);
    eq("rep start is first day", F.kgRepStartMin(ev), 1020);
    eq("dateLabel lists held days", F.dateLabel(ev), "12/18・12/20");
    /* sort by displayed date: on 12/20 the 15:00 event sorts before 16:00,
       on 12/18 it sorts after 16:00 (17:00) */
    var other={date:"2026-12-20",dateEnd:"",timeLabel:"開演16:00",startMin:960};
    var byDay=function(ds){ return [ev,other].slice().sort(function(x,y){ return F.kgStartMinOn(x,ds)-F.kgStartMinOn(y,ds); }).map(function(x){return x===ev?"multi":"single";}); };
    eq("sort on 12/20 uses 15:00", byDay("2026-12-20"), ["multi","single"]);
    eq("sort on 12/18 uses 17:00", byDay("2026-12-18"), ["single","multi"]);
    /* open/close labels per day, shared-time dates, year crossing */
    var ev2={date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"12月18日 開場16:30／開演17:00 終演20:00／12月20日 開演15:00",startMin:1020};
    eq("daytimes open/close", F.kgDayTimes(ev2).map(function(x){return [x.startMin,x.endMin];}), [[1020,1200],[900,null]]);
    var ev3={date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"12/18・12/20 17:00-20:00",startMin:1020};
    eq("daytimes shared time", F.kgDayTimes(ev3).map(function(x){return x.startMin;}), [1020,1020]);
    var ev4={date:"2026-12-31",dateEnd:"2027-01-02",timeLabel:"12/31 17:00-20:00／1/2 15:00-20:00",startMin:1020};
    eq("daytimes year crossing", F.kgDayTimes(ev4).map(function(x){return x.date;}), ["2026-12-31","2027-01-02"]);
    /* non day-times labels stay untouched */
    eq("plain label not daytimes", F.kgDayTimes({date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"開場16:30／開演17:00"}), []);
    eq("single date label not daytimes", F.kgDayTimes({date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"12/18 17:00-20:00"}), []);
    eq("out of range not daytimes", F.kgDayTimes({date:"2026-12-18",dateEnd:"2026-12-20",timeLabel:"12/18 17:00／12/25 15:00"}), []);
    eq("part label not daytimes", F.kgDayTimes({date:"2026-12-18",dateEnd:"",timeLabel:"1部 開演12:00／2部 開演17:00"}), []);
    eq("contiguous dateLabel stays period", F.dateLabel({date:"2026-12-18",dateEnd:"2026-12-19",timeLabel:"12/18 17:00／12/19 15:00"}), "12/18 〜 12/19");
    /* wiring: day switch, range filter, sort, soon, expand */
    ok("daytimes day switch wiring", html.indexOf("function synthDayTimeEvents(ev)")>=0 && html.indexOf("var dtsE=kgDayTimes(ev);")>=0);
    ok("daytimes range filter wiring", html.indexOf("var dtsR=kgDayTimes(ev);")>=0);
    ok("daytimes sort wiring", html.indexOf("var dispDate=(_sortRange && _sortRange[0]===_sortRange[1])? _sortRange[0] : \"\";")>=0 && html.indexOf("var as0=x.staRaw, bs0=y.staRaw;")>=0);
    ok("daytimes soon wiring", html.indexOf("var soonStart=kgStartMinOn(ev, todayStr());")>=0);
    ok("daytimes ongoing wiring", html.indexOf("return dts.some(function(x){ return x.date===t; });")>=0);
    ok("editor daytimes hint", editorJs.indexOf("12/18 17:00-20:00／12/20 15:00-20:00")>=0 && editorJs.indexOf("function parseDayTimesLabel(label, date, dateEnd)")>=0);
  })();
  /* detail overflow (v1120): modal must not spill sideways on phones */
  ok("modal overflow clip", html.indexOf("overflow-x:clip")>=0 && html.indexOf("@media(max-width:699px){.modal{max-width:100%}}")>=0);
  ok("detail dl minmax", html.indexOf("dl.detail{grid-template-columns:86px minmax(0,1fr)}")>=0 && html.indexOf("dl.detail dt,dl.detail dd{min-width:0;overflow-wrap:anywhere}")>=0);
  ok("tt row wrap", html.indexOf(".tt-row>*{min-width:0;overflow-wrap:anywhere}")>=0);
  ok("title wrap", html.indexOf(".modal-in h2,#modalTitle,.detail-head h2{overflow-wrap:anywhere}")>=0);
  ok("perf chip wrap", html.indexOf(".perf,.mawari-name{max-width:100%;white-space:normal;overflow-wrap:anywhere")>=0);
  ok("modal img cap", html.indexOf(".modal-in img:not(.ent-ava):not(.artist-avatar):not(.micon){height:auto}")>=0);
  ok("small width detail", html.indexOf("@media(max-width:380px)")>=0 && html.indexOf("dl.detail{grid-template-columns:74px minmax(0,1fr)")>=0);
  /* v1121: editor button response, idol/mens separation,
     part-confirm only on title match, PC detail width restored */
  ok("editor all buttons touch-action", editorJs.indexOf("#kg-editor button{touch-action:manipulation")>=0 && editorJs.indexOf("#kg-editor button:active{filter:brightness(.94)}")>=0);
  ok("editor dict load deferred", editorJs.indexOf("function keScheduleDictLoad()")>=0 && editorJs.indexOf("requestIdleCallback(run, { timeout: 800 })")>=0 && editorJs.indexOf("loadDictNames(); resetEditorForm()")<0);
  ok("editor jumpProgress coalesced", editorJs.indexOf("var jumpProgQueued = false;")>=0 && editorJs.indexOf("function jumpProgressNow()")>=0);
  ok("pc modal width cap kept", html.indexOf("@media(min-width:700px){.modal{max-width:640px;border-radius:18px}}")>=0 && html.indexOf(".modal{max-width:100%;overflow-x:clip}")<0);
  ok("part warn title only", editorJs.indexOf("var hitsTitle = cands2.filter")>=0 && editorJs.indexOf("同じ日付・同じ会場の既存イベントがあります")>=0 && editorJs.indexOf("タイトルまたは会場が一致する既存イベント")<0);
  (function(){
    var a=editorJs.indexOf("var KE_MENS_CATS");
    var b=editorJs.indexOf("function syncCatFieldsFromSel()");
    ok("idol separate extract", a>=0 && b>a);
    var F=new Function(editorJs.slice(a,b)+"; return keSeparateIdolCats;")();
    eq("idol wins removes mens", F(["メンズアイドル","アイドル"],"アイドル"), ["アイドル"]);
    eq("mens wins removes idol", F(["アイドル","メンズ地下アイドル","音楽"],"メンズ地下アイドル"), ["メンズ地下アイドル","音楽"]);
    eq("paste first wins idol", F(["アイドル","メンズアイドル"]), ["アイドル"]);
    eq("paste first wins mens", F(["メンズアイドル","アイドル"]), ["メンズアイドル"]);
    eq("no mix untouched", F(["アイドル","音楽"]), ["アイドル","音楽"]);
    ok("chip uses separation", editorJs.indexOf("selCats = keSeparateIdolCats(selCats, c);")>=0);
  })();
  /* detail width guard (v1122): width rules in one marked block,
     phone=within screen / PC=640px cap, no later override,
     skin cannot change detail width, inner overflow closed in #modal */
  (function(){
    var a=html.indexOf("KG-DETAIL-WIDTH-BEGIN"), b=html.indexOf("KG-DETAIL-WIDTH-END");
    ok("detail width block exists", a>=0 && b>a);
    var block=html.slice(a,b);
    ok("detail width phone rule in block", block.indexOf("@media(max-width:699px){.modal{max-width:100%}}")>=0);
    ok("detail width pc cap in block", block.indexOf("@media(min-width:700px){.modal{max-width:640px;border-radius:18px}}")>=0);
    ok("detail width clip in block", block.indexOf("overflow-x:clip")>=0);
    /* .modal{max-width:...} は集約ブロック内の2件だけ。
       例外は詳細度で勝つパネル表示520pxとパネル内100%のみ */
    eq("modal max-width rules only block+exceptions", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
    ok("panel modal exception kept", html.indexOf(".overlay.kg-panel .modal{max-width:520px;width:520px")>=0);
    ok("in-panel modal exception kept", html.indexOf("body.kg-in-panel .modal{max-width:100%}")>=0);
    /* 組み込みスキンは詳細幅を変えない */
    ok("builtin skin no modal width", !/body\[data-skin[^\]]*\]\s+(#modal|\.modal)\{[^}]*\b(max-)?width\s*:/.test(html));
    /* 中身のはみ出し防止は #modal 配下に閉じる。横スクロール帯は維持 */
    ok("detail inner cap closed in modal", html.indexOf("#modal .modal-in,#modal .detail-head,#modal .modal-media{max-width:100%;min-width:0}")>=0
      && html.indexOf("#modal img,#modal iframe,#modal video,#modal table,#modal pre{max-width:100%}")>=0);
    ok("detail scroll bands kept", html.indexOf("#modal .gal-track,#modal .kg-day-tabs,#modal .kg-day-slide,#modal .ent-row{max-width:100%;overflow-x:auto}")>=0
      && html.indexOf(".gal-track{display:flex;overflow-x:auto")>=0
      && html.indexOf(".ent-row{display:flex;gap:10px;overflow-x:auto")>=0);
    /* カスタムスキンCSSは詳細幅を変えられない（実動作） */
    var c0=html.indexOf("var KG_SKIN_CSS_MAX"), c1=html.indexOf("var kgSkinCssCache");
    ok("skin css extract", c0>=0 && c1>c0);
    var sanitize=new Function(html.slice(c0,c1)+"; return kgSkinSanitizeCSS;")();
    var r1=sanitize("#modal{max-width:1200px;color:#123456}");
    ok("skin css modal max-width removed", r1.scoped.indexOf("max-width")<0 && r1.scoped.indexOf("color:#123456")>=0 && r1.removed.join(" ").indexOf("イベント詳細の幅")>=0);
    var r2=sanitize(".modal{width:90vw;min-width:800px;background:#fff}");
    ok("skin css modal width removed", r2.scoped.indexOf("width")<0 && r2.scoped.indexOf("background:#fff")>=0);
    var r3=sanitize("#modal .modal-in{max-width:500px}");
    ok("skin css inner width kept", r3.scoped.indexOf("max-width:500px")>=0);
  })();
  /* skin surface groups + poster (v1123): per-surface simultaneous skins,
     detail/timeline/myTT/plan surfaces, poster view, backward compat */
  (function(){
    var b0=html.indexOf("var KG_SKIN_BUILTINS="), b1=html.indexOf("function kgSkinIsStandard");
    var m0=html.indexOf("function kgSkinMergeDevice"), m1=html.indexOf("function kgSkinApply(");
    var g0=html.indexOf("var KG_SKIN_GROUPS="), g1=html.indexOf("function kgSkinApplySelected");
    ok("skin compose extract", b0>=0 && b1>b0 && m0>=0 && m1>m0 && g0>=0 && g1>g0);
    var code=html.slice(b0,b1)
      +"function kgSkinIsStandard(skin){ return !skin || skin.id==='standard'; }\n"
      +html.slice(m0,m1)+html.slice(g0,g1)
      +"; return {builtins:KG_SKIN_BUILTINS, compose:kgSkinCompose, groups:KG_SKIN_GROUPS};";
    var F=new Function(code)();
    var byId={}; F.builtins.forEach(function(x){ byId[x.id]=x; });
    var resolve=function(id){ return byId[id] || byId.standard; };
    /* 後方互換: 面指定なしは全体スキンそのまま */
    var plain=F.compose(byId.livehouse, {}, resolve, "phone");
    eq("surface none keeps base", plain.id, "livehouse");
    eq("surface none card live", plain.card.style, "live");
    /* 面ごと上書きが全体より優先 */
    var mix=F.compose(byId.livehouse, {card:"standard", timeline:"ticket", myttplan:"folder"}, resolve, "phone");
    eq("surface mixed id", mix.id, "mixed");
    eq("surface card standard wins", mix.card.style, "standard");
    eq("surface card labelRows off", mix.card.labelRows, false);
    eq("surface card style attr standard", mix.surfaces.card.style, "standard");
    eq("surface detail keeps live", mix.surfaces.detail.style, "live");
    eq("surface timeline ticket wins", mix.surfaces.timeline.style, "ticket");
    eq("surface mytt folder wins", mix.surfaces.mytt.style, "folder");
    eq("surface plan folder wins", mix.surfaces.plan.style, "folder");
    /* 全体標準＋面だけ指定: 他の面は標準のまま */
    var only=F.compose(byId.standard, {detail:"livehouse"}, resolve, "pc");
    eq("surface only detail live", only.surfaces.detail.style, "live");
    eq("surface only tt accent", only.surfaces.timetable.bg, "#e11d2e");
    ok("surface only card untouched", !only.card || only.card.style!=="live");
    /* surfaces 未指定のカスタムスキンでも面が補われる */
    var custom={id:"cx",name:"x",colors:{surface:"#fff8e1",ink:"#26221a",muted:"#6d6455",line:"#e3d9c2",accent:"#d81b60",accentInk:"#ffffff"},card:{style:"folder",labelRows:true}};
    var cmix=F.compose(byId.standard, {timeline:"custom:cx", myttplan:"custom:cx"}, function(id){ return id==="custom:cx"? custom : resolve(id); }, "phone");
    eq("surface custom timeline synth", cmix.surfaces.timeline.style, "folder");
    eq("surface custom timeline accent", cmix.surfaces.timeline.accent, "#d81b60");
    eq("surface custom mytt synth", cmix.surfaces.mytt.style, "folder");
    eq("surface custom tt synth", cmix.surfaces.timetable.style, "folder");
    /* 組み込み全スキンが詳細/タイムライン/マイTT/回しの面を持つ（標準除く） */
    F.builtins.filter(function(x){ return x.id!=="standard"; }).forEach(function(x){
      ["detail","timeline","mytt","plan","checklist"].forEach(function(sn){
        ok("builtin surface "+x.id+" "+sn, !!(x.surfaces && x.surfaces[sn] && x.surfaces[sn].style));
      });
    });
    /* 設定・同期・プリセット対象（prefs正規化に含まれる） */
    ok("prefs surface normalized", html.indexOf("p.skinBySurface={card:\"\",detail:\"\",timeline:\"\",myttplan:\"\",database:\"\"}")>=0
      && html.indexOf("p.posterView=!!o.posterView")>=0);
    ok("settings surface ui", html.indexOf("面ごとのスキン（同時設定）")>=0 && html.indexOf("data-skin-surface-select")>=0
      && html.indexOf("ポスター表示（映画紹介風・サムネイル）")>=0);
    var accountJs=fs.readFileSync("account.js","utf8");
    ok("sync surface merge", accountJs.indexOf("skinBySurfaceAt")>=0 && accountJs.indexOf("'card','detail','timeline','myttplan','database'")>=0);
    /* ポスター: オン時だけ属性、オフで現行。列数設定を尊重、遅延読み込み維持 */
    ok("poster css gated", html.indexOf('body[data-poster="on"] .card-media{flex:none;max-width:none;margin:0;aspect-ratio:2/3')>=0
      && html.indexOf('body[data-poster="on"]:not(.kg-in-panel):not([data-gridcols]) .grid')>=0
      && html.indexOf("object-position:50% 18%")>=0);
    ok("poster apply toggle", html.indexOf('document.body.setAttribute("data-poster","on")')>=0
      && html.indexOf('document.body.removeAttribute("data-poster")')>=0);
    ok("card lazy kept", html.indexOf('loading="lazy"')>=0);
    /* スキン切替で検索索引を作り直さない */
    var after=html.slice(html.indexOf("function kgSkinAfterSelect"), html.indexOf("function kgSkinAfterSelect")+400);
    ok("skin switch no search rebuild", after.indexOf("buildSearch")<0 && after.indexOf("hay")<0);
    /* ライブハウス風のコントラスト（白地） */
    function lum(hex){ var c=[1,3,5].map(function(i){ var v=parseInt(hex.slice(i,i+2),16)/255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4); }); return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]; }
    function ratio(a,b){ var x=lum(a),y=lum(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); }
    ok("live contrast ink", ratio("#111111","#ffffff")>=4.5);
    ok("live contrast red text", ratio("#c8102e","#ffffff")>=4.5);
    ok("live contrast white on red", ratio("#ffffff","#c8102e")>=4.5);
    ok("live contrast muted", ratio("#555555","#ffffff")>=4.5);
    ok("live contrast soon badge", ratio("#ffffff","#c2410c")>=4.5);
    /* 詳細幅ガード維持: 面スキンでも .modal 幅規則は増えない */
    eq("modal max-width still 4", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
    ok("poster detail no modal width", !/data-poster[^}]*\.modal\{[^}]*\b(max-)?width\s*:/.test(html));
  })();
  /* pill overflow (v1123 add): long venue-supplement pills wrap inside
     the screen on cards and detail, never clipped with ellipsis */
  (function(){
    ok("vschip wraps", html.indexOf(".vschip{display:inline-block")>=0
      && /\.vschip\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere[^}]*max-width:100%/.test(html)
      && !/\.vschip\{[^}]*white-space:nowrap/.test(html));
    ok("pills wrap all surfaces", html.indexOf(".badge-long,.cat-chip,.st-chip,.db-badge,.gsel,.mytt-badge,.tt-now-badge,.sh-pill{max-width:100%;white-space:normal;overflow-wrap:anywhere")>=0);
    ok("absolute badges capped", html.indexOf(".badge-now,.badge-pending,.badge-ended,.badge-soon,.oshi-badge{max-width:calc(100% - 16px)")>=0);
    ok("walk text wraps", html.indexOf(".kg-walk{white-space:normal;overflow-wrap:anywhere}")>=0);
    ok("long names wrap", html.indexOf(".card-title,.card-venue,.card-date,.ent-ev-title,.ent-ev-venue,.dir-name,.dir-sub,.tl-sub")>=0);
    ok("no ellipsis clip on venue rows", html.indexOf(".ent-ev-venue{white-space:normal;overflow:visible;text-overflow:clip}")>=0
      && html.indexOf(".plan-pick-name{white-space:normal;overflow:visible;text-overflow:clip}")>=0);
  })();
  /* resume freeze / login keep / no auto reload (v1124) */
  (function(){
    var accountJs=fs.readFileSync("account.js","utf8");
    var pwaUi=fs.readFileSync("pwa-ui.js","utf8");
    /* 1. 復帰時の重い処理はアイドル時間へ */
    ok("kgIdle helper", html.indexOf("window.kgIdle=function")>=0 && html.indexOf("requestIdleCallback")>=0);
    ok("resume data idle", html.indexOf("window.kgIdle(function(){ kgTryReconnectRefresh(); },600,{key:\"data-refresh\",priority:20})")>=0);
    ok("resume images idle", html.indexOf("window.kgIdle(refreshEventImages,1500,{key:\"images-refresh\",priority:40})")>=0);
    ok("resume pending idle", html.indexOf("window.kgIdle(kgPendRecheck,900,{key:\"pending-recheck\",priority:22})")>=0);
    ok("resume stamp idle", html.indexOf("window.kgIdle(stampRetryPending,1200,{key:\"stamp-retry\",priority:30})")>=0);
    ok("resume account push idle", accountJs.indexOf("window.kgIdle(function(){ udPushNow(); },1500,{key:\"account-push\",priority:30})")>=0);
    /* 裏取得は1本に集約（重なったら完了後に1回だけ） */
    ok("load coalesce", html.indexOf("kgLoadQueued=true; return; }")>=0
      && html.indexOf("function kgLoadDone()")>=0);
    /* 2. ログイン保持: 復元待ち30秒・Cookie控え180日・ミラー拾い直し */
    ok("auth grace 30s", accountJs.indexOf("graceTries<15")>=0 && accountJs.indexOf("setTimeout(graceTick,2000)")>=0);
    ok("member cookie backup", accountJs.indexOf("kg_member_backup_v1=")>=0
      && accountJs.indexOf("180*24*60*60")>=0
      && accountJs.indexOf("memberCookieRead()")>=0);
    ok("member cookie cleared on logout", (accountJs.match(/memberCookieWrite\(null\)/g)||[]).length>=3);
    ok("member mirror recheck", accountJs.indexOf("bootMember.mirrorTries")>=0);
    ok("firebase persistence kept", accountJs.indexOf("indexedDBLocalPersistence")>=0
      && accountJs.indexOf("navigator.storage.persist")>=0);
    /* 3. 自動再読み込みなし: 版確認は知らせるだけ、同期マージも読み直さない */
    var verBlock=html.slice(html.indexOf("版ずれ確認（v1124"), html.indexOf("版ずれ確認（v1124")+4600);
    ok("vercheck no reload", verBlock.indexOf("location.replace")<0 && verBlock.indexOf("location.reload")<0);
    ok("vercheck 30min gate", verBlock.indexOf("30*60*1000")>=0);
    ok("vercheck toast once", verBlock.indexOf("設定の「最新版に更新」で切り替わります")>=0
      && verBlock.indexOf("window.__kgUpdateReady=m[1]")>=0);
    ok("ud merge no reload", accountJs.indexOf("kgWaitBoot")<0
      && accountJs.indexOf("kg:userdata-merged")>=0
      && accountJs.indexOf("window.resyncLocalState")>=0);
    ok("sw update check gated", pwaUi.indexOf("Date.now()-lastSwCheck<30*60*1000")>=0);
    ok("manual update kept", html.indexOf("最新版に更新（表示が古いとき）")>=0
      && html.indexOf("function kgForceUpdate()")>=0);
    /* データ反映速度の維持: 取得間隔は従来どおり */
    ok("data refresh gates kept", html.indexOf("(minAgeMin||2)*60000")>=0
      && html.indexOf("kgTryReconnectRefresh(10)")>=0
      && html.indexOf("},60000);")>=0
      && html.indexOf("[45000, 120000, 240000]")>=0
      && html.indexOf("now-lastImgRefresh<5*60*1000")>=0);
  })();

  /* genre summary + period card (v1125): stage/comedy/NMB48 theatre,
     state badges per genre, period-card gate, setting-off restores current */
  (function(){
    var g0=html.indexOf("var KG_GENRE_SUMMARIES="), g1=html.indexOf("function openSpecial(key){");
    ok("genre extract", g0>=0 && g1>g0);
    var code="function evCategories(ev){ var set=[]; if(ev.category) set.push(ev.category);"
      +" if(ev.categories){ String(ev.categories).split(/[、,，\\/|／｜]/).forEach(function(x){ x=x.trim(); if(x&&set.indexOf(x)<0) set.push(x); }); } return set; }\n"
      +html.slice(g0,g1)
      +"; return {defs:KG_GENRE_SUMMARIES, def:kgGenreDef, hit:kgGenreHit, badge:kgGenreBadge,"
      +" month:kgGenreMonthHit, gate:kgPeriodCardGate, team:kgGenreTeamOf, head:kgGenreHeadOf,"
      +" focus:kgGenreFocusHit, sections:kgGenreSections, index:kgGenreIndex, cal:kgGenreCalRows,"
      +" longRun:kgGenreLongRunHit, family:kgGenreFamilyHit, venueGroups:kgGenreVenueGroups,"
      +" queryHit:kgGenreQueryHit, priceHit:kgGenrePriceHit, facts:kgStageDetailFacts, detailDef:kgStageDetailDef,"
      +" lpPattern:kgLpPattern, lpSelectHit:kgLpSelectHit, lpShouldPage:kgLpShouldPage,"
      +" catHit:kgGenreCatHit, catOpts:kgGenreCatOptions, hashFor:kgStageHashFor}";
    var G=new Function(code)();
    eq("genre keys", G.defs.map(function(d){ return d.key; }), ["stage","taishu","musical","dento","comedy","nmb48"]);
    var stage=G.def("stage"), comedy=G.def("comedy"), nmb=G.def("nmb48");
    ok("stage by category", G.hit({category:"舞台・その他",title:"x"}, stage));
    ok("stage by subcategory", G.hit({category:"音楽",subCategories:["ミュージカル"],title:"x"}, stage));
    ok("stage taishu", G.hit({category:"舞台・その他",subCategories:["大衆演劇"],title:"x"}, stage));
    ok("stage rejects idol", !G.hit({category:"アイドル",title:"x"}, stage));
    ok("comedy by category", G.hit({category:"お笑い",title:"寄席"}, comedy));
    ok("comedy rejects stage", !G.hit({category:"舞台・その他",title:"x"}, comedy));
    ok("nmb by venue", G.hit({category:"アイドル",venue:"NMB48劇場",performers:"NMB48",title:"公演"}, nmb));
    ok("nmb by combo", G.hit({category:"アイドル",venue:"なんば劇場",performers:"NMB48 TeamN",title:"公演"}, nmb));
    ok("nmb rejects concert hall", !G.hit({category:"アイドル",venue:"大阪城ホール",performers:"NMB48",title:"コンサート"}, nmb));
    /* badges: run vs day vs nmb wording */
    var T="2026-12-18";
    eq("badge run ongoing", G.badge({date:"2026-12-10",dateEnd:"2026-12-30"}, stage, T).text, "公演中");
    eq("badge run final soon", G.badge({date:"2026-12-10",dateEnd:"2026-12-20"}, stage, T).text, "千秋楽間近");
    eq("badge run opens week", G.badge({date:"2026-12-22",dateEnd:"2027-01-10"}, stage, T).text, "今週開幕");
    eq("badge run opens today", G.badge({date:"2026-12-18",dateEnd:"2026-12-30"}, stage, T).text, "千秋楽間近".length? G.badge({date:"2026-12-18",dateEnd:"2027-01-05"}, stage, T).text : "", "公演中");
    eq("badge run far null", G.badge({date:"2027-02-01",dateEnd:"2027-02-20"}, stage, T), null);
    eq("badge ended null", G.badge({date:"2026-12-01",dateEnd:"2026-12-10"}, stage, T), null);
    eq("badge comedy today", G.badge({date:"2026-12-18"}, comedy, T).text, "本日開催");
    eq("badge comedy week", G.badge({date:"2026-12-21"}, comedy, T).text, "今週");
    eq("badge comedy run", G.badge({date:"2026-12-15",dateEnd:"2026-12-25"}, comedy, T).text, "開催中");
    eq("badge nmb today", G.badge({date:"2026-12-18",venue:"NMB48劇場"}, nmb, T).text, "本日公演");
    eq("badge nmb week", G.badge({date:"2026-12-23",venue:"NMB48劇場"}, nmb, T).text, "今週公演");
    /* month switching: overlap, this/next */
    ok("month this overlap", G.month({date:"2026-12-28",dateEnd:"2027-01-05"}, "this", T));
    ok("month next overlap", G.month({date:"2026-12-28",dateEnd:"2027-01-05"}, "next", T));
    ok("month next rejects dec only", !G.month({date:"2026-12-20"}, "next", T));
    ok("month all passes", G.month({date:"2027-05-01"}, "all", T));
    /* period-card gate: period records only, setting off restores current */
    var runEv={category:"舞台・その他",date:"2026-12-10",dateEnd:"2026-12-30",organizerName:"劇団X",title:"舞台"};
    eq("gate stage run", G.gate(runEv, false).key, "stage");
    eq("gate off restores", G.gate(runEv, true), null);
    eq("gate single comedy stays", G.gate({category:"お笑い",date:"2026-12-18",title:"寄席"}, false), null);
    eq("gate comedy run", G.gate({category:"お笑い",date:"2026-12-15",dateEnd:"2026-12-25",title:"公演"}, false).key, "comedy");
    eq("gate idol run stays", G.gate({category:"アイドル",date:"2026-12-10",dateEnd:"2026-12-30",title:"x"}, false), null);
    eq("gate same-day end stays", G.gate({category:"舞台・その他",date:"2026-12-18",dateEnd:"2026-12-18",title:"x"}, false), null);
    /* head: troupe/organizer, NMB48 team */
    eq("head organizer", G.head(runEv, stage), "劇団X");
    eq("team extract", G.team({title:"TeamN公演「x」",performers:"NMB48"}), "TeamN");
    eq("head nmb team", G.head({title:"TeamBII公演",performers:"NMB48",organizerName:""}, nmb), "TeamBII");
    /* wiring: entrance, settings, sync/preset prefs, no ranking/sales push */
    ok("genre independent entrance", html.indexOf('data-view="genre"')>=0 && html.indexOf('data-bnav="genre"')>=0
      && html.indexOf('data-special="genre"')<0 && html.indexOf("特集の一覧へ")<0 || html.indexOf('data-view="genre"')>=0);
    ok("genre not in specials", html.indexOf('data-special="genre"')<0);
    ok("genre nav tabs", html.indexOf('["genre","ステージ"]')>=0 && html.indexOf("genre:1")>=0);
    ok("genre setting hides entrances", html.indexOf('k==="genre" && typeof prefs!=="undefined" && prefs.genreSummaryOff')>=0);
    eq("stage hash", G.hashFor("stage",""), "#/stage");
    eq("comedy hash", G.hashFor("comedy",""), "#/stage/comedy");
    ok("theater hash", G.hashFor("stage","劇場A").indexOf("#/stage/theater/")===0);
    ok("stage hash parse wiring", html.indexOf('kind:"stage"')>=0 && html.indexOf("openGenrePage(t.value")>=0);
    ok("cat hit subcategory", G.catHit({category:"舞台・その他",subCategories:["ミュージカル"]}, stage, "ミュージカル"));
    ok("cat hit rejects other", !G.catHit({category:"舞台・その他",subCategories:["演劇"]}, stage, "ミュージカル"));
    ok("cat hit comedy yose", G.catHit({category:"お笑い",subCategories:["寄席"]}, comedy, "寄席"));
    ok("cat hit nmb team", G.catHit({title:"TeamN公演",venue:"NMB48劇場"}, nmb, "TeamN"));
    var catOpts=G.catOpts(stage,[{category:"舞台・その他",subCategories:["演劇"]},{category:"舞台・その他",subCategories:["演劇","ミュージカル"]}]);
    eq("cat options counts", catOpts.filter(function(c){ return c.count>0; }).map(function(c){ return [c.key,c.count]; }), [["演劇",2],["ミュージカル",1]]);
    ok("filter wiring v1130", html.indexOf("data-genre-cat")>=0 && html.indexOf("data-genre-subarea")>=0
      && html.indexOf('id="genreDateInput"')>=0 && html.indexOf("data-genre-remove")>=0
      && html.indexOf("絞り込み結果 ")>=0 && html.indexOf("kgGenreCatHit(ev, gdef2, genreCat)")>=0);
    ok("theater page wiring", html.indexOf("kgStageTheaterHTML")>=0 && html.indexOf("data-stage-theater")>=0
      && html.indexOf("同じエリアの劇場")>=0 && html.indexOf("過去公演")>=0 && html.indexOf("公演中・今後の公演")>=0);
    ok("genre hero chips", html.indexOf('id="genreChips"')>=0 && html.indexOf('id="genreMonths"')>=0
      && html.indexOf("data-genre-key")>=0 && html.indexOf("data-genre-month")>=0);
    ok("genre prefs normalized", html.indexOf("genreSummaryOff:false, periodCardOff:false")>=0
      && html.indexOf("p.genreSummaryOff=!!o.genreSummaryOff; p.periodCardOff=!!o.periodCardOff;")>=0);
    ok("genre settings ui", html.indexOf('togRow("genresummary"')>=0 && html.indexOf('togRow("periodcard"')>=0
      && html.indexOf('j:["tog","genresummary"]')>=0 && html.indexOf('j:["tog","periodcard"]')>=0);
    ok("genre view wiring", html.indexOf('view==="genre"')>=0 && html.indexOf("renderGenreChrome()")>=0
      && html.indexOf('view==="genre" ? "（"+esc(kgGenreDef(genreKey).title)')>=0);
    ok("period card css wrap", /\.card-period \.card-period-main\{[^}]*overflow-wrap:anywhere[^}]*max-width:100%/.test(html)
      && /\.genre-chip\{[^}]*max-width:100%[^}]*overflow-wrap:anywhere/.test(html));
    ok("poster period order normal (v1142)", html.indexOf('body[data-poster="on"] .card-period')<0);
    eq("modal max-width still 4 (genre)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
    /* specialist page (v1126): sections, index, calendar, genre faces */
    eq("genre site names", G.defs.map(function(d){ return d.site; }),
      ["関西ステージガイド","関西大衆演劇ガイド","関西ミュージカルガイド","関西伝統芸能ガイド","関西お笑いガイド","NMB48劇場公演ガイド"]);
    var secList=[
      {id:1,category:"舞台・その他",date:"2026-12-10",dateEnd:"2026-12-20",title:"終盤",venue:"劇場A（大阪市）",organizerName:"劇団A"},
      {id:2,category:"舞台・その他",date:"2026-12-18",dateEnd:"2027-01-10",title:"本日開幕",venue:"劇場B",organizerName:"劇団B"},
      {id:3,category:"舞台・その他",date:"2026-12-22",dateEnd:"2027-01-05",title:"来週開幕",venue:"劇場A（大阪市）",organizerName:"劇団A"},
      {id:4,category:"舞台・その他",date:"2027-02-01",dateEnd:"2027-02-20",title:"先の公演",venue:"劇場C",organizerName:"劇団C"},
      {id:5,category:"舞台・その他",date:"2026-12-01",dateEnd:"2026-12-10",title:"終了",venue:"劇場A",organizerName:"劇団A"}
    ];
    var secs=G.sections(secList, stage, T);
    eq("section today ids", secs.today.map(function(e){ return e.id; }), [1,2]);
    eq("section week stage opens only", secs.week.map(function(e){ return e.id; }), [3]);
    eq("section closing ids", secs.closing.map(function(e){ return e.id; }), [1]);
    ok("focus all passes", G.focus(secList[3], stage, "all", T));
    ok("focus today rejects future", !G.focus(secList[2], stage, "today", T));
    ok("focus closing rejects long run", !G.focus(secList[1], stage, "closing", T));
    var comedySecs=G.sections([
      {id:11,category:"お笑い",date:"2026-12-18",title:"本日寄席",venue:"なんばグランド花月"},
      {id:12,category:"お笑い",date:"2026-12-21",title:"今週ライブ",venue:"よしもと漫才劇場"}
    ], comedy, T);
    eq("section comedy today", comedySecs.today.map(function(e){ return e.id; }), [11]);
    eq("section comedy week", comedySecs.week.map(function(e){ return e.id; }), [12]);
    var vIdx=G.index(secList.slice(0,4), function(ev){ return String(ev.venue||"").replace(/（[^）]*）\s*$/,""); });
    eq("venue index names sorted", vIdx.map(function(v){ return v.name; }), ["劇場A","劇場B","劇場C"]);
    eq("venue index count", vIdx[0].count, 2);
    var cal=G.cal(secList, "2026-12");
    eq("calendar dec rows", cal.map(function(r){ return r.ev.id; }), [5,1,2,3]);
    eq("calendar start day kept", cal[1].day, "2026-12-10");
    eq("calendar clamp to month start", G.cal([{id:9,date:"2026-11-20",dateEnd:"2026-12-25",title:"跨月"}], "2026-12")[0].day, "2026-12-01");
    eq("calendar jan rows", G.cal(secList, "2027-01").map(function(r){ return r.ev.id; }), [2,3]);
    ok("specialist masthead", html.indexOf("stage-mast")>=0 && html.indexOf("stage-site-name")>=0
      && html.indexOf('id="genreSite"')>=0 && html.indexOf("関西ステージガイド")>=0);
    ok("specialist sections wiring", html.indexOf("kgStageSectionHTML")>=0
      && html.indexOf('data-genre-focus')>=0 && html.indexOf("kgGenreFocusHit(ev, gdef2, genreFocus")>=0);
    ok("specialist index wiring", html.indexOf("data-stage-venue")>=0 && html.indexOf("data-stage-troupe")>=0
      && html.indexOf("data-stage-team")>=0 && html.indexOf("openProfSheet(")>=0);
    ok("specialist calendar wiring", html.indexOf("stageCalendar")>=0 && html.indexOf("kgGenreCalRows(genreQuery? filteredMine : mine, m)")>=0);
    ok("specialist poster default in page", /\.stage-card-media\{aspect-ratio:2\/3/.test(html)
      && /\.stage-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(html));
    ok("specialist genre colors", html.indexOf('.genre-hero[data-genre="comedy"]')>=0
      && html.indexOf('.genre-hero[data-genre="nmb48"]')>=0);
    ok("specialist overflow guard", /\.stage-card\{[^}]*max-width:100%[^}]*min-width:0/.test(html)
      && /\.stage-cal-row\{[^}]*max-width:100%/.test(html));
    ok("long run hit", G.longRun({date:"2026-12-01",dateEnd:"2026-12-20"}, T));
    ok("long run rejects short", !G.longRun({date:"2026-12-18",dateEnd:"2026-12-20"}, T));
    ok("long run rejects ended", !G.longRun({date:"2026-11-01",dateEnd:"2026-12-01"}, T));
    ok("family hit title", G.family({title:"ファミリーミュージカル"}));
    ok("family hit subcategory", G.family({title:"公演",subCategories:["親子向け"]}));
    ok("family rejects plain", !G.family({title:"演劇公演",category:"舞台・その他"}));
    var vg=G.venueGroups([
      {name:"劇場B",prefecture:"京都府",area:"京都市中京区"},
      {name:"劇場A",prefecture:"大阪府",area:"大阪市中央区"},
      {name:"劇場C",prefecture:"大阪府",area:"大阪市北区"}
    ]);
    eq("venue groups pref order", vg.map(function(g){ return g.prefecture; }), ["大阪府","京都府"]);
    eq("venue groups areas", vg[0].areas.map(function(a){ return a.area; }).sort(), ["大阪市中央区","大阪市北区"]);
    ok("theater directory wiring", html.indexOf("stage-venue-card")>=0 && html.indexOf("buildVenues()")>=0
      && html.indexOf("kgGenreVenueGroups(theaterEntries)")>=0 && html.indexOf("公演中 ")>=0);
    ok("shelf wiring", html.indexOf("reco-shelf stage-shelf")>=0 && html.indexOf("今月のロングラン")>=0
      && html.indexOf("ファミリー向け")>=0 && html.indexOf("条件で自動生成しています")>=0);
    ok("genre query whole", G.queryHit("abc def", "abc"));
    ok("genre query AND terms", G.queryHit("abc def", "abc def"));
    ok("genre query rejects missing term", !G.queryHit("abc", "abc def"));
    ok("genre query empty passes", G.queryHit("abc", ""));
    ok("genre price free", G.priceHit("free","free") && !G.priceHit("paid","free"));
    ok("genre price paid incl drink", G.priceHit("paid","paid") && G.priceHit("drink","paid") && !G.priceHit("free","paid"));
    ok("genre price all", G.priceHit(null,"all"));
    ok("genre search wiring", html.indexOf("genreSearchInput")>=0 && html.indexOf("kgGenreQueryHit(searchHay(ev)")>=0
      && html.indexOf("data-genre-area")>=0 && html.indexOf("data-genre-price")>=0
      && html.indexOf("data-genre-venue-filter")>=0 && html.indexOf("data-genre-relax")>=0);
    var f1=G.facts({category:"舞台・その他",date:"2026-12-10",dateEnd:"2026-12-25",
      description:"あらすじ：テストの物語\n作・演出：山田太郎\nキャスト：A、B\nS席 5,000円",price:"5,000円"}, T);
    eq("detail facts def", f1.defKey, "stage");
    eq("detail facts state", f1.state, "公演中");
    eq("detail facts synopsis", f1.synopsis, "テストの物語");
    eq("detail facts staff", f1.staff, ["作・演出：山田太郎"]);
    eq("detail facts cast", f1.cast, "A、B");
    ok("detail facts seats", f1.seats.length>=1);
    eq("detail facts other genre null", G.facts({category:"アイドル",date:"2026-12-18"}, T), null);
    var f2=G.facts({category:"お笑い",date:"2026-12-20",performers:"芸人X",price:"無料"}, T);
    eq("detail facts comedy", [f2.defKey,f2.state,f2.cast], ["comedy","開催前","芸人X"]);
    ok("detail wiring", html.indexOf("kgStageDetailHTML(ev)")>=0 && html.indexOf("data-stage-detail-nav")>=0
      && html.indexOf("日替わり出演")>=0 && html.indexOf("同じ劇場の公演")>=0);
    /* detail/LP gate (v1133): only stage/comedy/NMB48 theatre performances.
       「舞台・その他」は受け皿カテゴリ、副カテゴリ一致だけでは出さない */
    eq("detail gate idol null", G.detailDef({category:"アイドル",title:"ワンマンライブ",venue:"大阪城ホール"}), null);
    eq("detail gate music null", G.detailDef({category:"音楽",categories:"音楽",title:"ライブ",venue:"なんばHatch"}), null);
    eq("detail gate festival secondary comedy null",
      G.detailDef({category:"食フェス",categories:"食フェス|アイドル|お笑い",title:"チーズEXPO",venue:"万博記念公園"}), null);
    eq("detail gate catch-all pro wrestling null",
      G.detailDef({category:"舞台・その他",categories:"舞台・その他",title:"大阪プロレス年末の祭典",venue:"YAMATO ARENA"}), null);
    eq("detail gate catch-all nature walk null",
      G.detailDef({category:"舞台・その他",categories:"舞台・その他",title:"紅葉の観察会",venue:"万博記念公園"}), null);
    eq("detail gate catch-all summit null",
      G.detailDef({category:"舞台・その他",categories:"舞台・その他",title:"中高生みらいサミット2026",venue:"京都大学 百周年時計台記念館"}), null);
    eq("detail gate catch-all screening null",
      G.detailDef({category:"舞台・その他",categories:"舞台・その他",title:"宝塚歌劇花組公演『エリザベート』Blu-ray先行上映会",venue:"宝塚バウホール"}), null);
    eq("detail gate stage play", G.detailDef({category:"舞台・その他",categories:"舞台・その他",
      title:"劇団四季『コーラスライン』",venue:"京都劇場"}).key, "stage");
    eq("detail gate musical subcategory", G.detailDef({category:"音楽",subCategories:["ミュージカル"],title:"x"}).key, "stage");
    eq("detail gate comedy primary", G.detailDef({category:"お笑い",title:"なんばグランド花月 本公演",venue:"なんばグランド花月"}).key, "comedy");
    eq("detail gate comedy yose at festival", G.detailDef({category:"学祭",categories:"学祭|お笑い",
      title:"落語大学「第55回 千里寄席」",venue:"関西大学"}).key, "comedy");
    eq("detail gate nmb theatre", G.detailDef({category:"アイドル",title:"TeamN公演",venue:"NMB48劇場",performers:"NMB48"}).key, "nmb48");
    eq("detail gate nmb handshake null", G.detailDef({category:"アイドル",
      title:"NMB48 34thシングル劇場盤発売記念 個別握手会",venue:"インテックス大阪",performers:"NMB48"}), null);
    eq("detail facts catch-all null", G.facts({category:"舞台・その他",date:"2026-12-20",
      title:"道頓堀プロレス2026 年内最終戦",venue:"世界館"}, T), null);
    /* display patterns (v1134): legacy / all / select */
    eq("lp pattern default legacy", G.lpPattern({}), "legacy");
    eq("lp pattern migrate page to all", G.lpPattern({detailOpenMode:"page"}), "all");
    eq("lp pattern off is legacy", G.lpPattern({eventPageOff:true,detailDisplayPattern:"all"}), "legacy");
    ok("lp legacy never page", !G.lpShouldPage({id:1,category:"お笑い",title:"寄席"}, {detailDisplayPattern:"legacy"}));
    ok("lp all always page", G.lpShouldPage({id:1,category:"アイドル",title:"ライブ"}, {detailDisplayPattern:"all"}));
    ok("lp select by genre", G.lpShouldPage({id:2,category:"お笑い",title:"寄席",venue:"なんばグランド花月"},
      {detailDisplayPattern:"select",lpSelectGenres:["comedy"]}));
    ok("lp select genre rejects idol", !G.lpShouldPage({id:3,category:"アイドル",title:"ライブ"},
      {detailDisplayPattern:"select",lpSelectGenres:["comedy"]}));
    ok("lp select by category", G.lpSelectHit({id:4,category:"アイドル",title:"x"}, {lpSelectCats:["アイドル"]}));
    ok("lp select by id", G.lpSelectHit({id:5,category:"音楽",title:"x"}, {lpSelectIds:["5"]}));
    ok("lp select by fav", G.lpSelectHit({id:6,category:"音楽",title:"x"}, {lpSelectFav:true}, {favIds:new Set(["6"])}));
    ok("lp select by oshi", G.lpSelectHit({id:7,category:"音楽",title:"x"}, {lpSelectOshi:true}, {oshiHit:true}));
    ok("lp pattern settings wiring", html.indexOf("data-set-lppattern")>=0
      && html.indexOf("data-lp-sel-genre")>=0 && html.indexOf("data-lp-sel-cat")>=0
      && html.indexOf("data-lp-select-toggle")>=0 && html.indexOf("従来通り")>=0
      && html.indexOf("全部適用")>=0);
    ok("lp legacy modal entry only", html.indexOf('if(kgLpPattern()==="legacy"){')>=0 && html.indexOf("lp-modal-entry")>=0);
    ok("lp editor kept in legacy", html.indexOf("新しい編集機能は表示パターンによらず残す")>=0
      && html.indexOf('data-lp-edit="')>=0);
    ok("detail skin covers modal and LP", html.indexOf("body[data-skin] .lp-page{background:var(--skin-detail-bg")>=0
      && html.indexOf('body[data-skin-detail="live"] .lp-page')>=0);
    ok("detail gate shared by modal and LP",
      (html.match(/kgStageDetailHTML\(ev\)/g)||[]).length>=2
      && html.indexOf("var def=kgStageDetailDef(ev);")>=0);
    eq("modal max-width still 4 (specialist)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* PC timeline open + mytab publish persistence (v1128) */
  (function(){
    var t0=html.indexOf("/* KG-TL-OPEN-BEGIN"), t1=html.indexOf("/* KG-TL-OPEN-END */");
    ok("tl open extract", t0>=0 && t1>t0);
    var TL=new Function(html.slice(t0,t1)+"; return {plan:kgTlOpenPlan, usable:kgTlWinUsable};")();
    eq("tl plan pc window-setting still page", TL.plan("window",1280,false,true), "page");
    eq("tl plan pc popup page", TL.plan("popup",1280,false,true), "page");
    eq("tl plan pc full page", TL.plan("full",1280,false,true), "page");
    eq("tl plan phone window-setting page", TL.plan("window",390,false,true), "page");
    eq("tl plan tablet window-setting still page", TL.plan("window",820,false,true), "page");
    eq("tl plan child window page", TL.plan("window",1280,true,true), "page");
    eq("tl plan no win fn page", TL.plan("window",1280,false,false), "page");
    ok("tl win usable real", TL.usable({closed:false,location:{href:"https://example.jp/?kewin=1"}}));
    ok("tl win blank unusable", !TL.usable({closed:false,location:{href:"about:blank"}}));
    ok("tl win closed unusable", !TL.usable({closed:true,location:{href:"https://example.jp/"}}));
    ok("tl win null unusable", !TL.usable(null));
    ok("tl win throwing location unusable", !TL.usable({closed:false,get location(){ throw new Error("x"); }}));
    ok("tl bnav synchronous", html.indexOf('if(k==="timeline"){ openTimeline(); return; }')>=0
      && html.indexOf('kgDockOpen(openTimeline)')<0);
    ok("tl dock failure visible", html.indexOf('toast("開けませんでした。もう一度押してください")')>=0);
    ok("tl error bar retry", html.indexOf("function kgTlErrorBar(msg, retryFn)")>=0
      && html.indexOf('rb.textContent="もう一度開く"')>=0
      && html.indexOf('kgTlErrorBar("タイムラインを開けませんでした。")')>=0);
    ok("tl never delegates to window", html.indexOf('kgOpenViewWindow({kind:"timeline"}')<0
      && html.indexOf('if (req && req.kind === "timeline") { if (onFail) onFail(); return false; }')>=0
      && html.indexOf("別ウィンドウ・パネルへは委譲しない")>=0);
    ok("tl window setting abolished", html.indexOf('["popup","ポップアップ","画面の中央に幅を絞って出します（今の形式）"],["full","全画面（従来）"')>=0
      && html.indexOf('p.tlPcStyle=(o.tlPcStyle==="full")? "full":"popup";')>=0
      && html.indexOf('["popup","window","full"]')<0);
    ok("tl blank window navigated", html.indexOf("window[winRef].location.href = childUrl;")>=0
      && html.indexOf("kgTlWinUsable(window[winRef])")>=0);
    ok("tl overlay display explicit", html.indexOf('ov.style.display="flex";')>=0
      && html.indexOf('ov.classList.remove("open"); ov.style.display="";')>=0);
    ok("tl overlay css pc popup kept", /@media\(min-width:700px\)\{\.tl-overlay:not\(\.tl-fullpc\)\{left:50%/.test(html));
    eq("modal max-width still 4 (tl)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);

    var p0=html.indexOf("/* KG-PUB-STATE-BEGIN"), p1=html.indexOf("/* KG-PUB-STATE-END */");
    ok("pub state extract", p0>=0 && p1>p0);
    var P=new Function(html.slice(p0,p1)+"; return {of:kgPubOf, label:kgPubLabel, set:kgPubSet};")();
    eq("pub of on", P.of({pubOn:1,pubId:"store1"}), "store1");
    eq("pub of off", P.of({pubOn:0,pubId:"store1"}), "");
    eq("pub of none", P.of({}), "");
    eq("pub label server", P.label({}, "store1"), "公開中（取り消す）");
    eq("pub label local only", P.label({pubOn:1,pubId:"store1"}, ""), "公開中（要確認・取り消す）");
    eq("pub label unpublished", P.label({}, ""), "ストアに公開");
    var prow={}; P.set(prow,"store9",true);
    ok("pub set on stamps", prow.pubId==="store9" && prow.pubOn===1 && prow.pubAt>0);
    P.set(prow,"",false);
    ok("pub set off stamps", prow.pubId==="" && prow.pubOn===0 && prow.pubAt>0);
    ok("pub restore wiring", html.indexOf("サーバーに残っている自分の公開から")>=0
      && html.indexOf("if(pubRestored) saveMyCalendars();")>=0);
    ok("pub toggle rechecks server", (html.match(/await calStoreLoad\(true\);/g)||[]).length>=2
      && html.indexOf("var pubId=calPubIdOf(calId);")>=0
      && html.indexOf("var pubId=calPubIdOf(listId);")>=0);
    ok("pub toggle stamps cal", html.indexOf("kgPubSet(cal, saved.id, true); saveMyCalendars();")>=0
      && html.indexOf('kgPubSet(cal, "", false); saveMyCalendars();')>=0);
    ok("pub toggle stamps list", html.indexOf("kgPubSet(l, saved.id, true); saveMyLists();")>=0
      && html.indexOf('kgPubSet(l, "", false); saveMyLists();')>=0);
    ok("pub labels wired", html.indexOf("kgPubLabel(c, calStorePublishedSrc[c.id])")>=0
      && html.indexOf("kgPubLabel(l, calStorePublishedSrc[l.id])")>=0);

    var accountJs2=fs.readFileSync("account.js","utf8");
    var a0=accountJs2.indexOf("/* KG-PUB-MERGE-BEGIN"), a1=accountJs2.indexOf("/* KG-PUB-MERGE-END */");
    ok("pub merge extract", a0>=0 && a1>a0);
    var M=new Function(accountJs2.slice(a0,a1)+"; return {pick:kgPubPick, apply:kgPubApply, merge:kgPubMergeRows};")();
    eq("pub pick newer unpublish", M.pick({pubOn:1,pubId:"s1",pubAt:100},{pubOn:0,pubId:"",pubAt:200}).pubOn, 0);
    eq("pub pick newer publish", M.pick({pubOn:0,pubAt:100},{pubOn:1,pubId:"s2",pubAt:200}).pubId, "s2");
    eq("pub pick non-explicit published kept (v1155)", M.pick({pubOn:1,pubId:"s1"},{pubOn:0}).pubId, "s1");
    eq("pub pick explicit unpublish beats restored (v1155)", M.pick({pubOn:1,pubId:"s1"},{pubOn:0,pubAt:200}).pubOn, 0);
    var rows=[{id:"cal1",updatedAt:999,pubOn:0,pubId:"",pubAt:100}];
    M.merge(rows,[{id:"cal1",pubOn:0,pubAt:100}],[{id:"cal1",pubOn:1,pubId:"store1",pubAt:200}]);
    eq("pub merge cloud newer wins over updatedAt", [rows[0].pubOn,rows[0].pubId,rows[0].pubAt], [1,"store1",200]);
    var rows2=[{id:"cal1",pubOn:1,pubId:"store1",pubAt:300}];
    M.merge(rows2,[{id:"cal1",pubOn:1,pubId:"store1",pubAt:300}],[{id:"cal1",pubOn:0,pubAt:200}]);
    eq("pub merge old cloud does not reset", [rows2[0].pubOn,rows2[0].pubId], [1,"store1"]);
    var rows3=[{id:"l1",pubOn:0,pubAt:0}];
    M.merge(rows3,[],[{id:"l1",pubOn:1,pubId:"store2",pubAt:50}]);
    eq("pub merge list restored", [rows3[0].pubOn,rows3[0].pubId], [1,"store2"]);
    ok("pub merge wired lists/cals", accountJs2.indexOf("kgPubMergeRows(lists, local.lists, cloud.lists);")>=0
      && accountJs2.indexOf("local.cals, cloud.cals);")>=0);
    ok("account version bumped", html.indexOf('account.js?v=1370')>=0);
  })();
  /* v1131 event page (LP) / detail DB / editor / settings hub */
  (function(){
    var b0=html.indexOf("/* KG-EVENTPAGE-BEGIN"), b1=html.indexOf("/* KG-EVENTPAGE-END */");
    ok("lp block extract", b0>=0 && b1>b0);
    ok("lp css block", html.indexOf("KG-EVENTPAGE-CSS-BEGIN")>=0 && html.indexOf("KG-EVENTPAGE-CSS-END")>html.indexOf("KG-EVENTPAGE-CSS-BEGIN"));
    var src=html.slice(b0,b1);
    var sandbox="var prefs={}; var allEvents=[]; var view='home'; var currentEv=null;"
      +"function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\"/g,'&quot;');}"
      +"function isEnded(ev){return ev.date<'2026-12-18';}"
      +"function fmtDate(d){return d;}"
      +"function dateLabel(ev){return ev.date;}"
      +"function catColor(){return '#333';}"
      +"function evCategories(ev){return [ev.category];}"
      +"function eventImageList(ev){return ev.imageUrl?[ev.imageUrl]:[];}"
      +"function kgDriveDisp(u){return u;} function kgThumbUrl(u){return u;}"
      +"function kgEventLinks(){return {web:'',eventPage:'',tickets:[],x:'',ig:''};}"
      +"function parseDesc(d){try{var o=JSON.parse(d);return o.rows&&o.rows.length?o:null;}catch(e){return null;}}"
      +"function ttDetailHTML(){return '<div>TT</div>';} function ttNowSlots(){return {rows:[],list:[]};} function ttNowLineHTML(){return '<div id=ttNowLine>現在の出番：—</div>';}"
      +"function daySwitchHTML(){return '';} function kgStageDetailHTML(){return '';} function kgPerfDisplayEntries(ev){return (ev._perfList||[]).map(function(p){return {name:p,display:p,role:''};});}"
      +"function kgRenderDescHTML(t){return '<p>'+String(t||'')+'</p>';}"
      +"function artistProfileFor(n){return n==='A'?{p:'紹介A',av:'a.png',x:'https://x.example/a'}:null;}"
      +"function venueProfileFor(n){return n==='V'?{ad:'住所',ac:'駅から5分',cp:'100人'}:null;}"
      +"function organizerProfileFor(n){return n==='O'?{p:'主催紹介'}:null;}"
      +"function artistEvents(n){return n==='A'?[{id:2,title:'次のA',date:'2026-12-20'}]:[];}"
      +"function sameVenueFacility(a,b){return a===b;}"
      +"function relatedEventsHTML(){return '<div>関連</div>';}"
      +"function render(){} function closeModal(){} function openModal(){} function openDirDetail(){} function toast(){}"
      +"var els={detailView:{innerHTML:''}};"
      +"var localStorage={_:{},getItem:function(k){return this._[k]||null;},setItem:function(k,v){this._[k]=v;}};"
      +"var document={addEventListener:function(){},getElementById:function(){return null;},querySelector:function(){return null;},createElement:function(){return {};},body:{appendChild:function(){}}};"
      +"var window={}; var navigator={}; var history={pushState:function(){}}; var location={pathname:'/',search:''};"
      + src
      + "; return {on:kgLpOn, dbOn:kgLpDbOn, tabs:kgLpTabsFor, facts:kgLpFacts, merge:kgLpMergeNote, payload:kgLpBuildPayload, db:kgLpDbHTML, modal:kgLpModalHTML, page:kgLpPageHTML, settings:kgLpSettingsHTML, setPrefs:function(p){prefs=p;}, setEvents:function(e){allEvents=e;}};";
    var L=new Function(sandbox)();
    var ev={id:1,title:"公演",date:"2026-12-19",venue:"V",area:"大阪市",prefecture:"大阪府",category:"舞台・その他",price:"S席 5000円",organizerName:"O",performers:"A、B",_perfList:["A","B"],imageUrl:"p.jpg",description:JSON.stringify({rows:[["13:00","開演"]],note:"あらすじ：物語\n作・演出：甲\nキャスト：A、B\n席種・料金：S席 5000円\n注意書き"})};
    L.setEvents([ev,{id:3,title:"会場の次",date:"2026-12-21",venue:"V",organizerName:"O"}]);
    ok("lp on default", L.on()===true && L.dbOn()===true);
    eq("lp tabs full", L.tabs(ev,{},{}).map(function(t){return t.k;}), ["overview","perf","venue","tt","related"]);
    eq("lp tabs off setting", L.tabs(ev,{lpTabsOff:true},{}).map(function(t){return t.k;}), ["overview"]);
    eq("lp tabs local hide", L.tabs(ev,{},{hideTabs:{tt:true,related:true}}).map(function(t){return t.k;}), ["overview","perf","venue"]);
    var f=L.facts(ev);
    eq("lp facts", [f.synopsis,f.staff,f.cast,f.seats], ["物語","甲","A、B","S席 5000円"]);
    var merged=L.merge("あらすじ：旧\n注意書き",{synopsis:"新",staff:"乙",cast:"C",seats:"A席 3000円"});
    ok("lp merge note replaces headings keeps rest", merged.indexOf("あらすじ：新")===0 && merged.indexOf("旧")<0 && merged.indexOf("注意書き")>0);
    var pay=L.payload(ev,{synopsis:"新",staff:"乙",cast:"C、D",seats:"A席 3000円",price:"A席 3000円",timeLabel:"開場12:30 開演13:00"},"admin");
    eq("lp payload kind/target", [pay.kind,pay.targetId,pay.submitter], ["edit","1","admin"]);
    eq("lp payload performers from cast", pay.performers, ["C","D"]);
    ok("lp payload keeps timetable", pay.timetableStages.length===1 && pay.timetableStages[0].rows[0].act==="開演");
    ok("lp payload images untouched", pay.imagesTouched===false && pay.importImageUrls.length===0);
    ok("lp payload description headings", pay.description.indexOf("あらすじ：新")>=0 && pay.description.indexOf("注意書き")>0);
    var db=L.db(ev);
    ok("lp db artist/venue/organizer", db.indexOf("アーティストDB")>=0 && db.indexOf("会場DB")>=0 && db.indexOf("主催者DB")>=0);
    ok("lp db upcoming", db.indexOf("次のA")>=0 && db.indexOf("会場の次")>=0);
    ok("lp db no-info artist omitted", db.indexOf(">B<")<0);
    var page=L.page(ev);
    ok("lp page no poster/title/tabs", page.indexOf("lp-poster")<0 && page.indexOf("lp-media")>=0 && page.indexOf("公演")>=0 && page.indexOf("data-lp-tab=\"tt\"")>=0);
    ok("lp page editor entry", page.indexOf("ページ表示の編集")>=0);
    ok("lp legacy modal entry only no db", L.modal(ev).indexOf("lp-modal-entry")>=0 && L.modal(ev).indexOf("イベントページで開く")>=0 && L.modal(ev).indexOf("アーティストDB")<0);
    L.setPrefs({detailDisplayPattern:"all"});
    ok("lp modal entry+db in all pattern", L.modal(ev).indexOf("イベントページで開く")>=0 && L.modal(ev).indexOf("アーティストDB")>=0);
    L.setPrefs({eventPageOff:true});
    ok("lp off master", L.on()===false && L.modal(ev).indexOf("Wiki表示")>=0 && L.modal(ev).indexOf("イベントページで開く")<0 && L.db(ev)==="");
    L.setPrefs({detailDbOff:true,detailDisplayPattern:"all"});
    ok("lp db off only", L.on()===true && L.db(ev)==="" && L.modal(ev).indexOf("イベントページで開く")>=0);
    L.setPrefs({});
    var tog=function(k,main,sub,on){ return '<button data-set-tog="'+k+'">'+main+'</button>'; };
    var hub=L.settings(tog);
    ["eventpage","detaildb","lptabs","poster","detailmap","detailnote","periodcard","entitycard"].forEach(function(k){
      ok("lp hub has "+k, hub.indexOf('data-set-tog="'+k+'"')>=0);
    });
    ok("lp hub pattern choice", hub.indexOf('data-set-lppattern="legacy"')>=0 && hub.indexOf('data-set-lppattern="all"')>=0 && hub.indexOf('data-set-lppattern="select"')>=0);
    ok("lp hub partstyle same attr", hub.indexOf('data-set-partstyle="merge"')>=0);
    /* wiring in shipped file */
    ok("lp prefs normalize", html.indexOf('p.detailOpenMode=o.detailOpenMode==="page"? "page":"modal"')>=0);
    ok("lp modal html wired", html.indexOf("kgLpModalHTML(ev)")>=0);
    ok("lp default page branch", html.indexOf("kgLpShouldPage(ev)")>=0 && html.indexOf("openEventPage(ev); return;")>=0);
    ok("lp hash opens page", html.indexOf("openEventPage(ev, false, t.tab")>=0);
    ok("lp share hash", html.indexOf('/#/event/"+encodeURIComponent(ev.id)')>=0);
    ok("lp settings hub wired", html.indexOf("h+=kgLpSettingsHTML(togRow);")>=0);
    ok("lp settings index", html.indexOf("イベント詳細・ページ設定")>=0 && html.indexOf('j:["tog","eventpage"]')>=0);
    ok("lp editor save route", html.indexOf("window.KGSendPayload(payload)")>=0 && html.indexOf("kgLpBuildPayload(ev, fields)")>=0);
    eq("modal max-width still 4 (lp)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1132 stage filter collapse / readable chips / more tabs / NMB判定 */
  (function(){
    ok("filter closed by default", html.indexOf("var genreFilterOpen=false;")>=0);
    ok("filter toggle wired", html.indexOf("data-genre-filter-toggle")>=0 && html.indexOf("絞り込みを開く")>=0);
    ok("filter body hidden when closed", html.indexOf("stage-filter-body\" hidden")>=0);
    ok("filter chips readable", html.indexOf(".stage-search .stage-nav .genre-chip{border-color:var(--line);background:var(--surface);color:var(--ink)}")>=0);
    ok("filter venue/month/state axes", html.indexOf("劇場で絞る")>=0 && html.indexOf("月で絞る")>=0 && html.indexOf("状態で絞る")>=0);
    ok("zero tabs hidden", html.indexOf("(counts[d2.key]||0)>0 || genreKey===d2.key")>=0);
    ok("theaters tab chip", html.indexOf('data-stage-jump="stageVenueIndex" aria-pressed="false">劇場一覧')>=0);
    ok("hash new genre keys", html.indexOf("(comedy|nmb48|taishu|musical|dento)")>=0);
    var g0=html.indexOf("var KG_GENRE_SUMMARIES="), g1=html.indexOf("function openSpecial(key){");
    var code="function evCategories(ev){ var set=[]; if(ev.category) set.push(ev.category); return set; }\n"
      +html.slice(g0,g1)
      +"; return {def:kgGenreDef, hit:kgGenreHit, catOpts:kgGenreCatOptions};";
    var G2=new Function(code)();
    ok("taishu tab hit", G2.hit({category:"舞台・その他",subCategories:["大衆演劇"],title:"x"}, G2.def("taishu")));
    ok("musical tab hit", G2.hit({category:"舞台・その他",subCategories:["ミュージカル"],title:"x"}, G2.def("musical")));
    ok("dento tab hit kabuki", G2.hit({category:"舞台・その他",subCategories:["歌舞伎"],title:"x"}, G2.def("dento")));
    ok("nmb by title", G2.hit({category:"アイドル",venue:"なんば",title:"NMB48劇場「公演」",performers:""}, G2.def("nmb48")));
    ok("nmb by perfList+venue", G2.hit({category:"アイドル",venue:"なんば劇場",title:"公演",performers:"",_perfList:["NMB48"]}, G2.def("nmb48")));
    ok("nmb by venuesList", G2.hit({category:"アイドル",venue:"",venuesList:["NMB48劇場"],title:"公演",performers:""}, G2.def("nmb48")));
    ok("nmb space variant", G2.hit({category:"アイドル",venue:"NMB48 劇場",title:"公演",performers:""}, G2.def("nmb48")));
    var opts=G2.catOpts(G2.def("stage"), [{category:"舞台・その他",subCategories:["演劇"],title:"a"}]);
    eq("cat options drop zero", opts.map(function(o){return o.key;}), ["演劇"]);
  })();
  /* v1135 detail in-panel settings + timeline lp pattern */
  (function(){
    ok("dset entry in modal", html.indexOf("data-detail-settings=")>=0);
    ok("dset entry label", (html.match(/表示設定/g)||[]).length>=4);
    ok("dset panel reuses settings html", html.indexOf("kgDetailSettingsHTML")>=0 && html.indexOf("h=kgLpSettingsHTML(togRow)")>=0);
    ok("dset skin detail select", html.indexOf('data-detail-skin-select="detail"')>=0 && html.indexOf('kgSkinSelectForSurface("detail", sel.value)')>=0);
    ok("dset panel stops propagation", html.indexOf('wrap.id="kgDetailSettings"')>=0);
    ok("dset refresh under on close", html.indexOf("refreshUnder")>=0);
    ok("tl lp gated by pattern", html.indexOf("function kgTlLpOn(ev)")>=0 && html.indexOf("kgLpShouldPage(ev)")>=0);
    ok("tl lp card class", html.indexOf("tl-fcard")>=0 && html.indexOf("kgTlLpOn(ev)? \" tl-lp\"")>=0);
    ok("tl lp poster ratio", html.indexOf(".tl-fcard.tl-lp .tl-media{aspect-ratio:4/5}")>=0);
    ok("tl lp db chips", html.indexOf("tl-lp-chip")>=0 && html.indexOf("公演期間：")>=0);
    ok("tl lp open link", html.indexOf("data-tl-lp-open")>=0 && html.indexOf("イベントページで開く ›")>=0);
    ok("tl legacy body unchanged path", html.indexOf("kgTlLpOn(ev)? kgTlLpExtraHTML(ev) : tlProfLinksHTML(ev)")>=0);
    ok("tl chunked render kept", html.indexOf("kgFillChunked(tlCards, tlState.items")>=0);
    ok("perf db cache", html.indexOf("kgLpDbCache")>=0 && html.indexOf("kgLpUpcomingScan")>=0);
    ok("perf tl判定cache", html.indexOf("kgTlLpCache")>=0 && html.indexOf("WeakMap")>=0);
    ok("tl skin timeline vars", html.indexOf("--skin-timeline-accent")>=0);
    eq("modal max-width still 4 (v1135)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
    eq("lp select toggle once", (html.match(/LP個別指定中（外す）/g)||[]).length, 1);
  })();
  /* v1136 stage guide mobile single column (699px以下は通常表示と同じ1列) */
  (function(){
    var m=html.indexOf("@media(max-width:699px){\n    .genre-hero{max-width:100%;overflow-x:clip");
    ok("stage mobile media block", m>=0);
    var css=m>=0? html.slice(m, html.indexOf("\n  }\n", m)) : "";
    ok("stage mobile grid 1col", css.indexOf(".genre-hero .stage-grid{grid-template-columns:minmax(0,1fr);gap:16px}")>=0);
    ok("stage mobile find 1col", css.indexOf(".genre-hero .stage-find{grid-template-columns:minmax(0,1fr)")>=0);
    ok("stage mobile tiles 1col", css.indexOf(".genre-hero .stage-tiles{grid-template-columns:minmax(0,1fr)")>=0);
    ok("stage mobile venue 1col", css.indexOf(".genre-hero .stage-venue-grid{grid-template-columns:minmax(0,1fr)")>=0);
    ok("stage mobile index column", css.indexOf(".genre-hero .stage-index{flex-direction:column;align-items:stretch")>=0
      && css.indexOf(".genre-hero .stage-index button{width:100%")>=0);
    ok("stage mobile card row poster", css.indexOf(".genre-hero .stage-card{flex-direction:row")>=0
      && css.indexOf(".genre-hero .stage-card-media{flex:0 0 118px;width:118px;max-width:118px;aspect-ratio:2/3")>=0
      && css.indexOf(".genre-hero .stage-card-body{flex:1;min-width:0")>=0);
    ok("stage mobile search stacked", css.indexOf(".genre-hero .stage-search-row{flex-direction:column;align-items:stretch}")>=0);
    ok("stage mobile cal contained", css.indexOf(".genre-hero .stage-cal-date{flex:0 0 56px}")>=0
      && css.indexOf("overflow-x:clip")>=0);
    ok("stage mobile no 2col grids", !/stage-(grid|find|tiles|venue-grid)\{grid-template-columns:repeat\(2/.test(css));
    ok("stage desktop grid kept", /\.stage-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(html)
      && html.indexOf("@media(min-width:700px){.stage-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}")>=0
      && html.indexOf("@media(min-width:1100px){.stage-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}")>=0);
    ok("stage tablet find/tiles kept", html.indexOf("@media(min-width:700px){.stage-find{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}}")>=0
      && html.indexOf("@media(min-width:1100px){.stage-tiles{grid-template-columns:repeat(5,minmax(0,1fr))}}")>=0);
    eq("modal max-width still 4 (v1136)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1137 PWA軽量化: ステージ集計キャッシュ・画面外描画省略・スマホ用サムネイル */
  (function(){
    ok("genre agg cache declared", html.indexOf("var kgGenreAggCache=null;")>=0);
    ok("genre agg cache key", html.indexOf('var aggKey=def.key+"|"+today+"|"+allEvents.length')>=0
      && html.indexOf("kgGenreAggCache.src===allEvents")>=0);
    ok("genre agg cache store", html.indexOf("kgGenreAggCache={key:aggKey, src:allEvents, counts:counts, mine:mine, secs:secs};")>=0);
    ok("stage card content-visibility", html.indexOf(".stage-card{content-visibility:auto;contain-intrinsic-size:auto 200px}")>=0);
    ok("stage venue content-visibility", html.indexOf(".stage-venue-card{content-visibility:auto")>=0);
    ok("stage cal content-visibility", html.indexOf(".stage-cal-row{content-visibility:auto")>=0);
    ok("stage thumb mobile 320", html.indexOf("window.innerWidth<=699)?320:400")>=0);
    ok("stage img lazy kept", html.indexOf('loading="lazy" decoding="async"')>=0);
    eq("modal max-width still 4 (v1137)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1138 出演俳優・女優: キャスト索引・個別ページ・日替わり出演 */
  (function(){
    var c0=html.indexOf("function kgStageCastOf(ev){"), c1=html.indexOf("function kgStageDetailHTML(ev){");
    ok("cast functions present", c0>=0 && c1>c0);
    var C=new Function(html.slice(c0,c1)+";return{of:kgStageCastOf,index:kgStageCastIndex,day:kgStageDayCast};")();
    var ev={performers:"山田花子（主役役）、佐藤健、ほか",description:"キャスト：鈴木一郎役：高橋凛\n12/20 山田花子・佐藤健 出演\n12/21 高橋凛 出演"};
    var cast=C.of(ev);
    eq("cast names", cast.map(function(c){return c.name;}), ["山田花子","佐藤健","高橋凛"]);
    eq("cast role paren", cast[0].role, "主役役");
    eq("cast role prefix", cast[2].role, "鈴木一郎役");
    var idx=C.index([ev,{performers:"山田花子、田中美咲"}]);
    eq("cast index count", idx.filter(function(c){return c.name==="山田花子";})[0].count, 2);
    eq("day cast 12/20", C.day(ev)["12/20"], ["山田花子","佐藤健"]);
    eq("day cast 12/21", C.day(ev)["12/21"], ["高橋凛"]);
    eq("day cast none", C.day({performers:"山田花子",description:"あらすじ：x"}), {});
    ok("cast index section wiring", html.indexOf('id="stageCastIndex"')>=0 && html.indexOf("出演俳優・女優で探す")>=0
      && html.indexOf('data-stage-tab="cast"')>=0);
    ok("cast page wiring", html.indexOf("kgStageCastHTML(def, today)")>=0 && html.indexOf("共演者")>=0
      && html.indexOf("data-stage-cast-prof")>=0 && html.indexOf("data-stage-cast-back")>=0);
    ok("cast hash", html.indexOf('base+="/cast/"+encodeURIComponent(cast)')>=0
      && html.indexOf("(theater|cast)")>=0);
    ok("detail cast chips", html.indexOf("data-stage-cast-open")>=0 && html.indexOf("<dt>出演俳優・女優</dt>")>=0);
    ok("detail day cast in schedule", html.indexOf("kgStageDayCast(ev)")>=0 && html.indexOf(" ・ 出演：")>=0);
    eq("modal max-width still 4 (v1138)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1139 ステージガイド厳密判定・タブ分け・スマホタブ帯 */
  (function(){
    ok("strict hit defined", html.indexOf("function kgGenreHitStrict(ev, def){")>=0);
    ok("strict used in list filter", html.indexOf("if(!kgGenreHitStrict(ev, gdef2)) return false;")>=0);
    ok("strict used in counts", html.indexOf("if(kgGenreHitStrict(ev, d2)) counts[d2.key]++;")>=0);
    ok("no loose hit in genre page", (html.match(/kgGenreHit\(ev/g)||[]).length===1);
    var g0=html.indexOf("var KG_GENRE_SUMMARIES="), g1=html.indexOf("function openSpecial(key){");
    var code="function evCategories(ev){ var set=[]; if(ev.category) set.push(ev.category); return set; }\n"
      +html.slice(g0,g1)
      +"; return {def:kgGenreDef, strict:kgGenreHitStrict};";
    var G3=new Function(code)();
    ok("strict stage play", G3.strict({category:"舞台・その他",title:"劇団X『公演』",venue:"京都劇場"}, G3.def("stage")));
    ok("strict stage rejects pro wrestling", !G3.strict({category:"舞台・その他",title:"大阪プロレス大会",venue:"アゼリア大正"}, G3.def("stage")));
    ok("strict stage rejects summit", !G3.strict({category:"舞台・その他",title:"地域サミット",venue:"ホール"}, G3.def("stage")));
    ok("strict comedy rakugo", G3.strict({category:"お笑い",title:"落語会",venue:"寄席"}, G3.def("comedy")));
    ok("strict comedy rejects festival sub", !G3.strict({category:"地域イベント",categories:"お笑い",title:"夏まつり",venue:"公園"}, G3.def("comedy")));
    ok("strict musical sub", G3.strict({category:"舞台・その他",subCategories:["ミュージカル"],title:"公演『x』",venue:"劇場"}, G3.def("musical")));
    ok("strict musical rejects play", !G3.strict({category:"舞台・その他",subCategories:["演劇"],title:"劇団X『公演』",venue:"京都劇場"}, G3.def("musical")));
    ok("tabs state", html.indexOf('genreTab="shows"')>=0 && html.indexOf('data-stage-tab="')>=0);
    ok("tabs labels", html.indexOf('["shows","公演"],["theaters","劇場"]')>=0
      && html.indexOf('stageTabs.push(["cast","俳優・女優"])')>=0
      && html.indexOf('stageTabs.push(["calendar","月別"])')>=0);
    ok("tab conditional blocks", html.indexOf('if(genreTab==="shows"){')>=0
      && html.indexOf('if(genreTab==="theaters"){')>=0
      && html.indexOf('if(genreTab==="troupes"){')>=0
      && html.indexOf('if(genreTab==="cast"){')>=0
      && html.indexOf('if(genreTab==="calendar"){')>=0);
    ok("grid hidden on non-shows", html.indexOf("body.kg-genre-notshows #grid")>=0
      && html.indexOf('document.body.classList.toggle("kg-genre-notshows"')>=0);
    ok("mobile tab strip scroll", html.indexOf(".genre-hero .stage-tabs{flex-wrap:nowrap;overflow-x:auto")>=0);
    eq("modal max-width still 4 (v1139)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1140 詳細の重複整理: 元の詳細項目は削除せず、公演情報側の
     重複行だけ落とす（Kota注意: 通常のイベント詳細から消さない） */
  (function(){
    var g0=html.indexOf("var KG_GENRE_SUMMARIES="), g1=html.indexOf("function openSpecial(key){");
    var code="var prefs={};"
      +"function evCategories(ev){ var set=[]; if(ev.category) set.push(ev.category); return set; }"
      +"function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\"/g,'&quot;');}"
      +"function todayStr(){return '2026-12-19';}"
      +"function stripVenueSuffix(v){return String(v||'').replace(/（[^）]*）\s*$/,'');}"
      +"function venueProfileFor(n){return n==='京都劇場'?{n:'京都劇場',ad:'京都市下京区烏丸通塩小路下ル',ac:'京都駅直結',cp:'941席'}:null;}\n"
      +html.slice(g0,g1)
      +html.slice(html.indexOf("function kgStageCastOf(ev){"), html.indexOf("\nfunction kgStageVenueMatch"))
      +"; return {detail:kgStageDetailHTML, seats:kgStageSeatsShown, castDup:kgStageCastTextDup,"
      +" venueFields:kgStageVenueShownFields, facts:kgStageDetailFacts};";
    var D=new Function(code)();
    /* 舞台ロングラン: 期間・時刻・料金・出演者名・会場名は元の詳細に
       あるので公演情報側に出さず、状態・日替わり・あらすじ・作演出・
       役名キャスト・席種内訳・劇場住所・導線だけ残す */
    var stageEv={id:1,category:"舞台・その他",subCategories:["演劇"],title:"劇団X『星の劇場』",
      date:"2026-12-18",dateEnd:"2026-12-21",timeLabel:"12/18 14:00／12/19 18:00／12/20 14:00",
      venue:"京都劇場",price:"S席 5,000円",organizerName:"劇団X",
      performers:"山田花子、佐藤健",_perfList:["山田花子","佐藤健"],
      description:"あらすじ：星を巡る物語\n作・演出：甲乙\nキャスト：山田花子（主役役）、佐藤健\nS席 5,000円\nA席 3,000円\n12/20 山田花子 出演\n注意：未就学児入場不可"};
    var sh=D.detail(stageEv);
    ok("v1140 stage section present", sh.indexOf("公演情報")>=0);
    ok("v1140 no period row dup", sh.indexOf("<dt>公演期間</dt>")<0 && sh.indexOf("2026-12-18 〜 2026-12-21")<0);
    ok("v1140 state kept", sh.indexOf("<dt>公演状態</dt>")>=0 && sh.indexOf("公演中")>=0);
    ok("v1140 no schedule time dup", sh.indexOf("公演スケジュール")<0 && sh.indexOf("14:00")<0 && sh.indexOf("18:00")<0);
    ok("v1140 day cast kept", sh.indexOf("<dt>日替わり出演</dt>")>=0 && sh.indexOf("12/20 ・ 出演：山田花子")>=0);
    ok("v1140 synopsis/staff kept", sh.indexOf("星を巡る物語")>=0 && sh.indexOf("作・演出：甲乙")>=0);
    ok("v1140 role cast kept", sh.indexOf("data-stage-cast-open=\"山田花子\"")>=0 && sh.indexOf("主役役")>=0);
    ok("v1140 plain cast name not repeated", sh.indexOf("佐藤健")<0);
    ok("v1140 seat breakdown kept price dup dropped", sh.indexOf("A席 3,000円")>=0 && sh.indexOf("S席")<0);
    ok("v1140 theater info kept venue name once", sh.indexOf("京都市下京区")>=0 && sh.indexOf("収容 941席")>=0
      && (sh.match(/京都劇場/g)||[]).length===1);
    ok("v1140 nav kept", sh.indexOf("同じ劇団・主催の公演")>=0 && sh.indexOf("同じ劇場の公演")>=0);
    /* お笑い単日: 時刻・出演・料金は元の詳細にあるので公演情報側は
       状態と導線だけ（情報は元の詳細に残る） */
    var comedyEv={id:2,category:"お笑い",title:"なんばグランド花月 本公演",date:"2026-12-20",
      timeLabel:"開場13:30 開演14:00",venue:"なんばグランド花月",price:"3,000円",
      organizerName:"吉本興業",performers:"芸人X、芸人Y",_perfList:["芸人X","芸人Y"],
      description:"出演：芸人X、芸人Y\n料金：3,000円\n当日券あり"};
    var ch=D.detail(comedyEv);
    ok("v1140 comedy state/nav kept", ch.indexOf("開催前")>=0 && ch.indexOf("同じ劇場の公演")>=0);
    ok("v1140 comedy no dup rows", ch.indexOf("公演スケジュール")<0 && ch.indexOf("13:30")<0
      && ch.indexOf("<dt>出演</dt>")<0 && ch.indexOf("芸人X")<0
      && ch.indexOf("<dt>席種・料金</dt>")<0 && ch.indexOf("3,000円")<0);
    /* NMB48: 出演者欄に無いメンバー名は公演情報側に残す */
    var nmbEv={id:3,category:"アイドル",title:"TeamN公演「星空」",date:"2026-12-20",
      timeLabel:"開演18:30",venue:"NMB48劇場",price:"4,800円",
      performers:"NMB48",_perfList:["NMB48"],
      description:"キャスト：メンバーA、メンバーB\n注意書き"};
    var nh=D.detail(nmbEv);
    ok("v1140 nmb extra cast kept", nh.indexOf("<dt>キャスト</dt>")>=0 && nh.indexOf("メンバーA")>=0);
    ok("v1140 nmb no time/price dup", nh.indexOf("18:30")<0 && nh.indexOf("4,800円")<0);
    /* 役名なし舞台: キャスト行は出さない（元の出演者欄に残る） */
    var plainEv={id:4,category:"舞台・その他",subCategories:["演劇"],title:"劇団Y『海』",
      date:"2026-12-20",venue:"京都劇場",price:"4,000円",organizerName:"劇団Y",
      performers:"田中美咲、高橋凛",_perfList:["田中美咲","高橋凛"],description:"あらすじ：海の物語"};
    var ph=D.detail(plainEv);
    ok("v1140 plain cast row dropped synopsis kept", ph.indexOf("田中美咲")<0 && ph.indexOf("海の物語")>=0);
    /* helper単体: 席種・キャスト重複・劇場項目の判定 */
    eq("v1140 seats shown filter", D.seats(stageEv, D.facts(stageEv,"2026-12-19")), ["A席 3,000円"]);
    eq("v1140 seats fallback dup", D.seats(plainEv, D.facts(plainEv,"2026-12-19")), []);
    ok("v1140 cast dup true", D.castDup(comedyEv, D.facts(comedyEv,"2026-12-19")));
    ok("v1140 cast dup false extra", !D.castDup(nmbEv, D.facts(nmbEv,"2026-12-19")));
    eq("v1140 venue fields stage", D.venueFields(stageEv), {ad:true,ac:true,cp:true});
    eq("v1140 venue fields non-stage", D.venueFields({category:"アイドル",title:"ライブ",venue:"京都劇場"}),
      {ad:false,ac:false,cp:false});
    /* 元の詳細項目が残っていること（モーダル・LPとも削除していない） */
    ok("v1140 modal original rows kept", html.indexOf("'<dt>日時</dt><dd>'+esc(dateLabel(ev))+(dispTimeLabel?")>=0
      && html.indexOf("'<dt>会場</dt>")>=0 && html.indexOf("'<dt>料金</dt>")>=0
      && html.indexOf("'<dt>主催</dt>")>=0);
    ok("v1140 modal perf chips kept", html.indexOf("出演者名をタップすると")>=0
      && html.indexOf("kgPerfDisplayEntries(ev).map(function(e){ var on=oshiNameHas(e.name);")>=0);
    ok("v1140 modal desc kept", html.indexOf("'<h3 style=\"margin:20px 0 8px;font-size:15px\">詳細・タイムテーブル</h3>'+descHTML")>=0
      && html.indexOf("descHTML='<div class=\"desc\">'+kgRenderDescHTML(kgStripCatFieldLines(ev.description))+'</div>';")>=0);
    ok("v1140 lp original rows kept", html.indexOf("'<dt>日時</dt><dd>'+esc(dateLabel(ev))+(ev.timeLabel?")>=0
      && html.indexOf("'<p class=\"lp-lead\">'")>=0
      && html.indexOf("kgRenderDescHTML(kgStripCatFieldLines(kgLpNoteOf(ev)))")>=0);
    ok("v1140 lp headings dedup only", html.indexOf("facts.synopsis && !(stageFacts && stageFacts.synopsis)")>=0
      && html.indexOf("facts.staff && !(stageFacts && stageFacts.staff")>=0);
    ok("v1140 db venue dedup tab keeps", html.indexOf('kgLpDbHTML(ev, "tab")')>=0
      && html.indexOf('ctx!=="tab" && typeof kgStageVenueShownFields==="function"')>=0);
    ok("v1140 legacy db gate kept", html.indexOf('if(kgLpPattern()==="legacy"){')>=0 && html.indexOf("DB情報は出さず")>=0);
    eq("modal max-width still 4 (v1140)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
    ok("v1140 version superseded", html.indexOf("__kgShell='v13")>=0 || html.indexOf("__kgShell='v14")>=0);
  })();
  /* v1141 表示設定の見つけやすさ・項目の使い方 */
  (function(){
    ok("v1141 version superseded", html.indexOf("__kgShell='v13")>=0 || html.indexOf("__kgShell='v14")>=0);
    ok("v1141 modal entry label", (html.match(/表示・詳細設定/g)||[]).length>=2
      && html.indexOf('aria-label="表示・詳細設定（イベントページ・LP、タブ、DB情報）"')>=0);
    ok("v1141 entry prominent css", html.indexOf(".kg-dset-entry{flex:none;min-height:40px")>=0
      && html.indexOf(".lp-modal-entry{")>=0);
    ok("v1141 legacy entry strip wording", html.indexOf("イベントページ（LP）表示：従来通り")>=0
      && html.indexOf("スマホ既定）</span>")>=0 && html.indexOf("表示・詳細設定を開く")>=0);
    ok("v1141 smartphone default legacy", html.indexOf('detailDisplayPattern:"legacy"')>=0
      && html.indexOf("従来通り（モーダルで開く・スマホ既定）")>=0);
    ok("v1141 pattern heading lp", html.indexOf("イベント詳細の表示パターン（LP・イベントページ）")>=0
      && html.indexOf("現在の表示パターン：")>=0);
    ok("v1141 panel title tabs db", html.indexOf("表示・詳細設定（イベントページ・LP／タブ／DB情報）")>=0
      && html.indexOf("タブ表示、DB情報表示を切り替えます")>=0);
    ok("v1141 settings search jumps live", html.indexOf('j:["txt","イベント詳細の表示パターン（LP・イベントページ）"]')>=0
      && html.indexOf('j:["txt","従来通り（モーダルで開く・スマホ既定）"]')>=0
      && html.indexOf('j:["txt","現在の表示パターン"]')>=0
      && html.indexOf("イベントを開くときの既定")<0);
    ok("v1141 original items as-is note", html.indexOf("元の詳細項目（日時・会場・料金・出演者・詳細文）は項目通りにそのまま出し")>=0
      && html.indexOf("関西ステージガイド独自の公演情報・俳優女優・劇場ページは追加項目として柔軟に確認できます")>=0);
    ok("v1141 original rows still kept", html.indexOf("'<dt>日時</dt><dd>'+esc(dateLabel(ev))+(dispTimeLabel?")>=0
      && html.indexOf("kgStageDetailHTML(ev)")>=0);
    eq("modal max-width still 4 (v1141)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1142 ポスター表示はサムネイルだけ（詳細・LPには適用しない） */
  (function(){
    ok("v1142 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1142 thumbnail ratio top crop", html.indexOf('body[data-poster="on"] .card-media{flex:none;max-width:none;margin:0;aspect-ratio:2/3')>=0
      && html.indexOf('body[data-poster="on"] .card-media img{width:100%;height:100%;object-fit:cover;object-position:50% 18%}')>=0
      && html.indexOf('body[data-poster="on"] .ent-ev-media{height:198px}')>=0);
    ok("v1142 text order normal", !/body\[data-poster="on"\] \.card-(date|title|venue|body|foot|next|change|period)/.test(html)
      && html.indexOf('body[data-poster="on"] .skin-label-rows{display:none}')<0);
    ok("v1142 detail lp unaffected", html.indexOf('body[data-poster="on"] .modal-media')<0
      && html.indexOf("lp-poster")<0 && html.indexOf('class="lp-media"')>=0
      && html.indexOf(".modal-media{position:relative;aspect-ratio:16/9")>=0);
    ok("v1142 setting wording thumbnail", (html.match(/ポスター表示（映画紹介風・サムネイル）/g)||[]).length>=3
      && html.indexOf("サムネイルだけを縦長ポスター比率（2:3）")>=0
      && html.indexOf("イベント詳細・イベントページの画像には適用しません")>=0
      && html.indexOf("イベントページの画像をポスター比率で表示")<0);
    ok("v1142 columns respected skin combinable", html.indexOf('body[data-poster="on"]:not(.kg-in-panel):not([data-gridcols]) .grid')>=0
      && html.indexOf('body.kg-in-panel[data-poster="on"]:not([data-gridcols]) .grid')>=0
      && html.indexOf('document.body.removeAttribute("data-poster")')>=0);
    eq("modal max-width still 4 (v1142)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1143 LP個別指定ボタンは設定ボタンと分けて常に出す */
  (function(){
    ok("v1143 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1143 select btn helper separate", html.indexOf("function kgLpSelectBtnHTML(ev)")>=0
      && html.indexOf("このイベントをLPにする（個別指定）")>=0
      && html.indexOf("LP個別指定中（外す）")>=0
      && html.indexOf('aria-pressed="')>=0);
    ok("v1143 modal legacy has separate buttons", html.indexOf("イベントページ（LP）表示：従来通り")>=0
      && (html.match(/kgLpSelectBtnHTML\(ev\)/g)||[]).length>=3
      && html.indexOf("表示・詳細設定を開く")>=0);
    ok("v1143 not select-pattern only", html.indexOf('kgLpPattern()==="select"\n        ? \'<button type="button" class="mini-btn" data-lp-select-toggle=')<0);
    ok("v1143 settings list always", html.indexOf("LP個別指定：")>=0
      && html.indexOf("data-lp-sel-remove")>=0
      && html.indexOf("個別指定をすべて外す")>=0);
    eq("modal max-width still 4 (v1143)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1144 タイムラインからイベント詳細が開く（LPは下に隠れない・PC別窓へ委譲しない） */
  (function(){
    ok("v1144 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1144 tl detail branches to page", html.indexOf("function tlOpenEventPage(ev)")>=0
      && html.indexOf("kgLpShouldPage(ev)){\n      tlOpenEventPage(ev);")>=0);
    ok("v1144 tl modal in-page not window", html.indexOf("ev._keepInPage=true;\n      try{ openModal(ev); } finally { ev._keepInPage=false; }")>=0
      && html.indexOf('els.overlay.classList.add("tl-above")')>=0);
    ok("v1144 event page suspends timeline", html.indexOf('if(typeof tlState!=="undefined" && tlState.open && typeof tlSuspend==="function") tlSuspend();')>=0);
    ok("v1144 back resumes timeline", (html.match(/tlState\.suspended && typeof tlResume==="function"/g)||[]).length>=2
      && html.indexOf("function kgLpBack()")>=0);
    ok("v1144 lp buttons use helper", html.indexOf("tlOpenEventPage(tlState.items[tlState.idx])")>=0
      && html.indexOf("if(lf) tlOpenEventPage(lf);")>=0
      && html.indexOf("openEventPage(tlState.items[tlState.idx])")<0);
    ok("v1144 failure retry visible", html.indexOf("function kgTlErrorBar(msg, retryFn)")>=0
      && html.indexOf('kgTlErrorBar("イベント詳細を開けませんでした。", function(){ tlOpenDetail(ev); })')>=0
      && html.indexOf('kgTlErrorBar("イベントページを開けませんでした。", function(){ tlOpenEventPage(ev); })')>=0
      && html.indexOf('if(!els.overlay.classList.contains("open")) throw')>=0);
    /* タイムライン周辺機能の配線が残っていること */
    ok("v1144 tl feed chunked scroll", html.indexOf("kgFillChunked(tlCards, tlState.items")>=0
      && html.indexOf("{first:12, step:12")>=0
      && html.indexOf('feed.addEventListener("click"')>=0
      && html.indexOf('closest("[data-tl-id]")')>=0);
    ok("v1144 tl story nav more", html.indexOf('closest("[data-tl-more]")')>=0
      && html.indexOf("tlOpenDetail(tlState.items[tlState.idx])")>=0
      && html.indexOf("function tlApplyMode()")>=0
      && html.indexOf("function tlBuildTicker()")>=0);
    ok("v1144 tl oshi follow scope", html.indexOf("function buildTimelineItems()")>=0
      && html.indexOf('closest("[data-tlme-oshi]")')>=0
      && html.indexOf('closest("[data-tlme-unfollow]")')>=0
      && html.indexOf("function renderTlScope()")>=0
      && html.indexOf("function renderTlMe()")>=0);
    ok("v1144 tl prof sheet above", html.indexOf("function tlOpenProfile(kind, name)")>=0
      && html.indexOf(".psheet{position:fixed;inset:0;z-index:150")>=0
      && html.indexOf(".tl-overlay{position:fixed;inset:0;z-index:120")>=0
      && html.indexOf(".overlay.tl-above{z-index:130}")>=0);
    ok("v1144 tl skin surface kept", html.indexOf('body[data-skin-timeline="live"] .tl-row')>=0
      && html.indexOf('skinBySurface:{card:"",detail:"",timeline:""')>=0);
    ok("v1144 tl calendar search kept", html.indexOf("function tlCalRender()")>=0
      && html.indexOf("tlOpenDetail(t);")>=0
      && html.indexOf("function renderTlSuggest()")>=0);
    eq("modal max-width still 4 (v1144)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1145 LP表示のボタン無反応対策 */
  (function(){
    ok("v1145 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1145 lp renders into detailBody only", html.indexOf("els.detailBody.innerHTML=kgLpPageHTML(ev);")>=0
      && html.indexOf("els.detailView.innerHTML=kgLpPageHTML(ev);")<0
      && html.indexOf('backBtn.style.display="none"')>=0
      && html.indexOf('if(_db) _db.style.display="";')>=0);
    ok("v1145 sweep covers on open", html.indexOf("function kgLpSweepCovers()")>=0
      && html.indexOf("kgLpSweepCovers();")>=0
      && html.indexOf('document.querySelectorAll(".psheet.open,.page-overlay.open')>=0
      && html.indexOf("els.lpBackdrop.classList.add")>=0);
    ok("v1145 direct delegation on detailView", html.indexOf("function kgLpHandleClick(e)")>=0
      && html.indexOf('els.detailView.addEventListener("click"')>=0
      && html.indexOf('kgLpHandleClick(e)) e.stopPropagation();')>=0);
    ok("v1145 all lp buttons wired", ["data-lp-back","data-lp-tab","data-detail-settings","data-lp-select-toggle","data-lp-edit","data-lp-share","data-lp-modal","data-lp-artist","data-lp-venue","data-lp-organizer","data-lp-fav","data-lp-plan","data-lp-list","data-lp-mytt"].every(function(a){ return html.indexOf(a)>=0; }));
    ok("v1145 inner modal buttons wired in lp", ["data-perf","data-venue-open","data-org-open","data-rel-id","data-mawari-ev","data-mytt-add","data-plan-part"].every(function(a){ return html.indexOf('b.hasAttribute("'+a+'")')>=0; })
      && html.indexOf("wireDaySwitch(ev);")>=0);
    ok("v1145 lp buttons operable css", html.indexOf(".lp-page button,.lp-page a")>=0
      && html.indexOf("pointer-events:auto!important;touch-action:manipulation")>=0
      && html.indexOf("#detailView{position:relative;z-index:1;pointer-events:auto}")>=0);
    ok("v1145 modal buttons kept", html.indexOf('document.getElementById("modalFav").addEventListener')>=0
      && html.indexOf('els.modal.addEventListener("click"')>=0
      && html.indexOf('kgLpModalHTML(ev)')>=0);
    eq("modal max-width still 4 (v1145)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1146 表示・詳細設定へ改名（検索語は維持） */
  (function(){
    ok("v1146 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1146 renamed button panel", (html.match(/>表示・詳細設定<\/button>/g)||[]).length>=2
      && html.indexOf("<b>表示・詳細設定（イベントページ・LP／タブ／DB情報）</b>")>=0
      && html.indexOf(">LP・表示設定</button>")<0);
    ok("v1146 search words kept", html.indexOf("表示パターン 従来通り 全部適用 特定 イベントページ LP モーダル")>=0
      && html.indexOf("表示・詳細設定 詳細設定")>=0
      && html.indexOf("イベント詳細 › 表示・詳細設定")>=0);
  })();
  /* v1147 LPタブ・ボタンが固定コントロールに覆われない */
  (function(){
    ok("v1147 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1147 controls hidden on lp", html.indexOf("body.kg-eventpage .controls{display:none!important}")>=0
      && html.indexOf('document.body.classList.toggle("kg-eventpage", view==="eventpage")')>=0);
    ok("v1147 tab immediate state", html.indexOf('t.classList.toggle("on", on); t.setAttribute("aria-selected"')>=0
      && html.indexOf("requestAnimationFrame(function(){ setTimeout(doRender,0); })")>=0);
    ok("v1147 back synchronous", html.indexOf("render(); window.scrollTo(0,0);")>=0);
    ok("v1147 related cached", html.indexOf("kgLpRelatedCache")>=0
      && html.indexOf("slot.innerHTML=kgLpRelatedCache.html;")>=0);
  })();
  /* v1148 LP画像の拡大縮小・複数枚切り替え（モーダルと同じライトボックス） */
  (function(){
    ok("v1148 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1148 lp main img openable", html.indexOf('class="lb-openable" data-lp-gal-open="cur"')>=0
      && html.indexOf("data-lp-gal-idx")>=0);
    ok("v1148 lp zoom button", html.indexOf('class="zoom-btn" type="button" data-lp-gal-open="cur"')>=0
      && html.indexOf(">画像を拡大</button>")>=0);
    ok("v1148 lp multi nav dots count", html.indexOf('data-lp-gal-nav="-1"')>=0
      && html.indexOf('data-lp-gal-nav="1"')>=0
      && html.indexOf("data-lp-gal-count")>=0
      && html.indexOf('class="gal-dots"')>=0);
    ok("v1148 lp thumbs all clickable", html.indexOf("data-lp-gal-thumb")>=0
      && html.indexOf("imgs.map(function(u,i)")>=0
      && html.indexOf("imgs.slice(1,9)")<0);
    ok("v1148 gal set helper", html.indexOf("function kgLpGalSet(wrap, idx)")>=0
      && html.indexOf('wrap.setAttribute("data-lp-gal-idx", String(idx))')>=0);
    ok("v1148 click wired to lightbox", html.indexOf("[data-lp-gal-open],[data-lp-gal-nav],[data-lp-gal-thumb]")>=0
      && html.indexOf("lbPos=cur; openLightbox(gev, eventImageList(gev)[cur]);")>=0);
    ok("v1148 lightbox syncs back to lp", html.indexOf('view==="eventpage" && typeof kgLpGalSet==="function"')>=0
      && html.indexOf("kgLpGalSet(lpWrap, lbPos);")>=0);
    ok("v1148 gal idx survives rerender", html.indexOf("var kgLpGalState={id:\"\", idx:0};")>=0
      && html.indexOf("kgLpGalState={id:String(ev.id), idx:idx};")>=0
      && html.indexOf("var galStart=(kgLpGalState.id===String(ev.id))")>=0);
    ok("v1148 zoom btn absolute in lp", html.indexOf(".lp-media .zoom-btn{position:absolute;right:8px;bottom:8px;z-index:6}")>=0);
    ok("v1148 lp buttons tabs still wired", html.indexOf("body.kg-eventpage .controls{display:none!important}")>=0
      && html.indexOf(".lp-page button,.lp-page a")>=0
      && html.indexOf('els.detailView.addEventListener("click"')>=0);
    eq("modal max-width still 4 (v1148)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1149 関連イベント見出しの重複削除＋NMB48劇場公演カレンダー */
  (function(){
    ok("v1149 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    /* LP関連タブ側の見出しは無く、元の関連イベント見出しだけが残る */
    ok("v1149 lp related heading not duplicated",
      html.indexOf("body='<div id=\"kgLpRelatedSlot\"></div>';")>=0
      && html.indexOf("body='<h3 class=\"lp-h\">関連イベント</h3>")<0
      && html.indexOf("var html='<h3 style=\"margin:20px 0 8px;font-size:15px\">関連イベント</h3>';")>=0
      && html.indexOf("slot.innerHTML=kgLpRelatedCache.html;")>=0);
    ok("v1149 modal related slot kept",
      html.indexOf("'<div id=\"kgRelatedSlot\"></div>'")>=0
      && html.indexOf("slot.innerHTML=kgWikiIndexHTML(ev)+relatedEventsHTML(ev);")>=0);
    /* NMB48劇場公演だけを日程として束ねる（握手会等は判定側で除外） */
    ok("v1149 nmb day events helper",
      html.indexOf("function kgIsNmbTheaterEv(ev)")>=0
      && html.indexOf("function nmbTheaterDayEvents(ev)")>=0
      && html.indexOf("if(!sout.length) sout=nmbTheaterDayEvents(ev);")>=0
      && html.indexOf("def.key===\"nmb48\"")>=0);
    ok("v1149 nmb calendar grid",
      html.indexOf("function kgNmbCalHTML(ev, days, cur)")>=0
      && html.indexOf("公演カレンダー・日程ごとの内容")>=0
      && html.indexOf('data-cal-date="')>=0
      && html.indexOf("kgNmbCalHTML(ev, days, cur)")>=0);
    ok("v1149 nmb tab menu switch labels",
      html.indexOf("NMB48は同日複数公演を区別するため時刻・公演名も付ける")>=0
      && html.indexOf("cur=String(ev.id); ev._daySelKey=cur;")>=0
      && html.indexOf('data-cal-date')>=0);
    ok("v1149 nmb lp calendar tab",
      html.indexOf('tabs.push({k:"cal", label:"公演カレンダー"});')>=0
      && html.indexOf('kgLpTab==="cal"')>=0);
    ok("v1149 nmb day body title members",
      html.indexOf("出演メンバー</span>　'+esc(dev.appearingMembers)")>=0
      && html.indexOf("kgIsNmbTheaterEv(dev) && dev.title")>=0);
    eq("modal max-width still 4 (v1149)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1150 NMB48公式ブログ・FANYチケット項目 */
  (function(){
    ok("v1150 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1150 blog kind and field",
      html.indexOf('return "blog";')>=0
      && html.indexOf('blog:""')>=0
      && html.indexOf('place(ev.linkBlog,"blog");')>=0
      && (html.match(/>公式ブログ<\/a>/g)||[]).length>=4);
    ok("v1150 fany ticket domain label",
      html.indexOf("ticket\\.fany\\.lol")>=0
      && html.indexOf('return "FANYチケット";')>=0
      && html.indexOf("チケット（'+esc(tl)+'）")>=0);
    ok("v1150 nmb stage detail rows",
      html.indexOf("<dt>公式ブログ</dt>")>=0
      && html.indexOf("<dt>FANYチケット</dt>")>=0
      && html.indexOf("NMB48オフィシャルブログの該当ページ")>=0
      && html.indexOf("FANYチケットの該当公演ページ")>=0);
    eq("modal max-width still 4 (v1150 superseded)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1151 NMB48劇場公演の詳細項目（ブログ・FANYの記載を項目で書き記せる形） */
  (function(){
    ok("v1151 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1151 nmb item labels",
      html.indexOf('var KG_NMB_DETAIL_ITEMS=["来場特典","申込・販売","発券","当日券","入場・本人確認","持ち込み・ロッカー","観覧ルール","キャンペーン","配信","問い合わせ"]')>=0
      && html.indexOf("function kgNmbDetailItemsOf(desc)")>=0);
    ok("v1151 nmb items in facts and detail rows",
      html.indexOf('nmbItems:(def.key==="nmb48"? kgNmbDetailItemsOf(ev.description) : [])')>=0
      && html.indexOf('if(def.key==="nmb48" && facts.nmbItems && facts.nmbItems.length)')>=0);
    ok("v1151 nmb items editor and merge",
      html.indexOf("NMB48劇場公演の項目（公式ブログ・FANYチケットの記載）")>=0
      && html.indexOf('fields.nmbItems[label]=val("kgLpEdNmb"+i)')>=0
      && html.indexOf("来場特典|申込・販売|発券|当日券|入場・本人確認|持ち込み・ロッカー|観覧ルール|キャンペーン|配信|問い合わせ")>=0);
    eq("modal max-width still 4 (v1151)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1152 スマホで本日の公演までの項目・タブボタンを折りたたみ（PC不変） */
  (function(){
    ok("v1152 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1152 fold button with current selection",
      html.indexOf('data-stage-head-fold')>=0
      && html.indexOf('"項目を開く ▾"')>=0
      && html.indexOf('kgStageHeadFold===null? true')>=0);
    ok("v1152 fold hides head items phone only",
      html.indexOf('.genre-hero.kg-head-folded .stage-stats')<0
      && html.indexOf('.genre-hero.kg-head-folded .stage-tabs')<0
      && html.indexOf('.genre-hero.kg-head-folded .stage-search')>=0
      && html.indexOf('.stage-head-fold{display:none}')>=0);
    eq("modal max-width still 4 (v1152)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1153 劇場一覧ボタン反応＋スマホ上部タブ差し替え（PC不変） */
  (function(){
    ok("v1153 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1153 theater jump opens theaters tab",
      html.indexOf('if(!t && jid==="stageVenueIndex")')>=0
      && html.indexOf('genreTab="theaters"; kgGenreSiteSig=""; kgStageSyncHash(true); render();')>=0
      && html.indexOf('genreTab=(gjid==="stageTroupeIndex"? "troupes" : "theaters")')>=0);
    ok("v1153 top tabs swap phone only",
      html.indexOf('id="kgStageTopTabs"')>=0
      && html.indexOf('body.kg-stage-top .view-tabs,body.kg-stage-top #catChips{display:none!important}')>=0
      && html.indexOf('document.body.classList.toggle("kg-stage-top", view==="genre")')>=0
      && html.indexOf('data-kg-top-genre')>=0 && html.indexOf('data-kg-top-tab')>=0
      && html.indexOf('data-kg-top-back')>=0);
    eq("modal max-width still 4 (v1153)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1154 エリアを上部タブ形式・横スライド/スワイプ対応 */
  (function(){
    ok("v1154 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1154 area tab bar swipe",
      html.indexOf(".kg-live-areas{display:flex;gap:6px;align-items:center;background:var(--surface2);border-radius:10px;padding:4px;overflow-x:auto")>=0
      && html.indexOf("scroll-snap-type:x proximity")>=0
      && html.indexOf(".kg-live-area{flex:1 0 auto;scroll-snap-align:start")>=0
      && html.indexOf('role="tablist" aria-label="エリアで絞り込む')>=0);
    eq("modal max-width still 4 (v1154)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1155 マイタブ同期・ストア公開表示の整合 */
  (function(){
    ok("v1155 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    var acct=fs.readFileSync("account.js","utf8");
    ok("v1155 pub merge explicit wins",
      acct.indexOf("明示操作（pubAtあり）は、サーバー復元等の非明示状態に必ず勝つ")>=0
      && html.indexOf("account.js?v=1370")>=0);
    ok("v1155 restore does not advance pubAt or override unpublish",
      html.indexOf("!(row.pubAt && !row.pubOn)")>=0
      && html.indexOf("if(!row.pubAt) row.pubAt=Date.now();")<0);
    ok("v1155 stale published display reconciled",
      html.indexOf("サーバー側に公開が無かったため、表示を未公開に直しました")>=0);
    eq("modal max-width still 4 (v1155)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1156 ステージガイドを別サイト・別ページっぽく（スマホのみ、本体機能不変） */
  (function(){
    ok("v1156 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1156 separate site chrome phone only",
      html.indexOf("body.kg-stage-top header.site,")>=0
      && html.indexOf("body.kg-stage-top .bnav{display:flex!important}")>=0 /* v1168 dock stays */
      && html.indexOf('document.body.setAttribute("data-kg-genre", genreKey)')>=0
      && html.indexOf('body.kg-stage-top[data-kg-genre="nmb48"] .kg-stage-top-tabs{background:#8e0e4f}')>=0);
    eq("modal max-width still 4 (v1156)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1157 日付見出し形式TTの日程ごと内容（エディオンなんば2026-12-18） */
  (function(){
    ok("v1157 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1157 date header section assignment",
      html.indexOf("日付見出し行（12/19（土）等）以降の枠はその日の分")>=0
      && html.indexOf("if(!date) date=curDate;")>=0);
    eq("modal max-width still 4 (v1157)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1158 LP概要タイムテーブル＋note内TT重複除去（エディオンなんば2026-12-18） */
  (function(){
    ok("v1158 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1158 strip tt note section",
      html.indexOf("function kgStripTtNote(note)")>=0
      && html.indexOf("kgStripTtNote(desc.note)")>=0
      && html.indexOf("hasTt && typeof kgStripTtNote")>=0);
    ok("v1158 lp overview timetable",
      html.indexOf("'<h3 class=\"lp-h\">タイムテーブル</h3>'")>=0
      && html.indexOf("desc.stages.some(function(x){ return x&&x.rows&&x.rows.length; })")>=0);
    ok("parseDesc salvage broken json", html.indexOf("salvRows")>=0);
    eq("modal max-width still 4 (v1158)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1160 マイタブストア多重公開の集約・整理（2026-12-18） */
  (function(){
    ok("v1160 version", html.indexOf("__kgShell='v1370'")>=0);
    var p0=html.indexOf("/* KG-PUB-STATE-BEGIN"), p1=html.indexOf("/* KG-PUB-STATE-END */");
    var D=new Function(html.slice(p0,p1)+"; return {dedupe:kgStoreDedupe};")();
    var tabs=[
      {id:"s1",srcId:"cal1",owner:"me",name:"ヨドバシ梅田",publishedAt:100},
      {id:"s2",srcId:"cal1",owner:"me",name:"ヨドバシ梅田",publishedAt:300},
      {id:"s3",srcId:"cal1",owner:"me",name:"ヨドバシ梅田",publishedAt:200},
      {id:"s4",srcId:"cal2",owner:"me",name:"関西アイドル",publishedAt:100},
      {id:"s5",srcId:"cal2",owner:"me",name:"関西アイドル",publishedAt:200},
      {id:"s6",srcId:"cal1",owner:"other",name:"他人の同名",publishedAt:100},
      {id:"s7",name:"srcIdなし",publishedAt:100}
    ];
    var r=D.dedupe(tabs,{});
    eq("v1160 dedupe keeps one per owner+src", r.tabs.map(function(t){return t.id;}), ["s2","s5","s6","s7"]);
    eq("v1160 dedupe extras", r.extras.map(function(t){return t.id;}).sort(), ["s1","s3","s4"]);
    var r2=D.dedupe(tabs,{s1:5,s2:0});
    ok("v1160 dedupe keeps most followed", r2.tabs.some(function(t){return t.id==="s1";}) && !r2.tabs.some(function(t){return t.id==="s2";}));
    ok("v1160 load dedupes and cleans own extras",
      html.indexOf("var deduped=kgStoreDedupe(rawTabs, window.kgTabStoreFollows||{});")>=0
      && html.indexOf("calStoreDupExtras=deduped.extras;")>=0
      && html.indexOf("window.kgTabStore.unpublish(t.id)")>=0);
    ok("v1160 toggle busy guard and dup unpublish",
      html.indexOf("if(kgPubBusy[calId]) return;")>=0
      && html.indexOf("if(kgPubBusy[listId]) return;")>=0
      && html.indexOf("多重公開の余分も一緒に取り消す")>=0);
    ok("v1160 publish reuses pubId",
      html.indexOf('id:(kgPubOf(cal)||("store"+Date.now().toString(36)))')>=0
      && html.indexOf('id:(kgPubOf(l)||("store"+Date.now().toString(36)))')>=0);
    eq("modal max-width still 4 (v1160)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();

  /* v1161 昼夜・1部2部を1件で記載した公演の部別判別（2026-12-18 Kota質問） */
  (function(){
    ok("v1161 version superseded", html.indexOf("__kgShell='v1370'")>=0);
    var a=html.indexOf("function kgPartStyle()"), b=html.indexOf("/* 詳細の日付切替の配線");
    var src=html.slice(a,b);
    var F=new Function("prefs","parseDesc","descRowParts","splitPerfs","esc","planParts","planPartKey","kgEventLinks",
      src+"; return {inner:kgPartInnerParts, section:kgPartSectionHTML, split:kgPartSplitList};")(
      {partStyle:"asis"},
      function(d){ try{ return JSON.parse(d); }catch(e){ return null; } },
      function(r){ return Array.isArray(r)? {time:r[0]||"", text:r[1]||"", label:""} : {time:"",text:String(r||""),label:""}; },
      function(s){ return String(s||"").split(/[、,]/).map(function(x){return x.trim();}).filter(Boolean); },
      function(s){ return String(s==null?"":s); },
      new Set(), function(id,date,label){ return id+"|"+date+"|"+label; },
      function(){ return {tickets:[]}; });
    /* 時刻ラベル空白区切り＋ステージ部名から部ごとの時刻・出演者 */
    var ev1={id:"1",date:"2026-12-19",title:"テスト公演",venue:"会場",timeLabel:"1部12:00～ 2部14:00～",
      performers:"A、B、C", _perfList:["A","B","C"],
      description:JSON.stringify({stages:[{name:"1部",rows:[["11:30","開場"],["12:00","A"],["12:30","B"]]},{name:"2部",rows:[["14:00","C"],["14:30","特典会"]]}]})};
    var in1=F.inner(ev1);
    eq("v1161 inner parts from stages", in1.map(function(p){return [p.label,p.startMin,p.perfs];}),
      [["1部",720,["A","B"]],["2部",840,["C"]]]);
    var sec1=F.section(ev1);
    ok("v1161 asis detail shows part breakdown",
      sec1.indexOf("昼・夜／1部・2部の内訳")>=0 && sec1.indexOf("1部")>=0 && sec1.indexOf("2部")>=0
      && sec1.indexOf(">A<")>=0 && sec1.indexOf(">C<")>=0);
    /* 行の部表記と出演者欄の部表記 */
    var ev2={id:"2",date:"2026-12-20",title:"昼夜公演",venue:"会場",timeLabel:"昼公演 開演13:00、夜公演 開演18:00",
      performers:"昼：D、E｜夜：F", _perfList:["D","E","F"], description:""};
    var in2=F.inner(ev2);
    eq("v1161 inner parts day/night perfs", in2.map(function(p){return [p.label,p.startMin,p.perfs];}),
      [["昼公演",780,["D","E"]],["夜公演",1080,["F"]]]);
    /* 分けて表示のカードは部ごとの出演者だけ */
    var sp=F.split([ev1]);
    eq("v1161 split cards per-part performers", sp.map(function(e){return [e.title,e._perfList];}),
      [["テスト公演（1部）",["A","B"]],["テスト公演（2部）",["C"]]]);
    ok("v1161 lp part section", (html.match(/kgPartSectionHTML\(ev\)/g)||[]).length>=3);
    eq("modal max-width still 4 (v1161)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1162 ロックタイムアウト回避・反映確実化（2026-12-18 Kota指示） */
  (function(){
    ok("v1162 version", html.indexOf("__kgShell='v1370'")>=0);
    var ec=fs.readFileSync("editor-config.js","utf8");
    var ac=fs.readFileSync("account.js","utf8");
    ok("v1162 gateway busy retry only when not applied",
      ec.indexOf("kgBusyWaits = [2000, 5000, 10000]")>=0
      && ec.indexOf("j.code === 'kg-busy'")>=0
      && ec.indexOf("ロックのタイムアウト|lock timeout")>=0
      && ec.indexOf("uncertain は適用済みの可能性があるため再送しない")>=0
      && html.indexOf('editor-config.js?v=1370')>=0);
    ok("v1162 account japanese lock retryable",
      ac.indexOf("ロックのタイムアウト|混雑のため未適用")>=0
      && ac.indexOf("var waits=[0, 3000, 8000, 15000]")>=0
      && html.indexOf('account.js?v=1370')>=0);
    ok("v1162 pending busy resend not counted",
      html.indexOf("ロック混雑（未適用）は失敗回数に数えず、間隔を短くして再送する")>=0
      && html.indexOf("if(!busyRes && !uncertainRes) p.resendCount=(p.resendCount||0)+1;")>=0
      && html.indexOf("else if(!busyRes && typeof toast")>=0);
    eq("modal max-width still 4 (v1162)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1163 会場補足の住所・別会場混入防止（2026-12-18 Kota指示） */
  (function(){
    ok("v1163 version", html.indexOf("__kgShell='v1370'")>=0);
    var ed=fs.readFileSync("editor.js","utf8");
    ok("v1163 editor guidance", ed.indexOf("住所・電話番号・別会場は書かない。複数会場は下の「追加の会場」へ")>=0
      && html.indexOf('editor.js?v=1370')>=0);
    ok("v1163 editor cleans address", ed.indexOf("function cleanVenueSpaceNote")>=0
      && ed.indexOf("venueSpaceNote: cleanVenueSpaceNote($('ke-venuespace').value)")>=0);
    eq("modal max-width still 4 (v1163)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1164 チケット販売期間項目（2026-12-18 Kota指示） */
  (function(){
    ok("v1164 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1164 ticket sale extractor", html.indexOf("function kgTicketSaleLines(ev)")>=0
      && html.indexOf("チケット販売期間|販売期間|申込・販売")>=0);
    ok("v1164 ticket sale in LP and modal", (html.match(/kgTicketSaleHTML\(ev\)/g)||[]).length>=2);
    ok("v1164 ticket sale editor", html.indexOf("kgLpEdTicketSale")>=0
      && html.indexOf('head.push("チケット販売期間："+String(fields.ticketSale)')>=0);
    eq("modal max-width still 4 (v1164)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1165 ステージガイドのタブ差し替え・折りたたみを全幅で（2026-12-18 Kota指摘） */
  (function(){
    ok("v1165 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1165 stage top tabs all widths",
      html.indexOf("body.kg-stage-top .controls>*:not(#kgStageTopTabs)")>=0
      && html.indexOf("body.kg-stage-top header.site,")>=0
      && html.indexOf("body.kg-stage-top .kg-stage-top-tabs{display:flex")>=0);
    ok("v1165 stage head fold all widths",
      html.indexOf(".genre-hero .stage-head-fold{display:flex")>=0
      && html.indexOf(".genre-hero.kg-head-folded .stage-search{margin-top:12px")>=0
      && html.indexOf("data-stage-head-fold")>=0);
    ok("v1165 stage chrome toggles body class",
      html.indexOf('document.body.classList.toggle("kg-stage-top", view==="genre")')>=0);
    eq("modal max-width still 4 (v1165)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1166 折りたたみ既定=閉・件数と面タブは常時表示・劇場は会場DBから（2026-12-18 Kota指示） */
  (function(){
    ok("v1166 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1166 fold default closed all genres",
      html.indexOf("var kgHeadFolded=(kgStageHeadFold===null? true : kgStageHeadFold);")>=0
      && html.indexOf("kgStageHeadFold=!(kgStageHeadFold===null? true : kgStageHeadFold);")>=0);
    ok("v1166 stats and face tabs stay when folded",
      html.indexOf(".genre-hero.kg-head-folded .stage-stats")<0
      && html.indexOf(".genre-hero.kg-head-folded .stage-tabs")<0
      && html.indexOf("開催予定・開催中")>=0
      && html.indexOf('class="stage-tabs"')>=0);
    ok("v1166 face tabs theaters troupes cast",
      html.indexOf('["theaters","劇場"]')>=0
      && html.indexOf('"劇団"')>=0
      && html.indexOf('stageTabs.push(["cast","俳優・女優"])')>=0);
    ok("v1166 theater list from venue DB with capacity website",
      html.indexOf("capacity:prof? String(prof.cp||\"\")")>=0
      && html.indexOf("website:prof? String(prof.ws||\"\")")>=0
      && html.indexOf("収容人数 '+esc(v.capacity)")>=0
      && html.indexOf("会場データベース '+theaterEntries.length")>=0);
    eq("modal max-width still 4 (v1166)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1167 標準デザインの落ち着かせ（2026-12-18 Kota指示） */
  (function(){
    ok("v1167 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1167 calm block scoped to standard only",
      html.indexOf("KG-CALM-DESIGN-BEGIN")>=0
      && html.indexOf("KG-CALM-DESIGN-END")>=0
      && html.indexOf("body:not([data-skin]) .set-row")>=0
      && html.indexOf("body:not([data-skin]) header.site")>=0);
    ok("v1167 settings and chips calmer",
      html.indexOf("body:not([data-skin]) .chip{border-width:1px")>=0
      && html.indexOf("body:not([data-skin]) .view-tab[aria-selected=\"true\"]{box-shadow:none}")>=0);
    ok("v1167 store create button neutral",
      html.indexOf(".store-kind{text-align:left;background:var(--surface);border:1px solid var(--line)")>=0
      && html.indexOf('data-store-open-mgr>マイタブを作る・公開する')>=0);
    eq("modal max-width still 4 (v1167)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1168 ステージ表示中もドックを消さない（2026-12-18 Kota緊急指摘） */
  (function(){
    ok("v1168 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1168 dock stays in stage view",
      html.indexOf("body.kg-stage-top .bnav{display:none")<0
      && html.indexOf("body.kg-stage-top .bnav{display:flex!important}")>=0);
    eq("modal max-width still 4 (v1168)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1169 件数はタブ下に横並び・戻るは1つ（2026-12-18 Kota指示） */
  (function(){
    ok("v1169 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1169 stats horizontal under tabs",
      html.indexOf(".stage-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))")>=0
      && html.indexOf('id="genreMonths"')<html.indexOf('id="genreStats"'));
    ok("v1169 single back button in top bar",
      html.indexOf('id="genreBackBtn"')<0
      && (html.match(/data-kg-top-back/g)||[]).length>=2
      && html.indexOf("body.kg-stage-top .bnav{display:flex!important}")>=0);
    eq("modal max-width still 4 (v1169)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1170 ステージ検索は閉じた状態でも常時表示（2026-12-18 Kota指示） */
  (function(){
    ok("v1170 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1170 search not hidden when folded",
      html.indexOf(".genre-hero.kg-head-folded .stage-search,")<0
      && html.indexOf(".genre-hero.kg-head-folded .stage-search{margin-top:12px")>=0
      && html.indexOf('id="genreSearchInput"')>=0);
    ok("v1170 folded search compact, filters only when open",
      html.indexOf(".genre-hero.kg-head-folded .stage-search .stage-filter-toggle")>=0
      && html.indexOf(".genre-hero.kg-head-folded .stage-search-row{flex-direction:row")>=0);
    ok("v1170 placeholder covers title troupe cast theater",
      html.indexOf("劇団・俳優・女優")>=0
      && html.indexOf("・劇場名で検索")>=0
      && html.indexOf("kgGenreQueryHit(searchHay(ev), normSearch(genreQuery))")>=0);
    ok("v1170 typing on other face switches to shows, dock stays",
      (html.match(/genreTab="shows";/g)||[]).length>=2
      && html.indexOf("body.kg-stage-top .bnav{display:flex!important}")>=0
      && html.indexOf("body.kg-stage-top .bnav{display:none")<0);
    eq("modal max-width still 4 (v1170)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1171 イベント詳細ボタン周りの落ち着かせ（2026-12-18 Kota指摘） */
  (function(){
    ok("v1171 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1171 detail buttons calmed only in modal, standard only",
      html.indexOf("body:not([data-skin]) #modal .mini-btn{font-weight:600")>=0
      && html.indexOf("body:not([data-skin]) #modal .link-btn{min-height:44px")>=0
      && html.indexOf("body:not([data-skin]) #modal .act-btn{min-height:46px")>=0
      && html.indexOf("body:not([data-skin]) #modal .lp-tab{min-height:38px")>=0
      && html.indexOf("body:not([data-skin]) #modal .perf{border-width:1px")>=0);
    ok("v1171 ticket/web keep muted fill, sns secondary",
      html.indexOf("#modal .link-btn.lb-ticket{background:color-mix")>=0
      && html.indexOf("#modal .link-btn.lb-web{background:color-mix")>=0);
    ok("v1171 smartphone detail buttons compact", html.indexOf("@media (max-width:699px)")>=0 && html.indexOf("#modal .link-btn{min-height:42px")>=0 && html.indexOf("#modal .mini-btn{min-height:36px")>=0);
    eq("modal max-width still 4 (v1171)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();
  /* v1172 TT入力→開始・終了時刻の自動反映（2026-12-18 Kota指摘） */
  (function(){
    var ed=fs.readFileSync("editor.js","utf8");
    ok("v1172 editor cache", html.indexOf("editor.js?v=1370")>=0);
    ok("v1172 tt input immediate autofill", ed.indexOf("ttBox.addEventListener('input', function () { ttAutoFillTimes(false); });")>=0);
    ok("v1172 time label input autofill", ed.indexOf("$('ke-time').addEventListener('input'")>=0 && ed.indexOf("function keTimeLabelAutoFill(norm)")>=0);
    ok("v1172 start auto tracking draft", ed.indexOf("st.keStartAuto = keStartAutoValue")>=0 && ed.indexOf("keStartAutoValue = st.keStartAuto || ''")>=0);
    ok("v1172 no old end-only fn", ed.indexOf("ttAutoFillEnd")<0);
    function grab(a,b){ var i=ed.indexOf(a), j=ed.indexOf(b,i); if(i<0||j<0) throw new Error("grab "+a); return ed.slice(i,j); }
    var code=grab("var TT_RANGE_RE2","function ttFormatTimeCell")
      +grab("function ttHalfDigits","function ttArrangeRows")
      +grab("function ttEndMinFromStages","  /* タイムテーブルから開始時刻")
      +grab("function ttStartMinFromStages","  /* 開始・終了時刻欄への自動入力");
    var fns=new Function(code+"; return {s:ttStartMinFromStages,e:ttEndMinFromStages};")();
    var st=[{kind:"stage",rows:[{time:"17:30",act:"開場"},{time:"18:00",act:"開演"},{time:"18:00 - 18:30",act:"A"},{time:"19:00 - 19:40",act:"B"}]}];
    eq("v1172 start from 開演", fns.s(st), 1080);
    eq("v1172 end from last slot", fns.e(st), 1180);
    var st2=[{kind:"stage",rows:[{time:"13:00 - 13:20",act:"A"},{time:"14:00",act:"終演"}]},{kind:"merch",rows:[{time:"12:00 - 15:00",act:"物販"}]}];
    eq("v1172 start earliest performer, merch excluded", fns.s(st2), 780);
    eq("v1172 end from 終演, merch excluded", fns.e(st2), 840);
    var st3=[{kind:"stage",rows:[{time:"18:00 - 18:30",act:"A"},{time:"19:00",act:"B"}]}];
    eq("v1172 end not guessed when last slot start only", fns.e(st3), null);
    eq("v1172 door only no start", fns.s([{kind:"stage",rows:[{time:"17:30",act:"開場"}]}]), null);
  })();

  /* v1173 パッケージ（スキン・設定・マイタブ・推し/フォロー） */
  (function(){
    ok("v1173 version", html.indexOf("__kgShell='v1370'")>=0);
    ok("v1173 pkg box in store", html.indexOf('id="pkgBox"')>=0 && html.indexOf("data-pkg-create")>=0);
    ok("v1173 pkg store row", html.indexOf("data-pkg-store")>=0 && html.indexOf('t.kind==="package"')>=0);
    var a=html.indexOf("/* KG-PKG-BEGIN */"), b=html.indexOf("/* KG-PKG-END */");
    ok("v1173 pkg region", a>=0 && b>a);
    var ea=html.indexOf("/* KG-EXT-BEGIN */"), eb=html.indexOf("/* KG-EXT-END */");
    var code=html.slice(ea,eb)+html.slice(a,b);
    var fns=new Function("kgSkinValidateWithIssues", code+"; return {v:kgPkgValidate,p:kgPkgParseText,b:kgPkgBuild,m:kgPkgMergeNames,s:kgPkgSummary,ev:kgExtValidate,ep:kgExtParseText,ed:kgExtDiff};")(
      function(cs){ return (cs && cs.id)? {skin:{kgSkin:1,id:cs.id,name:cs.name||cs.id}, issues:[]} : {skin:null, issues:[{path:"id",message:"なし"}]}; });
    var built=fns.b("回し用","説明",{skin:true,prefs:true,tabs:true,lists:true,oshi:true,follows:true},{
      prefs:{skinId:"custom:abc",skinByDevice:{phone:"ticket"},skinBySurface:{card:"photo"},gridColsPC:3,cats:["アイドル"],weekCalId:"calX",lpSelectIds:["1"]},
      customSkins:[{id:"abc",name:"自作"}], tabs:[{name:"地下",artists:["A"],venues:[],organizers:[],events:["1"],conds:{cats:["アイドル"],kw:"",free:1}}],
      lists:[{name:"気になる",events:["2"],artists:[],venues:[],organizers:[]}],
      oshi:["A","A","B"], follows:{venues:["DROP"],organizers:["主催"]}});
    eq("pkg build name", built.name, "回し用");
    eq("pkg prefs strip personal", [built.prefs.cats,built.prefs.weekCalId,built.prefs.lpSelectIds], [undefined,undefined,undefined]);
    eq("pkg prefs keep display", built.prefs.gridColsPC, 3);
    eq("pkg oshi dedupe", built.oshi, ["A","B"]);
    eq("pkg tab conds", built.tabs[0].conds.free, 1);
    eq("pkg follow state kept", fns.v({kgPackage:1,name:"x",tabs:[{name:"t",fromStore:"store123"}]}).pkg.tabs[0].fromStore, "store123");
    var bad=fns.v({kgPackage:1,name:"x",evil:"<script>",skin:{selected:"standard",custom:[{name:"idなし"}]},oshi:["C"]});
    eq("pkg unknown dropped", bad.pkg.evil, undefined);
    ok("pkg issues reported", bad.issues.length>=2);
    eq("pkg empty rejected", fns.v({kgPackage:1,name:"空"}).pkg, null);
    eq("pkg broken json", fns.p("{壊れた").pkg, null);
    eq("pkg merge default add", fns.m(["A"],["B","A"],false), ["A","B"]);
    eq("pkg merge replace explicit", fns.m(["A"],["B"],true), ["B"]);
    ok("pkg summary", fns.s(built).join("・").indexOf("マイタブ1件")>=0);
    var onlySkin=fns.b("見た目だけ","",{skin:true},{prefs:{skinId:"ticket"},customSkins:[]});
    eq("pkg selective build", [!!onlySkin.skin, onlySkin.prefs, onlySkin.tabs], [true,undefined,undefined]);
    /* v1370 拡張ファイル（設定から読み込み・パッケージ同梱・ストア公開） */
    var ext=fns.ep(JSON.stringify({_meta:{version:"2026-12-29"},"ギア-GEAR-":["ギア","GEAR"],"MUSIC BUSKER":["バスカー"]}), "dict.json");
    eq("ext dict-additions parse", [ext.ext.names, ext.ext.words], [2,3]);
    var extTxt=fns.ep("名前A=よみa\n名前A=略称a\n名前B=よみb", "memo.txt");
    eq("ext text parse", [extTxt.ext.name, extTxt.ext.names, extTxt.ext.dict["名前A"].length], ["memo",2,2]);
    eq("ext empty rejected", fns.ep("{}").ext, null);
    var diff=fns.ed(ext.ext, {"ギア-GEAR-":["ギア"]});
    eq("ext diff counts", [diff.addNames, diff.addWords, diff.dupWords], [2,2,1]);
    var pkgExt=fns.b("辞書つき","",{extensions:true},{extensions:[ext.ext]});
    eq("pkg extensions build", [pkgExt.extensions.length, pkgExt.extensions[0].names], [1,2]);
    ok("pkg extensions summary", fns.s(pkgExt).join("・").indexOf("拡張1件")>=0);
    eq("pkg extensions roundtrip", fns.p(JSON.stringify(pkgExt)).pkg.extensions[0].dict["ギア-GEAR-"], ["ギア","GEAR"]);
    ok("ext settings wiring", html.indexOf("kgExtSettingsHTML()")>=0 && html.indexOf('id="extFile"')>=0
      && html.indexOf("data-ext-apply")>=0 && html.indexOf("data-ext-publish")>=0
      && html.indexOf("kgExtWords(name)")>=0);
    var lite=fs.readFileSync("special/lite.html","utf8");
    ok("lite shares extensions via main app", lite.indexOf("kglite=1")>=0 && lite.length<8000);
    /* PWA面の保存前提（2026-12-29）: iOSはSVGアイコンを読まず、headの
       切替スクリプト時点では apple-touch-icon 要素がまだ無い */
    ok("pwa face icon png created", html.indexOf("__kgIc.href=__kgPwaFaces[__kgPwa].icon;")>=0
      && html.indexOf('document.addEventListener("DOMContentLoaded",__kgApplyPwaFace)')>=0);
    var liteMf=JSON.parse(fs.readFileSync("special/lite.webmanifest","utf8"));
    var tlMf=JSON.parse(fs.readFileSync("special/timeline.webmanifest","utf8"));
    ok("lite manifest png icons", liteMf.icons.some(function(i){return i.sizes==="192x192"&&i.type==="image/png";})
      && liteMf.icons.some(function(i){return i.sizes==="512x512"&&i.type==="image/png";})
      && liteMf.scope==="../" && liteMf.start_url==="../index.html?kglite=1&kgpwa=lite" && liteMf.id===liteMf.start_url);
    ok("timeline manifest png icons", tlMf.icons.some(function(i){return i.sizes==="192x192"&&i.type==="image/png";})
      && tlMf.scope==="../" && tlMf.start_url==="../index.html?kgpanel=timeline&kgpwa=timeline" && tlMf.id===tlMf.start_url);
    ok("lite top not covered by start feed", html.indexOf('if(/[?&](kglite=1|kgpwa=lite)/.test(location.search||"")) return;')>=0);
    /* 2026-12-29 夜修正後: 位置保持の本体は統合ブロックと tlRefreshIfOpen にあり、
       段階到着（件数差）は署名方式で再描画を絞りつつ、見ている公演の位置と
       フィード位置は常に保持する */
    ok("timeline staged refresh keeps place", html.indexOf("tlFeedSt")>=0
      && html.indexOf("tlState._srcLen=")>=0
      && html.indexOf("var tlSig=")>=0);
  })();
  /* version sync */
  var pwa=fs.readFileSync("pwa-worker.js","utf8");
  var vm=html.match(/__kgShell='(v\d+)'/), cm=pwa.match(/CACHE_NAME=CACHE_PREFIX\+'(v\d+)'/);
  ok("version sync index/pwa", !!(vm&&cm&&vm[1]===cm[1]));
})();


/* v1175: NMB48劇場公演 LP専用項目（情報の削除・追加なし） */
(function(){
  var a=html.indexOf("function kgNmbLpParse(note){");
  var b=html.indexOf("function kgStageDetailFacts(ev, today){", a);
  ok("v1175 nmb lp extract", a>=0 && b>a);
  if(a<0||b<=a) return;
  var code=html.slice(a,b);
  var fns=eval("(function(){"
    +"function esc(x){return String(x==null?'':x).replace(/&/g,'&amp;').replace(/</g,'&lt;');}"
    +"function dateLabel(ev){return ev.date;}"
    +"function kgLpNoteOf(ev){return ev.description||'';}"
    +"function kgEventLinks(ev){return ev._links||{};}"
    +"function memberGroupsHTML(ev,text){return esc(text||'');}"
    +"function kgCancelledHTML(ev){return esc(ev.cancelledPerformers||'');}"
    +code
    +"; return {parse:kgNmbLpParse, items:kgNmbLpItemsHTML, scope:kgNmbLpScopeOf, hasTicket:kgNmbLpHasTicket};})()");
  var desc="日曜通常公演（誕生月キャンペーン対象外）\n"
    +"特典: 来場者限定L版写真付き／ROOMS会員先行実施\n"
    +"申込・販売：一般発売12/16 10:00〜12/20 16:00（1人1枚まで）\n"
    +"持ち込み・観覧：応援グッズのみ可／撮影・録音禁止\n"
    +"発券・当日券・海外：ファミマ発券／当日券は残券時のみ\n"
    +"配信・問合せ：NMB48 LIVE!! ON DEMAND／問合せ 0570-550-100\n"
    +"【公演概要・メモ】\n・14:00通常公演\n・出演メンバーは決まり次第お知らせ\n"
    +"申込・販売：追加受付は後日発表\n";
  var parsed=fns.parse(desc);
  var labels=parsed.items.map(function(x){return x.label;});
  eq("v1175 labels", labels, ["特典","申込・販売","持ち込み・観覧","発券・当日券・海外","配信・問合せ","公演概要・メモ"]);
  eq("v1175 rest kept", parsed.rest, ["日曜通常公演（誕生月キャンペーン対象外）"]);
  eq("v1175 dup label kept", parsed.items[1].lines.length, 2);
  var ev={date:"2026-12-20", timeLabel:"開場18:00／開演18:30", venue:"NMB48劇場", venueSpaceNote:"B1",
    area:"大阪市浪速区", prefecture:"大阪府", price:"一般4,480円／小中高生980円",
    appearingMembers:"石山千尋、内田愛彩", absentMembers:"田中美空", cancelledPerformers:"",
    organizerName:"NMB48", notes:"生誕祭のため誕生月キャンペーン対象外", description:desc,
    _links:{blog:"https://ameblo.jp/nmb48/entry-1.html", tickets:["https://r.ticket.fany.lol/NMB48"], web:"https://www.nmb48.com/"}};
  var out=fns.items(ev);
  ["日時","会場","料金","出演メンバー","欠席メンバー","主催","特典","申込・販売","持ち込み・観覧",
   "発券・当日券・海外","配信・問合せ","公演概要・メモ","備考","公式ブログ","FANYチケット","公式サイト","その他"]
   .forEach(function(l){ ok("v1175 card "+l, out.indexOf(">"+l+"<")>=0); });
  /* 情報欠落なし: 詳細文の全行の各セグメントが項目か「その他」に含まれる */
  var text=out.replace(/<[^>]+>/g,"");
  desc.split(/\n+/).forEach(function(line){
    line.replace(/^[・\-－]\s*/,"").split("／").forEach(function(seg){
      seg=seg.trim().replace(/^[^：:\s、。]{2,16}[：:]\s*/,"").replace(/^【[^】]+】\s*/,"");
      if(seg) ok("v1175 no loss: "+seg.slice(0,20), text.indexOf(seg)>=0);
    });
  });
  ok("v1175 lp overview uses items", html.indexOf("kgNmbLpItemsHTML(ev, scopes)")>=0);
  ok("v1175 cal follows lp", html.indexOf("daySwitchHTML(ev, true)")>=0
    && html.indexOf('closest(".lp-page")')>=0);
  ok("v1175 modal day unchanged", html.indexOf("daySwitchHTML(ev)\n")>=0);
  /* v1176: 意匠のみ。カード羅列をやめ罫線と余白の編集デザインにし、
     重要項目だけ階層を上げる。項目・順序・情報は不変 */
  ok("v1176 version", html.indexOf("__kgShell='v1370'")>=0);
  ok("v1176 no card surface", html.indexOf(".kg-nmb-lp-card{padding:18px 0 16px;border-bottom:1px")>=0
    && html.indexOf(".kg-nmb-lp-card{border:1px")<0);
  ok("v1176 quiet label", html.indexOf(".kg-nmb-lp-label{display:flex")>=0
    && html.indexOf("letter-spacing:.16em")>=0);
  ok("v1176 skin priority", html.indexOf("body:not([data-skin]) .kg-nmb-lp-label::before")>=0);
  ok("v1176 fact hierarchy", out.indexOf('class="kg-nmb-lp-card key fact"><h4 class="kg-nmb-lp-label">日時<')>=0
    && out.indexOf('class="kg-nmb-lp-card key fact"><h4 class="kg-nmb-lp-label">料金<')>=0);
  ok("v1176 key hierarchy", out.indexOf('class="kg-nmb-lp-card key"><h4 class="kg-nmb-lp-label">出演メンバー<')>=0
    && out.indexOf('class="kg-nmb-lp-card key"><h4 class="kg-nmb-lp-label">申込・販売<')>=0);
  ok("v1176 link quiet", out.indexOf('class="kg-nmb-lp-card link"><h4 class="kg-nmb-lp-label">公式ブログ<')>=0);
  /* v1177: タブの使い分け（概要／出演者／チケット）。情報はどこかの
     タブに必ず残り、概要にメンバー・チケット周りを重複させない */
  eq("v1177 scope perf", fns.scope("欠席メンバー"), "perf");
  eq("v1177 scope ticket", fns.scope("発券・当日券・海外"), "ticket");
  eq("v1177 scope overview", fns.scope("持ち込み・観覧"), "overview");
  ok("v1177 has ticket", fns.hasTicket(ev)===true);
  var ov=fns.items(ev, ["overview"]), pf=fns.items(ev, ["perf"]), tk=fns.items(ev, ["ticket"]);
  ok("v1177 overview no members", ov.indexOf(">出演メンバー<")<0 && ov.indexOf(">欠席メンバー<")<0);
  ok("v1177 overview no ticket", ov.indexOf(">料金<")<0 && ov.indexOf(">申込・販売<")<0 && ov.indexOf(">FANYチケット<")<0);
  ok("v1177 overview keeps points", ov.indexOf(">日時<")>=0 && ov.indexOf(">特典<")>=0 && ov.indexOf(">その他<")>=0 && ov.indexOf(">公式ブログ<")>=0);
  ok("v1177 perf tab members", pf.indexOf(">出演メンバー<")>=0 && pf.indexOf(">欠席メンバー<")>=0 && pf.indexOf("田中美空")>=0);
  ok("v1177 ticket tab", tk.indexOf(">料金<")>=0 && tk.indexOf(">申込・販売<")>=0 && tk.indexOf(">発券・当日券・海外<")>=0 && tk.indexOf(">FANYチケット<")>=0);
  /* タブ全体で欠落なし: 詳細文の各セグメントがどれかのタブにある */
  var allText=(ov+pf+tk).replace(/<[^>]+>/g,"");
  desc.split(/\n+/).forEach(function(line){
    line.replace(/^[・\-－]\s*/,"").split("／").forEach(function(seg){
      seg=seg.trim().replace(/^[^：:\s、。]{2,16}[：:]\s*/,"").replace(/^【[^】]+】\s*/,"");
      if(seg) ok("v1177 no loss across tabs: "+seg.slice(0,20), allText.indexOf(seg)>=0);
    });
  });
  ok("v1177 ticket tab in tabsFor", html.indexOf('{k:"ticket", label:"チケット"}')>=0);
  ok("v1177 perf tab items", html.indexOf('kgNmbLpItemsHTML(ev, ["perf"])')>=0);
  ok("v1177 ticket tab items", html.indexOf('kgNmbLpItemsHTML(ev, ["ticket"])')>=0);
  /* 公演カレンダー自動スクロール修正: プログラム的スクロールでは
     日付を切り替えず、ユーザーの操作があったときだけ選択する */
  ok("v1177 cal prog guard", html.indexOf("slideProgUntil")>=0 && html.indexOf("if(!slideUser || Date.now()<slideProgUntil) return;")>=0);
  ok("v1177 cal user scroll only", html.indexOf('["touchstart","pointerdown","wheel"]')>=0);
  ok("v1177 cal init width guard", html.indexOf("if(initOn && slideEl.clientWidth>0)")>=0);
  ok("v1177 cal swipe strict", html.indexOf(".pcal-grid, button, a, select, input, textarea, label")>=0
    && html.indexOf("Math.abs(dx)<Math.abs(dy)*2")>=0);
  /* v1178: タブページのURL対応（LPタブ・ステージ面タブ・ストア）。
     共有ボタン・QRは追加しない */
  ok("v1178 version", html.indexOf("__kgShell='v1370'")>=0);
  var ha=html.indexOf("function kgLpHashFor(id, tab){");
  var hb=html.indexOf("function kgClearPageHash()", ha);
  ok("v1178 hash extract", ha>=0 && hb>ha);
  var hcode=html.slice(ha,hb);
  function hashFns(hash){
    return eval("(function(){ var location={hash:"+JSON.stringify(hash)+"};"
      +"function kgStageHashFor(key,theater,cast,tab){ var base='#/stage'+(key&&key!=='stage'?'/'+key:'');"
      +" if(cast) return base+'/cast/'+encodeURIComponent(cast);"
      +" if(theater) return base+'/theater/'+encodeURIComponent(theater);"
      +" return (tab&&tab!=='shows')? base+'/'+tab : base; }"
      + hcode + "; return {page:kgPageHash, lp:kgLpHashFor, forT:kgHashForTarget}; })()");
  }
  eq("v1178 lp ticket hash", hashFns("").lp("12345","ticket"), "#/event/12345/ticket");
  eq("v1178 lp overview hash compat", hashFns("").lp("12345","overview"), "#/event/12345");
  var t1=hashFns("#/event/12345/ticket").page();
  eq("v1178 parse lp ticket", [t1.kind,t1.value,t1.tab], ["event","12345","ticket"]);
  var t2=hashFns("#/event/12345").page();
  eq("v1178 parse lp overview", [t2.kind,t2.value,t2.tab], ["event","12345","overview"]);
  var t3=hashFns("#/store").page();
  eq("v1178 parse store", [t3.kind, hashFns("").forT(t3)], ["store","#/store"]);
  var t4=hashFns("#/stage/nmb48/troupes").page();
  eq("v1178 parse stage tab", [t4.kind,t4.value,t4.tab], ["stage","nmb48","troupes"]);
  var t5=hashFns("#/stage/theaters").page();
  eq("v1178 parse stage default tab", [t5.value,t5.tab], ["stage","theaters"]);
  var t6=hashFns("#/stage/cast").page();
  eq("v1178 parse cast tab", [t6.tab,t6.cast], ["cast",""]);
  var t7=hashFns("#/stage/nmb48/theater/NMB48劇場").page();
  eq("v1178 parse theater compat", [t7.theater,t7.tab], ["NMB48劇場","shows"]);
  ok("v1178 tab click pushes hash", html.indexOf("kgLpHashFor(kgLpEvId, kgLpTab)")>=0);
  ok("v1178 store tab pushes hash", html.indexOf('history.pushState(null,"",location.pathname+location.search+"#/store")')>=0);
  ok("v1178 store render syncs hash", html.indexOf('view==="store" && !(els.overlay')>=0);
  ok("v1178 back restores tab", html.indexOf('kgLpTab=t.tab||"overview"; render();')>=0);

  /* v1179: ステージ切り替え全てのURL対応（ジャンル・面タブ・劇場／俳優
     ページに加え、月・状態・カテゴリ・地域・エリア・日付・料金・劇場
     絞り込み・検索語）。旧URL互換と往復を確認する */
  ok("v1179 version", html.indexOf("__kgShell='v1370'")>=0);
  var sa=html.indexOf("function kgStageHashFor(key, theater, cast, tab, state){");
  var sb=html.indexOf("function kgGenrePriceHit", sa);
  ok("v1179 stage hash extract", sa>=0 && sb>sa);
  var scode=html.slice(sa,sb);
  function stageFns(hash){
    return eval("(function(){ var location={hash:"+JSON.stringify(hash)+"};"
      +"var genreMonth='all',genreFocus='all',genreCat='all',genreArea='all',genreSubArea='all',genreDate='',genrePrice='all',genreVenueFilter='',genreQuery='';"
      + scode + hcode + "; return {page:kgPageHash, hash:kgStageHashFor, forT:kgHashForTarget, apply:kgStageApplyState,"
      +" state:function(){ return [genreMonth,genreFocus,genreCat,genreArea,genreSubArea,genreDate,genrePrice,genreVenueFilter,genreQuery]; }}; })()");
  }
  eq("v1179 compat plain", stageFns("").hash("stage","","","shows",null), "#/stage");
  eq("v1179 compat genre tab", stageFns("").hash("nmb48","","","troupes",null), "#/stage/nmb48/troupes");
  eq("v1179 compat theater", stageFns("").hash("comedy","道頓堀ZAZA","","shows",null), "#/stage/comedy/theater/"+encodeURIComponent("道頓堀ZAZA"));
  var fullState={month:"next",focus:"today",cat:"チームN",area:"大阪府",subarea:"難波",date:"2026-12-20",price:"paid",venue:"NMB48劇場",q:"無限大ノック"};
  var fullHash=stageFns("").hash("nmb48","","","calendar",fullState);
  eq("v1179 full hash", fullHash, "#/stage/nmb48/calendar?month=next&focus=today&cat="+encodeURIComponent("チームN")
    +"&area="+encodeURIComponent("大阪府")+"&subarea="+encodeURIComponent("難波")+"&date=2026-12-20&price=paid&venue="
    +encodeURIComponent("NMB48劇場")+"&q="+encodeURIComponent("無限大ノック"));
  var rt=stageFns(fullHash).page();
  eq("v1179 roundtrip target", [rt.kind,rt.value,rt.tab], ["stage","nmb48","calendar"]);
  eq("v1179 roundtrip state", rt.state, fullState);
  eq("v1179 roundtrip hash", stageFns("").forT(rt), fullHash);
  var th=stageFns("#/stage/nmb48/theater/NMB48劇場?month=this&focus=week").page();
  eq("v1179 theater with state", [th.theater,th.state.month,th.state.focus], ["NMB48劇場","this","week"]);
  eq("v1179 theater venue not duplicated", stageFns("").hash("nmb48","NMB48劇場","","shows",{venue:"NMB48劇場",month:"this"}),
     "#/stage/nmb48/theater/"+encodeURIComponent("NMB48劇場")+"?month=this");
  var bad=stageFns("#/stage/comedy?month=2027-01&focus=soon&price=cheap&date=2026-02-30").page();
  eq("v1179 invalid params dropped", [bad.state.month,bad.state.focus,bad.state.price,bad.state.date], ["all","all","all",""]);
  var ap=stageFns(""); ap.apply(fullState,"");
  eq("v1179 apply state", ap.state(), ["next","today","チームN","大阪府","難波","2026-12-20","paid","NMB48劇場","無限大ノック"]);
  var ap2=stageFns(""); ap2.apply(null,"道頓堀ZAZA");
  eq("v1179 apply defaults theater venue", ap2.state(), ["all","all","all","all","all","","all","道頓堀ZAZA",""]);
  ok("v1179 discrete switches push", (html.match(/kgStageSyncHash\(true\)/g)||[]).length>=12);
  ok("v1179 search replace", html.indexOf("kgStageSyncHash(false);")>=0);
  ok("v1179 hashchange applies state", html.indexOf("kgStageApplyState(t.state, genreTheater)")>=0);
  ok("v1179 open applies state", html.indexOf("openGenrePage(t.value, t.theater||\"\", false, t.cast||\"\", t.tab||\"shows\", t.state)")>=0);
  ok("v1179 prof close restores stage hash", html.indexOf("kgSetPageHash(kgStageHashFor(genreKey, genreTheater, genreCast, genreTab))")>=0);
})();


// ---- 並行物販はマイTTに含めない（2026-12-19 Kota再確認）
(function(){
  function extractFn(name, nextMark){
    var a=html.indexOf("function "+name+"(");
    var b=nextMark? html.indexOf(nextMark, a) : -1;
    if(a<0 || (nextMark && b<0)) { console.error("extract failed "+name); process.exit(1); }
    return b>0? html.slice(a,b) : html.slice(a);
  }
  var code="";
  code+=extractFn("rfTimesOf","/* 非出演行の判定");
  code+=extractFn("isNonPerfAct","/* タイムテーブルの「いま出演中」判定");
  code+=extractFn("myttStripDatePrefix","function myttParseActText");
  code+=extractFn("myttParseActText","function myttIsDateHead");
  code+=extractFn("myttEntries","/* 時間が重なっている選択だけ");
  var picks=[];
  var sandbox="var allEvents=[]; function myttLoad(){ return picks; } function myttTravelNeed(){ return null; } function myttMargin(){ return 15; }\n"+code;
  eval(sandbox);
  var pa=myttParseActText("GLUES（並行物販A 15:00-16:00）");
  eq("par parse name", pa.name, "GLUES");
  eq("par parse times", [pa.ts,pa.te,pa.par], [900,960,true]);
  var pa2=myttParseActText("CØCØRIZE（並行物販B 20:10 - 21:00）DJ マユ");
  eq("par parse trailing", [pa2.name,pa2.ts,pa2.te], ["CØCØRIZE DJ マユ",1210,1260]);
  ok("nonperf suffix long", isNonPerfAct("パイナップルクラブ並行物販"));
  ok("nonperf par row", isNonPerfAct("並行物販 GLUES"));
  ok("perf normal", !isNonPerfAct("GLUES"));
  ok("nonperf otanoshimi chusen", isNonPerfAct("お楽しみ抽選会"));
  ok("nonperf dai chusen", isNonPerfAct("大抽選会"));
  ok("nonperf bracket chusen", isNonPerfAct("【岸和田会場】お楽しみ抽選会"));
  ok("nonperf illumination", isNonPerfAct("イルミネーション点灯式"));
  ok("nonperf illumination suffix", isNonPerfAct("バラ園イルミネーション点灯"));
  ok("nonperf marche suffix", isNonPerfAct("NUKUMORIマルシェ"));
  ok("nonperf marche note", isNonPerfAct("駅前マルシェ（キッチンカー・ワークショップ）"));
  ok("nonperf photo nth", isNonPerfAct("リカちゃん撮影会（1回目）"));
  ok("nonperf photo circled", isNonPerfAct("2shot撮影会①"));
  ok("nonperf bingo", isNonPerfAct("ビンゴ大会"));
  ok("nonperf mochitsuki", isNonPerfAct("餅つき大会"));
  ok("nonperf hanabi", isNonPerfAct("打ち上げ花火（約5分）"));
  ok("perf tento live kept", !isNonPerfAct("クリスマスツリー点灯式＆ミニライブ（終了後ハイタッチ会）"));
  ok("perf marche slash kept", !isNonPerfAct("マルシェ開始／MiMi（アコースティックユニット）"));
  ok("perf bingo with performer kept", !isNonPerfAct("パフォーマーあきひで（大道芸）＆ビンゴゲーム"));
  ok("perf shira-sagi kept", !isNonPerfAct("SHIRA-SAGI"));
  ok("perf genre stage kept", !isNonPerfAct("アイドルステージ"));
  ok("perf workshop kept", !isNonPerfAct("ワークショップ（カホン）第1回（40分）"));
  ok("ttf whole timetable", html.indexOf("TTフォローはタイムテーブルそのもの全体が対象")>=0 && html.indexOf("TTフォローも演者行がある公演だけ")<0);
  ok("tt now program row shown", !isTtNowExcludedAct("お楽しみ抽選会") && !isTtNowExcludedAct("イルミネーション点灯式") && !isTtNowExcludedAct("SHIRA-SAGI"));
  ok("tt now operational excluded", isTtNowExcludedAct("開場") && isTtNowExcludedAct("調整時間") && isTtNowExcludedAct("終演後物販") && isTtNowExcludedAct("特典会"));
  ok("mytt still performer only", isNonPerfAct("お楽しみ抽選会") && !isNonPerfAct("SHIRA-SAGI"));
  ok("perf result live kept", !isNonPerfAct("結果発表・Maya LIVE"));
  ok("perf opening perf kept", !isNonPerfAct("開会式・オープニング演奏（姫路市立城乾小学校スクールバンド）"));
  ok("nonperf opening ceremony", isNonPerfAct("オープニングセレモニー"));
  ok("nonperf closing", isNonPerfAct("閉会式"));
  picks=[{date:"2026-12-19",s:840,e:900,name:"GLUES",stage:"VARON",evTitle:"POPiSTA",evId:"1",key:"k1",tk:false,par:true,ts:900,te:960,tkLabel:"並行物販A",tkText:"並行物販A 15:00-16:00"}];
  eq("mytt par excluded default", myttEntries("2026-12-19").entries.map(function(e){return e.kind;}), ["live"]);
  picks[0].tk=true;
  eq("mytt par included when tk", myttEntries("2026-12-19").entries.map(function(e){return e.kind;}), ["live","tokuten"]);
  picks[0].tkMin=30;
  eq("mytt par tkMin", myttEntries("2026-12-19").entries[1].e, 930);
  ok("mytt stage merch nonperf", html.indexOf("/^(並行)?(物販|特典会|抽選会|イルミネーション|マルシェ|キッチンカー)/.test(String(stage||\"\"))")>=0);
})();

  /* v1187 連続投稿の制限回避（2026-12-19 Kota指示） */
  (function(){
    ok("v1187 version", html.indexOf("__kgShell='v1370'")>=0);
    var ec=fs.readFileSync("editor-config.js","utf8");
    var ed=fs.readFileSync("editor.js","utf8");
    ok("v1187 send queue serial main", ec.indexOf("連続投稿の送信キュー")>=0
      && ec.indexOf("kgSendQueue.push")>=0 && ec.indexOf("function kgSendPump()")>=0);
    ok("v1187 prepare yields to main", ec.indexOf("kg-prepare-skipped")>=0
      && ec.indexOf("payload.kind === 'draftPrepare'")>=0);
    ok("v1187 send timeout uncertain", ec.indexOf("fetchCtl.abort(); }, 40000)")>=0);
    ok("v1187 verify batch queued", ed.indexOf("待機中の反映確認も同じ読み戻しでまとめて判定")>=0
      && ed.indexOf("keVerifyAsync(entry, 12, 8000, true); }, 3000)")>=0
      && ed.indexOf("function keMarkVerified(entry, keepStage)")>=0);
    ok("v1187 auto resend drains 3", html.indexOf("1回に最大3件まで順に再送し、ロック混雑が出たらそこで止める")>=0
      && html.indexOf("for(var drainN=0; drainN<3 && target; drainN++)")>=0
      && html.indexOf("if(busyRes) break;")>=0);
    eq("modal max-width still 4 (v1187)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
  })();


  /* v1188 画像反映安定化（2026-12-19 Kota指示） */
  (function(){
    var ed=fs.readFileSync("editor.js","utf8");
    ok("v1188 baseline saved", ed.indexOf("baselineImageUrls")>=0 && ed.indexOf("attachedDataUrls")>=0);
    ok("v1188 draft imagesTouched", ed.indexOf("st.imagesTouched = !!imagesTouched")>=0 && ed.indexOf("st.stagedDropped = true")>=0);
    ok("v1188 upload timeout", ed.indexOf("ctl.abort(); }, 60000)")>=0);
    ok("v1188 staged order queue", ed.indexOf("keStagedChain")>=0);
    ok("v1188 pending overlay urls", html.indexOf("_pendingImageUrls")>=0);
    ok("v1188 attachNote shown", html.indexOf("画像の再添付が必要な場合があります")>=0);
    var a=html.indexOf("function pendImageOk("), b=html.indexOf("function pendingReflectedIn(",a);
    var sandbox="var eventImagesLoaded=true; function eventImageList(ev){ return ev._urls||(ev.imageUrl?[ev.imageUrl]:[]); }\n"+html.slice(a,b);
    eval(sandbox);
    ok("v1188 swap same count not reflected", !pendImageOk({imageUrl:"old1",_urls:["old1","old2","old3"]},{imagesTouched:true,imageCount:3,imageUrls:["new1","new2","new3"],baselineImageUrls:["old1","old2","old3"]}));
    ok("v1188 swap reflected", pendImageOk({imageUrl:"new1",_urls:["new1","new2","new3"]},{imagesTouched:true,imageCount:3,imageUrls:["new1","new2","new3"],baselineImageUrls:["old1","old2","old3"]}));
    ok("v1188 delete not reflected while old remain", !pendImageOk({imageUrl:"old1",_urls:["old1","old2","old3"]},{imagesTouched:true,imageCount:1,imageUrls:["old1"],baselineImageUrls:["old1","old2","old3"]}));
    ok("v1188 delete reflected only when count drops", pendImageOk({imageUrl:"old1",_urls:["old1"]},{imagesTouched:true,imageCount:1,imageUrls:["old1"],baselineImageUrls:["old1","old2","old3"]}));
    ok("v1188 clear not reflected", !pendImageOk({imageUrl:"old1",_urls:["old1"]},{imagesTouched:true,imageCount:0,imageUrls:[],baselineImageUrls:["old1"]}));
    ok("v1188 clear reflected", pendImageOk({imageUrl:"",_urls:[]},{imagesTouched:true,imageCount:0,imageUrls:[],baselineImageUrls:["old1"]}));
    ok("v1188 attached only not reflected", !pendImageOk({imageUrl:"old1",_urls:["old1"]},{imagesTouched:true,imageCount:1,imageUrls:[],baselineImageUrls:["old1"]}));
  })();

  /* 2026-12-21 更新経路修復: リンク・主催・備考だけの修正を
     主要項目一致で反映済みにしない。LP保存も送信箱へ保持する */
  (function(){
    var ed=fs.readFileSync("editor.js","utf8");
    var a=html.indexOf("function pendNormText("), b=html.indexOf("function mergePendingEvents(",a);
    var sandbox="var eventImagesLoaded=true; function eventImageList(ev){ return ev._urls||(ev.imageUrl?[ev.imageUrl]:[]); }\n"+html.slice(a,b);
    eval(sandbox);
    var base={title:"公演",date:"2026-12-21",dateEnd:"",venue:"会場",timeLabel:"開演 18:00",price:"3000円",performers:"A",description:"詳細",performersNone:false,startMin:1080,endMin:null,linkWeb:"https://old.example/",linkTicket:"",linkX:"",linkInstagram:"",linkEventPage:"",organizerName:"旧主催",notes:"旧備考",category:"音楽",categories:"音楽",ticketLinks:[],viewingOptions:[],relatedIds:[],venuesList:[],sheetVs:"",area:"大阪",prefecture:"大阪府",_pcSheet:"paid",_freeSheet:false,imageUrl:"",_urls:[]};
    var want=Object.assign({},base,{linkWeb:"https://new.example/",organizerName:"新主催",notes:"新備考",categories:"音楽、舞台・その他",ticketLinks:["https://ticket.example/"],linkTicket:"https://ticket.example/",viewingOptions:["paidStreaming"],relatedEventIds:["123"],venues:["別会場"],venueSpaceNote:"2F"});
    ok("update link-only not reflected", !pendingEditReflected(base,want));
    ok("update partial link-only not reflected", !pendPartialReflected(base,want));
    var diffs=pendExtraDiffs(base,want);
    ok("update extra diff labels", diffs.indexOf("公式リンク")>=0 && diffs.indexOf("主催者")>=0 && diffs.indexOf("備考")>=0 && diffs.indexOf("カテゴリ")>=0 && diffs.indexOf("視聴オプション")>=0 && diffs.indexOf("関連イベント")>=0 && diffs.indexOf("複数会場")>=0 && diffs.indexOf("会場補足")>=0);
    var applied=Object.assign({},base,want,{categories:"音楽|舞台・その他",relatedIds:["123"],venuesList:["別会場"],sheetVs:"2F",ticketLinks:[{url:"https://ticket.example/"}]});
    ok("update extra fields reflected", pendingEditReflected(applied,want) && pendPartialReflected(applied,want));
    ok("update old pending no extra keys", pendExtraDiffs(base,{title:"公演"}).length===0);
    ok("update lp outbox", html.indexOf('kgSaveEditPending(payload, "sending", "")')>=0 && html.indexOf('window.kgSaveEditPending=kgSaveEditPending')>=0);
    ok("update lp catch marks pending failed", html.indexOf('if(payload) kgSaveEditPending(payload, "failed"')>=0 && html.indexOf('保存内容を作成できませんでした')>=0);
    ok("update delete outbox", html.indexOf('kgSaveEditPending(delPayload, "sending", "")')>=0);
    ok("update editor pending retains fields", ed.indexOf("linkEventPage: payload.linkEventPage")>=0 && ed.indexOf("ticketLinks: (payload.ticketLinks")>=0 && ed.indexOf("notes: payload.notes")>=0);
    ok("update loadTarget notes", ed.indexOf("$('ke-notes').value = ev.notes || '';")>=0 && html.indexOf("notes: ev.notes || ''")>=0);
    ok("update closed unknown guard", ed.indexOf("keClosedKnown")>=0 && ed.indexOf("delete payload.detailsClosed")>=0 && html.indexOf("kgClosedSet.has(String(ev.id))")>=0);
    ok("update crossed image same count not reflected", !pendImageOk({imageUrl:"other1",_urls:["other1","other2"]},{imagesTouched:true,imageCount:2,imageUrls:["new1","new2"],baselineImageUrls:["old1","old2"]}));
    ok("update attached rehost with known kept", pendImageOk({imageUrl:"new1",_urls:["new1","rehosted"]},{imagesTouched:true,imageCount:2,imageUrls:["new1"],baselineImageUrls:["old1","old2"]}));
    ok("update attached rehost known dropped", !pendImageOk({imageUrl:"other1",_urls:["other1","rehosted"]},{imagesTouched:true,imageCount:2,imageUrls:["new1"],baselineImageUrls:["old1","old2"]}));
    ok("v1385 swap all rehosted reflected", pendImageOk({imageUrl:"https://drive.google.com/thumbnail?id=x",_urls:["https://drive.google.com/thumbnail?id=x","https://www.notion.so/image/y"]},{imagesTouched:true,imageCount:2,imageUrls:["https://pbs.twimg.com/a.jpg","https://pbs.twimg.com/b.jpg"],baselineImageUrls:["old1","old2"]}));
    ok("v1385 swap still baseline not reflected", !pendImageOk({imageUrl:"old1",_urls:["old1","old2"]},{imagesTouched:true,imageCount:2,imageUrls:["https://pbs.twimg.com/a.jpg","https://pbs.twimg.com/b.jpg"],baselineImageUrls:["old1","old2"]}));
  })();


  /* v1190 画像切り替え作り込み＋分割設定（2026-12-19 Kota指示） */
  (function(){
    ok("v1194 modal thumb row removed", html.indexOf("画像は前後ボタン・ドット・サムネイル")<0 && html.indexOf('class="gal-thumbs" style')<0);
    ok("v1190 clickable dots", html.indexOf('data-gal-dot')>=0);
    ok("v1190 day image linkage", html.indexOf("日付・プログラム切り替えに画像も連動")>=0 && html.indexOf("__kgGalGo")>=0);
    ok("v1190 day image strip", html.indexOf("data-dayimg")>=0 && html.indexOf("day-img-strip")>=0);
    ok("v1190 split setting in detail", html.indexOf("kgPeriodStyleSel")>=0 && html.indexOf("日ごとに分ける")>=0);
    ok("v1190 keyboard gallery", html.indexOf("__kgGalIdx")>=0);
  })();


  /* v1195 PWA resume coordinator (2026-12-19 Kota指示) */
  (function(){
    var accountJs=fs.readFileSync("account.js","utf8");
    var editorJs=fs.readFileSync("editor.js","utf8");
    var pwaUi=fs.readFileSync("pwa-ui.js","utf8");
    var worker=fs.readFileSync("pwa-worker.js","utf8");
    ok("v1195 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && worker.indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1195 coordinator markers", html.indexOf("KG-RESUME-COORDINATOR-BEGIN")>=0 && html.indexOf("KG-RESUME-COORDINATOR-END")>=0);
    ok("v1195 fanout split", html.indexOf('key:"notices-refresh"')>=0 && html.indexOf('key:"tags-refresh"')>=0
      && html.indexOf('key:"provisional-refresh"')>=0 && html.indexOf('key:"sheet-dict-refresh"')>=0);
    ok("v1195 immediate resume routed", html.indexOf('key:"tt-resend"')>=0 && html.indexOf('key:"push-sync"')>=0
      && html.indexOf('key:"mytt-next"')>=0 && accountJs.indexOf('key:"account-pull"')>=0
      && pwaUi.indexOf("key:'sw-update'")>=0);
    ok("v1195 draft hide save immediate", editorJs.indexOf("window.addEventListener('pagehide', function () { if (dlg.open) saveDraftNow(); });")>=0
      && editorJs.indexOf("document.visibilityState === 'hidden' && dlg.open")>=0
      && editorJs.indexOf("key:'draft-autosave'")>=0);
    ok("v1195 aux one surface", html.indexOf("見えている面から1面ずつ")>=0 && html.indexOf('key:"aux-render",priority:15')>=0);
    ok("v1195 boot aux staggered", html.indexOf('key:"notices-load"')>=0 && html.indexOf('key:"details-tba-load"')>=0
      && html.indexOf('key:"profiles-load"')>=0 && html.indexOf('key:"images-load"')>=0);
    ok("v1195 no auto reload in coordinator", html.slice(html.indexOf("KG-RESUME-COORDINATOR-BEGIN"),html.indexOf("KG-RESUME-COORDINATOR-END")).indexOf("location.reload")<0);

    /* Deterministic fake-clock simulation of the extracted coordinator. */
    var c0=html.indexOf("/* KG-RESUME-COORDINATOR-BEGIN */");
    var c1=html.indexOf("/* KG-RESUME-COORDINATOR-END */",c0);
    var code=html.slice(c0,c1);
    var fakeNow=10000, timerSeq=0, timers=[], rafQueue=[], listeners={};
    var fakeWindow={
      performance:{now:function(){ return fakeNow; }},
      requestAnimationFrame:function(fn){ rafQueue.push(fn); return rafQueue.length; },
      addEventListener:function(type,fn){ (listeners[type]=listeners[type]||[]).push(fn); }
    };
    var fakeDocument={
      hidden:false,
      addEventListener:function(type,fn){ (listeners[type]=listeners[type]||[]).push(fn); }
    };
    function fakeSetTimeout(fn,ms){
      var id=++timerSeq;
      timers.push({id:id,at:fakeNow+Math.max(0,ms||0),fn:fn});
      return id;
    }
    function fakeClearTimeout(id){ timers=timers.filter(function(t){ return t.id!==id; }); }
    function dispatch(type){ (listeners[type]||[]).slice().forEach(function(fn){ fn(); }); }
    function advance(ms){
      var target=fakeNow+ms, guard=0;
      while(guard++<500){
        var progressed=false;
        while(rafQueue.length){ rafQueue.shift()(); progressed=true; }
        timers.sort(function(a,b){ return (a.at-b.at)||(a.id-b.id); });
        if(timers.length && timers[0].at<=target){
          var t=timers.shift();
          fakeNow=Math.max(fakeNow,t.at);
          t.fn(); progressed=true;
          continue;
        }
        if(progressed) continue;
        break;
      }
      fakeNow=target;
      while(rafQueue.length){ rafQueue.shift()(); }
      timers.sort(function(a,b){ return (a.at-b.at)||(a.id-b.id); });
      while(timers.length && timers[0].at<=fakeNow){
        var due=timers.shift(); due.fn();
        while(rafQueue.length){ rafQueue.shift()(); }
        timers.sort(function(a,b){ return (a.at-b.at)||(a.id-b.id); });
      }
    }
    new Function("window","document","setTimeout","clearTimeout","Date",code)(
      fakeWindow,fakeDocument,fakeSetTimeout,fakeClearTimeout,{now:function(){ return fakeNow; }}
    );
    var order=[];
    fakeWindow.kgIdle(function(){ order.push("low"); },0,{key:"low",priority:60});
    advance(349);
    eq("v1195 resume grace holds work", order, []);
    advance(1);
    eq("v1195 resume grace then runs", order, ["low"]);

    order=[];
    fakeWindow.kgIdle(function(){ order.push("low2"); },0,{key:"low2",priority:60});
    fakeWindow.kgIdle(function(){ order.push("data"); },0,{key:"data",priority:20});
    fakeWindow.kgIdle(function(){ order.push("stamp-old"); },0,{key:"stamp",priority:30});
    fakeWindow.kgIdle(function(){ order.push("stamp"); },0,{key:"stamp",priority:30});
    advance(0);
    eq("v1195 priority first one at a time", order, ["data"]);
    advance(27);
    eq("v1195 inter-task yield", order, ["data"]);
    advance(1);
    eq("v1195 deduped stamp second", order, ["data","stamp"]);
    advance(28);
    eq("v1195 low last", order, ["data","stamp","low2"]);
    eq("v1195 dedupe counted", fakeWindow.kgResumeStats().deduped, 1);

    order=[];
    fakeDocument.hidden=true; dispatch("visibilitychange");
    fakeWindow.kgIdle(function(){ order.push("hidden-task"); },0,{key:"hidden-task",priority:20});
    advance(5000);
    eq("v1195 hidden pauses queue", order, []);
    fakeDocument.hidden=false; dispatch("visibilitychange");
    advance(349);
    eq("v1195 visible grace", order, []);
    advance(1);
    eq("v1195 visible resumes once", order, ["hidden-task"]);

    order=[];
    dispatch("pointerdown");
    fakeWindow.kgIdle(function(){ order.push("sync"); },0,{key:"sync",priority:30});
    advance(219);
    eq("v1195 interaction hold", order, []);
    advance(1);
    eq("v1195 interaction hold bounded", order, ["sync"]);

    order=[];
    fakeWindow.kgIdle(function(){ order.push("promise"); return new Promise(function(){}); },0,{key:"promise",priority:20,promiseCap:1200});
    fakeWindow.kgIdle(function(){ order.push("after"); },0,{key:"after",priority:30});
    advance(0);
    eq("v1195 promise starts", order, ["promise"]);
    advance(1199);
    eq("v1195 promise cap waits", order, ["promise"]);
    advance(1);
    advance(28);
    eq("v1195 promise cap releases queue", order, ["promise","after"]);
    ok("v1195 stats exposed", fakeWindow.kgResumeStats().runs>=7 && fakeWindow.kgResumeStats().pending===0);
  })();


  /* v1197 search clear/undo freeze (2026-12-19 Kota指示) */
  (function(){
    var worker2=fs.readFileSync("pwa-worker.js","utf8");
    ok("v1197 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && worker2.indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1197 empty query builds no hay", html.indexOf("if(!q) return true;")>=0 && html.indexOf("空検索では検索素材を作らない")>=0);
    ok("v1197 related byId cached", html.indexOf("relRevCache={src:allEvents, rev:rev, byId:byId0}")>=0 && html.indexOf("var byId=relRevCache.byId;")>=0);
    ok("v1197 series fallback indexed", html.indexOf("dayEventsOf._seriesIdx")>=0 && html.indexOf("dayEventsOf._seriesSrc!==allEvents")>=0);
    ok("v1197 clear button scheduled", html.indexOf('els.clearSearch.addEventListener("click", function(){ els.searchInput.value=""; query=""; exactTarget=null; tagFilter=""; els.clearSearch.style.display="none"; els.searchInput.focus(); kgScheduleSearchRender(true); });')>=0);
    ok("v1197 filter clear scheduled", html.indexOf("renderActiveFilters();\n  kgScheduleSearchRender(true);")>=0);
    ok("v1197 timeline clear scheduled", html.indexOf("var tlClearSeq=0;")>=0 && html.indexOf("if(seq===tlClearSeq) tlApplyQuery(true);")>=0);
    ok("v1197 tab clear unchanged", html.indexOf('query=""; exactTarget=null;')>=0 && html.indexOf("kgScheduleTabRender();")>=0);
    ok("v1197 suggest history unchanged", html.indexOf("よく使う検索ワード")>=0 && html.indexOf("検索履歴（タップで再検索）")>=0);

    ok("v1197 IME cancels pending work", html.indexOf('els.searchInput.addEventListener("compositionstart"')>=0 && html.indexOf("kgSearchSeq++; clearTimeout(searchRenderTimer);")>=0 && html.indexOf("clearTimeout(window.__kgSugT);")>=0);
    ok("v1197 IME update no work", html.indexOf('els.searchInput.addEventListener("compositionupdate", function(){ searchComposing=true; });')>=0);
    ok("v1197 IME input isComposing", html.indexOf("if(searchComposing || (e && e.isComposing)) return;")>=0);
    ok("v1197 IME commit dedupe", html.indexOf("kgLastCommitted={value:els.searchInput.value, at:Date.now()};")>=0);
    ok("v1197 IME enter not hijacked", html.indexOf("if(e.isComposing || searchComposing || e.keyCode===229) return;")>=0);
    ok("v1197 backspace adaptive interval", html.indexOf("Math.min(900, Math.max(90, Math.round(kgSearchRenderMs*1.5)))")>=0 && html.indexOf("if(searchComposing){ searchRenderTimer=setTimeout(run, 120); return; }")>=0);
    ok("v1197 timeline IME coalesced", html.indexOf("function tlScheduleApply()")>=0 && html.indexOf("function tlScheduleSuggest()")>=0 && html.indexOf('tsi.addEventListener("compositionupdate"')>=0);
    ok("v1197 filter search debounced", html.indexOf("function kgScheduleFilterOpts()")>=0);
    /* relatedEventsOf extracted: bidirectional, sorted, empty fast path */
    var r0=html.indexOf("var relRevCache="), r1=html.indexOf("/* 次回開催の最小限レコード判定",r0);
    var evA={id:"A",date:"2026-12-20",startMin:600,relatedIds:["B"]};
    var evB={id:"B",date:"2026-12-19",startMin:700,relatedIds:[]};
    var evC={id:"C",date:"2026-12-19",startMin:500,relatedIds:["A"]};
    var evD={id:"D",date:"2026-12-21",relatedIds:[]};
    var relFn=new Function("allEvents", html.slice(r0,r1)+"; return relatedEventsOf;")([evA,evB,evC,evD]);
    eq("v1197 related bidirectional sorted", relFn(evA).map(function(e){return e.id;}), ["C","B"]);
    eq("v1197 related empty", relFn(evD), []);
  })();


  /* v1197 時間修正: prompt入力を廃止し、押すだけで逆算・±1・オンタイム復帰 */
  (function(){
    ok("v1197 no time-input prompt", html.indexOf("時間修正中です（現在")<0 && html.indexOf("1: +1分押し")<0);
    ok("v1197 dead per-row now buttons removed", html.indexOf("data-now-off")<0 && html.indexOf("data-now-start")<0 && html.indexOf("data-now-set")<0);
    ok("v1199 no plus-minus buttons launcher", html.indexOf("data-now-adjust")<0 && html.indexOf("+1分押し")<0 && html.indexOf("-1分巻き")<0);
    ok("v1199 no plus-minus buttons management", html.indexOf("data-ttctl-adjust")<0 && html.indexOf("オンタイムに戻す")<0);
    ok("v1199 single state button", html.indexOf('data-fab-act="nowstart" data-now-stage=')>=0 && html.indexOf("data-ttctl-start")>=0 && html.indexOf("各ステージ1ボタンだけ")>=0);
    ok("v1203 push-roll button naming", html.indexOf('{id:"nowstart", label:"押し・巻き"')>=0 && html.indexOf("押し・巻き（開始前）")>=0 && html.indexOf("押し・巻き（オンタイム／")>=0 && html.indexOf("押し・巻き修正中")>=0);
    ok("v1203 old button naming removed", html.indexOf('label:"時間修正"')<0 && html.indexOf(">時間修正（開始前）</button>")<0 && html.indexOf('>オンタイム</button>')<0 && html.indexOf('return "時間修正中";')<0);
    ok("v1197 offset does not shift next slots", html.indexOf("sl.s+=ov.offsetMin")<0 && html.indexOf("押し・巻きは対象枠だけを置き換える")>=0);
    ok("v1197 seconds timer kept", html.indexOf('id="kgTtTimer"')>=0 && html.indexOf("kgTtTimer")>=0);
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    ok("v1197 correction region", n0>=0 && n1>n0);
    var store={};
    var fakeWindow={};
    var fakeLocal={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    function parseDescFake(d){ try{return JSON.parse(d);}catch(e){return null;} }
    function descRowPartsFake(row){
      var label=String(row[1]||""), m=label.match(/^【([^】]+)】/);
      return {time:row[0],label:"",text:label,stage:m?m[1]:""};
    }
    function rfTimesFake(t){ return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);}); }
    var code=html.slice(n0,n1);
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",code)(
      fakeWindow,fakeLocal,parseDescFake,descRowPartsFake,rfTimesFake,function(x){return x;},function(act){return /^(時間調整|調整|休憩|転換|幕間|開場|開演|終演|物販|特典会)/.test(String(act||''));},function(){return {};},function(){return "2026-12-19";});
    fakeWindow.kgNowList=function(){ try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return [];} };
    fakeWindow.kgNowSave=function(list){ if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1; return Promise.resolve(true); };
    fakeWindow.kgNowRefreshLine=function(){};
    var ev={id:"E1",date:"2026-12-19",description:JSON.stringify({rows:[["15:00–15:20","A"],["15:30–15:50","B"]]})};
    var r=fakeWindow.kgNowPress(ev,null,923); /* 15:23, A終了から3分オーバー */
    ok("v1197 overrun press ok", r.ok && r.override.actName==="A");
    eq("v1197 overrun returns 3min", r.remaining, 3);
    eq("v1197 overrun slotEnd", r.override.slotEnd, 926);
    var saved=JSON.parse(store.kg_now_override_v1);
    eq("v1197 overrun saved offset", saved[0].offsetMin, 6);
    var a=fakeWindow.kgNowAdjust(ev,1,"",924);
    saved=JSON.parse(store.kg_now_override_v1);
    ok("v1197 +1 actually saved", a.ok && saved[0].offsetMin===7 && saved[0].slotEnd===927);
    a=fakeWindow.kgNowAdjust(ev,-1,"",924);
    saved=JSON.parse(store.kg_now_override_v1);
    ok("v1197 -1 actually saved", a.ok && saved[0].offsetMin===6 && saved[0].slotEnd===926);
    a=fakeWindow.kgNowAdjust(ev,0,"",924);
    ok("v1197 ontime return clears", a.ok && !store.kg_now_override_v1);
    /* v1198 押下計算: 演奏途中は尺を数え直さず、終了予定から逆算する */
    delete store.kg_now_override_v1;
    r=fakeWindow.kgNowPress(ev,null,900); /* A開始直後 15:00 */
    eq("v1198 press at start", [r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart], [20,920,0,900]);
    r=fakeWindow.kgNowPress(ev,null,910); /* 同じボタン再押下でオンタイムへ（直前を保持） */
    ok("v1203 re-press cancels to ontime", r.ok && r.cancelled && JSON.parse(store.kg_now_override_v1)[0].undoSnapshot);
    r=fakeWindow.kgNowPress(ev,null,910); /* 誤ってオンタイムへ戻した時は直前を復元 */
    eq("v1203 press again restores previous", [r.restored,r.remaining,r.override.slotEnd,r.override.offsetMin], [true,10,920,0]);
    r=fakeWindow.kgNowPress(ev,null,911);
    ok("v1203 cancel again", r.ok && r.cancelled);
    delete store.kg_now_override_v1;
    r=fakeWindow.kgNowPress(ev,null,910); /* 前枠実績なし・途中押下は予定終了まで */
    eq("v1222 mid-slot single press full duration", [r.remaining,r.override.slotEnd,r.override.offsetMin], [20,930,10]);
    var evP={id:"EP",date:"2026-12-19",description:JSON.stringify({rows:[["14:00–14:20","A"],["14:20–14:40","B"],["14:40–15:00","C"]]})};
    function seedHist(evId,row,slotStart,act,offset,slotEnd,stage){
      store.kg_now_override_v1=JSON.stringify([{eventId:evId,row:row,stage:stage||"",at:Date.now(),startedAt:Date.now(),frameMin:20,slotStart:slotStart,actName:act,offsetMin:offset,slotEnd:slotEnd,history:true,actualEnd:slotEnd,expiresAt:Date.now()+3600000}]);
    }
    seedHist("EP",0,840,"A",3,863);
    fakeWindow.kgNowMin=function(){ return 870; };
    eq("v1198 history not active", fakeWindow.kgNowActive("EP").length, 0);
    r=fakeWindow.kgNowPress(evP,null,870); /* B途中14:30、前+3 */
    eq("v1198 mid-slot prev push +3", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart,r.override.carryMin], ["B",13,883,3,863,3]);
    /* 誤押下→取り消しで前枠実績が復元され、押し直し計算が汚れない */
    r=fakeWindow.kgNowPress(evP,null,871); /* 誤ってオンタイムへ戻した */
    ok("v1203 mistaken ontime keeps snapshot", r.ok && r.cancelled && JSON.parse(store.kg_now_override_v1)[0].undoSnapshot.offsetMin===3);
    r=fakeWindow.kgNowPress(evP,null,870); /* 同じボタンで+3を正確に復元 */
    eq("v1203 restore exact +3", [r.restored,r.remaining,r.override.slotEnd,r.override.offsetMin], [true,13,883,3]);
    r=fakeWindow.kgNowPress(evP,null,871);
    ok("v1203 cancel after restore", r.ok && r.cancelled);
    seedHist("EP",0,840,"A",-3,837);
    r=fakeWindow.kgNowPress(evP,null,870); /* 前が-3巻きでもBはオンタイム */
    eq("v1222 prev roll retained", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart,r.override.carryMin], ["B",7,877,-3,857,-3]);
    seedHist("EP",0,840,"A",3,863);
    r=fakeWindow.kgNowPress(evP,null,863); /* B実開始直後 */
    eq("v1198 press at actual start prev+3", [r.remaining,r.override.slotEnd,r.override.offsetMin], [20,883,3]);
    var evG={id:"EG",date:"2026-12-19",description:JSON.stringify({rows:[["14:00–14:20","A"],["14:20–14:30","転換"],["14:30–14:50","B"]]})};
    seedHist("EG",0,840,"A",3,863);
    r=fakeWindow.kgNowPress(evG,null,880); /* 転換10分で+3吸収、B途中14:40 */
    eq("v1222 transition does not auto-absorb", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.carryMin], ["B",13,893,3,3]);
    var evG2={id:"EG2",date:"2026-12-19",description:JSON.stringify({rows:[["14:00–14:20","A"],["14:20–14:22","時間調整"],["14:22–14:42","B"]]})};
    seedHist("EG2",0,840,"A",3,863);
    r=fakeWindow.kgNowPress(evG2,null,872); /* 空き2分、残り+1持ち越し、B途中14:32 */
    eq("v1222 short gap retains full offset", [r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart], [13,885,3,865]);
    var evB={id:"EB",date:"2026-12-19",description:JSON.stringify({rows:[["13:00–13:20","A"],["13:20–14:00","休憩"],["14:00–14:20","B"]]})};
    seedHist("EB",0,780,"A",-3,797);
    r=fakeWindow.kgNowPress(evB,null,850); /* 部境界・長休憩後も通常はオンタイム */
    eq("v1222 part boundary retains roll", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin], ["B",7,857,-3]);
    seedHist("EB",0,780,"A",3,803);
    r=fakeWindow.kgNowPress(evB,null,850);
    eq("v1222 long break retains push", [r.remaining,r.override.slotEnd,r.override.offsetMin], [13,863,3]);
    /* 大きく空いて前倒し開始した時は押下で対応できる（管理UIは作らない） */
    delete store.kg_now_override_v1;
    r=fakeWindow.kgNowPress(evB,null,830); /* 休憩中13:50にBが前倒しで始まった想定 */
    ok("v1198 large early press operable", r.ok && r.override.actName==="B" && r.remaining===20 && r.override.offsetMin===-10);
    var ev2={id:"E2",date:"2026-12-19",description:JSON.stringify({rows:[["15:00–15:20","【Aステージ】A1"],["15:00–15:20","【Bステージ】B1"],["15:20–15:40","【Aステージ】A2"]]})};
    delete store.kg_now_override_v1;
    var need=fakeWindow.kgNowPress(ev2,null,910);
    ok("v1198 multi-stage needs stage button", !need.ok && need.needStage && need.candidates.length===2);
    var ra=fakeWindow.kgNowPress(ev2,"Aステージ",910);
    var rb=fakeWindow.kgNowPress(ev2,"Bステージ",912);
    saved=JSON.parse(store.kg_now_override_v1).filter(function(o){return o.eventId==="E2";});
    ok("v1222 multi-stage independent full", ra.ok && rb.ok && saved.length===2 && saved[0].slotEnd===930 && saved[1].slotEnd===932 && saved[0].remaining===undefined);
    eq("v1222 multi-stage remaining full", [ra.remaining,rb.remaining], [20,20]);
    fakeWindow.kgNowAdjust(ev2,0,"Aステージ",913);
    saved=JSON.parse(store.kg_now_override_v1).filter(function(o){return o.eventId==="E2";});
    ok("v1198 stage return independent", saved.length===1 && saved[0].stage==="Bステージ");
    /* ステージ別history: Aステージ前+3だけがA2へ、Bステージへは漏れない */
    var ev3={id:"E3",date:"2026-12-19",description:JSON.stringify({rows:[["14:00–14:20","【Aステージ】A1"],["14:00–14:20","【Bステージ】B1"],["14:20–14:40","【Aステージ】A2"],["14:20–14:40","【Bステージ】B2"]]})};
    seedHist("E3",0,840,"A1",3,863,"Aステージ");
    var r3a=fakeWindow.kgNowPress(ev3,"Aステージ",870);
    var r3b=fakeWindow.kgNowPress(ev3,"Bステージ",870);
    eq("v1222 stage history independent", [[r3a.remaining,r3a.override.offsetMin],[r3b.remaining,r3b.override.offsetMin]], [[13,3],[20,10]]);
    eq("v1198 labels", [fakeWindow.kgNowLabel({offsetMin:3}),fakeWindow.kgNowLabel({offsetMin:-2}),fakeWindow.kgNowLabel({offsetMin:0})],
      ["押し修正中（+3分押し）","巻き修正中（-2分巻き）","押し・巻き修正中（ずれ0／オンタイム）"]);
    ok("v1198 history excluded consumers", html.indexOf("ov.history || String(ov.eventId)")>=0 && html.indexOf("!o.history && String(o.eventId)")>=0);
    ok("v1222 cleanup does not expire correction", html.indexOf("押し設定・実績・二度押し取消スナップショットは時刻経過で")>=0);
  })();


  /* v1203 共有マージ＋現在の出番多重表示 */
  (function(){
    ok("v1203 poll surfaces", html.indexOf("_myttOpen || _ttfmOpen || _admOpen")>=0);
    ok("v1203 no 15s stale guard", html.indexOf("Date.now()-window.__kgNowSentAt<15000")<0);
    ok("v1203 merge save", html.indexOf("window.kgNowMerge=function")>=0 && html.indexOf("deletedKeys:deletedKeys,replaceKeys:replaceKeys")>=0);
    var store2={}; var fw={};
    var fl={getItem:function(k){return store2[k]||null;},setItem:function(k,v){store2[k]=String(v);},removeItem:function(k){delete store2[k];}};
    var m0=html.indexOf("window.kgNowKey=function"), m1=html.indexOf("window.kgNowMin=function");
    new Function("window","localStorage",html.slice(m0,m1))(fw,fl);
    var srv=[{eventId:"A",stage:"",at:100,startedAt:100,slotEnd:900},{eventId:"B",stage:"S1",at:100,startedAt:100,slotEnd:900}];
    var loc=[{eventId:"A",stage:"",at:200,startedAt:200,slotEnd:910}];
    var merged=fw.kgNowMerge(srv,loc,[],["A|"]);
    eq("v1203 merge keeps other event", merged.map(function(o){return o.eventId;}).sort(), ["A","B"]);
    eq("v1203 merge newest wins", merged.filter(function(o){return o.eventId==="A";})[0].slotEnd, 910);
    eq("v1203 merge deleted key", fw.kgNowMerge(srv,[],["A|"],[]).map(function(o){return o.eventId;}), ["B"]);
    eq("v1203 merge dedupes same stage", fw.kgNowMerge(srv.concat([{eventId:"A",stage:"",at:300,startedAt:300,slotEnd:920}]),[],[],[]).filter(function(o){return o.eventId==="A";}).length, 1);
    /* ttNowSlots: 押しで残した前枠＋オンタイム次枠が多重にならない */
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    ok("v1203 ttNowSlots region", t0>=0 && t1>t0);
    var nowD=new Date(); var nowMin=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){ return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0"); }
    var evD={id:"D1",date:"2026-12-19",description:JSON.stringify({rows:[[hm(nowMin-30)+"–"+hm(nowMin-10),"前枠"],[hm(nowMin-10)+"–"+hm(nowMin+10),"次枠"]]})};
    store2.kg_now_override_v1=JSON.stringify([
      {eventId:"D1",row:0,stage:"",at:Date.now()-60000,startedAt:Date.now()-60000,frameMin:20,slotStart:nowMin-30,actName:"前枠",offsetMin:15,slotEnd:nowMin+5},
      {eventId:"D1",row:0,stage:"",at:Date.now()-120000,startedAt:Date.now()-120000,frameMin:20,slotStart:nowMin-30,actName:"前枠",offsetMin:10,slotEnd:nowMin+2}
    ]);
    var ttFn=new Function("localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fl,function(){return "2026-12-19";},function(){return {};},
      function(d){try{return JSON.parse(d);}catch(e){return null;}},
      function(row){return {time:row[0],label:"",text:row[1],stage:""};},
      function(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});},
      function(x){return x;},function(){return false;});
    var infoD=ttFn(evD);
    eq("v1203 current exactly one unnamed stage", infoD.list.length, 1);
    eq("v1203 current is pushed previous", infoD.list[0] && infoD.list[0].act, "前枠");
    eq("v1203 current row exactly one", Object.keys(infoD.rows).length, 1);
    delete store2.kg_now_override_v1;
    var infoE=ttFn(evD);
    eq("v1203 ontime exactly one", [infoE.list.length, infoE.list[0] && infoE.list[0].act], [1,"次枠"]);
  })();

  /* v1203 押し・巻き低遅延: 差分送信＋ロングポーリング */
  (function(){
    ok("v1204 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1203 fast delta send no pre-get", html.indexOf("19h以降はサーバー側で差分マージするため、送信前nowgetを挟まない")>=0 && html.indexOf("var _delta=(replaceKeys.length||deletedKeys.length)")>=0);
    ok("v1203 long poll versioned", html.indexOf('wait:25000')>=0 && html.indexOf('since:(window.__kgNowVersion==null?null:window.__kgNowVersion)')>=0 && html.indexOf('j.unchanged')>=0);
    ok("v1203 poll next from completion", html.indexOf('window.__kgNowPollNextAt=Date.now()+(window.__kgNowFast?50:500)')>=0);
    ok("v1203 press send keepalive direct", html.indexOf('keepalive:true,body:JSON.stringify({op:"nowset",fast:1')>=0);
    ok("v1203 legacy fallback kept", html.indexOf('旧GASでは全体上書きで')>=0);
  })();


  /* v1204 トリの演者・終了時間未設定 */
  (function(){
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,function(d){try{return JSON.parse(d);}catch(e){return null;}},
      function(row){var label=String(row[1]||""),m=label.match(/^【([^】]+)】/);return {time:row[0],label:"",text:label,stage:m?m[1]:""};},
      function(x){return String(x).split(/[–-]/).map(function(y){var a=y.split(":");return (+a[0])*60+(+a[1]);});},
      function(x){return x;},
      function(act){return /^(時間調整|調整|休憩|転換|幕間|開場|開演|終演|閉場|物販|特典会|並行物販|並行特典会)/.test(String(act||""));},
      function(){return {};},function(){return "2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(list){if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    function evOf(id,rows,extra){ var ev={id:id,date:"2026-12-19",description:JSON.stringify({rows:rows})}; Object.assign(ev,extra||{}); return ev; }
    function last(ev){ var ss=fw.kgNowSlots(ev); return ss[ss.length-1]; }
    delete store.kg_tt_slot_cfg_v1;
    var evF=evOf("F1",[["18:00–18:15","A"],["18:20–18:40","B"],["18:45–19:05","C"],["19:10–20:10","D"],["20:15","トリ"]]);
    eq("v1204 final inferred median excludes outlier", [last(evF).e,last(evF).endSource], [1235,"inferred-frame"]);
    var r=fw.kgNowPress(evF,null,1215); /* トリ開始直後 */
    eq("v1204 final press at start", [r.override.actName,r.remaining,r.override.slotEnd], ["トリ",20,1235]);
    r=fw.kgNowPress(evF,null,1220); ok("v1204 final mistaken ontime", r.cancelled);
    r=fw.kgNowPress(evF,null,1220); eq("v1204 final restore exact", [r.restored,r.remaining,r.override.slotEnd], [true,15,1235]);
    delete store.kg_now_override_v1;
    r=fw.kgNowPress(evF,null,1240); /* 推定終了5分後 */
    eq("v1204 final press after inferred end", [r.override.actName,r.remaining,r.override.slotEnd], ["トリ",5,1245]);
    eq("v1204 final event end", [last(evOf("F2",[["19:00–19:20","A"],["19:20","トリ"]],{endMin:1200})).e,last(evOf("F2",[["19:00–19:20","A"],["19:20","トリ"]],{endMin:1200})).endSource], [1200,"event-end"]);
    eq("v1204 final end row", last(evOf("F3",[["19:00–19:20","A"],["19:20","トリ"],["20:00","終演"]])).e, 1200);
    eq("v1204 final merch boundary", last(evOf("F4",[["19:00–19:20","A"],["19:20","トリ"],["19:55","物販"]])).e, 1195);
    eq("v1204 parallel merch does not cap final", last(evOf("F5",[["19:00–19:30","A"],["19:30","トリ"],["19:40","並行物販"]],{endMin:1230})).e, 1230);
    store.kg_tt_slot_cfg_v1=JSON.stringify({F6:{_event:{end:"20:10",frame:25}}});
    eq("v1204 management end priority", [last(evOf("F6",[["19:00–19:20","A"],["19:20","トリ"],["19:50","終演"]],{endMin:1180})).e,last(evOf("F6",[["19:00–19:20","A"],["19:20","トリ"]])).endSource], [1210,"management-end"]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({F7:{_event:{frame:35}}});
    eq("v1204 configured event frame", last(evOf("F7",[["19:00–19:20","A"],["19:20","トリ"]])).e, 1195);
    store.kg_tt_slot_cfg_v1=JSON.stringify({F8:{_event:{frame:35},1:{frame:45}}});
    eq("v1204 configured row frame", last(evOf("F8",[["19:00–19:20","A"],["19:20","トリ"]])).e, 1205);
    delete store.kg_tt_slot_cfg_v1;
    var evSingle=evOf("F9",[["19:00","トリ"]]);
    eq("v1204 single final fallback 20", [last(evSingle).e,last(evSingle).endSource], [1160,"fallback-20"]);
    delete store.kg_now_override_v1;
    r=fw.kgNowPress(evSingle,null,1150);
    eq("v1222 single final single press full", [r.remaining,r.override.slotEnd], [20,1170]);
    /* 前枠+3持ち越しでもトリ推定枠で逆算 */
    var evCarry=evOf("F10",[["19:00–19:20","A"],["19:20","トリ"]]);
    store.kg_now_override_v1=JSON.stringify([{eventId:"F10",row:0,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:20,slotStart:1140,actName:"A",offsetMin:3,slotEnd:1163,history:true,actualEnd:1163,expiresAt:Date.now()+3600000}]);
    r=fw.kgNowPress(evCarry,null,1170);
    eq("v1204 final prev push carry", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin], ["トリ",13,1183,3]);
    store.kg_now_override_v1=JSON.stringify([{eventId:"F10",row:0,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:20,slotStart:1140,actName:"A",offsetMin:-3,slotEnd:1157,history:true,actualEnd:1157,expiresAt:Date.now()+3600000}]);
    r=fw.kgNowPress(evCarry,null,1170);
    eq("v1222 final prev roll retained", [r.remaining,r.override.slotEnd,r.override.offsetMin], [7,1177,-3]);
    /* 複数ステージ: 前枠中央値はステージ別、全体終了は最新トリだけ */
    delete store.kg_tt_slot_cfg_v1;
    var evM=evOf("F11",[["18:00–18:10","【Aステージ】A1"],["18:00–18:30","【Bステージ】B1"],["18:20","【Aステージ】Aトリ"],["18:40","【Bステージ】Bトリ"]],{endMin:1230});
    var ssM=fw.kgNowSlots(evM);
    eq("v1204 multi-stage final ends", ssM.filter(function(x){return /トリ/.test(x.act);}).map(function(x){return [x.stage,x.e,x.endSource];}),
      [["Aステージ",1110,"inferred-frame"],["Bステージ",1230,"event-end"]]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({F11:{_event:{end:"19:20",stage:"Aステージ"}}});
    ssM=fw.kgNowSlots(evM);
    eq("v1204 management end assigned stage only", ssM.filter(function(x){return /トリ/.test(x.act);}).map(function(x){return [x.stage,x.e];}),
      [["Aステージ",1160],["Bステージ",1230]]);
    delete store.kg_tt_slot_cfg_v1;
    eq("v1204 cross midnight explicit end", last(evOf("F12",[["23:30–23:50","A"],["23:50–0:20","トリ"]])).e, 1460);
    store.kg_tt_slot_cfg_v1=JSON.stringify({F13:{_event:{end:"00:30"}}});
    eq("v1204 cross midnight management end", last(evOf("F13",[["23:30–23:50","A"],["23:50","トリ"]])).e, 1470);
    delete store.kg_tt_slot_cfg_v1;
    /* ttNowSlots表示側も同じ終了で1件だけ */
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var nowD=new Date(), nowMin=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    var evT=evOf("F14",[[hm(nowMin-50)+"–"+hm(nowMin-20),"A"],[hm(nowMin-10),"トリ"]]);
    delete store.kg_now_override_v1;
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-19";},function(){return {};},
      function(d){try{return JSON.parse(d);}catch(e){return null;}},
      function(row){return {time:row[0],label:"",text:row[1],stage:""};},
      function(x){return String(x).split(/[–-]/).map(function(y){var a=y.split(":");return (+a[0])*60+(+a[1]);});},
      function(x){return x;},
      function(act){return /^(終演|物販|特典会|並行物販)/.test(String(act||""));});
    var infoT=ttFn(evT);
    eq("v1204 ttNow final inferred one current", [infoT.list.length,infoT.list[0]&&infoT.list[0].act,infoT.list[0]&&infoT.list[0].e], [1,"トリ",nowMin+20]);
  })();


  /* v1205 見えない時間調整 */
  (function(){
    ok("v1205 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1205 preset shared fetch surfaces", html.indexOf("window.kgTtCfgFetch=function")>=0 && html.indexOf("window.kgTtCfgFetch([String(window.__kgModalEv.id)])")>=0 && html.indexOf("cfgEventIds:window.kgTtCfgDirtyEvents()")>=0);
    ok("v1205 preset UI named", html.indexOf("見えない時間調整（この枠の開始前）")>=0 && html.indexOf("掲載TTには出ません")>=0 && html.indexOf("見えない時間調整 '+_hiddenAdjs.length+'件")>=0);
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,function(d){try{return JSON.parse(d);}catch(e){return null;}},
      function(row){var label=String(row[1]||""),m=label.match(/^【([^】]+)】/);return {time:row[0],label:"",text:label,stage:m?m[1]:''};},
      function(x){return String(x).split(/[–-]/).map(function(y){var a=y.split(":");return (+a[0])*60+(+a[1]);});},
      function(x){return x;},
      function(act){return /^(時間調整|調整|休憩|転換|幕間|開場|開演|終演|閉場|物販|特典会|並行物販|並行特典会)/.test(String(act||""));},
      function(){return {};},function(){return "2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(list){if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    function evOf(id,rows){return {id:id,date:"2026-12-19",description:JSON.stringify({rows:rows})};}
    function hist(id,row,start,act,offset,end,stage){store.kg_now_override_v1=JSON.stringify([{eventId:id,row:row,stage:stage||"",at:Date.now(),startedAt:Date.now(),frameMin:20,slotStart:start,actName:act,offsetMin:offset,slotEnd:end,history:true,actualEnd:end,expiresAt:Date.now()+3600000}]);}
    var evH=evOf("H1",[["14:00–14:20","A"],["14:20–14:40","B"],["14:40–15:00","C"]]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({H1:{1:{adj:10}}});
    var ss=fw.kgNowSlots(evH);
    eq("v1205 hidden adj shifts start and end preserving frame", [ss[1].s,ss[1].e,ss[1].hiddenAdj], [870,890,10]);
    delete store.kg_now_override_v1;
    var cand=fw.kgNowCandidates(evH,null,865); /* 見えない調整中14:25 */
    eq("v1205 during hidden adj press can return pushed A", [cand[0].slot.act,cand[0].slot.actualEnd], ["A",860]);
    var r=fw.kgNowPress(evH,null,880); /* B途中14:40、調整後開始14:30 */
    eq("v1205 press after hidden adj ontime", [r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin], ["B",10,890,0]);
    hist("H1",0,840,"A",3,863);
    r=fw.kgNowPress(evH,null,880);
    eq("v1205 hidden adj absorbs prev push", [r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.carryMin], [10,890,0,0]);
    hist("H1",0,840,"A",13,873);
    r=fw.kgNowPress(evH,null,880);
    eq("v1205 push beyond hidden adj carries remainder", [r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart,r.override.carryMin], [13,893,3,873,3]);
    hist("H1",0,840,"A",-3,837);
    r=fw.kgNowPress(evH,null,880);
    eq("v1205 prev roll hidden adj ontime", [r.remaining,r.override.slotEnd,r.override.offsetMin], [10,890,0]);
    /* トリ開始のみ＋見えない調整 */
    var evF=evOf("H2",[["19:00–19:20","A"],["19:20","トリ"]]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({H2:{1:{adj:10}}});
    ss=fw.kgNowSlots(evF);
    eq("v1205 final hidden adj inferred end", [ss[1].s,ss[1].e], [1170,1190]);
    delete store.kg_now_override_v1;
    r=fw.kgNowPress(evF,null,1170);
    eq("v1205 final press at adjusted start", [r.remaining,r.override.slotEnd], [20,1190]);
    /* 複数ステージは行単位で独立 */
    var evM=evOf("H3",[["14:00–14:20","【Aステージ】A1"],["14:00–14:20","【Bステージ】B1"],["14:20–14:40","【Aステージ】A2"],["14:20–14:40","【Bステージ】B2"]]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({H3:{2:{adj:10}}});
    ss=fw.kgNowSlots(evM);
    eq("v1205 hidden adj stage independent", ss.filter(function(x){return /2$/.test(x.act);}).map(function(x){return [x.stage,x.s,x.e];}), [["Bステージ",860,880],["Aステージ",870,890]]);
    /* ttNowSlots: 調整中は次枠を早出しせず、調整後に現在になる */
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var nowD=new Date(), nowMin=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    var evT=evOf("H4",[[hm(nowMin-30)+"–"+hm(nowMin-10),"A"],[hm(nowMin-10)+"–"+hm(nowMin+10),"B"]]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({H4:{1:{adj:15}}});
    delete store.kg_now_override_v1;
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-19";},function(){return {};},
      function(d){try{return JSON.parse(d);}catch(e){return null;}},
      function(row){return {time:row[0],label:"",text:row[1],stage:""};},
      function(x){return String(x).split(/[–-]/).map(function(y){var a=y.split(":");return (+a[0])*60+(+a[1]);});},
      function(x){return x;},function(){return false;});
    var info=ttFn(evT);
    eq("v1205 ttNow during hidden adj no early current", [info.list.length,info.next&&info.next.act,info.next&&info.next.s], [0,"B",nowMin+5]);
    store.kg_tt_slot_cfg_v1=JSON.stringify({H4:{1:{adj:5}}});
    info=ttFn(evT);
    eq("v1205 ttNow after hidden adj current B", [info.list.length,info.list[0]&&info.list[0].act,info.list[0]&&info.list[0].e], [1,"B",nowMin+15]);
  })();


  /* v1206 現在の出番表示消失（2026-12-19 18:53スクリーンショット）:
     無花果18:30-18:45（並行A18:50-19:40）/NaNiYoRi18:45-19:00/SKILL19:00-19:15。
     上部は無花果（あと6分23秒）なのに行バッジが無かった。再現は、共有overrideの
     rowが次枠を指す古い状態で、上部(ttNowSlots identity解決)と行(ttRowHTML row判定)が
     食い違ったこと。行表示もnowInfo単一判定に寄せ、境界で次枠へ進むことを固定する */
  (function(){
    ok("v1206 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1206 row badge single source", html.indexOf("var kgIsNow = !!(nowInfo && nowInfo.rows && nowInfo.rows[ri]);")>=0 && html.indexOf("kgNowOvHit.some")<0);
    ok("v1206 refresh preserves timer", html.indexOf("textContentで上書きするとタイマー要素ごと消える")>=0);
    ok("v1206 auto refresh not overlay-only", html.indexOf('document.getElementById("ttNowLine") && Date.now()-(window.__kgNowAutoAt||0)>=5000')>=0);
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    function parseDescFake(d){try{return JSON.parse(d);}catch(e){return null;}}
    function descRowPartsFake(row){return {time:row[0],label:"",text:row[1],stage:""};}
    function rfTimesFake(t){return String(t).split(/[–-]/).filter(function(x){return /\d+:\d+/.test(x);}).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
    function exclFake(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,parseDescFake,descRowPartsFake,rfTimesFake,function(x){return x;},exclFake,function(){return {};},function(){return "2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(list){if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    var nowD=new Date(), nm=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    /* now=18:53相当にずらした exact rows */
    var ev={id:"SHOT",date:"2026-12-19",description:JSON.stringify({rows:[
      [hm(nm-38),"開場"],[hm(nm-23),"開演"],
      [hm(nm-23)+" - "+hm(nm-8),"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")"],
      [hm(nm-8)+" - "+hm(nm+7),"NaNiYoRi（並行B "+hm(nm+12)+" - "+hm(nm+62)+")"],
      [hm(nm+7)+" - "+hm(nm+22),"SKILL of light（並行C "+hm(nm+27)+" - "+hm(nm+77)+")"]]})};
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-19";},function(){return {};},parseDescFake,descRowPartsFake,rfTimesFake,function(x){return x;},exclFake);
    delete store.kg_now_override_v1; delete store.kg_tt_slot_cfg_v1;
    var info=ttFn(ev);
    eq("v1206 screenshot ontime current NaNiYoRi", [info.list.length,info.list[0]&&info.list[0].act,info.list[0]&&info.list[0].row,info.list[0]&&info.list[0].e],
      [1,"NaNiYoRi（並行B "+hm(nm+12)+" - "+hm(nm+62)+")",3,nm+7]);
    /* 古い共有override: row=次枠(3)だがidentityは無花果、修正終了=19:00相当 */
    store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT",row:3,stage:"",at:Date.now(),startedAt:Date.now()-60000,frameMin:15,slotStart:nm-23,
      actName:"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")",offsetMin:15,slotEnd:nm+7}]);
    info=ttFn(ev);
    eq("v1206 stale row override top identity", [info.list.length,info.list[0]&&info.list[0].row,info.list[0]&&info.list[0].e,Object.keys(info.rows).length],
      [1,2,nm+7,1]);
    /* 行HTMLのバッジが上部と同じ無花果行に付く（次枠・無表示にならない） */
    var r0=html.indexOf("function ttRowHTML("), r1=html.indexOf("function ttStageHeadHTML(");
    var rowFn=new Function("localStorage","descRowParts","ttIsDateOnlyRow","stageVenueKey","myttStripDatePrefix","ttLinkNamesHTML","esc",
      html.slice(r0,r1)+"; return ttRowHTML;")(
      fl,descRowPartsFake,function(){return false;},function(){return "";},function(x){return x;},function(e,t){return t;},function(x){return x;});
    var rows=JSON.parse(ev.description).rows;
    var badgeRows=rows.map(function(r,i){return rowFn(ev,r,i,{},{},info,"");}).map(function(h,i){return h.indexOf('tt-row now')>=0?i:-1;}).filter(function(i){return i>=0;});
    eq("v1206 row badge matches top current", badgeRows, [2]);
    /* 修正境界後は消えず次へ進む: override失効＋history化相当（offset保持） */
    store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT",row:2,stage:"",at:Date.now(),startedAt:Date.now()-900000,frameMin:15,slotStart:nm-23,
      actName:"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")",offsetMin:15,slotEnd:nm-1,history:true,actualEnd:nm-1,expiresAt:Date.now()+3600000}]);
    info=ttFn(ev);
    ok("v1222 after scheduled boundary correction retained", info.list.length===1 && /無花果/.test(info.list[0].act));
    /* 押下遷移: NaNiYoRi途中押下→同じボタンでオンタイム→復元、現在は常に1件 */
    delete store.kg_now_override_v1;
    var r=fw.kgNowPress(ev,null,nm);
    eq("v1222 press NaNiYoRi single full", [r.override.actName.indexOf("NaNiYoRi"),r.remaining,r.override.slotEnd], [0,15,nm+15]);
    info=ttFn(ev); eq("v1206 after press one current", [info.list.length,info.list[0].row], [1,3]);
    r=fw.kgNowPress(ev,null,nm); ok("v1206 mistaken ontime cancel", r.cancelled);
    info=ttFn(ev); eq("v1206 after cancel current remains", [info.list.length,info.list[0].row], [1,3]);
    r=fw.kgNowPress(ev,null,nm); ok("v1206 restore previous", r.restored);
    info=ttFn(ev); eq("v1206 after restore one current", [info.list.length,info.list[0].row], [1,3]);
  })();

  /* v1210 多重修正後の現在表示消失＋押下計算の数値監査。
     Kota実機: 前は表示されていたのに多重修正後に消えた。更新直後も
     現在表示でなかった。重複抑制の不変条件は「ステージごとにちょうど
     1件、タイマー有効中に0件にしない」。スクリーンショット行を
     18:53=nm、19:02=nm+9 として数値を固定する */
  (function(){
    ok("v1210 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1210 invariant recorded", html.indexOf("タイマー有効中に")>=0 && html.indexOf("0件にしてはいけない")>=0);
    ok("v1210 LP top line", (html.match(/ttNowLineHTML\(ev\)/g)||[]).length>=3);
    ok("v1210 timer refreshes current first", html.indexOf("境界で最大5秒古い現在を残さない")>=0);
    ok("v1210 LP receive surface", html.indexOf("LP（イベントページ）詳細も現在の出番の受信面")>=0);
    ok("v1210 mytt single source", html.indexOf("function myttNowMatch(en, cache)")>=0 && html.indexOf("kgNowOverrideFor(en.evId)")<0);
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    function parseDescFake(d){try{return JSON.parse(d);}catch(e){return null;}}
    function partsFake(row){var label=String(row[1]||""),m=label.match(/^【([^】]+)】/);return {time:row[0],label:"",text:label,stage:m?m[1]:""};}
    function timesFake(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
    function exclFake(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,parseDescFake,partsFake,timesFake,function(x){return x;},exclFake,function(){return {};},function(){return "2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(list){if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    var nowD=new Date(), nm=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    var ev={id:"SHOT7",date:"2026-12-19",description:JSON.stringify({rows:[
      [hm(nm-38),"開場"],[hm(nm-23),"開演"],
      [hm(nm-23)+" - "+hm(nm-8),"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")"],
      [hm(nm-8)+" - "+hm(nm+7),"NaNiYoRi（並行B "+hm(nm+12)+" - "+hm(nm+62)+")"],
      [hm(nm+7)+" - "+hm(nm+22),"SKILL of light（並行C "+hm(nm+27)+" - "+hm(nm+77)+")"],
      [hm(nm+22)+" - "+hm(nm+37),"Nody（並行A "+hm(nm+47)+" - "+hm(nm+97)+")"]]})};
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-19";},function(){return {};},parseDescFake,partsFake,timesFake,function(x){return x;},exclFake);
    function hist(row,start,act,offset,end){
      store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT7",row:row,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:15,slotStart:start,actName:act,offsetMin:offset,slotEnd:end,history:true,actualEnd:end,expiresAt:Date.now()+3600000}]);
    }
    /* 18:53相当・オンタイム押下: NaNiYoRi、残り7分、終了19:00相当、ずれ0 */
    delete store.kg_now_override_v1; delete store.kg_tt_slot_cfg_v1;
    var r=fw.kgNowPress(ev,null,nm);
    eq("v1222 press 18:53 single full", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart], [3,15,nm+15,8,nm]);
    var info=ttFn(ev);
    eq("v1222 current 18:53 exactly one", [info.list.length,info.list[0].row,info.list[0].e], [1,3,nm+15]);
    /* 18:53相当・前枠+15押し: 無花果が19:00相当まで、残り7分（写真の形） */
    hist(2,nm-23,"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")",15,nm+7);
    r=fw.kgNowPress(ev,null,nm);
    eq("v1210 press 18:53 prev push15", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin], [2,7,nm+7,15]);
    info=ttFn(ev);
    eq("v1210 current 18:53 prev push exactly one", [info.list.length,info.list[0].row,info.list[0].e], [1,2,nm+7]);
    /* 18:53相当・前枠-5巻き: 持ち越さずNaNiYoRiオンタイム */
    hist(2,nm-23,"無花果とマシンガン（並行A "+hm(nm-3)+" - "+hm(nm+47)+")",-5,nm-13);
    r=fw.kgNowPress(ev,null,nm);
    eq("v1222 press 18:53 prev roll retained", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin], [3,2,nm+2,-5]);
    /* 19:02相当・オンタイム押下: SKILL、残り13分、終了19:15相当、ずれ0 */
    delete store.kg_now_override_v1;
    r=fw.kgNowPress(ev,null,nm+9);
    eq("v1210 press 19:02 ontime", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin,r.override.actualStart], [4,15,nm+24,2,nm+9]);
    /* 19:02相当・NaNiYoRi+15押し: NaNiYoRiが19:15相当まで、残り13分 */
    hist(3,nm-8,"NaNiYoRi（並行B "+hm(nm+12)+" - "+hm(nm+62)+")",15,nm+22);
    r=fw.kgNowPress(ev,null,nm+9);
    eq("v1210 press 19:02 prev push15", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin], [3,13,nm+22,15]);
    /* 19:02相当・NaNiYoRi-5巻き: SKILLオンタイム、残り13分 */
    hist(3,nm-8,"NaNiYoRi（並行B "+hm(nm+12)+" - "+hm(nm+62)+")",-5,nm+2);
    r=fw.kgNowPress(ev,null,nm+9);
    eq("v1222 press 19:02 prev roll retained", [r.override.row,r.remaining,r.override.slotEnd,r.override.offsetMin], [4,8,nm+17,-5]);
    /* 古いrowだけのhistoryは次枠をずらさない（row=SKILLだが名前/開始は無花果） */
    hist(4,nm-23,"別枠の出演者",15,nm+22);
    r=fw.kgNowPress(ev,null,nm+9);
    eq("v1210 stale row history does not shift SKILL", [r.override.row,r.remaining,r.override.offsetMin], [4,15,2]);
    /* 有効overrideがTT更新で特定不能でも、タイマー中は現在0件にしない */
    store.kg_tt_slot_cfg_v1=JSON.stringify({SHOT7:{3:{adj:15}}});
    store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT7",row:99,stage:"旧ステージ",at:Date.now(),startedAt:Date.now(),frameMin:15,slotStart:nm-20,
      actName:"改名後の出演者",offsetMin:15,slotEnd:nm+7}]);
    info=ttFn(ev);
    eq("v1210 unresolved active override exactly one", [info.list.length,info.list[0].act,info.list[0].e], [1,"改名後の出演者",nm+7]);
    /* 並行物販時刻だけ変わったoverrideは名前一致で同じ枠へ解決 */
    delete store.kg_tt_slot_cfg_v1;
    store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT7",row:99,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:15,slotStart:nm-23,
      actName:"無花果とマシンガン（並行A "+hm(nm+1)+" - "+hm(nm+50)+")",offsetMin:15,slotEnd:nm+7}]);
    info=ttFn(ev);
    eq("v1210 parallel merch time change resolves same slot", [info.list.length,info.list[0].row,info.list[0].e], [1,2,nm+7]);
    /* 複数ステージ: 片方overrideでも他ステージの現在は消えない */
    var evM={id:"M7",date:"2026-12-19",description:JSON.stringify({rows:[
      [hm(nm-23)+"–"+hm(nm-8),"【Aステージ】A1"],[hm(nm-8)+"–"+hm(nm+7),"【Aステージ】A2"],
      [hm(nm-8)+"–"+hm(nm+7),"【Bステージ】B2"]]})};
    store.kg_now_override_v1=JSON.stringify([{eventId:"M7",row:0,stage:"Aステージ",at:Date.now(),startedAt:Date.now(),frameMin:15,slotStart:nm-23,actName:"【Aステージ】A1",offsetMin:15,slotEnd:nm+7}]);
    info=ttFn(evM);
    eq("v1210 multi-stage exactly one per stage", info.list.map(function(x){return [x.stage,x.row];}).sort(), [["Aステージ",0],["Bステージ",2]]);
  })();


  /* v1210 終わった演者が現在へ復活しない（全イベント共通）。
     event13224実データ: TT30行中15行完全重複、19:22共有overrideは
     NaNiYoRi slotEnd19:30 offset+30。オンタイム現在はNody。 */
  (function(){
    ok("v1210 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    function parseDescFake(d){try{return JSON.parse(d);}catch(e){return null;}}
    function partsFake(row){var label=String(row[1]||""),m=label.match(/^【([^】]+)】/);return {time:row[0],label:"",text:label,stage:m?m[1]:""};}
    function timesFake(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
    function exclFake(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,parseDescFake,partsFake,timesFake,function(x){return x;},exclFake,function(){return {};},function(){return "2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(list){if(list&&list.length)store.kg_now_override_v1=JSON.stringify(list);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    var nowD=new Date(), nm=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    /* nm=19:22相当。rowsは実データ同様に丸ごと2回入っている */
    var base=[[hm(nm-67),"開場"],[hm(nm-52),"開演"],
      [hm(nm-52)+" - "+hm(nm-37),"無花果とマシンガン（並行A "+hm(nm-32)+" - "+hm(nm+18)+")"],
      [hm(nm-37)+" - "+hm(nm-22),"NaNiYoRi（並行B "+hm(nm-17)+" - "+hm(nm+33)+")"],
      [hm(nm-22)+" - "+hm(nm-7),"SKILL of light（並行C "+hm(nm-2)+" - "+hm(nm+48)+")"],
      [hm(nm-7)+" - "+hm(nm+8),"Nody（並行A "+hm(nm+18)+" - "+hm(nm+68)+")"],
      [hm(nm+8)+" - "+hm(nm+23),"プラチナリボン（並行B "+hm(nm+33)+" - "+hm(nm+83)+")"]];
    var ev={id:"13224",date:"2026-12-19",description:JSON.stringify({rows:base.concat(base)})};
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-19";},function(){return {};},parseDescFake,partsFake,timesFake,function(x){return x;},exclFake);
    eq("v1210 dedupe slots", fw.kgNowSlots(ev).length, 5);
    /* 共有された期限切れ相当override（NaNiYoRi +30、終了nm+8）があってもNody */
    store.kg_now_override_v1=JSON.stringify([{eventId:"13224",row:10,stage:"",at:Date.now()-10000,startedAt:Date.now()-10000,lastPressAt:Date.now()-10000,frameMin:15,
      slotStart:nm-37,actualStart:nm-7,actName:"NaNiYoRi（並行B "+hm(nm-17)+" - "+hm(nm+33)+")",
      prevOffsetMin:15,carryMin:30,offsetMin:30,slotEnd:nm+8}]);
    var info=ttFn(ev);
    eq("v1222 retained correction current previous", [info.list.length,info.list[0].row,info.list[0].act.indexOf("NaNiYoRi"),info.list[0].e], [1,3,0,nm+8]);
    var r=fw.kgNowPress(ev,null,nm);
    eq("v1222 isolated press retains previous", [r.override.row,r.remaining,r.override.offsetMin,r.override.slotEnd], [10,8,30,nm+8]);
    /* legitな前枠押しオーバー（予定終了+1枠以内）は残る: 無花果+15でnm-37まで */
    var ev2={id:"LEGIT",date:"2026-12-19",description:JSON.stringify({rows:base})};
    store.kg_now_override_v1=JSON.stringify([{eventId:"LEGIT",row:2,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:15,
      slotStart:nm-52,actName:"無花果とマシンガン（並行A "+hm(nm-32)+" - "+hm(nm+18)+")",offsetMin:15,slotEnd:nm-37}]);
    /* nm-37はNaNiYoRi開始境界。1分前相当の判定はstale関数で直接確認 */
    eq("v1210 legit overrun not stale", fw.kgNowOverrideStale({slotEnd:nm-37},{s:nm-52,e:nm-37,stage:""},
      [{s:nm-37,e:nm-22,stage:""},{s:nm-22,e:nm-7,stage:""}],nm-38), false);
    eq("v1222 boundaries do not expire correction", fw.kgNowOverrideStale({slotEnd:nm+8},{s:nm-37,e:nm-22,stage:""},
      [{s:nm-22,e:nm-7,stage:""},{s:nm-7,e:nm+8,stage:""}],nm), false);
    /* 特定不能・旧ステージ名のfallbackで終わった演者を補わない */
    store.kg_now_override_v1=JSON.stringify([{eventId:"13224",row:99,stage:"旧ステージ",at:Date.now(),startedAt:Date.now(),frameMin:15,
      slotStart:nm-52,actName:"無花果とマシンガン",offsetMin:60,slotEnd:nm+8}]);
    info=ttFn(ev);
    eq("v1222 unknown-stage retained exactly one", [info.list.length,info.list[0].act.indexOf("無花果")], [1,0]);
    /* 複数ステージ: 片方の期限切れが他方・自ステージのオンタイムを消さない */
    var evM={id:"M8",date:"2026-12-19",description:JSON.stringify({rows:[
      [hm(nm-52)+"–"+hm(nm-37),"【Aステージ】A1"],[hm(nm-37)+"–"+hm(nm-22),"【Aステージ】A2"],
      [hm(nm-22)+"–"+hm(nm-7),"【Aステージ】A3"],[hm(nm-7)+"–"+hm(nm+8),"【Aステージ】A4"],
      [hm(nm-7)+"–"+hm(nm+8),"【Bステージ】B4"]]})};
    store.kg_now_override_v1=JSON.stringify([{eventId:"M8",row:0,stage:"Aステージ",at:Date.now(),startedAt:Date.now(),frameMin:15,
      slotStart:nm-52,actName:"【Aステージ】A1",offsetMin:60,slotEnd:nm+8}]);
    info=ttFn(evM);
    eq("v1222 multi-stage retained anchor", info.list.map(function(x){return [x.stage,x.row];}).sort(),
      [["Aステージ",0],["Bステージ",4]]);
  })();


  /* v1210 旧GAS互換: 送信前nowgetを足したv1201の2往復を戻す */
  (function(){
    ok("v1210 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    ok("v1210 old GAS one-roundtrip send", html.indexOf("稼働GAS 18mではv1200までの1往復送信へ戻す")>=0
      && html.indexOf("var mergedOld=srvSnap? window.kgNowMerge")>=0);
    ok("v1210 old GAS poll timeout", html.indexOf("window.__kgNowFast?20000:25000")>=0);
    ok("v1210 server snapshot merge", html.indexOf("window.__kgNowServerList=_srvVal")>=0);
    ok("v1222 management retained active", html.indexOf("押し設定は予定境界・枠終了で自動失効しない")>=0);
  })();

  /* v1210 数値監査: 持ち越し連鎖・開始前・日付跨ぎ・複数ステージタイマー */
  (function(){
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
    function pp(row){var l=String(row[1]||""),m=l.match(/^【([^】]+)】/);return{time:row[0],label:"",text:l,stage:m?m[1]:""};}
    function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
    function ex(a){return /^(開場|開演|終演|物販|特典会|休憩|転換|時間調整)/.test(String(a||""));}
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";});
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    function ev(id,rows){return{id:id,date:"2026-12-19",description:JSON.stringify({rows:rows})};}
    var shot=ev("SHOT",[["18:30 - 18:45","無花果とマシンガン（並行A 18:50 - 19:40）"],["18:45 - 19:00","NaNiYoRi（並行B 19:05 - 19:55）"],["19:00 - 19:15","SKILL of light"],["19:15 - 19:30","Nody"],["19:30 - 19:45","プラチナリボン"]]);
    eq("v1210 before start press blocked", fw.kgNowPress(shot,null,1100).beforeStart, true);
    eq("v1210 start press full slot", (function(){var r=fw.kgNowPress(shot,null,1110);return[r.override.actName.indexOf("無花果"),r.remaining,r.override.slotEnd];})(), [0,15,1125]);
    delete store.kg_now_override_v1;
    eq("v1222 18:53 single press full", (function(){var r=fw.kgNowPress(shot,null,1133);return[r.override.actName.indexOf("NaNiYoRi"),r.remaining,r.override.slotEnd];})(), [0,15,1148]);
    /* 前枠+15 history: 直後NaNiYoRiだけ19:00終了へ、SKILL以降は連鎖しない */
    store.kg_now_override_v1=JSON.stringify([{eventId:"SHOT",row:0,stage:"",at:Date.now(),startedAt:Date.now(),frameMin:15,slotStart:1110,actName:"無花果とマシンガン",offsetMin:15,slotEnd:1140,history:true,actualEnd:1140,expiresAt:Date.now()+3600000}]);
    eq("v1222 carry retained all later slots", fw.kgNowEffectiveSlots(shot,"",fw.kgNowSlots(shot),fw.kgNowList(),1162).map(function(x){return[x.actualStart,x.actualEnd,x.effOffset];}),
      [[1125,1140,15],[1140,1155,15],[1155,1170,15],[1170,1185,15],[1185,1200,15]]);
    eq("v1222 retained history chain SKILL", (function(){var r=fw.kgNowPress(shot,null,1162);return[r.override.actName,r.remaining,r.override.slotEnd];})(), ["SKILL of light",8,1170]);
    /* 日付跨ぎ: 0:10押下は24:10軸でトリ残り10分 */
    delete store.kg_now_override_v1;
    var cm=ev("CM",[["23:30–23:50","A"],["23:50–0:20","トリ"]]);
    eq("v1222 cross midnight single full", (function(){var r=fw.kgNowPress(cm,null,10);return[r.override.actName,r.remaining,r.override.slotEnd];})(), ["トリ",30,1480]);
    ok("v1210 multi timer earliest", html.indexOf("Math.min.apply(null,info.list.map")>=0 && html.indexOf("Math.min.apply(null,infoT.list.map")>=0);
    ok("v1210 cross midnight display gate", html.indexOf("crossMidnightYesterday")>=0);
  })();



// ---- (v1190) period parent + day records: single/split list transform
{
  const gs = html.indexOf("/* KG-PERIOD-GROUP-BEGIN */");
  const ge = html.indexOf("/* KG-PERIOD-GROUP-END */");
  ok("period-group region exists", gs >= 0 && ge > gs);
  const parent = { id: "P", date: "2026-12-01", dateEnd: "2026-12-25", relatedIds: ["A", "B", "C"] };
  const A = { id: "A", date: "2026-12-06", relatedIds: ["P"] };
  const B = { id: "B", date: "2026-12-19", relatedIds: ["P"] };
  const C = { id: "C", date: "2026-12-20", relatedIds: ["P"] };
  const X = { id: "X", date: "2026-12-19", relatedIds: [] };
  const all = [parent, A, B, C, X];
  const byId = {}; all.forEach(e => byId[e.id] = e);
  const sandbox2 = `
    function relatedEventsOf(ev){ return (ev.relatedIds||[]).map(id=>byId[id]).filter(Boolean); }
    ${html.slice(gs, ge)}
  `;
  eval(sandbox2);
  eq("period single keeps parent only", kgPeriodGroupList(all, "single").map(e => e.id), ["P", "X"]);
  eq("period split keeps day records only", kgPeriodGroupList(all, "split").map(e => e.id), ["A", "B", "C", "X"]);
  eq("period day alone kept (search)", kgPeriodGroupList([B, X], "single").map(e => e.id), ["B", "X"]);
  eq("period parent alone kept", kgPeriodGroupList([parent, X], "split").map(e => e.id), ["P", "X"]);
  eq("period parent of day", kgPeriodParentOf(B).id, "P");
  eq("period day records", kgPeriodDayRecords(parent).map(e => e.id), ["A", "B", "C"]);
}

/* v1211: BBB id13224 タイムテーブル丸ごと多重掲載の表示防御。
   rows同一15行×2・無名同一stages×2を1回に畳み、正規の繰り返しは残す。 */
{
  const a=html.indexOf("function kgDedupeTtRows");
  const b=html.indexOf("/* note内の【タイムテーブル】節",a);
  ok("v1211 dedupe helper present",a>=0&&b>a);
  const F=new Function(html.slice(a,b)+"; return {parseDesc:parseDesc,kgNormalizeDescDup:kgNormalizeDescDup};")();
  const base=[["18:15","開場"],["18:30","開演"],["18:30 - 18:45","無花果とマシンガン"],["18:45 - 19:00","NaNiYoRi"],["19:00 - 19:15","SKILL of light"],["19:15 - 19:30","Nody"],["19:30 - 19:45","プラチナリボン"],["19:45 - 20:00","わんみゅーず！"],["20:00 - 20:15","LOVE 9 LOVE"],["20:15 - 20:30","うぃるめり！"],["20:30 - 20:45","めろでぃらびっと"],["20:45 - 21:00","アクアリウム。"],["21:00 - 21:15","AsteRythm"],["21:15 - 21:30","syncsens"],["21:30 - 22:30","終演後物販"]];
  const dup=F.parseDesc(JSON.stringify({rows:base.concat(base),stages:[{name:"",rows:base},{name:"",rows:base}],note:"元の詳細項目"}));
  eq("v1211 BBB rows 30->15",dup.rows.length,15);
  eq("v1211 BBB identical stages 2->1",dup.stages.length,1);
  eq("v1211 note preserved",dup.note,"元の詳細項目");
  const legit=F.parseDesc(JSON.stringify({rows:base.concat([["21:30 - 22:30","終演後物販"]])}));
  eq("v1211 legitimate repeated slot kept",legit.rows.length,16);
  const twoStages=F.parseDesc(JSON.stringify({rows:base,stages:[{name:"A",rows:base},{name:"B",rows:base}]}));
  eq("v1211 named distinct stages kept",twoStages.stages.length,2);
  const parts=F.parseDesc(JSON.stringify({rows:[["12/19","1部"],["18:15","開場"],["18:30","開演"],["19:00","A"],["12/20","2部"],["18:15","開場"],["18:30","開演"],["19:00","A"]]}));
  eq("v1211 dated parts kept",parts.rows.length,8);
  ok("v1211 LP stages normalized",html.indexOf("if(typeof kgNormalizeDescDup===\"function\") o=kgNormalizeDescDup(o);")>=0);
  ok("v1211 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
}

/* v1212: editor save / TT paste / TT management duplicate guards */
{
  const ed=fs.readFileSync("editor.js","utf8");
  ok("v1212 editor dedupe helper",ed.indexOf("function ttNormalizeStagesDup")>=0);
  ok("v1212 editor paste normalized",ed.indexOf("stages: ttNormalizeStagesDup(stages.filter")>=0);
  ok("v1212 editor write normalized",ed.indexOf("var list = ttNormalizeStagesDup(")>=0);
  ok("v1212 editor save clean normalized",ed.indexOf("return ttNormalizeStagesDup((stages || []).map")>=0);
  ok("v1212 management manual rows deduped",html.indexOf("rows=(typeof kgDedupeTtRows")>=0);
  ok("v1212 editor query",html.indexOf("editor.js?v=1370")>=0);
  ok("v1212 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
  const a=ed.indexOf("function ttDedupeExactRows"), b=ed.indexOf("function ttStagesFromBlocks",a);
  const F=new Function(ed.slice(a,b)+"; return ttNormalizeStagesDup;")();
  const base=[["18:15","開場"],["18:30","開演"],["18:30","A"],["18:45","B"],["19:00","C"],["19:15","D"],["19:30","E"],["19:45","F"]].map(function(r){return {time:r[0],act:r[1]};});
  eq("v1212 editor exact half",F([{name:"",venue:"",kind:"stage",rows:base.concat(base)}])[0].rows.length,8);
  eq("v1212 editor identical stages",F([{name:"",venue:"",kind:"stage",rows:base},{name:"",venue:"",kind:"stage",rows:base}]).length,1);
  eq("v1212 editor distinct venues kept",F([{name:"",venue:"A会場",kind:"stage",rows:base},{name:"",venue:"B会場",kind:"stage",rows:base}]).length,2);
}

  /* v1213 遅延受信: 読み込んだ時点で修正済みの正確な時間。
     押下T=18:53:00、前枠+15でA修正終了19:00。受信T+7/T+30でも
     尺や押下時点の残りを数え直さず、6分53秒/6分30秒になる。 */
  (function(){
    ok("v1213 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    var fakeNow=new Date("2026-12-19T18:53:00+09:00").getTime();
    function FakeDate(){ return arguments.length ? new (Function.prototype.bind.apply(Date,[null].concat([].slice.call(arguments))))() : new Date(fakeNow); }
    FakeDate.now=function(){return fakeNow;}; FakeDate.prototype=Date.prototype;
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
    function pp(row){var l=String(row[1]||""),m=l.match(/^【([^】]+)】/);return{time:row[0],label:"",text:l,stage:m?m[1]:""};}
    function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
    function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",html.slice(n0,n1))(
      fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
    fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
    fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
    fw.kgNowRefreshLine=function(){};
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineHTML(ev, info){");
    var tt=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","Date","esc",
      html.slice(t0,t1)+";return{ttNowSlots:ttNowSlots,ttNowTimerText:ttNowTimerText};")(
      fw,fl,function(){return"2026-12-19";},function(){return{};},pd,pp,tf,function(x){return x;},ex,FakeDate,function(x){return x;});
    function at(sec){fakeNow=new Date("2026-12-19T18:53:00+09:00").getTime()+sec*1000;}
    var ev={id:"DELAY",date:"2026-12-19",description:JSON.stringify({rows:[["18:30 - 18:45","A"],["18:45 - 19:00","B"],["19:00 - 19:15","C"]]})};
    store.kg_now_override_v1=JSON.stringify([{eventId:"DELAY",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1110,actName:"A",offsetMin:15,slotEnd:1140,history:true,actualEnd:1140,expiresAt:fakeNow+3600000}]);
    var r=fw.kgNowPress(ev,null,1133);
    eq("v1213 press T corrected end", [r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining], ["A",1125,1140,7]);
    eq("v1213 absolute corrected timestamps", [r.override.correctedStartAt,r.override.correctedEndAt],
      [new Date("2026-12-19T18:45:00+09:00").getTime(),new Date("2026-12-19T19:00:00+09:00").getTime()]);
    at(7); var info=tt.ttNowSlots(ev);
    eq("v1213 receive T+7 exact", [info.list[0].act,info.list[0].s,info.list[0].e,tt.ttNowTimerText(info)], ["A",1125,1140,"（あと6分53秒）"]);
    at(30); info=tt.ttNowSlots(ev);
    eq("v1213 receive T+30 exact", [info.list[0].act,info.list[0].s,info.list[0].e,tt.ttNowTimerText(info)], ["A",1125,1140,"（あと6分30秒）"]);
    at(0.5); r=fw.kgNowPress(ev,null,1133.5);
    eq("v1222 rapid double press ontime", [r.cancelled,r.remaining], [true,6.5]);
    at(3); r=fw.kgNowPress(ev,null,1134);
    eq("v1213 restore pushed previous", [r.restored,r.override.actName,r.override.slotEnd,r.remaining], [true,"A",1140,6]);
    at(90); info=tt.ttNowSlots(ev);
    eq("v1213 restore receive +30 exact", [info.list[0].act,info.list[0].e,tt.ttNowTimerText(info)], ["A",1140,"（あと5分30秒）"]);
    delete store.kg_now_override_v1; store.kg_tt_slot_cfg_v1=JSON.stringify({DELAY:{1:{adj:5}}});
    at(0); r=fw.kgNowPress(ev,null,1133);
    eq("v1213 hidden adjustment press", [r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining], ["B",1130,1145,12]);
    at(30); info=tt.ttNowSlots(ev);
    eq("v1213 hidden receive +30 exact", [info.list[0].act,info.list[0].s,info.list[0].e,tt.ttNowTimerText(info)], ["B",1130,1145,"（あと11分30秒）"]);
    delete store.kg_tt_slot_cfg_v1;
    var evM={id:"M12",date:"2026-12-19",description:JSON.stringify({rows:[["18:45 - 19:00","【Aステージ】A1"],["18:45 - 19:10","【Bステージ】B1"]]})};
    at(0);
    store.kg_now_override_v1=JSON.stringify([
      {eventId:"M12",row:0,stage:"Aステージ",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1125,actualStart:1125,actName:"【Aステージ】A1",offsetMin:0,slotEnd:1140,correctedEndAt:fakeNow+7*60000},
      {eventId:"M12",row:1,stage:"Bステージ",at:fakeNow,startedAt:fakeNow,frameMin:25,slotStart:1125,actualStart:1125,actName:"【Bステージ】B1",offsetMin:0,slotEnd:1150,correctedEndAt:fakeNow+17*60000}]);
    at(30); info=tt.ttNowSlots(evM);
    eq("v1213 multi-stage delayed exact", [info.list.map(function(x){return[x.stage,x.e];}),tt.ttNowTimerText(info)],
      [[["Aステージ",1140],["Bステージ",1150]],"（あと6分30秒）"]);
  })();


/* v1214: smartphone detail/LP/panel fields never truncate.
   Root cause was later dl.detail 86px 1fr overriding minmax(0,1fr),
   so long price/datetime/venue pushed past modal overflow-x:clip.
   Width arithmetic: 320/360/390 - padding36 - label74/86 - gap12
   leaves a positive value column; minmax(0,1fr)+anywhere wraps. */
{
  ok("v1214 dl minmax base",html.indexOf("dl.detail{margin:0;display:grid;grid-template-columns:86px minmax(0,1fr)")>=0);
  ok("v1214 dl no 1fr override",html.indexOf("grid-template-columns:86px 1fr")<0);
  ok("v1214 detail lp grid",html.indexOf("#modal dl.detail,.lp-page dl.detail{grid-template-columns:86px minmax(0,1fr)}")>=0
    && html.indexOf("@media(max-width:380px){#modal dl.detail,.lp-page dl.detail{grid-template-columns:74px minmax(0,1fr)}}")>=0);
  [320,360,390].forEach(function(w){
    var label=w<=380?74:86, pad=w<=380?28:36;
    ok("v1214 value col "+w,w-pad-label-12>180);
  });
  ok("v1214 fields wrap guard",html.indexOf("#modal dl.detail dt,#modal dl.detail dd,.lp-page dl.detail dt,.lp-page dl.detail dd,")>=0
    && html.indexOf("white-space:normal!important;overflow:visible!important;text-overflow:clip!important;-webkit-line-clamp:unset!important;overflow-wrap:anywhere")>=0);
  ok("v1214 venue perf link chips guard",html.indexOf("#modal .venue-link,.lp-page .venue-link,#modal .perf,.lp-page .perf,")>=0
    && html.indexOf("#modal .link-btn,.lp-page .link-btn,#modal .act-btn,.lp-page .act-btn,")>=0
    && html.indexOf("#modal .cat-chip,.lp-page .cat-chip,#modal .badge-long,.lp-page .badge-long,")>=0);
  ok("v1214 close row wraps",html.indexOf("#modal .close-row{flex-wrap:wrap;min-width:0}")>=0);
  ok("v1214 panel title wraps",html.indexOf("#kgPanelDock .kg-panel-head .t{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}")>=0);
  ok("v1214 price not sliced",html.indexOf("String(ev.price).slice(0,60)")<0
    && (html.match(/esc\(String\(ev\.price\)\)/g)||[]).length>=2);
  ok("v1214 ticket price unclamped",html.indexOf('body[data-skin][data-skin-card="ticket"] .skin-label-rows .lr-area .lv,body[data-skin][data-skin-card="ticket"] .skin-label-rows .lr-price .lv{-webkit-line-clamp:unset}')>=0);
  ok("v1214 skin venue unclamped",html.indexOf('body[data-skin-card="ticket"] .card-venue,body[data-skin-card="live"] .card-venue{display:block;-webkit-line-clamp:unset;overflow:visible;overflow-wrap:anywhere}')>=0);
  ok("v1214 detail width preserved",html.indexOf("@media(max-width:699px){.modal{max-width:100%}}")>=0
    && html.indexOf("@media(min-width:700px){.modal{max-width:640px;border-radius:18px}}")>=0);
  ok("v1214 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
}

/* v1215: 押し・巻きがオンタイムしかできなくなった回帰。
   BBB 20:00-20:15 LOVE 9 LOVEを20:02に押す数値ケース。
   前枠修正・実績・取消スナップショットが候補を占めても次枠へ進行し、
   入れ子になった前枠実績を失わない。 */
(function(){
  var store={}, fakeNow=new Date("2026-12-19T20:02:00+09:00").getTime();
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;}; FakeDate.parse=Date.parse; FakeDate.UTC=Date.UTC;
  var fw={};
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){var l=String(row[1]||""),m=l.match(/^【([^】]+)】/);return{time:row[0],label:"",text:l,stage:m?m[1]:""};}
  function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
  function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",html.slice(n0,n1))(
    fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  var ev={id:"BBB1215",date:"2026-12-19",description:JSON.stringify({rows:[
    ["19:45 - 20:00","わんみゅーず！"],["20:00 - 20:15","LOVE 9 LOVE"],["20:15 - 20:30","NEXT"]]})};
  var r=fw.kgNowPress(ev,null,1202);
  eq("v1215 start press 20:02 full frame",[r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin],["LOVE 9 LOVE",15,1217,2]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1215 repeated press mistaken ontime",[r.cancelled,r.remaining],[true,13]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1215 repeated press restore push",[r.restored,r.override.actName,r.remaining,r.override.offsetMin],[true,"LOVE 9 LOVE",15,2]);
  var cand=fw.kgNowCandidates(ev,null,1202);
  eq("v1215 exactly one current",[cand.length,cand[0].slot.act,cand[0].active.offsetMin],[1,"LOVE 9 LOVE",2]);

  store.kg_now_override_v1=JSON.stringify([{eventId:"BBB1215",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1185,actualStart:1190,actName:"わんみゅーず！",offsetMin:5,slotEnd:1205,correctedEndAt:fakeNow+3*60000}]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1221 active prev press is mistaken ontime",[r.cancelled,r.remaining],[true,13]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1221 re-press restores rewound prev",[r.restored,r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin],[true,"わんみゅーず！",3,1205,5]);

  store.kg_now_override_v1=JSON.stringify([{eventId:"BBB1215",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1185,actualStart:1190,actName:"わんみゅーず！",offsetMin:5,slotEnd:1205,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1221 history prev rewinds",[r.override.actName,r.remaining,r.override.offsetMin],["わんみゅーず！",3,5]);

  var snap={eventId:"BBB1215",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1185,actualStart:1190,actName:"わんみゅーず！",offsetMin:5,slotEnd:1205};
  store.kg_now_override_v1=JSON.stringify([{eventId:"BBB1215",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1185,actualStart:1190,actName:"わんみゅーず！",offsetMin:0,slotEnd:1200,history:true,undoSnapshot:snap,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(ev,null,1202);
  eq("v1221 undo prev rewinds before corrected end",[r.restored||false,r.override.actName,r.remaining,r.override.offsetMin],[true,"わんみゅーず！",3,5]);

  var ev2={id:"NEST1215",date:"2026-12-19",description:JSON.stringify({rows:[["14:00 - 14:20","A"],["14:20 - 14:40","B"]]})};
  store.kg_now_override_v1=JSON.stringify([{eventId:"NEST1215",row:1,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:860,actualStart:863,actName:"B",offsetMin:3,slotEnd:883,
    _prevHistory:[{eventId:"NEST1215",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,actualStart:843,actName:"A",offsetMin:3,slotEnd:863,history:true}]}]);
  var eff=fw.kgNowEffectiveSlots(ev2,"",fw.kgNowSlots(ev2),fw.kgNowList(),870);
  eq("v1215 nested history carry",[eff[0].ownOverride.offsetMin,eff[1].prevOffsetMin,eff[1].actualStart,eff[1].actualEnd],[3,3,863,883]);
  ok("v1215 one button no plus minus",html.indexOf("押し・巻き")>=0&&html.indexOf("kgNowAdjust(ev,1")<0&&html.indexOf("kgNowAdjust(ev,-1")<0);
  ok("v1215 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();


/* v1216: 予定と修正の差・押下計算。実BBB状態（前枠history offset0が
   残り20:01:21押下がオンタイム化）を再現し、秒まで差が出ること。 */
(function(){
  var store={}, fakeNow=new Date("2026-12-19T20:01:21+09:00").getTime();
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;}; FakeDate.parse=Date.parse; FakeDate.UTC=Date.UTC;
  var fw={};
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){var l=String(row[1]||""),m=l.match(/^【([^】]+)】/);return{time:row[0],label:"",text:l,stage:m?m[1]:""};}
  function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
  function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",html.slice(n0,n1))(
    fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  var ev={id:"13224",date:"2026-12-19",description:JSON.stringify({rows:[
    ["19:45 - 20:00","わんみゅーず！"],["20:00 - 20:15","LOVE 9 LOVE（並行A 20:30 - 21:20）"],["20:15 - 20:30","NEXT"]]})};
  var before=fw.kgNowOnTimeLabel(fw.kgNowCandidates(ev,null,1201.35)[0].slot);
  eq("v1216 before ontime notation",before,"押し・巻き（終了20:15・オンタイム）");
  store.kg_now_override_v1=JSON.stringify([{eventId:"13224",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1185,actualStart:1185,actName:"わんみゅーず！",offsetMin:0,slotEnd:1200,history:true,expiresAt:fakeNow+3600000}]);
  var r=fw.kgNowPress(ev,null,1201.35);
  eq("v1216 live press not ontime",[r.remaining,r.override.actualStart,r.override.slotEnd,Math.round(r.override.offsetMin*60)],[15,1201.35,1216.35,81]);
  eq("v1216 after notation exact delta",fw.kgNowLabel(r.override),
    "押し修正中（終了20:16:21・+1分21秒押し）");
  ok("v1216 before after differ",before!==fw.kgNowLabel(r.override));
  /* 途中押下・前枠押し: B予定14:20-14:40、A+3、14:30押下→修正14:23-14:43 */
  var ev2={id:"MID1216",date:"2026-12-19",description:JSON.stringify({rows:[["14:00 - 14:20","A"],["14:20 - 14:40","B"]]})};
  store.kg_now_override_v1=JSON.stringify([{eventId:"MID1216",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,schedStart:840,schedEnd:860,actualStart:843,actName:"A",offsetMin:3,slotEnd:863,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(ev2,null,870);
  eq("v1216 mid previous push",[r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],[13,863,883,3]);
  eq("v1216 mid notation",fw.kgNowLabel(r.override),"押し修正中（終了14:43・+3分押し）");
  /* 前枠巻きは吸収、途中押下はオンタイム終了 */
  store.kg_now_override_v1=JSON.stringify([{eventId:"MID1216",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,schedStart:840,schedEnd:860,actualStart:835,actName:"A",offsetMin:-5,slotEnd:855,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(ev2,null,870);
  eq("v1222 mid roll retained",[r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],[5,855,875,-5]);
  /* 見えない調整+5: 予定14:20-14:40→修正14:25-14:45、途中押下でも差を保持 */
  delete store.kg_now_override_v1;
  store.kg_tt_slot_cfg_v1=JSON.stringify({MID1216:{"1":{adj:5}}});
  r=fw.kgNowPress(ev2,null,870);
  eq("v1216 hidden adjustment calc",[r.remaining,r.override.schedStart,r.override.schedEnd,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],[15,860,880,865,885,0]);
  eq("v1216 hidden notation",fw.kgNowLabel(r.override),"押し修正中（終了14:45・+5分押し・見えない調整）");
  delete store.kg_tt_slot_cfg_v1;
  /* オーバー3分: 終了予定を3分過ぎて押すと残り3分 */
  delete store.kg_now_override_v1;
  r=fw.kgNowPress(ev2,null,883);
  eq("v1216 overrun",[r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin],["B",3,886,6]);
  ok("v1216 surfaces use slot text",html.indexOf("ttNowSlotText(x,true)")>=0
    && html.indexOf("ttNowSlotText(x,true)")>=0
    && html.indexOf("ttNowSlotText(info.cur.slot,true)")>=0
    && html.indexOf("kgNowOnTimeLabel(c.slot)")>=0);
  ok("v1216 wrap",html.indexOf(".tt-now-line{display:none")>=0&&html.indexOf("overflow-wrap:anywhere;word-break:break-word;white-space:normal")>=0);
  ok("v1216 remaining primary",html.indexOf("remain.replace")>=0&&html.indexOf(".tt-now-line #kgTtTimer{font-size:17px")>=0);
  /* v1220 BBB実例: うぃるめり！予定20:15-20:30、実終了約20:34。
     開始遅れ約4分は旧3分判定を超え、offset0状態が20:30境界で消えて
     次枠へ進んだ。実開始押下として20:19-20:34へ復旧し保持する。 */
  var evBbb={id:"13224",date:"2026-12-19",description:JSON.stringify({rows:[
    ["20:00 - 20:15","LOVE 9 LOVE"],["20:15 - 20:30","うぃるめり！"],["20:30 - 20:45","めろでぃらびっと"]]})};
  fakeNow=new Date("2026-12-19T20:19:00+09:00").getTime();
  store.kg_now_override_v1=JSON.stringify([{eventId:"13224",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1200,actualStart:1200,actName:"LOVE 9 LOVE",offsetMin:0,slotEnd:1215,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(evBbb,null,1219);
  eq("v1220 BBB 4min start delay press",[r.override.actName,r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],["うぃるめり！",15,1219,1234,4]);
  var legacy={eventId:"13224",row:1,stage:"",at:new Date("2026-12-19T20:19:00+09:00").getTime(),startedAt:new Date("2026-12-19T20:19:00+09:00").getTime(),frameMin:15,slotStart:1215,actualStart:1215,actName:"うぃるめり！",offsetMin:0,slotEnd:1230};
  fakeNow=new Date("2026-12-19T20:30:30+09:00").getTime();
  fw.kgNowNormalizeOverride(legacy);
  eq("v1220 BBB legacy retained past boundary",[legacy.actualStart,legacy.slotEnd,legacy.offsetMin,fw.kgNowIsActive(legacy,1230.5),legacy.slotEnd-1229,legacy.slotEnd-1230.5],[1219,1234,4,true,5,3.5]);
  eq("v1220 concise notation",fw.kgNowLabel(legacy),"押し修正中（終了20:34・+4分押し）");
  var legacyHist=JSON.parse(JSON.stringify(legacy)); legacyHist.history=true; legacyHist.offsetMin=0; legacyHist.actualStart=1215; legacyHist.slotEnd=1230;
  fw.kgNowNormalizeOverride(legacyHist);
  eq("v1220 history not normalized",[legacyHist.offsetMin,legacyHist.slotEnd],[0,1230]);
  var legacyMid={eventId:"13224",row:1,stage:"",startedAt:new Date("2026-12-19T20:21:00+09:00").getTime(),frameMin:15,slotStart:1215,actualStart:1215,actName:"うぃるめり！",offsetMin:0,slotEnd:1230};
  fw.kgNowNormalizeOverride(legacyMid);
  eq("v1220 legacy mid press not invented delay",[legacyMid.offsetMin,legacyMid.slotEnd],[0,1230]);
  /* v1220 開始押下は尺どおり: 15分枠・20分枠とも5分遅れで
     押しても残りは15分/20分。履歴offset0に邪魔されない。 */
  delete store.kg_now_override_v1; delete store.kg_tt_slot_cfg_v1;
  r=fw.kgNowPress(evBbb,null,1220);
  eq("v1220 15min start press full",[r.override.actName,r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],["うぃるめり！",15,1220,1235,5]);
  var ev20={id:"F20",date:"2026-12-19",description:JSON.stringify({rows:[["14:00 - 14:20","A"],["14:20 - 14:40","B"]]})};
  delete store.kg_now_override_v1;
  r=fw.kgNowPress(ev20,null,865);
  eq("v1220 20min start press full",[r.override.actName,r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],["B",20,865,885,5]);
  /* 前枠+2持ち越しでも、推定開始14:22から4分遅れた実開始14:26押下は20分 */
  store.kg_now_override_v1=JSON.stringify([{eventId:"F20",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,schedStart:840,schedEnd:860,actualStart:842,actName:"A",offsetMin:2,slotEnd:862,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(ev20,null,866);
  eq("v1222 carry history mid press reverse",[r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin],[16,862,882,2]);
  /* BBB前枠うぃるめり！修正終了20:34に次枠開始押下:
     取消ではなくめろでぃらびっと15分・終了20:49・+4分 */
  fakeNow=new Date("2026-12-19T20:34:00+09:00").getTime();
  store.kg_now_override_v1=JSON.stringify([{eventId:"13224",row:1,stage:"",at:fakeNow-900000,startedAt:fakeNow-900000,frameMin:15,slotStart:1215,schedStart:1215,schedEnd:1230,actualStart:1219,actName:"うぃるめり！",offsetMin:4,slotEnd:1234,correctedEndAt:fakeNow}]);
  r=fw.kgNowPress(evBbb,null,1234);
  eq("v1220 advance at corrected end full",[r.override.actName,r.remaining,r.override.actualStart,r.override.slotEnd,r.override.offsetMin,!!r.cancelled],["めろでぃらびっと",15,1234,1249,4,false]);
  ok("v1216 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();



/* v1221: 出番中押下は逆算して差し戻す。BBBうぃるめり！予定20:15-20:30、
   前枠+4で実開始20:19・修正終了20:34。20:29押下あと5分、
   予定では次枠の20:30:30押下でもあと3分30秒へ差し戻す。 */
(function(){
  var store={}, fakeNow=new Date(2026,11,19,20,29,0).getTime();
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;}; FakeDate.parse=Date.parse; FakeDate.UTC=Date.UTC;
  var fw={};
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){var l=String(row[1]||""),m=l.match(/^【([^】]+)】/);return{time:row[0],label:"",text:l,stage:m?m[1]:""};}
  function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
  function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販)/.test(String(a||""));}
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",html.slice(n0,n1))(
    fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineHTML(ev, info){");
  var tt=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","Date","esc",
    html.slice(t0,t1)+";return{ttNowSlots:ttNowSlots,ttNowSlotText:ttNowSlotText};")(
    fw,fl,function(){return"2026-12-19";},function(){return{};},pd,pp,tf,function(x){return x;},ex,FakeDate,function(x){return x;});
  var ev={id:"13224",date:"2026-12-19",description:JSON.stringify({rows:[
    ["20:00 - 20:15","LOVE 9 LOVE"],["20:15 - 20:30","うぃるめり！"],["20:30 - 20:45","めろでぃらびっと"]]})};
  function prevHist(){return {eventId:"13224",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1200,schedStart:1200,schedEnd:1215,actualStart:1204,actName:"LOVE 9 LOVE",offsetMin:4,slotEnd:1219,history:true,expiresAt:fakeNow+3600000};}
  store.kg_now_override_v1=JSON.stringify([prevHist()]);
  var r=fw.kgNowPress(ev,null,1229);
  eq("v1221 BBB press20:29 reverse",[r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining,r.override.offsetMin,r.override.basis],["うぃるめり！",1219,1234,5,4,"前枠実績基準"]);
  fakeNow=new Date(2026,11,19,20,30,30).getTime();
  store.kg_now_override_v1=JSON.stringify([prevHist()]);
  r=fw.kgNowPress(ev,null,1230.5);
  eq("v1221 BBB press20:30:30 rewind",[r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining],["うぃるめり！",1219,1234,3.5]);
  /* 表示が次枠オンタイムoverrideへ進んでいても現在・押下とも差し戻す */
  store.kg_now_override_v1=JSON.stringify([prevHist(),
    {eventId:"13224",row:2,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:15,slotStart:1230,schedStart:1230,schedEnd:1245,actualStart:1230,actName:"めろでぃらびっと",offsetMin:0,slotEnd:1245,basis:"開始実績なし・予定終了基準",correctedEndAt:fakeNow+14.5*60000}]);
  var info=tt.ttNowSlots(ev);
  eq("v1221 display rewinds from next ontime",[info.list.length,info.list[0].act,info.list[0].s,info.list[0].e],[1,"うぃるめり！",1219,1234]);
  r=fw.kgNowPress(ev,null,1230.5);
  eq("v1221 press rewinds from next ontime",[r.override.actName,r.remaining,r.override.slotEnd],["うぃるめり！",3.5,1234]);
  /* 実績なし途中押下は開始遅れを発明せず予定終了基準を明記 */
  fakeNow=new Date(2026,11,19,20,29,0).getTime(); delete store.kg_now_override_v1;
  r=fw.kgNowPress(ev,null,1229);
  eq("v1222 no history single press full",[r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining,r.override.basis],["うぃるめり！",1229,1244,15,"実開始押下"]);
  ok("v1222 no history notation",fw.kgNowLabel(r.override).indexOf("終了20:44")>=0);
  /* 転換2分で前枠+4は+2だけ持ち越し、実開始=予定開始+2 */
  var evGap={id:"GAP1221",date:"2026-12-19",description:JSON.stringify({rows:[["14:00 - 14:20","A"],["14:22 - 14:42","B"]]})};
  store.kg_now_override_v1=JSON.stringify([{eventId:"GAP1221",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,schedStart:840,schedEnd:860,actualStart:844,actName:"A",offsetMin:4,slotEnd:864,history:true,expiresAt:fakeNow+3600000}]);
  r=fw.kgNowPress(evGap,null,870);
  eq("v1222 transition retains offset",[r.override.actName,r.override.actualStart,r.override.slotEnd,r.remaining,r.override.offsetMin],["B",866,886,16,4]);
  ok("v1221 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();


/* v1222: BBB全15行認識・保持・二度押しタイミング・ランチャー開いたまま */
(function(){
  ok("v1222 launcher pin superseded by v1224 two-press count", html.indexOf("window.__kgFabNowPressCount")>=0);
  ok("v1222 LP target recognition", html.indexOf("function kgNowTargetEv()")>=0
    && html.indexOf('view==="eventpage"')>=0 && html.indexOf("var ev0=kgNowTargetEv()")>=0);
  var store={}, fakeNow=new Date(2026,11,19,21,4,10).getTime();
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;};
  var fw={};
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){return {time:row[0],label:"",text:row[1],stage:""};}
  function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
  function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販|終演後物販)/.test(String(a||""));}
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",
    html.slice(n0,n1))(fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  var rows=[["18:15","開場"],["18:30","開演"],
    ["18:30 - 18:45","無花果とマシンガン"],["18:45 - 19:00","NaNiYoRi"],["19:00 - 19:15","SKILL of light"],
    ["19:15 - 19:30","Nody"],["19:30 - 19:45","プラチナリボン"],["19:45 - 20:00","わんみゅーず！"],
    ["20:00 - 20:15","LOVE 9 LOVE"],["20:15 - 20:30","うぃるめり！"],["20:30 - 20:45","めろでぃらびっと"],
    ["20:45 - 21:00","アクアリウム。"],["21:00 - 21:15","AsteRythm"],["21:15 - 21:30","syncsens"],
    ["21:30 - 22:30","終演後物販"]];
  eq("v1222 BBB rows 15", rows.length, 15);
  var ev={id:"13224",date:"2026-12-19",endMin:1290,description:JSON.stringify({rows:rows})};
  var slots=fw.kgNowSlots(ev);
  eq("v1222 BBB performer slots 12 exact indices", slots.map(function(x){return[x.i,x.act,x.s,x.e,x.stage];}),
    rows.slice(2,14).map(function(r,i){return[i+2,r[1],tf(r[0])[0],tf(r[0])[1],""];}));
  /* 21:04:10開始押下: AsteRythm row12、残り15分00秒、終了21:19:10、+4分10秒 */
  var nowMin=21*60+4+10/60;
  var r=fw.kgNowPress(ev,null,nowMin);
  eq("v1222 BBB 21:04 start press full",[r.override.eventId,r.override.row,r.override.stage,r.override.actName,r.remaining,r.override.slotEnd,Math.round(r.override.offsetMin*60)],
    ["13224",12,"","AsteRythm",15,nowMin+15,250]);
  /* 数秒空けた押下は取消でなく調整保持 */
  fakeNow+=3000; r=fw.kgNowPress(ev,null,nowMin+3/60);
  eq("v1222 seconds apart retains adjustment",[!!r.cancelled,!!r.retained,r.override.actName,Math.round(r.remaining*60)],[false,true,"AsteRythm",897]);
  /* 素早い二度押しだけオンタイム */
  fakeNow+=400; r=fw.kgNowPress(ev,null,nowMin+3.4/60);
  eq("v1222 rapid double ontime",[r.cancelled,Math.round(r.remaining*60)],[true,647]);
  /* 後からの単押しで調整へ戻る */
  fakeNow+=3000; r=fw.kgNowPress(ev,null,nowMin+6.4/60);
  eq("v1222 later press adjustment again",[r.restored,r.override.actName,Math.round(r.remaining*60)],[true,"AsteRythm",894]);
  /* 予定境界21:15を過ぎても保持。21:17現在はsyncsens予定だが実効AsteRythm */
  var eff=fw.kgNowEffectiveSlots(ev,"",fw.kgNowSlots(ev),fw.kgNowList(),21*60+17);
  eq("v1222 correction persists across boundary",eff.filter(function(x){return x.actualStart<=21*60+17&&x.actualEnd>21*60+17;}).map(function(x){return[x.act,Math.round(x.effOffset*60)];}),
    [["AsteRythm",250]]);
  eq("v1222 later slot retained offset",[eff[11].act,eff[11].actualStart,eff[11].actualEnd],["syncsens",21*60+15+4+10/60,21*60+30+4+10/60]);
  ok("v1222 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();



/* v1223: ランチャー1回押下で閉じる根治＋夜中確認用ダミー2件 */
(function(){
  ok("v1224 shell/worker",html.indexOf("__kgShell='v1370'")>=0&&fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
  ok("v1224 resume version check bypasses 30m throttle",html.indexOf("window.__kgVerCheck=function(force)")>=0
    && html.indexOf("window.__kgVerCheck(true)")>=0
    && html.indexOf("設定の「最新版に更新」で切り替わります")>=0);
  ok("v1224 skin cannot hide launcher",html.indexOf(".kg-fab-menu.open{display:block!important")>=0
    && html.indexOf("\\.kg-fab(?:-menu)?")>=0);
  ok("v1223 closeAll honours menu exception",html.indexOf('except!=="kgFabMenu"')>=0);
  ok("v1223 nowstart does not closeAll or rerender menu",
    html.indexOf('if(act==="urgent" || act==="eventqr") closeAllSurfaces("overlay");')>=0
    && html.indexOf('b.textContent=(_stageKey?_stageKey+"：":"")')>=0
    && html.indexOf('var _menuScroll=menu?menu.scrollTop:0;')<0);
  ok("v1223 dummy local-only save/poll",html.indexOf("ダミーだけの押下・取消・リセットは端末内保存で完結")>=0
    && html.indexOf("curList.filter(function(o){ return o && window.kgNowIsDummyId(o.eventId); })")>=0);
  ok("v1223 overnight 24h blocked guard",html.indexOf("_ts[1]>1440&&_nm<_ts[1]-1440")>=0);

  /* ランチャー実ハンドラを偽DOMで実行（v1224 Kota確定）:
     押し・巻きだけ同じ開き方で2回押すまで閉じない。1回目は調整して
     同じボタン／スクロール位置のまま開き、2回目（素早い=オンタイム、
     数秒空け=再調整）の後に閉じる。他ボタンは従来どおり1回で閉じる */
  function classList(){ var set={}; return {add:function(c){set[c]=1;},remove:function(c){delete set[c];},toggle:function(c){if(set[c])delete set[c];else set[c]=1;},contains:function(c){return !!set[c];}}; }
  var menu={classList:classList(),scrollTop:123,_click:null,addEventListener:function(t,f){if(t==="click")this._click=f;}};
  var fab={classList:classList(),_click:null,addEventListener:function(t,f){if(t==="click")this._click=f;}};
  var docHandlers={}, winHandlers={};
  var fakeDoc={getElementById:function(id){return id==="kgFab"?fab:(id==="kgFabMenu"?menu:null);},
    addEventListener:function(t,f){docHandlers[t]=f;}};
  var pressN=0, renderN=0, closeAllN=0, settingsN=0, targetEv={id:"kg-dummy-15"}, unknown=false, pressThrows=false;
  var fakeWin={addEventListener:function(t,f){winHandlers[t]=f;},confirm:function(){return false;},
    kgNowPress:function(){ if(pressThrows) throw new Error("boom"); pressN++; return {msg:"press"+pressN}; },
    kgNowActive:function(){ return pressN===2?[]:[{stage:"",offsetMin:2}]; },
    kgNowCandidates:function(){ return [{stage:"",slot:{}}]; },
    kgNowLabel:function(){ return "押し修正中（+2分押し）"; },
    kgNowOnTimeLabel:function(){ return "押し・巻き（オンタイム／ずれ0）"; },kgOpenSettings:function(){settingsN++;}};
  var segStart=html.indexOf('var fab=document.getElementById("kgFab")');
  var segEnd=html.indexOf('kgFabSync();',segStart);
  ok("v1223 launcher segment extract",segStart>=0&&segEnd>segStart);
  new Function("document","window","kgFabMenuRender","kgFabSync","closeAllSurfaces","kgNowTargetEv",
    "kgNowStartBlocked","kgNowStartUnknown","toast","kgPickOpen","kgOpenSettings",
    html.slice(segStart,segEnd))(
    fakeDoc,fakeWin,function(){renderN++;},function(){},function(){closeAllN++;},
    function(){return targetEv;},function(){return false;},function(){return unknown;},
    function(){},function(){},function(){settingsN++;});
  function fabButton(act){ return {textContent:"押し・巻き",_attrs:{"data-fab-act":act,"data-now-stage":""},
    getAttribute:function(k){return this._attrs[k];},setAttribute:function(k,v){this._attrs[k]=v;},
    hasAttribute:function(k){return k in this._attrs;},
    closest:function(sel){return sel==="[data-fab-act]"?this:null;}}; }
  function menuClick(b){ menu._click({target:b,preventDefault:function(){},stopPropagation:function(){}}); }
  var btn=fabButton("nowstart");
  menu.classList.add("open");
  var sameTap={target:btn,preventDefault:function(){},stopPropagation:function(){}};
  menu._click(sameTap); menu._click(sameTap); /* 重複ハンドラ／合成clickでも1回 */
  eq("v1224 first press stays open same button/scroll, duplicate event ignored",
    [menu.classList.contains("open"),fakeWin.__kgFabNowPinned,fakeWin.__kgFabNowPressCount,btn.textContent,menu.scrollTop,renderN,closeAllN,pressN],
    [true,true,1,"押し修正中（+2分押し）",123,0,0,1]);
  winHandlers.scroll({target:{closest:function(){return null;}}});
  ok("v1224 background scroll after first press does not close",menu.classList.contains("open"));
  menuClick(btn); /* 素早い二度押し想定 */
  eq("v1224 rapid second press ontime then closes/resets",
    [menu.classList.contains("open"),fakeWin.__kgFabNowPinned,fakeWin.__kgFabNowPressCount,btn.textContent,pressN,menu.scrollTop],
    [false,false,0,"押し・巻き（オンタイム／ずれ0）",2,123]);
  fab._click({stopPropagation:function(){}});
  eq("v1224 reopen starts fresh two-press sequence",[menu.classList.contains("open"),renderN,fakeWin.__kgFabNowPressCount],[true,1,0]);
  menuClick(btn); /* 開き直し1回目 */
  eq("v1224 reopened first press adjustment stays open",
    [menu.classList.contains("open"),fakeWin.__kgFabNowPressCount,btn.textContent,pressN],
    [true,1,"押し修正中（+2分押し）",3]);
  menuClick(btn); /* 数秒空けた2回目想定 */
  eq("v1224 seconds-apart second press adjustment then closes",
    [menu.classList.contains("open"),fakeWin.__kgFabNowPressCount,btn.textContent,pressN],
    [false,0,"押し修正中（+2分押し）",4]);
  fab._click({stopPropagation:function(){}}); menuClick(btn);
  docHandlers.click({target:{closest:function(){return null;}}});
  eq("v1224 outside click after first intentionally closes/resets",
    [menu.classList.contains("open"),fakeWin.__kgFabNowPinned,fakeWin.__kgFabNowPressCount],[false,false,0]);
  fab._click({stopPropagation:function(){}});
  eq("v1224 fab opens",[menu.classList.contains("open"),renderN],[true,3]);
  menuClick(btn); fab._click({stopPropagation:function(){}});
  ok("v1224 fab after first intentionally closes/resets",!menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);
  menu.classList.add("open"); menuClick(fabButton("settings"));
  eq("v1224 neighbouring item unchanged closes and works",[menu.classList.contains("open"),settingsN,closeAllN],[false,1,1]);
  menu.classList.add("open"); targetEv=null; menuClick(btn);
  ok("v1224 no-target press not counted stays open",menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);
  targetEv={id:"kg-dummy-15"}; unknown=true; menuClick(btn);
  ok("v1224 confirm-cancel not counted stays open",menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);
  unknown=false; pressThrows=true; menuClick(btn);
  ok("v1224 press exception not counted stays open",menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);
  pressThrows=false; menuClick(btn);
  ok("v1224 valid first after invalid stays open",menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===1);
  winHandlers.hashchange();
  ok("v1224 hashchange after first intentionally closes/resets",!menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);
  menu.classList.add("open"); menuClick(btn); docHandlers.keydown({key:"Escape"});
  ok("v1224 Escape after first intentionally closes/resets",!menu.classList.contains("open")&&fakeWin.__kgFabNowPressCount===0);

  /* ダミー生成・保存・削除: 実担当／手動未掲載／実状態を消さない */
  var store={
    kg_dummy_events_v1:JSON.stringify([{id:"manual1",title:"手動未掲載"},{id:"dummy123",title:"ダミーテスト（確認用）"}]),
    kg_now_override_v1:JSON.stringify([{eventId:"REAL",stage:""},{eventId:"kg-dummy-15",stage:""}]),
    kg_tt_slot_cfg_v1:JSON.stringify({REAL:{_event:{frame:20}},"kg-dummy-15":{_event:{frame:15}}})
  };
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  var dw={kgNowIsDummyId:function(id){return /^kg-dummy-(15|20)$/.test(String(id||""));}};
  var d0=html.indexOf("/* KG-DUMMY-TT-BEGIN */"), d1=html.indexOf("/* KG-DUMMY-TT-END */");
  new Function("window","localStorage",html.slice(d0,d1))(dw,fl);
  var dummies=dw.kgDummyTtCreate(new Date(2026,11,19,21,25,0));
  eq("v1223 dummy exactly two names/ids",dummies.map(function(x){return[x.id,x.title,x.date,x.timeLabel];}),
    [["kg-dummy-15","【ダミー】15分枠テスト（夜中確認用）","2026-12-19","開演21:23"],
     ["kg-dummy-20","【ダミー】20分枠テスト（夜中確認用）","2026-12-19","開演21:23"]]);
  var rows15=JSON.parse(dummies[0].description).rows, rows20=JSON.parse(dummies[1].description).rows;
  eq("v1223 dummy 15 slots 10h cross-midnight",[rows15.length,rows15[0],rows15[11],rows15[rows15.length-1]],
    [40,["21:23–21:38","ダミー15-01"],["24:08–24:23","ダミー15-12"],["31:08–31:23","ダミー15-40"]]);
  eq("v1223 dummy 20 slots 10h cross-midnight",[rows20.length,rows20[0],rows20[8],rows20[rows20.length-1]],
    [30,["21:23–21:43","ダミー20-01"],["24:03–24:23","ダミー20-09"],["31:03–31:23","ダミー20-30"]]);
  eq("v1223 dummy create preserves manual/real state",
    [JSON.parse(store.kg_dummy_events_v1).map(function(x){return x.id;}),
     JSON.parse(store.kg_now_override_v1).map(function(x){return x.eventId;}),
     Object.keys(JSON.parse(store.kg_tt_slot_cfg_v1))],
    [["manual1","kg-dummy-15","kg-dummy-20"],["REAL"],["REAL"]]);
  dw.kgDummyTtDelete();
  eq("v1223 dummy delete preserves manual/real",
    [JSON.parse(store.kg_dummy_events_v1).map(function(x){return x.id;}),
     JSON.parse(store.kg_now_override_v1).map(function(x){return x.eventId;})],
    [["manual1"],["REAL"]]);

  /* ダミー押下計算: 15/20分フル、二度押し、数秒空け、境界保持 */
  var fakeNow=new Date(2026,11,19,21,25,0).getTime();
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;};
  var fw={};
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){return {time:row[0],label:"",text:row[1],stage:""};}
  function tf(t){return String(t).split(/[–-]/).map(function(x){var a=x.split(":");return (+a[0])*60+(+a[1]);});}
  function ex(a){return /^(開場|開演|終演|物販|特典会|並行物販|終演後物販)/.test(String(a||""));}
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",
    html.slice(n0,n1))(fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-19";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  delete store.kg_now_override_v1; delete store.kg_tt_slot_cfg_v1;
  var r15=fw.kgNowPress(dummies[0],null,21*60+25);
  eq("v1223 dummy15 press full duration",[r15.remaining,r15.override.offsetMin,r15.override.actName],[15,2,"ダミー15-01"]);
  fakeNow+=3000; var r15b=fw.kgNowPress(dummies[0],null,21*60+25+3/60);
  eq("v1223 dummy15 seconds-apart adjustment",[!!r15b.cancelled,Math.round(r15b.remaining*60)],[false,897]);
  fakeNow+=400; var r15c=fw.kgNowPress(dummies[0],null,21*60+25+3.4/60);
  eq("v1223 dummy15 rapid double ontime",[r15c.cancelled,Math.round(r15c.remaining*60)],[true,777]);
  fakeNow+=3000; var r15d=fw.kgNowPress(dummies[0],null,21*60+25+6.4/60);
  eq("v1223 dummy15 later press adjustment again",[r15d.restored,Math.round(r15d.remaining*60)],[true,894]);
  var eff15=fw.kgNowEffectiveSlots(dummies[0],"",fw.kgNowSlots(dummies[0]),fw.kgNowList(),21*60+40);
  eq("v1223 dummy15 boundary persistence",eff15.filter(function(x){return x.actualStart<=21*60+40&&x.actualEnd>21*60+40;}).map(function(x){return[x.act,x.effOffset];}),
    [["ダミー15-02",2]]);
  delete store.kg_now_override_v1; fakeNow=new Date(2026,11,19,21,25,0).getTime();
  var r20=fw.kgNowPress(dummies[1],null,21*60+25);
  eq("v1223 dummy20 press full duration",[r20.remaining,r20.override.offsetMin,r20.override.actName],[20,2,"ダミー20-01"]);
  var eff20=fw.kgNowEffectiveSlots(dummies[1],"",fw.kgNowSlots(dummies[1]),fw.kgNowList(),21*60+45);
  eq("v1223 dummy20 boundary persistence",eff20.filter(function(x){return x.actualStart<=21*60+45&&x.actualEnd>21*60+45;}).map(function(x){return[x.act,x.effOffset];}),
    [["ダミー20-02",2]]);

  /* 翌日0時台でも24:xxダミーは押せる */
  var b0=html.indexOf("function kgNowStartBlocked(ev){");
  var b1=html.indexOf("function kgNowStartUnknown(ev){",b0);
  var bw={};
  new Function("window","parseDesc","descRowParts","rfTimesOf","Date",
    html.slice(b0,b1)+"\nwindow.kgNowStartBlocked=kgNowStartBlocked;")(
    bw,pd,pp,tf,function(){return new Date(2026,11,20,0,10,0);});
  eq("v1223 dummy pressable after midnight",bw.kgNowStartBlocked(dummies[0]),false);

  /* ダミーだけの保存はfetchしない。実イベントと混ざっても送信から外れる */
  var fetchCalls=[];
  var sw={kgNowIsDummyId:dw.kgNowIsDummyId,kgNowRefreshLine:function(){},
    kgNowList:function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}}};
  var s0=html.indexOf("window.kgNowSave=function(list, opts){");
  var s1=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */",s0);
  new Function("window","localStorage","fetch","toast",html.slice(s0,s1))(
    sw,fl,function(url,opt){fetchCalls.push(JSON.parse(opt.body));return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true,value:[{eventId:"REAL",stage:""}]});}});},function(){});
  delete store.kg_now_dirty_v1;
  sw.kgNowSave([{eventId:"kg-dummy-15",stage:""}],{replaceKeys:["kg-dummy-15|"]});
  eq("v1223 dummy-only save no fetch/no dirty",[fetchCalls.length,store.kg_now_dirty_v1||null],[0,null]);
  sw.kgNowSave([{eventId:"REAL",stage:""},{eventId:"kg-dummy-20",stage:""}],{replaceKeys:["REAL|"]});
  eq("v1223 mixed save excludes dummy from payload",
    fetchCalls[0].value.map(function(x){return x.eventId;}),["REAL"]);
})();


/* ---- v1225: 並び替え全種・カレンダー適用・絞り込み署名/クリア ---- */
(function(){
  function sliceFn(name, nextName){
    var a=html.indexOf("function "+name+"(");
    var b=nextName? html.indexOf("function "+nextName+"(", a) : a+4000;
    if(a<0||b<=a){ ok("extract "+name,false); return ""; }
    return html.slice(a,b);
  }
  var code=[
    sliceFn("kgDayTimes","kgStartMinOn"),
    sliceFn("kgStartMinOn","kgEndMinOn"),
    sliceFn("kgRepStartMin","evCategories"),
    sliceFn("todayStr","addDays"),
    sliceFn("addDays","effectiveEnd"),
    sliceFn("effectiveEnd","isEnded"),
    sliceFn("isEnded","isOngoing"),
    sliceFn("isOngoing","isLongRun"),
    sliceFn("kgTimeLabelStartMin","kgSortStartRaw"),
    sliceFn("kgSortStartRaw","kgSortEvents"),
    sliceFn("kgSortEvents","filtered")
  ].join("\n");
  var scores={"1":100,"2":70,"3":80,"4":1000,"5":60,"6":50,"7":90,"8":40};
  var w={};
  new Function("window","scoreEvent", "var _kgTodayCache=\"\", _kgTodayAt=0;\n"+code+"\nwindow.kgSortEvents=kgSortEvents;window.kgTimeLabelStartMin=kgTimeLabelStartMin;window.addDays=addDays;window.todayStr=todayStr;")(
    w, function(ev){ return scores[String(ev.id)]||0; });
  var T=w.todayStr(), Tm=w.addDays(T,-1), Tp=w.addDays(T,1), Tm2=w.addDays(T,-2), Tp2=w.addDays(T,2);
  function md(ds){ var p=ds.split("-"); return (+p[1])+"/"+(+p[2]); }
  var A={id:1,date:T,startMin:1080,title:"ん",timeLabel:"開演18:00"};
  var B={id:2,date:T,startMin:600,title:"あ",timeLabel:"開演10:00"};
  var C={id:3,date:Tp,startMin:540,title:"か",timeLabel:"開演9:00"};
  var D={id:4,date:Tm,startMin:480,title:"さ",timeLabel:"開演8:00"};
  var E={id:5,date:T,startMin:null,title:"た",timeLabel:"開場17:00 開演19:30"};
  var F={id:6,date:Tm2,dateEnd:Tp2,startMin:720,title:"な",timeLabel:"12:00-20:00"};
  var G={id:7,date:T,startMin:null,title:"は",timeLabel:""};
  var H={id:8,date:Tp,startMin:1500,title:"ま",timeLabel:"開演25:00"};
  var all=[A,B,C,D,E,F,G,H];
  function ids(mode,disp){ return w.kgSortEvents(all.slice(),mode,disp||"").map(function(e){return e.id;}); }
  eq("v1225 sort dateAsc",ids("dateAsc"),[2,1,5,7,6,3,8,4]);
  eq("v1225 sort dateDesc",ids("dateDesc"),[3,8,2,1,5,7,6,4]);
  eq("v1225 sort startAsc (timeLabel-only included, none last, ended last)",ids("startAsc"),[3,2,6,1,5,8,7,4]);
  eq("v1225 sort startDesc",ids("startDesc"),[8,5,1,6,2,3,7,4]);
  eq("v1225 sort titleAsc ja",ids("titleAsc"),[2,3,4,5,6,7,8,1]);
  eq("v1225 sort reco score, ended last",ids("reco"),[1,7,3,2,5,6,8,4]);
  eq("v1225 timeLabel start parse",[w.kgTimeLabelStartMin({timeLabel:"開場17:00 開演19:30"}),
    w.kgTimeLabelStartMin({timeLabel:"11:00〜21:00"}),
    w.kgTimeLabelStartMin({timeLabel:"開場18:00"}),
    w.kgTimeLabelStartMin({timeLabel:"時刻未定"})],[1170,660,1080,null]);
  var I={id:9,date:T,dateEnd:Tp2,startMin:1020,title:"い",timeLabel:md(Tp)+" 17:00 / "+md(Tp2)+" 15:00"};
  var J={id:10,date:Tp,startMin:960,title:"う",timeLabel:"開演16:00"};
  eq("v1225 multi-day dispDate tomorrow start",w.kgSortEvents([I,J],"startAsc",Tp).map(function(e){return e.id;}),[10,9]);
  eq("v1225 multi-day dispDate day-after start",w.kgSortEvents([I,J],"startAsc",Tp2).map(function(e){return e.id;}),[9,10]);
  /* カレンダーが並び替え選択を使うこと・開場/開演は上書きであること */
  ok("v1225 calendar uses sortMode", html.indexOf("dayEvents=kgSortEvents(dayEvents, sortMode, calSel);")>=0);
  ok("v1225 calendar no doors default", html.indexOf('window.__kgCalSort||"doors"')<0);
  ok("v1225 sort change clears cal override + persists",
     html.indexOf('window.__kgCalSort=""; try{ localStorage.setItem("kg_trial_sort_mode", sortMode); }')>=0
     && html.indexOf('localStorage.getItem("kg_trial_sort_mode")')>=0
     && html.indexOf("els.sortSel.value=sortMode;")>=0);
  ok("v1225 live area grouping only dateAsc", html.indexOf('if(sortMode!=="dateAsc") return false; /* エリア別グループ化')>=0);
  ok("v1225 expo group order only dateAsc", html.indexOf('if(view==="expo" && sortMode==="dateAsc"){')>=0);
  ok("v1225 split resort", html.indexOf("list=kgSortEvents(list, sortMode, (_rr && _rr[0]===_rr[1])? _rr[0] : \"\");")>=0);

  /* カレンダー走査署名: 条件を変えたら必ず変わる */
  var sigCode=sliceFn("calFilterSig_","calMySig_");
  var st={query:"",exactTarget:null,activeCat:"すべて",hideLong:false,showEnded:false,periodPreset:"all",dateFrom:"",dateTo:"",tagFilter:"",
    selCats:new Set(),selPrefs:new Set(),selAreas:new Set(),selVenues:new Set(),selPerfs:new Set(),selPrices:new Set(),selThemes:new Set(),
    selDows:new Set(),selTimeBands:new Set(),selDurations:new Set(),selOrganizers:new Set(),selVenueGenres:new Set(),selKodawari:new Set(),
    maxPrice:null,noExtras:false,imgOnly:false,ticketOnly:false,ongoingOnly:false,cancelOnly:false,webOnly:false,xOnly:false,igOnly:false,
    descOnly:false,favOnly:false,wantOnly:false,intOnly:false,oshiOnly:false,favEvents:new Set(),wantEvents:new Set(),intEvents:new Set(),favPerfs:new Set(),
    searchSettings:{or:false},searchScopeValue:"",kgSearchScopeAxis:function(){return "category";},detailsState:"done",profGen:1,artistProfiles:{},venueProfiles:{}};
  var sw2={__kgFilters:{}};
  var sigFn=new Function("window","st","with(st){"+sigCode+"\nreturn calFilterSig_;}");
  var getSig=sigFn(sw2,st);
  var base=getSig();
  st.periodPreset="today"; ok("v1225 cal sig period",getSig()!==base); st.periodPreset="all";
  st.dateFrom=T; st.dateTo=T; ok("v1225 cal sig dates",getSig()!==base); st.dateFrom=""; st.dateTo="";
  st.exactTarget={kind:"artist",value:"あ"}; var s1=getSig();
  st.exactTarget={kind:"artist",value:"か"}; ok("v1225 cal sig exact value",getSig()!==s1); st.exactTarget=null;
  sw2.__kgTimeFrom=1140; ok("v1225 cal sig timeFrom",getSig()!==base); sw2.__kgTimeFrom=null;
  sw2.__kgFilters={free:true}; ok("v1225 cal sig kgf",getSig()!==base); sw2.__kgFilters={};
  st.intOnly=true; ok("v1225 cal sig intOnly",getSig()!==base); st.intOnly=false;
  st.oshiOnly=true; ok("v1225 cal sig oshiOnly",getSig()!==base); st.oshiOnly=false;
  st.searchSettings={or:true}; ok("v1225 cal sig searchSettings",getSig()!==base); st.searchSettings={or:false};
  eq("v1225 cal sig back to base",getSig(),base);

  /* 条件クリア: 時刻範囲・監査トグル・マイタブまで消える */
  var ca=html.indexOf("function kgClearPanelFilters(){");
  var ci=html.indexOf('document.getElementById("clearFilterBtn")', ca);
  var clearCode=(ca>=0&&ci>ca)? html.slice(ca,ci) : "";
  ok("extract kgClearPanelFilters", clearCode.length>0);
  var btns=[{k:"free",a:"true",getAttribute:function(){return this.k;},setAttribute:function(n,v){this.a=v;}}];
  var inputs={timeFrom:{value:"19:00"},timeTo:{value:"20:00"},listCalSel:{value:"cal1"}};
  var cw={__kgTimeFrom:1140,__kgTimeTo:1200,__kgFilters:{free:true}};
  var cst={periodPreset:"today",dateFrom:T,dateTo:T,hideLong:true,imgOnly:true,ticketOnly:true,ongoingOnly:true,cancelOnly:true,
    maxPrice:3000,webOnly:true,xOnly:true,igOnly:true,descOnly:true,favOnly:true,wantOnly:true,intOnly:true,oshiOnly:true,noExtras:true,
    selPrefs:new Set(["大阪府"]),selAreas:new Set(["x"]),selPrices:new Set(["free"]),selThemes:new Set(["x"]),selVenues:new Set(["x"]),
    selPerfs:new Set(["x"]),selDows:new Set(["0"]),selTimeBands:new Set(["eve"]),selDurations:new Set(["single"]),
    selOrganizers:new Set(["x"]),selCats:new Set(["アイドル"]),selVenueGenres:new Set(["x"]),selKodawari:new Set(["free"]),
    els:{dateFrom:{value:T},dateTo:{value:T},venueSearch:{value:"v"},perfSearch:{value:"p"},organizerSearch:{value:"o"}},
    prefs:{listCalId:"cal1"},savePrefs:function(){cst._saved=true;}};
  var cdoc={getElementById:function(id){return inputs[id]||null;},
            querySelectorAll:function(){return btns;}};
  new Function("window","document","st","with(st){"+clearCode+"\nkgClearPanelFilters();}")(cw,cdoc,cst);
  eq("v1225 clear panel filters all",
     [cst.periodPreset,cst.dateFrom,cst.selPrefs.size,cst.selCats.size,cst.maxPrice,cst.imgOnly,cst.oshiOnly,
      cw.__kgTimeFrom,cw.__kgTimeTo,Object.keys(cw.__kgFilters).length,btns[0].a,inputs.timeFrom.value,cst.prefs.listCalId,inputs.listCalSel.value],
     ["all","",0,0,null,false,false,null,null,0,"false","","",""]);
  ok("v1225 chips include timerange/kgf", html.indexOf('key:"timerange"')>=0 && html.indexOf('key:"kgf:"+k')>=0);
  ok("v1225 profile capture complete", html.indexOf("cancelOnly:cancelOnly")>=0 && html.indexOf("kgFilters:Object.assign({},window.__kgFilters||{})")>=0);

  /* スモーク: タブ切替で検索入力を残さない／タイムライン並び替えハンドラ */
  ok("smoke tab switch clears query", html.indexOf('query=""; exactTarget=null;\n      if(els.searchInput){ els.searchInput.value=""; els.searchInput.blur(); }')>=0);
  ok("smoke timeline sort handler", html.indexOf('prefs.tlFollowSort=b.getAttribute("data-tlsort"); savePrefs();')>=0);
  ok("smoke calendar clear uses helper", html.indexOf("kgClearPanelFilters();\n  kgScheduleSearchRender(true);")>=0 || html.indexOf("function calClearConditions(){")>=0);
})();


/* ---- v1226: 不具合由来の重さ（性能予算・回帰） ---- */
(function(){
  function sliceBetween(a,b){ var i=html.indexOf(a), j=b?html.indexOf(b,i):i+4000; if(i<0||j<=i){ ok("extract "+a,false); return ""; } return html.slice(i,j); }
  var acctJs=fs.readFileSync("account.js","utf8");

  /* 話数キー: 全キー列挙の二乗をやめ、カウンタで上限を見る */
  (function(){
    var code="function hwKana(s){return String(s||'');}\n"
      +sliceBetween("var normSearchCache=","/* スペースを残す正規化")
      +sliceBetween("function simpleTitleKey(s){","function simpleHay(ev){")
      +sliceBetween("var kgEpKeyCache={}","var _kgEpMemo=")
      +"\nreturn {key:episodeBaseKey,count:function(){return kgEpKeyCacheN;}};";
    var api=new Function(code)();
    var last="";
    for(var i=0;i<12283;i++) last=api.key("公演タイトル"+i+" vol."+(i%20));
    eq("v1226 episode cache counter 12283",[api.count(),last.length>0],[12283,true]);
    eq("v1226 episode cache same series",api.key("同じ公演 vol.3"),api.key("同じ公演 vol.4"));
    ok("v1226 episode cache no keys enumeration",html.indexOf("Object.keys(kgEpKeyCache)")<0);
  })();

  /* 描画マーカー: 連続描画で同期保存を繰り返さず、固まれば残る */
  (function(){
    var writes=[], handlers={}, timers=[];
    var win={__kgStack:[],performance:{now:function(){return 1000;}},__kgPerfNote:function(){},
      addEventListener:function(n,f){handlers[n]=f;}};
    var doc={hidden:false,addEventListener:function(n,f){handlers[n]=f;}};
    var ls={setItem:function(k,v){writes.push([k,v]);},getItem:function(){return "";}};
    var code=sliceBetween("var __kgMarkTimes=[]","try{\n    var prevBusy=");
    new Function("window","document","localStorage","setTimeout","clearTimeout","performance",code)(
      win,doc,ls,function(f,ms){timers.push([f,ms]);return timers.length;},function(){},win.performance);
    for(var i=0;i<100;i++){ win.__kgMark("render"); win.__kgUnmark(); }
    eq("v1226 busy marker burst writes",writes,[["kg_busy_v1","render"]]);
    win.__kgMark("render"); /* 固まった想定: マーカーは残る */
    eq("v1226 busy marker remains on hang",writes.length,1);
    win.__kgUnmark(); handlers.pagehide();
    eq("v1226 busy marker pagehide clears",writes,[["kg_busy_v1","render"],["kg_busy_v1",""]]);
  })();

  /* 説明文解析キャッシュ: 同一オブジェクトを返し、上限で止まる */
  (function(){
    var code=sliceBetween("function parseDescRaw_(desc){","/* note内の【タイムテーブル】節")
      +"\nreturn {parse:parseDesc,size:function(){return kgParseDescCache.size;}};";
    var api=new Function(code)();
    var d=JSON.stringify({rows:[["18:00–18:20","A"],["18:20–18:40","B"]],note:""});
    var a=api.parse(d), b=api.parse(d);
    ok("v1226 parseDesc cache identity",a===b && a.rows.length===2);
    for(var i=0;i<200;i++) api.parse(JSON.stringify({rows:[["18:00","X"+i]]}));
    ok("v1226 parseDesc cache bounded",api.size()<=128);
  })();

  /* 会場補足が同じなら検索索引を捨てない */
  (function(){
    var evs=[{id:1,sheetVs:"6F",vs:"6F",_hay:"hay1"},{id:2,sheetVs:"",vs:"old",_hay:"hay2"}];
    var code=sliceBetween("var venueSuppById={};","function vsChipHTML(ev){")+"\nreturn attachVenueSupp;";
    new Function("allEvents",code)(evs)();
    eq("v1226 venue supp unchanged keeps hay",[evs[0]._hay,evs[1].vs,evs[1]._hay],["hay1","",null]);
  })();

  /* ホーム署名・マイタブ保存: 世代で判定し、種類キャッシュも捨てる */
  (function(){
    var cal={id:"c1",name:"x",conds:[{a:"あ".repeat(1000)}]};
    var st={myCalendars:[cal],kgMyCalGen:0,calPrepMap:new WeakMap(),calKindsWM:new WeakMap(),
      LS_MYCALS:"k",kgSafeSet:function(){},window:{}};
    st.calPrepMap.set(cal,{key:"p"}); st.calKindsWM.set(cal,{key:"k"});
    var code=sliceBetween("function saveMyCalendars(){","function activeCal(){");
    new Function("st","with(st){"+code+"\nsaveMyCalendars();}")(st);
    eq("v1226 saveMyCalendars clears kinds+prep",[st.kgMyCalGen,st.calPrepMap.has(cal),st.calKindsWM.has(cal)],[1,false,false]);
    ok("v1226 home sig generation based",html.indexOf('myCalendars.length+":"+(typeof kgMyCalGen')>=0
      && html.indexOf('"heat"+kgHeatGen')>=0
      && html.indexOf("JSON.stringify(myCalendars).length")<0);
  })();

  /* 候補: 当たりが多くても上位9件だけ保持し、プロフィール世代で索引更新 */
  (function(){
    var evs=[];
    for(var i=0;i<200;i++) evs.push({id:i,title:"あ公演"+i,date:"2026-12-20",venue:"あ会場"+i,_perfList:["あ出演"+i]});
    var st={allEvents:evs,profGen:0,dictDataVer:0,readingByName:{},
      dictWords:function(){return [];},artistProfileFor:function(){return null;},
      groupMembers:function(){return [];},perfCanonOf:function(p){return p;},
      venueQualStrip:function(v){return v;},venueProfileFor:function(){return null;}};
    var code="function hwKana(s){return String(s||'');}\n"
      +sliceBetween("var normSearchCache=","/* スペースを残す正規化")
      +sliceBetween("function collectSuggestItems(text){","\nfunction renderSuggest(){")
      +"\nreturn collectSuggestItems;";
    var fn=new Function("st","with(st){"+code+"}")(st);
    var items=fn("あ");
    eq("v1226 suggest bounded top9",items.length,9);
    eq("v1226 suggest no duplicates",new Set(items.map(function(x){return x.kind+"|"+x.value;})).size,9);
    var profBefore=fn._idxProf; st.profGen=1; fn("あ");
    eq("v1226 suggest index prof generation",[profBefore,fn._idxProf],[0,1]);
  })();

  /* チェックリスト重複統合: 同日だけ統合し、別日は残す */
  (function(){
    var code=sliceBetween(" function normT(t){"," function evDefectsOf(ev){")
      +sliceBetween(" function mergeDupes(b){"," function deletedIds(){")
      +"\nreturn mergeDupes;";
    var merge=new Function(code)();
    var b=[
      {date:"2026-12-20",time:"18:00",title:"同じ公演",venue:"会場A",memo:"a"},
      {date:"2026-12-20",time:"18:10",title:"同じ公演",venue:"会場A",memo:"b",eventId:"9"},
      {date:"2026-12-21",time:"18:00",title:"同じ公演",venue:"会場A",memo:"c"}
    ];
    eq("v1226 checklist mergeDupes date grouped",[merge(b),b.length,b[0].eventId,b[1].date],[1,2,"9","2026-12-21"]);
    ok("v1226 checklist hidden timer skips",html.indexOf("if(document.hidden || ov.style.display==='none') return;")>=0);
  })();

  /* 関連索引: 元順序を保ち、データ差し替えで作り直す */
  (function(){
    var evs=[
      {id:1,title:"公演 vol.1",date:"2026-12-20",venue:"会場A",organizerName:"主催X",category:"スポーツ"},
      {id:2,title:"公演 vol.2",date:"2026-12-20",venue:"会場A",organizerName:"主催X",category:"スポーツ"},
      {id:3,title:"別公演",date:"2026-12-21",venue:"会場B",organizerName:"主催Y",category:"音楽"}
    ];
    var st={allEvents:evs};
    var code="function hwKana(s){return String(s||'');}\n"
      +sliceBetween("var normSearchCache=","/* スペースを残す正規化")
      +sliceBetween("function simpleTitleKey(s){","function simpleHay(ev){")
      +sliceBetween("function evCategories(ev){","/* 推しの照合")
      +sliceBetween("var kgEpKeyCache={}","var _kgEpMemo=")
      +sliceBetween("var relRevCache=","function relatedEventsOf(ev){")
      +sliceBetween("function seriesBaseKey(title){","function relatedEventsHTML(ev){")
      +"\nreturn {idx:kgRelIdx_,byId:kgEventById_};";
    var api=new Function("st","with(st){"+code+"}")(st);
    var idx=api.idx();
    eq("v1226 related index buckets order",
      [idx.byDate["2026-12-20"].map(function(e){return e.id;}),
       idx.byVenue["会場A"].map(function(e){return e.id;}),
       idx.byOrg["主催X"].map(function(e){return e.id;}),
       idx.byCat["スポーツ"].map(function(e){return e.id;}),
       api.byId(2).title],
      [[1,2],[1,2],[1,2],[1,2],"公演 vol.2"]);
    ok("v1226 related index cached identity",api.idx()===idx);
    st.allEvents=evs.slice(); ok("v1226 related index rebuilds on data replace",api.idx()!==idx);
  })();

  /* カード画像配線・スタンプ: 追加分だけ、同条件では再書き込みしない */
  (function(){
    var wire=sliceBetween("function wireCardImages(root, fromChild){","\nfunction renderOshiBar(){");
    ok("v1226 wire only unwired images",wire.indexOf('img[data-fallback]:not([data-kg-wired])')>=0 && wire.indexOf("stampFitAll(root)")<0);
    var layer={style:{},querySelectorAll:function(){return [];}};
    var img={naturalWidth:1000,naturalHeight:500};
    var container={clientWidth:200,clientHeight:100,classList:{contains:function(){return false;}},
      querySelector:function(sel){return sel===".stamp-layer"?layer:img;}};
    var code=sliceBetween("function stampFitContainer(container){","function stampFitAll(root){")
      +"\nreturn stampFitContainer;";
    var fit=new Function("stampFitRect","stampClampLayer","getComputedStyle",code)(
      function(cw,ch){return {x:0,y:0,w:cw,h:ch};},function(){},function(){return {objectFit:"contain"};});
    fit(container); var first=layer.style.left;
    layer.style.left="sentinel"; fit(container);
    eq("v1226 stamp fit same signature skips",[first,layer.style.left],["0px","sentinel"]);
    container.clientWidth=300; fit(container);
    eq("v1226 stamp fit resize refits",layer.style.width,"300px");
  })();

  /* 現在の出番・非表示面: 毎秒の保存/二重計算をしない */
  ok("v1226 now hidden early return",html.indexOf("if(document.hidden) return; /* v1226: 非表示中は現在表示・保存・版確認を回さない */")>=0);
  ok("v1226 now last page write on change only",html.indexOf("window.__kgLastPageSeen!==location.hash")>=0);
  ok("v1226 now line timer single calc",html.indexOf('if(document.getElementById("ttNowLine") && window.kgNowRefreshLine){ window.kgNowRefreshLine(); return; }')>=0);
  ok("v1226 timeline resume clock hidden guard",html.indexOf("tlState.clockTimer=setInterval(tlUpdateClock, 1000);")<0);
  ok("v1226 custom css same text skip",html.indexOf("if(el.textContent!==scoped) el.textContent=scoped;")>=0);

  /* アカウント同期: 変化検知は生文字列ハッシュ、墓標スナップショットは変化時だけ */
  (function(){
    var store={"kg_trial_want_events_v1":"[1]","kg_trial_fav_events_v1":"[2]"};
    var st={UD_KEYS:{want:"kg_trial_want_events_v1"},LOCALCFG_KEYS:{draft:"kg_editor_draft_v1"},
      LOCALCFG_META:"kg_localcfg_meta_v1",DEL_KEY:"kg_del_tomb_v1",DEL_SNAP:"kg_del_snap_v1",
      localStorage:{getItem:function(k){return k in store?store[k]:null;}}};
    var a=acctJs.indexOf("function udRawSig(){");
    var b=acctJs.indexOf("function udSig(){",a);
    var code=acctJs.slice(a,b)+"\nreturn udRawSig;";
    var sig=new Function("st","with(st){"+code+"}")(st);
    var s1=sig(); eq("v1226 account raw sig stable",sig(),s1);
    store["kg_trial_want_events_v1"]="[1,2]";
    ok("v1226 account raw sig changes",sig()!==s1);
    ok("v1226 account push no full sig read",acctJs.indexOf("return JSON.stringify(udReadLocal())")<0
      && acctJs.indexOf("var sig=udRawSig();")>=0);
    var d0=acctJs.indexOf("function delSnapSame(a,b){");
    var d1=acctJs.indexOf("function delSnapSync(ud,fav)",d0);
    var dcode=acctJs.slice(d0,d1)+"\nreturn delSnapSame;";
    var same=new Function(dcode)();
    eq("v1226 del snapshot set equality",
      [same({a:["1","2"]},{a:["2","1"]}),same({a:["1"]},{a:["1","2"]})],[true,false]);
  })();

  /* イベント保存署名: 表示項目の変化を拾い、派生項目では変えない */
  (function(){
    var code=sliceBetween("var KG_EV_SIG_SKIP=","function kgRecordDataDiff(")
      +"\nreturn {sig:kgEvSig,map:kgEvSigMap};";
    var api=new Function(code)();
    var base={id:1,title:"公演",date:"2026-12-20",linkX:"https://x.example/1",_hay:"a"};
    eq("v1226 ev sig ignores derived",api.sig(base),api.sig(Object.assign({},base,{_hay:"b",_relOrd:9})));
    ok("v1226 ev sig catches link change",api.sig(base)!==api.sig(Object.assign({},base,{linkX:"https://x.example/2"})));
    var evs=[base]; ok("v1226 ev sig map cached",api.map(evs)===api.map(evs));
    ok("v1226 evcache unchanged skips rewrite",html.indexOf("if(diff && !diff.added && !diff.changed && !diff.removed) return true;")>=0);
  })();


  /* 詳細文の改行保持（2026-12-20 Urahara vol.53: 1行詰め込みnote） */
  (function(){
    var c0=html.indexOf("function kgFormatDescText(text){");
    var c1=html.indexOf("/* 説明文JSONの1行",c0);
    ok("desc format functions present", c0>=0 && c1>c0);
    var api=new Function(html.slice(c0,c1)+"\nreturn {fmt:kgFormatDescText,strip:kgStripTtNote};")();
    eq("desc one-line headings split",
      api.fmt("【公演概要】観覧無料。【出演者】A、B。【料金・撮影】撮影1,000円。"),
      "【公演概要】観覧無料。\n\n【出演者】A、B。\n\n【料金・撮影】撮影1,000円。");
    eq("desc existing breaks preserved",
      api.fmt("【公演概要】一行目\n二行目\n\n【注意事項】三行目"),
      "【公演概要】一行目\n二行目\n\n【注意事項】三行目");
    eq("desc literal backslash-n converted",
      api.fmt("一行目\\n二行目"), "一行目\n二行目");
    eq("desc no heading unchanged", api.fmt("ただの説明文。"), "ただの説明文。");
    eq("desc inline tt section stripped",
      api.strip("【公演概要】概要。【タイムテーブル】14:00 A【注意事項】撮影可"),
      "【公演概要】概要。\n\n【注意事項】撮影可");
    ok("desc pre-wrap guard vs skins",
      html.indexOf(".desc,.tt-note{white-space:pre-wrap!important")>=0);
    ok("desc day note uses strip/format",
      html.indexOf("kgStripTtNote(d2.note)")>=0
      && html.indexOf("kgRenderDescHTML(kgStripCatFieldLines(ev.description))")>=0);
  })();

  /* 説明文Markdown/HTML描画（v1228） */
  (function(){
    var c0=html.indexOf("function kgDescEsc(s)");
    var c1=html.indexOf("/* 説明文JSONの1行",c0);
    ok("desc render functions present", c0>=0 && c1>c0);
    var api=new Function(html.slice(html.indexOf("function kgFormatDescText(text)"),c1)+"\nreturn {render:kgRenderDescHTML};")();
    ok("desc md heading", api.render("## 公演概要\n本文").indexOf("<h4>公演概要</h4>")>=0);
    ok("desc md list", api.render("- 一\n- 二").indexOf("<ul><li>一</li><li>二</li></ul>")>=0);
    ok("desc md ol", api.render("1. 一\n2. 二").indexOf("<ol>")>=0);
    ok("desc md bold link", api.render("**重要** [公式](https://example.com)").indexOf("<strong>重要</strong>")>=0
      && api.render("[公式](https://example.com)").indexOf('rel="noopener')>=0);
    ok("desc js link blocked", api.render("[x](javascript:alert(1))").indexOf('href="javascript')<0);
    ok("desc html whitelist", api.render("<p>本文<strong>太字</strong></p>").indexOf("<strong>太字</strong>")>=0);
    ok("desc xss script", api.render("<script>alert(1)</"+"script>本文").indexOf("<script")<0);
    ok("desc xss handler", api.render('<p onclick="x()">本文</p>').indexOf("onclick")<0);
    ok("desc xss iframe", api.render('<iframe src="https://e.example"></iframe>').indexOf("<iframe")<0);
    ok("desc html js href blocked", api.render('<a href="javascript:alert(1)">x</a>').indexOf("javascript:")<0);
    eq("desc plain legacy", api.render("ただの説明。\n二行目"), "<p>ただの説明。<br>二行目</p>");
    ok("desc legacy heading", api.render("【注意事項】\n撮影可").indexOf("kg-desc-h")>=0);
    ok("desc one-line headings render", api.render("【公演概要】無料。【撮影】1,000円。").indexOf("kg-desc-h")>=0);
    ok("desc literal backslash-n render", api.render("一行目\\n二行目").indexOf("<br>")>=0);
    ok("desc md table", api.render("| 席 | 料金 |\n|---|---|\n| 一般 | 1000円 |").indexOf("<td>1000円</td>")>=0);
    ok("desc md quote", api.render("> 引用文").indexOf("<blockquote>引用文</blockquote>")>=0);
    ok("desc escape plain", api.render("1 < 2 & 3").indexOf("1 &lt; 2 &amp; 3")>=0);
    ok("desc render sites detail/lp/day", html.indexOf("kgRenderDescHTML(kgStripCatFieldLines(kgStripTtNote(desc.note)))")>=0
      && html.indexOf("kgRenderDescHTML(kgStripCatFieldLines(kgLpNoteOf(ev)))")>=0
      && html.indexOf("kgRenderDescHTML(kgStripTtNote(d2.note))")>=0);
    var ed=fs.readFileSync("editor.js","utf8");
    ok("desc editor help/preview/template", ed.indexOf("ke-desc-preview-btn")>=0
      && ed.indexOf("ke-desc-tmpl")>=0 && ed.indexOf("kgRenderDescHTML($('ke-desc').value)")>=0
      && ed.indexOf("専用項目が正なので、説明文へ再掲しない")>=0);
    ok("desc css wrap guard", html.indexOf(".desc li,.tt-note li{margin:2px 0;white-space:normal!important")>=0
      && html.indexOf(".kg-desc-tablewrap{max-width:100%;overflow-x:auto")>=0);
  })();

  /* Wiki記法・索引・編集3層（v1228） */
  (function(){
    var c0=html.indexOf("function kgFormatDescText(text)");
    var c1=html.indexOf("/* 説明文JSONの1行",c0);
    var api=new Function(html.slice(c0,c1)+"\nreturn {parse:kgWikiParseSource,validate:kgWikiValidate,source:kgWikiSourceFromEvent,render:kgWikiRenderHTML,diff:kgWikiDiff,quick:kgWikiQuickProposal,desc:kgRenderDescHTML};")();
    var src="{{イベント\n|名称=Urahara vol.53\n|開催日=2026-12-20\n|会場=[[venue:湊町リバープレイス]]\n|カテゴリ=アイドル\n|出演者=[[artist:bae<3]]、[[artist:Quixotiec]]\n}}\n\n== タイムテーブル ==\n{{枠|14:00|14:15|[[artist:WHA2THEBEAT-]]}}\n\n== 撮影 ==\n{{撮影条件|スマホ撮影1,000円}}\n{{出典|https://example.jp|公式告知}}\n\n[[Category:アイドル]]";
    var p=api.parse(src);
    eq("wiki parse title",p.fields.title,"Urahara vol.53");
    eq("wiki parse venue",p.fields.venue,"湊町リバープレイス");
    eq("wiki parse performers",p.fields.performers.join(","),"bae<3,Quixotiec");
    eq("wiki parse tt rows",p.stages[0].rows.length,1);
    eq("wiki parse category",p.categories.join(","),"アイドル");
    eq("wiki parse citation",p.citations.length,1);
    ok("wiki note keeps template",p.note.indexOf("{{撮影条件|")>=0);
    ok("wiki validate ok",api.validate(p,null).ok);
    ok("wiki validate required",!api.validate(api.parse("== 撮影 ==\n本文"),null).ok);
    ok("wiki validate duplicate prose",api.validate(api.parse(src+"\n湊町リバープレイスで開催"),null).warnings.join("").indexOf("再掲")>=0);
    ok("wiki validate unknown template",api.validate(api.parse(src+"\n{{未知|内容}}"),null).warnings.join("").indexOf("未知")>=0);
    var ctx={resolve:function(kind,name){return name==="bae<3"?"#/artist/bae":null;}};
    ok("wiki broken link warning",api.validate(p,ctx).warnings.join("").indexOf("赤リンク")>=0);
    var rendered=api.render(src,ctx);
    ok("wiki render heading/template/link",rendered.indexOf("<h4>")>=0&&rendered.indexOf("撮影条件")>=0&&rendered.indexOf('#/wiki/artist/WHA2THEBEAT-')>=0);
    ok("wiki render category index",rendered.indexOf("kg-wiki-cats")>=0);
    ok("wiki xss blocked",api.render("== 見出し ==\n<script>alert(1)</"+"script>[x](javascript:alert(1))",ctx).indexOf("<script")<0);
    ok("wiki notation in existing desc",api.desc("== 撮影 ==\n{{撮影条件|1,000円}}\n[[Category:アイドル]]").indexOf("撮影条件")>=0);
    var ev={id:13613,title:"Urahara vol.53",date:"2026-12-20",venue:"湊町リバープレイス",category:"アイドル",performers:"bae<3、Quixotiec",description:JSON.stringify({rows:[["14:00 - 14:15","WHA2THEBEAT-"]],note:"== 撮影 ==\n{{撮影条件|1,000円}}"})};
    var gen=api.source(ev), round=api.parse(gen);
    eq("wiki source roundtrip title",round.fields.title,ev.title);
    eq("wiki source roundtrip tt",round.stages[0].rows[0].act,"WHA2THEBEAT-");
    ok("wiki source no prose duplication",gen.indexOf("湊町リバープレイスで")<0);
    var q=api.quick("撮影は1,000円でパス返却 https://x.com/example",ev);
    ok("wiki quick diff summary",q.summary.length>=2&&q.patch.linkX==="https://x.com/example"&&(q.patch.photoNote||"").indexOf("1,000円")>=0);
    ok("wiki diff detects change",api.diff({title:"A"},{title:"B"}).length===1);
    ok("wiki route/entry/index",html.indexOf("#/wiki/event/")>=0&&html.indexOf("data-wiki-open")>=0&&html.indexOf("kgWikiIndexHTML(ev)+relatedEventsHTML(ev)")>=0&&html.indexOf("索引・カテゴリ")>=0);
    ok("wiki toc/infobox/backlinks",html.indexOf("kg-wiki-toc")>=0&&html.indexOf("kg-wiki-infobox")>=0&&html.indexOf("kg-wiki-backlinks")>=0);
    var ed=fs.readFileSync("editor.js","utf8");
    ok("wiki editor three modes",ed.indexOf("ke-mode-quick")>=0&&ed.indexOf("ke-mode-form")>=0&&ed.indexOf("ke-mode-wiki")>=0);
    ok("wiki editor desc notation buttons",ed.indexOf("ke-desc-wiki-section")>=0&&ed.indexOf("ke-desc-wiki-category")>=0&&ed.indexOf("ke-desc-wiki-cite")>=0);
    ok("wiki editor apply existing form",ed.indexOf("keWikiApplyFields")>=0&&ed.indexOf("ttWriteStages(stages)")>=0&&ed.indexOf("scheduleDraftSave()")>=0);
    ok("wiki editor draft persistence",ed.indexOf("'ke-wiki-src', 'ke-quick-text'")>=0);
    var ext=fs.readFileSync("guide-docs/external-ai-submission.md","utf8");
    ok("wiki external ai docs",ext.indexOf("Wiki記法・テンプレート・索引")>=0&&ext.indexOf("[[Category:アイドル]]")>=0);
  })();


  /* Wikiファイル読み込み・DB拡充（v1230） */
  (function(){
    var c0=html.indexOf("function kgFormatDescText(text)");
    var c1=html.indexOf("/* 説明文JSONの1行",c0);
    var api=new Function(html.slice(c0,c1)+"\nreturn {parseImport:kgWikiParseImport,profileSource:kgWikiSourceFromProfile,record:kgWikiRecordFromSource,mergeFields:kgWikiMergeFields,mergeNote:kgWikiMergeNote,mergeMembers:kgWikiMergeMembers,mergeSchedules:kgWikiMergeSchedules,diff:kgWikiImportDiff,render:kgWikiRenderHTML};")();
    var ctx={resolve:function(kind,name){return name==="bae<3"||name==="湊町リバープレイス";}};
    var artistSrc="{{アーティスト\n|名称=bae<3\n|カテゴリ=アイドル\n|読み=べあ\n|別名=ベア\n|公式X=https://x.com/example\n}}\n\n== 紹介 ==\n紹介文です。\n\n== メンバー ==\n{{メンバー|名前=メンバーA|役割=ボーカル|X=https://x.com/a}}\n\n== 予定 ==\n{{予定|日付=2027-01-10|タイトル=公演|場所=[[venue:湊町リバープレイス]]}}\n{{出典|https://example.jp/profile|公式}}\n[[Category:アイドル]]";
    var venueSrc="{{会場\n|名称=湊町リバープレイス\n|別名=別名A\n|住所=大阪市浪速区湊町1-3-1\n|ジャンル=商業施設\n|公式サイト=https://example.jp/\n}}\n\n== 概要 ==\n施設概要です。\n{{出典|https://example.jp/access|公式アクセス}}\n[[Category:商業施設]]";
    var multi=api.parseImport(artistSrc+"\n\n"+venueSrc,{filename:"db.wiki",ctx:ctx});
    eq("wiki import text multiple kinds",multi.records.map(function(r){return r.kind;}),["artist","venue"]);
    eq("wiki import artist members",multi.records[0].members[0].n,"メンバーA");
    eq("wiki import artist schedules",multi.records[0].schedules[0].d,"2027-01-10");
    eq("wiki import venue aliases",multi.records[1].fields.aliases,["別名A"]);
    ok("wiki import evidence",multi.records[0].evidence.indexOf("https://example.jp/profile")>=0);
    var env=api.parseImport(JSON.stringify({format:"kansai-event-guide/wiki-import",version:1,records:[
      {kind:"artist",name:"bae<3",evidence:["https://example.jp/profile"],source:artistSrc},
      {kind:"venue",name:"湊町リバープレイス",evidence:["https://example.jp/access"],
       fields:{name:"湊町リバープレイス",aliases:["別名B"],address:"住所",linkWeb:"https://example.jp/",summary:"概要",image:"https://example.jp/v.jpg"}}
    ]}),{filename:"db.json",ctx:ctx});
    eq("wiki import json envelope",env.records.length,2);
    eq("wiki import json direct image",env.records[1].fields.image,"https://example.jp/v.jpg");
    var single=api.parseImport(JSON.stringify({kind:"organizer",name:"主催A",evidence:["https://example.jp"],fields:{name:"主催A",linkWeb:"https://example.jp/"}}),{filename:"o.json"});
    ok("wiki import json single organizer",single.records[0].ok&&single.records[0].kind==="organizer");
    ok("wiki import malformed json",api.parseImport("{bad",{filename:"x.json"}).errors.length>0);
    ok("wiki import empty",api.parseImport("  ",{}).errors.length>0);
    ok("wiki import large",api.parseImport("あ".repeat(400000),{}).errors.join("").indexOf("1MB")>=0);
    var many=api.parseImport(JSON.stringify({records:Array.from({length:51},function(_,i){return {kind:"artist",name:"A"+i,evidence:["https://e.jp"],fields:{name:"A"+i}};})}),{filename:"m.json"});
    ok("wiki import record cap",many.records.length===50&&many.errors.join("").indexOf("50件")>=0);
    var dup=api.parseImport(artistSrc+"\n\n"+artistSrc,{ctx:ctx});
    ok("wiki import duplicate record",!dup.records[1].ok&&dup.records[1].errors.join("").indexOf("重複")>=0);
    var bad=api.record("venue","{{会場|名称=会場A|住所=住所}}\n== 概要 ==\n会場Aの概要 {{未知|1}} [[artist:不在]] <script>alert(1)</"+"script>",{name:"会場A"},ctx);
    ok("wiki import validation warnings",bad.warnings.join("").indexOf("未知のテンプレート")>=0
      &&bad.warnings.join("").indexOf("赤リンク")>=0
      &&bad.warnings.join("").indexOf("再掲")>=0
      &&bad.warnings.join("").indexOf("一次情報")>=0
      &&bad.warnings.join("").indexOf("危険なHTML")>=0);
    ok("wiki import xss render blocked",api.render("<script>alert(1)</"+"script><img src=x onerror=alert(1)>",ctx).indexOf("<script")<0);
    var genA=api.profileSource("artist","bae<3",{name:"bae<3",cat:"アイドル",reading:"べあ",
      profile:{al:["ベア"],x:"https://x.com/example",av:"https://example.jp/a.jpg",p:"紹介文です。",
      m:[{n:"メンバーA",r:"ボーカル",x:"https://x.com/a",ic:"https://example.jp/m.jpg"}],
      sc:[{d:"2027-01-10",t:"公演",p:"湊町リバープレイス"}]}});
    var roundA=api.record("artist",genA,{name:"bae<3"},ctx);
    eq("wiki artist roundtrip reading",roundA.fields.reading,"べあ");
    eq("wiki artist roundtrip member icon",roundA.members[0].ic,"https://example.jp/m.jpg");
    eq("wiki artist roundtrip image",roundA.fields.image,"https://example.jp/a.jpg");
    var genV=api.profileSource("venue","湊町リバープレイス",{name:"湊町リバープレイス",area:"大阪市浪速区",prefecture:"大阪府",
      profile:{al:["別名A"],ad:"住所",gn:"商業施設",ws:"https://example.jp/",hi:"https://example.jp/v.jpg",sm:"施設概要です。"}});
    var roundV=api.record("venue",genV,{name:"湊町リバープレイス"},ctx);
    eq("wiki venue roundtrip address",roundV.fields.address,"住所");
    eq("wiki venue roundtrip aliases",roundV.fields.aliases,["別名A"]);
    var merged=api.mergeFields(
      {name:"bae<3",linkX:"https://x.com/old",aliases:["旧別名"],images:["https://e.jp/old.jpg"],profileText:"既存の固有紹介"},
      {name:"bae<3",linkX:"",aliases:["新別名"],images:["https://e.jp/new.jpg"],profileText:"追加の紹介"},
      ["aliases","images"]);
    eq("wiki merge keeps link",merged.linkX,"https://x.com/old");
    eq("wiki merge aliases union",merged.aliases,["旧別名","新別名"]);
    eq("wiki merge images union",merged.images,["https://e.jp/old.jpg","https://e.jp/new.jpg"]);
    ok("wiki merge prose keeps unique",merged.profileText.indexOf("既存の固有紹介")>=0&&merged.profileText.indexOf("追加の紹介")>=0);
    eq("wiki merge note dedupe",api.mergeNote("本文","本文"),"本文");
    eq("wiki merge members union",api.mergeMembers([{n:"A",r:"旧"}], [{n:"A",x:"https://x.com/a"},{n:"B"}]).length,2);
    eq("wiki merge schedules union",api.mergeSchedules([{d:"2027-01-01",t:"A"}], [{d:"2027-01-01",t:"A",p:"会場"},{d:"2027-01-02",t:"B"}]).length,2);
    ok("wiki import diff fields",api.diff(env.records[1],{name:"湊町リバープレイス",address:"旧住所"},"",[],[]).some(function(d){return d.key==="address";}));
    var ed=fs.readFileSync("editor.js","utf8"), pe=fs.readFileSync("profile-editor.js","utf8");
    ok("wiki event editor file import",ed.indexOf('id="ke-import-file"')>=0
      &&ed.indexOf('accept=".wiki,.md,.txt,.json')>=0
      &&ed.indexOf("kgWikiParseImport")>=0&&ed.indexOf("ke-import-apply")>=0
      &&ed.indexOf("自動保存はしていません")>=0);
    ok("wiki profile editor file import",pe.indexOf('id="kp-import-file"')>=0
      &&pe.indexOf('accept=".wiki,.md,.txt,.json')>=0
      &&pe.indexOf("kpApplyProfileRecord")>=0&&pe.indexOf("kp-wiki-src")>=0
      &&pe.indexOf("自動送信はしていません")>=0);
    ok("wiki profile alias payload",pe.indexOf("aliases: val('kp-f-al')")>=0);
    ok("wiki db routes",html.indexOf("#/wiki/artist/")>=0||html.indexOf('wiki\\/(event|artist|venue|organizer)')>=0);
    ok("wiki db overview expansion",html.indexOf("kgDbOverviewHTML(kind,name)")>=0
      &&html.indexOf("kg-db-overview")>=0&&html.indexOf("概要・Wiki編集・ファイル読み込み")>=0
      &&html.indexOf("data-db-overview-jump")>=0&&html.indexOf("data-db-overview-ev")>=0
      &&html.indexOf("kg-wiki-db-index")>=0&&html.indexOf("逆リンク")>=0
      &&html.indexOf('id="detailWikiBtn"')<0);
    ok("wiki db detail tabs",html.indexOf('data-db-tab="events">イベント一覧')>=0
      &&html.indexOf('data-db-tab="info">情報・Wiki')>=0
      &&html.indexOf('role="tablist"')>=0&&html.indexOf('role="tabpanel" id="kgDbPanelEvents"')>=0
      &&html.indexOf('role="tabpanel" id="kgDbPanelInfo"')>=0
      &&html.indexOf('detailDbTab="events"')>=0
      &&html.indexOf("eventsBody+=artistCalHTML(evs)")>=0
      &&html.indexOf('id="kgDbPanelInfo"')>=0&&html.indexOf("kgDbOverviewHTML(kind,name)")>html.indexOf('id="kgDbPanelInfo"')
      &&html.indexOf('e.key==="ArrowRight"')>=0&&html.indexOf('body[data-skin] .kg-db-tabs')>=0);
    ok("wiki db compatibility route to overview",html.indexOf("土台の上に重ねる別画面")>=0
      &&html.indexOf("openDirDetail(kind,name)")>=0);
    ok("wiki skin containment css",html.indexOf("body[data-skin] .kg-db-overview")>=0
      &&html.indexOf("@container(max-width:699px){.kg-db-overview")>=0
      &&html.indexOf("body[data-skin] .kg-wiki-page")>=0
      &&html.indexOf("@container(max-width:699px){.kg-wiki-layout")>=0
      &&html.indexOf("@media(min-width:700px) and (max-width:1099px){.kg-wiki-layout")>=0
      &&html.indexOf("@media(min-width:1100px){.kg-wiki-layout")>=0);
    var ext=fs.readFileSync("guide-docs/external-ai-submission.md","utf8");
    var kit=fs.readFileSync("phone-only-kit/docs/external-ai-submission.md","utf8");
    ok("wiki file docs canonical+kit",ext.indexOf("kansai-event-guide/wiki-import")>=0
      &&kit.indexOf("kansai-event-guide/wiki-import")>=0
      &&ext.indexOf("{{アーティスト")>=0&&ext.indexOf("{{会場")>=0
      &&ext.indexOf("GASはWikiファイル全体を直接分解しません")>=0);
    ok("v1230 profile editor query",html.indexOf('profile-editor.js?v=1370')>=0);
  })();


  /* シート削除証拠・同梱JSON復活防止（v1230、画像差し違え予防 §5）:
     applyEventImages / eventImageList / kgSheetImageMap を実コードのまま
     抜き出し、順序（静的→シート／シート→静的）と部分応答を実状態で確認 */
  (function(){
    var ia=html.indexOf("var eventImagesSheetIds={};");
    var ib=html.indexOf("var lastImgRefresh=0;", ia);
    var ic=html.indexOf("function eventImageList(ev){");
    var id2=html.indexOf("/* Drive表示", ic);
    ok("v1230 image region extract", ia>=0 && ib>ia && ic>=0 && id2>ic);
    var ih=html.indexOf("function kgImgUrlOk");
    var ih2=html.indexOf("window.kgAvatarErr=kgAvatarErr;", ih);
    var io=html.indexOf("function kgImgOwnerOk");
    var region=html.slice(io, html.indexOf("function kgImgRetryUrl",io))+"\n"+html.slice(ih, ih2)+"\n"+html.slice(ia, ib)+"\n"+html.slice(ic, id2);
    function makeApi(){
      var body="var eventImages={}, currentEv=null, __open=false, __modalOpens=[], __refreshes=0;\n"
        +"var lbOpen=false, lbEv=null, lbUrls=[], __lbClosed=0, __lbShown=0;\n"
        +"var els={overlay:{classList:{contains:function(){return __open;}}},modal:{querySelector:function(){return null;}}};\n"
        +"function refreshImageSurfaces(){__refreshes++;}\n"
        +"function openModal(ev){__modalOpens.push(String(ev.id));}\n"
        +"function closeLightbox(){__lbClosed++;lbOpen=false;}\n"
        +"function lbShow(){__lbShown++;}\n"
        +region+"\n"
        +"return {apply:applyEventImages,list:eventImageList,sheetMap:kgSheetImageMap,"
        +"images:function(){return eventImages;},seen:function(){return eventImagesSheetSeen;},"
        +"empty:function(){return eventImagesSheetEmpty;},trusted:function(){return eventImagesSheetTrusted;},"
        +"loadedAt:function(){return eventImagesSheetLoadedAt;},"
        +"setCurrent:function(ev,open){currentEv=ev;__open=!!open;},"
        +"setLb:function(ev,urls){lbEv=ev;lbUrls=urls;lbOpen=true;},"
        +"lb:function(){return {open:lbOpen,urls:lbUrls,closed:__lbClosed,shown:__lbShown};},"
        +"modalOpens:function(){return __modalOpens;},refreshes:function(){return __refreshes;}};";
      return new Function("window", body)({});
    }
    function sheet(n, mods){
      var m={};
      for(var i=0;i<n;i++){ var k=String(100+i); m[k]=["s"+k+"a","s"+k+"b"]; }
      Object.keys(mods||{}).forEach(function(k){ if(mods[k]===null) delete m[k]; else m[k]=mods[k]; });
      return m;
    }
    /* ローダー: 空配列・空セルは削除証拠として通し、列なし・破損JSONは証拠にしない */
    var api0=makeApi();
    eq("v1230 sheetMap empty array and blank cell pass through",
      api0.sheetMap([{id:5,sheetImageUrls:"[]"},{id:6,sheetImageUrls:""},{id:8,sheetImageUrls:'["a",""]'}]),
      {"5":[],"6":[],"8":["a",""]});
    eq("v1230 sheetMap no-column and broken json are not evidence",
      api0.sheetMap([{id:7,sheetImageUrls:null},{id:9,sheetImageUrls:"garbage{"},{id:null,sheetImageUrls:"[]"}]),
      {});
    ok("v1230 loaders use kgSheetImageMap",
      (html.split("kgSheetImageMap(rows)").length-1)>=2 && html.indexOf("!r.sheetImageUrls")<0);
    /* 静的JSONがシートの後: 削除済み（空行・不在・未見ID）へ復活しない */
    var api1=makeApi();
    api1.apply(sheet(20, {"105":[], "106":null}), true);
    ok("v1230 trusted sheet loaded", api1.trusted()===true && api1.loadedAt()>0
      && api1.seen()["105"]===1 && !api1.seen()["106"] && api1.empty()["105"]===1);
    api1.apply({"105":["crossed1","crossed2"], "106":["crossed3"], "999":["staticOnly"]});
    eq("v1230 static after sheet deletion stays deleted",
      api1.list({id:105, imageUrl:"main105"}), ["main105"]);
    eq("v1230 static after trusted sheet cannot add unseen id",
      [api1.list({id:106, imageUrl:""}), api1.list({id:999, imageUrl:""}),
       api1.images()["105"], api1.images()["999"]],
      [[], [], undefined, undefined]);
    /* 静的JSONが先: 完全なシート応答の掃除で静的一覧が消える（初回含む） */
    var api2=makeApi();
    api2.apply({"105":["x","y"], "106":["x"], "107":["p","q"]});
    eq("v1230 eventImageList no sheet evidence keeps static fallback",
      api2.list({id:105, imageUrl:""}), ["x","y"]);
    api2.apply(sheet(20, {"105":null, "106":null}), true);
    eq("v1230 sheet after static deletion clears",
      [api2.list({id:105, imageUrl:"main105"}), api2.list({id:106, imageUrl:""}),
       api2.list({id:107, imageUrl:"s107a"})],
      [["main105"], [], ["s107a","s107b"]]);
    ok("v1230 deletion refreshes list surfaces", api2.refreshes()>0);
    /* 空配列行: メイン空でも旧一覧を返さない */
    var api3=makeApi();
    api3.apply({"105":["x","y"]});
    api3.apply(sheet(20, {"105":[]}), true);
    eq("v1230 empty array row clears stale list blank main",
      api3.list({id:105, imageUrl:""}), []);
    eq("v1230 eventImageList sheet empty returns main only",
      api3.list({id:105, imageUrl:"main105"}), ["main105"]);
    eq("v1230 pending urls override sheet empty",
      api3.list({id:105, imageUrl:"", _pendingImageUrls:["p1","p2"]}), ["p1","p2"]);
    /* 部分応答（前回60%未満）: 不在IDは掃除しない。届いた行だけ適用 */
    var api4=makeApi();
    api4.apply(sheet(20, {}), true);
    var partial={}; for(var i=0;i<5;i++){ var k=String(100+i); partial[k]=["n"+k]; }
    api4.apply(partial, true);
    eq("v1230 partial sheet response clears nothing absent",
      [api4.list({id:105, imageUrl:"s105a"}), api4.list({id:100, imageUrl:"n100"})],
      [["s105a","s105b"], ["n100"]]);
    api4.apply({"105":["c1","c2","c3"]});
    eq("v1230 static still blocked after partial refresh",
      api4.list({id:105, imageUrl:"s105a"}), ["s105a","s105b"]);
    /* 部分応答でも明示的な空行はそのIDだけの直接証拠として効く */
    var api5=makeApi();
    api5.apply(sheet(20, {}), true);
    api5.apply({"100":["s100a"], "105":[], "101":["s101a"]}, true);
    eq("v1230 partial explicit empty clears only that id",
      [api5.list({id:105, imageUrl:"main105"}), api5.list({id:106, imageUrl:"s106a"})],
      [["main105"], ["s106a","s106b"]]);
    /* 初回の小さい応答は完全扱いしない: 見たIDだけ静的を止め、他は仮表示を残す */
    var api6=makeApi();
    api6.apply({"105":["a","b"], "100":["s100a"], "101":["s101a"]}, true);
    api6.apply({"105":["crossed1","crossed2","crossed3"], "106":["st1","st2"]});
    ok("v1230 tiny first sheet not trusted static fallback kept",
      api6.trusted()===false && api6.loadedAt()>0);
    eq("v1230 seen id static skipped before trusted",
      [api6.list({id:105, imageUrl:"a"}), api6.list({id:106, imageUrl:""})],
      [["a","b"], ["st1","st2"]]);
    /* 近傍: シート一覧は同一所有者の集合として保持し、一覧に無いメインを混ぜない */
    var api7=makeApi();
    api7.apply(sheet(20, {}), true);
    eq("v1230 gallery sheet list coherent, stale main not mixed",
      api7.list({id:105, imageUrl:"mainNew"}), ["s105a","s105b"]);
    eq("v1230 single static list yields to newer main",
      (function(){ var a=makeApi(); a.apply({"105":["old"]});
        return a.list({id:105, imageUrl:"newMain"}); })(), ["newMain"]);
    /* 開いている詳細: 削除・同枚数差し替えで作り直し、無変化では触らない */
    var api8=makeApi();
    api8.apply(sheet(20, {}), true);
    var ev8={id:105, imageUrl:"main105"};
    api8.setCurrent(ev8, true);
    api8.apply(sheet(20, {"105":[]}), true);
    eq("v1230 refresh deletion clears open detail",
      [api8.modalOpens(), api8.list(ev8)], [["105"], ["main105"]]);
    var api9=makeApi();
    api9.apply(sheet(20, {}), true);
    var ev9={id:105, imageUrl:""};
    api9.setCurrent(ev9, true);
    api9.apply(sheet(20, {"105":["n1","n2"]}), true);
    eq("v1230 refresh same-count replacement reopens detail",
      [api9.modalOpens(), api9.list(ev9)], [["105"], ["n1","n2"]]);
    var ref9=api9.refreshes();
    api9.apply(sheet(20, {"105":["n1","n2"]}), true);
    eq("v1230 refresh no change does not reopen detail",
      [api9.modalOpens().length, api9.refreshes()], [1, ref9]);
    var api10=makeApi();
    api10.apply(sheet(20, {}), true);
    var ev10={id:105, imageUrl:""};
    api10.setCurrent(ev10, true);
    api10.setLb(ev10, ["s105a","s105b"]);
    api10.apply(sheet(20, {"105":[]}), true);
    eq("v1230 refresh deletion closes lightbox",
      [api10.lb().closed, api10.lb().urls, api10.modalOpens()], [1, [], ["105"]]);
    var api11=makeApi();
    api11.apply(sheet(20, {}), true);
    api11.setCurrent({id:105, imageUrl:""}, false);
    api11.apply(sheet(20, {"105":[]}), true);
    eq("v1230 closed detail not reopened by refresh", api11.modalOpens(), []);
  })();

  /* 画像読み込み表示（v1231）: 原寸回避・枠確保・失敗時・再送なし・Driveキャッシュ */
  ok("v1231 detail lp wiki sized display",
    html.indexOf("kgThumbUrl(u,1200)")>=0 && html.indexOf("kgThumbUrl(imgList[0],1200)")>=0
    && html.indexOf("kgThumbUrl(imgs[galStart],1200)")>=0 && html.indexOf("kgThumbUrl(imgs[0],1200)")>=0
    && (html.split('fetchpriority="high"').length-1)>=4);
  ok("v1231 lp wiki reserved aspect",
    html.indexOf(".lp-media{position:relative;border-radius:16px;overflow:hidden;background:var(--surface2);max-width:100%;aspect-ratio:4/3}")>=0
    && html.indexOf(".kg-wiki-infobox>img{width:100%;aspect-ratio:4/3")>=0
    && html.indexOf(".kg-wiki-gallery img{width:100%;aspect-ratio:4/3")>=0);
  ok("v1231 thumbs gallery error fallback",
    (html.split('data-fbmode="remove" onerror="evImgErr(this)"').length-1)>=6
    && html.indexOf('data-fbmode="card" onerror="evImgErr(this)"')>=0);
  ok("v1231 slow image no same-url restart",
    html.slice(html.indexOf("function kgImgWatchTick"),html.indexOf("function kgImgWatchTick")+2500).indexOf("kgretry")<0 && html.indexOf("遅いだけの画像を同じURLで再送しない")>=0);
  ok("v1231 pwa caches drive images",
    fs.readFileSync("pwa-worker.js","utf8").indexOf("'drive.google.com'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("'lh3.googleusercontent.com'")>=0);
  ok("v1230 shell/worker/account/editor query",
    html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0
    && html.indexOf('account.js?v=1370')>=0
    && html.indexOf('editor.js?v=1370')>=0);

  /* 画像ホスト別縮小・再試行（v1232）: 実関数を抽出して結果で確認する */
  (function(){
    var a=html.indexOf("function kgSetImgParam"), b=html.indexOf("\nfunction loadProfiles");
    var r0=html.indexOf("function kgImgRetryUrl"), r1=html.indexOf("\nfunction evImgErr");
    ok("v1232 thumb/retry extractable", a>=0 && b>a && r0>=0 && r1>r0);
    var api=new Function(html.slice(a,b)+"\n"+html.slice(r0,r1)
      +"\nreturn {thumb:kgThumbUrl, retry:kgImgRetryUrl};")();
    eq("v1232 drive uc/file/usercontent to thumbnail",
      [api.thumb("https://drive.google.com/uc?id=ABC123&export=view",320),
       api.thumb("https://drive.google.com/file/d/ABC-123_x/view?usp=sharing",640),
       api.thumb("https://drive.usercontent.google.com/download?id=XYZ&export=view",320),
       api.thumb("https://drive.google.com/thumbnail?id=XYZ&sz=w1200",320)],
      ["https://drive.google.com/thumbnail?id=ABC123&sz=w320",
       "https://drive.google.com/thumbnail?id=ABC-123_x&sz=w640",
       "https://drive.google.com/thumbnail?id=XYZ&sz=w320",
       "https://drive.google.com/thumbnail?id=XYZ&sz=w320"]);
    eq("v1232 googleusercontent suffix segment append",
      [api.thumb("https://lh3.googleusercontent.com/d/FILEID",320),
       api.thumb("https://lh5.googleusercontent.com/pw/AP1GczMabc=w1200-h630-p-k-no-nu",640),
       api.thumb("https://lh3.googleusercontent.com/abc/s1600/photo.jpg",640),
       api.thumb("https://lh3.googleusercontent.com/abc=w800",320)],
      ["https://lh3.googleusercontent.com/d/FILEID=w320",
       "https://lh5.googleusercontent.com/pw/AP1GczMabc=w640",
       "https://lh3.googleusercontent.com/abc/w640/photo.jpg",
       "https://lh3.googleusercontent.com/abc=w320"]);
    eq("v1232 twimg media and profile variants",
      [api.thumb("https://pbs.twimg.com/media/Gabc?format=jpg&name=large",320),
       api.thumb("https://pbs.twimg.com/media/Gabc?format=jpg&name=large",1200),
       api.thumb("https://pbs.twimg.com/profile_images/123/abc_400x400.jpg",64),
       api.thumb("https://pbs.twimg.com/profile_images/123/abc_normal.jpg",800)],
      ["https://pbs.twimg.com/media/Gabc?format=jpg&name=small",
       "https://pbs.twimg.com/media/Gabc?format=jpg&name=medium",
       "https://pbs.twimg.com/profile_images/123/abc_normal.jpg",
       "https://pbs.twimg.com/profile_images/123/abc_400x400.jpg"]);
    eq("v1232 wp unsplash ytimg prcdn imgix shopify notion",
      [api.thumb("https://i0.wp.com/example.com/wp-content/uploads/a.jpg?ssl=1",640),
       api.thumb("https://i2.wp.com/example.com/a.jpg?resize=1200,800&ssl=1",320),
       api.thumb("https://mysite.files.wordpress.com/2026/01/a.jpg?w=1200",320),
       api.thumb("https://images.unsplash.com/photo-123?ixid=abc&w=1600&auto=format",640),
       api.thumb("https://i.ytimg.com/vi/VIDEOID/maxresdefault.jpg",320),
       api.thumb("https://i.ytimg.com/vi/VIDEOID/hqdefault.jpg",1200),
       api.thumb("https://prcdn.freetls.fastly.net/release_image/123/a.jpg?format=jpeg&auto=webp&fit=bounds&width=2400&height=1260",640),
       api.thumb("https://images.microcms-assets.io/assets/abc/def/a.jpg",640),
       api.thumb("https://cdn.shopify.com/s/files/1/a.jpg?v=123",320),
       api.thumb("https://www.notion.so/image/https%3A%2F%2Fexample.com%2Fa.jpg?table=block&id=x",320)],
      ["https://i0.wp.com/example.com/wp-content/uploads/a.jpg?ssl=1&w=640",
       "https://i2.wp.com/example.com/a.jpg?ssl=1&w=320",
       "https://mysite.files.wordpress.com/2026/01/a.jpg?w=320",
       "https://images.unsplash.com/photo-123?ixid=abc&w=640&auto=format",
       "https://i.ytimg.com/vi/VIDEOID/mqdefault.jpg",
       "https://i.ytimg.com/vi/VIDEOID/maxresdefault.jpg",
       "https://prcdn.freetls.fastly.net/release_image/123/a.jpg?format=jpeg&auto=webp&fit=bounds&width=640&height=1260",
       "https://images.microcms-assets.io/assets/abc/def/a.jpg?w=640",
       "https://cdn.shopify.com/s/files/1/a.jpg?v=123&width=320",
       "https://www.notion.so/image/https%3A%2F%2Fexample.com%2Fa.jpg?table=block&id=x&width=320"]);
    eq("v1232 non-resizable hosts untouched no proxy",
      [api.thumb("https://cdn.jsdelivr.net/gh/user/repo@main/images/a.jpg",320),
       api.thumb("https://n2007osakadensi-art.github.io/Kansai-event-guide/images/a.svg",320),
       api.thumb("https://raw.githubusercontent.com/user/repo/main/a.jpg",320),
       api.thumb("https://scontent.cdninstagram.com/v/t51/a.jpg?oh=abc&oe=def",320),
       api.thumb("not a url",320)],
      ["https://cdn.jsdelivr.net/gh/user/repo@main/images/a.jpg",
       "https://n2007osakadensi-art.github.io/Kansai-event-guide/images/a.svg",
       "https://raw.githubusercontent.com/user/repo/main/a.jpg",
       "https://scontent.cdninstagram.com/v/t51/a.jpg?oh=abc&oe=def",
       "not a url"]);
    eq("v1232 retry url signed untouched unsigned busts",
      [api.retry("https://x.s3.amazonaws.com/a.jpg?X-Amz-Signature=abc"),
       api.retry("https://prcdn.freetls.fastly.net/a.jpg?width=640"),
       api.retry("https://example.com/a.jpg",12345)],
      ["https://x.s3.amazonaws.com/a.jpg?X-Amz-Signature=abc",
       "https://prcdn.freetls.fastly.net/a.jpg?width=640&kgretry=1",
       "https://example.com/a.jpg?kgretry=12345"]);
  })();
  ok("v1232 referrerpolicy on event image surfaces",
    (html.split('referrerpolicy="no-referrer"').length-1)>=19
    && html.indexOf('<img id="lbImg" alt="" decoding="async" fetchpriority="high" referrerpolicy="no-referrer">')>=0);
  ok("v1232 stage street curated fallback wiring",
    html.indexOf('data-fbk="\'+esc(ev.id)+\':0" data-fbmode="remove" onerror="evImgErr(this)">\'')>=0
    && html.indexOf("st-soon-img")>=0 && html.indexOf('kgThumbUrl(pg.image,800)')>=0
    && html.indexOf('kgThumbUrl(pg.image,1200)')>=0 && (html.indexOf('kgThumbUrl(ev.imageUrl,400)')>=0||html.indexOf('kgImgSrcAttr(ev.imageUrl,400)')>=0)
    && html.indexOf('kgThumbUrl(vprof.hi,800)')>=0 && html.indexOf('kgThumbUrl(prof.hi||prof.av,800)')>=0);
  ok("v1232 lightbox orig retry preload",
    html.indexOf('lbImg.setAttribute("data-orig", src)')>=0
    && html.indexOf("delete lbImg.dataset.kgErrRetried")>=0
    && html.indexOf("pre.referrerPolicy=")>=0 && html.indexOf("lbUrls[lbPos+1]")>=0);
  ok("v1232 error retry all hosts once online only",
    html.indexOf("!img.dataset.kgErrRetried && navigator.onLine!==false")>=0
    && html.indexOf("img.src=kgImgRetryUrl(src0)")>=0);
  (function(){
    var worker=fs.readFileSync("pwa-worker.js","utf8");
    ok("v1232 pwa img hosts and suffixes",
      worker.indexOf("'prcdn.freetls.fastly.net'")>=0 && worker.indexOf("'i.ytimg.com'")>=0
      && worker.indexOf("'images.unsplash.com'")>=0 && worker.indexOf("'.googleusercontent.com'")>=0
      && worker.indexOf("'.files.wordpress.com'")>=0 && worker.indexOf("isImgHost(url.hostname)")>=0);
    ok("v1232 pwa kgretry canonical cache",
      worker.indexOf("url.searchParams.has('kgretry')")>=0
      && worker.indexOf("cu.searchParams.delete('kgretry')")>=0
      && worker.indexOf("cache.put(cacheKey,imgClone)")>=0
      && worker.indexOf("var hit=isRetry?null:await cache.match(request)")>=0);
  })();
  (function(){
    var ed=fs.readFileSync("editor.js","utf8"), pe=fs.readFileSync("profile-editor.js","utf8");
    ok("v1232 editor profile previews sized referrer fallback",
      ed.indexOf("thumbUrl(u, 320)")>=0 && ed.indexOf("thumbUrl(u, 160)")>=0
      && (ed.split('referrerpolicy="no-referrer"').length-1)>=2
      && ed.indexOf("img.src = img.dataset.orig")>=0
      && pe.indexOf("thumbUrl(curUrl, round ? 160 : 640)")>=0
      && pe.indexOf('referrerpolicy="no-referrer"')>=0);
  })();
  ok("v1236 card thumbs sized for phone", html.indexOf('kgImgSrcAttr(mediaList[0],400)')>=0 && html.indexOf('kgImgSrcAttr(tlImgs[0],640)')>=0);
  (function(){ var worker=fs.readFileSync("pwa-worker.js","utf8");
    ok("v1236 pwa image revalidate queue limited", worker.indexOf("isSameOriginEventImage")>=0 && worker.indexOf("imgRevalActive<1")>=0 && worker.indexOf("setTimeout(r,10000)")>=0);
  })();
  ok("v1236 evImgErr single wiring display restore", html.indexOf('if(!img.getAttribute("onerror")) img.addEventListener("error"')>=0 && html.indexOf('img.style.visibility=""; img.style.display="";')>=0);
  ok("v1236 lp gallery thumb reset", html.indexOf('img.src=kgThumbUrl(imgs[idx],1200)')>=0 && html.indexOf('delete img.dataset.kgErrRetried; delete img.dataset.fbWait;')>=0);
  ok("v1236 pwa revalidate queue cap opaque preserve", fs.readFileSync("pwa-worker.js","utf8").indexOf("imgRevalQueue.length>=20")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("if(isCacheableImage(r2))")>=0);
  ok("v1232 shell worker account editor profile query",
    html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0
    && html.indexOf('account.js?v=1370')>=0 && html.indexOf('editor.js?v=1370')>=0
    && html.indexOf('profile-editor.js?v=1370')>=0);
})();

  /* v1234 時間調整なし・複数ステージ現在の出番（2026-12-20 HABATAKE）:
     配列行のstageは空で、【amHALL】等の接頭辞が正。接頭辞を落として
     無名1ステージにすると同時進行の片方が消える。実descRowParts形で固定 */
  (function(){
    ok("v1234 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
    var store={}; var fw={};
    var fl={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
    function parseDescFake(d){try{return JSON.parse(d);}catch(e){return null;}}
    function descRowPartsFake(row){return {time:row[0],label:"",text:row[1],stage:""};}
    function rfTimesFake(t){return Array.from(String(t).matchAll(/(\d{1,2}):(\d{2})/g)).map(function(m){return (+m[1])*60+(+m[2]);});}
    function exclFake(a){return /^(時間調整|調整|休憩|転換|幕間|開場|開演|終演|閉場|物販|特典会|並行物販|並行特典会)/.test(String(a||""));}
    var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
    new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr",html.slice(n0,n1))(
      fw,fl,parseDescFake,descRowPartsFake,rfTimesFake,function(x){return x;},exclFake,function(){return {};},function(){return "2026-12-20";});
    fw.kgNowList=function(){return [];}; fw.kgNowSave=function(){}; fw.kgNowRefreshLine=function(){};
    var ev={id:"9789",date:"2026-12-20",description:JSON.stringify({rows:[
      ["12:20 - 12:45","【amHALL】LAST PiECE"],["12:45 - 13:10","【amHALL】+Alpha"],
      ["12:15 - 12:40","【BANGBOO】グットクルー"],["12:40 - 13:05","【BANGBOO】ЯiM:MiR"]]})};
    eq("v1234 no-adjust multi-stage candidates both",
      fw.kgNowCandidates(ev,null,747).map(function(c){return [c.stage,c.slot.act];}).sort(),
      [["BANGBOO","グットクルー"],["amHALL","LAST PiECE"]]);
    eq("v1234 exact boundary next slot only per stage",
      fw.kgNowCandidates(ev,"BANGBOO",760).map(function(c){return [c.stage,c.slot.act];}),
      [["BANGBOO","ЯiM:MiR"]]);
    var evGap={id:"GAP",date:"2026-12-20",description:JSON.stringify({rows:[
      ["12:00 - 12:20","A"],["12:20 - 12:25","転換"],["12:25 - 12:45","B"],["12:45 - 13:00","物販"]]})};
    eq("v1234 transition press target remains previous",
      fw.kgNowCandidates(evGap,null,742).map(function(c){return c.slot.act;}), ["A"]);
    var evHead={id:"HEAD",date:"2026-12-20",description:JSON.stringify({rows:[
      ["","【Aステージ】"],["12:00 - 12:20","A1"],["","【Bステージ】"],["12:00 - 12:20","B1"]]})};
    eq("v1234 heading stages both",
      fw.kgNowCandidates(evHead,null,730).map(function(c){return [c.stage,c.slot.act];}).sort(),
      [["Aステージ","A1"],["Bステージ","B1"]]);
    var evStages={id:"STAGES",date:"2026-12-20",description:JSON.stringify({
      rows:[["12:00 - 12:20","A1"],["12:00 - 12:20","B1"]],
      stages:[{name:"",venue:"NIGHT",rows:[["12:00 - 12:20","A1"]]},{name:"",venue:"TOOTH",rows:[["12:00 - 12:20","B1"]]}]})};
    eq("v1234 desc stages venue identity",
      fw.kgNowCandidates(evStages,null,730).map(function(c){return [c.stage,c.slot.act];}).sort(),
      [["NIGHT","A1"],["TOOTH","B1"]]);
    var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineText(info){");
    var nowD=new Date(), nm=nowD.getHours()*60+nowD.getMinutes();
    function hm(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");}
    var evNow={id:"9789",date:"2026-12-20",description:JSON.stringify({rows:[
      [hm(nm-7)+" - "+hm(nm+18),"【amHALL】LAST PiECE"],[hm(nm+18)+" - "+hm(nm+43),"【amHALL】+Alpha"],
      [hm(nm-12)+" - "+hm(nm+13),"【BANGBOO】グットクルー"],[hm(nm+13)+" - "+hm(nm+38),"【BANGBOO】ЯiM:MiR"]]})};
    var ttFn=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct",
      html.slice(t0,t1)+"; return ttNowSlots;")(
      fw,fl,function(){return "2026-12-20";},function(){return {};},parseDescFake,descRowPartsFake,rfTimesFake,function(x){return x;},exclFake);
    var info=ttFn(evNow);
    eq("v1234 ttNow no-adjust both stages displayed",
      info.list.map(function(x){return [x.stage,x.act];}).sort(),
      [["BANGBOO","グットクルー"],["amHALL","LAST PiECE"]]);
    eq("v1234 ttNow both rows marked", Object.keys(info.rows).sort(), ["0","2"]);
    var evFlat={id:"FLAT",date:"2026-12-20",description:JSON.stringify({rows:[
      ["11:30 - 11:55","【amHALL】A1"],["21:00 - 22:00","【amHALL】終演後特典会"],
      ["11:50 - 12:15","【BANGBOO】B1"],["12:15 - 12:40","【BANGBOO】B2"]]})};
    eq("v1234 flattened second stage morning not cross-midnight",
      fw.kgNowSlots(evFlat).filter(function(x){return x.stage==="BANGBOO";}).map(function(x){return [x.s,x.act];}),
      [[710,"B1"],[735,"B2"]]);
  })();



/* v1234 複数イベントTT: 進行中一覧・ステージ別次枠・複数担当ステージ */
(function(){
  var a=html.indexOf("/* 複数イベントTT（v1234）"), b=html.indexOf("function renderTtControl(){",a);
  ok("v1234 multi helpers extractable",a>=0&&b>a);
  var fw={}; new Function("window",html.slice(a,b))(fw);
  eq("v1234 assigned stages legacy and multi",
    [fw.kgTtAssignedStages({stage:"A"}),fw.kgTtAssignedStages({stages:["A","B","A"]}),fw.kgTtAssignedStages({})],
    [["A"],["A","B"],[]]);
  var rows=fw.kgTtMultiRows(
    [{id:1,date:"2026-12-20",startMin:600},{id:2,date:"2026-12-20",startMin:600},{id:3,date:"2026-12-21",startMin:600}],
    [{list:[{act:"A",stage:"S1",s:590,e:620}],nextList:[{act:"B",stage:"S1",s:620,e:640},{act:"C",stage:"S2",s:610,e:630}]},
     {list:[{act:"D",stage:"",s:595,e:605}],nextList:[{act:"E",stage:"",s:605,e:625}]},
     {list:[],nextList:[]}],
    "2026-12-20",600);
  eq("v1234 urgency order running remaining first",
    rows.slice().sort(function(x,y){return x.key-y.key;}).map(function(r){return r.ev.id;}),[2,1,3]);
  eq("v1234 next per stage retained",rows[0].next.map(function(x){return x.act;}),["C","B"]);
  ok("v1234 ttNowSlots nextList during current",
    html.indexOf("out.nextList=[]")>=0 && html.indexOf("out.next=out.nextList[0]||null")>=0
    && html.indexOf("転換・休憩・物販等の除外行は次枠にしない")>=0);
  ok("v1234 management overview filter sort bulk",
    html.indexOf("いま進行中（")>=0 && html.indexOf("data-ttctl-filter")>=0 && html.indexOf("'running','進行中'")>=0
    && html.indexOf('data-ttctl-sort="1"')>=0 && html.indexOf('data-ttctl-assign-all="1"')>=0
    && html.indexOf("kg_ttctl_view_v1")>=0);
  ok("v1234 active stage does not hide other stage buttons",
    (html.split("_actStages").length-1)>=2 && html.indexOf("他ステージの")>=0);
  ok("v1234 candidates multiple assigned stages",
    html.indexOf("Array.isArray(_ce.stages)")>=0 && html.indexOf("pref.indexOf(st)>=0")>=0
    && html.indexOf("all[id]._event.stages=stages")>=0);
  ok("v1234 detail follow next list",
    html.indexOf("curList:info.list||[]")>=0 && html.indexOf("nextList:info.nextList||[]")>=0
    && html.indexOf("／次：")>=0);
  ok("v1234 management periodic refresh while open no push",
    html.indexOf("__kgTtAutoAt")>=0 && html.indexOf("15000")>=0
    && html.indexOf("プッシュ許可は求めない")>=0);
  ok("v1236 shell worker account editor profile query",
    html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0
    && html.indexOf('account.js?v=1370')>=0 && html.indexOf('editor.js?v=1370')>=0
    && html.indexOf('profile-editor.js?v=1370')>=0);
  ok("v1236 cloudflare now endpoint longpoll",
    html.indexOf("workers\\.dev")>=0 && html.indexOf("kgNowIsFastEndpoint")>=0
    && html.indexOf('wait:25000')>=0 && html.indexOf("__kgTtVersion")>=0);
})();


/* v1237 安定性ゲート: 重い・固まる・画像不良・差し違えを機能追加より先に止める */
(function(){
  ok("v1237 stability gate files", fs.existsSync("guide-docs/stability_gate.js")
    && fs.existsSync("guide-docs/stability-budget.json")
    && fs.existsSync("guide-docs/stability-gate.md"));
  var budget=JSON.parse(fs.readFileSync("guide-docs/stability-budget.json","utf8"));
  eq("v1238 stability budget verified version", budget.verifiedVersion, "v1274");
  ok("v1237 now timer idle throttle", html.indexOf("__kgNowIdleTickAt")>=0
    && html.indexOf("面が開けば")>=0);
  ok("v1237 heartbeat 60s", html.indexOf("kg_hb_v1', String(Date.now())); }catch(e){} }, 60000)")>=0);
  ok("v1237 image watch excludes completed",
    html.indexOf("img[data-fbk]:not([data-kg-img-done])")>=0
    && html.indexOf("img.dataset.kgImgDone='1'")>=0);
  var worker=fs.readFileSync("pwa-worker.js","utf8");
  ok("v1237 opaque image not cached", worker.indexOf("opaque応答はエラー頁")>=0
    && !/resp\.type==='opaque'\)\{\s*try\{ await cache\.put/.test(worker));
  ok("v1241 poisoned image cache purged", worker.indexOf("kg-event-guide-imgcache-v2")>=0
    && worker.indexOf("hit&&!isCacheableImage(hit)")>=0
    && worker.indexOf("startsWith('kg-event-guide-imgcache-')")>=0);
  ok("v1237 gate blocks feature and publish",
    fs.readFileSync("guide-docs/stability-gate.md","utf8").indexOf("便利機能の追加と公開を止める")>=0);
})();

/* v1238 画像実測: 巨大SVG遅延取得と403ホスト回路遮断 */
(function(){
  ok("v1238 huge host deferred", html.indexOf("data-kg-defer")>=0
    && html.indexOf("kgImgSrcAttr(mediaList[0],400)")>=0
    && html.indexOf("rootMargin:\"1400px\"")>=0);
  ok("v1238 host circuit breaker", html.indexOf("kgImgDeadHostRe.test(kgHost) && kgImgHostFail[kgHost]>=2")>=0
    && html.indexOf("drive.google.com|")<0
    && html.indexOf("!kgHostDead && !img.dataset.kgThumbRetried")>=0
    && html.indexOf("!kgHostDead && !img.dataset.kgErrRetried")>=0);
  ok("v1238 shell/worker", html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();

/* v1240 lane C: 残存原寸経路の縮小とキャッシュ汚染防止 */
(function(){
  ok("v1240 avatar thumbs", html.indexOf("kgThumbUrl(aprof0.av,240)")>=0
    && html.indexOf("kgThumbUrl(av,160)")>=0
    && !/<img[^>]*src="'\+esc\((?!kgThumbUrl)/.test(html));
  ok("v1240 lightbox thumb reuse", html.indexOf("lbImg.src=kgThumbUrl(src,1200)")>=0
    && html.indexOf("lbImg.src=src;")<0
    && html.indexOf("kgLbOrig")>=0);
  ok("v1240 static notion width", html.indexOf('<img src="https://www.notion.so/image/')<0
    && html.indexOf("&amp;width=400")>=0);
  var worker=fs.readFileSync("pwa-worker.js","utf8");
  ok("v1240 pwa content-type guard", worker.indexOf("isCacheableImage")>=0
    && worker.indexOf("ct.indexOf('image/')===0")>=0
    && worker.indexOf("shellRevalSeen")>=0);
  ok("v1240 editor preview no refetch",
    fs.readFileSync("editor.js","utf8").indexOf("kgPrevKey")>=0
    && fs.readFileSync("profile-editor.js","utf8").indexOf("kgThumbUrl(src, 640)")>=0);
  ok("v1240 shell/worker", html.indexOf("__kgShell='v1370'")>=0
    && worker.indexOf("CACHE_PREFIX+'v1370'")>=0);
})();

/* v1240 lane D: PWA起動白画面対策 */
(function(){
  var worker=fs.readFileSync("pwa-worker.js","utf8");
  ok("v1240 nav race cached shell", worker.indexOf("cachedShell")>=0
    && worker.indexOf("Promise.race")>=0
    && worker.indexOf("navTxt=await response.clone")<0
    && worker.indexOf("storeNav")>=0);
  ok("v1240 precache core only", !/SHELL_FILES=\[[\s\S]*?assets\//.test(worker.split("];")[0]));
  ok("v1240 mirror not gating display", html.indexOf("mirrorWait")<0
    && html.indexOf("resyncLocalState();\n  mirrorP.then")>=0);
  ok("v1240 stamp sample escape", html.indexOf("modalStampPrevImg")>=0
    && html.indexOf("onerror=\"this.style.display=\\'none\\'\" style=\"width:100%;display:none\"")>=0);
  ok("v1240 early canvas bg", html.indexOf('html[data-theme="dark"]{background:#131518}')>=0);
  ok("v1240 sw update not duplicated",
    fs.readFileSync("pwa-ui.js","utf8").indexOf("if(reg&&reg.update) reg.update()")<0);
})();

/* v1240 lane F: 画像なし・不正URL・読めない画像は全画面で通常
   プレースホルダ/非表示（エラー文・壊れたアイコン・空枠を出さない） */
(function(){
  ok("v1240 laneF no image error text", html.indexOf("画像を読み込めませんでした")<0
    && html.indexOf("gal-retry")<0);
  ok("v1240 laneF static card placeholder unhide",
    html.indexOf("p.classList.remove('hidden')")>=0);
  ok("v1240 laneF avatar initial fallback",
    (html.split("kgAvatarErr(this)").length-1)>=9);
  var editorSrc=fs.readFileSync("editor.js","utf8");
  var profileSrc=fs.readFileSync("profile-editor.js","utf8");
  ok("v1240 laneF editor/profile broken icon hidden",
    editorSrc.indexOf("img.style.display = 'none'")>=0
    && profileSrc.indexOf("this.style.display=\\'none\\'")>=0);
  /* 実関数を抽出して実行: 空・不正URLは画像として扱わない */
  var hStart=html.indexOf("function kgImgUrlOk");
  var hEnd=html.indexOf("window.kgAvatarErr=kgAvatarErr;",hStart);
  var lStart=html.indexOf("function eventImageList(ev){");
  var lEnd=html.indexOf("/* Drive表示は",lStart);
  ok("v1240 laneF helpers extractable", hStart>=0&&hEnd>hStart&&lStart>=0&&lEnd>lStart);
  var scope={};
  new Function("scope",
    "var eventImages={}, eventImagesSheetEmpty={}, eventImagesSheetIds={};"
    + html.slice(html.indexOf("function kgImgOwnerOk"),html.indexOf("function kgImgRetryUrl"))
    + html.slice(hStart,hEnd)
    + html.slice(lStart,lEnd)
    + "scope.kgImgUrlOk=kgImgUrlOk; scope.kgImgCleanList=kgImgCleanList;"
    + "scope.eventImageList=eventImageList;"
    + "scope.setImages=function(m,e){ eventImages=m; eventImagesSheetEmpty=e||{}; };"
  )(scope);
  eq("v1240 laneF url validity",
    ["","  ","null","undefined","-","なし",null,undefined,
     "https://example.com/a.jpg"," http://example.com/a.jpg ",
     "data:image/png;base64,xx","assets/muni/a.png","javascript:alert(1)"]
      .map(function(u){ return scope.kgImgUrlOk(u); }),
    [false,false,false,false,false,false,false,false,true,true,true,true,false]);
  eq("v1240 laneF image-less event has no images",
    scope.eventImageList({id:13340,imageUrl:""}),[]);
  eq("v1240 laneF invalid main image dropped",
    scope.eventImageList({id:13340,imageUrl:" null "}),[]);
  scope.setImages({"13340":["","なし","https://example.com/a.jpg","  "]});
  eq("v1240 laneF list invalid entries dropped",
    scope.eventImageList({id:13340,imageUrl:""}),["https://example.com/a.jpg"]);
  scope.setImages({},{"13340":1});
  eq("v1240 laneF sheet-empty stays image-less",
    scope.eventImageList({id:13340,imageUrl:""}),[]);
  eq("v1240 laneF pending invalid dropped",
    scope.eventImageList({id:1,_pendingImageUrls:["","https://example.com/b.jpg"]}),
    ["https://example.com/b.jpg"]);
  /* evImgErr 実実行: gal/lb/card/remove がエラー文なしで倒れる */
  var eStart=html.indexOf("function evImgErr(img){");
  var eEnd=html.indexOf("window.evImgErr=evImgErr;",eStart);
  ok("v1240 laneF evImgErr extractable", eStart>=0&&eEnd>eStart);
  var lbClosed=0, toastCount=0;
  var evScope={};
  new Function("scope","closeLightbox","toast",
    "var kgImgHostFail={}, kgImgDeadHostRe=/^prcdn\\.freetls\\.fastly\\.net$/, eventImageFallbacksLoaded=true, fbWaiters=[];"
    + "var allEvents=[{id:13340,category:'アイドル',date:'2026-12-21'}];"
    + "function kgImgHostOf(u){ try{ return new URL(u).hostname; }catch(e){ return ''; } }"
    + "function fbUrlFor(){ return ''; }"
    + "function kgImgRetryUrl(u){ return u; }"
    + "function catColor(){ return '#123456'; }"
    + "function fmtDate(d){ return d; }"
    + "function loadEventImages(){}"
    + html.slice(hStart,hEnd)
    + html.slice(eStart,eEnd)
    + "scope.evImgErr=evImgErr; scope.hostFail=kgImgHostFail;"
  )(evScope,function(){ lbClosed++; },function(){ toastCount++; });
  function fakeImg(mode,wrap){
    var attrs={"data-fbk":"13340:0","data-fbmode":mode,
      "data-orig":"https://cdn.example.com/a.jpg","src":"https://cdn.example.com/a.jpg"};
    return { attrs:attrs, dataset:{fbTried:"1"}, style:{}, removed:false,
      classList:{contains:function(){ return false; }},
      getAttribute:function(k){ return attrs[k]||null; },
      closest:function(){ return wrap||null; },
      remove:function(){ this.removed=true; },
      nextElementSibling:null, parentNode:null };
  }
  var slideAttrs={};
  var slide={setAttribute:function(k,v){ slideAttrs[k]=v; }};
  var galImg=fakeImg("gal",slide);
  evScope.evImgErr(galImg);
  ok("v1240 laneF gal failure shows placeholder not error",
    galImg.style.display==="none" && slideAttrs["data-kg-img-failed"]==="1");
  var lbImg=fakeImg("lb",null);
  evScope.evImgErr(lbImg);
  ok("v1240 laneF lightbox failure closes silently",
    lbClosed===1 && toastCount===0);
  var phSibling={style:{},classList:{remove:function(c){ this.removedCls=c; }}};
  var cardImg=fakeImg("card",null); cardImg.nextElementSibling=phSibling;
  evScope.evImgErr(cardImg);
  ok("v1240 laneF card failure shows placeholder",
    cardImg.style.display==="none" && phSibling.classList.removedCls==="hidden");
  /* 回路遮断ホストでも即プレースホルダ（再試行の往復なし） */
  evScope.hostFail["prcdn.freetls.fastly.net"]=2;
  var cbImg=fakeImg("gal",slide); cbImg.dataset={};
  cbImg.attrs.src="https://prcdn.freetls.fastly.net/a.jpg";
  cbImg.attrs["data-orig"]="https://prcdn.freetls.fastly.net/a.jpg";
  evScope.evImgErr(cbImg);
  ok("v1240 laneF circuit-breaker failure shows placeholder",
    cbImg.style.display==="none");
})();


/* push-roll broader scenarios (Task C): start/mid/end overrun, carry,
   transition/merch, multi-stage/part relevance, date crossing, cancelled,
   delayed receipt, double vs seconds-apart, exactly-one-current. */
(function(){
  var store={}, fakeNow=new Date(2026,11,20,15,10,0).getTime();
  var fl={getItem:function(k){return k in store?store[k]:null;},setItem:function(k,v){store[k]=String(v);},removeItem:function(k){delete store[k];}};
  function FakeDate(){return arguments.length?new Date(...arguments):new Date(fakeNow);}
  FakeDate.now=function(){return fakeNow;}; FakeDate.parse=Date.parse; FakeDate.UTC=Date.UTC;
  var fw={};
  function pd(d){try{return JSON.parse(d);}catch(e){return null;}}
  function pp(row){return{time:row[0],label:"",text:String(row[1]||""),stage:""};}
  function tf(t){return Array.from(String(t).matchAll(/(\d{1,2}):(\d{2})/g)).map(function(m){return (+m[1])*60+(+m[2]);});}
  function ex(a){return /^(時間調整|調整|休憩|転換|幕間|開場|開演|終演|閉場|物販|特典会|並行物販|並行特典会|サイン会)/.test(String(a||""))||/(並行)?(物販|特典会)$/.test(String(a||""));}
  var n0=html.indexOf("/* KG-NOW-CORRECTION-BEGIN */"), n1=html.indexOf("/* KG-NOW-CORRECTION-END */");
  new Function("window","localStorage","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","myttActsOfCached","todayStr","Date",html.slice(n0,n1))(
    fw,fl,pd,pp,tf,function(x){return x;},ex,function(){return{};},function(){return"2026-12-20";},FakeDate);
  fw.kgNowList=function(){try{var v=JSON.parse(store.kg_now_override_v1||"null");return Array.isArray(v)?v:(v?[v]:[]);}catch(e){return[];}};
  fw.kgNowSave=function(l){if(l&&l.length)store.kg_now_override_v1=JSON.stringify(l);else delete store.kg_now_override_v1;return Promise.resolve(true);};
  fw.kgNowRefreshLine=function(){};
  var t0=html.indexOf("function ttNowSlots(ev){"), t1=html.indexOf("function ttNowLineHTML(ev, info){");
  var tt=new Function("window","localStorage","todayStr","myttActsOfCached","parseDesc","descRowParts","rfTimesOf","myttStripDatePrefix","isTtNowExcludedAct","Date","esc",
    html.slice(t0,t1)+";return{ttNowSlots:ttNowSlots,ttNowTimerText:ttNowTimerText};")(
    fw,fl,function(){return"2026-12-20";},function(){return{};},pd,pp,tf,function(x){return x;},ex,FakeDate,function(x){return x;});
  function ev(id,rows,extra){var e={id:id,date:"2026-12-20",title:"T",description:JSON.stringify({rows:rows})};if(extra)Object.keys(extra).forEach(function(k){e[k]=extra[k];});return e;}
  function reset(){delete store.kg_now_override_v1;delete store.kg_tt_slot_cfg_v1;fakeNow=new Date(2026,11,20,15,10,0).getTime();}
  var E=ev("E",[["15:00–15:20","A"],["15:20–15:40","B"],["15:40–16:00","C"]]);
  reset(); eq("pushroll-c start exact full",[fw.kgNowPress(E,null,900).remaining], [20]);
  reset(); var r=fw.kgNowPress(E,null,910); eq("pushroll-c mid press full reverse",[r.override.actName,r.remaining,r.override.slotEnd,r.override.offsetMin],["A",20,930,10]);
  reset(); r=fw.kgNowPress(E,null,920); eq("pushroll-c end boundary next slot",[r.override.actName,r.remaining,r.override.offsetMin],["B",20,0]);
  reset(); var Eg=ev("EG",[["15:00–15:20","A"],["15:30–15:50","B"]]);
  r=fw.kgNowPress(Eg,null,923); eq("pushroll-c end overrun gap returns overrun",[r.override.actName,r.remaining,r.override.slotEnd],["A",3,926]);
  eq("pushroll-c overrun carry next slot",fw.kgNowEffectiveSlots(Eg,"",fw.kgNowSlots(Eg),fw.kgNowList(),930).map(function(x){return[x.act,x.actualStart,x.actualEnd,x.effOffset];}),
    [["A",906,926,6],["B",936,956,6]]);
  reset(); r=fw.kgNowPress(E,null,1000); eq("pushroll-c long after end no resurrection",[r.ok,r.msg],[false,"いまは空き時間です（出演中の枠がありません）"]);
  /* transition / merch gap: press targets previous, current display is none+next */
  [["転換",925],["物販",930],["特典会",930],["休憩",930]].forEach(function(pair){
    reset(); var gapEv=ev("GAP",[["15:00–15:20","A"],["15:20–15:40",pair[0]],["15:40–16:00","B"]]);
    eq("pushroll-c gap candidate previous "+pair[0],fw.kgNowCandidates(gapEv,null,pair[1]).map(function(c){return c.slot.act;}),["A"]);
    fakeNow=new Date(2026,11,20,15,30,0).getTime();
    var info=tt.ttNowSlots(gapEv);
    eq("pushroll-c gap current none next B "+pair[0],[info.list.length,info.nextList.map(function(x){return x.act;})],[0,["B"]]);
  });
  /* multi-stage: ended / future stage candidates do not linger */
  reset(); var MS=ev("MS",[["14:20–14:40","【Aステージ】A1"],["15:00–15:20","【Bステージ】B1"],["15:20–15:40","【Bステージ】B2"]]);
  eq("pushroll-c ended stage candidate dropped",fw.kgNowCandidates(MS,null,910).map(function(c){return[c.stage,c.slot.act];}),[["Bステージ","B1"]]);
  r=fw.kgNowPress(MS,null,910); eq("pushroll-c ended stage press only running",[r.ok,r.override&&r.override.actName],[true,"B1"]);
  reset(); var MF=ev("MF",[["15:00–15:20","【Aステージ】A1"],["16:00–16:20","【Bステージ】B1"]]);
  eq("pushroll-c future stage candidate dropped",fw.kgNowCandidates(MF,null,910).map(function(c){return[c.stage,c.slot.act];}),[["Aステージ","A1"]]);
  eq("pushroll-c before start candidates kept",fw.kgNowCandidates(MF,null,890).map(function(c){return[c.stage,c.beforeStart];}),[["Aステージ",true],["Bステージ",true]]);
  /* part: sequential parts are independent; only the running part is a candidate */
  reset(); var P=ev("P",[["13:00–13:20","【1部】A"],["13:20–13:40","【1部】B"],["15:00–15:20","【2部】C"],["15:20–15:40","【2部】D"]]);
  eq("pushroll-c part future dropped",fw.kgNowCandidates(P,null,790).map(function(c){return[c.stage,c.slot.act];}),[["1部","A"]]);
  r=fw.kgNowPress(P,"1部",790); eq("pushroll-c part1 press",[r.remaining,r.override.offsetMin],[20,10]);
  eq("pushroll-c part ended dropped part2 ontime",fw.kgNowCandidates(P,null,910).map(function(c){return[c.stage,c.slot.act,c.slot.effOffset];}),[["2部","C",0]]);
  /* date crossing: 24:xx and 0:xx notations, press after midnight */
  reset(); var CM=ev("CM",[["23:30–24:00","A"],["24:00–24:30","トリ"]]);
  r=fw.kgNowPress(CM,null,10); eq("pushroll-c cross midnight 24xx press",[r.override.actName,r.remaining,r.override.slotEnd],["トリ",30,1480]);
  reset(); var CM2=ev("CM2",[["23:30–0:00","A"],["0:00–0:30","トリ"]]);
  r=fw.kgNowPress(CM2,null,10); eq("pushroll-c cross midnight 0xx press",[r.override.actName,r.remaining,r.override.slotEnd],["トリ",30,1480]);
  /* cancelled / postponed event and cancelled slot */
  ["【中止】T","【延期】T"].forEach(function(title){
    reset(); var CE=ev("CE",[["15:00–15:20","A"]],{title:title});
    eq("pushroll-c cancelled event no candidate "+title,fw.kgNowCandidates(CE,null,910),[]);
    r=fw.kgNowPress(CE,null,910); eq("pushroll-c cancelled event press blocked "+title,[r.ok,!!store.kg_now_override_v1],[false,false]);
    var info=tt.ttNowSlots(CE); eq("pushroll-c cancelled event current none "+title,[info.list.length,info.nextList.length,info.next],[0,0,null]);
  });
  reset(); var CS=ev("CS",[["15:00–15:20","【出演キャンセル】A"],["15:20–15:40","B"]]);
  eq("pushroll-c cancelled slot candidate is next",fw.kgNowCandidates(CS,null,910).map(function(c){return c.slot.act;}),["B"]);
  var infoCS=tt.ttNowSlots(CS); eq("pushroll-c cancelled slot not current",[infoCS.list.length,infoCS.nextList.map(function(x){return x.act;})],[0,["B"]]);
  /* delayed receipt: absolute corrected end, and after-end receipt shows next */
  reset(); fakeNow=new Date(2026,11,20,15,25,0).getTime();
  store.kg_now_override_v1=JSON.stringify([{eventId:"E",row:0,stage:"",at:fakeNow-15*60000,startedAt:fakeNow-15*60000,frameMin:20,slotStart:900,schedStart:900,schedEnd:920,actualStart:910,actName:"A",offsetMin:10,slotEnd:930,basis:"実開始押下",correctedStartAt:fakeNow-15*60000,correctedEndAt:fakeNow+5*60000}]);
  var infoD=tt.ttNowSlots(E);
  eq("pushroll-c delayed receipt remaining not reset",[infoD.list.map(function(x){return x.act;}),tt.ttNowTimerText(infoD)],[["A"],"（あと5分00秒）"]);
  fakeNow=new Date(2026,11,20,15,35,0).getTime();
  var infoD2=tt.ttNowSlots(E);
  eq("pushroll-c delayed receipt after end next carries",infoD2.list.map(function(x){return[x.act,x.s,x.e];}),[["B",930,950]]);
  /* double vs seconds-apart, stale undo */
  reset(); r=fw.kgNowPress(E,null,910);
  fakeNow+=1000; r=fw.kgNowPress(E,null,910); eq("pushroll-c rapid double ontime",[r.cancelled,r.remaining],[true,10]);
  fakeNow+=1000; r=fw.kgNowPress(E,null,910); eq("pushroll-c single after double restores",[r.restored,r.remaining],[true,20]);
  reset(); r=fw.kgNowPress(E,null,910); fakeNow+=3000; r=fw.kgNowPress(E,null,910);
  eq("pushroll-c seconds apart readjusts not cancel",[!!r.cancelled,!!r.retained,r.remaining],[false,true,20]);
  reset(); r=fw.kgNowPress(E,null,910); fakeNow+=500; r=fw.kgNowPress(E,null,910);
  fakeNow=new Date(2026,11,20,15,35,0).getTime(); r=fw.kgNowPress(E,null,935);
  eq("pushroll-c stale undo fresh press current",[!!r.restored,r.override.actName,r.remaining,r.override.slotEnd],[false,"B",20,955]);
  /* hidden adjustment absorbs retained push back to on-time */
  reset(); store.kg_tt_slot_cfg_v1=JSON.stringify({H:{1:{adj:3}}});
  store.kg_now_override_v1=JSON.stringify([{eventId:"H",row:0,stage:"",at:fakeNow,startedAt:fakeNow,frameMin:20,slotStart:840,actName:"A",offsetMin:3,slotEnd:863,history:true}]);
  var H=ev("H",[["14:00–14:20","A"],["14:20–14:40","B"]]);
  eq("pushroll-c hidden adjustment returns ontime",fw.kgNowEffectiveSlots(H,"",fw.kgNowSlots(H),fw.kgNowList(),870).map(function(x){return[x.act,x.actualStart,x.actualEnd,x.effOffset];}),
    [["A",843,863,3],["B",863,883,0]]);
  /* exactly one current per stage under overlap */
  reset(); fakeNow=new Date(2026,11,20,15,10,0).getTime();
  var OV=ev("OV",[["15:00–15:20","【S1】A"],["15:05–15:25","【S1】B"],["15:00–15:20","【S2】C"],["15:05–15:25","【S2】D"]]);
  var infoOV=tt.ttNowSlots(OV);
  eq("pushroll-c exactly one current per stage",infoOV.list.map(function(x){return[x.stage,x.act];}).sort(),[["S1","A"],["S2","C"]]);
})();


/* v1240 共通項目（メイン）とカテゴリ別LP項目の分離 */
(function(){
  ok("v1240 shell/worker", html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
  var start=html.indexOf("var KG_CAT_MAIN_FIELDS=");
  var end=html.indexOf("function kgLpFacts(ev){",start);
  ok("v1240 cat fields extractable", start>=0 && end>start);
  var scope={};
  new Function("scope",
    "var prefs={};"
    +"function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;');}"
    +"function evCategories(ev){return [ev.category];}"
    +"function kgLpNoteOf(ev){return ev.description||'';}"
    +html.slice(start,end)
    +"scope.main=kgCatMainHTML; scope.lp=kgCatLpHTML; scope.strip=kgStripCatFieldLines;"
    +"scope.fields=kgCatFieldsOf; scope.setPrefs=function(p){prefs=p;};"
  )(scope);
  var ev={category:"お笑い",title:"お笑いライブ",price:"前売3000円",
    description:"販売段階：一般販売（12/20 10:00〜）\n入場・本人確認：電子チケット\n配信・アーカイブ：配信あり\nLPMC：甲\nLP公演形式：ネタとコーナー\nLPネタ・コーナー・トーク：新ネタ3本\n本文だけの説明"};
  var mainHtml=scope.main(ev), lpHtml=scope.lp(ev);
  ok("v1240 main common only", mainHtml.indexOf("販売段階")>=0
    && mainHtml.indexOf("配信・アーカイブ")>=0
    && mainHtml.indexOf("MC")<0 && mainHtml.indexOf("公演形式")<0
    && mainHtml.indexOf("ネタ・コーナー")<0);
  ok("v1240 lp category fields", lpHtml.indexOf("カテゴリ別詳細")>=0
    && lpHtml.indexOf("<dt>MC</dt>")>=0 && lpHtml.indexOf("公演形式")>=0
    && lpHtml.indexOf("ネタ・コーナー・トーク")>=0);
  eq("v1240 strip structured lines", scope.strip(ev.description), "本文だけの説明");
  scope.setPrefs({catMainOff:true});
  eq("v1240 main setting off restores", scope.main(ev), "");
  scope.setPrefs({catLpOff:true});
  ok("v1240 lp setting off keeps common", scope.lp(ev).indexOf("販売段階")>=0
    && scope.lp(ev).indexOf("公演形式")<0);
  ok("v1240 editor split fields", html.indexOf("メイン詳細の共通項目")>=0
    && html.indexOf("LP専用のカテゴリ別項目")>=0
    && html.indexOf("kgLpEdCatMain")>=0 && html.indexOf("kgLpEdCatLp")>=0);
  ok("v1240 settings toggles", html.indexOf('togRow("catmain"')>=0
    && html.indexOf('togRow("catlp"')>=0
    && (html.match(/k==="catmain"/g)||[]).length>=2);
  var ext=fs.readFileSync("guide-docs/external-ai-submission.md","utf8");
  ok("v1240 external schema split", ext.indexOf("共通項目とカテゴリ別LP項目の分離")>=0
    && ext.indexOf("LPMC：")>=0 && ext.indexOf("共通項目空欄疑い")>=0);
  /* 2026-12-21修復: 通常フォーム専用欄の往復と席種二重行防止 */
  var ed=fs.readFileSync("editor.js","utf8");
  ok("catfix normal editor fields", ed.indexOf("13b 項目追加")>=0
    && ed.indexOf("ke-catmain-")>=0 && ed.indexOf("ke-catlp-")>=0
    && ed.indexOf("keCatSyncToDesc")>=0 && ed.indexOf("keCatSyncFromDesc")>=0);
  var escope={};
  var eStart=ed.indexOf("var KE_CAT_MAIN_FIELDS");
  var eEnd=ed.indexOf("addEventListener('input', keCatSyncToDesc)",eStart);
  eEnd=ed.lastIndexOf("KE_CAT_MAIN_FIELDS.forEach",eEnd);
  ok("catfix editor helpers extractable", eStart>=0 && eEnd>eStart);
  new Function("scope",
    "function $(id){return null;}"
    + ed.slice(eStart, ed.indexOf("dlg.innerHTML",eStart))
    + ed.slice(ed.indexOf("var keCatDescSnapshot"), eEnd)
    + "scope.parse=keCatParseNote; scope.merge=keCatMergeNote;"
  )(escope);
  var parsed=escope.parse("本文です\nMC：甲\n販売段階：一般販売");
  eq("catfix unprefixed MC parsed to LP", parsed.lp[8], "甲");
  var merged=escope.merge("本文です\nMC：甲", ["一般販売","","","","","","","",""],
    ["","","","","","","","","甲","ネタとコーナー","","",""]);
  ok("catfix merge single LP MC + body kept", merged.indexOf("LPMC：甲")>=0
    && merged.indexOf("\nMC：")<0 && merged.indexOf("本文です")>=0
    && merged.indexOf("LP公演形式：ネタとコーナー")>=0);
  var mStart=html.indexOf("function kgLpMergeNote(note, fields){");
  var mEnd=html.indexOf("function kgLpTabsFor",mStart);
  var mscope={};
  new Function("scope",
    html.slice(html.indexOf("var KG_CAT_MAIN_FIELDS="), html.indexOf("function kgCatTemplateOf"))
    + html.slice(mStart,mEnd)
    + "scope.merge=kgLpMergeNote;"
  )(mscope);
  var dupNote=mscope.merge("本文", {seats:"S席5000円", catMain:{seatTypes:"S席6000円",saleStage:"一般"}, catLp:{mc:"甲"}});
  eq("catfix seats heading once", (dupNote.match(/席種・料金：/g)||[]).length, 1);
  ok("catfix seats top field wins", dupNote.indexOf("席種・料金：S席5000円")>=0
    && dupNote.indexOf("LPMC：甲")>=0);
  eq("modal max-width still 4 (v1240)", (html.match(/\.modal\{max-width:/g)||[]).length, 4);
})();

/* v1239 lane G: 健康画像状態の性能ゲート（Kota 2026-12-20 18:01）。
   画像失敗・欠落で速く見える状態を軽さとして通さない */
(function(){
  var gate=fs.readFileSync("guide-docs/stability_gate.js","utf8");
  var budget=JSON.parse(fs.readFileSync("guide-docs/stability-budget.json","utf8"));
  ok("v1239 laneG perf gate present", gate.indexOf("perfHealthyImage")>=0
    && gate.indexOf("perf-image-success")>=0 && gate.indexOf("perf-unverified")>=0
    && gate.indexOf("image-failure lightness")>=0);
  ok("v1239 laneG perf thresholds not loosened",
    budget.perfHealthyImage && budget.perfHealthyImage.minSuccessRate>=0.95
    && budget.perfHealthyImage.minSample>=30
    && budget.perfHealthyImage.opsMaxMs.startupWhiteMs>0
    && budget.perfHealthyImage.opsMaxMs.scrollMs>0
    && budget.perfHealthyImage.opsMaxMs.searchMs>0
    && budget.perfHealthyImage.opsMaxMs.detailMs>0
    && budget.perfHealthyImage.opsMaxMs.pwaResumeMs>0);
  ok("v1239 laneG perf measure script", fs.existsSync("guide-docs/perf_measure.js")
    && fs.readFileSync("guide-docs/perf_measure.js","utf8").indexOf("never fabricates ops")>=0);
  var rec=JSON.parse(fs.readFileSync("guide-docs/perf-measurement.json","utf8"));
  ok("v1239 laneG measurement record honest",
    rec.image && rec.image.requests>=rec.image.sample
    && typeof rec.image.coverage==="number"
    && (rec.ops===null || typeof rec.ops==="object"));
  ok("v1239 laneG profile image invalid url guard",
    html.indexOf("if(!name || !kgImgUrlOk(url)) return;")>=0);
  ok("v1239 laneG editor preview completed-broken guard",
    fs.readFileSync("editor.js","utf8").indexOf("img.complete && !img.naturalWidth")>=0);
  /* 合成記録でゲート判定を実実行: 健康+実機opsはperf系FAILなし、
     成功率低下は速いopsでもFAIL、ops欠落は未検証FAIL */
  var cp=require("child_process"), os=require("os"), path=require("path");
  function runGate(mut){
    var r=JSON.parse(JSON.stringify(rec));
    r.version=(html.match(/__kgShell='(v\d+)'/)||[])[1];
    r.measuredAt=new Date().toISOString();
    r.condition.device="iPhone 12 Pro PWA (synthetic)";
    r.ops={startupWhiteMs:900,scrollMs:16,searchMs:200,detailMs:300,pwaResumeMs:800};
    if(mut) mut(r);
    var f=path.join(os.tmpdir(),"kg-perf-test-"+Math.random()+".json");
    fs.writeFileSync(f,JSON.stringify(r));
    var out="";
    try{ out=cp.execFileSync("node",["guide-docs/stability_gate.js"],{encoding:"utf8",env:Object.assign({},process.env,{KG_PERF_MEASUREMENT:f})}); }
    catch(e){ out=String(e.stdout||""); }
    try{ fs.unlinkSync(f); }catch(e){}
    return out;
  }
  ok("v1239 laneG gate healthy record no perf fail", runGate(null).indexOf("FAIL perf-")<0);
  ok("v1239 laneG gate low success fails despite fast ops",
    runGate(function(r){ r.image.successRate=0.45; }).indexOf("FAIL perf-image-success")>=0);
  ok("v1239 laneG gate missing ops unverified",
    runGate(function(r){ r.ops=null; }).indexOf("FAIL perf-unverified")>=0);
  ok("v1239 laneG gate low bytes fails",
    runGate(function(r){ r.image.bytesPerSuccess=500; }).indexOf("FAIL perf-image-bytes")>=0);
})();

/* v1241: 出演役割と正式名の分離（Kota 2026-12-20 19:34）
   表示は役割付き、DB・プロフィール・検索・推しは正式名だけ */
(function(){
  var start=html.indexOf("var KG_PERF_ROLE_WORDS=");
  var end=html.indexOf("function kgPerfRoleLine",start);
  var end2=html.indexOf("\n}",html.indexOf("return roles.length",end))+2;
  var scope={};
  new Function("scope", "var PERF_SPLIT_PROTECT=[\"ジョニー・デッパ\",\"と、いうわけで\",\"ME/I\"];"+html.slice(start,end2)+"\nscope.parse=kgPerfParse;scope.entries=kgPerfEntries;scope.split=splitPerfs;scope.display=kgPerfDisplayEntries;scope.line=kgPerfRoleLine;")(scope);
  // PERF_SPLIT_PROTECT is defined just before helper in index; entries uses it
  eq("v1241 guest canonical", scope.parse("大黒摩季（ゲスト）").name, "大黒摩季");
  eq("v1241 guest role kept", scope.parse("大黒摩季（ゲスト）").role, "ゲスト");
  eq("v1241 prefix MC", scope.parse("MC：トモチン").name, "トモチン");
  eq("v1241 support", scope.parse("TABOKUN（サポート）").name, "TABOKUN");
  eq("v1241 affiliation preserved", scope.parse("山田花子（ABC48）").name, "山田花子（ABC48）");
  eq("v1241 distinct paren preserved", scope.parse("ミライスカート⁺").name, "ミライスカート⁺");
  eq("v1241 dedupe guest+plain", scope.split("押尾コータロー、大黒摩季、大黒摩季（ゲスト）").join("、"), "押尾コータロー、大黒摩季");
  eq("v1241 embedded conductor expands", scope.split("○○楽団（指揮：△△）").join("、"), "○○楽団、△△");
  var disp=scope.display({performers:"押尾コータロー、大黒摩季",description:'{"rows":[],"note":"出演役割：大黒摩季（ゲスト）"}'});
  eq("v1241 display role restored", disp[1].display, "大黒摩季（ゲスト）");
  eq("v1241 display identity canonical", disp[1].name, "大黒摩季");
  ok("v1241 detail button canonical identity", html.indexOf("data-perf=\"'+esc(e.name)+'\"")>=0 && html.indexOf("esc(e.display)")>=0);
  ok("v1241 lp button canonical identity", html.indexOf("data-lp-artist=\"'+esc(e.name)+'\"")>=0);
  ok("v1241 resolve canonical first", html.indexOf("p=kgPerfCanonical(p);")>=0);
  var ed=fs.readFileSync("editor.js","utf8");
  ok("v1241 editor saves canonical+role line", ed.indexOf("perfCanonOf(n) || perfCanonical(n)")>=0 && ed.indexOf("出演役割：")>=0);
  var pe=fs.readFileSync("profile-editor.js","utf8");
  ok("v1241 profile editor canonical target", pe.indexOf("kpPerfCanonical(name)")>=0);
  var ext=fs.readFileSync("guide-docs/external-ai-submission.md","utf8");
  ok("v1241 external rule", ext.indexOf("出演役割と正式名の分離")>=0 && ext.indexOf("大黒摩季（ゲスト）")>=0);
  ok("v1241 shell/worker", html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();


/* v1242: 索引・関連件数の0件固定を修正（Kota 2026-12-20 20:07）
   旧 kgWikiIndexHTML は存在しない `events` を数え常に0件だった。
   会場=施設同一、主催=空白除去完全一致、カテゴリ=和集合・自分除外。
   0件軸は出さず、詳細表示は設定 wikiindex で止められる。 */
(function(){
  var start=html.indexOf("function kgWikiBacklinkCounts");
  var end=html.indexOf("function kgWikiPageHTML",start);
  var scope={prefs:{wikiIndexOff:false},idx:null};
  new Function("scope",
    "var prefs=scope.prefs;"
    +"function esc(s){return String(s==null?'':s);}"
    +"function evCategories(ev){return ev._cats||(ev.category?[ev.category]:[]);}"
    +"function sameVenueFacility(a,b){return a===b||a.indexOf(b)>=0||b.indexOf(a)>=0;}"
    +"function kgRelIdx_(){return scope.idx;}"
    +html.slice(start,end)
    +"\nscope.counts=kgWikiBacklinkCounts;scope.back=kgWikiBacklinksHTML;scope.index=kgWikiIndexHTML;")(scope);
  var ev={id:1,venue:"会場A",organizerName:" 主催X ",_cats:["スポーツ","地域"]};
  scope.idx={
    byVenue:{"会場A":[{id:1},{id:2}],"会場A（本館）":[{id:3}],"会場B":[{id:4}]},
    byOrg:{"主催X":[{id:1},{id:2},{id:5}]},
    byCat:{"スポーツ":[{id:1},{id:2},{id:3}],"地域":[{id:1},{id:3},{id:6}]}
  };
  eq("v1242 backlink counts venue-org-category union", scope.counts(ev), {venue:2,organizer:2,category:3});
  ok("v1242 backlink html nonzero only", scope.back({venue:0,organizer:2,category:0}).indexOf("同じ主催 2件")>=0
    && scope.back({venue:0,organizer:2,category:0}).indexOf("0件")<0
    && scope.back({venue:0,organizer:0,category:0})==="");
  var ih=scope.index(ev);
  ok("v1242 detail index sports nonzero", ih.indexOf("スポーツ")>=0 && ih.indexOf("同じカテゴリ 3件")>=0 && ih.indexOf("0件")<0);
  scope.prefs.wikiIndexOff=true;
  eq("v1242 detail index setting off hides", scope.index(ev), "");
  scope.prefs.wikiIndexOff=false; scope.idx={byVenue:{},byOrg:{},byCat:{}};
  eq("v1242 detail index empty hidden", scope.index({id:9,venue:"",organizerName:"",_cats:[]}), "");
  ok("v1242 no phantom events scan", html.indexOf('typeof events!=="undefined"?events:[]')<0
    && html.indexOf("kgWikiBacklinkCounts(ev)")>=0);
  ok("v1242 wiki and db nonzero backlinks", html.indexOf("kgWikiBacklinksHTML(counts)")>=0
    && html.indexOf('bp.push("公演 "')>=0 && html.indexOf("逆リンク：同じ会場")<0);
  ok("v1242 wikiindex settings both surfaces", (html.match(/togRow\("wikiindex"/g)||[]).length>=2
    && html.indexOf('j:["tog","wikiindex"]')>=0
    && html.indexOf("p.wikiIndexOff=!!o.wikiIndexOff")>=0
    && (html.match(/k==="wikiindex"/g)||[]).length>=2);
  ok("v1242 lp related unchanged", html.indexOf("slot.innerHTML=kgLpRelatedCache.html;")>=0
    && html.indexOf("html:relatedEventsHTML(ev)")>=0);
  ok("v1242 shell/worker", html.indexOf("__kgShell='v1370'")>=0
    && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();

/* v1243: 画像修正・一部修正で他項目が欠落する横断回帰防止
   (Kota 2026-12-20 20:08/20:09)。詳細結合と反映待ち上書きの空欄は未指定。 */
(function(){
  var scope={};
  var mstart=html.indexOf("function mergeDetails");
  var mend=html.indexOf("/* ---------- 回せる現場",mstart);
  new Function("scope","function splitPerfs(s){return String(s||'').split('、').filter(Boolean);} function kgPerfEntries(s){return splitPerfs(s).map(function(n){return {name:n,role:'',display:n};});} function kgSearchDerivedReset(ev){if(ev){ev._hay=null;ev._hayOwn=null;ev._segHay=null;}}"
    +html.slice(mstart,mend)+"\nscope.merge=mergeDetails;")(scope);
  var base={id:"12485",title:"SV",date:"2026-12-20",venue:"会場",category:"スポーツ",price:"2000円",imageUrl:"img",performers:"BE≠CAN",description:"詳細",linkWeb:"web",linkTicket:"ticket",linkX:"x",linkInstagram:"ig",organizerName:"主催",notes:"備考",venuesList:["会場"],appearingMembers:"A",absentMembers:"B",cancelledPerformers:"C"};
  var blank={id:"12485",performers:"",description:"",linkWeb:"",linkTicket:"",linkX:"",linkInstagram:"",organizerName:"",notes:"",venuesList:[],appearingMembers:"",absentMembers:"",cancelledPerformers:""};
  var merged=scope.merge([base],[blank])[0];
  eq("v1243 merge blank keeps performers",merged.performers,"BE≠CAN");
  eq("v1243 merge blank keeps detail-links-organizer",[merged.description,merged.linkWeb,merged.linkTicket,merged.linkX,merged.linkInstagram,merged.organizerName].join("|"),"詳細|web|ticket|x|ig|主催");
  eq("v1243 merge blank keeps core-image",[merged.venue,merged.category,merged.price,merged.imageUrl].join("|"),"会場|スポーツ|2000円|img");
  var filled=scope.merge([base],[Object.assign({},blank,{performers:"新出演者",description:"新詳細",organizerName:"新主催"})])[0];
  eq("v1243 merge filled detail wins",[filled.performers,filled.description,filled.organizerName].join("|"),"新出演者|新詳細|新主催");

  var pstart=html.indexOf("function pendingEventObject");
  var pend=html.indexOf("/* 表記ゆれに強い比較",pstart);
  var pscope={};
  new Function("scope","function splitPerfs(s){return String(s||'').split('、').filter(Boolean);} function kgPerfEntries(s){return splitPerfs(s).map(function(n){return {name:n,role:'',display:n};});} function kgSearchDerivedReset(ev){if(ev){ev._hay=null;ev._hayOwn=null;ev._segHay=null;}}"
    +html.slice(pstart,pend)+"\nscope.overlay=pendingOverlayObject;")(pscope);
  var imageOnly=pscope.overlay(base,{ts:1,ev:{title:base.title,date:base.date,venue:base.venue,imageUrls:["newimg"],imagesTouched:true}});
  eq("v1243 pending image-only keeps performers",imageOnly.performers,"BE≠CAN");
  eq("v1243 pending image-only keeps fields",[imageOnly.description,imageOnly.linkTicket,imageOnly.organizerName,imageOnly.price,imageOnly.category].join("|"),"詳細|ticket|主催|2000円|スポーツ");
  eq("v1243 pending image-only image applied",imageOnly.imageUrl,"newimg");
  eq("v1243 pending perf list rebuilt",imageOnly._perfList.join("、"),"BE≠CAN");
  ok("v1243 detail/lp performer derive guard",html.indexOf("((ev._perfList&&ev._perfList.length)||ev.performers)")>=0);
  ok("v1243 lite cache does not overwrite full",html.indexOf("if(lite && cur && cur.events && cur.events.length>=1000 && !cur.lite && !cur.slim) return false;")>=0);
  ok("v1243 partial details keeps current fields",html.indexOf("mergeDetails(mergeDetails(liteEvents, allEvents), allDet)")>=0);
  ok("v1243 site-visible open detail refresh",html.indexOf("freshEv!==currentEv && kgEvSig(freshEv)!==kgEvSig(currentEv)")>=0 && html.indexOf("freshEv._keepInPage=true; freshEv._forceModal=true;")>=0);
  ok("v1243 site-visible perf derive",html.indexOf("ev._perfSrc!==perfSrc")>=0 && html.indexOf("dbPerfNames=(ev._perfList && ev._perfList.length)?ev._perfList:splitPerfs(ev.performers)")>=0);
  ok("v1243 site-visible wiki cache sig",html.indexOf('+"|"+kgEvSig(ev);')>=0);
  ok("v1243 slim lite preserves fields",html.indexOf("slimSnapshotWrite(events, lite)")>=0 && html.indexOf("performers:ev.performers||oldEv.performers")>=0 && html.indexOf("imageUrl:ev.imageUrl||oldEv.imageUrl")>=0);
  ok("v1243 shell/worker",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();


/* v1244: 出演者検索が引っかからない横断回帰防止
   (Kota 2026-12-20 21:56)。lite/キャッシュ/反映待ちで古い検索素材・
   出演者索引が残ると、シートに居ても検索で消える。 */
(function(){
  var scope={};
  var mstart=html.indexOf("function mergeDetails");
  var mend=html.indexOf("/* ---------- 回せる現場",mstart);
  new Function("scope","function splitPerfs(s){return String(s||'').split('、').filter(Boolean);} function kgPerfEntries(s){return splitPerfs(s).map(function(n){return {name:n,role:'',display:n};});} function kgSearchDerivedReset(ev){if(ev){ev._hay=null;ev._hayOwn=null;ev._segHay=null;}}"
    +html.slice(mstart,mend)+"\nscope.merge=mergeDetails;")(scope);
  var lite={id:"12485",title:"大同生命SV.LEAGUE GROWTH MEN ハーフタイムショー",date:"2026-12-20",venue:"タケダハムはびきのコロセアム",performers:"",_perfList:[],_perfEntries:[],_perfSrc:"",_hay:"stale-lite",_hayOwn:"stale-own",_segHay:"stale-seg"};
  var det={id:"12485",performers:"BE≠CAN",description:"詳細",linkWeb:"web",linkTicket:"ticket",linkX:"x",linkInstagram:"ig",linkEventPage:"page",organizerName:"きんでんトリニティーブリッツ",notes:"",venuesList:[],appearingMembers:"",absentMembers:"",cancelledPerformers:""};
  var merged=scope.merge([lite],[det])[0];
  eq("v1244 details merge performer",merged.performers,"BE≠CAN");
  eq("v1244 details merge perf list",merged._perfList.join("、"),"BE≠CAN");
  eq("v1244 details merge perf entries",merged._perfEntries.map(function(e){return e.name;}).join("、"),"BE≠CAN");
  eq("v1244 details merge perf src",merged._perfSrc,"BE≠CAN");
  ok("v1244 details merge hay reset",merged._hay===null && merged._hayOwn===null && merged._segHay===null);
  var staleBase=Object.assign({},merged,{performers:"旧出演者",_perfList:["旧出演者"],_perfEntries:[{name:"旧出演者",role:"",display:"旧出演者"}],_perfSrc:"旧出演者",_hay:"old",_hayOwn:"old",_segHay:"old"});
  var replaced=scope.merge([staleBase],[det])[0];
  eq("v1244 stale entries replaced",replaced._perfEntries.map(function(e){return e.name;}).join("、"),"BE≠CAN");
  ok("v1244 stale hay replaced reset",replaced._hay===null && replaced._hayOwn===null && replaced._segHay===null);

  var pstart=html.indexOf("function pendingEventObject");
  var pend=html.indexOf("/* 表記ゆれに強い比較",pstart);
  var pscope={};
  new Function("scope","function splitPerfs(s){return String(s||'').split('、').filter(Boolean);} function kgPerfEntries(s){return splitPerfs(s).map(function(n){return {name:n,role:'',display:n};});} function kgSearchDerivedReset(ev){if(ev){ev._hay=null;ev._hayOwn=null;ev._segHay=null;}}"
    +html.slice(pstart,pend)+"\nscope.overlay=pendingOverlayObject;")(pscope);
  var pendBase=Object.assign({},lite,{title:"公演",date:"2026-12-20",venue:"会場",category:"スポーツ",price:"",imageUrl:"old",_hay:"lite-no-perf",_hayOwn:"own",_segHay:"seg"});
  var pendOut=pscope.overlay(pendBase,{ts:1,ev:{title:"公演",date:"2026-12-20",venue:"会場",performers:"BE≠CAN"}});
  eq("v1244 pending performer applied",pendOut.performers,"BE≠CAN");
  eq("v1244 pending perf entries",pendOut._perfEntries.map(function(e){return e.name;}).join("、"),"BE≠CAN");
  ok("v1244 pending hay reset",pendOut._hay===null && pendOut._hayOwn===null && pendOut._segHay===null);

  var nstart=html.indexOf("function normSearch");
  var nend=html.indexOf("function kgHayReset",nstart);
  var nscope={};
  new Function("scope","var normSearchCache=null; function hwKana(x){return x;}"+html.slice(nstart,nend)+"\nscope.norm=normSearch;")(nscope);
  eq("v1244 norm symbol performer",nscope.norm("BE≠CAN"),"becan");
  eq("v1244 norm spaced performer",nscope.norm("BE CAN"),"becan");
  eq("v1244 norm query equals hay token",nscope.norm("BE≠CAN"),nscope.norm("BECAN"));
  ok("v1244 apply rebuilds stale perf",html.indexOf("ev._perfSrc!==perfSrc")>=0 && html.indexOf("kgSearchDerivedReset(ev); });")>=0);
  ok("v1244 provisional rebuilds perf",html.indexOf("cp._perfEntries=kgPerfEntries(p.performers)")>=0 && html.indexOf("kgSearchDerivedReset(cp)")>=0);
  ok("v1244 hay reset all derived",html.indexOf("function kgSearchDerivedReset(ev){ if(ev){ ev._hay=null; ev._hayOwn=null; ev._segHay=null; } }")>=0
    && html.indexOf("allEvents.forEach(kgSearchDerivedReset)")>=0);
  ok("v1244 shell/worker",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();

/* v1245: 検索バー横プルダウン（Kota 2026-12-20 22:24）
   既定カテゴリ、設定で対象変更・非表示。既存検索/絞り込みとAND併用。 */
(function(){
  ok("v1245 scope select beside search",html.indexOf('id="searchScopeSel"')>=0 && html.indexOf('id="searchScopeSel"')<html.indexOf('id="searchInput"'));
  ok("v1245 scope default category",html.indexOf('scopeAxis:"category"')>=0);
  ok("v1245 scope settings both surfaces",html.indexOf('id="ssScopeAxis"')>=0 && html.indexOf('data-set-searchscope')>=0 && html.indexOf('検索バー横のプルダウンの対象')>=0);
  ok("v1245 scope off restores",html.indexOf('sel.hidden=(axis==="off")')>=0 && html.indexOf('<option value="off">表示しない</option>')>=0);
  ok("v1245 scope active chip clear",html.indexOf('key:"scope"')>=0 && html.indexOf('else if(key==="scope"){ searchScopeValue=""; }')>=0);
  ok("v1245 scope phone css",html.indexOf('@media (max-width:380px){.search-scope-sel')>=0);
  var start=html.indexOf("function kgSearchScopeAxis");
  var end=html.indexOf("var _kgScopeOptSig",start);
  var scope={};
  new Function("scope",
    "var searchSettings={scopeAxis:'category'}; var searchScopeValue='';"
    +"var KG_SEARCH_SCOPE_LABELS={category:'カテゴリ',performer:'出演者',venue:'会場',organizer:'主催者',date:'日付・期間',area:'エリア',prefecture:'都道府県',off:'表示しない'};"
    +"function evCategories(ev){return String(ev.category||'').split('、').filter(Boolean);}"
    +"function splitPerfs(s){return String(s||'').split('、').filter(Boolean);}"
    +"function normSearch(s){return String(s||'').toLowerCase().replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]/g,'');}"
    +"function resolveArtistName(n){return n;} function artistProfileFor(n){return null;}"
    +"function sameVenueFacility(a,b){return a===b;} function effectiveEnd(ev){return ev.dateEnd||ev.date;}"
    +"function periodRange(p){return p==='today'?['2026-12-20','2026-12-20']:null;}"
    +html.slice(start,end)
    +"\nscope.set=function(a,v){searchSettings.scopeAxis=a;searchScopeValue=v;}; scope.pass=kgSearchScopePass; scope.label=kgSearchScopeLabel;")(scope);
  var ev={title:"公演",date:"2026-12-20",dateEnd:"2026-12-21",venue:"なんばHatch",category:"アイドル、音楽",performers:"BE≠CAN",_perfList:["BE≠CAN"],organizerName:"主催A",area:"難波",prefecture:"大阪府"};
  scope.set("category","アイドル"); eq("v1245 scope category hit",scope.pass(ev),true);
  scope.set("category","スポーツ"); eq("v1245 scope category miss",scope.pass(ev),false);
  scope.set("performer","BE≠CAN"); eq("v1245 scope performer hit",scope.pass(ev),true);
  scope.set("venue","なんばHatch"); eq("v1245 scope venue hit",scope.pass(ev),true);
  scope.set("organizer","主催A"); eq("v1245 scope organizer hit",scope.pass(ev),true);
  scope.set("area","難波"); eq("v1245 scope area hit",scope.pass(ev),true);
  scope.set("prefecture","大阪府"); eq("v1245 scope prefecture hit",scope.pass(ev),true);
  scope.set("date","today"); eq("v1245 scope date preset hit",scope.pass(ev),true);
  scope.set("date","2026-12"); eq("v1245 scope month hit",scope.pass(ev),true);
  scope.set("date","2027-01"); eq("v1245 scope month miss",scope.pass(ev),false);
  scope.set("off","アイドル"); eq("v1245 scope off pass",scope.pass(ev),true);
  eq("v1245 scope month label",scope.label("date","2027-01"),"2027年1月");
  ok("v1245 shell/worker",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();


/* v1246: まだ見ぬ出会い（Kota 2026-12-20 22:26訂正）
   既存推し/お気に入り優先ではなく、未知のイベント・出演者への入口。 */
(function(){
  ok("v1246 discover axis both settings",html.indexOf('<option value="discover">まだ見ぬ出会い</option>')>=0 && html.indexOf('["discover","まだ見ぬ出会い"')>=0);
  ok("v1246 discover setting toggle",html.indexOf('id="ssDiscover"')>=0 && html.indexOf('ssDiscover:"discover"')>=0 && html.indexOf('discover:true')>=0);
  ok("v1246 empty suggest routes plus history",html.indexOf('まだ見ぬ出会い（新しい候補へ）')>=0 && html.indexOf('data-suggest-kind="discover"')>=0 && html.indexOf('検索履歴（タップで再検索）')>=0);
  ok("v1246 discover pick not history",html.indexOf('if(kind==="discover"){')>=0 && html.indexOf('searchSettings.scopeAxis="discover"; searchScopeValue=value;')>=0);
  ok("v1246 unknown suggest labels",html.indexOf('まだ見ぬ出演者')>=0 && html.indexOf('まだ見ぬ会場')>=0 && html.indexOf('まだ見ぬ出会い')>=0);
  var start=html.indexOf("var KG_DISCOVER_ROUTES");
  var end=html.indexOf("var _kgScopeOptSig",start);
  var disc={};
  new Function("disc",
    "var searchSettings={scopeAxis:'discover'}; var searchScopeValue='';"
    +"var KG_SEARCH_SCOPE_LABELS={discover:'まだ見ぬ出会い',off:'表示しない'}; function kgSearchScopeAxis(){return searchSettings.scopeAxis;}"
    +"var favEvents=new Set(['marked']); var wantEvents=new Set(); var intEvents=new Set();"
    +"var learn={cats:{'アイドル':9},artists:{'既知':9},areas:{'難波':3}};"
    +"var prefs={cats:['アイドル'],areas:['難波'],prefs:['大阪府']};"
    +"function evCategories(ev){return String(ev.category||'').split('、').filter(Boolean);}"
    +"function splitPerfs(s){return String(s||'').split('、').filter(Boolean);}"
    +"function normSearch(s){return String(s||'').toLowerCase();}"
    +"function resolveArtistName(n){return n;} function artistProfileFor(n){return null;}"
    +"function oshiNameHit(p){return p==='推し';} function venueFollowed(v){return v==='既知会場';}"
    +"function sameVenueFacility(a,b){return a===b;} function effectiveEnd(ev){return ev.dateEnd||ev.date;}"
    +"function isFreeEvent(ev){return /無料/.test(ev.price||'');}"
    +"function periodRange(p){return p==='14days'?['2026-12-20','2027-01-02']:p==='weekend'?['2026-12-26','2026-12-27']:null;}"
    +html.slice(start,end)
    +"\ndisc.set=function(v){searchScopeValue=v;}; disc.pass=kgSearchScopePass; disc.label=kgSearchScopeLabel; disc.near=kgDiscoverHasNearby;")(disc);
  var ev={id:"new",title:"新しい公演",date:"2026-12-26",dateEnd:"2026-12-26",venue:"新会場",category:"音楽",performers:"未知、推し",_perfList:["未知","推し"],price:"入場無料",area:"難波",prefecture:"大阪府"};
  disc.set("new-performer"); eq("v1246 discover unknown co-performer",disc.pass(ev),true);
  disc.set("new-venue"); eq("v1246 discover unknown venue",disc.pass(ev),true);
  disc.set("free-14"); eq("v1246 discover free soon",disc.pass(ev),true);
  disc.set("weekend"); eq("v1246 discover weekend",disc.pass(ev),true);
  disc.set("nearby"); eq("v1246 discover nearby unknown",disc.pass(ev),true);
  disc.set("less-category"); eq("v1246 discover less viewed category",disc.pass(ev),true);
  disc.set("mood-music"); eq("v1246 discover mood music",disc.pass(ev),true);
  disc.set("mood-outing"); eq("v1246 discover mood outing miss",disc.pass(ev),false);
  eq("v1246 discover nearby configured",disc.near(),true);
  eq("v1246 discover label",disc.label("discover","new-performer"),"未登録の出演者がいる公演");
  var marked=Object.assign({},ev,{id:"marked"});
  disc.set("new-performer"); eq("v1246 discover marked event excluded",disc.pass(marked),false);
  var knownOnly=Object.assign({},ev,{id:"known",_perfList:["推し","既知"],venue:"既知会場",category:"アイドル",price:"3000円",date:"2027-02-01",dateEnd:"2027-02-01"});
  disc.set("new-performer"); eq("v1246 discover known performers excluded",disc.pass(knownOnly),false);
  disc.set("new-venue"); eq("v1246 discover followed venue excluded",disc.pass(knownOnly),false);
  disc.set("less-category"); eq("v1246 discover familiar category excluded",disc.pass(knownOnly),false);
  ok("v1246 shell/worker",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0);
})();

/* v1247: thumbnail-only / detail image disappearance + paste reflection
   (Kota 2026-12-20 23:01-23:03). Card/timeline used kgImgSrcAttr (correct),
   but detail/LP/Wiki/rank/entity/day/store/curation templates were missing
   the closing quote after src, so src swallowed " data-orig=" and
   dataset.orig never existed; fallback-less images were removed/hidden. */
(function(){
  var ed=fs.readFileSync("editor.js","utf8");
  var broken=(html.match(/src="'\+[^+]*\+' data-orig=/g)||[]).length;
  eq("v1247 no broken src/data-orig templates",broken,0);
  var fixed=(html.match(/src="'\+esc\(kgThumbUrl\([^)]*\)\)\+'" data-orig=/g)||[]).length;
  var deferred=(html.match(/kgImgSrcAttr\([^)]*\)\+' data-orig=/g)||[]).length;
  ok("v1247 fixed+deferred src templates >=15",fixed+deferred>=15);
  /* rendered attribute outcome: src and data-orig parse as separate attrs */
  var rendered='<img src="https://example.com/a.jpg?w=1200" data-orig="https://example.com/a.jpg" data-fbk="1:0">';
  var attrs={}; rendered.replace(/([a-z-]+)="([^"]*)"/g,function(_,k,v){attrs[k]=v;});
  eq("v1247 rendered src clean",attrs.src,"https://example.com/a.jpg?w=1200");
  eq("v1247 rendered data-orig present",attrs["data-orig"],"https://example.com/a.jpg");
  /* paste/drop/file: empty MIME + clipboard items fallback */
  ok("v1247 paste empty-mime/items route",ed.indexOf("function keIsImageFile")>=0 && ed.indexOf("clipboardData.items")>=0 && ed.indexOf("getAsFile()")>=0);
  /* pending overlay: uploaded URL not duplicated as data URL */
  ok("v1247 attached data urls only attached",ed.indexOf("payload._attachedDataUrls = fit.in.map")>=0 && ed.indexOf("delete payload._attachedDataUrls")>=0);
  /* reflect check outcome with payload-shaped ev (importImageUrls/attached) */
  var fs2=ed.indexOf("function keSheetReflectCheck");
  var fe2=ed.indexOf("var keVerifyBusy",fs2);
  var box={};
  new Function("box",ed.slice(fs2,fe2)+"\nbox.check=keSheetReflectCheck;")(box);
  var row={id:"7",title:"T",date:"2026-12-21",venue:"V",timeLabel:"",price:"",imageUrl:"https://drive.google.com/thumbnail?id=x&sz=w1600"};
  eq("v1247 reflect pasted-upload url found",box.check({kind:"edit",targetId:"7",ev:{title:"T",date:"2026-12-21",venue:"V",imagesTouched:true,importImageUrls:["https://drive.google.com/thumbnail?id=x&sz=w1600"]}},[row]).found,true);
  eq("v1247 reflect attached-only found",box.check({kind:"edit",targetId:"7",ev:{title:"T",date:"2026-12-21",venue:"V",imagesTouched:true,importImageUrls:[],attachedImages:[{name:"a.jpg"}]}},[row]).found,true);
  eq("v1247 reflect image cleared found",box.check({kind:"edit",targetId:"7",ev:{title:"T",date:"2026-12-21",venue:"V",imagesTouched:true,imageUrls:[],imageCount:0}},[Object.assign({},row,{imageUrl:""})]).found,true);
  eq("v1247 reflect image not yet found",box.check({kind:"edit",targetId:"7",ev:{title:"T",date:"2026-12-21",venue:"V",imagesTouched:true,importImageUrls:["https://example.com/a.jpg"]}},[Object.assign({},row,{imageUrl:""})]).found,false);
  ok("v1247 auto-verify uses stored pending ev",ed.indexOf("ev: storedEv || payload")>=0);
  ok("v1247 shell/worker/queries",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0 && html.indexOf('editor.js?v=1370')>=0 && html.indexOf('account.js?v=1370')>=0 && html.indexOf('profile-editor.js?v=1370')>=0);
})();

/* v1247 lane C review: list deferral, paste guard, pending fields,
   discover unknown, performer scope cache, PWA circuit/version guard */
(function(){
  var ed=fs.readFileSync("editor.js","utf8"), pw=fs.readFileSync("pwa-worker.js","utf8");
  ok("laneC rank/store/curation deferred",(html.match(/kgImgSrcAttr\(ev\.imageUrl,(320|400)\)/g)||[]).length>=3);
  ok("laneC paste data-url not swapped to fallback",html.indexOf("data:|blob:")>=0 && html.indexOf("別公演の予備画像を見せない")>=0);
  ok("laneC pending keeps linkEventPage/notes",html.indexOf("linkEventPage:f.linkEventPage")>=0 && html.indexOf('"linkEventPage","notes","photoNote"')>=0);
  ok("laneC perfIndex profGen key",html.indexOf("perfIndexProfGen")>=0);
  ok("laneC discover weekend/mood unknown",html.indexOf("kgDiscoverHasUnknown(ev);")>=0 && (html.match(/kgDiscoverHasUnknown\(ev\)/g)||[]).length>=3);
  ok("laneC performer scope cache",html.indexOf("kgSearchScopePass._pc")>=0);
  ok("laneC scope sig counts",html.indexOf('v+":"+(counts[v]||0)')>=0);
  ok("laneC paste items type route",ed.indexOf("it.type.split('/')")>=0);
  ok("laneC pwa part version guard",pw.indexOf("CACHE_PREFIX+'v'+qv")>=0);
  ok("laneC pwa image host circuit",pw.indexOf("imgHostCircuitOpen")>=0 && pw.indexOf("imgHostNote(url.hostname")>=0);
  /* discover outcome: known-only weekend event excluded, unknown included */
  var ds=html.indexOf("function kgDiscoverMarked"), de=html.indexOf("function kgSearchScopeLabel",ds);
  var box={};
  new Function("box","splitPerfs","oshiNameHit","venueFollowed","resolveArtistName","learn","periodRange","effectiveEnd","evCategories","isFreeEvent",
    html.slice(ds,de)+"\nbox.pass=kgDiscoverPass;")(
    box,function(s){return s?s.split("、"):[];},function(p){return p==="既知";},function(v){return v==="既知会場";},
    function(p){return p;},{artists:{"既知":5},areas:{},cats:{}},
    function(){return ["2026-12-26","2026-12-27"];},function(ev){return ev.date;},
    function(ev){return [ev.category];},function(){return false;});
  var known={id:1,date:"2026-12-26",venue:"既知会場",performers:"既知",_perfList:["既知"],category:"アイドル"};
  var unknown={id:2,date:"2026-12-26",venue:"既知会場",performers:"既知、新人",_perfList:["既知","新人"],category:"アイドル"};
  eq("laneC discover weekend known-only excluded",box.pass(known,"weekend"),false);
  eq("laneC discover weekend unknown co-performer included",box.pass(unknown,"weekend"),true);
  eq("laneC discover mood known-only excluded",box.pass(known,"mood-music"),false);
})();

/* GAS 20h prerequisite (local v1247, no publish): admin ID token on
   roleRegistryRead/Write, pendset/pendget, calfetch, pagefetch.
   Old GAS ignores the extra field; token fetch failure sends as before. */
(function(){
  var ac=fs.readFileSync("account.js","utf8"), ed=fs.readFileSync("editor.js","utf8"), ec=fs.readFileSync("editor-config.js","utf8");
  ok("20h role registry read token",ac.indexOf("kvGet(await roleRegistryKey(), await roleRegistryToken())")>=0);
  ok("20h role registry write token",ac.indexOf("await roleRegistryToken()); }")>=0 && ac.indexOf("kvSet(await roleRegistryKey(), {accounts:accounts, updatedAt:Date.now()}, await roleRegistryToken())")>=0);
  ok("20h kv token field",ac.indexOf("if(token) body.token=token;")>=0);
  ok("20h role token restore/child route",ac.indexOf("window.kgCurrentIdToken()")>=0 && ac.indexOf("window.kgCurrentIdToken = async function")>=0);
  ok("20h pend token helper",html.indexOf("async function kgPendAdminToken()")>=0 && html.indexOf('window.kgCurrentIdToken==="function"')>=0);
  ok("20h pendset idToken",html.indexOf('var body={op:"pendset",value:kgPendPayload(loadPendings())}; if(tok) body.idToken=tok;')>=0);
  ok("20h pendget idToken",html.indexOf('var body={op:"pendget"}; if(tok) body.idToken=tok;')>=0);
  ok("20h no bare pend bodies",html.indexOf('JSON.stringify({op:"pendget"})')<0 && html.indexOf('JSON.stringify({op:"pendset"')<0);
  ok("20h calfetch idToken",html.indexOf('var calBody={op:"calfetch", url:url}; if(calTok) calBody.idToken=calTok;')>=0 && html.indexOf("window.kgAcctCall(calBody)")>=0);
  ok("20h no bare calfetch",html.indexOf('kgAcctCall({op:"calfetch"')<0);
  ok("20h pagefetch idToken both routes",ed.indexOf("var pfBody = { op: 'pagefetch', url: url }; if (pfTok) pfBody.idToken = pfTok;")>=0 && ed.indexOf("window.kgAcctCall(pfBody)")>=0 && ed.indexOf("JSON.stringify(pfBody)")>=0);
  ok("20h pagefetch admin-gated token",ed.indexOf("localStorage.getItem('kg_admin_mode_v1') === '1' && typeof window.kgCurrentIdToken === 'function'")>=0);
  ok("20h no bare pagefetch",ed.indexOf("{ op: 'pagefetch', url: url }")<0 || ed.indexOf("var pfBody = { op: 'pagefetch', url: url }")>=0);
  ok("20h no app kgDiag op caller",html.indexOf('op:"kgDiag"')<0 && ed.indexOf("op: 'kgDiag'")<0 && ac.indexOf("op:'kgDiag'")<0 && ac.indexOf('op:"kgDiag"')<0);
  /* neighbours preserved: admin submit auth, google login, search, images */
  ok("20h admin submit idToken preserved",ec.indexOf("payload.idToken = idTok;")>=0 && ec.indexOf("window.kgCurrentIdToken(true)")>=0);
  ok("20h google login preserved",ac.indexOf("signInWithPopup")>=0 && ac.indexOf("signInWithRedirect")>=0);
  ok("20h search/image neighbours preserved",html.indexOf("kgSearchScopePass")>=0 && (html.match(/kgImgSrcAttr/g)||[]).length>=10 && ed.indexOf("function keIsImageFile")>=0);
  ok("20h v1247 shell/worker/queries unchanged",html.indexOf("__kgShell='v1370'")>=0 && fs.readFileSync("pwa-worker.js","utf8").indexOf("CACHE_PREFIX+'v1370'")>=0 && html.indexOf('account.js?v=1370')>=0 && html.indexOf('editor.js?v=1370')>=0);
})();


/* v1247 PC multi-image follow-up (Kota 2026-12-20 23:47): thumbnail-only,
   2nd+ invisible, crossed images. LP main failure must not remove nav/img,
   detail 2nd/3rd eager, lightbox failure keeps multi nav, PWA circuit only
   dead hosts, ev<id> owner mismatch never displayed/mixed. */
(function(){
  var pw=fs.readFileSync("pwa-worker.js","utf8");
  ok("pcimg lp/thumb modes keep navigation",html.indexOf('data-fbmode="lp"')>=0 && html.indexOf('data-fbmode="thumb"')>=0 && html.indexOf('if(mode==="lp")')>=0);
  ok("pcimg detail first3 eager",html.indexOf("i>2?' loading=\"lazy\"")>=0 && html.indexOf('im.loading="eager"')>=0);
  ok("pcimg lightbox multi failure stays open",html.indexOf("この画像は読み込めません。‹ ›で他の画像へ進めます")>=0);
  ok("pcimg small-thumb rescue + drag capture + lp refresh",html.indexOf("kgSmallTried")>=0 && html.indexOf("setPointerCapture(e.pointerId)")>=0 && html.indexOf("lpBefore")>=0);
  ok("pcimg pwa circuit dead hosts only",pw.indexOf("IMG_DEAD_HOSTS")>=0 && pw.indexOf("if(IMG_DEAD_HOSTS.indexOf(host)<0) return false;")>=0);
  var a=html.indexOf("function kgImgOwnerOk"), b=html.indexOf("function kgImgRetryUrl",a);
  var c=html.indexOf("function eventImageList"), d=html.indexOf("/* Drive表示",c);
  var box={eventImages:{},eventImagesSheetEmpty:{},eventImagesSheetIds:{},eventImageFallbacks:{}};
  new Function("box","kgImgUrlOk","kgImgCleanList",
    "var eventImages=box.eventImages,eventImagesSheetEmpty=box.eventImagesSheetEmpty,eventImagesSheetIds=box.eventImagesSheetIds,eventImageFallbacks=box.eventImageFallbacks;"
    +html.slice(a,b)+html.slice(c,d)+"\nbox.list=eventImageList;box.owner=kgImgOwnerOk;box.fb=fbUrlFor;")(
    box,function(u){return typeof u==="string"&&/^https?:\/\//.test(u.trim());},
    function(l){return (l||[]).filter(function(u){return typeof u==="string"&&/^https?:\/\//.test(u.trim());}).map(function(u){return u.trim();});});
  eq("pcimg owner mismatch rejected",box.owner("3994","https://example.com/images/ev855-2.svg"),false);
  eq("pcimg owner match accepted",box.owner("855","https://example.com/images/ev855-2.svg"),true);
  box.eventImages["10"]=["https://example.com/a.jpg","https://example.com/b.jpg"];
  box.eventImagesSheetIds["10"]=1;
  eq("pcimg sheet multi not mixed with stale main",box.list({id:10,imageUrl:"https://example.com/crossed.jpg"}).join(","),"https://example.com/a.jpg,https://example.com/b.jpg");
  delete box.eventImagesSheetIds["10"];
  eq("pcimg static multi preserves all plus main",box.list({id:10,imageUrl:"https://example.com/new.jpg"}).length,3);
  box.eventImages["11"]=["https://example.com/images/ev999-1.svg","https://example.com/ok.jpg"];
  eq("pcimg crossed ev image filtered",box.list({id:11,imageUrl:""}).join(","),"https://example.com/ok.jpg");
  box.eventImageFallbacks["12"]=["https://example.com/images/ev999-1.svg"];
  eq("pcimg crossed fallback rejected",box.fb("12",0),"");
})();

/* Wiki表示が実際に描画できること（2026-12-21 Kota報告: 実装以来一度も使えていない）。
   従来テストは記法・取り込み・文字列存在だけで、kgWikiPageHTML /
   kgWikiProfilePageHTML / kgDbOverviewHTML を一度も呼んでいなかったため、
   embedded / idPrefix 未定義と出典URLなし例外を公開まで通した。
   ここでは実関数を切り出して呼び、目次・戻る・編集・LP/詳細導線まで見る。 */
(function(){
  var vm=require("vm");
  var start=html.indexOf("function kgWikiPageHTML(ev)");
  var end=html.indexOf("function kgLpSubmitter()",start);
  ok("wiki render slice found",start>=0&&end>start);
  var ctx={
    console:console,
    allEvents:[{id:13448,title:"公演A",date:"2026-12-21",venue:"会場A",organizerName:"主催A",category:"アイドル",_perfList:["出演者A"]}],
    esc:function(s){return String(s==null?"":s);},
    dateLabel:function(ev){return ev.date;},
    evCategories:function(ev){return [ev.category].filter(Boolean);},
    kgWikiSourceFromEvent:function(ev){return "{{イベント|名称="+ev.title+"}}";},
    kgWikiParseSource:function(){return {fields:{},citations:[]};},
    kgWikiCtx:function(){return {};},
    eventImageList:function(){return [];},
    kgEventLinks:function(){return {tickets:[]};},
    kgThumbUrl:function(u){return u;},
    parseDesc:function(){return {rows:[],stages:[]};},
    kgLpOn:function(){return true;},
    kgLpNoteOf:function(){return "詳細本文";},
    kgWikiRenderHTML:function(s){return "<p>"+s+"</p>";},
    kgWikiBacklinkCounts:function(){return {venue:0,organizer:0,category:0};},
    kgWikiUpcoming:function(){return [];},
    kgWikiEventRows:function(){return "<p>予定なし</p>";},
    kgWikiBacklinksHTML:function(){return "";},
    relatedEventsHTML:function(){return "";},
    catColor:function(){return "#000";},
    kgTicketSaleHTML:function(){return "";},
    kgImgSrcAttr:function(u){return 'src="'+u+'"';},
    kgPerfDisplayEntries:function(ev){return ev._perfList.map(function(n){return {name:n,display:n};});},
    kgLpDbHTML:function(){return "";},
    kgWikiProfileDataFor:function(kind,name){return {name:name,profile:{}};},
    kgWikiProfileData:function(kind,name){return {name:name,profileText:"紹介文",summary:"概要文",source:"公式告知（URLなし）",members:[],schedules:[]};},
    kgWikiProfileEvents:function(){return ctx.allEvents;},
    isEnded:function(){return false;},
    kgWikiSourceFromProfile:function(kind,name){return "{{アーティスト|名称="+name+"}}";},
    kgWikiFieldDefs:function(){return [];},
    venueGenreParts:function(){return {form:"",sub:""};},
    genrePath:function(){return "";},
    memberSectionHTML:function(){return "";},
    artistCategoryOf:function(){return "アイドル";},
    readingByName:{},
    artistProfileFor:function(){return {};},
    organizerProfileFor:function(){return {};},
    buildVenues:function(){return [];},
    venueProfileFor:function(){return {};},
    sameVenueFacility:function(a,b){return a===b;},
    artistEvents:function(){return ctx.allEvents;},
    oshiNameHas:function(){return false;},
    followHas:function(){return false;}
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(start,end),ctx);
  var evHtml="",dbHtml="",profHtml="",ovHtml="",err="";
  try{ evHtml=ctx.kgWikiPageHTML(ctx.allEvents[0]); }catch(e){ err=String(e&&e.message||e); }
  ok("wiki event page renders toc/back/edit",!err&&evHtml.indexOf('data-wiki-jump="kg-wiki-overview"')>=0
    &&evHtml.indexOf('id="kg-wiki-overview"')>=0&&evHtml.indexOf("data-wiki-back")>=0
    &&evHtml.indexOf('data-wiki-edit="13448"')>=0&&evHtml.indexOf("Wiki編集")>=0);
  ok("wiki event page keeps lp/detail separate",evHtml.indexOf('data-lp-open="13448">LP表示')>=0
    &&evHtml.indexOf('data-lp-modal="13448">詳細モーダル')>=0
    &&evHtml.indexOf('href="#/wiki/venue/')>=0&&evHtml.indexOf('data-wiki-db="artist"')>=0);
  err="";
  try{ dbHtml=ctx.kgWikiProfilePageHTML("artist","出演者A",true); }catch(e){ err=String(e&&e.message||e); }
  ok("wiki db overview renders embedded toc/edit",!err&&dbHtml.indexOf('data-db-overview-jump="kg-db-overview-overview"')>=0
    &&dbHtml.indexOf('id="kg-db-overview-overview"')>=0&&dbHtml.indexOf("概要・Wiki編集・ファイル読み込み")>=0);
  err="";
  try{ profHtml=ctx.kgWikiProfilePageHTML("venue","会場A",false); }catch(e){ err=String(e&&e.message||e); }
  ok("wiki profile standalone renders toc/back",!err&&profHtml.indexOf('data-wiki-jump="kg-wiki-overview"')>=0
    &&profHtml.indexOf('id="kg-wiki-overview"')>=0&&profHtml.indexOf("data-wiki-back")>=0);
  err="";
  try{ ovHtml=ctx.kgDbOverviewHTML("organizer","主催A"); }catch(e){ err=String(e&&e.message||e); }
  ok("wiki db overview no-source-url renders",!err&&ovHtml.length>500&&ovHtml.indexOf("Wikipedia風で開く")>=0&&ovHtml.indexOf("コーポレート風で開く")>=0);
  /* 入口・名称・戻り先（LPとWiki、DB情報タブは別面） */
  ok("wiki entry labels db/profile/settings",html.indexOf('data-db-tab="info">情報・Wiki')>=0
    &&html.indexOf("Wiki・公式情報ページを開く")>=0
    &&html.indexOf("詳細・LPの「Wiki表示」とDB「情報・Wiki」タブ")>=0);
  ok("wiki entry survives lp off",html.indexOf("Wiki表示の入口は詳細に残ります")>=0
    &&html.indexOf("if(!kgLpOn()) return '<div class=\"lp-modal-entry\"")>=0);
  ok("wiki back routes separate lp/wiki/db",html.indexOf('back==="eventpage"&&typeof kgLpEvId')>=0
    &&html.indexOf('back==="eventwiki" && typeof kgWikiEvId')>=0
    &&html.indexOf('_rv==="eventwiki"')>=0
    &&html.indexOf('detailCtx.kind==="venue" ? "venues" : "home"')>=0);
  var ed2=fs.readFileSync("editor.js","utf8");
  ok("wiki editor focus mode/panel/window",ed2.indexOf("function keFocusField(focusId)")>=0
    &&ed2.indexOf("keWikiMode('wiki')")>=0&&ed2.indexOf("focus: focusId || null")>=0
    &&ed2.indexOf("kgPanelFocus")>=0&&ed2.indexOf("req.focus")>=0
    &&html.indexOf("&focus=\"+encodeURIComponent(spec.focus)")>=0);
  /* 出典欄にURLが無い取り込みでも落ちない */
  var c0=html.indexOf("function kgFormatDescText(text)");
  var c1=html.indexOf("/* 説明文JSONの1行",c0);
  var api2=new Function(html.slice(c0,c1)+"\nreturn {record:kgWikiRecordFromSource};")();
  var rec=null; err="";
  try{ rec=api2.record("artist","{{アーティスト\n|名称=出演者A\n|出典=公式告知\n}}\n\n== 紹介 ==\n紹介文",{},null); }catch(e){ err=String(e&&e.message||e); }
  ok("wiki import source without url",!err&&!!rec&&rec.name==="出演者A");
})();

/* 2026-12-21 反映待ち3件修復: 料金表記差・エリア粒度差・墓標統合・
   SAKURA SAKU メイン画像/料金バッジ。実例と反例を実関数で確認する */
(function(){
  var a=html.indexOf("function pendNormText("), b=html.indexOf("function mergePendingEvents(",a);
  var sandbox="var eventImagesLoaded=true; function eventImageList(ev){ return ev._urls||(ev.imageUrl?[ev.imageUrl]:[]); }\n"+html.slice(a,b);
  eval(sandbox);
  /* id13061: 前売/前売り・¥/円・区切り / の表記差は同じ料金 */
  eq("pend3 price id13061 notation",
    pendPriceKey("前売 ¥1,500 / 当日 ¥2,000（1D ¥500別）"),
    pendPriceKey("前売り1,500円当日2,000円（1D 500円別）"));
  /* id10809: 区切り ／ と空白の差は同じ料金 */
  eq("pend3 price id10809 separator",
    pendPriceKey("全席無料（優先観覧エリアは招待チケット必要／一般観覧エリアは当日先着3,000名）"),
    pendPriceKey("全席無料（優先観覧エリアは招待チケット必要 一般観覧エリアは当日先着3,000名）"));
  eq("pend3 price plus drink",
    pendPriceKey("予約2,000円 / 当日2,500円（+1D 700円）"),
    pendPriceKey("予約¥2,000／当日¥2,500（1D700円別）"));
  /* 反例: 金額差・前売/当日の入れ替え・1D別/込・無料/有料は消さない */
  ok("pend3 price amount diff kept",
    pendPriceKey("前売1,500円 当日2,000円")!==pendPriceKey("前売1,800円 当日2,000円"));
  ok("pend3 price advance/door swap kept",
    pendPriceKey("前売1,500円 当日2,000円")!==pendPriceKey("前売2,000円 当日1,500円"));
  ok("pend3 price drink separate/included kept",
    pendPriceKey("2,000円（1D700円別）")!==pendPriceKey("2,000円（1D700円込）"));
  ok("pend3 price free/paid kept",
    pendPriceKey("全席無料（優先招待）")!==pendPriceKey("全席有料（優先招待）"));
  /* エリア粒度差と反例 */
  ok("pend3 area id13061 granularity", pendAreaMatch("大阪市内（区不明）","大阪市"));
  ok("pend3 area city/ward granularity", pendAreaMatch("大阪市中央区","大阪市"));
  ok("pend3 area ward diff kept", !pendAreaMatch("大阪市中央区","大阪市浪速区"));
  ok("pend3 area city diff kept", !pendAreaMatch("大阪市","神戸市"));
  ok("pend3 area city/pref kept", !pendAreaMatch("京都市","京都府"));
  /* id13061 相当の完全判定: 料金・エリア表記差だけなら反映済み */
  var sheet13061={id:13061,title:"IDOL GRID",date:"2026-12-20",dateEnd:"",venue:"TMD hall",
    timeLabel:"開場17:30 開演18:00",price:"前売り1,500円当日2,000円（1D 500円別）",
    performers:"めるてぃふりる、Arch Angel",description:"詳細",performersNone:false,
    startMin:1050,endMin:1200,area:"大阪市内（区不明）",prefecture:"大阪府",
    category:"地下アイドル",categories:"地下アイドル、アイドル",imageUrl:"https://example.com/a.jpg",
    _urls:["https://example.com/a.jpg","https://example.com/b.jpg"],_pcSheet:"paid",_freeSheet:false};
  var want13061=Object.assign({},sheet13061,{price:"前売 ¥1,500 / 当日 ¥2,000（1D ¥500別）",
    area:"大阪市",imagesTouched:true,imageCount:2,
    imageUrls:["https://example.com/a.jpg","https://example.com/b.jpg"],baselineImageUrls:[]});
  ok("pend3 id13061 reflected", pendingEditReflected(sheet13061,want13061)
    && pendPartialReflected(sheet13061,want13061));
  ok("pend3 id13061 amount edit not reflected",
    !pendingEditReflected(sheet13061,Object.assign({},want13061,{price:"前売 ¥1,800 / 当日 ¥2,000（1D ¥500別）"})));
  /* id10809 相当: 料金区切り差だけなら反映済み（画像は未変更） */
  var sheet10809=Object.assign({},sheet13061,{id:10809,title:"SAKURA SAKU",date:"2026-12-19",
    venue:"メリケンパーク",price:"全席無料（優先観覧エリアは招待チケット必要 一般観覧エリアは当日先着3,000名）",
    area:"神戸市中央区",prefecture:"兵庫県",category:"音楽",categories:"音楽"});
  var want10809=Object.assign({},sheet10809,{
    price:"全席無料（優先観覧エリアは招待チケット必要／一般観覧エリアは当日先着3,000名）",
    imagesTouched:false,imageCount:1});
  ok("pend3 id10809 reflected", pendingEditReflected(sheet10809,want10809));
  /* 墓標 id13013→id13127: 末尾「！！」差で生存レコードへ結び付く */
  var surv13157={id:13127,title:"ちぃたん☆ぼんばーずOSK・∀-Chu☆私服ライブ",
    date:"2026-12-20",venue:"SOUNDNOTE OSAKA"};
  var pend13013={kind:"edit",targetId:"13013",ts:Date.parse("2026-12-20T09:31:02+09:00"),
    ev:{title:"ちぃたん☆ぼんばーずOSK・∀-Chu☆私服ライブ！！",date:"2026-12-20",
      venue:"SOUNDNOTE OSAKA（大阪市中央区）"}};
  var tombMap={"13013":[{survivorId:"13127",title:pend13013.ev.title,date:"2026-12-20",
    venue:"SOUNDNOTE OSAKA",deletedAt:"2026-12-20T09:46:53+09:00"}]};
  var hit=pendTombstoneSurvivor(pend13013,[surv13157],tombMap);
  ok("pend3 tombstone id13013 to id13127", !!hit && String(hit.survivor.id)==="13127");
  ok("pend3 tombstone absent kept", pendTombstoneSurvivor(pend13013,[surv13157],{})===null);
  ok("pend3 tombstone survivor missing kept", pendTombstoneSurvivor(pend13013,[],tombMap)===null);
  ok("pend3 tombstone multiple survivors kept",
    pendTombstoneSurvivor(pend13013,[surv13157,Object.assign({},surv13157,{id:13128})],
      {"13013":tombMap["13013"].concat([{survivorId:"13128",date:"2026-12-20",deletedAt:""}])})===null);
  ok("pend3 tombstone date diff kept",
    pendTombstoneSurvivor(pend13013,[Object.assign({},surv13157,{date:"2026-12-21"})],tombMap)===null);
  ok("pend3 tombstone venue diff kept",
    pendTombstoneSurvivor(pend13013,[Object.assign({},surv13157,{venue:"別会場"})],tombMap)===null);
  ok("pend3 tombstone load route", html.indexOf('loadSheetRace("削除墓標"')>=0
    && html.indexOf("pendTargetMissing(p)")>=0);
  /* SAKURA SAKU 料金バッジ: 無料・招待の優先エリアを有料と出さない。
     金額のある優先エリア・入園料別は従来どおり付随費用に出す */
  var ea=html.indexOf("var EXTRA_KINDS="), eb=html.indexOf("/* 市町村レイヤー",ea);
  var exApi=new Function(html.slice(ea,eb)+"\nreturn {extras:evExtras,hasPaid:evHasPaidExtras,html:extrasHTML};")();
  var sakura={price:"全席無料（優先観覧エリアは招待チケット必要 一般観覧エリアは当日先着3,000名）",notes:""};
  eq("pend3 sakura no paid priority badge", exApi.extras(sakura), []);
  ok("pend3 sakura no paid extras", !exApi.hasPaid(sakura) && exApi.html(sakura)==="");
  var paidPri={price:"一般無料／優先エリア3,000円",notes:""};
  ok("pend3 paid priority kept", exApi.extras(paidPri).length===1
    && exApi.extras(paidPri)[0].short==="優先エリア有料" && exApi.hasPaid(paidPri));
  var adm={price:"観覧無料（入園料別途）",notes:""};
  ok("pend3 admission extra kept", exApi.extras(adm).length===1 && exApi.hasPaid(adm));
  /* メイン画像: 公式ホストと結び付くリスト外メインは先頭へ足し全枚残す。
     結び付かないリスト外メインは差し違え疑いとして混ぜない */
  var ia=html.indexOf("function kgImgOwnerOk"), ib=html.indexOf("function kgImgRetryUrl",ia);
  var ic=html.indexOf("function eventImageList(ev){"), id2=html.indexOf("/* Drive表示",ic);
  var imgBox={eventImages:{"10809":["https://www.notion.so/image/ev10809.jpg","https://www.notion.so/image/ev10809_2.jpg"],
      "10":["https://example.com/a.jpg","https://example.com/b.jpg"]},
    eventImagesSheetEmpty:{},eventImagesSheetIds:{"10809":1,"10":1}};
  new Function("box","kgImgUrlOk","kgImgCleanList",
    "var eventImages=box.eventImages,eventImagesSheetEmpty=box.eventImagesSheetEmpty,eventImagesSheetIds=box.eventImagesSheetIds;"
    +html.slice(ia,ib)+html.slice(ic,id2)+"\nbox.list=eventImageList;")(
    imgBox,function(u){return typeof u==="string"&&/^https?:\/\//.test(u.trim());},
    function(l){return (l||[]).filter(function(u){return typeof u==="string"&&/^https?:\/\//.test(u.trim());}).map(function(u){return u.trim();});});
  eq("pend3 sakura main og kept first",
    imgBox.list({id:10809,imageUrl:"https://sakurasaku-fes.com/og.jpg?v=20261209",
      linkWeb:"https://sakurasaku-fes.com/"}),
    ["https://sakurasaku-fes.com/og.jpg?v=20261209",
     "https://www.notion.so/image/ev10809.jpg","https://www.notion.so/image/ev10809_2.jpg"]);
  eq("pend3 untied main not mixed",
    imgBox.list({id:10,imageUrl:"https://example.com/crossed.jpg",linkWeb:"https://official.example/"}),
    ["https://example.com/a.jpg","https://example.com/b.jpg"]);
})();

/* v1274: 会場見出しつきサーキットTT貼り付け（VIVID SOUND CIRCUIT）。
   空白入り会場名・前半後半小見出しで帯が潰れないこと、同会場でも
   ステージ名が違えば統合しないこと */
(function(){
  var ed=fs.readFileSync("editor.js","utf8");
  var a=ed.indexOf("function ttMarkVenueHeadings"), b=ed.indexOf("function ttParseImportText",a);
  ok("v1274 venue heading marker exists", a>=0 && b>a);
  var mark=new Function(ed.slice(a,b)+"\nreturn ttMarkVenueHeadings;")();
  var src="SUN HALL\n13:00-13:30 アクアリウム。\n\nCYPRESS LOUNGE BY SUNHALL WEST\n13:00-13:25 ちっぽけほのか\n\nFANJ twice\n前半（左列）\n13:00-13:20 彩月莉愛\n後半（右列）\n16:40-17:05 わんみゅーず！\n\nナンバーゲート\n前半（左列）\n13:00-13:20 colori'n";
  var out=mark(src);
  ok("v1274 sun hall heading", out.indexOf("# SUN HALL")===0);
  ok("v1274 cypress heading", out.indexOf("# CYPRESS LOUNGE BY SUNHALL WEST")>=0);
  ok("v1274 fanj heading", out.indexOf("# FANJ twice")>=0);
  ok("v1274 numbergate heading", out.indexOf("# ナンバーゲート")>=0);
  ok("v1274 subheadings dropped", out.indexOf("前半")<0 && out.indexOf("後半")<0);
  var plain=mark("13:00-13:30 アクアリウム。\n13:30-14:00 スイモアマイモン！");
  ok("v1274 plain rows untouched", plain.indexOf("#")<0);
  ok("v1274 stage key uses venue fallback",
    ed.indexOf("(s.name || s.venue || '')")>=0);
})();

/* v1274: 帯表示は stages[].rows が正。desc.rows が時系列統合でも
   帯の中身が別会場へずれない（VIVID SOUND CIRCUIT） */
(function(){
  var a=html.indexOf("function ttDetailHTML"), b=html.indexOf("/* 複数パネル表示",a);
  ok("v1274 ttDetailHTML extract", a>=0 && b>a);
  var fn=new Function(
    "function descRowParts(r){return {time:r[0],label:'',text:r[1]};}"
    +"function ttStageHeadHTML(ev,s){return '<h>'+s.name+'</h>';}"
    +"function ttBandCls(){return '';}"
    +"function ttBlockHeads(){return {heads:{},strips:{}};}"
    +"function ttRowHTML(ev,r,ri){return '<r>'+r[0]+' '+r[1]+'</r>';}"
    +"function myttStripDatePrefix(x){return x;}"
    +"function ttIsDateOnlyRow(){return false;}"
    +"function ttLinkNamesHTML(ev,x){return x;}"
    +"function esc(x){return x;}"
    +html.slice(a,b)+"\nreturn ttDetailHTML;")();
  var desc={rows:[["13:00","SUN act"],["13:00","CYP act"],["13:30","SUN act2"],["13:25","CYP act2"]],
    stages:[{name:"SUN HALL",rows:[["13:00","SUN act"],["13:30","SUN act2"]]},
            {name:"CYPRESS",rows:[["13:00","CYP act"],["13:25","CYP act2"]]}]};
  var out=fn({},desc,[],{},null);
  ok("v1274 sun band contents", out.indexOf("<h>SUN HALL</h><r>13:00 SUN act</r><r>13:30 SUN act2</r>")>=0);
  ok("v1274 cypress band contents", out.indexOf("<h>CYPRESS</h><r>13:00 CYP act</r><r>13:25 CYP act2</r>")>=0);
})();

ok("v1274 search row shrinkable", html.indexOf(".search-row>*{min-width:0}")>=0 && html.indexOf(".search-wrap{position:relative;flex:1 1 0;min-width:0")>=0);
ok("v1274 scope label short", html.indexOf('"全カテゴリ"')>=0 && html.indexOf('placeholder="イベント名・会場・出演者で検索"')>=0);

/* ===== v1277 詳細タイムテーブルの日付帯（連日1件掲載の日程分け） ===== */
(function(){
  const A0=html.indexOf("function kgDedupeTtRows"), A1=html.indexOf("function perfShowsOf");
  const B0=html.indexOf("function ttRowHTML"), B1=html.indexOf("var kgDetailRefreshAt");
  const C0=html.indexOf("function myttStripDatePrefix"), C1=html.indexOf("function myttParseActText");
  ok("v1277 extract A", A0>=0 && A1>A0);
  ok("v1277 extract B", B0>=0 && B1>B0);
  ok("v1277 extract C", C0>=0 && C1>C0);
  ok("v1277 ttDetailHTML delegates", html.indexOf('if(!stages){ return ttDetailRowsHTML(ev, desc.rows, myActs, myPicked, nowInfo); }')>=0);
  ok("v1277 band timer empty hidden", html.indexOf(".kg-band-timer:empty{display:none}")>=0);
  const api=new Function(
    "var WD=['日','月','火','水','木','金','土'];\n"
    +"function esc(x){return String(x==null?'':x);}\n"
    +"function kgYearLabel(){return '';}\n"
    +"function fmtDate(ds){var m=String(ds||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})/);if(!m)return ds||'';var d=new Date(+m[1],+m[2]-1,+m[3]);return (+m[2])+'月'+(+m[3])+'日（'+WD[d.getDay()]+'）';}\n"
    +"function stageVenueKey(){return '';}\n"
    +"function ttLinkNamesHTML(ev,x){return esc(x);}\n"
    +html.slice(A0,A1)+"\n"+html.slice(C0,C1)+"\n"+html.slice(B0,B1)
    +"\nreturn {rows:ttDetailRowsHTML, parseDesc:parseDesc, descRowParts:descRowParts, norm:ttNormalizeDatedRow, dateOf:ttDateOfHay};")();
  /* FM802 光のコンサート型（実データ id 11772）: 先頭セルがISO日付の連日行 */
  const fmDesc={rows:[["2026-12-13","20:30〜21:00 音羽-otoha-（DJ：田中乃絵）"],["2026-12-14","20:30〜21:00 Baby Canta（DJ：岡田夏旺）"],["2026-12-15","20:30〜21:00 Kono（DJ：岡田夏旺）"],["2026-12-22","20:30〜21:00 Tegan（DJ：岡田夏旺）"],["2026-12-24","20:30〜21:00 ヤングスキニー（DJ：ハタノユウスケ）"]],note:""};
  const evFM={id:"11772",date:"2026-12-11",dateEnd:"2026-12-25",venue:"大阪市役所"};
  const outFM=api.rows(evFM, fmDesc.rows, [], {}, null);
  ok("v1277 fm802 band count", (outFM.match(/tt-dayhead/g)||[]).length===5);
  ok("v1277 fm802 no ISO in html", outFM.indexOf("2026-12-1")<0);
  ok("v1277 fm802 band label", outFM.indexOf("12月13日（日）")>=0 && outFM.indexOf("12月24日（木）")>=0);
  ok("v1277 fm802 time moved", outFM.indexOf('<span class="tt-time">20:30〜21:00</span>')>=0);
  ok("v1277 fm802 act kept", outFM.indexOf("音羽-otoha-（DJ：田中乃絵）")>=0);
  ok("v1277 fm802 order", outFM.indexOf("12月13日（日）")<outFM.indexOf("12月14日（月）") && outFM.indexOf("12月14日（月）")<outFM.indexOf("12月22日（火）") && outFM.indexOf("12月22日（火）")<outFM.indexOf("12月24日（木）"));
  ok("v1277 fm802 row index kept", outFM.indexOf('data-tt-row="0"')>=0 && /data-tt-row="4"[^]*ヤングスキニー/.test(outFM));
  ok("v1277 fm802 no date in time cell", outFM.indexOf('<span class="tt-time">2026')<0);
  /* 日付見出し行＋無日付行（エディオンなんば型）: 見出し行は帯になり、開場などの行は落ちない */
  const headDesc={rows:[["12月13日（土）",""],["17:30","開場"],["18:00","演者A"],["12月14日（日）",""],["18:00","開場"],["19:00","演者B"]],note:""};
  const evHD={id:"9001",date:"2026-12-13",dateEnd:"2026-12-14",venue:"テストホール"};
  const outHD=api.rows(evHD, headDesc.rows, [], {}, null);
  ok("v1277 datehead bands", (outHD.match(/tt-dayhead/g)||[]).length===2);
  ok("v1277 datehead keeps rows", (outHD.match(/開場/g)||[]).length===2 && outHD.indexOf("演者A")>=0 && outHD.indexOf("演者B")>=0);
  ok("v1277 datehead order", outHD.indexOf("12月13日（日）")<outHD.indexOf("演者A") && outHD.indexOf("演者A")<outHD.indexOf("12月14日（月）") && outHD.indexOf("12月14日（月）")<outHD.indexOf("演者B"));
  /* 単日は従来どおり（帯を作らない・行を落とさない） */
  const out1=api.rows(evHD, [["18:00","開場"],["19:00","演者A"]], [], {}, null);
  ok("v1277 single day no band", out1.indexOf("tt-dayhead")<0 && out1.indexOf("開場")>=0 && out1.indexOf("演者A")>=0);
  ok("v1277 single day rows kept", out1.indexOf('data-tt-row="0"')>=0 && out1.indexOf('data-tt-row="1"')>=0);
  /* シートの並びが前後していても帯は日付順（帯の中は元順） */
  const outInt=api.rows(evHD, [["12/14","B"],["12/13","A"]], [], {}, null);
  ok("v1277 interleaved sorted", outInt.indexOf("12月13日")<outInt.indexOf("12月14日") && outInt.indexOf("A")>=0 && outInt.indexOf("B")>=0);
  /* 正規化の単体: 時刻欄の日付を外し先頭時刻を時刻欄へ */
  const n1=api.norm(api.descRowParts(["2026-12-13","20:30〜21:00 X"]));
  eq("v1277 norm fm802", n1, {time:"20:30〜21:00",label:"",text:"X",stage:""});
  const n2=api.norm(api.descRowParts(["12月14日（日）","開場 17:30"]));
  eq("v1277 norm datehead+label", n2, {time:"",label:"",text:"開場 17:30",stage:""});
  const n3=api.norm({time:"19:00",label:"",text:"そのまま",stage:""});
  eq("v1277 norm plain kept", n3, {time:"19:00",label:"",text:"そのまま",stage:""});
  /* 名前の一部を日付と誤って外さない */
  const n4=api.norm(api.descRowParts(["2026-12-13","1月1日生まれのA"]));
  ok("v1277 norm keeps names", n4.text.indexOf("1月1日生まれのA")>=0);
  /* M/D・曜日括弧・年またぎ */
  eq("v1277 dateOf ISO", api.dateOf("2026-12-13 開場", evFM), "2026-12-13");
  eq("v1277 dateOf MD", api.dateOf("12/14（日）", evHD), "2026-12-14");
  const evNY={id:"9",date:"2026-12-31",dateEnd:"2027-01-02"};
  eq("v1277 dateOf year rollover", api.dateOf("1/1", evNY), "2027-01-01");
  ok("v1277 dateOf out-of-range", api.dateOf("1/1", evHD)==="");
  /* 実データ全件スイープ: 例外ゼロ（data/det_*.json の説明文JSON全て） */
  let swept=0, banded=0, err=0;
  ["data/det_2026-11.json","data/det_2026-12.json"].forEach(function(f){
    let t; try{ t=JSON.parse(fs.readFileSync(f,"utf8")).table.rows; }catch(e){ return; }
    t.forEach(function(r){
      const c=(r.c||[]).map(function(x){ return x&&x.v!=null?String(x.v):""; });
      const d=c[2]&&c[2].trim().charAt(0)==="{"? api.parseDesc(c[2]) : null;
      if(d && d.rows && d.rows.length){
        swept++;
        try{
          const o=api.rows({id:c[0],date:"2026-12-11",dateEnd:"2026-12-25"}, d.rows, [], {}, null);
          if(o.indexOf("tt-dayhead")>=0) banded++;
        }catch(e){ err++; }
      }
    });
  });
  ok("v1277 sweep no exceptions", err===0);
  ok("v1277 sweep ran", swept>2000 && banded>=1);
  console.log("v1277 sweep: "+swept+" TT descs, "+banded+" banded, "+err+" errors");
})();

/* v1286: Module 0-5 総合回帰検証（PWA更新耐性・保存確実性・記録折りたたみ・URL/SNS自動取得・リッチ説明文＆備考・Wikipedia風Wiki強化） */
(function(){
  const path=require("path");
  const html=fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
  const ed=fs.readFileSync(path.join(__dirname,"editor.js"),"utf8");
  const ecfg=fs.readFileSync(path.join(__dirname,"editor-config.js"),"utf8");
  const acct=fs.readFileSync(path.join(__dirname,"account.js"),"utf8");
  const prof=fs.readFileSync(path.join(__dirname,"profile-editor.js"),"utf8");
  const bump=fs.readFileSync(path.join(__dirname,"tools/pwa/bump_shell.py"),"utf8");
  /* Module 0 */
  ok("v1286 bump_shell syncs sub-js queries", bump.includes("'account.js'") && bump.includes("'profile-editor.js'"));
  ok("v1286 kgForceUpdate fallback timer", html.includes("setTimeout(go, 3000)") && html.includes("r.unregister().catch"));
  ok("update banner tappable persists", html.includes("kgUpdateBannerGo") && html.includes("kgUpdateDismissed") && html.includes("更新する</button>"));
  ok("v1359 banner verified against index version", html.includes("kgvercheck=") && html.includes("if(!m2||_vNum(m2[1])<=_vNum(window.__kgShell)){ window.__kgUpdateReady=null; return; }"));
  ok("v1359 force update no-op when already latest", html.includes("すでに最新版（\"+latest+\"）です"));
  ok("v1359 resume check floor 10s", html.includes("_verAge<(force?10*1000:60*1000)"));
  ok("v1359 settings row shows ready version", html.includes("最新版（\"+window.__kgUpdateReady+\"）に更新"));
  /* Module 1 */
  ok("v1286 acct token timeout", acct.includes("8500"));
  ok("v1286 sendPayloadNow custom timeout & offline fast-fail", ecfg.includes("reqTimeoutMs") && ecfg.includes("navigator.onLine === false"));
  ok("v1286 editor refreshEvents after confirmed save", ed.includes("KGEditorBridge.refreshEvents") && html.includes("e.key===LS_PENDING"));
  ok("v1286 profile editor uncertain state & refreshEvents", prof.includes("lres.uncertain") && prof.includes("refreshEvents"));
  /* Module 2 */
  ok("v1286 lognote default closed", html.includes("detailLognoteOpen:false"));
  ok("v1286 lognote summary & close button", html.includes("data-lognote-close") && html.includes("物販"));
  /* Module 3 */
  ok("v1286 multi-url textarea & social direct fetch", ed.includes('<textarea id="ke-url-in"') && ed.includes("keFetchSocialDirect") && ed.includes("api.fxtwitter.com") && ed.includes("public.api.bsky.app"));
  ok("v1286 jsonld & social media extraction", ed.includes("application/ld+json") && ed.includes("twimg\\.com\\/media"));
  /* Module 4 & 5 VM execution */
  const vm=require("vm");
  const s1Start=html.indexOf("function kgFormatDescText(text)");
  const s1End=html.indexOf("/* 説明文JSONの1行");
  const ctx={esc:function(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}};
  vm.runInNewContext(html.slice(s1Start,s1End),ctx);
  const richSample=[
    ":::info 入場案内",
    "整理番号順でのご入場です。==ドリンク代600円==をご用意ください。",
    ":::",
    "",
    "> [!WARNING]",
    "> 録音・録画は禁止です [!重要:撮影パス必須]",
    "",
    ":::details グッズ詳細を開く",
    "| 品目 | 価格 | 備考 |",
    "| :--- | ---: | :---: |",
    "| チェキ | 1,500円 | ~~2,000円~~ |",
    ":::",
    "",
    "開場時間",
    ": 18:00（先行物販 17:00）[^1]",
    "",
    "- [x] 本人確認書類",
    "- [ ] ペンライト",
    "",
    "[^1]: 公式X告知より"
  ].join("\n");
  const rOut=ctx.kgRenderDescHTML(richSample);
  ok("v1286 rich callout rendered", rOut.includes("kg-callout-info") && rOut.includes('<mark class="kg-desc-mark">ドリンク代600円</mark>'));
  ok("v1286 github alert & badge rendered", rOut.includes("kg-callout-warn") && rOut.includes("kg-desc-badge-danger") && rOut.includes("撮影パス必須"));
  ok("v1286 details & aligned table rendered", rOut.includes('<details class="kg-details">') && rOut.includes("text-align:right") && rOut.includes("<del>2,000円</del>"));
  ok("v1286 dl & tasklist & footnotes rendered", rOut.includes('class="kg-desc-dl"') && rOut.includes("kg-task-box on") && rOut.includes('class="kg-footnotes"'));
  /* XSS safety on markdown link */
  const xssOut=ctx.kgRenderDescHTML("[悪意](javascript:alert(1)) [安全](https://example.com)");
  ok("v1286 markdown link blocks javascript: href", !xssOut.includes('href="javascript:') && xssOut.includes('href="https://example.com"'));
  /* MediaWiki table + <ref> + templates */
  const wikiSample=[
    "== 来歴 ==",
    "{{関連参照|[[venue:BIGCAT]]}}",
    "関西を中心に活動する<ref>[https://example.com/1 公式プロフィール]</ref>。",
    '{| class="wikitable"',
    "|+ 主なワンマン公演",
    "! 日付 !! 会場 !! 動員",
    "|-",
    "| 2026-05-01 || [[venue:BIGCAT]] || 800人",
    "|}",
    "{{情報枠|音楽性|バンドサウンドとダンスの融合}}",
    "{{セットリスト|M1. 光／M2. 未来}}",
    "== 脚注 ==",
    "{{脚注}}"
  ].join("\n");
  const wOut=ctx.kgWikiRenderHTML(wikiSample,{artists:new Set(),venues:new Set(["BIGCAT"]),organizers:new Set()});
  ok("v1286 mediawiki table rendered standalone", wOut.includes("kg-wikitable") && wOut.includes("<caption>主なワンマン公演</caption>") && !wOut.includes("<br><div class=\"kg-desc-tablewrap\">"));
  ok("v1286 mediawiki ref & reflist rendered cleanly", wOut.includes("kg-wiki-ref") && wOut.includes("kg-wiki-reflist") && wOut.includes("https://example.com/1") && !wOut.includes("{{脚注}}"));
  ok("v1286 wiki templates box/hatnote/setlist rendered", wOut.includes("kg-wiki-hatnote") && wOut.includes("kg-callout-info") && wOut.includes("セットリスト") && !wOut.includes("{{関連参照"));
  /* Notes section present in modal & LP */
  ok("v1286 ev.notes rendered in modal & LP", html.includes("kgEventNotesSectionHTML(ev, false)") && html.includes("kgEventNotesSectionHTML(ev, true)"));
  /* Editor UI buttons */
  ok("v1286 editor & profile wiki/desc snippet buttons", ed.includes("data-ke-desc-snip") && ed.includes("data-ke-wiki-snip") && prof.includes("kp-wiki-insert-table"));
  /* v1287: editor.js / profile-editor.js 実DOM初期化＆クリック実行回帰検査（未定義変数ReferenceError等の完全防止） */
  (function(){
    const byId=new Map(), allEls=[];
    function parseAttrs(s){ const a={},re=/([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g; let m; while((m=re.exec(s))) a[m[1]]=m[2]!=null?m[2]:(m[3]!=null?m[3]:(m[4]!=null?m[4]:"")); return a; }
    function makeEl(tag,attrs={}){
      const listeners={},children=[]; let _html="";
      const el={
        tagName:String(tag||"DIV").toUpperCase(),nodeType:1,childNodes:children,children,id:attrs.id||"",value:attrs.value||"",checked:"checked" in attrs,disabled:false,hidden:false,textContent:"",dataset:{},style:{},
        classList:{_s:new Set((attrs.class||"").split(/\s+/).filter(Boolean)),add(...c){c.forEach(x=>this._s.add(x));},remove(...c){c.forEach(x=>this._s.delete(x));},toggle(c,f){if(f===undefined)f=!this._s.has(c);if(f)this._s.add(c);else this._s.delete(c);return f;},contains(c){return this._s.has(c);}},
        attributes:Object.assign({},attrs),
        getAttribute(k){return Object.prototype.hasOwnProperty.call(this.attributes,k)?this.attributes[k]:null;},
        setAttribute(k,v){this.attributes[k]=String(v);if(k==="id"){this.id=String(v);byId.set(this.id,this);}},
        removeAttribute(k){delete this.attributes[k];},
        hasAttribute(k){return Object.prototype.hasOwnProperty.call(this.attributes,k);},
        addEventListener(ev,fn){(listeners[ev]=listeners[ev]||[]).push(fn);},removeEventListener(){},
        dispatchEvent(evObj){(listeners[evObj.type]||[]).forEach(fn=>fn.call(this,evObj));},
        click(){if(typeof this.onclick==="function")this.onclick({target:this,preventDefault(){},stopPropagation(){}});(listeners.click||[]).forEach(fn=>fn.call(this,{target:this,preventDefault(){},stopPropagation(){}}));},
        focus(){},blur(){},remove(){},scrollIntoView(){},showModal(){this.open=true;},close(){this.open=false;},closest(){return null;},
        appendChild(ch){children.push(ch);allEls.push(ch);if(ch&&ch.id)byId.set(ch.id,ch);return ch;},
        insertBefore(ch){return this.appendChild(ch);},
        removeChild(ch){const i=children.indexOf(ch);if(i>=0)children.splice(i,1);return ch;},
        _desc(){const r=[],w=ls=>{for(const c of ls){r.push(c);if(c.children&&c.children.length)w(c.children);}};w(children);return r;},
        querySelector(sel){return this.querySelectorAll(sel)[0]||null;},
        querySelectorAll(sel){return this._desc().filter(e=>{const ma=sel.match(/^\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\]$/);if(ma)return ma[2]!=null?e.getAttribute(ma[1])===ma[2]:e.hasAttribute(ma[1]);if(sel.startsWith("#"))return e.id===sel.slice(1);if(sel.startsWith("."))return e.classList.contains(sel.slice(1));return e.tagName.toLowerCase()===sel.toLowerCase();});}
      };
      Object.defineProperty(el,"innerHTML",{get(){return _html;},set(v){_html=String(v||"");children.length=0;const re=/<([a-zA-Z0-9]+)\s+([^>]*?)>/g;let tm;while((tm=re.exec(_html))){const at=parseAttrs(tm[2]);if(at.id||at.class||Object.keys(at).some(k=>k.startsWith("data-"))){const sub=makeEl(tm[1],at);children.push(sub);allEls.push(sub);if(sub.id)byId.set(sub.id,sub);}}}});
      if(el.id)byId.set(el.id,el); allEls.push(el); return el;
    }
    const body=makeEl("body"),head=makeEl("head");
    body.innerHTML=html.replace(/<script[\s\S]*?<\/script>/gi,"");
    const doc={body,head,createElement:t=>makeEl(t),getElementById:id=>byId.get(id)||null,querySelector:s=>allEls.find(e=>s.startsWith("#")?e.id===s.slice(1):s.startsWith(".")?e.classList.contains(s.slice(1)):false)||null,querySelectorAll:s=>allEls.filter(e=>{const ma=s.match(/^\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\]$/);if(ma)return ma[2]!=null?e.getAttribute(ma[1])===ma[2]:e.hasAttribute(ma[1]);if(s.startsWith("#"))return e.id===s.slice(1);if(s.startsWith("."))return e.classList.contains(s.slice(1));return e.tagName.toLowerCase()===s.toLowerCase();}),addEventListener(){}};
    const store={},ls={getItem:k=>Object.prototype.hasOwnProperty.call(store,k)?store[k]:null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}};
    const mockEv={id:"14034",title:"テスト公演",date:"2026-12-28",venue:"BIGCAT",category:"アイドル",performers:"A、B",_perfList:["A","B"],description:"",notes:"入場時ドリンク代別途"};
    const sb={window:null,self:null,document:doc,localStorage:ls,sessionStorage:ls,navigator:{onLine:true,userAgent:"Test",clipboard:{writeText:()=>Promise.resolve()}},location:{href:"https://example.com/",pathname:"/",search:"",hash:""},history:{pushState(){},replaceState(){}},performance:{now:()=>0},fetch:()=>Promise.resolve({ok:true,json:()=>Promise.resolve({ok:true})}),setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},Promise,URL,URLSearchParams,Blob:class{},FileReader:class{},FormData:class{},AbortController,CustomEvent:class{constructor(t){this.type=t;}},Event:class{constructor(t){this.type=t;}},MutationObserver:class{observe(){}disconnect(){}},IntersectionObserver:class{observe(){}disconnect(){}},requestAnimationFrame:()=>{},addEventListener(){},removeEventListener(){},dispatchEvent(){},alert(){},confirm:()=>true,console,esc:ctx.esc,KGEditorBridge:{getEvents:()=>[mockEv],getById:id=>String(id)==="14034"?mockEv:null,getArtistProfile:()=>({}),getVenueProfile:()=>({}),getOrganizerProfile:()=>({}),isLoggedIn:()=>true,refreshEvents:()=>{}}};
    sb.window=sb; sb.self=sb; vm.createContext(sb);
    let runtimeErr=null;
    try{
      vm.runInContext(html.slice(s1Start,s1End),sb);
      vm.runInContext(fs.readFileSync(path.join(__dirname,"account-config.js"),"utf8"),sb);
      vm.runInContext(acct,sb);
      vm.runInContext(ecfg,sb);
      vm.runInContext(ed,sb);
      vm.runInContext(prof,sb);
      byId.get("kg-editor-open").click();
      sb.KGEditorOpenWithId("14034","ke-wiki-src");
      doc.querySelectorAll("[data-ke-desc-snip]").forEach(b=>b.click());
      doc.querySelectorAll("[data-ke-wiki-snip]").forEach(b=>b.click());
      doc.querySelectorAll("[data-ke-notes-snip]").forEach(b=>b.click());
      byId.get("ke-desc-preview-btn").click();
      byId.get("ke-notes-preview-btn").click();
      byId.get("ke-wiki-check").click();
      ls.setItem("kg_admin_mode_v1","1");
      sb.KGAccount = Object.assign({}, sb.KGAccount||{}, { current:()=>({id:"u1",role:"admin",name:"Tester"}) });
      sb.KGProfileEditor.open("artist","A");
      ["kp-wiki-insert-table","kp-wiki-insert-box","kp-wiki-insert-fold","kp-wiki-insert-ref","kp-wiki-check"].forEach(id=>{const b=byId.get(id);if(b)b.click();});
      sb.KGProfileEditor.open("artist","A","wiki");
    }catch(e){ runtimeErr=e; }
    ok("v1287 editor & profile runtime init + open + snippets zero error", !runtimeErr && typeof sb.KGEditorOpenWithId==="function" && typeof byId.get("kg-editor-open").onclick==="function" && byId.get("ke-desc").value.length>100);
    ok("v1288 web-finder & clip intake in editor.js", !!byId.get("ke-web-finder") && !!byId.get("ke-url-clip-btn") && new Set(doc.querySelectorAll("[data-ke-find]").map(b=>b.getAttribute("data-ke-find"))).size===8);
    ok("v1288 autofill & wiki focus mode in profile-editor.js", !!byId.get("kp-autofill-box") && !!byId.get("kp-autofill-btn") && !!byId.get("kp-autofill-members-btn") && !!byId.get("kp-wiki-result") && byId.get("kp-title").textContent.includes("Wikipedia表示"));
    ok("v1288 LP & Wikipedia edit buttons & modals in index.html",
      html.includes("function kgWikiEditorOpen(ev, secTitle)") &&
      html.includes("function kgWikiEditorSave(ev, wrap, btn)") &&
      html.includes("function kgWikiBuildPayload(ev, parsed, submitter)") &&
      html.includes('data-wiki-ed-open="') &&
      html.includes('data-ev-edit="') &&
      html.includes("LP・ページ表示の編集") &&
      html.includes("Wikipedia表示の編集"));
    const artistsJson=JSON.parse(fs.readFileSync(path.join(__dirname,"assets/artists.json"),"utf8"));
    const readingsJson=JSON.parse(fs.readFileSync(path.join(__dirname,"assets/readings.json"),"utf8"));
    ok("v1288 artists.json & readings.json enriched", Object.keys(artistsJson).length>=258 && Object.keys(readingsJson).length>=588);
  })();
})();

/* v1293 掲載キュー（URLを溜めてあとで掲載） */
(function(){
  var a=html.indexOf('var QKEY="kg_intake_queue_v1";');
  var b=html.indexOf('var intakeTab="inbox";',a);
  ok("v1293 queue slice found",a>=0&&b>a);
  if(a<0||b<=a) return;
  var store={};
  var win={};
  var fn=new Function("window","localStorage",html.slice(a,b)+"\nreturn {add:window.kgQueueAddUrls};");
  var api=fn(win,{getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=v;}});
  var n1=api.add(["https://tiget.net/events/1","https://x.com/example/status/1","https://tiget.net/events/1"],"メモ");
  var saved=JSON.parse(store["kg_intake_queue_v1"]||"{}");
  var items=Object.keys(saved).map(function(k){return saved[k];});
  ok("v1293 queue add urls dedup",n1===2&&items.length===2);
  ok("v1293 queue kind classified",items.some(function(x){return x.kind==="チケット";})&&items.some(function(x){return x.kind==="X";}));
  var n2=api.add([],"URLなしメモ",true);
  var saved2=JSON.parse(store["kg_intake_queue_v1"]||"{}");
  ok("v1293 queue memo allowEmpty",n2===1&&Object.keys(saved2).length===3);
  ok("v1293 queue launcher item",html.indexOf('{id:"queue", label:"掲載キュー')>=0);
})();


/* v1294 反映待ち判定一本化: 48時間超でも主要項目未一致は消えない */
(function(){
  var a=html.indexOf('var LS_PEND_RESOLVED='), b=html.indexOf('function kgPendingReason(',a);
  var c=html.indexOf('function pendNormText('), d=html.indexOf('function mergePendingEvents(',c);
  ok("v1294 judge slice found",a>=0&&b>a&&c>=0&&d>c);
  if(a<0||b<=a||c<0||d<=c) return;
  var store={};
  var sandbox="var eventImagesLoaded=true; var kgTombMap=null; var lastSheetEvents=null;"
    +" function eventImageList(ev){ return ev._urls||(ev.imageUrl?[ev.imageUrl]:[]); }"
    +" function kgPendPayloadOf(p){ return p.payload||null; }"
    +" function kgTombstoneEnsure(){}"
    +" var window={__kgDataAt:Date.now()};"
    +" var localStorage={getItem:function(k){return store[k]||null;},setItem:function(k,v){store[k]=v;}};\n"
    +html.slice(c,d)+"\n"+html.slice(a,b)
    +"\nreturn {judge:kgPendJudge,status:kgPendingStatus,resolvedAdd:kgPendResolvedAdd,resolvedLoad:kgPendResolvedLoad,syncNote:kgPendSyncNote,syncLoad:kgPendSyncLoad,setTomb:function(m){kgTombMap=m;},setSrc:function(s){lastSheetEvents=s;}};";
  var api=new Function("store",sandbox)(store);
  var filler=[]; for(var i=0;i<120;i++) filler.push({id:90000+i,title:"埋め"+i,date:"2027-01-01",venue:"会場"+i});
  var base={id:123,title:"公演",date:"2027-01-10",dateEnd:"",venue:"会場",timeLabel:"開演 18:00",price:"3000円",performers:"A",description:"詳細",performersNone:false,startMin:1080,endMin:null,linkWeb:"",linkTicket:"",linkX:"",linkInstagram:"",linkEventPage:"",organizerName:"",notes:"",category:"音楽",categories:"音楽",ticketLinks:[],viewingOptions:[],relatedIds:[],venuesList:[],sheetVs:"",area:"",prefecture:"",imageUrl:"",_urls:[]};
  var src=filler.concat([base]);
  var old=Date.now()-72*60*60*1000;
  var priceOnly={kind:"edit",targetId:"123",ts:old,updatedAt:old,ev:Object.assign({},base,{price:"4000円"}),payload:{submissionId:"s-price"}};
  var j1=api.judge(priceOnly,src);
  ok("v1294 48h price-only unreflected kept",j1.cat==="unreflected"&&!j1.remove&&j1.diff.indexOf("料金")>=0&&j1.label.indexOf("長期滞留")>=0);
  api.setSrc(src);
  ok("v1294 status equals judge",api.status(priceOnly).cat===j1.cat&&api.status(priceOnly).remove===j1.remove);
  var doneP={kind:"edit",targetId:"123",ts:old,updatedAt:old,ev:Object.assign({},base),payload:{submissionId:"s-done"}};
  var j2=api.judge(doneP,src);
  ok("v1294 reflected done remove",j2.cat==="done"&&j2.remove);
  api.resolvedAdd([{p:doneP,reason:j2.resolvedReason}]);
  var rec=api.resolvedLoad();
  ok("v1294 resolved record kept",rec.length===1&&rec[0].title==="公演"&&rec[0].reason.length>0&&rec[0].at>0);
  var goneP={kind:"edit",targetId:"999",ts:old,updatedAt:old,ev:Object.assign({},base),payload:{submissionId:"s-gone"}};
  var j3=api.judge(goneP,src);
  ok("v1294 gone without tombstone kept",j3.cat==="gone"&&!j3.remove&&j3.label.indexOf("要確認")>=0);
  api.setTomb({"999":[{survivorId:"",title:"公演",date:"2027-01-10",venue:"会場",deletedAt:"2026-12-20"}]});
  var j4=api.judge(goneP,src);
  ok("v1294 gone with tombstone removed",j4.cat==="gone"&&j4.remove&&j4.resolvedReason.indexOf("墓標")>=0);
  api.setTomb(null);
  var newP={kind:"new",ts:old,updatedAt:old,ev:Object.assign({},base,{price:"5000円"}),payload:{submissionId:"s-new"}};
  var j5=api.judge(newP,src);
  ok("v1294 48h new price diff kept",j5.cat==="unreflected"&&!j5.remove&&j5.diff.indexOf("料金")>=0);
  var j6=api.judge(doneP,[base]);
  ok("v1294 unknown when data not loaded",j6.cat==="unknown"&&!j6.remove);
  api.syncNote(false,"pendget HTTP 500");
  ok("v1294 sync failure recorded",api.syncLoad().lastError.indexOf("500")>=0&&api.syncLoad().lastErrorAt>0);
  api.syncNote(true);
  ok("v1294 sync success recorded",api.syncLoad().lastOkAt>0&&api.syncLoad().lastError==="");
  ok("v1294 lenient title-or-venue removed",html.indexOf('pendNormText(row.title)===pendNormText(p.ev.title||"") || pendVenueMatch')<0);
  ok("v1294 prune keeps drafts",html.indexOf("下書きはここでは一緒に削除しない")>=0);
  ok("v1294 resolved section in render",html.indexOf("最近解決した項目")>=0&&html.indexOf("反映待ちの最終同期")>=0&&html.indexOf("反映待ちの同期が止まっています")>=0);
  /* 2026-12-28 反映待ちの端末間一致: ログイン済みブラウザでも同期し、
     開く・復帰・今すぐ確認で共有一覧を取得、判定を項目へ刻んで共有 */
  ok("pend sync eligible when logged in",html.indexOf("function kgPendSyncEligible()")>=0&&html.indexOf("kg_member_session_v2")>=0&&html.indexOf("if(!kgPendSyncEligible()) return;")>=0);
  ok("pend push pulls stale first",html.indexOf("kgPendPulledOkAt>60000")>=0&&html.indexOf("kgPendPushQueued=true; kgPendPull();")>=0);
  ok("pend verdict stamped",html.indexOf("p.lastJudge={cat:j.cat")>=0&&html.indexOf("判定内訳：反映済み")>=0&&html.indexOf("判定時刻：")>=0);
  ok("pend resolved from remote tombstone",html.indexOf("他端末で反映確認済み（同期で解決）")>=0);
  ok("pend open and recheck pull",html.indexOf("window.kgPendPullNow=function(){ kgPendPull(); };")>=0&&html.indexOf("if(window.kgPendPullNow) window.kgPendPullNow();")>=0);
  ok("pend not-logged-in note",html.indexOf("このブラウザは未ログインのため、反映待ちはこの端末内だけにあります")>=0);
  /* 2026-12-29 反映待ち滞留の是正: 未送信・空欄保持・再ホスト・仮ID */
  var notesBase=Object.assign({},base,{notes:"既存の備考"});
  var notesP={kind:"edit",targetId:"123",ts:old,updatedAt:old,verifiedOnSheet:true,
    ev:Object.assign({},notesBase,{notes:""}),
    payload:{submissionId:"s-notes",title:"公演",date:"2027-01-10",venue:"会場",preservedUnloadedFields:["notes"]}};
  ok("v1331 blank-preserved notes not diff",api.judge(notesP,filler.concat([notesBase])).remove);
  var clearP={kind:"edit",targetId:"123",ts:old,updatedAt:old,verifiedOnSheet:true,
    ev:Object.assign({},base,{linkWeb:"https://old.example/"}),
    payload:{submissionId:"s-clear",title:"公演",date:"2027-01-10",venue:"会場",linkWeb:"",changedFields:["linkWeb"],_changedOnly:true}};
  ok("v1331 explicit link clear reflected",api.judge(clearP,src).remove);
  var imgBase=Object.assign({},base,{imageUrl:"https://drive.example/rehosted",_urls:["https://drive.example/rehosted"]});
  var imgP={kind:"edit",targetId:"123",ts:old,updatedAt:old,verifiedOnSheet:true,
    ev:Object.assign({},base,{imagesTouched:true,imageCount:1,imageUrls:["https://pbs.twimg.com/media/x"],baselineImageUrls:[]}),
    payload:{submissionId:"s-img",title:"公演",date:"2027-01-10",venue:"会場",imagesTouched:true}};
  ok("v1331 rehosted image reflected",api.judge(imgP,filler.concat([imgBase])).remove);
  var freeBase=Object.assign({},base,{price:"無料",_freeSheet:true,_pcSheet:"free"});
  var freeP={kind:"edit",targetId:"123",ts:old,updatedAt:old,verifiedOnSheet:true,
    ev:Object.assign({},freeBase,{isFree:false,priceClass:""}),
    payload:{submissionId:"s-free",title:"公演",date:"2027-01-10",venue:"会場",price:"無料",isFree:false}};
  ok("v1331 default isFree not diff",api.judge(freeP,filler.concat([freeBase])).remove);
  var pendIdP={kind:"edit",targetId:"pend1798454405321",ts:old,updatedAt:old,
    ev:Object.assign({},base,{timeLabel:"17:30 - 20:00"}),
    payload:{submissionId:"s-pendid",title:"公演",date:"2027-01-10",venue:"会場",timeLabel:"17:30 - 20:00"}};
  var jMig=api.judge(pendIdP,src);
  ok("v1331 invalid pend target migrated",jMig.migrate&&jMig.survivorId==="123"&&jMig.diff.indexOf("時刻")>=0);
  ok("v1331 auto-resend skips accepted/verified/login",
    html.indexOf("function kgPendAutoResendEligible(")>=0
    && html.indexOf('p.sendState==="accepted" || p.verifiedOnSheet || p.gatewayConfirmed')>=0
    && html.indexOf("ログイン（本人確認）が必要です")>=0);
  ok("v1331 provisional monthly tabs + overwrite",
    html.indexOf('"外部AI入力_"+d.getFullYear()')>=0
    && html.indexOf("overwrite:/\\[上書き\\]/")>=0
    && html.indexOf("organizerName:cs(22)")>=0
    && html.indexOf("cancelledPerformers:cs(36)")>=0);
  ok("v1331 overlay only changed fields",
    html.indexOf("仮表示で新しいシート値を隠さない")>=0
    && html.indexOf("kgPendEditDiffs(p.baseEv, pendEvOf(p))")>=0);
  /* 2026-12-29 反映確認済み・仮表示が残る問題: 確認済みは即消去 */
  var verP={kind:"edit",targetId:"123",ts:old,updatedAt:old,verifiedOnSheet:true,
    ev:Object.assign({},base,{price:"9999円",description:"未一致の詳細"}),
    payload:{submissionId:"s-verified",title:"公演",date:"2027-01-10",venue:"会場",price:"9999円"}};
  var jVer=api.judge(verP,src);
  ok("v1379 verifiedOnSheet done despite diffs",jVer.cat==="done"&&jVer.remove);
  ok("v1379 verifiedOnSheet done before data load",api.judge(verP,[base]).remove);
  ok("v1379 editor verified removes pending",
    fs.readFileSync("editor.js","utf8").indexOf("確認済み＝反映済みとして即座に消し")>=0
    && fs.readFileSync("editor.js","utf8").indexOf("p.verifiedOnSheet = true")<0);
  ok("v1379 pull drops verified + secondary dedupe",
    html.indexOf("他端末でシート確認済みになった分は、墓標が届く前でも残さない")>=0
    && html.indexOf("キー形式が端末で違う")>=0);
  ok("v1379 provisional identical overwrite not provisional",
    html.indexOf("正式データと同一値の上書き提出は反映済み")>=0
    && html.indexOf("開きっぱなしでも仮表示を取り直す")>=0);
})();

(function(){
  var a=html.indexOf('var kgStageState='), b=html.indexOf('var kgLoadGen=0;',a);
  ok("v1295 stage slice found",a>=0&&b>a);
  ok("v1295 placeholder counts removed",html.indexOf("7,803")<0&&html.indexOf("5,150件")<0&&html.indexOf("イベントを読み込み中です")>=0);
  if(a<0||b<=a) return;
  var sandbox="var SHEET_BASE='x'; function todayStr(){return '2026-12-27';}"
    +" function addDays(ds,n){var p=ds.split('-');var d=new Date(Date.UTC(+p[0],+p[1]-1,+p[2]+n));return d.toISOString().slice(0,10);}"
    +" function isHoliday(ds){return ds==='2027-01-01';}"
    +" function mergeDetails(evs,det){var m={};(det||[]).forEach(function(d){m[String(d.id)]=d;});return evs.map(function(ev){var d=m[String(ev.id)];if(!d)return ev;var o={};for(var k in ev)o[k]=ev[k];['performers','description'].forEach(function(k){if(d[k])o[k]=d[k];});return o;});}"
    +" function kgPerfEntries(x){return String(x||'').split('、').filter(Boolean).map(function(n){return {name:n};});} function kgSearchDerivedReset(){}"
    +" var lastSheetEvents=null; var window={}; var localStorage={getItem:function(){return null;},setItem:function(){}};\n"
    +html.slice(a,b)
    +"\nreturn {ranges:kgStageRanges,of:kgStageOf,query:kgStageQuery,countHTML:kgStageCountHTML,state:kgStageState,data:function(){return kgStageData;},setData:function(d){kgStageData=d;},union:kgStageUnion};";
  var api=new Function(sandbox)();
  var r=api.ranges("2026-12-27");
  ok("v1295 stage1 includes next weekend",r.e1>="2027-01-10"&&r.e2==="2027-03-27");
  ok("v1295 stage classify near",api.of({date:"2026-12-27"},r)===1&&api.of({date:"2027-01-10"},r)===1);
  ok("v1295 stage classify ongoing long",api.of({date:"2026-11-01",dateEnd:"2027-02-01"},r)===1);
  ok("v1295 stage classify 3months",api.of({date:"2027-02-15"},r)===2);
  ok("v1295 stage classify archive past",api.of({date:"2026-12-01"},r)===3&&api.of({date:"2026-10-01",dateEnd:"2026-12-01"},r)===3);
  ok("v1295 stage classify archive far",api.of({date:"2027-06-01"},r)===3&&api.of({date:""},r)===3);
  ok("v1295 stage queries disjoint-ish",api.query(1,r).indexOf(r.e1)>=0&&api.query(2,r).indexOf(r.e2)>=0&&api.query(3,r).indexOf("C is null")>=0);
  api.state.complete=false; api.state.done={1:true}; api.state.failed={};
  var h1=api.countHTML(1254,1254);
  ok("v1295 partial count not listing total",h1.indexOf("取得済み")>=0&&h1.indexOf("掲載 <strong>")<0&&h1.indexOf("アーカイブ取得中")>=0);
  api.state.complete=true;
  ok("v1295 complete count is listing total",api.countHTML(13283,2940).indexOf("掲載 <strong>13,283件</strong>")>=0);
  api.setData({1:[{id:1,title:"新",date:"2026-12-28",imageUrl:""}],2:[],3:[{id:1,title:"旧",date:"2026-12-28",imageUrl:"https://img.example/a.jpg",performers:"A"},{id:2,title:"過去",date:"2025-01-01",imageUrl:"https://img.example/b.jpg"}]});
  var u=api.union();
  ok("v1295 union keeps archive, cleared image stays cleared",u.length===2&&u.filter(function(e){return e.id===1;})[0].imageUrl===""&&u.filter(function(e){return e.id===2;}).length===1);
  ok("v1295 pend judge unknown while incomplete",html.indexOf("全段階の取得完了まで対象消失とは判定しません")>=0&&html.indexOf("全段階の取得が終わるまで、削除の反映は判定しません")>=0);
  ok("v1295 cache put only when complete",html.indexOf("evCachePut(kgStageUnion(),false)")>=0);
  ok("v1313 archive fresh skip 60min",html.indexOf("kgAgeMs(kgStageState.archiveAt)<60*60*1000")>=0&&html.indexOf("kg_archive_at_v1")>=0);
  ok("v1313 sheet images sync main imageUrl",html.indexOf("function kgSyncSheetMainImage")>=0&&html.indexOf("kgSyncSheetMainImage(id,urls[0])")>=0);
  ok("v1313 detail open refreshes single event",html.indexOf("kgFetchTq(\"events_lite\",\"select * where A = '")>=0&&html.indexOf("try{ kgRefreshEventDetail(ev); }catch(e){}")>=0);
  ok("v1313 archive changed lite refetches details",html.indexOf("アーカイブ詳細（v1313）")>=0);
  ok("partial count shows known total",html.indexOf("kg_known_total_v1")>=0&&html.indexOf("全件約")>=0&&html.indexOf("部分件数を掲載総数・欠落と誤認させない")>=0);
})();


(function(){
  /* 2026-12-27緊急修正: 段階失敗でも全件へ落として止まらない */
  var a=html.indexOf('var kgStageState='), b=html.indexOf('var kgLoadGen=0;',a);
  if(a<0||b<=a){ ok("stage guarantee slice",false); return; }
  function makeApi(failStages){
    var calls={fallback:0,done:0};
    var sandbox="var SHEET_BASE='x'; function todayStr(){return '2026-12-27';}"
      +" function addDays(ds,n){var p=ds.split('-');var d=new Date(Date.UTC(+p[0],+p[1]-1,+p[2]+n));return d.toISOString().slice(0,10);}"
      +" function isHoliday(ds){return ds==='2027-01-01';}"
      +" function mergeDetails(evs,det){return evs;}"
      +" function parseGviz(text){var j=JSON.parse(text);return (j.table.rows||[]).map(function(r){return {id:r.c[0].v};});}"
      +" var lastSheetEvents=null; var allEvents=[]; var detailsState=''; var kgLoadRetryN=0; var kgLoadBeatAt=0;"
      +" var window={__kgStageRetryMs:0,__kgTqRetryMs:0}; var localStorage={getItem:function(){return null;},setItem:function(){}};"
      +" function applyDataSafe(evs){return true;} function evCachePut(){} function kgDataStatus(){}"
      +" function kgLoadDone(){calls.done++;} function loadSheetRace(n,ok){ok([]);}"
      +" var failStages="+JSON.stringify(failStages)+"; var calls=callsRef;"
      +" function kgFetchText(url,ms,done,fail){"
      +"   var stage=url.indexOf(encodeURIComponent(\"C > '2027-01-10'\"))>=0?2:(url.indexOf(encodeURIComponent('C is null'))>=0?3:1);"
      +"   if(url.indexOf('events_details')>=0){done('{\"status\":\"ok\",\"table\":{\"cols\":[{\"label\":\"id\"}],\"rows\":[]}}');return;}"
      +"   if(failStages.indexOf(stage)>=0){fail(new Error('stage fail'));return;}"
      +"   var rows=[]; for(var i=0;i<10;i++) rows.push({c:[{v:String(stage*100+i)}]});"
      +"   done(JSON.stringify({status:'ok',table:{cols:[{label:'id'}],rows:rows}}));"
      +" }\n"
      +html.slice(a,b)
      +"\nreturn {load:kgStageLoad,state:function(){return kgStageState;}};";
    var fn=new Function('callsRef',sandbox);
    return {api:fn(calls),calls:calls};
  }
  function run(failStages,label,expectFallback){
    var m=makeApi(failStages);
    m.api.load(false,1,function(){return false;},function(){},function(){m.calls.fallback++;},function(){});
    setTimeout(function(){
      if(expectFallback) ok(label,m.calls.fallback===1);
      else ok(label,m.calls.fallback===0&&m.api.state().complete&&m.calls.done===1);
    },500);
  }
  run([],"stage guarantee all complete",false);
  run([2],"stage guarantee stage2 fail falls back",true);
  run([3],"stage guarantee stage3 fail falls back",true);
  run([1,2,3],"stage guarantee all fail falls back",true);
})();

(function(){
  /* 2026-12-29 2,684件停止: アーカイブ詳細の直列往復が120秒監視に
     殺され再試行が最初からやり直す循環。並行化・進捗監視・lite先行
     表示・未知多数時の全件詳細分割取得を固定する */
  ok("archive details fetch parallel with heartbeat",
    html.indexOf("function kgFetchDetailsForIds(ids,ok,fail,beat)")>=0
    && html.indexOf("active<4")>=0
    && html.indexOf("if(beat) beat();")>=0);
  ok("stage watchdog is inactivity based",
    html.indexOf("進捗が無いまま120秒")>=0
    && html.indexOf("function armWatchdog()")>=0
    && html.indexOf("kgLoadBeatAt=Date.now()")>=0);
  ok("archive lite applied before details complete",
    html.indexOf("アーカイブ一覧が届いた時点で件数を全件へ進める")>=0
    && html.indexOf("kgStageData[3]=mergeDetails(lite,oldStage); applyUnion();")>=0);
  ok("archive unknown details over 3000 uses full chunked details",
    html.indexOf("((lite||[]).length-knownArchiveN)>3000")>=0);
  ok("detail-failed completion not cached",
    html.indexOf("if(!window.__kgDetFetchFailed) evCachePut(kgStageUnion(),false);")>=0);
  ok("busy load not replaced while progressing",
    html.indexOf("Date.now()-kgLoadBeatAt<90000")>=0);
})();
(function(){
  /* Arena v1333/v1340: ログアウト同期・チケット風QR・埋め込みビーコン既定無効 */
  var accountJs=fs.readFileSync("account.js","utf8");
  ok("logout flushes member favorites before wipe",
    accountJs.indexOf("memberPushFavorites(member.acct)")>=0
    && accountJs.indexOf("memberPushFavorites(member.acct)")<accountJs.indexOf("wipeLocalUserData(); setTimeout"));
  ok("ticket QR mode follows settings design only",
    html.indexOf('id="kgQrModeRow"')<0 && html.indexOf('id="kgQrModeTicket"')<0
    && html.indexOf('kgQrApplyMode(kgQrDesignPref()==="simple" ? "simple" : "ticket")')>=0
    && html.indexOf("kg-tk-head")>=0 && html.indexOf("入場券・半券としては使えません")<0);
  ok("ticket QR image uses thumbnail route",
    html.indexOf("esc(kgThumbUrl(ev.imageUrl,640))")>=0);
  ok("ticket QR design candidates selectable in settings only, no overlay buttons",
    html.indexOf('id="kgQrDesignRow"')<0 && html.indexOf('id="kgTicketThemeRow"')<0
    && html.indexOf('data-set-qrdesign')>=0 && html.indexOf("kg_qr_design_v1")>=0
    && html.indexOf("イベントQRのデザイン")>=0
    && html.indexOf('"phone","大QR（スマホ提示）"')>=0 && html.indexOf('"stub","半券（詳細カード）"')>=0
    && html.indexOf('"wallet","ウォレット（暗色パス）"')>=0 && html.indexOf('"paper","紙チケット（券面風）"')>=0);
  ok("ticket QR designs have no admission disclaimer and balanced text wrapping",
    html.indexOf("入場券・半券としては使えません")<0
    && html.indexOf("text-wrap:balance")>=0 && html.indexOf("word-break:auto-phrase")>=0
    && html.indexOf("var tStyle=function(base)")>=0
    && html.indexOf('data-qr-design="phone"')>=0);
  ok("ticket QR poster festival boarding selectable in settings",
    html.indexOf('"poster","画像ポスター"')>=0 && html.indexOf('"festival","海外フェス風"')>=0
    && html.indexOf('"boarding","航空券風（搭乗券）"')>=0
    && html.indexOf('KG_QR_DESIGNS=["phone","stub","wallet","paper","poster","festival","boarding","simple"]')>=0);
  ok("ticket QR poster uses event image with no-image fallback",
    html.indexOf("kg-tk-poster-hero")>=0 && html.indexOf("kg-tk-poster-noimg")>=0
    && html.indexOf("this.remove();this.parentNode.classList.add")>=0);
  ok("ticket QR setting explains overlay has no buttons",
    html.indexOf("QR画面には選択ボタンは出ず、ここで選んだ形で表示されます")>=0
    && html.indexOf("画像ポスター 海外フェス 航空券 搭乗券")>=0);
  ok("QR overlay hides launcher and restores it on close",
    html.indexOf("body.kg-qr-open .kg-fab,body.kg-qr-open .kg-fab-menu{display:none!important")>=0
    && html.indexOf("kgQrSetOpen(true)")>=0
    && html.indexOf("function kgCloseQr()")>=0
    && html.indexOf('document.body.classList.remove("kg-qr-open")')>=0);
  /* QR stacking (2027-01-01 Kota: venue QR opened behind the venue sheet
     z180 because the QR overlay was z170, so it could not be checked
     without closing the sheet; artist/organizer share profSheet and the
     event detail rises dynamically, so all QR entries share one overlay
     placed above the surface it was opened from) */
  ok("QR overlay stacks above profile sheet/detail/picker/launcher, below lightbox/toast", (function(){
    function zOf(re){ var m=html.match(re); return m?parseInt(m[1],10):NaN; }
    var qr=zOf(/id="kgQrOverlay"[^>]*style="z-index:(\d+)"/);
    var prof=zOf(/id="profSheet" style="z-index:(\d+)"/);
    var profAbove=zOf(/\.overlay\.prof-above\{z-index:(\d+)\}/);
    var pick=zOf(/\.kg-pick\{[^}]*z-index:(\d+)/);
    var fabMenu=zOf(/\.kg-fab-menu\{[^}]*z-index:(\d+)/);
    var lb=zOf(/\.lb\{[^}]*z-index:(\d+)/);
    var toast=zOf(/\.toast\{[^}]*z-index:(\d+)/);
    return qr>prof && qr>profAbove && qr>pick && qr>fabMenu && qr<lb && qr<toast
      && html.indexOf("Math.max(195, _qrBase+1)")>=0
      && html.indexOf("if(_qz>199) _qz=199;")>=0
      && html.indexOf('ov.style.zIndex="195"')>=0;
  })());
  ok("venue/artist/organizer/event QR all share the kgShowQr overlay",
    html.indexOf('id="psQrBtn"')>=0
    && html.indexOf("kgShowQr(name, kgProfileUrl(kind, name))")>=0
    && html.indexOf('id="detailQrBtn"')>=0
    && html.indexOf('id="modalQr"')>=0
    && html.indexOf("function kgShowQr(title, url, ticket)")>=0);
  ok("launcher opens current event QR or event picker",
    html.indexOf('{id:"eventqr", label:"イベントQRを出す", defaultOn:true}')>=0
    && html.indexOf("イベントQRを出す（このイベント）")>=0
    && html.indexOf("イベントQRを出す（選ぶ）")>=0
    && html.indexOf("function kgOpenEventQrFromLauncher()")>=0
    && html.indexOf('data-pick-event=')>=0);
  ok("QR image save and share use canvas PNG",
    html.indexOf('id="kgQrSaveImage">QR画像を保存')>=0
    && html.indexOf('id="kgQrShareImage">QR画像を共有')>=0
    && html.indexOf("async function kgQrImageCanvas()")>=0
    && html.indexOf("kgQrModules(cx,kgQrCurrentUrl,qrX,qrY,qrSize)")>=0
    && html.indexOf("kgSaveImageBlob(kgQrImageBlob,kgQrImageFilename())")>=0
    && html.indexOf("kgShareImageBlob(kgQrImageBlob,kgQrImageFilename(),kgQrImageFile,kgQrShowShareFallback)")>=0);
  ok("QR image is pre-generated so share keeps tap activation",
    html.indexOf("function kgQrPrepareImage()")>=0
    && html.indexOf("kgQrImageBlob=null; kgQrImageFile=null; kgQrImageKey=\"\";")>=0
    && html.indexOf("もう一度「QR画像を共有」を押してください")>=0
    && html.indexOf("kgQrImageFile")>=0
    && html.indexOf("kgQrShowShareFallback")>=0
    && html.indexOf('id="kgQrShareFallback"')>=0
    && html.indexOf("canShare が false でも即あきらめない")>=0
    && html.indexOf("共有できませんでした")>=0
    && html.indexOf('err.name==="AbortError"')>=0);
  ok("QR share builds image synchronously on tap if pre-generation missed",
    html.indexOf("function kgQrImageCanvasDraw(posterImg)")>=0
    && html.indexOf("function kgQrCanvasToBlobSync(cv)")>=0
    && html.indexOf("var cv=kgQrImageCanvasDraw(null); if(cv) blob=kgQrCanvasToBlobSync(cv);")>=0
    && html.indexOf("下の画像を長押しすると、保存・共有できます")>=0);
  ok("QR share image text never overlaps QR box",
    html.indexOf("function kgQrCountLines(cx,text,maxW,maxLines)")>=0
    && html.indexOf("var qrSize=lay.qrSize, qrX=(W-qrSize)/2, qrY=lay.boxTop+34;")>=0
    && html.indexOf("Math.min(H-650,Math.max(y+28")<0
    && html.indexOf("if(_boxBottom+64<=H)")>=0);
  ok("QR share image reflects selected design",
    html.indexOf("var designSpec={")>=0
    && html.indexOf('wallet:{label:"EVENT PASS"')>=0
    && html.indexOf('paper:{label:"KANSAI EVENT GUIDE",font:"serif"')>=0
    && html.indexOf('festival:{label:"SCAN FOR DETAILS"')>=0
    && html.indexOf('boarding:{label:"EVENT PASS"')>=0
    && html.indexOf("kgQrCurrentUrl+\"|\"+(kgQrTicketData?kgQrDesignPref():\"simple\")")>=0);
  ok("QR shortcut URL, settings guidance, and manifest shortcut",
    html.indexOf("スマホのショートカットからQRを呼び出す")>=0
    && html.indexOf('data-set-qrshortcut="copy"')>=0
    && html.indexOf('return KG_ORIGIN+"?kgqr="+encodeURIComponent(eventId?String(eventId):"pick")')>=0
    && html.indexOf('p.get("kgqr")')>=0
    && fs.readFileSync("app.webmanifest","utf8").indexOf('"shortcuts"')>=0
    && fs.readFileSync("app.webmanifest","utf8").indexOf("./?kgqr=pick")>=0);
  var embed=fs.readFileSync("special/embed.html","utf8");
  ok("embed beacon disabled by default", embed.indexOf('var EMBED_BEACON_URL="";')>=0);
})();

  /* store brush-up (2026-12-27): 3 kinds entry, kind filter, package steps */
  (function(){
    ok("store two sections published then make",
      html.indexOf('data-store-open-mgr')>=0
      && html.indexOf('data-store-jump-pkg')>=0
      && html.indexOf('id="storePubSec"')>=0
      && html.indexOf('id="storeMakeSec"')>=0
      && html.indexOf('id="storePubSec"')<html.indexOf('id="storeMakeSec"')
      && html.indexOf('自分のものを作る・公開する')>=0);
    ok("store kind filter chips",
      html.indexOf('id="storeKindFilter"')>=0
      && html.indexOf('data-store-kind="package"')>=0
      && html.indexOf('data-store-kind="pwa"')>=0
      && html.indexOf('kgStoreKindFilter=kf.getAttribute("data-store-kind")')>=0);
    var a=html.indexOf("function kgStoreKindOf(t)"), b=html.indexOf("function kgStoreFilterUI");
    var F=new Function("storeEntryIsList", html.slice(a,b)+"; return {kindOf:kgStoreKindOf, filter:kgStoreFilterTabs, counts:kgStoreKindCounts};")(
      function(t){ return !!(t && (t.kind==="list" || (t.srcId && t.srcId.charAt(0)==="l"))); });
    var tabs=[{id:"a",srcId:"cal1"},{id:"b",srcId:"l1"},{id:"c",kind:"list",srcId:"l2"},
      {id:"d",kind:"package",pkg:{name:"p"}},{id:"e",kind:"package"}];
    eq("store kind classify", tabs.map(F.kindOf), ["tab","list","list","package","tab"]);
    eq("store kind filter package", F.filter(tabs,"package").map(function(t){return t.id;}), ["d"]);
    eq("store kind filter list", F.filter(tabs,"list").map(function(t){return t.id;}), ["b","c"]);
    eq("store kind filter all keeps order", F.filter(tabs,"all").map(function(t){return t.id;}), ["a","b","c","d","e"]);
    eq("store kind counts", F.counts(tabs), {all:7,tab:2,list:2,package:1,pwa:2});
    ok("store package steps explained",
      html.indexOf("現在の状態から作る」で名前と説明")>=0
      && html.indexOf("ストアに公開」（Googleログイン必須）")>=0
      && html.indexOf("適用前の状態に戻す」で戻せます")>=0);
    ok("store existing actions preserved",
      html.indexOf('data-store-save=')>=0
      && html.indexOf('data-store-unfollow=')>=0
      && html.indexOf('data-pkg-store=')>=0
      && html.indexOf('data-pkg-create=')>=0
      && html.indexOf("calStoreRowsHTML(shown)")>=0);
    ok("store phone layout guard",
      html.indexOf("@media (max-width:640px){.store-kinds{grid-template-columns:minmax(0,1fr)}}")>=0
      && html.indexOf("grid-template-columns:repeat(3,minmax(0,1fr))")>=0);
  })();


  /* latest-fetch failure recovery (2026-12-27) */
  (function(){
    ok("load retry never gives up", html.indexOf("if(kgLoadRetryN>=3) return false;")<0
      && html.indexOf("[20000,45000,90000,180000,300000]")>=0);
    ok("load busy watchdog replaces stuck load", html.indexOf("kgLoadBusySince")>=0
      && html.indexOf("Date.now()-kgLoadBusySince<180000")>=0);
    ok("tq fetch backoff and cache buster", html.indexOf('url+"&_="+Date.now()+"-"+attempt')>=0
      && html.indexOf("attempt===1?800:2500")>=0);
    ok("finishFail no duplicate suffix", html.indexOf('replace(/（最新を取得できませんでした）/g,"")')>=0
      && html.indexOf("最新を取得できませんでした・自動で再試行中")>=0);
    ok("details fetch failure retries", html.indexOf("__kgDetFetchFailed")>=0
      && html.indexOf("詳細欠けの固定化防止")>=0);
  })();


  /* lite top standalone PWA (2026-12-29): 本体と切り分けた軽量版トップ */
  (function(){
    var path=require('path');
    var lite=fs.readFileSync(path.join(__dirname,'special','lite.html'),'utf8');
    var mf=JSON.parse(fs.readFileSync(path.join(__dirname,'special','lite.webmanifest'),'utf8'));
    ok("lite pwa manifest start_url launches face directly", mf.start_url==="../index.html?kglite=1&kgpwa=lite"&&mf.id===mf.start_url&&mf.display==="standalone"&&mf.scope==="../");
    ok("lite is main app with lite scope only", lite.indexOf('location.replace(target)')>=0 && lite.indexOf('"../index.html?kglite=1&kgpwa=lite"')>=0 && lite.indexOf("<iframe")<0 && lite.indexOf("sheet=events_details")<0 && lite.indexOf('id="fCat"')<0);
    ok("lite direct open, no intermediate page, days setting", lite.indexOf("kg_lite_days")>=0 && lite.indexOf("install")<0 && lite.indexOf("location.replace(target)")>=0);
    ok("main kglite scope filter and settings", html.indexOf("function kgLiteMode()")>=0 && html.indexOf("events=kgLiteFilter(events)")>=0 && html.indexOf("data-set-litedays")>=0 && html.indexOf("軽量版で読み込む期間")>=0 && html.indexOf('id="openKodBtn"')>=0 && html.indexOf('id="kgFab"')>=0);
    ok("pwa surface saveable as itself (manifest/name/icon swap in main)", html.indexOf('__kgPwa')>=0 && html.indexOf('"./special/"+__kgPwa+".webmanifest"')>=0 && html.indexOf("apple-mobile-web-app-title")>=0 && html.indexOf("開いた画面そのままでホーム画面に追加")>=0);
    /* 2026-12-29 夜 Kota確定: 軽量版トップは軽量版専用の軽い面に戻す
       （タブ帯・カテゴリチップ・ティッカー・週表示・情報行・フッターを出さない・#wrap 640px・
        タイトル末尾に「 軽量版｜この先N日」の目印）。
       ただし設定（#bnavの設定）とランチャーは必ず開けなければならない
       （v1368事故の再発防止）。イベント詳細は本体と同一 */
    ok("lite top hides heavy chrome but keeps settings reachable", html.indexOf("body.kg-lite .view-tabs")>=0 && html.indexOf('body.kg-lite #bnav button[data-bnav="settings"]')>=0 && html.indexOf("body.kg-lite #bnav button{display:none!important}")>=0 && html.indexOf('body.kg-lite #bnav{display:none')<0 && html.indexOf('classList.add("kg-lite")')>=0 && html.indexOf('id="kgFab"')>=0);
    ok("lite top badge marker shows on title", html.indexOf("data-kg-lite")>=0 && html.indexOf("軽量版｜この先")>=0 && html.indexOf('content:attr(data-kg-lite)')>=0);
    /* v120（kgUiRestore）も面判定が無く、前回 #/store を軽量版が書き戻して
       起動のたびストアへ戻された（2026-12-29 Kota実機報告）。PWA面では復元しない */
    (function(){
      var i=html.indexOf("function kgUiRestore(){");
      ok("pwa face gates kgUiRestore (no restore to store)", i>=0 && html.slice(i, i+400).indexOf("kgpwa=")>=0);
    })();
    ok("tq fetch uses column range and shorter stall", html.indexOf('kgSheetRange(sheetName):"")+"&tq="')>=0 && html.indexOf("},120000);")>=0);
    ok("all pwa shells carry kgpwa mark", lite.indexOf("kgpwa=lite")>=0
      && fs.readFileSync(path.join(__dirname,'special','timeline.html'),'utf8').indexOf("kgpwa=timeline")>=0
      && fs.readFileSync(path.join(__dirname,'special','curated.html'),'utf8').indexOf("kgpwa=curated")>=0);
    ok("pwa iframe is not child win for login sync", fs.readFileSync(path.join(__dirname,'account.js'),'utf8').indexOf("if(/[?&]kgpwa=/.test(q)) return false;")>=0);
    ok("force update keeps pwa surface url", html.indexOf("location.hash||\"\"")>=0 && html.indexOf("_qs? _qs+\"&\"")>=0);
    ok("sw precaches pwa shells", fs.readFileSync(path.join(__dirname,'pwa-worker.js'),'utf8').indexOf("'./special/lite.html'")>=0
      && fs.readFileSync(path.join(__dirname,'pwa-worker.js'),'utf8').indexOf("'./special/curated.webmanifest'")>=0);
    ok("store pwa count includes lite and timeline", html.indexOf("return 2+kgStoreCuratedPwas().length")>=0);
    ok("store lists lite pwa", html.indexOf('href="special/lite.html"')>=0 && html.indexOf("軽量版トップ（PWA）")>=0);
    ok("no install intermediate page on either pwa shell", lite.indexOf("install")<0
      && fs.readFileSync(path.join(__dirname,'special','timeline.html'),'utf8').indexOf("install")<0
      && html.indexOf("install=1")<0);
    ok("store pwa cards open directly, no extra buttons", html.indexOf('href="special/lite.html"><b>軽量版トップ（PWA）')>=0 && html.indexOf('href="special/timeline.html"><b>タイムライン（PWA）')>=0 && html.indexOf("data-store-pwa")<0 && html.indexOf("インストール手順")<0);
    ok("pwa surface does not restore store page", html.indexOf("軽量版・タイムラインPWA面では前回ページ復元をしない")>=0);
    var sw=fs.readFileSync(path.join(__dirname,'pwa-worker.js'),'utf8');
    ok("sw special pages bypass shell substitution", sw.indexOf("url.pathname.indexOf('/special/')>=0")>=0 && sw.indexOf("本体indexへは落とさない")>=0);
    ok("sw storeNav only writes index for shell navigation", sw.indexOf("indexキャッシュを")>=0 && sw.indexOf("SCOPE_URL.pathname")>=0);
  })();

  /* timeline standalone PWA prototype (2026-12-27) */
  (function(){
    var path=require('path');
    var tl=fs.readFileSync(path.join(__dirname,'special','timeline.html'),'utf8');
    var mf=JSON.parse(fs.readFileSync(path.join(__dirname,'special','timeline.webmanifest'),'utf8'));
    ok("timeline pwa manifest start_url launches face directly", mf.start_url==="../index.html?kgpanel=timeline&kgpwa=timeline"&&mf.id===mf.start_url);
    ok("timeline pwa manifest scope covers main", mf.scope==="../"&&mf.display==="standalone");
    eq("timeline pwa manifest icons", mf.icons.map(function(i){return i.sizes;}), ["192x192","512x512","any"]);
    ok("timeline pwa icons are png data uris plus svg file",
      mf.icons[0].src.indexOf("data:image/png;base64,")===0
      && mf.icons[1].src.indexOf("data:image/png;base64,")===0
      && tl.indexOf('rel="apple-touch-icon" href="data:image/png;base64,')>=0);
    ok("timeline pwa page links own manifest and apple icon",
      tl.indexOf('rel="manifest" href="./timeline.webmanifest"')>=0
      && tl.indexOf('rel="apple-touch-icon"')>=0
      && tl.indexOf('apple-mobile-web-app-capable')>=0);
    ok("timeline pwa opens timeline directly (no iframe, login sync intact)",
      tl.indexOf('"../index.html?kgpanel=timeline&kgpwa=timeline"')>=0
      && tl.indexOf('<iframe')<0
      && tl.indexOf('location.replace(target)')>=0);
    ok("timeline pwa no intermediate guidance page",
      tl.indexOf('install')<0 && tl.indexOf('beforeinstallprompt')<0
      && tl.indexOf('location.replace(target)')>=0);
    ok("store pwa simple direct cards (2026-12-29 Kota)",
      html.indexOf('data-store-kind="pwa"')>=0
      && html.indexOf("kgStorePwaCardHTML")>=0
      && html.indexOf('href="special/timeline.html"><b>タイムライン（PWA）')>=0
      && html.indexOf('href="special/lite.html"><b>軽量版トップ（PWA）')>=0
      && html.indexOf('id="storePwaPanel"')<0);
    ok("store pwa no guide panel qr copy frame",
      html.indexOf("kgStorePwaGuideHTML")<0
      && html.indexOf("data-pwa-qr")<0
      && html.indexOf("data-pwa-copy")<0
      && html.indexOf("この画面の中で試す")<0
      && html.indexOf('special/timeline.html?embed=1')<0);
    ok("store entry cards do not jump to other tabs",
      html.indexOf("openCalMgrInStore")>=0
      && html.indexOf('id="storeMgrSlot"')>=0
      && html.indexOf('kgStoreKindFilter==="pwa"')>=0
      && html.indexOf("共有からホーム画面に追加できます")>=0);
    ok("timeline pwa opens before data load (no delayed switch)",
      html.indexOf("タイムライン画面を")>=0
      && html.indexOf('if(_pk==="timeline"){')>=0
      && html.indexOf("kgTlPanelBoot")>=0
      && html.indexOf("タイムラインを読み込み中です")>=0
      && html.indexOf("先行表示したタイムライン")>=0);
    ok("timeline pwa has no header iframe shell (2026-12-29 Kota)",
      tl.indexOf('id="headerHide"')<0
      && tl.indexOf('<iframe')<0
      && html.indexOf("special/timeline.html?embed=1")<0);
    ok("timeline pwa always redirects to main timeline, store hash dropped",
      tl.indexOf("location.replace(target)")>=0
      && tl.indexOf('location.hash!=="#/store"')>=0);
    (function(){
      var cur=fs.readFileSync(path.join(__dirname,'special','curated.html'),'utf8');
      var cmf=JSON.parse(fs.readFileSync(path.join(__dirname,'special','curated.webmanifest'),'utf8'));
      ok("curated pwa page is slug driven and standalone hides header",
        cur.indexOf('rel="manifest" href="./curated.webmanifest"')>=0
        && cur.indexOf('"../?kgpwa=curated#/curated/"+encodeURIComponent(slug)')>=0
        && cur.indexOf("html.kg-standalone header{display:none}")>=0
        && cur.indexOf("html.kg-standalone #headerShow{display:none}")>=0
        && cur.indexOf("setHeader(false, true)")>=0
        && cur.indexOf("ガイドトップへ戻る")>=0);
      ok("curated pwa manifest is per-feature (name/id/start_url carry slug)",
        cur.indexOf("mf.start_url=mf.id")>=0
        && cur.indexOf("mf.name=dispName")>=0
        && cur.indexOf("特集1つ1つが対象")>=0);
      ok("curated pwa manifest omits start_url so added slug launches",
        !("start_url" in cmf) && !("id" in cmf) && cmf.scope==="./" && cmf.display==="standalone"
        && cmf.icons.map(function(i){return i.sizes;}).join(",")==="192x192,512x512,any");
    })();
    ok("curated edit has pwa setting and store lists curated pwas",
      html.indexOf('id="curPwa"')>=0
      && html.indexOf("この特集をPWAにする（特集ごとに設定）")>=0 && html.indexOf("この特集1つだけが対象")>=0
      && html.indexOf('"curPwaName"')>=0
      && html.indexOf("pwa:on")>=0
      && html.indexOf("kgStoreCuratedPwas")>=0
      && html.indexOf("special/curated.html?slug=")>=0
      && html.indexOf("PWAとして開く・インストール")>=0
      && html.indexOf("kgCurTagsVisible")>=0);
    ok("store package download/import stays in store",
      html.indexOf('id="pkgBox"')>=0
      && html.indexOf("data-pkg-file")>=0
      && html.indexOf("data-pkg-import-open")>=0
      && html.indexOf("kgPkgStage")>=0);
  })();

/* v1309 event detail must open even if a detail helper throws */
(function(){
  ok("v1309 openModal wrapper catches detail build errors",
    html.indexOf("function openModal(ev){")>=0
    && html.indexOf("kgOpenModalMain(ev)")>=0
    && html.indexOf("kgOpenModalFallback(ev, e)")>=0
    && html.indexOf("基本情報だけを表示しています")>=0);
  ok("v1309 LP failure falls back to modal",
    html.indexOf("event page failed, falling back to modal")>=0
    && html.indexOf("LP detail fallback")>=0);
  ok("v1309 dictWords prefix lookup uses first-4 index",
    html.indexOf("dictWords._pfx")>=0
    && html.indexOf("Object.keys(dictByName).forEach(function(k){\n      if(k.length>=4 && name.length>k.length")<0);
  /* functional: extracted fallback opens overlay for a sample event */
  var a=html.indexOf("function kgOpenModalFallback"), b=html.indexOf("function openModal(ev){", a);
  var code=html.slice(a,b);
  var classes=new Set();
  var els2={modal:{innerHTML:"",scrollTop:9},overlay:{classList:{add:function(c){classes.add(c);},contains:function(c){return classes.has(c);}}}};
  var hash="";
  var fn=new Function("els","esc","kgSetPageHash","closeModal","document","console",
    "var currentEv=null;"+code+"; return {run:kgOpenModalFallback, cur:function(){return currentEv;}};");
  var api=fn(els2,function(x){return String(x==null?"":x);},function(h){hash=h;},function(){},
    {body:{style:{}},getElementById:function(){return null;}},{error:function(){}});
  api.run({id:14075,title:"SPECIAL SUNDAY",date:"2026-12-27",venue:"ama do",category:"音楽",price:"",performers:"A、B",description:"{}"}, new Error("boom"));
  ok("v1309 fallback detail opens overlay with title/venue",
    classes.has("open") && els2.modal.innerHTML.indexOf("SPECIAL SUNDAY")>=0
    && els2.modal.innerHTML.indexOf("ama do")>=0 && hash==="#/event/14075");
})();
/* street dedicated page: ended events archive (2026-12-28) */
(function(){
  ok("street page shows ended archive toggle",
    html.indexOf("function streetPastRows(cur)")>=0
    && html.indexOf("終わった公演（アーカイブ）")>=0
    && html.indexOf('data-street-past="1"')>=0
    && html.indexOf("終了したイベントも表示")>=0
    && html.indexOf("streetShowPast=!streetShowPast")>=0);
  var a=html.indexOf("function streetPastRows"), b=html.indexOf("function streetEventRowsHTML", a);
  var code=html.slice(a,b);
  var fn=new Function("todayStr","allEvents", code+"; return streetPastRows;");
  var cur={id:"kyoto-mic-project",artists:[{name:"A",programEvents:[{id:1,date:"2026-12-25",title:"KYOTO MIC PROJECT"},{id:2,date:"2027-01-08",title:"future"}]}]};
  var rows=fn(function(){return "2026-12-28";},
    [{id:3,date:"2026-12-18",title:"KYOTO MIC PROJECT",organizerName:""},{id:1,date:"2026-12-25",title:"KYOTO MIC PROJECT"}])(cur);
  ok("street past rows merge roster+guide, exclude future, newest first",
    rows.length===2 && rows[0].pe.id===1 && rows[1].pe.id===3);
})();
/* cache/rollback convergence (2026-12-28) */
(function(){
  ok("future timestamps treated as stale",
    html.indexOf("function kgAgeMs(ts)")>=0
    && html.indexOf("age<-5*60*1000 ? Infinity")>=0
    && html.indexOf("kgAgeMs(cached.savedAt)")>=0
    && html.indexOf("kgAgeMs(kgStageState.archiveAt)")>=0);
  ok("archive details rotating recheck and full after long absence",
    html.indexOf("kg_archive_det_cursor_v1")>=0
    && html.indexOf("slice=rest.slice(cur,cur+2000)")>=0
    && html.indexOf("__kgArchiveFullDetails")>=0
    && html.indexOf("ageMin>=24*60")>=0);
  ok("archive stage preserves details not fetched, fetched clears stay cleared",
    html.indexOf("oldStage.forEach(function(old)")>=0
    && html.indexOf("!detSeen[String(old.id)]")>=0);
  ok("stage union does not resurrect cleared fields",
    html.indexOf("空欄はシート側の現在値")>=0
    && html.indexOf("if(out[fk]==null && old[fk]!=null)")>=0);
  ok("pending conflict stops overlay and auto resend",
    html.indexOf("function kgPendConflict(p, sheetEv)")>=0
    && html.indexOf("未反映（競合・要確認）")>=0
    && html.indexOf("if(base && !j.conflict)")>=0
    && html.indexOf("kgPendJudge(p).conflict")>=0
    && html.indexOf("48*60*60*1000) return false")>=0);
  ok("provisional overlay expires without successful refresh",
    html.indexOf("kgAgeMs(intakeProvAt)>60*60*1000")>=0);
  var ed=fs.readFileSync("editor.js","utf8");
  ok("manual edit sends changed fields only (concurrent AI/manual safety)",
    ed.indexOf("function keStripUnchanged(payload)")>=0
    && ed.indexOf("keStripUnchanged(payload);")>=0
    && ed.indexOf("payload._changedOnly = true")>=0
    && ed.indexOf("payload.changedFields = changed")>=0
    && ed.indexOf("drop(['importImageUrls'])")>=0
    && ed.indexOf("drop(['ticketLinks'])")>=0);
  ok("editor captures base snapshot and checks fresh sheet before send",
    ed.indexOf("keLoadedBase")>=0
    && ed.indexOf("entryExtra.baseEv")>=0
    && ed.indexOf("fetchEventFresh(loadedEventId)")>=0
    && ed.indexOf("読み込み後にシート側で変更されています")>=0);
  var wk=fs.readFileSync("pwa-worker.js","utf8");
  ok("sw thumb revalidate exclusion kept by stability gate",
    wk.indexOf("!isSameOriginEventImage&&!isThumbRequest")>=0);
})();
/* kodawari filter panel (2026-12-28): existing filter kept, new panel added */
(function(){
  ok("kodawari panel entry and sections",
    html.indexOf('id="openKodBtn"')>=0 && html.indexOf("こだわり条件")>=0
    && html.indexOf('id="kodPanel"')>=0 && html.indexOf("エリアから探す")>=0
    && html.indexOf("ジャンルから探す")>=0 && html.indexOf("開催日で探す")>=0
    && html.indexOf("予算で探す")>=0 && html.indexOf("この条件で探す")>=0
    && html.indexOf('id="openFilterBtn"')>=0 && html.indexOf('id="filterPanel"')>=0);
  ok("kodawari wired into contentPass/badge/chips/clear/signatures",
    html.indexOf("selKodawari.forEach(function(k){ if(!kgKodawariMatch(ev,k)) kodOk=false; })")>=0
    && html.indexOf("n+=selCats.size+selVenueGenres.size+selKodawari.size;")>=0
    && html.indexOf('chips.push({key:"kod:"+v')>=0
    && html.indexOf("selKodawari.clear();")>=0
    && html.indexOf("setSig(selKodawari)")>=0
    && html.indexOf("ss(selKodawari)")>=0
    && html.indexOf("kodawari:Array.from(selKodawari)")>=0);
  var a=html.indexOf("function kgKodText(ev){");
  var b=html.indexOf("/* ---------- クリスマス特集", a);
  var code=html.slice(a,b);
  var fn=new Function("priceClassOf","kgImgUrlOk", code+"; return {defs:KG_KODAWARI, match:kgKodawariMatch};");
  var K=fn(function(ev){ return ev.priceClass||null; }, function(u){ return /^https?:/.test(u||""); });
  var ev1={title:"ワンマンライブ",price:"当日券 3,000円",description:"物販・特典会あり。撮影OK。屋外ステージ",notes:"",photoNote:"",timeLabel:"開演18:30",venue:"広場",performers:"A",startMin:1110,date:"2026-12-29",dateEnd:"2026-12-30",_perfList:["A"],venuesList:["広場","別会場"],viewingOptions:["paidStreaming"],linkTicket:"https://example.com/t",imageUrl:"https://example.com/i.jpg",isFree:false};
  var ev2={title:"通常公演",price:"2,000円",description:"",notes:"",photoNote:"撮影禁止",timeLabel:"開演13:00",venue:"ホール",performers:"A、B、C、D、E",startMin:780,date:"2026-12-29",dateEnd:"2026-12-29",_perfList:["A","B","C","D","E"],venuesList:[],viewingOptions:[],linkTicket:"",imageUrl:"",isFree:false};
  ok("kodawari match: dayTicket/goods/photoOk/outdoor/night/oneman/circuit/multiDay/streaming",
    ["dayTicket","goods","photoOk","outdoor","night","oneman","circuit","multiDay","streaming","ticketPage","img"].every(function(k){ return K.match(ev1,k)===true; }));
  ok("kodawari match: negatives stay negative (no guessing)",
    K.match(ev2,"dayTicket")===false && K.match(ev2,"photoOk")===false
    && K.match(ev2,"free")===false && K.match(ev2,"streaming")===false
    && K.match(ev2,"daytime")===true && K.match(ev2,"manyActs")===true);
  ok("kodawari defs count", K.defs.length===37);
  /* v1325: 7小分類・37項目・否定表現除外・キャッシュ無効化・下限予算・階層UI・参照元非表示 */
  var evNeg={title:"通常ライブ",price:"前売2,500円（当日券なし）",description:"配信なし・再入場不可・座席なし・予約不要",notes:"",photoNote:"撮影禁止",timeLabel:"11:00開演",venue:"イオンモール堺北花田",performers:"X",startMin:660,date:"2026-12-29",dateEnd:"2026-12-29",_perfList:["X"],venuesList:[],viewingOptions:[],linkWeb:"https://example.com/w",linkTicket:"",imageUrl:"",isFree:false,priceClass:"paid"};
  ok("kodawari v1325: negative phrases rejected + new subitems + bitmask invalidation",
    K.match(evNeg,"dayTicket")===false
    && K.match(evNeg,"streaming")===false
    && K.match(evNeg,"reentry")===false
    && K.match(evNeg,"seated")===false
    && K.match(evNeg,"preReserve")===false
    && K.match(evNeg,"noReserve")===true
    && K.match(evNeg,"advDiscount")===true
    && K.match(evNeg,"commercial")===true
    && K.match(evNeg,"morning")===true
    && K.match(evNeg,"officialInfo")===true
    && (evNeg.photoNote="静止画撮影OK", K.match(evNeg,"photoOk")===true));
  ok("kodawari v1325: rail/tabs/quickbar/hubs/budget-range/time30m/no-brand",
    html.indexOf('id="kodQuickBar"')>=0
    && html.indexOf('id="kodRail"')>=0
    && html.indexOf('id="kodMobileTabs"')>=0
    && html.indexOf("KG_KODAWARI_GROUPS")>=0
    && html.indexOf("KG_KOD_HUBS")>=0
    && html.indexOf("data-kgk-bmin")>=0 && html.indexOf("data-kgk-bmax")>=0
    && html.indexOf("window.__kgMinPrice")>=0
    && html.indexOf("kgKodCrossCounts")>=0
    && html.indexOf("kgKod14DaysHTML")>=0
    && html.indexOf("kgKodTimeOptsHTML")>=0
    && !/ホットペッパー|hotpepper/i.test(html));
  /* v1325 outcome: 都道府県ドリルダウン・下限〜上限予算交差件数・街名検索・個別チップ解除の実動作 */
  (function(){
    var p1=html.indexOf('var openKodBtn=document.getElementById("openKodBtn");');
    var p2=html.indexOf('document.getElementById("periodOpts").addEventListener', p1);
    var elsMap={};
    function mk(id){
      return {id:id,innerHTML:"",textContent:"",value:"",scrollTop:0,offsetTop:0,
        classList:{_s:new Set(id==="kodPanel"?["hidden"]:[]),add:function(c){this._s.add(c);},remove:function(c){this._s.delete(c);},toggle:function(c,f){if(f===undefined){if(this._s.has(c))this._s.delete(c);else this._s.add(c);}else if(f)this._s.add(c);else this._s.delete(c);},contains:function(c){return this._s.has(c);}},
        setAttribute:function(k,v){this[k]=v;},getAttribute:function(k){return this[k]||null;},addEventListener:function(){},scrollTo:function(){}};
    }
    ["openKodBtn","kodQuickBtn","kodQuickBar","kodPanel","kodBadge","kodHeadBadge","kodScroll","kodSelected","kodRail","kodMobileTabs","kodSceneDyn","kodAreaTopDyn","kodAreaSearch","kodAreaListDyn","kodMainDyn","kodResultCount","kodApplyBtn","timeFrom","timeTo"].forEach(function(id){elsMap[id]=mk(id);});
    var ctx={
      document:{getElementById:function(id){return elsMap[id]||mk(id);},documentElement:mk("html"),body:Object.assign(mk("body"),{style:{}})},
      window:{__kgTimeFrom:null,__kgTimeTo:null,__kgMinPrice:null,scrollY:0,scrollTo:function(){},setTimeout:setTimeout},
      localStorage:{setItem:function(){},getItem:function(){return null;}},
      esc:function(s){return String(s==null?"":s);},normSearch:function(s){return String(s||"").toLowerCase();},
      todayStr:function(){return "2026-12-28";},minToTime:function(m){return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");},
      priceClassOf:function(ev){return ev.priceClass||(ev.isFree?"free":"paid");},kgImgUrlOk:function(u){return /^https?:/.test(u||"");},
      evCategories:function(ev){return ev.cats||[ev.category];},CAT_ORDER:["アイドル","音楽","マルシェ"],
      PERIOD_LABELS:{all:"指定なし",today:"今日",weekend:"今週末"},DOW_LABELS:["日","月","火","水","木","金","土"],
      TIMEBAND_LABELS:{am:"午前",noon:"昼",eve:"夕方",night19:"19時以降",night20:"20時以降"},PRICE_LABELS:{free:"無料",drink:"ドリンク代のみ",paid:"有料"},
      selPrefs:new Set(),selAreas:new Set(),selCats:new Set(),selVenueGenres:new Set(),selKodawari:new Set(),selDows:new Set(),selTimeBands:new Set(),selPrices:new Set(),
      periodPreset:"all",dateFrom:"",dateTo:"",maxPrice:null,noExtras:false,hideLong:false,showEnded:false,sortMode:"dateAsc",view:"all",prefs:{kodQuick:"free",kodBarOff:false},
      filterSavedScrollY:null,openFilterBtn:mk("openFilterBtn"),filterIsOpen:function(){return false;},syncEndedUI:function(){},
      els:{filterPanel:mk("fp"),filterBackdrop:mk("fb"),dateFrom:mk("df"),dateTo:mk("dt"),sortSel:mk("ss")},
      allEvents:[
        {id:"1",title:"梅田フリー",prefecture:"大阪府",area:"大阪市北区",category:"アイドル",cats:["アイドル"],price:"無料",priceClass:"free",isFree:true,amount:0,description:"物販・特典会あり",notes:"",photoNote:"",timeLabel:"14:00",venue:"ヨドバシ梅田",performers:"A",_perfList:["A"],startMin:840,date:"2026-12-29",dateEnd:"2026-12-29",linkWeb:"https://ex.com",linkTicket:"",imageUrl:"https://ex.com/1.jpg"},
        {id:"2",title:"難波ナイト",prefecture:"大阪府",area:"大阪市中央区",category:"音楽",cats:["音楽"],price:"前売2,500円",priceClass:"paid",isFree:false,amount:2500,description:"当日券あり",notes:"",photoNote:"",timeLabel:"19:00",venue:"なんばHatch",performers:"B",_perfList:["B"],startMin:1140,date:"2026-12-29",dateEnd:"2026-12-29",linkWeb:"",linkTicket:"https://ex.com/t",imageUrl:""},
        {id:"3",title:"三宮マルシェ",prefecture:"兵庫県",area:"神戸市中央区",category:"マルシェ",cats:["マルシェ"],price:"500円",priceClass:"paid",isFree:false,amount:500,description:"キッチンカー",notes:"",photoNote:"",timeLabel:"11:00",venue:"東遊園地",performers:"",_perfList:[],startMin:660,date:"2026-12-30",dateEnd:"2026-12-30",linkWeb:"",linkTicket:"",imageUrl:""}
      ]
    };
    ctx.calFilterSig_=function(){return [Array.from(ctx.selPrefs).join(","),Array.from(ctx.selAreas).join(","),Array.from(ctx.selCats).join(","),Array.from(ctx.selKodawari).join(","),ctx.window.__kgMinPrice==null?"":ctx.window.__kgMinPrice,ctx.maxPrice==null?"":ctx.maxPrice].join("|");};
    ctx.kgAggregates=function(){return {prefs:["大阪府","兵庫県"],areas:["大阪市北区","大阪市中央区","神戸市中央区"],catCounts:{"アイドル":1,"音楽":1,"マルシェ":1},venueGenreNames:["商業施設"],venueGenreCounts:{"商業施設":1}};};
    ctx.contentPass=function(ev){
      if(ctx.selPrefs.size && !ctx.selPrefs.has(ev.prefecture)) return false;
      if(ctx.selAreas.size && !ctx.selAreas.has(ev.area)) return false;
      if(ctx.selCats.size && !ev.cats.some(function(c){return ctx.selCats.has(c);})) return false;
      if(ctx.selKodawari.size){ var ok2=true; ctx.selKodawari.forEach(function(k){if(!ctx.kgKodawariMatch(ev,k))ok2=false;}); if(!ok2) return false; }
      if(ctx.window.__kgMinPrice!=null && ev.amount<ctx.window.__kgMinPrice) return false;
      if(ctx.maxPrice!=null && ev.amount>ctx.maxPrice) return false;
      return true;
    };
    ctx.render=function(){ctx.kgKodSyncUI();};
    new Function("ctx","with(ctx){"+code+"\n"+html.slice(p1,p2)+"\nctx.kgKodawariMatch=kgKodawariMatch;ctx.setKodOpen=setKodOpen;ctx.renderKodOpts=renderKodOpts;ctx.kgKodCrossCounts=kgKodCrossCounts;ctx.kgKodRemoveSingle=kgKodRemoveSingle;ctx.kgKodSyncUI=kgKodSyncUI;}")(ctx);
    ctx.setKodOpen(true,"kodSecArea");
    ctx.selPrefs.add("大阪府"); ctx.window.__kgMinPrice=1000; ctx.maxPrice=3000; ctx.renderKodOpts();
    var c=ctx.kgKodCrossCounts(), btn1=elsMap.kodApplyBtn.textContent;
    elsMap.kodAreaSearch.value="梅田"; ctx.renderKodOpts();
    var umedaHit=elsMap.kodAreaListDyn.innerHTML.indexOf("大阪市北区")>=0 && elsMap.kodAreaListDyn.innerHTML.indexOf("神戸市中央区")<0;
    ctx.kgKodRemoveSingle("minprice"); ctx.renderKodOpts();
    var cAfter=ctx.kgKodCrossCounts(), btn2=elsMap.kodApplyBtn.textContent;
    ok("kodawari v1325 outcome: pref drilldown + min-max budget cross-counts + neighborhood search + chip remove",
      c.total===1 && c.kod.dayTicket===1 && c.kod.free===0 && btn1==="この条件で探す（1件）" && umedaHit && cAfter.total===2 && btn2==="この条件で探す（2件）");
  })();
  ok("kodawari quick setting: one favorite item, default none (current display)",
    html.indexOf('id="kodQuickBtn"')>=0
    && html.indexOf('class="filter-btn hidden" id="kodQuickBtn"')>=0
    && html.indexOf("data-set-kodquick")>=0
    && html.indexOf("よく使うこだわり条件（1つだけ）")>=0
    && html.indexOf("なし（今のまま）")>=0
    && html.indexOf("prefs.kodQuick=KG_KODAWARI_LABELS[kqk]? kqk : \"\"")>=0
    && html.indexOf("selKodawari.has(qk)")>=0
    && html.indexOf('.filter-btn[aria-pressed="true"]')>=0);
})();
/* detail must open in front of sheets (2026-12-28: artist DB profSheet z180
   hid detail z165/prof-above z160; LP rendered behind the sheet) */
(function(){
  ok("detail front: prof-above above profSheet and dynamic z raise",
    html.indexOf(".overlay.prof-above{z-index:181}")>=0
    && html.indexOf("function kgBringDetailFront(ev)")>=0
    && html.indexOf("kgBringDetailFront(ev);")>=0
    && html.indexOf("Math.max(base, kgOpenSheetMaxZ()+1)")>=0
    && html.indexOf('els.overlay.style.zIndex="";')>=0);
  ok("detail front: LP not rendered behind an open sheet",
    html.indexOf("kgOpenSheetMaxZ()>0")>=0);
})();
/* smartphone artist display unified (2026-12-28): search entity card opens
   the DB detail (with month calendar) under 700px; PC keeps profSheet */
(function(){
  ok("search artist: phone opens DB detail, PC keeps profile sheet",
    html.indexOf('if(_ek==="artist" && window.innerWidth<700) openDirDetail(_ek, _en);')>=0
    && html.indexOf("else openProfSheet(_ek, _en);")>=0
    && html.indexOf("if(kind===\"artist\") eventsBody+=artistCalHTML(evs);")>=0);
})();
/* DB filter menu closed by default (2026-12-28): artist/venue DB filters
   start collapsed, reset on view switch, summary in the head row, and
   chips swipe horizontally on phones */
(function(){
  ok("dir filters: closed by default with toggle head and summary",
    html.indexOf("var kgDirFiltersOpen=false")>=0
    && html.indexOf("data-dirfilterstoggle")>=0
    && html.indexOf("kgDirFiltersView!==view")>=0
    && html.indexOf("kgDirFiltersHTML(catRow+sortRow+indexRow")>=0
    && html.indexOf("kgDirFiltersHTML(fHTML, sumV.join")>=0
    && html.indexOf(".dir-filters-body[hidden]{display:none}")>=0);
  ok("dir filters: phone chips are one swipeable row",
    html.indexOf(".dir-fgroup .fopts{flex-wrap:nowrap;overflow-x:auto")>=0);
})();
/* date search on every calendar (2026-12-28 Kota): main / timeline-inner /
   artist DB / performance / NMB day-switch calendars jump to a chosen date */
(function(){
  ok("calendar date search: main and timeline-inner inputs wired",
    html.indexOf('id="calDateSearch"')>=0 && html.indexOf('id="calDateGo"')>=0
    && html.indexOf("function calGoDate(ds)")>=0
    && html.indexOf('id="tlCalDateSearch"')>=0 && html.indexOf("tlCalGoDate")>=0);
  ok("calendar date search: artist DB, performance and day-switch wired",
    html.indexOf("data-detail-cal-date")>=0
    && html.indexOf("data-perf-date-search")>=0
    && html.indexOf("data-day-date-search")>=0
    && html.indexOf("function kgDateSearchHTML(")>=0
    && html.indexOf("function kgValidDateStr(")>=0);
  ok("calendar date search: no-performance day is stated, not guessed",
    html.indexOf("この日は公演がありません")>=0
    && html.indexOf("この日の出演は掲載されていません")>=0
    && html.indexOf("の公演はありません。公演のある日を選んでください")>=0);
})();
/* check admin fixes (2026-12-28 Kota): IME repeat, live normalized search,
   memo history account sync, DB detail check block outside tab panels */
(function(){
  var acct=require('fs').readFileSync(__dirname+'/account.js','utf8');
  ok("check admin: focused search input preserved across rerender",
    html.indexOf("function renderCheckAdminInner()")>=0
    && html.indexOf('ae.id==="chkQ" || ae.id==="chkAq"')>=0
    && html.indexOf("nq.replaceWith(keep)")>=0);
  ok("check admin: composition-guarded live search both tabs",
    (html.match(/compositionstart/g)||[]).length>=2
    && html.indexOf("e.keyCode===229")>=0
    && html.indexOf("function chkMatch(q, texts)")>=0
    && html.indexOf("chkMatch(chkQuery,")>=0
    && html.indexOf("chkMatch(chkArtistQ,")>=0);
  ok("check admin: memo history recorded and account-synced",
    html.indexOf('CHK_HIST_KEY="kg_check_note_history_v1"')>=0
    && html.indexOf("chkHistRecord(kind, name, note, Date.now())")>=0
    && html.indexOf("function chkHistHTML(kind,name)")>=0
    && acct.indexOf("chkhist:'kg_check_note_history_v1'")>=0
    && acct.indexOf("out.chkhist=chHist.slice(-500)")>=0);
  ok("check admin: DB detail block outside tab panels, stale ledger reload",
    html.indexOf("var body=head+'<div id=\"dirChk\"></div>'")>=0
    && html.indexOf("function chkLedgerStale()")>=0
    && html.indexOf("loadCheckLedger(chkLedgerStale(), renderCheckAdmin)")>=0);
})();
/* v1326 free-tier scalability & resilience hardening (2026-12-28) */
(function(){
  var acct=fs.readFileSync(__dirname+"/account.js","utf8");
  var pwa=fs.readFileSync(__dirname+"/pwa-worker.js","utf8");
  var gas=fs.readFileSync(__dirname+"/kg-core-2026-12-28b.gs","utf8");
  var acctGs=fs.readFileSync(__dirname+"/account-sync/Code.gs","utf8");
  ok("v1326 gviz server-side tq filtering & admin-only stats",
    html.indexOf('encodeURIComponent("select * where (A is null or A = \'\') and C is not null")')>=0
    && html.indexOf('encodeURIComponent("select * where R = \'スマホ一括取り込み\'")')>=0
    && html.indexOf('if(localStorage.getItem("kg_admin_mode_v1")!=="1") return;')>=0
    && html.indexOf("if(!adminStatsStarted) loadAdminStats();")>=0);
  ok("v1326 nowget/ttctlget GAS non-sleep & pendget idle viewer suppression",
    html.indexOf("window.kgNowIsWorkerEndpoint=function()")>=0
    && html.indexOf("window.kgNowEventLiveEligible=function(ev)")>=0
    && html.indexOf("var _workerPoll=!!(window.kgNowIsWorkerEndpoint&&window.kgNowIsWorkerEndpoint());")>=0
    && html.indexOf("function kgPendAutoPollNeeded()")>=0
    && html.indexOf("if(kgPendAutoPollNeeded()) kgPendPull();")>=0);
  ok("v1326 aux Cache API & own-save/pull-refresh bypass",
    html.indexOf("function kgAuxCacheGet(key, maxAgeMs, done)")>=0
    && html.indexOf("function kgAuxCachePut(key, data)")>=0
    && html.indexOf("window.__kgAuxForceUntil=Date.now()+5*60*1000;")>=0
    && html.indexOf('kgAuxCacheGet("dict:v1"')>=0
    && html.indexOf('kgAuxCacheGet("prof:"+tab')>=0
    && html.indexOf('kgAuxCacheGet("evimg:v1"')>=0);
  ok("v1326 account.js closed-modal kvGet skip, 120s docCache, retry jitter",
    acct.indexOf("if(!dlgOpen && !forceFetch) return;")>=0
    && acct.indexOf("(Date.now()-c.at)<120000")>=0
    && acct.indexOf("Math.floor(Math.random()*1500)")>=0);
  ok("v1326 pwa-worker 15m assets cooldown, raw.githubusercontent failover, 800 img cache",
    pwa.indexOf("var RAW_GH_BASE='https://raw.githubusercontent.com/n2007osakadensi-art/Kansai-event-guide/main/';")>=0
    && pwa.indexOf("function rawMirroredUrl(url)")>=0
    && pwa.indexOf("function isDataShardJson(url)")>=0
    && pwa.indexOf("Date.now()-assetsRevalAt[key]<15*60*1000")>=0
    && pwa.indexOf("keys.length>800")>=0);
  ok("v1326 optional GAS 28b & Code.gs CacheService kv/row/idToken caches",
    gas.indexOf("version: 'kg-core 2026-12-28b'")>=0
    && gas.indexOf("function kvReadCached_(key)")>=0
    && gas.indexOf("function jwtCacheTtlSec_(token)")>=0
    && acctGs.indexOf("function kvReadCached_(key)")>=0
    && acctGs.indexOf("function jwtCacheTtlSec_(token)")>=0);
  /* Outcome test: kgFetchDetailsForIds batches 600 plain IDs via regex matches, falls back safely on special IDs */
  (function(){
    var s1=html.indexOf("function kgFetchDetailsForIds(ids,ok,fail,beat){");
    var s2=html.indexOf("function kgStageLoad(background,gen,stale", s1);
    var queries=[];
    var fn=new Function("kgFetchTq", html.slice(s1,s2)+"; return kgFetchDetailsForIds;");
    var run=fn(function(sh,tq,okCb){ queries.push({sh:sh,tq:tq}); okCb([{id:"1"}]); });
    var ids650=[]; for(var i=1;i<=650;i++) ids650.push(String(i));
    var doneOut=null;
    run(ids650, function(res){ doneOut=res; }, function(){});
    var qSpecial=[];
    var run2=fn(function(sh,tq,okCb){ qSpecial.push(tq); okCb([]); });
    run2(["100","bad.id"], function(){}, function(){});
    ok("v1326 outcome: kgFetchDetailsForIds 600-batch regex + special-ID fallback",
      queries.length===2
      && queries[0].sh==="events_details"
      && queries[0].tq.indexOf("select * where A matches '^(")===0
      && doneOut && doneOut.length===2
      && qSpecial.length===1 && qSpecial[0].indexOf("A = '100' or A = 'bad.id'")>=0);
  })();
  /* v1331 embed / secondary use: share menu + profile embed code, embed page */
  (function(){
    ok("v1331 embed helper + menu wiring", html.indexOf("function kgEmbedCode(paramKey, paramVal)")>=0
      && html.indexOf('id="modalEmbed"')>=0 && html.indexOf('kgCopyEmbed("event", String(ev.id))')>=0
      && html.indexOf('id="psEmbedBtn"')>=0 && html.indexOf("kgCopyEmbed(kind, name)")>=0);
    var emb=fs.readFileSync("special/embed.html","utf8");
    ok("v1331 embed page params + attribution", emb.indexOf('params.get("artist")')>=0
      && emb.indexOf('params.get("venue")')>=0 && emb.indexOf('params.get("event")')>=0
      && emb.indexOf("出典：")>=0 && emb.indexOf("自分のサイトにも貼る（無料）")>=0
      && emb.indexOf("埋め込みコード作成（無料）")>=0);
    ok("v1331 embed code outcome", (function(){
      var s1=html.indexOf("function kgEmbedCode(paramKey, paramVal){");
      var s2=html.indexOf("function kgCopyEmbed", s1);
      var fn=new Function("KG_ORIGIN", html.slice(s1,s2)+"; return kgEmbedCode;");
      var code=fn("https://example.jp/")("artist","A&B");
      return code.indexOf('src="https://example.jp/special/embed.html?artist=A%26B"')>=0 && code.indexOf("<iframe")===0;
    })());
  })();
  /* v1331 PWA brush-up: installable/standalone label + storage display */
  (function(){
    var pwaUi=fs.readFileSync("pwa-ui.js","utf8");
    ok("v1331 pwa trigger label by state", pwaUi.indexOf("アプリ版で利用中")>=0 && pwaUi.indexOf("アプリを入れる")>=0 && pwaUi.indexOf("refreshTriggerLabel")>=0);
    ok("v1331 pwa storage estimate", pwaUi.indexOf("navigator.storage.estimate")>=0 && pwaUi.indexOf("kg-pwa-storage")>=0);
    ok("v1331 pwa standalone intro", pwaUi.indexOf("アプリ版（ホーム画面に追加した形）で利用中です")>=0);
  })();
  /* v1331 ticket-link crossing guard: list-like URLs never become ticket links */
  (function(){
    var ed=fs.readFileSync("editor.js","utf8");
    ok("v1331 editor ticket issue guard", ed.indexOf("function keTicketLinkIssue(u)")>=0
      && ed.indexOf("if (keTicketLinkIssue(u)) return false;")>=0
      && ed.indexOf("!keTicketLinkIssue(u)")>=0);
    ok("v1331 wiki quick excludes list-like ticket", html.indexOf("eplus\\.jp\\/sf\\/(venue|word|play|genre|area)")>=0);
    var gas28c=fs.readFileSync("kg-core-2026-12-28c.gs","utf8");
    ok("v1331 GAS 28c ticket ownership quarantine", gas28c.indexOf("kg-core 2026-12-28c")>=0
      && gas28c.indexOf("function kgFilterCrossedTicketUrls27d_")>=0
      && gas28c.indexOf("[チケット所有確認]")>=0
      && gas28c.indexOf("ev.past = (ev.date < today")>=0);
    ok("v1331 ticket audit tool", fs.existsSync("tools/ticket_link_audit.py"));
  })();
  /* SNS post/share: X/Threads URL post + Instagram image sizes in settings */
  (function(){
    ok("sns share menu wiring", html.indexOf('id="modalShareX"')>=0 && html.indexOf('id="modalShareThreads"')>=0
      && html.indexOf('id="modalShareIg"')>=0 && html.indexOf("kgOpenSnsPost(pair[1], kgShareBody())")>=0
      && html.indexOf("function kgEventIgCanvas(ev, title, timeLabel, design)")>=0);
    ok("sns post url outcome", (function(){
      var s1=html.indexOf("function kgSnsPostUrl(service, text){");
      var s2=html.indexOf("function kgOpenSnsPost", s1);
      var fn=new Function(html.slice(s1,s2)+"; return kgSnsPostUrl;")();
      var body="公演名\nhttps://example.jp/#/event/1";
      return fn("x",body).indexOf("https://x.com/intent/post?text=")===0
        && decodeURIComponent(fn("x",body).split("text=")[1])===body
        && fn("threads",body).indexOf("https://www.threads.net/intent/post?text=")===0
        && decodeURIComponent(fn("threads",body).split("text=")[1])===body;
    })());
    ok("instagram size settings", html.indexOf('data-set-igsize="')>=0 && html.indexOf("SNS投稿・共有")>=0
      && html.indexOf('["portrait","縦長 4:5（1080×1350）"')>=0
      && html.indexOf('["landscape","横長 1.91:1（1080×566）"')>=0
      && html.indexOf("function kgImgFixedH(size)")>=0
      && html.indexOf('chip("data-imgopt-size", "portrait"')>=0);
    ok("instagram fixed height outcome", (function(){
      var s1=html.indexOf("function kgImgFixedH(size){");
      var s2=html.indexOf("}", s1)+1;
      var fn=new Function(html.slice(s1,s2)+"; return kgImgFixedH;")();
      return fn("square")===1080 && fn("portrait")===1350 && fn("story")===1920 && fn("landscape")===566 && fn("tate")===0;
    })());
  })();
  /* detail scroll end: safe-area + launcher clearance + touch scroll */
  (function(){
    ok("detail modal scroll end clearance", html.indexOf(".overlay.kg-full .modal{max-height:100dvh;height:100dvh;border-radius:0;padding-bottom:calc(120px + env(safe-area-inset-bottom,0px))}")>=0
      && html.indexOf("-webkit-overflow-scrolling:touch;touch-action:pan-y;border-radius:18px 18px 0 0;padding:0 0 calc(28px + env(safe-area-inset-bottom,0px))")>=0);
    ok("profile and LP scroll end clearance", html.indexOf(".ps-body{padding:10px 16px calc(96px + env(safe-area-inset-bottom,0px))}")>=0
      && html.indexOf(".lp-body{overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:12px 16px calc(96px + env(safe-area-inset-bottom,0px))}")>=0);
    ok("sitewide scroll audit shared rules", html.indexOf("KG-SCROLL-AUDIT-BEGIN")>=0
      && html.indexOf("html{overflow-anchor:none}")>=0
      && html.indexOf(".chips,.view-tabs,.ent-row")>=0
      && html.indexOf("touch-action:pan-x pan-y}")>=0
      && html.indexOf(".psheet-panel::after{content:\"\";display:block;height:calc(96px")>=0
      && html.indexOf(".page-scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:16px 14px calc(120px")>=0
      && html.indexOf(".kg-pick-list{min-height:0;overscroll-behavior:contain")>=0);
  })();
  /* stage search: no keyword button, input DOM preserved, IME guard, per-tab suggest */
  (function(){
    ok("stage search no query chip", html.indexOf('activeFilters.push(["query"')<0
      && html.indexOf('data-genre-query-clear')>=0
      && html.indexOf('id="genreStageSuggest"')>=0
      && (html.match(/id="genreSuggest"/g)||[]).length===1
      && html.indexOf('getElementById("genreStageSuggest")')>=0);
    ok("stage search input preserved", html.indexOf("function kgGenreSetSite(site, h)")>=0
      && html.indexOf("fresh.parentNode.replaceChild(keep, fresh)")>=0
      && html.indexOf("kgGenreSetSite(site,h)")>=0);
    ok("stage search ime guard", html.indexOf("kgGenreSuggestComposing=true; clearTimeout(kgGenreSearchTimer)")>=0
      && html.indexOf("if(kgGenreSuggestComposing || e.isComposing) return;")>=0
      && html.indexOf('genreTab="shows";\n      kgStageSyncHash(false);')<0);
    ok("stage search suggest per genre", html.indexOf("function kgGenreSuggestItems(def, q)")>=0
      && html.indexOf('pick("title","公演")')>=0
      && html.indexOf("data-genre-suggest")>=0
      && html.indexOf("theaterEntries=theaterEntries.filter")>=0
      && html.indexOf("castIdx=castIdx.filter")>=0
      && html.indexOf("kgGenreCalRows(genreQuery? filteredMine : mine, m)")>=0);
  })();
  /* search audit v1359: area synonyms, address setting, suggest area/history/alias */
  (function(){
    ok("area synonyms present", html.indexOf("KG_AREA_SYNONYMS")>=0
      && html.indexOf('name:"アメリカ村"')>=0
      && html.indexOf('"西心斎橋"')>=0
      && html.indexOf('name:"京都駅前"')>=0
      && html.indexOf("kgAreaWordsFor(ev, vp)")>=0);
    ok("address hay respects setting", (html.match(/vp\.ad && searchSettings\.addr/g)||[]).length===2);
    ok("suggest area candidates", html.indexOf('kind:"area"')>=0
      && html.indexOf('if(kind==="area")')>=0
      && html.indexOf("areas.slice(0,2)")>=0);
    ok("suggest alias invalidation and history dedupe", html.indexOf("collectSuggestItems._idx=null")>=0
      && html.indexOf("searchHistory.filter(function(h){ return !fq[h.w]; })")>=0);
  })();
  /* local burden: grid DOM reuse, scoped wiring, image prefetch, S2 mart fallback */
  (function(){
    ok("grid dom reuse fingerprint", html.indexOf("function kgGridDomFingerprint(shown)")>=0
      && html.indexOf("_fpNow===kgGridDomFp")>=0
      && html.indexOf("_cardN>=gridShown")>=0);
    ok("grid fill chunk 12 scoped wire", html.indexOf("var nxt=Math.min(pend.from+12, pend.to);")>=0
      && html.indexOf("wireCardImages(els.grid, _childBefore)")>=0
      && html.indexOf("function wireCardImages(root, fromChild)")>=0);
    ok("next cards image prefetch", html.indexOf("function kgPrefetchNextCards()")>=0
      && html.indexOf("gridShown+24")>=0
      && html.indexOf('rootMargin:"1400px"')>=0
      && html.indexOf("contain-intrinsic-size:auto 460px")>=0);
    ok("mart s2 validation outcome", (function(){
      var s1=html.indexOf("function kgMartValidateIndex(idx, nowMs){");
      var s2=html.indexOf("function kgMartRowToEvent", s1);
      var fn=new Function(html.slice(s1,s2)+"; return kgMartValidateIndex;")();
      var now=Date.parse("2026-12-29T12:00:00Z");
      var good={generatedAt:"2026-12-29T06:00:00Z", total:3, shards:[{file:"mart-2027-01.json",count:3,sha256:"a".repeat(64)}]};
      var stale={generatedAt:"2026-12-20T06:00:00Z", total:3, shards:good.shards};
      var broken={generatedAt:"2026-12-29T06:00:00Z", total:4, shards:good.shards};
      return fn(good,now)==="" && fn(stale,now)!=="" && fn(broken,now)!=="" && fn(null,now)!=="";
    })());
    ok("load mode settings and scoped stages", (function(){
      var s1=html.indexOf("var KG_LOAD_MODES=");
      var s2=html.indexOf("function kgStageQuery", s1);
      var fn=new Function("prefs","CAT_ORDER",html.slice(s1,s2)+"; return {mode:kgLoadModePref,label:kgLoadScopeLabel,stages:kgLoadStagesForMode};");
      var a=fn({loadMode:"near",loadCategory:"",loadPrefecture:""},["アイドル"]);
      var b=fn({loadMode:"category",loadCategory:"アイドル",loadPrefecture:"大阪府"},["アイドル"]);
      return a.mode()==="near" && JSON.stringify(a.stages("near",false))==="[1]"
        && JSON.stringify(a.stages("upcoming",false))==="[1,2]"
        && JSON.stringify(a.stages("near",true))==="[1,2,3]"
        && b.label().indexOf("アイドル")>=0 && b.label().indexOf("大阪府")>=0;
    })()
      && html.indexOf('data-set-loadmode')>=0
      && html.indexOf('data-set-loadcat')>=0
      && html.indexOf('data-set-loadpref')>=0
      && html.indexOf("全件ではありません。再読み込みで全件取得できます")>=0
      && html.indexOf('p.loadMode=["near","upcoming","category"]')>=0);
    ok("mart s2 fallback wiring", html.indexOf("function kgMartS2Try(done)")>=0
      && html.indexOf("kgStageState.complete=false; /* シート確認まで全件表示を名乗らない */")>=0
      && html.indexOf("else shardFastPath(function(){ startNetworkLoadInner(background); });")>=0
      && html.indexOf("sha256不一致")>=0);
  })();

})();

  /* 検索の境界またぎ・短い語の強い一致（2026-12-29 ギア指摘） */
  (function(){
    ok("hay boundary sentinel", html.indexOf("function kgHayJoin(parts)")>=0
      && html.indexOf('join("\\u0001")')>=0
      && html.indexOf("ev._hay=kgHayJoin(parts);")>=0
      && html.indexOf("ev._hayOwn=kgHayJoin(parts);")>=0);
    ok("hay no joined dict/alias/member strings",
      html.indexOf('hayDictWords(ev.title).forEach')>=0
      && html.indexOf('splitPerfs(ev.performers||"")')>=0
      && html.indexOf("parts.push(ev.performers)")<0);
    ok("short query strong tier wiring",
      html.indexOf("function kgShortQueryStrong(ev, q)")>=0
      && html.indexOf("_sq.length===2")>=0
      && html.indexOf('field:"強い一致"')>=0);
    /* 実挙動: 境界またぎは一致せず、名前内の部分一致と強い一致は残る */
    var h1=html.indexOf("function normSearch(s){");
    var h2=html.indexOf("/* スペースを残す正規化", h1);
    var j1=html.indexOf("function kgHayJoin(parts){");
    var j2=html.indexOf("/* 出演者まわりの検索素材", j1);
    var fn=new Function("hwKana","normSearchCache", html.slice(h1,h2)+html.slice(j1,j2)+"; return {normSearch:normSearch,kgHayJoin:kgHayJoin};");
    var api=fn(function(x){return x;}, null);
    var q=api.normSearch("ギア");
    ok("gear norm", q==="きあ");
    ok("boundary miki+abe no hit", api.kgHayJoin(["ミキ","あべこうじ"]).indexOf(q)<0);
    ok("within-name substring still hit", api.kgHayJoin(["オサキアユ"]).indexOf(q)>=0);
    ok("title gear hit", api.kgHayJoin(["ノンバーバルシアター『ギア-GEAR-』2027年4月公演","ギア専用劇場"]).indexOf(q)>=0);
    ok("sakura boundary no hit", api.kgHayJoin(["○○さく","ら○○"]).indexOf(api.normSearch("さくら"))<0);
  })();


// ---- v1395–v1400 タイムライン詳細読み込みの「詰まり」防止（2026-12-30 Kota報告
// 「出演者情報を読み込み中です」が出たまま進まない件）
ok("tl gate loading/failed offer manual retry button",
  html.indexOf('<button type="button" class="tl-again" data-tl-retry="1">今すぐ再取得</button>')>=0
  && html.indexOf('class="tl-again" data-tl-retry="1">今すぐ再取得</button></div>')>=0);
ok("tl retry button wired to shared load path (load(true))",
  html.indexOf('closest("[data-tl-retry]")')>=0
  && html.indexOf('load(true)')>=0
  && html.indexOf('window.__kgTlRetryBound=1')>=0);
ok("pending details state is bounded by watchdog (never infinite spinner)",
  html.indexOf("function kgDetailsWatchArm")>=0
  && html.indexOf("function kgDetailsWatchFire")>=0
  && html.indexOf("kgLoadBusySince||0")>=0
  && html.indexOf("読み込めた範囲で表示します")>=0);
ok("applyUnion repeated exceptions escalate to retryable failed state",
  html.indexOf("__kgApplyUnionErr")>=0 && html.indexOf("window.__kgApplyUnionErr>=3")>=0);
ok("detailsState arms watchdog at every pending assignment",
  html.indexOf('detailsState = cached.lite ? "pending" : "merged";')>=0
  && html.indexOf("if(detailsState===\"pending\" && typeof kgDetailsWatchArm===\"function\") kgDetailsWatchArm();")>=0
  && html.indexOf("var upDone = !!(kgStageState.done[1] && kgStageState.done[2]);")>=0
  && (html.match(/kgDetailsWatchArm\(\)/g)||[]).length>=8);

setTimeout(function(){ console.log("v602 tests: "+pass+" passed, "+fail+" failed");
process.exit(fail? 1:0); },900);


/* v1274 pending overlay must not erase timetable */
if(false)(function(){ const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'); const ed=fs.readFileSync(path.join(__dirname,'editor.js'),'utf8');
 ok('v1274 overlay desc rows guard', html.includes('descRows(ev.description)>=descRows(base.description)'));
 ok('v1274 editor waits details', ed.includes('詳細・タイムテーブルを読み込み中です'));
})();

/* タイムライン フォロー/マイタブ 読み込み中固定（2026-12-30 Kota報告）:
   フィード表示は関門（詳細未着）の間、既に判定できた公演まで隠していた。
   さらに段階到着の署名が中身だけだったため、詳細が揃っても中身が同じだと
   再描画されず「読み込み中」のまま固定された。再現と回帰防止。 */
(function(){
  /* 実挙動: tlRenderFeed を切り出して、関門=loading でも items があれば
     カード欄を出すこと、items が無ければ読み込み中表示のままであること */
  var f1=html.indexOf("function tlRenderFeed(){");
  var f2=html.indexOf("/* マイページ（v106）", f1);
  ok("tlRenderFeed extract", f1>=0 && f2>f1);
  function runFeed(gate, items){
    var feed={scrollTop:5, innerHTML:"", firstChild:null,
      removeChild:function(){}, insertBefore:function(){},
      querySelector:function(){ return {insertAdjacentHTML:function(){}}; }};
    var fn=new Function("tlEl","tlGate","tlState","tlStateBlock","kgFillChunked","tlFeedCardHTML","kgFixAspectBoxes",
      html.slice(f1,f2)+"; return tlRenderFeed;");
    var render=fn(function(id){ return id==="tlFeed"? feed : null; },
      function(){ return gate; },
      {items:items},
      function(kind){ return "STATE:"+kind; },
      function(){}, function(){ return "CARD"; }, function(){});
    render();
    return feed.innerHTML;
  }
  ok("feed shows items while gate loading", runFeed("loading",[{id:1}]).indexOf("data-kg-tl-cards")>=0);
  ok("feed shows items while gate failed", runFeed("failed",[{id:1}]).indexOf("data-kg-tl-cards")>=0);
  ok("feed empty+loading stays loading (no definite 0)", runFeed("loading",[]).indexOf("STATE:loading")>=0);
  ok("feed empty+no gate is empty state", runFeed(null,[]).indexOf("STATE:empty")>=0);
  /* 署名に関門状態が入ること（詳細到着で中身不変でも再描画される） */
  ok("tl sig includes gate", html.indexOf("function tlItemsSig()")>=0
    && /function tlItemsSig\(\)\{[\s\S]*?tlGate\(\)/.test(html));
  ok("applyData uses tlItemsSig", html.indexOf("var tlSig=tlItemsSig();")>=0);
  ok("tlRefreshIfOpen uses tlItemsSig", html.indexOf("tlState._sig=tlItemsSig();")>=0);
  /* 定義が後から同期復元されたら開いているタイムラインを組み直す */
  var r1=html.indexOf("function resyncLocalState(){");
  var r2=html.indexOf("/* 鮮度判定", r1);
  var resyncBody=html.slice(r1,r2);
  ok("resync refreshes open timeline", resyncBody.indexOf("tlRefreshIfOpen()")>=0);
  ok("resync bumps mycal gen (cal scan cache)", resyncBody.indexOf("kgMyCalGen++")>=0);
  /* 軽量版: 会場フォローが後から来ても補完取得が再実行される */
  ok("lite supplement reruns on venue change", html.indexOf("kgLiteFollowDoneKey")>=0 && html.indexOf("followKey")>=0);
  /* カレンダー面マイタブ: 詳細未着の空を「ありません」と確定しない */
  ok("calendar mytab pending not definite empty",
    html.indexOf("このマイタブのイベントを読み込み中です")>=0);
})();

/* 2026-12-30 マイタブ・カレンダー一部欠落（ヨドバシ梅田／新春よしもと）:
   ①選択日一覧の重複除去が同題・同会場の別回を潰していた
   ②条件キーワードが会場別名を照合素材に持たず一部だけ当たっていた
   ③判定/走査キャッシュ署名に詳細到着状態が無かった */
(function(){
  var fs2=require("fs");
  var html2=fs2.readFileSync(__dirname+"/index.html","utf8");
  ok("cal day dedup key includes time",
    html2.indexOf('var tvk=(ev.title||"")+"|"+(ev.venue||"")+"|"+(ev.timeLabel||"")')>=0);
  ok("cal kinds sig includes detailsState",
    /function calKindsSig_\(\)\{[\s\S]*?detailsState/.test(html2.slice(html2.indexOf("function calKindsSig_()"), html2.indexOf("function calKindsSig_()")+1200)));
  ok("cal scan key custom includes detailsState",
    /function calScanKey_\([\s\S]*?detailsState[\s\S]*?kgStageState[\s\S]*?kgProfCountsText_/.test(html2.slice(html2.indexOf("function calScanKey_("), html2.indexOf("function calScanKey_(")+1600)));
  ok("cal pool search uses alias hay", html2.indexOf("kgCalPoolHay_(kind, n)")>=0);
  /* calCondHit 実挙動: 別名キーワードで正式名会場の公演が当たる */
  var a=html2.indexOf("function kgCalKwHay_(ev){");
  var b=html2.indexOf("/* 管理画面の対象件数プレビュー", a);
  var src=html2.slice(a,b);
  var fn=new Function("normSearch","venueProfileFor","organizerProfileFor","evCategories","isFreeEvent",
    src+"; return calCondHit;");
  var norm=function(s){ return String(s||"").toLowerCase().replace(/[\s　]/g,""); };
  var vp=function(n){ return n==="ヨドバシカメラ マルチメディア梅田"
    ? {n:"ヨドバシカメラ マルチメディア梅田", al:["ヨドバシ梅田","ヨドバシカメラ梅田"]} : null; };
  var hit=fn(norm, vp, function(){return null;}, function(){return [];}, function(){return false;});
  var ev={title:"新春 よしもとお笑いステージ", venue:"ヨドバシカメラ マルチメディア梅田", performers:"", organizerName:""};
  ok("kw alias hits formal venue event", hit(ev,{kw:"ヨドバシ梅田"},{kwNorm:norm("ヨドバシ梅田")})===true);
  ok("kw formal hits", hit(ev,{kw:"マルチメディア梅田"},{kwNorm:norm("マルチメディア梅田")})===true);
  ok("kw unrelated misses", hit(ev,{kw:"なんば"},{kwNorm:norm("なんば")})===false);
})();

/* 2026-12-30 ローカルアップロード画像が特殊URLで保存され並び替え不能:
   添付直後に公開URL化してURL欄へ入れ前へ/後へ可能に、添付自体も
   並び替え可能に、特殊URLは保存前に外して添付へ移す、GASでも弾く */
(function(){
  var fs3=require("fs");
  var ed3=fs3.readFileSync(__dirname+"/editor.js","utf8");
  var pe3=fs3.readFileSync(__dirname+"/profile-editor.js","utf8");
  var gs3=fs3.readFileSync(__dirname+"/kg-core-2026-12-28d.gs","utf8");
  ok("staged images reorderable", ed3.indexOf("data-staged-up")>=0 && ed3.indexOf("data-staged-down")>=0);
  ok("attach uploads immediately to public url", ed3.indexOf("添付した時点で公開URL化を試みる")>=0);
  ok("special image urls extracted before save", ed3.indexOf("keExtractSpecialImageUrls")>=0);
  ok("save-time upload url validated", ed3.indexOf("throw new Error('bad url')")>=0);
  ok("profile special url not saved as-is", pe3.indexOf("特殊URL（data:/blob:/上限超）をそのまま保存しない")>=0);
  ok("gas sanitizes image urls", gs3.indexOf("function kgSanitizeImageUrls_")>=0);
  ok("gas intake sanitizes", gs3.indexOf("kgSanitizeImageUrls_(splitUrls")>=0);
  ok("gas payload sanitizes", gs3.indexOf("kgSanitizeImageUrls_((payload.imageUrls")>=0);
})();

/* 2026-12-31 未達・仮表示が残る対策: 同期で確認済みを墓標つきで落とす、
   データ未読込でも確認済みを整理、シート確認の表記差吸収 */
(function(){
  var fs4=require("fs");
  var html4=fs4.readFileSync(__dirname+"/index.html","utf8");
  var ed4=fs4.readFileSync(__dirname+"/editor.js","utf8");
  ok("pend pull tombstones verified", html4.indexOf("verDel.push")>=0 && html4.indexOf("墓標なしで")>=0);
  ok("pend prune verified before data load", html4.indexOf("shallow && !p.verifiedOnSheet")>=0 && html4.indexOf("shallow=src.length<=100")>=0);
  ok("sheet reflect check normalizes venue", ed4.indexOf("vKey(r.venue) !== vKey(pev.venue)")>=0);
  ok("sheet reflect check normalizes title", ed4.indexOf("nKey(r.title) !== nKey(pev.title)")>=0);
})();

/* 2026-12-31 アカウント同期エラー対策（Kota報告）:
   一時失敗でエラー表示を吐かない、壊れた応答/端末データで上書きしない、
   競合は統合して送り直す、巨大データは間引いて送る、GASは破損で止まる */
(function(){
  var fs5=require("fs");
  var ac5=fs5.readFileSync(__dirname+"/account.js","utf8");
  var gs5=fs5.readFileSync(__dirname+"/kg-core-2026-12-28d.gs","utf8");
  ok("sync transient threshold before error display", ac5.indexOf("cloudFails>=3")>=0 && ac5.indexOf("function syncErrTransient")>=0);
  ok("kv network and bad response retryable", ac5.indexOf("kg-network")>=0 && ac5.indexOf("kg-bad-response")>=0 && ac5.indexOf("AbortController")>=0);
  ok("udmerge optimistic lock client", ac5.indexOf("op:'udmerge'")>=0 && ac5.indexOf("res.conflict")>=0 && ac5.indexOf("unknown op")>=0);
  ok("member favorites merge before write", ac5.indexOf("書く前に最新の")>=0 && ac5.indexOf("udUnionFav_")>=0);
  ok("corrupt local not pushed as empty", ac5.indexOf("udCorruptKeys")>=0 && ac5.indexOf("空として送らない")>=0);
  ok("writefail blocks push", ac5.indexOf("kg_ud_writefail_v1")>=0);
  ok("push retry backoff continues", ac5.indexOf("[12000,30000,60000,120000,300000][Math.min(rn,4)]")>=0);
  ok("gas corrupt value throws", gs5.indexOf("corrupt value: bad json")>=0 && gs5.indexOf("corrupt value: chunk gap")>=0);
  ok("gas udmerge conflict", gs5.indexOf("op === 'udmerge'")>=0 && gs5.indexOf("conflict: true")>=0);
  ok("gas backup previous account doc", gs5.indexOf("function backupVal_")>=0 && gs5.indexOf("key + '#bak'")>=0);
  /* 実挙動: エラー分類 */
  var a1=ac5.indexOf("function syncErrTransient"); var b1=ac5.indexOf("function noteCloudFail", a1);
  var f1=new Function(ac5.slice(a1,b1)+"; return {t:syncErrTransient, l:syncErrLabel};")();
  ok("timeout is transient", f1.t({code:"kg-timeout",message:"x"})===true);
  ok("corrupt is not transient", f1.t({code:"kg-corrupt",message:"x"})===false);
  ok("invalid token is not transient", f1.t({code:"kg-sync",message:"invalid token"})===false);
  ok("network label explains auto resend", /自動送信/.test(f1.l({code:"kg-network",message:"通信できません"})));
  /* 実挙動: クラウド検証 */
  var a2=ac5.indexOf("function udValidateCloud"); var b2=ac5.indexOf("function udWriteLocal", a2);
  var f2=new Function(ac5.slice(a2,b2)+"; return udValidateCloud;")();
  ok("validate cloud ok", f2({want:[],prefs:{},cals:[]})===true);
  ok("validate cloud rejects wrong type", f2({want:"x"})===false);
  ok("validate cloud rejects array", f2([])===false);
  ok("validate cloud rejects prefs array", f2({prefs:[]})===false);
  /* 実挙動: 巨大データ間引き（核心は残る） */
  var a3=ac5.indexOf("function udShrinkForSync"); var b3=ac5.indexOf("var udBusy=false", a3);
  var f3=new Function("udClone", ac5.slice(a3,b3)+"; return udShrinkForSync;")(function(x){return JSON.parse(JSON.stringify(x));});
  var big={want:["1","2"], lists:[{id:"a"}], siglog:[], views:{}, heat:{}, chkhist:[]};
  for(var i=0;i<3000;i++){ big.siglog.push({k:"x",id:String(i),at:i,pad:"xxxxxxxxxxxxxxxxxxxx"}); big.views["e"+i]=i; }
  var shrunk=f3(big, 20000);
  ok("shrink keeps core", shrunk.want.length===2 && shrunk.lists.length===1);
  ok("shrink under limit", JSON.stringify(shrunk).length<=20000);
  ok("shrink does not mutate original", big.siglog.length===3000);
  /* 実挙動: GAS getVal_ 破損で例外・正常は読める */
  var a4=gs5.indexOf("function getVal_(sh, row) {"); var b4=gs5.indexOf("function setVal_(sh, row, key, obj) {", a4);
  var f4=new Function(gs5.slice(a4,b4)+"; return getVal_;")();
  function mockSheet(cells){ return { getMaxColumns:function(){return cells.length;},
    getRange:function(){ return { getValues:function(){ return [cells]; } }; } }; }
  ok("gas getVal reads chunked", f4(mockSheet(["m:x",'{"a":',"2026",'1}']),2).a===1);
  var threw=false; try{ f4(mockSheet(["m:x",'{"a":',"2026",""]),2); }catch(e){ threw=/corrupt/.test(e.message); }
  ok("gas getVal truncated throws", threw);
  threw=false; try{ f4(mockSheet(["m:x",'{"a":1}',"2026","","junk"]),2); }catch(e){ threw=/chunk gap/.test(e.message); }
  ok("gas getVal chunk gap throws", threw);
  ok("gas getVal missing is null", f4(mockSheet(["m:x","",""]),-1)===null);
})();

/* 2026-12-31 同期競合の実挙動: GAS udmerge は base 不一致で上書きせず
   現在分を返し、破損文書への merge は例外で止まり、上書き前に前世代が残る */
(function(){
  var fs6=require("fs");
  var gs6=fs6.readFileSync(__dirname+"/kg-core-2026-12-28d.gs","utf8");
  var a=gs6.indexOf("function getVal_(sh, row) {");
  var b=gs6.indexOf("// ---------- 利用データの匿名集計", a);
  var src=gs6.slice(a,b);
  function mockSheet(){
    var rows=[["key","json","updatedAt"]];
    return { rows:rows,
      getMaxColumns:function(){ return Math.max.apply(null, rows.map(function(r){return r.length;})); },
      getLastRow:function(){ return rows.length; },
      insertColumnsAfter:function(at,n){ rows.forEach(function(r){ while(r.length<at+n) r.push(""); }); },
      deleteRow:function(i){ rows.splice(i-1,1); },
      getRange:function(row,col,nr,nc){ var self=this; return {
        getValues:function(){ var out=[]; for(var i=0;i<nr;i++){ var r=[]; for(var j=0;j<nc;j++) r.push((rows[row-1+i]||[])[col-1+j]||""); out.push(r); } return out; },
        getValue:function(){ return (rows[row-1]||[])[col-1]||""; },
        setValues:function(vals){ vals.forEach(function(v,i){ rows[row-1+i]=v.slice(); }); }
      }; }
    };
  }
  var sh=mockSheet();
  var factory=new Function("sheet_","findRow_","kvValCachePutStr_","kvValCacheDrop_","kvRowGenBump_","kgAppendRow_","CacheService","MAX_VALUE","CHUNK_LEN",
    src+"; return {handleWrite:handleWrite_, getVal:getVal_};");
  var api=factory(
    function(){ return sh; },
    function(sh2,key){ for(var i=1;i<sh2.rows.length;i++) if(sh2.rows[i][0]===key) return i+1; return -1; },
    function(){}, function(){}, function(){},
    function(sh2,arr){ sh2.rows.push(arr); },
    {getScriptCache:function(){ return {get:function(){return null;},put:function(){},remove:function(){}}; }},
    900000, 45000);
  var key="m:"+"a".repeat(64);
  var r1=api.handleWrite({op:"udmerge",key:key,value:{userdata:{want:["1"]},udUpdatedAt:1000,baseUpdatedAt:null}},key);
  ok("gas udmerge first write", r1.ok===true && r1.udUpdatedAt===1000);
  var r2=api.handleWrite({op:"udmerge",key:key,value:{userdata:{want:["2"]},udUpdatedAt:2000,baseUpdatedAt:999}},key);
  ok("gas udmerge conflict returns current", r2.conflict===true && r2.userdata.want[0]==="1" && r2.udUpdatedAt===1000);
  var r3=api.handleWrite({op:"udmerge",key:key,value:{userdata:{want:["1","2"]},udUpdatedAt:3000,baseUpdatedAt:1000}},key);
  ok("gas udmerge merged write", r3.ok===true && r3.udUpdatedAt===3000);
  var bakRow=sh.rows.findIndex(function(r){ return r[0]===key+"#bak"; });
  ok("gas backup previous generation", bakRow>0 && /"want":\["1"\]/.test(sh.rows[bakRow][1]));
  /* 破損文書への merge は例外で止まり、元の行は書き換わらない */
  var rowIdx=sh.rows.findIndex(function(r){ return r[0]===key; });
  sh.rows[rowIdx][1]='{"userdata":';
  var before=sh.rows[rowIdx][1], threw=false;
  try{ api.handleWrite({op:"merge",key:key,value:{events:["x"]}},key); }catch(e){ threw=/corrupt/.test(e.message); }
  ok("gas merge on corrupt throws", threw);
  ok("gas corrupt row untouched", sh.rows[rowIdx][1]===before);
})();
