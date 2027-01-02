/* プロフィール（アーティスト/会場）の追加・修正フォーム。
   スペース版ガイドのプロフィール保存項目に合わせ、現在の値を初期表示して
   申請形式で受付へ送る。受付でガイド本体に反映され、プロフィールデータが
   更新されると詳細画面に新しい値が出る（＝確認できる）。
   送信先はイベント編集と同じ受付口（editor-config.js）。 */
(function () {
  var cfg = window.KG_EDITOR_CONFIG || {};
  if (!cfg.formAction && !cfg.uploadEndpoint) return;
  var css = ''
    + '.kp-overlay{position:fixed;inset:0;background:rgba(10,10,20,.55);z-index:1200;display:none;align-items:flex-start;justify-content:center;padding:10px;box-sizing:border-box}'
    + '.kp-overlay.open{display:flex}'
    + '.kp-box{background:var(--surface,#fff);color:var(--text,#222);width:min(680px,100%);max-height:94dvh;display:flex;flex-direction:column;overflow:hidden;border-radius:14px;box-sizing:border-box;padding:0;box-shadow:0 12px 40px rgba(0,0,0,.35)}'
    + '.kp-top{flex:none;display:flex;align-items:center;justify-content:space-between;padding:12px 16px 8px}'
    + '.kp-scroll{overflow-y:auto;flex:1;padding:0 16px;-webkit-overflow-scrolling:touch}'
    + '.kp-top strong{font-size:16px}'
    + '.kp-x{width:44px;height:44px;border-radius:10px;border:1px solid var(--border,#ccc);background:transparent;color:inherit;font-size:18px;cursor:pointer}'
    + '.kp-box label{display:block;font-size:13px;font-weight:600;margin:14px 0 4px;line-height:1.45}'
    + '.kp-box input,.kp-box textarea{width:100%;box-sizing:border-box;font-size:16px;min-height:44px;padding:10px 12px;border:1px solid var(--border,#bbb);border-radius:10px;background:transparent;color:inherit}'
    + '.kp-box textarea{min-height:76px}'
    + '.kp-note{font-size:12.5px;color:var(--muted,#777);line-height:1.6;margin-top:8px}'
    + '.kp-status{font-size:13.5px;margin-top:12px;line-height:1.6}'
    + '.kp-sendbar{flex:none;display:flex;gap:10px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border,#ddd)}'
    + '.kp-send{flex:1;min-height:48px;border:0;border-radius:10px;background:var(--accent,#b8860b);color:#fff;font-size:15px;font-weight:700;cursor:pointer}'
    + '.kp-cancel{min-height:48px;padding:0 18px;border-radius:10px;border:1px solid var(--border,#bbb);background:transparent;color:inherit;font-size:15px;cursor:pointer}'
    + '.kp-mrow{border:1px solid var(--border,#bbb);border-radius:10px;padding:10px 12px 12px;margin-top:10px}'
    + '.kp-mhead{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px}'
    + '.kp-mhead span{font-size:13px;font-weight:700}'
    + '.kp-mdel{min-height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--border,#bbb);background:transparent;color:inherit;font-size:13px;cursor:pointer}'
    + '.kp-mrow label{margin-top:10px}'
    + '.kp-madd{width:100%;min-height:44px;margin-top:10px;border-radius:10px;border:1px dashed var(--border,#bbb);background:transparent;color:inherit;font-size:14px;cursor:pointer}'
    + '.kp-mbtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}'
    + '.kp-mbtns button{flex:1;min-height:40px;border-radius:10px;border:1px solid var(--border,#bbb);background:transparent;color:inherit;font-size:13.5px;cursor:pointer;min-width:150px}'
    + '.kp-img{border:1px solid var(--border,#bbb);border-radius:10px;padding:10px 12px 12px;margin-top:6px}'
    + '.kp-img-prev{display:block;max-width:100%;height:auto;border-radius:8px;margin:6px 0}'
    + '.kp-img-prev.round{width:72px;height:72px;object-fit:cover;border-radius:50%}'
    + '.kp-img-prev.wide{max-height:140px;object-fit:cover;width:100%}'
    + '.kp-img-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}'
    + '.kp-img-btns button{flex:1;min-width:104px;min-height:40px;border-radius:10px;border:1px solid var(--border,#bbb);background:transparent;color:inherit;font-size:13px;cursor:pointer;padding:0 6px}'
    + '.kp-img-state{font-size:12.5px;color:var(--muted,#777);margin-top:8px;line-height:1.5}'
    + '.kp-img input[type="text"]{margin-top:6px}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var ov = document.createElement('div');
  ov.className = 'kp-overlay';
  ov.innerHTML = '<div class="kp-box" role="dialog" aria-modal="true">'
    + '<div class="kp-top"><strong id="kp-title">プロフィールの追加・修正</strong><button type="button" class="kp-x" id="kp-close" aria-label="閉じる">✕</button></div>'
    + '<div class="kp-scroll"><div id="kp-fields"></div>'
    + '<p class="kp-note" id="kp-mainnote">現在のプロフィール値を表示しています。直す箇所だけ変更して送信してください。空欄にした項目は「未設定への変更」として送られます。送信内容は受付で確認され、ガイド本体のプロフィールに反映されます。反映後にこの画面を開き直すと新しい値で確認できます。</p>'
    + '<p class="kp-status" id="kp-status"></p></div>'
    + '<div class="kp-sendbar"><button type="button" class="kp-send" id="kp-send">送信する</button><button type="button" class="kp-cancel" id="kp-delete" style="color:#b92b37;display:none">このプロフィールを削除</button><button type="button" class="kp-cancel" id="kp-cancel">閉じる</button></div>'
    + '</div>';
  document.body.appendChild(ov);
  function $(id) { return ov.querySelector('#' + id); }
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function thumbUrl(u, w) { try { return (typeof kgThumbUrl === 'function') ? kgThumbUrl(u, w) : u; } catch (_) { return u; } }
  function field(label, id, val, area) {
    if (area) return '<label for="' + id + '">' + label + '</label><textarea id="' + id + '">' + esc(val) + '</textarea>';
    return '<label for="' + id + '">' + label + '</label><input id="' + id + '" type="text" value="' + esc(val) + '">';
  }
  var cur = { kind: '', name: '' };
  /* 保存事故対策（2026-12-19）: 未保存・送信中のまま閉じたり別プロフィールで
     上書きしたりしない。送信結果も成否を見てから知らせる */
  var kpDirty = false, kpSending = false;
  ov.addEventListener('input', function () { kpDirty = true; });
  ov.addEventListener('change', function () { kpDirty = true; });
  ov.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('button') && !e.target.closest('#kp-close,#kp-cancel,#kp-send,#kp-delete')) kpDirty = true;
  });
  function kpGuardClose() {
    if (kpSending) { $('kp-status').textContent = '送信中です。保存が終わるまで閉じないでください。'; return false; }
    if (!kpDirty) return true;
    return window.confirm('未保存の変更があります。保存せずに閉じますか？\n（プロフィール編集には下書き保存が無いため、入力内容は残りません）');
  }
  window.addEventListener('beforeunload', function (e) {
    if (!ov.classList.contains('open')) return;
    if (!kpSending && !kpDirty) return;
    e.preventDefault(); e.returnValue = '';
  });
  function memberRow(mb, idx) {
    mb = mb || {};
    return '<div class="kp-mrow">'
      + '<div class="kp-mhead"><span>メンバー' + (idx + 1) + '</span><button type="button" class="kp-mdel">削除</button></div>'
      + '<label>名前<input type="text" class="kp-m-n" value="' + esc(mb.n || '') + '"></label>'
      + '<label>役割<input type="text" class="kp-m-r" value="' + esc(mb.r || '') + '"></label>'
      + '<label>X<input type="text" class="kp-m-x" value="' + esc(mb.x || '') + '"></label>'
      + '<label>Instagram<input type="text" class="kp-m-i" value="' + esc(mb.i || '') + '"></label>'
      + '<label>所属グループ（任意）<input type="text" class="kp-m-g" value="' + esc(mb.g || '') + '"></label>'
      + imgWidgetHTML('mem-' + idx, 'アイコン画像', mb.ic || '', true, true)
      + '</div>';
  }
  /* スケジュール（プロフィール側、v759）: そのアーティスト／主催者自身の
     スケジュール。ガイドのイベントには載らず、そのページにだけ出る。
     プロフィールJSON では sc: [{d, t, p}] として保持される */
  function schedRow(s, idx) {
    s = s || {};
    return '<div class="kp-mrow kp-srow">'
      + '<div class="kp-mhead"><span>予定' + (idx + 1) + '</span><button type="button" class="kp-mdel kp-sdel">削除</button></div>'
      + '<label>日付<input type="date" class="kp-s-d" value="' + esc(s.d || '') + '"></label>'
      + '<label>タイトル<input type="text" class="kp-s-t" value="' + esc(s.t || '') + '" placeholder="例：〇〇ツアー 東京公演"></label>'
      + '<label>場所<input type="text" class="kp-s-p" value="' + esc(s.p || '') + '" placeholder="例：東京・Zepp Haneda／未定"></label>'
      + '</div>';
  }
  function schedBlockHTML(p) {
    return '<label>スケジュール（日程だけの予定・遠征など。ガイドのイベントには載らず、このページにだけ出ます）</label><div id="kp-scheds">'
      + (p.sc || []).map(function (s, i) { return schedRow(s, i); }).join('')
      + '</div><button type="button" class="kp-madd" id="kp-sadd">＋ 予定を追加</button>';
  }
  function renumberScheds() {
    var rows = ov.querySelectorAll('.kp-srow');
    for (var i = 0; i < rows.length; i++) {
      var sp = rows[i].querySelector('.kp-mhead span');
      if (sp) sp.textContent = '予定' + (i + 1);
    }
  }
  function rowsToSchedules() {
    var out = [];
    ov.querySelectorAll('.kp-srow').forEach(function (row) {
      function rv(cls) { var el = row.querySelector(cls); return el ? el.value.trim() : ''; }
      var d = rv('.kp-s-d');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      out.push({ date: d, title: rv('.kp-s-t'), place: rv('.kp-s-p') });
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return out;
  }
  var mTextManual = false;
  function parseMemberLines(text) {
    return String(text || '').split('\n').map(function (line) {
      var parts = line.split(/[|｜]/).map(function (x) { return x.trim(); });
      return { n: parts[0] || '', r: parts[1] || '', x: parts[2] || '', i: parts[3] || '', g: parts[4] || '' };
    }).filter(function (mb) { return mb.n; });
  }
  function memberLine(mb) { return [mb.n || '', mb.r || '', mb.x || '', mb.i || '', mb.g || ''].join(' | '); }
  /* プロフィール画像の設定（v203、Kota指示 2026-11-27）: 添付／URL／X・Instagramのアイコン引用。
     ここでは「どう変えるか」の指示だけを作り、実際の取得・反映は受付（取り込み）が行う */
  var imgState = {};
  var memSeq = 1000;
  function imgModeText(st) {
    if (!st || st.mode === 'keep') return '変更しません';
    if (st.mode === 'url') return 'このURLの画像を設定します';
    if (st.mode === 'x') return 'Xのアイコンを設定します（送信時に公式アカウントから取得）';
    if (st.mode === 'instagram') return 'Instagramのアイコンを設定します（送信時に公式アカウントから取得）';
    if (st.mode === 'upload') return '添付した画像を設定します';
    if (st.mode === 'clear') return '画像を外します';
    return '';
  }
  function imgWidgetHTML(id, label, curUrl, allowSNS, round) {
    var h = '<label>' + label + '</label><div class="kp-img" data-imgbox="' + id + '">';
    if (curUrl) h += '<img referrerpolicy="no-referrer" class="kp-img-prev ' + (round ? 'round' : 'wide') + '" data-imgprev src="' + esc(thumbUrl(curUrl, round ? 160 : 640)) + '" data-orig="' + esc(curUrl) + '" alt="" decoding="async" onerror="if(!this.dataset.o){this.dataset.o=1;this.src=this.dataset.orig}else{this.style.display=\'none\'}">';
    else h += '<p class="kp-img-state" style="margin-top:0">現在、画像は設定されていません。</p>';
    h += '<input type="text" data-imgurl placeholder="画像のURLを貼る">'
      + '<div class="kp-img-btns">'
      + '<button type="button" data-imgact="url" data-imgid="' + id + '">URLで設定</button>'
      + (allowSNS ? '<button type="button" data-imgact="x" data-imgid="' + id + '">Xのアイコンを使う</button><button type="button" data-imgact="instagram" data-imgid="' + id + '">Instagramのアイコンを使う</button>' : '')
      + '<button type="button" data-imgact="file" data-imgid="' + id + '">画像を添付</button>'
      + '<button type="button" data-imgact="clear" data-imgid="' + id + '">外す</button>'
      + '<button type="button" data-imgact="keep" data-imgid="' + id + '">変更しない</button>'
      + '</div>'
      + '<input type="file" accept="image/*" data-imgfile="' + id + '" style="display:none">'
      + '<p class="kp-img-state" data-imgstate>' + imgModeText(imgState[id]) + '</p></div>';
    return h;
  }
  function imgSetState(id, st) {
    imgState[id] = st;
    var box = ov.querySelector('[data-imgbox="' + id + '"]');
    if (!box) return;
    var line = box.querySelector('[data-imgstate]');
    if (line) line.textContent = imgModeText(st);
    var prev = box.querySelector('[data-imgprev]');
    var src = st && st.mode === 'url' ? st.url : (st && st.mode === 'upload' ? st.dataUrl : '');
    if (src) {
      if (!prev) {
        prev = document.createElement('img');
        prev.setAttribute('data-imgprev', '');
        prev.className = 'kp-img-prev wide';
        box.insertBefore(prev, box.firstChild);
      }
      if (st.mode === 'url') {
        prev.setAttribute('referrerpolicy', 'no-referrer');
        prev.setAttribute('decoding', 'async');
        prev.dataset.orig = src;
        prev.onerror = function () { if (!prev.dataset.o && prev.dataset.orig) { prev.dataset.o = '1'; prev.src = prev.dataset.orig; } else { prev.style.display = 'none'; } };
        prev.src = (typeof kgThumbUrl === 'function') ? kgThumbUrl(src, 640) : src;
      } else {
        prev.onerror = null;
        prev.src = src;
      }
      prev.style.display = '';
    } else if (prev && st && st.mode === 'clear') {
      prev.style.display = 'none';
    }
  }
  function imgDownscale(file, cb) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var w = img.naturalWidth || 1, h = img.naturalHeight || 1;
      var sc = Math.min(1, 1024 / Math.max(w, h));
      (function attempt(s2) {
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * s2)); cv.height = Math.max(1, Math.round(h * s2));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        var du = cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92);
        if (du.length > 1900000 && s2 > 0.12) { attempt(s2 * 0.7); return; }
        URL.revokeObjectURL(url); cb(du);
      })(sc);
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  }
  function imgInstruction(id) {
    var st = imgState[id];
    if (!st || st.mode === 'keep') return null;
    var out = { mode: st.mode };
    if (st.mode === 'url') {
      /* 特殊URL（data:/blob:/上限超）をそのまま保存しない。
         data: は添付扱いにして保存側で公開URL化する */
      if (/^data:image\//i.test(st.url || '')) { out = { mode: 'upload', dataUrl: st.url }; return out; }
      if (/^blob:/i.test(st.url || '') || String(st.url || '').length > 4000) return null;
      out.url = st.url;
    }
    if (st.mode === 'upload') out.dataUrl = st.dataUrl;
    return out;
  }
  function rowsToMembers() {
    var out = [];
    ov.querySelectorAll('.kp-mrow').forEach(function (row) {
      function rv(cls) { var el = row.querySelector(cls); return el ? el.value.trim() : ''; }
      var mb = { n: rv('.kp-m-n'), r: rv('.kp-m-r'), x: rv('.kp-m-x'), i: rv('.kp-m-i'), g: rv('.kp-m-g') };
      var wEl = row.querySelector('[data-imgid]');
      if (wEl) { var ins = imgInstruction(wEl.getAttribute('data-imgid')); if (ins) mb.iconImg = ins; }
      if (mb.n) out.push(mb);
    });
    return out;
  }
  function rebuildMembers(mbs) {
    var box = $('kp-members'); if (!box) return;
    box.innerHTML = (mbs || []).map(function (mb, i) { return memberRow(mb, i); }).join('');
    renumberMembers();
  }
  function renumberMembers() {
    var rows = ov.querySelectorAll('.kp-mrow');
    for (var i = 0; i < rows.length; i++) {
      var sp = rows[i].querySelector('.kp-mhead span');
      if (sp) sp.textContent = 'メンバー' + (i + 1);
    }
  }
  /* ログイン必須ゲート（Kota指示 2026-11-24、イベント編集と同一ルール） */
  function kpLoggedIn() {
    try {
      if (window.kgPreviewPublic && window.kgPreviewPublic()) return false;
      return !!localStorage.getItem('kg_admin_mode_v1')
        || !!localStorage.getItem('kg_member_session_v2')
        || !!localStorage.getItem('kg_account_selected_user_v1');
    } catch (e) { return false; }
  }
  /* ログイン中の役割アカウントが、このプロフィール本人かどうか */
  function kpOwnRole(kind, name) {
    try {
      if (window.kgPreviewPublic && window.kgPreviewPublic()) return false;
      var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null');
      if (!s || !s.role || !s.linkName) return false;
      if (s.role !== kind) return false;
      return String(s.linkName).replace(/\s+/g, '') === String(name || '').replace(/\s+/g, '');
    } catch (e) { return false; }
  }
  var KP_NOTE_DEFAULT = '現在のプロフィール値を表示しています。直す箇所だけ変更して送信してください。空欄にした項目は「未設定への変更」として送られます。送信内容は受付で確認され、ガイド本体のプロフィールに反映されます。反映後にこの画面を開き直すと新しい値で確認できます。';
  var KP_NOTE_OWN = 'あなた本人のプロフィールです。保存すると、そのままガイドに反映されます（反映まで少し時間がかかることがあります）。更新した内容は、運営が後から確認します。空欄にした項目は「未設定への変更」として送られます。';
  /* Wikiファイル読み込み・Wiki原文（v1229）: アーティスト/会場DBを重点に、
     外部AI作成ファイルを解析・検証・差分表示し、選んだ1件だけを
     既存内容を消さない保持マージでフォームへ適用する。自動送信しない */
  var kpImportResult = null, kpCurData = null;
  function kpCurrentFields() {
    var f = { name: cur.name };
    if (cur.kind === 'artist') {
      f.category = val('kp-f-cat'); f.reading = val('kp-f-rd'); f.guideId = val('kp-f-h');
      f.linkWeb = val('kp-f-w'); f.linkX = val('kp-f-x'); f.linkInstagram = val('kp-f-i');
      f.linkTikTok = val('kp-f-t'); f.profileText = val('kp-f-p');
      f.aliases = val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
      f.abbreviations = val('kp-f-ab') ? val('kp-f-ab').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
      f.fanNames = val('kp-f-fn') ? val('kp-f-fn').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    } else if (cur.kind === 'organizer') {
      f.guideId = val('kp-f-h'); f.linkWeb = val('kp-f-w'); f.linkX = val('kp-f-x');
      f.linkInstagram = val('kp-f-i'); f.profileText = val('kp-f-p');
      f.aliases = val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    } else {
      f.address = val('kp-f-ad'); f.genre = val('kp-f-gn'); f.type = val('kp-f-tp');
      f.guideId = val('kp-f-h'); f.linkWeb = val('kp-f-ws'); f.linkX = val('kp-f-x');
      f.linkInstagram = val('kp-f-ig'); f.access = val('kp-f-ac'); f.capacity = val('kp-f-cp');
      f.hours = val('kp-f-hr'); f.summary = val('kp-f-sm');
      f.aliases = val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    }
    f.source = val('kp-f-src'); f.notes = val('kp-f-note');
    return f;
  }
  function kpCurrentMembers() {
    return (mTextManual && $('kp-f-mtext')) ? parseMemberLines($('kp-f-mtext').value) : rowsToMembers();
  }
  function kpCurrentSchedules() {
    return rowsToSchedules().map(function (s) { return { d: s.date, t: s.title, p: s.place }; });
  }
  function kpDiffHTML(diff, errors, warnings, title) {
    var h = '<p style="font-weight:700;margin:0 0 6px">' + esc(title || '') + '</p>';
    if (errors && errors.length) h += '<p style="color:#b42318;font-weight:700;margin:0 0 6px">エラー：' + errors.map(esc).join('／') + '</p>';
    if (warnings && warnings.length) h += '<p style="color:#b26a00;font-weight:700;margin:0 0 6px">警告：' + warnings.map(esc).join('／') + '</p>';
    if (!diff.length) h += '<p class="kp-note" style="margin:0">項目の差分はありません。</p>';
    else h += '<ul style="margin:0;padding-left:20px">' + diff.map(function (d) {
      return '<li><b>' + esc(d.label) + '</b>：' + esc(d.before || '（空）') + ' → ' + esc(d.after || '（空）') + '</li>';
    }).join('') + '</ul>';
    return h;
  }
  function kpImportRender() {
    var box = $('kp-import-result'), sel = $('kp-import-select');
    if (!box || !sel) return;
    if (!kpImportResult) { box.style.display = 'none'; $('kp-import-actions').style.display = 'none'; return; }
    var recs = kpImportResult.records || [];
    sel.innerHTML = recs.map(function (r, i) {
      return '<option value="' + i + '">' + esc((r.kind || '') + '：' + (r.name || '（名称なし）')) + (r.ok ? '' : '（エラー）') + '</option>';
    }).join('');
    sel.style.display = recs.length > 1 ? '' : 'none';
    var rec = recs[Math.min(Number(sel.value || 0), Math.max(0, recs.length - 1))];
    var h = '';
    if (kpImportResult.errors && kpImportResult.errors.length)
      h += '<p style="color:#b42318;font-weight:700;margin:0 0 6px">エラー：' + kpImportResult.errors.map(esc).join('／') + '</p>';
    h += '<p class="kp-note" style="margin:0 0 6px">' + recs.length + '件を読み取りました。適用は選んだ1件だけです（自動送信しません）。</p>';
    if (rec) {
      var curF = kpCurrentFields();
      var diff = (typeof kgWikiImportDiff === 'function')
        ? kgWikiImportDiff(rec, curF, cur.kind === 'venue' ? curF.summary : curF.profileText,
            cur.kind === 'artist' ? kpCurrentMembers() : [], kpCurrentSchedules()) : [];
      h += kpDiffHTML(diff, rec.errors, rec.warnings, '対象：' + rec.kind + ' ' + (rec.name || ''));
      if (rec.evidence && rec.evidence.length)
        h += '<p class="kp-note">出典：' + rec.evidence.map(esc).join('／') + '</p>';
      if (rec.source) h += '<details style="margin-top:6px"><summary>読み込んだ原文</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px">' + esc(rec.source.slice(0, 4000)) + '</pre></details>';
      if (rec.kind !== cur.kind)
        h += '<p style="color:#b26a00;font-weight:700">編集中の種別と違うため、ここでは適用できません。</p>';
    }
    box.innerHTML = h; box.style.display = '';
    $('kp-import-actions').style.display = (rec && rec.ok && rec.kind === cur.kind) ? '' : 'none';
    kpBatchRender();
  }
  function kpBatchRender() {
    var batch = $('kp-batch'), list = $('kp-batch-list'), note = $('kp-batch-note'), result = $('kp-batch-result');
    if (!batch || !list) return;
    var recs = (kpImportResult && kpImportResult.records) || [];
    var elig = [];
    recs.forEach(function (r, i) { if (r && r.ok && r.kind === cur.kind) elig.push({ r: r, i: i }); });
    if (elig.length < 2) { batch.style.display = 'none'; return; }
    batch.style.display = '';
    list.innerHTML = elig.map(function (x) {
      return '<label style="display:flex;gap:8px;align-items:baseline;font-size:13px;padding:4px 2px;border-bottom:1px dashed var(--border,#ddd)">'
        + '<input type="checkbox" data-kp-batch="' + x.i + '" checked>'
        + '<span style="overflow-wrap:anywhere">' + esc(x.r.name || '（名称なし）') + '</span></label>';
    }).join('');
    var skipped = recs.length - elig.length;
    if (note) note.textContent = '対象 ' + elig.length + '件' + (skipped ? '／対象外 ' + skipped + '件（別種別またはエラー）' : '') + '。欠けている項目は既存の値を保持して送信します。';
    if (result) result.style.display = 'none';
  }
  function kpImportParse(text, filename) {
    if (typeof kgWikiParseImport !== 'function') return;
    kpImportResult = kgWikiParseImport(text, {
      filename: filename || '', expectedKind: cur.kind, expectedName: cur.name,
      ctx: (typeof kgWikiCtx === 'function') ? kgWikiCtx() : {}
    });
    kpImportRender();
  }
  function kpSetVal(id, v) { var el = $(id); if (el && v != null) el.value = Array.isArray(v) ? v.join('、') : v; }
  function kpApplyProfileRecord(rec) {
    if (!rec || !rec.ok || rec.kind !== cur.kind) return;
    var merged = kgWikiMergeFields(kpCurrentFields(), rec.fields,
      ['aliases', 'abbreviations', 'fanNames']);
    if (rec.note) {
      var key = cur.kind === 'venue' ? 'summary' : 'profileText';
      merged[key] = kgWikiMergeNote(merged[key] || '', rec.note);
    }
    if (cur.kind === 'artist') {
      if (merged.category && $('kp-f-cat') && !$('kp-f-cat').querySelector('option[value="' + merged.category.replace(/"/g, '') + '"]')) {
        var op = document.createElement('option'); op.value = merged.category; op.textContent = merged.category;
        $('kp-f-cat').appendChild(op);
      }
      kpSetVal('kp-f-cat', merged.category); kpSetVal('kp-f-rd', merged.reading);
      kpSetVal('kp-f-h', merged.guideId); kpSetVal('kp-f-w', merged.linkWeb);
      kpSetVal('kp-f-x', merged.linkX); kpSetVal('kp-f-i', merged.linkInstagram);
      kpSetVal('kp-f-t', merged.linkTikTok); kpSetVal('kp-f-p', merged.profileText);
      kpSetVal('kp-f-al', merged.aliases); kpSetVal('kp-f-ab', merged.abbreviations);
      kpSetVal('kp-f-fn', merged.fanNames);
      if (rec.members && rec.members.length) {
        var mbs = kgWikiMergeMembers(kpCurrentMembers(), rec.members);
        rebuildMembers(mbs);
        if ($('kp-f-mtext')) $('kp-f-mtext').value = mbs.map(memberLine).join('\n');
        mTextManual = false;
      }
      if (merged.image) imgSetState('avatar', { mode: 'url', url: merged.image });
    } else if (cur.kind === 'organizer') {
      kpSetVal('kp-f-h', merged.guideId); kpSetVal('kp-f-w', merged.linkWeb);
      kpSetVal('kp-f-x', merged.linkX); kpSetVal('kp-f-i', merged.linkInstagram);
      kpSetVal('kp-f-p', merged.profileText);
    } else {
      kpSetVal('kp-f-ad', merged.address); kpSetVal('kp-f-gn', merged.genre);
      kpSetVal('kp-f-tp', merged.type); kpSetVal('kp-f-h', merged.guideId);
      kpSetVal('kp-f-ws', merged.linkWeb); kpSetVal('kp-f-x', merged.linkX);
      kpSetVal('kp-f-ig', merged.linkInstagram); kpSetVal('kp-f-ac', merged.access);
      kpSetVal('kp-f-cp', merged.capacity); kpSetVal('kp-f-hr', merged.hours);
      kpSetVal('kp-f-sm', merged.summary); kpSetVal('kp-f-al', merged.aliases);
      if (merged.image) imgSetState('header', { mode: 'url', url: merged.image });
    }
    if (rec.schedules && rec.schedules.length && $('kp-scheds')) {
      var scs = kgWikiMergeSchedules(kpCurrentSchedules(), rec.schedules);
      $('kp-scheds').innerHTML = scs.map(function (s, i) { return schedRow(s, i); }).join('');
      renumberScheds();
    }
    var srcText = merged.source || '';
    (rec.evidence || []).forEach(function (u) { srcText = kgWikiMergeNote(srcText, u); });
    kpSetVal('kp-f-src', srcText); kpSetVal('kp-f-note', merged.notes);
    kpDirty = true;
    $('kp-status').textContent = 'ファイルの内容をフォームへ適用しました。送信前に項目を確認してください（自動送信はしていません）。';
  }
  function kpWikiBoxHTML(kind, name, data) {
    var src = (typeof kgWikiSourceFromProfile === 'function') ? kgWikiSourceFromProfile(kind, name, data) : '';
    var tpl = kind === 'artist' ? '{{アーティスト|名称=...}}' : kind === 'venue' ? '{{会場|名称=...}}' : '{{主催者|名称=...}}';
    return '<div class="kg-wiki-import" id="kp-import-box"><h4>Wiki編集・ファイル読み込み</h4>'
      + '<p class="kp-note" style="margin-top:0">' + esc(tpl) + '、== 見出し ==、[[artist:名前]]、{{メンバー|名前=...}}、{{予定|日付=...}}、{{出典|URL|表示名}}、[[Category:...]] が使えます。外部AI作成ファイル（.wiki／.md／.txt／.json、上限1MB・50件）も読み込めます。複数レコードは選んだ1件だけを、既存内容を消さない保持マージで適用します。自動送信はしません。</p>'
      + '<label for="kp-import-file">ファイルを選ぶ</label><input id="kp-import-file" type="file" accept=".wiki,.md,.txt,.json,text/plain,application/json">'
      + '<label for="kp-import-text">または貼り付ける</label><textarea id="kp-import-text" rows="4" spellcheck="false" placeholder="Wiki原文またはJSON"></textarea>'
      + '<p class="kg-wiki-import-actions"><button type="button" id="kp-import-paste-btn">貼り付けを解析</button>'
      + '<select id="kp-import-select" aria-label="読み込むレコード" style="display:none"></select></p>'
      + '<div id="kp-import-result" class="kg-wiki-import-result" style="display:none"></div>'
      + '<p id="kp-import-actions" style="display:none"><button type="button" id="kp-import-apply">選んだレコードをフォームへ適用</button> <button type="button" id="kp-import-cancel">やめる</button></p>'
      + '<div id="kp-batch" style="display:none;margin:10px 0 0;border:1px solid var(--border,#bbb);border-radius:10px;padding:10px 12px">'
      +   '<p style="font-weight:700;margin:0 0 6px">まとめて送信（受付へ）</p>'
      +   '<p class="kp-note" style="margin:0 0 8px">ファイル内のレコードをまとめて受付へ送信します。欠けている項目は既存の値を保持するマージで送ります（空欄で上書きしません）。種別が合わない・エラーのあるレコードは選べません。送信前に確認が出ます。反映は受付の確認後で、自動送信ではありません。</p>'
      +   '<label style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:700"><input type="checkbox" id="kp-batch-all" checked> すべて選択</label>'
      +   '<div id="kp-batch-list" style="max-height:200px;overflow:auto;margin:6px 0;border:1px dashed var(--border,#ccc);border-radius:8px;padding:4px 10px"></div>'
      +   '<p class="kp-note" id="kp-batch-note" style="margin:0 0 8px"></p>'
      +   '<button type="button" id="kp-batch-send" style="min-height:44px;padding:0 16px;border-radius:10px;border:0;background:var(--accent,#b8860b);color:#fff;font-weight:800;font-size:14px;cursor:pointer">選択したレコードをまとめて送信</button>'
      +   '<div id="kp-batch-result" class="kg-wiki-import-result" style="display:none;margin-top:8px"></div>'
      + '</div>'
      + '<label for="kp-wiki-src">Wiki原文（現在のプロフィールから生成）</label>'
      + '<textarea id="kp-wiki-src" rows="12" spellcheck="false">' + esc(src) + '</textarea>'
      + '<p class="kg-wiki-import-actions"><button type="button" id="kp-wiki-refresh">フォームから再生成</button>'
      + '<button type="button" id="kp-wiki-insert-section">節を入れる</button>'
      + '<button type="button" id="kp-wiki-insert-link">内部リンク</button>'
      + '<button type="button" id="kp-wiki-insert-cite">出典</button>'
      + '<button type="button" id="kp-wiki-insert-unconfirmed">要再確認</button>'
      + '<button type="button" id="kp-wiki-insert-table">Wiki表</button>'
      + '<button type="button" id="kp-wiki-insert-box">情報枠</button>'
      + '<button type="button" id="kp-wiki-insert-fold">折りたたみ</button>'
      + '<button type="button" id="kp-wiki-insert-ref">脚注(&lt;ref&gt;)</button>'
      + '<button type="button" id="kp-wiki-check">Wiki原文を検証・差分・プレビュー</button></p>'
      + '<details style="margin:4px 0;font-size:12px;color:var(--muted,#666)"><summary style="cursor:pointer;font-weight:700">Wiki・装飾記法ミニガイド</summary><div style="padding:6px 8px;border:1px solid var(--line,#ddd);border-radius:8px;margin-top:4px;line-height:1.6">'
      + '<code>== 来歴 ==</code>（節見出し・目次へ自動反映） ／ <code>[[artist:名前]]</code>・<code>[[venue:会場名]]</code> ／ <code>{| class="wikitable" ... |}</code>（MediaWiki表） ／ <code>&lt;ref&gt;出典&lt;/ref&gt;</code>＋<code>{{脚注}}</code> ／ <code>{{情報枠|見出し|本文}}</code> ／ <code>{{折りたたみ|見出し|本文}}</code>'
      + '</div></details>'
      + '<div id="kp-wiki-result" class="kg-wiki-import-result" style="display:none"></div>'
      + '<p id="kp-wiki-actions" style="display:none"><button type="button" id="kp-wiki-apply">Wiki原文をフォームへ適用</button> <button type="button" id="kp-wiki-cancel">やめる</button></p>'
      + '</div>';
  }
  var kpWikiProposal = null;
  function kpWikiInsert(text) {
    var el = $('kp-wiki-src'); if (!el) return;
    var s = el.selectionStart || el.value.length;
    el.value = el.value.slice(0, s) + text + el.value.slice(el.selectionEnd || s);
    el.focus(); el.selectionStart = el.selectionEnd = s + text.length; kpDirty = true;
  }
  function kpPerfCanonical(name) {
    var roles = ['スペシャルゲスト','シークレットゲスト','ゲストボーカル','ゲストヴォーカル','ゲスト','MC','司会','進行','DJ','サポートメンバー','サポート','オープニングアクト','OA','指揮','ピアノ','ヴァイオリン','バイオリン','チェロ','フルート','クラリネット','サックス','トランペット','トロンボーン','ホルン','オルガン','パイプオルガン','エレクトーン','キーボード','ギター','ベース','ドラム','パーカッション','ボーカル','ヴォーカル','Vo.','Vo','歌','演出','講師','案内人','ナレーション','朗読','伴奏','編曲','作曲','振付','出演','特別出演','友情出演','賛助出演'];
    var s = String(name || '').trim(), m = s.match(/^(.+?)[（(]([^（）()]{1,30})[）)]$/);
    if (m && roles.indexOf(m[2].trim()) >= 0) return m[1].trim();
    m = s.match(/^([^:：]{1,16})[:：]\s*(.+)$/);
    if (m && roles.indexOf(m[1].trim()) >= 0) return kpPerfCanonical(m[2]);
    return s;
  }
  function kpExtractXHandle(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (/^@[A-Za-z0-9_]{1,15}$/.test(s)) return s.slice(1);
    if (/^[A-Za-z0-9_]{1,15}$/.test(s) && !/^https?$/i.test(s)) return s;
    var m = s.match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i);
    if (!m) return '';
    var h = m[1];
    if (/^(i|intent|search|hashtag|home|explore|share|status|settings|notifications|messages)$/i.test(h)) return '';
    return h;
  }
  function kpCleanTwAvatar(u) {
    var s = String(u || '').trim();
    if (!/^https?:\/\//i.test(s) || /fallback\.png|default_profile/i.test(s)) return '';
    return s.replace(/_(normal|bigger|mini|400x400|200x200)(\.[a-zA-Z0-9]+)$/, '$2');
  }
  var KP_BAD_IG = /^(p|reel|reels|stories|explore|accounts|lit\.link_official|linktr\.ee|neonsign_inc)$/i;
  var KP_BAD_TT = /^@(http|https|www\.tiktok\.com|tiktok|lit\.link)$/i;
  function kpExtractSnsLinks(text) {
    var out = { instagram: '', tiktok: '', x: '', web: '' };
    var s = String(text || '');
    var igm = s.match(/https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9_.]{2,30})\/?/i);
    if (igm && !KP_BAD_IG.test(igm[1])) out.instagram = 'https://www.instagram.com/' + igm[1] + '/';
    var ttm = s.match(/https?:\/\/(?:www\.)?tiktok\.com\/(@[A-Za-z0-9_.]{2,32})\/?/i);
    if (ttm && !KP_BAD_TT.test(ttm[1])) out.tiktok = 'https://www.tiktok.com/' + ttm[1];
    var xm = s.match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})(?:[/?#\s]|$)/i);
    if (xm && !/^(i|intent|search|hashtag|home|explore|share|status)$/i.test(xm[1])) out.x = 'https://x.com/' + xm[1];
    return out;
  }
  async function kpFetchJsonTimeout(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { try { ctl.abort(); } catch (_e) {} }, ms || 8000) : null;
    try {
      var r = await fetch(url, ctl ? { signal: ctl.signal } : {});
      if (!r.ok) return null;
      return await r.json();
    } catch (_e) { return null; }
    finally { if (tm) clearTimeout(tm); }
  }
  async function kpFetchTextTimeout(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { try { ctl.abort(); } catch (_e) {} }, ms || 9000) : null;
    try {
      var r = await fetch(url, ctl ? { signal: ctl.signal } : {});
      if (!r.ok) return '';
      return await r.text();
    } catch (_e) { return ''; }
    finally { if (tm) clearTimeout(tm); }
  }
  async function kpFetchXProfile(handle) {
    var h = kpExtractXHandle(handle);
    if (!h) return null;
    var res = { handle: h, xUrl: 'https://x.com/' + h, avatar: '', description: '', web: '', instagram: '', tiktok: '' };
    var fx = await kpFetchJsonTimeout('https://api.fxtwitter.com/' + encodeURIComponent(h), 8000);
    if (fx && fx.user) {
      var u = fx.user;
      res.avatar = kpCleanTwAvatar(u.avatar_url || '');
      var desc = String(u.description || '').trim();
      var facets = (u.raw_description && Array.isArray(u.raw_description.facets)) ? u.raw_description.facets : [];
      var urlPool = desc;
      facets.forEach(function (fc) { if (fc && fc.replacement) urlPool += ' ' + fc.replacement; });
      if (u.website && u.website.url) {
        var wu = String(u.website.url).trim();
        urlPool += ' ' + wu;
        if (/instagram\.com/i.test(wu) || /tiktok\.com/i.test(wu)) { /* handled below */ }
        else res.web = wu;
      }
      var sns = kpExtractSnsLinks(urlPool);
      res.instagram = sns.instagram;
      if (u.banner_url || u.profile_banner_url) res.banner = u.banner_url || u.profile_banner_url;
      res.tiktok = sns.tiktok;
      res.description = desc.replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/g, '').trim();
    }
    if (!res.avatar) {
      var ua = await kpFetchJsonTimeout('https://unavatar.io/x/' + encodeURIComponent(h) + '?json', 8000);
      if (ua && ua.url) res.avatar = kpCleanTwAvatar(ua.url);
    }
    return (res.avatar || res.description || res.web || res.instagram || res.tiktok) ? res : null;
  }
  async function kpFetchWebMeta(url) {
    var u = String(url || '').trim();
    if (!/^https?:\/\//i.test(u) || /(?:x\.com|twitter\.com)\//i.test(u)) return null;
    var html = await kpFetchTextTimeout('https://api.allorigins.win/raw?url=' + encodeURIComponent(u), 9000);
    if (!html) html = await kpFetchTextTimeout('https://r.jina.ai/' + u, 9000);
    if (!html) return null;
    var out = { web: u, image: '', description: '', x: '', instagram: '', tiktok: '' };
    var ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (ogImg && /^https?:\/\//i.test(ogImg[1])) out.image = ogImg[1].trim();
    var ogDesc = html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property=["']og:description["']|name=["']description["'])/i);
    if (ogDesc) out.description = ogDesc[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    var sns = kpExtractSnsLinks(html);
    out.x = sns.x; out.instagram = sns.instagram; out.tiktok = sns.tiktok;
    return out;
  }
  function kpAutofillBoxHTML(kind) {
    return '<div class="kg-wiki-import" id="kp-autofill-box" style="border-color:var(--accent,#333);margin-top:8px">'
      + '<h4>SNS・公式URLから自動取得（アイコン・アカウント・概要）</h4>'
      + '<p class="kp-note" style="margin-top:0">XのURL／@ID、公式サイト、lit.link 等からアイコン画像・紹介文・Web・Instagram・TikTokを自動取得して下の欄へ反映します（空欄のまま押すと、既に入力済みのX・公式サイト欄を参照します）。</p>'
      + '<input id="kp-auto-url" type="text" placeholder="例：https://x.com/account または @account または https://lit.link/..." autocomplete="off">'
      + '<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;margin-top:6px;font-weight:400"><input id="kp-auto-overwrite" type="checkbox" style="width:auto;margin:0"> 既に入力済みの項目も上書きする（オフのときは空欄と未変更アイコンのみ補完）</label>'
      + '<p class="kg-wiki-import-actions" style="margin-top:8px">'
      + '<button type="button" id="kp-autofill-btn">X・公式URLから自動取得</button>'
      + (kind === 'artist' ? ' <button type="button" id="kp-autofill-members-btn">メンバー全員のXアイコンを一括取得</button>' : '')
      + '</p>'
      + '<p class="kp-note" id="kp-autofill-status" style="margin:4px 0 0;font-weight:700"></p>'
      + '</div>';
  }
  function open(kind, name, focusMode) {
    if (kind === 'artist') name = kpPerfCanonical(name);
    var bridge = window.KGEditorBridge;
    if (!bridge) return;
    if (!kpLoggedIn()) {
      cur = { kind: kind, name: name };
      $('kp-title').textContent = 'プロフィールの追加・修正';
      $('kp-fields').innerHTML = '<div style="border:1.5px solid #b92b37;border-radius:12px;padding:16px;margin-top:10px">'
        + '<p style="font-weight:800;margin:0 0 8px">ログインが必要です</p>'
        + '<p style="font-size:13.5px;margin:0 0 12px;line-height:1.6">プロフィールの追加・修正の送信は、ログインした方だけが使えます（管理者・主催者・アーティスト運営・閲覧者の役割分けのため）。</p>'
        + '<button type="button" id="kp-tologin" style="background:#b92b37;color:#fff;border:0;border-radius:999px;padding:10px 22px;font-weight:800;font-size:14px;min-height:44px;cursor:pointer">ログインする</button></div>';
      $('kp-status').textContent = '';
      var sb = $('kp-send'); sb.disabled = true; sb.style.opacity = '.4';
      var lb = $('kp-tologin');
      if (lb) lb.addEventListener('click', function () {
        ov.classList.remove('open');
        var b = document.getElementById('kg-account-open');
        if (b) b.click();
      });
      ov.classList.add('open');
      return;
    }
    var sb2 = $('kp-send'); sb2.disabled = false; sb2.style.opacity = '';
    cur = { kind: kind, name: name };
    var db = $('kp-delete');
    if (db) { db.style.display = (name && kind !== 'organizer' && (function () { try { return (!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1'); } catch (e) { return false; } })()) ? '' : 'none'; db.textContent = 'このプロフィールを削除'; db.dataset.armed = ''; }
    imgState = {};
    var data = kind === 'artist' ? bridge.getArtistProfile(name) : (kind === 'organizer' ? bridge.getOrganizerProfile(name) : bridge.getVenueProfile(name));
    kpCurData = data; kpImportResult = null; kpWikiProposal = null;
    var p = data.profile || {};
    var ownProf = kpOwnRole(kind, name);
    $('kp-title').textContent = focusMode === 'wiki'
      ? ((kind === 'artist' ? 'アーティスト' : (kind === 'organizer' ? '主催者' : '会場')) + 'のWikipedia表示・概要編集')
      : (ownProf ? '自分のプロフィールを編集' : (kind === 'artist' ? 'アーティスト' : (kind === 'organizer' ? '主催者' : '会場')) + 'プロフィールの追加・修正');
    var mn = $('kp-mainnote'); if (mn) mn.textContent = ownProf ? KP_NOTE_OWN : KP_NOTE_DEFAULT;
    var sb3 = $('kp-send'); if (sb3) sb3.textContent = ownProf ? '保存する' : '送信する';
    var h = '<p style="margin:6px 0 0;font-size:15px;font-weight:700">' + esc(name) + '</p>' + kpAutofillBoxHTML(kind) + kpWikiBoxHTML(kind, name, data);
    if (kind === 'artist') {
      h += imgWidgetHTML('header', 'ヘッダー画像', p.hi || '', false, false);
      h += imgWidgetHTML('avatar', 'アイコン画像', p.av || '', true, true);
      h += '<label for="kp-f-cat">カテゴリ</label><select id="kp-f-cat"><option value="">（未設定）</option>' + ['アイドル','メンズアイドル','メンズ地下アイドル','ユニドル','音楽','バンド','ガールズバンド','ダンス','ダンスボーカル','食フェス','バル','マルシェ','ハンドメイド','学祭','文化祭','お笑い','地域まつり','舞台・その他','スポーツ','イルミネーション','展示・展覧会','体験・ワークショップ','コスプレ','DJ','アニクラ','歌い手','踊り手','ファッションショー','撮影会'].map(function (c) { return '<option value="' + c + '"' + (c === (p.c || data.cat || '') ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>';
      h += field('読み（カタカナ）', 'kp-f-rd', data.reading || '');
      h += field('ガイドID（@の後ろ。半角英数字と _ . のみ）', 'kp-f-h', p.h || '');
      h += field('公式サイト', 'kp-f-w', p.w || '');
      h += field('X', 'kp-f-x', p.x || '');
      h += field('Instagram', 'kp-f-i', p.i || '');
      h += field('TikTok', 'kp-f-t', p.t || '');
      h += field('別名（読点区切り）', 'kp-f-al', (p.al || []).join('、'));
      h += field('紹介文', 'kp-f-p', p.p || '', true);
      h += schedBlockHTML(p);
      h += field('別名（、区切り）', 'kp-f-al', (p.al || []).join('、'));
      h += field('略称（、区切り）', 'kp-f-ab', '');
      h += field('ファンネーム（、区切り）', 'kp-f-fn', '');
      h += '<p class="kp-note">略称とファンネームは、新しく追加する分だけ書いてください（既存の分は上の「別名」にまとまって表示されています）。送信時に種類付きで受付へ送られ、検索でもその呼び方で探せるようになります。</p>';
      h += '<label>メンバー</label><div id="kp-members">'
        + (p.m || []).map(function (mb, i) { return memberRow(mb, i); }).join('')
        + '</div><button type="button" class="kp-madd" id="kp-madd">＋ メンバーを追加</button>'
        + '<p class="kp-note">スペース版と同じく、1人に1ブロックで名前・役割・X・Instagramを別々の欄に入力します。不要なメンバーは「削除」で外してください。</p>'
        + '<label for="kp-f-mtext">メンバー一括入力（テンプレート・貼り付け用）</label>'
        + '<textarea id="kp-f-mtext">' + esc((p.m || []).map(memberLine).join('\n')) + '</textarea>'
        + '<div class="kp-mbtns"><button type="button" id="kp-m2rows">テキストを行形式に反映</button><button type="button" id="kp-m2text">行形式をテキストに書き出す</button></div>'
        + '<p class="kp-note">1行に1人「名前 | 役割 | X | Instagram | 所属グループ」の形式です。テンプレートを作って貼り付けるのに使えます。テキストを書き換えた場合は、そのまま送信するとテキスト側の内容が優先されます。</p>';
    } else if (kind === 'organizer') {
      h += field('別名（読点区切り）', 'kp-f-al', (p.al || []).join('、'));
      h += field('ガイドID（@の後ろ。半角英数字と _ . のみ）', 'kp-f-h', p.h || '');
      h += field('公式サイト', 'kp-f-w', p.w || '');
      h += field('X', 'kp-f-x', p.x || '');
      h += field('Instagram', 'kp-f-i', p.i || '');
      h += field('紹介文', 'kp-f-p', p.p || '', true);
      h += schedBlockHTML(p);
    } else {
      h += imgWidgetHTML('header', 'ヘッダー画像', p.hi || '', false, false);
      h += field('別名（読点区切り）', 'kp-f-al', (p.al || []).join('、'));
      h += field('住所', 'kp-f-ad', p.ad || '');
      h += field('ジャンル', 'kp-f-gn', p.gn || '');
      h += field('施設種別', 'kp-f-tp', p.tp || '');
      h += field('ガイドID（@の後ろ。半角英数字と _ . のみ）', 'kp-f-h', p.h || '');
      h += field('公式サイト', 'kp-f-ws', p.ws || '');
      h += field('X', 'kp-f-x', p.x || '');
      h += field('Instagram', 'kp-f-ig', p.ig || '');
      h += field('アクセス', 'kp-f-ac', p.ac || '', true);
      h += field('収容人数', 'kp-f-cp', p.cp || '');
      h += field('営業時間', 'kp-f-hr', p.hr || '');
      h += field('紹介文', 'kp-f-sm', p.sm || '', true);
    }
    h += field('根拠・出典（公式ページや公式SNSのURLなど）', 'kp-f-src', '', true);
    h += field('備考', 'kp-f-note', '', true);
    $('kp-fields').innerHTML = h;
    mTextManual = false;
    var mt = $('kp-f-mtext');
    if (mt) mt.addEventListener('input', function () { mTextManual = true; });
    $('kp-status').textContent = '';
    ov.classList.add('open');
    if (focusMode === 'wiki') {
      kpRunWikiPreview();
      setTimeout(function () {
        var ws = $('kp-wiki-src'), ib = $('kp-import-box');
        if (ib && ib.scrollIntoView) ib.scrollIntoView({ block: 'start' });
        if (ws) {
          try { ws.focus({ preventScroll: true }); } catch (_e) {}
          ws.style.outline = '3px solid #b8860b';
          setTimeout(function () { ws.style.outline = ''; }, 2400);
        }
      }, 40);
    }
  }
  function kpRunWikiPreview() {
    if (typeof kgWikiRecordFromSource !== 'function' || !$('kp-wiki-src') || !$('kp-wiki-result')) return;
    var wctx = (typeof kgWikiCtx === 'function') ? kgWikiCtx() : {};
    kpWikiProposal = kgWikiRecordFromSource(cur.kind, $('kp-wiki-src').value,
      { name: cur.name }, wctx);
    var curF = kpCurrentFields();
    var diff = kgWikiImportDiff(kpWikiProposal, curF,
      cur.kind === 'venue' ? curF.summary : curF.profileText,
      cur.kind === 'artist' ? kpCurrentMembers() : [], kpCurrentSchedules());
    var box = $('kp-wiki-result');
    var prevHTML = (typeof kgWikiRenderHTML === 'function')
      ? '<div class="desc kg-wiki-desc" style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line,#ccc)"><b>表示プレビュー</b>' + kgWikiRenderHTML($('kp-wiki-src').value, wctx) + '</div>'
      : '';
    box.innerHTML = kpDiffHTML(diff, kpWikiProposal.errors, kpWikiProposal.warnings,
      'Wiki原文：' + (kpWikiProposal.name || '')) + prevHTML;
    box.style.display = '';
    if ($('kp-wiki-actions')) $('kp-wiki-actions').style.display = kpWikiProposal.ok ? '' : 'none';
  }
  $('kp-fields').addEventListener('click', function (e) {
    var bid = e.target && e.target.id;
    if (bid === 'kp-autofill-btn') {
      (async function () {
        var stEl = $('kp-autofill-status');
        var overwrite = !!($('kp-auto-overwrite') && $('kp-auto-overwrite').checked);
        var rawIn = val('kp-auto-url');
        var xFieldId = 'kp-f-x';
        var webFieldId = cur.kind === 'venue' ? 'kp-f-ws' : 'kp-f-w';
        var igFieldId = cur.kind === 'venue' ? 'kp-f-ig' : 'kp-f-i';
        var descFieldId = cur.kind === 'venue' ? 'kp-f-sm' : 'kp-f-p';
        var imgWidgetId = cur.kind === 'venue' ? 'header' : 'avatar';
        var xCand = kpExtractXHandle(rawIn) || kpExtractXHandle(val(xFieldId));
        var webCand = (/^https?:\/\//i.test(rawIn) && !kpExtractXHandle(rawIn)) ? rawIn : val(webFieldId);
        if (!xCand && !webCand) {
          if (stEl) stEl.textContent = 'XのURL／@ID、または公式サイト・lit.linkのURLを入力してから押してください。';
          return;
        }
        var btn = $('kp-autofill-btn');
        if (btn) btn.disabled = true;
        if (stEl) stEl.textContent = '自動取得しています…';
        var filled = [];
        function setIf(id, v, label) {
          if (!v || !$(id)) return;
          if (!overwrite && String($(id).value || '').trim()) return;
          $(id).value = v; kpDirty = true; filled.push(label);
        }
        try {
          if (xCand) {
            var xInfo = await kpFetchXProfile(xCand);
            if (xInfo) {
              setIf(xFieldId, xInfo.xUrl, 'X');
              if (xInfo.web) { setIf(webFieldId, xInfo.web, 'Web'); if (!webCand) webCand = xInfo.web; }
              if (xInfo.instagram) setIf(igFieldId, xInfo.instagram, 'Instagram');
              if (cur.kind === 'artist' && xInfo.tiktok) setIf('kp-f-t', xInfo.tiktok, 'TikTok');
              if (xInfo.description) setIf(descFieldId, xInfo.description, '紹介文');
              if (xInfo.avatar && $(imgWidgetId === 'header' ? 'kp-fields' : 'kp-fields')) {
                var ibox = ov.querySelector('[data-imgbox="' + imgWidgetId + '"]');
                var hasPrev = ibox && ibox.querySelector('[data-imgprev]') && ibox.querySelector('[data-imgprev]').style.display !== 'none';
                if (ibox && (overwrite || !hasPrev || !imgState[imgWidgetId])) {
                  var uIn = ibox.querySelector('[data-imgurl]');
                  if (uIn) uIn.value = xInfo.avatar;
                  imgSetState(imgWidgetId, { mode: 'url', url: xInfo.avatar });
                  kpDirty = true; filled.push('アイコン画像');
                }
              }
              if (cur.kind === 'artist' && xInfo.banner) {
                var hbox = ov.querySelector('[data-imgbox="header"]');
                var hPrev = hbox && hbox.querySelector('[data-imgprev]') && hbox.querySelector('[data-imgprev]').style.display !== 'none';
                if (hbox && (overwrite || !hPrev)) {
                  var huIn = hbox.querySelector('[data-imgurl]'); if (huIn) huIn.value = xInfo.banner;
                  imgSetState('header', { mode: 'url', url: xInfo.banner }); kpDirty = true; filled.push('ヘッダー画像');
                }
              }
              setIf('kp-f-src', xInfo.xUrl, '出典');
            }
          }
          if (webCand) {
            var wInfo = await kpFetchWebMeta(webCand);
            if (wInfo) {
              setIf(webFieldId, wInfo.web, 'Web');
              if (wInfo.x && !xCand) {
                setIf(xFieldId, wInfo.x, 'X');
                var xInfo2 = await kpFetchXProfile(wInfo.x);
                if (xInfo2 && xInfo2.avatar) {
                  var ibox2 = ov.querySelector('[data-imgbox="' + imgWidgetId + '"]');
                  var hasPrev2 = ibox2 && ibox2.querySelector('[data-imgprev]') && ibox2.querySelector('[data-imgprev]').style.display !== 'none';
                  if (ibox2 && (overwrite || !hasPrev2)) {
                    var uIn2 = ibox2.querySelector('[data-imgurl]');
                    if (uIn2) uIn2.value = xInfo2.avatar;
                    imgSetState(imgWidgetId, { mode: 'url', url: xInfo2.avatar });
                    kpDirty = true; filled.push('Xアイコン');
                  }
                }
              }
              if (wInfo.instagram) setIf(igFieldId, wInfo.instagram, 'Instagram');
              if (cur.kind === 'artist' && wInfo.tiktok) setIf('kp-f-t', wInfo.tiktok, 'TikTok');
              if (wInfo.description) setIf(descFieldId, wInfo.description, '紹介文');
              if (wInfo.image) {
                var ibox3 = ov.querySelector('[data-imgbox="' + imgWidgetId + '"]');
                var hasPrev3 = ibox3 && ibox3.querySelector('[data-imgprev]') && ibox3.querySelector('[data-imgprev]').style.display !== 'none';
                if (ibox3 && !hasPrev3) {
                  var uIn3 = ibox3.querySelector('[data-imgurl]');
                  if (uIn3) uIn3.value = wInfo.image;
                  imgSetState(imgWidgetId, { mode: 'url', url: wInfo.image });
                  kpDirty = true; filled.push('OGP画像');
                }
              }
              setIf('kp-f-src', wInfo.web, '出典');
            }
          }
          if (stEl) stEl.textContent = filled.length
            ? ('✓ 自動取得して反映しました：' + filled.filter(function (x, i, a) { return a.indexOf(x) === i; }).join('・') + '（内容を確認して送信してください）')
            : '新しく補完できる項目はありませんでした（既に入力済みか、取得元が非公開の可能性があります）。';
        } catch (_err) {
          if (stEl) stEl.textContent = '自動取得中に通信エラーが発生しました。URLを確認してもう一度お試しください。';
        } finally {
          if (btn) btn.disabled = false;
        }
      })();
      return;
    }
    if (bid === 'kp-autofill-members-btn') {
      (async function () {
        var stEl = $('kp-autofill-status');
        var overwrite = !!($('kp-auto-overwrite') && $('kp-auto-overwrite').checked);
        var rows = Array.prototype.slice.call(ov.querySelectorAll('.kp-mrow'));
        if (!rows.length) { if (stEl) stEl.textContent = 'メンバー行がまだありません。'; return; }
        var btn = $('kp-autofill-members-btn');
        if (btn) btn.disabled = true;
        var done = 0, tried = 0;
        for (var i = 0; i < rows.length; i++) {
          var xEl = rows[i].querySelector('.kp-m-x');
          var hdl = kpExtractXHandle(xEl ? xEl.value : '');
          if (!hdl) continue;
          var wEl = rows[i].querySelector('[data-imgid]');
          var iid = wEl ? wEl.getAttribute('data-imgid') : '';
          var ibox = iid ? ov.querySelector('[data-imgbox="' + iid + '"]') : null;
          var hasPrev = ibox && ibox.querySelector('[data-imgprev]') && ibox.querySelector('[data-imgprev]').style.display !== 'none';
          if (!overwrite && hasPrev) continue;
          tried++;
          if (stEl) stEl.textContent = 'メンバーのXアイコンを取得中（' + tried + '人目：@' + hdl + '）…';
          var xInfo = await kpFetchXProfile(hdl);
          if (xInfo && xInfo.avatar && iid && ibox) {
            var uIn = ibox.querySelector('[data-imgurl]');
            if (uIn) uIn.value = xInfo.avatar;
            imgSetState(iid, { mode: 'url', url: xInfo.avatar });
            kpDirty = true; done++;
          }
          var igEl = rows[i].querySelector('.kp-m-i');
          if (xInfo && xInfo.instagram && igEl && (!igEl.value.trim() || overwrite)) { igEl.value = xInfo.instagram; kpDirty = true; }
        }
        if (btn) btn.disabled = false;
        if (stEl) stEl.textContent = done ? ('✓ メンバー ' + done + ' 名のXアイコンを取得しました。') : (tried ? 'アイコンを取得できませんでした（アカウント名を確認してください）。' : '未設定でXリンクが入っているメンバーがありませんでした。');
      })();
      return;
    }
    if (bid === 'kp-import-paste-btn') { kpImportParse($('kp-import-text').value, ''); return; }
    if (bid === 'kp-import-apply') {
      var rec = kpImportResult && (kpImportResult.records || [])[Number($('kp-import-select').value || 0)];
      if (rec) { kpApplyProfileRecord(rec); kpImportResult = null; kpImportRender(); }
      return;
    }
    if (bid === 'kp-import-cancel') { kpImportResult = null; kpImportRender(); return; }
    if (bid === 'kp-wiki-refresh') {
      if (typeof kgWikiSourceFromProfile === 'function')
        $('kp-wiki-src').value = kgWikiSourceFromProfile(cur.kind, cur.name,
          { name: cur.name, profile: Object.assign({}, kpCurrentFields(),
            { members: cur.kind === 'artist' ? kpCurrentMembers() : [],
              schedules: kpCurrentSchedules() }) });
      return;
    }
    if (bid === 'kp-wiki-insert-section') { kpWikiInsert('\n\n== 紹介 ==\n'); return; }
    if (bid === 'kp-wiki-insert-link') { kpWikiInsert('[[artist:名前]]'); return; }
    if (bid === 'kp-wiki-insert-cite') { kpWikiInsert('{{出典|https://|公式情報}}'); return; }
    if (bid === 'kp-wiki-insert-unconfirmed') { kpWikiInsert('{{要再確認|未確認の内容}}'); return; }
    if (bid === 'kp-wiki-insert-table') { kpWikiInsert('\n{| class="wikitable"\n|+ 主な履歴・作品\n! 年月 !! 内容 !! 備考\n|-\n| 2026年 || 初ワンマン公演 || [[venue:会場名]]\n|}\n'); return; }
    if (bid === 'kp-wiki-insert-box') { kpWikiInsert('\n{{情報枠|特徴・活動方針|ここに概要や特徴を記載}}\n'); return; }
    if (bid === 'kp-wiki-insert-fold') { kpWikiInsert('\n{{折りたたみ|詳細データ・過去の編成|ここに折りたたみ内容}}\n'); return; }
    if (bid === 'kp-wiki-insert-ref') { kpWikiInsert('<ref>[https:// 公式プロフィール]</ref>\n\n== 脚注 ==\n{{脚注}}'); return; }
    if (bid === 'kp-wiki-check') { kpRunWikiPreview(); return; }
    if (bid === 'kp-wiki-apply') {
      if (kpWikiProposal && kpWikiProposal.ok) {
        kpApplyProfileRecord(kpWikiProposal); kpWikiProposal = null;
        $('kp-wiki-actions').style.display = 'none'; $('kp-wiki-result').style.display = 'none';
      }
      return;
    }
    if (bid === 'kp-wiki-cancel') {
      kpWikiProposal = null; $('kp-wiki-actions').style.display = 'none';
      $('kp-wiki-result').style.display = 'none'; return;
    }
    var ia = e.target && e.target.closest ? e.target.closest('[data-imgact]') : null;
    if (ia) {
      var iid = ia.getAttribute('data-imgid'), act = ia.getAttribute('data-imgact');
      var ibox = ov.querySelector('[data-imgbox="' + iid + '"]');
      function setNote(t) { var ln = ibox ? ibox.querySelector('[data-imgstate]') : null; if (ln) ln.textContent = t; }
      if (act === 'keep') imgSetState(iid, { mode: 'keep' });
      else if (act === 'clear') imgSetState(iid, { mode: 'clear' });
      else if (act === 'file') { var fi = ibox ? ibox.querySelector('[data-imgfile]') : null; if (fi) fi.click(); }
      else if (act === 'url') {
        var ui = ibox ? ibox.querySelector('[data-imgurl]') : null;
        var uv = ui ? ui.value.trim() : '';
        if (!/^https?:\/\//.test(uv)) { setNote('画像のURLを貼ってから「URLで設定」を押してください'); return; }
        imgSetState(iid, { mode: 'url', url: uv });
      } else if (act === 'x' || act === 'instagram') {
        var link = '';
        if (iid === 'avatar') link = val(act === 'x' ? 'kp-f-x' : 'kp-f-i');
        else {
          var mrow = ia.closest('.kp-mrow');
          var li = mrow ? mrow.querySelector(act === 'x' ? '.kp-m-x' : '.kp-m-i') : null;
          link = li ? li.value.trim() : '';
        }
        if (!link) { setNote('先に' + (act === 'x' ? 'X' : 'Instagram') + 'のリンクを入力してください'); return; }
        if (act === 'x') {
          var hdl = kpExtractXHandle(link);
          if (hdl) {
            setNote('@' + hdl + ' のXアイコンを取得しています…');
            kpFetchXProfile(hdl).then(function (info) {
              if (info && info.avatar) {
                var uIn = ibox ? ibox.querySelector('[data-imgurl]') : null;
                if (uIn) uIn.value = info.avatar;
                imgSetState(iid, { mode: 'url', url: info.avatar });
                kpDirty = true;
                setNote('✓ X（@' + hdl + '）からアイコン画像を取得しました');
              } else {
                imgSetState(iid, { mode: 'x' });
                kpDirty = true;
              }
            }).catch(function () { imgSetState(iid, { mode: 'x' }); });
            return;
          }
        }
        imgSetState(iid, { mode: act });
      }
      return;
    }
    if (e.target && e.target.id === 'kp-sadd') {
      var sbox = $('kp-scheds'); if (!sbox) return;
      sbox.insertAdjacentHTML('beforeend', schedRow({}, sbox.querySelectorAll('.kp-srow').length));
      renumberScheds();
      return;
    }
    var sdel = e.target && e.target.closest ? e.target.closest('.kp-sdel') : null;
    if (sdel) {
      var srow = sdel.closest('.kp-srow');
      if (srow) { srow.remove(); renumberScheds(); }
      return;
    }
    if (e.target && e.target.id === 'kp-batch-send') { kpBatchSend(); return; }
    if (e.target && e.target.id === 'kp-batch-all') {
      var on = e.target.checked;
      Array.prototype.slice.call(ov.querySelectorAll('input[data-kp-batch]')).forEach(function (cb) { cb.checked = on; });
      return;
    }
    if (e.target && e.target.id === 'kp-madd') {
      var box = $('kp-members'); if (!box) return;
      box.insertAdjacentHTML('beforeend', memberRow({}, memSeq++));
      renumberMembers();
      return;
    }
    if (e.target && e.target.id === 'kp-m2rows') {
      var ta1 = $('kp-f-mtext'); if (!ta1) return;
      rebuildMembers(parseMemberLines(ta1.value));
      mTextManual = false;
      return;
    }
    if (e.target && e.target.id === 'kp-m2text') {
      var ta2 = $('kp-f-mtext'); if (!ta2) return;
      ta2.value = rowsToMembers().map(memberLine).join('\n');
      mTextManual = false;
      return;
    }
    var del = e.target && e.target.closest ? e.target.closest('.kp-mdel') : null;
    if (del) {
      var row = del.closest('.kp-mrow');
      if (row) { row.remove(); renumberMembers(); }
    }
  });
  $('kp-fields').addEventListener('change', function (e) {
    if (e.target && e.target.id === 'kp-import-select') { kpImportRender(); return; }
    if (e.target && e.target.id === 'kp-import-file') {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 1048576) {
        kpImportResult = { records: [], errors: ['ファイルが大きすぎます（上限1MB）'], warnings: [] };
        kpImportRender(); e.target.value = ''; return;
      }
      file.text().then(function (text) { kpImportParse(text, file.name); e.target.value = ''; })
        .catch(function () {
          kpImportResult = { records: [], errors: ['ファイルを読み取れませんでした。もう一度選んでください'], warnings: [] };
          kpImportRender(); e.target.value = '';
        });
      return;
    }
    var fi = e.target && e.target.closest ? e.target.closest('[data-imgfile]') : null;
    if (!fi || !fi.files || !fi.files[0]) return;
    var fid = fi.getAttribute('data-imgfile');
    imgDownscale(fi.files[0], function (du) {
      if (du) imgSetState(fid, { mode: 'upload', dataUrl: du });
      else {
        var bx = ov.querySelector('[data-imgbox="' + fid + '"]');
        var ln = bx ? bx.querySelector('[data-imgstate]') : null;
        if (ln) ln.textContent = '画像を読み込めませんでした。別の画像でお試しください';
      }
      fi.value = '';
    });
  });
  /* ファイル一括送信: フォームを1件ずつ開く代わりに、ファイル内の対象レコードを
     既存値保持マージで受付へ順次送信する（2026-12-27）。フォーム経路と同じ
     keep-merge（kgWikiMergeFields/Members/Schedules）を使い、空欄では上書きしない */
  function kpBatchBuildPayload(rec) {
    var name = rec.name || '';
    if (!name) return null;
    var bridge = window.KGEditorBridge || {};
    var data = cur.kind === 'artist' ? (bridge.getArtistProfile ? bridge.getArtistProfile(name) : null)
      : cur.kind === 'organizer' ? (bridge.getOrganizerProfile ? bridge.getOrganizerProfile(name) : null)
      : (bridge.getVenueProfile ? bridge.getVenueProfile(name) : null);
    data = data || {};
    var current = (typeof kgWikiProfileData === 'function') ? kgWikiProfileData(cur.kind, name, data) : {};
    var merged = (typeof kgWikiMergeFields === 'function')
      ? kgWikiMergeFields(current, rec.fields || {}, ['aliases', 'abbreviations', 'fanNames'])
      : Object.assign({}, current, rec.fields || {});
    var noteKey = cur.kind === 'venue' ? 'summary' : 'profileText';
    if (rec.note && typeof kgWikiMergeNote === 'function') merged[noteKey] = kgWikiMergeNote(merged[noteKey] || '', rec.note);
    var srcText = merged.source || '';
    (rec.evidence || []).forEach(function (u) {
      srcText = (typeof kgWikiMergeNote === 'function') ? kgWikiMergeNote(srcText, u) : (srcText ? srcText + '\n' + u : String(u));
    });
    var guideId = String(merged.guideId || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_.]/g, '');
    var submitter = (function () { try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) return 'admin'; if (!window.kgPreviewPublic || !window.kgPreviewPublic()) { var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null'); if (s && s.acct) return 'member:' + String(s.acct).slice(0, 12); } } catch (e) {} return 'guest'; })();
    var payload;
    if (cur.kind === 'artist') {
      var curMembers = current.members || [];
      var mbs = (rec.members && rec.members.length && typeof kgWikiMergeMembers === 'function') ? kgWikiMergeMembers(curMembers, rec.members) : curMembers;
      var members = mbs.map(function (mb) { return { name: mb.n || '', role: mb.r || '', x: mb.x || '', instagram: mb.i || '', group: mb.g || '' }; }).filter(function (o) { return o.name; });
      var membersText = members.map(function (mb) { return [mb.name, mb.role, mb.x, mb.instagram, mb.group].join('｜'); }).join('\n');
      var scCur = current.schedules || [];
      var scRows = (rec.schedules && rec.schedules.length && typeof kgWikiMergeSchedules === 'function') ? kgWikiMergeSchedules(scCur, rec.schedules) : scCur;
      var scText = scRows.map(function (s) { return [s.d, s.t, s.p].join('｜'); }).join('\n');
      payload = {
        kind: 'artistProfile', targetName: name, guideId: guideId,
        category: merged.category || '', linkWeb: merged.linkWeb || '', linkX: merged.linkX || '',
        linkInstagram: merged.linkInstagram || '', linkTikTok: merged.linkTikTok || '',
        profileText: merged.profileText || '',
        aliases: merged.aliases || [], reading: merged.reading || '',
        abbreviations: merged.abbreviations || [], fanNames: merged.fanNames || [],
        members: members, membersText: membersText, source: srcText, notes: merged.notes || '',
        schedules: scRows, schedulesText: scText
      };
      if (rec.fields && rec.fields.image) payload.avatarImage = { mode: 'url', url: rec.fields.image };
    } else if (cur.kind === 'organizer') {
      var scCurO = current.schedules || [];
      var scRowsO = (rec.schedules && rec.schedules.length && typeof kgWikiMergeSchedules === 'function') ? kgWikiMergeSchedules(scCurO, rec.schedules) : scCurO;
      payload = {
        kind: 'organizerProfile', targetName: name, guideId: guideId,
        linkWeb: merged.linkWeb || '', linkX: merged.linkX || '', linkInstagram: merged.linkInstagram || '',
        profileText: merged.profileText || '', aliases: merged.aliases || [],
        source: srcText, notes: merged.notes || '',
        schedules: scRowsO, schedulesText: scRowsO.map(function (s) { return [s.d, s.t, s.p].join('｜'); }).join('\n')
      };
    } else {
      payload = {
        kind: 'venueProfile', targetName: name, guideId: guideId,
        address: merged.address || '', genre: merged.genre || '', type: merged.type || '',
        linkWeb: merged.linkWeb || '', linkX: merged.linkX || '', linkInstagram: merged.linkInstagram || '',
        access: merged.access || '', capacity: merged.capacity || '', hours: merged.hours || '',
        summary: merged.summary || '', aliases: merged.aliases || [],
        source: srcText, notes: merged.notes || ''
      };
      if (rec.fields && rec.fields.image) payload.headerImage = { mode: 'url', url: rec.fields.image };
    }
    payload.submitter = submitter;
    payload._subject = '【プロフィール修正】' + (cur.kind === 'artist' ? 'アーティスト' : (cur.kind === 'organizer' ? '主催者' : '会場')) + '：' + name + '（ファイル一括）';
    payload._template = 'table';
    payload._captcha = 'false';
    return payload;
  }
  async function kpBatchSend() {
    if (!kpLoggedIn()) { var st0 = $('kp-status'); if (st0) st0.textContent = 'ログインが必要です。ログインしてから送信してください。'; return; }
    var note = $('kp-batch-note'), result = $('kp-batch-result'), sendBtn = $('kp-batch-send');
    var boxes = Array.prototype.slice.call(ov.querySelectorAll('input[data-kp-batch]:checked'));
    if (!boxes.length) { if (note) note.textContent = '送信するレコードを選んでください。'; return; }
    var recs = boxes.map(function (b) { return (kpImportResult.records || [])[Number(b.getAttribute('data-kp-batch'))]; })
      .filter(function (r) { return r && r.ok && r.kind === cur.kind; });
    var names = recs.map(function (r) { return r.name || '（名称なし）'; });
    if (!window.confirm(recs.length + '件を受付へ送信します。欠けている項目は既存の値を保持します。\n'
      + names.slice(0, 12).join('、') + (names.length > 12 ? ' ほか' + (names.length - 12) + '件' : '') + '\n送信しますか？')) return;
    if (sendBtn) sendBtn.disabled = true;
    kpSending = true;
    kpDirty = true;
    var okN = 0, failN = 0, failed = [];
    for (var i = 0; i < recs.length; i++) {
      var rec = recs[i];
      if (note) note.textContent = (i + 1) + '/' + recs.length + ' 件目「' + (rec.name || '') + '」を送信中…（成功 ' + okN + '・失敗 ' + failN + '）';
      try {
        var payload = kpBatchBuildPayload(rec);
        if (!payload) { failN++; failed.push((rec.name || '?') + '：送信内容を組み立てできませんでした'); continue; }
        if (payload.guideId && window.KGProfileEditorData && KGProfileEditorData.guideIdTaken) {
          var takenBy = KGProfileEditorData.guideIdTaken(payload.guideId, cur.kind, rec.name);
          if (takenBy) { failN++; failed.push((rec.name || '?') + '：ガイドIDは既に使われています（' + takenBy + '）'); continue; }
        }
        var okSend = await kgSendPayload(payload);
        if (okSend) {
          okN++;
          try {
            var lg = [];
            try { lg = JSON.parse(localStorage.getItem('kg_trial_submissions_v1') || '[]'); if (!Array.isArray(lg)) lg = []; } catch (_) {}
            lg.push({ kind: payload.kind, name: rec.name, ts: Date.now() });
            localStorage.setItem('kg_trial_submissions_v1', JSON.stringify(lg.slice(-50)));
          } catch (_) {}
        } else { failN++; failed.push((rec.name || '?') + '：送信を受け付けませんでした'); }
      } catch (e) { failN++; failed.push((rec.name || '?') + '：送信できませんでした'); }
    }
    kpSending = false;
    if (sendBtn) sendBtn.disabled = false;
    var sum = 'まとめて送信が終わりました：成功 ' + okN + '件／失敗 ' + failN + '件。';
    if (failed.length) sum += '\n失敗：' + failed.join('\n　');
    if (note) note.textContent = sum;
    if (result) { result.style.display = ''; result.innerHTML = '<p class="kp-note" style="white-space:pre-wrap;margin:0">' + esc(sum) + '</p>'; }
  }
  function close() { if (!kpGuardClose()) return; kpDirty = false; ov.classList.remove('open'); }
  /* 送信の実経路（editor-config.js の共通経路）。削除・保存で共用する。
     以前は保存ハンドラ内のローカル関数しか無く、削除が未定義関数で落ちていた */
  async function kgSendPayload(payload, ctl) {
    var res = await window.KGSendPayload(payload, ctl);
    window.__kgLastSend = res;
    return !!(res && (res.ok || res.uncertain));
  }
  $('kp-close').addEventListener('click', close);
  $('kp-cancel').addEventListener('click', close);
  ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
  function val(id) { var el = $(id); return el ? el.value.trim() : ''; }
  function kpGuideId() { return val('kp-f-h').replace(/^@+/, '').replace(/[^A-Za-z0-9_.]/g, ''); }
  $('kp-delete').addEventListener('click', async function () {
    var db2 = $('kp-delete');
    if (!cur.name) return;
    if (db2.dataset.armed !== '1') { db2.dataset.armed = '1'; db2.textContent = '本当に削除しますか？（もう一度押すと送信します）'; return; }
    db2.dataset.armed = '';
    var payload = { kind: 'profileDelete', profileKind: cur.kind, name: cur.name, submitter: (function () { try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) return 'admin'; if (!window.kgPreviewPublic || !window.kgPreviewPublic()) { var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null'); if (s && s.acct) return 'member:' + String(s.acct).slice(0, 12); } } catch (e) {} return 'guest'; })(), _subject: '【プロフィール削除】' + cur.name, _template: 'table' };
    $('kp-status').textContent = '削除を送信しています…';
    kpSending = true;
    var delOk = false;
    try { delOk = await kgSendPayload(payload); } catch (e) { delOk = false; }
    kpSending = false;
    $('kp-status').textContent = delOk
      ? '削除を受け付けました。参照中のイベントがある場合は削除されず、更新履歴に理由が残ります。反映まで数分かかります。'
      : '削除を送信できませんでした。内容は残っているので、時間をおいてもう一度押してください。';
    db2.textContent = 'このプロフィールを削除';
  });
  $('kp-send').addEventListener('click', async function () {
    if (!kpLoggedIn()) { $('kp-status').textContent = 'ログインが必要です。ログインしてから送信してください。'; return; }
    var status = function (t) { $('kp-status').textContent = t; };
    var gid = kpGuideId();
    if (gid && window.KGProfileEditorData && KGProfileEditorData.guideIdTaken) {
      var takenBy = KGProfileEditorData.guideIdTaken(gid, cur.kind, cur.name);
      if (takenBy) { status('そのガイドIDは既に使われています（' + takenBy + '）。別のIDにしてください'); return; }
    }
    var payload;
    if (cur.schedOnly) {
      var scRows = rowsToSchedules();
      payload = {
        kind: cur.kind === 'organizer' ? 'organizerProfile' : 'artistProfile', targetName: cur.name, schedulesOnly: 1,
        schedules: scRows,
        schedulesText: scRows.map(function (s) { return [s.date, s.title, s.place].join('｜'); }).join('\n'),
        source: '', notes: ''
      };
    } else if (cur.kind === 'artist') {
      var srcMembers = (mTextManual && $('kp-f-mtext')) ? parseMemberLines($('kp-f-mtext').value) : rowsToMembers();
      var members = srcMembers.map(function (mb) { var o = { name: mb.n, role: mb.r, x: mb.x, instagram: mb.i, group: mb.g }; if (mb.iconImg) o.iconImage = mb.iconImg; return o; });
      var membersText = members.map(function (mb) { return [mb.name, mb.role, mb.x, mb.instagram, mb.group].join('｜'); }).join('\n');
      payload = {
        kind: 'artistProfile', targetName: cur.name, guideId: kpGuideId(),
        category: val('kp-f-cat'), linkWeb: val('kp-f-w'), linkX: val('kp-f-x'),
        linkInstagram: val('kp-f-i'), linkTikTok: val('kp-f-t'), profileText: val('kp-f-p'),
        aliases: val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [],
        reading: val('kp-f-rd'),
        abbreviations: val('kp-f-ab') ? val('kp-f-ab').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [],
        fanNames: val('kp-f-fn') ? val('kp-f-fn').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [],
        members: members, membersText: membersText, source: val('kp-f-src'), notes: val('kp-f-note'),
        schedules: rowsToSchedules(),
        schedulesText: rowsToSchedules().map(function (s) { return [s.date, s.title, s.place].join('｜'); }).join('\n')
      };
      var avIns = imgInstruction('avatar');
      if (avIns) payload.avatarImage = avIns;
      var ahdIns = imgInstruction('header');
      if (ahdIns) payload.headerImage = ahdIns;
    } else if (cur.kind === 'organizer') {
      payload = {
        kind: 'organizerProfile', targetName: cur.name, guideId: kpGuideId(),
        linkWeb: val('kp-f-w'), linkX: val('kp-f-x'),
        linkInstagram: val('kp-f-i'), profileText: val('kp-f-p'),
        aliases: val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [],
        source: val('kp-f-src'), notes: val('kp-f-note'),
        schedules: rowsToSchedules(),
        schedulesText: rowsToSchedules().map(function (s) { return [s.date, s.title, s.place].join('｜'); }).join('\n')
      };
    } else {
      payload = {
        kind: 'venueProfile', targetName: cur.name, guideId: kpGuideId(),
        address: val('kp-f-ad'), genre: val('kp-f-gn'), type: val('kp-f-tp'),
        linkWeb: val('kp-f-ws'), linkX: val('kp-f-x'), linkInstagram: val('kp-f-ig'),
        access: val('kp-f-ac'), capacity: val('kp-f-cp'), hours: val('kp-f-hr'),
        summary: val('kp-f-sm'),
        aliases: val('kp-f-al') ? val('kp-f-al').split(/[、,，]/).map(function (x) { return x.trim(); }).filter(Boolean) : [],
        source: val('kp-f-src'), notes: val('kp-f-note')
      };
      var hdIns = imgInstruction('header');
      if (hdIns) payload.headerImage = hdIns;
    }
    payload.submitter = (function () { try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) return 'admin'; if (!window.kgPreviewPublic || !window.kgPreviewPublic()) { var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null'); if (s && s.acct) return 'member:' + String(s.acct).slice(0, 12); } } catch (e) {} return 'guest'; })();
    payload._subject = (cur.schedOnly ? '【スケジュール投稿】' : '【プロフィール修正】') + (cur.kind === 'artist' ? 'アーティスト' : (cur.kind === 'organizer' ? '主催者' : '会場')) + '：' + cur.name;
    payload._template = 'table';
    payload._captcha = 'false';
    /* 送信の実経路（2026-12-09）: イベント編集と同じ共通経路
       （editor-config.js の KGSendPayload。ゲートウェイ直接送信が主経路） */
    var btn = $('kp-send'); btn.disabled = true;
    kpSending = true;
    status('送信しています…');
    try {
      payload._timeoutMs = JSON.stringify(payload).length > 50000 ? 120000 : 35000;
      var okSend = await kgSendPayload(payload, null);
      delete payload._timeoutMs;
      var lres = window.__kgLastSend || {};
      if (okSend && lres.ok && !lres.uncertain) {
        try {
          var lg = [];
          try { lg = JSON.parse(localStorage.getItem('kg_trial_submissions_v1') || '[]'); if (!Array.isArray(lg)) lg = []; } catch (_) { lg = []; }
          lg.push({ kind: payload.kind, name: cur.name, ts: Date.now() });
          localStorage.setItem('kg_trial_submissions_v1', JSON.stringify(lg.slice(-50)));
        } catch (_) {}
        kpDirty = false;
        try { if (window.kgAfterOwnSave) window.kgAfterOwnSave(); } catch (_) {}
        try { if (window.KGEditorBridge && window.KGEditorBridge.refreshEvents) window.KGEditorBridge.refreshEvents(); } catch (_) {}
        status('✓ 送信完了：サーバーへの保存を受け付けました。画面を閉じて大丈夫です（開き直すと新しい値で確認できます）。');
      } else if (okSend) {
        status('応答が時間内に返りませんでした（サーバー側で保存済みの可能性があります）。少し待って開き直し、未反映のときだけ再送してください。');
      } else {
        var peErr = lres.error ? ('（' + lres.error + '）') : '';
        status('送信できませんでした' + peErr + '。入力内容は残っているので、時間をおいてもう一度押してください。');
      }
    } catch (e) {
      delete payload._timeoutMs;
      status('送信の確認ができませんでした。入力内容は残っているので、少し時間をおき、開き直して反映されていないときだけ再送してください。');
    } finally { btn.disabled = false; kpSending = false; }
  });
  /* スケジュール専用投稿（v761、Kota指示）: プロフィール全体のフォームではなく、
     そのアーティスト／主催者のページから直接、スケジュールだけを投稿・編集する。
     送信は schedulesOnly で送り、他のプロフィール項目には触らない */
  function openSchedules(kind, name) {
    if (kind === 'artist') name = kpPerfCanonical(name);
    var bridge = window.KGEditorBridge;
    if (!bridge) return;
    if (!kpLoggedIn()) { open(kind, name); return; }
    cur = { kind: kind, name: name, schedOnly: true };
    imgState = {};
    var db = $('kp-delete'); if (db) db.style.display = 'none';
    var data = kind === 'artist' ? bridge.getArtistProfile(name) : bridge.getOrganizerProfile(name);
    var p = (data && data.profile) || {};
    $('kp-title').textContent = 'スケジュールの投稿・編集';
    var mn = $('kp-mainnote'); if (mn) mn.textContent = 'この' + (kind === 'artist' ? 'アーティスト' : '主催者') + '自身のスケジュールです。ガイドのイベントには載らず、このページにだけ出ます。日付だけでも載せられます。保存すると受付へ送られ、本人・管理者の場合は直接反映されます。';
    var sb3 = $('kp-send'); if (sb3) sb3.textContent = '保存する';
    $('kp-fields').innerHTML = '<p style="margin:6px 0 0;font-size:15px;font-weight:700">' + esc(name) + '</p>' + schedBlockHTML(p);
    $('kp-status').textContent = '';
    ov.classList.add('open');
  }
  window.KGProfileEditor = {
    open: function (kind, name, focusMode) {
      if (ov.classList.contains('open') && !kpGuardClose()) return;
      kpDirty = false; open(kind, name, focusMode);
    },
    openSchedules: function (kind, name) {
      if (ov.classList.contains('open') && !kpGuardClose()) return;
      kpDirty = false; openSchedules(kind, name);
    }
  };
})();
