/**
 * 関西イベントガイド D1 ミラー連携ブリッジ（貼り替え用・2026-12-31）
 *
 * 目的
 *   「シート正本 → Cloudflare D1 ミラー → 時差で表示差し替え」という新仕組みに、
 *   シート側（GAS）からも関与・可視化できるようにする橋渡し。
 *   既存の kg-core-*.gs の関数は呼ばない・変更しない。このファイルを足すだけで動き、
 *   消すだけで元に戻る（新体制へ移行するまでは読み取り専用＋任意の手動同期のみ）。
 *
 * 貼り方（Kota が実施。勝手に本番へ貼らないこと）
 *   1. 拡張機能 → Apps Script を開き、【新規ファイル】として貼る
 *      （例: kg-d1-bridge。kg-core-2026-12-31a.gs などの既存ファイルには触らない）
 *   2. 「プロジェクトの設定」→「スクリプト プロパティ」に次を設定する:
 *        D1_WORKER_BASE … Worker の https ベースURL（例 https://xxxx.workers.dev）
 *        D1_SYNC_TOKEN  … Worker 環境変数 SYNC_TOKEN と同じ値
 *      トークンはこのファイル・シート・チャットには書かず、プロパティにだけ入れる。
 *   3. 使いたいメニュー/関数を実行する（下記「関数」参照）。
 *
 * できること
 *   kgD1BridgeStatus()            … /api/sync-meta を読み、最終同期・結果・エラーを
 *                                    返す／Logger 出力。D1_STATUS_TAB が設定され、かつ
 *                                    「D1同期ステータス」というタブが存在する場合だけ、
 *                                    そのタブへ1行追記する（他の既存タブには書かない）。
 *   kgD1BridgeTriggerLiteSync()   … POST /sync（events_lite の手動同期・任意）
 *   kgD1BridgeTriggerDetailsSync()… POST /sync-details（events_details の手動同期・任意）
 *   kgD1BridgeBuildNote()         … シートの「引き継ぎノート」タブに追記すべき
 *                                    文面案を組み立てて返す（書き込みはしない）
 *
 * 安全装置
 *   - 例外はすべて捕捉し、{ ok:false, error } で返す。呼び出し元を巻き込まない。
 *   - /api/sync-meta（読み取り）以外は D1_SYNC_TOKEN 必須。未設定なら no-op で返す。
 *   - 書き込みは「D1_STATUS_TAB=D1同期ステータス が設定されている」かつ
 *     「その名前のタブが実在する」場合に限り、その1タブだけ。
 *   - 既存のイベント系タブ・events_lite/events_details・kv・要対応キュー等への
 *     書き込み経路は一切持たない。
 *   - 本体（kg-core）の取り込み・反映フローからは呼ばないこと。二重起動防止のため、
 *     時間主導トリガーを付ける場合も取り込み用トリガーとは別系統で。
 *
 * 未決事項（Kota 判断待ち・2026-12-31）
 *   - GAS 側から自動で /sync を叩く定時トリガーは作らない（現状は Worker 側の
 *     cron（30分おきと 00:07 JST）に任せる）。GAS 側の定時監視を入れるかは別途相談。
 *   - 「D1同期ステータス」タブの新設の要否。
 */

var KG_D1_STATUS_TAB_TITLE_ = 'D1同期ステータス';

function kgD1BridgeProps_() {
  var p = PropertiesService.getScriptProperties();
  return {
    base: (p.getProperty('D1_WORKER_BASE') || '').replace(/\/+$/, ''),
    token: p.getProperty('D1_SYNC_TOKEN') || '',
    statusTab: p.getProperty('D1_STATUS_TAB') || ''
  };
}

function kgD1BridgeFetch_(method, path, body) {
  var props = kgD1BridgeProps_();
  if (!props.base) return { ok: false, error: 'D1_WORKER_BASE が未設定です' };
  var opt = {
    method: method,
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {},
    validateHttps: true
  };
  if (props.token) opt.headers['Authorization'] = 'Bearer ' + props.token;
  if (body) {
    opt.contentType = 'application/json';
    opt.payload = JSON.stringify(body);
  }
  var res = UrlFetchApp.fetch(props.base + path, opt);
  var code = res.getResponseCode();
  var text = res.getContentText();
  var json = null;
  try { json = JSON.parse(text); } catch (e) { /* 非JSONはそのまま */ }
  return { ok: code >= 200 && code < 300, code: code, json: json, raw: text.slice(0, 500) };
}

/**
 * /api/sync-meta を読み、最終同期サマリを返す（読み取り専用）。
 * D1_STATUS_TAB='1' かつ「D1同期ステータス」タブが実在する場合のみ1行追記する。
 */
function kgD1BridgeStatus() {
  try {
    var props = kgD1BridgeProps_();
    var r = kgD1BridgeFetch_('get', '/api/sync-meta');
    if (!r.ok) return { ok: false, code: r.code, error: 'sync-meta の取得に失敗: ' + r.raw };
    var meta = (r.json && r.json.meta) || {};
    var summary = {
      ok: true,
      checkedAt: new Date().toISOString(),
      lastRun: meta.last_run || null,
      lastResult: meta.last_result || null,
      lastError: meta.last_error || null,
      detailsLastRun: meta.details_last_run || null,
      detailsLastResult: meta.details_last_result || null,
      detailsLastError: meta.details_last_error || null
    };
    Logger.log(JSON.stringify(summary));

    if (props.statusTab === '1') {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      if (ss) {
        var tab = ss.getSheetByName(KG_D1_STATUS_TAB_TITLE_);
        if (tab) {
          var err = [summary.lastError, summary.detailsLastError].filter(String).join(' | ');
          tab.appendRow([
            summary.checkedAt,
            summary.lastRun || '',
            err || ''
          ]);
        } else {
          Logger.log('D1同期ステータス タブが無いので追記しない（新設は Kota 判断）');
        }
      }
    }
    return summary;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/** events_lite の手動同期を起動する（任意・Kota が必要と思ったときだけ）。 */
function kgD1BridgeTriggerLiteSync() {
  try {
    var props = kgD1BridgeProps_();
    if (!props.token) return { ok: false, error: 'D1_SYNC_TOKEN 未設定のため実行しない' };
    var r = kgD1BridgeFetch_('post', '/sync', {});
    Logger.log(JSON.stringify(r));
    return r;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/** events_details の手動同期を起動する（任意）。 */
function kgD1BridgeTriggerDetailsSync() {
  try {
    var props = kgD1BridgeProps_();
    if (!props.token) return { ok: false, error: 'D1_SYNC_TOKEN 未設定のため実行しない' };
    var r = kgD1BridgeFetch_('post', '/sync-details', {});
    Logger.log(JSON.stringify(r));
    return r;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/**
 * 「引き継ぎノート」タブへ追記する文面案を組み立てて返す（書き込みはしない）。
 * 実際の追記は Kota（または許可を得た作業者）が行う。
 */
function kgD1BridgeBuildNote() {
  var s = kgD1BridgeStatus();
  var note = '';
  if (s && s.ok) {
    note = 'D1ミラー同期の状態（' + s.checkedAt + ' 確認）: last_run=' + (s.lastRun || '未実行')
      + (s.lastError ? (' / エラー: ' + s.lastError) : ' / エラーなし');
  } else {
    note = 'D1ミラー: sync-meta を読めませんでした（' + ((s && s.error) || 'unknown') + '）。デプロイ前の可能性があります。';
  }
  Logger.log(note);
  return note;
}
