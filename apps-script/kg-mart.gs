/*
 * kg-mart.gs — 静的martシャード生成（F/S1、2026-12-29 Arena AI、任意導入・本番無改修）
 *
 * 目的: events_lite を「月別」に小さいJSONへ書き出し、将来の段階的配信（S2〜）に備える。
 *       本番サイト・本番GAS・GitHub Pagesには何も送信しない。閲覧パスは無変更。
 * 出力先: Google Drive フォルダ（Scriptプロパティ MART_FOLDER_ID で固定。未設定なら新規作成）。
 * 実行: エディタから run() を手動実行。完了後、Driveに mart/index.json ほかが並ぶ。
 * 検証: 生成物の件数・サイズ・sha256をログと index.json で確認する（下記）。
 *
 * 月別シャードだけの最小版。分割（pref×cat）・R2アップロード・クライアント読み替えは
 * 承認後の別タスク（docs/arena-static-data-design.md）。
 */
'use strict';
var SRC_SHEET_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw'; // 本番（読み取り専用で使うこと）
var LITE_TAB = 'events_lite';
var MAX_SHARD_BYTES = 1500 * 1024; // 1シャード目安上限
var INCLUDE_MONTHS_BACK = 6;      // 過去6か月分はアーカイブとして含める
var INCLUDE_MONTHS_FORWARD = 18;  // 先18か月分を含める

function run() {
  var props = PropertiesService.getScriptProperties();
  var folder = getOrCreateFolder_(props);
  var started = new Date();

  var ss = SpreadsheetApp.openById(SRC_SHEET_ID);
  var sh = ss.getSheetByName(LITE_TAB);
  if (!sh) throw new Error('タブが見つかりません: ' + LITE_TAB);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) throw new Error('events_lite にデータがありません');
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var dateIdx = findCol_(headers, ['date', 'dateStart', 'startDate', '開始日', '日付']);
  if (dateIdx < 0) dateIdx = guessDateCol_(headers, values[1]);
  if (dateIdx < 0) throw new Error('日付カラムを特定できません。headers=' + JSON.stringify(headers));

  // 行 → オブジェクト（ヘッダ名をそのままキーに。表示側の列順変更に強い）
  var buckets = {}; // YYYY-MM -> rows[]
  var skipped = 0;
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var d = parseDate_(row[dateIdx]);
    if (!d) { skipped++; continue; }
    var diffMonths = (d.getFullYear() - started.getFullYear()) * 12 + (d.getMonth() - started.getMonth());
    if (diffMonths < -INCLUDE_MONTHS_BACK || diffMonths > INCLUDE_MONTHS_FORWARD) { skipped++; continue; }
    var key = Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM');
    var o = {};
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      var v = row[c];
      o[headers[c]] = (v instanceof Date) ? Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM-dd') : (v == null ? '' : String(v));
    }
    (buckets[key] = buckets[key] || []).push(o);
  }

  // 月順にシャード書き出し（大きければ -p2, -p3… に分割）
  var index = { generatedAt: started.toISOString(), source: LITE_TAB, shards: [], totalRows: 0, skippedRows: skipped };
  Object.keys(buckets).sort().forEach(function (month) {
    var rows = buckets[month];
    var name = 'mart-' + month + '.json';
    var payload = JSON.stringify({ month: month, rows: rows });
    var parts = splitPayload_(payload, rows);
    var written = [];
    parts.forEach(function (part, i) {
      var fname = parts.length > 1 ? ('mart-' + month + '-p' + (i + 1) + '.json') : name;
      var blob = Utilities.newBlob(part.json, 'application/json', fname);
      writeFile_(folder, blob);
      var sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, part.json)
        .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
      index.shards.push({ file: fname, month: month, part: i + 1, parts: parts.length, count: part.count, bytes: part.json.length, sha256: sha });
      index.totalRows += part.count;
      written.push(fname);
    });
  });

  var indexJson = JSON.stringify(index, null, 2);
  writeFile_(folder, Utilities.newBlob(indexJson, 'application/json', 'index.json'));

  Logger.log('mart生成完了: shards=%d totalRows=%d skipped=%d folder=%s', index.shards.length, index.totalRows, skipped, folder.getUrl());
  return { ok: true, shards: index.shards.length, totalRows: index.totalRows, skipped: skipped, folder: folder.getUrl() };
}

function splitPayload_(payloadJson, rows) {
  if (payloadJson.length <= MAX_SHARD_BYTES) return [{ json: payloadJson, count: rows.length }];
  // 行分割で再構成（ヘッダ部は小さいので rows 単位で切る）
  var out = [], buf = [], bufBytes = 0, LIMIT = MAX_SHARD_BYTES - 2048;
  var rowsKey = payloadJson.indexOf('"rows"');
  var prefix = payloadJson.slice(0, payloadJson.indexOf('[', rowsKey) + 1); // {"month":"YYYY-MM","rows":[
  for (var i = 0; i < rows.length; i++) {
    var line = JSON.stringify(rows[i]);
    var add = line.length + (buf.length ? 1 : 0);
    if (bufBytes + add > LIMIT && buf.length) {
      out.push({ json: prefix + buf.join(',') + ']}', count: buf.length });
      buf = []; bufBytes = 0;
    }
    buf.push(line); bufBytes += add;
  }
  if (buf.length) out.push({ json: prefix + buf.join(',') + ']}', count: buf.length });
  return out;
}

function getOrCreateFolder_(props) {
  var id = props.getProperty('MART_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName('KansaiEventGuide-mart');
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder('KansaiEventGuide-mart');
  props.setProperty('MART_FOLDER_ID', folder.getId());
  return folder;
}

function writeFile_(folder, blob) {
  var name = blob.getName();
  var it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true); // 同名は上書き（古いシャードを残さない）
  folder.createFile(blob);
}

function findCol_(headers, names) {
  var lower = headers.map(function (h) { return h.toLowerCase(); });
  for (var i = 0; i < names.length; i++) {
    var idx = lower.indexOf(names[i].toLowerCase());
    if (idx >= 0) return idx;
  }
  return -1;
}

function guessDateCol_(headers, firstRow) {
  for (var c = 0; c < firstRow.length; c++) {
    var v = firstRow[c];
    if (v instanceof Date) return c;
    if (parseDate_(v)) return c;
  }
  return -1;
}

function parseDate_(v) {
  if (!v && v !== 0) return null;
  if (v instanceof Date && !isNaN(v)) return v;
  var s = String(v).trim();
  var m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (m) {
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d) ? null : d;
  }
  var d2 = new Date(s);
  return isNaN(d2) ? null : d2;
}
