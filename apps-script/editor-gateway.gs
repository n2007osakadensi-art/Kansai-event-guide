// version: 2026-12-08b
/* 関西イベントガイド 編集用ゲートウェイ（Webアプリ）
 *
 * 役割（2026-12-07 変更）: スマホ対応版の編集フォームから貼り付け・
 * 選択された画像ファイルを受け取り、Googleドライブへ保存して
 * 表示用URLを返す。編集フォーム本体の送信は Google フォーム経由
 * （editor-config.js）で、このゲートウェイは画像アップロード専用。
 * 旧役割（「編集入力」タブへの行追加）はフォーム経路への移行で
 * 終了したため廃止した。
 *
 * 同じ Apps Script プロジェクト（kg-intake.gs 等と同じ）に置くこと。
 * kg-intake.gs の imageFolder_（保存先フォルダ）を使う。
 *
 * 設置方法:
 * 1. このファイルをプロジェクトに貼る（差し替え）
 * 2. デプロイ → 新しいデプロイ → ウェブアプリとして公開し、
 *    発行されたURLを editor-config.js の uploadEndpoint に設定する
 *    （アプリ側は未設定ならURL入力のみで動作する）
 *
 * リクエスト: POST JSON {kind:'imageUpload', name, mime, b64}
 * レスポンス: {ok:true, url} / {ok:false, error}
 * url はドライブのサムネイルURL（表示用、元画質のまま w4096 指定）
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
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
    var url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w4096';
    return kgGatewayJson_({ ok: true, url: url });
  } catch (err) {
    return kgGatewayJson_({ ok: false, error: String(err) });
  }
}

function kgGatewayJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return kgGatewayJson_({ ok: true, service: 'editor-gateway', role: 'image-upload+fetch' });
}
