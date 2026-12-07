// version: 2026-12-08b
/**
 * 関西イベントガイド: 直近14日以内の不備イベント自動抽出＆一括テスト実行（Apps Script・単体動作対応版）
 * 対象ファイル名: kg-audit.gs（新規作成して貼り付け、kgSetupAudit() を1回実行）
 *
 * 2026-12-07 Gemini 作成。リポジトリへ取り込み済み。
 * - kgBuildAuditQueue: 毎日5時に、今日から14日以内のイベントのうち
 *   時刻・料金・出演者・詳細・画像に不足があるものを「要対応キュー」
 *   タブへ全件書き直す（外部AIが補完作業の対象を拾うための台帳）
 * - kgRunAllNow: 外部AI入力・辞書提出・要対応キューをまとめて即時実行
 */

var KG_AUDIT_PUBLIC_SS_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';

function kgAuditSs_() {
  if (typeof kgPublicSs_ === 'function') return kgPublicSs_();
  try { var ss = SpreadsheetApp.openById(KG_AUDIT_PUBLIC_SS_ID); if (ss) return ss; } catch (e) {}
  return SpreadsheetApp.getActiveSpreadsheet();
}

function kgAuditHeaderIndex_(sheet) {
  if (typeof headerIndex === 'function') return headerIndex(sheet);
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var idx = {};
  for (var i = 0; i < head.length; i++) idx[String(head[i]).trim()] = i;
  return idx;
}

function kgSetupAudit() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgBuildAuditQueue') return;
  }
  ScriptApp.newTrigger('kgBuildAuditQueue').timeBased().everyDays(1).atHour(5).create();
}

// 1回実行で 外部AI入力・辞書提出・人気集計・要対応キュー をまとめて即時テスト実行する
function kgRunAllNow() {
  if (typeof kgPromoteIntake === 'function') kgPromoteIntake();
  if (typeof kgProcessDict === 'function') kgProcessDict();
  // 全提出レーンを1回の手動実行でまとめて動かす（2026-12-08 拡張）。
  // 1レーンの失敗で後続を止めないよう、各レーンを個別に try/catch する
  if (typeof kgProcessProfiles === 'function') { try { kgProcessProfiles(); } catch (e) { Logger.log('profiles skip: ' + e.message); } }
  if (typeof kgProcessProfileImages === 'function') { try { kgProcessProfileImages(); } catch (e) { Logger.log('profileImages skip: ' + e.message); } }
  if (typeof kgScanRelated === 'function') { try { kgScanRelated(); } catch (e) { Logger.log('related skip: ' + e.message); } }
  // 集計の失敗（アカウントシートの権限等）で監査まで止めない
  if (typeof kgAggregateUsage === 'function') { try { kgAggregateUsage(); } catch (e) { Logger.log('aggregate skip: ' + e.message); } }
  kgBuildAuditQueue();
}

// 公式ページに画像（og:image / twitter:image）があるかを軽く確認する。
// 監査1回あたりの取得上限つき（重くしないため）
var OG_MAX = 25;
var ogChecked = 0;
function kgPageHasImage_(url) {
  ogChecked++;
  try {
    var resp = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true, followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }
    });
    if (resp.getResponseCode() !== 200) return false;
    var html = resp.getContentText().slice(0, 60000);
    return /property=["']og:image["']/i.test(html) || /name=["']twitter:image["']/i.test(html);
  } catch (e) { return false; }
}

function kgBuildAuditQueue() {
  ogChecked = 0;
  var ss = kgAuditSs_();
  var evSheet = ss.getSheetByName('events');
  if (!evSheet) return;
  var qSheet = ss.getSheetByName('要対応キュー') || ss.insertSheet('要対応キュー');
  var head = kgAuditHeaderIndex_(evSheet);
  var data = evSheet.getDataRange().getValues();

  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var limit = new Date(today.getTime() + 14 * 86400000);

  var items = [];
  for (var r = 1; r < data.length; r++) {
    var rawD = data[r][head['date']];
    var dt = rawD instanceof Date ? rawD : new Date(String(rawD || '').replace(/\//g, '-'));
    if (isNaN(dt.getTime())) continue;
    // 文字列日付は UTC 解釈になるため、JST の暦日にそろえてから範囲比較する
    // （そろえないと14日目の公演がセルの型によって落ちる）
    var dtDay = new Date(Utilities.formatDate(dt, 'Asia/Tokyo', 'yyyy/MM/dd'));
    if (dtDay < today || dtDay > limit) continue;

    var title = String(data[r][head['title']] || '');
    if (/来店|キコーナ|マルハン|メガフェイス/.test(title)) continue;

    var gaps = [];
    var tl = String(data[r][head['timeLabel']] || '').trim();
    var pr = String(data[r][head['price']] || '').trim();
    var pf = String(data[r][head['performers']] || '').trim();
    var ds = String(data[r][head['description']] || '').trim();
    var im = String(data[r][head['imageUrl']] || '').trim();
    if (!tl || /要確認/.test(tl)) gaps.push('時刻');
    if (!pr || /要確認|不明/.test(pr)) gaps.push('料金');
    var pfNone = String(data[r][head['performersNone']] || '').trim().toUpperCase() === 'TRUE';
    if (!pf && !pfNone) gaps.push('出演者');
    if (!ds) gaps.push('詳細');
    else if (ds.length < 100) gaps.push('詳細（薄い）');
    var imgGap = false;
    if (!im) { gaps.push('画像'); imgGap = true; }
    if (!gaps.length) continue;

    // 「詳細（薄い）」だけの行は後ろへ（空欄などのハードな不足を先に処理するため）
    var hard = gaps.some(function (g) { return g !== '詳細（薄い）'; }) ? 0 : 1;
    items.push({
      t: dtDay.getTime(), hard: hard, imgGap: imgGap,
      lw: String(data[r][head['linkWeb']] || '').trim(),
      row: [
        Utilities.formatDate(dt, 'Asia/Tokyo', 'yyyy-MM-dd'),
        String(data[r][head['id']] || ''),
        title,
        String(data[r][head['venue']] || ''),
        gaps.join('・'),
        String(data[r][head['linkWeb']] || ''),
        String(data[r][head['linkTicket']] || '')
      ]
    });
  }
  items.sort(function (a, b) { return (a.t - b.t) || (a.hard - b.hard); });
  // 公式ページに画像があるのに未掲載なら「取得漏れ」として区別する
  // （画像が本当に無い公演とは対応が違うため。2026-12-07 追加）。
  // 取得は開催日順に上限まで（シートの並び順だと近い公演が漏れる）
  items.forEach(function (it) {
    if (!it.imgGap || !it.lw || ogChecked >= OG_MAX) return;
    if (kgPageHasImage_(it.lw)) it.row[4] = it.row[4].replace('画像', '画像（公式ページに画像あり）');
  });
  var out = [['開催日', 'イベントID', 'イベント名', '会場', '不足項目', '公式リンク', 'チケットリンク']];
  items.forEach(function (it) { out.push(it.row); });
  // 消すのは A:G の範囲だけ（H列以降の人手メモは残す）
  var lastRowQ = Math.max(qSheet.getLastRow(), 1);
  qSheet.getRange(1, 1, lastRowQ, 7).clearContent();
  qSheet.getRange(1, 1, out.length, out[0].length).setValues(out);
}
