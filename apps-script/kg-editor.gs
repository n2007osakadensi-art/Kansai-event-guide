/**
 * 関西イベントガイド: 編集入力とフォーム送信の自動反映（Apps Script）
 *
 * 役割: スマホ対応版からの更新を、Claude を介さずに公開シートへ直接反映する。
 * kg-intake.gs と同じ Apps Script プロジェクトに貼ること（関数を共有する）。
 *
 * 処理する入力:
 * 1. 「編集入力」タブ（editor-gateway.gs がアプリの編集送信を書き込む先）
 *    - 種別 event: 新規登録・修正（admin のみ適用。それ以外は保留）
 *    - 種別 delete: 削除（admin のみ。タイトル・日付が現在の掲載値と一致するときだけ）
 *    - 種別 artist / venue / organizer: プロフィールの部分更新（admin のみ。
 *      名前で照合し、送られた項目だけを、列名が一致する列へ書く）
 * 2. 編集入力フォーム（Googleフォーム）の新着回答を1分ごとに確認
 *    - stamp（admin・照合つき）→「スタンプ」タブへ即時反映
 *    - delete（admin・照合つき）→ イベント行を削除
 *    - tag-add / tag-remove →「タグ」タブの件数を増減（付けた本人の分だけ外せる。
 *      状態は「タグ状態」タブに記録。NGワードは「タグNG」タブと照合）
 *    - notice（admin のみ）→「お知らせ」タブへ追加
 *    - event / artist / venue / organizer（admin のみ）→ 編集入力と同じ適用処理
 *    - 「登録しないでください」を含む送信はテストとして処理しない
 *
 * 設置方法:
 * 1. kg-intake.gs と同じプロジェクトに、このファイルの内容を新しいファイルとして貼る
 * 2. kgSetupEditor() を1回実行する（1分ごとの自動実行トリガーが作られる）
 *    初回はフォームへのアクセス許可ダイアログが出るので許可する
 *
 * 注意（Muse 側の取り込みジョブとの違い）:
 * - 非admin のイベント登録・修正・プロフィール修正は適用せず「保留」にする
 *   （裏取りは仕組み側ではできないため。admin = Kota 本人の送信は即時反映される）
 * - タグの1日上限・警告カウントなどの荒らし対策の細部は簡略化している
 *   （NG照合と本人分のみ取消可は実装済み）
 */

var KG_FORM_ID = '1u4_zvCv7lwvlvzZsbLPotIPpSXC7XEXRWN3r9AYsl0c';

// 対象は公開シート固定（2026-12-06）: どのプロジェクトに貼っても公開シートを処理する
var KG_PUBLIC_SHEET_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
function kgPublicSs_() {
  try { var ss = SpreadsheetApp.openById(KG_PUBLIC_SHEET_ID); if (ss) return ss; } catch (e) {}
  return SpreadsheetApp.getActiveSpreadsheet();
}

// ===== 設置 =====
function kgSetupEditor() {
  // 新規プロジェクトではフォーム処理の透かしを「今」に初期化する
  // （初期化しないと、初回実行で過去の全回答を再生してタグ件数や
  //   お知らせが二重に処理されてしまう）
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('kgFormLastTime')) {
    props.setProperty('kgFormLastTime', String(Date.now()));
    props.setProperty('kgFormIds', '[]');
  }
  var want = { kgProcessEditor: true, kgProcessForm: true };
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (want[triggers[i].getHandlerFunction()]) delete want[triggers[i].getHandlerFunction()];
  }
  if (want.kgProcessEditor) ScriptApp.newTrigger('kgProcessEditor').timeBased().everyMinutes(1).create();
  if (want.kgProcessForm) ScriptApp.newTrigger('kgProcessForm').timeBased().everyMinutes(1).create();
}

// ===== 編集入力タブの処理 =====
function kgProcessEditor() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = kgPublicSs_();
    var sh = ss.getSheetByName('編集入力');
    if (!sh) return;
    var head = headerIndex(sh);
    if (head['状態'] == null || head['種別'] == null) return;
    var data = sh.getDataRange().getValues();
    var done = 0;
    for (var r = 1; r < data.length && done < 20; r++) {
      var status = String(data[r][head['状態']] || '').trim();
      if (status !== '' && status !== '未処理') continue;
      done++;
      var rowNum = r + 1;
      function v(name) { return head[name] != null ? String(data[r][head[name]] || '').trim() : ''; }
      var kind = v('種別'), submitter = v('提出者');
      try {
        if (submitter !== 'admin') {
          setEditorStatus_(sh, rowNum, head, '保留：admin 以外の送信は自動適用しない');
          continue;
        }
        if (kind === 'event') {
          var fields = {
            title: v('タイトル'), date: v('日付'), dateEnd: v('終了日'), timeLabel: v('時刻ラベル'),
            venue: v('会場'), prefecture: v('府県'), area: v('エリア'), category: v('カテゴリ'),
            performers: v('出演者'), timetable: v('タイムテーブル'), price: v('料金'),
            appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'),
            priceClass: v('料金区分'), organizerName: v('主催'), linkWeb: v('公式リンク'),
            linkTicket: v('チケットリンク'), imageUrls: splitUrls(v('画像URL')),
            description: v('説明'), notes: v('備考')
          };
          var res = kgApplyEvent_(ss, fields, v('対象ID'));
          setEditorStatus_(sh, rowNum, head, res.ok ? '処理済み' : '保留：' + res.reason);
        } else if (kind === 'delete') {
          var del = kgDeleteEvent_(ss, v('対象ID'), v('タイトル'), v('日付'));
          setEditorStatus_(sh, rowNum, head, del.ok ? '削除済み' : '保留：' + del.reason);
        } else if (kind === 'artist' || kind === 'venue' || kind === 'organizer') {
          var prof = kgProfileUpsert_(ss, kind, v('タイトル'), {
            description: v('説明'), linkWeb: v('公式リンク'), notes: v('備考')
          });
          setEditorStatus_(sh, rowNum, head, prof.ok ? '処理済み' : '保留：' + prof.reason);
        } else {
          setEditorStatus_(sh, rowNum, head, '保留：未対応の種別「' + kind + '」');
        }
      } catch (e) {
        setEditorStatus_(sh, rowNum, head, '保留：自動処理でエラー: ' + e.message);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function setEditorStatus_(sh, rowNum, head, text) {
  sh.getRange(rowNum, head['状態'] + 1).setValue(text);
}

// ===== イベントの適用（新規・修正） =====
// fields: {title,date,dateEnd,timeLabel,venue,prefecture,area,category,performers,
//          timetable,price,priceClass,organizerName,linkWeb,linkTicket,imageUrls[],description,notes}
// 戻り値 {ok, id} または {ok:false, reason}
function kgApplyEvent_(ss, fields, targetIdStr) {
  var eventsSheet = ss.getSheetByName('events');
  var liteSheet = ss.getSheetByName('events_lite');
  var detailsSheet = ss.getSheetByName('events_details');
  var imagesSheet = ss.getSheetByName('events_images');
  if (!eventsSheet || !liteSheet || !detailsSheet) return { ok: false, reason: '表示用タブが見つからない' };
  var evHead = headerIndex(eventsSheet);
  var data = eventsSheet.getDataRange().getValues();
  var targetId = parseInt(targetIdStr, 10);
  var rowIdx = -1, maxId = 0;
  for (var r = 1; r < data.length; r++) {
    var id = parseInt(data[r][evHead['id']], 10);
    if (isNaN(id)) continue;
    if (id > maxId) maxId = id;
    if (!isNaN(targetId) && id === targetId) rowIdx = r;
  }

  var times = parseTimes_(fields.timeLabel || '');
  var priceInfo = fields.priceClass
    ? { isFree: fields.priceClass === 'free' ? 'TRUE' : 'FALSE', priceClass: fields.priceClass }
    : parsePrice_(fields.price || '');
  var desc = String(fields.description || '');
  if (fields.timetable) desc = desc ? desc + '\n' + fields.timetable : String(fields.timetable);

  if (rowIdx >= 0) {
    // 修正: 送られた項目だけを差し替える（空の項目は既存値を保持）
    var id = targetId;
    var pub = { urls: (fields.imageUrls || []).slice(), failed: 0 }; // 提出URLをそのまま使う（ドライブ経由にしない。2026-12-06見直し）
    var upd = {
      title: fields.title, date: fields.date, dateEnd: fields.dateEnd, timeLabel: fields.timeLabel,
      venue: fields.venue, area: fields.area, prefecture: fields.prefecture,
      category: fields.category, categories: fields.category, price: fields.price,
      performers: fields.performers, description: desc, linkWeb: fields.linkWeb,
      linkTicket: fields.linkTicket, organizerName: fields.organizerName, notes: fields.notes,
      venueSpaceNote: fields.venueSpaceNote,
      appearingMembers: fields.appearingMembers, absentMembers: fields.absentMembers
    };
    if (fields.timeLabel) { upd.startMin = times.start; upd.endMin = times.end; }
    if (fields.price) { upd.isFree = priceInfo.isFree; upd.priceClass = priceInfo.priceClass; }
    if (pub.urls.length) upd.imageUrl = pub.urls[0];
    var sheets = [
      { sheet: eventsSheet, cols: EVENTS_COLS }, { sheet: liteSheet, cols: LITE_COLS },
      { sheet: detailsSheet, cols: DETAILS_COLS }
    ];
    for (var s = 0; s < sheets.length; s++) {
      var sh2 = sheets[s].sheet, head2 = headerIndex(sh2), d2 = sh2.getDataRange().getValues();
      for (var rr = 1; rr < d2.length; rr++) {
        if (parseInt(d2[rr][head2['id']], 10) !== id) continue;
        for (var c = 0; c < sheets[s].cols.length; c++) {
          var key = sheets[s].cols[c];
          if (!(key in upd)) continue;
          if (upd[key] === '' || upd[key] == null) continue; // 空は保持
          if (head2[key] != null) sh2.getRange(rr + 1, head2[key] + 1).setValue(upd[key]);
        }
        break;
      }
    }
    if (pub.urls.length && imagesSheet) kgSetImages_(imagesSheet, id, pub.urls);
    logChange_(ss, '編集入力', 'admin', '修正', id, fields.title || '', '項目差し替え・画像' + pub.urls.length + '枚');
    return { ok: true, id: id };
  }

  // 新規登録
  if (!fields.title || !fields.date || !fields.venue) return { ok: false, reason: '必須不足（タイトル・日付・会場）' };
  var dk = dupKey(fields.title, fields.date, fields.venue);
  for (var q = 1; q < data.length; q++) {
    // 2部制など同名・同日・同会場でも時刻が違えば別の部として登録する（kg-intake.gs と同じ扱い）
    if (dupKey(data[q][evHead['title']], data[q][evHead['date']], data[q][evHead['venue']]) === dk &&
        String(data[q][evHead['timeLabel']] || '').trim() === String(fields.timeLabel || '').trim()) {
      return { ok: false, reason: '掲載済みの可能性（タイトル・日付・会場・時刻が一致）' };
    }
  }
  var newId = maxId + 1;
  var pub2 = { urls: (fields.imageUrls || []).slice(), failed: 0 }; // 提出URLをそのまま使う（ドライブ経由にしない。2026-12-06見直し）
  var ev = {
    id: String(newId), title: fields.title, date: fields.date, dateEnd: fields.dateEnd || '',
    timeLabel: fields.timeLabel || '', startMin: times.start, endMin: times.end,
    venue: fields.venue, area: fields.area || '', prefecture: fields.prefecture || '',
    category: fields.category || '', categories: fields.category || '', price: fields.price || '',
    performers: fields.performers || '', description: desc,
    linkWeb: fields.linkWeb || '', linkTicket: fields.linkTicket || '', linkX: '', linkInstagram: '',
    organizerName: fields.organizerName || '', imageUrl: pub2.urls.length ? pub2.urls[0] : '',
    venueSpaceNote: fields.venueSpaceNote || '', isFree: priceInfo.isFree, priceClass: priceInfo.priceClass,
    views: '', impressions: '', performersNone: '', relatedEventIds: '',
    notes: fields.notes || '', venues: '', ticketLinks: '', viewingOptions: '', linkEventPage: '',
    appearingMembers: fields.appearingMembers || '', absentMembers: fields.absentMembers || ''
  };
  appendRowByHeader_(eventsSheet, EVENTS_COLS, ev);
  appendRowByHeader_(liteSheet, LITE_COLS, ev);
  appendRowByHeader_(detailsSheet, DETAILS_COLS, ev);
  if (pub2.urls.length && imagesSheet) imagesSheet.appendRow([String(newId), String(pub2.urls.length), JSON.stringify(pub2.urls)]);
  logChange_(ss, '編集入力', 'admin', '新規登録', newId, fields.title, '画像' + pub2.urls.length + '枚');
  return { ok: true, id: newId };
}

function kgSetImages_(imagesSheet, id, urls) {
  var data = imagesSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][0], 10) !== id) continue;
    imagesSheet.getRange(r + 1, 2).setValue(String(urls.length));
    imagesSheet.getRange(r + 1, 3).setValue(JSON.stringify(urls));
    return;
  }
  imagesSheet.appendRow([String(id), String(urls.length), JSON.stringify(urls)]);
}

// ===== イベント削除（タイトル・日付の照合つき） =====
function kgDeleteEvent_(ss, targetIdStr, title, date) {
  var id = parseInt(targetIdStr, 10);
  if (isNaN(id)) return { ok: false, reason: '対象IDが不正' };
  var eventsSheet = ss.getSheetByName('events');
  var evHead = headerIndex(eventsSheet);
  var data = eventsSheet.getDataRange().getValues();
  var found = null;
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][evHead['id']], 10) === id) { found = data[r]; break; }
  }
  if (!found) return { ok: false, reason: '対象イベントが見つからない' };
  if (String(found[evHead['title']] || '').trim() !== String(title || '').trim()) return { ok: false, reason: 'タイトルが現在の掲載値と一致しない' };
  if (normalizeDate_(found[evHead['date']]) !== normalizeDate_(date)) return { ok: false, reason: '日付が現在の掲載値と一致しない' };
  var tabs = ['events', 'events_lite', 'events_details', 'events_images'];
  for (var t = 0; t < tabs.length; t++) {
    var sh = ss.getSheetByName(tabs[t]);
    if (!sh) continue;
    var head = headerIndex(sh);
    var idCol = tabs[t] === 'events_images' ? 0 : head['id'];
    if (idCol == null) continue;
    var d = sh.getDataRange().getValues();
    for (var rr = d.length - 1; rr >= 1; rr--) {
      if (parseInt(d[rr][idCol], 10) === id) sh.deleteRow(rr + 1);
    }
  }
  logChange_(ss, '編集入力', 'admin', '削除', id, title, 'タイトル・日付の照合を通過して削除');
  return { ok: true, id: id };
}

// ===== プロフィールの部分更新（名前で照合し、json 内のキーへ書く） =====
var PROFILE_TABS_ = { artist: 'artists', venue: 'venues', organizer: 'organizers' };
var PROFILE_NAME_KEYS_ = ['name', '名前', '名称', 'title', 'アーティスト名', '会場名', '主催者名'];
// プロフィールタブは name / json の2列だけ。項目は json 内のキーへ書く
// （キー定義は write_profiles.py の正本に合わせる）
var PROFILE_JSON_KEYS_ = {
  artist: { description: 'p', linkWeb: 'w', linkX: 'x', linkInstagram: 'i', linkTikTok: 't', aliases: 'al', category: 'c' },
  venue: { description: 'sm', linkWeb: 'ws', linkX: 'x', linkInstagram: 'ig', aliases: 'al' },
  organizer: { description: 'p', linkWeb: 'w', linkX: 'x', linkInstagram: 'i', aliases: 'al' }
};

function kgProfileUpsert_(ss, kind, name, fields) {
  var tabName = PROFILE_TABS_[kind];
  if (!tabName) return { ok: false, reason: '種別が不正' };
  var sh = ss.getSheetByName(tabName);
  if (!sh) return { ok: false, reason: tabName + ' タブが見つからない' };
  if (!name) return { ok: false, reason: '名前が空' };
  var head = headerIndex(sh);
  var nameKey = pickKey_(head, PROFILE_NAME_KEYS_);
  var jsonKey = head['json'];
  if (nameKey == null || jsonKey == null) return { ok: false, reason: 'name / json 列が特定できない' };
  var keyMap = PROFILE_JSON_KEYS_[kind] || {};
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][head[nameKey]] || '').trim() !== String(name).trim()) continue;
    var obj = {};
    try { obj = JSON.parse(String(data[r][jsonKey] || '{}')) || {}; } catch (e) {
      return { ok: false, reason: 'プロフィール「' + name + '」の json が壊れている' };
    }
    var applied = [];
    for (var f in fields) {
      var val = String(fields[f] || '').trim();
      if (!val) continue;
      var jk = keyMap[f];
      if (!jk) continue;
      if (String(obj[jk] || '') !== val) { obj[jk] = val; applied.push(f); }
    }
    if (!applied.length) return { ok: false, reason: '書き込める項目が無かった（対応する項目が無いか、値が同じ）' };
    sh.getRange(r + 1, jsonKey + 1).setValue(JSON.stringify(obj));
    logChange_(ss, '編集入力', 'admin', 'プロフィール修正', '', name, applied.join('・') + ' を更新');
    return { ok: true };
  }
  return { ok: false, reason: 'プロフィール「' + name + '」が見つからない' };
}

// ===== フォーム回答の処理（スタンプ・タグ・お知らせ・削除など） =====
function kgProcessForm() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var props = PropertiesService.getScriptProperties();
    var lastTime = parseInt(props.getProperty('kgFormLastTime') || '0', 10);
    var seenIds = {};
    try { (JSON.parse(props.getProperty('kgFormIds') || '[]')).forEach(function (x) { seenIds[x] = true; }); } catch (e) {}
    var form = FormApp.openById(KG_FORM_ID);
    var responses = form.getResponses();
    var ss = kgPublicSs_();
    var newLastTime = lastTime, newIds = [];
    for (var i = 0; i < responses.length; i++) {
      var resp = responses[i];
      var ts = resp.getTimestamp().getTime();
      if (ts < lastTime) continue;
      var rid = resp.getId();
      if (ts === lastTime && seenIds[rid]) continue;
      try { kgHandleFormResponse_(ss, resp); } catch (e) { /* 1件の失敗で全体を止めない */ }
      if (ts > newLastTime) { newLastTime = ts; newIds = [rid]; }
      else newIds.push(rid);
    }
    if (newLastTime > lastTime || newIds.length) {
      props.setProperty('kgFormLastTime', String(newLastTime));
      props.setProperty('kgFormIds', JSON.stringify(newIds.slice(-50)));
    }
  } finally {
    lock.releaseLock();
  }
}

function kgHandleFormResponse_(ss, resp) {
  var items = resp.getItemResponses();
  var payload = null, rawText = '';
  for (var i = 0; i < items.length; i++) {
    var ans = String(items[i].getResponse() || '');
    rawText += ans + '\n';
    if (!payload && ans.charAt(0) === '{') {
      try { var p = JSON.parse(ans); if (p && p.kind) payload = p; } catch (e) {}
    }
  }
  if (/登録しないでください/.test(rawText)) return; // テスト送信は処理しない
  if (!payload) return;
  var kind = payload.kind, submitter = String(payload.submitter || '');

  if (kind === 'stamp') {
    if (submitter !== 'admin') return;
    kgApplyStamp_(ss, payload);
  } else if (kind === 'delete') {
    if (submitter !== 'admin') return;
    kgDeleteEvent_(ss, payload.targetId, payload.title, payload.date);
  } else if (kind === 'tag-add' || kind === 'tag-remove') {
    kgApplyTag_(ss, payload, submitter, kind === 'tag-add');
  } else if (kind === 'notice') {
    if (submitter !== 'admin') return;
    kgApplyNotice_(ss, payload);
  } else if (kind === 'event') {
    if (submitter !== 'admin') return;
    kgApplyEvent_(ss, {
      title: payload.title || '', date: payload.date || '', dateEnd: payload.dateEnd || '',
      timeLabel: payload.timeLabel || '', venue: payload.venue || '',
      prefecture: payload.prefecture || '', area: payload.area || '',
      category: payload.category || '',
      performers: (payload.performers || []).join('\n'),
      timetable: (payload.timetable || []).join('\n'),
      price: payload.price || '', priceClass: payload.priceClass || '',
      organizerName: payload.organizer || payload.organizerName || '',
      linkWeb: payload.linkOfficial || payload.linkWeb || '',
      linkTicket: payload.linkTicket || '',
      imageUrls: payload.imageUrls || [],
      appearingMembers: Array.isArray(payload.appearingMembers) ? payload.appearingMembers.join('、') : (payload.appearingMembers || ''),
      absentMembers: Array.isArray(payload.absentMembers) ? payload.absentMembers.join('、') : (payload.absentMembers || ''),
      description: payload.description || '', notes: payload.notes || '',
      venueSpaceNote: payload.venueSpaceNote || ''
    }, payload.targetId || '');
  } else if (kind === 'artist' || kind === 'venue' || kind === 'organizer') {
    if (submitter !== 'admin') return;
    kgProfileUpsert_(ss, kind, payload.name || payload.title || '', payload);
  }
}

// スタンプ: スタンプタブ（A=eventId, B=値）。空値は行を消す
function kgApplyStamp_(ss, payload) {
  var id = parseInt(payload.targetId, 10);
  if (isNaN(id)) return;
  var eventsSheet = ss.getSheetByName('events');
  var evHead = headerIndex(eventsSheet);
  var data = eventsSheet.getDataRange().getValues();
  var found = null;
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][evHead['id']], 10) === id) { found = data[r]; break; }
  }
  if (!found) return;
  if (String(found[evHead['title']] || '').trim() !== String(payload.title || '').trim()) return;
  if (normalizeDate_(found[evHead['date']]) !== normalizeDate_(payload.date)) return;
  var sh = ss.getSheetByName('スタンプ');
  if (!sh) { sh = ss.insertSheet('スタンプ'); sh.appendRow(['eventId', 'スタンプ']); }
  var val = String(payload.stamp || '').trim();
  var d = sh.getDataRange().getValues();
  for (var rr = 1; rr < d.length; rr++) {
    if (String(d[rr][0] || '').trim() === String(id)) {
      if (val) sh.getRange(rr + 1, 2).setValue(val); else sh.deleteRow(rr + 1);
      return;
    }
  }
  if (val) sh.appendRow([String(id), val]);
}

// タグ: タグタブ（A=eventId, B=タグ, C=件数, D=ロック, E=公式）＋タグ状態タブで本人分を管理
function kgApplyTag_(ss, payload, submitter, isAdd) {
  if (!submitter) return;
  var eventId = String(payload.eventId || '');
  var tags = payload.tags || [];
  if (!eventId || !tags.length) return;
  var stateSh = ss.getSheetByName('タグ状態');
  if (!stateSh) { stateSh = ss.insertSheet('タグ状態'); stateSh.appendRow(['提出者', 'イベントID', 'タグ']); }
  var tagSh = ss.getSheetByName('タグ');
  if (!tagSh) { tagSh = ss.insertSheet('タグ'); tagSh.appendRow(['eventId', 'タグ', '件数', 'ロック', '公式']); }
  var ngWords = {};
  var ngSh = ss.getSheetByName('タグNG');
  if (ngSh) {
    var ngData = ngSh.getDataRange().getValues();
    for (var a = 0; a < ngData.length; a++) for (var b = 0; b < ngData[a].length; b++) {
      var w = String(ngData[a][b] || '').trim();
      if (w) ngWords[w] = true;
    }
  }
  for (var t = 0; t < tags.length; t++) {
    var tag = String(tags[t] || '').trim();
    if (!tag) continue;
    var sData = stateSh.getDataRange().getValues();
    var sRow = -1;
    for (var s = 1; s < sData.length; s++) {
      if (String(sData[s][0]) === submitter && String(sData[s][1]) === eventId && String(sData[s][2]) === tag) { sRow = s; break; }
    }
    var tData = tagSh.getDataRange().getValues();
    var tRow = -1;
    for (var u = 1; u < tData.length; u++) {
      if (String(tData[u][0]) === eventId && String(tData[u][1]) === tag) { tRow = u; break; }
    }
    if (isAdd) {
      if (ngWords[tag]) continue;          // NGワードは付けない
      if (sRow >= 0) continue;             // 同じ人の二重付けは数えない
      stateSh.appendRow([submitter, eventId, tag]);
      if (tRow >= 0) tagSh.getRange(tRow + 1, 3).setValue((parseInt(tData[tRow][2], 10) || 0) + 1);
      else tagSh.appendRow([eventId, tag, 1, '', '']);
    } else {
      if (sRow < 0) continue;              // 自分が付けた分だけ外せる
      stateSh.deleteRow(sRow + 1);
      if (tRow >= 0) {
        var cnt = (parseInt(tData[tRow][2], 10) || 0) - 1;
        var locked = String(tData[tRow][3] || '').trim() === '1';
        if (cnt <= 0 && !locked) tagSh.deleteRow(tRow + 1);
        else tagSh.getRange(tRow + 1, 3).setValue(Math.max(cnt, 0));
      }
    }
  }
}

// お知らせ: お知らせタブ（A=日時, B=タイトル, C=本文, D=URL, E=URLラベル, F=埋め込み）
function kgApplyNotice_(ss, payload) {
  var sh = ss.getSheetByName('お知らせ');
  if (!sh) { sh = ss.insertSheet('お知らせ'); sh.appendRow(['日時', 'タイトル', '本文', 'URL', 'URLラベル', '埋め込み']); }
  var title = String(payload.title || '').trim();
  var url = String(payload.url || '').trim();
  var embed = String(payload.embed || '').trim();
  if (!title) {
    var src = embed || url;
    if (/instagram/.test(src)) title = 'Instagram';
    else if (/youtube/.test(src)) title = 'YouTube';
    else if (/x\.com|twitter/.test(src)) title = 'X';
    else title = 'お知らせ';
  }
  sh.appendRow([new Date(), title, String(payload.body || ''), url, String(payload.urlLabel || ''), embed]);
  logChange_(ss, 'お知らせ', 'admin', 'お知らせ', '', title, '');
}
