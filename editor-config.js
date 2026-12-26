/* 編集入力の送信先。
   2026-12-09 仕組み変更: 主経路は GAS 編集用ゲートウェイへの直接送信
   （uploadEndpoint。下の KGSendPayload）。ゲートウェイがその場でシートへ
   反映し、成否と新規IDを返すため、容量上限・無言の失敗・反映待ちがない。
   Google フォーム経路はゲートウェイ未設置の間だけの予備経路として残す
   （フォームには容量上限があり、実測で送信データ約51KBで Google 側が
   拒否し、アプリからは拒否が見えないまま送信全体が消える）。
   旧々経路（FormSubmit AJAX→受付メール）は応答劣化のため 2026-11-26 廃止。
   フォーム: 「関西イベントガイド 編集入力」(formId 1u4_zvCv7lwvlvzZsbLPotIPpSXC7XEXRWN3r9AYsl0c)
   項目: 件名 entry.1080706032 / 送信内容JSON entry.1332259934 */
window.KG_EDITOR_CONFIG = {
  formAction: 'https://docs.google.com/forms/d/e/1FAIpQLSdvq5Z1iDgxDit1pvXNDUPg-VDT7g6EZl-4HAZmanXMJaq8wg/formResponse',
  formSubjectEntry: 'entry.1080706032',
  formPayloadEntry: 'entry.1332259934',
  /* GAS編集用ゲートウェイのWebアプリURL。送信の主経路であり、
     画像アップロード先も兼ねる。editor-gateway.gs をウェブアプリとして
     デプロイしたら、そのURLをここへ入れる。空の間は送信が Google
     フォーム経由（予備経路）になり、画像の貼り付けは容量制限を受ける */
  uploadEndpoint: 'https://script.google.com/macros/s/AKfycbzkh_zMgrR4FW-KQhJcWccIPC2J4WoczVX2nwvd26k_RYpu493jC4lEU2DrRT5e-MwN/exec',
  /* アップロード用トークン。GAS側のスクリプトプロパティ KG_UPLOAD_TOKEN と
     同じ値を入れた場合のみ照合される（両方空なら照合なし） */
  uploadToken: ''
};

/* 送信の共通経路（2026-12-09）: 編集フォーム・プロフィール編集・管理操作の
   送信はすべてここを通る。
   uploadEndpoint が設定されていればゲートウェイへ直接送り、結果JSONを返す。
   ゲートウェイが明示的に拒否した場合は二重適用を避けるためフォームへ送らない。
   通信が切れた場合は「適用済みの可能性あり（uncertain）」として返し、
   呼び出し側の反映確認で判定する（フォームへの再送はしない）。
   戻り値: {ok, via:'gateway'|'form', id?, error?, uncertain?} */
/* 管理トークンの解決（2026-12-09）: 公開コード（uploadToken）には入れず、
   端末内の localStorage（設定→管理トークンで保存）を優先する */
window.kgAdminToken = function () {
  var cfg = window.KG_EDITOR_CONFIG || {};
  try { var t = localStorage.getItem('kg_admin_token_v1'); if (t) return t; } catch (e) {}
  return cfg.uploadToken || '';
};

async function kgSendPayloadNow(payload, ctl) {
  var cfg = window.KG_EDITOR_CONFIG || {};
  /* 管理者の本人確認（2026-12-10）: submitter が admin の送信には、ログイン中の
     Google の ID トークンを添付する。GAS 側はトークンを照合し、管理者本人の
     ものでなければ適用しない（フォームの宛先が公開されていても、「admin と
     名乗るだけ」の送信は通らない）。トークンが取れない（Google 未ログインの）
     場合は、無言で落ちる送信になる前に、理由を返して止める */
  if (payload && payload.submitter === 'admin' && !payload.idToken) {
    var idTok = '';
    try { if (typeof window.kgCurrentIdToken === 'function') idTok = await window.kgCurrentIdToken(); } catch (e) {}
    if (!idTok) return { ok: false, via: 'form', error: '管理者の保存には Google ログイン（本人確認）が必要です。アカウント画面でログインしてから送ってください。' };
    payload.idToken = idTok;
  }
  if (cfg.uploadEndpoint) {
    /* オフライン明示時は無駄な待機をせず即未達として返す（通信復帰時に自動再送） */
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: false, via: 'gateway', code: 'offline', retryable: true, error: 'オフラインのため未送信です。通信回復後に自動で再送します' };
      }
    } catch (_oe) {}
    /* v1162 ロック混雑の自動再試行: GASが code=kg-busy（未適用）を返した
       場合と、旧GASの「ロックのタイムアウト」例外の場合だけ、同じ送信を
       間隔をあけて送り直す。未適用が明示されているので二重適用にならない。
       応答が読めない uncertain は適用済みの可能性があるため再送しない。 */
    var reqTimeoutMs = (payload && Number(payload._timeoutMs) > 0) ? Number(payload._timeoutMs) : 0;
    var kgBusyWaits = [2000, 5000, 10000];
    for (var kgAttempt = 0; kgAttempt <= kgBusyWaits.length; kgAttempt++) {
    try {
      if (ctl && ctl.signal && ctl.signal.aborted) {
        if (payload && payload.kind === 'draftPrepare') return { ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-aborted' };
        return { ok: false, via: 'gateway', uncertain: true };
      }
      var bodyObj = {};
      for (var k in payload) bodyObj[k] = payload[k];
      delete bodyObj.__kgAuthRetried;
      delete bodyObj._timeoutMs;
      bodyObj.token = window.kgAdminToken();
      /* 応答が返らない送信で送信キュー全体を止めない。タイムアウト計測は
         キュー待機中ではなく実送信開始時（ここ）から開始し、kg-busy再試行時は
         試行ごとに新しい制限時間を与える */
      var fetchCtl = ctl, fetchTimer = null;
      if (!fetchCtl && typeof AbortController !== 'undefined') {
        fetchCtl = new AbortController();
        fetchTimer = reqTimeoutMs ? setTimeout(function () { fetchCtl.abort(); }, reqTimeoutMs) : setTimeout(function () { fetchCtl.abort(); }, 40000);
      }
      /* 応答ヘッダー受信の段階でタイマーを解除しない。GASは処理が終わって
         から応答本文を返すため、ヘッダーで解除すると本文が遅れた場合に
         json()が無期限待ちになり、直列の送信キュー全体が止まる
         （2026-12-25 送信停止対策）。json()の読み取りまで同じタイマーで
         打ち切る（打ち切るとここから下へ進み、j=null→uncertain として
         反映確認・自動再送へ回る。abort例外は従来どおり外側で拾う） */
      var r, j = null;
      try {
        r = await fetch(cfg.uploadEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(bodyObj), signal: fetchCtl ? fetchCtl.signal : undefined });
        try { j = await r.json(); } catch (eJ) { j = null; }
      } finally { if (fetchTimer) clearTimeout(fetchTimer); }
      if (j && j.ok) return { ok: true, via: 'gateway', id: j.id || '', duplicate: !!j.duplicate,
        ids: j.ids, prepared: j.prepared, skipped: j.skipped, imageCount: j.imageCount, warnings: j.warnings };
      var kgBusy = !!(j && (j.code === 'kg-busy' || j.busy || j.retryable
        || /ロックのタイムアウト|lock timeout/i.test(String(j.error || ''))));
      if (kgBusy) {
        if (kgAttempt < kgBusyWaits.length) {
          await new Promise(function (res) { setTimeout(res, kgBusyWaits[kgAttempt]); });
          continue;
        }
        return { ok: false, via: 'gateway', code: 'kg-busy', busy: true, retryable: true,
          error: '混雑のため未適用です。反映待ちから自動で再送します' };
      }
      /* v1085: 本人確認トークンの期限切れで明示的に拒否された場合だけ、
         トークンを強制更新して1回だけ送り直す（明示拒否なので二重適用なし。
         一時的な認証エラーでログアウト扱いにしない） */
      if (j && payload && payload.submitter === 'admin' && !payload.__kgAuthRetried && /token|auth|login|ログイン|本人確認/i.test(String(j.error || '')) && typeof window.kgCurrentIdToken === 'function') {
        var nt = '';
        try { nt = await window.kgCurrentIdToken(true); } catch (e) {}
        if (nt && nt !== payload.idToken) {
          var p2 = {};
          for (var k2 in payload) p2[k2] = payload[k2];
          p2.idToken = nt; p2.__kgAuthRetried = true;
          return await kgSendPayloadNow(p2, ctl);
        }
      }
      if (j) return { ok: false, via: 'gateway', error: j.error || 'gateway error', code: j.code || '' };
      if (payload && payload.kind === 'draftPrepare' && ctl && ctl.signal && ctl.signal.aborted) {
        return { ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-aborted' };
      }
      return { ok: false, via: 'gateway', uncertain: true };
    } catch (e) {
      if (payload && payload.kind === 'draftPrepare' && ctl && ctl.signal && ctl.signal.aborted) {
        return { ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-aborted' };
      }
      return { ok: false, via: 'gateway', uncertain: true };
    }
    }
  }
  var cleanPayload = {};
  for (var kp in payload) { if (kp !== '__kgAuthRetried' && kp !== '_timeoutMs') cleanPayload[kp] = payload[kp]; }
  var payloadJson = JSON.stringify(cleanPayload);
  if (payloadJson.length > 34000) {
    return { ok: false, via: 'form', error: '送信データが大きすぎてフォーム経路では送れません（' + Math.round(payloadJson.length / 1024) + 'KB）。画像を減らすか、時間を置いて再送してください。' };
  }
  var body = new URLSearchParams();
  body.set(cfg.formSubjectEntry, cleanPayload._subject || '【編集入力】');
  body.set(cfg.formPayloadEntry, payloadJson);
  await fetch(cfg.formAction, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), signal: ctl ? ctl.signal : undefined });
  return { ok: true, via: 'form' };
};

/* 連続投稿の送信キュー（2026-12-19 Kota指示 / v1286 本送信プリエンプト強化）:
   保存を連続しても、自分の送信同士がGASロックを取り合って
   kg-busy再試行（2/5/10秒待ち）を踏まないよう、本送信は
   1件ずつ順に送る。保存ボタン側は送信箱保持後に次へ進めるため、
   キュー待ちは作業を止めない。裏準備（draftPrepare）は任意の
   先行処理なので、本送信が到着したら待機中の裏準備を破棄し、
   実行中の裏準備も即 abort して本送信へすぐ席を譲る。 */
var kgSendQueue = [];
var kgSendRunning = false;
var kgPrepareQueued = null;
var kgActivePrepareCtl = null;
function kgSendPump() {
  if (kgSendRunning) return;
  var job = kgSendQueue.shift();
  if (!job) {
    if (kgPrepareQueued) { job = kgPrepareQueued; kgPrepareQueued = null; }
    else return;
  }
  kgSendRunning = true;
  var isPrep = !!(job.payload && job.payload.kind === 'draftPrepare');
  if (isPrep && !job.ctl && typeof AbortController !== 'undefined') {
    job.ctl = new AbortController();
  }
  if (isPrep) kgActivePrepareCtl = job.ctl || null;
  /* 応答が決着しない送信でもキュー全体を止めない。大容量画像送信は180秒、
     通常は120秒の見張りを付け、決着しなければ uncertain として打ち切り、
     次の送信へ進む */
  var watchMs = (job.payload && Number(job.payload._timeoutMs) > 90000) ? 180000 : 120000;
  var kgJobDone = false;
  var kgJobFinish = function (v) {
    if (kgJobDone) return;
    kgJobDone = true;
    clearTimeout(kgJobWatch);
    if (isPrep && kgActivePrepareCtl === job.ctl) kgActivePrepareCtl = null;
    job.resolve(v);
    kgSendRunning = false;
    kgSendPump();
  };
  var kgJobWatch = setTimeout(function () {
    kgJobFinish({ ok: false, via: 'gateway', uncertain: true, error: '送信の応答が時間内に決着しませんでした（適用済みの可能性あり）' });
  }, watchMs);
  kgSendPayloadNow(job.payload, job.ctl).then(kgJobFinish, function (e) {
    kgJobFinish({ ok: false, via: 'gateway', uncertain: true, error: String((e && e.message) || e || '') });
  });
}
window.KGSendPayload = function (payload, ctl) {
  return new Promise(function (resolve) {
    if (payload && payload.kind === 'draftPrepare') {
      if (kgSendRunning || kgSendQueue.length) {
        resolve({ ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-skipped' });
        return;
      }
      if (kgPrepareQueued) kgPrepareQueued.resolve({ ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-skipped' });
      kgPrepareQueued = { payload: payload, ctl: ctl, resolve: resolve };
      kgSendPump();
      return;
    }
    /* 本送信が来たら待機中・実行中の裏準備を即中断して待たせない */
    if (kgPrepareQueued) {
      kgPrepareQueued.resolve({ ok: false, via: 'gateway', skipped: true, code: 'kg-prepare-skipped' });
      kgPrepareQueued = null;
    }
    if (kgActivePrepareCtl) {
      try { kgActivePrepareCtl.abort(); } catch (_ae) {}
      kgActivePrepareCtl = null;
    }
    kgSendQueue.push({ payload: payload, ctl: ctl, resolve: resolve });
    kgSendPump();
  });
};
