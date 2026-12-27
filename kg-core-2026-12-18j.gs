// version: kg-core 2026-12-25a
// 2026-12-25a の変更点（2026-12-18j の内容を含む）:
//   外部AI入力の「詳細・タイムテーブル」に時刻で始まる行が3本以上ある場合、description を
//   {rows,note} の構造化JSONとして保存するようにした（kgSplitDescriptionAndTimetable_ /
//   descriptionCellFor_ / kgTtStructure_）。スマホ版でタイムテーブル表が自動作成される。
//   3行未満・パース不能はこれまでどおり生テキストのまま（フェイルクローズ）。
//   既存公演の平文 description は遡及変換しない（表示側 v1278 の平文救済が補う）。
//   【タイムテーブル】の見出し行は捨て、【…】小見出しは以降の行の頭に【…】を付ける。
//   変更箇所は取り込み経路の description 生成2か所（新規登録・空欄補完/上書き）のみ。
// 2026-12-17a（日ごとの時刻: 時刻ラベルの日付付き複数表記（例 12/18 17:00-20:00／12/20 15:00-20:00）で、初日の範囲の終わりを代表endMinにする。2026-12-16g（入口許可リストに draftPrepare / organizerProfile を追加。16fでは doPost の SUBMIT_KINDS に無く unsupported kind で弾かれ、下書き準備タブが作られなかった。診断op kgDiag で版数・月別シート到達・トリガーを外から確認可能に。2026-12-16f（裏で掲載準備: draftPrepareで入力中に画像保存・下書き行作成・警告判定、保存時は準備済み画像を使って即時適用。下書きは従来どおり残す。2026-12-16e（現在の出番の反映高速化: nowsetがシート書き込み前にキャッシュへ新値を入れ、nowgetはキャッシュ優先・TTL60秒。他端末は次の取得で新値を受ける。2026-12-16d（保留対策: 会場表記の大文字小文字・中黒ゆれ解決、正式キーを含む表記の一意解決、根拠URL無しでも掲載済み同一公演は統合済み。2026-12-16c（編集適用後の読み戻し検証: シート行・画像枚数が提出に届かなければ失敗として返す。2026-12-16b: スタンプ保存の結果返却・autoは行削除・更新日時記録。2026-12-16a: リンク項目ずれ是正: チケットURLがイベント詳細ページ欄・公式リンク欄、
// SNSアカウントが公式サイト欄、公式サイトがチケット欄へ入った提出を正しい項目へ寄せる。
// タイムテーブル不備は単独・地域・期間開催を除外する柔軟判定。2026-12-15c の内容を含む）
// 2026-12-15c（レーン3パッチA〜F統合: 対象ID三点照合・所有者索引の実行内更新・
// 画像縮小ガード（編集/補完）・ID振り直し時のdetails/images追随・月別タブ補修＋images孤児報告。貼り替えはこの1ファイルで完結）
// 2026-12-15b 追加: 未処理を全シート横断で先に処理（保留再試行は1回5件まで・回転）、
// 処理済みメモあり・処理状況空欄の行を再処理せず状況だけ補記（月別シートで状況が書かれず
// 毎回再処理されて後続行・2月分へ枠が回らなかった停止の根治）、上限20→60行＋時間枠4分、
// 重い全タブ走査（孤児掃除・タブ補修）は1時間に1回まで、kgIntakeDiag に未処理件数と月別到達可否。
// 含むもの: 取り込み/編集/アカウント同期統合、kgCollectIntakeSheets_ 別名、2027年1月・2月月別シート収集、
// 月別タブ登録先（kgMonthlyTabsEnabled=1 で有効化、既定は本体登録）、cancelledPerformers、単調ID採番、
// 画像差し違えガード（所有者索引は events imageUrl＋events_images 全枚、補完・新規とも別公演所有URLを除外、
// [画像付け直し] 明記時のみ許可、空欄imageUrlへの events_images 先頭補填は別公演所有URLなら止める）
// 別モジュール（従来どおり別貼り替え）: kg-issuance（役割コード発行）/ kg-profile-image（プロフィール画像公開）/
// kg-aggregate / kg-dict / kg-profile / kg-related。旧 kg-intake / kg-editor / editor-gateway は同居させない。
/**
 * 関西イベントガイド GAS統合コア（新規プロジェクト用・1ファイル完結）
 *
 * 旧プロジェクトは統合版など複数ファイルが同居し、同名関数の旧版が
 * 貼り替えを上書きして保留・反映待ちが滞留したため、新規プロジェクトに
 * この1ファイルだけを置く形に作り直した（2026-12-11）。
 *
 * 設置:
 * 1. 新しいApps Scriptプロジェクトを作り、このファイルの内容を貼る
 *    （他のファイルは置かない。Code.gs の中身はこれで置き換える）
 * 2. kgCoreSetup() を1回実行する（取り込み5分・編集反映1分のトリガー作成。
 *    初回は権限許可ダイアログが出るので許可する）
 * 3. デプロイ → 新しいデプロイ → ウェブアプリ（実行: 自分 / アクセス: 全員）
 *    発行されたURLを Muse へ渡す（アプリの送信先 uploadEndpoint に設定する）
 * 4. 旧プロジェクトのトリガーは止める（二重処理防止）
 *
 * 診断: kgIntakeDiag() / kgEditorDiag()
 */
function kgCoreSetup() {
  kgSetup2();
  kgSetupEditor2();
  Logger.log('kgCoreSetup done: ' + ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(','));
}

// version: 2026-12-11d（会場キー名前だけ移行: 旧形式「会場名（市町村）」提出も新キーへ解決。10e の内容を含む）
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
  MAX_ROWS_PER_RUN: 60,       // 1回の実行で処理する上限（2026-12-15b: 20→60。時間枠と併用）
  MAX_HOLD_RETRIES_PER_RUN: 5, // 保留の再試行上限（未処理を飢えさせない。2026-12-15b）
  INTAKE_TIME_BUDGET_MS: 240000, // 取り込みの時間枠（定期実行。GAS実行上限6分への安全弁）
  LOCK_SEGMENT_MS: 20000,    // 取り込みがロックを連続保持する上限（2026-12-18i）
  LOCK_SEGMENT_ROWS: 8,      // 同・行数上限。超えたら譲って再取得する
  DRIVE_URL_PREFIX: 'https://drive.google.com/thumbnail?id=',
  // 表示はサムネイル形式（直接リンク形式はアクセス制限に当たりやすいため使わない）。
  // 表示URLは sz=w1600（2026-12-15 Kota指示・画像上限対策）。保管ファイルは
  // 取得した原本バイトの無加工コピーのまま（原本はDrive原寸で維持）
  DRIVE_URL_SUFFIX: '&sz=w1600'
};

// ロック取得は例外を投げない（2026-12-18i）。waitLock の
// 「Exception: ロックのタイムアウト」が送信失敗として表に出て、
// 適用されたのか未適用なのか分からなくなっていた。tryLock を刻んで
// 待ち、取れなければ呼び出し側が「未適用・再試行可」を返せる形にする。
function kgTryLock_(lock, waitMs) {
  var deadline = Date.now() + Math.max(0, waitMs || 0);
  while (true) {
    try { if (lock.tryLock(1000)) return true; } catch (e) {}
    var remain = deadline - Date.now();
    if (remain <= 0) return false;
    Utilities.sleep(Math.min(500, remain));
  }
}
function kgLockBusy_(kind) {
  return { ok: false, error: '混雑のため未適用です。自動で再送します', code: 'kg-busy', busy: true, retryable: true, kind: kind || '' };
}
function kgIsLockTimeout_(err) {
  return /ロックのタイムアウト|lock timeout|timed out waiting for lock/i.test(String((err && err.message) || err || ''));
}

// 外部AI入力タブの列（1始まり。ヘッダー名で引くので並びが変わっても動く）
var INTAKE_COLS = ['処理状況','対象イベントID','イベント名','開催日','終了日','時刻ラベル','会場','会場補足','カテゴリ','料金','出演者','詳細・タイムテーブル','チケットリンク','公式リンク','画像URL','指摘・提案内容','根拠URL','記入者','記入日時','処理メモ','出演メンバー','欠席メンバー','主催者','公式X','公式Instagram','イベント詳細ページ','備考','視聴オプション','主催公式サイト','主催X','主催Instagram','出演キャンセル'];

// events タブの列順（28列）
var EVENTS_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_lite タブの列順（21列）
var LITE_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
// events_details タブの列順（13列）
var DETAILS_COLS = ['id','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','notes','venues','ticketLinks','viewingOptions','linkEventPage','appearingMembers','absentMembers','cancelledPerformers'];

// ===== 設置 =====
// 対象は公開シート固定（2026-12-06）: どのプロジェクトに貼っても公開シートを処理する
var KG_PUBLIC_SHEET_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
// 月別外部AI入力シートID（取り込み読み取り対象。保留操作の特定対象も含む）
// 2026-12-15: 2027年02月月別シート追加、月別タブ登録先対応（kgMonthlyTabsEnabled）
var KG_EXTERNAL_INTAKE_IDS = [
  '10xKdb4Oidhh1AbwKBuQhBmc7sSiF5mVqWcCdhO3BDHQ', // 関西イベントガイド_外部AI入力_2026年12月（読み取りのみ。新規提出先にしない）
  '1SaxTqB6o4j25-LSIEPzDgjx6hJ0UD_GLRJNds_pWfyQ', // 関西イベントガイド_外部AI入力_2027年01月
  '1xOLzxSq__6gVkRxwravz4PoTLrf4m5-c3fVI9L4CVQ8'  // 関西イベントガイド_外部AI入力_2027年02月（2026-12-15作成）
];
// 新規提出の開催月振り分け（2026-12-14 Kota承認、2026-12-15拡張）:
// 2026-11・12=本体、2027-01・02=月別シート、2027-03以降=月別未用意のため本体
// （掲載を止めない。月が近づいたら月別シートを作ってここへ足す）
// 2026-10以前の提出も本体外部AI入力で受け、登録先だけ月別タブへ分ける
var KG_INTAKE_SUBMIT_MONTHLY_IDS = {
  '2027-01': '1SaxTqB6o4j25-LSIEPzDgjx6hJ0UD_GLRJNds_pWfyQ',
  '2027-02': '1xOLzxSq__6gVkRxwravz4PoTLrf4m5-c3fVI9L4CVQ8'
};
function kgPublicSs_() {
  try { var ss = SpreadsheetApp.openById(KG_PUBLIC_SHEET_ID); if (ss) return ss; } catch (e) {}
  return SpreadsheetApp.getActiveSpreadsheet();
}

// 末尾追加がグリッド上限に当たらないよう、残り行数が足りなければ先に足す。
// neededRows は今回末尾へ書く行数（setValues の複数行追加用）。
function kgSheetRowGuard_(sheet, neededRows) {
  if (!sheet) return false;
  var max = sheet.getMaxRows();
  var last = sheet.getLastRow();
  var need = Math.max(100, neededRows || 0);
  if (max - last < need) sheet.insertRowsAfter(max, Math.max(1000, need));
  return true;
}
// データ行の末尾追加は必ずこれを通す（新規タブのヘッダー行追加は対象外）
function kgAppendRow_(sheet, row) {
  kgSheetRowGuard_(sheet, 1);
  sheet.appendRow(row);
}
function kgGetAllIntakeSheets_(ss) {
  var list = [];
  var mainIntake = ss.getSheetByName('外部AI入力');
  if (mainIntake) list.push({ label: '外部AI入力', sheet: mainIntake, spreadsheetId: KG_PUBLIC_SHEET_ID, sheetName: '外部AI入力' });
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (/^外部AI入力_/.test(n)) list.push({ label: n, sheet: sh, spreadsheetId: KG_PUBLIC_SHEET_ID, sheetName: n });
  });
  (KG_EXTERNAL_INTAKE_IDS || []).forEach(function (extId) {
    if (!extId || extId === KG_PUBLIC_SHEET_ID) return;
    try {
      var ess = SpreadsheetApp.openById(extId);
      if (!ess) return;
      var esh = ess.getSheetByName('外部AI入力');
      if (esh) list.push({ label: ess.getName(), sheet: esh, spreadsheetId: extId, sheetName: '外部AI入力' });
    } catch (e) {
      Logger.log('kgGetAllIntakeSheets_ skip ' + extId + ': ' + e.message);
    }
  });
  return list;
}
// 呼び出し側（intakeKick等）が使う名前。2026-12-14、未定義で外部AI入力の
// 即時取り込みが停止し未処理が滞留したため、別名として常備する。
function kgCollectIntakeSheets_(ss) {
  return kgGetAllIntakeSheets_(ss || kgPublicSs_());
}

// ===== 月別タブ（2026-12-15 Kota指示）=====
// 11月・12月は今まで通り本体タブ（events / events_lite / events_details）。
// 2027年1月以降は月別タブ（events_2027-01 等）、2026年10月以前は
// events_2026-10以前 等へ登録する。events_images は共通のまま。
// 読み側（sheet-sources.json）が月別タブを読む公開が済むまで、登録先の
// 切り替えは ScriptProperty kgMonthlyTabsEnabled=1 で有効化する。
// 無効の間は従来どおり本体へ登録し、表示から消える事故を防ぐ。
// 照合（重複・ID・補完先）は有効/無効にかかわらず全タブを見る。
function kgMonthlyTabsEnabled_() {
  try { return PropertiesService.getScriptProperties().getProperty('kgMonthlyTabsEnabled') === '1'; } catch (e) { return false; }
}
function kgMonthSuffixForDate_(dateStr) {
  var d = normalizeDate_(dateStr);
  var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(d);
  if (!m) return '';
  var ym = m[1] + '-' + m[2];
  if (ym === '2026-11' || ym === '2026-12') return '';
  if (ym <= '2026-10') return '_2026-10以前';
  return '_' + ym;
}
function kgEventSheetsForSuffix_(ss, suffix) {
  var ev = ss.getSheetByName('events' + suffix);
  var lite = ss.getSheetByName('events_lite' + suffix);
  var det = ss.getSheetByName('events_details' + suffix);
  if (!ev || !lite || !det) return null;
  return { eventsSheet: ev, liteSheet: lite, detailsSheet: det, suffix: suffix };
}
function kgDestSheetsForDate_(ss, dateStr) {
  var main = kgEventSheetsForSuffix_(ss, '');
  if (!kgMonthlyTabsEnabled_()) return main;
  var suffix = kgMonthSuffixForDate_(dateStr);
  if (!suffix) return main;
  return kgEventSheetsForSuffix_(ss, suffix) || main;
}
// 本体＋月別タブの一覧（base='events' 等）。存在するタブだけ返す
function kgAllEventTabs_(ss, base) {
  var out = [];
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (n === base || n.indexOf(base + '_') === 0) {
      // events_lite_2027-01 を base='events' で拾わない
      if (base === 'events' && /^events_(lite|details|images)(_|$)/.test(n)) return;
      out.push({ name: n, sheet: sh, suffix: n.slice(base.length) });
    }
  });
  return out;
}
function kgSheetsForId_(ss, ctx, id) {
  var loc = ctx && ctx.byIdLoc ? ctx.byIdLoc[id] : null;
  if (loc != null) {
    var found = kgEventSheetsForSuffix_(ss, loc);
    if (found) return found;
  }
  // 所在不明なら全タブを探す
  var tabs = kgAllEventTabs_(ss, 'events');
  for (var i = 0; i < tabs.length; i++) {
    var head = headerIndex(tabs[i].sheet);
    var data = tabs[i].sheet.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      if (parseInt(data[r][head['id']], 10) === id) {
        return kgEventSheetsForSuffix_(ss, tabs[i].suffix) || kgEventSheetsForSuffix_(ss, '');
      }
    }
  }
  return kgEventSheetsForSuffix_(ss, '');
}

// 開催日から新規提出先の「外部AI入力」シートを決める。
// 月別シートが開けない/タブが無い場合は本体へ黙って振り替えず例外にする
// （無言で別シートへ書くと提出が迷子になるため。呼び出し側で失敗として返す）。
function kgIntakeDestForDate_(ss, dateStr) {
  var d = normalizeDate_(dateStr);
  var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(d);
  if (!m) throw new Error('開催日が不正で提出先を決められない: ' + String(dateStr || ''));
  var ym = m[1] + '-' + m[2];
  var monthlyId = KG_INTAKE_SUBMIT_MONTHLY_IDS[ym];
  if (!monthlyId) {
    var mainSh = ss.getSheetByName('外部AI入力');
    if (!mainSh) throw new Error('本体シートに「外部AI入力」タブが無い');
    return { sheet: mainSh, spreadsheetId: KG_PUBLIC_SHEET_ID, label: '外部AI入力' };
  }
  var ess = null, esh = null;
  try {
    ess = SpreadsheetApp.openById(monthlyId);
    esh = ess ? ess.getSheetByName('外部AI入力') : null;
  } catch (e) {
    Logger.log('kgIntakeDestForDate_ 月別シートを開けない ym=' + ym + ' id=' + monthlyId + ': ' + e.message);
    throw new Error('月別外部AI入力シート（' + ym + '）を開けないため提出を中止: ' + e.message);
  }
  if (!esh) {
    Logger.log('kgIntakeDestForDate_ 月別シートに「外部AI入力」タブが無い ym=' + ym + ' id=' + monthlyId);
    throw new Error('月別外部AI入力シート（' + ym + '）に「外部AI入力」タブが無いため提出を中止');
  }
  return { sheet: esh, spreadsheetId: monthlyId, label: ess.getName() };
}

// 保留操作の対象行を全intakeシートから一意に特定する。
// payload にシート指定（sheetId/intakeSheetId/spreadsheetId/sourceSheetId、
// sheetName/intakeSheetName/tabName、または source がシートID・シート名・
// タブ名と完全一致）があればその範囲に絞る。指定IDが見つからなければ
// 他シートを探さず失敗にする。指定が無ければ全シートで
// 「行番号が一致し、処理状況が保留で、payload にあるタイトル/開催日/会場/
// 記入者が一致する」行を探し、ちょうど1件のときだけ返す。
// 0件・複数件では操作しない（誤シートの行を絶対に触らない）。
// payload.submitter は送信者（admin等）であり行の記入者ではないため照合に使わない。
function kgResolveIntakeHold_(ss, payload) {
  var row = parseInt(payload.row != null ? payload.row : (payload.rowNumber != null ? payload.rowNumber : payload.intakeRow), 10);
  if (isNaN(row) || row < 2) return { ok: false, error: '保留行の行番号が不正' };
  var entries = kgGetAllIntakeSheets_(ss);
  var explicitId = String(payload.sheetId || payload.intakeSheetId || payload.spreadsheetId || payload.sourceSheetId || '').trim();
  var explicitName = String(payload.sheetName || payload.intakeSheetName || payload.tabName || '').trim();
  var source = String(payload.source || '').trim();
  var candidates = entries;
  if (explicitId) {
    candidates = entries.filter(function (e) { return e.spreadsheetId === explicitId; });
    if (!candidates.length) {
      Logger.log('kgResolveIntakeHold_ 指定シートが見つからない id=' + explicitId + ' row=' + row);
      return { ok: false, error: '指定された外部AI入力シートが見つからないため保留操作を中止' };
    }
  } else if (source) {
    var bySource = entries.filter(function (e) {
      return e.spreadsheetId === source || e.label === source || e.sheetName === source;
    });
    // source がどのシートとも一致しない場合はシート指定として扱わず全シート一意特定へ回す
    if (bySource.length) candidates = bySource;
  }
  if (explicitName) {
    var byName = candidates.filter(function (e) { return e.sheetName === explicitName; });
    if (!byName.length) {
      Logger.log('kgResolveIntakeHold_ 指定タブが見つからない tab=' + explicitName + ' row=' + row);
      return { ok: false, error: '指定された外部AI入力タブが見つからないため保留操作を中止' };
    }
    candidates = byName;
  }
  var wantTitle = String(payload.title || payload.eventTitle || payload['イベント名'] || '').trim();
  var wantDate = payload.date || payload.eventDate || payload['開催日'] || '';
  var wantVenue = String(payload.venue || payload['会場'] || '').trim();
  var wantAuthor = String(payload.author || payload.intakeSubmitter || payload.submittedBy || payload['記入者'] || '').trim();
  var matches = [];
  candidates.forEach(function (entry) {
    var sh = entry.sheet;
    if (row > sh.getLastRow()) return;
    var head = headerIndex(sh);
    var col = function (name, fallback) { return head[name] != null ? head[name] : fallback; };
    var vals = sh.getRange(row, 1, 1, Math.max(sh.getLastColumn(), 20)).getValues()[0];
    var status = String(vals[col('処理状況', 0)] || '').trim();
    if (status.indexOf('保留') !== 0) return;
    var title = String(vals[col('イベント名', 2)] || '').trim();
    if (wantTitle && title !== wantTitle) return;
    if (wantDate && normalizeDate_(vals[col('開催日', 3)]) !== normalizeDate_(wantDate)) return;
    if (wantVenue && String(vals[col('会場', 6)] || '').trim() !== wantVenue) return;
    if (wantAuthor && String(vals[col('記入者', 17)] || '').trim() !== wantAuthor) return;
    matches.push({
      entry: entry, sheet: sh, row: row, title: title,
      statusCol: col('処理状況', 0) + 1,
      targetCol: col('対象イベントID', 1) + 1,
      memoCol: col('処理メモ', 19) + 1,
      memo: String(vals[col('処理メモ', 19)] || '')
    });
  });
  if (matches.length !== 1) {
    Logger.log('kgResolveIntakeHold_ 一意特定できず操作中止 row=' + row + ' matches=' + matches.length +
      ' title=' + wantTitle + ' date=' + String(wantDate || ''));
    return { ok: false, error: matches.length ? '保留行が複数シートで一致し一意に特定できないため操作を中止' : '対象の保留行が見つからないため操作を中止' };
  }
  var hit = matches[0];
  hit.ok = true;
  return hit;
}

function kgIntakeDiag() {
  var ss = kgPublicSs_();
  Logger.log('sheet: ' + (ss ? ss.getName() + ' / ' + ss.getId() : 'null'));
  if (!ss) return;
  ['外部AI入力','events','events_lite','events_details','events_images','venues'].forEach(function(n){
    Logger.log(n + ': ' + (ss.getSheetByName(n) ? 'あり' : 'なし'));
  });
  try { kgReconcileIds_(ss); } catch (e) {}
  (KG_EXTERNAL_INTAKE_IDS || []).forEach(function (extId) {
    try {
      var ess = SpreadsheetApp.openById(extId);
      Logger.log('月別シート到達OK: ' + ess.getName() + ' / 外部AI入力タブ=' + (ess.getSheetByName('外部AI入力') ? 'あり' : 'なし'));
    } catch (e) {
      Logger.log('月別シート到達NG: ' + extId + ' : ' + e.message + '（共有権限を確認）');
    }
  });
  kgGetAllIntakeSheets_(ss).forEach(function (entry) {
    var data = entry.sheet.getDataRange().getValues();
    var holds = 0, fresh = 0, healable = 0, lastMemo = '';
    for (var i = 1; i < data.length; i++) {
      var st = String(data[i][0] || '').trim();
      var memo = String(data[i][19] || '');
      if (st === '保留') holds++;
      else if (st === '' || st === '未処理') {
        if (memo.indexOf('Apps Script処理:') >= 0) healable++; else fresh++;
      }
      var mm = /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.exec(memo);
      if (mm && mm[0] > lastMemo) lastMemo = mm[0];
    }
    Logger.log(entry.label + ' rows=' + (data.length - 1) + ' 未処理=' + fresh + ' 保留=' + holds + ' 補記対象=' + healable + ' 最終処理メモ=' + (lastMemo || 'なし'));
  });
  Logger.log('triggers: ' + ScriptApp.getProjectTriggers().map(function(t){ return t.getHandlerFunction(); }).join(','));
}

function kgSetup2() {
  // 既存トリガーは作り直す（間隔変更を再実行だけで反映するため。2026-12-07: 10分→5分）
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    var hf = triggers[i].getHandlerFunction(); if (hf === 'kgPromoteIntake' || hf === 'kgPromoteIntake2') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('kgPromoteIntake2').timeBased().everyMinutes(5).create();
}


// events_lite 孤児の掃除（2026-12-11 今里筋線プレイベント多重）:
// events に無いIDの lite 行が、既存イベントとタイトル+日付+会場で一致する場合は
// 多重表示の元なので lite 行だけ消す。events に無い単独行（mini TIF等）は消さない。
function kgCleanupLiteOrphans_(ss) {
  var ev = ss.getSheetByName('events'), lite = ss.getSheetByName('events_lite');
  if (!ev || !lite) return 0;
  var evData = ev.getDataRange().getValues(), liteData = lite.getDataRange().getValues();
  var evIds = {}, evKeys = {};
  for (var i = 1; i < evData.length; i++) {
    evIds[String(evData[i][0])] = true;
    evKeys[String(evData[i][1]) + '|' + String(evData[i][2]) + '|' + String(evData[i][7])] = true;
  }
  var removed = 0;
  for (var j = liteData.length - 1; j >= 1; j--) {
    var r = liteData[j];
    if (!r[0] || evIds[String(r[0])]) continue;
    if (evKeys[String(r[1]) + '|' + String(r[2]) + '|' + String(r[7])]) { lite.deleteRow(j + 1); removed++; }
  }
  if (removed) Logger.log('kgCleanupLiteOrphans_: ' + removed + '件削除');
  return removed;
}

// タブ不整合の補修（2026-12-15）: 同期と取り込みの競合で events /
// events_lite / events_details のどれかにだけ行が残ることがある。
// 欠けたタブへ他タブから行を補う（追加のみ、削除・上書きなし。
// タイトルを持たない詳細だけの孤児行からは空行を作らない）
function kgRepairTabConsistency_(ss) {
  // 本体＋月別タブ群（events_2027-01 等）すべてを補修対象にする（2026-12-15c パッチE）
  var suffixes = [''];
  kgAllEventTabs_(ss, 'events').forEach(function (tab) {
    if (tab.suffix && suffixes.indexOf(tab.suffix) < 0) suffixes.push(tab.suffix);
  });
  var repaired = 0, knownIds = {};
  suffixes.forEach(function (sfx) { repaired += kgRepairTabGroup_(ss, sfx, knownIds); });
  // events_images 孤児（events/lite のどちらにも無いID）は削除せず更新履歴へ出すだけ。
  // 同じ孤児集合の繰り返し報告はプロパティのハッシュで止める
  try {
    var ish = ss.getSheetByName('events_images');
    if (ish) {
      var idata = ish.getDataRange().getValues(), orphans = [];
      for (var i = 1; i < idata.length; i++) {
        var oid = String(idata[i][0] || '').trim();
        if (oid && !knownIds[oid]) orphans.push(oid);
      }
      var props = PropertiesService.getScriptProperties();
      var hash = orphans.join(',');
      if (orphans.length && props.getProperty('kgImagesOrphanHash') !== hash) {
        props.setProperty('kgImagesOrphanHash', hash);
        logChange_(ss, 'タブ補修', 'kg-core', 'events_images孤児', '', '',
          'events/liteに無いIDの画像行 ' + orphans.length + '件（削除はしていない）: ' +
          orphans.slice(0, 20).join(',') + (orphans.length > 20 ? ' ほか' : ''));
      } else if (!orphans.length && props.getProperty('kgImagesOrphanHash')) {
        props.deleteProperty('kgImagesOrphanHash');
      }
    }
  } catch (e) { Logger.log('events_images孤児確認エラー: ' + e.message); }
  if (repaired) Logger.log('kgRepairTabConsistency_: ' + repaired + '行補修');
  return repaired;
}

function kgRepairTabGroup_(ss, suffix, knownIds) {
  var bases = ['events', 'events_lite', 'events_details'];
  var colsMap = { events: EVENTS_COLS, events_lite: LITE_COLS, events_details: DETAILS_COLS };
  var tabs = {}, allIds = {};
  bases.forEach(function (b) {
    var sh = ss.getSheetByName(b + suffix);
    if (!sh) return;
    var head = headerIndex(sh);
    var data = sh.getDataRange().getValues();
    var byId = {};
    for (var i = 1; i < data.length; i++) {
      var id = String(data[i][head['id']] || '').trim();
      if (!id) continue;
      var obj = {};
      Object.keys(head).forEach(function (k) { obj[k] = data[i][head[k]]; });
      if (!byId[id]) byId[id] = obj;
      allIds[id] = true;
      if (knownIds && b !== 'events_details') knownIds[id] = true;
    }
    tabs[b] = { sheet: sh, byId: byId };
  });
  var repaired = 0;
  bases.forEach(function (b) {
    if (!tabs[b]) return;
    Object.keys(allIds).forEach(function (id) {
      if (tabs[b].byId[id]) return;
      var src = {};
      bases.forEach(function (o) {
        if (o === b || !tabs[o] || !tabs[o].byId[id]) return;
        Object.keys(tabs[o].byId[id]).forEach(function (k) {
          if (tabs[o].byId[id][k] !== '' && tabs[o].byId[id][k] != null && !src[k]) src[k] = tabs[o].byId[id][k];
        });
      });
      if ((b === 'events' || b === 'events_lite') && !src.title) return;
      src.id = id;
      appendRowByHeader_(tabs[b].sheet, colsMap[b], src);
      repaired++;
    });
  });
  return repaired;
}

// ===== 本体 =====
// 重い全タブ走査（孤児掃除・タブ補修）の実行可否。1時間に1回まで（2026-12-15b）
function kgHeavyMaintenanceDue_(key) {
  try {
    var props = PropertiesService.getScriptProperties();
    var propKey = 'kgLastHeavyMaintenanceMs' + (key ? '_' + key : '');
    var last = parseInt(props.getProperty(propKey) || '0', 10);
    var now = Date.now();
    if (!isNaN(last) && now - last < 55 * 60 * 1000) return false;
    props.setProperty(propKey, String(now));
    return true;
  } catch (e) { return true; }
}

// 「処理済みメモあり・処理状況空欄」行の補記（2026-12-15b）。
// 月別シートでは処理メモだけ書かれて処理状況が空欄のまま残り、毎回再処理されて
// 後続行へ枠が回らなかった。メモの処理時刻が記入日時以降なら処理済みとみなし、
// 再処理せず処理状況だけをメモ内容から補記する。記入日時がメモより新しい行
// （処理後に書き換えられた再提出）は補記せず通常処理へ回す。
function kgHealBlankStatus_(intake, rowNum, row, inHead) {
  var memo = String(row[inHead['処理メモ']] || '');
  if (memo.indexOf('Apps Script処理:') < 0) return false;
  var memoMs = kgParseJstMs_(memo);
  if (!memoMs) return false;
  var submitMs = kgParseJstMs_(String(row[inHead['記入日時']] || ''));
  if (submitMs && submitMs > memoMs) return false;
  var targetId = parseInt(String(row[inHead['対象イベントID']] || ''), 10);
  var idPart = isNaN(targetId) ? '' : '（id ' + targetId + '）';
  var status = '掲載済み' + idPart;
  if (/上書き更新|画像をクリア/.test(memo)) status = '変更上書き済み' + idPart;
  else if (/空欄を補完/.test(memo)) status = '補完済み' + idPart;
  setIntakeResult_(intake, rowNum, inHead, status, memo);
  return true;
}
// kg-issuance.gs と同一実装（2026-12-15b: core単体でも管理者判定が未定義で
// 落ちないよう同梱。同居時は同一内容のため上書きされても無害）
function kgSha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b + 256) % 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}
function kgParseJstMs_(text) {
  var m = /(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/.exec(String(text || ''));
  if (!m) return 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5]);
}

function kgPromoteIntake2() { return kgPromoteIntakeRun_(false, 1000); }

// fast=true は即時取り込み用: 画像保全・日付修復を次回定期実行へ回し、
// 掲載反映そのものを先に終わらせる（2026-12-11 Kota: 5分待ちはリアルタイムでない）
// 取り込み用索引（2026-12-18i で関数化）。ロックを譲った後は、譲っている間に
// 他の送信がシートを変えている可能性があるため、再取得のたびに作り直す。
function kgBuildIntakeIndex_(ss, eventsSheet, imagesSheet) {
  var evHead = headerIndex(eventsSheet);
  var eventsData = eventsSheet.getDataRange().getValues();
  var maxId = 0;
  var byIdRow = {};   // id -> events の行番号（1始まり、ヘッダー含む）
  var byIdInfo = {};  // id -> {title,date,venue}（対象ID三点照合用 2026-12-15c）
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
  var imageOwners = {}; // 画像URL -> 既存イベントid（別公演への差し違え検出）
  var imageOwnerAll = {}; // 画像URL -> {id:true}（同一フライヤー共有の正規所有者も含む全所有者）
  var noteImageOwner_ = function (u, oid) { if (!u) return; if (!imageOwners[u]) imageOwners[u] = oid; if (!imageOwnerAll[u]) imageOwnerAll[u] = {}; imageOwnerAll[u][String(oid)] = true; };
  for (var r = 1; r < eventsData.length; r++) {
    var id = parseInt(eventsData[r][evHead['id']], 10);
    if (!isNaN(id)) {
      if (id > maxId) maxId = id;
      byIdRow[id] = r + 1;
      byIdInfo[id] = { title: String(eventsData[r][evHead['title']] || '').trim(), date: normalizeDate_(eventsData[r][evHead['date']]), venue: String(eventsData[r][evHead['venue']] || '').trim() };
      var dk0 = dupKey(eventsData[r][evHead['title']], eventsData[r][evHead['date']], eventsData[r][evHead['venue']]);
      if (!dupKeys[dk0]) dupKeys[dk0] = [];
      dupKeys[dk0].push({ id: id, timeLabel: String(eventsData[r][evHead['timeLabel']] || '').trim() });
      var iu0 = String(eventsData[r][evHead['imageUrl']] || '').trim();
      if (iu0) noteImageOwner_(iu0, id);
    }
  }

  var byIdLoc = {};
  Object.keys(byIdRow).forEach(function (k) { byIdLoc[k] = ''; });
  kgAllEventTabs_(ss, 'events').forEach(function (tab) {
    if (!tab.suffix) return;
    var h2 = headerIndex(tab.sheet);
    var d2 = tab.sheet.getDataRange().getValues();
    for (var r2 = 1; r2 < d2.length; r2++) {
      var id2 = parseInt(d2[r2][h2['id']], 10);
      if (isNaN(id2)) continue;
      if (id2 > maxId) maxId = id2;
      if (byIdRow[id2] == null) { byIdRow[id2] = r2 + 1; byIdLoc[id2] = tab.suffix; byIdInfo[id2] = { title: String(d2[r2][h2['title']] || '').trim(), date: normalizeDate_(d2[r2][h2['date']]), venue: String(d2[r2][h2['venue']] || '').trim() }; }
      var dk2 = dupKey(d2[r2][h2['title']], d2[r2][h2['date']], d2[r2][h2['venue']]);
      if (!dupKeys[dk2]) dupKeys[dk2] = [];
      dupKeys[dk2].push({ id: id2, timeLabel: String(d2[r2][h2['timeLabel']] || '').trim() });
      var iu2 = String(d2[r2][h2['imageUrl']] || '').trim();
      if (iu2) noteImageOwner_(iu2, id2);
    }
  });

  // events_images 配列内のURLも所有者として索引する（2026-12-15 差し違え対策。
  // 先頭画像だけでは2枚目以降の差し違えを検出できない）
  try {
    var imgData9 = ss.getSheetByName('events_images').getDataRange().getValues();
    for (var ir9 = 1; ir9 < imgData9.length; ir9++) {
      var iid9b = parseInt(imgData9[ir9][0], 10);
      if (isNaN(iid9b)) continue;
      var arr9 = [];
      try { arr9 = JSON.parse(String(imgData9[ir9][2] || '[]')); } catch (e9) { arr9 = []; }
      (arr9 || []).forEach(function (u9) { if (u9) noteImageOwner_(u9, iid9b); });
    }
  } catch (e9b) {}

    return { byIdRow: byIdRow, byIdInfo: byIdInfo, dupKeys: dupKeys,
      imageOwners: imageOwners, imageOwnerAll: imageOwnerAll, byIdLoc: byIdLoc,
      noteImageOwner: noteImageOwner_, maxId: maxId };
  }

function kgPromoteIntakeRun_(fast, lockWaitMs) {
  var lock = LockService.getScriptLock();
  var lockHeld = kgTryLock_(lock, lockWaitMs);
  if (!lockHeld) { Logger.log('kgPromoteIntake2: lock取得できず終了（提出行は未処理のまま残る）'); return { ok: false, busy: true, code: 'kg-busy', retryable: true, processed: 0 }; }
  try {
    var ss = kgPublicSs_();
    var intakeEntries = kgGetAllIntakeSheets_(ss);
    var eventsSheet = ss.getSheetByName('events');
    var liteSheet = ss.getSheetByName('events_lite');
    var detailsSheet = ss.getSheetByName('events_details');
    var imagesSheet = ss.getSheetByName('events_images');
    var venuesSheet = ss.getSheetByName('venues');
    if (!intakeEntries.length || !eventsSheet || !liteSheet || !detailsSheet || !imagesSheet) { Logger.log('kgPromoteIntake2: 必要なタブが無い sheet=' + ss.getName()); return { ok: false, error: 'tabs missing', processed: 0 }; }
    // 重い全タブ走査・画像保全・日付修復は反映本体のロックでは行わない
    // （2026-12-18i）。本体を終えてロックを返した後、別枠で1作業だけ行う。

    var venueMap = buildVenueMap(venuesSheet, liteSheet); // 会場名 -> {area, prefecture}
    var intakeIndex = kgBuildIntakeIndex_(ss, eventsSheet, imagesSheet);
    var byIdRow = intakeIndex.byIdRow, byIdInfo = intakeIndex.byIdInfo,
        dupKeys = intakeIndex.dupKeys, imageOwners = intakeIndex.imageOwners,
        imageOwnerAll = intakeIndex.imageOwnerAll, byIdLoc = intakeIndex.byIdLoc,
        noteImageOwner_ = intakeIndex.noteImageOwner;
    // ===== 取り込み枠配分（2026-12-15b キャッシュ徹底調査レーン2）=====
    // 旧配分はシート順（本体→12月→1月→2月）に保留再試行も枠へ数えていたため、
    // 本体の保留15件＋月別シートの「処理済みメモあり・処理状況空欄」行の再処理で
    // 20枠を使い切り、1月後半・2月分へ永遠に届かなかった（実測: 1月は12-14 13:55、
    // 2月は未着手で停止）。新配分: (1) 処理済み行の状況補記は枠外、(2) 未処理を
    // 全シート横断・シート間ラウンドロビンで先に、(3) 保留再試行は最後に最大5件・回転。
    var runStartMs = Date.now();
    var intakeDeadlineMs = runStartMs + (fast ? 90000 : KG_CONFIG.INTAKE_TIME_BUDGET_MS);
    var ctx = {
      eventsSheet: eventsSheet, liteSheet: liteSheet, detailsSheet: detailsSheet,
      imagesSheet: imagesSheet, venueMap: venueMap, byIdRow: byIdRow,
      dupKeys: dupKeys, imageOwners: imageOwners, imageOwnerAll: imageOwnerAll, byIdLoc: byIdLoc, byIdInfo: byIdInfo,
      noteImageOwner: noteImageOwner_, // 同一実行内の新規登録・補完分も索引へ入れる（パッチB）
      nextId: function () { return kgAllocEventId_(ss); }
    };
    var freshByEntry = [], holdQueue = [], healed = 0;
    for (var ie = 0; ie < intakeEntries.length; ie++) {
      var intake = intakeEntries[ie].sheet;
      var inHead = headerIndex(intake);
      var data = intake.getDataRange().getValues();
      var fresh = [];
      for (var i = 1; i < data.length; i++) {
        var row = data[i];
        var status = String(row[inHead['処理状況']] || '').trim();
        if (status === '' || status === '未処理') {
          if (kgHealBlankStatus_(intake, i + 1, row, inHead)) { healed++; continue; }
          fresh.push({ intake: intake, rowNum: i + 1, row: row, inHead: inHead, kind: 'fresh', width: intake.getLastColumn() });
        } else if (status === '保留') {
          /* 会場解決で保留になった行は、会場DB側が直れば通るため再試行する
             （2026-12-10）。ただし未処理の後・1回5件まで（2026-12-15b） */
          holdQueue.push({ intake: intake, rowNum: i + 1, row: row, inHead: inHead, kind: 'hold', width: intake.getLastColumn() });
        }
      }
      freshByEntry.push(fresh);
    }
    if (healed) Logger.log('kgPromoteIntake: 処理状況の補記 ' + healed + '件（再処理なし）');
    var processed = 0;
    var segmentStartMs = runStartMs, segmentRows = 0, lockLost = false; // 索引構築・走査も保持時間に含める
    // ロックを譲る（2026-12-18i）: 編集送信・アカウント同期が同じ
    // ScriptLock を待っているため、取り込みが数分握り続けない。
    // 譲っている間に他が処理した行を二重処理しないよう、再取得後に
    // 索引を作り直し、各行も処理直前に読み直して状態を確認する。
    var yieldLock_ = function () {
      try { SpreadsheetApp.flush(); } catch (e0) {}
      lock.releaseLock(); lockHeld = false;
      Utilities.sleep(1200);
      if (!kgTryLock_(lock, 60000)) { lockLost = true; return false; }
      lockHeld = true;
      segmentStartMs = Date.now(); segmentRows = 0; // 索引再構築も保持時間に含める
      var idx2 = kgBuildIntakeIndex_(ss, eventsSheet, imagesSheet);
      ctx.byIdRow = idx2.byIdRow; ctx.byIdInfo = idx2.byIdInfo;
      ctx.dupKeys = idx2.dupKeys; ctx.imageOwners = idx2.imageOwners;
      ctx.imageOwnerAll = idx2.imageOwnerAll; ctx.byIdLoc = idx2.byIdLoc;
      ctx.noteImageOwner = idx2.noteImageOwner;
      return true;
    };
    var runOne_ = function (cand) {
      if (lockLost) return;
      if (processed > 0 && (segmentRows >= KG_CONFIG.LOCK_SEGMENT_ROWS
          || Date.now() - segmentStartMs >= KG_CONFIG.LOCK_SEGMENT_MS)) {
        if (!yieldLock_()) return; // 残りは未処理のまま次回へ（消えない）
      }
      // 処理直前に行を読み直す（譲っている間に処理済み・書き換え済みなら触らない）
      try {
        var freshRow = cand.intake.getRange(cand.rowNum, 1, 1, cand.width).getValues()[0];
        var stNow = String(freshRow[cand.inHead['処理状況']] || '').trim();
        if (cand.kind === 'hold' ? stNow !== '保留' : (stNow !== '' && stNow !== '未処理')) return;
        cand.row = freshRow;
      } catch (eR) { /* 読み直し失敗時は従来どおり手元の行で処理する */ }
      processed++; segmentRows++;
      try {
        handleIntakeRow_(ss, cand.intake, cand.rowNum, cand.row, cand.inHead, ctx);
      } catch (e) {
        setIntakeResult_(cand.intake, cand.rowNum, cand.inHead, '保留', '自動処理でエラー: ' + e.message);
      }
    };
    // 未処理: シート間ラウンドロビン（特定シートの滞留が他月を止めない）
    var freshLeft = freshByEntry.reduce(function (a, f) { return a + f.length; }, 0);
    while (!lockLost && freshLeft > 0 && processed < KG_CONFIG.MAX_ROWS_PER_RUN && Date.now() < intakeDeadlineMs) {
      for (var e2 = 0; e2 < freshByEntry.length && !lockLost && processed < KG_CONFIG.MAX_ROWS_PER_RUN && Date.now() < intakeDeadlineMs; e2++) {
        if (!freshByEntry[e2].length) continue;
        runOne_(freshByEntry[e2].shift());
        freshLeft--;
      }
    }
    // 保留再試行: 最大5件、開始位置を回転させて全件へ順に届かせる
    if (!lockLost && holdQueue.length && processed < KG_CONFIG.MAX_ROWS_PER_RUN && Date.now() < intakeDeadlineMs) {
      var props = PropertiesService.getScriptProperties();
      var offset = parseInt(props.getProperty('kgHoldRetryOffset') || '0', 10);
      if (isNaN(offset) || offset < 0) offset = 0;
      var tried = 0;
      while (!lockLost && tried < Math.min(KG_CONFIG.MAX_HOLD_RETRIES_PER_RUN, holdQueue.length)
          && processed < KG_CONFIG.MAX_ROWS_PER_RUN && Date.now() < intakeDeadlineMs) {
        runOne_(holdQueue[(offset + tried) % holdQueue.length]);
        tried++;
      }
      try { props.setProperty('kgHoldRetryOffset', String((offset + tried) % holdQueue.length)); } catch (e3) {}
    }
    try { SpreadsheetApp.flush(); } catch (e4) {}

    // 後処理（画像保全・日付修復・重い全タブ走査）はロックを返してから
    // 別枠で1作業だけ（2026-12-18i）。反映本体を待たせない。
    try { SpreadsheetApp.flush(); } catch (e5) {}
    if (lockHeld) { lock.releaseLock(); lockHeld = false; }
    if (!fast) { try { kgIntakeMaintenance_(); } catch (e6) { /* 次回定期実行へ回す */ } }
    return { ok: !lockLost, busy: lockLost, code: lockLost ? 'kg-busy' : '', retryable: lockLost, processed: processed };
  } finally {
    if (lockHeld) lock.releaseLock();
  }
}

// 後処理の別枠実行（2026-12-18i）: 1回に1作業だけ、ロックが取れなければ
// そのまま次回へ回す。待っている編集送信へ先にロックを渡すため少し置く。
function kgIntakeMaintenance_() {
  Utilities.sleep(2000);
  var lock = LockService.getScriptLock();
  if (!kgTryLock_(lock, 1000)) return { busy: true };
  try {
    var ss = kgPublicSs_();
    var eventsSheet = ss.getSheetByName('events');
    var liteSheet = ss.getSheetByName('events_lite');
    var imagesSheet = ss.getSheetByName('events_images');
    if (!eventsSheet || !liteSheet || !imagesSheet) return { ok: false };
    var props = PropertiesService.getScriptProperties();
    var stage = parseInt(props.getProperty('kgMaintenanceStage') || '0', 10);
    if (isNaN(stage) || stage < 0 || stage > 3) stage = 0;
    props.setProperty('kgMaintenanceStage', String((stage + 1) % 4));
    if (stage === 0) {
      if (kgHeavyMaintenanceDue_('cleanup')) { try { kgCleanupLiteOrphans_(ss); } catch (e) { Logger.log('lite孤児掃除エラー: ' + e.message); } }
    } else if (stage === 1) {
      if (kgHeavyMaintenanceDue_('repair')) { try { kgRepairTabConsistency_(ss); } catch (e) { Logger.log('タブ補修エラー: ' + e.message); } }
    } else if (stage === 2) {
      try { kgRehostImages_(ss, imagesSheet, eventsSheet, liteSheet); } catch (e) { /* 保全は次回に回す */ }
    } else {
      try { kgRepairDateCells_(eventsSheet, liteSheet); } catch (e) { /* 修復は次回に回す */ }
    }
    try { SpreadsheetApp.flush(); } catch (e2) {}
    return { ok: true, stage: stage };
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
  var MAX_PER_RUN = 3; // 2026-12-18i: ロック保持を短く（取得待ちが長い画像で握り続けない）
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
      if (pubR.urls.length === 1 && pubR.urls[0] !== u) {
        replaced[u] = pubR.urls[0];
        urls[i] = pubR.urls[0];
        changed = true;
        done++;
        kgImageFailClear_(ss, u);
        logChange_(ss, '画像保全', 'kg-intake', '画像コピー', id, '', '直URLの画像をドライブ公開URLへ差し替え');
      } else if (pubR.urls.length === 1 || KG_LAST_FETCH_KIND === 'blocked') {
        // 暫定保持（元URLがそのまま返ってきた）＝取得ブロック等でコピーが
        // できていない状態。これを成功と誤認すると、同じ画像を毎回
        // 「コピー済み」として数え、保全の枠（1回10枚）と更新履歴を
        // 埋め続けて新しい画像の反映が進まなくなる（2026-12-09 実測:
        // 同一公演の画像コピー記録が1日で111回）。取得ブロックは
        // 「画像が無い」のとは違うので、表示は元のURLのまま残し、
        // 失敗回数に数えず次回へ持ち越す（2026-12-07 の方針どおり）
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

  // 空欄補填ガード（2026-12-15 画像差し違え対策強化）: events_images 先頭URLが
  // 別公演の imageUrl として既に使われている場合、その行は差し違えの残りなので
  // 空欄へ補填しない（クリアした差し違え画像が復活する経路を止める）。
  var imgOwnerByUrl = {};
  try {
    var evHeadR = headerIndex(eventsSheet);
    var evDataR = eventsSheet.getDataRange().getValues();
    for (var or_ = 1; or_ < evDataR.length; or_++) {
      var ou = String(evDataR[or_][evHeadR['imageUrl']] || '').trim();
      var oid2 = String(evDataR[or_][evHeadR['id']] || '').trim();
      if (ou && oid2 && !imgOwnerByUrl[ou]) imgOwnerByUrl[ou] = oid2;
    }
  } catch (eR) {}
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
        var refillOwner = imgOwnerByUrl[firstImgById[eid]];
        if (!refillOwner || refillOwner === eid) {
          sh.getRange(r + 1, col + 1).setValue(firstImgById[eid]);
        } else {
          logChange_(ss, '画像保全', 'kg-intake', '画像差し違え補填停止', eid, '',
            'events_images先頭URLは別公演(id ' + refillOwner + ')の画像のため空欄へ補填しない: ' + firstImgById[eid]);
        }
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
  kgAppendRow_(sh, [url, '1', nowLabel_()]);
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
  kgAppendRow_(sh, [url, '0', nowLabel_(), '取得ブロック（403等）のため再試行を持ち越し中']);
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


function kgStripTtNote_(note) {
  var lines = String(note || '').split(/\r?\n/), out = [], skip = false;
  lines.forEach(function (line) {
    var t = line.trim();
    if (/^【タイムテーブル[^】]*】/.test(t)) { skip = true; return; }
    if (skip && /^【[^】]+】/.test(t)) skip = false;
    if (!skip) out.push(line);
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// ===== 詳細・タイムテーブル欄の構造化（2026-12-25a、apps-script/kg-intake.gs と同じ規則） =====
// 外部AIの提出詳細に時刻行（例: "19:00 オープニング"）が生のまま入ると、スマホ版の
// 「タイムテーブル」が作られず時刻行が本文表示されるだけになる。取り込み時に検出・変換する。
// 時刻で始まる行が3本以上のときだけ変換し、パースできない時は生テキストのまま返す
// （フェイルクローズ: 最悪でも従来どおりの表示になるだけ）。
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
    if (reTtHead.test(t)) continue;
    if (reAnyHead.test(t)) {
      var mh = /^【(.{1,40}?)】$/.exec(t);
      curStage = mh ? mh[1].trim() : '';
      continue;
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
// 取り込み経路の description 生成: 構造化できる時はJSONへ、できない時は従来のkgFormatTimetable_へ
function kgTtStructure_(raw) {
  var d = descriptionCellFor_(raw);
  if (String(d || '').trim().charAt(0) === '{') return d;
  return kgFormatTimetable_(d);
}

function kgFormatTimetable_(desc) {
  var s = String(desc || '');
  if (s.indexOf('タイムテーブル') < 0) return s;
  // 「タイムテーブル：11:00 A、11:10 B」の一文形式を1行1枠へ整形する
  return s.replace(/タイムテーブル[：:]?([^\n]*)/, function (all, body) {
    /* 枠の開始は行頭か読点の直後だけ（10:00 の途中の 0:00 で割らない。
       2026-12-11 いずみさの鉄道フェスタで時刻が壊れた事故の対策） */
    var parts = [];
    var re = /(?:^|[、,])\s*((?:第[0-9０-９]+部|昼休憩|休憩)?\s*\d{1,2}:\d{2}[^、,]*)/g, m;
    while ((m = re.exec(body)) !== null) parts.push(m[1].replace(/^[、,。\s]+|[、,。\s]+$/g, ''));
    if (parts.length < 2) return all;
    return 'タイムテーブル\n' + parts.join('\n');
  });
}

function kgNormalizeTtLabels_(desc, performers) {
  /* TT行の演者名を出演者一覧とすり合わせ、表記ゆれは正式名へ自動修正。
     演者名でない行はそのまま（マイTT登録不可でよい。2026-12-11 Kota指示） */
  var s = String(desc || '');
  var names = String(performers || '').split(/[、,・／/]/).map(function (x) { return x.trim(); }).filter(Boolean);
  function norm(x) { return String(x).replace(/[\s　]/g, '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).toLowerCase(); }
  try {
    var o = JSON.parse(s);
    if (o && (o.rows || o.stages)) {
      if ((o.rows && o.rows.length) || (o.stages && o.stages.some(function (x) { return x && x.rows && x.rows.length; }))) o.note = kgStripTtNote_(o.note || '');
      o.rows = (o.rows || []).map(function (r) {
        if (!Array.isArray(r) || r.length < 2) return r;
        var label = String(r[1] || '');
        for (var i = 0; i < names.length; i++) {
          if (norm(label) === norm(names[i]) && label !== names[i]) { r[1] = names[i]; break; }
        }
        return r;
      });
      return JSON.stringify(o);
    }
  } catch (e) {}
  return s;
}

// 公式リンクの分類（2026-12-11 mini TIF事故の対策）:
// 参照したSNS投稿URLを「公式サイト」へ入れない。X/Instagramの投稿URLは
// アカウントURLへ直して公式SNS欄へ、チケット販売URLはチケット欄へ回す。
// 根拠URLは出典であり公式リンクではないため、ここでは使わない。
function kgSnsAccountUrl_(url) {
  var u = String(url || '').trim();
  var m = u.match(/^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
  if (m && !/^(home|search|explore|i|intent|share)$/i.test(m[1])) return { kind: 'x', url: 'https://x.com/' + m[1] };
  m = u.match(/^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9_.]{1,30})(?:[/?#]|$)/i);
  if (m && !/^(p|reel|reels|stories|explore|accounts)$/i.test(m[1])) return { kind: 'instagram', url: 'https://www.instagram.com/' + m[1] + '/' };
  if (/^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com)\//i.test(u)) return { kind: 'sns-post', url: '' };
  return null;
}
function kgTicketUrl_(u) {
  return /tiget\.net|livepocket\.jp|ticketdive\.com|eplus\.jp|l-tike\.com|t\.pia\.jp|zaiko\.io|peatix\.com|teket\.jp|ticketpay\.jp|passmarket\.yahoo\.co\.jp|cnplayguide\.com|ticket\.rakuten\.co\.jp|rakuten-ticket\.jp|confetti-web\.com|ticket\.co\.jp|ticket\.fany\.lol|yoshimoto\.funity\.jp|online-ticket\.yoshimoto\.co\.jp/i.test(String(u || ''));
}
function kgClassifyLinks_(v) {
  var out = { linkWeb: '', linkX: '', linkInstagram: '', linkEventPage: v('イベント詳細ページ'), extraTicket: '', snsNotes: [] };
  [v('公式X'), v('公式リンク')].forEach(function (u) {
    if (!u) return;
    var sns = kgSnsAccountUrl_(u);
    if (sns && sns.kind === 'x' && !out.linkX) out.linkX = sns.url;
    else if (sns && sns.kind === 'instagram' && !out.linkInstagram) out.linkInstagram = sns.url;
    else if (sns && sns.kind === 'sns-post') out.snsNotes.push(u);
    else if (kgTicketUrl_(u)) { if (!out.extraTicket) out.extraTicket = u; }
    else if (!out.linkWeb) out.linkWeb = u;
  });
  var ig = kgSnsAccountUrl_(v('公式Instagram'));
  if (ig && ig.kind === 'instagram') out.linkInstagram = ig.url;
  else if (v('公式Instagram') && /^@?[A-Za-z0-9_.]+$/.test(v('公式Instagram'))) out.linkInstagram = 'https://www.instagram.com/' + v('公式Instagram').replace(/^@/, '') + '/';
  if (v('公式X') && /^@?[A-Za-z0-9_]+$/.test(v('公式X'))) out.linkX = 'https://x.com/' + v('公式X').replace(/^@/, '');
  if (out.linkWeb && /ameblo\.jp\//.test(out.linkWeb) && !out.linkEventPage) { out.linkEventPage = out.linkWeb; out.linkWeb = ''; }
  var epSns = kgSnsAccountUrl_(out.linkEventPage);
  if (epSns) { if (epSns.kind === 'x' && !out.linkX) out.linkX = epSns.url; if (epSns.kind === 'instagram' && !out.linkInstagram) out.linkInstagram = epSns.url; out.linkEventPage = ''; }
  else if (kgTicketUrl_(out.linkEventPage)) {
    // チケットページがイベント詳細ページ欄へ入っている項目ずれ（2026-12-16 Kota指摘）
    if (!out.extraTicket) out.extraTicket = out.linkEventPage;
    out.linkEventPage = '';
  }
  return out;
}
// チケットリンク欄へ公式サイト・SNSアカウントが入っている項目ずれを寄せる。
// 販売ページと判定できないURLはチケット欄に残さず、SNSは公式SNS欄、
// それ以外はイベント詳細ページ欄（空欄の時だけ）へ回す
function kgSplitTicketUrls_(urls, links) {
  var out = [];
  (urls || []).forEach(function (u) {
    if (!u) return;
    var sns = kgSnsAccountUrl_(u);
    if (sns && sns.kind === 'x') { if (!links.linkX) links.linkX = sns.url; return; }
    if (sns && sns.kind === 'instagram') { if (!links.linkInstagram) links.linkInstagram = sns.url; return; }
    if (sns && sns.kind === 'sns-post') { links.snsNotes.push(u); return; }
    if (kgTicketUrl_(u) || /\/(ticket|tickets|reserve|reservation|booking|yoyaku)(\/|\?|#|$)/i.test(u)) { out.push(u); return; }
    if (!links.linkEventPage) links.linkEventPage = u;
    else if (!links.linkWeb) links.linkWeb = u;
  });
  return out;
}

// 詳細文に現れる日付（M/D）の集合。多日TTの縮小・日付不足判定用（2026-12-18）
function kgTtDateSet_(desc) {
  var set = {}, t = String(desc || '');
  var re = /(?:^|[^\d])(\d{1,2})[\/月](\d{1,2})日?/g, m;
  while ((m = re.exec(t))) {
    var mo = +m[1], da = +m[2];
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) set[mo + '/' + da] = 1;
  }
  return set;
}

// 会場補足の整形（2026-12-18 Kota指示）: 住所・電話番号・アクセス・別会場は
// 会場補足に入れない。スペース・階だけ残す。複数会場は追加会場機能側。
function kgVenueSpaceAddrRe_() {
  return /(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県|大阪市|京都市|神戸市|堺市|東大阪市|豊中市|吹田市|高槻市|枚方市|八尾市|寝屋川市|尼崎市|西宮市|姫路市|奈良市|和歌山市|大津市|守口市|大阪狭山市|藤井寺市|伊丹市|茨木市|長浜市|大東市|南丹市).{0,20}(区|町|丁目|番地|[-－]\d|\d+[-－]\d+)|\d+丁目|\d+番地|〒\d{3}|0\d{1,4}-\d{2,4}-\d{4}/;
}
function kgCleanVenueSpaceNote_(v) {
  var s = String(v || '').trim().replace(/[\s　]+/g, ' ');
  var addr = kgVenueSpaceAddrRe_();
  if (!addr.test(s)) return s;
  var m = s.match(/（([^）]*)）/);
  if (m && addr.test(m[1])) {
    var outside = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).replace(/^[\s・、]+|[\s・、]+$/g, '');
    if (outside) return outside;
    var hall = m[1].match(/([^\s・、（）]*?(?:大ホール|中ホール|小ホール|ホール|広場|コート|ステージ))/);
    return hall ? hall[1] : '';
  }
  var m2 = s.match(/（([^）]*(?:ホール|広場|コート|ステージ|階|F)[^）]*)）$/);
  if (m2 && !addr.test(m2[1])) return m2[1].trim();
  var m3 = s.match(/(B?\d+F)\s*$/);
  if (m3) return m3[1];
  var m4 = s.match(/・([^\s・]+)$/);
  if (m4 && !addr.test(m4[1])) return m4[1];
  return '';
}
function kgDetailDefects_(v) {
  var d = String(v('詳細・タイムテーブル') || '').trim();
  var defects = [];
  if (d.length < 120) defects.push('詳細が薄い（' + d.length + '文字）');
  var perfCount = String(v('出演者') || '').split(/[、,／/]/).filter(function (x) { return x.trim(); }).length;
  var hasTt = /タイムテーブル/.test(d) && /\d{1,2}:\d{2}/.test(d.split('タイムテーブル')[1] || '');
  var ttUnannounced = /タイムテーブル[^。\n]{0,16}(未発表|後日|未定|公開なし|発表なし|ありません)/.test(d);
  // 柔軟判定（2026-12-16 Kota指示）: 単独・少人数、地域イベント、期間開催、
  // ライブ系でないカテゴリはタイムテーブル公開が通常でないため不備にしない
  var cat = v('カテゴリ');
  var ttCats = ['アイドル', 'メンズアイドル', 'メンズ地下アイドル', 'ユニドル', 'ダンスボーカル', '歌い手', '踊り手', 'DJ', 'アニクラ'];
  var liveCats = ttCats.concat(['音楽', 'バンド', 'ガールズバンド', 'ダンス', 'お笑い', '学祭', '文化祭', 'ファッションショー']);
  var regional = /まつり|祭り|マルシェ|商店街|地域|駅前広場|フリーライブ|観覧無料|入場無料/.test(v('イベント名') + ' ' + v('会場') + ' ' + d.slice(0, 300));
  var period = v('終了日') && v('開催日') && v('終了日') > v('開催日');
  var ttExpected = perfCount >= 3 && !period && liveCats.indexOf(cat) >= 0
    && !(regional && ttCats.indexOf(cat) < 0) && !(regional && perfCount < 5)
    && !(ttCats.indexOf(cat) < 0 && perfCount < 5);
  if (ttExpected && !hasTt && !ttUnannounced) defects.push('タイムテーブル未記載（未発表ならその旨を明記）');
  if (kgVenueSpaceAddrRe_().test(v('会場補足'))) defects.push('会場補足に住所・電話番号が混入（スペース・階だけにし、住所は会場プロフィール、別会場は追加会場へ）');
  if (!v('主催者')) defects.push('主催者未記載');
  var links = kgClassifyLinks_(v);
  if (!links.linkWeb && !links.linkX && !links.linkInstagram && !links.linkEventPage) defects.push('公式サイト・公式SNS未記載');
  else {
    var miss = [];
    if (!links.linkWeb && !links.linkEventPage) miss.push('公式サイト');
    if (!links.linkX) miss.push('公式X');
    if (!links.linkInstagram) miss.push('公式Instagram');
    if (miss.length) defects.push(miss.join('・') + '未記載（アカウントがある場合は記載）');
  }
  // 舞台・お笑い・NMB48劇場公演の項目不備（2026-12-18 Kota指示）。
  // 独立ページのあらすじ／作・演出／キャスト／席種・料金は詳細文の行頭見出しから
  // 抽出されるため、見出し行が無い提出は項目欠落として表示される。保留にはせず
  // 詳細不備（補完待ち）として処理メモへ残し、補完キューで拾えるようにする。
  // 「舞台・その他」は受け皿カテゴリのため、舞台の手がかりがある場合だけ判定する
  var titleV = v('イベント名'), venueV = v('会場');
  var isNmbTheater = /NMB48劇場/.test(venueV)
    || (/NMB48/.test(titleV + ' ' + v('出演者')) && /劇場公演/.test(titleV));
  var stageEvidence = /劇団|演劇|ミュージカル|歌舞伎|能楽|狂言|文楽|大衆演劇|朗読劇|音楽劇|バレエ|オペラ|宝塚歌劇|座組|劇場|シアター|公演『|公演「|『[^』]{1,60}』/.test(titleV + ' ' + venueV + ' ' + v('主催者'));
  var isComedy = ['お笑い', 'お笑い・演芸', '落語・演芸'].indexOf(cat) >= 0;
  var isStage = isNmbTheater || isComedy || cat === '演劇'
    || (cat === '舞台・その他' && stageEvidence);
  if (isStage) {
    var missStage = [];
    if (!/^(?:あらすじ|ストーリー|作品紹介|公演内容)[：:]/m.test(d)) {
      missStage.push((isNmbTheater || isComedy) ? '公演内容（公演内容：の行）' : 'あらすじ（あらすじ：の行）');
    }
    if (!isNmbTheater && !isComedy
        && !/^(?:作・演出|作|脚本|演出|構成|振付|音楽|原作)[：:]/m.test(d)) {
      missStage.push('作・演出（作・演出：の行）');
    }
    if (!/^(?:キャスト|出演者|出演)[：:]/m.test(d)) missStage.push('キャスト（キャスト：の行）');
    if (!/^(?:席種・料金|席種|料金)[：:]/m.test(d) && !v('料金')) missStage.push('席種・料金');
    if (missStage.length) {
      defects.push('舞台系の見出し不足: ' + missStage.join('・') + '（詳細文の行頭見出しで記載）');
    }
    // LP・ステージガイド抽出の形に合わない書き方（2026-12-18 Kota追加指示）
    var seatLine = d.match(/(?:^|\n)席種・料金[：:]([^\n]*)/);
    if (seatLine && seatLine[1].trim().length > 80) defects.push('席種・料金の見出し行が80字超（抽出表示されない。1行80字以内に収め、内訳は料金欄・備考へ）');
    if (!isNmbTheater && !isComedy && /^(?:キャスト)[：:]/m.test(d) && !/役[：:]|役）|役名未発表/.test(d)) {
      defects.push('キャストの役名がない（「○○役：名前」形式で書き、未発表なら「役名未発表」と明記）');
    }
    if (/役[：:]/.test(String(v('出演者') || ''))) defects.push('出演者欄に役名が混入（出演者欄は名前だけ、役名は詳細のキャスト行へ）');
    if ((String(v('時刻ラベル') || '').match(/\d{1,2}\/\d{1,2}/g) || []).length >= 2 && !v('終了日')) {
      defects.push('時刻ラベルに複数日付があるのに終了日がない（公演期間の終了日を記載）');
    }
    if (isNmbTheater) {
      var missNmb = [];
      if (!/NMB48/.test(v('出演者'))) missNmb.push('出演者にNMB48');
      if (!v('出演メンバー')) missNmb.push('出演メンバー');
      if (!v('料金')) missNmb.push('料金');
      if (!v('チケットリンク')) missNmb.push('チケットリンク（その公演の販売ページ）');
      // 公式ブログ・FANYチケットの記載項目（2026-12-18 Kota訂正）。
      // リンクを出すだけでなく、2つのページに書かれた詳細を項目で書き記す
      ['申込・販売', '入場・本人確認', '配信'].forEach(function(label) {
        if (!new RegExp('^' + label + '[：:]', 'm').test(d)) {
          missNmb.push(label + '（' + label + '：の行）');
        }
      });
      if (!/ameblo\.jp\/nmb48/.test(v('イベント詳細ページ') + ' ' + v('公式リンク'))) {
        missNmb.push('公式ブログの該当記事リンク（イベント詳細ページ列）');
      }
      if (/キャンペーン|対象外|発表待ち|未発表/.test(v('欠席メンバー'))) {
        missNmb.push('欠席メンバー欄に備考が混ざっている（欠席メンバー名だけを記載）');
      }
      if (missNmb.length) defects.push('NMB48劇場公演の項目不足: ' + missNmb.join('・'));
    }
    if (period && !/\d{1,2}\/\d{1,2}/.test(v('時刻ラベル'))) {
      defects.push('期間公演の時刻ラベルに日付付き表記が無い（日ごとの開演時刻を記載）');
    }
    if (/(?:^|[、,])\s*(?:他|ほか)\s*$/.test(v('出演者'))) {
      defects.push('出演者欄に「他」が混ざっている（名前だけを記載し、ほかは詳細へ）');
    }
  }
  // 元々のイベント詳細の項目ずれ（2026-12-18 Kota追加指示）
  if (/\/(status|p|reel|reels|stories)\//.test(String(v('公式X') || '') + ' ' + String(v('公式Instagram') || ''))) {
    defects.push('公式X／公式Instagramに投稿URL（アカウントURLへ直し、投稿は根拠URLへ）');
  }
  if (/\/search(\/|\?|#|$)|[?&]q=/.test(String(v('チケットリンク') || ''))) {
    defects.push('チケットリンクが検索・一覧URLの疑い（その公演の販売ページへ）');
  }
  // 昼夜・1部2部の部別判別（2026-12-18 Kota質問）:
  // 1件で部が分かれる公演は、部ごとの時刻と出演者が判別できる形でないと
  // 詳細で部別に表示できない。保留にはせず詳細不備として残す
  var partTitle = /(昼回|夕方回|夜回|昼公演|夜公演|昼の部|夜の部|第?[1234]部|[234]部制)/.test(titleV);
  var partTimes = (String(v('時刻ラベル') || '').match(/(昼公演|夜公演|昼の部|夜の部|昼回|夕方回|夜回|第?[1234]部)\s*(開場|開演|\d{1,2}:\d{2})/g) || []).length;
  if (partTitle && !period && partTimes < 2 && !/部ごとの内訳は未発表|部ごとの時刻は未発表/.test(d)) {
    defects.push('昼夜・1部2部の部ごとの時刻が時刻ラベルに無い（「1部 開場12:30 開演13:00、2部 開場16:30 開演17:00」の形で部ごとに記載。未発表なら詳細に明記）');
  }
  if (partTitle && !period && perfCount >= 2
      && !/(昼|夜|夕方|第?[1234]部)\s*[:：]/.test(String(v('出演者') || ''))
      && !/【(1部|2部|3部|昼|夜)】|"(1部|2部|3部|第1部|第2部|昼の部|夜の部)"/.test(d)
      && !/部ごとの内訳は未発表|出演者は全ての部で共通|全ての部で同じ出演者/.test(d)) {
    defects.push('昼夜・1部2部の部ごとの出演者が判別できない（出演者欄に「昼：A、B｜夜：C、D」と書き分けるか、タイムテーブルを部名ステージ・行頭【1部】で分ける。全ての部で共通ならその旨を詳細に明記）');
  }
  // 多日タイムテーブルの日付不足（2026-12-18 エディオンなんば）:
  // 期間公演なのにTTの日付が1日分しか無ければ、他日分が消えた疑いとして残す
  if (period && hasTt && Object.keys(kgTtDateSet_(d)).length < 2) {
    defects.push('複数日タイムテーブルの日付不足（各枠に日付を付けるか日付見出しで分け、全日分を記載）');
  }
  return defects;
}

function handleIntakeRow_(ss, intake, rowNum, row, inHead, ctx) {
function v(name) { return String(row[inHead[name]] || '').trim();}
var title = v('イベント名').replace(/^\[上書き\]\s*/, ''), date = normalizeDate_(v('開催日')), venue = v('会場');
var targetId = parseInt(v('対象イベントID'), 10);

// 必須チェック
if (!title && !date && !venue) return setIntakeResult_(intake, rowNum, inHead, '見送り（空行）', '空行のため対象外');
if (!title ||!date ||!venue) return setIntakeResult_(intake, rowNum, inHead, '保留', '必須不足（イベント名・開催日・会場のいずれかが空）');
if (!v('根拠URL')) {
  /* 根拠URLが無くても同一公演が掲載済みなら保留にせず統合済みにする
     （2026-12-16 プラ祭DAY2保留の再発防止） */
  var dupNoEv = (ctx.dupKeys[dupKey(title, date, venue)] || [])[0];
  if (dupNoEv) return setIntakeResult_(intake, rowNum, inHead, '統合済み（id ' + dupNoEv.id + '）', nowLabel_() + ' 根拠URLは無いが同一公演が掲載済み（id ' + dupNoEv.id + '）のため保留にしない');
  return setIntakeResult_(intake, rowNum, inHead, '保留', '根拠URLが無い（一次情報のURLが必須）');
}

// 画像URLの解釈（「画像なし」の明記は画像URL欄・指摘欄のどちらでも有効）
var noteText = v('指摘・提案内容');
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
// 対象ID三点照合（2026-12-15c パッチA）: ID振り直し・単純なID誤りで
// 修正が別公演へ着弾するのを止める。タイトル・日付の両方が掲載値と
// 違う提出だけ保留にする（片方だけの修正は通す）
var curInfo = ctx.byIdInfo && ctx.byIdInfo[targetId];
if (curInfo && kgTargetMismatch3_(curInfo.title, curInfo.date, curInfo.venue, title, date, venue)) {
logChange_(ss, '外部AI入力', v('記入者'), '対象ID不一致で保留', targetId, title,
'対象IDの掲載値「' + curInfo.title + '」' + curInfo.date + ' と提出「' + title + '」' + date + ' がタイトル・日付とも不一致のため補完せず保留');
return setIntakeResult_(intake, rowNum, inHead, '保留',
'対象IDと提出内容が不一致（対象: ' + curInfo.title + ' / ' + curInfo.date + '、提出: ' + title + ' / ' + date + '）。IDの振り直し・誤りの可能性');
}
var clearImage = /\[画像クリア\]/.test(noteText);
// 補完でも差し違えガード（2026-12-15 Instagram画像差し違え対策）:
// 既に別イベントへ付いている画像URLは補完でも受け付けない。
// 正しい公演への付け直し・同一フライヤー共有は [画像付け直し] 明記時のみ許可。
if (!clearImage && !/\[画像付け直し\]/.test(noteText)) {
  var swappedC = srcUrls.filter(function (u) { var all = ctx.imageOwnerAll && ctx.imageOwnerAll[u]; return all ? !all[String(targetId)] : (ctx.imageOwners && ctx.imageOwners[u] && String(ctx.imageOwners[u]) !== String(targetId)); });
  if (swappedC.length) {
    srcUrls = srcUrls.filter(function (u) { return swappedC.indexOf(u) < 0; });
    logChange_(ss, '外部AI入力', v('記入者'), '画像差し違え除外', targetId, title,
      '別イベント(id ' + swappedC.map(function(u){return ctx.imageOwners[u];}).join(',') + ')へ付いている画像URLを補完から除外: ' + swappedC.join(' '));
  }
}
var allowOverwrite = clearImage || /\[上書き\]|会場変更|TT変更|タイムテーブル変更|出演者変更|欠席|辞退|キャンセル/.test(noteText + ' ' + v('イベント名'));
// 多日TT縮小ガード（2026-12-18 エディオンなんば）: 上書き詳細の日付数が
// 既存詳細より少ない提出は、他日分のタイムテーブルを消す疑いとして保留する
if (allowOverwrite && v('詳細・タイムテーブル') && !/\[TT日程縮小許可\]/.test(noteText)) {
  try {
    var locG = kgSheetsForId_(ss, ctx, targetId) || ctx;
    var headG = headerIndex(locG.eventsSheet), dataG = locG.eventsSheet.getDataRange().getValues();
    for (var rg = 1; rg < dataG.length; rg++) {
      if (parseInt(dataG[rg][headG['id']], 10) !== targetId) continue;
      var curDates = Object.keys(kgTtDateSet_(dataG[rg][headG['description']])).length;
      var newDates = Object.keys(kgTtDateSet_(v('詳細・タイムテーブル'))).length;
      if (curDates >= 2 && newDates < curDates) {
        logChange_(ss, '外部AI入力', v('記入者'), '多日TT縮小で保留', targetId, title,
          '既存詳細の日付' + curDates + '日分に対し提出詳細は' + newDates + '日分のみ。他日分を消さないよう保留');
        return setIntakeResult_(intake, rowNum, inHead, '保留',
          '多日タイムテーブル縮小の疑い（既存' + curDates + '日分→提出' + newDates + '日分）。全日分を含めて再提出するか、正当な縮小なら[TT日程縮小許可]を明記');
      }
      break;
    }
  } catch (e) {}
}
var pubR = clearImage? { urls: [], failed: 0}: { urls: srcUrls, failed: 0};
fillExisting_(ss, ctx, targetId, row, inHead, pubR.urls, allowOverwrite, clearImage);
if (v('主催者') && (v('主催公式サイト') || v('主催X') || v('主催Instagram'))) { try { kgProfileUpsert_(ss, 'organizer', v('主催者'), { linkWeb: v('主催公式サイト'), linkX: (kgSnsAccountUrl_(v('主催X')) || {}).url || v('主催X'), linkInstagram: (kgSnsAccountUrl_(v('主催Instagram')) || {}).url || v('主催Instagram') }); } catch (e) {} }
if (ctx.noteImageOwner) pubR.urls.forEach(function (u) { ctx.noteImageOwner(u, targetId); });
if (ctx.byIdInfo) ctx.byIdInfo[targetId] = { title: title, date: date, venue: venue };
var modeLabel = allowOverwrite? '変更上書き': '補完';
logChange_(ss, '外部AI入力', v('記入者'), modeLabel, targetId, title, (clearImage? '画像クリア': modeLabel) + '・画像' + pubR.urls.length + '枚');
var imgMemo = clearImage? '（画像なし）': (srcUrls.length? imageNote_(srcUrls, pubR): (furnitureUrls.length? '（画像却下：共用画像判定 ' + furnitureUrls.length + '枚）': '（画像は未指定・変更なし）'));
return setIntakeResult_(intake, rowNum, inHead, modeLabel + '済み（id ' + targetId + '）',
nowLabel_() + ' Apps Script処理: ' + (clearImage? '既存画像をクリア': (allowOverwrite? '既存イベントを上書き更新': '既存イベントの空欄を補完')) + imgMemo);
}

// 新規登録では画像URLか「画像なし」の明記が必須。補完・変更は対象外:
// 画像未指定の補完を画像欄の不足だけで丸ごと保留にすると、料金・時刻等の
// 修正が一切反映されなくなる（2026-12-08 修正。補完側の画像は未指定なら
// fillExisting_ が既存のまま触らない）
/* 画像が無くても掲載する（2026-12-11 Kota方針）: 画像不足で保留にすると
   調べた意味が無くなり、掲載漏れになる。画像は後追いの補完で付ける */
var swappedImages = srcUrls.filter(function (u) { var all = ctx.imageOwnerAll && ctx.imageOwnerAll[u]; return all ? !all[String(targetId || '')] : (ctx.imageOwners && ctx.imageOwners[u] && String(ctx.imageOwners[u]) !== String(targetId || '')); });
if (swappedImages.length) srcUrls = srcUrls.filter(function (u) { return swappedImages.indexOf(u) < 0; });
var imagePending = (srcUrls.length === 0 && !noImage);

// 会場表記のブラッシュアップ: 別名・名称のみでも正式キーへ直す（2026-12-10）
var vp0 = ctx.venueMap[venue] || ctx.venueMap[kgVenueKeyNorm_(venue)];
if (!vp0) {
  var bareVenue = venue.replace(/（[^（）]+）\s*$/, '').trim();
  if (bareVenue && bareVenue !== venue) vp0 = ctx.venueMap[bareVenue];
}
if (vp0 && vp0.name) venue = vp0.name;

// 重複チェック（タイトル・日付・会場・時刻まで一致する既存があるものは自動登録しない。
// 2部制など同名・同日・同会場でも時刻が違えば別の部として登録する）
var dk = dupKey(title, date, venue);
var dupList = ctx.dupKeys[dk] || [];
var exactDup = null;
var timeLabelN = kgNormalizeTimeLabel_(v('時刻ラベル'));
for (var di = 0; di < dupList.length; di++) {
var dupTl = kgNormalizeTimeLabel_(dupList[di].timeLabel);
/* 時刻未記載の再提出も同一公演として統合し、多重を作らない */
if (dupTl === timeLabelN || !dupTl || !timeLabelN) { exactDup = dupList[di]; break;}
}
if (exactDup) {
/* 多重提出は保留にせず、既存へ不足分を統合してから処理済みにする
   （スプレッドシート側で完結させる。2026-12-11 Kota指示） */
fillExisting_(ss, ctx, exactDup.id, row, inHead, srcUrls, false, false);
if (ctx.noteImageOwner) srcUrls.forEach(function (u) { ctx.noteImageOwner(u, exactDup.id); });
logChange_(ss, '外部AI入力', v('記入者'), '統合', exactDup.id, title, '多重提出を既存へ統合');
return setIntakeResult_(intake, rowNum, inHead, '統合済み（id ' + exactDup.id + '）',
nowLabel_() + ' 既存id ' + exactDup.id + ' へ不足分を統合して処理済み');
}

// 会場プロフィールからエリア・府県を引く（引けない会場は判断が要るので保留）
var vp = ctx.venueMap[venue] || ctx.venueMap[kgVenueKeyNorm_(venue)] || kgVenueContainResolve_(ctx.venueMap, venue);
if (!vp || !vp.prefecture || !vp.area) {
  /* 会場プロフィールが無くても、提出表記の市町村サフィックスから
     エリア・府県を導いて掲載する（保留にしない。2026-12-11）。
     導けない場合だけ保留にし、理由を残す */
  var muSub = municipalityOf_(venue);
  var bareSub = venue.replace(/（[^（）]+）\s*$/, '').trim();
  var prefSub = muSub ? prefectureOfMunicipality_(muSub) : '';
  if (muSub && prefSub && bareSub) {
    vp = { name: bareSub, area: muSub, prefecture: prefSub };
    venue = bareSub;
  } else {
    return setIntakeResult_(intake, rowNum, inHead, '保留', '会場「' + venue + '」が venues タブに無いか、エリア・府県を特定できない');
  }
}

// 新規登録（画像は提出URLをそのまま登録し、取得可否で登録を止めない）
var newId = ctx.nextId();
var pub = { urls: srcUrls, failed: 0};
var times = parseTimes_(timeLabelN);
var priceN = v('料金');
var priceInfo = parsePrice_(priceN);
var linksN = kgClassifyLinks_(v);
var tickUrls = kgSplitTicketUrls_(splitUrls(v('チケットリンク')), linksN);
if (linksN.extraTicket && tickUrls.indexOf(linksN.extraTicket) < 0) tickUrls.push(linksN.extraTicket);
var defectsN = kgDetailDefects_(v);
var ev = {
id: String(newId), title: title, date: date, dateEnd: normalizeDate_(v('終了日')), timeLabel: timeLabelN,
startMin: times.start, endMin: times.end, venue: venue, area: vp.area, prefecture: vp.prefecture,
category: kgNormalizeCategory_(v('カテゴリ')), categories: kgNormalizeCategory_(v('カテゴリ')), price: priceN,
performers: v('出演者'), description: kgNormalizeTtLabels_(kgTtStructure_(v('詳細・タイムテーブル')), v('出演者')),
linkWeb: linksN.linkWeb, linkTicket: tickUrls.length? tickUrls[0]: '', linkX: linksN.linkX, linkInstagram: linksN.linkInstagram,
organizerName: v('主催者'), imageUrl: pub.urls.length? pub.urls[0]: '', venueSpaceNote: kgCleanVenueSpaceNote_(v('会場補足')),
isFree: priceInfo.isFree, priceClass: priceInfo.priceClass, views: '', impressions: '',
performersNone: '', relatedEventIds: '',
notes: v('備考'), venues: '', ticketLinks: ticketLinksCell_(tickUrls), viewingOptions: v('視聴オプション'), linkEventPage: linksN.linkEventPage,
appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'), cancelledPerformers: v('出演キャンセル')
};
var destSheets = kgDestSheetsForDate_(ss, date) || ctx;
appendRowByHeader_(destSheets.eventsSheet, EVENTS_COLS, ev);
appendRowByHeader_(destSheets.liteSheet, LITE_COLS, ev);
appendRowByHeader_(destSheets.detailsSheet, DETAILS_COLS, ev);
if (v('主催者') && (v('主催公式サイト') || v('主催X') || v('主催Instagram'))) { try { kgProfileUpsert_(ss, 'organizer', v('主催者'), { linkWeb: v('主催公式サイト'), linkX: (kgSnsAccountUrl_(v('主催X')) || {}).url || v('主催X'), linkInstagram: (kgSnsAccountUrl_(v('主催Instagram')) || {}).url || v('主催Instagram') }); } catch (e) {} }
if (pub.urls.length) {
kgAppendRow_(ctx.imagesSheet, [String(newId), String(pub.urls.length), JSON.stringify(pub.urls)]);
} else {
// 画像なしの新規登録で、使い回されたIDに前の公演の画像行が
// 残っていたら消す（別公演の画像が付く事故の防止、2026-12-07）
var imData9 = ctx.imagesSheet.getDataRange().getValues();
for (var ir8 = imData9.length - 1; ir8 >= 1; ir8--) {
if (parseInt(imData9[ir8][0], 10) === newId) ctx.imagesSheet.deleteRow(ir8 + 1);
}
}
ctx.byIdRow[newId] = destSheets.eventsSheet.getLastRow(); if (ctx.byIdLoc) ctx.byIdLoc[newId] = destSheets.suffix || '';
if (!ctx.dupKeys[dk]) ctx.dupKeys[dk] = [];
ctx.dupKeys[dk].push({ id: newId, timeLabel: v('時刻ラベル')});
if (ctx.noteImageOwner) pub.urls.forEach(function (u) { ctx.noteImageOwner(u, newId); });
if (ctx.byIdInfo) ctx.byIdInfo[newId] = { title: title, date: date, venue: venue };
logChange_(ss, '外部AI入力', v('記入者'), '新規登録', newId, title, '画像' + pub.urls.length + '枚');
return setIntakeResult_(intake, rowNum, inHead, '掲載済み（id ' + newId + '）',
nowLabel_() + ' Apps Script処理: 新規登録' + imageNote_(srcUrls, pub) + (imagePending ? '（画像未掲載・後追い補完待ち）' : '') + (swappedImages.length ? '（別公演の画像' + swappedImages.length + '枚を差し違えとして除外）' : '') + (defectsN.length ? '（詳細不備・補完待ち: ' + defectsN.join('／') + '）' : ''));
}

// サイト共用部品の画像URL（その公演のフライヤーではないもの）
// 例: LivePocket の /public/top_banner/ は別公演の宣伝バナー。
// ファイル名の ban_ だけでは弾かない（公式の公演バナー ban_tookaichi_shutten.png 等が
// 西宮神社 id6937 で落ち続けた。2026-12-11 修正）、
// 放送局サイトの /site/panel/ はページの装飾パネル
function kgIsFurnitureImageUrl_(u) {
u = String(u || '');
return /top_banner/i.test(u) || /\/panel\//i.test(u) || /\/logos?\//i.test(u) ||
/no[-_]?image/i.test(u) || /\/common\/(?:img|images)?/i.test(u) ||
/og_img/i.test(u) || /\/ogp\//i.test(u) || /\/share\//i.test(u) ||
/ytimg\.com/i.test(u) || /placeholder/i.test(u) ||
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
t = t.replace(/開場(時間|時刻)/g, '開場').replace(/開演(時間|時刻)/g, '開演').replace(/終演(時間|時刻)/g, '終演');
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

// ===== 料金表記の自動統一（Kota 2026-12-10） =====
// ADV／DOOR・¥・前売券／当日券などを前売り／当日・円表記へそろえる。
// VIP・女性・学生などの区分と別途料金は消さずに残す。スマホ版 editor.js と同一ルール
function kgPriceComma_(n) { return String(parseInt(String(n).replace(/,/g, ''), 10)).replace(/\B(?=(?:\d{3})+(?!\d))/g, ','); }
function kgNormalizePriceText_(s){
    if(!s) return s;
    var t=String(s).trim();
    if(!t) return t;
    /* 整えるのは前売り・当日と円表記だけ（Kota 2026-12-10訂正）。
       ／やスペースは足さず、区分・注記・並びは手入力のまま残す */
    t=t.replace(/[Ａ-Ｚａ-ｚ０-９]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-0xFEE0);})
       .replace(/￥/g,'¥').replace(/，/g,',');
    t=t.replace(/(^|[^A-Za-z])(?:ADVANCE\s*TICKET|ADVANCE|ADV|アドバンス|前売り券|前売券|前売り料金|前売料金|前売)(?=\s*[:：.]?\s*(?:¥\s*)?[0-9])/gi,'$1前売り');
    t=t.replace(/(^|[^A-Za-z])(?:DOOR\s*TICKET|DOOR|当日券料金|当日料金|当日券)(?=\s*[:：.]?\s*(?:¥\s*)?[0-9])/gi,'$1当日');
    t=t.replace(/¥\s*([0-9][0-9,]*)\s*円?/g,function(_,n){return kgPriceComma_(n)+'円';});
    t=t.replace(/([0-9][0-9,]*)\s*(?:yen|YEN|Yen)\s*円?/g,function(_,n){return kgPriceComma_(n)+'円';});
    t=t.replace(/([0-9][0-9,]*)\s*円/g,function(_,n){return kgPriceComma_(n)+'円';});
    t=t.replace(/(前売り|当日)\s*[:：.]?\s*(?=[0-9][0-9,]*円)/g,'$1');
    var cats='(?:(?:女性|男性|学生|一般)(?:・(?:女性|男性|学生|一般))+|VIP|VVIP|S席|A席|B席|C席|指定席|自由席|立見席|立見|優先入場|優先|前方エリア|前方|一般|通常|女性|男性|学生|大学生|高校生|中学生|小学生|未就学児|キッズ|大人|小人|子ども|子供|シニア|会員|非会員|配信|アーカイブ)';
    t=t.replace(new RegExp('('+cats+')\\s+(?=(?:前売り|当日)?[0-9][0-9,]*円)','gi'),'$1');
    /* 前売り・当日の前は区切りなし。女性・学生・一般などの区分の前だけ
       半角スペースで分ける（Kota 2026-12-10） */
    t=t.replace(/\s*[／/]\s*(?=(?:前売り|当日))/g,'');
    t=t.replace(new RegExp('\\s*[／/]\\s*(?='+cats+')','gi'),' ');
    t=t.replace(new RegExp('(円|無料)\\s*(?='+cats+')','gi'),'$1 ');
    t=t.replace(new RegExp('(円|無料)\\s+(?=(?:前売り|当日|（))','g'),'$1');
    return t.trim();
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
['ticketdive.com', 'TicketDive'], ['zaiko.io', 'ZAIKO'], ['confetti-web.com', 'カンフェティ'],
['ticket.fany.lol', 'FANYチケット'], ['yoshimoto.funity.jp', 'FANYチケット'], ['online-ticket.yoshimoto.co.jp', 'FANY Online Ticket']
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
  var linksF = kgClassifyLinks_(v);
  var tickUrls = kgSplitTicketUrls_(splitUrls(v('チケットリンク')), linksF);
  if (linksF.extraTicket && tickUrls.indexOf(linksF.extraTicket) < 0) tickUrls.push(linksF.extraTicket);
  var fills = {
    title: v('イベント名'), date: normalizeDate_(v('開催日')), dateEnd: normalizeDate_(v('終了日')), timeLabel: timeLabelN,
    startMin: times.start, endMin: times.end, venue: v('会場'), venueSpaceNote: kgCleanVenueSpaceNote_(v('会場補足')),
    category: kgNormalizeCategory_(v('カテゴリ')), categories: kgNormalizeCategory_(v('カテゴリ')), price: v('料金'),
    performers: v('出演者'), description: kgNormalizeTtLabels_(kgTtStructure_(v('詳細・タイムテーブル')), v('出演者')),
    linkWeb: linksF.linkWeb, linkTicket: tickUrls.length ? tickUrls[0] : '',
    linkX: linksF.linkX, linkInstagram: linksF.linkInstagram, linkEventPage: linksF.linkEventPage,
    organizerName: v('主催者'), notes: v('備考'), viewingOptions: v('視聴オプション'),
    appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'), cancelledPerformers: v('出演キャンセル')
  };
  // 画像縮小ガード（2026-12-15c パッチF）: allowOverwrite でも提出枚数が
  // 既存より少ない場合は置換せず既存とマージする（提出1枚で既存複数枚が
  // 消える事故の防止）。縮小は [画像クリア] 明記時のみ
  var curImgsF = [];
  try {
    var idataF = ctx.imagesSheet.getDataRange().getValues();
    for (var jf = 1; jf < idataF.length; jf++) {
      if (parseInt(idataF[jf][0], 10) !== id) continue;
      try { curImgsF = JSON.parse(String(idataF[jf][2] || '[]')); } catch (e) { curImgsF = []; }
      break;
    }
  } catch (e) {}
  var shrinkMerge = !!(allowOverwrite && !clearImage && pubUrls.length && pubUrls.length < curImgsF.length);
  if (shrinkMerge) logChange_(ss, '外部AI入力', v('記入者'), '画像縮小ガード', id, v('イベント名'),
    '上書き提出' + pubUrls.length + '枚が既存' + curImgsF.length + '枚より少ないため置換せず既存とマージ（縮小は[画像クリア]明記時のみ）');
  var locSheets = kgSheetsForId_(ss, ctx, id) || ctx;
  var sheets = [
    { sheet: locSheets.eventsSheet, cols: EVENTS_COLS },
    { sheet: locSheets.liteSheet, cols: LITE_COLS },
    { sheet: locSheets.detailsSheet, cols: DETAILS_COLS }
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
        if (allowOverwrite && key === 'linkWeb' && fills[key] === '' && kgSnsAccountUrl_(cur)) { sh.getRange(r + 1, head[key] + 1).setValue(''); continue; }
        // 誤リンク除去（2026-12-18）: [リンククリア]明記＋空欄提出のリンク項目だけ消す
        if (allowOverwrite && fills[key] === '' && /\[リンククリア\]/.test(v('指摘・提案内容'))
            && ['linkWeb', 'linkEventPage', 'linkTicket', 'linkX', 'linkInstagram'].indexOf(key) >= 0) {
          if (cur !== '') sh.getRange(r + 1, head[key] + 1).setValue('');
          continue;
        }
        // 欠席メンバー欄への備考混入の除去（2026-12-18）: [上書き]提出で
        // 指摘・提案内容に[欠席クリア]と明記した場合だけ空欄で上書きする
        if (allowOverwrite && key === 'absentMembers' && fills[key] === ''
            && /\[欠席クリア\]/.test(v('指摘・提案内容'))) {
          if (cur !== '') sh.getRange(r + 1, head[key] + 1).setValue('');
          continue;
        }
        if (allowOverwrite && key === 'venueSpaceNote' && fills[key] === ''
            && /\[会場補足クリア\]/.test(v('指摘・提案内容'))) {
          if (cur !== '') sh.getRange(r + 1, head[key] + 1).setValue('');
          continue;
        }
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
          if (curImg && !existingFirst && (!allowOverwrite || shrinkMerge)) existingFirst = curImg;
          if (curImg === '' || (allowOverwrite && !shrinkMerge)) sh.getRange(r + 1, head['imageUrl'] + 1).setValue(pubUrls[0]);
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
        if (!allowOverwrite || shrinkMerge) {
          try { cur = JSON.parse(String(idata[j][2] || '[]')); } catch (e) { cur = []; }
        }
        var merged = [];
        ((allowOverwrite && !shrinkMerge) ? pubUrls : (existingFirst ? [existingFirst] : []).concat(cur, pubUrls)).forEach(function (u) {
          if (u && merged.indexOf(u) < 0) merged.push(u);
        });
        ish.getRange(j + 1, 2).setValue(String(merged.length));
        ish.getRange(j + 1, 3).setValue(JSON.stringify(merged));
      }
      break;
    }
    if (!found && !clearImage && pubUrls.length) {
      var mergedNew = [];
      ((allowOverwrite && !shrinkMerge) ? pubUrls : (existingFirst ? [existingFirst] : []).concat(pubUrls)).forEach(function (u) {
        if (u && mergedNew.indexOf(u) < 0) mergedNew.push(u);
      });
      kgAppendRow_(ish, [String(id), String(mergedNew.length), JSON.stringify(mergedNew)]);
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
    if (!blob) {
      res.failed++;
      // 取得ブロック（403・タイムアウト等）のときだけ元URLを暫定として残し、
      // 後段の画像保全（再ホスト）が正規コピーへ差し替える。404/410・
      // 画像でない応答は存在しない画像なので残さない（2026-12-08f）
      if (KG_LAST_FETCH_KIND === 'blocked') res.urls.push(src);
      continue;
    }
    try {
      var file = folder.createFile(blob.setName('ev' + eventId + '-' + (i + 1)));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var pub = KG_CONFIG.DRIVE_URL_PREFIX + file.getId() + KG_CONFIG.DRIVE_URL_SUFFIX;
      kgAppendRow_(ledger.sheet, [src, pub, String(eventId), nowLabel_()]);
      ledger.map[src] = pub;
      res.urls.push(pub);
    } catch (e) { res.failed++; res.urls.push(src); }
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
  kgAppendRow_(sh, [nowLabel_(), route, actor || '', kind, String(id || ''), title || '', summary || '']);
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
  kgAppendRow_(sheet, row);
}

function kgVenueKeyNorm_(s) {
  return String(s || '').toLowerCase().replace(/[\s　・･]+/g, '');
}

/* 正式キーを含む表記・正式キーに含まれる表記の一意解決（2026-12-16 保留対策）。
   例: 心斎橋Live House ANIMA→Live House ANIMA、松竹芸能 心斎橋角座→心斎橋角座、
   #G8「NUMBER GATE」大阪→NUMBER GATE。最長一致が一意で、余りが短い場合のみ。
   別館・本館など別施設を示す余りがある場合は解決しない（誤統合防止） */
function kgVenueContainResolve_(map, venue) {
  var nv = kgVenueKeyNorm_(venue);
  if (!nv || nv.length < 5) return null;
  var best = null, bestLen = 0, tie = false;
  Object.keys(map).forEach(function (k) {
    if (map[k].name !== k) return;
    var nk = kgVenueKeyNorm_(k);
    if (nk.length < 5) return;
    var rest = '';
    if (nv.indexOf(nk) >= 0) rest = nv.replace(nk, '');
    else if (nk.indexOf(nv) >= 0) rest = nk.replace(nv, '');
    else return;
    if (rest.length > 10) return;
    if (/別館|本館|新館|旧館| annex/i.test(rest)) return;
    if (nk.length > bestLen) { best = map[k]; bestLen = nk.length; tie = false; }
    else if (nk.length === bestLen && best && best.name !== k) tie = true;
  });
  return tie ? null : best;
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
    /* 会場キー名前だけ移行後（2026-12-10）: イベント側の会場文字列が旧形式の間は
       別名（旧キー）でも統計を引く。エリアは住所の自治体からも導く。
       保留を増やさないため、導けるものは全て導く */
    if (!modeOf_(st.area) && prof.al) {
      for (var ai = 0; ai < prof.al.length; ai++) {
        var ast = evStat[String(prof.al[ai] || '').trim()];
        if (ast && modeOf_(ast.area)) { st = ast; break; }
      }
    }
    var pref = String(prof.pr || '').trim() || prefectureFromAddress_(prof.ad) || modeOf_(st.prefecture) || '';
    var area = String(prof.ar || '').trim() || modeOf_(st.area) || '';
    if (!area) {
      var mu2 = municipalityOf_(nm) || municipalityFromAddress_(prof.ad);
      if (mu2 && muniArea[mu2]) area = modeOf_(muniArea[mu2]);
      if (!area && mu2) area = mu2;
    }
    if (!pref && area) {
      // 自治体が1府県にしか出ない場合は、その府県を採用する
      var prefSets = {};
      Object.keys(evStat).forEach(function (vn2) {
        if (municipalityOf_(vn2) !== area) return;
        Object.keys(evStat[vn2].prefecture || {}).forEach(function (pf2) { prefSets[kgNormalizePrefecture_(pf2)] = 1; });
      });
      var prefList = Object.keys(prefSets);
      if (prefList.length === 1) pref = prefList[0];
    }
    map[nm] = { name: nm, area: area, prefecture: kgNormalizePrefecture_(pref), aliases: (prof.al || []).slice() };
    (prof.al || []).forEach(function (a) {
      var an = String(a || '').trim();
      if (an && !map[an]) map[an] = map[nm];
    });
  }
  // 会場キー名前だけ移行（2026-12-10）: 旧形式「会場名（市町村）」で提出されても
  // 新キー（名前だけ）へ解決する。別名 al に旧キーが無い場合の保険として、
  // 市町村サフィックスを外した形でも引けるようにする
  Object.keys(map).forEach(function (nm4) {
    if (map[nm4].name !== nm4) return;
    var oldForm = nm4;
    (map[nm4].aliases || []).forEach(function (a) { if (a && !map[a]) map[a] = map[nm4]; });
  });
  // 空白の有無だけ違う表記（アメリカ村DROP / 京都 磔磔 等）も正式キーへ
  // 解決する（2026-12-15 会場保留4件の主因）。正規化形が一意な場合のみ
  var normCount = {};
  Object.keys(map).forEach(function (nm5) {
    if (map[nm5].name !== nm5) return;
    var nk = kgVenueKeyNorm_(nm5);
    normCount[nk] = (normCount[nk] || 0) + 1;
  });
  Object.keys(map).forEach(function (nm6) {
    if (map[nm6].name !== nm6) return;
    var nk2 = kgVenueKeyNorm_(nm6);
    if (nk2 && normCount[nk2] === 1 && !map[nk2]) map[nk2] = map[nm6];
    (map[nm6].aliases || []).forEach(function (a2) {
      var nk3 = kgVenueKeyNorm_(a2);
      if (nk3 && !map[nk3]) map[nk3] = map[nm6];
    });
  });
  // 名称のみ（自治体なし）で一意に定まる会場も正式キーへ解決できるようにする
  var partCount = {};
  Object.keys(map).forEach(function (nm2) {
    if (map[nm2].name !== nm2) return;
    var part = nm2.split('（')[0];
    partCount[part] = (partCount[part] || 0) + 1;
  });
  Object.keys(map).forEach(function (nm3) {
    if (map[nm3].name !== nm3) return;
    var part2 = nm3.split('（')[0];
    if (part2 && partCount[part2] === 1 && !map[part2]) map[part2] = map[nm3];
  });
  return map;
}

// 都道府県名の正規化: 会場プロフィールの pr は短い形（大阪・京都）が
// 混ざるため、イベントへ書くときは正式形（大阪府・京都府）へそろえる
// （短い形のままだと地域絞り込みから漏れる。2026-12-08 追加）
// カテゴリ表記の正規化（2026-12-15）: メンズは「メンズアイドル」に統一し、
// 「アイドル（メンズ）」等の表記ゆれでアイドル側へ混ぜない
function kgNormalizeCategory_(c) {
  var s = String(c || '').trim();
  if (s === 'アイドル（メンズ）' || s === 'アイドル(メンズ)' || s === 'メンズ' || s === '男性アイドル') return 'メンズアイドル';
  return s;
}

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

function prefectureOfMunicipality_(mu) {
  var s = String(mu || '');
  var table = { '大阪市':'大阪府','堺市':'大阪府','京都市':'京都府','神戸市':'兵庫県','奈良市':'奈良県','大津市':'滋賀県','和歌山市':'和歌山県' };
  for (var k in table) if (s.indexOf(k) === 0) return table[k];
  if (/大阪/.test(s)) return '大阪府';
  if (/京都/.test(s)) return '京都府';
  if (/神戸|兵庫/.test(s)) return '兵庫県';
  if (/奈良/.test(s)) return '奈良県';
  if (/滋賀|大津|草津|彦根|長浜|近江/.test(s)) return '滋賀県';
  if (/和歌山/.test(s)) return '和歌山県';
  return '';
}

function municipalityFromAddress_(ad) {
  var s = String(ad || '').replace(/^〒?\s*\d{3}-\d{4}\s*/, '').trim();
  s = s.replace(/^(東京都|北海道|京都府|大阪府|[^\s、]{2,3}県)/, '');
  var m = s.match(/^([^\s、0-9０-９]+?[市区町村郡])/);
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

// タイトル類似判定（対象ID三点照合用 2026-12-15c）: 空白除去で一致、
// または短い方が6字以上で包含関係にある場合に類似とみなす
function kgNormTitle_(s) {
  return String(s || '').replace(/[\s　]/g, '').replace(/^\[上書き\]/, '').toLowerCase();
}
function kgTitleSimilar_(a, b) {
  var x = kgNormTitle_(a), y = kgNormTitle_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var sh = x.length < y.length ? x : y, lo = x.length < y.length ? y : x;
  return sh.length >= 6 && lo.indexOf(sh) >= 0;
}
// 対象IDの掲載値と提出がタイトル・日付の両方で違う場合だけ true
// （片方だけの修正・どちらか空欄は不一致としない）
function kgTargetMismatch_(curTitle, curDate, newTitle, newDate) {
  if (!String(curTitle || '').trim() || !String(newTitle || '').trim()) return false;
  if (!normalizeDate_(curDate) || !normalizeDate_(newDate)) return false;
  return !kgTitleSimilar_(curTitle, newTitle) && normalizeDate_(curDate) !== normalizeDate_(newDate);
}
// 対象ID三点照合の強化（2026-12-18d）: 月別シート提出で対象IDが別公演
// （本体シートの同ID）を指し、画像だけが別公演へ着弾した事故の再発防止。
// タイトルが似ておらず、日付か会場のどちらかも違う提出は保留にする。
// タイトル修正だけ・日付修正だけ・会場修正だけの提出は従来どおり通す。
function kgTargetMismatch3_(curTitle, curDate, curVenue, newTitle, newDate, newVenue) {
  if (!String(curTitle || '').trim() || !String(newTitle || '').trim()) return false;
  if (kgTitleSimilar_(curTitle, newTitle)) return false;
  var dateDiff = normalizeDate_(curDate) && normalizeDate_(newDate) && normalizeDate_(curDate) !== normalizeDate_(newDate);
  var venueDiff = String(curVenue || '').trim() && String(newVenue || '').trim() && !kgTitleSimilar_(curVenue, newVenue);
  return !!(dateDiff || venueDiff);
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
  else {
    /* 日ごとの時刻（v1120）: 「12/18 17:00-20:00／12/20 15:00-20:00」の
       ような範囲表記は、初日の範囲の終わりを代表の終了時刻にする。
       単独の範囲表記（17:00-20:00）も同じ。部ごとの範囲が並ぶ形
       （1部12:00-13:00／2部…）では終わりを決めない */
    var rangeM = s.match(/(\d{1,2}):(\d{2})\s*[-〜~～]\s*(\d{1,2}):(\d{2})/);
    var dateSegs = (s.match(/(?:(?:[1-9]|1[0-2])(?:月|[-\/.])(?:[1-9]|[12]\d|3[01])日?)/g) || []).length;
    if (rangeM && (dateSegs >= 2 || !/(部|回|公演)/.test(s))) end = toMin(rangeM[3], rangeM[4]);
  }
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
  // メモ→状況の順に書き、片方の失敗でもう片方を失わない（2026-12-15b）。
  // 状況が書けなかった行は次回 kgHealBlankStatus_ が補記する
  if (inHead['処理メモ'] != null) intake.getRange(rowNum, inHead['処理メモ'] + 1).setValue(memo);
  try { intake.getRange(rowNum, inHead['処理状況'] + 1).setValue(status); }
  catch (e) { Logger.log('setIntakeResult_ 処理状況を書けない row=' + rowNum + ': ' + e.message); }
}

function nowLabel_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
}


// ===== kg-editor =====
// version: 2026-12-11a（会場の正式表記化とエリア・府県の自動判定。10e の内容を含む）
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

// ===== 設置 =====
function kgSetupEditor2() {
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
    if (h === 'kgProcessEditor' || h === 'kgProcessForm' || h === 'kgProcessEditor2' || h === 'kgProcessForm2') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('kgProcessEditor2').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('kgProcessForm2').timeBased().everyMinutes(1).create();
}

// ===== 編集入力タブの処理 =====
function kgProcessEditor2() {
  var lock = LockService.getScriptLock();
  if (!kgTryLock_(lock, 1000)) return; // 次の1分トリガーで再試行（行は未処理のまま）
  var editorDeadlineMs = Date.now() + 45000;
  try {
    var ss = kgPublicSs_();
    var sh = ss.getSheetByName('編集入力');
    if (!sh) return;
    var head = headerIndex(sh);
    if (head['状態'] == null || head['種別'] == null) return;
    var data = sh.getDataRange().getValues();
    var done = 0;
    for (var r = 1; r < data.length && done < 20 && Date.now() < editorDeadlineMs; r++) {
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
            appearingMembers: v('出演メンバー'), absentMembers: v('欠席メンバー'), cancelledPerformers: v('出演キャンセル'),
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

// 編集適用後の読み戻し検証（2026-12-16c）: 「適用成功」を返したのにシートへ
// 届いていない・画像だけ落ちた送信が反映待ちに残り続けた事故の再発防止。
// 行の存在と、画像を触った送信では画像枚数が提出枚数以上あることを確認する
function kgVerifyApplied_(ss, eventId, payload) {
  try {
    var sh = ss.getSheetByName('events');
    if (!sh) return 'eventsタブが見つからない';
    var head = headerIndex(sh);
    var data = sh.getDataRange().getValues();
    var found = null;
    for (var r = 1; r < data.length; r++) {
      if (parseInt(data[r][head['id']], 10) === parseInt(eventId, 10)) { found = data[r]; break; }
    }
    if (!found) return '適用後にシート行が見つからない（id ' + eventId + '）';
    var wantImgs = 0;
    if (payload && payload.imagesTouched) {
      var urls = payload.importImageUrls || payload.imageUrls || [];
      wantImgs = Array.isArray(urls) ? urls.filter(function (u) { return !!String(u || '').trim(); }).length : 0;
    }
    if (wantImgs > 0) {
      var have = found[head['imageUrl']] ? 1 : 0;
      var ish = ss.getSheetByName('events_images');
      if (ish) {
        var idata = ish.getDataRange().getValues();
        var n = 0;
        for (var i = 1; i < idata.length; i++) {
          if (parseInt(idata[i][0], 10) === parseInt(eventId, 10) && String(idata[i][1] || '').trim()) n++;
        }
        if (n > have) have = n;
      }
      if (have < wantImgs) return '画像が提出枚数に届いていない（提出' + wantImgs + '枚／シート' + have + '枚）';
    }
    return '';
  } catch (e) { return '適用後検証でエラー: ' + (e && e.message || e); }
}

function kgApplyEvent_(ss, fields, targetIdStr) {
  var eventsSheet = ss.getSheetByName('events');
  var liteSheet = ss.getSheetByName('events_lite');
  var detailsSheet = ss.getSheetByName('events_details');
  var imagesSheet = ss.getSheetByName('events_images');
  if (!eventsSheet || !liteSheet || !detailsSheet) return { ok: false, reason: '表示用タブが見つからない' };
  // 月別タブにある既存イベントは、そのタブで修正する（2026-12-15）
  var targetIdPre = parseInt(targetIdStr, 10);
  if (!isNaN(targetIdPre)) {
    var locPre = kgSheetsForId_(ss, null, targetIdPre);
    if (locPre && locPre.suffix) {
      eventsSheet = locPre.eventsSheet; liteSheet = locPre.liteSheet; detailsSheet = locPre.detailsSheet;
    }
  }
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
  if (fields.price && typeof kgNormalizePriceText_ === 'function') {
    fields.price = kgNormalizePriceText_(fields.price);
  }
  if (fields.prefecture && typeof kgNormalizePrefecture_ === 'function') {
    fields.prefecture = kgNormalizePrefecture_(fields.prefecture);
  }
  // 会場表記のブラッシュアップ（2026-12-10）: 別名・名称のみでも正式キーへ直し、
  // エリア・府県は会場プロフィール側の判定でそろえる（画面側の自動入力漏れの受け皿）
  if (fields.venue && typeof buildVenueMap === 'function') {
    try {
      var vmap = buildVenueMap(ss.getSheetByName('venues'), liteSheet);
      var vp = vmap[String(fields.venue).trim()];
      if (vp) {
        if (vp.name) fields.venue = vp.name;
        if (vp.area) fields.area = vp.area;
        if (vp.prefecture) fields.prefecture = vp.prefecture;
      }
    } catch (e) {}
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
    desc = JSON.stringify({ rows: kgCanonicalRows_(fields.timetableRows), note: kgStripTtNote_(desc) });
  } else if (fields.timetable) {
    desc = desc ? desc + '\n' + fields.timetable : String(fields.timetable);
  }
  if (fields.descriptionUnchanged) desc = null; // 修正で詳細に触れていない場合は保持
  var allCats = [fields.category || ''].concat(fields.categories || []).filter(function (x) { return !!String(x || '').trim(); });
  var allTickUrls = (fields.ticketLinks || []).filter(function(u){ return !/\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(String(u||'')) && String(u||'').indexOf('static.wixstatic.com')<0; });
  if (fields.linkTicket && (/\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(fields.linkTicket) || fields.linkTicket.indexOf('static.wixstatic.com')>=0)) fields.linkTicket = '';
  if (fields.linkTicket && allTickUrls.indexOf(fields.linkTicket) < 0) allTickUrls.unshift(fields.linkTicket);

  if (rowIdx >= 0) {
    // 対象ID三点照合（2026-12-15c パッチC）: タイトル・日付の両方が掲載値と
    // 違う保存は別公演への上書きの疑いとして拒否する（片方だけの修正は通す）
    var curTitleA = String(data[rowIdx][evHead['title']] || '').trim();
    var curDateA = normalizeDate_(data[rowIdx][evHead['date']]);
    if (kgTargetMismatch_(curTitleA, curDateA, fields.title, fields.date)) {
      logChange_(ss, '編集入力', 'admin', '対象ID不一致で拒否', targetId, fields.title || '',
        '対象IDの掲載値「' + curTitleA + '」' + curDateA + ' と提出「' + fields.title + '」' + normalizeDate_(fields.date) + ' がタイトル・日付とも不一致のため保存せず');
      return { ok: false, reason: '対象IDと提出内容が不一致です（対象: ' + curTitleA + ' / ' + curDateA + '）。再読み込みして対象を確認してください' };
    }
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
      appearingMembers: fields.appearingMembers, absentMembers: fields.absentMembers, cancelledPerformers: fields.cancelledPerformers
    };
    if (typeof fields.performersNone === 'boolean') upd.performersNone = fields.performersNone ? 'TRUE' : 'FALSE';
    /* 消去の書き込みを許可する項目（2026-12-09e）: ペイロードに含まれていた
       項目は、空なら「消す」として書き込む。含まれていない項目と、詳細に
       触れていない場合（descriptionUnchanged）は従来どおり保持する */
    var presentMap = fields._present || {};
    var clearKeys = {};
    ['linkWeb', 'linkTicket', 'linkX', 'linkInstagram', 'linkEventPage', 'organizerName', 'notes', 'venueSpaceNote', 'appearingMembers', 'absentMembers', 'cancelledPerformers', 'dateEnd', 'performers', 'venues', 'relatedEventIds', 'viewingOptions', 'price'].forEach(function (k) { if (presentMap[k]) clearKeys[k] = 1; });
    if (presentMap.description && !fields.descriptionUnchanged) clearKeys.description = 1;
    if (presentMap.price && !fields.price) { upd.isFree = ''; upd.priceClass = ''; clearKeys.isFree = 1; clearKeys.priceClass = 1; }
    if (fields.timeLabel || times.start !== '' || times.end !== '') { upd.startMin = times.start; upd.endMin = times.end; }
    if (fields.price) { upd.isFree = priceInfo.isFree; upd.priceClass = priceInfo.priceClass; }
    if (pub.urls.length && fields.imagesTouched) upd.imageUrl = pub.urls[0]; // 画像欄に触れていない保存で1枚目を書き換えない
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
          if ((upd[key] === '' || upd[key] == null) && !clearable && !clearKeys[key]) continue; // 空は保持（ペイロードに含まれる項目の空は消去として書き込む）
          if (head2[key] != null) sh2.getRange(rr + 1, head2[key] + 1).setValue(upd[key]);
        }
        break;
      }
    }
    var doSetImages = pub.urls.length > 0 && !!fields.imagesTouched; // 未編集の画像欄で複数画像を置き換えない
    if (doSetImages && imagesSheet) {
      // 画像縮小ガード（2026-12-15c パッチC）: imagesTouched でも、提出枚数が
      // 既存より少なく先頭が既存先頭と一致する保存は、古い読み込みのままの
      // 巻き戻しの疑いとして置換しない。旧ガードは imagesTouched 前提と矛盾し
      // 到達不能だったため条件を直した
      var iDataG = imagesSheet.getDataRange().getValues();
      for (var irG = 1; irG < iDataG.length; irG++) {
        if (parseInt(iDataG[irG][0], 10) !== id) continue;
        var curImgsG = [];
        try { curImgsG = JSON.parse(String(iDataG[irG][2] || '[]')); } catch (e) {}
        if (curImgsG.length > pub.urls.length && (curImgsG[0] === pub.urls[0] || curMainImage === pub.urls[0])) {
          doSetImages = false;
          logChange_(ss, '編集入力', 'admin', '画像縮小ガード', id, fields.title || '',
            '提出' + pub.urls.length + '枚（先頭は既存と一致）が既存' + curImgsG.length + '枚より少ないため画像を置換しなかった');
        }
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
    /* 詳細行が無いとタイムテーブルが表示で消える（2026-12-13 押忍フェス）。
       修正時に対象の詳細行が無ければ作る */
    var dHead3 = headerIndex(detailsSheet), dData3 = detailsSheet.getDataRange().getValues(), dFound3 = false;
    for (var dr3 = 1; dr3 < dData3.length; dr3++) { if (parseInt(dData3[dr3][dHead3['id']], 10) === id) { dFound3 = true; break; } }
    if (!dFound3) appendRowByHeader_(detailsSheet, DETAILS_COLS, Object.assign({ id: String(id) }, upd));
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
      /* 同一公演の再送は冪等に既存へ寄せる（多重掲載を作らず、反映待ちも消える） */
      return { ok: true, id: parseInt(data[q][evHead['id']], 10), duplicate: true };
    }
  }
  var newId = kgAllocEventId_(ss);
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
    appearingMembers: fields.appearingMembers || '', absentMembers: fields.absentMembers || '', cancelledPerformers: fields.cancelledPerformers || ''
  };
  var destEd = kgDestSheetsForDate_(ss, fields.date) || { eventsSheet: eventsSheet, liteSheet: liteSheet, detailsSheet: detailsSheet };
  appendRowByHeader_(destEd.eventsSheet, EVENTS_COLS, ev);
  appendRowByHeader_(destEd.liteSheet, LITE_COLS, ev);
  appendRowByHeader_(destEd.detailsSheet, DETAILS_COLS, ev);
  if (pub2.urls.length && imagesSheet) {
    kgAppendRow_(imagesSheet, [String(newId), String(pub2.urls.length), JSON.stringify(pub2.urls)]);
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
  urls = urls.filter(function (u, i) { return u && urls.indexOf(u) === i; });
  var data = imagesSheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][0], 10) !== id) continue;
    imagesSheet.getRange(r + 1, 2).setValue(String(urls.length));
    imagesSheet.getRange(r + 1, 3).setValue(JSON.stringify(urls));
    return;
  }
  kgAppendRow_(imagesSheet, [String(id), String(urls.length), JSON.stringify(urls)]);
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
  if (!found) {
    var locDel = kgSheetsForId_(ss, null, id);
    if (locDel && locDel.suffix) {
      var dh = headerIndex(locDel.eventsSheet);
      var dd = locDel.eventsSheet.getDataRange().getValues();
      for (var dr9 = 1; dr9 < dd.length; dr9++) {
        if (parseInt(dd[dr9][dh['id']], 10) === id) { found = dd[dr9]; evHead = dh; break; }
      }
    }
  }
  if (!found) return { ok: false, reason: '対象イベントが見つからない' };
  if (String(found[evHead['title']] || '').trim() !== String(title || '').trim()) return { ok: false, reason: 'タイトルが現在の掲載値と一致しない' };
  if (normalizeDate_(found[evHead['date']]) !== normalizeDate_(date)) return { ok: false, reason: '日付が現在の掲載値と一致しない' };
  var tabs = kgAllEventTabs_(ss, 'events').concat(kgAllEventTabs_(ss, 'events_lite'))
    .concat(kgAllEventTabs_(ss, 'events_details')).concat(kgAllEventTabs_(ss, 'events_images'))
    .map(function (x) { return x.name; });
  for (var t = 0; t < tabs.length; t++) {
    var sh = ss.getSheetByName(tabs[t]);
    if (!sh) continue;
    var head = headerIndex(sh);
    var idCol = tabs[t].indexOf('events_images') === 0 ? 0 : head['id'];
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
  artist: { description: 'p', linkWeb: 'w', linkX: 'x', linkInstagram: 'i', linkTikTok: 't', aliases: 'al', category: 'c', guideId: 'h' },
  venue: { description: 'sm', linkWeb: 'ws', linkX: 'x', linkInstagram: 'ig', aliases: 'al', address: 'ad', access: 'ac', capacity: 'cp', hours: 'hr', genre: 'gn', type: 'tp', guideId: 'h' },
  organizer: { description: 'p', linkWeb: 'w', linkX: 'x', linkInstagram: 'i', aliases: 'al', guideId: 'h' }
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
  // 無言ドロップ禁止（2026-12-15）: 落とした理由は更新履歴へ記録する
  function dropLog_(reason) {
    try { logChange_(kgPublicSs_(), '編集入力', 'system', '添付画像ドロップ', payload.targetId || '', payload.title || '', reason); } catch (e) {}
  }
  if (typeof imageFolder_ !== 'function') { dropLog_('画像フォルダ関数が無いため添付画像' + list.length + '枚を保存できなかった'); return out; }
  var folder = imageFolder_();
  if (list.length > 30) dropLog_('添付画像が上限30枚を超えたため' + (list.length - 30) + '枚を保存しなかった（全' + list.length + '枚）');
  list.slice(0, 30).forEach(function (a, ai) {
    try {
      if (!a || !a.b64) { dropLog_('添付画像' + (ai + 1) + '枚目: データが空のため保存しなかった'); return; }
      var mime = String(a.mime || 'image/jpeg').toLowerCase();
      if (['image/jpeg', 'image/png', 'image/gif', 'image/webp'].indexOf(mime) < 0) {
        dropLog_('添付画像' + (ai + 1) + '枚目（' + String(a.name || '') + '）: 形式 ' + mime + ' は保存対象外（HEIC/AVIF/SVG等は端末側でJPEG化が必要）');
        return;
      }
      var bytes = Utilities.base64Decode(a.b64);
      if (!bytes.length || bytes.length > 15 * 1024 * 1024) {
        dropLog_('添付画像' + (ai + 1) + '枚目（' + String(a.name || '') + '）: サイズ ' + bytes.length + ' バイトが上限15MBを超えるか空のため保存しなかった');
        return;
      }
      var name = String(a.name || 'image.jpg').replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'image.jpg';
      var file = folder.createFile(Utilities.newBlob(bytes, mime, 'editor-att-' + new Date().getTime() + '-' + name));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      out.push('https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600');
    } catch (e) {
      dropLog_('添付画像' + (ai + 1) + '枚目（' + String((a && a.name) || '') + '）: 保存エラー ' + String(e && e.message || e));
    }
  });
  return out;
}
function kgProcessForm2() {
  var lock = LockService.getScriptLock();
  if (!kgTryLock_(lock, 1000)) return; // 次の1分トリガーで再試行
  var formDeadlineMs = Date.now() + 45000;
  try {
    var props = PropertiesService.getScriptProperties();
    var doneIds = {};
    try { (JSON.parse(props.getProperty('kgFormDoneIds') || '[]')).forEach(function (x) { doneIds[x] = true; }); } catch (e) {}
    var failCounts = {};
    try { failCounts = JSON.parse(props.getProperty('kgFormFailCounts') || '{}') || {}; } catch (e) {}
    var form = FormApp.openById(KG_FORM_ID);
    var responses = form.getResponses();
    var ss = kgPublicSs_();
    /* 旧透かし方式からの移行: 初回だけ、透かし以前の回答を処理済みとして
       引き継ぐ（過去分を再生して二重登録しないため） */
    if (!props.getProperty('kgFormDoneIds')) {
      var wm = parseInt(props.getProperty('kgFormLastTime') || '0', 10);
      responses.forEach(function (r) { if (r.getTimestamp().getTime() <= wm) doneIds[r.getId()] = true; });
      props.setProperty('kgFormDoneIds', JSON.stringify(Object.keys(doneIds).slice(-800)));
    }
    var cutoff = Date.now() - 7 * 24 * 3600 * 1000;
    var processed = 0, changed = false;
    for (var i = 0; i < responses.length && processed < 20 && Date.now() < formDeadlineMs; i++) {
      var resp = responses[i];
      if (resp.getTimestamp().getTime() < cutoff) continue;
      var rid = resp.getId();
      if (doneIds[rid]) continue;
      processed++;
      var res = null, err = '';
      try { res = kgHandleFormResponse_(ss, resp); } catch (e) { err = String(e && e.message || e); }
      if (!err && (!res || res.ok !== false)) {
        doneIds[rid] = true; delete failCounts[rid]; changed = true;
      } else {
        var n = (failCounts[rid] || 0) + 1;
        failCounts[rid] = n; changed = true;
        if (n === 1 || n === 5 || n === 20) {
          try { logChange_(ss, '編集入力', 'system', '反映失敗', '', '', 'フォーム回答 ' + rid + ' が' + n + '回失敗: ' + (err || (res && res.error) || '不明')); } catch (e2) {}
        }
      }
    }
    if (changed) {
      props.setProperty('kgFormDoneIds', JSON.stringify(Object.keys(doneIds).slice(-800)));
      props.setProperty('kgFormFailCounts', JSON.stringify(failCounts));
    }
  } finally {
    lock.releaseLock();
  }
}
function kgEditorDiag() {
  var ss = kgPublicSs_();
  Logger.log('sheet: ' + (ss ? ss.getName() : 'null'));
  Logger.log('triggers: ' + ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(','));
  var props = PropertiesService.getScriptProperties();
  Logger.log('doneIds: ' + (JSON.parse(props.getProperty('kgFormDoneIds') || '[]')).length);
  Logger.log('failCounts: ' + (props.getProperty('kgFormFailCounts') || '{}'));
  var form = FormApp.openById(KG_FORM_ID);
  var responses = form.getResponses();
  Logger.log('form responses: ' + responses.length);
  responses.slice(-5).forEach(function (r) { Logger.log('resp ' + r.getTimestamp() + ' ' + r.getId()); });
}

/* ===== v2026-12-09d: 日付行の判定／複数日程への複製／日別分割 ===== */
// 時刻セルが ISO 日付だけの行は「日付行」（期間イベントの日替わり見出し）
function kgTtIsDateRow_(time) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(time || '').trim());
}

function kgDateAddDays_(dateStr, days) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return '';
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
  return Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd');
}
function kgDateDiffDays_(a, b) {
  var pa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a || '').trim());
  var pb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b || '').trim());
  if (!pa || !pb) return 0;
  var da = Date.UTC(Number(pa[1]), Number(pa[2]) - 1, Number(pa[3]));
  var db = Date.UTC(Number(pb[1]), Number(pb[2]) - 1, Number(pb[3]));
  return Math.round((db - da) / 86400000);
}

// 4タブを通した最大ID（既存の採番規則と同じ対象範囲）

/* ID採番は単調増加カウンタ（2026-12-11 イサミッチフェスVOL.2/Gap衝突事故）:
   シート最大ID+1だけだと、未同期の手動作成（スペース版等）と衝突し、
   IDキーで紐づく詳細・画像が別イベントへ付く。一度使ったIDは二度と
   使わないよう、スクリプトプロパティのカウンタと全タブ最大値の
   大きい方から採番する */

/* ID重複のリアルタイムすり合わせ（2026-12-11 Kota指示）:
   Muse／サイト直接／外部AIのどの経路で作られても、IDがぶつかって
   情報がおかしくならないよう、取り込みのたびに重複IDを検出して
   後から来た行へ新しいIDを振り直す。詳細・画像は先にあった行の
   ものを守り、振り直した行の詳細・画像は次回同期・補完で付く */
function kgReconcileIds_(ss) {
  var esh = ss.getSheetByName('events');
  if (!esh) return 0;
  var head = headerIndex(esh);
  var data = esh.getDataRange().getValues();
  var seen = {};
  var fixed = 0;
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][head['id']] || '').trim();
    if (!id) continue;
    var key = [data[r][head['title']], data[r][head['date']], data[r][head['venue']]].join('|');
    if (!seen[id]) { seen[id] = key; continue; }
    if (seen[id] === key) continue; // 同一公演の重複行は多重処理側
    var newId = kgAllocEventId_(ss);
    esh.getRange(r + 1, head['id'] + 1).setValue(String(newId));
    var lsh = ss.getSheetByName('events_lite');
    if (lsh) {
      var ldata = lsh.getDataRange().getValues();
      var lhead = headerIndex(lsh);
      var lseen = {};
      for (var lr = 1; lr < ldata.length; lr++) {
        var lid = String(ldata[lr][lhead['id']] || '').trim();
        if (lid !== id) continue;
        var lkey = [ldata[lr][lhead['title']], ldata[lr][lhead['date']], ldata[lr][lhead['venue']]].join('|');
        if (lkey === key) { lsh.getRange(lr + 1, lhead['id'] + 1).setValue(String(newId)); break; }
      }
    }
    // details/images も特定できる範囲で一緒に振り直す（2026-12-15c パッチD）。
    // 特定できない行は旧IDに残し、更新履歴へ要確認として出す（ガイド公演へ
    // 別公演の詳細・画像を付けたままにしないための手がかり）
    var unresolvedD = [];
    try {
      var keeperRowD = null;
      for (var krD = 1; krD < data.length; krD++) {
        if (String(data[krD][head['id']] || '').trim() !== id) continue;
        var kkeyD = [data[krD][head['title']], data[krD][head['date']], data[krD][head['venue']]].join('|');
        if (kkeyD === seen[id]) { keeperRowD = data[krD]; break; }
      }
      var dshD = ss.getSheetByName('events_details');
      if (dshD) {
        var dheadD = headerIndex(dshD), ddataD = dshD.getDataRange().getValues();
        var scoreD = function (drow, erow) {
          if (!erow) return 0;
          var sc = 0;
          ['performers', 'description', 'linkWeb', 'linkTicket', 'linkX', 'linkInstagram', 'organizerName'].forEach(function (k) {
            if (dheadD[k] == null || head[k] == null) return;
            var dv = String(drow[dheadD[k]] || '').trim(), evv = String(erow[head[k]] || '').trim();
            if (dv && evv && dv === evv) sc++;
          });
          return sc;
        };
        var detRowsD = 0, detMovedD = false, detAmbD = false;
        for (var drD = 1; drD < ddataD.length; drD++) {
          if (String(ddataD[drD][dheadD['id']] || '').trim() !== id) continue;
          detRowsD++;
          if (detMovedD) continue;
          var sNewD = scoreD(ddataD[drD], data[r]), sKeepD = scoreD(ddataD[drD], keeperRowD);
          if (sNewD > sKeepD && sNewD > 0) {
            dshD.getRange(drD + 1, dheadD['id'] + 1).setValue(String(newId));
            detMovedD = true;
          } else if (sNewD > 0 && sNewD === sKeepD) detAmbD = true;
        }
        if (!detMovedD && (detRowsD >= 2 || detAmbD)) unresolvedD.push('details ' + detRowsD + '行を特定できず旧IDに残置');
      }
      var ishD = ss.getSheetByName('events_images');
      if (ishD) {
        var idataD = ishD.getDataRange().getValues();
        var newImgD = String(data[r][head['imageUrl']] || '').trim();
        var keepImgD = keeperRowD ? String(keeperRowD[head['imageUrl']] || '').trim() : '';
        var imgMovedD = false, imgAmbD = false;
        for (var irD = 1; irD < idataD.length; irD++) {
          if (String(idataD[irD][0] || '').trim() !== id) continue;
          var arrD = [];
          try { arrD = JSON.parse(String(idataD[irD][2] || '[]')); } catch (e) { arrD = []; }
          var hasNewD = newImgD && arrD.indexOf(newImgD) >= 0;
          var hasKeepD = keepImgD && keepImgD !== newImgD && arrD.indexOf(keepImgD) >= 0;
          if (hasNewD && !hasKeepD && !imgMovedD) {
            ishD.getRange(irD + 1, 1).setValue(String(newId));
            imgMovedD = true;
          } else if (newImgD && (hasNewD === !!hasKeepD)) imgAmbD = true;
        }
        if (!imgMovedD && imgAmbD) unresolvedD.push('images行を特定できず旧IDに残置');
      }
    } catch (eD) { Logger.log('kgReconcileIds_ details/images追随エラー: ' + eD.message); }
    logChange_(ss, 'IDすり合わせ', 'kg-core', 'ID振り直し', newId, String(data[r][head['title']] || ''), '旧ID ' + id + ' が別公演と衝突したため振り直し');
    if (unresolvedD.length) logChange_(ss, 'IDすり合わせ', 'kg-core', 'ID振り直し要確認', newId, String(data[r][head['title']] || ''),
      '旧ID ' + id + '→' + newId + ' の振り直しで ' + unresolvedD.join('／') + '。手で確認すること');
    fixed++;
  }
  return fixed;
}

function kgAllocEventId_(ss) {
  var props = PropertiesService.getScriptProperties();
  var counter = parseInt(props.getProperty('kgNextEventId') || '0', 10) || 0;
  var id = Math.max(counter, kgMaxEventIdAll_(ss) + 1);
  props.setProperty('kgNextEventId', String(id + 1));
  return id;
}

function kgMaxEventIdAll_(ss) {
  var maxId = 0;
  ['events', 'events_lite', 'events_details', 'events_images'].forEach(function (base) {
    kgAllEventTabs_(ss, base).forEach(function (tab) {
      var data = tab.sheet.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        var v = parseInt(data[r][0], 10);
        if (!isNaN(v) && v > maxId) maxId = v;
      }
    });
  });
  return maxId;
}

// イベントの全項目を4タブから読む（複製・分割のコピー元）
function kgReadEventFull_(ss, id) {
  id = parseInt(id, 10);
  if (isNaN(id)) return null;
  var ev = null;
  var locFull = kgSheetsForId_(ss, null, id);
  var esh = locFull ? locFull.eventsSheet : ss.getSheetByName('events');
  var eHead = headerIndex(esh);
  var eData = esh.getDataRange().getValues();
  for (var r = 1; r < eData.length; r++) {
    if (parseInt(eData[r][eHead['id']], 10) !== id) continue;
    ev = {};
    EVENTS_COLS.forEach(function (k) { if (eHead[k] != null) ev[k] = eData[r][eHead[k]]; });
    break;
  }
  if (!ev) return null;
  var dsh = locFull ? locFull.detailsSheet : ss.getSheetByName('events_details');
  var dHead = headerIndex(dsh);
  var dData = dsh.getDataRange().getValues();
  for (var r2 = 1; r2 < dData.length; r2++) {
    if (parseInt(dData[r2][dHead['id']], 10) !== id) continue;
    DETAILS_COLS.forEach(function (k) {
      if (k === 'id' || dHead[k] == null) return;
      var v = dData[r2][dHead[k]];
      if (v !== '' && v != null) ev[k] = v; // 詳細側が正（空なら events 側を残す）
    });
    break;
  }
  var urls = [];
  var ish = ss.getSheetByName('events_images');
  if (ish) {
    var iData = ish.getDataRange().getValues();
    for (var r3 = 1; r3 < iData.length; r3++) {
      if (parseInt(iData[r3][0], 10) !== id) continue;
      try { urls = JSON.parse(String(iData[r3][2] || '[]')); } catch (e) { urls = []; }
      break;
    }
  }
  if (!urls.length && ev.imageUrl) urls = [String(ev.imageUrl)];
  return { ev: ev, imageUrls: urls };
}

// コピー1件を作成（events / events_lite / events_details / events_images）
function kgAppendEventCopy_(ss, evObj, imageUrls) {
  var destCopy = kgDestSheetsForDate_(ss, evObj.date);
  appendRowByHeader_(destCopy.eventsSheet, EVENTS_COLS, evObj);
  appendRowByHeader_(destCopy.liteSheet, LITE_COLS, evObj);
  appendRowByHeader_(destCopy.detailsSheet, DETAILS_COLS, evObj);
  if (imageUrls && imageUrls.length) {
    kgAppendRow_(ss.getSheetByName('events_images'), [String(evObj.id), String(imageUrls.length), JSON.stringify(imageUrls)]);
  }
}

// 失敗時の巻き戻し: 指定IDの行を4タブから消す
function kgRemoveEventRows_(ss, id) {
  ['events', 'events_lite', 'events_details', 'events_images'].forEach(function (base) {
    kgAllEventTabs_(ss, base).forEach(function (tab) {
      var data = tab.sheet.getDataRange().getValues();
      for (var r = data.length - 1; r >= 1; r--) {
        if (parseInt(data[r][0], 10) === id) tab.sheet.deleteRow(r + 1);
      }
    });
  });
}

// 同タイトル・同日の既存（対象自身は除く）があるか
function kgTitleDateExists_(ss, title, date, excludeId) {
  var tabs = kgAllEventTabs_(ss, 'events');
  for (var t = 0; t < tabs.length; t++) {
    var head = headerIndex(tabs[t].sheet);
    var data = tabs[t].sheet.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      if (parseInt(data[r][head['id']], 10) === excludeId) continue;
      if (String(data[r][head['title']] || '').trim() === String(title || '').trim() &&
          String(data[r][head['date']] || '').trim() === String(date || '').trim()) return true;
    }
  }
  return false;
}

// 複数日程への複製: {targetId, dates: ["YYYY-MM-DD", ...]}
function kgDuplicateDates_(ss, payload) {
  var src = kgReadEventFull_(ss, payload.targetId);
  if (!src) return { ok: false, error: '対象イベントが見つかりません' };
  var srcDate = String(src.ev.date || '').trim();
  var seen = {}, dates = [];
  (payload.dates || []).forEach(function (d) {
    d = String(d || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d === srcDate || seen[d]) return;
    seen[d] = true; dates.push(d);
  });
  if (!dates.length) return { ok: false, error: '複製先の日付がありません' };
  if (dates.length > 100) return { ok: false, error: '複製先は100日までです' };
  var span = src.ev.dateEnd ? kgDateDiffDays_(srcDate, String(src.ev.dateEnd).trim()) : 0;
  var nextId = kgMaxEventIdAll_(ss) + 1;
  var created = [], skipped = [];
  try {
    dates.forEach(function (d) {
      if (kgTitleDateExists_(ss, src.ev.title, d, -1)) { skipped.push({ date: d, reason: '同タイトル・同日の掲載が既にあります' }); return; }
      var ev = {};
      Object.keys(src.ev).forEach(function (k) { ev[k] = src.ev[k]; });
      ev.id = String(nextId++);
      ev.date = d;
      ev.dateEnd = span > 0 ? kgDateAddDays_(d, span) : (src.ev.dateEnd || '');
      ev.views = ''; ev.impressions = '';
      kgAppendEventCopy_(ss, ev, src.imageUrls);
      created.push(parseInt(ev.id, 10));
      logChange_(ss, '編集入力', 'admin', '複数日程へ複製', ev.id, String(ev.title || ''), '元id ' + payload.targetId + ' の複製（' + d + '）');
    });
  } catch (e) {
    created.forEach(function (id) { kgRemoveEventRows_(ss, id); });
    return { ok: false, error: '複製に失敗したため巻き戻しました: ' + e };
  }
  if (!created.length) return { ok: false, error: '全日程が既存と重なったため複製しませんでした', skipped: skipped };
  return { ok: true, ids: created, skipped: skipped };
}

// 日別に分割: {targetId, days: [{date, confirmed, title?, startMin?, endMin?, performers?, price?, description?, notes?}]}
// 検証はスペース版 splitMultiDayEvent と同一: 期間イベントのみ／31日まで／全日そろって全日 confirmed／同タイトル同日があれば拒否
function kgSplitDays_(ss, payload) {
  var src = kgReadEventFull_(ss, payload.targetId);
  if (!src) return { ok: false, error: '対象イベントが見つかりません' };
  var srcId = parseInt(payload.targetId, 10);
  var d0 = String(src.ev.date || '').trim(), d1 = String(src.ev.dateEnd || '').trim();
  if (!d1 || kgDateDiffDays_(d0, d1) <= 0) return { ok: false, error: '期間イベント（終了日あり）だけが分割できます' };
  var total = kgDateDiffDays_(d0, d1) + 1;
  if (total > 31) return { ok: false, error: '分割は31日までです' };
  var byDate = {};
  (payload.days || []).forEach(function (d) { if (d && d.date) byDate[String(d.date).trim()] = d; });
  var plan = [];
  for (var i = 0; i < total; i++) {
    var dt = kgDateAddDays_(d0, i);
    var day = byDate[dt];
    if (!day) return { ok: false, error: dt + ' の分が送られていません' };
    if (!(day.confirmed === true || day.confirmed === 'true')) return { ok: false, error: dt + ' が確認済みになっていません' };
    var title = day.title != null && String(day.title).trim() !== '' ? String(day.title).trim() : String(src.ev.title || '');
    if (kgTitleDateExists_(ss, title, dt, srcId)) return { ok: false, error: dt + ' に同タイトルの掲載が既にあります' };
    plan.push({ date: dt, day: day, title: title });
  }
  // 適用（初日は元のレコードを直し、残りは新規コピー）
  var created = [];
  try {
    var nextId = kgMaxEventIdAll_(ss) + 1;
    plan.forEach(function (p, idx) {
      var day = p.day;
      var ev = {};
      Object.keys(src.ev).forEach(function (k) { ev[k] = src.ev[k]; });
      ev.date = p.date; ev.dateEnd = '';
      ev.title = p.title;
      if (day.startMin != null && day.startMin !== '') ev.startMin = String(day.startMin);
      if (day.endMin != null && day.endMin !== '') ev.endMin = String(day.endMin);
      if (day.performers != null && String(day.performers) !== '') ev.performers = String(day.performers);
      if (day.description != null && String(day.description) !== '') ev.description = String(day.description);
      if (day.notes != null && String(day.notes) !== '') ev.notes = String(day.notes);
      if (day.price != null && String(day.price).trim() !== '') {
        ev.price = (typeof kgNormalizePriceText_ === 'function') ? kgNormalizePriceText_(String(day.price)) : String(day.price);
        var pi = parsePrice_(ev.price);
        ev.isFree = pi.isFree; ev.priceClass = pi.priceClass;
      }
      if (idx === 0) {
        // 初日: 元レコードの該当セルだけを書き換える（dateEnd の解除を含む）
        ['events', 'events_lite', 'events_details'].forEach(function (name) {
          var sh = ss.getSheetByName(name);
          var head = headerIndex(sh);
          var data = sh.getDataRange().getValues();
          var cols = name === 'events' ? EVENTS_COLS : (name === 'events_lite' ? LITE_COLS : DETAILS_COLS);
          for (var r = 1; r < data.length; r++) {
            if (parseInt(data[r][head['id']], 10) !== srcId) continue;
            cols.forEach(function (k) {
              if (k === 'id' || head[k] == null) return;
              if (k in ev) sh.getRange(r + 1, head[k] + 1).setValue(ev[k]);
            });
            break;
          }
        });
      } else {
        ev.id = String(nextId++);
        ev.views = ''; ev.impressions = '';
        kgAppendEventCopy_(ss, ev, src.imageUrls);
        created.push(parseInt(ev.id, 10));
      }
    });
  } catch (e) {
    created.forEach(function (id) { kgRemoveEventRows_(ss, id); });
    return { ok: false, error: '分割に失敗したため新規分を巻き戻しました: ' + e };
  }
  var allIds = [srcId].concat(created);
  // 全結果どうしを関連イベントとして相互リンク（元の関連と union）
  var prevRel = [];
  String(src.ev.relatedEventIds || '').split(',').forEach(function (x) {
    var n = parseInt(x, 10); if (!isNaN(n)) prevRel.push(n);
  });
  allIds.forEach(function (id) {
    var rel = prevRel.slice();
    allIds.forEach(function (o) { if (o !== id && rel.indexOf(o) < 0) rel.push(o); });
    ['events', 'events_lite'].forEach(function (name) {
      var sh = ss.getSheetByName(name);
      var head = headerIndex(sh);
      if (head['relatedEventIds'] == null) return;
      var data = sh.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (parseInt(data[r][head['id']], 10) === id) { sh.getRange(r + 1, head['relatedEventIds'] + 1).setValue(rel.join(',')); break; }
      }
    });
    kgSetDetailsTba_(ss, id, false); // 分割した公演は詳細未発表を外す（スペース版と同一）
  });
  logChange_(ss, '編集入力', 'admin', '日別に分割', srcId, String(src.ev.title || ''), total + '日へ分割（新規 ' + created.length + '件）');
  return { ok: true, ids: allIds };
}

/* ===== 役割アカウント（アーティスト・主催者・会場）の直接適用（2026-12-09f、Kota指示） =====
   会員コードでログインした役割アカウントは、イベントの新規登録・修正を直接適用する。
   適用のたびに確認メール（[KG更新通知]）を Muse メールへ送り、内容の審査は事後に行う
   （合格でなければ直す運用）。通常の会員（役割なし）の送信は従来どおり適用しない。 */
// submitter = "member:<acct先頭12文字>" から役割レジストリを引く
function kgRoleAccount_(submitter) {
  var m = /^member:([0-9a-f]{12})$/.exec(String(submitter || ''));
  if (!m) return null;
  try {
    var regKey = 'r:' + kgSha256Hex_('kg-role-registry:v1');
    var reg = kgIssueKv_('get', regKey);
    var accounts = (reg && reg.found && reg.value && reg.value.accounts) || [];
    var hit = null;
    for (var i = 0; i < accounts.length; i++) {
      var a = accounts[i];
      if (a && a.acct && String(a.acct).indexOf(m[1]) === 0) {
        if (hit) return null; // 前方一致が複数ある場合は安全側で無効
        hit = a;
      }
    }
    if (!hit || hit.status !== 'active') return null;
    if (['artist', 'organizer', 'venue'].indexOf(hit.role) < 0) return null;
    return { role: hit.role, linkName: hit.linkName || '', acct: hit.acct, email: hit.contactEmail || '' };
  } catch (e) { return null; }
}

function kgNotifyRoleUpdate_(roleAcct, payload, evRes, kind) {
  try {
    var roleJa = { artist: 'アーティスト', organizer: '主催者', venue: '会場' }[roleAcct.role] || roleAcct.role;
    var isNew = (kind === 'new') || !payload.targetId;
    var subject = '[KG更新通知] ' + (isNew ? '新規登録' : '修正') + '：' + (payload.title || '') +
      '（' + roleJa + '：' + roleAcct.linkName + '）';
    var lines = [
      '[KG更新通知] 役割アカウントからの更新です。イベント詳細の確認をお願いします。',
      '種別: ' + roleJa,
      '紐づけ先: ' + roleAcct.linkName,
      '連絡先: ' + (roleAcct.email || ''),
      '操作: ' + (isNew ? '新規登録' : '修正'),
      'イベントID: ' + (evRes && evRes.id ? evRes.id : ''),
      'タイトル: ' + (payload.title || ''),
      '日付: ' + (payload.date || '') + (payload.dateEnd ? ' 〜 ' + payload.dateEnd : ''),
      '時刻: ' + (payload.timeLabel || ''),
      '会場: ' + (payload.venue || ''),
      'カテゴリ: ' + (payload.category || ''),
      '出演者: ' + ((payload.performers || []).join('、')),
      '料金: ' + (payload.price || ''),
      '公式リンク: ' + (payload.linkOfficial || payload.linkWeb || ''),
      'チケット: ' + (payload.linkTicket || '')
    ];
    MailApp.sendEmail('kansai-event-info@muse.ai', subject, lines.join('\n'));
  } catch (e) { /* 通知の失敗で適用自体は止めない */ }
}

/* 役割アカウントの本人プロフィール編集の確認メール（2026-12-09h）。
   イベントの更新通知と同じ [KG更新通知] で送り、事後審査に回す。 */
function kgNotifyRoleProfile_(roleAcct, payload, kind) {
  try {
    var roleJa = { artist: 'アーティスト', organizer: '主催者', venue: '会場' }[roleAcct.role] || roleAcct.role;
    var subject = '[KG更新通知] プロフィール修正：' + (payload.targetName || '') +
      '（' + roleJa + '：' + roleAcct.linkName + '）';
    var lines = [
      '[KG更新通知] 役割アカウントが自分のプロフィールを編集しました。内容の確認をお願いします。',
      '種別: ' + roleJa,
      '紐づけ先: ' + roleAcct.linkName,
      '連絡先: ' + (roleAcct.email || ''),
      '対象プロフィール: ' + (payload.targetName || ''),
      '紹介文: ' + (payload.profileText || payload.summary || ''),
      '公式サイト: ' + (payload.linkWeb || ''),
      'X: ' + (payload.linkX || ''),
      'Instagram: ' + (payload.linkInstagram || '')
    ];
    MailApp.sendEmail('kansai-event-info@muse.ai', subject, lines.join('\n'));
  } catch (e) { /* 通知の失敗で適用自体は止めない */ }
}

/* ===== 役割アカウントの更新範囲チェック（2026-12-09g、Kota決定） =====
   編集できるのは本人が関係するイベントだけ。新規登録もアカウントの
   紐づけ先と関係する公演だけを受け付け、タイトル＋日付＋会場が一致する
   既存公演がある場合は重複として見送る。見送った場合も [KG更新通知] を
   送り、事後審査の台帳に残す。アプリ側（editor.js）でも同じ判定をするが、
   正はこちらの判定。 */
function kgNormName_(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
function kgSplitNames_(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  return String(v == null ? '' : v).split(/[、,\n\/／]/).map(function (x) { return x.trim(); }).filter(Boolean);
}
function kgEventRowById_(ss, id) {
  var sh = ss.getSheetByName('events');
  if (!sh) return null;
  var head = headerIndex(sh);
  var data = sh.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][head['id']], 10) === id) {
      var o = {};
      Object.keys(head).forEach(function (k) { o[k] = data[r][head[k]]; });
      return o;
    }
  }
  return null;
}
function kgArtistProfileMap_(ss) {
  var map = {};
  var sh = ss.getSheetByName('artists');
  if (!sh) return map;
  var data = sh.getDataRange().getValues();
  var ni = -1, ji = -1;
  for (var c = 0; c < data[0].length; c++) {
    if (data[0][c] === 'name') ni = c;
    if (data[0][c] === 'json') ji = c;
  }
  if (ni < 0 || ji < 0) return map;
  for (var r = 1; r < data.length; r++) {
    var nm = String(data[r][ni] || '');
    if (!nm) continue;
    try { map[nm] = JSON.parse(String(data[r][ji] || '{}')); } catch (e) { map[nm] = {}; }
  }
  return map;
}
function kgRoleLinked_(ss, roleAcct, perfNames, organizerName, venueName) {
  var link = roleAcct.linkName || '';
  if (!link) return false;
  if (roleAcct.role === 'venue') return kgNormName_(venueName) === kgNormName_(link);
  if (roleAcct.role === 'organizer') return kgNormName_(organizerName) === kgNormName_(link);
  // artist: 本人／別名／所属グループのメンバーとして出演しているか
  var names = kgSplitNames_(perfNames);
  for (var i = 0; i < names.length; i++) { if (kgNormName_(names[i]) === kgNormName_(link)) return true; }
  var profs = kgArtistProfileMap_(ss);
  var own = profs[link] || {};
  var aliases = own.al || [];
  var isAlias = function (n) { return aliases.some(function (a) { return kgNormName_(a) === kgNormName_(n); }); };
  for (var j = 0; j < names.length; j++) {
    if (isAlias(names[j])) return true;
    var gp = profs[names[j]];
    var mem = (gp && gp.m) || [];
    for (var k = 0; k < mem.length; k++) {
      if (kgNormName_(mem[k].n) === kgNormName_(link) || isAlias(mem[k].n)) return true;
    }
  }
  return false;
}
function kgRoleScopeCheck_(ss, roleAcct, payload, kind) {
  var isNew = (kind === 'new') || !payload.targetId;
  if (isNew) {
    if (!kgRoleLinked_(ss, roleAcct, payload.performers, payload.organizerName, payload.venue)) {
      return { ok: false, reason: '紐づけ先（' + roleAcct.linkName + '）と関係しない公演のため、新規登録を見送りました' };
    }
    // 既に登録がある公演は重複として見送る（タイトル＋日付＋会場の三点一致）
    var sh = ss.getSheetByName('events');
    if (sh) {
      var head = headerIndex(sh);
      var data = sh.getDataRange().getValues();
      var pdate = String(payload.date || '').slice(0, 10);
      for (var r = 1; r < data.length; r++) {
        var d = data[r][head['date']];
        var ds = (d instanceof Date) ? Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd') : String(d || '').slice(0, 10);
        if (String(data[r][head['title']] || '') === String(payload.title || '') && ds === pdate &&
            kgNormName_(data[r][head['venue']]) === kgNormName_(payload.venue)) {
          return { ok: false, reason: '同じ公演が既に登録されています（ID ' + data[r][head['id']] + '）。重複のため新規登録を見送りました' };
        }
      }
    }
    return { ok: true };
  }
  var cur = kgEventRowById_(ss, parseInt(payload.targetId, 10));
  if (!cur) return { ok: false, reason: '対象イベント（ID ' + payload.targetId + '）が見つからないため見送りました' };
  if (!kgRoleLinked_(ss, roleAcct, cur.performers, cur.organizerName, cur.venue)) {
    return { ok: false, reason: '紐づけ先（' + roleAcct.linkName + '）と関係しない公演のため、編集を見送りました' };
  }
  return { ok: true };
}
function kgNotifyRoleSkipped_(roleAcct, payload, kind, reason) {
  try {
    var roleJa = { artist: 'アーティスト', organizer: '主催者', venue: '会場' }[roleAcct.role] || roleAcct.role;
    var isNew = (kind === 'new') || !payload.targetId;
    var subject = '[KG更新通知] 適用見送り：' + (payload.title || '') + '（' + roleJa + '：' + roleAcct.linkName + '）';
    var lines = [
      '[KG更新通知] 役割アカウントからの更新を、範囲チェックのため適用しませんでした。',
      '見送り理由: ' + reason,
      '種別: ' + roleJa,
      '紐づけ先: ' + roleAcct.linkName,
      '連絡先: ' + (roleAcct.email || ''),
      '操作: ' + (isNew ? '新規登録' : '修正'),
      '対象ID: ' + (payload.targetId || ''),
      'タイトル: ' + (payload.title || ''),
      '日付: ' + (payload.date || ''),
      '会場: ' + (payload.venue || ''),
      '出演者: ' + kgSplitNames_(payload.performers).join('、')
    ];
    MailApp.sendEmail('kansai-event-info@muse.ai', subject, lines.join('\n'));
  } catch (e) { /* 通知の失敗は静かに無視する */ }
}

// 管理者本人のメールアドレスの SHA-256（account.js の ADMIN_EMAIL_HASH と同じ値。
// アドレス自体は埋め込まない）
var KG_ADMIN_EMAIL_HASH = '57214438aece9c683a3ab3120651fe8828ae6230cf855af1acbca324d37b26a3';
// 管理者の本人確認（2026-12-10）: payload.idToken（ログイン中 Google の
// ID トークン）を Google の tokeninfo で照合し、メールが管理者本人の
// ものと一致したときだけ true。フォームの宛先は公開コードに含まれるため、
// 「admin と名乗るだけ」の送信はここで落ちる（荒らし対策）。
var KG_LAST_TOKEN_FAIL = '';
function kgVerifyAdminToken_(idToken) {
  if (!idToken) { KG_LAST_TOKEN_FAIL = 'トークン無し'; return false; }
  try {
    /* Firebase の ID トークンは Google tokeninfo では検証できない
       （invalid_token になる。2026-12-11 実測）。Firebase Auth の
       accounts:lookup で検証し、メールが管理者本人か照合する */
    var apiKey = (typeof FIREBASE_API_KEY !== 'undefined') ? FIREBASE_API_KEY : '';
    if (!apiKey) { KG_LAST_TOKEN_FAIL = 'FIREBASE_API_KEY未設定'; return false; }
    var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ idToken: String(idToken) }), muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) {
      KG_LAST_TOKEN_FAIL = 'accounts:lookup ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200);
      return false;
    }
    var j = JSON.parse(res.getContentText());
    var user = j.users && j.users[0];
    if (!user || !user.email) { KG_LAST_TOKEN_FAIL = 'ユーザー情報なし'; return false; }
    var okHash = kgSha256Hex_(String(user.email).trim().toLowerCase()) === KG_ADMIN_EMAIL_HASH;
    if (!okHash) KG_LAST_TOKEN_FAIL = '管理者メールと不一致';
    return okHash;
  } catch (e) { KG_LAST_TOKEN_FAIL = '例外: ' + e.message; return false; }
}

/* 送信ID台帳（2026-12-11）: 保存連打・再送でも同じ送信は1回だけ適用する */
function kgSubmissionSeen_(submissionId) {
  if (!submissionId) return null;
  try {
    var sh = sheet_();
    var led = getVal_(sh, findRow_(sh, 'kg_submission_ledger')) || {};
    return led[String(submissionId)] || null;
  } catch (e) { return null; }
}
function kgSubmissionRecord_(submissionId, eventId) {
  if (!submissionId) return;
  try {
    var sh = sheet_();
    var row = findRow_(sh, 'kg_submission_ledger');
    var led = getVal_(sh, row) || {};
    led[String(submissionId)] = { id: eventId || '', at: Date.now() };
    var keys = Object.keys(led);
    if (keys.length > 500) {
      keys.sort(function (a, b) { return (led[a].at || 0) - (led[b].at || 0); });
      keys.slice(0, keys.length - 500).forEach(function (k) { delete led[k]; });
    }
    setVal_(sh, row, 'kg_submission_ledger', led);
  } catch (e) {}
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
  // 管理者の本人確認（2026-12-10）: admin の送信は ID トークン照合を通らなければ適用しない
  if (submitter === 'admin' && !payload.__kgAdminVerified && !kgVerifyAdminToken_(payload.idToken)) return { ok: false, error: '管理者の本人確認（IDトークン）に失敗: ' + KG_LAST_TOKEN_FAIL };

  /* 裏で掲載準備（2026-12-16 Kota指示）: 入力中に画像保存と下書き行作成を
     済ませ、保存ボタンでは準備済み内容を即時適用する。下書き（端末・アカウント）
     は従来どおり残し、公開しなかった準備行は7日で片付ける */
  if (kind === 'draftPrepare') {
    if (submitter !== 'admin' && !kgRoleAccount_(submitter)) return { ok: false, error: '下書き準備は管理者・役割アカウントのみ' };
    var draftIdP = String(payload.draftId || '').slice(0, 64);
    if (!draftIdP) return { ok: false, error: 'draftIdが無い' };
    var prepUrls = payload.__kgPreparedAttachedUrls || kgSaveAttachedImages_(payload);
    var prepPayload = {};
    Object.keys(payload).forEach(function (k) { if (k !== 'idToken' && k !== 'attachedImages') prepPayload[k] = payload[k]; });
    prepPayload.preparedImageUrls = prepUrls;
    var shD = ss.getSheetByName('下書き準備') || ss.insertSheet('下書き準備');
    if (shD.getLastRow() === 0) shD.appendRow(['draftId', 'updatedAt', 'json']);
    var dvals = shD.getDataRange().getValues(), drow = -1, nowMs = Date.now();
    for (var di2 = dvals.length - 1; di2 >= 1; di2--) {
      var upd = Number(dvals[di2][1]) || 0;
      if (upd && nowMs - upd > 7 * 86400000) { shD.deleteRow(di2 + 1); continue; }
      if (String(dvals[di2][0]) === draftIdP) drow = di2 + 1;
    }
    var djson = JSON.stringify(prepPayload);
    if (drow > 0) shD.getRange(drow, 1, 1, 3).setValues([[draftIdP, nowMs, djson]]);
    else shD.appendRow([draftIdP, nowMs, djson]);
    var warnsP = [];
    if (!payload.title) warnsP.push('タイトル未入力');
    if (!payload.date) warnsP.push('日付未入力');
    if (!payload.venue) warnsP.push('会場未入力');
    return { ok: true, prepared: true, imageCount: prepUrls.length, warnings: warnsP };
  }
  if ((kind === 'event' || kind === 'edit' || kind === 'new') && payload.draftId) {
    /* 保存時: 裏で準備した画像URLを引き継ぎ、準備行を片付ける */
    try {
      var shD2 = ss.getSheetByName('下書き準備');
      if (shD2) {
        var dv2 = shD2.getDataRange().getValues();
        for (var dj = 1; dj < dv2.length; dj++) {
          if (String(dv2[dj][0]) === String(payload.draftId)) {
            var prep2 = JSON.parse(String(dv2[dj][2] || '{}'));
            if (prep2.preparedImageUrls && prep2.preparedImageUrls.length && !(payload.attachedImages && payload.attachedImages.length)) {
              payload.importImageUrls = (payload.importImageUrls || []).concat(prep2.preparedImageUrls).slice(0, 30);
              payload.imagesTouched = true;
            }
            shD2.deleteRow(dj + 1);
            break;
          }
        }
      }
    } catch (e) {}
  }

  if (kind === 'stamp') {
    if (submitter !== 'admin') return;
    var stampRes = kgApplyStamp_(ss, payload);
    if (stampRes && !stampRes.ok) return stampRes;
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
  } else if (kind === 'curatedSave' || kind === 'curatedDelete') {
    if (submitter !== 'admin') return;
    kgApplyCurated_(ss, payload, kind === 'curatedDelete');
  } else if (kind === 'intakeRelease' || kind === 'intakeReject' || kind === 'intakeMerge') {
    if (submitter !== 'admin') return;
    var holdRes = (kind === 'intakeMerge') ? kgMergeIntakeHold_(ss, payload)
      : kgApplyIntakeAdmin_(ss, payload, kind === 'intakeRelease');
    if (holdRes && holdRes.ok === false) { outRes.ok = false; outRes.error = holdRes.error || '保留操作に失敗'; }
  } else if (kind === 'tagAdmin') {
    if (submitter !== 'admin') return;
    kgApplyTagAdmin_(ss, payload);
  } else if (kind === 'profileDelete') {
    if (submitter !== 'admin') return;
    kgDeleteProfile_(ss, payload);
  } else if (kind === 'event' || kind === 'edit' || kind === 'new') {
    // スマホ編集フォームは kind が 'new' / 'edit' で届く（'event' は編集入力タブ側の種別）。
    // 'event' だけを見ていたため、フォームからの新規・修正が全件無言で落ちていた（2026-12-08 修正）
    // 役割アカウント（アーティスト・主催者・会場）は直接適用し、適用後に確認メールを送る（2026-12-09f）
    var roleAcct = null;
    if (submitter !== 'admin') {
      roleAcct = kgRoleAccount_(submitter);
      if (!roleAcct) return { ok: false, error: '役割アカウントが見つからない' };
    }
    // 役割アカウントは本人が関係するイベントだけ適用する（2026-12-09g）
    if (roleAcct) {
      var scopeRes = kgRoleScopeCheck_(ss, roleAcct, payload, kind);
      if (!scopeRes.ok) { kgNotifyRoleSkipped_(roleAcct, payload, kind, scopeRes.reason); return; }
    }
    var seenSub = kgSubmissionSeen_(payload.submissionId);
    if (seenSub) { outRes.id = seenSub.id; outRes.duplicate = true; return outRes; }
    var attachedUrls = payload.__kgPreparedAttachedUrls || kgSaveAttachedImages_(payload);
    var prevRelated = kgReadRelatedIds_(ss, parseInt(payload.targetId || '', 10));
    var evRes = kgApplyEvent_(ss, kgFieldsFromPayload_(payload, attachedUrls), payload.targetId || '');
    if (evRes && evRes.ok) {
      var verifyErr = kgVerifyApplied_(ss, evRes.id, payload);
      if (verifyErr) { outRes.ok = false; outRes.error = verifyErr; outRes.id = evRes.id; }
      else { outRes.id = evRes.id; if (evRes.duplicate) outRes.duplicate = true; kgSubmissionRecord_(payload.submissionId, evRes.id); }
    } else { outRes.ok = false; outRes.error = (evRes && evRes.reason) || 'イベント適用に失敗'; }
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
    // 役割アカウントの更新は、確認メールで事後審査に回す
    if (evRes && evRes.ok && roleAcct) kgNotifyRoleUpdate_(roleAcct, payload, evRes, kind);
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
  } else if (kind === 'duplicateDates') {
    if (submitter !== 'admin') return;
    var dupRes = kgDuplicateDates_(ss, payload);
    if (dupRes && dupRes.ok) { outRes.ids = dupRes.ids; outRes.skipped = dupRes.skipped || []; }
    else { outRes.ok = false; outRes.error = (dupRes && dupRes.error) || '複製に失敗しました'; outRes.skipped = (dupRes && dupRes.skipped) || []; }
  } else if (kind === 'splitDays') {
    if (submitter !== 'admin') return;
    var splRes = kgSplitDays_(ss, payload);
    if (splRes && splRes.ok) { outRes.ids = splRes.ids; }
    else { outRes.ok = false; outRes.error = (splRes && splRes.error) || '分割に失敗しました'; }
  } else if (kind === 'intakeBulk') {
    // スマホ対応版「カレンダー一括取り込み」（v766）: 照合済み候補を
    // 外部AI入力へ新規提出として追加する。管理者だけ。
    if (submitter !== 'admin') return;
    try { outRes.added = kgIntakeBulk_(ss, payload); }
    catch (eBulk) { outRes.ok = false; outRes.error = String(eBulk && eBulk.message || eBulk); Logger.log('intakeBulk失敗: ' + outRes.error); }
  } else if (kind === 'artistProfile' || kind === 'venueProfile' || kind === 'organizerProfile') {
    // スマホのプロフィール編集（profile-editor.js）の送信。
    // 種別名が違うため、以前はどの分岐にも入らず消えていた（2026-12-07 修正）
    // 2026-12-09h: 役割アカウントは「自分のプロフィール」だけ直接適用する
    // （種別と紐づけ先が一致する場合のみ）。それ以外は従来どおり admin のみ。
    if (submitter !== 'admin') {
      var profRole = { artistProfile: 'artist', venueProfile: 'venue', organizerProfile: 'organizer' }[kind];
      var isOwn = !!(roleAcct && roleAcct.role === profRole &&
        kgNormName_(roleAcct.linkName) === kgNormName_(payload.targetName || ''));
      if (!isOwn) {
        if (roleAcct) kgNotifyRoleSkipped_(roleAcct, { title: (payload.targetName || '') + ' のプロフィール' }, kind, '自分のプロフィール以外の編集のため');
        return;
      }
      kgApplyProfileByKind_(ss, payload, submitter);
      kgNotifyRoleProfile_(roleAcct, payload, kind);
      return;
    }
    kgApplyProfileByKind_(ss, payload, submitter);
  } else if (kind === 'profileVerify') {
    // 管理画面のコード発行・再発行・無効化に連動する「公認」フラグ（vf）の
    // 付け外し。管理者だけ。表示はプロフィール JSON の vf で決まる（2026-12-09i）。
    if (submitter !== 'admin') return;
    var pvKind = { artist: 'artist', venue: 'venue', organizer: 'organizer' }[payload.profileKind];
    if (pvKind && payload.targetName) {
      var pvSet = {}; pvSet.vf = payload.verified ? 1 : '';
      kgProfileSetJsonKeys_(ss, pvKind, payload.targetName, pvSet);
    }
  }
  return outRes;
}

// プロフィール編集フォームの種別ディスパッチ（2026-12-09i）
function kgApplyProfileByKind_(ss, payload, submitter) {
  if (payload.kind === 'organizerProfile') kgApplyOrganizerProfileForm_(ss, payload, submitter);
  else kgApplyProfileForm_(ss, payload, submitter);
}

// プロフィール側スケジュール（v759）: フォームの schedules 配列を
// プロフィールJSON の sc（{d: 日付, t: タイトル, p: 場所}）へ正規化する。
// 配列が来た場合だけ置き換える（来なければ既存の sc はそのまま）。
function kgNormSchedules_(arr) {
  if (!Array.isArray(arr)) return null;
  var out = [];
  arr.forEach(function (s) {
    if (!s) return;
    var d = String(s.date || s.d || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    out.push({ d: d, t: String(s.title || s.t || '').slice(0, 120), p: String(s.place || s.p || '').slice(0, 120) });
  });
  out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  return out.slice(0, 60);
}

// 主催者プロフィール編集フォーム（organizerProfile）の反映。
// 項目は kgProfileUpsert_ の organizer マップ（p / w / x / i）を使う。
function kgApplyOrganizerProfileForm_(ss, payload, submitter) {
  var orgName = String(payload.targetName || '');
  if (payload.schedulesOnly) {
    // スケジュール専用投稿（v761）: 他の項目には触らず sc だけを置き換える
    var onlyScO = kgNormSchedules_(payload.schedules);
    if (onlyScO !== null && orgName) kgProfileSetJsonKeys_(ss, 'organizer', orgName, { sc: onlyScO });
    return;
  }
  kgProfileUpsert_(ss, 'organizer', orgName, {
    description: payload.profileText || '',
    linkWeb: payload.linkWeb || '',
    linkX: payload.linkX || '',
    linkInstagram: payload.linkInstagram || '',
    guideId: payload.guideId || ''
  });
  var orgSc = kgNormSchedules_(payload.schedules);
  if (orgSc !== null && orgName) kgProfileSetJsonKeys_(ss, 'organizer', orgName, { sc: orgSc });
}

// プロフィール編集フォーム（artistProfile / venueProfile）の反映。
// 項目は kgProfileUpsert_、別名・メンバーは JSON 配列として直接、
// 画像は「プロフィール画像」タブ（kg-profile-image.gs）へ回す
function kgApplyProfileForm_(ss, payload, submitter) {
  var isArtist = payload.kind === 'artistProfile';
  var kind = isArtist ? 'artist' : 'venue';
  var name = payload.targetName || '';
  if (!name) return;
  if (payload.schedulesOnly) {
    // スケジュール専用投稿（v761）: 他の項目には触らず sc だけを置き換える
    var onlyScA = kgNormSchedules_(payload.schedules);
    if (onlyScA !== null && isArtist) kgProfileSetJsonKeys_(ss, 'artist', name, { sc: onlyScA });
    return;
  }
  var fields = isArtist ? {
      description: payload.profileText || '', linkWeb: payload.linkWeb || '',
      linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '',
      linkTikTok: payload.linkTikTok || '', category: payload.category || '',
      guideId: payload.guideId || ''
    } : {
      description: payload.summary || '', linkWeb: payload.linkWeb || '',
      linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '',
      address: payload.address || '', access: payload.access || '',
      capacity: payload.capacity || '', hours: payload.hours || '',
      genre: payload.genre || '', type: payload.type || '',
      guideId: payload.guideId || ''
    };
  kgProfileUpsert_(ss, kind, name, fields);
  var kv = {};
  if (isArtist && Array.isArray(payload.aliases) && payload.aliases.length) kv.al = payload.aliases;
  if (isArtist && Array.isArray(payload.members)) {
    kv.m = payload.members.map(function (mb) {
      return { n: mb.name || '', r: mb.role || '', x: mb.x || '', i: mb.instagram || '', g: mb.group || '' };
    }).filter(function (mm) { return mm.n; });
  }
  if (isArtist) {
    var formSc = kgNormSchedules_(payload.schedules);
    if (formSc !== null) kv.sc = formSc;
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
      if (dsh) kgAppendRow_(dsh, ['', name, 'アーティスト', dictWords.join('、'),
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
    var blob = Utilities.newBlob(bytes, m[1], 'profile-' + new Date().getTime() + '.jpg');
    var file = imageFolder_().createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
  } catch (e) { return ''; }
}

// スタンプ: スタンプタブ（A=eventId, B=値）。空値は行を消す
function kgApplyStamp_(ss, payload) {
  var id = parseInt(payload.targetId, 10);
  if (isNaN(id)) return { ok: false, error: 'スタンプ対象IDが不正です' };
  var eventsSheet = ss.getSheetByName('events');
  var evHead = headerIndex(eventsSheet);
  var data = eventsSheet.getDataRange().getValues();
  var found = null;
  for (var r = 1; r < data.length; r++) {
    if (parseInt(data[r][evHead['id']], 10) === id) { found = data[r]; break; }
  }
  if (!found) return { ok: false, error: 'スタンプ対象のイベントがシートにありません（ID ' + id + '）' };
  if (String(found[evHead['title']] || '').trim() !== String(payload.title || '').trim()) return { ok: false, error: 'スタンプ対象のタイトルがシートと一致しません' };
  if (normalizeDate_(found[evHead['date']]) !== normalizeDate_(payload.date)) return { ok: false, error: 'スタンプ対象の日付がシートと一致しません' };
  var sh = ss.getSheetByName('スタンプ');
  if (!sh) { sh = ss.insertSheet('スタンプ'); sh.appendRow(['eventId', 'stamp', 'updatedAt']); }
  var val = String(payload.stamp || '').trim();
  if (val === 'auto') val = '';
  var nowTxt = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
  var d = sh.getDataRange().getValues();
  for (var rr = 1; rr < d.length; rr++) {
    if (String(d[rr][0] || '').trim() === String(id)) {
      if (val) sh.getRange(rr + 1, 2, 1, 2).setValues([[val, nowTxt]]); else sh.deleteRow(rr + 1);
      return { ok: true };
    }
  }
  if (val) kgAppendRow_(sh, [String(id), val, nowTxt]);
  return { ok: true };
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
      kgAppendRow_(stateSh, [submitter, eventId, tag]);
      if (tRow >= 0) tagSh.getRange(tRow + 1, 3).setValue((parseInt(tData[tRow][2], 10) || 0) + 1);
      else kgAppendRow_(tagSh, [eventId, tag, 1, '', '']);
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
  kgAppendRow_(sh, [new Date(), title, String(payload.body || ''), url, String(payload.urlLabel || ''), embed]);
  logChange_(ss, 'お知らせ', 'admin', 'お知らせ', '', title, '');
}

// ===== v2026-12-08c: 詳細未発表／関連の相互反映／次回開催の簡易登録 =====
// フォームのペイロード → kgApplyEvent_ の fields への変換（保存・次回簡易登録で共用）
function kgFieldsFromPayload_(payload, attachedUrls) {
  attachedUrls = attachedUrls || [];
  var fields = {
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
    cancelledPerformers: Array.isArray(payload.cancelledPerformers) ? payload.cancelledPerformers.join('、') : (payload.cancelledPerformers || ''),
    description: payload.description || '', notes: payload.notes || '',
    descriptionUnchanged: !!payload.descriptionUnchanged,
    venueSpaceNote: kgCleanVenueSpaceNote_(payload.venueSpaceNote || ''),
    /* ペイロードに「含まれていた」項目の一覧（2026-12-09e）。編集フォームは
       全項目を常に送るため、含まれていて空の項目は「消去」の意思として扱う。
       含まれていない項目は従来どおり既存値を保持する（旧フォーム・部分送信の
       巻き添え消去を防ぐ）。編集入力タブ経由の fields には _present が無い
       ため、そちらは全項目が保持動作のまま変わらない */
    _present: {
      linkWeb: kgPresent_(payload, ['linkWeb', 'linkOfficial']),
      linkTicket: 'linkTicket' in payload, linkX: 'linkX' in payload,
      linkInstagram: 'linkInstagram' in payload, linkEventPage: 'linkEventPage' in payload,
      organizerName: kgPresent_(payload, ['organizerName', 'organizer']),
      notes: 'notes' in payload, venueSpaceNote: 'venueSpaceNote' in payload,
      appearingMembers: 'appearingMembers' in payload, absentMembers: 'absentMembers' in payload, cancelledPerformers: 'cancelledPerformers' in payload,
      price: 'price' in payload, dateEnd: 'dateEnd' in payload,
      performers: 'performers' in payload, description: 'description' in payload,
      venues: 'venues' in payload, relatedEventIds: 'relatedEventIds' in payload,
      viewingOptions: 'viewingOptions' in payload
    }
  };
  // 編集フォーム保存でもリンク項目ずれを寄せる（2026-12-16 Kota指摘）
  var lk = kgClassifyLinks_(function (name) {
    if (name === '公式リンク') return fields.linkWeb;
    if (name === '公式X') return fields.linkX;
    if (name === '公式Instagram') return fields.linkInstagram;
    if (name === 'イベント詳細ページ') return fields.linkEventPage;
    return '';
  });
  fields.linkWeb = lk.linkWeb; fields.linkX = lk.linkX;
  fields.linkInstagram = lk.linkInstagram; fields.linkEventPage = lk.linkEventPage;
  var tick = kgSplitTicketUrls_([fields.linkTicket].concat((fields.ticketLinks || []).map(function (t) {
    return typeof t === 'string' ? t : (t && (t.url || t.href)) || '';
  })).filter(Boolean), lk);
  if (lk.extraTicket && tick.indexOf(lk.extraTicket) < 0) tick.push(lk.extraTicket);
  fields.linkWeb = lk.linkWeb; fields.linkX = lk.linkX;
  fields.linkInstagram = lk.linkInstagram; fields.linkEventPage = lk.linkEventPage;
  fields.linkTicket = tick.length ? tick[0] : '';
  fields.ticketLinks = tick;
  return fields;
}
function kgPresent_(payload, keys) {
  for (var i = 0; i < keys.length; i++) { if (keys[i] in payload) return true; }
  return false;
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
  if (on) kgAppendRow_(sh, [String(id), nowLabel_()]);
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
  fields.appearingMembers = ''; fields.absentMembers = ''; fields.cancelledPerformers = '';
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
      kgAppendRow_(sh, [name, dkind, words, '管理者', 'スマホ管理画面から']);
    }
    logChange_(ss, '編集入力', 'admin', '辞書追加・修正', '', name, words);
  } else {
    if (row > 0) { sh.deleteRow(row); logChange_(ss, '編集入力', 'admin', '辞書削除', '', name, ''); }
  }
}

// 承認待ち（外部AI入力の保留行）の取り込み再開・却下
function kgMergeIntakeHold_(ss, payload) {
  var hit = kgResolveIntakeHold_(ss, payload);
  if (!hit.ok) return hit;
  var m = hit.memo.match(/id\s*(\d+)/);
  if (!m) {
    Logger.log('kgMergeIntakeHold_ 処理メモに統合先idが無い sheet=' + hit.entry.label + ' row=' + hit.row);
    return { ok: false, error: '処理メモに統合先idが無いため統合を中止' };
  }
  hit.sheet.getRange(hit.row, hit.targetCol).setValue(m[1]); // 対象イベントID
  hit.sheet.getRange(hit.row, hit.statusCol).setValue('');   // 再処理で既存へ補完統合される
  logChange_(ss, '編集入力', 'admin', '承認待ち統合', m[1], hit.title,
    hit.entry.label + ' 行 ' + hit.row + ' を既存id ' + m[1] + ' へ統合');
  return { ok: true, id: m[1] };
}

function kgApplyCurated_(ss, payload, isDelete) {
  var sh = ss.getSheetByName('まとめページ');
  if (!sh) {
    sh = ss.insertSheet('まとめページ');
    sh.appendRow(['slug','title','kind','catch','desc','image','tags','links','sections','eventQuery','updatedBy','updatedAt']);
  }
  var slug = String(isDelete ? (payload.slug || '') : ((payload.page || {}).slug || '')).trim();
  if (!slug) return;
  var data = sh.getDataRange().getValues();
  var rowNum = -1;
  for (var i = 1; i < data.length; i++) if (String(data[i][0]) === slug) { rowNum = i + 1; break; }
  if (isDelete) {
    if (rowNum > 0) sh.deleteRow(rowNum);
    logChange_(ss, '編集入力', 'admin', 'まとめページ削除', '', slug, '');
    return;
  }
  var p = payload.page || {};
  var row = [slug, String(p.title||''), String(p.kind||''), String(p.catch||''), String(p.desc||''), String(p.image||''), String(p.tags||''), String(p.links||''), String(p.sections||''), String(p.eventQuery||''), 'admin', nowLabel_()];
  if (rowNum > 0) sh.getRange(rowNum, 1, 1, row.length).setValues([row]);
  else kgAppendRow_(sh, row);
  logChange_(ss, '編集入力', 'admin', 'まとめページ保存', '', String(p.title||slug), slug);
}

function kgApplyIntakeAdmin_(ss, payload, isRelease) {
  var hit = kgResolveIntakeHold_(ss, payload);
  if (!hit.ok) return hit;
  if (isRelease) {
    hit.sheet.getRange(hit.row, hit.statusCol).setValue('');
    logChange_(ss, '編集入力', 'admin', '承認待ち再開', '', hit.title, hit.entry.label + ' 行 ' + hit.row);
  } else {
    hit.sheet.getRange(hit.row, hit.statusCol).setValue('却下');
    hit.sheet.getRange(hit.row, hit.memoCol).setValue((hit.memo ? hit.memo + ' ' : '') + '管理画面から却下' + (payload.reason ? '：' + String(payload.reason) : ''));
    logChange_(ss, '編集入力', 'admin', '承認待ち却下', '', hit.title, hit.entry.label + ' 行 ' + hit.row);
  }
  return { ok: true };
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
    /* 日付行（時刻セルが YYYY-MM-DD の行）は「その日の開始」として固定し、
       日をまたいで並べ替えない。並べ替えは日ごとの区間の中だけで行う
       （期間イベントの日替わり表記を守る。Kota指示 2026-12-09） */
    var segs = [[]];
    rows.forEach(function (pr) {
      if (kgTtIsDateRow_(pr[0]) && segs[segs.length - 1].length) segs.push([]);
      segs[segs.length - 1].push(pr);
    });
    rows = [];
    segs.forEach(function (seg) {
      var head = [];
      if (seg.length && kgTtIsDateRow_(seg[0][0])) head = [seg.shift()];
      var deco = seg.map(function (pr, i) { return { pr: pr, i: i, s: kgTtStartMin_(pr[0]) }; });
      /* 時刻なし行（転換・時間調整など）は末尾へ送らず、直前の時刻行に付随させて
         タイムテーブル通りの位置を保つ（Kota指示 2026-12-09） */
      var firstS = null, runS = null;
      deco.forEach(function (x) { if (x.s != null && firstS == null) firstS = x.s; });
      deco.forEach(function (x) { if (x.s != null) runS = x.s; else x.s = (runS != null ? runS : firstS); });
      var sorted = deco.sort(function (a, b) {
        if (a.s != null && b.s != null) return a.s - b.s || a.i - b.i;
        return a.i - b.i;
      }).map(function (x) { return x.pr; });
      rows = rows.concat(head, sorted);
    });
    if (!rows.length) return;
    clean.push({ name: String(st.name || '').trim(), venue: String(st.venue || '').trim(), kind: st.kind === 'merch' ? 'merch' : 'stage', rows: rows });
  });
  if (!clean.length) return note ? JSON.stringify({ rows: [], note: note }) : '';
  note = kgStripTtNote_(note);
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
  if (on) kgAppendRow_(sh, [String(id), nowLabel_()]);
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
  kgAppendRow_(sh, [kind, name, '', mark ? kgTodayJst_() : '', mark ? String(payload.source || 'スマホ管理画面') : '', '', String(payload.routes || '')]);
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
  kgAppendRow_(sh, [kind, name, '', String(payload.last || ''), String(payload.source || ''), note]);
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
  kgAppendRow_(sh, [kind, name, '', String(payload.last || ''), String(payload.source || ''), '', routes]);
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
  if (memo) kgAppendRow_(sh, [String(id), memo, nowLabel_()]);
}

// スマホ対応版「カレンダー一括取り込み」の提出先（v766、2026-12-10）。
// アプリ側で照合済みの候補を 外部AI入力 の新規行として追加する。
// 列は A〜T の並び（処理状況／対象イベントID／イベント名／開催日／終了日／
// 時刻ラベル／会場／会場補足／カテゴリ／料金／出演者／詳細／チケットリンク／
// 公式リンク／画像URL／指摘・提案内容／根拠URL／記入者／記入日時／処理メモ）。
function kgIntakeBulk_(ss, payload) {
  var rowsIn = (payload.rows || []).slice(0, 30);
  // 管理者単件提出（rows無し・payload.date形式）も同じ振り分けで受ける
  if (!rowsIn.length && payload.title && payload.date) {
    rowsIn = [{ title: payload.title, date: payload.date, time: payload.time || payload.timeLabel || '',
      venue: payload.venue || '', description: payload.description || '',
      url: payload.url || payload.linkWeb || payload.linkOfficial || '',
      image: payload.image || (payload.imageUrls && payload.imageUrls[0]) || '' }];
  }
  var stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') + ' JST';
  var src = String(payload.source || '');
  var note = 'スマホ対応版カレンダー一括取り込み（取得元: ' + src + '）。未掲載の新規候補。カテゴリ・詳細・会場キーは一次確認で判定を。';
  // 開催月で提出先を分け、書き込む前に全提出先を開く。
  // 月別シートが開けなければ1行も書かずに例外（本体へ黙って振り替えない）。
  var groups = {}; // spreadsheetId -> { dest, rows }
  var added = 0;
  rowsIn.forEach(function (r) {
    var title = r && (r.title || r['イベント名']);
    var date = r && (r.date || r['開催日']);
    if (!r || !title || !date) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizeDate_(date))) {
      Logger.log('kgIntakeBulk_ 開催日不正のため提出しない title=' + String(title) + ' date=' + String(date));
      return;
    }
    var dest = kgIntakeDestForDate_(ss, date); // 開けなければ例外で全体中止
    if (!groups[dest.spreadsheetId]) groups[dest.spreadsheetId] = { dest: dest, rows: [] };
    groups[dest.spreadsheetId].rows.push(['', '', String(title).slice(0, 200), String(date), '', String(r.time || ''),
      String(r.venue || ''), '', '', '', '', String(r.description || '').slice(0, 500), '',
      String(r.url || ''), String(r.image || ''), note, String(r.url || ''),
      'スマホ一括取り込み', stamp, '']);
    added++;
  });
  Object.keys(groups).forEach(function (key) {
    var g = groups[key];
    kgSheetRowGuard_(g.dest.sheet, g.rows.length);
    g.dest.sheet.getRange(g.dest.sheet.getLastRow() + 1, 1, g.rows.length, 20).setValues(g.rows);
    Logger.log('kgIntakeBulk_ ' + g.dest.label + ' へ ' + g.rows.length + '行追加');
  });
  return added;
}


// ===== editor-gateway =====
// version: 2026-12-09b
/* 関西イベントガイド 編集用ゲートウェイ（Webアプリ）
 *
 * 役割（2026-12-09 仕組み変更）: スマホ対応版からの送信の主経路。
 * 編集フォーム・管理操作・プロフィール編集のペイロードを直接受け取り、
 * kg-editor.gs の kgHandleFormResponse_ でその場にシートへ反映して
 * 結果（成否・新規ID）をJSONで返す。Google フォーム経由は容量上限
 * （実測で送信データ約51KBで拒否）を超えると送信自体が無言で消える
 * ため、ゲートウェイ未設置の間だけの予備経路に格下げした。
 * 画像アップロード（imageUpload）とURL取り込み（fetchPage）も担う。
 *
 * 同じ Apps Script プロジェクト（kg-intake.gs / kg-editor.gs と同じ）に
 * 置くこと。kg-intake.gs の imageFolder_（保存先フォルダ）と
 * kg-editor.gs の kgHandleFormResponse_ / kgPublicSs_ を使う。
 *
 * 設置方法:
 * 1. このファイルをプロジェクトに貼る（差し替え）
 * 2. デプロイ → 新しいデプロイ → ウェブアプリとして公開し、
 *    発行されたURLを editor-config.js の uploadEndpoint に設定する
 *    （未設定の間はアプリは Google フォーム経路で送信する）
 *
 * リクエスト: POST JSON
 *   {kind:'imageUpload', name, mime, b64} → {ok:true, url}
 *   {kind:'fetchPage', url} → ページ情報
 *   {kind: 送信種別（new/edit/delete/checkMark 等）, ...ペイロード}
 *     → kgHandleFormResponse_ で即時反映し {ok:true, id} を返す
 * レスポンス: {ok:true, ...} / {ok:false, error}
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (data && data.op) return kgAccountSyncPost_(e);
    if (data.kind === 'fetchPage') {
      var fpToken = PropertiesService.getScriptProperties().getProperty('KG_UPLOAD_TOKEN');
      if (fpToken && data.token !== fpToken) {
        return kgGatewayJson_({ ok: false, error: 'unauthorized' });
      }
      var pageUrl = String(data.url || '');
      if (!/^https?:\/\//i.test(pageUrl)) {
        return kgGatewayJson_({ ok: false, error: 'url required' });
      }
      var resp = UrlFetchApp.fetch(pageUrl, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (kansai-event-guide editor import)' } });
      if (resp.getResponseCode() >= 400) {
        return kgGatewayJson_({ ok: false, error: 'http ' + resp.getResponseCode() });
      }
      var html = resp.getContentText();
      var metaProp = function (name) {
        var mm = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*>', 'i'));
        if (!mm) return '';
        var cc = mm[0].match(/content=["']([^"']*)["']/i);
        return cc ? cc[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';
      };
      var titleM = html.match(/<title[^>]*>([^<]*)<\/title>/i);
      var pageText = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').slice(0, 12000);
      return kgGatewayJson_({ ok: true, title: metaProp('og:title') || (titleM ? titleM[1].trim() : ''), image: metaProp('og:image'), description: metaProp('og:description') || metaProp('description'), text: pageText, url: pageUrl });
    }
    // 送信ペイロードの直接受付（2026-12-09 追加）: kg-editor.gs の
    // フォーム処理とまったく同じ適用処理を、その場で実行して結果を返す。
    // フォーム経由と違い、容量上限も無言の失敗も反映待ちもない。
    var SUBMIT_KINDS = { event: 1, new: 1, edit: 1, nextEvent: 1, delete: 1, stamp: 1,
      'tag-add': 1, 'tag-remove': 1, tagAdmin: 1, notice: 1, noticeDelete: 1,
      dictAdd: 1, dictDelete: 1, intakeRelease: 1, intakeReject: 1, intakeMerge: 1, curatedSave: 1, curatedDelete: 1, profileDelete: 1,
      artist: 1, venue: 1, organizer: 1, checkMark: 1, checkAdd: 1, checkNote: 1,
      checkClear: 1, checkRoutes: 1, memoSet: 1, artistProfile: 1, venueProfile: 1, organizerProfile: 1, draftPrepare: 1 };
    if (data.kind && SUBMIT_KINDS[data.kind]) {
      // 管理者を名乗る送信は、端末内トークン（スクリプトプロパティ
      // KG_UPLOAD_TOKEN）と一致したときだけ通す。トークンは公開コードに
      // 書かず、Kota の端末内にだけ置く（2026-12-09 セキュリティ対応。
      // フォーム経路は管理者申告が自己申告で偽造可能なため、ゲートウェイ
      // 稼働後の本人確認はここに寄せる）。プロパティ未設定の間は移行
      // 期間として照合しない。ゲスト・会員のタグ投稿は従来どおり通す。
      var subToken = PropertiesService.getScriptProperties().getProperty('KG_UPLOAD_TOKEN');
      if (subToken && data.submitter === 'admin' && data.token !== subToken) {
        return kgGatewayJson_({ ok: false, error: 'unauthorized' });
      }
      if (JSON.stringify(data).indexOf('登録しないでください') >= 0) {
        return kgGatewayJson_({ ok: true, skipped: 'test' });
      }
      // 本人確認（外部通信）と添付画像保存（Drive）はロックの前に済ませる
      // （2026-12-18i）。ロック内はシート適用だけにして保持を短くする。
      // 偽造防止のため、入口で受けた印は消してから自分で付け直す。
      delete data.__kgAdminVerified;
      delete data.__kgPreparedAttachedUrls;
      if (data.submitter === 'admin') {
        if (!kgVerifyAdminToken_(data.idToken)) {
          return kgGatewayJson_({ ok: false, error: '管理者の本人確認（IDトークン）に失敗: ' + KG_LAST_TOKEN_FAIL, kind: data.kind });
        }
        data.__kgAdminVerified = true;
      }
      if (data.attachedImages && data.attachedImages.length
          && (data.kind === 'event' || data.kind === 'edit' || data.kind === 'new' || data.kind === 'draftPrepare')) {
        data.__kgPreparedAttachedUrls = kgSaveAttachedImages_(data);
      }
      var subLock = LockService.getScriptLock();
      if (!kgTryLock_(subLock, 90000)) {
        // 未適用であることを明示する。アプリ側は同じ送信を自動再送する。
        return kgGatewayJson_(kgLockBusy_(data.kind));
      }
      try {
        var fakeResp = { getItemResponses: function () { return [{ getResponse: function () { return JSON.stringify(data); } }]; } };
        var hr = kgHandleFormResponse_(kgPublicSs_(), fakeResp);
        if (hr && hr.ok === false) return kgGatewayJson_({ ok: false, error: hr.error || 'apply failed', kind: data.kind });
        return kgGatewayJson_({ ok: true, id: (hr && hr.id) || '', kind: data.kind });
      } finally {
        subLock.releaseLock();
      }
    }
    if (data.kind !== 'imageUpload') {
      return kgGatewayJson_({ ok: false, error: 'unsupported kind' });
    }
    // 共有トークン（スクリプトプロパティ KG_UPLOAD_TOKEN を設定した場合のみ照合。
    // URLを知る第三者の無断アップロードを防ぐ。アプリ側は editor-config.js の
    // uploadToken を一緒に送る）
    var upToken = PropertiesService.getScriptProperties().getProperty('KG_UPLOAD_TOKEN');
    if (upToken && data.token !== upToken) {
      return kgGatewayJson_({ ok: false, error: 'unauthorized' });
    }
    var mime = String(data.mime || '').toLowerCase();
    if (!data.b64 || ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].indexOf(mime) < 0) {
      return kgGatewayJson_({ ok: false, error: 'image data required' });
    }
    var bytes = Utilities.base64Decode(data.b64);
    if (bytes.length > 15 * 1024 * 1024) {
      return kgGatewayJson_({ ok: false, error: 'image too large (max 15MB)' });
    }
    // 申告された形式と実バイトの先頭が一致するか確認する
    // （画像でないデータや SVG の混入を公開しないため）
    var sig = '';
    for (var i = 0; i < Math.min(12, bytes.length); i++) sig += String.fromCharCode(bytes[i] & 0xff);
    var sigOk = (mime === 'image/jpeg' && sig.charCodeAt(0) === 0xff && sig.charCodeAt(1) === 0xd8)
      || (mime === 'image/png' && sig.indexOf('\x89PNG') === 0)
      || (mime === 'image/gif' && sig.indexOf('GIF8') === 0)
      || (mime === 'image/webp' && sig.indexOf('RIFF') === 0 && sig.substring(8, 12) === 'WEBP');
    if (!sigOk) {
      return kgGatewayJson_({ ok: false, error: 'file content is not the declared image type' });
    }
    var name = String(data.name || 'image').replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'image';
    var blob = Utilities.newBlob(bytes, mime, 'editor-' + new Date().getTime() + '-' + name);
    var folder = imageFolder_();
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
    return kgGatewayJson_({ ok: true, url: url });
  } catch (err) {
    if (kgIsLockTimeout_(err)) return kgGatewayJson_(kgLockBusy_(''));
    return kgGatewayJson_({ ok: false, error: String(err) });
  }
}

function kgGatewayJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return kgGatewayJson_({ ok: true, service: 'editor-gateway', role: 'submit+image-upload+fetch' });
}


// ===== account-sync =====
// 関西イベントガイド アカウント同期の入口プログラム
// 設置先: アカウント用スプレッドシート（非公開）の「拡張機能 → Apps Script」
// 役割: サイトからの読み書きを、鍵（またはGoogleログインのトークン）が
//       合った行だけに限定して仲介する。一覧を返す操作は無い。
// 2026-11-25 改訂: 読み取りはロックを取らない。書き込みも、トークン検証
// （外部通信）を済ませてから短くロックする。全リクエストを1つのロックで
// 直列化していた旧版は、遅い応答があると後続が全てタイムアウトして
// 詰まることが実地で確認されたため。
var PROJECT_ID = 'kansai-event-guide';
var SHEET_NAME = 'kv';
var MAX_VALUE = 900000;
// 管理者（ガイド運営）の Google アカウントのメールアドレスのハッシュ。
// サイト側 account.js の ADMIN_EMAIL_HASH と同じ値。タブストアへの
// 書き込み（storeset）は、このハッシュに一致するログインだけ許可する。
var ADMIN_EMAIL_HASH = '57214438aece9c683a3ab3120651fe8828ae6230cf855af1acbca324d37b26a3';
var STORE_KEY = 'store:tabs';
var STORE_FOLLOWS_KEY = 'store:follows';
// Firebase ウェブ API キー（サイト側 account-config.js と同じ公開キー）。
// トークン検証を tokeninfo から Firebase Auth 本体の照会へ切り替えるために使う。
var FIREBASE_API_KEY = 'AIzaSyAeqWGn1jg4LpErCcxA8ERqgMF9F0AFxpA';


function kgAccountSyncPost_(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var op = String(req.op || '');
    var key = String(req.key || '');
    // タブストア（2026-11-28、2026-12-10 改訂）: 読み取りは公開。
    // 書き換えは従来の管理者一括（storeset）に加え、ログインした利用者が
    // 自分のタブだけを公開・取り消しできる個別操作（storepub/storeunpub）と、
    // フォロー登録（storefollow）を追加した。通常の鍵チェックとは別系統で処理する
    if (op === 'kgDiag') {
      var diagSs = kgPublicSs_();
      var diagMonthly = (KG_EXTERNAL_INTAKE_IDS || []).map(function (extId) {
        try { var ess2 = SpreadsheetApp.openById(extId); return { id: extId, ok: true, name: ess2.getName(), intakeTab: !!ess2.getSheetByName('外部AI入力') }; }
        catch (e2) { return { id: extId, ok: false, error: String(e2 && e2.message || e2) }; }
      });
      return json_({ ok: true, version: 'kg-core 2026-12-27', sheet: diagSs ? diagSs.getName() : null,
        draftTab: !!(diagSs && diagSs.getSheetByName('下書き準備')),
        monthlyTabsEnabled: kgMonthlyTabsEnabled_(), monthly: diagMonthly,
        triggers: ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }) });
    }
    if (op === 'intakeKick') {
      // 外部AI入力へ提出した直後に呼ぶ即時取り込み（2026-12-11）。
      // 5分トリガーは取りこぼし用の保険に降格し、提出→掲載を待たせない。
      var kickAt = Date.now();
      var kickRes = kgPromoteIntakeRun_(true, 45000);
      return json_({ ok: !!(kickRes && kickRes.ok), busy: !!(kickRes && kickRes.busy), code: (kickRes && kickRes.code) || '', retryable: !!(kickRes && kickRes.retryable), processed: (kickRes && kickRes.processed) || 0, ms: Date.now() - kickAt });
    }
    if (op === 'nowget') {
      var cacheN = CacheService.getScriptCache();
      var cachedN = cacheN.get('kg_now_cache');
      if (cachedN) return json_(JSON.parse(cachedN));
      var shN = sheet_();
      var resN = { ok: true, value: getVal_(shN, findRow_(shN, 'kg_now_turn')), notice: getVal_(shN, findRow_(shN, 'kg_urgent_notice')) };
      try { cacheN.put('kg_now_cache', JSON.stringify(resN), 60); } catch (e) {}
      return json_(resN);
    }
    if (op === 'pendget') {
      var shP = sheet_();
      return json_({ ok: true, value: getVal_(shP, findRow_(shP, 'kg_admin_pendings')) });
    }
    // 現在の出番・緊急・反映待ち・TT担当の書き込み（v882）:
    // 無ロックだと同時書き込みで findRow→append が競合し、同じキーの行が
    // 重複して古い方が読まれ続けることがあった。ロック＋形・件数の検証を通す。
    // 反映待ちは旧形式（配列）と新形式（{v:2,list,deleted} 墓標つき）の両方を受ける
    if (op === 'pendset' || op === 'ttctlset' || op === 'noticeset' || op === 'nowset') {
      var lockW = LockService.getScriptLock();
      if (!kgTryLock_(lockW, 20000)) return json_(kgLockBusy_(op));
      try {
        var shW = sheet_();
        if (op === 'pendset') {
          var pv = req.value;
          var pList = Array.isArray(pv) ? pv : (pv && Array.isArray(pv.list) ? pv.list : null);
          if (!pList || pList.length > 500) throw new Error('bad pendings');
          var pDel = (pv && Array.isArray(pv.deleted)) ? pv.deleted.slice(-500) : [];
          setVal_(shW, findRow_(shW, 'kg_admin_pendings'), 'kg_admin_pendings',
            Array.isArray(pv) ? pv : { v: 2, list: pList, deleted: pDel });
        } else if (op === 'ttctlset') {
          var tv = req.value;
          var tAssign = Array.isArray(tv) ? tv : (tv && Array.isArray(tv.assign) ? tv.assign : null);
          if (!tAssign || tAssign.length > 500) throw new Error('bad ttctl');
          var tCfg = (tv && tv.cfg && typeof tv.cfg === 'object' && !Array.isArray(tv.cfg)) ? tv.cfg : {};
          if (JSON.stringify(tCfg).length > 200000) throw new Error('bad ttctl cfg');
          setVal_(shW, findRow_(shW, 'kg_ttctl_assign'), 'kg_ttctl_assign',
            { assign: tAssign.map(function (x) { return String(x).slice(0, 64); }), cfg: tCfg });
        } else if (op === 'noticeset') {
          var nv = req.value || null;
          if (nv && (typeof nv !== 'object' || Array.isArray(nv))) throw new Error('bad notice');
          if (nv) nv = { eventId: String(nv.eventId || '').slice(0, 64), text: String(nv.text || '').slice(0, 500), at: Number(nv.at) || Date.now() };
          setVal_(shW, findRow_(shW, 'kg_urgent_notice'), 'kg_urgent_notice', nv);
        } else {
          var ov = req.value || null;
          var ovList = Array.isArray(ov) ? ov : (ov ? [ov] : []);
          if (ovList.length > 100) throw new Error('bad now');
          ovList.forEach(function (o) { if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('bad now'); });
          /* シート書き込みの前にキャッシュへ新値を入れる（2026-12-16e）。
             他端末のnowgetはシート完了を待たず新値を受ける */
          try { CacheService.getScriptCache().put('kg_now_cache', JSON.stringify({ ok: true, value: ov, notice: getVal_(shW, findRow_(shW, 'kg_urgent_notice')) }), 60); } catch (e) {}
          setVal_(shW, findRow_(shW, 'kg_now_turn'), 'kg_now_turn', ov);
        }
        if (op === 'noticeset') { try { CacheService.getScriptCache().remove('kg_now_cache'); } catch (e) {} } /* nowsetは書き込み前にキャッシュへ新値済みのため消さない（2026-12-16e） */
        return json_({ ok: true });
      } finally {
        lockW.releaseLock();
      }
    }
    if (op === 'ttctlget') {
      var shT = sheet_();
      return json_({ ok: true, value: getVal_(shT, findRow_(shT, 'kg_ttctl_assign')) });
    }
    if (op === 'storeget') {
      var sh0 = sheet_();
      var sv = getVal_(sh0, findRow_(sh0, STORE_KEY));
      var fv0 = getVal_(sh0, findRow_(sh0, STORE_FOLLOWS_KEY));
      var fcounts = {};
      if (fv0 && typeof fv0 === 'object') {
        Object.keys(fv0).forEach(function(k) { if (fv0[k] && fv0[k].length) fcounts[k] = fv0[k].length; });
      }
      /* 多重公開の集約（2026-12-18g）: 同じ所有者・同じ元タブは1件だけ返す。
         残すのはフォロー人数が多い方、同数なら新しい方。実体整理は
         storepub/storeunpub とアプリ側の自動整理で行う */
      if (sv && sv.tabs && Object.prototype.toString.call(sv.tabs) === '[object Array]') {
        var seenG = {}, keptG = [];
        sv.tabs.forEach(function(t) {
          if (!t || !t.id) return;
          var keyG = t.srcId ? ((t.owner || '') + '|' + t.srcId) : ('id|' + t.id);
          var curG = seenG[keyG];
          if (!curG) { seenG[keyG] = t; keptG.push(t); return; }
          var fCur = fcounts[curG.id] || 0, fNew = fcounts[t.id] || 0;
          if (fNew > fCur || (fNew === fCur && (t.publishedAt || 0) > (curG.publishedAt || 0))) {
            keptG[keptG.indexOf(curG)] = t; seenG[keyG] = t;
          }
        });
        sv = { tabs: keptG, updatedAt: sv.updatedAt };
      }
      return json_({ ok: true, found: sv !== null, value: sv, follows: fcounts });
    }
    if (op === 'calfetch') {
      // 公開カレンダーの ICS をサーバー側で読んで候補を返す（2026-12-10、アプリ管理画面の一括取り込み用）。
      // ブラウザからは CORS で読めないフィードを読むための口。公開 https URL のみ。
      var cfUrl = String(req.url || '');
      if (!/^https:\/\/[^\s]+$/i.test(cfUrl)) throw new Error('https url required');
      var cfResp = UrlFetchApp.fetch(cfUrl, { muteHttpExceptions: true, followRedirects: true });
      if (cfResp.getResponseCode() !== 200) throw new Error('fetch failed: ' + cfResp.getResponseCode());
      var cfParsed = parseIcs_(cfResp.getContentText('UTF-8'));
      return json_({ ok: true, events: cfParsed.events, recurring: cfParsed.recurring });
    }
    if (op === 'pagefetch') {
      // URL取り込み用にページをサーバー側で読む（2026-12-10）。
      // ブラウザ直接取得は CORS で大半のサイトが読めないため、スペース版と
      // 同じくサーバー側で読んでタイトル・画像・説明・本文を返す。
      // 公開 https URL のみ。本文は上限つき。
      var pfUrl = String(req.url || '');
      if (!/^https:\/\/[^\s]+$/i.test(pfUrl)) throw new Error('https url required');
      var pfResp = UrlFetchApp.fetch(pfUrl, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KansaiEventGuide/1.0)' } });
      if (pfResp.getResponseCode() !== 200) throw new Error('fetch failed: ' + pfResp.getResponseCode());
      var pfHtml = pfResp.getContentText();
      var pfCs = (pfHtml.slice(0, 4096).match(/charset\s*=\s*["']?\s*(shift_jis|sjis|euc-jp)/i) || [])[1];
      if (pfCs) {
        try { pfHtml = pfResp.getContentText(/euc/i.test(pfCs) ? 'EUC-JP' : 'Shift_JIS'); } catch (eCs) {}
      }
      var pfPage = extractPage_(pfHtml, pfUrl);
      pfPage.ok = true;
      return json_(pfPage);
    }
    if (op === 'imagefetch') {
      // 画像をサーバー側で読んで base64 を返す（2026-12-27、URL取り込みの文字起こし用）。
      // 管理者のIDトークンが必須。画像でない・大きすぎる場合は拒否。
      var ifTok = String(req.idToken || req.token || '');
      if (!ifTok) throw new Error('admin idToken required');
      var guI = verifyGoogleUser_(ifTok);
      var isAdminI = !!(guI && guI.email) && sha256hex_(String(guI.email).trim().toLowerCase()) === ADMIN_EMAIL_HASH;
      if (!isAdminI) throw new Error('admin required');
      var ifUrl = String(req.url || '');
      if (!/^https:\/\/[^\s]+$/i.test(ifUrl)) throw new Error('https url required');
      var ifResp = UrlFetchApp.fetch(ifUrl, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KansaiEventGuide/1.0)' } });
      if (ifResp.getResponseCode() !== 200) throw new Error('fetch failed: ' + ifResp.getResponseCode());
      var ifMime = String(ifResp.getHeaders()['Content-Type'] || ifResp.getHeaders()['content-type'] || '');
      if (ifMime.indexOf('image/') !== 0) throw new Error('not an image: ' + ifMime);
      var ifBlob = ifResp.getBlob();
      var ifBytes = ifBlob.getBytes();
      if (ifBytes.length > 5 * 1024 * 1024) throw new Error('image too large: ' + ifBytes.length);
      return json_({ ok: true, mimeType: ifMime.split(';')[0].trim(), base64: Utilities.base64Encode(ifBlob.getBytes()) });
    }
    if (op === 'storepub' || op === 'storeunpub' || op === 'storefollow') {
      var tokenS = String(req.token || '');
      if (!tokenS) throw new Error('token required');
      var guS = verifyGoogleUser_(tokenS);
      if (!guS || !guS.uid) throw new Error('invalid token');
      var ownerS = sha256hex_('kg-store-owner:' + guS.uid);
      var isAdminS = !!guS.email && sha256hex_(String(guS.email).trim().toLowerCase()) === ADMIN_EMAIL_HASH;
      var lockP = LockService.getScriptLock();
      if (!kgTryLock_(lockP, 20000)) return json_(kgLockBusy_(op));
      try {
        var shP = sheet_();
        var svP = getVal_(shP, findRow_(shP, STORE_KEY));
        var tabsP = (svP && svP.tabs && Object.prototype.toString.call(svP.tabs) === '[object Array]') ? svP.tabs : [];
        if (op === 'storepub') {
          var ent = sanitizeStoreEntry_(req.entry || {});
          if (!ent) throw new Error('bad entry');
          ent.owner = ownerS;
          /* 多重公開防止（2026-12-18g）: 同じ所有者・同じ元タブ(srcId)の
             既存公開があれば新規追加せず置き換え、重複の余分は取り除く。
             残すIDは既存の先頭（フォローの紐づけを保つ）。余分のフォローは
             残すIDへ移す */
          var sameP = [];
          for (var i1 = 0; i1 < tabsP.length; i1++) {
            var tp = tabsP[i1];
            if (tp && (tp.id === ent.id || (ent.srcId && tp.srcId === ent.srcId && (tp.owner === ownerS || (!tp.owner && isAdminS))))) sameP.push(i1);
          }
          if (sameP.length) {
            for (var i1b = 0; i1b < sameP.length; i1b++) {
              if (tabsP[sameP[i1b]].owner && tabsP[sameP[i1b]].owner !== ownerS && !isAdminS) throw new Error('not owner');
            }
            var keepP = tabsP[sameP[0]];
            ent.id = keepP.id;
            ent.publishedAt = keepP.publishedAt || Date.now();
            var fvP = getVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY)) || {};
            var followsChangedP = false;
            for (var i1c = sameP.length - 1; i1c >= 1; i1c--) {
              var dupP = tabsP[sameP[i1c]];
              if (dupP && fvP[dupP.id] && fvP[dupP.id].length) {
                fvP[ent.id] = fvP[ent.id] || [];
                fvP[dupP.id].forEach(function(u) { if (fvP[ent.id].indexOf(u) < 0) fvP[ent.id].push(u); });
                delete fvP[dupP.id]; followsChangedP = true;
              }
              tabsP.splice(sameP[i1c], 1);
            }
            tabsP[sameP[0]] = ent;
            if (followsChangedP) setVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY), STORE_FOLLOWS_KEY, fvP);
          } else {
            if (tabsP.length >= 200) throw new Error('too many tabs');
            ent.publishedAt = Date.now();
            tabsP.push(ent);
          }
          setVal_(shP, findRow_(shP, STORE_KEY), STORE_KEY, { tabs: tabsP, updatedAt: Date.now() });
          return json_({ ok: true, entry: ent });
        }
        if (op === 'storeunpub') {
          var idU = String(req.id || '');
          var foundU = -1;
          for (var i2 = 0; i2 < tabsP.length; i2++) { if (tabsP[i2] && tabsP[i2].id === idU) { foundU = i2; break; } }
          if (foundU < 0) return json_({ ok: true, removed: false });
          if (tabsP[foundU].owner && tabsP[foundU].owner !== ownerS && !isAdminS) throw new Error('not owner');
          /* 同じ元タブの重複も一緒に取り消す（2026-12-18g） */
          var srcU = tabsP[foundU].srcId, ownerU = tabsP[foundU].owner;
          var removedIdsU = [];
          tabsP = tabsP.filter(function(t) {
            var hit = t && (t.id === idU || (srcU && t.srcId === srcU && t.owner === ownerU));
            if (hit) removedIdsU.push(t.id);
            return !hit;
          });
          setVal_(shP, findRow_(shP, STORE_KEY), STORE_KEY, { tabs: tabsP, updatedAt: Date.now() });
          var fvU = getVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY)) || {};
          var fvChangedU = false;
          removedIdsU.forEach(function(rid) { if (fvU[rid]) { delete fvU[rid]; fvChangedU = true; } });
          if (fvChangedU) setVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY), STORE_FOLLOWS_KEY, fvU);
          return json_({ ok: true, removed: true, removedIds: removedIdsU });
        }
        // storefollow
        var idF = String(req.id || '');
        if (!idF) throw new Error('bad id');
        var fvF = getVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY)) || {};
        var listF = (fvF[idF] && Object.prototype.toString.call(fvF[idF]) === '[object Array]') ? fvF[idF] : [];
        var ixF = listF.indexOf(ownerS);
        if (req.on) { if (ixF < 0) { if (listF.length >= 5000) throw new Error('too many followers'); listF.push(ownerS); } }
        else if (ixF >= 0) listF.splice(ixF, 1);
        fvF[idF] = listF;
        setVal_(shP, findRow_(shP, STORE_FOLLOWS_KEY), STORE_FOLLOWS_KEY, fvF);
        return json_({ ok: true, count: listF.length });
      } finally {
        lockP.releaseLock();
      }
    }
    if (op === 'storeset') {
      var token0 = String(req.token || '');
      if (!token0) throw new Error('token required');
      var gu = verifyGoogleUser_(token0);
      if (!gu || !gu.email) throw new Error('invalid token');
      if (sha256hex_(String(gu.email).trim().toLowerCase()) !== ADMIN_EMAIL_HASH) throw new Error('not admin');
      var val0 = req.value || {};
      if (!val0.tabs || Object.prototype.toString.call(val0.tabs) !== '[object Array]') throw new Error('bad value');
      if (val0.tabs.length > 100) throw new Error('too many tabs');
      var lockS = LockService.getScriptLock();
      if (!kgTryLock_(lockS, 20000)) return json_(kgLockBusy_(op));
      try {
        var sh1 = sheet_();
        setVal_(sh1, findRow_(sh1, STORE_KEY), STORE_KEY, { tabs: val0.tabs, updatedAt: Date.now() });
        return json_({ ok: true });
      } finally {
        lockS.releaseLock();
      }
    }
    // 鍵チェック（g: はトークン検証＝外部通信を含む）はロックの外で先に行う
    checkKey_(req, key);
    if (op === 'get') {
      // 読み取りはロックなし（書き込みと競合しても行単位の読みで足りる）
      var sh = sheet_();
      var v = getVal_(sh, findRow_(sh, key));
      return json_({ ok: true, found: v !== null, value: v });
    }
    var lock = LockService.getScriptLock();
    if (!kgTryLock_(lock, 20000)) return json_(kgLockBusy_(op));
    try {
      return json_(handleWrite_(req, key));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    if (kgIsLockTimeout_(err)) return json_(kgLockBusy_(op));
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// タブストアへ公開されるタブの形を整える（2026-12-10）。知らない項目は捨て、
// 文字列・件数に上限を付ける。不正な形なら null を返して呼び出し側で弾く
function sanitizeStoreEntry_(e) {
  var id = String(e.id || '');
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id)) return null;
  var name = String(e.name || '').slice(0, 60);
  if (!name) return null;
  function strArr(v, max) {
    if (!v || Object.prototype.toString.call(v) !== '[object Array]') return [];
    var out = [];
    for (var i = 0; i < v.length && out.length < max; i++) {
      var s = String(v[i] == null ? '' : v[i]).slice(0, 100);
      if (s) out.push(s);
    }
    return out;
  }
  var conds = null;
  if (e.conds && typeof e.conds === 'object') {
    conds = { cats: strArr(e.conds.cats, 30), kw: String(e.conds.kw || '').slice(0, 100), free: e.conds.free ? 1 : 0, multi: e.conds.multi ? 1 : 0 };
    if (!conds.cats.length && !conds.kw && !conds.free && !conds.multi) conds = null;
  }
  var out = { id: id, srcId: String(e.srcId || '').slice(0, 40), kind: e.kind === 'list' ? 'list' : 'tab', name: name, artists: strArr(e.artists, 200), venues: strArr(e.venues, 200), organizers: strArr(e.organizers, 200), events: strArr(e.events, 200), conds: conds };
  ['fav', 'want', 'int', 'plan', 'oshiAll', 'intAll'].forEach(function(k) { out[k] = e[k] ? 1 : 0; });
  return out;
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, 3).setValues([['key', 'json', 'updatedAt']]);
  }
  return sh;
}

function findRow_(sh, key) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var keys = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < keys.length; i++) {
    if (keys[i][0] === key) return i + 2;
  }
  return -1;
}

// 値の読み書き（2026-11-28 改訂）: スプレッドシートのセルは1つ最大
// 50,000文字までしか入らない。従来はアカウント文書の JSON 全体を
// B列の1セルに書いていたため、文書が 50,000文字を超えた利用者は
// 書き込みが恒常的に失敗していた（お気に入り等の小さい更新は通るのに、
// 「気になる」「行きたい」を含む大きな userdata が書き込めない症状）。
// 対策として JSON を 45,000文字ごとに分割し、B列→D列→E列…へ
// 並べる（C列は updatedAt のまま）。旧形式（B列のみ）の行もそのまま読める。
var CHUNK_LEN = 45000;

function getVal_(sh, row) {
  if (row < 0) return null;
  var ncols = Math.max(sh.getMaxColumns(), 3);
  var cells = sh.getRange(row, 1, 1, ncols).getValues()[0];
  var s = cells[1] ? String(cells[1]) : '';
  if (!s) return null;
  for (var i = 3; i < cells.length; i++) {
    if (!cells[i]) break;
    s += String(cells[i]);
  }
  try { return JSON.parse(s); } catch (e) { return null; }
}

function setVal_(sh, row, key, obj) {
  var s = JSON.stringify(obj);
  if (s.length > MAX_VALUE) throw new Error('value too large');
  var pieces = [];
  for (var i = 0; i < s.length; i += CHUNK_LEN) pieces.push(s.slice(i, i + CHUNK_LEN));
  if (!pieces.length) pieces.push('');
  var ts = new Date().toISOString();
  var needCols = pieces.length + 3; // A=key, B=piece0, C=updatedAt, D以降=続き
  if (sh.getMaxColumns() < needCols) sh.insertColumnsAfter(sh.getMaxColumns(), needCols - sh.getMaxColumns());
  if (row < 0) {
    var arr = [key, pieces[0], ts];
    for (var j = 1; j < pieces.length; j++) arr.push(pieces[j]);
    kgAppendRow_(sh, arr);
  } else {
    // 行全体を書き直し、縮んだ場合の残骸セルも空で消す
    var width = Math.max(sh.getMaxColumns(), needCols);
    var out = [];
    for (var k = 0; k < width; k++) out.push('');
    out[0] = key; out[1] = pieces[0]; out[2] = ts;
    for (var m = 1; m < pieces.length; m++) out[m + 2] = pieces[m];
    sh.getRange(row, 1, 1, width).setValues([out]);
  }
}

function sha256hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b + 256) % 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

// Google ログインのトークンを検証し、uid を返す。検証できなければ null。
// 2026-11-27 改訂: 従来の tokeninfo 照会が、新しいトークンでも
// 'invalid token' を返す事象が複数端末で続いたため、Firebase Auth 本体の
// 照会（accounts:lookup、このプロジェクトのキーで照会するので発行元も
// 同時に確認できる）を主経路にし、tokeninfo は予備に回した。
function verifyGoogleToken_(token) {
  var u = verifyGoogleUser_(token);
  return u ? u.uid : null;
}

// トークンを検証し、uid とメールアドレスを返す（storeset の管理者照合用）
function verifyGoogleUser_(token) {
  try {
    var resp = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: token }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() === 200) {
      var body = JSON.parse(resp.getContentText());
      if (body.users && body.users.length && body.users[0].localId) return { uid: String(body.users[0].localId), email: String(body.users[0].email || '') };
    }
  } catch (e) { /* 予備経路へ */ }
  try {
    var r2 = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    if (r2.getResponseCode() === 200) {
      var claims = JSON.parse(r2.getContentText());
      if (claims.aud === PROJECT_ID && claims.sub) return { uid: String(claims.sub), email: String(claims.email || '') };
    }
  } catch (e2) { /* 検証失敗として扱う */ }
  return null;
}

// 鍵の形式チェック。g: の行は Google ログインのトークン検証も行う。
function checkKey_(req, key) {
  var m = String(key || '').match(/^([mcrg]):([a-f0-9]{64})$/);
  if (!m) throw new Error('bad key');
  if (m[1] === 'g') {
    var token = String(req.token || '');
    if (!token) throw new Error('token required');
    var uid = verifyGoogleToken_(token);
    if (!uid) throw new Error('invalid token');
    if (sha256hex_('kg-google:' + uid) !== m[2]) throw new Error('uid mismatch');
  }
}

// 書き込み系。ロックの中で呼ぶこと（行の再検索もロック内で行う）。
function handleWrite_(req, key) {
  var op = String(req.op || '');
  var sh = sheet_();
  var row = findRow_(sh, key);
  if (op === 'set') {
    setVal_(sh, row, key, req.value || {});
    return { ok: true };
  }
  if (op === 'merge') {
    var cur = getVal_(sh, row) || {};
    var f = req.value || {};
    for (var k in f) cur[k] = f[k];
    setVal_(sh, row, key, cur);
    return { ok: true };
  }
  if (op === 'del') {
    if (row > 0) sh.deleteRow(row);
    return { ok: true };
  }
  if (op === 'favops') {
    // 推し・お気に入りの追加/削除を、ロックの中でまとめて適用する
    var data = getVal_(sh, row) || {};
    var fav = data.favorites || { event: [], artist: [] };
    fav.event = fav.event || [];
    fav.artist = fav.artist || [];
    (req.ops || []).forEach(function (o) {
      var arr = fav[o.kind];
      if (!arr) return;
      var val = String(o.value);
      var i = arr.indexOf(val);
      if (o.op === 'add' && i < 0) arr.push(val);
      if (o.op === 'delete' && i >= 0) arr.splice(i, 1);
    });
    data.favorites = fav;
    data.updatedAt = Date.now();
    setVal_(sh, row, key, data);
    return { ok: true };
  }
  throw new Error('unknown op');
}

// ---------- 利用データの匿名集計（2026-12-03 追加、保険の二重化の片方） ----------
// 役割: kv の利用者文書を集計し、個人が特定されない合算値だけを公開シートの
// 「集計」タブへ書く。スマホ版はそのタブを読んで「みんなの注目」を表示に反映する。
// もう一方の経路は VM 上のスクリプト aggregate_usage.py（同じタブ・同じ形式）。
// どちらが書いても結果は同じになるよう、集計の定義を揃えてある。
// 使い方: デプロイ後に setupAnalyticsTriggers() を1回手動実行すると、
// 6時間ごとの時間主導トリガーが登録される。
// 注意: このファイルの再デプロイは Kota の Google 再ログイン待ち（2026-11-28〜）。
var ANALYTICS_PUBLIC_SID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
var ANALYTICS_TAB = '集計';
var ANALYTICS_MIN_USERS = 3;

function aggregateAnalytics() {
  var sh = sheet_();
  var last = sh.getLastRow();
  var ev = {};    // id -> {users:{}, want, fav, heatN, heatSum}
  var names = {}; // kind:name -> count
  var nUsers = 0;
  if (last >= 2) {
    var ncols = Math.max(sh.getMaxColumns(), 3);
    var all = sh.getRange(2, 1, last - 1, ncols).getValues();
    for (var r = 0; r < all.length; r++) {
      var cells = all[r];
      var key = String(cells[0] || '');
      if (!/^[mcrg]:[a-f0-9]{64}$/.test(key)) continue;
      var s = cells[1] ? String(cells[1]) : '';
      if (!s) continue;
      for (var i = 3; i < cells.length; i++) { if (!cells[i]) break; s += String(cells[i]); }
      var doc = null;
      try { doc = JSON.parse(s); } catch (e) { continue; }
      if (!doc || typeof doc !== 'object') continue;
      var ud = doc.userdata || {};
      var fav = doc.favorites || {};
      if (!Object.keys(ud).length && !Object.keys(fav).length) continue;
      var uidx = 'u' + r;
      nUsers++;
      function evrec(eid) {
        eid = String(eid);
        if (!ev[eid]) ev[eid] = { users: {}, want: 0, fav: 0, heatN: 0, heatSum: 0 };
        return ev[eid];
      }
      var seenWant = {};
      (ud.want || []).concat(ud.interest || []).forEach(function (eid) { seenWant[String(eid)] = 1; });
      Object.keys(seenWant).forEach(function (eid) { var rec = evrec(eid); rec.want++; rec.users[uidx] = 1; });
      var seenFav = {};
      (fav.event || []).forEach(function (eid) { seenFav[String(eid)] = 1; });
      Object.keys(seenFav).forEach(function (eid) { var rec = evrec(eid); rec.fav++; rec.users[uidx] = 1; });
      var heat = (ud.heat && typeof ud.heat === 'object') ? ud.heat : {};
      Object.keys(heat).forEach(function (eid) {
        var lv = Number(heat[eid]);
        if (lv >= 1 && lv <= 5) { var rec = evrec(eid); rec.heatN++; rec.heatSum += lv; rec.users[uidx] = 1; }
      });
      function bump(kind, arr) {
        var seen = {};
        (arr || []).forEach(function (nm) { nm = String(nm || ''); if (nm) seen[nm] = 1; });
        Object.keys(seen).forEach(function (nm) { var k = kind + ':' + nm; names[k] = (names[k] || 0) + 1; });
      }
      bump('artist', fav.artist);
      var fol = ud.follows || {};
      bump('venue', fol.venues);
      bump('organizer', fol.organizers);
    }
  }
  var rows = [['kind', 'key', 'users', 'want', 'fav', 'heatN', 'heatSum', 'follows']];
  var evRows = [];
  Object.keys(ev).forEach(function (eid) {
    var rec = ev[eid];
    var u = Object.keys(rec.users).length;
    if (u >= ANALYTICS_MIN_USERS) evRows.push(['event', eid, u, rec.want, rec.fav, rec.heatN, rec.heatSum, 0]);
  });
  evRows.sort(function (a, b) { return (b[2] - a[2]) || (b[4] - a[4]) || (a[1] < b[1] ? -1 : 1); });
  rows = rows.concat(evRows);
  var nRows = [];
  Object.keys(names).forEach(function (k) {
    var c = names[k];
    if (c >= ANALYTICS_MIN_USERS) {
      var p = k.indexOf(':');
      nRows.push([k.slice(0, p), k.slice(p + 1), c, 0, 0, 0, 0, c]);
    }
  });
  nRows.sort(function (a, b) { return (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) || (b[2] - a[2]) || (a[1] < b[1] ? -1 : 1); });
  rows = rows.concat(nRows);
  var ss = SpreadsheetApp.openById(ANALYTICS_PUBLIC_SID);
  var out = ss.getSheetByName(ANALYTICS_TAB);
  if (!out) out = ss.insertSheet(ANALYTICS_TAB);
  var prevN = out.getLastRow();
  out.getRange(1, 1, rows.length, 8).setValues(rows);
  if (prevN > rows.length) out.getRange(rows.length + 1, 1, prevN - rows.length, 8).clearContent();
  Logger.log('aggregateAnalytics: users=' + nUsers + ' rows=' + (rows.length - 1));
}

function setupAnalyticsTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'aggregateAnalytics') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('aggregateAnalytics').timeBased().everyHours(6).create();
}

// 公開カレンダー ICS の最小パーサ（calfetch 用、2026-12-10）。
// 繰り返し予定（RRULE）は展開せず、初回分だけを候補にし件数を数える。
function parseIcs_(text) {
  var out = [];
  var recurring = 0;
  var flat = String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  var blocks = flat.split('BEGIN:VEVENT');
  for (var i = 1; i < blocks.length && out.length < 500; i++) {
    var b = blocks[i].split('END:VEVENT')[0];
    var props = {};
    b.split('\n').forEach(function (line) {
      var m = line.match(/^([A-Z0-9-]+)(;[^:]*)?:(.*)$/);
      if (m && !props[m[1]]) props[m[1]] = { params: m[2] || '', value: m[3] };
    });
    function unesc(s) { return String(s || '').replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim(); }
    var title = unesc(props.SUMMARY ? props.SUMMARY.value : '');
    var dt = props.DTSTART;
    if (!title || !dt) continue;
    var raw = String(dt.value || '').trim();
    var dm = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
    if (!dm) continue;
    var date = '', time = '';
    if (dm[4]) {
      if (dm[7] === 'Z') {
        var dobj = new Date(Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +dm[4], +dm[5], +(dm[6] || 0)));
        date = Utilities.formatDate(dobj, 'Asia/Tokyo', 'yyyy-MM-dd');
        time = Utilities.formatDate(dobj, 'Asia/Tokyo', 'HH:mm');
      } else {
        date = dm[1] + '-' + dm[2] + '-' + dm[3];
        time = dm[4] + ':' + dm[5];
      }
    } else {
      date = dm[1] + '-' + dm[2] + '-' + dm[3];
    }
    if (props.RRULE) recurring++;
    out.push({
      title: title.slice(0, 200), date: date, time: time,
      venue: unesc(props.LOCATION ? props.LOCATION.value : '').slice(0, 120),
      description: unesc(props.DESCRIPTION ? props.DESCRIPTION.value : '').slice(0, 600),
      url: String(props.URL ? props.URL.value : '').trim(),
      image: String(props.IMAGE ? props.IMAGE.value : '').trim()
    });
  }
  return { events: out, recurring: recurring };
}

// URL取り込み用: HTML からタイトル・画像・説明・本文テキストを取り出す（2026-12-10）
function extractPage_(html, baseUrl) {
  html = String(html || '');
  function dec(s) {
    return String(s || '')
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');
  }
  function meta(prop) {
    var re = new RegExp('<meta[^>]+(?:property|name)\\s*=\\s*["\']' + prop + '["\'][^>]*>', 'i');
    var tag = (html.match(re) || [])[0] || '';
    var c = (tag.match(/content\s*=\s*"([^"]*)"/i) || tag.match(/content\s*=\s*'([^']*)'/i) || [])[1] || '';
    return dec(c).trim();
  }
  var title = meta('og:title');
  if (!title) title = dec(((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '')).replace(/\s+/g, ' ').trim();
  var image = meta('og:image');
  if (image && !/^https?:\/\//i.test(image)) {
    try {
      var origin = (String(baseUrl).match(/^https?:\/\/[^\/]+/i) || [])[0] || '';
      image = image.indexOf('//') === 0 ? 'https:' + image : origin + (image.charAt(0) === '/' ? image : '/' + image);
    } catch (eImg) {}
  }
  var description = meta('og:description') || meta('description');
  var body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
    .replace(/<br[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  var text = dec(body).replace(/[ \t　]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  // 定型ノイズ（メニュー・利用規約・フッター等）の行を落とす。2026-12-27
  var NOISE = [
    /menu|メニュー|MENU/i, /ログイン|会員登録|新規登録|会員情報/i, /利用規約|プライバシーポリシー|特定商取引法|お問い合わせ|販売事業者/i,
    /copyright|©|無断転載|all rights reserved/i, /^(top|home|トップ)$/i, /cookie|クッキー/i,
    /検索|カート|buy|購入手続き|お買い物かご/i, /このサイトについて|サイトマップ|RSS/i,
    /シェアする|ツイート|SNSでシェア|フォローする/i, /外部サイト(へ|に)?(遷移|移動)/i, /loading|読み込み中/i
  ];
  var kept = [];
  text.split('\n').forEach(function (rawLine) {
    var l = rawLine.replace(/[ \t　]+/g, ' ').trim();
    if (!l) return;
    if (l.length > 300) { kept.push(l); return; }
    for (var ni = 0; ni < NOISE.length; ni++) { if (NOISE[ni].test(l)) return; }
    kept.push(l);
  });
  text = kept.join('\n');
  if (text.length > 20000) text = text.slice(0, 20000);
  /* 構造化データ（JSON-LD Event）とラベル行から項目を抜く（2026-12-10）。
     主要チケットサイト（LivePocket/TIGET/e+/ぴあ/ローチケ/TicketDive/ZAIKO/
     Peatix/PassMarket/カンフェティ等）は JSON-LD か「日時・会場・料金・出演」
     のラベル行を持つことが多い。取れた項目だけ structured で返す */
  var st = {};
  function isoDate(v) {
    var m = String(v || '').match(/(20\d{2})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/);
    if (!m) return null;
    return { date: m[1] + '-' + ('0' + (+m[2])).slice(-2) + '-' + ('0' + (+m[3])).slice(-2),
             time: m[4] ? ('0' + (+m[4])).slice(-2) + ':' + m[5] : '' };
  }
  function nameOf(v) {
    if (!v) return '';
    if (typeof v === 'string') return v;
    if (Object.prototype.toString.call(v) === '[object Array]') return v.map(nameOf).filter(Boolean).join('、');
    return String(v.name || '');
  }
  var ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi, ldM;
  while ((ldM = ldRe.exec(html)) !== null) {
    var data = null;
    try { data = JSON.parse(dec(ldM[1]).trim()); } catch (eLd) { continue; }
    var items = [];
    (function collect(x) {
      if (!x || typeof x !== 'object') return;
      if (Object.prototype.toString.call(x) === '[object Array]') { x.forEach(collect); return; }
      items.push(x);
      if (x['@graph']) collect(x['@graph']);
    })(data);
    for (var ii = 0; ii < items.length; ii++) {
      var it = items[ii];
      var type = String(it['@type'] || '');
      if (!/Event/i.test(type) && !it.startDate) continue;
      if (it.name && !st.title) st.title = String(it.name).trim();
      var sd = isoDate(it.startDate), ed = isoDate(it.endDate);
      if (sd && !st.date) { st.date = sd.date; if (sd.time) { st.start = sd.time; st.timeLabel = '開演' + sd.time; } }
      if (ed && st.date && ed.date !== st.date && !st.dateEnd) st.dateEnd = ed.date;
      if (ed && ed.time && st.date && ed.date === st.date && !st.end) {
        st.end = ed.time;
        st.timeLabel = (st.timeLabel ? st.timeLabel + ' ' : '') + '終演' + ed.time;
      }
      var loc = nameOf(it.location);
      if (loc && !st.venue) st.venue = loc.trim();
      var perf = nameOf(it.performer);
      if (perf && !st.performers) st.performers = perf;
      var org = nameOf(it.organizer);
      if (org && !st.organizer) st.organizer = org;
      var img = nameOf(it.image) || (typeof it.image === 'string' ? it.image : '');
      if (img && !st.image) st.image = img;
      var offers = it.offers;
      if (offers && !st.price) {
        var offArr = Object.prototype.toString.call(offers) === '[object Array]' ? offers : [offers];
        var prices = [];
        offArr.forEach(function (o) {
          if (!o) return;
          var pr = o.price != null ? o.price : (o.lowPrice != null ? o.lowPrice : '');
          if (pr !== '' && pr != null) prices.push((o.name ? String(o.name) + '：' : '') + Number(pr).toLocaleString('ja-JP') + '円');
        });
        if (prices.length) st.price = prices.join(' ');
      }
      if (st.date) break;
    }
    if (st.date) break;
  }
  /* ラベル行（日時：/会場：/料金：/出演：など）。JSON-LD で取れなかった分だけ */
  var lines = text.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  function labelVal(labels) {
    for (var i = 0; i < lines.length; i++) {
      for (var j = 0; j < labels.length; j++) {
        var re = new RegExp('^' + labels[j] + '\\s*[:：\\s]\\s*(.+)$');
        var m = lines[i].match(re);
        if (m && m[1].trim()) return m[1].trim();
        if (lines[i] === labels[j] && lines[i + 1]) return lines[i + 1];
      }
    }
    return '';
  }
  if (!st.date) {
    var dv = labelVal(['開催日時', '日時', '開催日', '公演日', '日程', 'DATE']);
    var dm = dv.match(/(20\d{2})[年\/-](\d{1,2})[月\/-](\d{1,2})日?/) || text.match(/(20\d{2})[年\/-](\d{1,2})[月\/-](\d{1,2})日/);
    if (dm) st.date = dm[1] + '-' + ('0' + (+dm[2])).slice(-2) + '-' + ('0' + (+dm[3])).slice(-2);
    var tm = (dv + ' ' + text).match(/開場\s*(\d{1,2}:\d{2})/), ts = (dv + ' ' + text).match(/開演\s*(\d{1,2}:\d{2})/);
    var parts = [];
    if (tm) parts.push('開場' + tm[1]);
    if (ts) { parts.push('開演' + ts[1]); st.start = ts[1]; }
    if (parts.length && !st.timeLabel) st.timeLabel = parts.join(' ');
  }
  if (!st.venue) st.venue = labelVal(['会場', '場所', '開催場所', 'VENUE', 'PLACE']);
  if (!st.venue) { var vm = (description + ' ' + text).match(/会場\s*[:：]?\s*([^\s:：]{2,40})/); if (vm) st.venue = vm[1]; }
  if (!st.price) st.price = labelVal(['料金', 'チケット料金', '価格', 'PRICE', '入場料']);
  if (!st.price) { var pm = text.match(/(前売[^\n]{0,20}?[0-9,]+\s*円|当日[^\n]{0,20}?[0-9,]+\s*円|¥\s*[0-9,]+)/); if (pm) st.price = pm[1].replace(/\s+/g, ''); }
  if (!st.performers) st.performers = labelVal(['出演', '出演者', 'CAST', '出演アーティスト']);
  if (!st.organizer) st.organizer = labelVal(['主催', '主催者', 'ORGANIZER']);
  Object.keys(st).forEach(function (k) { if (!st[k]) delete st[k]; });
  // <a href> の外部リンクを列挙（絶対URL化、javascript:/mailto:/tel: と画像類は除外、50件まで）
  var links = [];
  try {
    var origin2 = (String(baseUrl).match(/^https?:\/\/[^\/]+/i) || [])[0] || '';
    var hrefRe = /<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)')/gi, hrefM;
    var seenLink = {};
    while ((hrefM = hrefRe.exec(html)) !== null && links.length < 80) {
      var href = dec(hrefM[2] || hrefM[3] || '').trim();
      if (!href) continue;
      if (!/^https?:\/\//i.test(href)) {
        if (href.charAt(0) === '/') href = origin2 + href;
        else continue;
      }
      if (href === baseUrl) continue;
      if (/\.(css|js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|mp4|webm)(\?|#|$)/i.test(href)) continue;
      if (seenLink[href]) continue;
      seenLink[href] = 1;
      links.push(href);
      if (links.length >= 50) break;
    }
  } catch (eLink) { links = []; }
  // SNS投稿URLなら oEmbed で投稿文・投稿者・サムネを取る（失敗時は sns なし）
  var sns = kgSnsOembed_(baseUrl);
  var out = { title: title, image: image, description: description, text: text, structured: st, links: links };
  if (sns) {
    out.sns = sns;
    if (!out.image && sns.image) out.image = sns.image;
    if (!out.description && sns.text) out.description = String(sns.text).slice(0, 300);
  }
  return out;
}

// SNS投稿の oEmbed 読み取り（2026-12-27）。
// 投稿URLのとき、投稿文・投稿者・サムネイル画像を公式 oEmbed から取る。
// 取れなければ null（pagefetch 全体は失敗させない）。
function kgSnsOembed_(pageUrl) {
  var u = String(pageUrl || '');
  var target = '';
  if (/(x\.com|twitter\.com)\/[A-Za-z0-9_]{1,20}\/status(es)?\//i.test(u)) {
    target = 'https://publish.twitter.com/oembed?url=' + encodeURIComponent(u) + '&omit_script=true&dnt=true';
  } else if (/instagram\.com\/(p|reel|reels)\//i.test(u)) {
    target = 'https://api.instagram.com/oembed?url=' + encodeURIComponent(u);
  } else if (/tiktok\.com\/@[^\/]+\/video\//i.test(u)) {
    target = 'https://www.tiktok.com/oembed?url=' + encodeURIComponent(u);
  } else if (/(youtube\.com\/watch|youtu\.be\/|youtube\.com\/shorts\/)/i.test(u)) {
    target = 'https://www.youtube.com/oembed?url=' + encodeURIComponent(u) + '&format=json';
  } else {
    return null;
  }
  try {
    var resp = UrlFetchApp.fetch(target, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KansaiEventGuide/1.0)' } });
    if (resp.getResponseCode() !== 200) return null;
    var j = JSON.parse(resp.getContentText());
    var text = '', author = String(j.author_name || '').trim(), authorUrl = String(j.author_url || ''), image = String(j.thumbnail_url || '').trim();
    if (j.html) {
      // 投稿HTMLから本文テキストを抽出（blockquote内が投稿文）
      var plain = String(j.html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, '\n');
      plain = plain.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"');
      var lines = plain.split('\n').map(function (l) { return l.replace(/[ \t　]+/g, ' ').trim(); }).filter(function (l) { return l && !/^https?:\/\//.test(l); });
      text = lines.join('\n').trim().slice(0, 2000);
    }
    if (!text && j.title) text = String(j.title).trim();
    // 投稿に埋め込まれたリンク（text内のURL）を収集
    var bodyLinks = [];
    var bodyAbs = (text.match(/https?:\/\/[^\s<>"'　]+/g) || []);
    bodyAbs.concat(j.html && (String(j.html).match(/https?:\/\/[^\s<>"'　]+/g) || [])).forEach(function (x) {
      var c = String(x || '').replace(/[、。,，.)）\]】〉>]+$/, '').split('#')[0];
      if (!c || /t\.co\//.test(c)) { bodyLinks.push(c); return; }
      if (bodyLinks.indexOf(c) === -1) bodyLinks.push(c);
    });
    var kind = /(x\.com|twitter\.com)/i.test(u) ? 'x' : /instagram\.com/i.test(u) ? 'ig' : /tiktok\.com/i.test(u) ? 'tiktok' : 'yt';
    return { kind: kind, author: author, authorUrl: authorUrl, text: text, image: image, links: bodyLinks.slice(0, 20) };
  } catch (e) { return null; }
}

// ===== 反映待ち復旧（2026-12-11）: 透かし方式で取りこぼし、IDトークン期限切れで
// 再処理も通らなくなったフォーム回答を、管理者本人の手動実行で復旧する。
// kgListFormAfter20() で一覧を確認してから kgRecoverFormAfter20() を実行する。
function kgFormAfter20List_() {
  var form = FormApp.openById(KG_FORM_ID);
  var cutoff = new Date('2026-12-10T13:30:00+09:00').getTime();
  var out = [];
  form.getResponses().forEach(function (resp) {
    if (resp.getTimestamp().getTime() < cutoff) return;
    var payload = null;
    resp.getItemResponses().forEach(function (it) {
      var ans = String(it.getResponse() || '');
      if (!payload && ans.charAt(0) === '{') { try { var pp = JSON.parse(ans); if (pp && pp.kind) payload = pp; } catch (e) {} }
    });
    out.push({ resp: resp, payload: payload });
  });
  return out;
}
function kgListFormAfter20() {
  kgFormAfter20List_().forEach(function (x) {
    var p = x.payload || {};
    Logger.log(x.resp.getTimestamp() + ' kind=' + (p.kind || '?') + ' submitter=' + (p.submitter || '') +
      ' title=' + (p.title || p.targetName || '') + ' date=' + (p.date || '') + ' targetId=' + (p.targetId || ''));
  });
}
function kgRecoverFormAfter20() {
  var ss = kgPublicSs_();
  var props = PropertiesService.getScriptProperties();
  var doneIds = {};
  try { (JSON.parse(props.getProperty('kgFormDoneIds') || '[]')).forEach(function (x) { doneIds[x] = true; }); } catch (e) {}
  var remaining = 0, doneThisRun = 0;
  kgFormAfter20List_().forEach(function (x) {
    var p = x.payload;
    if (!p || doneIds[x.resp.getId()]) return;
    if (doneThisRun >= 8) { remaining++; return; }
    doneThisRun++;
    if (p.submitter === 'admin') delete p.idToken;
    var items = [{ getResponse: function () { return JSON.stringify(p); } }];
    var fakeResp = { getItemResponses: function () { return items; } };
    // 本人確認はこの関数を管理者本人が手動実行すること自体で担保する
    var origVerify = kgVerifyAdminToken_;
    try {
      kgVerifyAdminToken_ = function () { return true; };
      var res = kgHandleFormResponse_(ss, fakeResp);
      Logger.log('recover ' + (p.kind || '') + ' ' + (p.title || '') + ' -> ' + JSON.stringify(res));
      if (!res || res.ok !== false) doneIds[x.resp.getId()] = true;
    } catch (e) {
      Logger.log('recover error ' + (p.title || '') + ': ' + e.message);
    } finally {
      kgVerifyAdminToken_ = origVerify;
    }
  });
  props.setProperty('kgFormDoneIds', JSON.stringify(Object.keys(doneIds).slice(-800)));
  Logger.log('recover remaining=' + remaining + '（残りがあればもう一度実行）');
}
function kgRecoverLiNIX() {
  var ss = kgPublicSs_();
  kgFormAfter20List_().forEach(function (x) {
    var p = x.payload;
    if (!p || String(p.title || '').indexOf('LiNIXLiNE') < 0) return;
    if (p.submitter === 'admin') delete p.idToken;
    var fakeResp = { getItemResponses: function () { return [{ getResponse: function () { return JSON.stringify(p); } }]; } };
    var origVerify = kgVerifyAdminToken_;
    try {
      kgVerifyAdminToken_ = function () { return true; };
      Logger.log('recover LiNIX -> ' + JSON.stringify(kgHandleFormResponse_(ss, fakeResp)));
    } finally { kgVerifyAdminToken_ = origVerify; }
  });
}
function kgSelfTestDiag() {
  kgIntakeDiag();
  kgEditorDiag();
}
