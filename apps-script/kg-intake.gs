// version: 2026-12-25a（2026-12-25: 詳細の時刻行3本以上を{rows,note} JSONへ構造化してdescriptionへ保存。
// 追加: 対象IDの三点照合・[上書き]対象ID必須・提出37列(U〜AK)の取込＋出演キャンセル対応。2026-12-08e の内容を含む）
/**
 * 関西イベントガイド: 外部AI入力の自動取り込み（Apps Script）
 *
 * 役割: 公開シートの「外部AI入力」タブに提出された調査結果を、Claude を介さずに
 * スマホ対応版の表示用タブ（events / events_lite / events_details / events_images）へ
 * 自動で反映する。画像は登録の瞬間は提出URLのまま表示し（表示を遅らせないため）、
 * その後の保全段でドライブへコピーして差し替える。保管先が本命で、URL表示は
 * コピーが済むまでの仮の姿（2026-12-07、Kota の指摘で確定）。
 *
 * 設計方針（2026-12-06、Kota）:
 * - 正本はスプレッドシート。誰が書いても、シートに正しく書かれていれば表示される
 * - 判断が要るもの（重複の疑い、会場が特定できない、必須不足）は
 *   自動で進めず「保留」にして処理メモに理由を書く。表示側は壊れない
 * - 画像の取得可否では公演の登録を止めない（拾えない時は画像なしで載せる）
 * - 既存イベントへの補完は、空欄のセルだけを埋める（既存値を上書きしない）
 *
 * 設置方法:
 * 1. 公開シート（関西イベントガイド公開データ）を開き、拡張機能 > Apps Script で
 *    このファイルの内容を貼り付ける
 * 2. kgSetup() を1回実行する（5分ごとの自動実行トリガーが作られる。
 *    再実行すると既存トリガーも新しい間隔で作り直される）
 *    初回はスプレッドシートへのアクセス許可ダイアログが出るので許可する
 *
 * 手動実行: kgPromoteIntake() を実行すると、その時点の未処理分を処理する。
 *
 * 画像の扱いについて:
 * - 保管先（ドライブの公開コピー）が本命。提出URLのままの表示は、コピーが
 *   済むまでの仮の姿で、元が消えれば表示も消える前提に立つ（2026-11-25 の
 *   Kota の決め。2026-12-07 に本人が再確認）
 * - 登録の瞬間にドライブコピーを挟まないのは表示を遅らせないため
 *   （2026-12-06 の見直し: コピー段の承認不足で自動実行が全滅する・取得
 *   失敗で公演ごと保留になる事故があったため、コピーは登録と切り分けた）
 * - 画像の取得可否で公演の登録を止めない。URLが後で切れていた場合は、
 *   補完の再提出で差し替える
 * - 直URLのまま登録された画像は、取り込みの後段でドライブへ移し替える
 *   （kgRehostImages_、2026-12-07 追加。新しい登録から先に、1回10枚まで。
 *   コピーに失敗しても取り込みは止めず、次回に持ち越す）
 * - 取得できないURL（画像でない応答・期限切れ等）は失敗回数を数え、
 *   別々の実行で3回失敗したら表示用データから外し、更新履歴に残す。
 *   ただし取得ブロック（403・タイムアウト等）は失敗に数えず、
 *   表示を残したまま再試行を持ち越す（2026-12-07 追加）
 *   （「画像保全失敗」タブで回数を管理。2026-12-07 追加）
 * - 補完で画像を追加するとき、events_images の配列の先頭は必ず既存の
 *   1枚目（events 側の imageUrl）にそろえる。そろえないと複数画像タブを
 *   優先するスマホ側の表示で1枚目が消える（2026-12-07 修正）
 * - 提出された画像は全枚 events_images タブへ（id / imageCount /
 *   imageUrls のJSON配列）で書く。スマホ対応版はこのタブと GitHub側の
 *   対応表のうち「枚数の多い方」を表示に使うため、新規登録では
 *   提出された枚数がそのまま表示枚数になる
 * - 「画像なし（公式に存在しない）」の明記は、画像URL欄・指摘・提案内容欄の
 *   どちらに書かれていても有効とする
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
  // 表示はサムネイル形式（直接リンク形式はアクセス制限に当たりやすいため使わない）。
  // 画質の条件はスペース版＋スマホ版の時代の最大条件に合わせる（原寸のまま・
  // 画質は落とさない。guide-docs/workflow.md の公開URL化ルール）。保管ファイルは
  // 取得した原本バイトの無加工コピーで、表示幅も原寸を超えない範囲＝実質原寸にする
  DRIVE_URL_SUFFIX: '&sz=w4096'
};

// 外部AI入力タブの列（1始まり。ヘッダー名で引くので並びが変わっても動く）
var INTAKE_COLS = ['処理状況','対象イベントID','イベント名','開催日','終了日','時刻ラベル','会場','会場補足','カテゴリ','料金','出演者','詳細・タイムテーブル','チケットリンク','公式リンク','画像URL','指摘・提案内容','根拠URL','記入者','記入日時','処理メモ','出演メンバー','欠席メンバー','主催者','公式X','公式Instagram','イベント詳細ページ','備考','視聴オプション','主催公式サイト','主催X','主催Instagram','出演キャンセル']; // A〜AK相当（AF〜AJ判定列は提出禁止のため取込対象外）

// events タブの列順（28列）
var EVENTS_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_lite タブの列順（21列）
var LITE_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_details タブの列順（13列）
var DETAILS_COLS = ['id','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','notes','venues','ticketLinks','viewingOptions','linkEventPage','appearingMembers','absentMembers','cancelledPerformers'];

// ===== 設置 =====
// 対象は公開シート固定（2026-12-06）: どのプロジェクトに貼っても公開シートを処理する
var KG_PUBLIC_SHEET_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
function kgPublicSs_() {
  try { var ss = SpreadsheetApp.openById(KG_PUBLIC_SHEET_ID); if (ss) return ss; } catch (e) {}
  return SpreadsheetApp.getActiveSpreadsheet();
}

function kgSetup() {
  // 既存トリガーは作り直す（間隔変更を再実行だけで反映するため。2026-12-07: 10分→5分）
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgPromoteIntake') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('kgPromoteIntake').timeBased().everyMinutes(5).create();
}

// ===== 本体 =====
function kgPromoteIntake() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // 前の実行がまだ動いている
  try {
    var ss = kgPublicSs_();
    var intake = ss.getSheetByName('外部AI入力');
    var eventsSheet = ss.getSheetByName('events');
    var liteSheet = ss.getSheetByName('events_lite');
    var detailsSheet = ss.getSheetByName('events_details');
    var imagesSheet = ss.getSheetByName('events_images');
    var venuesSheet = ss.getSheetByName('venues');
    if (!intake || !eventsSheet || !liteSheet || !detailsSheet || !imagesSheet) return;

    var inHead = headerIndex(intake);
    var evHead = headerIndex(eventsSheet);
    var venueMap = buildVenueMap(venuesSheet, liteSheet); // 会場名 -> {area, prefecture}
    var eventsData = eventsSheet.getDataRange().getValues();
    var maxId = 0;
    var byIdRow = {};   // id -> events の行番号（1始まり、ヘッダー含む）
    // 画像だけ残った行（過去に使われたID）も採番の上限に含める。
    // IDの再利用で別公演の画像が付く事故を防ぐ（2026-12-07）
    if (imagesSheet) {
      var imgIdData = imagesSheet.getDataRange().getValues();
      for (var ir9 = 1; ir9 < imgIdData.length; ir9++) {
        var iid9 = parseInt(imgIdData[ir9][0], 10);
        if (!isNaN(iid9) && iid9 > maxId) maxId = iid9;
      }
    }

    var dupKeys = {};   // title|date|venue -> [{id, timeLabel}]（2部制など同名公演は時刻で区別する）
    var byIdInfo = {};  // id -> {title,date,venue}（対象IDの三点照合用 2026-12-25）
    for (var r = 1; r < eventsData.length; r++) {
      var id = parseInt(eventsData[r][evHead['id']], 10);
      if (!isNaN(id)) {
        if (id > maxId) maxId = id;
        byIdRow[id] = r + 1;
        byIdInfo[id] = { title: String(eventsData[r][evHead['title']] || '').trim(), date: String(eventsData[r][evHead['date']] || ''), venue: String(eventsData[r][evHead['venue']] || '').trim() };
        var dk0 = dupKey(eventsData[r][evHead['title']], eventsData[r][evHead['date']], eventsData[r][evHead['venue']]);
        if (!dupKeys[dk0]) dupKeys[dk0] = [];
        dupKeys[dk0].push({ id: id, timeLabel: String(eventsData[r][evHead['timeLabel']] || '').trim() });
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
          dupKeys: dupKeys, byIdInfo: byIdInfo, nextId: function () { return ++maxId; }
        });
      } catch (e) {
        setIntakeResult_(intake, i + 1, inHead, '保留', '自動処理でエラー: ' + e.message);
      }
    }

    // 画像の保全（後追いコピー、2026-12-07 追加）: 直URLのまま登録された画像を
    // ドライブの公開フォルダへ移し替え、シート側のURLを差し替える。
    // 元URLが消えても表示が続くようにするための段で、失敗しても取り込み
    // 自体は止めない（2026-12-05 にコピー段の失敗で全滅した事故との切り分け）。
    try { kgRehostImages_(ss, imagesSheet, eventsSheet, liteSheet); } catch (e) { /* 保全は次回に回す */ }
    // 日付セルの自己修復: 文字列のまま書かれた日付を直す（通常は何もしない）
    try { kgRepairDateCells_(eventsSheet, liteSheet); } catch (e) { /* 修復は次回に回す */ }
  } finally {
    lock.releaseLock();
  }
}

// 保管済みとみなすホスト（これ以外は「直URL」として保全対象にする）
var KG_HOSTED_RE = /drive\.google\.com|googleusercontent\.com|cdn\.jsdelivr\.net|raw\.githubusercontent\.com|github\.io|notion/;

// events_images の直URLをドライブへ移し替える（保管が本命で、URL表示は
// コピーが済むまでの仮の姿。新しい登録から先に保全し、1回10枚まで）
// 取得できないURL（画像でない応答・期限切れ等）は失敗回数を数え、
// 別々の実行で3回失敗したら表示用データから外して更新履歴に残す。
// 取得ブロック（403等）は失敗に数えず、表示を残して持ち越す。
// 画像でないURLが残り続けると、スマホ側で「違う画像・壊れた画像」が
// 出続けるため（2026-12-07 追加）
function kgRehostImages_(ss, imagesSheet, eventsSheet, liteSheet) {
  var MAX_PER_RUN = 10;
  var done = 0;
  var replaced = {}; // 元URL -> 公開URL
  var dropped = {}; // 除外したURL -> true
  var remainById = {}; // イベントID -> 除外後に残るURL配列
  var imgData = imagesSheet.getDataRange().getValues();
  for (var r = imgData.length - 1; r >= 1 && done < MAX_PER_RUN; r--) {
    var id = String(imgData[r][0] || '').trim();
    var raw = String(imgData[r][2] || '').trim();
    if (!id || !raw) continue;
    var urls;
    try { urls = JSON.parse(raw); } catch (e) { continue; }
    if (!urls || !urls.length) continue;
    var changed = false;
    for (var i = 0; i < urls.length && done < MAX_PER_RUN; i++) {
      var u = String(urls[i] || '');
      if (!u || KG_HOSTED_RE.test(u)) continue;
      var pubR = publishImages_(ss, [u], id);
      if (pubR.urls.length === 1) {
        replaced[u] = pubR.urls[0];
        urls[i] = pubR.urls[0];
        changed = true;
        done++;
        kgImageFailClear_(ss, u);
        logChange_(ss, '画像保全', 'kg-intake', '画像コピー', id, '', '直URLの画像をドライブ公開URLへ差し替え');
      } else if (KG_LAST_FETCH_KIND === 'blocked') {
        // 取得ブロック（403・タイムアウト等）は「画像が無い」のとは違う。
        // 表示は元のURLのまま残し、失敗回数に数えず次回へ持ち越す
        // （画像はあるのに取得できないだけの公演を落とさない、2026-12-07）
        kgImageFailNote_(ss, u);
      } else if (kgImageFailBump_(ss, u) >= 3) {
        dropped[u] = true;
        urls[i] = '';
        changed = true;
        kgImageFailClear_(ss, u);
        logChange_(ss, '画像保全', 'kg-intake', '画像除外', id, '', '取得できない画像URLを表示用データから除外（3回失敗）: ' + u);
      }
    }
    if (changed) {
      var remain = urls.filter(function (x) { return !!x; });
      remainById[id] = remain;
      if (remain.length) {
        imagesSheet.getRange(r + 1, 2).setValue(String(remain.length));
        imagesSheet.getRange(r + 1, 3).setValue(JSON.stringify(remain));
      } else {
        imagesSheet.deleteRow(r + 1);
      }
    }
  }
  // events_images の先頭URLマップ（過去の取りこぼし空欄も一括修復するため）
  var firstImgById = {};
  var freshImgData = imagesSheet.getDataRange().getValues();
  for (var fr = 1; fr < freshImgData.length; fr++) {
    var fid = String(freshImgData[fr][0] || '').trim();
    if (!fid) continue;
    try {
      var farr = JSON.parse(String(freshImgData[fr][2] || '[]')).filter(function (x) { return !!x; });
      if (farr.length) firstImgById[fid] = farr[0];
    } catch (e) {}
  }

  // events / events_lite の先頭画像（imageUrl）が差し替え・除外の対象、または空欄なら追随させる
  [eventsSheet, liteSheet].forEach(function (sh) {
    if (!sh) return;
    var head = headerIndex(sh);
    var col = head['imageUrl'];
    if (col == null) return;
    var data = sh.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      var eid = String(data[r][head['id']] || '').trim();
      var cur = String(data[r][col] || '').trim();
      if (replaced[cur]) {
        sh.getRange(r + 1, col + 1).setValue(replaced[cur]);
      } else if (dropped[cur]) {
        var remain = remainById[eid] || [];
        sh.getRange(r + 1, col + 1).setValue(remain.length ? remain[0] : '');
      } else if (cur === '' && firstImgById[eid]) {
        sh.getRange(r + 1, col + 1).setValue(firstImgById[eid]);
      }
    }
  });
}

// 画像保全に失敗したURLの回数記録（「画像保全失敗」タブ: URL/失敗回数/最終試行）
function kgImageFailBump_(ss, url) {
  var sh = ss.getSheetByName('画像保全失敗');
  if (!sh) {
    sh = ss.insertSheet('画像保全失敗');
    sh.appendRow(['URL', '失敗回数', '最終試行']);
  }
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]) === url) {
      var n = (parseInt(data[r][1], 10) || 0) + 1;
      sh.getRange(r + 1, 2).setValue(String(n));
      sh.getRange(r + 1, 3).setValue(nowLabel_());
      return n;
    }
  }
  sh.appendRow([url, '1', nowLabel_()]);
  return 1;
}

// 取得ブロックの記録（失敗回数は増やさない。表示から外す判断に使わない）
function kgImageFailNote_(ss, url) {
  var sh = ss.getSheetByName('画像保全失敗');
  if (!sh) {
    sh = ss.insertSheet('画像保全失敗');
    sh.appendRow(['URL', '失敗回数', '最終試行', 'メモ']);
  }
  if (!sh.getRange(1, 4).getValue()) sh.getRange(1, 4).setValue('メモ');
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][0]) === url) {
      sh.getRange(r + 1, 3).setValue(nowLabel_());
      sh.getRange(r + 1, 4).setValue('取得ブロック（403等）のため再試行を持ち越し中');
      return;
    }
  }
  sh.appendRow([url, '0', nowLabel_(), '取得ブロック（403等）のため再試行を持ち越し中']);
}

function kgImageFailClear_(ss, url) {
  var sh = ss.getSheetByName('画像保全失敗');
  if (!sh) return;
  var data = sh.getDataRange().getValues();
  for (var r = data.length - 1; r >= 1; r--) {
    if (String(data[r][0]) === url) sh.deleteRow(r + 1);
  }
}

// 日付セルの自己修復（2026-12-08）: 何らかの経路で 'Tue Dec 08 2026 ...' の
// ような文字列のまま書かれた日付は、スマホ側が日付として読めず表示から
// 落ちる。events / events_lite の date・dateEnd 列を走査し、ISO形式でも
// 日付型でもない文字列セルだけを yyyy-MM-dd に直す。通常は対象0件で、
// 直した時だけ更新履歴に残す
function kgRepairDateCells_(eventsSheet, liteSheet) {
  var fixed = 0;
  [eventsSheet, liteSheet].forEach(function (sh) {
    if (!sh) return;
    var head = headerIndex(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 2) return;
    ['date', 'dateEnd'].forEach(function (key) {
      if (head[key] == null) return;
      var col = head[key] + 1;
      var vals = sh.getRange(1, col, lastRow, 1).getValues();
      for (var r = 1; r < vals.length; r++) {
        var val = vals[r][0];
        if (typeof val !== 'string') continue; // 日付型セルは正常
        var t = val.trim();
        if (!t || /^\d{4}-\d{2}-\d{2}$/.test(t)) continue; // ISO文字列はスマホ側が読める
        var iso = normalizeDate_(t);
        if (iso && iso !== t && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
          sh.getRange(r + 1, col).setValue(iso);
          fixed++;
        }
      }
    });
  });
  if (fixed) {
    try { logChange_(kgPublicSs_(), '自動修復', '', '日付修復', '', '', '文字列の日付セルを ' + fixed + ' 件修復'); } catch (e) {}
  }
  return fixed;
}

// ===== 詳細・タイムテーブル欄の構造化（2026-12-25 追加、Kota報告:
//        AIでイベント追加時にタイムテーブル項目が作成されない） =====
// 外部AIの提出詳細には、時刻行（例: "19:00 オープニング"）がそのまま
// description に書かれていたため、スマホ版の「タイムテーブル」が作られず、
// 時刻行は詳細の文章として表示されるだけだった。ここで登録時に検出・変換する。
// 変換は「時刻で始まる行が3本以上」のときだけ。パースできない時は生テキストの
// まま返す（フェイルクローズ: 最悪でも従来どおりの表示になるだけ）。
// サイト側（index.html parseDescRaw_）と同じ規則で判定すること。
function kgSplitDescriptionAndTimetable_(text) {
  var raw = String(text || '');
  if (!raw.trim()) return null;
  var trimmed = raw.trim();
  if (trimmed.charAt(0) === '{') {
    try { var pre = JSON.parse(trimmed); if (pre && Array.isArray(pre.rows)) return pre; } catch (e) {}
  }
  var lines = trimmed.split(/\r?\n/);
  var reBullet = /^[・\-\u2013\u2014*\u30FB•\s　]*(?:[(（]?\d{1,2}[)）]?[.)、])?\s*/;
  var reRange = /^(\d{1,2})[:：](\d{2})\s*[〜～~\-\uFF0D\u2013\u2014]\s*(\d{1,2})[:：](\d{2})[\s　]*(?:[・\-\u2013\u2014:：]\s*)*(\S.*)$/;
  var reSingle = /^(\d{1,2})[:：](\d{2})[\s　]*(?:[・\-\u2013\u2014:：]\s*)*(\S.*)$/;
  var reTtHead = /^【\s*タイムテーブル/;
  var reAnyHead = /^【.+】$/;
  var rows = [], rest = [], curStage = '';
  for (var li = 0; li < lines.length; li++) {
    var line = lines[li], t = line.trim();
    if (reTtHead.test(t)) continue; // タイムテーブル小見出し自体は捨てる
    if (reAnyHead.test(t)) {
      var mh = /^【(.{1,40}?)】$/.exec(t);
      curStage = mh ? mh[1].trim() : '';
      continue; // 【…】小見出しは以降の行の prefix として使う
    }
    var body = t.replace(reBullet, '');
    var m = body.match(reRange) || body.match(reSingle);
    if (m) {
      var h1 = parseInt(m[1], 10), m1 = parseInt(m[2], 10);
      if (h1 > 29 || m1 > 59) { rest.push(line); continue; }
      var timeCell, act;
      if (m.length === 6) {
        var h2 = parseInt(m[3], 10), m2 = parseInt(m[4], 10);
        if (h2 > 29 || m2 > 59) { rest.push(line); continue; }
        timeCell = m[1] + ':' + m[2] + ' - ' + m[3] + ':' + m[4];
        act = m[5];
      } else {
        timeCell = m[1] + ':' + m[2];
        act = m[3];
      }
      act = String(act || '').trim();
      if (!act) { rest.push(line); continue; }
      rows.push([timeCell, (curStage ? '【' + curStage + '】' : '') + act]);
    } else {
      rest.push(line);
    }
  }
  if (rows.length < 3) return null;
  return { rows: rows, note: rest.join('\n').trim() };
}
function descriptionCellFor_(raw) {
  var split = kgSplitDescriptionAndTimetable_(raw);
  return (split && split.rows && split.rows.length >= 3) ? JSON.stringify(split) : raw;
}

function handleIntakeRow_(ss, intake, rowNum, row, inHead, ctx) {
function v(name) { return String(row[inHead[name]] || '').trim();}
var title = v('イベント名'), date = normalizeDate_(v('開催日')), venue = v('会場');
var targetId = parseInt(v('対象イベントID'), 10);

// 必須チェック
if (!title ||!date ||!venue) return setIntakeResult_(intake, rowNum, inHead, '保留', '必須不足（イベント名・開催日・会場のいずれかが空）');
if (!v('根拠URL')) return setIntakeResult_(intake, rowNum, inHead, '保留', '根拠URLが無い（一次情報のURLが必須）');

// 画像URLの解釈（「画像なし」の明記は画像URL欄・指摘欄のどちらでも有効）
var noteText = v('指摘・提案内容');
// 対象IDの検証（2026-12-25、運用ルール「書込前4重ゲート」の三点一致をGAS側でも強制）:
// [上書き]相当の指示がある場合に対象IDが空/不明なら新規登録に流さない。周知の誤爆防止
var overwriteNote = noteText;
var owRequested = /\[上書き\]/.test(overwriteNote);
if (!isNaN(targetId) && !ctx.byIdRow[targetId]) {
  return setIntakeResult_(intake, rowNum, inHead, '保留',
    '対象イベントID ' + targetId + ' が見つかりません。新規イベントとしての登録は行いません。IDを確認して再提出してください');
}
if (owRequested && isNaN(targetId)) {
  return setIntakeResult_(intake, rowNum, inHead, '保留',
    '[上書き] の指示には対象イベントID（B列）が必要です。B列に対象IDを入れて再提出してください。新規イベントとしての登録は行いません');
}
// 三点照合: 対象IDが既存イベントを指す場合、タイトルが似ておらず、かつ日付か会場も一致しない提出は
// 別公演への着弾（上書き事故）の可能性が高いので保留にする（2026-12-25）
if (!isNaN(targetId) && ctx.byIdRow[targetId]) {
  var info = (ctx.byIdInfo || {})[targetId];
  if (info) {
    var normT = function (x) { return String(x || '').replace(/[\s　]/g, '').toLowerCase(); };
    var titleSim = normT(info.title) === normT(title);
    var dateSame = normalizeDate_(info.date) === date;
    var venueSame = String(info.venue || '').trim() === String(venue || '').trim();
    if (!titleSim && (!dateSame || !venueSame)) {
      return setIntakeResult_(intake, rowNum, inHead, '保留',
        '対象ID照合NG（id ' + targetId + ': 既存「' + info.title + '／' + normalizeDate_(info.date) + '／' + info.venue + '」と提出「' + title + '／' + date + '／' + venue + '」でタイトルが似ておらず、日付または会場も一致しません。IDを確認してください）');
    }
  }
}
var noImage = /画像なし/.test(noteText) || /画像なし/.test(v('画像URL'));
var srcUrls = splitUrls(v('画像URL'));
// 共用部品の画像（他公演のバナー・サイトのパネル・ロゴ等）は、その
// 公演の画像ではないので受け付けない（2026-12-07、違う画像事故の対策。
// LivePocket の top_banner は別公演の宣伝バナーだった）
var furnitureUrls = [];
srcUrls = srcUrls.filter(function (u) {
// 保管済みの自ガイド画像（関連公演からの画像コピー等）は検査対象外。
// .svg 形式の自ガイド公開画像まで共用部品として弾かないため（2026-12-08）
if (KG_HOSTED_RE.test(u)) return true;
if (kgIsFurnitureImageUrl_(u)) { furnitureUrls.push(u); return false;}
return true;
});
furnitureUrls.forEach(function (u) {
logChange_(ss, '外部AI入力', v('記入者'), '画像却下', isNaN(targetId)? '': targetId, title,
'公演の画像ではない共用画像URLのため除外: ' + u);
});
// 補完・変更モード（対象イベントIDあり）
if (!isNaN(targetId) && ctx.byIdRow[targetId]) {
var clearImage = /\[画像クリア\]/.test(noteText);
var allowOverwrite = clearImage || /\[上書き\]|会場変更|TT変更|タイムテーブル変更|出演者変更|欠席/.test(noteText + ' ' + title);
var pubR = clearImage? { urls: [], failed: 0}: { urls: srcUrls, failed: 0};
fillExisting_(ss, ctx, targetId, row, inHead, pubR.urls, allowOverwrite, clearImage);
var modeLabel = allowOverwrite? '変更上書き': '補完';
logChange_(ss, '外部AI入力', v('記入者'), modeLabel, targetId, title, (clearImage? '画像クリア': modeLabel) + '・画像' + pubR.urls.length + '枚');
var imgMemo = clearImage? '（画像なし）': (srcUrls.length? imageNote_(srcUrls, pubR): '（画像は未指定・変更なし）');
return setIntakeResult_(intake, rowNum, inHead, modeLabel + '済み（id ' + targetId + '）',
nowLabel_() + ' Apps Script処理: ' + (clearImage? '既存画像をクリア': (allowOverwrite? '既存イベントを上書き更新': '既存イベントの空欄を補完')) + imgMemo);
}

// 新規登録では画像URLか「画像なし」の明記が必須。補完・変更は対象外:
// 画像未指定の補完を画像欄の不足だけで丸ごと保留にすると、料金・時刻等の
// 修正が一切反映されなくなる（2026-12-08 修正。補完側の画像は未指定なら
// fillExisting_ が既存のまま触らない）
if (srcUrls.length === 0 && !noImage) {
return setIntakeResult_(intake, rowNum, inHead, '保留', '画像URLが無く、「画像なし（公式に存在しない）」の明記も無い');
}

// 重複チェック（タイトル・日付・会場・時刻まで一致する既存があるものは自動登録しない。
// 2部制など同名・同日・同会場でも時刻が違えば別の部として登録する）
var dk = dupKey(title, date, venue);
var dupList = ctx.dupKeys[dk] || [];
var exactDup = null;
var timeLabelN = kgNormalizeTimeLabel_(v('時刻ラベル'));
for (var di = 0; di < dupList.length; di++) {
if (kgNormalizeTimeLabel_(dupList[di].timeLabel) === timeLabelN) { exactDup = dupList[di]; break;}
}
if (exactDup) {
return setIntakeResult_(intake, rowNum, inHead, '保留',
'掲載済みの可能性（id ' + exactDup.id + ' とタイトル・日付・会場・時刻が一致）。補完なら対象イベントIDを入れて再提出');
}

// 会場プロフィールからエリア・府県を引く（引けない会場は判断が要るので保留）
var vp = ctx.venueMap[venue];
if (!vp ||!vp.prefecture ||!vp.area) {
return setIntakeResult_(intake, rowNum, inHead, '保留', '会場「' + venue + '」が venues タブに無いか、エリア・府県を特定できない');
}

// 新規登録（画像は提出URLをそのまま登録し、取得可否で登録を止めない）
var newId = ctx.nextId();
var pub = { urls: srcUrls, failed: 0};
var times = parseTimes_(timeLabelN);
var priceInfo = parsePrice_(v('料金'));
var tickUrls = splitUrls(v('チケットリンク'));
var ev = {
id: String(newId), title: title, date: date, dateEnd: normalizeDate_(v('終了日')), timeLabel: timeLabelN,
startMin: times.start, endMin: times.end, venue: venue, area: vp.area, prefecture: vp.prefecture,
category: v('カテゴリ'), categories: v('カテゴリ'), price: v('料金'),
performers: v('出演者'), description: descriptionCellFor_(v('詳細・タイムテーブル')),
linkWeb: v('公式リンク'), linkTicket: tickUrls.length? tickUrls[0]: '', linkX: v('公式X'), linkInstagram: v('公式Instagram'),
organizerName: v('主催者'), imageUrl: pub.urls.length? pub.urls[0]: '', venueSpaceNote: v('会場補足'),
isFree: priceInfo.isFree, priceClass: priceInfo.priceClass, views: '', impressions: '',
performersNone: '', relatedEventIds: '',
notes: v('備考'), venues: '', ticketLinks: ticketLinksCell_(tickUrls), viewingOptions: v('視聴オプション'), linkEventPage: v('イベント詳細ページ'),
appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'), cancelledPerformers: v('出演キャンセル')
};
appendRowByHeader_(ctx.eventsSheet, EVENTS_COLS, ev);
appendRowByHeader_(ctx.liteSheet, LITE_COLS, ev);
appendRowByHeader_(ctx.detailsSheet, DETAILS_COLS, ev);
if (pub.urls.length) {
ctx.imagesSheet.appendRow([String(newId), String(pub.urls.length), JSON.stringify(pub.urls)]);
} else {
// 画像なしの新規登録で、使い回されたIDに前の公演の画像行が
// 残っていたら消す（別公演の画像が付く事故の防止、2026-12-07）
var imData9 = ctx.imagesSheet.getDataRange().getValues();
for (var ir8 = imData9.length - 1; ir8 >= 1; ir8--) {
if (parseInt(imData9[ir8][0], 10) === newId) ctx.imagesSheet.deleteRow(ir8 + 1);
}
}
ctx.byIdRow[newId] = ctx.eventsSheet.getLastRow();
if (!ctx.dupKeys[dk]) ctx.dupKeys[dk] = [];
ctx.dupKeys[dk].push({ id: newId, timeLabel: v('時刻ラベル')});
logChange_(ss, '外部AI入力', v('記入者'), '新規登録', newId, title, '画像' + pub.urls.length + '枚');
return setIntakeResult_(intake, rowNum, inHead, '掲載済み（id ' + newId + '）',
nowLabel_() + ' Apps Script処理: 新規登録' + imageNote_(srcUrls, pub));
}

// サイト共用部品の画像URL（その公演のフライヤーではないもの）
// 例: LivePocket の /public/top_banner/ は別公演の宣伝バナー、
// 放送局サイトの /site/panel/ はページの装飾パネル
function kgIsFurnitureImageUrl_(u) {
u = String(u || '');
return /top_banner/i.test(u) || /\/panel\//i.test(u) || /\/logos?\//i.test(u) ||
/no[-_]?image/i.test(u) || /\/common\/(?:img|images)?/i.test(u) ||
/og_img/i.test(u) || /\/ogp\//i.test(u) || /\/share\//i.test(u) ||
/\/ban_/i.test(u) || /ytimg\.com/i.test(u) || /placeholder/i.test(u) ||
/favicon/i.test(u) || /\.svg(?:\?|$)/i.test(u) || /_normal\./i.test(u) || /400x400/i.test(u);
}

// ===== 時刻ラベルの自動統一（Kotaルール 2026-12-02/03、仕様 notation-normalize-spec） =====
// どんな表記でも保存時に「開場HH:MM 開演HH:MM」へ統一する。
// OPEN→開場・START→開演・CLOSE/END→終演、OP→開場・ST→開演は
// 直後に時刻が続く場合に変換。「開場時間」は「開場」へ。
// 時刻先行（16:30開場）は「開場16:30」へ並べ替え、ラベル+時刻だけの
// 並びは 開場→開演→終演 の順・半角スペース区切りへ整える
// （「各日」などの短い前置きは残す）。文章を含むラベルや、
// 時間の範囲（〜）を含むものは単語変換だけを行い、文は壊さない
function kgNormalizeTimeLabel_(s) {
if (!s) return s;
var t = String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);}).replace(/：/g, ':');
t = t.replace(/開場時間/g, '開場').replace(/開演時間/g, '開演').replace(/終演時間/g, '終演');
t = t.replace(/OPEN(?=\s*\d{1,2}:\d{2})/gi, '開場').replace(/START(?=\s*\d{1,2}:\d{2})/gi, '開演')
.replace(/CLOSE(?=\s*\d{1,2}:\d{2})/gi, '終演').replace(/END(?=\s*\d{1,2}:\d{2})/gi, '終演');
t = t.replace(/\bOP(?=\s*\d{1,2}:\d{2})/gi, '開場').replace(/\bST(?=\s*\d{1,2}:\d{2})/gi, '開演');
var segRe = /(開場|開演|終演)\s*:?\s*(\d{1,2}):(\d{2})|(\d{1,2}):(\d{2})\s*:?\s*(開場|開演|終演)/g;
var segs = [], m;
while ((m = segRe.exec(t))) {
if (m[1]) segs.push({ label: m[1], time: ('0' + (+m[2])).slice(-2) + ':' + m[3]});
else segs.push({ label: m[6], time: ('0' + (+m[4])).slice(-2) + ':' + m[5]});
}
if (segs.length) {
var seen = {}, distinct = true;
segs.forEach(function (sg) { if (seen[sg.label]) distinct = false; seen[sg.label] = true;});
var restRaw = t.replace(segRe, '');
var prefix = '';
var pm = restRaw.match(/^\s*(各日|両日|全日|毎日)\s*[／\/、・]?\s*/);
if (pm) { prefix = pm[1]; restRaw = restRaw.slice(pm[0].length);}
var rest = restRaw.replace(/[0-9]/g, '');
if (distinct &&!/\d{1,2}:\d{2}/.test(restRaw) &&!/[ぁ-んァ-ヶ一-龥A-Za-z〜～]/.test(rest)) {
var order = { '開場': 0, '開演': 1, '終演': 2};
segs.sort(function (a, b) { return order[a.label] - order[b.label];});
var core = segs.map(function (sg) { return sg.label + sg.time;}).join(' ');
return prefix? prefix + ' ' + core: core;
}
}
return t;
}

// ===== チケット販売ページ（複数） =====
// 提出の「チケットリンク」セルには複数の販売ページURLを書ける
// （1行に1つ）。先頭を主リンク linkTicket とし、全件を
// events_details.ticketLinks（「ラベル|URL」の改行区切り。
// build_rows.py の ticket_links_cell と同じ形式）へ残す。
// ラベルはドメインから自動判定する（build_rows.py の
// _TICKET_SITE_LABELS と揃える）。
var TICKET_SITE_LABELS_ = [
['eplus.jp', 'イープラス'], ['t.pia.jp', 'チケットぴあ'], ['pia.jp', 'チケットぴあ'],
['l-tike.com', 'ローソンチケット'], ['tiget.net', 'TIGET'], ['livepocket.jp', 'LivePocket'],
['ticketdive.com', 'TicketDive'], ['zaiko.io', 'ZAIKO'], ['confetti-web.com', 'カンフェティ']
];
function ticketSiteLabel_(url) {
var u = String(url || '').toLowerCase();
for (var i = 0; i < TICKET_SITE_LABELS_.length; i++) {
if (u.indexOf(TICKET_SITE_LABELS_[i][0]) >= 0) return TICKET_SITE_LABELS_[i][1];
}
var m = u.match(/^https?:\/\/([^\/]+)/);
return m? m[1]: String(url || '');
}
function ticketLinksCell_(urls) {
var lines = [];
(urls || []).forEach(function (u) {
u = String(u || '').trim();
if (!u) return;
var li = u.indexOf('|');
if (li > 0 && /^https?:\/\//i.test(u.slice(li + 1))) { lines.push(u.slice(0, li).trim() + '|' + u.slice(li + 1).trim()); return; }
lines.push(ticketSiteLabel_(u) + '|' + u);
});
return lines.join('\n');
}
// 既存の ticketLinks セルへ提出URLをマージする（既存の並びを先に残し、
// URLの重複は除く）
function mergeTicketLinksCell_(curCell, urls) {
var seen = {};
var lines = [];
String(curCell || '').split('\n').forEach(function (line) {
line = String(line || '').trim();
if (!line) return;
var url = line.indexOf('|') >= 0? line.split('|').slice(1).join('|'): line;
if (seen[url]) return;
seen[url] = true;
lines.push(line.indexOf('|') >= 0? line: ticketSiteLabel_(url) + '|' + url);
});
(urls || []).forEach(function (u) {
u = String(u || '').trim();
if (!u) return;
var li2 = u.indexOf('|');
var url2 = (li2 > 0 && /^https?:\/\//i.test(u.slice(li2 + 1))) ? u.slice(li2 + 1).trim() : u;
if (seen[url2]) return;
seen[url2] = true;
lines.push(url2 !== u ? u.slice(0, li2).trim() + '|' + url2 : ticketSiteLabel_(url2) + '|' + url2);
});
return lines.join('\n');
}

// 既存イベントの空欄だけを埋める（上書きしない）
function fillExisting_(ss, ctx, id, row, inHead, pubUrls, allowOverwrite, clearImage) {
  function v(name) { return String(row[inHead[name]] || '').trim(); }
  var timeLabelN = kgNormalizeTimeLabel_(v('時刻ラベル'));
  var times = parseTimes_(timeLabelN);
  var tickUrls = splitUrls(v('チケットリンク'));
  var fills = {
    title: v('イベント名'), date: normalizeDate_(v('開催日')), dateEnd: normalizeDate_(v('終了日')), timeLabel: timeLabelN,
    startMin: times.start, endMin: times.end, venue: v('会場'), venueSpaceNote: v('会場補足'),
    category: v('カテゴリ'), categories: v('カテゴリ'), price: v('料金'),
    performers: v('出演者'), description: descriptionCellFor_(v('詳細・タイムテーブル')),
    linkWeb: v('公式リンク'), linkTicket: tickUrls.length ? tickUrls[0] : '',
    linkX: v('公式X'), linkInstagram: v('公式Instagram'), linkEventPage: v('イベント詳細ページ'),
    organizerName: v('主催者'), notes: v('備考'), viewingOptions: v('視聴オプション'),
    appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'), cancelledPerformers: v('出演キャンセル')
  };
  var sheets = [
    { sheet: ctx.eventsSheet, cols: EVENTS_COLS },
    { sheet: ctx.liteSheet, cols: LITE_COLS },
    { sheet: ctx.detailsSheet, cols: DETAILS_COLS }
  ];
  var existingFirst = '';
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
        if ((cur === '' || allowOverwrite) && fills[key] !== '' && fills[key] != null) {
          if (cur !== String(fills[key])) sh.getRange(r + 1, head[key] + 1).setValue(fills[key]);
        }
      }
      // チケット販売ページ: ticketLinks は空欄補完ではなくマージする
      // （複数の販売ページを全部残す。events_details のみに列がある）
      if (head['ticketLinks'] != null && tickUrls.length) {
        var curTk = String(data[r][head['ticketLinks']] || '').trim();
        var mergedTk = mergeTicketLinksCell_(curTk, tickUrls);
        if (mergedTk !== curTk) sh.getRange(r + 1, head['ticketLinks'] + 1).setValue(mergedTk);
      }
      // 画像: クリア／上書き／空欄補完
      if (head['imageUrl'] != null) {
        var curImg = String(data[r][head['imageUrl']] || '').trim();
        if (clearImage) {
          if (curImg !== '') sh.getRange(r + 1, head['imageUrl'] + 1).setValue('');
        } else if (pubUrls.length) {
          if (curImg && !existingFirst && !allowOverwrite) existingFirst = curImg;
          if (curImg === '' || allowOverwrite) sh.getRange(r + 1, head['imageUrl'] + 1).setValue(pubUrls[0]);
        }
      }
      break;
    }
  }
  // events_images: 既存があれば未掲載のURLだけ追加、無ければ行を作る。
  // 配列の先頭は必ず events 側の現在の imageUrl（1枚目）にそろえる。
  // そろえないと、複数画像タブを優先するスマホ側の表示で1枚目が消える
  // （2026-12-07 修正: 行の新規作成時に提出URLだけを書いていた）
  if (clearImage || pubUrls.length) {
    var ish = ctx.imagesSheet;
    var idata = ish.getDataRange().getValues();
    var found = false;
    for (var j = 1; j < idata.length; j++) {
      if (parseInt(idata[j][0], 10) !== id) continue;
      found = true;
      if (clearImage) {
        ish.deleteRow(j + 1);
      } else {
        var cur = [];
        if (!allowOverwrite) {
          try { cur = JSON.parse(String(idata[j][2] || '[]')); } catch (e) { cur = []; }
        }
        var merged = [];
        (allowOverwrite ? pubUrls : (existingFirst ? [existingFirst] : []).concat(cur, pubUrls)).forEach(function (u) {
          if (u && merged.indexOf(u) < 0) merged.push(u);
        });
        ish.getRange(j + 1, 2).setValue(String(merged.length));
        ish.getRange(j + 1, 3).setValue(JSON.stringify(merged));
      }
      break;
    }
    if (!found && !clearImage && pubUrls.length) {
      var mergedNew = [];
      (allowOverwrite ? pubUrls : (existingFirst ? [existingFirst] : []).concat(pubUrls)).forEach(function (u) {
        if (u && mergedNew.indexOf(u) < 0) mergedNew.push(u);
      });
      ish.appendRow([String(id), String(mergedNew.length), JSON.stringify(mergedNew)]);
    }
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
    if (ledger.map[src] && (!ledger.eventMap[src] || ledger.eventMap[src] === String(eventId))) {
      res.urls.push(ledger.map[src]);
      continue;
    }
    // 別の公演で使われているURLは、その公演のコピーを流用しない。
    // 流用せず、この公演用に新しくコピーして台帳へ別行で残す
    // （失敗扱いにすると、シリーズ公演で同じフライヤーを使う正規の
    // 画像まで3回失敗で表示から外れてしまうため。2026-12-07 修正）
    var blob = fetchImage_(src);
    if (!blob) { res.failed++; continue; }
    try {
      var fname = 'ev' + eventId + '-' + (i + 1) + (typeof kgGhExt_ === 'function' ? kgGhExt_(blob.getContentType()) : '.jpg');
      blob = blob.setName(fname);
      var ghUrl = (typeof kgGithubUploadImage_ === 'function') ? kgGithubUploadImage_(blob, fname) : null;
      var pub = ghUrl;
      if (!pub) {
        // GitHub不調時は従来どおりDriveへ退避（取り込み欠落を防ぐ。2026-12-31）
        var file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        pub = KG_CONFIG.DRIVE_URL_PREFIX + file.getId() + KG_CONFIG.DRIVE_URL_SUFFIX;
      }
      ledger.sheet.appendRow([src, pub, String(eventId), nowLabel_()]);
      ledger.map[src] = pub;
      res.urls.push(pub);
    } catch (e) { res.failed++; }
  }
  return res;
}

// 直前の取得の失敗種別（ok / dead=404等 / notimage=画像でない応答 /
// blocked=403・タイムアウト等の取得ブロック）。「画像はあるのに
// こちらの取得だけが弾かれている」ケースを、画像なしと混同しないため
var KG_LAST_FETCH_KIND = '';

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
  KG_LAST_FETCH_KIND = 'blocked';
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      var resp = UrlFetchApp.fetch(url, opts);
      var code = resp.getResponseCode();
      if (code === 200) {
        var blob = resp.getBlob();
        var ct = (blob.getContentType() || '').toLowerCase();
        if (ct.indexOf('image/') === 0) { KG_LAST_FETCH_KIND = 'ok'; return blob; }
        KG_LAST_FETCH_KIND = 'notimage';
        return null;
      }
      if (code === 404 || code === 410) { KG_LAST_FETCH_KIND = 'dead'; return null; }
      KG_LAST_FETCH_KIND = 'blocked';
    } catch (e) { KG_LAST_FETCH_KIND = 'blocked'; }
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
  var eventMap = {};
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (data[r][0] && data[r][1]) {
      var u = String(data[r][0]);
      map[u] = String(data[r][1]);
      if (data[r][2]) eventMap[u] = String(data[r][2]).trim();
    }
  }
  return { sheet: sh, map: map, eventMap: eventMap };
}

function imageNote_(srcUrls, pubR) {
  if (!srcUrls.length) return '（画像なし）';
  return '（画像' + pubR.urls.length + '枚）';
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

function buildVenueMap(venuesSheet, liteSheet) {
  var map = {};
  if (!venuesSheet) return map;
  // 既存イベントから「会場キー -> エリア・府県の最頻値」と「自治体 -> エリアの最頻値」を作る
  var evStat = {};   // venue -> {area:{}, prefecture:{}}
  var muniArea = {}; // 自治体 -> {area: 件数}
  if (liteSheet) {
    var lh = headerIndex(liteSheet);
    var ld = liteSheet.getDataRange().getValues();
    for (var i = 1; i < ld.length; i++) {
      var vn = String(ld[i][lh['venue']] || '').trim();
      var ar = String(ld[i][lh['area']] || '').trim();
      var pf = String(ld[i][lh['prefecture']] || '').trim();
      if (!vn) continue;
      if (!evStat[vn]) evStat[vn] = { area: {}, prefecture: {} };
      if (ar) evStat[vn].area[ar] = (evStat[vn].area[ar] || 0) + 1;
      if (pf) evStat[vn].prefecture[pf] = (evStat[vn].prefecture[pf] || 0) + 1;
      var mu = municipalityOf_(vn);
      if (mu && ar) {
        if (!muniArea[mu]) muniArea[mu] = {};
        muniArea[mu][ar] = (muniArea[mu][ar] || 0) + 1;
      }
    }
  }
  var head = headerIndex(venuesSheet);
  var data = venuesSheet.getDataRange().getValues();
  var nameKey = pickKey_(head, ['name', '会場名', 'title']);
  var jsonKey = pickKey_(head, ['json']);
  if (nameKey == null) return map;
  for (var r = 1; r < data.length; r++) {
    var nm = String(data[r][head[nameKey]] || '').trim();
    if (!nm) continue;
    var prof = {};
    if (jsonKey != null) {
      try { prof = JSON.parse(String(data[r][head[jsonKey]] || '{}')) || {}; } catch (e) { prof = {}; }
    }
    var st = evStat[nm] || { area: {}, prefecture: {} };
    var pref = String(prof.pr || '').trim() || prefectureFromAddress_(prof.ad) || modeOf_(st.prefecture) || '';
    var area = String(prof.ar || '').trim() || modeOf_(st.area) || '';
    if (!area) {
      var mu2 = municipalityOf_(nm);
      if (mu2 && muniArea[mu2]) area = modeOf_(muniArea[mu2]);
    }
    map[nm] = { area: area, prefecture: kgNormalizePrefecture_(pref) };
  }
  return map;
}

// 都道府県名の正規化: 会場プロフィールの pr は短い形（大阪・京都）が
// 混ざるため、イベントへ書くときは正式形（大阪府・京都府）へそろえる
// （短い形のままだと地域絞り込みから漏れる。2026-12-08 追加）
function kgNormalizePrefecture_(p) {
var s = String(p || '').trim();
var full = { '大阪': '大阪府', '京都': '京都府', '兵庫': '兵庫県', '奈良': '奈良県', '滋賀': '滋賀県', '和歌山': '和歌山県' };
return full[s] || s;
}

function modeOf_(counts) {
  var best = '', bestN = 0;
  for (var k in counts) if (counts[k] > bestN) { best = k; bestN = counts[k]; }
  return best;
}

function municipalityOf_(venueKey) {
  var m = String(venueKey || '').match(/（([^（）]+)）\s*$/);
  return m ? m[1] : '';
}

function prefectureFromAddress_(ad) {
  var s = String(ad || '').replace(/^〒?\s*\d{3}-\d{4}\s*/, '').trim();
  var m = s.match(/^(東京都|北海道|京都府|大阪府|[^\s、]{2,3}県)/);
  return m ? m[1] : '';
}

function pickKey_(head, cands) {
  for (var i = 0; i < cands.length; i++) if (head[cands[i]] != null) return cands[i];
  return null;
}

function dupKey(title, date, venue) {
  return String(title || '').trim() + '|' + normalizeDate_(date) + '|' + String(venue || '').trim();
}

function normalizeDate_(d) {
  // セルが日付型（Dateオブジェクト）で返る場合も yyyy-MM-dd にそろえる
  if (d && Object.prototype.toString.call(d) === '[object Date]' && !isNaN(d.getTime())) {
    return Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd');
  }
  var s = String(d || '').trim().replace(/\//g, '-');
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  var months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
  var m2 = s.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4})/);
  if (m2) return m2[3] + '-' + months[m2[1]] + '-' + ('0' + m2[2]).slice(-2);
  return s;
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

function kgNormalizeImageUrl_(u) {
  var s = String(u || '').trim();
  if (!s) return '';
  var nextM = s.match(/\/_next\/image\?url=([^&]+)/i);
  if (nextM && nextM[1]) {
    try { s = decodeURIComponent(nextM[1]); } catch (e) {}
  }
  if (/^https?:\/\/pbs\.twimg\.com\/media\//.test(s)) {
    if (/[?&]name=/.test(s)) {
      s = s.replace(/([?&]name=)(?:small|medium|thumb|360x360|900x900)/i, '$1orig');
    } else {
      s += (s.indexOf('?') >= 0 ? '&' : '?') + 'name=orig';
    }
  }
  s = s.replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))(\?.*)?$/i, '$1$2');
  return s;
}

function splitUrls(s) {
  if (!s) return [];
  var parts = String(s).split(/[\s,、\n]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var u = kgNormalizeImageUrl_(parts[i]);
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
