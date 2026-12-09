// version: 2026-12-09e（案内文に自分のプロフィールの直接編集を追加。統合版 kg-all と同一内容）
/**
 * 関西イベントガイド: 会員コード発行の GAS 化（完成版・未稼働）
 *
 * 役割: アーティスト・主催者・会場からの登録申し込み（Googleフォーム）を受けて、
 * 本人確認（プロフィール実在・公式リンク一致・名前一致）を公開シート照合で行い、
 * 会員コードを発行して返信の下書きを作るところまでを、Claude を介さずに行う。
 * 仕様の正本は guide-docs/specs/artist-organizer-code-issuance-spec-20261126.md、
 * 発行手順の正本は issue_role_code.py（管理画面の発行と台帳＝アカウント用シートの
 * kv レジストリを共有する。本ファイルの kv 書き込みは同スクリプトと同一形式）。
 *
 * ★残る運営者作業（これが終わるまで稼働しない）:
 * 1. 申し込み用 Google フォームは未作成。作成して KG_ISSUE_CONFIG.FORM_ID に
 *    フォームIDを記入すること（質問の文言は kgIssueParse_ の候補に合わせる。
 *    手順の詳細は kg-issuance-setup.md）。
 * 2. kgSetupIssuance() を1回実行して30分ごとのトリガーを作る。
 * 3. テスト送信で照合・保留の動きを確認してから、発行の有効化
 *    （KG_ISSUE_CONFIG.ISSUE_ENABLED を true へ）を判断する。
 *
 * 安全側の実装（歯止め）:
 * - ISSUE_ENABLED が false の間は、確認（照合）までで止まり、コード発行
 *   （アカウント台帳への書き込み）も下書き作成も行わない。
 * - メールは即時送信しない。GmailApp.createDraft で「下書き」を作るだけ。
 *   実際に送るかどうかは人が下書きを確認して判断する。
 * - コードそのものはシート・ログのどこにも書かない（保存はハッシュのみ、
 *   という従来設計どおり）。発行したコードは返信下書きの中にだけ現れる。
 * - 判断に迷う・一致しない申し込みは発行せず「保留」として発行台帳へ記録する。
 *
 * 発行台帳の置き場（2026-12-06 設計）:
 * - アカウント用シート（非公開、KG_ISSUE_CONFIG.ACCOUNT_SHEET_ID）の
 *   「発行台帳」タブに、処理結果（発行／保留／テスト却下／エラー）を1件1行で残す。
 *   account-sync/Code.gs が使う台帳タブは「kv」で、本タブとは衝突しない。
 * - アカウント用シートは非公開なので、申し込み者のメールアドレスも台帳に
 *   記録できる（公開シートの更新履歴には書かない）。
 * - 台帳への記録に失敗しても処理自体は止めない（Logger に残す）。
 *
 * 仕様（正本）との主な差分:
 * - 受付経路: 仕様は Muse メール宛てのメール受付。GAS 版は Google フォーム
 *   受付に置き換える（メール受付の定期処理は従来の Muse 側ジョブが継続）。
 * - 返信形態: 仕様は申し込みメールへの Re: 返信。フォーム経由では元のメールが
 *   無いため、宛先＝申し込みメールアドレス・固定件名の新規メールの下書きを作る。
 *
 * 依存（同じ Apps Script プロジェクトに置くこと）:
 * - kg-intake.gs / kg-editor.gs と同じプロジェクトに貼る。共有ヘルパー
 *   （kgPublicSs_ / headerIndex / pickKey_）と、プロフィール定義
 *   （PROFILE_TABS_ / PROFILE_JSON_KEYS_、kg-editor.gs 側）を使う。
 */

// ===== 設定 =====
var KG_ISSUE_CONFIG = {
  FORM_ID: '1DLSWKn3vjkExhYv_7kKh5zcKlfaO0HRPWL4MfaDBkiw', // 申し込みフォーム（2026-12-09 作成済み）
  // アカウント同期の入口URL（account-config.js の syncEndpoint と同じもの）
  SYNC_ENDPOINT: 'https://script.google.com/macros/s/AKfycbzkh_zMgrR4FW-KQhJcWccIPC2J4WoczVX2nwvd26k_RYpu493jC4lEU2DrRT5e-MwN/exec',
  ISSUE_ENABLED: false, // true にするまで発行・下書き作成は行わない（有効化は運営者の判断）
  SITE_URL: 'https://n2007osakadensi-art.github.io/Kansai-event-guide/',
  ACCOUNT_SHEET_ID: '1Rwvlts_kS6RmwRN_0cWMt1fDyVnltzvi0QZz4jIdDBs', // アカウント用シート（非公開）
  LEDGER_TAB: '発行台帳' // account-sync/Code.gs の台帳タブ「kv」とは別名で衝突しない
};
var KG_ISSUE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // issue_role_code.py の ALPHA と同一（31文字）
var KG_ISSUE_ROLES = { 'アーティスト': 'artist', '主催者': 'organizer', '会場': 'venue' };

// ===== 設置 =====
function kgSetupIssuance() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgProcessIssuanceForm') return; // 既に設置済み
  }
  ScriptApp.newTrigger('kgProcessIssuanceForm').timeBased().everyMinutes(30).create();
}

// ===== フォーム回答の処理 =====
function kgProcessIssuanceForm() {
  if (!KG_ISSUE_CONFIG.FORM_ID) return; // フォーム未設定の間は何もしない
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var props = PropertiesService.getScriptProperties();
    var lastTime = parseInt(props.getProperty('kgIssueLastTime') || '0', 10);
    var seenIds = {};
    try { (JSON.parse(props.getProperty('kgIssueIds') || '[]')).forEach(function (x) { seenIds[x] = true; }); } catch (e) {}
    var form = FormApp.openById(KG_ISSUE_CONFIG.FORM_ID);
    var responses = form.getResponses();
    var ss = kgPublicSs_(); // プロフィール照合先は公開シート（ID指定で開く）
    var newLastTime = lastTime, newIds = [];
    for (var i = 0; i < responses.length; i++) {
      var resp = responses[i];
      var ts = resp.getTimestamp().getTime();
      if (ts < lastTime) continue;
      var rid = resp.getId();
      if (ts === lastTime && seenIds[rid]) continue;
      try { kgHandleIssuance_(ss, resp); } catch (e) {
        kgIssueLedger_('エラー', '', '', '', '', '', '自動処理でエラー: ' + e.message, rid);
      }
      if (ts > newLastTime) { newLastTime = ts; newIds = [rid]; }
      else newIds.push(rid);
    }
    if (newLastTime > lastTime || newIds.length) {
      props.setProperty('kgIssueLastTime', String(newLastTime));
      props.setProperty('kgIssueIds', JSON.stringify(newIds.slice(-50)));
    }
  } finally {
    lock.releaseLock();
  }
}

// 回答を {name, role, email, official, linkName, rawText} に読み替える
// 質問の特定はタイトルの候補で引く（フォーム作成時に文言を合わせること）
function kgIssueParse_(resp) {
  var items = resp.getItemResponses();
  var app = { name: '', role: '', email: '', official: '', linkName: '', rawText: '' };
  var fields = [
    { key: 'name', cands: ['名前', 'アーティスト名', '団体名', '会場名', 'お名前'] },
    { key: 'role', cands: ['種別', '区分', '登録の種別'] },
    { key: 'email', cands: ['メールアドレス', '返信先', '連絡先'] },
    { key: 'official', cands: ['公式SNS', '公式サイト', '公式リンク', '公式'] },
    { key: 'linkName', cands: ['紐づけ', 'プロフィール名', '掲載名'] }
  ];
  for (var i = 0; i < items.length; i++) {
    var title = String(items[i].getItem().getTitle() || '');
    var ans = String(items[i].getResponse() || '').trim();
    app.rawText += title + ': ' + ans + '\n';
    for (var f = 0; f < fields.length; f++) {
      if (app[fields[f].key]) continue;
      for (var c = 0; c < fields[f].cands.length; c++) {
        if (title.indexOf(fields[f].cands[c]) >= 0) { app[fields[f].key] = ans; break; }
      }
    }
  }
  // フォームがメールアドレス収集を有効にしている場合はそちらを優先
  try {
    var em = resp.getRespondentEmail();
    if (em) app.email = em;
  } catch (e) {}
  app.role = KG_ISSUE_ROLES[app.role] || app.role;
  if (!app.linkName) app.linkName = app.name;
  return app;
}

function kgHandleIssuance_(ss, resp) {
  var app = kgIssueParse_(resp);
  var rid = resp.getId();
  if (/登録しないでください/.test(app.rawText)) {
    // テスト送信は発行しない（台帳にだけ残す）
    kgIssueLedger_('テスト却下', app.role, app.linkName, app.name, app.email, '', 'テスト送信のため発行しない', rid);
    return;
  }
  function hold(reason) {
    kgIssueLedger_('保留', app.role, app.linkName, app.name, app.email, '', reason, rid);
  }
  if (!app.name || !app.email || !app.official) return hold('必須不足（名前・メールアドレス・公式SNS/サイトのいずれかが空）');
  if (app.role !== 'artist' && app.role !== 'organizer' && app.role !== 'venue') {
    return hold('種別が特定できない: ' + app.role);
  }
  if (!ss) return hold('公開シートを開けない（kgPublicSs_ が null）');
  var ver = kgIssueVerify_(ss, app);
  if (!ver.ok) return hold(ver.reason);
  if (!KG_ISSUE_CONFIG.ISSUE_ENABLED) {
    return hold('確認は通過したが、未有効化（ISSUE_ENABLED=false）のため未発行');
  }
  var issued = kgIssueCode_(app.role, app.linkName, app.email);
  if (!issued.ok) return hold(issued.reason);
  kgIssueDraftReply_(app, issued.code);
  kgIssueLedger_('発行', app.role, app.linkName, app.name, app.email, issued.acct,
    '種別 ' + app.role + ' で発行し、返信の下書きを作成', rid);
  return { ok: true };
}

// ===== 本人確認（公開シート照合） =====
// プロフィールタブ（artists / venues / organizers）は name / json の2列だけ。
// 項目は json 内のキーから読む（キー定義は kg-editor.gs の PROFILE_JSON_KEYS_）。
// すべて一致したときだけ ok。1つでも欠ける・食い違う場合は理由つきで ng
function kgIssueVerify_(ss, app) {
  var tabName = PROFILE_TABS_[app.role];
  var sh = ss.getSheetByName(tabName);
  if (!sh) return { ok: false, reason: tabName + ' タブが見つからない' };
  var head = headerIndex(sh);
  var nameKey = pickKey_(head, PROFILE_NAME_KEYS_);
  var jsonKey = head['json'];
  if (nameKey == null || jsonKey == null) return { ok: false, reason: 'name / json 列が特定できない' };
  var data = sh.getDataRange().getValues();
  var row = null, profObj = null;
  for (var r = 1; r < data.length; r++) {
    var nm = String(data[r][head[nameKey]] || '').trim();
    if (nm !== app.linkName && nm !== app.name) continue;
    var obj = {};
    try { obj = JSON.parse(String(data[r][jsonKey] || '{}')) || {}; } catch (e) {
      return { ok: false, reason: 'プロフィール「' + nm + '」の json が壊れている' };
    }
    row = data[r]; profObj = obj; break;
  }
  if (!row) return { ok: false, reason: '紐づけ先プロフィール「' + app.linkName + '」がガイドに実在しない' };
  // 名前の一致（name列＝プロフィールのキー。本名表示がある場合は json の n も候補にする）
  var profNames = [String(row[head[nameKey]] || '').trim()];
  if (profObj.n) profNames.push(String(profObj.n).trim());
  var nameOk = false;
  for (var n = 0; n < profNames.length; n++) {
    if (app.name === profNames[n] || app.name === app.linkName) { nameOk = true; break; }
  }
  if (!nameOk) return { ok: false, reason: '申し込みの名前がプロフィール名と一致しない' };
  // 公式SNS／公式サイトの一致（json 内の公式リンクのいずれかと一致すること）
  var keyMap = PROFILE_JSON_KEYS_[app.role] || {};
  var profUrls = [];
  for (var f in keyMap) {
    if (f.indexOf('link') !== 0) continue;
    var v = String(profObj[keyMap[f]] || '').trim();
    if (v) profUrls.push(v);
  }
  // リンク系キーに無いURL値（YouTube等）も候補に含める
  for (var k in profObj) {
    var sv = String(profObj[k] || '').trim();
    if (/^https?:\/\//.test(sv) && profUrls.indexOf(sv) < 0) profUrls.push(sv);
  }
  if (!profUrls.length) return { ok: false, reason: 'プロフィールに公式リンクが登録されていない' };
  var matched = false;
  for (var u = 0; u < profUrls.length; u++) {
    if (kgIssueUrlMatch_(app.official, profUrls[u])) { matched = true; break; }
  }
  if (!matched) return { ok: false, reason: '申し込みの公式SNS／サイトがプロフィールの公式リンクと一致しない' };
  return { ok: true };
}

// URL の一致判定。正規化した完全一致か、同じサービスの同じハンドルなら一致とみなす
function kgIssueUrlMatch_(a, b) {
  if (kgIssueNormUrl_(a) === kgIssueNormUrl_(b)) return true;
  var ha = kgIssueHandle_(a), hb = kgIssueHandle_(b);
  return !!(ha && hb && ha === hb);
}

function kgIssueNormUrl_(u) {
  return String(u || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
}

// x.com / twitter.com / instagram.com のハンドルを 'service:handle' で返す
function kgIssueHandle_(u) {
  var s = kgIssueNormUrl_(u);
  var m = s.match(/^(x\.com|twitter\.com)\/([a-z0-9_]+)/);
  if (m) return 'x:' + m[2];
  m = s.match(/^instagram\.com\/([a-z0-9_.]+)/);
  if (m) return 'instagram:' + m[1];
  return '';
}

// ===== 発行台帳（アカウント用シートの「発行台帳」タブ） =====
// 列: 日時 / 結果 / 種別 / 紐づけ先 / 申し込み名 / メールアドレス / アカウントID / 理由・メモ / フォーム回答ID
// 台帳への記録失敗で処理を止めない（Logger に落とす）。
function kgIssueLedger_(result, role, linkName, name, email, acct, memo, respId) {
  try {
    var ss = SpreadsheetApp.openById(KG_ISSUE_CONFIG.ACCOUNT_SHEET_ID);
    var sh = ss.getSheetByName(KG_ISSUE_CONFIG.LEDGER_TAB);
    if (!sh) {
      sh = ss.insertSheet(KG_ISSUE_CONFIG.LEDGER_TAB);
      sh.appendRow(['日時', '結果', '種別', '紐づけ先', '申し込み名', 'メールアドレス', 'アカウントID', '理由・メモ', 'フォーム回答ID']);
    }
    var ts = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');
    sh.appendRow([ts, result, role || '', linkName || '', name || '', email || '', acct || '', memo || '', respId || '']);
  } catch (e) {
    Logger.log('kgIssueLedger_ failed: ' + e.message + ' / ' + result + ' ' + (memo || ''));
  }
}

// ===== 発行（issue_role_code.py の再現） =====
function kgIssueCode_(role, linkName, email) {
  var regKey = 'r:' + kgSha256Hex_('kg-role-registry:v1');
  var reg = kgIssueKv_('get', regKey);
  var accounts = (reg && reg.found && reg.value && reg.value.accounts) || [];
  for (var i = 0; i < accounts.length; i++) {
    var a = accounts[i];
    if (a.status === 'active' && a.role === role && a.linkName === linkName) {
      return { ok: false, reason: '同じ種別＋紐づけ先の有効なコードがすでにあります' };
    }
  }
  var norm = kgIssueRandomNorm_();
  var code = norm.slice(0, 5) + '-' + norm.slice(5, 10) + '-' + norm.slice(10, 15) + '-' + norm.slice(15, 20);
  var ch = kgSha256Hex_('kg-code:' + norm);
  var acct = kgSha256Hex_(Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now());
  var now = Date.now();
  kgIssueKv_('merge', 'm:' + acct, {
    events: [], artists: [], updatedAt: now, codeHash: ch,
    role: role, linkName: linkName, contactEmail: email,
    issuedAt: now, issuedBy: 'admin', roleStatus: 'active'
  });
  kgIssueKv_('set', 'c:' + ch, { acct: acct });
  accounts.push({
    acct: acct, role: role, linkName: linkName,
    contactEmail: email, issuedAt: now, status: 'active'
  });
  kgIssueKv_('set', regKey, { accounts: accounts, updatedAt: now });
  return { ok: true, code: code, acct: acct };
}

// コードの乱数（20文字）。GAS には Python の secrets 相当が無いため、
// Utilities.getUuid()（UUID v4）を種にした SHA-256 のバイト列から、
// 剰余の偏りを避ける棄却サンプリングで ALPHA の文字を選ぶ。
function kgIssueRandomNorm_() {
  var len = KG_ISSUE_ALPHA.length;
  var limit = Math.floor(256 / len) * len; // これ以上のバイトは使わない
  var chars = [];
  while (chars.length < 20) {
    var seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + chars.length;
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
    for (var i = 0; i < bytes.length && chars.length < 20; i++) {
      var v = (bytes[i] + 256) % 256;
      if (v >= limit) continue;
      chars.push(KG_ISSUE_ALPHA.charAt(v % len));
    }
  }
  return chars.join('');
}

// アカウント同期の入口（Apps Script）へ issue_role_code.py と同じ形式で読み書きする
function kgIssueKv_(op, key, value) {
  if (!KG_ISSUE_CONFIG.SYNC_ENDPOINT) throw new Error('SYNC_ENDPOINT が未設定');
  var body = { op: op, key: key };
  if (value !== undefined) body.value = value;
  var resp = UrlFetchApp.fetch(KG_ISSUE_CONFIG.SYNC_ENDPOINT, {
    method: 'post', contentType: 'text/plain',
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
  var j = JSON.parse(resp.getContentText());
  if (!j || !j.ok) throw new Error('kv ' + op + ' failed: ' + (j && j.error));
  return j;
}

function kgSha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b + 256) % 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

// ===== 返信（下書きのみ・送信はしない） =====
function kgIssueDraftReply_(app, code) {
  var body = '[KGコード発行] 関西イベントガイドのアカウント登録のご案内です。\n\n' +
    '会員コード: ' + code + '\n\n' +
    'ログイン先: ' + KG_ISSUE_CONFIG.SITE_URL + '\n' +
    'ログイン方法: 画面右上の「未ログイン / 同期」ボタンから、会員コードを入力してください。\n' +
    '初回のみ Google 本人確認があり、コードがその Google アカウントに紐づきます。\n' +
    'コードは他人に教えないでください。\n' +
    'このコードでログインすると、関西イベントガイドの中で、ご自身が関係するイベント（出演する公演／主催する公演／会場で開催される公演）の新規登録・修正を直接行えます。' +
    '関係のないイベントは編集できません。既に登録されている公演は、新規登録ではなく、その公演を開いて修正してください。' +
    'ご自身のプロフィール（紹介文や公式リンクなど）も、プロフィール画面の「プロフィールの追加・修正」から直接編集できます。' +
    '登録・修正した内容は、確認のため運営が後からチェックします。';
  // 即時送信はせず、下書きを作るだけ（人が確認してから送る）
  GmailApp.createDraft(app.email, '関西イベントガイド アカウント登録のご案内', body);
}
