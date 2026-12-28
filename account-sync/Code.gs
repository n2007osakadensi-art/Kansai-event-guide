// 関西イベントガイド アカウント同期の入口プログラム
// 設置先: アカウント用スプレッドシート（非公開）の「拡張機能 → Apps Script」
// 役割: サイトからの読み書きを、鍵（またはGoogleログインのトークン）が
//       合った行だけに限定して仲介する。一覧を返す操作は無い。
// 2026-11-25 改訂: 読み取りはロックを取らない。書き込みも、トークン検証
// （外部通信）を済ませてから短くロックする。全リクエストを1つのロックで
// 直列化していた旧版は、遅い応答があると後続が全てタイムアウトして
// 詰まることが実地で確認されたため。
var PROJECT_ID = 'kansai-event-guide';
var SHEET_NAME = 'kv';
var MAX_VALUE = 900000;
// 管理者（ガイド運営）の Google アカウントのメールアドレスのハッシュ。
// サイト側 account.js の ADMIN_EMAIL_HASH と同じ値。タブストアへの
// 書き込み（storeset）は、このハッシュに一致するログインだけ許可する。
var ADMIN_EMAIL_HASH = '57214438aece9c683a3ab3120651fe8828ae6230cf855af1acbca324d37b26a3';
var STORE_KEY = 'store:tabs';
var STORE_FOLLOWS_KEY = 'store:follows';
// Firebase ウェブ API キー（サイト側 account-config.js と同じ公開キー）。
// トークン検証を tokeninfo から Firebase Auth 本体の照会へ切り替えるために使う。
var FIREBASE_API_KEY = 'AIzaSyAeqWGn1jg4LpErCcxA8ERqgMF9F0AFxpA';

function doGet() {
  return ContentService.createTextOutput('kg-account-sync endpoint ok');
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var op = String(req.op || '');
    var key = String(req.key || '');
    // タブストア（2026-11-28、2026-12-10 改訂）: 読み取りは公開。
    // 書き換えは従来の管理者一括（storeset）に加え、ログインした利用者が
    // 自分のタブだけを公開・取り消しできる個別操作（storepub/storeunpub）と、
    // フォロー登録（storefollow）を追加した。通常の鍵チェックとは別系統で処理する
    if (op === 'storeget') {
      var sv = kvReadCached_(STORE_KEY);
      var fv0 = kvReadCached_(STORE_FOLLOWS_KEY);
      var fcounts = {};
      if (fv0 && typeof fv0 === 'object') {
        Object.keys(fv0).forEach(function(k) { if (fv0[k] && fv0[k].length) fcounts[k] = fv0[k].length; });
      }
      return json_({ ok: true, found: sv !== null, value: sv, follows: fcounts });
    }
    if (op === 'storepub' || op === 'storeunpub' || op === 'storefollow') {
      var tokenS = String(req.token || '');
      if (!tokenS) throw new Error('token required');
      var guS = verifyGoogleUser_(tokenS);
      if (!guS || !guS.uid) throw new Error('invalid token');
      var ownerS = sha256hex_('kg-store-owner:' + guS.uid);
      var isAdminS = !!guS.email && sha256hex_(String(guS.email).trim().toLowerCase()) === ADMIN_EMAIL_HASH;
      var lockP = LockService.getScriptLock();
      lockP.waitLock(15000);
      try {
        var shP = sheet_();
        var svP = getVal_(shP, findRow_(shP, STORE_KEY));
        var tabsP = (svP && svP.tabs && Object.prototype.toString.call(svP.tabs) === '[object Array]') ? svP.tabs : [];
        if (op === 'storepub') {
          var ent = sanitizeStoreEntry_(req.entry || {});
          if (!ent) throw new Error('bad entry');
          ent.owner = ownerS;
          var foundP = -1;
          for (var i1 = 0; i1 < tabsP.length; i1++) { if (tabsP[i1] && tabsP[i1].id === ent.id) { foundP = i1; break; } }
          if (foundP >= 0) {
            if (tabsP[foundP].owner !== ownerS && !isAdminS) throw new Error('not owner');
            ent.publishedAt = tabsP[foundP].publishedAt || Date.now();
            tabsP[foundP] = ent;
          } else {
            if (tabsP.length >= 200) throw new Error('too many tabs');
            ent.publishedAt = Date.now();
            tabsP.push(ent);
          }
          setVal_(shP, findRow_(shP, STORE_KEY), STORE_KEY, { tabs: tabsP, updatedAt: Date.now() });
          return json_({ ok: true, entry: ent });
        }
        if (op === 'storeunpub') {
          var idU = String(req.id || '');
          var foundU = -1;
          for (var i2 = 0; i2 < tabsP.length; i2++) { if (tabsP[i2] && tabsP[i2].id === idU) { foundU = i2; break; } }
          if (foundU < 0) return json_({ ok: true, removed: false });
          if (tabsP[foundU].owner !== ownerS && !isAdminS) throw new Error('not owner');
          tabsP.splice(foundU, 1);
          setVal_(shP, findRow_(shP, STORE_KEY), STORE_KEY, { tabs: tabsP, updatedAt: Date.now() });
          var fvU = getVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY)) || {};
          if (fvU[idU]) { delete fvU[idU]; setVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY), STORE_FOLLOWS_KEY, fvU); }
          return json_({ ok: true, removed: true });
        }
        // storefollow
        var idF = String(req.id || '');
        if (!idF) throw new Error('bad id');
        var fvF = getVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY)) || {};
        var listF = (fvF[idF] && Object.prototype.toString.call(fvF[idF]) === '[object Array]') ? fvF[idF] : [];
        var ixF = listF.indexOf(ownerS);
        if (req.on) { if (ixF < 0) { if (listF.length >= 5000) throw new Error('too many followers'); listF.push(ownerS); } }
        else if (ixF >= 0) listF.splice(ixF, 1);
        fvF[idF] = listF;
        setVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY), STORE_FOLLOWS_KEY, fvF);
        return json_({ ok: true, count: listF.length });
      } finally {
        lockP.releaseLock();
      }
    }
    if (op === 'storeset') {
      var token0 = String(req.token || '');
      if (!token0) throw new Error('token required');
      var gu = verifyGoogleUser_(token0);
      if (!gu || !gu.email) throw new Error('invalid token');
      if (sha256hex_(String(gu.email).trim().toLowerCase()) !== ADMIN_EMAIL_HASH) throw new Error('not admin');
      var val0 = req.value || {};
      if (!val0.tabs || Object.prototype.toString.call(val0.tabs) !== '[object Array]') throw new Error('bad value');
      if (val0.tabs.length > 100) throw new Error('too many tabs');
      var lockS = LockService.getScriptLock();
      lockS.waitLock(15000);
      try {
        var sh1 = sheet_();
        setVal_(sh1, findRow_(sh1, STORE_KEY), STORE_KEY, { tabs: val0.tabs, updatedAt: Date.now() });
        return json_({ ok: true });
      } finally {
        lockS.releaseLock();
      }
    }
    // 鍵チェック（g: はトークン検証＝外部通信を含む）はロックの外で先に行う
    checkKey_(req, key);
    if (op === 'get') {
      // 読み取りはロックなし・CacheService優先（ヒット時はSpreadsheetAppゼロ回）
      var v = kvReadCached_(key);
      return json_({ ok: true, found: v !== null, value: v });
    }
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      return json_(handleWrite_(req, key));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// タブストアへ公開されるタブの形を整える（2026-12-10）。知らない項目は捨て、
// 文字列・件数に上限を付ける。不正な形なら null を返して呼び出し側で弾く
function sanitizeStoreEntry_(e) {
  var id = String(e.id || '');
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id)) return null;
  var name = String(e.name || '').slice(0, 60);
  if (!name) return null;
  function strArr(v, max) {
    if (!v || Object.prototype.toString.call(v) !== '[object Array]') return [];
    var out = [];
    for (var i = 0; i < v.length && out.length < max; i++) {
      var s = String(v[i] == null ? '' : v[i]).slice(0, 100);
      if (s) out.push(s);
    }
    return out;
  }
  var conds = null;
  if (e.conds && typeof e.conds === 'object') {
    conds = { cats: strArr(e.conds.cats, 30), kw: String(e.conds.kw || '').slice(0, 100), free: e.conds.free ? 1 : 0, multi: e.conds.multi ? 1 : 0 };
    if (!conds.cats.length && !conds.kw && !conds.free && !conds.multi) conds = null;
  }
  var out = { id: id, srcId: String(e.srcId || '').slice(0, 40), name: name, artists: strArr(e.artists, 200), venues: strArr(e.venues, 200), organizers: strArr(e.organizers, 200), events: strArr(e.events, 200), conds: conds };
  ['fav', 'want', 'int', 'plan', 'oshiAll', 'intAll'].forEach(function(k) { out[k] = e[k] ? 1 : 0; });
  return out;
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, 3).setValues([['key', 'json', 'updatedAt']]);
  }
  return sh;
}

var KV_CACHE_MAX_LEN = 90000;
var KV_CACHE_TTL_SEC = 21600;
function kvCacheKey_(prefix, key) {
  return prefix + sha256hex_(String(key || '')).slice(0, 32);
}
function kvRowGen_() {
  try { return CacheService.getScriptCache().get('kg_kvr_gen') || '0'; } catch (e) { return '0'; }
}
function kvRowGenBump_() {
  try { CacheService.getScriptCache().put('kg_kvr_gen', String(Date.now()), KV_CACHE_TTL_SEC); } catch (e) {}
}
function kvValCacheGet_(key) {
  try {
    var raw = CacheService.getScriptCache().get(kvCacheKey_('kg_kv_v1:', key));
    if (raw === null || raw === undefined) return undefined;
    if (raw === '__NULL__') return null;
    return JSON.parse(raw);
  } catch (e) { return undefined; }
}
function kvValCachePutStr_(key, jsonStr) {
  try {
    var ck = kvCacheKey_('kg_kv_v1:', key);
    var sc = CacheService.getScriptCache();
    if (jsonStr === null) { sc.put(ck, '__NULL__', 600); return; }
    if (jsonStr.length <= KV_CACHE_MAX_LEN) sc.put(ck, jsonStr, KV_CACHE_TTL_SEC);
    else sc.remove(ck);
  } catch (e) {}
}
function kvValCacheDrop_(key) {
  try { CacheService.getScriptCache().remove(kvCacheKey_('kg_kv_v1:', key)); } catch (e) {}
}
function kvReadCached_(key) {
  var hit = kvValCacheGet_(key);
  if (hit !== undefined) return hit;
  var sh = sheet_();
  var row = findRow_(sh, key);
  var v = getVal_(sh, row);
  try { kvValCachePutStr_(key, v === null ? null : JSON.stringify(v)); } catch (e) {}
  return v;
}

function findRow_(sh, key) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var gen = kvRowGen_();
  var rck = kvCacheKey_('kg_kvr_' + gen + ':', key);
  try {
    var rCached = Number(CacheService.getScriptCache().get(rck) || 0);
    if (rCached >= 2 && rCached <= last) {
      if (sh.getRange(rCached, 1).getValue() === key) return rCached;
    }
  } catch (eR) {}
  var keys = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < keys.length; i++) {
    if (keys[i][0] === key) {
      var foundRow = i + 2;
      try { CacheService.getScriptCache().put(rck, String(foundRow), KV_CACHE_TTL_SEC); } catch (eP) {}
      return foundRow;
    }
  }
  return -1;
}

// 値の読み書き（2026-11-28 改訂）: スプレッドシートのセルは1つ最大
// 50,000文字までしか入らない。従来はアカウント文書の JSON 全体を
// B列の1セルに書いていたため、文書が 50,000文字を超えた利用者は
// 書き込みが恒常的に失敗していた（お気に入り等の小さい更新は通るのに、
// 「気になる」「行きたい」を含む大きな userdata が書き込めない症状）。
// 対策として JSON を 45,000文字ごとに分割し、B列→D列→E列…へ
// 並べる（C列は updatedAt のまま）。旧形式（B列のみ）の行もそのまま読める。
var CHUNK_LEN = 45000;

function getVal_(sh, row) {
  if (row < 0) return null;
  var ncols = Math.max(sh.getMaxColumns(), 3);
  var cells = sh.getRange(row, 1, 1, ncols).getValues()[0];
  var s = cells[1] ? String(cells[1]) : '';
  if (!s) return null;
  for (var i = 3; i < cells.length; i++) {
    if (!cells[i]) break;
    s += String(cells[i]);
  }
  try { return JSON.parse(s); } catch (e) { return null; }
}

function setVal_(sh, row, key, obj) {
  var s = JSON.stringify(obj);
  if (s.length > MAX_VALUE) throw new Error('value too large');
  var pieces = [];
  for (var i = 0; i < s.length; i += CHUNK_LEN) pieces.push(s.slice(i, i + CHUNK_LEN));
  if (!pieces.length) pieces.push('');
  var ts = new Date().toISOString();
  var needCols = pieces.length + 3; // A=key, B=piece0, C=updatedAt, D以降=続き
  if (sh.getMaxColumns() < needCols) sh.insertColumnsAfter(sh.getMaxColumns(), needCols - sh.getMaxColumns());
  if (row < 0) {
    var arr = [key, pieces[0], ts];
    for (var j = 1; j < pieces.length; j++) arr.push(pieces[j]);
    sh.appendRow(arr);
    try { CacheService.getScriptCache().put(kvCacheKey_('kg_kvr_' + kvRowGen_() + ':', key), String(sh.getLastRow()), KV_CACHE_TTL_SEC); } catch (eA) {}
  } else {
    // 行全体を書き直し、縮んだ場合の残骸セルも空で消す
    var width = Math.max(sh.getMaxColumns(), needCols);
    var out = [];
    for (var k = 0; k < width; k++) out.push('');
    out[0] = key; out[1] = pieces[0]; out[2] = ts;
    for (var m = 1; m < pieces.length; m++) out[m + 2] = pieces[m];
    sh.getRange(row, 1, 1, width).setValues([out]);
  }
  kvValCachePutStr_(key, s);
}

function sha256hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b + 256) % 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

// Google ログインのトークンを検証し、uid を返す。検証できなければ null。
// 2026-11-27 改訂: 従来の tokeninfo 照会が、新しいトークンでも
// 'invalid token' を返す事象が複数端末で続いたため、Firebase Auth 本体の
// 照会（accounts:lookup、このプロジェクトのキーで照会するので発行元も
// 同時に確認できる）を主経路にし、tokeninfo は予備に回した。
function verifyGoogleToken_(token) {
  var u = verifyGoogleUser_(token);
  return u ? u.uid : null;
}

// JWTのexpクレームから安全なキャッシュ秒数（最大300秒・失効15秒前まで）を算出
function jwtCacheTtlSec_(token) {
  try {
    var parts = String(token || '').split('.');
    if (parts.length >= 2) {
      var dec = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString('UTF-8');
      var pl = JSON.parse(dec);
      if (pl && pl.exp) {
        var rem = Math.floor(Number(pl.exp) - (Date.now() / 1000) - 15);
        if (rem <= 0) return 0;
        return Math.min(300, rem);
      }
    }
  } catch (e) {}
  return 240;
}

// トークンを検証し、uid とメールアドレスを返す（storeset の管理者照合用）
function verifyGoogleUser_(token) {
  var tokKey = kvCacheKey_('kg_idtok_v1:', token);
  try {
    var cachedTok = CacheService.getScriptCache().get(tokKey);
    if (cachedTok) {
      var parsedTok = JSON.parse(cachedTok);
      if (parsedTok && parsedTok.uid) return parsedTok;
    }
  } catch (eC) {}
  var verified = null;
  try {
    var resp = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: token }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() === 200) {
      var body = JSON.parse(resp.getContentText());
      if (body.users && body.users.length && body.users[0].localId) verified = { uid: String(body.users[0].localId), email: String(body.users[0].email || '') };
    }
  } catch (e) { /* 予備経路へ */ }
  if (!verified) {
    try {
      var r2 = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
      if (r2.getResponseCode() === 200) {
        var claims = JSON.parse(r2.getContentText());
        if (claims.aud === PROJECT_ID && claims.sub) verified = { uid: String(claims.sub), email: String(claims.email || '') };
      }
    } catch (e2) { /* 検証失敗として扱う */ }
  }
  if (verified) {
    var ttl = jwtCacheTtlSec_(token);
    if (ttl > 0) {
      try { CacheService.getScriptCache().put(tokKey, JSON.stringify(verified), ttl); } catch (eP) {}
    }
    return verified;
  }
  return null;
}

// 鍵の形式チェック。g: の行は Google ログインのトークン検証も行う。
function checkKey_(req, key) {
  var m = String(key || '').match(/^([mcrg]):([a-f0-9]{64})$/);
  if (!m) throw new Error('bad key');
  if (m[1] === 'g') {
    var token = String(req.token || '');
    if (!token) throw new Error('token required');
    var uid = verifyGoogleToken_(token);
    if (!uid) throw new Error('invalid token');
    if (sha256hex_('kg-google:' + uid) !== m[2]) throw new Error('uid mismatch');
  }
}

// 書き込み系。ロックの中で呼ぶこと（行の再検索もロック内で行う）。
function handleWrite_(req, key) {
  var op = String(req.op || '');
  var sh = sheet_();
  var row = findRow_(sh, key);
  if (op === 'set') {
    setVal_(sh, row, key, req.value || {});
    return { ok: true };
  }
  if (op === 'merge') {
    var cur = getVal_(sh, row) || {};
    var f = req.value || {};
    for (var k in f) cur[k] = f[k];
    setVal_(sh, row, key, cur);
    return { ok: true };
  }
  if (op === 'del') {
    if (row > 0) {
      sh.deleteRow(row);
      kvRowGenBump_();
    }
    kvValCacheDrop_(key);
    return { ok: true };
  }
  if (op === 'favops') {
    // 推し・お気に入りの追加/削除を、ロックの中でまとめて適用する
    var data = getVal_(sh, row) || {};
    var fav = data.favorites || { event: [], artist: [] };
    fav.event = fav.event || [];
    fav.artist = fav.artist || [];
    (req.ops || []).forEach(function (o) {
      var arr = fav[o.kind];
      if (!arr) return;
      var val = String(o.value);
      var i = arr.indexOf(val);
      if (o.op === 'add' && i < 0) arr.push(val);
      if (o.op === 'delete' && i >= 0) arr.splice(i, 1);
    });
    data.favorites = fav;
    data.updatedAt = Date.now();
    setVal_(sh, row, key, data);
    return { ok: true };
  }
  throw new Error('unknown op');
}

// ---------- 利用データの匿名集計（2026-12-03 追加、保険の二重化の片方） ----------
// 役割: kv の利用者文書を集計し、個人が特定されない合算値だけを公開シートの
// 「集計」タブへ書く。スマホ版はそのタブを読んで「みんなの注目」を表示に反映する。
// もう一方の経路は VM 上のスクリプト aggregate_usage.py（同じタブ・同じ形式）。
// どちらが書いても結果は同じになるよう、集計の定義を揃えてある。
// 使い方: デプロイ後に setupAnalyticsTriggers() を1回手動実行すると、
// 6時間ごとの時間主導トリガーが登録される。
// 注意: このファイルの再デプロイは Kota の Google 再ログイン待ち（2026-11-28〜）。
var ANALYTICS_PUBLIC_SID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
var ANALYTICS_TAB = '集計';
var ANALYTICS_MIN_USERS = 3;

function aggregateAnalytics() {
  var sh = sheet_();
  var last = sh.getLastRow();
  var ev = {};    // id -> {users:{}, want, fav, heatN, heatSum}
  var names = {}; // kind:name -> count
  var nUsers = 0;
  if (last >= 2) {
    var ncols = Math.max(sh.getMaxColumns(), 3);
    var all = sh.getRange(2, 1, last - 1, ncols).getValues();
    for (var r = 0; r < all.length; r++) {
      var cells = all[r];
      var key = String(cells[0] || '');
      if (!/^[mcrg]:[a-f0-9]{64}$/.test(key)) continue;
      var s = cells[1] ? String(cells[1]) : '';
      if (!s) continue;
      for (var i = 3; i < cells.length; i++) { if (!cells[i]) break; s += String(cells[i]); }
      var doc = null;
      try { doc = JSON.parse(s); } catch (e) { continue; }
      if (!doc || typeof doc !== 'object') continue;
      var ud = doc.userdata || {};
      var fav = doc.favorites || {};
      if (!Object.keys(ud).length && !Object.keys(fav).length) continue;
      var uidx = 'u' + r;
      nUsers++;
      function evrec(eid) {
        eid = String(eid);
        if (!ev[eid]) ev[eid] = { users: {}, want: 0, fav: 0, heatN: 0, heatSum: 0 };
        return ev[eid];
      }
      var seenWant = {};
      (ud.want || []).concat(ud.interest || []).forEach(function (eid) { seenWant[String(eid)] = 1; });
      Object.keys(seenWant).forEach(function (eid) { var rec = evrec(eid); rec.want++; rec.users[uidx] = 1; });
      var seenFav = {};
      (fav.event || []).forEach(function (eid) { seenFav[String(eid)] = 1; });
      Object.keys(seenFav).forEach(function (eid) { var rec = evrec(eid); rec.fav++; rec.users[uidx] = 1; });
      var heat = (ud.heat && typeof ud.heat === 'object') ? ud.heat : {};
      Object.keys(heat).forEach(function (eid) {
        var lv = Number(heat[eid]);
        if (lv >= 1 && lv <= 5) { var rec = evrec(eid); rec.heatN++; rec.heatSum += lv; rec.users[uidx] = 1; }
      });
      function bump(kind, arr) {
        var seen = {};
        (arr || []).forEach(function (nm) { nm = String(nm || ''); if (nm) seen[nm] = 1; });
        Object.keys(seen).forEach(function (nm) { var k = kind + ':' + nm; names[k] = (names[k] || 0) + 1; });
      }
      bump('artist', fav.artist);
      var fol = ud.follows || {};
      bump('venue', fol.venues);
      bump('organizer', fol.organizers);
    }
  }
  var rows = [['kind', 'key', 'users', 'want', 'fav', 'heatN', 'heatSum', 'follows']];
  var evRows = [];
  Object.keys(ev).forEach(function (eid) {
    var rec = ev[eid];
    var u = Object.keys(rec.users).length;
    if (u >= ANALYTICS_MIN_USERS) evRows.push(['event', eid, u, rec.want, rec.fav, rec.heatN, rec.heatSum, 0]);
  });
  evRows.sort(function (a, b) { return (b[2] - a[2]) || (b[4] - a[4]) || (a[1] < b[1] ? -1 : 1); });
  rows = rows.concat(evRows);
  var nRows = [];
  Object.keys(names).forEach(function (k) {
    var c = names[k];
    if (c >= ANALYTICS_MIN_USERS) {
      var p = k.indexOf(':');
      nRows.push([k.slice(0, p), k.slice(p + 1), c, 0, 0, 0, 0, c]);
    }
  });
  nRows.sort(function (a, b) { return (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) || (b[2] - a[2]) || (a[1] < b[1] ? -1 : 1); });
  rows = rows.concat(nRows);
  var ss = SpreadsheetApp.openById(ANALYTICS_PUBLIC_SID);
  var out = ss.getSheetByName(ANALYTICS_TAB);
  if (!out) out = ss.insertSheet(ANALYTICS_TAB);
  var prevN = out.getLastRow();
  out.getRange(1, 1, rows.length, 8).setValues(rows);
  if (prevN > rows.length) out.getRange(rows.length + 1, 1, prevN - rows.length, 8).clearContent();
  Logger.log('aggregateAnalytics: users=' + nUsers + ' rows=' + (rows.length - 1));
}

function setupAnalyticsTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'aggregateAnalytics') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('aggregateAnalytics').timeBased().everyHours(6).create();
}
