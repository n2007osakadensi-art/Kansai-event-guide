// version: 2026-12-08a
/**
 * 関西イベントガイド: 利用データの匿名集計（Apps Script）
 *
 * 役割: アカウント用シート（非公開）の kv タブにある利用者文書を集計し、
 * 個人が特定されない合算値だけを、公開シートの「集計」タブ（みんなの注目用）と
 * 「集計管理」タブ（管理者用）へ書く。kg-intake.gs と同じ Apps Script
 * プロジェクト（公開シート側）に貼ること。
 *
 * 元実装は VM 上の aggregate_usage.py（systemd タイマーで6時間ごと）。
 * 本ファイルはその入出力を GAS で再現したもので、集計の定義は Python 版に
 * 揃えてある。なおアカウント用シート側のプロジェクトには既に同等の
 * aggregateAnalytics()（account-sync/Code.gs）が存在するが、そちらは
 * 「集計」タブのみで「集計管理」タブを書かない。本ファイルは Python 版と
 * 同じく両タブを書く。
 *
 * 匿名化の原則（Python 版と同一）:
 * - 利用者数が下限（MIN_USERS = 3）未満の項目は「集計」タブに出さない
 *   （少人数での個人推測を防ぐ）。「集計管理」タブは管理者用で下限なし
 * - 書くのは合算値だけ。個人を特定できる値は一切書かない
 *
 * 設置方法:
 * 1. kg-intake.gs と同じプロジェクトに、このファイルの内容を新しいファイルとして貼る
 * 2. kgSetupAggregate() を1回実行する（6時間ごとの自動実行トリガーが作られる）
 *    初回はアカウント用シートへのアクセス許可ダイアログが出るので許可する
 * 手動実行: kgAggregateUsage() を実行すると、その時点の内容で集計し直す。
 *
 * 未確認事項:
 * - 公開シート側プロジェクトからアカウント用シートを openById で開くには、
 *   実行アカウントにアカウント用シートの閲覧権限が必要（同一オーナーなら
 *   通常は可のはずだが、実地では未確認）
 * - Python 版は kv を A:Z（26列）までの範囲で読む。本ファイルも互換のため
 *   26列までに制限している（27列目以降に続く分割文書は Python 版でも読まれない）
 * - Python 版の int() 変換（小数文字列 "3.5" はエラーで読み飛ばす等）と
 *   GAS の Number() 変換では、heat の段階値の解釈がごく一部で異なり得る
 */

// ===== 設定 =====
var KG_AGG_CONFIG = {
  ACCOUNT_SID: '1Rwvlts_kS6RmwRN_0cWMt1fDyVnltzvi0QZz4jIdDBs', // アカウント用シート（aggregate_usage.py の ACCOUNT_SID と同一）
  TAB: '集計',
  ADMIN_TAB: '集計管理',
  MIN_USERS: 3,
  MAX_COLS: 26 // Python 版の読み取り範囲（A:Z）に合わせる
};
var KG_AGG_HEADER = ['kind', 'key', 'users', 'want', 'fav', 'heatN', 'heatSum', 'follows'];
var KG_AGG_ADMIN_HEADER = ['eventId', 'views', 'viewers', 'ttf', 'want', 'fav'];
var KG_AGG_KEY_RE = /^[mcrg]:[a-f0-9]{64}$/;

// ===== 設置 =====
function kgSetupAggregate() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgAggregateUsage') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgAggregateUsage').timeBased().everyHours(6).create();
}

// ===== 本体 =====
function kgAggregateUsage() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // 前の実行がまだ動いている
  try {
    var docs = kgAggReadDocs_();
    if (docs == null) return; // アカウント用シート／kv タブが見つからない
    var pub = kgAggPublic_(docs);
    var adm = kgAggAdmin_(docs);
    // 書き込み先は公開シート固定（他ファイルと同じ kgPublicSs_ にそろえる。
    // アクティブシート依存だと、紐付けの無い環境で毎回落ちて集計が空のままになる）
    var ss = (typeof kgPublicSs_ === 'function')
      ? kgPublicSs_()
      : SpreadsheetApp.openById('1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw');
    kgAggWriteTab_(ss, KG_AGG_CONFIG.TAB, KG_AGG_HEADER, pub.rows);
    kgAggWriteTab_(ss, KG_AGG_CONFIG.ADMIN_TAB, KG_AGG_ADMIN_HEADER, adm.rows);
    Logger.log(JSON.stringify({
      docs_parsed: docs.length, users_counted: pub.nUsers,
      rows_out: pub.rows.length, admin_rows_out: adm.rows.length,
      min_users: KG_AGG_CONFIG.MIN_USERS
    }));
  } finally {
    lock.releaseLock();
  }
}

// アカウント用シートの kv タブを読み、文書（JSON）の一覧を返す
function kgAggReadDocs_() {
  var acc = SpreadsheetApp.openById(KG_AGG_CONFIG.ACCOUNT_SID);
  var sh = acc.getSheetByName('kv');
  if (!sh) return null;
  var last = sh.getLastRow();
  if (last < 1) return [];
  var values = sh.getRange(1, 1, last, KG_AGG_CONFIG.MAX_COLS).getValues();
  var docs = [];
  for (var r = 0; r < values.length; r++) {
    var cells = values[r];
    if (!cells || !KG_AGG_KEY_RE.test(String(cells[0] || ''))) continue;
    var doc = kgAggReassemble_(cells);
    if (doc != null) docs.push(doc);
  }
  return docs;
}

// B列＋D列以降に分割された JSON をつなぎ直す（Python 版 reassemble と同一）
function kgAggReassemble_(cells) {
  if (cells.length < 2 || !cells[1]) return null;
  var s = String(cells[1]);
  for (var i = 3; i < cells.length; i++) {
    if (!cells[i]) break;
    s += String(cells[i]);
  }
  try { return JSON.parse(s); } catch (e) { return null; }
}

function kgAggIsUserDoc_(doc) {
  if (!doc || typeof doc !== 'object') return false;
  var ud = doc.userdata || {};
  var fav = doc.favorites || {};
  return Object.keys(ud).length > 0 || Object.keys(fav).length > 0;
}

// 公開用集計（下限あり）。Python 版 aggregate() の再現
function kgAggPublic_(docs) {
  var ev = {};    // id -> {users:{}, want, fav, heatN, heatSum}
  var names = {}; // 'kind:name' -> count
  var nUsers = 0;
  function evrec(eid) {
    eid = String(eid);
    if (!ev[eid]) ev[eid] = { users: {}, want: 0, fav: 0, heatN: 0, heatSum: 0 };
    return ev[eid];
  }
  function bump(kind, arr) {
    var seen = {};
    (arr || []).forEach(function (x) { var nm = String(x || ''); if (nm) seen[nm] = 1; });
    Object.keys(seen).forEach(function (nm) {
      var k = kind + ':' + nm;
      names[k] = (names[k] || 0) + 1;
    });
  }
  for (var idx = 0; idx < docs.length; idx++) {
    var doc = docs[idx];
    if (!kgAggIsUserDoc_(doc)) continue;
    var ud = doc.userdata || {};
    var fav = doc.favorites || {};
    nUsers++;
    var seenWant = {};
    (ud.want || []).concat(ud.interest || []).forEach(function (x) { seenWant[String(x)] = 1; });
    Object.keys(seenWant).forEach(function (eid) {
      var r = evrec(eid); r.want++; r.users[idx] = 1;
    });
    var seenFav = {};
    (fav.event || []).forEach(function (x) { seenFav[String(x)] = 1; });
    Object.keys(seenFav).forEach(function (eid) {
      var r = evrec(eid); r.fav++; r.users[idx] = 1;
    });
    var heat = (ud.heat && typeof ud.heat === 'object') ? ud.heat : {};
    Object.keys(heat).forEach(function (eid) {
      var lv = Number(heat[eid]);
      if (isNaN(lv)) return;
      lv = Math.trunc(lv);
      if (lv >= 1 && lv <= 5) {
        var r = evrec(eid); r.heatN++; r.heatSum += lv; r.users[idx] = 1;
      }
    });
    bump('artist', fav.artist);
    var fol = ud.follows || {};
    bump('venue', fol.venues);
    bump('organizer', fol.organizers);
  }
  var evRows = [];
  Object.keys(ev).forEach(function (eid) {
    var r = ev[eid];
    var u = Object.keys(r.users).length;
    if (u >= KG_AGG_CONFIG.MIN_USERS) evRows.push(['event', eid, u, r.want, r.fav, r.heatN, r.heatSum, 0]);
  });
  evRows.sort(function (a, b) {
    return (b[2] - a[2]) || (b[4] - a[4]) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
  });
  var nRows = [];
  Object.keys(names).forEach(function (k) {
    var c = names[k];
    if (c >= KG_AGG_CONFIG.MIN_USERS) {
      var p = k.indexOf(':');
      nRows.push([k.slice(0, p), k.slice(p + 1), c, 0, 0, 0, 0, c]);
    }
  });
  nRows.sort(function (a, b) {
    return (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) || (b[2] - a[2]) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
  });
  return { nUsers: nUsers, rows: evRows.concat(nRows) };
}

// 管理者用集計（下限なし）。Python 版 aggregate_admin() の再現
function kgAggAdmin_(docs) {
  var ev = {}; // id -> {views, viewers:{}, ttf, want, fav}
  var nUsers = 0;
  function rec(eid) {
    eid = String(eid);
    if (!ev[eid]) ev[eid] = { views: 0, viewers: {}, ttf: 0, want: 0, fav: 0 };
    return ev[eid];
  }
  for (var idx = 0; idx < docs.length; idx++) {
    var doc = docs[idx];
    if (!kgAggIsUserDoc_(doc)) continue;
    var ud = doc.userdata || {};
    var fav = doc.favorites || {};
    nUsers++;
    var views = (ud.views && typeof ud.views === 'object') ? ud.views : {};
    Object.keys(views).forEach(function (eid) {
      var c = Number(views[eid]);
      if (isNaN(c)) return;
      c = Math.trunc(c);
      if (c > 0) {
        var r = rec(eid); r.views += c; r.viewers[idx] = 1;
      }
    });
    var seenTtf = {};
    (ud.ttf || []).forEach(function (x) { seenTtf[String(x)] = 1; });
    Object.keys(seenTtf).forEach(function (eid) { rec(eid).ttf++; });
    var seenWant = {};
    (ud.want || []).concat(ud.interest || []).forEach(function (x) { seenWant[String(x)] = 1; });
    Object.keys(seenWant).forEach(function (eid) { rec(eid).want++; });
    var seenFav = {};
    (fav.event || []).forEach(function (x) { seenFav[String(x)] = 1; });
    Object.keys(seenFav).forEach(function (eid) { rec(eid).fav++; });
  }
  var rows = [];
  Object.keys(ev).forEach(function (eid) {
    var r = ev[eid];
    if (r.views || r.ttf || r.want || r.fav) {
      rows.push([eid, r.views, Object.keys(r.viewers).length, r.ttf, r.want, r.fav]);
    }
  });
  rows.sort(function (a, b) {
    return (b[1] - a[1]) || (b[3] - a[3]) || (b[4] - a[4]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  });
  return { nUsers: nUsers, rows: rows };
}

// タブへヘッダー＋全行を書き直し、余った旧行は空白で消す（Python 版 write_tab と同一）
function kgAggWriteTab_(ss, tabName, header, rows) {
  var sh = ss.getSheetByName(tabName);
  if (!sh) sh = ss.insertSheet(tabName);
  var width = header.length;
  var prevN = sh.getLastRow();
  var all = [header].concat(rows);
  sh.getRange(1, 1, all.length, width).setValues(all);
  if (prevN > all.length) {
    var blank = [];
    for (var i = 0; i < prevN - all.length; i++) {
      var row = [];
      for (var j = 0; j < width; j++) row.push('');
      blank.push(row);
    }
    sh.getRange(all.length + 1, 1, blank.length, width).setValues(blank);
  }
  var back = sh.getRange(1, 1, all.length, width).getValues();
  if (back.length !== all.length) {
    throw new Error('集計タブ「' + tabName + '」の読み戻し行数が一致しない: ' + back.length + ' != ' + all.length);
  }
}
