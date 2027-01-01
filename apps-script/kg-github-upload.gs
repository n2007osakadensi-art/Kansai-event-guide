/**
 * 関西イベントガイド — 画像の公開先を GitHub（jsDelivr）へ切り替える共有ヘルパー
 * （2026-12-31 容量対策 Phase 0／高画質レーン追加）
 *
 * 目的: Google Drive の容量・制限に引っかからないよう、新しく保存する
 * 画像は GitHub の公開画像リポジトリへ上げ、URL は jsDelivr で返す。
 * 失敗時は従来どおり Drive へ退避（取り込みが欠落しないように）。
 *
 * リポジトリ方針（2026-12-31 Kota指示）:
 *   画像専用リポジトリは既存のものを使う（`n2007osakadensi-art/Kansai-event-guide-images`、
 *   あふれたら `-images-2`, `-images-3` … と連番で増やす運用は従来どおり。
 *   新設はアカウント持ち主＝Kota の操作）。足りなくなったら GITHUB_IMAGE_REPOS に
 *   連番を追記するだけでよい（コード変更不要）。満杯（push拒否・容量エラー）に
 *   なった repo は自動でスキップして次の repo へ入る。
 *
 * サイズ方針:
 *   - 19MB 以下 … GitHub → jsDelivr（jsDelivr の単一ファイル上限 20MB に収める）
 *   - 19MB 超（高画質オリジナル等）… R2 へ直接アップロード（KG_R2_* 設定時）。
 *     R2 未設定・失敗時は null を返し、呼び側は従来どおり Drive 退避→ログ記録
 *     （取り込みは欠落しない。シートの drive URL はそのまま残る）
 *   - GitHub Contents API は 1MB 超で Git Data API に自動切替（従来どおり）、
 *     上限 100MB（GitHub 側仕様）。ただし jsDelivr が配信できるのは 20MB まで。
 *
 * 画質:
 *   一括移行（kgMigrateDriveImagesToGithub_）は **DriveApp でオリジナルの blob を
 *   取得するのを最優先** とする（drive.google.com/thumbnail?id=…&sz=w1600 の
 *   サムネイルではなく元ファイル）。DriveApp が失敗した場合のみ
 *   `https://drive.google.com/uc?export=download&id=…`（元ファイル）を取り、
 *   それも駄目なときだけ thumbnail-fallback（1600px 品質・ログに明記）とする。
 *
 * 前提（スクリプトプロパティ）:
 *   GITHUB_TOKEN        … fine-grained PAT。対象リポジトリに Contents read/write
 *   GITHUB_IMAGE_REPOS  … 例 `n2007osakadensi-art/Kansai-event-guide-images,n2007osakadensi-art/Kansai-event-guide-images-2`
 *                          カンマ区切り・記載順に試行（満杯repoはスキップ）。未設定なら GITHUB_IMAGE_REPO を参照
 *   GITHUB_IMAGE_REPO   … （単一。旧設定）既定 'n2007osakadensi-art/Kansai-event-guide-images'
 *   GITHUB_IMAGES_REF   … 既定 'main'
 *   KG_PUBLIC_BASE      … R2等の公開ドメインに切り替えるとき（例 https://images.example.com）。
 *                          未設定なら jsDelivr の URL を返す（後方互換・R2ミラー運用用）
 *   KG_R2_ENDPOINT         … 例 https://<account_id>.r2.cloudflarestorage.com（19MB超レーン用・任意）
 *   KG_R2_BUCKET           … R2 バケット名
 *   KG_R2_ACCESS_KEY_ID    … R2 S3 互換 API のアクセスキー ID
 *   KG_R2_SECRET_ACCESS_KEY… R2 S3 互換 API のシークレットアクセスキー
 *   KG_R2_PUBLIC_BASE      … 公開URLの基底（例 https://images.example.com または https://pub-xxxx.r2.dev）
 * トークン未設定・失敗時は自動で Drive へフォールバックする。
 *
 * 配置: 既存プロジェクトへ「ファイル追加」で貼り付けるだけでよい
 * （Drive 共有設定などは不要。このファイルを単独で新しい GAS に
 * 貼っても動かない＝ヘルパーは他ファイルから呼ばれる）。
 */

var KG_GH_LAST_ERROR = '';
var KG_GH_MAX_BYTES = 19 * 1024 * 1024;  // jsDelivr 単一ファイル上限 20MB に収める
var KG_GH_BLOB_1MB = 1024 * 1024;
var KG_GH_DEFAULT_REPO = 'n2007osakadensi-art/Kansai-event-guide-images';

// 拡張子（mime → ext。未知は jpeg 扱い）
function kgGhExt_(mime) {
  var m = String(mime || '').toLowerCase();
  if (m.indexOf('webp') >= 0) return '.webp';
  if (m.indexOf('png') >= 0) return '.png';
  if (m.indexOf('gif') >= 0) return '.gif';
  if (m.indexOf('svg') >= 0) return '.svg';
  if (m.indexOf('avif') >= 0) return '.avif';
  return '.jpg';
}
function kgMimeFromName_(name) {
  var n = String(name || '').toLowerCase();
  if (/\.webp$/.test(n)) return 'image/webp';
  if (/\.png$/.test(n)) return 'image/png';
  if (/\.gif$/.test(n)) return 'image/gif';
  if (/\.svg$/.test(n)) return 'image/svg+xml';
  if (/\.avif$/.test(n)) return 'image/avif';
  return 'image/jpeg';
}
// アップロード対象リポジトリの順序付きリスト
function kgGhRepos_(props) {
  var list = String(props.getProperty('GITHUB_IMAGE_REPOS') || '').split(',');
  var repos = [];
  for (var i = 0; i < list.length; i++) {
    var r = String(list[i] || '').trim();
    if (r) repos.push(r);
  }
  if (!repos.length) {
    var single = String(props.getProperty('GITHUB_IMAGE_REPO') || KG_GH_DEFAULT_REPO).trim();
    if (single) repos.push(single);
  }
  return repos;
}

/**
 * 画像を GitHub へアップロードし、jsDelivr URL を返す。
 * 19MB 超は R2（KG_R2_* 設定時）へ逃がす。すべて失敗時は null（呼び側でDrive退避）。
 * @param {Blob} blob 画像本体
 * @param {string} name ファイル名（images/ 直下へ置く。例 ev1234-1.webp）
 * @returns {string|null} 成功時の公開URL。失敗時は null
 */
function kgGithubUploadImage_(blob, name) {
  KG_GH_LAST_ERROR = '';
  try {
    var props = PropertiesService.getScriptProperties();
    var token = props.getProperty('GITHUB_TOKEN');
    if (!token) { KG_GH_LAST_ERROR = 'GITHUB_TOKEN 未設定'; return null; }
    var ref = String(props.getProperty('GITHUB_IMAGES_REF') || 'main').trim();
    name = String(name || ('img-' + new Date().getTime())).replace(/[^\w.\-]+/g, '_').slice(0, 120);
    var path = 'images/' + name;

    var bytes = blob.getBytes();
    if (!bytes || !bytes.length) { KG_GH_LAST_ERROR = '空のBlob'; return null; }

    // 高画質・大容量レーン: jsDelivr に載せられないサイズは R2 へ
    if (bytes.length > KG_GH_MAX_BYTES) {
      var r2url = kgR2UploadImage_(bytes, path, blob.getContentType() || kgMimeFromName_(name));
      if (r2url) return r2url;
      KG_GH_LAST_ERROR = String(KG_GH_LAST_ERROR || '') + ' / 19MB超・jsDelivr不可→R2へ（Drive退避）';
      return null;
    }

    // 通常レーン: リポジトリを順番に試す（満杯repoはスキップして次へ）
    var repos = kgGhRepos_(props);
    var errs = [];
    for (var i = 0; i < repos.length; i++) {
      var url = kgGhUploadToRepo_(repos[i], ref, bytes, path, name, token);
      if (url) return url;
      errs.push(repos[i] + ': ' + KG_GH_LAST_ERROR);
    }
    KG_GH_LAST_ERROR = errs.join(' | ').slice(0, 400);
    return null;
  } catch (e) {
    KG_GH_LAST_ERROR = String(e && e.message || e).slice(0, 300);
    return null;
  }
}

// 1リポジトリへのアップロード（Contents API ≤1MB / Git Data API >1MB）
function kgGhUploadToRepo_(repo, ref, bytes, path, name, token) {
  var api = 'https://api.github.com/repos/' + repo;
  var headers = {
    'Authorization': 'Bearer ' + token,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'kansai-event-guide-gas'
  };
  if (bytes.length <= KG_GH_BLOB_1MB) {
    // 1MB 以下: Contents API（base64）。既存ファイルがあれば 422 → GET して既存URLを返す
    var payload = { message: 'upload: ' + path, content: Utilities.base64Encode(bytes) };
    var put = UrlFetchApp.fetch(api + '/contents/' + encodeURIComponent(path).replace(/%2F/g, '/'), {
      method: 'put', muteHttpExceptions: true, headers: headers,
      contentType: 'application/json', payload: JSON.stringify(payload)
    });
    var code = put.getResponseCode();
    if (code === 201 || code === 200) return kgGhPublicUrl_(repo, ref, path);
    if (code === 422) {
      var chk = UrlFetchApp.fetch(api + '/contents/' + path, { muteHttpExceptions: true, headers: headers });
      if (chk.getResponseCode() === 200) return kgGhPublicUrl_(repo, ref, path); // 既存を採用（冪等）
    }
    KG_GH_LAST_ERROR = 'contents API ' + code + ': ' + String(put.getContentText()).slice(0, 200);
    return null;
  }

  // 1MB 超: Git Data API（blob → tree → commit → updateRef）
  var blobResp = UrlFetchApp.fetch(api + '/git/blobs', {
    method: 'post', muteHttpExceptions: true, headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify({ content: Utilities.base64Encode(bytes), encoding: 'base64' })
  });
  if (blobResp.getResponseCode() !== 201) { KG_GH_LAST_ERROR = 'blob ' + blobResp.getResponseCode(); return null; }
  var blobSha = JSON.parse(blobResp.getContentText()).sha;

  var refResp = UrlFetchApp.fetch(api + '/git/ref/heads/' + encodeURIComponent(ref), { muteHttpExceptions: true, headers: headers });
  if (refResp.getResponseCode() !== 200) { KG_GH_LAST_ERROR = 'ref ' + refResp.getResponseCode(); return null; }
  var baseSha = JSON.parse(refResp.getContentText()).object.sha;
  var commObj = JSON.parse(UrlFetchApp.fetch(api + '/git/commits/' + baseSha, { muteHttpExceptions: true, headers: headers }).getContentText());
  var baseTree = commObj.tree && commObj.tree.sha;
  if (!baseTree) { KG_GH_LAST_ERROR = 'base tree 不明'; return null; }

  var treeResp = UrlFetchApp.fetch(api + '/git/trees', {
    method: 'post', muteHttpExceptions: true, headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify({
      base_tree: baseTree,
      tree: [{ path: path, mode: '100644', type: 'blob', sha: blobSha }]
    })
  });
  if (treeResp.getResponseCode() !== 201) { KG_GH_LAST_ERROR = 'tree ' + treeResp.getResponseCode(); return null; }
  var treeSha = JSON.parse(treeResp.getContentText()).sha;

  var commitResp = UrlFetchApp.fetch(api + '/git/commits', {
    method: 'post', muteHttpExceptions: true, headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify({ message: 'upload: ' + path, tree: treeSha, parents: [baseSha] })
  });
  if (commitResp.getResponseCode() !== 201) { KG_GH_LAST_ERROR = 'commit ' + commitResp.getResponseCode(); return null; }
  var commitSha = JSON.parse(commitResp.getContentText()).sha;

  var upResp = UrlFetchApp.fetch(api + '/git/refs/heads/' + encodeURIComponent(ref), {
    method: 'patch', muteHttpExceptions: true, headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify({ sha: commitSha, force: false })
  });
  if (upResp.getResponseCode() !== 200) { KG_GH_LAST_ERROR = 'ref update ' + upResp.getResponseCode(); return null; }
  return kgGhPublicUrl_(repo, ref, path);
}

// 公開URLを返す。スクリプトプロパティ KG_PUBLIC_BASE を設定すると
// jsDelivr ではなく R2 の公開ドメイン（例 https://images.example.com）へ向く。
// 戻り値は R2 の場合 "<KG_PUBLIC_BASE>/<path>"、未設定なら jsDelivr。
function kgGhPublicUrl_(repo, ref, path) {
  var r2 = PropertiesService.getScriptProperties().getProperty('KG_PUBLIC_BASE');
  if (r2) return r2.replace(/\/$/, '') + '/' + path;
  return 'https://cdn.jsdelivr.net/gh/' + repo + '@' + ref + '/' + path;
}
function kgGhRawUrl_(repo, ref, path) {
  return 'https://raw.githubusercontent.com/' + repo + '/' + ref + '/' + path;
}

// ============================================================
// R2 直接アップロード（19MB超・高画質レーン。S3互換 SigV4）
// ============================================================
function kgBytesToHex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i]; if (b < 0) b += 256;
    var h = b.toString(16);
    s += (h.length === 1 ? '0' : '') + h;
  }
  return s;
}
function kgSha256Hex_(value) {
  return kgBytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}

/**
 * R2（S3互換 API・region=auto）へ PUT する。KG_R2_* 未設定なら null。
 * 成功時は `<KG_R2_PUBLIC_BASE>/<path>` を返す。
 */
function kgR2UploadImage_(bytes, path, contentType) {
  var props = PropertiesService.getScriptProperties();
  var endpoint = String(props.getProperty('KG_R2_ENDPOINT') || '').replace(/\/+$/, '');
  var bucket = String(props.getProperty('KG_R2_BUCKET') || '');
  var keyId = String(props.getProperty('KG_R2_ACCESS_KEY_ID') || '');
  var secret = String(props.getProperty('KG_R2_SECRET_ACCESS_KEY') || '');
  var pubBase = String(props.getProperty('KG_R2_PUBLIC_BASE') || '').replace(/\/+$/, '');
  if (!endpoint || !bucket || !keyId || !secret) { KG_GH_LAST_ERROR = 'R2未設定（KG_R2_ENDPOINT/BUCKET/ACCESS_KEY_ID/SECRET_ACCESS_KEY）'; return null; }
  try {
    var region = 'auto', service = 's3';
    var now = new Date();
    var amzDate = Utilities.formatDate(now, 'UTC', "yyyyMMdd'T'HHmmss'Z'");
    var dateStamp = Utilities.formatDate(now, 'UTC', 'yyyyMMdd');
    var host = endpoint.replace(/^https?:\/\//, '');
    var encKey = String(path).split('/').map(encodeURIComponent).join('/');
    var canonicalUri = '/' + encodeURIComponent(bucket) + '/' + encKey;
    var payloadHash = kgSha256Hex_(bytes);
    var canonicalHeaders = 'host:' + host + '\n' + 'x-amz-content-sha256:' + payloadHash + '\n' + 'x-amz-date:' + amzDate + '\n';
    var signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    var canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    var scope = dateStamp + '/' + region + '/' + service + '/aws4_request';
    var stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, kgSha256Hex_(canonicalRequest)].join('\n');
    var kDate = Utilities.computeHmacSha256Signature(dateStamp, 'AWS4' + secret);
    var kRegion = Utilities.computeHmacSha256Signature(region, kDate);
    var kService = Utilities.computeHmacSha256Signature(service, kRegion);
    var kSigning = Utilities.computeHmacSha256Signature('aws4_request', kService);
    var signature = kgBytesToHex_(Utilities.computeHmacSha256Signature(stringToSign, kSigning));
    var authorization = 'AWS4-HMAC-SHA256 Credential=' + keyId + '/' + scope + ', SignedHeaders=' + signedHeaders + ', Signature=' + signature;
    var resp = UrlFetchApp.fetch(endpoint + canonicalUri, {
      method: 'put', muteHttpExceptions: true,
      headers: {
        'Authorization': authorization,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        'Content-Type': contentType || 'application/octet-stream'
      },
      payload: bytes
    });
    var code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      if (!pubBase) { KG_GH_LAST_ERROR = 'R2へは保存できたが KG_R2_PUBLIC_BASE 未設定（公開URLを返せない）'; return null; }
      return pubBase + '/' + encKey;
    }
    KG_GH_LAST_ERROR = 'R2 ' + code + ': ' + String(resp.getContentText()).slice(0, 200);
    return null;
  } catch (e) {
    KG_GH_LAST_ERROR = 'R2例外: ' + String(e && e.message || e).slice(0, 200);
    return null;
  }
}

// ============================================================
// 画像URL 一括移行: Driveサムネイル参照 → GitHub(jsDelivr)
// （2026-12-31 容量対策 Phase 1／DriveApp最優先で完全画質取得）
//
// 使い方:
//   1) スクリプトプロパティ GITHUB_TOKEN を設定（必須）
//   2) kgMigrateDryRun() を実行 → 対象件数だけ返す（書き込みなし）
//   3) kgMigrateApply() を実行 → 各セルを書き換え
//      - 書き換え前に対象セルの控えを「画像バックアップ_20261231」タブへ自動退避
//      - 取得は DriveApp（オリジナル完全画質）→ uc?export=download → thumbnail-fallback の順
//      - 6分制限に引っかかった場合は再実行すれば続きから進む：
//        既に書き換え済み＝driveを含まないセルは自動スキップ
//   4) 移行結果はマスタ内タブ「画像移行_20261231」に1行/画像で記録
//      （status / method / bytes つき。サムネイル品質で移行したものは 'ok(サムネイル品質)'）
//
// Script Property GITHUB_IMAGE_REPOS の既定（カンマ区切り・順に試行）:
//   n2007osakadensi-art/Kansai-event-guide-images（あふれたら -images-2, -3 … を追記）
// ============================================================
var KG_MIGRATE_TAG = '画像移行_20261231';
var KG_BACKUP_TAG = '画像バックアップ_20261231';
var KG_MIGRATE_TABS = [
  { name: 'events', idCol: 'id', imgCol: 'imageUrl' },
  { name: 'events_lite', idCol: 'id', imgCol: 'imageUrl' }
];

function kgMigrateDryRun() {
  return kgMigrateDriveImagesToGithub_(false);
}
function kgMigrateApply() {
  return kgMigrateDriveImagesToGithub_(true);
}

// DriveのファイルIDから画像blobを取得（完全画質優先）。失敗時はnull
function kgFetchDriveImageBlob_(fileId, origUrl) {
  // ① DriveApp: オリジナルファイル（最高画質）
  try {
    var f = DriveApp.getFileById(fileId);
    var b = f.getBlob();
    var bytes = b.getBytes();
    if (bytes && bytes.length) return { blob: b, method: 'driveapp' };
  } catch (eDrive) { /* 権限・未共有など → ②へ */ }
  // ② uc?export=download: 元ファイル本体（HTMLの確認ページは弾く）
  try {
    var resp = UrlFetchApp.fetch('https://drive.google.com/uc?export=download&id=' + encodeURIComponent(fileId), { muteHttpExceptions: true });
    var code = resp.getResponseCode();
    var b2 = resp.getBlob();
    var ct2 = String(b2.getContentType() || '').toLowerCase();
    var bytes2 = b2.getBytes();
    if (code >= 200 && code < 300 && bytes2 && bytes2.length && ct2.indexOf('html') < 0) {
      return { blob: b2, method: 'uc-download' };
    }
  } catch (eUc) { /* ③へ */ }
  // ③ サムネイル（sz=w1600 など。画質は落ちる）
  try {
    var resp3 = UrlFetchApp.fetch(origUrl, { muteHttpExceptions: true });
    var code3 = resp3.getResponseCode();
    var b3 = resp3.getBlob();
    var bytes3 = b3.getBytes();
    if (code3 >= 200 && code3 < 300 && bytes3 && bytes3.length) {
      return { blob: b3, method: 'thumbnail-fallback' };
    }
    return { blob: null, method: 'fetch ' + code3, bytes: 0 };
  } catch (eFetch) {
    return { blob: null, method: 'fetch例外 ' + String(eFetch && eFetch.message || eFetch).slice(0, 120), bytes: 0 };
  }
}

function kgMigrateDriveImagesToGithub_(apply) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var log = ss.getSheetByName(KG_MIGRATE_TAG);
  if (!log) {
    log = ss.insertSheet(KG_MIGRATE_TAG);
    log.appendRow(['timestamp', 'tab', 'row', 'eventId', 'driveUrl', 'newUrl', 'status', 'method', 'bytes']);
  } else {
    // 旧7列ヘッダなら method/bytes を足す（既存行はそのまま）
    var lastCol = log.getLastColumn();
    if (lastCol < 9) {
      if (lastCol < 8) log.getRange(1, 8).setValue('method');
      log.getRange(1, 9).setValue('bytes');
    }
  }
  var report = { apply: apply, githubLastError: '', tabs: [], remaining: 0, fetchPolicy: 'DriveApp(完全画質) → uc?export=download → thumbnail-fallback(1600px) の順' };
  // 書き換え前に必ずバックアップを作成（存在しなければ新規作成してから適用）
  if (apply) {
    kgBackupDriveImages_(ss);
  }
  for (var t = 0; t < KG_MIGRATE_TABS.length; t++) {
    var conf = KG_MIGRATE_TABS[t];
    var sh = ss.getSheetByName(conf.name);
    if (!sh) { report.tabs.push({ tab: conf.name, error: 'tab not found' }); continue; }
    var head = headerIndex(sh);
    var idC = head[conf.idCol], imgC = head[conf.imgCol];
    var last = sh.getLastRow();
    var data = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    var rows = [];
    for (var r = 0; r < data.length; r++) {
      var v = String(data[r][imgC] || '');
      if (v.indexOf('drive.google.com') >= 0) {
        rows.push({ row: r + 2, id: String(data[r][idC] || ''), url: v });
      }
    }
    var stat = { tab: conf.name, targets: rows.length, done: 0, failed: 0, skipped: 0, errors: [] };
    if (apply) {
      for (var i = 0; i < rows.length; i++) {
        var item = rows[i];
        var m = item.url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
        var fileId = m && m[1];
        if (!fileId) {
          stat.skipped++;
          log.appendRow([new Date(), conf.name, item.row, item.id, item.url, '', 'SKIPPED-NOID', '-', '-']);
          continue;
        }
        var name = 'drive-' + fileId;
        var got = kgFetchDriveImageBlob_(fileId, item.url);
        var ghUrl = null, method = got.method || 'unknown', nBytes = 0;
        if (got.blob) {
          var ct = String(got.blob.getContentType() || '').toLowerCase();
          var ext = kgGhExt_(ct);
          // DriveApp の元ファイル名の拡張子を優先（jpg→jpg のまま）
          var origName = '';
          try { origName = String(got.blob.getName() || ''); } catch (eN) {}
          var mExt = origName.match(/\.(jpe?g|png|gif|webp|svg|avif)$/i);
          if (mExt) ext = '.' + mExt[1].toLowerCase().replace('jpeg', 'jpg');
          name = name + ext;
          nBytes = got.blob.getBytes().length;
          ghUrl = kgGithubUploadImage_(got.blob.setName(name), name);
        } else {
          stat.errors.push(method + ' row ' + item.row);
        }
        if (ghUrl) {
          sh.getRange(item.row, imgC + 1).setValue(ghUrl);
          var st = (method === 'thumbnail-fallback') ? 'ok(サムネイル品質)' : 'ok';
          log.appendRow([new Date(), conf.name, item.row, item.id, item.url, ghUrl, st, method, nBytes]);
          stat.done++;
        } else {
          log.appendRow([new Date(), conf.name, item.row, item.id, item.url, KG_GH_LAST_ERROR, 'FAILED', method, nBytes]);
          stat.failed++;
        }
      }
    } else {
      stat.sample = rows.slice(0, 5).map(function (x) { return { row: x.row, id: x.id, url: x.url.slice(0, 80) }; });
    }
    report.tabs.push(stat);
    report.remaining += rows.length - stat.done;
  }
  report.githubLastError = KG_GH_LAST_ERROR;
  return report;
}


// 対象セルを「画像バックアップ_20261231」タブへ退避（存在時はスキップ＝冪等）
function kgBackupDriveImages_(ss) {
  if (ss.getSheetByName(KG_BACKUP_TAG)) return { created: false };
  var bak = ss.insertSheet(KG_BACKUP_TAG);
  bak.appendRow(['timestamp', 'tab', 'row', 'eventId', 'imageUrl']);
  var now = new Date();
  for (var t = 0; t < KG_MIGRATE_TABS.length; t++) {
    var conf = KG_MIGRATE_TABS[t];
    var sh = ss.getSheetByName(conf.name);
    if (!sh) continue;
    var head = headerIndex(sh);
    var idC = head[conf.idCol], imgC = head[conf.imgCol];
    var last = sh.getLastRow();
    var data = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    var batch = [];
    for (var r = 0; r < data.length; r++) {
      var v = String(data[r][imgC] || '');
      if (v.indexOf('drive.google.com') >= 0) {
        batch.push([now, conf.name, r + 2, String(data[r][idC] || ''), v]);
        if (batch.length >= 500) { bak.getRange(bak.getLastRow() + 1, 1, batch.length, 5).setValues(batch); batch = []; }
      }
    }
    if (batch.length) bak.getRange(bak.getLastRow() + 1, 1, batch.length, 5).setValues(batch);
  }
  return { created: true };
}

// バックアップだけ先に実行したいとき用（値の変更なし）
function kgBackupDriveImages() {
  return kgBackupDriveImages_(SpreadsheetApp.getActiveSpreadsheet());
}
