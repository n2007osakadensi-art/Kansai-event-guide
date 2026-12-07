// version: 2026-12-08a
/**
 * kg-related.gs — 関連イベントの不足を自動で見つけてキューに積む
 *
 * 目的（2026-12-07、Kota の指示）:
 * 1件の公演を直しても、同じシリーズ・同じ会場の他の開催に同じ不足
 * （画像なし・詳細なし・出演者なし）が残る事故が続いた。Muse が
 * 都度「横展開」で拾う仕組みを、GAS の常時巡回に置き換える。
 * 外部AIはこのキューを見て一次情報で補完提出し、直れば自動で閉じる。
 *
 * 仕組み:
 * - イベントを「タイトルの幹（vol.・第N回・日付・括弧書きを除いた形）
 *   ＋会場」でシリーズにまとめる
 * - シリーズ内に「持っている公演」と「持っていない公演」が混在する
 *   項目（画像／詳細／出演者）だけを不足として検出する。全公演が
 *   持っていない項目は検出しない（シリーズ全体の性質かもしれないため）
 * - 検出結果は「関連キュー」タブへ: 状態／対象イベントID／イベント名／
 *   開催日／会場／不足種別／参考イベントID／参考画像URL／検出日時／対応メモ
 * - 次回巡回で不足が解消していれば、その行は自動で「完了」になる。
 *   イベント自体が無くなっていれば「対象外」になる
 * - 新規に積んだときだけ更新履歴へ件数を残す
 *
 * 外部AIへの注意（提出仕様書にも記載）:
 * - 参考画像URLは「その回の公式画像を探す手がかり」であって、そのまま
 *   コピーしてよいものではない。回ごとにフライヤーが違うのが普通。
 *   その回に公式が使っている画像を一次情報で確認して提出すること
 *
 * セットアップ: kgSetupRelated() を1回実行すると30分間隔で巡回する。
 * 前提: 同じ Apps Script プロジェクト内に kg-intake.gs 等があり、
 * kgPublicSs_ / headerIndex / logChange_ / nowLabel_ を共有する。
 */

var KG_REL_QUEUE_SHEET = '関連キュー';
var KG_REL_MAX_NEW_PER_RUN = 100;

function kgSetupRelated() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'kgScanRelated') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('kgScanRelated').timeBased().everyMinutes(30).create();
}

function kgRelStem_(t) {
  var s = String(t || '');
  s = s.replace(/(vol\.?|VOL\.?|Vol\.?)\s*\d+/g, '');
  s = s.replace(/第\d+回/g, '');
  s = s.replace(/\d{4}年\d{1,2}月\d{1,2}日/g, '');
  s = s.replace(/（[^）]*）/g, '');
  s = s.replace(/\([^)]*\)/g, '');
  s = s.replace(/[\s　・:：!！?？~〜\-―#＃0-9０-９]/g, '');
  return s;
}

function kgRelDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM-dd');
  }
  return String(v || '').slice(0, 10);
}

function kgScanRelated() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    var ss = kgPublicSs_();
    var eventsSheet = ss.getSheetByName('events');
    var imagesSheet = ss.getSheetByName('events_images');
    if (!eventsSheet) return;
    var head = headerIndex(eventsSheet);
    var data = eventsSheet.getDataRange().getValues();

    var imgIds = {};
    var imgFirst = {};
    if (imagesSheet) {
      var idata = imagesSheet.getDataRange().getValues();
      for (var i = 1; i < idata.length; i++) {
        var iid = String(idata[i][0] || '').trim();
        if (!iid) continue;
        try {
          var arr = JSON.parse(String(idata[i][2] || '[]'));
          var clean = (arr || []).filter(function (x) { return !!String(x || '').trim(); });
          // 空配列・壊れた行は「画像あり」と数えない（不足の検出漏れになる）
          if (clean.length) { imgIds[iid] = true; imgFirst[iid] = String(clean[0]); }
        } catch (e) { /* 壊れた行は無視 */ }
      }
    }

    // イベントを読み、シリーズにまとめる
    var byId = {};
    var groups = {};
    for (var r = 1; r < data.length; r++) {
      var id = String(data[r][head['id']] || '').trim();
      if (!id) continue;
      var ev = {
        id: id,
        title: String(data[r][head['title']] || ''),
        date: kgRelDate_(data[r][head['date']]),
        venue: String(data[r][head['venue']] || ''),
        hasImage: !!(String(data[r][head['imageUrl']] || '').trim() || imgIds[id]),
        imageUrl: String(data[r][head['imageUrl']] || '').trim() || imgFirst[id] || '',
        hasDesc: !!String(data[r][head['description']] || '').trim(),
        hasPerf: !!String(data[r][head['performers']] || '').trim()
      };
      byId[id] = ev;
      var key = kgRelStem_(ev.title) + '|' + ev.venue;
      if (!groups[key]) groups[key] = [];
      groups[key].push(ev);
    }

    // 不足の検出: 種別ごとに「持っている公演が1件以上ある」シリーズだけ
    var gaps = {}; // id|種別 -> {ev, kind, refId, refImg}
    Object.keys(groups).forEach(function (key) {
      var evs = groups[key];
      if (evs.length < 2) return;
      var kinds = [
        { kind: '画像', has: 'hasImage' },
        { kind: '詳細', has: 'hasDesc' },
        { kind: '出演者', has: 'hasPerf' }
      ];
      kinds.forEach(function (k) {
        var rich = null;
        for (var j = 0; j < evs.length; j++) if (evs[j][k.has]) { rich = evs[j]; break; }
        if (!rich) return;
        for (var j = 0; j < evs.length; j++) {
          if (!evs[j][k.has]) {
            gaps[evs[j].id + '|' + k.kind] = {
              ev: evs[j], kind: k.kind,
              refId: rich.id, refImg: k.kind === '画像' ? rich.imageUrl : ''
            };
          }
        }
      });
    });

    // キューを用意し、既存行と突き合わせる
    var q = ss.getSheetByName(KG_REL_QUEUE_SHEET);
    if (!q) {
      q = ss.insertSheet(KG_REL_QUEUE_SHEET);
      q.appendRow(['状態', '対象イベントID', 'イベント名', '開催日', '会場', '不足種別', '参考イベントID', '参考画像URL', '検出日時', '対応メモ']);
    }
    var qdata = q.getDataRange().getValues();
    var openKeys = {};
    for (var i = 1; i < qdata.length; i++) {
      var state = String(qdata[i][0] || '');
      var qid = String(qdata[i][1] || '').trim();
      var qkind = String(qdata[i][5] || '');
      if (!qid) continue;
      if (state === '未対応' || state === '対応中') {
        var gk = qid + '|' + qkind;
        openKeys[gk] = true;
        // 対応メモは人手の記録を消さないよう追記にする
        var prevMemo = String(qdata[i][9] || '');
        var memoPrefix = (prevMemo ? prevMemo + ' ／ ' : '');
        if (!byId[qid]) {
          q.getRange(i + 1, 1).setValue('対象外');
          q.getRange(i + 1, 10).setValue(memoPrefix + nowLabel_() + ' イベントが見つからないため自動で対象外');
        } else if (!gaps[gk]) {
          // 完了にするのは、対象公演自身がその項目を持つようになったときだけ。
          // 参考側が消えてシリーズが崩れた等、検出条件から外れただけの場合は閉じない
          var evq = byId[qid];
          var resolved = (qkind === '画像' && evq.hasImage) ||
                         (qkind === '詳細' && evq.hasDesc) ||
                         (qkind === '出演者' && evq.hasPerf);
          if (resolved) {
            q.getRange(i + 1, 1).setValue('完了');
            q.getRange(i + 1, 10).setValue(memoPrefix + nowLabel_() + ' 不足の解消を確認したため自動で完了');
          }
        }
      }
    }

    // 新規分を開催日順に積む
    var fresh = Object.keys(gaps).filter(function (k) { return !openKeys[k]; });
    fresh.sort(function (a, b) {
      var da = gaps[a].ev.date, db = gaps[b].ev.date;
      return da < db ? -1 : da > db ? 1 : 0;
    });
    var added = 0;
    for (var i = 0; i < fresh.length && added < KG_REL_MAX_NEW_PER_RUN; i++) {
      var g = gaps[fresh[i]];
      q.appendRow(['未対応', g.ev.id, g.ev.title, g.ev.date, g.ev.venue, g.kind, g.refId, g.refImg, nowLabel_(), '']);
      added++;
    }
    if (added > 0) {
      logChange_(ss, '関連キュー', 'kg-related', '検出', '', '', '関連イベントの不足を ' + added + ' 件キューへ追加');
    }
  } finally {
    lock.releaseLock();
  }
}
