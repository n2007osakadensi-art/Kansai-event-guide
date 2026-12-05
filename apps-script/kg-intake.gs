/**
 * 関西イベントガイド: 外部AI入力の自動取り込み（Apps Script）
 *
 * 役割: 公開シートの「外部AI入力」タブに提出された調査結果を、Claude を介さずに
 * スマホ対応版の表示用タブ（events / events_lite / events_details / events_images）へ
 * 自動で反映する。画像は Google ドライブの公開フォルダへコピーして公開URL化する。
 *
 * 設計方針（2026-12-06、Kota）:
 * - 正本はスプレッドシート。誰が書いても、シートに正しく書かれていれば表示される
 * - 判断が要るもの（重複の疑い、会場が特定できない、画像が取れない、必須不足）は
 *   自動で進めず「保留」にして処理メモに理由を書く。表示側は壊れない
 * - 既存イベントへの補完は、空欄のセルだけを埋める（既存値を上書きしない）
 *
 * 設置方法:
 * 1. 公開シート（関西イベントガイド公開データ）を開き、拡張機能 > Apps Script で
 *    このファイルの内容を貼り付ける
 * 2. kgSetup() を1回実行する（10分ごとの自動実行トリガーが作られる）
 *    初回はドライブへのアクセス許可ダイアログが出るので許可する
 * 3. 画像の保存先フォルダは初回実行時に「関西イベントガイド画像」という名前で
 *    ドライブに自動作成される。別のフォルダを使いたい場合は、下の IMAGE_FOLDER_ID に
 *    そのフォルダのIDを入れる
 *
 * 手動実行: kgPromoteIntake() を実行すると、その時点の未処理分を処理する。
 *
 * 画像の取得と表示枚数について:
 * - 提出された画像URLはすべて取得を試みる（ブラウザの User-Agent を付け、失敗時は
 *   1回だけ再試行する）。画像でない応答（HTMLページ等）は画像として扱わない
 * - 取得できた画像は全枚ドライブへ公開し、events_images タブへ
 *   （id / imageCount / imageUrls のJSON配列）で書く。スマホ対応版はこのタブと
 *   GitHub側の対応表のうち「枚数の多い方」を表示に使うため、新規登録では
 *   提出された枚数がそのまま表示枚数になる
 * - 一部の画像だけ取得できた場合は、取れた分で登録し、処理メモに
 *   「画像N枚中M枚を公開」と残す。全滅の場合は保留にする
 * - 同じ画像URLの再提出で二重にコピーしないよう、「画像公開台帳」タブに
 *   元URL→公開URLの対応を記録し、再利用する（台帳は自動で作られる）
 * - 既知の制限: 既存イベントへの画像追加で、そのイベントに GitHub 側の対応表
 *   （assets/event-images.json）にシート側より多い枚数がある場合、追加分は
 *   対応表の次回再生成まで表示に出ないことがある。処理メモにその旨は残る
 *
 * 更新の記録について:
 * - 新規登録・補完のたびに「更新履歴」タブへ（日時／経路／記入者／種別／
 *   イベントID／イベント名／内容）を1行残す。第三者がいつ何を更新したかが
 *   後から分かるようにするためで、この記録は消さない
 */

// ===== 設定 =====
var KG_CONFIG = {
  IMAGE_FOLDER_ID: '',        // 空なら「関西イベントガイド画像」フォルダを自動作成して使う
  IMAGE_FOLDER_NAME: '関西イベントガイド画像',
  MAX_ROWS_PER_RUN: 20,       // 1回の実行で処理する上限（実行時間制限への安全弁）
  DRIVE_URL_PREFIX: 'https://drive.google.com/thumbnail?id=',
  DRIVE_URL_SUFFIX: '&sz=w1600'
};

// 外部AI入力タブの列（1始まり。ヘッダー名で引くので並びが変わっても動く）
var INTAKE_COLS = ['処理状況','対象イベントID','イベント名','開催日','終了日','時刻ラベル','会場','会場補足','カテゴリ','料金','出演者','詳細・タイムテーブル','チケットリンク','公式リンク','画像URL','指摘・提案内容','根拠URL','記入者','記入日時','処理メモ'];

// events タブの列順（28列）
var EVENTS_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_lite タブの列順（21列）
var LITE_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_details タブの列順（13列）
var DETAILS_COLS = ['id','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','notes','venues','ticketLinks','viewingOptions','linkEventPage'];

// ===== 設置 =====
function kgSetup() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgPromoteIntake') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgPromoteIntake').timeBased().everyMinutes(10).create();
}

// ===== 本体 =====
function kgPromoteIntake() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // 前の実行がまだ動いている
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var intake = ss.getSheetByName('外部AI入力');
    var eventsSheet = ss.getSheetByName('events');
    var liteSheet = ss.getSheetByName('events_lite');
    var detailsSheet = ss.getSheetByName('events_details');
    var imagesSheet = ss.getSheetByName('events_images');
    var venuesSheet = ss.getSheetByName('venues');
    if (!intake || !eventsSheet || !liteSheet || !detailsSheet || !imagesSheet) return;

    var inHead = headerIndex(intake);
    var evHead = headerIndex(eventsSheet);
    var venueMap = buildVenueMap(venuesSheet); // 会場名 -> {area, prefecture}
    var eventsData = eventsSheet.getDataRange().getValues();
    var maxId = 0;
    var byIdRow = {};   // id -> events の行番号（1始まり、ヘッダー含む）
    var dupKeys = {};   // title|date|venue -> id
    for (var r = 1; r < eventsData.length; r++) {
      var id = parseInt(eventsData[r][evHead['id']], 10);
      if (!isNaN(id)) {
        if (id > maxId) maxId = id;
        byIdRow[id] = r + 1;
        dupKeys[dupKey(eventsData[r][evHead['title']], eventsData[r][evHead['date']], eventsData[r][evHead['venue']])] = id;
      }
    }

    var data = intake.getDataRange().getValues();
    var processed = 0;
    for (var i = 1; i < data.length; i++) {
      if (processed >= KG_CONFIG.MAX_ROWS_PER_RUN) break;
      var row = data[i];
      var status = String(row[inHead['処理状況']] || '').trim();
      if (status !== '') continue; // 処理済み・保留は触らない
      processed++;
      try {
        handleIntakeRow_(ss, intake, i + 1, row, inHead, {
          eventsSheet: eventsSheet, liteSheet: liteSheet, detailsSheet: detailsSheet,
          imagesSheet: imagesSheet, venueMap: venueMap, byIdRow: byIdRow,
          dupKeys: dupKeys, nextId: function () { return ++maxId; }
        });
      } catch (e) {
        setIntakeResult_(intake, i + 1, inHead, '保留', '自動処理でエラー: ' + e.message);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function handleIntakeRow_(ss, intake, rowNum, row, inHead, ctx) {
  function v(name) { return String(row[inHead[name]] || '').trim(); }
  var title = v('イベント名'), date = v('開催日'), venue = v('会場');
  var targetId = parseInt(v('対象イベントID'), 10);

  // 必須チェック
  if (!title || !date || !venue) return setIntakeResult_(intake, rowNum, inHead, '保留', '必須不足（イベント名・開催日・会場のいずれかが空）');
  if (!v('根拠URL')) return setIntakeResult_(intake, rowNum, inHead, '保留', '根拠URLが無い（一次情報のURLが必須）');

  // 画像URLの解釈
  var noteText = v('指摘・提案内容');
  var noImage = /画像なし/.test(noteText);
  var srcUrls = splitUrls(v('画像URL'));
  if (srcUrls.length === 0 && !noImage) {
    return setIntakeResult_(intake, rowNum, inHead, '保留', '画像URLが無く、「画像なし（公式に存在しない）」の明記も無い');
  }

  // 補完モード（対象イベントIDあり）
  if (!isNaN(targetId) && ctx.byIdRow[targetId]) {
    var pubR = publishImages_(ss, srcUrls, targetId);
    fillExisting_(ss, ctx, targetId, row, inHead, pubR.urls);
    logChange_(ss, '外部AI入力', v('記入者'), '補完', targetId, title, '空欄補完・画像' + pubR.urls.length + '枚');
    return setIntakeResult_(intake, rowNum, inHead, '補完済み（id ' + targetId + '）',
      nowLabel_() + ' Apps Script処理: 既存イベントの空欄を補完' + imageNote_(srcUrls, pubR));
  }

  // 重複チェック（タイトル・日付・会場が完全一致する既存があるものは自動登録しない）
  var dk = dupKey(title, date, venue);
  if (ctx.dupKeys[dk]) {
    return setIntakeResult_(intake, rowNum, inHead, '保留',
      '掲載済みの可能性（id ' + ctx.dupKeys[dk] + ' とタイトル・日付・会場が一致）。補完なら対象イベントIDを入れて再提出');
  }

  // 会場プロフィールからエリア・府県を引く（引けない会場は判断が要るので保留）
  var vp = ctx.venueMap[venue];
  if (!vp) {
    return setIntakeResult_(intake, rowNum, inHead, '保留', '会場「' + venue + '」が venues タブに無く、エリア・府県を特定できない');
  }

  // 新規登録
  var newId = ctx.nextId();
  var pub = publishImages_(ss, srcUrls, newId);
  if (srcUrls.length > 0 && pub.urls.length === 0) {
    return setIntakeResult_(intake, rowNum, inHead, '保留', '画像を1枚も取得できなかった（URL切れ・取得拒否・画像でない応答の可能性）');
  }
  var times = parseTimes_(v('時刻ラベル'));
  var priceInfo = parsePrice_(v('料金'));
  var ev = {
    id: String(newId), title: title, date: date, dateEnd: v('終了日'), timeLabel: v('時刻ラベル'),
    startMin: times.start, endMin: times.end, venue: venue, area: vp.area, prefecture: vp.prefecture,
    category: v('カテゴリ'), categories: v('カテゴリ'), price: v('料金'),
    performers: v('出演者'), description: v('詳細・タイムテーブル'),
    linkWeb: v('公式リンク'), linkTicket: v('チケットリンク'), linkX: '', linkInstagram: '',
    organizerName: '', imageUrl: pub.urls.length ? pub.urls[0] : '', venueSpaceNote: v('会場補足'),
    isFree: priceInfo.isFree, priceClass: priceInfo.priceClass, views: '', impressions: '',
    performersNone: '', relatedEventIds: '',
    notes: '', venues: '', ticketLinks: '', viewingOptions: '', linkEventPage: ''
  };
  appendRowByHeader_(ctx.eventsSheet, EVENTS_COLS, ev);
  appendRowByHeader_(ctx.liteSheet, LITE_COLS, ev);
  appendRowByHeader_(ctx.detailsSheet, DETAILS_COLS, ev);
  if (pub.urls.length) {
    ctx.imagesSheet.appendRow([String(newId), String(pub.urls.length), JSON.stringify(pub.urls)]);
  }
  ctx.byIdRow[newId] = ctx.eventsSheet.getLastRow();
  ctx.dupKeys[dk] = newId;
  logChange_(ss, '外部AI入力', v('記入者'), '新規登録', newId, title, '画像' + pub.urls.length + '枚');
  return setIntakeResult_(intake, rowNum, inHead, '掲載済み（id ' + newId + '）',
    nowLabel_() + ' Apps Script処理: 新規登録' + imageNote_(srcUrls, pub));
}

// 既存イベントの空欄だけを埋める（上書きしない）
function fillExisting_(ss, ctx, id, row, inHead, pubUrls) {
  function v(name) { return String(row[inHead[name]] || '').trim(); }
  var times = parseTimes_(v('時刻ラベル'));
  var fills = {
    title: v('イベント名'), date: v('開催日'), dateEnd: v('終了日'), timeLabel: v('時刻ラベル'),
    startMin: times.start, endMin: times.end, venue: v('会場'), venueSpaceNote: v('会場補足'),
    category: v('カテゴリ'), categories: v('カテゴリ'), price: v('料金'),
    performers: v('出演者'), description: v('詳細・タイムテーブル'),
    linkWeb: v('公式リンク'), linkTicket: v('チケットリンク')
  };
  var sheets = [
    { sheet: ctx.eventsSheet, cols: EVENTS_COLS },
    { sheet: ctx.liteSheet, cols: LITE_COLS },
    { sheet: ctx.detailsSheet, cols: DETAILS_COLS }
  ];
  for (var s = 0; s < sheets.length; s++) {
    var sh = sheets[s].sheet, cols = sheets[s].cols;
    var head = headerIndex(sh);
    var data = sh.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      if (parseInt(data[r][head['id']], 10) !== id) continue;
      for (var c = 0; c < cols.length; c++) {
        var key = cols[c];
        if (!(key in fills)) continue;
        var cur = String(data[r][head[key]] || '').trim();
        if (cur === '' && fills[key] !== '' && fills[key] != null) {
          sh.getRange(r + 1, head[key] + 1).setValue(fills[key]);
        }
      }
      // 画像: imageUrl が空なら1枚目を入れる
      if (head['imageUrl'] != null && pubUrls.length) {
        var curImg = String(data[r][head['imageUrl']] || '').trim();
        if (curImg === '') sh.getRange(r + 1, head['imageUrl'] + 1).setValue(pubUrls[0]);
      }
      break;
    }
  }
  // events_images: 既存があれば未掲載のURLだけ追加、無ければ行を作る
  if (pubUrls.length) {
    var ish = ctx.imagesSheet;
    var idata = ish.getDataRange().getValues();
    var found = false;
    for (var j = 1; j < idata.length; j++) {
      if (parseInt(idata[j][0], 10) !== id) continue;
      found = true;
      var cur = [];
      try { cur = JSON.parse(String(idata[j][2] || '[]')); } catch (e) { cur = []; }
      var merged = cur.slice();
      for (var k = 0; k < pubUrls.length; k++) if (merged.indexOf(pubUrls[k]) < 0) merged.push(pubUrls[k]);
      ish.getRange(j + 1, 2).setValue(String(merged.length));
      ish.getRange(j + 1, 3).setValue(JSON.stringify(merged));
      break;
    }
    if (!found) ish.appendRow([String(id), String(pubUrls.length), JSON.stringify(pubUrls)]);
  }
}

// ===== 画像の公開（ドライブへコピー） =====
// 戻り値: { urls: [公開URL], failed: 取得できなかった枚数 }
function publishImages_(ss, srcUrls, eventId) {
  var res = { urls: [], failed: 0 };
  if (!srcUrls.length) return res;
  var folder = imageFolder_();
  var ledger = imageLedger_(ss);
  for (var i = 0; i < srcUrls.length; i++) {
    var src = srcUrls[i];
    if (ledger.map[src]) { res.urls.push(ledger.map[src]); continue; } // 公開済みは再利用（二重コピー防止）
    var blob = fetchImage_(src);
    if (!blob) { res.failed++; continue; }
    try {
      var file = folder.createFile(blob.setName('ev' + eventId + '-' + (i + 1)));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var pub = KG_CONFIG.DRIVE_URL_PREFIX + file.getId() + KG_CONFIG.DRIVE_URL_SUFFIX;
      ledger.sheet.appendRow([src, pub, String(eventId), nowLabel_()]);
      ledger.map[src] = pub;
      res.urls.push(pub);
    } catch (e) { res.failed++; }
  }
  return res;
}

// 画像を取得する。ブラウザの User-Agent を付け、失敗時は1回だけ再試行する。
// 画像でない応答（HTMLページ等）は null を返し、画像として扱わない
function fetchImage_(url) {
  var opts = {
    muteHttpExceptions: true, followRedirects: true,
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      'Accept': 'image/*,*/*'
    }
  };
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      var resp = UrlFetchApp.fetch(url, opts);
      if (resp.getResponseCode() === 200) {
        var blob = resp.getBlob();
        var ct = (blob.getContentType() || '').toLowerCase();
        if (ct.indexOf('image/') === 0) return blob;
        return null;
      }
    } catch (e) { /* 次の試行へ */ }
    if (attempt === 0) Utilities.sleep(1500);
  }
  return null;
}

// 画像公開台帳（元URL→公開URL）。再提出で同じ画像を二重にコピーしないための記録
function imageLedger_(ss) {
  var sh = ss.getSheetByName('画像公開台帳');
  if (!sh) {
    sh = ss.insertSheet('画像公開台帳');
    sh.appendRow(['元URL', '公開URL', 'イベントID', '公開日時']);
  }
  var map = {};
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (data[r][0] && data[r][1]) map[String(data[r][0])] = String(data[r][1]);
  }
  return { sheet: sh, map: map };
}

function imageNote_(srcUrls, pubR) {
  if (!srcUrls.length) return '（画像なし）';
  if (pubR.failed === 0) return '（画像' + pubR.urls.length + '枚をドライブへ公開）';
  return '（画像' + srcUrls.length + '枚中' + pubR.urls.length + '枚を公開、' + pubR.failed + '枚は取得失敗）';
}

// 更新履歴タブへ1行残す（第三者が更新したことが後から分かるようにするため）
function logChange_(ss, route, actor, kind, id, title, summary) {
  var sh = ss.getSheetByName('更新履歴');
  if (!sh) {
    sh = ss.insertSheet('更新履歴');
    sh.appendRow(['日時', '経路', '記入者', '種別', 'イベントID', 'イベント名', '内容']);
  }
  sh.appendRow([nowLabel_(), route, actor || '', kind, String(id || ''), title || '', summary || '']);
}

function imageFolder_() {
  if (KG_CONFIG.IMAGE_FOLDER_ID) return DriveApp.getFolderById(KG_CONFIG.IMAGE_FOLDER_ID);
  var it = DriveApp.getFoldersByName(KG_CONFIG.IMAGE_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(KG_CONFIG.IMAGE_FOLDER_NAME);
}

// ===== 小物 =====
function headerIndex(sheet) {
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var idx = {};
  for (var i = 0; i < head.length; i++) idx[String(head[i]).trim()] = i;
  return idx;
}

function appendRowByHeader_(sheet, cols, obj) {
  var head = headerIndex(sheet);
  var row = [];
  for (var i = 0; i < sheet.getLastColumn(); i++) row.push('');
  for (var c = 0; c < cols.length; c++) {
    var key = cols[c];
    if (head[key] != null && obj[key] != null) row[head[key]] = obj[key];
  }
  sheet.appendRow(row);
}

function buildVenueMap(venuesSheet) {
  var map = {};
  if (!venuesSheet) return map;
  var head = headerIndex(venuesSheet);
  var data = venuesSheet.getDataRange().getValues();
  // venues タブの列名ゆれに備え、名前・エリア・府県の列を探す
  var nameKey = pickKey_(head, ['name', '会場名', 'title']);
  var areaKey = pickKey_(head, ['area', 'エリア']);
  var prefKey = pickKey_(head, ['prefecture', '府県', '都道府県']);
  if (nameKey == null) return map;
  for (var r = 1; r < data.length; r++) {
    var nm = String(data[r][head[nameKey]] || '').trim();
    if (!nm) continue;
    map[nm] = {
      area: areaKey != null ? String(data[r][head[areaKey]] || '').trim() : '',
      prefecture: prefKey != null ? String(data[r][head[prefKey]] || '').trim() : ''
    };
  }
  return map;
}

function pickKey_(head, cands) {
  for (var i = 0; i < cands.length; i++) if (head[cands[i]] != null) return cands[i];
  return null;
}

function dupKey(title, date, venue) {
  return String(title || '').trim() + '|' + normalizeDate_(date) + '|' + String(venue || '').trim();
}

function normalizeDate_(d) {
  var s = String(d || '').trim().replace(/\//g, '-');
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return s;
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}

// 時刻ラベルから開始・終了（分）を推定する。開演/START を開始、終演/END を終了として優先
function parseTimes_(label) {
  var s = String(label || '');
  function toMin(h, m) { return String(parseInt(h, 10) * 60 + parseInt(m, 10)); }
  var start = '', end = '';
  var mStart = s.match(/(?:開演|START|開場|OPEN)\s*(\d{1,2}):(\d{2})/i);
  var mEnd = s.match(/(?:終演|END|CLOSE)\s*(\d{1,2}):(\d{2})/i);
  var all = s.match(/(\d{1,2}):(\d{2})/g) || [];
  if (mStart) start = toMin(mStart[1], mStart[2]);
  else if (all.length) { var p = all[0].split(':'); start = toMin(p[0], p[1]); }
  if (mEnd) end = toMin(mEnd[1], mEnd[2]);
  return { start: start, end: end };
}

// 料金テキストから無料フラグと区分を推定する
function parsePrice_(price) {
  var s = String(price || '');
  if (/一部有料/.test(s)) return { isFree: 'FALSE', priceClass: 'partial' };
  if (/無料|フリー/.test(s) && !/有料/.test(s.replace(/観覧無料|入場無料/g, ''))) return { isFree: 'TRUE', priceClass: 'free' };
  if (/^不明|未定|記載なし/.test(s) || s === '') return { isFree: 'FALSE', priceClass: '' };
  return { isFree: 'FALSE', priceClass: 'paid' };
}

function splitUrls(s) {
  if (!s) return [];
  var parts = String(s).split(/[\s,、\n]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var u = parts[i].trim();
    if (/^https?:\/\//.test(u) && !/不明|なし/.test(u)) out.push(u);
  }
  return out;
}

function setIntakeResult_(intake, rowNum, inHead, status, memo) {
  intake.getRange(rowNum, inHead['処理状況'] + 1).setValue(status);
  if (inHead['処理メモ'] != null) intake.getRange(rowNum, inHead['処理メモ'] + 1).setValue(memo);
}

function nowLabel_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
}
