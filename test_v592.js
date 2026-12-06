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
console.log("v602 tests: "+pass+" passed, "+fail+" failed");
process.exit(fail? 1:0);
