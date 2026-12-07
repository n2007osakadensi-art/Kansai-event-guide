/**
 * 関西イベントガイド: 検索辞書の提出反映（Apps Script）
 *
 * 役割: 外部AI等が「辞書提出」タブへ書いた検索辞書の追加（別名・表記ゆれ・
 * 読み）を、Claude を介さずに「検索辞書」タブへ反映する。kg-intake.gs /
 * kg-editor.gs と同じ Apps Script プロジェクトに貼ること
 * （kgPublicSs_ / headerIndex / logChange_ を共有する）。
 *
 * 辞書提出タブの列:
 *   A=処理状況（空欄が未処理。処理側が書く） / B=正式名 / C=種別
 *   （アーティスト・会場・主催者など） / D=検索ワード（「、」区切り）
 *   E=出典メモ（根拠の説明） / F=メモ / G=記入者 / H=記入日時 / I=処理メモ
 *
 * 反映ルール:
 * - 正式名・種別・検索ワードが揃っていない行は「保留」にし、理由を書く
 * - 検索辞書に同じ（正式名・種別）の行が既にある場合、未登録のワードだけを
 *   出典「外部AI」の行へ寄せる（ガイド由来の行は書き換えない）
 * - 全ワードが登録済みなら「反映済み（追加なし）」
 * - 出典「外部AI」の行は、シート同期（write_sheets.py）でも保持される
 *   （2026-12-06 に保持対象へ追加済み）
 * - サイトは読み込み時に検索辞書タブを上書きマージするため、反映は
 *   次回の読み込みから検索に効く
 *
 * 設置方法:
 * 1. kg-intake.gs と同じプロジェクトに、このファイルの内容を新しいファイルとして貼る
 * 2. kgSetupDict() を1回実行する（10分ごとの自動実行トリガーが作られる）
 */

// ===== 設置 =====
function kgSetupDict() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgProcessDict') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgProcessDict').timeBased().everyMinutes(10).create();
}

function kgProcessDict() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = kgPublicSs_();
    var sub = ss.getSheetByName('辞書提出');
    if (!sub) return;
    var head = headerIndex(sub);
    if (head['正式名'] == null || head['検索ワード'] == null) return;
    var dict = ss.getSheetByName('検索辞書');
    if (!dict) return;
    var dHead = headerIndex(dict);
    var dData = dict.getDataRange().getValues();
    // （正式名|種別） -> {words: {ワード: true}, extRow: 外部AI行のデータ行index（0始まり）}
    var byKey = {};
    for (var r = 1; r < dData.length; r++) {
      var f = String(dData[r][dHead['正式名']] || '').trim();
      var k = String(dData[r][dHead['種別']] || '').trim();
      if (!f) continue;
      var key = f + '|' + k;
      if (!byKey[key]) byKey[key] = { words: {}, extRow: -1 };
      splitDictWords_(dData[r][dHead['検索ワード']]).forEach(function (w) { byKey[key].words[w] = true; });
      if (String(dData[r][dHead['出典']] || '').trim() === '外部AI') byKey[key].extRow = r;
    }
    var data = sub.getDataRange().getValues();
    var done = 0;
    for (var i = 1; i < data.length && done < 20; i++) {
      if (String(data[i][head['処理状況']] || '').trim() !== '') continue;
      done++;
      var rowNum = i + 1;
      var formal = String(data[i][head['正式名']] || '').trim();
      var kind = head['種別'] != null ? String(data[i][head['種別']] || '').trim() : '';
      var words = splitDictWords_(data[i][head['検索ワード']]);
      var memo = head['メモ'] != null ? String(data[i][head['メモ']] || '').trim() : '';
      var who = head['記入者'] != null ? String(data[i][head['記入者']] || '').trim() : '';
      try {
        if (!formal || !kind || !words.length) {
          setDictResult_(sub, rowNum, head, '保留', '正式名・種別・検索ワードのいずれかが不足');
          continue;
        }
        var key2 = formal + '|' + kind;
        var entry = byKey[key2] || { words: {}, extRow: -1 };
        var fresh = words.filter(function (w) { return !entry.words[w]; });
        if (!fresh.length) {
          setDictResult_(sub, rowNum, head, '反映済み', '追加なし（全ワード登録済み）');
          continue;
        }
        if (entry.extRow >= 0) {
          var cur = splitDictWords_(dData[entry.extRow][dHead['検索ワード']]);
          var merged = cur.concat(fresh.filter(function (w) { return cur.indexOf(w) < 0; }));
          dict.getRange(entry.extRow + 1, dHead['検索ワード'] + 1).setValue(merged.join('、'));
        } else {
          dict.appendRow([formal, kind, fresh.join('、'), '外部AI', memo]);
          entry.extRow = dict.getLastRow() - 1;
          dData.push([formal, kind, fresh.join('、'), '外部AI', memo]);
        }
        fresh.forEach(function (w) { entry.words[w] = true; });
        byKey[key2] = entry;
        logChange_(ss, '辞書提出', who, '辞書追加', '', formal, '検索ワード ' + fresh.length + ' 件を追加: ' + fresh.join('、'));
        setDictResult_(sub, rowNum, head, '反映済み', '検索ワード ' + fresh.length + ' 件を追加');
      } catch (e) {
        setDictResult_(sub, rowNum, head, '保留', '処理エラー: ' + e.message);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function splitDictWords_(cell) {
  var out = [];
  String(cell || '').replace(/,/g, '、').split('、').forEach(function (p) {
    var w = String(p).trim();
    if (w && out.indexOf(w) < 0) out.push(w);
  });
  return out;
}

function setDictResult_(sh, rowNum, head, status, memo) {
  if (head['処理状況'] != null) sh.getRange(rowNum, head['処理状況'] + 1).setValue(status);
  if (head['処理メモ'] != null) {
    var label = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm') + ' Apps Script処理: ' + memo;
    sh.getRange(rowNum, head['処理メモ'] + 1).setValue(label);
  }
}
