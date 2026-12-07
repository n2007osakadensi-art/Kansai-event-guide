// version: 2026-12-08a
/**
 * 関西イベントガイド: プロフィールの提出反映（Apps Script）
 *
 * 役割: 外部AI等が「プロフィール提出」タブへ書いた、アーティスト／会場／
 * 主催者プロフィールの更新と新規作成を、Claude を介さずに
 * artists / venues / organizers タブの json へ反映する。
 * kg-intake.gs / kg-editor.gs と同じ Apps Script プロジェクトに貼ること
 * （kgPublicSs_ / headerIndex / logChange_ / nowLabel_ を共有する）。
 *
 * プロフィール提出タブの列:
 *   A=処理状況（空欄が未処理。処理側が書く） / B=種別（アーティスト／会場／
 *   主催者） / C=正式名 / D=説明 / E=公式サイト / F=X / G=Instagram /
 *   H=TikTok / I=別名（「、」区切り） / J=カテゴリ / K=住所 / L=アクセス /
 *   M=定員 / N=営業時間 / O=根拠URL（一次情報。必須） / P=記入者 /
 *   Q=記入日時 / R=処理メモ（処理側が書く）
 *
 * 反映ルール:
 * - 種別・正式名・根拠URL が揃っていない行は「保留」にし、理由を書く
 * - 正式名のプロフィールが対象タブに無い場合は新規作成する（2026-12-07 追加）。
 *   会場は住所（関西6府県始まり）と正式名の「（市区町村）」からエリア・
 *   都道府県を引ける場合のみ。作成に足る項目が無ければ「保留」
 * - 空欄の項目は変更しない。値がある項目だけを json の対応キーへ書く
 *   （キー定義は write_profiles.py の正本に合わせる）
 * - 別名は置き換えず、未登録のものだけを追加する（削除はしない）
 * - 変更が1つも無ければ「反映済み（変更なし）」
 * - 反映した項目は json 内の _se マーカー（シート側編集の記録）に残す。
 *   シート同期（write_profiles.py）は _se のある項目を上書きせず保持する
 *   ため、スペース版からの同期で編集が消えることはない。スペース版側へ
 *   取り込む場合は _se を見て逆反映の対象にする
 * - 結果は「更新履歴」タブへ記録する
 *
 * 設置方法:
 * 1. kg-intake.gs と同じプロジェクトに、このファイルの内容を新しいファイルとして貼る
 * 2. kgSetupProfiles() を1回実行する（10分ごとの自動実行トリガーが作られる）
 */

// ===== 設置 =====
function kgSetupProfiles() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgProcessProfiles') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgProcessProfiles').timeBased().everyMinutes(10).create();
}

var KG_PROFILE_KINDS_ = {
  'アーティスト': { tab: 'artists', fields: { '説明': 'p', '公式サイト': 'w', 'X': 'x', 'Instagram': 'i', 'TikTok': 't', 'カテゴリ': 'c' } },
  'artist': { tab: 'artists', fields: { '説明': 'p', '公式サイト': 'w', 'X': 'x', 'Instagram': 'i', 'TikTok': 't', 'カテゴリ': 'c' } },
  '会場': { tab: 'venues', fields: { '説明': 'sm', '公式サイト': 'ws', 'X': 'x', 'Instagram': 'ig', '住所': 'ad', 'アクセス': 'ac', '定員': 'cp', '営業時間': 'hr' } },
  'venue': { tab: 'venues', fields: { '説明': 'sm', '公式サイト': 'ws', 'X': 'x', 'Instagram': 'ig', '住所': 'ad', 'アクセス': 'ac', '定員': 'cp', '営業時間': 'hr' } },
  '主催者': { tab: 'organizers', fields: { '説明': 'p', '公式サイト': 'w', 'X': 'x', 'Instagram': 'i', 'カテゴリ': 'c' } },
  'organizer': { tab: 'organizers', fields: { '説明': 'p', '公式サイト': 'w', 'X': 'x', 'Instagram': 'i', 'カテゴリ': 'c' } }
};

function kgProcessProfiles() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = kgPublicSs_();
    var sub = ss.getSheetByName('プロフィール提出');
    if (!sub) return;
    var head = headerIndex(sub);
    if (head['正式名'] == null || head['種別'] == null) return;
    var data = sub.getDataRange().getValues();
    // タブごとのプロフィール索引（名前 -> {row: データ行index, obj: json}）は遅延構築
    var tabCache = {};
    function tabIndex_(tabName) {
      if (tabCache[tabName]) return tabCache[tabName];
      var sh = ss.getSheetByName(tabName);
      var idx = {};
      if (sh) {
        var vals = sh.getDataRange().getValues();
        for (var r = 1; r < vals.length; r++) {
          var nm = String(vals[r][0] || '').trim();
          if (!nm) continue;
          var obj = null;
          try { obj = JSON.parse(String(vals[r][1] || '{}')) || {}; } catch (e) { obj = null; }
          idx[nm] = { row: r, obj: obj, sheet: sh };
        }
      }
      tabCache[tabName] = idx;
      return idx;
    }
    var done = 0;
    for (var i = 1; i < data.length && done < 20; i++) {
      if (String(data[i][head['処理状況']] || '').trim() !== '') continue;
      done++;
      var rowNum = i + 1;
      var kindLabel = String(data[i][head['種別']] || '').trim();
      var name = String(data[i][head['正式名']] || '').trim();
      var evidence = head['根拠URL'] != null ? String(data[i][head['根拠URL']] || '').trim() : '';
      var who = head['記入者'] != null ? String(data[i][head['記入者']] || '').trim() : '';
      try {
        var kindDef = KG_PROFILE_KINDS_[kindLabel];
        if (!kindDef) {
          kgProfileResult_(sub, rowNum, head, '保留', '種別「' + kindLabel + '」が不正（アーティスト／会場／主催者のいずれか）');
          continue;
        }
        if (!name) {
          kgProfileResult_(sub, rowNum, head, '保留', '正式名が無い');
          continue;
        }
        if (!evidence) {
          kgProfileResult_(sub, rowNum, head, '保留', '根拠URLが無い（一次情報のURLが必須）');
          continue;
        }
        var idx = tabIndex_(kindDef.tab);
        var rec = idx[name];
        var isNew = false;
        if (!rec) {
          // 新規作成（2026-12-07 追加）: 根拠URL必須は上で確認済み。
          // 会場は、住所（都道府県始まり）と正式名の「（市区町村）」から
          // エリア・都道府県を引ける場合のみ作る（引けない場合は保留）
          var newObj = {};
          if (kindDef.tab === 'venues') {
            var addr0 = head['住所'] != null ? String(data[i][head['住所']] || '').trim() : '';
            addr0 = addr0.replace(/^〒?\s*\d{3}-\d{4}\s*/, '');
            var pm = addr0.match(/^(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)/);
            var areaM = name.match(/（([^（）]+)）\s*$/);
            if (!pm || !areaM) {
              kgProfileResult_(sub, rowNum, head, '保留', '会場の新規作成には、関西6府県から始まる住所と「名前（市区町村）」形式の正式名が必要');
              continue;
            }
            newObj['ar'] = areaM[1];
            newObj['pr'] = pm[1].replace(/(府|県)$/, '');
            newObj['n'] = name.replace(/（[^（）]+）\s*$/, '').trim();
          }
          var tsh = ss.getSheetByName(kindDef.tab);
          if (!tsh) {
            kgProfileResult_(sub, rowNum, head, '保留', kindDef.tab + ' タブが無い');
            continue;
          }
          tsh.appendRow([name, JSON.stringify(newObj)]);
          rec = { row: tsh.getLastRow() - 1, obj: newObj, sheet: tsh };
          idx[name] = rec;
          isNew = true;
        }
        if (rec.obj == null) {
          kgProfileResult_(sub, rowNum, head, '保留', 'プロフィール「' + name + '」の json が壊れている');
          continue;
        }
        var obj = rec.obj;
        var applied = [];
        var appliedKeys = [];
        for (var label in kindDef.fields) {
          if (head[label] == null) continue;
          var val = String(data[i][head[label]] || '').trim();
          if (!val) continue;
          var jk = kindDef.fields[label];
          if (String(obj[jk] || '') !== val) { obj[jk] = val; applied.push(label); appliedKeys.push(jk); }
        }
        // 別名は追加のみ（削除しない）。json では配列で保持する
        if (head['別名'] != null) {
          var aliasText = String(data[i][head['別名']] || '').trim();
          if (aliasText) {
            var cur = obj['al'];
            var arr = [];
            if (Object.prototype.toString.call(cur) === '[object Array]') arr = cur.slice();
            else if (cur) arr = [String(cur)];
            var addedAlias = [];
            aliasText.split(/[、,]/).forEach(function (w) {
              w = String(w || '').trim();
              if (w && arr.indexOf(w) < 0) { arr.push(w); addedAlias.push(w); }
            });
            if (addedAlias.length) {
              obj['al'] = arr;
              applied.push('別名（' + addedAlias.join('、') + ' を追加）');
              appliedKeys.push('al');
            }
          }
        }
        if (!applied.length) {
          if (isNew) {
            // 中身の無い新規行は作らない（追加した行を取り消して保留にする）
            rec.sheet.deleteRow(rec.row + 1);
            delete idx[name];
            kgProfileResult_(sub, rowNum, head, '保留', '新規作成に足る項目（説明・公式サイト・カテゴリ等）が無い');
            continue;
          }
          kgProfileResult_(sub, rowNum, head, '反映済み（変更なし）', '提出内容が既存の登録と同一');
          continue;
        }
        // シート側編集マーカー: 同期（write_profiles.py）が保持すべき項目を記録
        var se = (obj['_se'] && typeof obj['_se'] === 'object') ? obj['_se'] : { f: [] };
        var fset = {};
        (se.f || []).forEach(function (k) { fset[k] = true; });
        appliedKeys.forEach(function (k) { fset[k] = true; });
        se.f = Object.keys(fset);
        if (isNew && kindDef.tab === 'venues') {
          ['ar', 'pr', 'n'].forEach(function (k) { if (se.f.indexOf(k) < 0) se.f.push(k); });
        }
        se.at = nowLabel_();
        obj['_se'] = se;
        rec.sheet.getRange(rec.row + 1, 2).setValue(JSON.stringify(obj));
        if (typeof logChange_ === 'function') {
          logChange_(ss, 'プロフィール提出', who, isNew ? 'プロフィール新規作成' : 'プロフィール更新', '', name, applied.join('・') + (isNew ? ' を新規作成' : ' を更新'));
        }
        kgProfileResult_(sub, rowNum, head, isNew ? '新規作成' : '反映済み', applied.join('・') + (isNew ? ' で新規作成' : ' を更新'));
      } catch (e) {
        kgProfileResult_(sub, rowNum, head, '保留', '処理中にエラー: ' + (e && e.message ? e.message : e));
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function kgProfileResult_(sh, rowNum, head, status, memo) {
  if (head['処理状況'] != null) sh.getRange(rowNum, head['処理状況'] + 1).setValue(status);
  if (head['処理メモ'] != null) {
    sh.getRange(rowNum, head['処理メモ'] + 1).setValue(nowLabel_() + ' Apps Script処理: ' + memo);
  }
}
