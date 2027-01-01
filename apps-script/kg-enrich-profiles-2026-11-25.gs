/**
 * 関西イベントガイド — アーティスト・会場 プロフィール情報補完（GAS）
 * ファイル名: kg-enrich-profiles-2026-11-25.gs
 *
 * 目的:
 *   アーティスト・会場データベースを D1 へ切り替える際、不足している情報を
 *   公式サイト・SNS から引用して埋める。
 *   - アーティスト: アイコン(av)・プロフィール(p)
 *   - 会場:        ヘッダー(hi)・概要(sm)
 *
 * 補完元:
 *   1. 公式サイト（website / ws）:
 *      - og:image      → アイコン(av) / ヘッダー(hi)
 *      - og:description → プロフィール(p) / 概要(sm)
 *      - og:title      → プロフィール(p) / 概要(sm) の補完
 *   2. SNS（X / x）:
 *      - プロフィール画像 → アーティストのアイコン(av)（ベストエフォート）
 *
 * 絶対条件:
 *   - **既存の情報は上書きしない**。不足（空）のフィールドのみ埋める。
 *   - スプレッドシート（正本）の artists / venues タブに書き戻す。
 *     書き戻した内容は GAS ブリッジ（kg-d1-bridge）が時差で D1 へ反映。
 *   - 取得失敗・解析失敗は無視（そのフィールドはそのまま）。表示を壊さない。
 *   - スプレッドシートはバックアップとして残し、D1 は時差移行の鏡。
 *
 * 使い方:
 *   - 公開スプレッドシートの Apps Script に本ファイルを貼り付け。
 *   - エディタで kgEnrichProfiles() を実行。
 *   - オプション: kgEnrichProfiles({ maxArtists: 50, maxVenues: 50, useX: true })
 *
 * 依存:
 *   - kg-d1-bridge と同じスプレッドシート（正本）を使うが、独立した補助。
 *   - UrlFetchApp は GAS 標準サービス（追加設定不要）。
 */

/* ========== 設定 ========== */
/** スプレッドシート（正本）。kg-d1-bridge と同じブック。 */
function kgEnrichSs_() {
  return SpreadsheetApp.openById('1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw');
}

/** タブ名・列名（kg-d1-bridge と同じ） */
var KG_ENRICH_ARTISTS_TAB = 'artists';
var KG_ENRICH_VENUES_TAB = 'venues';
var KG_ENRICH_NAME_COL = '名前';   // 無ければ 'name'
var KG_ENRICH_JSON_COL = 'json';   // 無ければ 'json'

/** 最大取得件数（GAS の UrlFetchApp 上限・時間消費の制御）。 */
var KG_ENRICH_DEFAULTS = { maxArtists: 100, maxVenues: 100, useX: true };

/* ========== メイン ========== */
/**
 * 補完を実行する。
 * @param {Object} opts { maxArtists, maxVenues, useX }
 */
function kgEnrichProfiles(opts) {
  opts = opts || {};
  var maxA = opts.maxArtists != null ? opts.maxArtists : KG_ENRICH_DEFAULTS.maxArtists;
  var maxV = opts.maxVenues != null ? opts.maxVenues : KG_ENRICH_DEFAULTS.maxVenues;
  var useX = opts.useX != null ? opts.useX : KG_ENRICH_DEFAULTS.useX;

  var out = { started: new Date().toISOString(), artists: {}, venues: {} };
  try { out.artists = kgEnrichArtists_(maxA, useX); }
  catch (e) { out.artists = { ok: false, error: String(e) }; }
  try { out.venues = kgEnrichVenues_(maxV, useX); }
  catch (e) { out.venues = { ok: false, error: String(e) }; }
  out.finished = new Date().toISOString();
  Logger.log('プロフィール補完完了: ' + JSON.stringify(out).slice(0, 2000));
  return out;
}

/* ========== アーティスト補完 ========== */
function kgEnrichArtists_(maxCount, useX) {
  var ss = kgEnrichSs_();
  var sh = ss.getSheetByName(KG_ENRICH_ARTISTS_TAB);
  if (!sh) return { ok: false, reason: 'artists タブ無し' };

  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var nameCol = indexOf_(head, KG_ENRICH_NAME_COL);
  var jsonCol = indexOf_(head, KG_ENRICH_JSON_COL);
  if (nameCol < 0 || jsonCol < 0) return { ok: false, reason: '名前/json 列が無い' };

  var last = sh.getLastRow();
  var filled = 0, tried = 0, failed = 0;
  // アーティスト: av(アイコン) と p(プロフィール) を埋める
  for (var r = 2; r <= last && tried < maxCount; r++) {
    var name = sh.getRange(r, nameCol + 1, 1, 1).getValue();
    if (name == null || String(name).trim() === '') continue;
    var jsonRaw = sh.getRange(r, jsonCol + 1, 1, 1).getValue();
    var obj;
    try { obj = JSON.parse(String(jsonRaw || '{}')) || {}; } catch (e) { obj = {}; }

    // 既に両方揃っていたらスキップ
    if (obj.av && obj.p) continue;
    tried++;

    var before = JSON.stringify(obj);
    var hasWebsite = !!obj.w && /^https?:\/\//i.test(String(obj.w));
    var hasX = !!obj.x && /^https?:\/\//i.test(String(obj.x));

    if (hasWebsite) {
      var og = kgFetchOgMeta_(String(obj.w));
      if (og) {
        if (!obj.av && og.image) obj.av = og.image;       // アイコン
        if (!obj.p && og.description) obj.p = og.description; // プロフィール
        if (!obj.p && og.title) obj.p = og.title;
      }
    }
    // X のプロフィール画像（ベストエフォースト）。website で取れなかった場合のみ
    if (useX && !obj.av && hasX) {
      var xAvatar = kgFetchXAvatar_(String(obj.x));
      if (xAvatar) obj.av = xAvatar;
    }

    if (JSON.stringify(obj) !== before) {
      try {
        sh.getRange(r, jsonCol + 1, 1, 1).setValue(JSON.stringify(obj));
        filled++;
      } catch (e) { failed++; }
    }
  }
  return { ok: true, tried: tried, filled: filled, failed: failed };
}

/* ========== 会場補完 ========== */
function kgEnrichVenues_(maxCount, useX) {
  var ss = kgEnrichSs_();
  var sh = ss.getSheetByName(KG_ENRICH_VENUES_TAB);
  if (!sh) return { ok: false, reason: 'venues タブ無し' };

  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var nameCol = indexOf_(head, KG_ENRICH_NAME_COL);
  var jsonCol = indexOf_(head, KG_ENRICH_JSON_COL);
  if (nameCol < 0 || jsonCol < 0) return { ok: false, reason: '名前/json 列が無い' };

  var last = sh.getLastRow();
  var filled = 0, tried = 0, failed = 0;
  // 会場: hi(ヘッダー) と sm(概要) を埋める
  for (var r = 2; r <= last && tried < maxCount; r++) {
    var name = sh.getRange(r, nameCol + 1, 1, 1).getValue();
    if (name == null || String(name).trim() === '') continue;
    var jsonRaw = sh.getRange(r, jsonCol + 1, 1, 1).getValue();
    var obj;
    try { obj = JSON.parse(String(jsonRaw || '{}')) || {}; } catch (e) { obj = {}; }

    if (obj.hi && obj.sm) continue;
    tried++;

    var before = JSON.stringify(obj);
    var hasWebsite = !!obj.ws && /^https?:\/\//i.test(String(obj.ws));

    if (hasWebsite) {
      var og = kgFetchOgMeta_(String(obj.ws));
      if (og) {
        if (!obj.hi && og.image) obj.hi = og.image;       // ヘッダー
        if (!obj.sm && og.description) obj.sm = og.description; // 概要
        if (!obj.sm && og.title) obj.sm = og.title;
      }
    }
    // 会場は X のアイコンは使わない（ヘッダーは公式サイト og:image が妥当）

    if (JSON.stringify(obj) !== before) {
      try {
        sh.getRange(r, jsonCol + 1, 1, 1).setValue(JSON.stringify(obj));
        filled++;
      } catch (e) { failed++; }
    }
  }
  return { ok: true, tried: tried, filled: filled, failed: failed };
}

/* ========== 公式サイトの og メタ取得 ========== */
/**
 * 指定URLのHTMLを取得し、og:image / og:description / og:title を抽出。
 * 相対URLは絶対URLへ解決。失敗は null を返す（表示を壊さない）。
 */
function kgFetchOgMeta_(url) {
  try {
    var resp = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KansaiEventGuide/1.0)' },
    });
    var code = resp.getResponseCode();
    if (code !== 200) return null;
    var html = resp.getContentText();
    if (!html) return null;

    var base = url;
    // og:image（content を絶対URLへ解決）
    var img = matchMeta_(html, 'og:image');
    var desc = matchMeta_(html, 'og:description');
    var title = matchMeta_(html, 'og:title');

    var out = {};
    if (img) out.image = kgResolveUrl_(img, base);
    if (desc) out.description = desc;
    if (title) out.title = title;
    return (out.image || out.description || out.title) ? out : null;
  } catch (e) {
    return null;
  }
}

/** <meta property="og:XXX" content="..."> から content を抽出。 */
function matchMeta_(html, prop) {
  // property と name の両方に対応
  var re = new RegExp(
    '<meta[^>]+(?:property|name)=["\']' + prop + '["\'][^>]*content=["\']([^"\']+)["\']',
    'i'
  );
  var m = html.match(re);
  if (!m) {
    var re2 = new RegExp(
      '<meta[^>]+content=["\']([^"\']+)["\'][^>]*(?:property|name)=["\']' + prop + '["\']',
      'i'
    );
    m = html.match(re2);
  }
  return m ? m[1].trim() : null;
}

/** 相対URLを絶対URLへ解決。 */
function kgResolveUrl_(u, base) {
  try {
    return new URL(u, base).href;
  } catch (e) {
    return u;
  }
}

/* ========== X のプロフィール画像取得（ベストエフォート） ========== */
/**
 * X(Twitter) のプロフィール画像を抽出。X は JS 依存のため成功率は低い。
 * 失敗時は null。取得できなければアイコンは空のまま（表示を壊さない）。
 */
function kgFetchXAvatar_(xUrl) {
  try {
    // x.com/{handle} の形から handle を抜く
    var m = String(xUrl).match(/x\.com\/([^/?#]+)/i) || String(xUrl).match(/twitter\.com\/([^/?#]+)/i);
    if (!m) return null;
    var handle = m[1];
    var resp = UrlFetchApp.fetch('https://x.com/' + encodeURIComponent(handle), {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KansaiEventGuide/1.0)' },
    });
    if (resp.getResponseCode() !== 200) return null;
    var html = resp.getContentText();
    if (!html) return null;
    // profile_image_url をJSONから抽出（normal サイズ）
    var m2 = html.match(/"profile_image_url":"([^"]+)"/);
    if (m2) {
      var u = m2[1].replace(/_normal\./, '_normal.');
      return u;
    }
    return null;
  } catch (e) {
    return null;
  }
}

/* ========== ヘルパー ========== */
function indexOf_(arr, key) {
  for (var i = 0; i < arr.length; i++) {
    if (arr[i] === key) return i;
  }
  return -1;
}
