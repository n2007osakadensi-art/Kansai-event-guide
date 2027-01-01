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
      dictAdd: 1, dictDelete: 1, intakeRelease: 1, intakeReject: 1, profileDelete: 1,
      artist: 1, venue: 1, organizer: 1, checkMark: 1, checkAdd: 1, checkNote: 1,
      checkClear: 1, checkRoutes: 1, memoSet: 1, artistProfile: 1, venueProfile: 1 };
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
      var subLock = LockService.getScriptLock();
      subLock.waitLock(30000);
      try {
        var hr = kgHandleFormResponse_(kgPublicSs_(), data);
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
    var bname = 'editor-' + new Date().getTime() + '-' + name.replace(/\.[^.]*$/, '') + (typeof kgGhExt_ === 'function' ? kgGhExt_(mime) : '.jpg');
    var blob = Utilities.newBlob(bytes, mime, bname);
    var ghUrl = (typeof kgGithubUploadImage_ === 'function') ? kgGithubUploadImage_(blob, bname) : null;
    var url = ghUrl;
    if (!url) {
      var folder = imageFolder_();
      var file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w4096';
    }
    return kgGatewayJson_({ ok: true, url: url });
  } catch (err) {
    return kgGatewayJson_({ ok: false, error: String(err) });
  }
}

function kgGatewayJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return kgGatewayJson_({ ok: true, service: 'editor-gateway', role: 'submit+image-upload+fetch' });
}
