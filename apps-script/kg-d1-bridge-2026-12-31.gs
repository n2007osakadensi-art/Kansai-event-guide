/**
 * 関西イベントガイド — Cloudflare D1 時差反映ブリッジ（GAS）
 * ファイル名: kg-d1-bridge-2026-12-31.gs
 * バージョン: 2026-11-25 強化版（Cloudflare 無料枠強化対応）
 * 凡例: kg-core に一切依存しない独立した補助ファイル。
 *       スプレッドシート（正本）→ Cloudflare D1 への時差（バッチ/手動）反映のみ。
 *
 * 2026-11-25 強化版の対応:
 *   - 本体 Cloudflare 基盤（_worker.js / schema.sql）が全文検索（FTS5）・
 *     カテゴリ集約・イベント詳細・RSS を追加。本ブリッジの同期ロジックは
 *     既存のまま（FTS5 は D1 トリガーで自動索引、categories は Worker 側で
 *     動的集計するため、新規テーブルの同期は不要）。
 *   - 本ブリッジの関数・挙動は無改変。既存の時差反映フローがそのまま動作。
 *
 * できること（限定）:
 *   - kgD1BridgeSyncAll()        events / artists / venues / image_map を D1 へ一括反映
 *   - kgD1BridgeSyncEvents()     events のみ反映
 *   - kgD1BridgeSyncArtists()    artists のみ反映
 *   - kgD1BridgeSyncVenues()     venues のみ反映
 *   - kgD1BridgeSyncImageMap()   events_images から画像対応表を反映（status=pending）
 *   - kgD1BridgeStatus()         Worker /api/sync-meta 読み + ステータスタブ追記
 *   - kgD1BridgeBuildNote()      非公開ノート追記文面案（書き込みはしない）
 *
 * やらないこと:
 *   - イベント系タブへの書き込み経路は持たない。kg-core の取り込み・反映フローから呼ばない。
 *   - 本体 index.html の gviz 直読みは無改変。D1 は追加経路（鏡）として裏で動く。
 *   - 画像の R2 への実保存は Worker の /api/image/migrate が担当。本ブリッジは
 *     image_map の「元URL・位置」記録まで。検証済みへの切り替えは Worker 側。
 *
 * スクリプトプロパティ（Kota が設定）:
 *   - D1_WORKER_BASE  … Worker の https ベースURL（例 https://kansai-event-guide.pages.dev）
 *   - D1_SYNC_TOKEN   … Worker 環境変数 SYNC_TOKEN と同じ値
 *   - D1_STATUS_TAB   … "1" で公開シートの「D1同期ステータス」タブへ1行追記
 *
 * 絶対条件:
 *   - 各レコードは固定ID + updated_at で差分反映（二重登録・上書き事故防止）。
 *   - 元画像データは全件検証完了まで削除しない（本ブリッジは削除を行わない）。
 *   - 既存機能・PWA を崩さない（D1 失敗時は gviz 直読みが既存のまま機能）。
 */

/* ========== 設定 ========== */
var D1_WORKER_BASE = function () {
  return PropertiesService.getScriptProperties().getProperty('D1_WORKER_BASE') || '';
};
var D1_SYNC_TOKEN = function () {
  return PropertiesService.getScriptProperties().getProperty('D1_SYNC_TOKEN') || '';
};
var D1_STATUS_TAB = function () {
  return PropertiesService.getScriptProperties().getProperty('D1_STATUS_TAB') === '1';
};

/** スプレッドシート（正本）。kg-core と同一ブックを想定。 */
function kgD1BridgeSs_() {
  // 公開シートID は kg-core と同じ正本。読み取りのみ。
  var ss = SpreadsheetApp.openById('1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw');
  return ss;
}

/* ========== 列マッピング ========== */
// events タブ（A=id … AB=relatedEventIds）→ D1 events カラム（スネークケース）
var KG_EVENTS_MAP = {
  'id': 'id', 'title': 'title', 'date': 'date', 'dateEnd': 'date_end',
  'timeLabel': 'time_label', 'startMin': 'start_min', 'endMin': 'end_min',
  'venue': 'venue', 'area': 'area', 'prefecture': 'prefecture',
  'category': 'category', 'categories': 'categories', 'price': 'price',
  'performers': 'performers', 'description': 'description',
  'linkWeb': 'link_web', 'linkTicket': 'link_ticket', 'linkX': 'link_x',
  'linkInstagram': 'link_instagram', 'organizerName': 'organizer_name',
  'imageUrl': 'image_url', 'venueSpaceNote': 'venue_space_note',
  'isFree': 'is_free', 'priceClass': 'price_class',
  'views': 'views', 'impressions': 'impressions',
  'performersNone': 'performers_none', 'relatedEventIds': 'related_event_ids'
};

// artists タブ json → D1 artists カラム（2026-11-25 全フィールド対応）
// json 内キー: c=カテゴリ, p=説明, w=公式, x=X, i=Instagram, m=メンバー配列,
//              av=アイコン, al=別名配列, t=備考
var KG_ARTIST_JSON_MAP = {
  c: 'category', p: 'profile', w: 'website', x: 'x_url', i: 'instagram',
  av: 'avatar', al: 'aliases_json', t: 'note'
};

// venues タブ json → D1 venues カラム（2026-11-25 全フィールド対応）
// json 内キー: n=名前, ad=住所, ac=アクセス, ws=公式, x=X, ig=Instagram,
//              tp=種別, gn=ジャンル, sm=概要, hi=ヘッダー, lt/lg=座標, gg=敷地,
//              al=別名配列, am=アクセス備考, cp=定員, fm=見取図, gs=サブジャンル,
//              hr=営業時間, mi=その他
var KG_VENUE_JSON_MAP = {
  ad: 'address', ac: 'access', ws: 'website', x: 'x_url', ig: 'instagram',
  tp: 'type', gn: 'genre', sm: 'summary', hi: 'header',
  lt: 'lat', lg: 'lng', gg: 'ground', al: 'aliases_json',
  am: 'access_note', cp: 'capacity', fm: 'floor_map', gs: 'genre_sub',
  hr: 'hours', mi: 'misc'
};

/* ========== 固定ID生成（名前由来の稳定ID） ========== */
function kgD1HashId_(name) {
  // 名前から sha256 相当の稳定ID（16桁）。GAS では Utilities で簡易ハッシュ。
  // 同一名前なら同一ID。表記ゆれは別ID（別名扱い）だが、kg-core の統合済み
  // データを正本とするため、既存の json キー名を正として扱う。
  var s = String(name || '').trim();
  var h = 0;
  for (var i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; }
  // 16桁の16進文字列へ（安定性のため複数ハッシュを合成）
  var h2 = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
  var hex = '';
  for (var j = 0; j < h2.length; j++) { hex += (h2[j] < 0 ? h2[j] + 256 : h2[j]).toString(16).padStart(2, '0'); }
  return hex.slice(0, 16);
}

/* ========== HTTP ヘルパー ========== */
function kgD1Post_(path, payload) {
  var base = D1_WORKER_BASE();
  if (!base) throw new Error('D1_WORKER_BASE が未設定');
  var url = base.replace(/\/$/, '') + path;
  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-sync-token': D1_SYNC_TOKEN() },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  var body = resp.getContentText();
  var parsed = null;
  try { parsed = JSON.parse(body); } catch (e) { parsed = { raw: body }; }
  if (code >= 400) throw new Error('D1 HTTP ' + code + ': ' + body);
  return parsed;
}

/* ========== タブ読みヘルパー ========== */
function kgD1ReadTab_(ss, tabName) {
  var sh = ss.getSheetByName(tabName);
  if (!sh) return { head: null, data: [] };
  var data = sh.getDataRange().getValues();
  if (!data.length) return { head: null, data: [] };
  var head = {};
  for (var c = 0; c < data[0].length; c++) head[String(data[0][c] || '').trim()] = c;
  return { head: head, data: data.slice(1), sheet: sh };
}

/* ========== ステータスタブ追記 ========== */
function kgD1StatusTab_(msg) {
  if (!D1_STATUS_TAB()) return;
  try {
    var ss = kgD1BridgeSs_();
    var sh = ss.getSheetByName('D1同期ステータス');
    if (!sh) {
      sh = ss.insertSheet('D1同期ステータス');
      sh.getRange(1, 1, 1, 3).setValues([['時刻', '種別', '内容']]);
    }
    var r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, 3).setValues([[new Date(), msg.type || 'sync', msg.text || '']]);
  } catch (e) {
    // ステータスタブ追記失敗は本体影響なし。ログだけ。
    Logger.log('D1ステータスタブ追記失敗: ' + e);
  }
}

/* ========== events 反映 ========== */
function kgD1BridgeSyncEvents() {
  var ss = kgD1BridgeSs_();
  var t = kgD1ReadTab_(ss, 'events');
  if (!t.head) return { ok: false, reason: 'events タブ無し' };

  var rows = [];
  for (var i = 0; i < t.data.length; i++) {
    var row = t.data[i];
    var id = row[t.head['id']];
    if (id == null || String(id).trim() === '') continue;
    var rec = { id: String(id).trim(), source_row: i + 2 };
    for (var colName in KG_EVENTS_MAP) {
      if (t.head[colName] == null) continue;
      var v = row[t.head[colName]];
      if (v != null && String(v) !== '') rec[KG_EVENTS_MAP[colName]] = String(v);
    }
    rows.push(rec);
  }
  // チャンク分割（D1 同期は 1000 行まで安全）
  var results = [];
  for (var k = 0; k < rows.length; k += 500) {
    var chunk = rows.slice(k, k + 500);
    results.push(kgD1Post_('/api/sync', { table: 'events', rows: chunk }));
  }
  var ok = results.every(function (r) { return r && r.ok; });
  var msg = 'events 反映: ' + (ok ? '成功' : '一部失敗') + '（' + rows.length + '件）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: ok, count: rows.length, results: results };
}

/* ========== artists 反映 ========== */
function kgD1BridgeSyncArtists() {
  var ss = kgD1BridgeSs_();
  var t = kgD1ReadTab_(ss, 'artists');
  if (!t.head) return { ok: false, reason: 'artists タブ無し' };

  var nameCol = t.head['名前'] != null ? t.head['名前'] : t.head['name'];
  var jsonCol = t.head['json'] != null ? t.head['json'] : t.head['json'];
  var rows = [];
  for (var i = 0; i < t.data.length; i++) {
    var row = t.data[i];
    var name = row[nameCol];
    if (name == null || String(name).trim() === '') continue;
    var obj = {};
    try { obj = JSON.parse(String(row[jsonCol] || '{}')) || {}; } catch (e) { obj = {}; }
    var rec = { id: kgD1HashId_(name), name: String(name).trim(), source_row: i + 2 };
    for (var key in KG_ARTIST_JSON_MAP) {
      var v = obj[key];
      if (v == null || String(v) === '') continue;
      var col = KG_ARTIST_JSON_MAP[key];
      if (key === 'al' && Array.isArray(v)) rec[col] = JSON.stringify(v);
      else rec[col] = String(v);
    }
    rec.members_json = JSON.stringify(obj.m || []);
    /* 2026-11-25: 完全な元JSONを保持（データ損失ゼロでD1切り替え） */
    rec.profile_json = JSON.stringify(obj);
    rows.push(rec);
  }
  var results = [];
  for (var k = 0; k < rows.length; k += 500) {
    results.push(kgD1Post_('/api/sync', { table: 'artists', rows: rows.slice(k, k + 500) }));
  }
  var ok = results.every(function (r) { return r && r.ok; });
  var msg = 'artists 反映: ' + (ok ? '成功' : '一部失敗') + '（' + rows.length + '件）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: ok, count: rows.length, results: results };
}

/* ========== venues 反映 ========== */
function kgD1BridgeSyncVenues() {
  var ss = kgD1BridgeSs_();
  var t = kgD1ReadTab_(ss, 'venues');
  if (!t.head) return { ok: false, reason: 'venues タブ無し' };

  var nameCol = t.head['名前'] != null ? t.head['名前'] : t.head['name'];
  var jsonCol = t.head['json'] != null ? t.head['json'] : t.head['json'];
  var rows = [];
  for (var i = 0; i < t.data.length; i++) {
    var row = t.data[i];
    var name = row[nameCol];
    if (name == null || String(name).trim() === '') continue;
    var obj = {};
    try { obj = JSON.parse(String(row[jsonCol] || '{}')) || {}; } catch (e) { obj = {}; }
    var rec = { id: kgD1HashId_(name), name: String(name).trim(), source_row: i + 2 };
    for (var key in KG_VENUE_JSON_MAP) {
      var v = obj[key];
      if (v == null || String(v) === '') continue;
      var col = KG_VENUE_JSON_MAP[key];
      if (key === 'al' && Array.isArray(v)) rec[col] = JSON.stringify(v);
      else if (key === 'lt' || key === 'lg') { var n = parseFloat(v); if (!isNaN(n)) rec[col] = n; }
      else rec[col] = String(v);
    }
    /* 2026-11-25: 完全な元JSONを保持（データ損失ゼロでD1切り替え） */
    rec.profile_json = JSON.stringify(obj);
    rows.push(rec);
  }
  var results = [];
  for (var k = 0; k < rows.length; k += 500) {
    results.push(kgD1Post_('/api/sync', { table: 'venues', rows: rows.slice(k, k + 500) }));
  }
  var ok = results.every(function (r) { return r && r.ok; });
  var msg = 'venues 反映: ' + (ok ? '成功' : '一部失敗') + '（' + rows.length + '件）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: ok, count: rows.length, results: results };
}

/* ========== image_map 反映（events_images から元URL・位置を記録。status=pending） ========== */
function kgD1BridgeSyncImageMap() {
  var ss = kgD1BridgeSs_();
  // events_images タブ: 列は events と同様だが、画像URLは別配列。
  // 既存の構造（id + imageUrls 配列文字列）を想定。
  var t = kgD1ReadTab_(ss, 'events_images');
  var rows = [];
  if (t.head && t.data.length) {
    var idCol = t.head['id'];
    var imgCol = t.head['imageUrls'] != null ? t.head['imageUrls'] : t.head['imageUrl'];
    for (var i = 0; i < t.data.length; i++) {
      var row = t.data[i];
      var id = row[idCol];
      if (id == null || String(id).trim() === '') continue;
      var urls = [];
      var raw = row[imgCol];
      try {
        var parsed = JSON.parse(String(raw || '[]'));
        if (Array.isArray(parsed)) urls = parsed;
        else if (typeof raw === 'string' && raw) urls = [raw];
      } catch (e) {
        if (typeof raw === 'string' && raw) urls = [raw];
      }
      for (var p = 0; p < urls.length; p++) {
        var u = String(urls[p] || '').trim();
        if (!u) continue;
        rows.push({ eventId: String(id).trim(), originalUrl: u, position: p, status: 'pending' });
      }
    }
  }
  // image_map は逐件反映（UNIQUE(event_id, original_url) で二重防止）
  var okCount = 0, failCount = 0;
  for (var k = 0; k < rows.length; k++) {
    try {
      kgD1Post_('/api/image/migrate', rows[k]);
      okCount++;
    } catch (e) {
      failCount++;
    }
  }
  var msg = 'image_map 反映: ' + okCount + '件登録 / ' + failCount + '件失敗（R2保存は別ステップ）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: failCount === 0, count: rows.length, okCount: okCount, failCount: failCount };
}

/* ========== プロフィール画像の時差移行（アーティスト/会場/メンバー） ========== */
/**
 * 「プロフィール画像」タブ（A=種別 / B=プロフィール名 / C=メンバー名 /
 * D=画像URL / E=更新日時）の未移行分を R2 へ保存。
 * 既存の表示は元URL（pbs.twimg.com等）のまま。検証済みのみ参照先を切り替え。
 * 元画像データは全件検証完了まで削除しない。
 */
function kgD1BridgeSyncProfileImages() {
  var ss = kgD1BridgeSs_();
  var sh = ss.getSheetByName('プロフィール画像');
  if (!sh) return { ok: false, reason: 'プロフィール画像タブ無し' };
  var data = sh.getDataRange().getValues();
  if (!data.length) return { ok: false, reason: 'プロフィール画像タブ空' };
  var head = {};
  for (var c = 0; c < data[0].length; c++) head[String(data[0][c] || '').trim()] = c;
  var kindCol = head['種別'];
  var nameCol = head['プロフィール名'];
  var memberCol = head['メンバー名'];
  var urlCol = head['画像URL'];

  // kind の正規化（artist/venue/member と日本語表記を統一）
  function normKind(k) {
    var s = String(k || '').trim().toLowerCase();
    if (s === 'artist' || s === 'アーティスト') return 'artist';
    if (s === 'venue' || s === '会場') return 'venue';
    if (s === 'member' || s === 'メンバー') return 'member';
    return null;
  }

  var okCount = 0, failCount = 0, skipCount = 0;
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var kind = normKind(row[kindCol]);
    var name = row[nameCol];
    var member = row[memberCol];
    var url = row[urlCol];
    if (!kind || !name || !url || String(url).trim() === '') { skipCount++; continue; }
    var payload = {
      kind: kind,
      profileName: String(name).trim(),
      memberName: member ? String(member).trim() : '',
      originalUrl: String(url).trim()
    };
    try {
      kgD1Post_('/api/profile-image/migrate', payload);
      okCount++;
    } catch (e) {
      failCount++;
    }
  }
  var msg = 'プロフィール画像移行: ' + okCount + '件登録 / ' + failCount + '件失敗 / ' + skipCount + '件スキップ（検証は別ステップ）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: failCount === 0, count: okCount + failCount, okCount: okCount, failCount: failCount, skipCount: skipCount };
}

/* ========== タイムライン索引の反映 ========== */
/**
 * events タブから timeline_index を作成。本体 timeline.html は
 * index.html?kgpanel=timeline の別パネルで、データは events と同じ。
 * D1 の events が正本。timeline_index は軽量インデックス。
 */
function kgD1BridgeSyncTimeline() {
  var ss = kgD1BridgeSs_();
  var t = kgD1ReadTab_(ss, 'events');
  if (!t.head) return { ok: false, reason: 'events タブ無し' };

  var rows = [];
  for (var i = 0; i < t.data.length; i++) {
    var row = t.data[i];
    var id = row[t.head['id']];
    if (id == null || String(id).trim() === '') continue;
    var rec = { id: String(id).trim() };
    for (var colName of ['date', 'dateEnd', 'title', 'venue', 'category', 'timeLabel']) {
      if (t.head[colName] != null && row[t.head[colName]] != null && String(row[t.head[colName]]) !== '') {
        rec[colName] = String(row[t.head[colName]]);
      }
    }
    // D1 の timeline_index カラム名へマッピング
    var d1rec = {
      id: rec.id,
      date: rec.date || '',
      date_end: rec.dateEnd || '',
      title: rec.title || '',
      venue: rec.venue || '',
      category: rec.category || '',
      time_label: rec.timeLabel || '',
      updated_at: Date.now()
    };
    rows.push(d1rec);
  }
  // events と同じく /api/sync で反映（table=timeline_index を許容する必要あり）
  // Worker 側で timeline_index は events の別テーブルとして扱う。
  var results = [];
  for (var k = 0; k < rows.length; k += 500) {
    results.push(kgD1Post_('/api/sync', { table: 'timeline_index', rows: rows.slice(k, k + 500) }));
  }
  var ok = results.every(function (r) { return r && r.ok; });
  var msg = 'timeline_index 反映: ' + (ok ? '成功' : '一部失敗') + '（' + rows.length + '件）';
  Logger.log(msg);
  kgD1StatusTab_({ type: 'sync', text: msg });
  return { ok: ok, count: rows.length, results: results };
}

/* ========== 全量反映 ========== */
function kgD1BridgeSyncAll() {
  var out = { started: new Date().toISOString(), results: {} };
  try { out.results.events = kgD1BridgeSyncEvents(); } catch (e) { out.results.events = { ok: false, error: String(e) }; }
  try { out.results.artists = kgD1BridgeSyncArtists(); } catch (e) { out.results.artists = { ok: false, error: String(e) }; }
  try { out.results.venues = kgD1BridgeSyncVenues(); } catch (e) { out.results.venues = { ok: false, error: String(e) }; }
  try { out.results.imageMap = kgD1BridgeSyncImageMap(); } catch (e) { out.results.imageMap = { ok: false, error: String(e) }; }
  try { out.results.profileImages = kgD1BridgeSyncProfileImages(); } catch (e) { out.results.profileImages = { ok: false, error: String(e) }; }
  try { out.results.timeline = kgD1BridgeSyncTimeline(); } catch (e) { out.results.timeline = { ok: false, error: String(e) }; }
  out.finished = new Date().toISOString();
  Logger.log('D1 全量反映完了: ' + JSON.stringify(out.results).slice(0, 2000));
  kgD1StatusTab_({ type: 'sync', text: '全量反映完了（events/artists/venues/image_map/profile_image_map/timeline_index）' });
  return out;
}

/* ========== ステータス確認 ========== */
function kgD1BridgeStatus() {
  var base = D1_WORKER_BASE();
  if (!base) return { ok: false, error: 'D1_WORKER_BASE 未設定' };
  try {
    var url = base.replace(/\/$/, '') + '/api/sync-meta';
    var resp = UrlFetchApp.fetch(url, {
      headers: { 'x-sync-token': D1_SYNC_TOKEN() },
      muteHttpExceptions: true
    });
    var body = resp.getContentText();
    var parsed = null;
    try { parsed = JSON.parse(body); } catch (e) { parsed = { raw: body }; }
    Logger.log('D1 ステータス: ' + body);
    kgD1StatusTab_({ type: 'status', text: 'D1ステータス確認: ' + (parsed && parsed.status ? parsed.status : '応答あり') });
    return parsed;
  } catch (e) {
    Logger.log('D1 ステータス取得失敗: ' + e);
    return { ok: false, error: String(e) };
  }
}

/* ========== ノート追記文面案（書き込みはしない） ========== */
function kgD1BridgeBuildNote() {
  return [
    '【Cloudflare D1 時差反映】',
    '・ブリッジ kg-d1-bridge-2026-12-31.gs をGASへ貼り替え済み。',
    '・D1 はスプレッドシート正本の鏡（追加経路）。本体 gviz 直読みは無改変で維持。',
    '・events / artists / venues を固定ID + updated_at で差分反映。',
    '・image_map に元URL・位置を記録（status=pending）。R2 保存→表示検証→verified の順で切替。',
    '・未検証・失敗分は元URLへフォールバック。元画像は全件検証完了まで削除しない。',
    '・反映は手動トリガー（kgD1BridgeSyncAll）または Worker cron（30分）で時差実施。'
  ].join('\n');
}
