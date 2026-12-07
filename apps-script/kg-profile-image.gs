// version: 2026-12-08a
/**
 * 関西イベントガイド: プロフィール画像の反映（Apps Script）
 *
 * 役割: プロフィール（アーティスト／会場／メンバー）の画像URLを、
 * Claude を介さずにシートへ反映する。kg-intake.gs / kg-editor.gs と同じ
 * Apps Script プロジェクトに貼ること（kgPublicSs_ / headerIndex /
 * splitUrls / logChange_ / setEditorStatus_ を共有する）。
 *
 * 仕様の正本は guide-docs/specs/profile-image-setting-spec-20261127.md。
 *
 * 2026-12-06 作り直し（旧版の不具合対応）:
 * - 旧版は (1) プロフィールタブの「画像列」を列名候補で探していたが、
 *   実シートの artists / venues / organizers は name / json の2列だけで
 *   画像列は存在せず、常に「反映先が特定できなかった」になっていた。
 *   (2) 画像の公開に旧 kg-intake.gs のドライブ経由の関数
 *   （kgPublishOneImage_ 等、現行の intake には存在しない）を呼んでいた。
 * - 現行方式: 提出された画像URLをそのまま使い、反映先は表示側が実際に
 *   読む「プロフィール画像」タブ（A=種別 / B=プロフィール名 /
 *   C=メンバー名 / D=画像URL / E=更新日時）に一本化する。サイトは
 *   読み込み時にこのタブを av（artist）／hi（venue）／ic（member）と
 *   して上書きマージする。このタブはシート同期（write_profiles.py）の
 *   対象外なので、シート側で書いた内容が同期で消えることもない。
 * - 主催者（organizer）はタブ仕様の種別に無いため対象外。
 *
 * 編集入力タブとの連携（kgProcessProfileImages）:
 * - 編集入力タブがある場合のみ動く（無ければ何もしない）。
 *   kg-editor.gs の kgProcessEditor が本文を適用して 状態 を
 *   「処理済み」にした行のうち、種別が artist / venue で「画像URL」列に
 *   値がある行だけを拾い、画像を反映して 状態 を
 *   「処理済み（画像対応済み）」に進める。
 * - kgProcessEditor が「保留」にした行は触らない。
 *
 * 提出タブとの連携（2026-12-07 追加）:
 * - 「プロフィール画像提出」タブの未処理行を同じ5分トリガーで処理する。
 *   これが外部AIからプロフィール画像を出すための正式な入口
 *   （従来は入力経路が無く、コードだけが存在する状態だった）。
 * - 列: A=処理状況 / B=種別（artist・venue・member。アーティスト・
 *   会場・メンバーでも可） / C=プロフィール名 / D=メンバー名 /
 *   E=画像URL（空欄は解除） / F=根拠URL（設定時は必須） / G=記入者 /
 *   H=記入日時 / I=処理メモ。タブが無ければ初回実行時に見出し付きで作る。
 *
 * 設置方法:
 * 1. kg-intake.gs と同じプロジェクトに、このファイルの内容を新しいファイルとして貼る
 * 2. kgSetupProfileImages() を1回実行する（5分ごとの自動実行トリガーが作られる）
 *
 * 未対応（推測で埋めていない部分）:
 * - mode=x / mode=instagram（公式SNSのアイコン引用）: X・Instagram の
 *   アイコンURL解決は GAS ではできない。編集入力でこの指示が来た場合は
 *   保留にし、理由を書く（解決は Claude 側の fetch_x.py / instagram CLI）
 * - mode=upload（ファイル添付）: 編集入力タブにはデータURLの置き場が
 *   無いため扱わない
 */

// ===== 設置 =====
function kgSetupProfileImages() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgProcessProfileImages') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgProcessProfileImages').timeBased().everyMinutes(5).create();
}

/**
 * プロフィール画像を1件反映する。
 * kind: 'artist' | 'venue' | 'member'
 * name: プロフィール名（member のときは所属アーティスト名）
 * field: 'avatar' | 'header' | 'icon'（記録用。反映先は種別で決まる）
 * srcUrl: 画像URL（提出されたものをそのまま使う）。空文字なら解除（clear）
 * memberName: kind='member' のときのメンバー名
 * 戻り値: {ok:true, url} または {ok:false, reason}
 */
function kgPublishProfileImage(kind, name, field, srcUrl, memberName) {
  var ss = (typeof kgPublicSs_ === 'function') ? kgPublicSs_() : SpreadsheetApp.getActiveSpreadsheet();
  return kgPublishProfileImage_(ss, kind, name, field, srcUrl, memberName || '');
}

function kgPublishProfileImage_(ss, kind, name, field, srcUrl, memberName, actor) {
  if (kind !== 'artist' && kind !== 'venue' && kind !== 'member') {
    return { ok: false, reason: '種別が不正（organizer はプロフィール画像タブの対象外）: ' + kind };
  }
  if (!name) return { ok: false, reason: 'プロフィール名が空' };
  if (kind === 'member' && !memberName) return { ok: false, reason: 'メンバー名が空' };
  srcUrl = String(srcUrl || '').trim();
  var isClear = srcUrl === '';
  if (!isClear && !/^https?:\/\//.test(srcUrl)) {
    return { ok: false, reason: '画像URLの形式が不正: ' + srcUrl };
  }
  // プロフィールが実在するか確認する（member は所属アーティストで確認）
  var tabName = kind === 'venue' ? 'venues' : 'artists';
  var sh = ss.getSheetByName(tabName);
  if (!sh) return { ok: false, reason: tabName + ' タブが見つからない' };
  var head = headerIndex(sh);
  var nameCol = head['name'];
  if (nameCol == null) return { ok: false, reason: tabName + ' の name 列が特定できない' };
  var data = sh.getDataRange().getValues();
  var found = false;
  var foundObj = null;
  var jsonCol = head['json'];
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][nameCol] || '').trim() === String(name).trim()) {
      found = true;
      if (jsonCol != null) { try { foundObj = JSON.parse(String(data[r][jsonCol] || '{}')) || {}; } catch (e) { foundObj = null; } }
      break;
    }
  }
  if (!found) return { ok: false, reason: 'プロフィール「' + name + '」が ' + tabName + ' に見つからない' };
  if (kind === 'member') {
    // メンバー名の実在も確認する（無い名前だと処理済みでも表示に永遠に結び付かない）
    var mems = (foundObj && Object.prototype.toString.call(foundObj['m']) === '[object Array]') ? foundObj['m'] : [];
    var memFound = mems.some(function (mm) { return mm && String(mm['n'] || '').trim() === String(memberName).trim(); });
    if (!memFound) return { ok: false, reason: 'メンバー「' + memberName + '」がプロフィール「' + name + '」に見つからない' };
  }

  kgProfileImageTabSet_(ss, kind, name, memberName || '', srcUrl, isClear);
  if (typeof logChange_ === 'function') {
    logChange_(ss, 'プロフィール画像', actor || 'admin', isClear ? 'プロフィール画像解除' : 'プロフィール画像',
      '', name + (memberName ? ' / ' + memberName : ''), isClear ? 'プロフィール画像タブの行を削除' : 'プロフィール画像タブへURLを設定');
  }
  return { ok: true, url: srcUrl };
}

// 「プロフィール画像」タブの upsert / 削除（A=種別 B=名前 C=メンバー名 D=URL E=更新日時）
function kgProfileImageTabSet_(ss, tabKind, name, memberName, url, isClear) {
  var sh = ss.getSheetByName('プロフィール画像');
  if (!sh) {
    sh = ss.insertSheet('プロフィール画像');
    sh.appendRow(['種別', 'プロフィール名', 'メンバー名', '画像URL', '更新日時']);
  }
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0] || '').trim() === tabKind &&
        String(data[r][1] || '').trim() === String(name).trim() &&
        String(data[r][2] || '').trim() === String(memberName || '').trim()) {
      if (isClear) { sh.deleteRow(r + 1); return; }
      sh.getRange(r + 1, 4).setValue(url);
      sh.getRange(r + 1, 5).setValue(kgDateSlash_());
      return;
    }
  }
  if (!isClear) sh.appendRow([tabKind, name, memberName || '', url, kgDateSlash_()]);
}

function kgDateSlash_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
}

// ===== 提出タブの画像指示を処理する（外部AIからの正式な入口） =====
function kgProcessProfileImageSubmissions_(ss) {
  var sh = ss.getSheetByName('プロフィール画像提出');
  if (!sh) {
    sh = ss.insertSheet('プロフィール画像提出');
    sh.appendRow(['処理状況', '種別', 'プロフィール名', 'メンバー名', '画像URL', '根拠URL', '記入者', '記入日時', '処理メモ']);
    return;
  }
  var KIND_MAP = {
    'artist': 'artist', 'アーティスト': 'artist',
    'venue': 'venue', '会場': 'venue',
    'member': 'member', 'メンバー': 'member'
  };
  var data = sh.getDataRange().getValues();
  var done = 0;
  for (var r = 1; r < data.length && done < 20; r++) {
    if (String(data[r][0] || '').trim() !== '') continue; // 処理状況が空の行だけ
    var kind = KIND_MAP[String(data[r][1] || '').trim()];
    var name = String(data[r][2] || '').trim();
    var memberName = String(data[r][3] || '').trim();
    var srcUrl = String(data[r][4] || '').trim();
    var evidence = String(data[r][5] || '').trim();
    var who = String(data[r][6] || '').trim() || '外部AI';
    var rowNum = r + 1;
    function result_(state, memo) {
      sh.getRange(rowNum, 1).setValue(state);
      var label = (typeof nowLabel_ === 'function') ? nowLabel_()
        : Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
      sh.getRange(rowNum, 9).setValue(label + ' ' + memo);
    }
    done++;
    if (!kind) { result_('保留', '種別が不正（artist / venue / member）'); continue; }
    if (!name) { result_('保留', 'プロフィール名が空'); continue; }
    if (kind === 'member' && !memberName) { result_('保留', 'メンバー名が空'); continue; }
    if (srcUrl && !/^https?:\/\//.test(srcUrl)) { result_('保留', '画像URLの形式が不正'); continue; }
    if (srcUrl && !evidence) { result_('保留', '根拠URLが無い（一次情報のURLが必須）'); continue; }
    var field = kind === 'venue' ? 'header' : (kind === 'member' ? 'icon' : 'avatar');
    var res = kgPublishProfileImage_(ss, kind, name, field, srcUrl, memberName, who);
    if (res.ok) {
      result_('処理済み', srcUrl ? 'プロフィール画像タブへ反映' : 'プロフィール画像を解除');
    } else {
      result_('保留', res.reason);
    }
  }
}

// ===== 編集入力タブの画像指示を処理する =====
function kgProcessProfileImages() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = (typeof kgPublicSs_ === 'function') ? kgPublicSs_() : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    try { kgProcessProfileImageSubmissions_(ss); } catch (e) { /* 提出処理の失敗で全体を止めない */ }
    var sh = ss.getSheetByName('編集入力');
    if (!sh) return;
    var head = headerIndex(sh);
    if (head['状態'] == null || head['種別'] == null || head['画像URL'] == null) return;
    var data = sh.getDataRange().getValues();
    var done = 0;
    for (var r = 1; r < data.length && done < 10; r++) {
      // kgProcessEditor が本文を適用し終えた行（状態=処理済み）だけを対象にする
      if (String(data[r][head['状態']] || '').trim() !== '処理済み') continue;
      var kind = String(data[r][head['種別']] || '').trim();
      if (kind !== 'artist' && kind !== 'venue') continue;
      var imgCell = String(data[r][head['画像URL']] || '').trim();
      if (!imgCell) continue;
      done++;
      var rowNum = r + 1;
      var name = head['タイトル'] != null ? String(data[r][head['タイトル']] || '').trim() : '';
      var note = head['備考'] != null ? String(data[r][head['備考']] || '').trim() : '';
      try {
        // SNSアイコン引用・添付の指示は GAS では解決できないため保留にする
        if (/(mode\s*[:=]\s*(x|instagram|upload)|Xのアイコン|Instagramのアイコン|添付)/.test(imgCell + '\n' + note)) {
          setEditorStatus_(sh, rowNum, head, '保留：SNSアイコン引用・添付は GAS では解決できない（Claude 側の解決が必要）');
          continue;
        }
        var urls = splitUrls(imgCell);
        if (!urls.length) {
          setEditorStatus_(sh, rowNum, head, '保留：画像URLとして解釈できる値が無い');
          continue;
        }
        var field = kind === 'venue' ? 'header' : 'avatar';
        var res = kgPublishProfileImage_(ss, kind, name, field, urls[0], '');
        setEditorStatus_(sh, rowNum, head, res.ok ? '処理済み（画像対応済み）' : '保留：' + res.reason);
      } catch (e) {
        setEditorStatus_(sh, rowNum, head, '保留：画像処理でエラー: ' + e.message);
      }
    }
  } finally {
    lock.releaseLock();
  }
}
