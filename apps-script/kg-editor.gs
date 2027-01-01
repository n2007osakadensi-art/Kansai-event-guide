// version: 2026-12-09c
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
  // トリガーは作り直して間隔・重複をそろえる（kg-intake の kgSetup と同じ方式）
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    var h = triggers[i].getHandlerFunction();
    if (h === 'kgProcessEditor' || h === 'kgProcessForm') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('kgProcessEditor').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('kgProcessForm').timeBased().everyMinutes(1).create();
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
        } else if (kind === 'nextEvent') {
          // 次回開催の簡易登録はペイロード形式（フォーム／ゲートウェイ経由）でのみ
          // 処理できる。タブ経由の行では作れないため保留にする
          // （旧コードは未定義の payload を参照してエラーになっていた。2026-12-09b 修正）
          setEditorStatus_(sh, rowNum, head, '保留：次回簡易登録はフォーム経由のみ対応');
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
  // 画像だけ残った行（過去に使われたID）も採番の上限に含める
  // （ID再利用で別公演の画像が付く事故の防止。kg-intake と同じ対策）
  if (imagesSheet) {
    var iDataM = imagesSheet.getDataRange().getValues();
    for (var irM = 1; irM < iDataM.length; irM++) {
      var iidM = parseInt(iDataM[irM][0], 10);
      if (!isNaN(iidM) && iidM > maxId) maxId = iidM;
    }
  }

  if (fields.timeLabel && typeof kgNormalizeTimeLabel_ === 'function') {
    fields.timeLabel = kgNormalizeTimeLabel_(fields.timeLabel);
  }
  if (fields.prefecture && typeof kgNormalizePrefecture_ === 'function') {
    fields.prefecture = kgNormalizePrefecture_(fields.prefecture);
  }
  // 手入力の開始・終了時刻があればそちらを優先する（自動入力は手入力を上書きしない、がルール）
  var times = (fields.startMin != null && fields.startMin !== '') || (fields.endMin != null && fields.endMin !== '')
    ? { start: String(fields.startMin || ''), end: String(fields.endMin || '') }
    : parseTimes_(fields.timeLabel || '');
  var priceInfo = fields.priceClass
    ? { isFree: fields.priceClass === 'free' ? 'TRUE' : 'FALSE', priceClass: fields.priceClass }
    : parsePrice_(fields.price || '');
  var desc = String(fields.description || '');
  if (fields.timetableStages && fields.timetableStages.length) {
    // v655: ステージ形式が来たらスペース版 buildDescription と同一の
    // 保存形式 {rows（【ステージ】接頭辞つき統合）, note, stages} で保存する
    desc = kgBuildDescription_(fields.timetableStages, desc);
  } else if (fields.timetableRows && fields.timetableRows.length) {
    // 旧形式（オブジェクト行）は正規の [時刻, 内容] ペアへ直して保存する
    desc = JSON.stringify({ rows: kgCanonicalRows_(fields.timetableRows), note: desc });
  } else if (fields.timetable) {
    desc = desc ? desc + '\n' + fields.timetable : String(fields.timetable);
  }
  if (fields.descriptionUnchanged) desc = null; // 修正で詳細に触れていない場合は保持
  var allCats = [fields.category || ''].concat(fields.categories || []).filter(function (x) { return !!String(x || '').trim(); });
  var allTickUrls = (fields.ticketLinks || []).slice();
  if (fields.linkTicket && allTickUrls.indexOf(fields.linkTicket) < 0) allTickUrls.unshift(fields.linkTicket);

  if (rowIdx >= 0) {
    // 修正: 送られた項目だけを差し替える（空の項目は既存値を保持）
    var id = targetId;
    var pub = { urls: (fields.imageUrls || []).slice(), failed: 0 }; // 提出URLをそのまま使う（ドライブ経由にしない。2026-12-06見直し）
    var upd = {
      title: fields.title, date: fields.date, dateEnd: fields.dateEnd, timeLabel: fields.timeLabel,
      venue: fields.venue, area: fields.area, prefecture: fields.prefecture,
      category: fields.category, categories: allCats.join('、'), price: fields.price,
      performers: fields.performers, description: desc, linkWeb: fields.linkWeb,
      linkTicket: fields.linkTicket, linkX: fields.linkX, linkInstagram: fields.linkInstagram,
      linkEventPage: fields.linkEventPage,
      relatedEventIds: (fields.relatedEventIds || []).join(','),
      viewingOptions: (fields.viewingOptions || []).join(','),
      venues: (fields.venues && fields.venues.length) ? JSON.stringify(fields.venues) : '',
      organizerName: fields.organizerName, notes: fields.notes,
      venueSpaceNote: fields.venueSpaceNote,
      appearingMembers: fields.appearingMembers, absentMembers: fields.absentMembers
    };
    if (typeof fields.performersNone === 'boolean') upd.performersNone = fields.performersNone ? 'TRUE' : 'FALSE';
    if (fields.timeLabel || times.start !== '' || times.end !== '') { upd.startMin = times.start; upd.endMin = times.end; }
    if (fields.price) { upd.isFree = priceInfo.isFree; upd.priceClass = priceInfo.priceClass; }
    if (pub.urls.length) upd.imageUrl = pub.urls[0];
    var sheets = [
      { sheet: eventsSheet, cols: EVENTS_COLS }, { sheet: liteSheet, cols: LITE_COLS },
      { sheet: detailsSheet, cols: DETAILS_COLS }
    ];
    var curMainImage = '';
    for (var s = 0; s < sheets.length; s++) {
      var sh2 = sheets[s].sheet, head2 = headerIndex(sh2), d2 = sh2.getDataRange().getValues();
      for (var rr = 1; rr < d2.length; rr++) {
        if (parseInt(d2[rr][head2['id']], 10) !== id) continue;
        if (s === 0 && head2['imageUrl'] != null) curMainImage = String(d2[rr][head2['imageUrl']] || '').trim();
        for (var c = 0; c < sheets[s].cols.length; c++) {
          var key = sheets[s].cols[c];
          if (!(key in upd)) continue;
          // 時刻の2項目だけは、ラベル変更時に「終演なし」等への消去も書き込む
          var clearable = (key === 'startMin' || key === 'endMin') && !!fields.timeLabel;
          if ((upd[key] === '' || upd[key] == null) && !clearable) continue; // 空は保持
          if (head2[key] != null) sh2.getRange(rr + 1, head2[key] + 1).setValue(upd[key]);
        }
        break;
      }
    }
    var doSetImages = pub.urls.length > 0;
    if (doSetImages && !fields.imagesTouched && pub.urls.length === 1 && imagesSheet) {
      // 読み込み時に1枚目しか欄へ入らない旧フォームからの未編集送信で、
      // 既存の複数画像を消さないためのガード（2026-12-07）
      var iDataG = imagesSheet.getDataRange().getValues();
      for (var irG = 1; irG < iDataG.length; irG++) {
        if (parseInt(iDataG[irG][0], 10) !== id) continue;
        var curImgsG = [];
        try { curImgsG = JSON.parse(String(iDataG[irG][2] || '[]')); } catch (e) {}
        // 旧フォームが保持していたのは events 側の1枚目。images 先頭と
        // imageUrl のどちらかと一致すれば「未編集の送信」とみなす
        if (curImgsG.length > 1 && (curImgsG[0] === pub.urls[0] || curMainImage === pub.urls[0])) doSetImages = false;
        break;
      }
    }
    if (doSetImages && imagesSheet) kgSetImages_(imagesSheet, id, pub.urls);
    if (allTickUrls.length && typeof mergeTicketLinksCell_ === 'function') {
      var dHead2 = headerIndex(detailsSheet);
      if (dHead2['ticketLinks'] != null) {
        var dData2 = detailsSheet.getDataRange().getValues();
        for (var dr = 1; dr < dData2.length; dr++) {
          if (parseInt(dData2[dr][dHead2['id']], 10) !== id) continue;
          var curTk2 = String(dData2[dr][dHead2['ticketLinks']] || '').trim();
          var mergedTk2 = mergeTicketLinksCell_(curTk2, allTickUrls);
          if (mergedTk2 !== curTk2) detailsSheet.getRange(dr + 1, dHead2['ticketLinks'] + 1).setValue(mergedTk2);
          break;
        }
      }
    }
    logChange_(ss, '編集入力', 'admin', '修正', id, fields.title || '', '項目差し替え・画像' + pub.urls.length + '枚');
    return { ok: true, id: id };
  }

  // 新規登録
  if (!fields.title || !fields.date || !fields.venue) return { ok: false, reason: '必須不足（タイトル・日付・会場）' };
  var dk = dupKey(fields.title, fields.date, fields.venue);
  for (var q = 1; q < data.length; q++) {
    // 2部制など同名・同日・同会場でも時刻が違えば別の部として登録する（kg-intake.gs と同じ扱い）
    // 既存行の時刻も正規化してから比べる（生表記どうしだと英語表記の既存と一致せず重複する）
    var existTl = String(data[q][evHead['timeLabel']] || '').trim();
    if (typeof kgNormalizeTimeLabel_ === 'function') existTl = kgNormalizeTimeLabel_(existTl);
    if (dupKey(data[q][evHead['title']], data[q][evHead['date']], data[q][evHead['venue']]) === dk &&
        existTl === String(fields.timeLabel || '').trim()) {
      return { ok: false, reason: '掲載済みの可能性（タイトル・日付・会場・時刻が一致）' };
    }
  }
  var newId = maxId + 1;
  var pub2 = { urls: (fields.imageUrls || []).slice(), failed: 0 }; // 提出URLをそのまま使う（ドライブ経由にしない。2026-12-06見直し）
  var ev = {
    id: String(newId), title: fields.title, date: fields.date, dateEnd: fields.dateEnd || '',
    timeLabel: fields.timeLabel || '', startMin: times.start, endMin: times.end,
    venue: fields.venue, area: fields.area || '', prefecture: fields.prefecture || '',
    category: fields.category || '', categories: allCats.join('、'), price: fields.price || '',
    performers: fields.performers || '', description: desc || '',
    linkWeb: fields.linkWeb || '', linkTicket: fields.linkTicket || '', linkX: fields.linkX || '', linkInstagram: fields.linkInstagram || '',
    organizerName: fields.organizerName || '', imageUrl: pub2.urls.length ? pub2.urls[0] : '',
    venueSpaceNote: fields.venueSpaceNote || '', isFree: priceInfo.isFree, priceClass: priceInfo.priceClass,
    views: '', impressions: '', performersNone: fields.performersNone ? 'TRUE' : '', relatedEventIds: (fields.relatedEventIds || []).join(','),
    notes: fields.notes || '', venues: JSON.stringify(fields.venues || []),
    ticketLinks: (typeof ticketLinksCell_ === 'function') ? ticketLinksCell_(allTickUrls) : '',
    viewingOptions: (fields.viewingOptions || []).join(','), linkEventPage: fields.linkEventPage || '',
    appearingMembers: fields.appearingMembers || '', absentMembers: fields.absentMembers || ''
  };
  appendRowByHeader_(eventsSheet, EVENTS_COLS, ev);
  appendRowByHeader_(liteSheet, LITE_COLS, ev);
  appendRowByHeader_(detailsSheet, DETAILS_COLS, ev);
  if (pub2.urls.length && imagesSheet) {
    imagesSheet.appendRow([String(newId), String(pub2.urls.length), JSON.stringify(pub2.urls)]);
  } else if (imagesSheet) {
    // 画像なし登録で、使い回されたIDに前の公演の画像行が残っていたら消す
    var iDataC = imagesSheet.getDataRange().getValues();
    for (var irC = iDataC.length - 1; irC >= 1; irC--) {
      if (parseInt(iDataC[irC][0], 10) === newId) imagesSheet.deleteRow(irC + 1);
    }
  }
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
  venue: { description: 'sm', linkWeb: 'ws', linkX: 'x', linkInstagram: 'ig', aliases: 'al', address: 'ad', access: 'ac', capacity: 'cp', hours: 'hr', genre: 'gn', type: 'tp' },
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
    var appliedKeys = [];
    for (var f in fields) {
      if (fields[f] != null && typeof fields[f] === 'object') continue; // 配列・オブジェクトは文字列化して壊さない（別名・メンバーは専用経路で処理する）
      var val = String(fields[f] || '').trim();
      if (!val) continue;
      var jk = keyMap[f];
      if (!jk) continue;
      if (String(obj[jk] || '') !== val) { obj[jk] = val; applied.push(f); appliedKeys.push(jk); }
    }
    if (!applied.length) return { ok: false, reason: '書き込める項目が無かった（対応する項目が無いか、値が同じ）' };
    // シート側編集マーカー（_se）を残す。残さないとシート同期
    // （write_profiles.py）がスペース版の値でこの編集を上書きしてしまう
    // （2026-12-07 追加。kg-profile.gs と同じ形式）
    var se = (obj['_se'] && typeof obj['_se'] === 'object') ? obj['_se'] : { f: [] };
    var fset = {};
    (se.f || []).forEach(function (k) { fset[k] = true; });
    appliedKeys.forEach(function (k) { fset[k] = true; });
    se.f = Object.keys(fset);
    se.at = nowLabel_();
    obj['_se'] = se;
    sh.getRange(r + 1, jsonKey + 1).setValue(JSON.stringify(obj));
    logChange_(ss, '編集入力', 'admin', 'プロフィール修正', '', name, applied.join('・') + ' を更新');
    return { ok: true };
  }
  return { ok: false, reason: 'プロフィール「' + name + '」が見つからない' };
}

// ===== フォーム回答の処理（スタンプ・タグ・お知らせ・削除など） =====
// スマホ編集フォームの添付画像（ペイロード内 base64）をドライブへ保存し、
// 表示用URLを返す（kg-intake.gs の imageFolder_ を使う。2026-12-08b）
function kgSaveAttachedImages_(payload) {
  var out = [];
  var list = payload && payload.attachedImages;
  if (!Array.isArray(list) || !list.length) return out;
  if (typeof imageFolder_ !== 'function') return out;
  var folder = imageFolder_();
  list.slice(0, 20).forEach(function (a) {
    try {
      if (!a || !a.b64) return;
      var mime = String(a.mime || 'image/jpeg').toLowerCase();
      if (['image/jpeg', 'image/png', 'image/gif', 'image/webp'].indexOf(mime) < 0) return;
      var bytes = Utilities.base64Decode(a.b64);
      if (!bytes.length || bytes.length > 15 * 1024 * 1024) return;
      var name = String(a.name || 'image.jpg').replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'image.jpg';
      var bname = 'editor-att-' + new Date().getTime() + '-' + name;
      var nblob = Utilities.newBlob(bytes, mime, bname);
      var ghUrl = (typeof kgGithubUploadImage_ === 'function') ? kgGithubUploadImage_(nblob, bname.replace(/\.[^.]*$/, kgGhExt_(mime))) : null;
      if (ghUrl) { out.push(ghUrl); return; }
      var file = folder.createFile(nblob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      out.push('https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w4096');
    } catch (e) {}
  });
  return out;
}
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
      var okF = true;
      try { kgHandleFormResponse_(ss, resp); } catch (e) { okF = false; }
      if (!okF) continue; // 失敗した回答は透かしを進めず、次回に再処理する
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
  var outRes = { ok: true }; // ゲートウェイ直接送信への応答用（フォーム経由では未使用）

  if (kind === 'stamp') {
    if (submitter !== 'admin') return;
    kgApplyStamp_(ss, payload);
  } else if (kind === 'delete') {
    if (submitter !== 'admin') return;
    var delRes = kgDeleteEvent_(ss, payload.targetId, payload.title, payload.date);
    if (delRes && delRes.ok) { kgSetDetailsTba_(ss, delRes.id, false); outRes.id = delRes.id; }
  } else if (kind === 'tag-add' || kind === 'tag-remove') {
    kgApplyTag_(ss, payload, submitter, kind === 'tag-add');
  } else if (kind === 'notice') {
    if (submitter !== 'admin') return;
    kgApplyNotice_(ss, payload);
  } else if (kind === 'noticeDelete') {
    if (submitter !== 'admin') return;
    kgDeleteNotice_(ss, payload);
  } else if (kind === 'dictAdd' || kind === 'dictDelete') {
    if (submitter !== 'admin') return;
    kgApplyDictAdmin_(ss, payload, kind === 'dictAdd');
  } else if (kind === 'intakeRelease' || kind === 'intakeReject') {
    if (submitter !== 'admin') return;
    kgApplyIntakeAdmin_(ss, payload, kind === 'intakeRelease');
  } else if (kind === 'tagAdmin') {
    if (submitter !== 'admin') return;
    kgApplyTagAdmin_(ss, payload);
  } else if (kind === 'profileDelete') {
    if (submitter !== 'admin') return;
    kgDeleteProfile_(ss, payload);
  } else if (kind === 'event' || kind === 'edit' || kind === 'new') {
    // スマホ編集フォームは kind が 'new' / 'edit' で届く（'event' は編集入力タブ側の種別）。
    // 'event' だけを見ていたため、フォームからの新規・修正が全件無言で落ちていた（2026-12-08 修正）
    if (submitter !== 'admin') return;
    var attachedUrls = kgSaveAttachedImages_(payload);
    var prevRelated = kgReadRelatedIds_(ss, parseInt(payload.targetId || '', 10));
    var evRes = kgApplyEvent_(ss, kgFieldsFromPayload_(payload, attachedUrls), payload.targetId || '');
    if (evRes && evRes.ok) outRes.id = evRes.id;
    if (evRes && evRes.ok) {
      // 詳細未発表の印は「詳細未発表」タブで管理する（payload に項目があるときだけ付け外し）
      if (typeof payload.detailsTba === 'boolean') kgSetDetailsTba_(ss, evRes.id, payload.detailsTba);
      // 完結・完了の印は「完結イベント」タブで管理する（同上）
      if (typeof payload.detailsClosed === 'boolean') kgSetDetailsClosed_(ss, evRes.id, payload.detailsClosed);
      // 関連イベントは相手側にも相互に反映する（追加・解除の両方向）
      kgSyncRelatedReverse_(ss, evRes.id, prevRelated, payload.relatedEventIds || []);
    }
    // 主催者の公式リンクが一緒に送られてきたら、主催者プロフィールへも反映する
    if (evRes && evRes.ok && payload.organizerName &&
        (payload.organizerWeb || payload.organizerX || payload.organizerInstagram)) {
      kgProfileUpsert_(ss, 'organizer', payload.organizerName, {
        linkWeb: payload.organizerWeb || '', linkX: payload.organizerX || '',
        linkInstagram: payload.organizerInstagram || ''
      });
    }
  } else if (kind === 'artist' || kind === 'venue' || kind === 'organizer') {
    if (submitter !== 'admin') return;
    kgProfileUpsert_(ss, kind, payload.name || payload.title || '', payload);
  } else if (kind === 'checkMark' || kind === 'checkAdd') {
    if (submitter !== 'admin') return;
    kgApplyCheck_(ss, payload, kind === 'checkMark');
  } else if (kind === 'checkNote') {
    if (submitter !== 'admin') return;
    kgApplyCheckNote_(ss, payload);
  } else if (kind === 'checkClear') {
    if (submitter !== 'admin') return;
    kgApplyCheckClear_(ss, payload);
  } else if (kind === 'checkRoutes') {
    if (submitter !== 'admin') return;
    kgApplyCheckRoutes_(ss, payload);
  } else if (kind === 'memoSet') {
    if (submitter !== 'admin') return;
    kgApplyMemo_(ss, payload);
  } else if (kind === 'nextEvent') {
    // 次回開催の簡易登録。フォーム経由ではどの分岐にも入らず消えていたため、
    // ゲートウェイ直接送信への移行に合わせて分岐を追加（2026-12-09b）
    if (submitter !== 'admin') return;
    var nxRes = kgCreateNextEvent_(ss, payload);
    if (nxRes && nxRes.id) outRes.id = nxRes.id;
  } else if (kind === 'artistProfile' || kind === 'venueProfile') {
    // スマホのプロフィール編集（profile-editor.js）の送信。
    // 種別名が違うため、以前はどの分岐にも入らず消えていた（2026-12-07 修正）
    if (submitter !== 'admin') return;
    kgApplyProfileForm_(ss, payload, submitter);
  }
  return outRes;
}

// プロフィール編集フォーム（artistProfile / venueProfile）の反映。
// 項目は kgProfileUpsert_、別名・メンバーは JSON 配列として直接、
// 画像は「プロフィール画像」タブ（kg-profile-image.gs）へ回す
function kgApplyProfileForm_(ss, payload, submitter) {
  var isArtist = payload.kind === 'artistProfile';
  var kind = isArtist ? 'artist' : 'venue';
  var name = payload.targetName || '';
  if (!name) return;
  var fields = isArtist ? {
      description: payload.profileText || '', linkWeb: payload.linkWeb || '',
      linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '',
      linkTikTok: payload.linkTikTok || '', category: payload.category || ''
    } : {
      description: payload.summary || '', linkWeb: payload.linkWeb || '',
      linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '',
      address: payload.address || '', access: payload.access || '',
      capacity: payload.capacity || '', hours: payload.hours || '',
      genre: payload.genre || '', type: payload.type || ''
    };
  kgProfileUpsert_(ss, kind, name, fields);
  var kv = {};
  if (isArtist && Array.isArray(payload.aliases) && payload.aliases.length) kv.al = payload.aliases;
  if (isArtist && Array.isArray(payload.members)) {
    kv.m = payload.members.map(function (mb) {
      return { n: mb.name || '', r: mb.role || '', x: mb.x || '', i: mb.instagram || '', g: mb.group || '' };
    }).filter(function (mm) { return mm.n; });
  }
  if (Object.keys(kv).length) kgProfileSetJsonKeys_(ss, kind, name, kv);
  // 読み・略称・ファンネームは検索辞書のレーンへ回す（検索に効くところまで。
  // readings タブ本体への登録は別途の課題として残る）
  if (isArtist) {
    var dictWords = [];
    if (payload.reading) dictWords.push(String(payload.reading));
    (payload.abbreviations || []).forEach(function (w) { if (w) dictWords.push(String(w)); });
    (payload.fanNames || []).forEach(function (w) { if (w) dictWords.push(String(w)); });
    if (dictWords.length) {
      var dsh = ss.getSheetByName('辞書提出');
      if (dsh) dsh.appendRow(['', name, 'アーティスト', dictWords.join('、'),
        'プロフィール編集フォーム', '読み・略称・ファンネーム', submitter, nowLabel_(), '']);
    }
  }
  if (typeof kgPublishProfileImage_ === 'function') {
    var ins = isArtist ? payload.avatarImage : payload.headerImage;
    if (ins) kgApplyProfileImageIns_(ss, kind, name, '', ins, submitter);
    if (isArtist && Array.isArray(payload.members)) {
      payload.members.forEach(function (mb) {
        if (mb && mb.iconImage && mb.name) kgApplyProfileImageIns_(ss, 'member', name, mb.name, mb.iconImage, submitter);
      });
    }
  }
}

// プロフィール JSON のキー（配列含む）を直接セットし、_se を刻む
function kgProfileSetJsonKeys_(ss, kind, name, kv) {
  var tabName = PROFILE_TABS_[kind];
  var sh = ss.getSheetByName(tabName);
  if (!sh) return;
  var head = headerIndex(sh);
  var nameKey = pickKey_(head, PROFILE_NAME_KEYS_);
  var jsonKey = head['json'];
  if (nameKey == null || jsonKey == null) return;
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][head[nameKey]] || '').trim() !== String(name).trim()) continue;
    var obj = {};
    try { obj = JSON.parse(String(data[r][jsonKey] || '{}')) || {}; } catch (e) { return; }
    var changed = [];
    for (var k in kv) {
      var nv = kv[k];
      if (k === 'm' && Array.isArray(nv)) {
        // 既存メンバーの追加キー（icon等）は名前照合で保持する
        var oldByName = {};
        (obj.m || []).forEach(function (om) { if (om && om.n) oldByName[om.n] = om; });
        nv = nv.map(function (mm) {
          var base = oldByName[mm.n] || {};
          var merged = {};
          for (var a in base) merged[a] = base[a];
          for (var b in mm) { if (mm[b] !== '' && mm[b] != null) merged[b] = mm[b]; }
          return merged;
        });
      }
      if (JSON.stringify(obj[k] || null) !== JSON.stringify(nv)) { obj[k] = nv; changed.push(k); }
    }
    if (!changed.length) return;
    var se = (obj['_se'] && typeof obj['_se'] === 'object') ? obj['_se'] : { f: [] };
    var fset = {};
    (se.f || []).forEach(function (x) { fset[x] = true; });
    changed.forEach(function (x) { fset[x] = true; });
    se.f = Object.keys(fset);
    se.at = nowLabel_();
    obj['_se'] = se;
    sh.getRange(r + 1, jsonKey + 1).setValue(JSON.stringify(obj));
    logChange_(ss, '編集入力', 'admin', 'プロフィール修正', '', name, changed.join('・') + ' を更新（フォーム）');
    return;
  }
}

// 画像の指示（url / upload(dataUrl) / clear）をプロフィール画像タブへ
function kgApplyProfileImageIns_(ss, kind, name, memberName, ins, actor) {
  var url = '';
  if (ins.mode === 'url') url = ins.url || '';
  else if (ins.mode === 'upload') { var saved = kgSaveDataUrlImage_(ins.dataUrl); if (!saved) return; url = saved; }
  else if (ins.mode === 'clear') url = '';
  else return;
  kgPublishProfileImage_(ss, kind, name, '', url, memberName || '', actor || 'admin');
}

// 添付画像（dataUrl）をドライブへ保存して表示用URLを返す
function kgSaveDataUrlImage_(dataUrl) {
  var m = String(dataUrl || '').match(/^data:(image\/[\w.+-]+);base64,(.+)$/);
  if (!m) return '';
  try {
    var bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 15 * 1024 * 1024) return '';
    var bname = 'profile-' + new Date().getTime() + (typeof kgGhExt_ === 'function' ? kgGhExt_(m[1]) : '.jpg');
    var blob = Utilities.newBlob(bytes, m[1], bname);
    var ghUrl = (typeof kgGithubUploadImage_ === 'function') ? kgGithubUploadImage_(blob, bname) : null;
    if (ghUrl) return ghUrl;
    var file = imageFolder_().createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w4096';
  } catch (e) { return ''; }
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
      if (tRow >= 0 && String(tData[tRow][3] || '').trim() === '1') continue; // ロック中のタグは外せない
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

// ===== v2026-12-08c: 詳細未発表／関連の相互反映／次回開催の簡易登録 =====
// フォームのペイロード → kgApplyEvent_ の fields への変換（保存・次回簡易登録で共用）
function kgFieldsFromPayload_(payload, attachedUrls) {
  attachedUrls = attachedUrls || [];
  return {
    title: payload.title || '', date: payload.date || '', dateEnd: payload.dateEnd || '',
    timeLabel: payload.timeLabel || '', startMin: payload.startMin, endMin: payload.endMin,
    venue: payload.venue || '',
    venues: payload.venues || [],
    prefecture: payload.prefecture || '', area: payload.area || '',
    category: payload.category || '', categories: payload.categories || [],
    performers: (payload.performers || []).join('\n'),
    performersNone: !!payload.performersNone,
    timetable: (payload.timetable || []).join('\n'),
    timetableRows: payload.timetableRows || null,
    timetableStages: payload.timetableStages || null,
    price: payload.price || '', priceClass: payload.priceClass || '',
    organizerName: payload.organizer || payload.organizerName || '',
    linkWeb: payload.linkOfficial || payload.linkWeb || '',
    linkTicket: payload.linkTicket || '',
    ticketLinks: payload.ticketLinks || [],
    linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '',
    linkEventPage: payload.linkEventPage || '',
    viewingOptions: payload.viewingOptions || [],
    imageUrls: (payload.imageUrls || payload.importImageUrls || []).concat(attachedUrls),
    imagesTouched: !!payload.imagesTouched || attachedUrls.length > 0,
    relatedEventIds: payload.relatedEventIds || [],
    appearingMembers: Array.isArray(payload.appearingMembers) ? payload.appearingMembers.join('、') : (payload.appearingMembers || ''),
    absentMembers: Array.isArray(payload.absentMembers) ? payload.absentMembers.join('、') : (payload.absentMembers || ''),
    description: payload.description || '', notes: payload.notes || '',
    descriptionUnchanged: !!payload.descriptionUnchanged,
    venueSpaceNote: payload.venueSpaceNote || ''
  };
}

// イベントの現在の関連ID一覧（events タブの relatedEventIds 列）
function kgReadRelatedIds_(ss, id) {
  if (isNaN(id)) return [];
  var sh = ss.getSheetByName('events');
  if (!sh) return [];
  var head = headerIndex(sh);
  if (head['id'] == null || head['relatedEventIds'] == null) return [];
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][head['id']], 10) === id) {
      return String(data[r][head['relatedEventIds']] || '').split(/[、,\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (n) { return !isNaN(n); });
    }
  }
  return [];
}

// 関連イベントの相互反映: 自分のリストを正本として書き直し（全解除も反映）、
// 追加した相手には自分のIDを足し、外した相手からは自分のIDを外す
function kgSyncRelatedReverse_(ss, selfId, oldIds, newIds) {
  selfId = parseInt(selfId, 10);
  if (isNaN(selfId)) return;
  function clean(arr) {
    var out = [], seen = {};
    (arr || []).forEach(function (x) {
      var n = parseInt(x, 10);
      if (!isNaN(n) && n !== selfId && !seen[n]) { seen[n] = 1; out.push(n); }
    });
    return out.slice(0, 50);
  }
  var newList = clean(newIds), oldList = clean(oldIds);
  var targetSet = {};
  oldList.forEach(function (n) { targetSet[n] = 1; });
  newList.forEach(function (n) { targetSet[n] = 1; });
  targetSet[selfId] = 1;
  var targets = Object.keys(targetSet).map(function (k) { return parseInt(k, 10); });
  [ss.getSheetByName('events'), ss.getSheetByName('events_lite')].forEach(function (sh) {
    if (!sh) return;
    var head = headerIndex(sh);
    if (head['id'] == null || head['relatedEventIds'] == null) return;
    var data = sh.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      var id = parseInt(data[r][head['id']], 10);
      if (isNaN(id) || targets.indexOf(id) < 0) continue;
      var cur = String(data[r][head['relatedEventIds']] || '').split(/[、,\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (n) { return !isNaN(n); });
      var next;
      if (id === selfId) next = newList;
      else if (newList.indexOf(id) >= 0) next = cur.indexOf(selfId) >= 0 ? cur : cur.concat([selfId]);
      else next = cur.filter(function (n) { return n !== selfId; });
      if (next.join(',') !== cur.join(',')) sh.getRange(r + 1, head['relatedEventIds'] + 1).setValue(next.join(','));
    }
  });
}

// 「詳細未発表」タブの付け外し（タブが無ければ作る）
function kgSetDetailsTba_(ss, id, on) {
  id = parseInt(id, 10);
  if (isNaN(id)) return;
  var sh = ss.getSheetByName('詳細未発表');
  if (!sh) {
    sh = ss.insertSheet('詳細未発表');
    sh.getRange(1, 1, 1, 2).setValues([['イベントID', '更新日時']]);
  }
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][0], 10) === id) {
      if (!on) sh.deleteRow(r + 1);
      return;
    }
  }
  if (on) sh.appendRow([String(id), nowLabel_()]);
}

// 次回開催の簡易登録: フォームの現在値（snapshot）から次回分を作る。
// 引き継ぎ規則はスペース版と同じ: 府県・エリア・カテゴリ・主催者は常時、
// 会場補足・追加会場・料金・リンク・備考・無料/出演者なしは任意（nextInherit）、
// 時刻・出演者・タイムテーブル・画像は空（告知画像URLだけ任意で付く）。
// 詳細未発表を付け、前回分と相互リンクする
function kgCreateNextEvent_(ss, payload) {
  var snap = payload.snapshot || {};
  var baseId = parseInt(payload.baseTargetId || '', 10);
  var fields = kgFieldsFromPayload_(snap, []);
  var baseVenue = fields.venue;
  fields.title = String(payload.nextTitle || '').trim();
  fields.date = String(payload.nextDate || '').trim();
  fields.dateEnd = String(payload.nextDateEnd || '').trim();
  fields.venue = String(payload.nextVenue || '').trim();
  if (!fields.title || !fields.date || !fields.venue) return { ok: false, reason: '次回分の必須不足（タイトル・日付・会場）' };
  fields.timeLabel = ''; fields.startMin = null; fields.endMin = null;
  fields.performers = ''; fields.performersNone = false;
  fields.timetable = []; fields.timetableRows = null;
  fields.description = ''; fields.descriptionUnchanged = false;
  fields.appearingMembers = ''; fields.absentMembers = '';
  fields.viewingOptions = [];
  var img = String(payload.nextImageUrl || '').trim();
  fields.imageUrls = img ? [img] : [];
  fields.imagesTouched = true;
  if (!payload.nextInherit) {
    fields.venueSpaceNote = ''; fields.venues = [];
    fields.price = ''; fields.priceClass = '';
    fields.notes = '';
    fields.linkWeb = ''; fields.linkEventPage = ''; fields.linkX = ''; fields.linkInstagram = '';
    fields.linkTicket = ''; fields.ticketLinks = [];
    fields.performersNone = false;
  }
  /* ツアーの次の会場など、次回分が別の会場のときは、その会場のプロフィール
     からエリア・都道府県を引き直す（前回の地域を引き継ぐと別地域の公演に
     前の地域が付いてしまうため。2026-12-08d） */
  if (fields.venue && fields.venue !== baseVenue) {
    var nvp = kgVenueProfileByKey_(ss, fields.venue);
    if (nvp) {
      var nPref = String(nvp.pr || ''), nArea = String(nvp.ar || '');
      if (!nPref && nvp.ad) {
        var npm = /^(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)/.exec(String(nvp.ad));
        if (npm) nPref = npm[1];
      }
      fields.prefecture = nPref;
      fields.area = nArea;
    }
  }
  fields.relatedEventIds = !isNaN(baseId) ? [baseId] : [];
  var res = kgApplyEvent_(ss, fields, '');
  if (res && res.ok) {
    kgSetDetailsTba_(ss, res.id, true);
    if (!isNaN(baseId)) kgSyncRelatedReverse_(ss, res.id, [], [baseId]);
    logChange_(ss, '編集入力', 'admin', '次回簡易登録', res.id, fields.title, '詳細未発表' + (!isNaN(baseId) ? '・前回ID ' + baseId + ' と相互リンク' : ''));
  }
  return res;
}

/* 会場プロフィール（シート venues タブの name/json）をキーで引く。
   次回簡易登録で別の会場が指定されたときの地域引き直し用（2026-12-08d） */
function kgVenueProfileByKey_(ss, key) {
  try {
    var sh = ss.getSheetByName('venues');
    if (!sh) return null;
    var vals = sh.getDataRange().getValues();
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][0]) === String(key)) {
        try { return JSON.parse(vals[i][1] || '{}'); } catch (e) { return null; }
      }
    }
  } catch (e) {}
  return null;
}

// ===== v2026-12-08e: 管理画面（スマホ版）からの管理操作 =====
// お知らせの削除（行番号指定。タイトルが一致するときだけ消す安全弁つき）
function kgDeleteNotice_(ss, payload) {
  var row = parseInt(payload.row || '', 10);
  var sh = ss.getSheetByName('お知らせ');
  if (!sh || isNaN(row) || row < 2 || row > sh.getLastRow()) return;
  var title = String(sh.getRange(row, 2).getValue() || '');
  if (String(payload.title || '') && title !== String(payload.title)) return;
  sh.deleteRow(row);
  logChange_(ss, 'お知らせ', 'admin', 'お知らせ削除', '', title, '');
}

// 検索辞書の管理（正式名キーで追加・上書き・削除。出典は管理者と記録）
function kgApplyDictAdmin_(ss, payload, isAdd) {
  var sh = ss.getSheetByName('検索辞書');
  if (!sh) return;
  var name = String(payload.name || '').trim();
  if (!name) return;
  var data = sh.getDataRange().getValues();
  var row = -1;
  for (var i = 1; i < data.length; i++) { if (String(data[i][0]) === name) { row = i + 1; break; } }
  if (isAdd) {
    var words = String(payload.words || '').trim();
    var dkind = String(payload.dictKind || '').trim();
    if (row > 0) {
      if (words) sh.getRange(row, 3).setValue(words);
      if (dkind) sh.getRange(row, 2).setValue(dkind);
    } else {
      sh.appendRow([name, dkind, words, '管理者', 'スマホ管理画面から']);
    }
    logChange_(ss, '編集入力', 'admin', '辞書追加・修正', '', name, words);
  } else {
    if (row > 0) { sh.deleteRow(row); logChange_(ss, '編集入力', 'admin', '辞書削除', '', name, ''); }
  }
}

// 承認待ち（外部AI入力の保留行）の取り込み再開・却下
function kgApplyIntakeAdmin_(ss, payload, isRelease) {
  var row = parseInt(payload.row || '', 10);
  var sh = ss.getSheetByName('外部AI入力');
  if (!sh || isNaN(row) || row < 2 || row > sh.getLastRow()) return;
  var cur = String(sh.getRange(row, 1).getValue() || '');
  if (cur.indexOf('保留') !== 0) return;
  var title = String(sh.getRange(row, 3).getValue() || '');
  if (isRelease) {
    sh.getRange(row, 1).setValue('');
    logChange_(ss, '編集入力', 'admin', '承認待ち再開', '', title, '行 ' + row);
  } else {
    sh.getRange(row, 1).setValue('却下');
    var memo = String(sh.getRange(row, 20).getValue() || '');
    sh.getRange(row, 20).setValue((memo ? memo + ' ' : '') + '管理画面から却下' + (payload.reason ? '：' + String(payload.reason) : ''));
    logChange_(ss, '編集入力', 'admin', '承認待ち却下', '', title, '行 ' + row);
  }
}

// タグのロック・公式印（タグ タブの D=ロック, E=公式 を書き換える）
function kgApplyTagAdmin_(ss, payload) {
  var sh = ss.getSheetByName('タグ');
  if (!sh) return;
  var eventId = String(payload.eventId || ''), tag = String(payload.tag || '').trim();
  if (!eventId || !tag) return;
  var data = sh.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === eventId && String(data[i][1]) === tag) {
      if (payload.lock != null) sh.getRange(i + 1, 4).setValue(payload.lock ? '1' : '');
      if (payload.official != null) sh.getRange(i + 1, 5).setValue(payload.official ? '1' : '');
      logChange_(ss, '編集入力', 'admin', 'タグ管理', eventId, tag, 'ロック=' + (payload.lock ? '1' : '0') + ' 公式=' + (payload.official ? '1' : '0'));
      return;
    }
  }
}

// プロフィール削除（参照中のイベントがある会場・アーティストは安全のため拒否。
// 辞書の自名エントリも一緒に掃除する。スペース版の削除と同じ考え方）
function kgDeleteProfile_(ss, payload) {
  var pkind = String(payload.profileKind || '');
  var name = String(payload.name || '').trim();
  if (!name) return;
  var tab = pkind === 'artist' ? 'artists' : (pkind === 'venue' ? 'venues' : (pkind === 'organizer' ? 'organizers' : ''));
  if (!tab) return;
  if (pkind === 'venue' || pkind === 'artist') {
    var lite = ss.getSheetByName('events_lite');
    if (lite) {
      var ldata = lite.getDataRange().getValues();
      for (var i = 1; i < ldata.length; i++) {
        if (pkind === 'venue' && String(ldata[i][7]) === name) { logChange_(ss, '編集入力', 'admin', 'プロフィール削除拒否', '', name, '会場を参照するイベントがあります'); return; }
      }
    }
    if (pkind === 'artist') {
      var det = ss.getSheetByName('events_details');
      if (det) {
        var ddata = det.getDataRange().getValues();
        for (var j = 1; j < ddata.length; j++) {
          if (String(ddata[j][1] || '').indexOf(name) >= 0) { logChange_(ss, '編集入力', 'admin', 'プロフィール削除拒否', '', name, '出演者として参照されています'); return; }
        }
      }
    }
  }
  var sh = ss.getSheetByName(tab);
  if (!sh) return;
  var data = sh.getDataRange().getValues();
  var done = false;
  for (var k = 1; k < data.length; k++) {
    if (String(data[k][0]) === name) { sh.deleteRow(k + 1); done = true; break; }
  }
  if (!done) return;
  var dsh = ss.getSheetByName('検索辞書');
  if (dsh) {
    var dd = dsh.getDataRange().getValues();
    for (var m = dd.length - 1; m >= 1; m--) { if (String(dd[m][0]) === name) dsh.deleteRow(m + 1); }
  }
  logChange_(ss, '編集入力', 'admin', 'プロフィール削除', '', name, pkind);
}

/* ===== v655: タイムテーブルの保存形式（スペース版 buildDescription と同一） ===== */
function kgTtStartMin_(time) {
  var m = /(\d{1,2}):(\d{2})/.exec(String(time || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function kgTtPair_(r) {
  if (Array.isArray(r)) return [String(r[0] || ''), String(r[1] || '')];
  if (r && typeof r === 'object') {
    var text = String(r.act || r.text || r.performer || r.content || '');
    var label = String(r.label || '');
    var act = label ? (text ? (text.indexOf(label) === 0 ? text : label + ' ' + text) : label) : text;
    return [String(r.time || ''), act];
  }
  return ['', String(r || '')];
}
function kgCanonicalRows_(rows) {
  return (rows || []).map(function (r) {
    var pair = kgTtPair_(r);
    if (r && !Array.isArray(r) && typeof r === 'object' && r.stage) {
      var st = String(r.stage).trim();
      var prefix = '';
      if (st === '物販') prefix = '【物販】';
      else if (st.indexOf('物販：') === 0 || st.indexOf('物販:') === 0) prefix = '【物販：' + st.replace(/^物販\s*[:：]\s*/, '') + '】';
      else if (st) prefix = '【' + st + '】';
      if (prefix && pair[1].indexOf(prefix) !== 0) pair[1] = prefix + pair[1];
    }
    return pair;
  });
}
function kgBuildDescription_(stages, note) {
  var clean = [];
  (stages || []).forEach(function (st) {
    if (!st || typeof st !== 'object') return;
    var rows = (st.rows || []).map(kgTtPair_).filter(function (pr) { return pr[0].trim() !== '' || pr[1].trim() !== ''; });
    var deco = rows.map(function (pr, i) { return { pr: pr, i: i, s: kgTtStartMin_(pr[0]) }; });
    /* 時刻なし行（転換・時間調整など）は末尾へ送らず、直前の時刻行に付随させて
       タイムテーブル通りの位置を保つ（Kota指示 2026-12-09） */
    var firstS = null, runS = null;
    deco.forEach(function (x) { if (x.s != null && firstS == null) firstS = x.s; });
    deco.forEach(function (x) { if (x.s != null) runS = x.s; else x.s = (runS != null ? runS : firstS); });
    rows = deco.sort(function (a, b) {
      if (a.s != null && b.s != null) return a.s - b.s || a.i - b.i;
      return a.i - b.i;
    }).map(function (x) { return x.pr; });
    if (!rows.length) return;
    clean.push({ name: String(st.name || '').trim(), venue: String(st.venue || '').trim(), kind: st.kind === 'merch' ? 'merch' : 'stage', rows: rows });
  });
  if (!clean.length) return note ? JSON.stringify({ rows: [], note: note }) : '';
  var single = clean[0];
  if (clean.length === 1 && single.name === '' && single.venue === '' && single.kind !== 'merch') {
    return JSON.stringify({ rows: single.rows, note: note });
  }
  var merged = [];
  clean.forEach(function (st) {
    st.rows.forEach(function (pr) {
      var prefix = st.kind === 'merch' ? (st.name ? '【物販：' + st.name + '】' : '【物販】') : (st.name ? '【' + st.name + '】' : '');
      merged.push([pr[0], prefix + pr[1]]);
    });
  });
  return JSON.stringify({ rows: merged, note: note, stages: clean });
}

/* ===== v2026-12-08g: 完結イベント／チェック台帳／作業メモ ===== */
// 「完結イベント」タブの付け外し（詳細未発表タブと同じ方式）
function kgSetDetailsClosed_(ss, id, on) {
  id = parseInt(id, 10);
  if (isNaN(id)) return;
  var sh = ss.getSheetByName('完結イベント');
  if (!sh) {
    sh = ss.insertSheet('完結イベント');
    sh.getRange(1, 1, 1, 2).setValues([['イベントID', '更新日時']]);
  }
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][0], 10) === id) {
      if (!on) sh.deleteRow(r + 1);
      return;
    }
  }
  if (on) sh.appendRow([String(id), nowLabel_()]);
}

function kgCheckSheet_(ss) {
  var sh = ss.getSheetByName('チェック台帳');
  if (!sh) {
    sh = ss.insertSheet('チェック台帳');
    sh.getRange(1, 1, 1, 6).setValues([['種別', '名前', '別名', '最終確認日', '確認経路', 'チェック概要']]);
  }
  if (String(sh.getRange(1, 6).getValue() || '') !== 'チェック概要') sh.getRange(1, 6).setValue('チェック概要');
  if (String(sh.getRange(1, 7).getValue() || '') !== '経路URL') sh.getRange(1, 7).setValue('経路URL');
  return sh;
}
function kgTodayJst_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
}
// チェック台帳: checkMark=今日確認済みにする（無ければ追加して印）/
// checkAdd=台帳へ追加だけ（確認日は空のまま）
function kgApplyCheck_(ss, payload, mark) {
  var kind = String(payload.targetKind || '').trim();
  var name = String(payload.name || '').trim();
  if (!kind || !name) return;
  var sh = kgCheckSheet_(ss);
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]).trim() === kind && String(data[r][1]).trim() === name) {
      if (mark) {
        sh.getRange(r + 1, 4).setValue(kgTodayJst_());
        sh.getRange(r + 1, 5).setValue(String(payload.source || 'スマホ管理画面'));
      }
      return;
    }
  }
  sh.appendRow([kind, name, '', mark ? kgTodayJst_() : '', mark ? String(payload.source || 'スマホ管理画面') : '', '', String(payload.routes || '')]);
  logChange_(ss, '編集入力', 'admin', mark ? 'チェック確認' : 'チェック台帳追加', '', name, kind);
}

// チェック概要（非公開メモ）: 対象ごとの自由記述。行が無ければ作ってメモを入れる
function kgApplyCheckNote_(ss, payload) {
  var kind = String(payload.targetKind || '').trim();
  var name = String(payload.name || '').trim();
  if (!kind || !name) return;
  var note = String(payload.note || '');
  var sh = kgCheckSheet_(ss);
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]).trim() === kind && String(data[r][1]).trim() === name) {
      sh.getRange(r + 1, 6).setValue(note);
      logChange_(ss, '編集入力', 'admin', 'チェック概要', '', name, kind);
      return;
    }
  }
  sh.appendRow([kind, name, '', String(payload.last || ''), String(payload.source || ''), note]);
  logChange_(ss, '編集入力', 'admin', 'チェック概要', '', name, kind);
}

// 確認の取り消し: 最終確認日だけを消す（登録自体は残す。スペース版のチェック外しと同じ）
function kgApplyCheckClear_(ss, payload) {
  var kind = String(payload.targetKind || '').trim();
  var name = String(payload.name || '').trim();
  if (!kind || !name) return;
  var sh = kgCheckSheet_(ss);
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]).trim() === kind && String(data[r][1]).trim() === name) {
      sh.getRange(r + 1, 4).setValue('');
      logChange_(ss, '編集入力', 'admin', 'チェック確認取消', '', name, kind);
      return;
    }
  }
}
// チェック経路URL（複数・改行区切り）の保存。行が無ければ作る
function kgApplyCheckRoutes_(ss, payload) {
  var kind = String(payload.targetKind || '').trim();
  var name = String(payload.name || '').trim();
  if (!kind || !name) return;
  var routes = String(payload.routes || '');
  var sh = kgCheckSheet_(ss);
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]).trim() === kind && String(data[r][1]).trim() === name) {
      sh.getRange(r + 1, 7).setValue(routes);
      logChange_(ss, '編集入力', 'admin', 'チェック経路', '', name, kind);
      return;
    }
  }
  sh.appendRow([kind, name, '', String(payload.last || ''), String(payload.source || ''), '', routes]);
  logChange_(ss, '編集入力', 'admin', 'チェック経路', '', name, kind);
}

// 作業メモ（非公開）: イベントIDごとの管理用メモ。空メモは行を消す
function kgApplyMemo_(ss, payload) {
  var id = parseInt(payload.eventId || '', 10);
  if (isNaN(id)) return;
  var memo = String(payload.memo || '').trim();
  var sh = ss.getSheetByName('作業メモ');
  if (!sh) {
    sh = ss.insertSheet('作業メモ');
    sh.getRange(1, 1, 1, 3).setValues([['イベントID', 'メモ', '更新日時']]);
  }
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][0], 10) === id) {
      if (memo) sh.getRange(r + 1, 2, 1, 2).setValues([[memo, nowLabel_()]]);
      else sh.deleteRow(r + 1);
      return;
    }
  }
  if (memo) sh.appendRow([String(id), memo, nowLabel_()]);
}
