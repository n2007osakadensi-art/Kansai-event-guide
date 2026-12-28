/*
 * kg-beacon.gs — 軽量ビーコン受け皿（D計測、2026-12-29 Arena AI、任意導入・本番無改修）
 *
 * 目的: 埋め込み（special/embed.html）からの参照を「人数・設置ページ・クリック」で
 *       数える最小の口。PII・IP・User-Agentのフル文字列は保存しない。
 *       サイト本体への計装は行わない（Kota承認後の別タスク）。
 *
 * セットアップ（本番kg-coreとは別の新規Apps Scriptプロジェクトとして貼ること！）
 *   1. script.google.com で新規プロジェクトを作成し、このファイルを貼り付け
 *   2. 左の歯車（プロジェクトの設定）→ スクリプト プロパティ → BEACON_SHEET_ID を追加
 *      （値は空欄でOK＝初回実行時に自動で新規シートを作成し、そのIDをここへ保存する）
 *   3. デプロイ → 新しいデプロイ（ウェブアプリ）
 *      - 次のユーザーとして実行: 自分
 *      - アクセスできるユーザー: 全員
 *   4. 発行された /exec URL を ガイド設定側（EMBED_BEACON_URL）へ登録
 *   5. 集計シートは毎日1回、日次サマリー行を追記（下の refreshSummary を手動実行 or cron trigger）
 *
 * 使い方（iframe貼付側の人が改ざんしても記録が荒れるだけで、害はない）:
 *   <img src="https://script.google.com/macros/s/XXX/exec?v=1&k=embed_view&d=example.com&p=/page&ref=google.com" width="1" height="1" alt="" style="display:none">
 */
'use strict';
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var kind = sanitizeKind_(p.k);
    var dom = sanitizeDom_(p.d);
    var page = sanitizePath_(p.p);
    // 10分/ドメインあたりの重複は最初の1件だけ記録（キャッシュ）
    var cache = CacheService.getScriptCache();
    var cKey = 'bk_' + Utilities.base64EncodeWebSafe((dom + '|' + page + '|' + kind).slice(0, 64));
    if (cache.get(cKey)) return onePixel_(e);
    cache.put(cKey, '1', 600);
    var sh = beaconSheet_();
    sh.appendRow([new Date(), kind, dom, page, sanitizeRef_(p.ref), Utilities.base64EncodeWebSafe(String(Date.now())).slice(0, 8)]);
    return onePixel_(e);
  } catch (err) {
    return onePixel_(e); // 失敗でも貼り付け先ページを邪魔しない
  }
}
function onePixel_() {
  var bytes = Utilities.base64Decode('R0lGODlhAQABAAAAACwAAAAAAQABAAA=');
  return ContentService.createTextOutput(bytes)
    .setMimeType(ContentService.MimeType.BINARY);
}
function sanitizeKind_(v) {
  v = String(v || 'view').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
  return v || 'view';
}
function sanitizeDom_(v) {
  v = String(v || '').toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  return v.replace(/[^a-z0-9.-]/g, '').slice(0, 60) || '(unknown)';
}
function sanitizePath_(v) {
  v = String(v || '').slice(0, 80);
  v = v.replace(/[\r\n<>"]/g, '');
  return v || '/';
}
function sanitizeRef_(v) {
  v = sanitizeDom_(String(v || '').replace(/^https?:\/\//, '')).slice(0, 60);
  return v;
}
function beaconSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('BEACON_SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id).getSheets()[0]; } catch (e) {} }
  var ss = SpreadsheetApp.create('関西イベントガイド ビーコン（任意）');
  var sh = ss.getSheets()[0];
  sh.setName('log');
  sh.appendRow(['ts', 'kind', 'host', 'page', 'ref', 'nonce']);
  props.setProperty('BEACON_SHEET_ID', ss.getId());
  return sh;
}
/* 日次サマリー（手動 or 日次トリガー）: 過去7日の kind別×host別 件数を summary タブへ */
function refreshSummary() {
  var sh = beaconSheet_();
  var ss = sh.getParent();
  var data = sh.getDataRange().getValues();
  var agg = {};
  var since = Date.now() - 7 * 86400000;
  for (var i = 1; i < data.length; i++) {
    var t = new Date(data[i][0]).getTime();
    if (isNaN(t) || t < since) continue;
    var key = data[i][1] + ' | ' + data[i][2];
    agg[key] = (agg[key] || 0) + 1;
  }
  var out = ss.getSheetByName('summary') || ss.insertSheet('summary');
  out.clearContents();
  out.appendRow(['generatedAt', new Date()]);
  out.appendRow(['key', 'count_7d']);
  Object.keys(agg).sort().forEach(function (k) { out.appendRow([k, agg[k]]); });
}
