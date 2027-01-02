/* 試作サイトの編集入力 — スペース版ガイドのイベント編集フォーム（正本）に
   項目・並び・入力補助・保存時の挙動を揃えた版（2026-11-23、Kota指示文で統一。
   正本の実物確認に基づく：セクション順、一括分割の区切り仕様、料金区分は
   自動判定の参考表示のみ、重複チェックと公開状態の項目は正本にも無いため
   追加しない。詳細は docs/editor-spec.md）。
   送信先は Google フォーム（v163〜。旧 FormSubmit 経路は応答劣化で廃止）。
   届いた内容は確認のうえスペース版ガイドへ登録され、シート同期経由で各面に
   反映される。シート events タブはガイド同期で全件上書きされるため、ここから
   直接は書かない。仕様: docs/editor-spec.md
   ペイロードのキー名はスペース版ガイドのイベント項目名に一致させてある。 */
(function () {
  var cfg = window.KG_EDITOR_CONFIG || {};
  function $(id) { return document.getElementById(id); }
  var style = document.createElement('style');
  style.textContent = '#kg-editor{position:fixed;inset:0;margin:0;height:100dvh;max-height:100dvh;width:100%;max-width:none;border:0;border-radius:0;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:border-box;padding:10px 12px calc(14px + env(safe-area-inset-bottom));background:var(--bg,#f6f6f4);color:var(--ink,#222)}'
    + '#kg-editor>*{max-width:860px;margin-left:auto;margin-right:auto}'
    + '#kg-editor .kg-closebar{position:sticky;top:-10px;z-index:5;text-align:right;background:inherit;margin:-4px -6px 0 0}'
    + '#kg-editor .kg-closebar button{width:44px;height:44px;font-size:18px}'
    + '#kg-editor .kg-sendbar{position:sticky;bottom:calc(-14px - env(safe-area-inset-bottom));z-index:5;background:var(--surface,#fff);padding:10px 0 4px;display:flex;gap:8px;border-top:1px solid var(--line,#ccc)}'
    + '#kg-editor .kg-sendbar button{flex:1;min-height:48px;font-size:14.5px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);color:var(--ink,#222);border-radius:12px;cursor:pointer;padding:6px 4px}'
    + '#kg-editor .kg-sendbar #ke-send{background:var(--accent,#333);color:var(--accent-ink,#fff);border-color:var(--accent,#333);font-weight:800}'
    /* 保存ボタンの反応（v1119）: 押した瞬間に見える反応と、送信中の
       不透明な表示。無効化で白文字が半透明グレーに透けるのを防ぐ */
    + '#kg-editor button{touch-action:manipulation;-webkit-tap-highlight-color:transparent}'
    + '#kg-editor button:active{filter:brightness(.94)}'
    + '#kg-editor .kg-sendbar button,#kg-editor #ke-confirm-send,#kg-editor #ke-confirm-back,#kg-editor #ke-send-next,#kg-editor #ke-send-nextinc{touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .08s ease,filter .08s ease}'
    + '#kg-editor .kg-sendbar button:active,#kg-editor #ke-confirm-send:active,#kg-editor #ke-confirm-back:active,#kg-editor .ke-pressing{transform:scale(.97);filter:brightness(.92)}'
    + '#kg-editor #ke-confirm-send{background:var(--accent,#333);color:var(--accent-ink,#fff);border-color:var(--accent,#333);font-weight:800}'
    + '#kg-editor .kg-sendbar button:disabled,#kg-editor #ke-confirm-send:disabled,#kg-editor #ke-send-next:disabled,#kg-editor #ke-send-nextinc:disabled{opacity:1;cursor:wait}'
    + '#kg-editor .kg-sendbar #ke-send:disabled,#kg-editor #ke-confirm-send:disabled{background:#595959;color:#fff;border-color:#595959}'
    + '#kg-editor label{display:block;font-size:13px;line-height:1.45;margin-top:14px}'
    + '#kg-editor input,#kg-editor select,#kg-editor textarea{width:100%;box-sizing:border-box;padding:10px 12px;margin-top:4px;font-size:16px;line-height:1.4;min-height:44px;border:1px solid var(--line,#bbb);border-radius:10px;background:var(--surface,#fff);color:var(--ink,#222)}'
    + '#kg-editor textarea{min-height:64px}'
    + '#kg-editor #ke-paste{min-height:96px}'
    + '#kg-editor p>button{min-height:44px;padding:8px 16px;font-size:14px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);color:var(--ink,#222);border-radius:999px;cursor:pointer}'
    + '#kg-editor h3{font-size:15px;font-weight:800;margin:22px 0 0;padding:0 2px}'
    + '#kg-editor .row2{display:flex;gap:10px}#kg-editor .row2>label{flex:1}'
    + '#kg-editor .ttrow{display:flex;gap:6px;margin-top:6px;align-items:flex-start}'
    + '#kg-editor .ttrow input{margin-top:0}#kg-editor .tt-time{flex:0 0 118px}#kg-editor .tt-stage{flex:0 0 110px}'
    + '#kg-editor .tt-label{flex:0 0 92px}#kg-editor .tt-text{flex:1}#kg-editor .tt-del{flex:0 0 34px}'
    + '#kg-editor .chk{display:flex;gap:8px;align-items:center;font-size:13px;margin-top:10px;padding:6px 0}'
    + '#kg-editor .chk input{width:18px;height:18px;min-height:0;margin:0;padding:0}'
    + '#kg-editor .mini{font-size:12px;color:#666;margin-top:2px;line-height:1.5}'
    + '#kg-editor .ke-venue-wrap{display:block;position:relative}'
    + '#kg-editor .ke-sug{position:absolute;left:0;right:0;top:100%;z-index:6;background:var(--surface,#fff);color:var(--text,#222);border:1px solid var(--border,#bbb);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);max-height:264px;overflow-y:auto;display:none}'
    + '#kg-editor .ke-sug.show{display:block}'
    + '#kg-editor .ke-sug button{display:block;width:100%;text-align:left;padding:11px 12px;border:0;background:transparent;color:inherit;font-size:15px;cursor:pointer}'
    + '@media (max-width:640px){'
    + '#kg-editor{width:calc(100vw - 12px)}'
    + '#kg-editor .row2{flex-direction:column;gap:0}'
    + '#kg-editor p>button{width:100%}'
    + '#kg-editor .ttrow{flex-wrap:wrap}'
    + '#kg-editor .ttstage{border:1px solid var(--line,#ddd);border-radius:12px;padding:8px 10px;margin-top:10px}'
    + '#kg-editor .ttstage-head{display:flex;gap:6px;flex-wrap:wrap;align-items:center}'
    + '#kg-editor .ttstage-head .ts-name{flex:1 1 130px}'
    + '#kg-editor .ttstage-head .ts-venue{flex:1 1 130px}'
    + '#kg-editor .ttstage-head .ts-kind{flex:0 0 auto}'
    + '#kg-editor .ttstage-head .ts-del{flex:0 0 auto;font-size:12px}'
    + '#kg-editor .ttrow .tt-paren{flex:0 0 auto;font-size:11.5px;padding:4px 8px}'
    + '#kg-editor .tt-time{flex:0 0 104px}#kg-editor .tt-stage{flex:1 1 110px}'
    + '#kg-editor .tt-label{flex:0 0 96px}#kg-editor .tt-text{flex:1 1 100%;order:5}'
    + '#kg-editor .tt-del{flex:0 0 40px;min-height:40px}'
    + '#kg-editor .ttrow input,#kg-editor .ttrow select{min-height:40px}'
    + '}';
  document.head.appendChild(style);
  var style2 = document.createElement('style');
  style2.textContent = '#ke-img-preview{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 2px}'
    + '#ke-img-preview figure{margin:0;width:96px}'
    + '#ke-img-preview img{width:96px;height:96px;object-fit:cover;border-radius:8px;border:1px solid #bbb;background:#f3f3f3;display:block}'
    + '#ke-img-preview figcaption{font-size:11px;color:#666;margin-top:3px;text-align:center;line-height:1.4}'
    + '#ke-img-preview figure.bad img{border-color:#c0392b;opacity:.4}'
    + '#ke-img-preview figure.bad figcaption{color:#c0392b}'
    /* 新規作成・編集のポップアップ表示（2026-12-10、PCのみ・設定で切替）。
       右側のパネルとして出し、背後のページを見ながら編集できるようにする。
       スマホでは従来どおり全画面（スマホへの拡張は Kota 指示で取りやめ） */
    + '@media(min-width:700px){'
    + '#kg-editor.ke-popup{left:auto;right:0;top:0;bottom:auto;width:min(640px,94vw);height:100dvh;max-height:100dvh;border:1px solid #999;border-right:0;border-top:0;border-bottom:0;border-radius:0;box-shadow:-12px 0 32px rgba(0,0,0,.25);padding:0 16px calc(14px + env(safe-area-inset-bottom))}'
    /* ウィンドウのタイトルバー（閉じるバーをバーの形にし、題名を出す） */
    + '#kg-editor.ke-popup .kg-closebar{top:0;margin:0 -16px;padding:6px 10px;background:var(--surface,#fff);border-bottom:1px solid var(--line,#ccc);border-radius:0;text-align:right}'
    + '#kg-editor.ke-popup .kg-closebar::before{content:"イベントの新規登録・修正";position:absolute;left:14px;top:50%;transform:translateY(-50%);font-weight:700;font-size:14px;color:var(--ink,#222)}'
    + '#kg-editor.ke-popup h2{display:none}'
    + '#kg-editor.ke-popup>*{max-width:none}'
    + '#kg-editor.ke-popup::backdrop{background:rgba(0,0,0,0)}'
    + '#kg-editor.ke-popup{z-index:1000}'
    + '#kg-editor.ke-popup .kg-closebar{cursor:move;touch-action:none}'
    + '#kg-editor.ke-popup h2{cursor:move}'
    + '}'
    /* 並べて表示（v747）: 編集を右にドックしたとき、元の画面を左へ寄せる */
    + '@media(min-width:1100px){body.kg-split-e .wrap{margin-right:min(640px,94vw)}}';
  document.head.appendChild(style2);
  var dlg = document.createElement('dialog');
  dlg.id = 'kg-editor';
  function field(label, inner) { return '<label>' + label + inner + '</label>'; }
  function sec(t) { return '<h3>' + t + '</h3>'; }
  /* 項目追加（2026-12-21修復）: 通常フォーム・新規作成でも、メイン共通項目と
     LPカテゴリ別項目を専用欄で入力できる。保存形式は既存の説明文見出し行
     （項目名：値／LP項目名：値）のままで、シート列・送信経路は変えない。
     index.html の KG_CAT_MAIN_FIELDS / KG_CAT_LP_FIELDS と同じ並び・表記 */
  var KE_CAT_MAIN_FIELDS = ['販売段階', '席種・料金', '入場・本人確認', '年齢制限', 'ドリンク代', '物販開始', '撮影・再入場', 'アクセス・シャトル', '配信・アーカイブ'];
  var KE_CAT_LP_FIELDS = ['販売履歴・当落・入金', 'グッズ一覧', 'ステージ運営', '荷物・クローク', '荒天時対応', '出演者変更履歴', '配信詳細', '詳細注意事項', 'MC', '公演形式', 'ネタ・コーナー・トーク', '物販・サイン', 'アーカイブ詳細'];
  dlg.innerHTML = '<form method="dialog" class="kg-closebar"><button value="close" aria-label="閉じる">×</button></form>' +
    '<h2 style="margin-top:0">イベントの新規登録・修正</h2>' +
    '<p style="font-size:13px">スペース版ガイドと同じ項目・並び・デザインのフォームです。送信内容は受付に届き、確認のうえシートへ反映されます。</p>' +
    '<p id="kg-editor-status" role="status"></p>' +
    '<p id="ke-savestate" role="status" style="margin:4px 0;font-size:13px;font-weight:700;line-height:1.5"></p>' +
    '<p style="margin:4px 0"><button id="ke-subs-open" type="button">送信済みを確認</button> <button id="ke-toggle-all" type="button">全ての節を開く</button> <button id="ke-jump-show" type="button" style="display:none">項目ジャンプを出す</button></p>' +
    '<div class="ke-jumpbar" id="ke-jumpbar"><div class="ke-jump-btns" id="ke-jump-btns"></div><div class="ke-jump-prog" id="ke-jump-prog"></div>' +
    '<div class="ke-jump-ctl"><label>項目ジャンプ <select id="ke-jump-mode"><option value="follow">スクロールについてくる</option><option value="top">先頭だけ</option><option value="hide">出さない</option></select></label></div>' +
    '<div id="ke-draftbar" class="ke-draftbar" style="display:none"><p style="margin:0 0 6px;font-weight:700" id="ke-draft-title">下書きが残っています</p><div id="ke-draft-list"></div></div></div>' +
    '<div id="ke-subs" style="display:none"></div>' +
    '<div id="kg-editor-gate" style="display:none;border:1.5px solid #b92b37;border-radius:12px;padding:16px;margin:12px 0">' +
    '<p style="font-weight:800;margin:0 0 8px">ログインが必要です</p>' +
    '<p style="font-size:13.5px;margin:0 0 12px;line-height:1.6">新規登録・修正の送信は、ログインした方だけが使えます（管理者・主催者・アーティスト運営・閲覧者の役割分けのため）。ログインすると、このままフォームが使えるようになります。</p>' +
    '<button id="kg-editor-tologin" type="button" style="background:#b92b37;color:#fff;border:0;border-radius:999px;padding:10px 22px;font-weight:800;font-size:14px;min-height:44px;cursor:pointer">ログインする</button></div>' +
    '<div id="ke-intake" style="border:1px solid var(--line,#ddd);border-radius:14px;padding:10px 14px 14px;margin-top:12px;background:var(--surface,#fff)">' +
    '<p style="font-weight:800;margin:2px 0 4px">取り込み（外部AI不要・サイト内完結）</p>' +
    '<p class="mini" style="margin:0 0 6px">URL・画像・テキストから直接解析して項目ごとの候補を出します。採用する項目だけチェックして反映でき、後から手動修正もできます（推測で埋めることはありません）。</p>' +
    '<details id="ke-web-finder" style="border:1px dashed var(--line,#bbb);border-radius:10px;padding:8px 10px;margin:6px 0 8px;background:var(--bg,#f9f9f7)">' +
    '<summary style="cursor:pointer;font-weight:700;font-size:13px">🔍 イベント告知・チケットURLを横断検索して探す（外部AIなし）</summary>' +
    '<div style="margin-top:8px">' +
    '<p class="mini" style="margin:0 0 6px">アーティスト名・会場名・日付などを入れて検索先を押すと公式告知や販売ページが別タブで開きます。見つかったURLをコピーして下の「クリップボードから貼って取り込む」を押すだけで自動抽出されます。</p>' +
    '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
    '<input id="ke-find-q" type="text" placeholder="例：カラフルスクリーム 12月 ／ BIGCAT ／ NMB48" autocomplete="off" style="flex:1 1 220px;margin:0">' +
    '<label class="chk" style="margin:0;padding:2px 4px;white-space:nowrap"><input id="ke-find-kansai" type="checkbox" checked> 関西ワードを添える</label>' +
    '</div>' +
    '<div id="ke-find-btns" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' +
    '<button type="button" data-ke-find="x" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">X（最新告知）</button>' +
    '<button type="button" data-ke-find="livepocket" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">LivePocket</button>' +
    '<button type="button" data-ke-find="tiget" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">TIGET</button>' +
    '<button type="button" data-ke-find="eplus" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">e+（イープラス）</button>' +
    '<button type="button" data-ke-find="pia" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">チケットぴあ</button>' +
    '<button type="button" data-ke-find="ltike" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">ローチケ</button>' +
    '<button type="button" data-ke-find="fany" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">FANYチケット</button>' +
    '<button type="button" data-ke-find="google" style="min-height:36px;padding:4px 11px;font-size:12.5px;border-radius:999px;border:1px solid var(--line,#bbb);background:var(--surface,#fff);cursor:pointer">Google横断</button>' +
    '</div></div></details>' +
    field('URLから取り込む（X・Bluesky・チケットサイト・公式ページ／複数URL一括可）', '<textarea id="ke-url-in" rows="2" inputmode="url" placeholder="https://x.com/.../status/... や LivePocket・TIGET・e+・ぴあ・ローチケ・公式サイトURL（改行で複数まとめて貼付OK）" style="min-height:54px"></textarea>') +
    '<p class="mini" style="margin:2px 0 6px">対応：X（投稿本文・フライヤー複数画像・短縮URL展開・投稿内チケットURLの連鎖取得）／Bluesky／YouTube／Mastodon／LivePocket・TIGET・e+・ぴあ・ローチケ・ZAIKO・teket・Peatix・各種公式詳細（JSON-LD・OGP・OPEN/START・料金・会場DB照合・タイムテーブル自動抽出）</p>' +
    '<p style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button id="ke-url-btn" type="button">URLを取り込む</button> <button id="ke-url-clip-btn" type="button">クリップボードから貼って取り込む</button> <span id="ke-url-status" class="mini"></span></p>' +
    '<p id="ke-imgfetch-wrap" style="margin:4px 0 0"></p>' +
    field('画像から取り込む（フライヤー画像を文字起こし）', '<input id="ke-ocr-file" type="file" accept="image/*">') +
    '<p><button id="ke-ocr-btn" type="button">画像を読み取る</button> <span id="ke-ocr-status" class="mini"></span></p>' +
    '<p><button id="ke-tmpl-open" type="button">テンプレート・前回開催から呼び出す</button></p>' +
    '<div id="ke-tmpl" style="display:none">' +
    field('タイトルで探す', '<input id="ke-tmpl-q" type="text" autocomplete="off">') +
    '<div id="ke-tmpl-list"></div></div>' +
    '<p><button id="ke-ai-copy" type="button">他のAIへの指示文をコピー</button> <button id="ke-ai-copy-tt" type="button">指示文をコピー（タイムテーブル用）</button></p>' +
    '<div id="ke-cands" style="display:none"></div>' +
    '</div>' +
    '<div id="ke-wiki-box" style="border:1.5px solid var(--accent,#333);border-radius:14px;padding:12px 14px;margin-top:12px;background:var(--surface,#fff)">' +
    '<p style="font-weight:800;margin:0 0 4px">更新のしかた（3層・同じデータへ反映）</p>' +
    '<p class="mini" style="margin:0 0 8px">かんたん更新はチャットに投げる感覚で、項目フォームはいつも通り、Wikiソースは詳しく細かく直す人と外部AI向けです。どれで直しても下の項目フォームへ適用され、保存は通常の確認・下書き・反映待ちを通ります。</p>' +
    '<p style="display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px"><button id="ke-mode-quick" type="button">かんたん更新</button><button id="ke-mode-form" type="button">項目フォーム</button><button id="ke-mode-wiki" type="button">Wikiソース</button></p>' +
    '<div id="ke-quick-panel">' +
    field('自然文・URL・告知文を投げる', '<textarea id="ke-quick-text" rows="4" placeholder="例：撮影は1,000円でパス返却／Quixotiecも出演／出演メンバーは1部: 山田、佐藤／2部: 鈴木／https://x.com/..."></textarea>') +
    '<p><button id="ke-quick-propose" type="button">差分案を作る</button></p>' +
    '<div id="ke-quick-diff" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:10px;margin-top:6px"></div>' +
    '<p id="ke-quick-actions" style="display:none"><button id="ke-quick-apply" type="button">フォームへ適用</button> <button id="ke-quick-cancel" type="button">やめる</button></p>' +
    '</div>' +
    '<div id="ke-wiki-panel" style="display:none">' +
    '<p class="mini" style="margin:0 0 6px">{{イベント|名称=...|開催日=...|会場=[[venue:...]]}}、== 見出し ==、{{枠|14:00|14:15|内容}}、[[artist:名前]]、{{撮影条件|...}}、{{出典|URL|表示名}}、MediaWiki表 {| class="wikitable" ... |}、脚注 &lt;ref&gt;...&lt;/ref&gt; が使えます。項目にある内容は説明文へ再掲しないでください。</p>' +
    '<p style="display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px"><button id="ke-wiki-refresh" type="button">項目フォームから生成</button><button id="ke-wiki-insert-section" type="button">節を入れる</button><button id="ke-wiki-insert-link" type="button">内部リンク</button><button id="ke-wiki-insert-cite" type="button">出典</button><button id="ke-wiki-insert-unconfirmed" type="button">要再確認</button><button id="ke-wiki-insert-tt" type="button">タイムテーブル枠</button><button type="button" data-ke-wiki-snip="table">Wiki表</button><button type="button" data-ke-wiki-snip="ref">脚注(&lt;ref&gt;)</button><button type="button" data-ke-wiki-snip="box">情報枠</button><button type="button" data-ke-wiki-snip="fold">折りたたみ</button><button type="button" data-ke-wiki-snip="setlist">セットリスト</button><button type="button" data-ke-wiki-snip="see">関連参照</button><button id="ke-wiki-insert-photo" type="button">撮影条件</button><button id="ke-wiki-insert-merch" type="button">物販</button><button id="ke-wiki-insert-perk" type="button">特典会</button></p>' +
    '<div class="kg-wiki-import" id="ke-import-box"><h4>ファイルから読み込む（外部AI作成ファイル）</h4>' +
    '<p class="mini" style="margin:0 0 6px">.wiki／.md／.txt／.json（上限1MB・50件）。複数レコードは選んだ1件だけを、既存内容を消さない保持マージでフォームへ適用します。自動保存・自動送信はしません。</p>' +
    field('ファイルを選ぶ', '<input id="ke-import-file" type="file" accept=".wiki,.md,.txt,.json,text/plain,application/json">') +
    field('または貼り付ける', '<textarea id="ke-import-text" rows="4" spellcheck="false" placeholder="{{イベント|名称=...}} またはJSON"></textarea>') +
    '<p class="kg-wiki-import-actions"><button id="ke-import-paste-btn" type="button">貼り付けを解析</button>' +
    '<select id="ke-import-select" aria-label="読み込むレコード" style="display:none"></select></p>' +
    '<div id="ke-import-result" class="kg-wiki-import-result" style="display:none"></div>' +
    '<p id="ke-import-actions" style="display:none"><button id="ke-import-apply" type="button">選んだレコードをフォームへ適用</button> <button id="ke-import-cancel" type="button">やめる</button></p></div>' +
    field('Wiki原文', '<textarea id="ke-wiki-src" rows="14" spellcheck="false"></textarea>') +
    '<p><button id="ke-wiki-check" type="button">検証・差分・プレビュー</button></p>' +
    '<div id="ke-wiki-diff" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:10px;margin-top:6px"></div>' +
    '<div id="ke-wiki-preview" class="desc" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:10px;margin-top:6px"></div>' +
    '<p id="ke-wiki-actions" style="display:none"><button id="ke-wiki-apply" type="button">フォームへ適用</button> <button id="ke-wiki-cancel" type="button">やめる</button></p>' +
    '</div></div>' +
    sec('種別') +
    field('種別', '<select id="ke-kind"><option value="new">新規登録</option><option value="edit">修正</option></select>') +
    field('対象イベントID（修正のとき）', '<input id="ke-target" type="text" inputmode="numeric">') +
    field('対象イベントをタイトルで探す（修正のとき）', '<input id="ke-pick-q" type="text" placeholder="タイトルの一部を入力すると候補が出ます" autocomplete="off">') +
    '<div id="ke-pick-list"></div>' +
    '<p><button id="ke-load" type="button">現在の内容を読み込む（修正のとき）</button></p>' +
    '<p><button id="ke-duplicate" type="button">複製して新規作成（修正のとき）</button> <button id="ke-delete" type="button" style="color:#b92b37">このイベントを削除する（修正のとき）</button></p>' +
    '<p class="mini" id="ke-delete-note" style="display:none;color:#b92b37;font-weight:700">削除は取り消せません。多重掲載の整理では、残す生存レコードが別に掲載されていることを先に確認してください（全件消すと公演自体が消えます）。もう一度「このイベントを削除する」を押すと送信されます。</p>' +
    '<div id="ke-days-box" style="border:1px solid var(--line);border-radius:10px;padding:10px;margin:10px 0">' +
    '<p style="font-weight:700;margin:0 0 4px">日程の複製・日別に分割（管理者のみ・修正のとき）</p>' +
    '<p class="mini" style="margin:0 0 8px">複製は、この公演を別の日付へそのまま複製します。分割は、期間イベントを日ごとの公演に分けます（初日はこの公演を直し、残りは新規作成され、全日程が関連イベントとして結ばれます）。</p>' +
    '<p style="margin:0 0 6px"><input type="date" id="ke-dup-date"> <button id="ke-dup-add" type="button">日付を追加</button> <span id="ke-dup-list"></span></p>' +
    '<p style="margin:0 0 10px"><button id="ke-dup-send" type="button">選んだ日付へ複製を送信</button></p>' +
    '<div id="ke-split-rows"></div>' +
    '<p style="margin:0"><button id="ke-split-prep" type="button">日別に分割の準備をする</button> <button id="ke-split-send" type="button" style="display:none">分割を送信</button></p>' +
    '<p class="mini" id="ke-days-status" style="margin:6px 0 0"></p></div>' +
    '<p><button id="ke-prev-ev" type="button">← 前のイベント</button> <button id="ke-next-ev" type="button">次のイベント →</button></p>' +
    '<p><button id="ke-send-next" type="button">保存して次へ</button> <button id="ke-send-nextinc" type="button">保存して次の未完了へ</button> <button id="ke-verify" type="button">反映を確認</button></p>' +
    '<div id="ke-verify-result" style="font-size:12px;line-height:1.7;color:var(--muted,#666)"></div>' +
    '<p class="mini">修正のときは、読み込むとこのサイトが表示中のデータで各欄が埋まります。そこから直して送信してください。このサイトの表示データに無い項目（追加会場・主催リンクなど）は、読み込みで空欄でもガイド側の既存値が保持されます（変更した項目だけが届きます）。</p>' +
    sec('テキスト貼り付け取り込み') +
    field('告知文を貼り付け', '<textarea id="ke-paste" placeholder="フライヤーや告知の文章を貼ると、日付・時刻・URLなどを各欄へ振り分けます"></textarea>') +
    '<p><button id="ke-paste-btn" type="button">各欄へ取り込む</button></p>' +
    sec('画像') +
    field('画像URL（1行に1つ、最大30件。並び順＝表示順。公式フライヤーの原寸URL）', '<textarea id="ke-images"></textarea>') +
    '<div id="ke-img-preview"></div>' +
    '<div id="ke-img-staged"></div>' +
    '<p class="mini">画像ファイルも使えます：このフォームへ画像を貼り付け／ドロップするか、下のボタンで選ぶと、アップロードしてURLが上の欄へ入ります。</p>' +
    '<p><label style="display:inline-block;border:1px solid #999;border-radius:8px;padding:6px 12px;cursor:pointer">画像ファイルを選ぶ<input id="ke-img-file" type="file" accept="image/*" multiple style="display:none"></label> <span id="ke-img-up-status" class="mini"></span></p>' +
    '<p><button id="ke-img-reuse-open" type="button">他のイベントの画像を使う</button></p>' +
    '<div id="ke-img-reuse" style="display:none">' +
    '<p class="mini">タイトルで探し、イベントを選ぶと、その画像が下に出ます。使う画像にチェックを入れて追加してください（URLの参照として追加します）。</p>' +
    field('タイトルで探す', '<input id="ke-reuse-q" type="text" autocomplete="off">') +
    '<div id="ke-reuse-list"></div><div id="ke-reuse-imgs"></div>' +
    '<p><button id="ke-reuse-add" type="button">選んだ画像を追加する</button></p></div>' +
    sec('1 タイトル') +
    field('タイトル（必須）※公式名そのまま', '<span class="ke-venue-wrap"><input id="ke-title" type="text" maxlength="200" autocomplete="off"><span id="ke-title-sug" class="ke-sug"></span></span>') +
    sec('2 日付') +
    '<div class="row2">' +
    field('日付（必須）', '<input id="ke-date" type="date"><div id="ke-date-past" style="display:none;color:#c26900;font-size:12.5px;font-weight:700;margin-top:4px">過去の日付です</div>') +
    field('終了日（複数日のとき）', '<input id="ke-dateend" type="date">') +
    '</div>' +
    sec('3 時刻') +
    '<div class="row2">' +
    field('開始時刻', '<input id="ke-start" type="time">') +
    field('終了時刻', '<input id="ke-end" type="time">') +
    '</div>' +
    field('時刻の表示文（例：開場12:00／開演12:30。複数日で日ごとに時刻が違う／開催のない日があるときは日付付きで複数書く。例：12/18 17:00-20:00／12/20 15:00-20:00）', '<input id="ke-time" type="text">') +
    sec('4 会場') +
    field('会場（会場DBの正式キー「名称（自治体）」。入力すると候補が出ます）', '<span class="ke-venue-wrap"><input id="ke-venue" type="text" autocomplete="off"><span id="ke-venue-sug" class="ke-sug"></span></span>') +
    field('会場補足（会場内のスペース・階など。例：大ホール／2F イベントスペース。住所・電話番号・別会場は書かない。複数会場は下の「追加の会場」へ）', '<input id="ke-venuespace" type="text" placeholder="大ホール／2F イベントスペース（住所・別会場は書かない）">') +
    '<div><span style="font-size:13px">追加の会場（複数会場のとき）</span><div id="ke-venue-rows"></div><p><button id="ke-venue-add" type="button">＋ 会場を追加</button></p><textarea id="ke-venues" style="display:none"></textarea>'
    + '<textarea id="ke-venue-bulk" rows="2" placeholder="複数会場をまとめて貼り付け（例：心斎橋SUNHALL / アメリカ村DROP / …）。/ ・ 、・改行で区切って分割し、会場DBの正式キーに自動で直します"></textarea><p><button id="ke-venue-bulk-btn" type="button">分割して会場に追加</button></p></div>' +
    sec('5 出演者') +
    field('出演者（1行に1組。まとめて貼って「一括分割」も使えます）', '<div style="display:flex;gap:6px;margin-bottom:6px"><span class="ke-venue-wrap" style="flex:1"><input id="ke-perf-add" type="text" placeholder="アーティスト名を入力（候補から選ぶと正しい名前で入ります）" autocomplete="off"><span id="ke-perf-add-sug" class="ke-sug"></span></span><button id="ke-perf-add-btn" type="button">1組追加</button></div><span class="ke-venue-wrap"><textarea id="ke-performers"></textarea><span id="ke-perf-sug" class="ke-sug"></span></span>') +
    '<label class="chk"><input id="ke-perf-none" type="checkbox"> 出演者なし確定（ゲスト出演・ステージイベントがない）</label>' +
    '<p class="mini" id="ke-perf-none-note" style="display:none">出演者なし確定中は、出演者を入力できません。ステージやゲストがある場合は、このチェックを外す（解除）と入力できるようになります。</p>' +
    '<p><button id="ke-split" type="button">一括分割（改行・、・／・｜などで区切る）</button></p>' +
    '<div id="ke-perf-preview" class="mini"></div>' +
    field('出演メンバー（グループの一部だけ出る場合のみ。「、」区切り。詳細では所属グループ名が自動で付きます。「1部: 名前／2部: 名前」のように部ごとの書き方も使えます）', '<input id="ke-appearing" type="text" placeholder="例: 1部: 山田、佐藤／2部: 鈴木">') +
    field('欠席メンバー（告知で欠席が分かっている場合のみ。「、」区切り。詳細では所属グループ名が自動で付きます。「1部: 名前／2部: 名前」のように部ごとの書き方も使えます）', '<input id="ke-absent" type="text" placeholder="例: 1部: 山田／2部: 鈴木">') +
    field('出演キャンセル（グループ・アーティストの出演辞退。「、」区切り。出演者欄からは外してここへ。「1部: 名前／2部: 名前」のように部ごとの書き方も使えます）', '<input id="ke-cancelled" type="text" placeholder="例: 2部: 田中">') +
    sec('6 カテゴリ') +
    field('カテゴリ（複数選択可。主は選び直さず「主へ」で変更できます）', '<div id="ke-cat-chips" class="ke-chips"></div><input id="ke-category" type="hidden">') +
    '<p class="mini">追加カテゴリも上のチップで選べます（最初に選んだものが主カテゴリ、残りが追加カテゴリになります）。</p><textarea id="ke-categories" style="display:none"></textarea><div id="ke-cats-chips" style="display:none"></div>' +
    field('サブカテゴリ', '<div id="ke-subs-chips" class="ke-chips"></div><textarea id="ke-subcategories" style="display:none"></textarea><p class="mini">サブカテゴリは、スポーツ・ダンス・舞台・その他・お笑い・地域まつりを選んだときだけ出ます（親ごとに1つまで）。</p>') +
    '<label class="chk"><input id="ke-collab" type="checkbox"> コラボカフェ</label>' +
    '<label class="chk"><input id="ke-closed" type="checkbox"> 完結・完了（詳細はこれで確定）</label>' +
    '<label class="chk"><input id="ke-tba" type="checkbox"> 詳細未発表（詳細は後日発表）</label>' +
    '<p class="mini">開催は告知済みでも出演者・時刻・料金などの詳細が未発表のときにON。ONの間は詳細が無くても情報不備扱いにならず、詳細には「詳細は後日発表」と表示されます。</p>' +
    sec('7 エリア・都道府県') +
    '<div class="row2">' +
    field('府県', '<select id="ke-pref"><option value="">（府県を選択）</option><option>大阪府</option><option>京都府</option><option>兵庫県</option><option>滋賀県</option><option>奈良県</option><option>和歌山県</option></select>') +
    field('エリア（市区町村）', '<input id="ke-area" type="text">') +
    '</div>' +
    sec('8 料金・チケット') +
    field('料金（例：前売り3,500円 当日4,000円（ドリンク代別））', '<input id="ke-price" type="text"><p style="margin:6px 0 0"><button id="ke-price-fix" type="button">表記を整える</button> <button id="ke-price-door500" type="button">当日+500円</button> <button id="ke-price-door1000" type="button">当日+1,000円</button></p><p style="margin:4px 0 0;font-size:12px;color:#888">料金表記は自動変換しません。「表記を整える」を押したときだけ、ADV／DOOR→前売り／当日と¥→円表記に整えます。「当日+○○円」は区分ごとに当日料金を足した金額で入れます（当日があれば置き換え）。</p>') +
    '<p class="mini" style="margin:8px 0 2px">ドリンク表記：</p><div id="ke-drink-chips" class="ke-chips"></div>' +
    '<p class="mini" style="margin:6px 0 2px">定型文：</p><div id="ke-price-chips" class="ke-chips"></div>' +
    '<label class="chk"><input id="ke-isfree" type="checkbox"> 無料イベント（観覧・入場無料）</label>' +
    '<p class="mini" id="ke-pc-auto">料金区分は保存時に自動で決まります（編集はできません）。</p>' +
    field('チケット販売ページ', '<input id="ke-ticket" type="url">') +
    '<div><span style="font-size:13px">チケット販売ページ（その他。複数ある場合は全部）</span><div id="ke-ticket-rows"></div><p><button id="ke-ticket-add" type="button">＋ 販売ページを追加</button></p><textarea id="ke-tickets" style="display:none"></textarea></div>' +
    '<div><span class="mini">視聴・配信オプション：</span>' +
    '<label class="chk"><input id="ke-view-live" type="checkbox"> ライブビューイング</label>' +
    '<label class="chk"><input id="ke-view-delayed" type="checkbox"> ディレイビューイング</label>' +
    '<label class="chk"><input id="ke-view-paid" type="checkbox"> 有料ライブ配信</label>' +
    '<label class="chk"><input id="ke-view-free" type="checkbox"> 無料配信</label></div>' +
    sec('9 公式リンク') +
    field('公式サイト', '<input id="ke-linkweb" type="url">') +
    field('X', '<input id="ke-linkx" type="url">') +
    field('Instagram', '<input id="ke-linkig" type="url">') +
    field('イベント詳細ページURL', '<input id="ke-linkeventpage" type="url">') +
    sec('10 撮影') +
    field('撮影について・詳細', '<input id="ke-photonote" type="text">') +
    sec('11 詳細・タイムテーブル') +
    '<div id="ke-tt"></div>' +
    '<p><button id="ke-tt-add" type="button">＋ 行を追加（最後のステージへ）</button> <button id="ke-tt-stage-add" type="button">＋ ステージを追加</button></p>' +
    '<p class="mini">ステージごとに表が分かれています。各ステージに名前と会場（サーキット形式で会場が違うとき）を書けます。種別を「物販」にすると物販の時間割になります。行は時刻／区分（開場・開演・終演など）／内容・出演者の順です。時刻は「18:00〜」のような表記でも、欄を離れると表記を整え、終了時刻は次の行の開始時刻まで自動で補います（並行物販の時刻はそのまま残ります）。行の「括弧→物販」ボタンで、内容の括弧書き（並行物販・特典会）を物販の時間割へ分けられます。送信時にステージごとに開始時刻順へ並べ替えます。「開演」行や最初の出演枠の時刻は上の開始時刻欄へ、最終枠の終了時刻や「終演」行の時刻は終了時刻欄へ、入力するとすぐ自動で入ります（手入力済みの開始・終了時刻は上書きしません。最終枠が開始時刻だけのときは終了を推測で入れません）。</p>' +
    '<div id="ke-gen-box" style="border:1px solid var(--line,#ccc);border-radius:12px;padding:10px 12px;margin:10px 0">' +
    '<p style="font-weight:700;margin:0 0 6px">出演者から自動生成</p>' +
    '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">' +
    '<span>持ち時間（1組）<br><button type="button" data-gen-dur="15">15分</button> <button type="button" data-gen-dur="20">20分</button> <button type="button" data-gen-dur="25">25分</button> <input id="ke-gen-dur" type="number" min="1" max="600" value="20" style="width:76px"></span>' +
    '<span>転換時間<br><select id="ke-gen-turn-sel"><option value="0">0分</option><option value="5">5分</option><option value="10">10分</option><option value="custom">任意（右の欄）</option></select></span>' +
    '<span>転換（分）<br><input id="ke-gen-turn" type="number" min="0" max="600" value="0" style="width:76px"></span>' +
    '<span>開始時刻<br><input id="ke-gen-start" type="time"></span>' +
    '<span>生成先ステージ<br><select id="ke-gen-stage"></select></span>' +
    '<button id="ke-gen-run" type="button">自動生成</button>' +
    '</div>' +
    '<p id="ke-gen-msg" class="mini" style="margin:6px 0 0"></p>' +
    '<div id="ke-gen-pending" style="display:none;margin-top:6px"><button id="ke-gen-replace" type="button">既存の行を置き換える</button> <button id="ke-gen-append" type="button">末尾に追加する</button> <button id="ke-gen-cancel" type="button">やめる</button></div>' +
    '</div>' +
    '<div style="border:1px solid var(--line,#ccc);border-radius:12px;padding:10px 12px;margin:10px 0">' +
    '<div id="ke-tt-fixbox">' +
    '<p style="font-weight:700;margin:0 0 4px">表記統一・一括修正（全ステージ・物販共通）</p>' +
    '<p class="mini" style="margin:0 0 6px">1か所直せば全体に反映する自動修正です。各行の手動編集も今まで通り使えます（自動修正は、チェックした項目だけを実行したときだけ書き換えます）。</p>' +
    '<label style="display:block;margin:4px 0"><input id="ke-fix-unify" type="checkbox" checked> 表記を統一する（18:20〜18:40 → 18:20 - 18:40。括弧内の注記の時刻も同じ表記にします）</label>' +
    '<label style="display:block;margin:4px 0"><input id="ke-fix-complete" type="checkbox"> 開始時刻だけの行（18:20 のみ）を範囲に補完する</label>' +
    '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:4px 0 4px 24px">' +
    '<span>補完のしかた<br><select id="ke-fix-mode"><option value="next">次の行の開始時刻まで</option><option value="duration">持ち時間で計算する</option></select></span>' +
    '<span>持ち時間（分）<br><input id="ke-fix-duration" type="number" min="1" max="600" value="20" style="width:76px"></span>' +
    '</div>' +
    '<label style="display:block;margin:4px 0 0 24px"><input id="ke-fix-gap" type="checkbox" checked> 行間に書かれていない調整時間（転換）をはさむ</label>' +
    '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:4px 0 4px 48px">' +
    '<span>調整時間（分）<br><input id="ke-fix-gapmin" type="number" min="0" max="120" value="5" style="width:76px"></span>' +
    '<span class="mini">「次の行の開始時刻まで」のとき、終了時刻が調整時間ぶん前倒しになります（例：次が19:25開始・調整5分なら 19:20 終了）。最後の行は持ち時間で補完します。</span>' +
    '</div>' +
    '<p style="margin:8px 0 0"><button id="ke-fix-run" type="button">一括修正を実行</button></p>' +
    '<p id="ke-fix-msg" class="mini" style="margin:6px 0 0"></p>' +
    '</div>' +
    '<div id="ke-tt-shiftbox" style="border-top:1px solid var(--line,#ccc);margin-top:10px;padding-top:10px">' +
    '<p style="font-weight:700;margin:0 0 6px">連動シフト（1行直すと以降が全部ついてくる）</p>' +
    '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">' +
    '<span>ステージ<br><select id="ke-shift-stage"></select></span>' +
    '<span>基準の行<br><select id="ke-shift-row"></select></span>' +
    '<span>新しい開始時刻<br><input id="ke-shift-time" type="time"></span>' +
    '<button id="ke-shift-run" type="button">この行以降を連動してずらす</button>' +
    '</div>' +
    '<p id="ke-shift-msg" class="mini" style="margin:6px 0 0"></p>' +
    '</div>' +
    '<div style="border-top:1px solid var(--line,#ccc);margin-top:10px;padding-top:10px">' +
    '<p style="font-weight:700;margin:0 0 4px">部分け・会場／ステージ分割</p>' +
    '<p class="mini" style="margin:0 0 6px">1つの表にまとまっているタイムテーブルを、区切り行で自動で分けます。「第1部」「2部」のような部の見出し行、「〜ステージ」「物販」の見出し行、会場名だけの行（時刻なし）が区切りになります。区切り行は新しいブロックの名前・会場になり、行としては残りません。</p>' +
    '<p style="margin:8px 0 0"><button id="ke-tt-split-run" type="button">区切りで分割する</button></p>' +
    '<p id="ke-tt-split-msg" class="mini" style="margin:6px 0 0"></p>' +
    '</div>' +
    '<div style="border-top:1px solid var(--line,#ccc);margin-top:10px;padding-top:10px">' +
    '<p style="font-weight:700;margin:0 0 4px">テキストから取り込む</p>' +
    '<p class="mini" style="margin:0 0 6px">他のAIが画像を文字起こししたテキストや、SNSに書かれたタイムテーブルを貼り付けると、構造化した行に変換して候補として表示します。1行に「時刻 内容」、「# ステージ名」の行でステージ分け、「# 物販」の行で物販の時間割になります。「第1部」のような部の見出し行や、会場名だけの行でも自動で分かれます。〜表記は統一され、「開始時刻だけの行を補完する」にチェックがあるときは補完も変換時に行われます。候補は下書き扱いで、確認して「追加する」「置き換える」を押すまで、いまの表は上書きされません。</p>' +
    '<textarea id="ke-tt-import" rows="6" placeholder="18:00 開場\n18:20-18:40 てんぽぷりも (※並行特典会 18:45-19:45)\n18:40-19:00 COzMICぱれーど\n# 物販\n13:00-14:00 全組グッズ販売"></textarea>' +
    '<p style="margin:6px 0 0"><button id="ke-tt-import-run" type="button">変換して候補を表示</button> <button id="ke-tt-template-copy" type="button">他のAIへの指示文をコピー（タイムテーブル用）</button></p>' +
    '<p id="ke-tt-import-msg" class="mini" style="margin:6px 0 0"></p>' +
    '<div id="ke-tt-import-pending" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:8px 10px;margin-top:6px">' +
    '<p style="font-weight:700;margin:0">変換候補（下書き・まだ反映していません）</p>' +
    '<div id="ke-tt-import-list"></div>' +
    '<p style="margin:8px 0 0"><button id="ke-tt-import-append" type="button">追加する</button> <button id="ke-tt-import-replace" type="button">いまの表を置き換える</button> <button id="ke-tt-import-cancel" type="button">やめる</button></p>' +
    '</div>' +
    '</div>' +
    '<div style="border-top:1px solid var(--line,#ccc);margin-top:10px;padding-top:10px">' +
    '<p style="font-weight:700;margin:0 0 4px">タイムテーブルを貼り付けて変換</p>' +
    '<p class="mini" style="margin:0 0 6px">SNSの告知文やフライヤーの文字起こしなど、どんな表記のタイムテーブルでも、貼り付けると今の形式（時刻と内容の表）に変換します。全角コロン（13：00）・全角チルダ（～）・各種ダッシュ・開始時刻だけの行に対応し、「Aステージ」「【Bステージ】」「■メインステージ」「1部／2部」などの見出し行はステージ分けになります。「終演後物販」「終演後特典会」は通常の行として取り込み、括弧書き（並行物販など）はそのまま内容に残します。変換は必ずプレビューで確認してから適用します。勝手に書き換えて保存することはありません。</p>' +
    '<span>貼り付け先のステージ（見出しのないテキストの取り込み先）<br><select id="ke-paste-target"></select></span>' +
    '<textarea id="ke-tt-paste2" rows="6" placeholder="13：00～13：20 出演者A（並行物販A 12:40-13:40）\n13:25 出演者B\n終演後物販"></textarea>' +
    '<p style="margin:6px 0 0"><button id="ke-tt-paste-run" type="button">変換してプレビュー</button></p>' +
    '<p id="ke-tt-paste-msg" class="mini" style="margin:6px 0 0"></p>' +
    '<div id="ke-tt-paste-pending" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:8px 10px;margin-top:6px">' +
    '<p style="font-weight:700;margin:0">変換プレビュー（まだ反映していません）</p>' +
    '<div id="ke-tt-paste-list"></div>' +
    '<p style="margin:8px 0 0"><button id="ke-tt-paste-append" type="button">適用する（追加）</button> <button id="ke-tt-paste-replace" type="button">いまの表を置き換える</button> <button id="ke-tt-paste-cancel" type="button">やめる</button></p>' +
    '</div>' +
    '</div>' +
    '</div>' +
    sec('12 主催') +
    field('主催者名', '<input id="ke-organizer" type="text">') +
    field('主催 公式サイト', '<input id="ke-orgweb" type="url">') +
    field('主催 X', '<input id="ke-orgx" type="url">') +
    field('主催 Instagram', '<input id="ke-orgig" type="url">') +
    sec('13 説明文・備考') +
    field('説明文（補足）', '<textarea id="ke-desc"></textarea>' +
      '<p class="mini" style="margin:4px 0">Markdown・装飾ブロック（:::info／:::warn／:::details／:::cards）・表・定義リスト・バッジに加え、Wiki記法（== 見出し ==／[[artist:名前]]／{{撮影条件|...}}／{{出典|URL|表示名}}／[[Category:アイドル]]）が使えます。日時・会場・料金・出演者・主催者・リンク・タイムテーブルは専用項目が正なので、説明文へ再掲しないでください。見出しごとに空行を入れてください。</p>' +
      '<p style="margin:4px 0;display:flex;flex-wrap:wrap;gap:5px"><button id="ke-desc-tmpl" type="button">説明文テンプレートを入れる</button><button type="button" data-ke-desc-snip="bold">太字</button><button type="button" data-ke-desc-snip="mark">ハイライト</button><button type="button" data-ke-desc-snip="del">打消し</button><button type="button" data-ke-desc-snip="badge">バッジ</button><button type="button" data-ke-desc-snip="link">リンク</button><button type="button" data-ke-desc-snip="info">案内枠</button><button type="button" data-ke-desc-snip="warn">注意枠</button><button type="button" data-ke-desc-snip="details">折りたたみ</button><button type="button" data-ke-desc-snip="table">3列表</button><button type="button" data-ke-desc-snip="dl">定義リスト</button><button type="button" data-ke-desc-snip="cards">2列カード</button><button type="button" data-ke-desc-snip="fn">脚注</button></p>' +
      '<p style="margin:4px 0;display:flex;flex-wrap:wrap;gap:6px"><button id="ke-desc-wiki-section" type="button">Wiki節</button><button id="ke-desc-wiki-link" type="button">内部リンク</button><button id="ke-desc-wiki-template" type="button">テンプレート</button><button id="ke-desc-wiki-category" type="button">カテゴリ</button><button id="ke-desc-wiki-cite" type="button">出典</button><button id="ke-desc-wiki-unconfirmed" type="button">要再確認</button> <button id="ke-desc-preview-btn" type="button">プレビュー・検証</button></p>' +
      '<details style="margin:4px 0;font-size:12px;color:var(--muted,#666)"><summary style="cursor:pointer;font-weight:700">記法ミニ早見表を開く</summary><div style="padding:6px 8px;border:1px solid var(--line,#ddd);border-radius:8px;margin-top:4px;line-height:1.6">' +
      '<b>インライン</b>：**太字** ／ ==蛍光強調== ／ ~~打消し~~ ／ [!重要] [!OK:入場無料] [!案内:要予約] ／ [表示名](https://...) ／ [^1]<br>' +
      '<b>枠ブロック</b>：<code>:::info 見出し</code>〜<code>:::</code>（tip / warn / danger も可） ／ GitHub風 <code>&gt; [!WARNING]</code><br>' +
      '<b>折りたたみ・段組</b>：<code>:::details タイトル</code>〜<code>:::</code> ／ <code>:::cards</code>内で<code>---</code>区切り2列カード<br>' +
      '<b>構造化</b>：<code>| 列1 | 列2 |</code>（<code>:---:</code>中央・<code>---:</code>右寄せ） ／ <code>項目名</code>改行<code>: 説明</code>で定義リスト' +
      '</div></details>' +
      '<p id="ke-desc-wiki-msg" class="mini" style="margin:4px 0"></p>' +
      '<div id="ke-desc-preview" class="desc" style="display:none;border:1px solid var(--line,#ccc);border-radius:10px;padding:10px;margin-top:6px"></div>') +
    field('備考（注意事項）', '<textarea id="ke-notes" rows="3" placeholder="入場時の注意・再入場・ドリンク代以外の特記事項・荒天時対応など（詳細・LP・Wikiすべてに表示されます）"></textarea>' +
      '<p style="margin:4px 0;display:flex;flex-wrap:wrap;gap:5px"><button type="button" data-ke-notes-snip="list">箇条書き</button><button type="button" data-ke-notes-snip="warn">注意枠</button><button type="button" data-ke-notes-snip="badge">重要バッジ</button><button id="ke-notes-preview-btn" type="button">備考プレビュー</button></p>' +
      '<div id="ke-notes-preview" class="desc kg-ev-notes-box" style="display:none;margin-top:6px"></div>') +
    field('出典種別', '<select id="ke-source"><option value="primary">一次情報</option><option value="summary">まとめのみ</option><option value="unconfirmed">要確認</option></select>') +
    sec('13b 項目追加（メイン共通・LPカテゴリ別）') +
    '<p class="mini">メイン詳細に出る共通項目と、LPだけに出るカテゴリ別項目です。一次情報にあるものだけ入れてください（空欄可・推測で埋めない・完売等の販売状況は書かない）。お笑いはMC・公演形式・ネタ／コーナー、メジャー／ツアー／フェスは販売履歴・グッズ一覧・荒天時対応などがLP項目です。保存すると説明文の見出し行として既存の送信経路で送られ、メイン詳細とLP「カテゴリ別詳細」に表示されます。</p>' +
    KE_CAT_MAIN_FIELDS.map(function (lab, i) { return field(lab + '（メイン共通）', '<input id="ke-catmain-' + i + '" type="text">'); }).join('') +
    KE_CAT_LP_FIELDS.map(function (lab, i) { return field(lab + '（LP専用）', '<textarea id="ke-catlp-' + i + '" rows="2"></textarea>'); }).join('') +
    sec('14 関連イベント') +
    field('関連イベントをタイトルで探す', '<input id="ke-rel-q" type="text" placeholder="タイトルの一部を入力すると候補が出ます" autocomplete="off">') +
    '<div id="ke-rel-list"></div>' +
    '<div id="ke-rel-chips" style="margin-top:6px"></div>' +
    field('関連イベント（IDをカンマ区切り）', '<input id="ke-related" type="text" inputmode="numeric">') +
    '<div id="ke-carry" style="margin-top:12px"><span class="mini">「保存して続けて登録」のとき引き継ぐ項目：</span>' +
    '<label class="chk"><input id="ke-carry-date" type="checkbox" checked> 日付</label>' +
    '<label class="chk"><input id="ke-carry-venue" type="checkbox" checked> 会場・府県・エリア</label>' +
    '<label class="chk"><input id="ke-carry-cat" type="checkbox" checked> カテゴリ</label></div>' +
    '<div id="ke-next" style="border:1.5px solid var(--line,#bbb);border-radius:12px;padding:12px;margin-top:14px"><p style="font-weight:800;margin:0 0 6px">次回開催を簡易登録</p>' +
    '<p class="mini">次回分の日付だけ分かっている段階で、先に次回分の掲載を作って、このイベントと関連イベントに結びます。作った次回分には「詳細未発表」が付くので、出演者・時刻・料金が未定でも情報不備扱いになりません。時間・出演者・タイムテーブルは空で始まります。保存すると相手側にも相互に登録されます。</p>' +
    field('次回分のタイトル', '<input id="ke-next-title" type="text">') +
    '<div class="row2">' +
    field('次回分の開催日', '<input id="ke-next-date" type="date">') +
    field('終了日（任意）', '<input id="ke-next-dateend" type="date">') +
    '</div>' +
    field('次回分の会場（会場DBの正式キー。入力すると候補が出ます。ツアーの次の会場もここで指定できます）', '<span class="ke-venue-wrap"><input id="ke-next-venue" type="text" autocomplete="off"><span id="ke-next-venue-sug" class="ke-sug"></span></span>') +
    field('告知画像のURL（任意）', '<input id="ke-next-image" type="url" placeholder="https://">') +
    '<label class="chk"><input id="ke-next-inherit" type="checkbox"> 前回の情報を引き継ぐ（会場補足・追加会場・料金・リンク・撮影メモ・備考・無料／出演者なし）</label>' +
    '<p style="margin:10px 0 0"><button id="ke-next-create" type="button">次回開催を簡易登録する</button></p>' +
    '<p class="mini">府県・エリア・カテゴリ・主催者は引き継ぎの有無にかかわらず次回分へ入ります。使えるのは、修正でイベントを読み込んだときだけです（このイベント自体の変更は先に保存してください）。</p></div>' +
    '<div id="ke-confirm" style="display:none;border:1.5px solid var(--accent,#333);border-radius:12px;padding:12px;margin-top:12px"><p style="font-weight:800;margin:0 0 6px">保存の確認</p><div id="ke-confirm-body" style="font-size:13.5px;line-height:1.6"></div><p style="margin:10px 0 0"><button id="ke-confirm-send" type="button">この内容で保存する</button> <button id="ke-confirm-back" type="button">戻って直す</button></p></div>' +
    '<p id="kg-editor-status2" role="status" style="font-size:13px;margin:10px 0 0;line-height:1.5"></p>' +
    '<div class="kg-sendbar"><button id="ke-cancel" type="button">保存せずに戻る</button><button id="ke-draft-save" type="button">下書き保存</button><button id="ke-send-cont" type="button">保存して続けて登録</button><button id="ke-send" type="button">保存する</button></div>';
  document.body.appendChild(dlg);
  /* ---------- v164: カテゴリのチップ選択・節の折りたたみ・送信済み一覧 ---------- */
  var style3 = document.createElement('style');
  style3.textContent = '#kg-editor .ke-chips{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 4px}'
    + '#kg-editor .ke-chip{border:1px solid var(--line,#bbb);background:var(--surface,#fff);color:var(--ink,#222);border-radius:999px;padding:6px 12px;font-size:13.5px;min-height:36px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}'
    + '#kg-editor .ke-chip.on{background:var(--accent,#333);color:var(--accent-ink,#fff);border-color:var(--accent,#333)}'
    + '#kg-editor .ke-sec-body{display:none}'
    + '#kg-editor .ke-sec-body.open{display:block;background:var(--surface,#fff);border:1px solid var(--line,#ddd);border-radius:14px;padding:4px 14px 14px;margin-top:8px}'
    + '#kg-editor .ke-jumpbar{position:sticky;top:44px;z-index:4;background:var(--bg,#f6f6f4);padding:6px 0;border-bottom:1px solid var(--line,#ddd)}'
    + '#kg-editor .ke-jump-btns{display:flex;flex-wrap:nowrap;gap:4px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}'
    + '#kg-editor .ke-jump-btns::-webkit-scrollbar{display:none}'
    + '#kg-editor .ke-jump-btns button{flex:0 0 auto;border:1px solid #bbb;background:#fff;color:#222;border-radius:999px;padding:4px 10px;font-size:12px;min-height:30px;cursor:pointer}'
    + '#kg-editor .ke-jump-btns button.miss{border-color:#c26900;color:#c26900;font-weight:700}'
    + '#kg-editor .ke-jump-prog{font-size:12px;color:#666;margin-top:4px}'
    + '#kg-editor .ke-draftbar{border:1.5px solid #2b6cb0;border-radius:12px;padding:10px 12px;margin:8px 0 2px}'
    + '#kg-editor .ke-rel-chip{display:inline-flex;gap:4px;align-items:center;border:1px solid #bbb;border-radius:999px;padding:4px 6px 4px 10px;margin:2px 4px 2px 0;font-size:13px}'
    + '#kg-editor .ke-rel-chip button{border:0;background:transparent;font-size:14px;cursor:pointer;padding:2px 6px;min-height:24px}'
    + '#ke-img-preview figure .imgctl{display:flex;justify-content:center;gap:2px;margin-top:2px}'
    + '#ke-img-preview figure .imgctl button{border:1px solid #bbb;background:#fff;border-radius:6px;font-size:11px;padding:2px 5px;cursor:pointer;min-height:24px}';
  document.head.appendChild(style3);
  var style4 = document.createElement('style');
  style4.textContent = '#kg-editor .ke-jumpbar.static{position:static}'
    + '#kg-editor .ke-jumpbar.jhide{display:none}'
    + '#kg-editor .ke-jump-ctl{margin-top:4px;font-size:12.5px;color:var(--muted,#666)}'
    + '#kg-editor .ke-jump-ctl select{min-height:32px;font-size:13px}'
    + '@media (min-width:900px){#kg-editor{width:min(920px,94vw);margin-left:auto;margin-right:auto;border-left:1px solid var(--line,#ddd);border-right:1px solid var(--line,#ddd);box-shadow:0 0 44px rgba(0,0,0,.20)}#kg-editor>*{max-width:none}}';
  document.head.appendChild(style4);
  var style5 = document.createElement('style');
  style5.textContent = '@media (min-width:900px){'
    + '#kg-editor{width:min(1280px,98vw);padding:14px 22px calc(16px + env(safe-area-inset-bottom))}'
    + '#kg-editor input,#kg-editor select,#kg-editor textarea{font-size:14.5px}'
    + '#kg-editor h3{font-size:16.5px;margin-top:28px}'
    + '#kg-editor .ke-sec-body.open{display:grid;grid-template-columns:1fr 1fr;column-gap:22px;align-items:start;padding:6px 18px 16px}'
    + '#kg-editor .ke-sec-body.open>*{min-width:0}'
    + '#kg-editor .ke-sec-body.open>:has(.ke-chips),#kg-editor .ke-sec-body.open>:has(#ke-tt),#kg-editor .ke-sec-body.open>:has(#ke-img-preview),#kg-editor .ke-sec-body.open>:has(textarea),#kg-editor .ke-sec-body.open>:has(.ttrow),#kg-editor .ke-sec-body.open>.row2{grid-column:1/-1}'
    + '#kg-editor .kg-sendbar{justify-content:flex-end}'
    + '#kg-editor .kg-sendbar button{flex:0 0 auto;padding:6px 20px}'
    + '}';
  document.head.appendChild(style5);
  function escT(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var CATS28 = ['アイドル','メンズアイドル','メンズ地下アイドル','ユニドル','音楽','バンド','ガールズバンド','ダンス','ダンスボーカル','食フェス','バル','マルシェ','ハンドメイド','学祭','文化祭','お笑い','地域まつり','舞台・その他','スポーツ','イルミネーション','展示・展覧会','体験・ワークショップ','コスプレ','DJ','アニクラ','歌い手','踊り手','ファッションショー','撮影会'];
  var SUBMAP = {
    'スポーツ': ['サッカー','野球','プロレス','バスケットボール','バレーボール','格闘技','公営競技','その他スポーツ'],
    'ダンス': ['発表会','コンテスト・大会','公演'],
    '舞台・その他': ['演劇','ミュージカル','伝統芸能'],
    'お笑い': ['新喜劇','落語'],
    '地域まつり': ['花火大会','区民祭・市民祭']
  };
  function chipBtn(label, on, cb) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ke-chip' + (on ? ' on' : ''); b.textContent = label;
    b.addEventListener('click', cb);
    return b;
  }
  /* パリティ第4弾: スペース版と同じ単一チップ群（選択順＝主→追加） */
  var selCats = [];
  /* アイドルとメンズアイドルは完全に分離（Kota常時指示）。
     どちらかを選んだら反対側は外す。既存データの読み込みでは
     勝手に変えない（選択操作と貼り付け採用のときだけ効かせる） */
  var KE_MENS_CATS = ['メンズアイドル', 'メンズ地下アイドル'];
  function keSeparateIdolCats(list, winner) {
    var hasIdol = list.indexOf('アイドル') >= 0;
    var hasMens = KE_MENS_CATS.some(function (c) { return list.indexOf(c) >= 0; });
    if (!hasIdol || !hasMens) return list.slice();
    var keepMens = winner ? KE_MENS_CATS.indexOf(winner) >= 0
      : list.indexOf('アイドル') > Math.min.apply(null, KE_MENS_CATS.map(function (c) { var i = list.indexOf(c); return i < 0 ? 999 : i; }));
    return list.filter(function (c) { return keepMens ? c !== 'アイドル' : KE_MENS_CATS.indexOf(c) < 0; });
  }
  function syncCatFieldsFromSel() {
    $('ke-category').value = selCats[0] || '';
    setLines('ke-categories', selCats.slice(1));
  }
  var catChipBtns = {};
  function renderCatChips() {
    var box = $('ke-cat-chips'); if (!box) return;
    /* タップのたびに全ボタンを作り直すと、実機では再描画のずれで
       別のチップにタップが流れることがあるため、ボタンは作り直さず
       同じボタンの見た目だけを更新する（2026-12-09 カテゴリ選択バグ対策） */
    CATS28.forEach(function (c) {
      var b = catChipBtns[c];
      if (!b) {
        b = chipBtn(c, false, function () {
          var i = selCats.indexOf(c);
          if (i >= 0) selCats.splice(i, 1); else { selCats.push(c); selCats = keSeparateIdolCats(selCats, c); }
          syncCatFieldsFromSel(); renderCatChips(); renderSubChips();
        });
        /* 選択を変えずに主だけを入れ替えるための「主へ」を内蔵する
           （2026-12-09 Kota指摘: 主を変えるのに選び直しが必要だった）。
           ラベル・主印・「主へ」は常に同じ幅で置き、表示/非表示は
           visibility で切り替える。選択状態でチップの幅が変わると
           並びが組み替わり、連続タップが別のチップに流れて誤選択に
           なる（アイドルが勝手に選ばれる不具合の主因）ため、幅を
           状態で変えないことが対策になる */
        b.textContent = '';
        var lab = document.createElement('span'); lab.textContent = c;
        var mark = document.createElement('span');
        mark.textContent = '主';
        mark.style.cssText = 'display:inline-block;min-width:20px;text-align:center;font-size:11px;margin-left:6px;padding:1px 0;border:1px solid currentColor;border-radius:999px;visibility:hidden';
        var prom = document.createElement('span');
        prom.textContent = '主へ';
        prom.title = '主カテゴリにする';
        prom.style.cssText = 'font-size:11px;margin-left:6px;padding:1px 7px;border:1px solid currentColor;border-radius:999px;opacity:.85;visibility:hidden';
        prom.addEventListener('click', function (e) {
          e.stopPropagation();
          var i = selCats.indexOf(c);
          if (i > 0) { selCats.splice(i, 1); selCats.unshift(c); syncCatFieldsFromSel(); renderCatChips(); renderSubChips(); }
        });
        b.appendChild(lab); b.appendChild(mark); b.appendChild(prom);
        b._catLab = lab; b._catMark = mark; b._catProm = prom;
        catChipBtns[c] = b; box.appendChild(b);
      }
      var idx = selCats.indexOf(c);
      b.className = 'ke-chip' + (idx >= 0 ? ' on' : '');
      if (b._catMark) b._catMark.style.visibility = idx === 0 ? 'visible' : 'hidden';
      if (b._catProm) b._catProm.style.visibility = idx > 0 ? 'visible' : 'hidden';
    });
    /* 自己点検（対策）: フィールドと選択状態がずれていたら、
       選択状態（selCats）を正としてフィールドを書き直す */
    if ($('ke-category') && ($('ke-category').value !== (selCats[0] || '') || lines('ke-categories').join('\n') !== selCats.slice(1).join('\n'))) syncCatFieldsFromSel();
  }
  function renderCatsChips() { /* 単一チップ群へ統合済み（renderCatChips が両方を描く） */ }
  function renderSubChips() {
    var box = $('ke-subs-chips'); if (!box) return;
    var parents = [$('ke-category').value.trim()].concat(lines('ke-categories')).filter(function (p) { return !!SUBMAP[p]; });
    var sel = lines('ke-subcategories');
    box.innerHTML = '';
    if (!parents.length) { box.innerHTML = '<span class="mini">（対象のカテゴリが選ばれていません）</span>'; return; }
    parents.forEach(function (p) {
      var lab = document.createElement('div');
      lab.className = 'mini'; lab.style.margin = '6px 0 2px'; lab.textContent = p;
      box.appendChild(lab);
      var row = document.createElement('div'); row.className = 'ke-chips';
      SUBMAP[p].forEach(function (sub) {
        var full = p + '/' + sub;
        var on = sel.indexOf(full) >= 0;
        row.appendChild(chipBtn(sub, on, function () {
          var s = lines('ke-subcategories').filter(function (x) { return x.indexOf(p + '/') !== 0; });
          if (!on) s.push(full);
          setLines('ke-subcategories', s);
          renderSubChips();
        }));
      });
      box.appendChild(row);
    });
  }
  function syncChipsFromFields() {
    selCats = [$('ke-category').value.trim()].concat(lines('ke-categories')).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    renderCatChips(); renderSubChips();
  }
  /* 節の折りたたみ: h3 を見出しボタン化し、後続の要素を本体 div へ移す */
  var secHeads = [];
  (function buildSections() {
    var kids = Array.prototype.slice.call(dlg.childNodes);
    var curBody = null;
    kids.forEach(function (node) {
      if (node.nodeType === 1 && node.tagName === 'H3') {
        curBody = document.createElement('div');
        curBody.className = 'ke-sec-body';
        dlg.insertBefore(curBody, node.nextSibling);
        node.classList.add('ke-sec-head');
        var rec = { head: node, body: curBody, name: node.textContent };
        secHeads.push(rec);
        /* パリティ第4弾: スペース版と同じく節は折りたたまない（ジャンプバーで移動） */
      } else if (curBody && !(node.nodeType === 1 && node.classList && node.classList.contains('kg-sendbar'))) {
        curBody.appendChild(node);
      }
    });
    secHeads.forEach(function (s) {
      s.body.classList.add('open'); s.head.classList.add('open');
    });
  })();
  /* 項目追加の専用欄と説明文見出し行の同期。説明文が正本のままなので、
     下書き・Wikiソース・ファイル読み込み・かんたん更新の既存経路を壊さない。
     接頭辞なしのカテゴリ別見出し（MC：等）は専用欄へ読み取り、保存時に
     LP接頭辞へ直す（既存お笑いMCの混入を手動保存で解消できる） */
  var keCatDescSnapshot = null;
  function keCatParseNote(note) {
    var main = KE_CAT_MAIN_FIELDS.map(function () { return ''; });
    var lp = KE_CAT_LP_FIELDS.map(function () { return ''; });
    String(note || '').split(/\n+/).forEach(function (line) {
      var m = line.trim().match(/^([^：:]{2,24})[：:]\s*(.+)$/); if (!m) return;
      var label = m[1].trim(), val = m[2].trim(); if (!val) return;
      var mi = KE_CAT_MAIN_FIELDS.indexOf(label);
      if (mi >= 0) { main[mi] = main[mi] ? main[mi] + '／' + val : val; return; }
      var li = label.indexOf('LP') === 0 ? KE_CAT_LP_FIELDS.indexOf(label.slice(2)) : KE_CAT_LP_FIELDS.indexOf(label);
      if (li >= 0) lp[li] = lp[li] ? lp[li] + '／' + val : val;
    });
    return { main: main, lp: lp };
  }
  function keCatMergeNote(note, main, lp) {
    var labels = {};
    KE_CAT_MAIN_FIELDS.forEach(function (lab) { labels[lab] = 1; });
    KE_CAT_LP_FIELDS.forEach(function (lab) { labels['LP' + lab] = 1; labels[lab] = 1; });
    var rest = String(note || '').split(/\n/).filter(function (line) {
      var m = line.trim().match(/^([^：:]{2,24})[：:]/);
      return !(m && labels[m[1].trim()]);
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    var rows = [];
    KE_CAT_MAIN_FIELDS.forEach(function (lab, i) { var v = String((main || [])[i] || '').trim(); if (v) rows.push(lab + '：' + v.replace(/\s*\n\s*/g, '／')); });
    KE_CAT_LP_FIELDS.forEach(function (lab, i) { var v = String((lp || [])[i] || '').trim(); if (v) rows.push('LP' + lab + '：' + v.replace(/\s*\n\s*/g, '／')); });
    return rows.concat(rest ? [rest] : []).join('\n');
  }
  function keCatSyncFromDesc() {
    var descEl = $('ke-desc'); if (!descEl) return;
    var parsed = keCatParseNote(descEl.value);
    KE_CAT_MAIN_FIELDS.forEach(function (lab, i) { var el = $('ke-catmain-' + i); if (el) el.value = parsed.main[i]; });
    KE_CAT_LP_FIELDS.forEach(function (lab, i) { var el = $('ke-catlp-' + i); if (el) el.value = parsed.lp[i]; });
    keCatDescSnapshot = descEl.value;
  }
  function keCatSyncToDesc() {
    var descEl = $('ke-desc'); if (!descEl) return;
    var main = KE_CAT_MAIN_FIELDS.map(function (lab, i) { var el = $('ke-catmain-' + i); return el ? el.value : ''; });
    var lp = KE_CAT_LP_FIELDS.map(function (lab, i) { var el = $('ke-catlp-' + i); return el ? el.value : ''; });
    var merged = keCatMergeNote(descEl.value, main, lp);
    if (merged !== descEl.value.trim()) { descEl.value = merged; noteTouched = true; }
    keCatDescSnapshot = descEl.value;
  }
  KE_CAT_MAIN_FIELDS.forEach(function (lab, i) { var el = $('ke-catmain-' + i); if (el) el.addEventListener('input', keCatSyncToDesc); });
  KE_CAT_LP_FIELDS.forEach(function (lab, i) { var el = $('ke-catlp-' + i); if (el) el.addEventListener('input', keCatSyncToDesc); });
  $('ke-desc').addEventListener('change', keCatSyncFromDesc);
  function openFilledSections() {
    keCatSyncFromDesc();
    secHeads.forEach(function (s) {
      var filled = false;
      s.body.querySelectorAll('input,textarea,select').forEach(function (el) {
        if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) filled = true; }
        else if (el.value && String(el.value).trim()) filled = true;
      });
      if (filled) { s.body.classList.add('open'); s.head.classList.add('open'); }
    });
  }
  function resetSections() {
    secHeads.forEach(function (s) {
      s.body.classList.add('open'); s.head.classList.add('open');
    });
  }
  var allOpen = false;
  $('ke-toggle-all').addEventListener('click', function () {
    allOpen = !allOpen;
    secHeads.forEach(function (s) { s.body.classList.toggle('open', allOpen); s.head.classList.toggle('open', allOpen); });
    $('ke-toggle-all').textContent = allOpen ? '全ての節を閉じる' : '全ての節を開く';
  });
  /* 送信済み一覧 */
  function fmtTs(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function renderSubs() {
    var box = $('ke-subs'); if (!box) return;
    var pend = [];
    try { pend = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]'); if (!Array.isArray(pend)) pend = []; } catch (_) { pend = []; }
    var logs = [];
    try { logs = JSON.parse(localStorage.getItem('kg_trial_submissions_v1') || '[]'); if (!Array.isArray(logs)) logs = []; } catch (_) { logs = []; }
    var h = '<div style="border:1px solid #ccc;border-radius:10px;padding:10px 12px;margin:8px 0">';
    h += '<p style="font-weight:700;margin:0 0 6px">あなたの送信</p>';
    if (!pend.length && !logs.length) h += '<p class="mini" style="margin:0">この端末からの送信はまだありません。</p>';
    /* 反映済みは一覧に残さない（表示も保存も消す） */
    if (window.KGPendingReflected) {
      var remain = pend.filter(function (p) { return !window.KGPendingReflected(p); });
      if (remain.length !== pend.length) {
        pend = remain;
        try { if (window.kgSavePendings) window.kgSavePendings(pend); else localStorage.setItem('kg_trial_pending_events_v1', JSON.stringify(pend)); } catch (_) {}
        window.dispatchEvent(new CustomEvent('kg:pending-change'));
      }
    }
    pend.map(function (p, idx) { return { p: p, idx: idx }; }).filter(function (x) { return !(x.p && x.p.listHidden); }).reverse().forEach(function (x) {
      var p = x.p;
      var idx = x.idx;
      var done = window.KGPendingReflected ? window.KGPendingReflected(p) : false;
      h += '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #eee">'
        + '<span style="flex:1;font-size:13.5px">' + escT((p.kind === 'edit' ? '修正：' : p.kind === 'delete' ? '削除：' : p.kind === 'nextEvent' ? '次回登録：' : p.kind === 'duplicateDates' ? '日程複製：' : p.kind === 'splitDays' ? '日別分割：' : '新規：') + (p.ev && p.ev.title || '')) + '<br><span class="mini">' + escT(p.ev && p.ev.date || '') + ' 送信 ' + fmtTs(p.ts) + (p.sendState === 'failed' ? '／未達・自動再送対象' + (p.sendError ? '（' + escT(p.sendError) + '）' : '') : p.sendState === 'sending' ? '／送信中' : '') + '</span></span>'
        + '<span style="font-size:12.5px;font-weight:700;color:' + (done ? '#1a7f37' : '#b26a00') + '">' + (done ? '反映済み' : '反映待ち') + '</span>'
        + (done ? '' : '<button type="button" data-subhide="' + idx + '" style="min-height:36px">一覧から隠す</button><button type="button" data-subcancel="' + idx + '" style="min-height:36px">仮表示も取り消す</button>')
        + '</div>';
    });
    var hiddenN = pend.filter(function (p) { return p && p.listHidden; }).length;
    if (hiddenN) h += '<p class="mini" style="margin:6px 0 0">一覧から隠した反映待ち ' + hiddenN + '件は、画像・タイムテーブルなどの仮表示を保ったまま正式反映を待っています。</p>';
    logs.slice().reverse().forEach(function (l) {
      h += '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #eee">'
        + '<span style="flex:1;font-size:13.5px">' + escT('プロフィール：' + (l.name || '')) + '<br><span class="mini">送信 ' + fmtTs(l.ts) + '</span></span>'
        + '<span style="font-size:12.5px;font-weight:700;color:#b26a00">受付済み</span></div>';
    });
    h += '<p class="mini" style="margin:6px 0 0">「一覧から隠す」は一覧から外すだけで、画像・タイムテーブルなどの更新は仮表示のまま残ります。「仮表示も取り消す」と正式反映前の更新は見えなくなり、シート側の現在の内容に戻ります。どちらも受付へ送った内容そのものは取り消せません。</p></div>';
    box.innerHTML = h;
    box.querySelectorAll('[data-subhide]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-subhide'), 10);
        var list2 = [];
        try { list2 = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]'); if (!Array.isArray(list2)) list2 = []; } catch (_) { list2 = []; }
        if (list2[i]) { list2[i].listHidden = true; list2[i].listHiddenAt = Date.now(); }
        try { if (window.kgSavePendings) window.kgSavePendings(list2); else localStorage.setItem('kg_trial_pending_events_v1', JSON.stringify(list2)); } catch (_) {}
        window.dispatchEvent(new CustomEvent('kg:pending-change'));
        renderSubs();
      });
    });
    box.querySelectorAll('[data-subcancel]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!window.confirm('仮表示も取り消すと、正式反映前の画像・タイムテーブルなどの更新は見えなくなり、シート側の現在の内容に戻ります。取り消しますか？')) return;
        var i = parseInt(b.getAttribute('data-subcancel'), 10);
        var list2 = [];
        try { list2 = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]'); if (!Array.isArray(list2)) list2 = []; } catch (_) { list2 = []; }
        list2.splice(i, 1);
        try { if (window.kgSavePendings) window.kgSavePendings(list2); else localStorage.setItem('kg_trial_pending_events_v1', JSON.stringify(list2)); } catch (_) {}
        window.dispatchEvent(new CustomEvent('kg:pending-change'));
        renderSubs();
      });
    });
  }
  $('ke-subs-open').addEventListener('click', function () {
    var box = $('ke-subs');
    var show = box.style.display === 'none';
    box.style.display = show ? '' : 'none';
    if (show) renderSubs();
  });
  syncChipsFromFields();
  function status(t) { var s1 = $('kg-editor-status'); if (s1) s1.textContent = t; var s2 = $('kg-editor-status2'); if (s2) s2.textContent = t; }
  function lines(id) { return $(id).value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); }
  function setLines(id, arr) { $(id).value = (arr || []).join('\n'); }
  /* ---------- タイムテーブル構造化編集 ---------- */
  var ttBox = $('ke-tt');
  function ttStageBlock(stage) {
    stage = stage || {};
    var block = document.createElement('div');
    block.className = 'ttstage';
    block.innerHTML = '<div class="ttstage-head">'
      + '<input class="ts-name" type="text" placeholder="ステージ名（例: 前半／Aステージ）" value="">'
      + '<input class="ts-venue" type="text" placeholder="会場（別会場のとき）" value="">'
      + '<select class="ts-kind"><option value="stage">ステージ</option><option value="merch">物販</option></select>'
      + '<button type="button" class="ts-del">このステージを削除</button></div>'
      + '<div class="ttrows"></div>'
      + '<p style="margin:6px 0 0"><button type="button" class="ts-addrow">＋ 行を追加</button></p>';
    block.querySelector('.ts-name').value = stage.name || '';
    block.querySelector('.ts-venue').value = stage.venue || '';
    block.querySelector('.ts-kind').value = stage.kind === 'merch' ? 'merch' : 'stage';
    block.querySelector('.ts-del').onclick = function () { block.remove(); if (!ttBox.querySelector('.ttstage')) ttStageBlock({}); if (typeof refreshTtStageSelects === 'function') refreshTtStageSelects(); ttAutoFillTimes(); };
    block.querySelector('.ts-addrow').onclick = function () { ttRow(null, block); };
    ttBox.appendChild(block);
    return block;
  }
  function ttBlockKey(block) {
    var name = block.querySelector('.ts-name').value.trim();
    var kind = block.querySelector('.ts-kind').value;
    return kind === 'merch' ? (name ? '物販：' + name : '物販') : name;
  }
  function ttLastBlock() {
    var blocks = ttBox.querySelectorAll('.ttstage');
    return blocks.length ? blocks[blocks.length - 1] : ttStageBlock({});
  }
  function ttRow(data, block) {
    data = data || {};
    block = block || ttLastBlock();
    var row = document.createElement('div');
    row.className = 'ttrow';
    row.innerHTML = '<input class="tt-time" type="text" placeholder="時刻 12:30" value="">'
      + '<select class="tt-label"><option value="">区分なし</option><option>開場</option><option>開演</option><option>終演</option><option>物販</option><option>特典会</option><option>その他</option></select>'
      + '<input class="tt-text" type="text" placeholder="内容・出演者" value="">'
      + '<button type="button" class="tt-paren" title="括弧内の物販・特典会を、物販の時間割へ分ける">括弧→物販</button>'
      + '<button type="button" class="tt-up" title="この行を上へ並び替え">↑</button>'
      + '<button type="button" class="tt-down" title="この行を下へ並び替え">↓</button>'
      + '<button type="button" class="tt-ins" title="この行の下に1行挿入">＋</button>'
      + '<button type="button" class="tt-del" aria-label="行を削除">×</button>';
    row.querySelector('.tt-time').value = data.time || '';
    if (data.label) row.querySelector('.tt-label').value = data.label;
    row.querySelector('.tt-text').value = data.text || data.performer || '';
    row.querySelector('.tt-del').onclick = function () { row.remove(); ttAutoFillTimes(); };
    row.querySelector('.tt-up').onclick = function () {
      var p = row.parentNode; if (!p || !row.previousElementSibling) return;
      p.insertBefore(row, row.previousElementSibling);
      ttTouched = true; if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    };
    row.querySelector('.tt-down').onclick = function () {
      var p = row.parentNode; if (!p || !row.nextElementSibling) return;
      p.insertBefore(row.nextElementSibling, row);
      ttTouched = true; if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    };
    row.querySelector('.tt-ins').onclick = function () {
      var nr = ttRow(null, block);
      if (row.nextSibling) row.parentNode.insertBefore(nr, row.nextSibling);
      var ti2 = nr.querySelector('.tt-time'); if (ti2) ti2.focus();
      ttTouched = true; if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    };
    row.querySelector('.tt-paren').onclick = function () { ttParenToMerch(row); };
    block.querySelector('.ttrows').appendChild(row);
    return row;
  }
  /* 行の括弧書き（並行物販・特典会）を物販ステージの行へ分ける（スペース版の行操作の移植） */
  function ttParenToMerch(row) {
    var textEl = row.querySelector('.tt-text');
    var text = textEl.value;
    var m = text.match(/[(（]([^()（）]*?(?:物販|特典会)[^()（）]*?)[)）]/);
    if (!m) { if (typeof status === 'function') status('括弧内の物販・特典会が見つかりませんでした'); return; }
    var content = m[1].trim();
    textEl.value = (text.slice(0, m.index) + text.slice(m.index + m[0].length)).replace(/\s{2,}/g, ' ').trim();
    var target = null;
    ttBox.querySelectorAll('.ttstage').forEach(function (b) { if (!target && b.querySelector('.ts-kind').value === 'merch' && !b.querySelector('.ts-name').value.trim()) target = b; });
    if (!target) target = ttStageBlock({ kind: 'merch' });
    ttRow({ time: row.querySelector('.tt-time').value, text: content }, target);
    ttTouched = true;
    if (typeof refreshTtStageSelects === 'function') refreshTtStageSelects();
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
  }
  function ttRows() {
    var out = [];
    if (typeof ttStageVenues === 'object' && ttStageVenues) ttStageVenues = {};
    ttBox.querySelectorAll('.ttstage').forEach(function (block) {
      var key = ttBlockKey(block);
      var venue = block.querySelector('.ts-venue').value.trim();
      if (venue && typeof ttStageVenues === 'object' && ttStageVenues) ttStageVenues[key] = venue;
      block.querySelectorAll('.ttrow').forEach(function (row) {
        var r = {
          time: row.querySelector('.tt-time').value.trim(),
          stage: key,
          label: row.querySelector('.tt-label').value,
          text: row.querySelector('.tt-text').value.trim()
        };
        if (r.time || r.label || r.text) out.push(r);
      });
    });
    return out;
  }
  $('ke-tt-add').onclick = function () { ttRow(); };
  $('ke-tt-stage-add').onclick = function () { var b = ttStageBlock({}); ttRow(null, b); if (typeof refreshTtStageSelects === 'function') refreshTtStageSelects(); };
  ttStageBlock({});
  ttRow();
  /* ---------- 出演者の一括分割（スペース版 performerSplit と同一仕様） ----------
     NFKC正規化のうえ、区切りは 改行・、,，;；・/／|｜• のみ。空白と✕/×では割らない。
     例外4件と登録辞書名は「トークン全体として立つ場合」だけ保護する。
     完全一致の重複は先勝ち1件、末尾コロンのラベル断片は捨てる。 */
  var NEVER_SPLIT = ['ジョニー・デッパ', 'と、いうわけで', '君に、胸キュン。', 'mofu/mofu'];
  var SEP_RE = /[\n\r、,，;；・\/／|｜•]/;
  var dictNames = [];
  var venueKeys = [];
  var venueProfByKey = {};
  function sortDictNames() {
    var seen = {}, out = [];
    dictNames.forEach(function (n) { if (n && n.length >= 2 && !seen[n]) { seen[n] = 1; out.push(n); } });
    dictNames = out.sort(function (a, b) { return b.length - a.length; });
  }
  var venuesLoading = false;
  var venueSource = '';
  function setVenueData(j, source) {
    venueKeys = Object.keys(j || {});
    venueProfByKey = j || {};
    venueSource = source || '';
    muniPrefMap = null;
    buildVenueCanon();
    var vi = $('ke-venue');
    if (vi && vi.value.trim()) brushVenueInput();
    var nvi = $('ke-next-venue');
    if (nvi && nvi.value.trim()) nvi.dispatchEvent(new Event('input'));
  }
  function bridgeVenueData() {
    try {
      var snap = window.KGEditorBridge && window.KGEditorBridge.venueSnapshot ? window.KGEditorBridge.venueSnapshot() : null;
      return snap && Object.keys(snap).length ? snap : null;
    } catch (e) { return null; }
  }
  function loadVenues() {
    /* 会場DBはシート側が正本（v782）: 本体が読み込んだ最新プロフィールを先に使い、
       まだ無ければ静的スナップショットで代用し、後から最新へ差し替える */
    var snap = bridgeVenueData();
    if (snap && (venueSource !== 'bridge' || Object.keys(snap).length !== venueKeys.length)) { setVenueData(snap, 'bridge'); return; }
    if (venuesLoading || venueKeys.length) return;
    venuesLoading = true;
    fetch('assets/venues.json').then(function (r) { return r.json(); }).then(function (j) {
      venuesLoading = false;
      if (venueSource !== 'bridge') setVenueData(j, 'static');
    }).catch(function () { venuesLoading = false; });
  }
  /* 会場名→会場DB正式キーの解決（表記ゆれの自動修正つき）。
     完全一致→名称部の一致→空白・大小を無視した一致→検索辞書の別名→
     前方一致→末尾一致→英数字の骨格の末尾一致→編集距離1の順で当たり、
     候補が複数あるときは「名称（自治体）」の素直な形を優先する */
  var venueAlias = {};
  function venueNamePart(k) { var m = /^(.*)（[^（）]+）$/.exec(String(k || '')); return m ? m[1] : String(k || ''); }
  function normVenueName(x) { return String(x || '').replace(/[\s　]/g, '').toLowerCase(); }
  function prefPickVenue(list) {
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    /* 会場キー名前だけ移行（v791）: 裸キー（名前だけ）があればそちらを正とする。
       移行前後どちらでも、市町村つき旧キーは別名として解決される */
    var bare = list.filter(function (k) { return !/（[^（）]+）$/.test(k); });
    if (bare.length === 1) return bare[0];
    var clean = list.filter(function (k) { var m = /（([^（）]+)）$/.exec(k); return m && !/[・／]/.test(m[1]) && k.indexOf('要確認') < 0; });
    var pool = bare.length ? bare : (clean.length ? clean : list);
    if (pool.length === 1) return pool[0];
    pool = pool.slice().sort(function (a, b) { return a.length - b.length; });
    return pool[0].length === pool[1].length && pool[0] !== pool[1] ? '' : pool[0];
  }
  function venueSkel(x) { return normVenueName(x).replace(/[^a-z0-9]/g, ''); }
  function venueLev(a, b) {
    var m = a.length, n = b.length; if (Math.abs(m - n) > 1) return 99;
    var dp = []; for (var i = 0; i <= m; i++) dp.push([i]);
    for (var j = 1; j <= n; j++) dp[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[m][n];
  }
  /* 会場サジェスト用の正規化: 同じ実在会場の別表記キー（他プロフィールの別名に
     載っているキー、同じ自治体で名称骨格が短い正式名の末尾に一致するキー）は
     正のキーに寄せ、候補には正の会場名だけを出す。データ自体は変えない */
  var venueCanon = {};
  function canonVenueKey(k) { var seen = {}; while (venueCanon[k] && !seen[k]) { seen[k] = 1; k = venueCanon[k]; } return k; }
  function buildVenueCanon() {
    venueCanon = {};
    var aliasOwner = {};
    venueKeys.forEach(function (k) { var al = (venueProfByKey[k] && venueProfByKey[k].al) || []; al.forEach(function (a) { if (!(a in aliasOwner)) aliasOwner[a] = k; }); });
    /* 別名が別キーの正式名そのものなら、正式名のキーを正とする。
       例: 御堂筋・なんば広場の別名「なんば広場」で正式キー
       「なんば広場（大阪市中央区）」が寄せられ自動変換されていた */
    venueKeys.forEach(function (k) { var np = venueNamePart(k); if (aliasOwner[np] && aliasOwner[np] !== k) aliasOwner[np] = k; });
    venueKeys.forEach(function (k) { var o = aliasOwner[venueNamePart(k)]; if (o && o !== k) venueCanon[k] = o; });
    venueKeys.forEach(function (k) {
      if (venueCanon[k] || !/（[^（）]+）$/.test(k)) return;
      var bareName = venueNamePart(k);
      if (venueKeys.indexOf(bareName) >= 0) venueCanon[k] = bareName;
    });
    var byMuni = {};
    venueKeys.forEach(function (k) { var m = /（([^（）]+)）$/.exec(k); if (m) (byMuni[m[1]] = byMuni[m[1]] || []).push(k); });
    Object.keys(byMuni).forEach(function (m) {
      var ks = byMuni[m].slice().sort(function (a, b) { return venueSkel(venueNamePart(a)).length - venueSkel(venueNamePart(b)).length; });
      ks.forEach(function (k) {
        if (venueCanon[k]) return;
        var sk = venueSkel(venueNamePart(k)); if (!sk) return;
        for (var i = 0; i < ks.length; i++) {
          var c = ks[i]; if (c === k) continue;
          var cs = venueSkel(venueNamePart(c));
          if (cs && cs.length < sk.length && sk.slice(sk.length - cs.length) === cs) { venueCanon[k] = c; break; }
        }
      });
    });
  }
  function venueSugHits(q) {
    var hits = [], seen = {};
    var nq = normVenueName(q);
    for (var vi = 0; vi < venueKeys.length && hits.length < 8; vi++) {
      var k = venueKeys[vi];
      var prof = venueProfByKey[k] || {};
      var hit = k.indexOf(q) >= 0 || (nq && normVenueName(k).indexOf(nq) >= 0) ||
        (prof.al || []).some(function (a) { return String(a).indexOf(q) >= 0 || (nq && normVenueName(a).indexOf(nq) >= 0); });
      if (!hit) continue;
      var ck = canonVenueKey(k);
      if (!seen[ck]) { seen[ck] = 1; hits.push(ck); }
    }
    return hits;
  }
  function resolveVenueKey(name) { var r0 = resolveVenueKeyRaw(name); return r0 ? canonVenueKey(r0) : ''; }
  function resolveVenueKeyRaw(name) {
    var q = String(name || '').trim(); if (!q || !venueKeys.length) return '';
    if (venueKeys.indexOf(q) >= 0) return q;
    /* 会場キー名前だけ移行（2026-12-10）: 二段改名（名前（修飾）（市町村）→
       名前（修飾）→名前）の旧文字列も、サフィックスを繰り返し外して解決する */
    var stripped = q;
    for (var si = 0; si < 3; si++) {
      var next = stripped.replace(/（[^（）]+）\s*$/, '').trim();
      if (!next || next === stripped) break;
      stripped = next;
      if (venueKeys.indexOf(stripped) >= 0) return stripped;
    }
    var np = venueNamePart(q), nq = normVenueName(np);
    var r = prefPickVenue(venueKeys.filter(function (k) { return venueNamePart(k) === np; })); if (r) return r;
    r = prefPickVenue(venueKeys.filter(function (k) { return normVenueName(venueNamePart(k)) === nq; })); if (r) return r;
    var fs2 = venueAlias[nq] || [];
    for (var fi = 0; fi < fs2.length; fi++) { r = prefPickVenue(venueKeys.filter(function (k) { return venueNamePart(k) === fs2[fi] || k === fs2[fi]; })); if (r) return r; }
    r = prefPickVenue(venueKeys.filter(function (k) { return normVenueName(venueNamePart(k)).indexOf(nq) === 0; })); if (r) return r;
    r = prefPickVenue(venueKeys.filter(function (k) { var p2 = normVenueName(venueNamePart(k)); return p2 && nq.length > p2.length && nq.slice(nq.length - p2.length) === p2; })); if (r) return r;
    var sq = venueSkel(np);
    if (sq.length >= 3) { r = prefPickVenue(venueKeys.filter(function (k) { var sk = venueSkel(venueNamePart(k)); return sk && sk.slice(sk.length - sq.length) === sq; })); if (r) return r; }
    r = prefPickVenue(venueKeys.filter(function (k) { return normVenueName(venueNamePart(k)).indexOf(nq) >= 0; })); if (r) return r;
    if (nq.length >= 4) {
      var best = 99, bestKs = [];
      venueKeys.forEach(function (k) { var d = venueLev(nq, normVenueName(venueNamePart(k))); if (d < best) { best = d; bestKs = [k]; } else if (d === best) { bestKs.push(k); } });
      if (best <= 1 && bestKs.length) { r = prefPickVenue(bestKs); if (r) return r; }
    }
    return '';
  }
  function splitVenueText(t) { return String(t || '').split(/[\/／、\n]+/).map(function (x) { return x.trim(); }).filter(function (x) { return !!x; }); }
  /* 出演者の正しい表記（v788・Kota指示）: アーティストDB（本体の最新プロフィール＋
     静的データ＋検索辞書）の正式名・別名・メンバー名から、入力表記を正式表記へ
     寄せる。別名・表記ゆれの完全一致は自動で正式表記に直し、近いだけのものは
     「もしかして」候補として出し、勝手には書き換えない */
  var perfCanon = {};      /* 正規化キー -> 正式名 */
  var perfCanonVia = {};   /* 正規化キー -> 経由した別名 */
  var perfCanonNames = []; /* 正式名一覧 */
  function normPerfName(x) {
    var t = String(x || '').normalize('NFKC').toLowerCase();
    t = t.replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
    t = t.replace(/[ぁぃぅぇぉっゃゅょゎ]/g, function (c) { return { 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お', 'っ': 'つ', 'ゃ': 'や', 'ゅ': 'ゆ', 'ょ': 'よ', 'ゎ': 'わ' }[c] || c; });
    t = t.replace(/ヂ/g, 'じ').replace(/ヅ/g, 'ず');
    return t.replace(/[\s　・･\-ー〜~～_\/／|｜:：;；,.。、'"“”‘’()（）\[\]【】!！?？♡♥☆★♪&＆+＋=＝<＜>＞]/g, '');
  }
  function perfLev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 99;
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }

  /* 出演役割と正式名の分離（Kota 2026-12-20、本体indexと同仕様）:
     編集欄の表示は「大黒摩季（ゲスト）」のままでよいが、保存する
     performers は正式名だけにし、役割は詳細の「出演役割：」行へ残す。
     所属・注記の括弧は役割と断定しない。 */
  var PERF_ROLE_WORDS = ['スペシャルゲスト','シークレットゲスト','ゲストボーカル','ゲストヴォーカル','ゲスト','MC','司会','進行','DJ','サポートメンバー','サポート','オープニングアクト','OA','指揮','ピアノ','ヴァイオリン','バイオリン','チェロ','フルート','クラリネット','サックス','トランペット','トロンボーン','ホルン','オルガン','パイプオルガン','エレクトーン','キーボード','ギター','ベース','ドラム','パーカッション','ボーカル','ヴォーカル','Vo.','Vo','歌','演出','講師','案内人','ナレーション','朗読','伴奏','編曲','作曲','振付','出演','特別出演','友情出演','賛助出演'];
  function perfRoleNorm(r) { return String(r || '').normalize('NFKC').replace(/\s+/g, '').replace(/[。．]$/, '').toLowerCase(); }
  function perfIsRole(r) { var n = perfRoleNorm(r); return !!n && PERF_ROLE_WORDS.some(function (w) { return perfRoleNorm(w) === n; }); }
  function perfParse(raw) {
    var display = String(raw || '').trim();
    if (!display) return { name: '', role: '', display: '' };
    var m = display.match(/^(.+?)[（(]([^（）()]{1,30})[）)]$/);
    if (m && (perfIsRole(m[2]) || /^[^:：]{1,12}[:：]/.test(m[2]))) {
      var embedded = String(m[2]).match(/^([^:：]{1,12})[:：]\s*(.+)$/);
      if (embedded && perfIsRole(embedded[1]) && embedded[2].trim())
        return { name: m[1].trim(), role: '', display: display, extra: { name: embedded[2].trim(), role: embedded[1].trim(), display: embedded[2].trim() + '（' + embedded[1].trim() + '）' } };
      if (!perfIsRole(m[2])) return { name: display, role: '', display: display };
      if (!kgPerfIsRole_(m[2])) return { name: display, role: '', display: display };
    return { name: m[1].trim(), role: m[2].trim(), display: display };
    }
    m = display.match(/^([^:：]{1,16})[:：]\s*(.+)$/);
    if (m && perfIsRole(m[1]) && m[2].trim()) {
      var rest = m[2].trim(), inner = perfParse(rest);
      return { name: inner.name || rest, role: m[1].trim() + (inner.role ? '・' + inner.role : ''), display: rest + '（' + m[1].trim() + '）' };
    }
    return { name: display, role: '', display: display };
  }
  function perfCanonical(raw) { return perfParse(raw).name; }
  function perfRoleLine(list) {
    var roles = (list || []).map(perfParse).filter(function (e) { return e.role; })
      .map(function (e) { return e.name + '（' + e.role + '）'; });
    return roles.length ? '出演役割：' + roles.join('、') : '';
  }
  function registerPerfCanon(canonical, aliases) {
    canonical = perfCanonical(canonical);
    if (!canonical) return;
    if (perfCanonNames.indexOf(canonical) < 0) perfCanonNames.push(canonical);
    [canonical].concat(aliases || []).forEach(function (a) {
      a = perfCanonical(a); if (!a) return;
      var nk = normPerfName(a);
      if (nk && !perfCanon[nk]) { perfCanon[nk] = canonical; if (a !== canonical) perfCanonVia[nk] = a; }
      if (dictNames.indexOf(a) < 0) dictNames.push(a);
    });
  }
  function perfCanonOf(name) {
    var q = perfCanonical(name); if (!q) return '';
    if (perfCanonNames.indexOf(q) >= 0) return q;
    return perfCanon[normPerfName(q)] || '';
  }
  function perfSuggestions(q, limit) {
    q = perfCanonical(q); if (!q) return [];
    var nq = normPerfName(q), out = [], seen = {};
    function push(name, via, score) {
      if (!name || name === q || seen[name]) return;
      seen[name] = 1; out.push({ name: name, via: via || '', score: score });
    }
    if (perfCanon[nq]) push(perfCanon[nq], perfCanonVia[nq] || '', 0);
    perfCanonNames.forEach(function (name) {
      var nn = normPerfName(name);
      if (nn.indexOf(nq) === 0) push(name, '', 1);
      else if (nn.indexOf(nq) >= 0) push(name, '', 2);
    });
    Object.keys(perfCanon).forEach(function (nk) {
      if (nk !== nq && nk.indexOf(nq) === 0) push(perfCanon[nk], perfCanonVia[nk] || '', 3);
    });
    if (nq.length >= 3) {
      var fuzzy = [];
      perfCanonNames.forEach(function (name) {
        var d = perfLev(nq, normPerfName(name));
        if (d <= (nq.length >= 6 ? 2 : 1)) fuzzy.push({ name: name, d: d });
      });
      fuzzy.sort(function (a, b) { return a.d - b.d; });
      fuzzy.slice(0, 4).forEach(function (f) { push(f.name, '', 4 + f.d); });
    }
    out.sort(function (a, b) { return a.score - b.score || a.name.length - b.name.length; });
    return out.slice(0, limit || 8);
  }
  function brushPerformers() {
    var ta = $('ke-performers'); if (!ta || !perfCanonNames.length) return;
    var list = perfList(), changed = false;
    var out = list.map(function (name) {
      var e = perfParse(name), c = perfCanonOf(e.name);
      if (c && c !== e.name) { changed = true; return e.role ? c + '（' + e.role + '）' : c; }
      return name;
    });
    if (changed) { setLines('ke-performers', out); perfPreview(); scheduleDraftSave(); }
  }
  var keDictLoadQueued = false;
  function keScheduleDictLoad() {
    /* 辞書・会場DBの構築は重く、開いた直後のボタン反応を塞ぐため
       描画後に回す（サジェスト入力時には loadVenues が即時走る） */
    if (keDictLoadQueued || loadDictNames.done) return;
    keDictLoadQueued = true;
    var run = function () { keDictLoadQueued = false; loadDictNames(); };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 800 });
    else setTimeout(run, 60);
  }
  function loadDictNames() {
    if (loadDictNames.done) return; loadDictNames.done = true;
    try {
      var snap = window.KGEditorBridge && window.KGEditorBridge.artistSnapshot ? window.KGEditorBridge.artistSnapshot() : null;
      if (snap) Object.keys(snap).forEach(function (k) { registerPerfCanon(k, (snap[k].al || []).concat(snap[k].m || [])); });
    } catch (eSnap) {}
    fetch('assets/artists.json').then(function (r) { return r.json(); }).then(function (j) {
      Object.keys(j).forEach(function (k) {
        registerPerfCanon(k, ((j[k] && j[k].al) || []).concat(((j[k] && j[k].m) || []).map(function (m) { return m && m.n; }).filter(Boolean)));
      });
      sortDictNames(); perfPreview();
    }).catch(function () {});
    fetch('assets/dict.json').then(function (r) { return r.json(); }).then(function (j) {
      Object.keys(j).forEach(function (k) {
        dictNames.push(k);
        registerPerfCanon(k, j[k] || []);
        [k].concat(j[k] || []).forEach(function (a) {
          var nk = normVenueName(a);
          (venueAlias[nk] = venueAlias[nk] || []).push(k);
        });
      });
      sortDictNames();
    }).catch(function () {});
    loadVenues();
  }
  function protectTokens(work, names, hold) {
    names.forEach(function (name) {
      var idx = 0;
      while (true) {
        var i = work.indexOf(name, idx); if (i < 0) break;
        var before = i === 0 ? '' : work.charAt(i - 1);
        var after = (i + name.length) >= work.length ? '' : work.charAt(i + name.length);
        if ((before === '' || SEP_RE.test(before)) && (after === '' || SEP_RE.test(after))) {
          var token = '\u0001' + hold.length + '\u0002'; hold.push(name);
          work = work.slice(0, i) + token + work.slice(i + name.length);
          idx = i + token.length;
        } else idx = i + 1;
      }
    });
    return work;
  }
  function splitPerformers(text) {
    var work = String(text || '').normalize('NFKC'), hold = [];
    work = protectTokens(work, NEVER_SPLIT, hold);
    if (dictNames.length) work = protectTokens(work, dictNames, hold);
    var seen = {}, out = [];
    work.split(SEP_RE).forEach(function (frag) {
      var t = frag.trim();
      if (!t || /[:：]$/.test(t)) return;
      var cm = t.match(/^[^:：]{1,12}[:：]/);
      if (cm) t = t.slice(cm[0].length).trim();
      if (!t) return;
      t = t.replace(/\u0001(\d+)\u0002/g, function (_, i) { return hold[+i] || ''; }).trim();
      var pe = perfParse(t), plist = pe.extra ? [pe, pe.extra] : [pe];
      plist.forEach(function (en) {
        if (!en.name) return;
        if (seen[en.name]) {
          var oi = seen[en.name] - 1;
          if (!perfParse(out[oi]).role && en.role) out[oi] = en.display;
          return;
        }
        seen[en.name] = out.length + 1; out.push(en.display);
      });
    });
    return out;
  }
  function perfList() { return splitPerformers($('ke-performers').value); }
  function perfPreview() {
    var box = $('ke-perf-preview'); if (!box) return;
    var list = perfList();
    if (!list.length) { box.innerHTML = ''; return; }
    var h = '出演者 ' + list.length + '組：' + list.map(function (name) {
      var e = perfParse(name), c = perfCanonOf(e.name) || e.name;
      return escT(e.display) + (e.role ? '（DB：' + escT(c) + '）' : (perfCanonOf(e.name) && c !== e.name ? '（正式表記：' + escT(c) + '）' : (perfCanonOf(e.name) ? '' : '（DB未登録）')));
    }).join(' / ');
    list.forEach(function (name) {
      if (perfCanonOf(name)) return;
      var sug = perfSuggestions(perfCanonical(name), 3);
      if (sug.length) h += '<br>「' + escT(name) + '」はもしかして：' + sug.map(function (sg) {
        return '<button type="button" data-perf-fix="' + escA(name) + '" data-perf-to="' + escA(sg.name) + '" style="min-height:30px;margin:2px 2px 0 0">' + escT(sg.name) + (sg.via ? '（別名：' + escT(sg.via) + '）' : '') + '</button>';
      }).join('');
    });
    box.innerHTML = h;
    box.querySelectorAll('[data-perf-fix]').forEach(function (b) {
      b.onclick = function () {
        var from = b.getAttribute('data-perf-fix'), to = b.getAttribute('data-perf-to');
        setLines('ke-performers', perfList().map(function (n) { return n === from ? to : n; }));
        perfPreview(); scheduleDraftSave();
      };
    });
  }
  $('ke-performers').addEventListener('input', perfPreview);
  $('ke-performers').addEventListener('blur', function () { brushPerformers(); });
  /* 出演者なし確定（本体ガイドと同仕様）: チェック中は出演者入力をロックする。
     チェックを外す＝解除で、その場で出演者を入力・登録できる */
  function applyPerfNoneLock() {
    var on = $('ke-perf-none').checked;
    $('ke-performers').disabled = on;
    var pa = $('ke-perf-add'); if (pa) pa.disabled = on;
    var pb = $('ke-perf-add-btn'); if (pb) pb.disabled = on;
    var sp = $('ke-split'); if (sp) sp.disabled = on;
    var note = $('ke-perf-none-note'); if (note) note.style.display = on ? '' : 'none';
    if (on) { $('ke-perf-preview').textContent = ''; } else { perfPreview(); }
  }
  $('ke-perf-none').addEventListener('change', applyPerfNoneLock);
  /* 画像URLプレビュー: 貼ったURLの画像をその場で表示し、読み込めないURLは知らせる */
  function escA(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  /* プレビューは縮小版で読む（v1232）。本体の kgThumbUrl があれば使う。
     読めなければ原寸へ1回戻してからエラー表示にする */
  function thumbUrl(u, w) { try { return (typeof kgThumbUrl === 'function') ? kgThumbUrl(u, w) : u; } catch (_) { return u; } }
  var imgPrevTimer = null, imagesTouched = false;
  function imgPreview() {
    var box = $('ke-img-preview'); if (!box) return;
    var allUrls = lines('ke-images');
    var urls = allUrls.slice(0, 30);
    if (!urls.length) { box.innerHTML = ''; box.dataset.kgPrevKey = ''; return; }
    var prevKey = urls.join('\n');
    if (box.dataset.kgPrevKey === prevKey && box.querySelector('figure')) return;
    box.dataset.kgPrevKey = prevKey;
    box.innerHTML = (allUrls.length > 30 ? '<p style="color:#c26900;font-weight:700">画像は30枚までです。' + allUrls.length + '枚あるため、31枚目以降は送信されません。</p>' : '') + urls.map(function (u, i) {
      return '<figure><img referrerpolicy="no-referrer" src="' + escA(thumbUrl(u, 320)) + '" data-orig="' + escA(u) + '" alt="" loading="lazy" decoding="async"><figcaption>' + (i === 0 ? '1枚目（メイン）' : (i + 1) + '枚目') + '</figcaption><div class="imgctl"><button type="button" data-imgact="up" data-idx="' + i + '">前へ</button><button type="button" data-imgact="down" data-idx="' + i + '">後へ</button><button type="button" data-imgact="del" data-idx="' + i + '">削除</button></div></figure>';
    }).join('');
    box.querySelectorAll('figure').forEach(function (f) {
      var img = f.querySelector('img');
      var onErr = function () {
        if (!img.dataset.o && img.dataset.orig && img.getAttribute('src') !== img.dataset.orig) { img.dataset.o = '1'; img.src = img.dataset.orig; return; }
        f.classList.add('bad'); img.style.display = 'none'; f.querySelector('figcaption').textContent = '読み込めませんでした（URLを確認してください）';
      };
      img.addEventListener('error', onErr);
      /* 配線前に失敗が確定していた画像（キャッシュ済み404等）は
         errorが再発火しないため、完了状態でも同じ倒し方をする */
      if (img.complete && !img.naturalWidth && img.getAttribute('src')) onErr();
    });
  }
  $('ke-images').addEventListener('input', function () { imagesTouched = true; clearTimeout(imgPrevTimer); imgPrevTimer = setTimeout(imgPreview, 400); });
  /* 画像ファイルの貼り付け・ドロップ・選択（2026-12-07: スペース版と
     同じくファイルを直接扱えるようにする）。アップロード先は
     editor-config.js の uploadEndpoint（GASの編集用ゲートウェイ）。
     未設定のときは案内だけ出し、URL入力は従来どおり使える */
  function keImgStatus(msg) { var s = $('ke-img-up-status'); if (s) s.textContent = msg; }
  function keIsImageFile(f) { return !!f && (/^image\//.test(f.type || '') || /\.(png|jpe?g|gif|webp|heic|heif|avif|svg|bmp)$/i.test(f.name || '')); }
  function keUploadFiles(files) {
    var imgs = Array.prototype.filter.call(files || [], keIsImageFile);
    if (!imgs.length) return;
    imgs.forEach(function (f) {
      if (f.size > 20 * 1024 * 1024) { keImgStatus('「' + f.name + '」は20MBを超えるため添付できませんでした'); return; }
      stageImageFile(f);
    });
  }
  var keFileInput = $('ke-img-file');
  if (keFileInput) keFileInput.addEventListener('change', function () { keUploadFiles(keFileInput.files); keFileInput.value = ''; });
  dlg.addEventListener('paste', function (e) {
    var files = (e.clipboardData && e.clipboardData.files) || [];
    if (!files.length && e.clipboardData && e.clipboardData.items) {
      files = Array.prototype.filter.call(e.clipboardData.items, function (it) { return it && it.kind === 'file' && (!it.type || /^image\//.test(it.type)); }).map(function (it) {
        var f = it.getAsFile(); if (!f) return null;
        /* File側のtype/名前が空でも items 側のtypeで画像と分かる貼り付けは受ける */
        if (!f.type && it.type && typeof File !== 'undefined') { try { return new File([f], f.name || 'paste.' + (it.type.split('/')[1] || 'png').replace('jpeg', 'jpg'), { type: it.type }); } catch (_) {} }
        return f;
      }).filter(Boolean);
    }
    if (files.length && Array.prototype.some.call(files, keIsImageFile)) {
      e.preventDefault(); keUploadFiles(files);
    }
  });
  dlg.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault(); });
  dlg.addEventListener('drop', function (e) {
    var files = (e.dataTransfer && e.dataTransfer.files) || [];
    if (files.length) { e.preventDefault(); keUploadFiles(files); }
  });
  var venueInput = $('ke-venue'), venueSug = $('ke-venue-sug');
  var lastResolvedVenue = '';
  function hideVenueSug() { venueSug.classList.remove('show'); venueSug.innerHTML = ''; }
  function showVenueSug() {
    var q = venueInput.value.trim();
    if (!venueKeys.length) loadVenues();
    if (!q || !venueKeys.length) { hideVenueSug(); return; }
    var hits = venueSugHits(q);
    if (!hits.length) { hideVenueSug(); return; }
    venueSug.innerHTML = hits.map(function (k) { return '<button type="button" data-vsug="' + k.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">' + k.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</button>'; }).join('');
    venueSug.classList.add('show');
  }
  venueInput.addEventListener('paste', function (e) {
    var cd = e.clipboardData || window.clipboardData;
    var txt = cd ? cd.getData('text') : '';
    if (txt && splitVenueText(txt).length >= 2) { e.preventDefault(); distributeVenues(txt); }
  });
  venueInput.addEventListener('input', showVenueSug);
  venueInput.addEventListener('focus', showVenueSug);
  venueInput.addEventListener('blur', function () { setTimeout(hideVenueSug, 150); });
  /* 次回分の会場にも会場DBの候補を出す（ツアーの次の会場など、別の会場を
     正式キーで紐付けられるように。v651） */
  var nextVenueInput = $('ke-next-venue'), nextVenueSug = $('ke-next-venue-sug');
  if (nextVenueInput && nextVenueSug) {
    var hideNextVenueSug = function () { nextVenueSug.classList.remove('show'); nextVenueSug.innerHTML = ''; };
    var showNextVenueSug = function () {
      var q = nextVenueInput.value.trim();
      if (!q || !venueKeys.length) { hideNextVenueSug(); return; }
      var hits = venueSugHits(q);
      if (!hits.length) { hideNextVenueSug(); return; }
      nextVenueSug.innerHTML = hits.map(function (k) { return '<button type="button" data-vsug="' + k.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">' + k.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</button>'; }).join('');
      nextVenueSug.classList.add('show');
    };
    nextVenueInput.addEventListener('input', showNextVenueSug);
    nextVenueInput.addEventListener('focus', showNextVenueSug);
    nextVenueInput.addEventListener('blur', function () { setTimeout(hideNextVenueSug, 150); });
    nextVenueSug.addEventListener('mousedown', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-vsug]') : null;
      if (!b) return;
      nextVenueInput.value = b.getAttribute('data-vsug');
      hideNextVenueSug();
    });
  }
  /* 会場が決まったら、エリア（正式キーの市区町村）と都道府県（会場DBの住所の冒頭）を自動入力する。
     住所が無い会場は、市区町村→都道府県の対応表（住所のある会場から自動生成。同じ市区町村名が
     複数の府県に出るものは誤入力防止のため使わない）で補う */
  var muniPrefMap = null;
  /* 別名 al の市町村サフィックス（2026-12-19）: 2026-12-10 会場キー名前のみ化で
     キー末尾のサフィックスが消えたため、旧キー（別名）からもエリアを導く */
  function aliasMuniOf(prof) {
    var best = '';
    ((prof && prof.al) || []).forEach(function (a) {
      var m = /（([^（）]+)）\s*$/.exec(String(a || ''));
      if (m && /^(?:.+市.+区|.+[市区町村郡])$/.test(m[1]) && m[1].length > best.length) best = m[1];
    });
    return best;
  }
  function addrMuniOf(ad) {
    var t = String(ad || '').replace(/^〒?\s*\d{3}-\d{4}\s*/, '').trim()
      .replace(/^(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)/, '');
    var m = /^(.+?市.+?区|.+?[市区町村郡])/.exec(t);
    return m ? m[1] : '';
  }
  function buildMuniPrefMap() {
    var sets = {};
    var prefFull2 = { '大阪': '大阪府', '京都': '京都府', '兵庫': '兵庫県', '奈良': '奈良県', '滋賀': '滋賀県', '和歌山': '和歌山県' };
    Object.keys(venueProfByKey).forEach(function (k) {
      var pp = venueProfByKey[k] || {};
      var aa = pp.ad ? /(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)/.exec(String(pp.ad)) : null;
      var pref = (aa && aa[1]) || prefFull2[String(pp.pr || '').trim()] || String(pp.pr || '').trim();
      if (!/^(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)$/.test(pref)) return;
      var mm = /（([^（）]+)）\s*$/.exec(k);
      [mm && mm[1], aliasMuniOf(pp), addrMuniOf(pp.ad)].forEach(function (cand) {
        if (!cand) return;
        (sets[cand] = sets[cand] || {})[pref] = 1;
        var city = cand.replace(/市.+区$/, '市');
        if (city !== cand) (sets[city] = sets[city] || {})[pref] = 1;
      });
    });
    muniPrefMap = {};
    Object.keys(sets).forEach(function (m) { var ps = Object.keys(sets[m]); if (ps.length === 1) muniPrefMap[m] = ps[0]; });
  }
  function venueAreaPref(key) {
    var prof = venueProfByKey[key] || {};
    var ad = String(prof.ad || '').replace(/^〒?\s*\d{3}-\d{4}\s*/, '').trim();
    var prefFull = { '大阪': '大阪府', '京都': '京都府', '兵庫': '兵庫県', '奈良': '奈良県', '滋賀': '滋賀県', '和歌山': '和歌山県' };
    var pref = prefFull[String(prof.pr || '').trim()] || String(prof.pr || '').trim();
    if (!/^(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)$/.test(pref)) {
      var pm = /(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県)/.exec(ad);
      pref = pm ? pm[1] : '';
    }
    var m = /（([^（）]+)）\s*$/.exec(String(key || ''));
    var area = String(prof.ar || '').trim() || (m ? m[1] : '') || aliasMuniOf(prof);
    if (!area && ad) {
      var rest = pref && ad.indexOf(pref) >= 0 ? ad.slice(ad.indexOf(pref) + pref.length) : ad;
      var am = /^(.+?市.+?区|.+?[市区町村])/.exec(rest);
      if (am) area = am[1];
    }
    if (!pref && area) {
      if (!muniPrefMap) buildMuniPrefMap();
      pref = muniPrefMap[area] || muniPrefMap[area.replace(/市.+区$/, '市')] || '';
    }
    return { area: area, prefecture: pref };
  }
  function applyVenueArea(key) {
    var d = venueAreaPref(key);
    /* 導出が空のときは既存入力・手入力を消さない（2026-12-19）。
       会場を選び直しただけで入っていたエリア・府県が消える事故の防止。
       不一致は保存側GASの導出でそろえる */
    if (d.area) $('ke-area').value = d.area;
    if (d.prefecture) $('ke-pref').value = d.prefecture;
    lastResolvedVenue = key;
    return d;
  }
  /* 会場表記のブラッシュアップ（v782）: 別名・名称のみ・表記ゆれでも
     正式キーへ直し、エリア・府県をその会場のものへそろえる */
  function brushVenueInput() {
    var v = venueInput.value.trim();
    if (!v) return '';
    if (!venueKeys.length) { loadVenues(); return ''; }
    var resolved = resolveVenueKey(v);
    if (resolved) {
      venueInput.value = resolved;
      applyVenueArea(resolved);
    }
    return resolved;
  }
  venueSug.addEventListener('mousedown', function (ev2) {
    var b = ev2.target.closest('[data-vsug]');
    if (b) { venueInput.value = b.getAttribute('data-vsug'); hideVenueSug(); applyVenueArea(venueInput.value); }
  });
  venueInput.addEventListener('change', function () { brushVenueInput(); });
  venueInput.addEventListener('blur', function () { brushVenueInput(); });
  $('ke-split').onclick = function () {
    var list = splitPerformers($('ke-performers').value);
    setLines('ke-performers', list);
    perfPreview();
  };
  /* ---------- 料金区分の自動判定（スペース版の保存時ルールの鏡像・参考表示） ---------- */
  function judgePriceClass(price, isFree) {
    var t = String(price || '');
    function amounts(str) { var out = [], re = /(?:¥|￥)\s*([0-9,]+)|([0-9,]+)\s*円/g, m; while ((m = re.exec(str))) out.push(parseInt((m[1] || m[2]).replace(/,/g, ''), 10)); return out; }
    var drinkMention = /(ドリンク|1D|2D)/.test(t) && !/(ドリンク不要|ドリンク代なし|ドリンク代無し)/.test(t);
    var tNoDrink = t.replace(/(ドリンク代|ドリンク|1ドリンク|2ドリンク|1D|2D)\s*(別途|別|のみ)?\s*(?:¥|￥)?\s*[0-9,]+\s*円?/g, '');
    var hasPositive = amounts(tNoDrink).some(function (a) { return a > 0; });
    if (hasPositive) {
      if (/(一般|通常)[^。\n]{0,12}(無料|¥\s*0(?![0-9])|￥\s*0(?![0-9])|(^|[^0-9,])0円)/.test(t)) return 'partial';
      if (/(女性|学生)[^。\n]{0,10}無料/.test(t) && !/(中学生|小学生)[^。\n]{0,6}無料/.test(t) && drinkMention) return 'partial';
      if (/(観覧|入場)[^。\n]{0,4}無料/.test(t) && /(優先|前方)/.test(t)) return 'partial';
      return 'paid';
    }
    if (isFree || /無料/.test(t)) return drinkMention ? 'drink' : 'free';
    return '';
  }
  var PC_LABEL = { free: '無料', drink: 'ドリンク代のみ', partial: '一部無料', paid: '有料', '': '未区分' };
  /* 無料の自動判別（スペース版 priceTextClearlyFree の鏡像）: 「無料」を含み、
     ドリンク代を除いた金額がすべて0なら、その公演は無料イベント */
  function priceTextClearlyFree(price) {
    var t = String(price || '').normalize('NFKC');
    if (t.indexOf('無料') < 0) return false;
    var stripped = t.replace(/(?:ドリンク代|ドリンク|1D|2D)[^0-9]{0,6}?[0-9][0-9,]*\s*円/g, '');
    var re = /(?:¥|￥)\s*([0-9][0-9,]*)|([0-9][0-9,]*)\s*円/g, m;
    while ((m = re.exec(stripped))) {
      var v = parseInt((m[1] || m[2] || '0').replace(/,/g, ''), 10);
      if (v > 0) return false;
    }
    return true;
  }
  function updatePcAuto() {
    var el = $('ke-pc-auto'); if (!el) return;
    /* 無料と自動判別できたら「無料イベント」に自動でチェックを入れる
       （スペース版の取り込み時と同じ挙動。外す方向の自動変更はしない） */
    if (priceTextClearlyFree($('ke-price').value) && !$('ke-isfree').checked) $('ke-isfree').checked = true;
    var pc = judgePriceClass($('ke-price').value, $('ke-isfree').checked);
    el.textContent = '料金区分（参考表示）: ' + (PC_LABEL[pc] || '未区分') + ' — 保存時にガイド側で自動判定されます（編集はできません）。';
  }
  $('ke-price').addEventListener('input', updatePcAuto);
  /* 料金表記の変換は強制しない（2026-12-11 Kota指示）。
     「表記を整える」ボタンを押したときだけ変換する */
  $('ke-isfree').addEventListener('change', updatePcAuto);
  /* 時刻の表示文: 入力欄を離れた時点で表記を自動統一し（OPEN→開場など）、
     開始・終了時刻が空なら表示文から自動入力する（手入力済みは上書きしない） */
  /* 日ごとの時刻（v1120）: 時刻の表示文に日付付きで複数書かれた形を読む。
     例「12/18 17:00-20:00／12/20 15:00-20:00」。表示側 kgDayTimes と同じ規則。
     戻り値 [{date, startMin, endMin}]。2日分そろわないときは [] */
  function parseDayTimesLabel(label, date, dateEnd) {
    if (!label || !date) return [];
    var t = String(label).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/：/g, ':');
    var dateRe = /(?:(\d{4})[-\/年])?(\d{1,2})(?:月|[-\/.])(\d{1,2})日?(?:（[日月火水木金土]）|\([日月火水木金土]\))?/g;
    var hits = [], m;
    while ((m = dateRe.exec(t)) !== null) {
      if (+m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) continue;
      hits.push({ idx: m.index, end: m.index + m[0].length, y: m[1] ? +m[1] : 0, mo: +m[2], da: +m[3] });
    }
    if (hits.length < 2 || !/^\s*[【\[(（]?\s*$/.test(t.slice(0, hits[0].idx))) return [];
    var out = [], i = 0;
    while (i < hits.length) {
      var group = [hits[i]], j = i;
      while (j + 1 < hits.length && /^[\s　・、,／\/]+$/.test(t.slice(hits[j].end, hits[j + 1].idx))) { j++; group.push(hits[j]); }
      var seg = t.slice(hits[j].end, (j + 1 < hits.length) ? hits[j + 1].idx : t.length);
      if (!/\d{1,2}:\d{2}/.test(seg)) return [];
      var range = seg.match(/(\d{1,2}):(\d{2})\s*[-〜~～]\s*(\d{1,2}):(\d{2})/);
      var open = seg.match(/開演\s*(\d{1,2}):(\d{2})/), close = seg.match(/終演\s*(\d{1,2}):(\d{2})/);
      var door = seg.match(/開場\s*(\d{1,2}):(\d{2})/);
      var start = null, end = null;
      if (open) start = (+open[1]) * 60 + (+open[2]);
      else if (range) start = (+range[1]) * 60 + (+range[2]);
      else {
        var all = seg.match(/(\d{1,2}):(\d{2})/g) || [];
        for (var a = 0; a < all.length; a++) {
          var p = all[a].split(':'), v = (+p[0]) * 60 + (+p[1]);
          if (door && v === (+door[1]) * 60 + (+door[2]) && all.length > 1) continue;
          start = v; break;
        }
      }
      if (close) end = (+close[1]) * 60 + (+close[2]);
      else if (range) end = (+range[3]) * 60 + (+range[4]);
      if (start == null) return [];
      for (var g = 0; g < group.length; g++) {
        var years = group[g].y ? [group[g].y] : [+date.slice(0, 4), +date.slice(0, 4) + 1];
        var ds = '';
        for (var y2 = 0; y2 < years.length; y2++) {
          var cand = years[y2] + '-' + String(group[g].mo).padStart(2, '0') + '-' + String(group[g].da).padStart(2, '0');
          if (cand >= date && (!dateEnd || cand <= dateEnd)) { ds = cand; break; }
        }
        if (!ds) return [];
        out.push({ date: ds, startMin: start, endMin: end });
      }
      i = j + 1;
    }
    out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return out.length >= 2 ? out : [];
  }
  function minToTimeStr(v) { return v == null ? '' : ('0' + Math.floor(v / 60)).slice(-2) + ':' + ('0' + (v % 60)).slice(-2); }
  /* 表示文からの自動入力は入力のたびに効かせる（v1172）。入れた値は
     表示文由来として扱い、タイムテーブル側の自動更新では上書きしない。
     欄が空、またはタイムテーブルが自動入力した値のままのときだけ入れる */
  function keTimeLabelAutoFill(norm) {
    var sm = norm.match(/開演\s*(\d{1,2}):(\d{2})/), em = norm.match(/終演\s*(\d{1,2}):(\d{2})/);
    var rg = norm.match(/(\d{1,2}):(\d{2})\s*[-〜~～]\s*(\d{1,2}):(\d{2})/);
    var sv = sm ? ('0' + sm[1]).slice(-2) + ':' + sm[2] : (rg ? ('0' + rg[1]).slice(-2) + ':' + rg[2] : '');
    var ev2 = em ? ('0' + em[1]).slice(-2) + ':' + em[2] : (rg ? ('0' + rg[3]).slice(-2) + ':' + rg[4] : '');
    if (sv && (!$('ke-start').value || $('ke-start').value === keStartAutoValue)) { $('ke-start').value = sv; keStartAutoValue = ''; }
    if (ev2 && (!$('ke-end').value || $('ke-end').value === keEndAutoValue)) { $('ke-end').value = ev2; keEndAutoValue = ''; }
  }
  $('ke-time').addEventListener('input', function () {
    keTimeLabelAutoFill(normalizeTimeLabel($('ke-time').value.trim()));
  });
  $('ke-time').addEventListener('blur', function () {
    var norm = normalizeTimeLabel($('ke-time').value.trim());
    if (norm && norm !== $('ke-time').value) $('ke-time').value = norm;
    if (!norm) return;
    /* 日ごとの時刻: 終了日が空なら最後の開催日を入れ、開始・終了時刻は
       初日の値を代表として自動入力する（手入力済みは上書きしない） */
    var dts = parseDayTimesLabel(norm, $('ke-date').value, $('ke-dateend').value);
    if (dts.length >= 2) {
      if (!$('ke-dateend').value) $('ke-dateend').value = dts[dts.length - 1].date;
      if (!$('ke-start').value) $('ke-start').value = minToTimeStr(dts[0].startMin);
      if (!$('ke-end').value && dts[0].endMin != null) $('ke-end').value = minToTimeStr(dts[0].endMin);
      return;
    }
    keTimeLabelAutoFill(norm);
  });
  /* ---------- タイムテーブルの変更検知（未編集なら元の説明文を保持） ---------- */
  var ttTouched = false, noteTouched = false, loadedEventId = '', keLoadedBase = null, dupArmKey = '', pastArmKey = '', keTbaKnown = true, keClosedKnown = true;
  /* 終了時刻欄へタイムテーブルから自動入力した値（v1106）。欄の値がこれと
     同じ間だけ自動更新してよい。手入力・既存値・表示文由来の値は上書きしない */
  var keEndAutoValue = '';
  /* 開始時刻欄へタイムテーブルから自動入力した値（v1172）。終了と同じ扱い */
  var keStartAutoValue = '';
  $('ke-end').addEventListener('input', function () {
    if ($('ke-end').value !== keEndAutoValue) keEndAutoValue = '';
  });
  $('ke-start').addEventListener('input', function () {
    if ($('ke-start').value !== keStartAutoValue) keStartAutoValue = '';
  });
  $('ke-tt').addEventListener('input', function () { ttTouched = true; });
  $('ke-tt').addEventListener('click', function () { ttTouched = true; });
  $('ke-desc').addEventListener('input', function () { noteTouched = true; });
  /* Wiki編集3層（v1228）: かんたん/Wikiは差分案を作り、適用先は現行
     項目フォームだけ。保存・下書き・反映待ちは既存経路をそのまま使う */
  var keWikiProposal = null, keQuickProposal = null;
  function keWikiCurrentFields() {
    return {
      title: $('ke-title').value.trim(), date: $('ke-date').value, dateEnd: $('ke-dateend').value,
      timeLabel: $('ke-time').value.trim(), start: $('ke-start').value, end: $('ke-end').value,
      venue: $('ke-venue').value.trim(), venueSpaceNote: $('ke-venuespace').value.trim(),
      venues: lines('ke-venues'), prefecture: $('ke-pref').value, area: $('ke-area').value.trim(),
      categories: [$('ke-category').value.trim()].concat(lines('ke-categories')).filter(Boolean),
      price: $('ke-price').value.trim(), organizerName: $('ke-organizer').value.trim(),
      performers: perfList(), appearingMembers: $('ke-appearing').value.trim(),
      absentMembers: $('ke-absent').value.trim(), cancelledPerformers: $('ke-cancelled').value.trim(),
      linkWeb: $('ke-linkweb').value.trim(), linkX: $('ke-linkx').value.trim(),
      linkInstagram: $('ke-linkig').value.trim(), linkEventPage: $('ke-linkeventpage').value.trim(),
      ticketLinks: [$('ke-ticket').value.trim()].concat(lines('ke-tickets')).filter(Boolean),
      photoNote: $('ke-photonote').value.trim(), notes: $('ke-notes').value.trim(),
      images: lines('ke-images'), relatedIds: lines('ke-related')
    };
  }
  function keWikiCurrentEvent() {
    var f = keWikiCurrentFields();
    return {
      id: $('ke-target').value.trim(), title: f.title, date: f.date, dateEnd: f.dateEnd,
      timeLabel: f.timeLabel, venue: f.venue, venueSpaceNote: f.venueSpaceNote,
      venuesList: [f.venue].concat(f.venues).filter(Boolean), prefecture: f.prefecture, area: f.area,
      category: f.categories[0] || '', categories: f.categories.slice(1), price: f.price,
      organizerName: f.organizerName, performers: f.performers.join('、'), _perfList: f.performers,
      appearingMembers: f.appearingMembers, absentMembers: f.absentMembers,
      cancelledPerformers: f.cancelledPerformers, linkWeb: f.linkWeb, linkX: f.linkX,
      linkInstagram: f.linkInstagram, linkEventPage: f.linkEventPage,
      linkTicket: f.ticketLinks[0] || '', ticketLinks: f.ticketLinks,
      photoNote: f.photoNote, notes: f.notes, imageUrls: f.images, imageUrl: f.images[0] || '',
      relatedIds: f.relatedIds,
      description: (typeof ttBuildDescriptionText === 'function')
        ? ttBuildDescriptionText(ttStagesFromBlocks(), $('ke-desc').value.trim())
        : $('ke-desc').value.trim()
    };
  }
  function keWikiRefreshSource() {
    if (typeof kgWikiSourceFromEvent !== 'function') return;
    $('ke-wiki-src').value = kgWikiSourceFromEvent(keWikiCurrentEvent());
  }
  function keWikiDiffHTML(diff, errors, warnings, summary) {
    var h = '';
    if (summary && summary.length) h += '<p style="font-weight:700;margin:0 0 6px">' + summary.map(escT).join('／') + '</p>';
    if (errors && errors.length) h += '<p style="color:#b42318;font-weight:700;margin:0 0 6px">エラー：' + errors.map(escT).join('／') + '</p>';
    if (warnings && warnings.length) h += '<p style="color:#b26a00;font-weight:700;margin:0 0 6px">警告：' + warnings.map(escT).join('／') + '</p>';
    if (!diff.length) h += '<p class="mini" style="margin:0">項目の差分はありません。</p>';
    else h += '<ul style="margin:0;padding-left:20px">' + diff.map(function (d) {
      return '<li><b>' + escT(d.label) + '</b>：' + escT(d.before || '（空）') + ' → ' + escT(d.after || '（空）') + '</li>';
    }).join('') + '</ul>';
    return h;
  }
  function keWikiApplyFields(f, note, stages) {
    if (!f) return;
    var set = function (id, v) { if (v != null && $(id)) $(id).value = Array.isArray(v) ? v.join('\n') : v; };
    set('ke-title', f.title); set('ke-date', f.date); set('ke-dateend', f.dateEnd);
    set('ke-time', f.timeLabel); set('ke-start', f.start); set('ke-end', f.end);
    set('ke-venue', f.venue); set('ke-venuespace', f.venueSpaceNote);
    if (f.venues) { setLines('ke-venues', f.venues); buildVenueRows(); }
    set('ke-pref', f.prefecture); set('ke-area', f.area);
    if (f.categories) {
      $('ke-category').value = f.categories[0] || '';
      setLines('ke-categories', f.categories.slice(1)); syncChipsFromFields();
    }
    set('ke-price', f.price); set('ke-organizer', f.organizerName);
    if (f.performers) setLines('ke-performers', f.performers);
    set('ke-appearing', f.appearingMembers); set('ke-absent', f.absentMembers);
    set('ke-cancelled', f.cancelledPerformers);
    set('ke-linkweb', f.linkWeb); set('ke-linkx', f.linkX);
    set('ke-linkig', f.linkInstagram); set('ke-linkeventpage', f.linkEventPage);
    if (f.ticketLinks) {
      $('ke-ticket').value = f.ticketLinks[0] || '';
      setLines('ke-tickets', f.ticketLinks.slice(1)); buildTicketRows();
    }
    set('ke-photonote', f.photoNote); set('ke-notes', f.notes);
    if (f.images) { setLines('ke-images', f.images); imagesTouched = true; imgPreview(); }
    if (f.relatedIds) { $('ke-related').value = f.relatedIds.join(', '); renderRelChips(); }
    if (note != null) { $('ke-desc').value = note; noteTouched = true; }
    if (stages && stages.length) { ttWriteStages(stages); ttTouched = true; }
    keDateCheck(); updatePcAuto(); openFilledSections();
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    status('フォームへ適用しました。保存前に項目を確認してください。');
  }
  function keWikiMode(mode) {
    $('ke-quick-panel').style.display = mode === 'quick' ? '' : 'none';
    $('ke-wiki-panel').style.display = mode === 'wiki' ? '' : 'none';
    ['quick', 'form', 'wiki'].forEach(function (m) {
      var b = $('ke-mode-' + m);
      if (b) { b.setAttribute('aria-pressed', String(m === mode)); b.style.fontWeight = m === mode ? '800' : ''; }
    });
    if (mode === 'wiki' && !$('ke-wiki-src').value.trim()) keWikiRefreshSource();
    if (mode === 'form') {
      var sec = document.querySelector('[data-ke-sec="1"]') || $('ke-title');
      if (sec) sec.scrollIntoView({ block: 'center' });
    }
  }
  function keFocusField(focusId) {
    if (!focusId) return;
    if (/^ke-(wiki-src|import-)/.test(focusId)) {
      keWikiMode('wiki');
      if (focusId === 'ke-wiki-src' && $('ke-title').value) keWikiRefreshSource();
    }
    var el = $(focusId); if (!el) return;
    el.scrollIntoView({ block: 'center' });
    try { el.focus({ preventScroll: true }); } catch (e) {}
    el.style.outline = '3px solid #b8860b';
    setTimeout(function () { el.style.outline = ''; }, 2600);
  }
  $('ke-mode-quick').addEventListener('click', function () { keWikiMode('quick'); });
  $('ke-mode-form').addEventListener('click', function () { keWikiMode('form'); });
  $('ke-mode-wiki').addEventListener('click', function () { keWikiMode('wiki'); });
  $('ke-wiki-refresh').addEventListener('click', keWikiRefreshSource);
  function keWikiInsert(text) {
    var el = $('ke-wiki-src'), s = el.selectionStart || el.value.length;
    el.value = el.value.slice(0, s) + text + el.value.slice(el.selectionEnd || s);
    el.focus(); el.selectionStart = el.selectionEnd = s + text.length;
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
  }
  $('ke-wiki-insert-section').addEventListener('click', function () { keWikiInsert('\n\n== 撮影 ==\n* \n'); });
  $('ke-wiki-insert-link').addEventListener('click', function () { keWikiInsert('[[artist:名前]]'); });
  $('ke-wiki-insert-cite').addEventListener('click', function () { keWikiInsert('{{出典|https://|公式告知}}'); });
  $('ke-wiki-insert-unconfirmed').addEventListener('click', function () { keWikiInsert('{{要再確認|未確認の内容}}'); });
  $('ke-wiki-insert-tt').addEventListener('click', function () { keWikiInsert('\n{{枠|14:00|14:15|内容}}'); });
  $('ke-wiki-insert-photo').addEventListener('click', function () { keWikiInsert('{{撮影条件|内容をここに}}'); });
  $('ke-wiki-insert-merch').addEventListener('click', function () { keWikiInsert('{{物販|内容をここに}}'); });
  $('ke-wiki-insert-perk').addEventListener('click', function () { keWikiInsert('{{特典会|内容をここに}}'); });
  $('ke-wiki-check').addEventListener('click', function () {
    if (typeof kgWikiParseSource !== 'function') return;
    var parsed = kgWikiParseSource($('ke-wiki-src').value);
    var ctx = (typeof kgWikiCtx === 'function') ? kgWikiCtx() : {};
    var check = kgWikiValidate(parsed, ctx);
    var diff = kgWikiDiff(keWikiCurrentFields(), parsed.fields);
    if (parsed.note !== $('ke-desc').value.trim()) diff.push({ label: '説明文', before: $('ke-desc').value.trim().slice(0, 80), after: parsed.note.slice(0, 80) });
    if (parsed.stages.length) diff.push({ label: 'タイムテーブル', before: '現在の表', after: parsed.stages.reduce(function (a, s) { return a + s.rows.length; }, 0) + '行' });
    keWikiProposal = { parsed: parsed, check: check };
    $('ke-wiki-diff').style.display = '';
    $('ke-wiki-diff').innerHTML = keWikiDiffHTML(diff, check.errors, check.warnings, []);
    $('ke-wiki-preview').style.display = '';
    $('ke-wiki-preview').innerHTML = kgWikiRenderHTML($('ke-wiki-src').value, ctx) || '<p>（空です）</p>';
    $('ke-wiki-actions').style.display = check.ok ? '' : 'none';
  });
  $('ke-wiki-apply').addEventListener('click', function () {
    if (!keWikiProposal || !keWikiProposal.check.ok) return;
    keWikiApplyFields(keWikiProposal.parsed.fields, keWikiProposal.parsed.note, keWikiProposal.parsed.stages);
    keWikiProposal = null; $('ke-wiki-actions').style.display = 'none';
  });
  $('ke-wiki-cancel').addEventListener('click', function () {
    keWikiProposal = null; $('ke-wiki-diff').style.display = 'none';
    $('ke-wiki-preview').style.display = 'none'; $('ke-wiki-actions').style.display = 'none';
  });
  $('ke-quick-propose').addEventListener('click', function () {
    if (typeof kgWikiQuickProposal !== 'function') return;
    var ev = keWikiCurrentEvent();
    var proposal = kgWikiQuickProposal($('ke-quick-text').value, ev);
    var next = Object.assign({}, keWikiCurrentFields(), proposal.patch);
    var diff = kgWikiDiff(keWikiCurrentFields(), next);
    proposal.noteAppend.forEach(function (n) { diff.push({ label: '説明文へ追記', before: '', after: n }); });
    keQuickProposal = proposal;
    $('ke-quick-diff').style.display = '';
    $('ke-quick-diff').innerHTML = keWikiDiffHTML(diff, [], [], proposal.summary);
    $('ke-quick-actions').style.display = diff.length ? '' : 'none';
  });
  $('ke-quick-apply').addEventListener('click', function () {
    if (!keQuickProposal) return;
    var note = $('ke-desc').value.trim();
    keQuickProposal.noteAppend.forEach(function (n) { note = (note ? note + '\n\n' : '') + n; });
    keWikiApplyFields(keQuickProposal.patch, keQuickProposal.noteAppend.length ? note : null, null);
    keQuickProposal = null; $('ke-quick-actions').style.display = 'none';
  });
  $('ke-quick-cancel').addEventListener('click', function () {
    keQuickProposal = null; $('ke-quick-diff').style.display = 'none'; $('ke-quick-actions').style.display = 'none';
  });
  $('ke-wiki-src').addEventListener('input', function () { if (typeof scheduleDraftSave === 'function') scheduleDraftSave(); });
  $('ke-quick-text').addEventListener('input', function () { if (typeof scheduleDraftSave === 'function') scheduleDraftSave(); });

  /* Wikiファイル読み込み（v1229）: 外部AI作成 .wiki/.md/.txt/.json を
     解析・検証・差分表示し、選んだ1件だけを保持マージでフォームへ適用。
     自動保存・自動送信はしない */
  var keImportResult = null;
  function keImportRender() {
    var box = $('ke-import-result'), sel = $('ke-import-select');
    if (!keImportResult) { box.style.display = 'none'; $('ke-import-actions').style.display = 'none'; return; }
    var recs = keImportResult.records || [];
    sel.innerHTML = recs.map(function (r, i) {
      return '<option value="' + i + '">' + escT((r.kind || '') + '：' + (r.name || '（名称なし）')) + (r.ok ? '' : '（エラー）') + '</option>';
    }).join('');
    sel.style.display = recs.length > 1 ? '' : 'none';
    var idx = Math.min(Number(sel.value || 0), Math.max(0, recs.length - 1));
    var rec = recs[idx];
    var h = '';
    if (keImportResult.errors && keImportResult.errors.length)
      h += '<p style="color:#b42318;font-weight:700;margin:0 0 6px">エラー：' + keImportResult.errors.map(escT).join('／') + '</p>';
    h += '<p class="mini" style="margin:0 0 6px">' + recs.length + '件を読み取りました。適用は選んだ1件だけです（自動保存しません）。</p>';
    if (rec) {
      var diff = (typeof kgWikiImportDiff === 'function')
        ? kgWikiImportDiff(rec, keWikiCurrentFields(), $('ke-desc').value.trim(), [], []) : [];
      h += keWikiDiffHTML(diff, rec.errors, rec.warnings, ['対象：' + rec.kind + ' ' + (rec.name || '')]);
      if (rec.evidence && rec.evidence.length)
        h += '<p class="mini" style="margin:6px 0 0">出典：' + rec.evidence.map(escT).join('／') + '</p>';
      if (rec.source) h += '<details style="margin-top:6px"><summary>読み込んだ原文</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px">' + escT(rec.source.slice(0, 4000)) + '</pre></details>';
    }
    box.innerHTML = h; box.style.display = '';
    $('ke-import-actions').style.display = (rec && rec.ok && rec.kind === 'event') ? '' : 'none';
    if (rec && rec.kind !== 'event')
      box.innerHTML += '<p style="color:#b26a00;font-weight:700">イベント編集ではイベントレコードだけ適用できます。アーティスト／会場はプロフィール編集で読み込んでください。</p>';
  }
  function keImportParse(text, filename) {
    if (typeof kgWikiParseImport !== 'function') return;
    keImportResult = kgWikiParseImport(text, {
      filename: filename || '', expectedKind: 'event',
      expectedName: $('ke-title').value.trim(),
      ctx: (typeof kgWikiCtx === 'function') ? kgWikiCtx() : {}
    });
    keImportRender();
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
  }
  $('ke-import-file').addEventListener('change', function () {
    var fi = $('ke-import-file'), file = fi.files && fi.files[0];
    if (!file) return;
    if (file.size > 1048576) {
      keImportResult = { records: [], errors: ['ファイルが大きすぎます（上限1MB）'], warnings: [] };
      keImportRender(); fi.value = ''; return;
    }
    file.text().then(function (text) { keImportParse(text, file.name); fi.value = ''; })
      .catch(function () {
        keImportResult = { records: [], errors: ['ファイルを読み取れませんでした。もう一度選んでください'], warnings: [] };
        keImportRender(); fi.value = '';
      });
  });
  $('ke-import-paste-btn').addEventListener('click', function () {
    keImportParse($('ke-import-text').value, '');
  });
  $('ke-import-select').addEventListener('change', keImportRender);
  $('ke-import-apply').addEventListener('click', function () {
    if (!keImportResult) return;
    var rec = (keImportResult.records || [])[Number($('ke-import-select').value || 0)];
    if (!rec || !rec.ok || rec.kind !== 'event') return;
    var merged = kgWikiMergeFields(keWikiCurrentFields(), rec.fields,
      ['venues', 'categories', 'performers', 'ticketLinks', 'images', 'relatedIds']);
    var note = kgWikiMergeNote($('ke-desc').value.trim(), rec.note);
    keWikiApplyFields(merged, note, rec.stages && rec.stages.length ? rec.stages : null);
    keImportResult = null; keImportRender();
    status('ファイルの内容をフォームへ適用しました。保存前に項目を確認してください（自動保存はしていません）。');
  });
  $('ke-import-cancel').addEventListener('click', function () {
    keImportResult = null; keImportRender();
  });
  /* 説明文Markdown/HTML（v1227）: テンプレート挿入とプレビュー。保存値は原文のまま */
  $('ke-desc-tmpl').addEventListener('click', function () {
    var tmpl = '## 公演概要\n（専用項目に無い内容だけ。部別内訳・見どころ等）\n\n## 物販・特典会\n- （品目・価格・購入条件。時刻枠はタイムテーブルへ）\n\n## 注意事項\n- （撮影可否・入場条件等）\n\n## 要再確認\n（未確認・食い違いがあれば）';
    var el = $('ke-desc');
    el.value = el.value.trim() ? el.value.replace(/\s+$/, '') + '\n\n' + tmpl : tmpl;
    noteTouched = true; el.focus();
  });
  function keDescInsertWiki(text) {
    var el = $('ke-desc'), s = el.selectionStart || el.value.length;
    el.value = el.value.slice(0, s) + text + el.value.slice(el.selectionEnd || s);
    noteTouched = true; el.focus(); el.selectionStart = el.selectionEnd = s + text.length;
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
  }
  $('ke-desc-wiki-section').addEventListener('click', function () { keDescInsertWiki('\n\n== 撮影 ==\n* '); });
  $('ke-desc-wiki-link').addEventListener('click', function () { keDescInsertWiki('[[artist:名前]]'); });
  $('ke-desc-wiki-template').addEventListener('click', function () { keDescInsertWiki('{{撮影条件|内容}}'); });
  $('ke-desc-wiki-category').addEventListener('click', function () { keDescInsertWiki('\n[[Category:アイドル]]'); });
  $('ke-desc-wiki-cite').addEventListener('click', function () { keDescInsertWiki('{{出典|https://|公式告知}}'); });
  $('ke-desc-wiki-unconfirmed').addEventListener('click', function () { keDescInsertWiki('{{要再確認|未確認の内容}}'); });
  $('ke-desc-preview-btn').addEventListener('click', function () {
    var pv = $('ke-desc-preview');
    if (pv.style.display !== 'none') { pv.style.display = 'none'; return; }
    pv.innerHTML = (typeof kgRenderDescHTML === 'function') ? (kgRenderDescHTML($('ke-desc').value) || '<p>（説明文が空です）</p>') : '';
    if (typeof kgWikiParseSource === 'function') { var wp = kgWikiParseSource($('ke-desc').value); var wc = kgWikiValidate(Object.assign({}, wp, { fields: Object.assign({}, keWikiCurrentFields(), wp.fields), categories: wp.categories.length ? wp.categories : keWikiCurrentFields().categories }), (typeof kgWikiCtx === 'function') ? kgWikiCtx() : {}); $('ke-desc-wiki-msg').textContent = (wc.errors.length ? 'エラー：' + wc.errors.join('／') + ' ' : '') + (wc.warnings.length ? '警告：' + wc.warnings.join('／') : 'Wiki検証：問題なし'); }
    pv.style.display = '';
  });
  var KE_DESC_SNIPS = {
    bold: ['**', '**', '強調テキスト'],
    mark: ['==', '==', '注目ポイント'],
    del: ['~~', '~~', '変更前の内容'],
    badge: ['[!案内:', ']', '要予約'],
    link: ['[', '](https://)', '公式案内'],
    info: ['\n:::info ご案内\n', '\n:::\n', '受付方法や特典内容などを記載'],
    warn: ['\n:::warn 注意事項\n', '\n:::\n', '整理番号順の入場・撮影禁止エリアなど'],
    details: ['\n:::details 詳しい案内を開く\n', '\n:::\n', '長文の補足・Q&A・グッズ詳細など'],
    table: ['\n| 品目 | 価格 | 備考 |\n| :--- | ---: | :--- |\n| チェキ券 | 1,500円 | サイン付き |\n| パンフ | 2,000円 | 数量限定 |\n', '', ''],
    dl: ['\n入場順\n: 整理番号 A → B → 当日券\n再入場\n: 1ドリンク追加で可能\n', '', ''],
    cards: ['\n:::cards\n### 第1部 見どころ\nトーク＆アコースティック編成\n---\n### 第2部 見どころ\nフルバンド編成＆特典会\n:::\n', '', ''],
    fn: ['[^1]\n\n[^1]: 公式X告知より', '', '']
  };
  var KE_WIKI_SNIPS = {
    table: '\n{| class="wikitable"\n|+ 物販・特典一覧\n! 品目 !! 価格 !! 条件\n|-\n| 2ショットチェキ || 2,000円 || トーク60秒\n|}\n',
    ref: '<ref>[https:// 公式発表（2026年）]</ref>\n\n== 脚注 ==\n{{脚注}}',
    box: '\n{{情報枠|注目ポイント|この公演ならではの編成や見どころを記載}}\n',
    fold: '\n{{折りたたみ|詳細ルール・補足|ここに折りたたみ内容}}\n',
    setlist: '\n{{セットリスト|M1. 曲名／M2. 曲名／EN1. 曲名}}\n',
    see: '{{関連参照|[[venue:会場名]]・[[artist:出演者名]]}}'
  };
  function keWrapOrInsert(targetEl, pre, post, placeholder, markNote) {
    if (!targetEl) return;
    var s = targetEl.selectionStart != null ? targetEl.selectionStart : targetEl.value.length;
    var e = targetEl.selectionEnd != null ? targetEl.selectionEnd : s;
    var sel = targetEl.value.slice(s, e) || placeholder || '';
    var chunk = pre + sel + (post || '');
    targetEl.value = targetEl.value.slice(0, s) + chunk + targetEl.value.slice(e);
    if (markNote) noteTouched = true;
    targetEl.focus();
    targetEl.selectionStart = s + pre.length;
    targetEl.selectionEnd = s + pre.length + sel.length;
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
  }
  dlg.querySelectorAll('[data-ke-desc-snip]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var sp = KE_DESC_SNIPS[btn.getAttribute('data-ke-desc-snip')];
      if (sp) keWrapOrInsert($('ke-desc'), sp[0], sp[1], sp[2], true);
    });
  });
  dlg.querySelectorAll('[data-ke-wiki-snip]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var snip = KE_WIKI_SNIPS[btn.getAttribute('data-ke-wiki-snip')];
      if (snip) keWikiInsert(snip);
    });
  });
  dlg.querySelectorAll('[data-ke-notes-snip]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var k = btn.getAttribute('data-ke-notes-snip');
      if (k === 'list') keWrapOrInsert($('ke-notes'), '- ', '', '入場時に別途1ドリンク代600円が必要', false);
      else if (k === 'warn') keWrapOrInsert($('ke-notes'), '\n:::warn 重要なお知らせ\n', '\n:::\n', '未就学児入場不可／録音・録画禁止', false);
      else if (k === 'badge') keWrapOrInsert($('ke-notes'), '[!重要:', '] ', '要身分証', false);
    });
  });
  if ($('ke-notes-preview-btn')) {
    $('ke-notes-preview-btn').addEventListener('click', function () {
      var pv = $('ke-notes-preview');
      if (!pv) return;
      if (pv.style.display !== 'none') { pv.style.display = 'none'; return; }
      var v = ($('ke-notes') && $('ke-notes').value || '').trim();
      pv.innerHTML = v ? ((typeof kgRenderDescHTML === 'function') ? kgRenderDescHTML(v) : v) : '<p style="margin:0">（備考が空です）</p>';
      pv.style.display = '';
    });
  }
  /* 送信時のタイムテーブル整列（正本 sortTimetables と同じ規則：
     ステージの出現順を保ち、各ステージ内で開場・開演を先頭、時刻行を開始時刻昇順、時刻なしを末尾） */
  function sortTtRows(rows) {
    var order = [], groups = {};
    rows.forEach(function (r) { var k = r.stage || ''; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(r); });
    function startOf(r) { var m = String(r.time || '').match(/(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; }
    var out = [];
    order.forEach(function (k) {
      var g = groups[k];
      var head = g.filter(function (r) { return r.label === '開場' || r.label === '開演'; });
      var rest = g.filter(function (r) { return !(r.label === '開場' || r.label === '開演'); });
      var timed = rest.filter(function (r) { return startOf(r) != null; }).sort(function (a, b) { return startOf(a) - startOf(b); });
      var untimed = rest.filter(function (r) { return startOf(r) == null; });
      out = out.concat(head, timed, untimed);
    });
    return out;
  }
  /* ---------- 新規登録の日付ガード（Kota指示 2026-12-02、11:33 訂正版） ----------
     目的は「日付を入れ忘れたのに勝手に固定の過去日（11月8日）で作れてしまう」
     事故の防止。対策は2つ: (1) 日付が未入力なら保存できない（必須チェック）。
     (2) 過去の日付のときは送信前に確認を求める（もう一度押したら送信できる）。
     貼り付け取り込みで正しく抽出できた日付は、過去日でもそのまま入れてよい。
     欄の下の「過去の日付です」表示は気づきのためのもの。修正は対象外。 */
  function keTodayStr() { var t = new Date(); return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2); }
  function keDateCheck() {
    var note = $('ke-date-past'); if (!note) return;
    var d = $('ke-date').value;
    note.style.display = ($('ke-kind').value === 'new' && d && d < keTodayStr()) ? 'block' : 'none';
  }
  (function () {
    var de = $('ke-date');
    if (de) { de.addEventListener('input', keDateCheck); de.addEventListener('change', keDateCheck); }
    var kd = $('ke-kind');
    if (kd) kd.addEventListener('change', keDateCheck);
  })();
  /* ---------- 時刻・料金の表記統一（Kota指示 2026-12-02、仕様 docs/specs/notation-normalize-spec-20261202.md） ----------
     時刻: 送信時に timeLabel を 開場／開演 表記へ自動変換する（冪等：日本語表記はそのまま）。
     料金: 欄を離れた時と送信時に自動で表記を整える（Kota 2026-12-10）。
     ADV／DOOR・¥・前売券／当日券などを前売り／当日・円表記へそろえ、
     VIP・女性・学生などの区分と別途料金は消さずに残す。 */
  /* 時刻ラベルの自動統一（スペース版・GASと同じルール）:
     どんな表記でも「開場HH:MM 開演HH:MM」へ。変換規則の正本は
     GAS側 kgNormalizeTimeLabel_ と同一に保つ */
function normalizeTimeLabel(s) {
    if (!s) return s;
    var t = String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/：/g, ':');
    t = t.replace(/開場(時間|時刻)/g, '開場').replace(/開演(時間|時刻)/g, '開演').replace(/終演(時間|時刻)/g, '終演');
    t = t.replace(/OPEN(?=\s*\d{1,2}:\d{2})/gi, '開場').replace(/START(?=\s*\d{1,2}:\d{2})/gi, '開演')
         .replace(/CLOSE(?=\s*\d{1,2}:\d{2})/gi, '終演').replace(/END(?=\s*\d{1,2}:\d{2})/gi, '終演');
    t = t.replace(/\bOP(?=\s*\d{1,2}:\d{2})/gi, '開場').replace(/\bST(?=\s*\d{1,2}:\d{2})/gi, '開演');
    var segRe = /(開場|開演|終演)\s*:?\s*(\d{1,2}):(\d{2})|(\d{1,2}):(\d{2})\s*:?\s*(開場|開演|終演)/g;
    var segs = [], m;
    while ((m = segRe.exec(t))) {
      if (m[1]) segs.push({ label: m[1], time: ('0' + (+m[2])).slice(-2) + ':' + m[3] });
      else segs.push({ label: m[6], time: ('0' + (+m[4])).slice(-2) + ':' + m[5] });
    }
    if (segs.length) {
      var seen = {}, distinct = true;
      segs.forEach(function (sg) { if (seen[sg.label]) distinct = false; seen[sg.label] = true; });
      var restRaw = t.replace(segRe, '');
      var prefix = '';
      var pm = restRaw.match(/^\s*(各日|両日|全日|毎日)\s*[／\/、・]?\s*/);
      if (pm) { prefix = pm[1]; restRaw = restRaw.slice(pm[0].length); }
      var rest = restRaw.replace(/[0-9]/g, '');
      if (distinct && !/\d{1,2}:\d{2}/.test(restRaw) && !/[ぁ-んァ-ヶ一-龥A-Za-z〜～]/.test(rest)) {
        var order = { '開場': 0, '開演': 1, '終演': 2 };
        segs.sort(function (a, b) { return order[a.label] - order[b.label]; });
        var core = segs.map(function (sg) { return sg.label + sg.time; }).join(' ');
        return prefix ? prefix + ' ' + core : core;
      }
    }
    return t;
  }
  function commaNum(n) { return String(parseInt(String(n).replace(/,/g, ''), 10)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function normalizePriceText(s){
    if(!s) return s;
    var t=String(s).trim();
    if(!t) return t;
    /* 整えるのは前売り・当日と円表記だけ（Kota 2026-12-10訂正）。
       ／やスペースは足さず、区分・注記・並びは手入力のまま残す */
    t=t.replace(/[Ａ-Ｚａ-ｚ０-９]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-0xFEE0);})
       .replace(/￥/g,'¥').replace(/，/g,',');
    t=t.replace(/(^|[^A-Za-z])(?:ADVANCE\s*TICKET|ADVANCE|ADV|アドバンス|前売り券|前売券|前売り料金|前売料金|前売)(?=\s*[:：.]?\s*(?:¥\s*)?[0-9])/gi,'$1前売り');
    t=t.replace(/(^|[^A-Za-z])(?:DOOR\s*TICKET|DOOR|当日券料金|当日料金|当日券)(?=\s*[:：.]?\s*(?:¥\s*)?[0-9])/gi,'$1当日');
    t=t.replace(/¥\s*([0-9][0-9,]*)\s*円?/g,function(_,n){return commaNum(n)+'円';});
    t=t.replace(/([0-9][0-9,]*)\s*(?:yen|YEN|Yen)\s*円?/g,function(_,n){return commaNum(n)+'円';});
    t=t.replace(/([0-9][0-9,]*)\s*円/g,function(_,n){return commaNum(n)+'円';});
    t=t.replace(/(前売り|当日)\s*[:：.]?\s*(?=[0-9][0-9,]*円)/g,'$1');
    var cats='(?:(?:女性|男性|学生|一般)(?:・(?:女性|男性|学生|一般))+|VIP|VVIP|S席|A席|B席|C席|指定席|自由席|立見席|立見|優先入場|優先|前方エリア|前方|一般|通常|女性|男性|学生|大学生|高校生|中学生|小学生|未就学児|キッズ|大人|小人|子ども|子供|シニア|会員|非会員|配信|アーカイブ)';
    t=t.replace(new RegExp('('+cats+')\\s+(?=(?:前売り|当日)?[0-9][0-9,]*円)','gi'),'$1');
    /* 前売り・当日の前は区切りなし。女性・学生・一般などの区分の前だけ
       半角スペースで分ける（Kota 2026-12-10） */
    t=t.replace(/\s*[／/]\s*(?=(?:前売り|当日))/g,'');
    t=t.replace(new RegExp('\\s*[／/]\\s*(?='+cats+')','gi'),' ');
    t=t.replace(new RegExp('(円|無料)\\s*(?='+cats+')','gi'),'$1 ');
    t=t.replace(new RegExp('(円|無料)\\s*(?=(?:前売り|当日))','g'),'$1 ');
    t=t.replace(new RegExp('(円|無料)\\s+(?=（)','g'),'$1');
    return t.trim();
  }
  (function () {
    var btn = $('ke-price-fix');
    if (btn) btn.onclick = function () {
      var el = $('ke-price'); var v = normalizePriceText(el.value);
      if (v !== el.value) { el.value = v; status('料金の表記を整えました。'); }
      else status('料金の表記はすでに整っています。');
      updatePcAuto(); scheduleDraftSave();
    };
    [['ke-price-door500', 500], ['ke-price-door1000', 1000]].forEach(function (pair) {
      var db = $(pair[0]);
      if (db) db.onclick = function () {
        var el = $('ke-price');
        var res = keApplyDoorPricePlus(el.value, pair[1]);
        if (res.ok) { el.value = res.value; status('当日料金を入れました。'); updatePcAuto(); scheduleDraftSave(); }
        else status(res.message);
      };
    });
  })();

  /* ===== 当日料金ヘルパー（区分対応） =====
     VIP・女性・学生・優先などの区分ごとに当日料金を入れる。
     配信・別途料金は対象にせず、読み切れない料金は触らない */
  function keGroupYen(n){return String(n).replace(/\B(?=(?:\d{3})+(?!\d))/g,',');}
  function keApplyDoorPricePlus(price,plus){
    var t=normalizePriceText(String(price||''));
    if(!t) return {ok:false,message:'料金が未入力のため、当日料金は入力しませんでした。'};
    if(/[0-9][0-9,]*円\s*[〜～-]\s*[0-9]/.test(t)) return {ok:false,message:'料金が範囲表記のため、当日料金は入力しませんでした。料金は変更していません。'};
    /* 区分ごとに当日料金を入れる。／やスペースは足さず、
       既にある当日は金額だけ置き換える（当日+500円表記も絶対額へ） */
    var catSrc='((?:女性|男性|学生|一般)(?:・(?:女性|男性|学生|一般))+|VIP|VVIP|S席|A席|B席|C席|指定席|自由席|立見席|立見|優先入場|優先|前方エリア|前方|一般|通常|女性|男性|学生|大学生|高校生|中学生|小学生|未就学児|キッズ|大人|小人|子ども|子供|シニア|会員|非会員|配信|アーカイブ)?';
    var re=new RegExp(catSrc+'(?:料金)?(前売り|当日)?\\+?([0-9][0-9,]*)円','gi');
    var toks=[],m;
    while((m=re.exec(t))){
      var amtAt=m.index+m[0].lastIndexOf(m[3]);
      if(t.charAt(amtAt-1)==='+') amtAt--;
      toks.push({start:m.index,end:m.index+m[0].length,cat:(m[1]||''),timing:(m[2]||''),amount:Number(String(m[3]).replace(/,/g,'')),amtStart:amtAt,amtEnd:m.index+m[0].lastIndexOf(m[3])+m[3].length,noteOnly:/(別途|ドリンク代?|入園料)$/.test(t.slice(Math.max(0,m.index-8),m.index))});
    }
    function keyOf(cat){ return (!cat || cat==='一般' || cat==='通常') ? '' : cat; }
    var bases=toks.filter(function(x){return x.timing!=='当日' && x.amount>0 && !x.noteOnly && !/(配信|アーカイブ)/.test(x.cat);});
    if(!bases.length) return {ok:false,message:'前売り・区分料金の金額が読み取れなかったため、当日料金は入力しませんでした。'};
    var doors=toks.filter(function(x){return x.timing==='当日';});
    doors.forEach(function(d){
      if(keyOf(d.cat)){ d.key=keyOf(d.cat); return; }
      var prev=null;
      bases.forEach(function(b){ if(b.start<d.start) prev=b; });
      d.key=prev?keyOf(prev.cat):'';
    });
    var edits=[];
    for(var i=0;i<bases.length;i++){
      var base=bases[i],key=keyOf(base.cat);
      if(bases.filter(function(x){return keyOf(x.cat)===key;}).length>1){
        return {ok:false,message:'同じ区分の料金が複数あるため、当日料金は入力しませんでした。料金は変更していません。'};
      }
      var amountText=keGroupYen(base.amount+plus);
      var door=null;
      doors.forEach(function(d){ if(d.key===key) door=d; });
      if(door) edits.push({start:door.amtStart,end:door.amtEnd,text:amountText});
      else edits.push({start:base.end,end:base.end,text:(base.cat?' '+base.cat:'')+'当日'+amountText+'円'});
    }
    edits.sort(function(a,b){return b.start-a.start;}).forEach(function(e){
      t=t.slice(0,e.start)+e.text+t.slice(e.end);
    });
    return {ok:true,value:t};
  }

  /* ---------- テキスト貼り付け取り込み ---------- */
  $('ke-paste-btn').onclick = function () {
    var text = $('ke-paste').value;
    if (!text.trim()) { status('貼り付け欄が空です。'); return; }
    showCandidates(parseImportText(text), 'テキスト貼り付け');
  };
  /* ---------- 表示データに無い項目の保持（修正で未変更なら payload から除く） ---------- */
  var unloadedSnapshot = null;
  function unloadedState() {
    return {
      venues: lines('ke-venues').join('\n'), subCategories: lines('ke-subcategories').join('\n'),
      organizerWeb: $('ke-orgweb').value.trim(), organizerX: $('ke-orgx').value.trim(), organizerInstagram: $('ke-orgig').value.trim(),
      collabCafe: $('ke-collab').checked, detailsClosed: $('ke-closed').checked,
      sourceType: $('ke-source').value, photoNote: $('ke-photonote').value.trim(), notes: $('ke-notes').value.trim()
    };
  }
  /* ---------- タイムテーブル行の判別（表示側 descRowParts と同じ規則） ----------
     [時刻,内容] / [ラベル,時刻]（id 1 の実形式）/ [ラベル+時刻,内容] /
     {time,act} などのオブジェクト行 / 文字列行を判別して正しい列へ入れる */
  var TT_LABELS = ['開場', '開演', '終演', '物販', '特典会'];
  function ttFromDescRow(r) {
    if (r == null) return { time: '', stage: '', label: '', text: '' };
    if (typeof r === 'string') {
      var am = r.match(/act['"]?\s*[:：]\s*['"]([^'"]*)['"]/);
      var tm = r.match(/(?:time|時刻)['"]?\s*[:：]\s*['"]?(\d{1,2}[:：]\d{2})/);
      if (am || tm) return { time: tm ? tm[1].replace('：', ':') : '', stage: '', label: '', text: am ? am[1] : r };
      return { time: '', stage: '', label: '', text: r };
    }
    if (Array.isArray(r)) {
      var cells = r.map(function (c) { return c == null ? '' : String(c).trim(); });
      var c0 = cells[0] || '', c1 = cells[1] || '', rest = cells.slice(2).filter(Boolean).join(' ');
      var pm = c1.match(/^【(物販：[^】]*|物販|[^】]+)】\s*(.*)$/);
      var pstage = '';
      if (pm) { pstage = pm[1]; c1 = pm[2] || ''; }
      var isTime = function (x) { return /^\d{1,2}[:：]\d{2}/.test(x); };
      if (TT_LABELS.indexOf(c0) >= 0) {
        if (isTime(c1)) return { time: c1.replace('：', ':'), stage: pstage, label: c0, text: rest };
        return { time: '', stage: pstage, label: c0, text: [c1, rest].filter(Boolean).join(' ') };
      }
      var cm = c0.match(/^(開場|開演|終演|物販|特典会)\s*(\d{1,2}[:：]\d{2})/);
      if (cm) return { time: cm[2].replace('：', ':'), stage: pstage, label: cm[1], text: [c1, rest].filter(Boolean).join(' ') };
      return { time: c0, stage: pstage, label: '', text: [c1, rest].filter(Boolean).join(' ') };
    }
    return { time: String(r.time || ''), stage: String(r.stage || ''), label: String(r.label || ''), text: String(r.act || r.text || r.performer || r.content || '') };
  }
  /* ---------- 修正：現在の内容を読み込む ---------- */
  function minToTime(m) {
    if (m == null || m === '') return '';
    return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
  }
  function loadTarget() {
    var id = $('ke-target').value.trim();
    if (!id) { status('対象イベントIDを入れてください。'); return; }
    var normId = function (v) { return String(v == null ? '' : v).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/\s+/g, ''); };
    var want = normId(id), ev = null;
    if (window.KGEditorBridge) { ev = window.KGEditorBridge.getById(want); }
    if (!ev && window.allEvents) {
      for (var i = 0; i < window.allEvents.length; i++) { if (normId(window.allEvents[i].id) === want) { ev = window.allEvents[i]; break; } }
    }
    if (!ev) {
      var loaded = window.KGEditorBridge ? window.KGEditorBridge.count() : 0;
      status(loaded ? 'このサイトが表示中のデータに、そのIDのイベントが見つかりませんでした。' : 'イベントデータの読み込みが終わっていません。件数が表示されてからお試しください。');
      return false;
    }
    if (!keGuardOverwrite('読み込み')) return false;
    /* 詳細（タイムテーブル含む）未読込のまま開くと項目が空に見え、保存で
       消す事故になる。詳細結合が終わるまで待ってから読み込む（2026-12-21）。 */
    if (!ev.description && window.KGEditorBridge && window.KGEditorBridge.detailsReady && !window.KGEditorBridge.detailsReady() && !(window.KGEditorBridge.detailsFailed && window.KGEditorBridge.detailsFailed())) {
      status('詳細・タイムテーブルを読み込み中です。読み込み終わり次第、自動で開きます。');
      var waitTries = 0;
      var waitTimer = setInterval(function () {
        waitTries++;
        if ((window.KGEditorBridge.detailsReady && window.KGEditorBridge.detailsReady()) || waitTries > 60) { clearInterval(waitTimer); loadTarget(); }
      }, 500);
      return false;
    }
    $('ke-kind').value = 'edit';
    $('ke-title').value = ev.title || '';
    $('ke-date').value = ev.date || '';
    $('ke-dateend').value = ev.dateEnd || '';
    keDateCheck();
    $('ke-time').value = ev.timeLabel || '';
    $('ke-start').value = minToTime(ev.startMin);
    $('ke-end').value = minToTime(ev.endMin);
    keEndAutoValue = ''; keStartAutoValue = '';
    $('ke-venue').value = ev.venue || '';
    lastResolvedVenue = resolveVenueKey(ev.venue || '') || (ev.venue || '');
    $('ke-venuespace').value = ev.venueSpaceNote || '';
    $('ke-pref').value = ev.prefecture || '';
    $('ke-area').value = ev.area || '';
    $('ke-category').value = ev.category || '';
    setLines('ke-categories', (ev.categories || []).filter(function (c) { return String(c).trim() !== String(ev.category || '').trim(); }));
    $('ke-price').value = ev.price || '';
    $('ke-isfree').checked = !!ev.isFree;
    updatePcAuto();
    if (typeof ev.detailsTba === 'boolean') { keTbaKnown = true; $('ke-tba').checked = ev.detailsTba; } else { keTbaKnown = false; $('ke-tba').checked = false; }
    if (typeof ev.detailsClosed === 'boolean') { keClosedKnown = true; $('ke-closed').checked = ev.detailsClosed; } else { keClosedKnown = false; $('ke-closed').checked = false; }
    setLines('ke-subcategories', ev.subCategories || []);
    $('ke-collab').checked = !!ev.collabCafe;
    $('ke-source').value = ev.sourceType || 'primary';
    $('ke-photonote').value = ev.photoNote || '';
    $('ke-notes').value = ev.notes || '';
    $('ke-orgweb').value = ev.organizerWeb || '';
    $('ke-orgx').value = ev.organizerX || '';
    $('ke-orgig').value = ev.organizerInstagram || '';
    $('ke-next-title').value = ev.title || ''; $('ke-next-venue').value = ev.venue || '';
    $('ke-next-date').value = ''; $('ke-next-dateend').value = ''; $('ke-next-image').value = ''; $('ke-next-inherit').checked = false;
    loadedEventId = String(ev.id); ttTouched = false; noteTouched = false;
    /* 編集開始時点の土台（競合判定用）。送信後にシート側でも同じ項目が
       変わっていたら、古い送信で上書きしないための基準 */
    keLoadedBase = (function(){
      var pf = ev.performers;
      if (Array.isArray(pf)) pf = pf.join('、');
      var cats = ev.categories;
      if (Array.isArray(cats)) cats = [ev.category || ''].concat(cats).filter(Boolean).join('、');
      return {
        title: ev.title || '', date: ev.date || '', dateEnd: ev.dateEnd || '',
        timeLabel: ev.timeLabel || '', startMin: ev.startMin, endMin: ev.endMin,
        venue: ev.venue || '', venueSpaceNote: ev.venueSpaceNote || ev.sheetVs || '',
        area: ev.area || '', prefecture: ev.prefecture || '',
        category: ev.category || '', categories: cats || '',
        price: ev.price || '', performers: pf || '', performersNone: !!ev.performersNone,
        description: ev.description || '',
        appearingMembers: ev.appearingMembers || '', absentMembers: ev.absentMembers || '',
        cancelledPerformers: ev.cancelledPerformers || '',
        linkWeb: ev.linkWeb || '', linkTicket: ev.linkTicket || '', linkX: ev.linkX || '',
        linkInstagram: ev.linkInstagram || '', linkEventPage: ev.linkEventPage || '',
        organizerName: ev.organizerName || '', notes: ev.notes || '',
        organizerWeb: ev.organizerWeb || '', organizerX: ev.organizerX || '', organizerInstagram: ev.organizerInstagram || '',
        subCategories: (ev.subCategories || []).slice(), collabCafe: !!ev.collabCafe,
        sourceType: ev.sourceType || '', photoNote: ev.photoNote || '',
        viewingOptions: (ev.viewingOptions || []).slice(),
        relatedEventIds: (ev.relatedIds || []).map(String),
        venues: (ev.venuesList || []).filter(function (v) { return v !== (ev.venue || ''); }),
        ticketLinks: (ev.ticketLinks || []).map(function (u) { var up = String(u); var li = up.indexOf('|'); return (li > 0 && /^https?:\/\//i.test(up.slice(li + 1))) ? up.slice(li + 1).trim() : up; }).filter(function (u) { return u && u !== (ev.linkTicket || ''); }),
        imageUrl: ev.imageUrl || '',
        imageUrls: (ev.imageUrls && ev.imageUrls.length) ? ev.imageUrls.slice() : (ev.imageUrl ? [ev.imageUrl] : [])
      };
    })();
    var perfs = ev.performers;
    if (typeof perfs === 'string') perfs = perfs ? perfs.split(/[、,]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
    setLines('ke-performers', perfs || []);
    $('ke-perf-none').checked = !!ev.performersNone;
    applyPerfNoneLock();
    $('ke-appearing').value = ev.appearingMembers || '';
    $('ke-absent').value = ev.absentMembers || '';
    $('ke-cancelled').value = ev.cancelledPerformers || '';
    var note = '';
    var loadStages = null;
    try {
      var dj = JSON.parse(ev.description || '');
      note = dj.note || '';
      if (dj.stages && dj.stages.length) {
        loadStages = dj.stages.map(function (st) {
          return { name: st.name || '', venue: st.venue || '', kind: st.kind === 'merch' ? 'merch' : 'stage', rows: (st.rows || []).map(function (r) { return Array.isArray(r) ? { time: r[0] || '', act: r[1] || '' } : { time: (r && r.time) || '', act: (r && (r.act || r.text)) || '' }; }) };
        });
      } else if (dj.rows && dj.rows.length) {
        loadStages = ttStagesFromRows(dj.rows.map(function (r) { return ttFromDescRow(r); }));
      }
    } catch (_) { note = ev.description || ''; }
    ttWriteStages(loadStages || []);
    $('ke-desc').value = note;
    $('ke-organizer').value = ev.organizerName || '';
    $('ke-linkweb').value = ev.linkWeb || '';
    $('ke-ticket').value = ev.linkTicket || '';
    setLines('ke-tickets', (ev.ticketLinks || []).filter(function (u) {
      if (!u) return false;
      var up = String(u); var li = up.indexOf('|');
      var url = (li > 0 && /^https?:\/\//i.test(up.slice(li + 1))) ? up.slice(li + 1).trim() : up;
      return url !== (ev.linkTicket || '');
    }));
    buildTicketRows();
    var vopts = ev.viewingOptions || [];
    $('ke-view-live').checked = vopts.indexOf('liveViewing') >= 0;
    $('ke-view-delayed').checked = vopts.indexOf('delayedViewing') >= 0;
    $('ke-view-paid').checked = vopts.indexOf('paidStreaming') >= 0 || vopts.indexOf('paidStream') >= 0;
    $('ke-view-free').checked = vopts.indexOf('freeStreaming') >= 0 || vopts.indexOf('freeStream') >= 0;
    setLines('ke-venues', (ev.venuesList || []).filter(function (v) { return v !== (ev.venue || ''); }));
    buildVenueRows();
    $('ke-linkx').value = ev.linkX || '';
    $('ke-linkig').value = ev.linkInstagram || '';
    $('ke-linkeventpage').value = ev.linkEventPage || '';
    setLines('ke-images', (ev.imageUrls && ev.imageUrls.length) ? ev.imageUrls : (ev.imageUrl ? [ev.imageUrl] : []));
    imagesTouched = false;
    /* 特殊URL（data:/blob:/上限超）で保存された画像が混ざっていたら、
       URL欄から外して添付画像へ移す（2026-12-30 Kota報告: 文字数
       オーバーのURLで保存され並び替え・保存が壊れる）。data: は
       保存時に公開URL化され、並び替えもできるようになる */
    if (typeof keExtractSpecialImageUrls === 'function') keExtractSpecialImageUrls();
    $('ke-related').value = (ev.relatedIds || []).join(', ');
    renderRelChips();
    imgPreview();
    unloadedSnapshot = unloadedState();
    syncChipsFromFields(); openFilledSections();
    if (typeof keWikiRefreshSource === 'function') keWikiRefreshSource();
    status('読み込みました。直す箇所だけ変更して送信してください。このサイトの表示データに無い項目は、変更していなければガイド側の既存値が保持されます。');
    var rs0 = keRoleScope();
    if (rs0) {
      var lp = ev.performers;
      if (typeof lp === 'string') lp = lp ? lp.split(/[、,\n]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
      if (!keRoleLinked(rs0, lp || [], ev.organizerName || '', ev.venue || '')) status(keRoleBlockMsg(rs0, false) + '読み込むことはできますが、送信はできません。');
    }
    keDirty = false;
    return true;
  }
  $('ke-load').onclick = loadTarget;
  /* タイトル検索ピッカー: 候補をタップすると ID が入り、そのまま読み込む */
  var pickQ = $('ke-pick-q'), pickList = $('ke-pick-list');
  if (pickQ && pickList) {
    pickQ.addEventListener('input', function () {
      var q = pickQ.value.trim();
      pickList.innerHTML = '';
      if (!q || !window.KGEditorBridge || !window.KGEditorBridge.findByTitle) return;
      var hits = window.KGEditorBridge.findByTitle(q, 8);
      hits.forEach(function (h) {
        var b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = 'display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px;font-size:14px';
        b.textContent = '「' + h.title + '」 ' + (h.date || '') + (h.venue ? ' ＠ ' + h.venue : '') + '（ID ' + h.id + '）';
        b.onclick = function () { $('ke-target').value = String(h.id); pickList.innerHTML = ''; loadTarget(); };
        pickList.appendChild(b);
      });
      if (!hits.length) pickList.innerHTML = '<p class="mini">タイトルに合うイベントが見つかりませんでした。</p>';
    });
  }
  $('ke-cancel').onclick = function () { dlg.close(); };
  /* ---------- 送信 ---------- */
  function timeToMin(v) {
    if (!v) return null;
    var m = v.match(/(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  /* 反映待ち（v57）: 送信が受付に届いたら、その内容をこの端末だけに保存する。
     サイト本体（index.html）が読み込みのたびにシート由来データへ重ねて表示するので、
     送信した本人の画面では「送信＝即反映」に見える。他の利用者には出ない。
     シート側に同じ内容が現れたら本体側が自動で外す（30日で失効） */
  /* 送信前保持（2026-12-19 保存安定化）: 送信ボタンを押した時点で
     反映待ち（送信箱）へ先に書き、通信断・タブ終了・PWA再起動でも
     内容が消えず、自動再送と読み戻し確認の対象に残る。
     sendState: sending=送信中 / accepted=受付済み / failed=未達（再送対象） */
  function savePending(payload, sendState, sendError) {
    try {
      var key = 'kg_trial_pending_events_v1';
      var list = [];
      try { list = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(list)) list = []; } catch (_) { list = []; }
      var prevEntry = null;
      if (payload.submissionId) list.forEach(function (p) { if (p.payload && p.payload.submissionId === payload.submissionId) prevEntry = p; });
      var descText;
      if (payload.kind === 'edit' && payload.descriptionUnchanged && window.KGEditorBridge && window.KGEditorBridge.getById) {
        var cur = window.KGEditorBridge.getById(payload.targetId);
        descText = cur ? (cur.description || '') : '';
      } else {
        descText = ttBuildDescriptionText(payload.timetableStages || [], payload.description || '');
      }
      var ev = {
        title: payload.title, date: payload.date, dateEnd: payload.dateEnd || '',
        timeLabel: payload.timeLabel || '', startMin: payload.startMin, endMin: payload.endMin,
        venue: payload.venue || '', venueSpaceNote: payload.venueSpaceNote || '',
        area: payload.area || '', prefecture: payload.prefecture || '',
        category: payload.category || '', categories: [payload.category || ''].concat(payload.categories || []).filter(function (c) { return !!c; }).join('、'), subCategories: (payload.subCategories || []).slice(), venues: (payload.venues || []).slice(),
        price: payload.price || '', performers: (payload.performers || []).join('、'), performersNone: !!payload.performersNone,
        description: descText, appearingMembers: payload.appearingMembers || '', absentMembers: payload.absentMembers || '', cancelledPerformers: payload.cancelledPerformers || '', imageUrl: (payload.importImageUrls || [])[0] || '', imageUrls: (payload.importImageUrls || []).slice(), attachedCount: (payload.attachedImages || []).length, baselineImageUrls: (function(){ if(prevEntry && prevEntry.ev && Array.isArray(prevEntry.ev.baselineImageUrls)) return prevEntry.ev.baselineImageUrls; try{ var cur0=(payload.kind==='edit' && window.KGEditorBridge && window.KGEditorBridge.getById)?window.KGEditorBridge.getById(payload.targetId):null; if(!cur0) return []; var bu0=(Array.isArray(cur0.imageUrls)&&cur0.imageUrls.length)?cur0.imageUrls.slice():(cur0.imageUrl?[cur0.imageUrl]:[]); return bu0; }catch(_){ return []; } })(), attachedDataUrls: (function(){ if(Array.isArray(payload._attachedDataUrls)) return payload._attachedDataUrls.slice(); if(prevEntry && prevEntry.ev && Array.isArray(prevEntry.ev.attachedDataUrls)) return prevEntry.ev.attachedDataUrls.slice(); return []; })(), imageCount: (function(){ var seen={}; (payload.importImageUrls || []).forEach(function(u){ if(u) seen[u]=1; }); return Object.keys(seen).length + (payload.attachedImages || []).length; })(), imagesTouched: !!payload.imagesTouched,
        linkWeb: payload.linkWeb || '', linkTicket: payload.linkTicket || '', linkX: payload.linkX || '', linkInstagram: payload.linkInstagram || '', linkEventPage: payload.linkEventPage || '',
        ticketLinks: (payload.ticketLinks || []).slice(), viewingOptions: (payload.viewingOptions || []).slice(), relatedEventIds: (payload.relatedEventIds || []).map(String),
        notes: payload.notes || '', photoNote: payload.photoNote || '',
        organizerName: payload.organizerName || '', organizerWeb: payload.organizerWeb || '', organizerX: payload.organizerX || '', organizerInstagram: payload.organizerInstagram || '', isFree: !!payload.isFree, priceClass: payload.priceClass || ''
      };
      /* 変更項目だけ送信（2026-12-28）: 送らなかった項目は読み込み時の
         土台で補い、反映待ちの仮表示・判定が欠けた姿にならないようにする */
      if (payload._changedOnly && keLoadedBase && String(loadedEventId) === String(payload.targetId || '')) {
        var bf = keLoadedBase;
        if (!ev.title) ev.title = bf.title || '';
        if (!ev.date) ev.date = bf.date || '';
        if (!ev.dateEnd) ev.dateEnd = bf.dateEnd || '';
        if (!ev.timeLabel) { ev.timeLabel = bf.timeLabel || ''; ev.startMin = bf.startMin; ev.endMin = bf.endMin; }
        if (!ev.venue) ev.venue = bf.venue || '';
        if (!ev.venueSpaceNote) ev.venueSpaceNote = bf.venueSpaceNote || '';
        if (!ev.area) ev.area = bf.area || '';
        if (!ev.prefecture) ev.prefecture = bf.prefecture || '';
        if (!ev.category) { ev.category = bf.category || ''; ev.categories = bf.categories || ''; }
        if (!ev.price) ev.price = bf.price || '';
        if (!('performers' in payload)) { ev.performers = bf.performers || ''; ev.performersNone = !!bf.performersNone; }
        if (!ev.organizerName) ev.organizerName = bf.organizerName || '';
        if (!ev.notes) ev.notes = bf.notes || '';
        ['linkWeb','linkTicket','linkX','linkInstagram','linkEventPage','appearingMembers','absentMembers','cancelledPerformers'].forEach(function (k) { if (!ev[k]) ev[k] = bf[k] || ''; });
        if (!ev.imageUrls.length && !payload.imagesTouched) { ev.imageUrls = (bf.imageUrls || []).slice(); ev.imageUrl = bf.imageUrl || ''; ev.imageCount = ev.imageUrls.length; }
        if (!ev.ticketLinks.length) ev.ticketLinks = (bf.ticketLinks || []).slice();
        if (!ev.viewingOptions.length) ev.viewingOptions = (bf.viewingOptions || []).slice();
        if (!ev.relatedEventIds.length) ev.relatedEventIds = (bf.relatedEventIds || []).slice();
      }
      var storedPayload = {};
      Object.keys(payload).forEach(function (k) { if (k !== 'idToken' && k !== 'attachedImages' && k !== '_attachedDataUrls') storedPayload[k] = payload[k]; });
      /* 添付画像も再送できるよう保持する（従来は捨てていたため、未達時の
         自動再送で画像だけ消えた）。端末容量を守るため合計約900KBまで（不足時は画像だけ外して本文を残す） */
      if (payload.attachedImages && payload.attachedImages.length) {
        var keptImgs = [], imgBytes = 0;
        payload.attachedImages.forEach(function (im) {
          var b = (im && (im.smallB64 || im.b64)) || '';
          if (b && imgBytes + b.length <= 900000) { keptImgs.push({ name: im.name, mime: im.smallB64 ? 'image/jpeg' : im.mime, b64: b }); imgBytes += b.length; }
        });
        if (keptImgs.length) storedPayload.attachedImages = keptImgs;
        if (keptImgs.length < payload.attachedImages.length) storedPayload.attachNote = '添付画像' + payload.attachedImages.length + '枚中' + keptImgs.length + '枚だけ再送用に保持（端末容量上限）';
      }
      var entryTs = prevEntry ? (prevEntry.ts || Date.now()) : Date.now();
      var entryExtra = { sendState: sendState || 'accepted', sendError: sendError || '', updatedAt: Date.now() };
      /* 反映待ちと下書きの対応（2026-12-19 Kota指示）: どの下書きから
         送ったかを保持し、反映確認後にその下書きだけを消せるようにする */
      try { entryExtra.draftKey = keDraftKeyOf(collectFormState()); } catch (_) {}
      if (!entryExtra.draftKey && prevEntry && prevEntry.draftKey) entryExtra.draftKey = prevEntry.draftKey;
      /* GAS応答の掲載ID・確定フラグを保持し、反映確認や別タブ表示で段階を明示する */
      if (sendState === 'accepted' && window.__kgLastSend) {
        var rids = [];
        if (window.__kgLastSend.id) rids.push(String(window.__kgLastSend.id));
        (window.__kgLastSend.ids || []).forEach(function (x) { if (x != null && String(x)) rids.push(String(x)); });
        if (rids.length) entryExtra.resultIds = rids;
        entryExtra.gatewayConfirmed = !!(window.__kgLastSend.ok && !window.__kgLastSend.uncertain);
        entryExtra.sendUncertain = !!window.__kgLastSend.uncertain;
      }
      if (!entryExtra.resultIds && prevEntry && prevEntry.resultIds) entryExtra.resultIds = prevEntry.resultIds;
      if (prevEntry && prevEntry.baseEv) entryExtra.baseEv = prevEntry.baseEv;
      else if (payload.kind === 'edit' && keLoadedBase && String(loadedEventId) === String(payload.targetId || '')) entryExtra.baseEv = keLoadedBase;
      if (prevEntry) { entryExtra.resendCount = prevEntry.resendCount || 0; entryExtra.lastResendAt = prevEntry.lastResendAt || 0; if (prevEntry.listHidden) { entryExtra.listHidden = true; entryExtra.listHiddenAt = prevEntry.listHiddenAt || 0; } }
      /* 同一送信・同一公演の反映待ちは1件に統合（連打・再送で多重表示しない） */
      if (payload.submissionId) list = list.filter(function (p) { return !(p.payload && p.payload.submissionId === payload.submissionId); });
      if (payload.kind === 'edit' && payload.targetId) {
        list = list.filter(function (p) { return !(p.kind === 'edit' && String(p.targetId) === String(payload.targetId)); });
        list.push(Object.assign({ kind: 'edit', targetId: String(payload.targetId), ts: entryTs, ev: ev, payload: storedPayload }, entryExtra));
      } else {
        list = list.filter(function (p) { return !(p.kind === 'new' && p.ev && p.ev.title === ev.title && p.ev.date === ev.date && p.ev.venue === ev.venue && (p.ev.timeLabel || '') === (ev.timeLabel || '')); });
        list.push(Object.assign({ kind: 'new', ts: entryTs, ev: ev, payload: storedPayload }, entryExtra));
      }
      keWritePendings(list);
      window.dispatchEvent(new CustomEvent('kg:pending-change'));
    } catch (_) {}
  }
  /* 送信箱の書き込み（2026-12-19）: 端末容量不足で書き込み自体が落ちると
     送信内容ごと消える。添付画像を古い順に外して再試行し、本文は必ず残す */
  function keWritePendings(list) {
    var key = 'kg_trial_pending_events_v1';
    function tryWrite(l) {
      try {
        if (window.kgSavePendings) { var r = window.kgSavePendings(l); if (r === false) return false; }
        else localStorage.setItem(key, JSON.stringify(l));
        /* kgSavePendings は容量不足でも例外を出さないため読み戻して確かめる */
        var back = localStorage.getItem(key);
        return back === JSON.stringify(l);
      } catch (_) { return false; }
    }
    if (tryWrite(list)) return true;
    var slim = JSON.parse(JSON.stringify(list));
    for (var i = 0; i < slim.length; i++) {
      if (slim[i].payload && slim[i].payload.attachedImages) {
        slim[i].payload.attachNote = '端末容量不足のため添付画像は再送用に保持できませんでした';
        delete slim[i].payload.attachedImages;
        if (tryWrite(slim)) return true;
      }
    }
    return tryWrite(slim);
  }
  /* 削除・次回登録・複製・分割も送信前に保持する（2026-12-19）。
     表示用の仮表示は作らず、反映待ち一覧と自動再送の対象にだけする */
  function savePendingGeneric(payload, evInfo, sendState, sendError) {
    try {
      var key = 'kg_trial_pending_events_v1';
      var list = [];
      try { list = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(list)) list = []; } catch (_) { list = []; }
      var prevEntry = null;
      if (payload.submissionId) list.forEach(function (p) { if (p.payload && p.payload.submissionId === payload.submissionId) prevEntry = p; });
      if (payload.submissionId) list = list.filter(function (p) { return !(p.payload && p.payload.submissionId === payload.submissionId); });
      var storedPayload = {};
      Object.keys(payload).forEach(function (k) { if (k !== 'idToken') storedPayload[k] = payload[k]; });
      var entry = { kind: payload.kind, targetId: String(payload.targetId || payload.baseTargetId || ''), ts: prevEntry ? (prevEntry.ts || Date.now()) : Date.now(), ev: evInfo || {}, payload: storedPayload, sendState: sendState || 'accepted', sendError: sendError || '', updatedAt: Date.now() };
      if (sendState === 'accepted' && window.__kgLastSend) {
        var rids2 = [];
        if (window.__kgLastSend.id) rids2.push(String(window.__kgLastSend.id));
        (window.__kgLastSend.ids || []).forEach(function (x) { if (x != null && String(x)) rids2.push(String(x)); });
        if (rids2.length) entry.resultIds = rids2;
      }
      if (!entry.resultIds && prevEntry && prevEntry.resultIds) entry.resultIds = prevEntry.resultIds;
      if (prevEntry) { entry.resendCount = prevEntry.resendCount || 0; entry.lastResendAt = prevEntry.lastResendAt || 0; }
      list.push(entry);
      keWritePendings(list);
      window.dispatchEvent(new CustomEvent('kg:pending-change'));
    } catch (_) {}
  }
  /* 送信の実経路（2026-12-09 仕組み変更）: editor-config.js の共通経路
     KGSendPayload に委譲する。ゲートウェイ設定済みなら直接送信で即時反映
     （結果と新規IDが返る）、未設定の間だけ Google フォーム経路（予備）。
     戻り値は従来どおり真偽（uncertain=適用済みの可能性あり、も真として
     呼び出し側の反映確認に委ねる）。直近の結果は window.__kgLastSend に残す */
  async function kgSendPayload(payload, ctl) {
    var res = await window.KGSendPayload(payload, ctl);
    window.__kgLastSend = res;
    var okSend = !!(res && (res.ok || res.uncertain));
    if (okSend) { try { if (window.kgAfterOwnSave) window.kgAfterOwnSave(); } catch (_) {} }
    return okSend;
  }
  function currentSubmitter() {
    var submitter = '未ログイン';
    try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) submitter = 'admin'; } catch (_) {}
    if (submitter === '未ログイン') { try { if (localStorage.getItem('kg_guest_mode_v1') === '1') submitter = 'guest'; } catch (_) {} }
    if (submitter === '未ログイン') { try { if (!window.kgPreviewPublic || !window.kgPreviewPublic()) { var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null'); if (s && s.acct) submitter = 'member:' + s.acct.slice(0, 12); } } catch (_) {} }
    return submitter;
  }
  /* 役割アカウント（アーティスト・主催者・会場）の更新範囲（2026-12-09、Kota決定）:
     編集できるのは本人が関係するイベントだけ（アーティスト=出演する公演、
     主催者=主催する公演、会場=自分の会場で開かれる公演）。新規登録も
     アカウントの紐づけ先と関係する公演だけ。管理者と通常会員は対象外
     （通常会員は従来どおり自動適用されない）。GAS側でも同じ判定をする。 */
  function keRoleScope() {
    try { if (window.kgPreviewPublic && window.kgPreviewPublic()) return null; } catch (_) {}
    try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) return null; } catch (_) {}
    try {
      var s = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null');
      if (s && s.role && s.linkName && ['artist', 'organizer', 'venue'].indexOf(s.role) >= 0) return { role: s.role, linkName: String(s.linkName) };
    } catch (_) {}
    return null;
  }
  function keNameEq(a, b) { return String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, ''); }
  function keRoleLinked(scope, perfNames, organizerName, venueName) {
    var link = scope.linkName;
    if (scope.role === 'venue') return keNameEq(venueName, link);
    if (scope.role === 'organizer') return keNameEq(organizerName, link);
    var names = (perfNames || []).map(function (x) { return String(x || ''); });
    for (var i = 0; i < names.length; i++) { if (keNameEq(names[i], link)) return true; }
    var B = window.KGEditorBridge;
    if (B && B.getArtistProfile) {
      try {
        var own = B.getArtistProfile(link);
        var aliases = (own && own.profile && own.profile.al) || [];
        var hitAlias = function (n) { return aliases.some(function (a) { return keNameEq(a, n); }); };
        for (var j = 0; j < names.length; j++) {
          if (hitAlias(names[j])) return true;
          var gp = B.getArtistProfile(names[j]);
          var mem = (gp && gp.profile && gp.profile.m) || [];
          if (mem.some(function (mb) { return keNameEq(mb.n, link) || hitAlias(mb.n); })) return true;
        }
      } catch (_) {}
    }
    return false;
  }
  function keRoleBlockMsg(scope, isNew) {
    var what = scope.role === 'artist' ? 'が出演する' : scope.role === 'organizer' ? 'が主催する' : 'で開催される';
    var kindJa = scope.role === 'artist' ? 'アーティスト' : scope.role === 'organizer' ? '主催者' : '会場';
    return 'このアカウント（' + kindJa + '：' + scope.linkName + '）で' + (isNew ? '登録' : '編集') + 'できるのは、' + scope.linkName + what + 'イベントだけです。関係のないイベントは' + (isNew ? '登録' : '編集') + 'できません。';
  }
  /* フォーム経路には容量上限があり（実測: 送信データ約36KBは可、約51KBは
     Google側で拒否）、超えるとイベント自体の送信まで届かなくなる。
     添付画像は上限に収まる分だけ同梱する。元の画質で入らない画像は、
     添付時に作っておいた縮小版（im.small）で送る——送れないより、
     画質を落としてでも保存する方がよいという判断（2026-12-09）。
     ゲートウェイ接続後は元の画質のまま送れるため縮小版は使わない */
  var ATTACH_JSON_BUDGET = 32000;
  function fitAttachImages(list) {
    var inL = [], outL = [], shrunk = 0;
    (list || []).forEach(function (im) {
      if (inL.length >= 3) { outL.push(im); return; }
      var trial = buildEventPayload(inL.concat([im]));
      if (JSON.stringify(trial).length <= ATTACH_JSON_BUDGET) { inL.push(im); return; }
      if (im.small) {
        var sm = { name: im.name, mime: 'image/jpeg', b64: im.small.b64, dataUrl: im.small.dataUrl, shrunk: true };
        var trial2 = buildEventPayload(inL.concat([sm]));
        if (JSON.stringify(trial2).length <= ATTACH_JSON_BUDGET) { inL.push(sm); shrunk++; return; }
      }
      outL.push(im);
    });
    return { in: inL, out: outL, shrunk: shrunk };
  }
  /* フォーム全体から送信ペイロードを組み立てる（保存・次回簡易登録で共用）。
     関連イベントは自分自身・重複を除き最大50件にそろえる */
  /* 会場補足の整形（2026-12-18 Kota指示）: 住所・電話番号・アクセスは
     会場補足に入れない。スペース・階だけ残す。別会場は追加会場へ。 */
  function cleanVenueSpaceNote(v) {
    var s = String(v || '').trim().replace(/[\s　]+/g, ' ');
    var addr = /(大阪府|京都府|兵庫県|滋賀県|奈良県|和歌山県|大阪市|京都市|神戸市|堺市|東大阪市|豊中市|吹田市|高槻市|枚方市|八尾市|寝屋川市|尼崎市|西宮市|姫路市|奈良市|和歌山市|大津市|守口市|大阪狭山市|藤井寺市|伊丹市|茨木市|長浜市|大東市|南丹市).{0,20}(区|町|丁目|番地|[-－]\d|\d+[-－]\d+)|\d+丁目|\d+番地|〒\d{3}|0\d{1,4}-\d{2,4}-\d{4}/;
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
  function buildEventPayload(attachFailed) {
    /* 項目追加: 説明文が最後に変わっていれば専用欄を追随させ、専用欄が
       最後なら見出し行へ書き戻す。どちらも手書き見出し行を落とさない */
    if ($('ke-desc').value !== keCatDescSnapshot) keCatSyncFromDesc();
    else {
      var _parsed = keCatParseNote($('ke-desc').value), _differ = false;
      KE_CAT_MAIN_FIELDS.forEach(function (lab, i) { var el = $('ke-catmain-' + i); if (el && el.value.trim() !== _parsed.main[i]) _differ = true; });
      KE_CAT_LP_FIELDS.forEach(function (lab, i) { var el = $('ke-catlp-' + i); if (el && el.value.trim() !== _parsed.lp[i]) _differ = true; });
      if (_differ) keCatSyncToDesc();
    }
    brushVenueInput();
    /* 保存直前の最終確認: タイムテーブルに終了時刻の根拠があって欄が
       空（または自動入力値）なら入れてから送る。手入力は上書きしない */
    ttAutoFillTimes();
    var title = $('ke-title').value.trim(), date = $('ke-date').value;
    /* 日ごとの時刻（v1120）: 終了日・開始・終了が空なら表示文から補う。
       代表時刻は初日の値。手入力済みの値は上書きしない */
    var keDayTimes = parseDayTimesLabel(normalizeTimeLabel($('ke-time').value.trim()), date, $('ke-dateend').value);
    if (keDayTimes.length >= 2) {
      if (!$('ke-dateend').value) $('ke-dateend').value = keDayTimes[keDayTimes.length - 1].date;
      if (!$('ke-start').value) $('ke-start').value = minToTimeStr(keDayTimes[0].startMin);
      if (!$('ke-end').value && keDayTimes[0].endMin != null) $('ke-end').value = minToTimeStr(keDayTimes[0].endMin);
    }
    var priceText = $('ke-price').value.trim();
    var priceClass = judgePriceClass(priceText, $('ke-isfree').checked);
    var selfId = $('ke-kind').value === 'edit' ? $('ke-target').value.trim() : '';
    var relIds = relatedIds().filter(function (x, i, arr) { return x !== selfId && arr.indexOf(x) === i; }).slice(0, 50);
    var payload = {
      kind: $('ke-kind').value, targetId: $('ke-target').value.trim(),
      title: title, date: date, dateEnd: $('ke-dateend').value,
      timeLabel: normalizeTimeLabel($('ke-time').value.trim()),
      startMin: timeToMin($('ke-start').value), endMin: timeToMin($('ke-end').value),
      venue: $('ke-venue').value.trim(), venues: lines('ke-venues').map(function (v) { return resolveVenueKey(v) || v; }).filter(function (v, i2, a2) { return v !== $('ke-venue').value.trim() && a2.indexOf(v) === i2; }), venueSpaceNote: cleanVenueSpaceNote($('ke-venuespace').value),
      prefecture: $('ke-pref').value, area: $('ke-area').value.trim(),
      category: $('ke-category').value.trim(), categories: lines('ke-categories').filter(function (c) { return c !== $('ke-category').value.trim(); }), subCategories: lines('ke-subcategories'),
      price: priceText, priceClass: priceClass, isFree: $('ke-isfree').checked,
      performers: $('ke-perf-none').checked ? [] : perfList().map(function (n) { return perfCanonOf(n) || perfCanonical(n); }), performersNone: $('ke-perf-none').checked, timetableRows: ttMergedPairs(ttStagesFromBlocks()), timetableStages: ttCleanStages(ttStagesFromBlocks()), description: (function () { var d = $('ke-desc').value.trim(), rl = $('ke-perf-none').checked ? '' : perfRoleLine(perfList()); return (rl && d.indexOf(rl) < 0) ? (d ? d + '\n' + rl : rl) : d; })(),
      appearingMembers: $('ke-appearing').value.trim(), absentMembers: $('ke-absent').value.trim(), cancelledPerformers: $('ke-cancelled').value.trim(),
      descriptionUnchanged: ($('ke-kind').value === 'edit' && loadedEventId !== '' && !ttTouched && !noteTouched),
      organizerName: $('ke-organizer').value.trim(), organizerWeb: $('ke-orgweb').value.trim(), organizerX: $('ke-orgx').value.trim(), organizerInstagram: $('ke-orgig').value.trim(),
      linkWeb: $('ke-linkweb').value.trim(), linkTicket: $('ke-ticket').value.trim(), linkX: $('ke-linkx').value.trim(), linkInstagram: $('ke-linkig').value.trim(), linkEventPage: $('ke-linkeventpage').value.trim(),
      ticketLinks: lines('ke-tickets').slice(0, 10),
      relatedEventIds: relIds,
      imagesTouched: imagesTouched, // 画像欄にURLがあるだけでは触れた扱いにしない（2026-12-15 古い読み込みのまま保存して複数画像が巻き戻る事故の防止）
      viewingOptions: [['ke-view-live', 'liveViewing'], ['ke-view-delayed', 'delayedViewing'], ['ke-view-paid', 'paidStreaming'], ['ke-view-free', 'freeStreaming']].filter(function (p) { return $(p[0]).checked; }).map(function (p) { return p[1]; }),
      importImageUrls: lines('ke-images').slice(0, 30),
      collabCafe: $('ke-collab').checked, detailsClosed: $('ke-closed').checked,
      sourceType: $('ke-source').value, photoNote: $('ke-photonote').value.trim(), notes: $('ke-notes').value.trim(),
      submitter: currentSubmitter(),
      _subject: '【編集入力】' + ($('ke-kind').value === 'new' ? '新規登録' : '修正') + '：' + title, _template: 'table', _captcha: 'false'
    };
    /* 詳細未発表: 新規は常時、修正は読み込み時に状態が判明したときだけ送る
       （不明なまま送ると、ガイド側の既存の印を消してしまうため） */
    if ($('ke-kind').value === 'new' || keTbaKnown) payload.detailsTba = $('ke-tba').checked;
    if ($('ke-kind').value === 'edit' && !keClosedKnown) delete payload.detailsClosed;
    if (attachFailed && attachFailed.length) {
      payload.attachedImages = attachFailed.slice(0, 30).map(function (im) { return { name: im.name, mime: im.mime, b64: im.b64, smallB64: (im.small && im.small.b64) || '' }; });
      payload.imagesTouched = true;
      if (attachFailed.length > 30) payload.attachNote = '添付画像' + attachFailed.length + '件中30件のみ同梱（上限30枚）';
    }
    return payload;
  }

  /* 変更項目だけ送信（2026-12-28 Kota指示: 他ユーザーはAI作業中と知らずに
     手動更新する。手動もAIも同時に進んでよい形にする）:
     修正保存では、読み込み時の土台（keLoadedBase）と比べて本人が変えた
     項目だけを送る。触っていない項目はペイロードから外すので、読み込み後に
     他AI・他ユーザーがシートを更新していても、古い値で上書き・差し戻し・
     画像差し違えが起きない。空欄への消去は「変えた項目」として残るため
     従来どおり消去が効く。自動再送も同じ変更項目だけを送る。
     新規登録・土台が無い修正は従来どおり全項目を送る */
  function keStripUnchanged(payload) {
    try {
      if (!payload || payload.kind !== 'edit' || !keLoadedBase) return payload;
      if (String(loadedEventId) !== String(payload.targetId || '')) return payload;
      var base = keLoadedBase;
      var norm = function (x) { return String(x == null ? '' : x).trim(); };
      var setKey = function (arr) {
        return (arr || []).map(function (x) { return norm(x); }).filter(Boolean).sort().join('\u0001');
      };
      var splitSet = function (x) { return String(x || '').split(/[、,，\n\r]/); };
      var changed = [];
      var drop = function (keys, label) { keys.forEach(function (k) { delete payload[k]; }); if (label) changed.push(label); };
      var scalar = function (key, label, baseVal) {
        if (norm(payload[key]) === norm(baseVal == null ? base[key] : baseVal)) drop([key]);
        else changed.push(label);
      };
      scalar('title', 'タイトル');
      scalar('date', '日付');
      scalar('dateEnd', '終了日');
      if (norm(normalizeTimeLabel(payload.timeLabel || '')) === norm(normalizeTimeLabel(base.timeLabel || ''))
          && (payload.startMin == null ? null : payload.startMin) === (base.startMin == null ? null : base.startMin)
          && (payload.endMin == null ? null : payload.endMin) === (base.endMin == null ? null : base.endMin)) {
        drop(['timeLabel', 'startMin', 'endMin']);
      } else changed.push('時刻');
      var venueBase = resolveVenueKey(base.venue || '') || norm(base.venue);
      if (norm(payload.venue) === venueBase || norm(payload.venue) === norm(base.venue)) {
        drop(['venue', 'area', 'prefecture']);
      } else changed.push('会場');
      scalar('venueSpaceNote', '会場補足');
      if (setKey([payload.category].concat(payload.categories || [])) === setKey(splitSet(base.categories))) {
        drop(['category', 'categories']);
      } else changed.push('カテゴリ');
      if (setKey(payload.subCategories) === setKey(base.subCategories)) drop(['subCategories']);
      else changed.push('サブカテゴリ');
      if (norm(payload.price) === norm(base.price)) drop(['price', 'priceClass', 'isFree']);
      else changed.push('料金');
      if (setKey(payload.performers) === setKey(splitSet(base.performers))
          && !!payload.performersNone === !!base.performersNone) {
        drop(['performers', 'performersNone']);
      } else changed.push('出演者');
      if (payload.descriptionUnchanged) drop(['description', 'timetableRows', 'timetableStages']);
      else changed.push('詳細文・タイムテーブル');
      ['organizerName', 'organizerWeb', 'organizerX', 'organizerInstagram',
       'linkWeb', 'linkTicket', 'linkX', 'linkInstagram', 'linkEventPage',
       'appearingMembers', 'absentMembers', 'cancelledPerformers', 'notes', 'photoNote', 'sourceType'
      ].forEach(function (k) { scalar(k, k); });
      if (setKey(payload.ticketLinks) === setKey(base.ticketLinks)) drop(['ticketLinks']);
      else changed.push('チケットリンク一覧');
      if (setKey(payload.venues) === setKey(base.venues)) drop(['venues']);
      else changed.push('追加会場');
      if (setKey(payload.viewingOptions) === setKey(base.viewingOptions)) drop(['viewingOptions']);
      else changed.push('視聴オプション');
      if (setKey((payload.relatedEventIds || []).map(String)) === setKey(base.relatedEventIds)) drop(['relatedEventIds']);
      else changed.push('関連イベント');
      if (!!payload.collabCafe === !!base.collabCafe) drop(['collabCafe']);
      else changed.push('コラボカフェ');
      if (!payload.imagesTouched && !(payload.attachedImages && payload.attachedImages.length)) {
        drop(['importImageUrls']);
      } else changed.push('画像');
      payload._changedOnly = true;
      payload.changedFields = changed;
      return payload;
    } catch (_) { return payload; }
  }
  var keSending = false;
  var KE_SEND_LABELS = { 'ke-send': '保存する', 'ke-send-cont': '保存して続けて登録', 'ke-confirm-send': 'この内容で保存する', 'ke-send-next': '保存して次へ', 'ke-send-nextinc': '保存して次の未完了へ' };
  function keSetSending(on) {
    keSending = !!on;
    Object.keys(KE_SEND_LABELS).forEach(function (id) {
      var b = $(id); if (!b) return;
      b.disabled = !!on;
      b.textContent = on ? '送信中…' : KE_SEND_LABELS[id];
      if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
    });
  }
  /* 押下の瞬間の反応（v1119）: pointerdown で付けて離したら外す。
     スクロール操作では付けたままにしない */
  function keBindPress(id) {
    var b = $(id); if (!b || b.__kePressBound) return;
    b.__kePressBound = true;
    var clear = function () { b.classList.remove('ke-pressing'); };
    b.addEventListener('pointerdown', function () { if (!b.disabled) b.classList.add('ke-pressing'); });
    b.addEventListener('pointerup', clear);
    b.addEventListener('pointerleave', clear);
    b.addEventListener('pointercancel', clear);
  }
  function kePaintYield() {
    /* バックグラウンドタブや非表示フレームでは requestAnimationFrame が無期限停止し、
       「送信しています…」のまま処理へ進めなくなるため 40ms タイマーを併用する */
    return new Promise(function (r) {
      var done = false;
      var fin = function () { if (done) return; done = true; r(); };
      setTimeout(fin, 40);
      try { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { setTimeout(fin, 0); }); } catch (_) {}
    });
  }
  function keSubmissionId(payload) {
    /* 冪等キーは送信内容全体から作る。以前は主要項目だけだったため、
       画像・カテゴリ・リンク等だけの修正が「同じ送信」と判定され
       GAS側で無言で捨てられていた。トークン等の揮発項目は除く */
    var skip = { submissionId: 1, idToken: 1, token: 1, _subject: 1, _template: 1, _captcha: 1, _attachedDataUrls: 1 };
    var stable = function (v) {
      if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
      if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return !skip[k]; }).map(function (k) {
        var val = v[k];
        if (k === 'b64' && typeof val === 'string') val = 'b64:' + val.length + ':' + val.slice(0, 64) + ':' + val.slice(-64);
        return JSON.stringify(k) + ':' + stable(val);
      }).join(',') + '}';
      return JSON.stringify(v == null ? null : v);
    };
    var raw = stable(payload);
    var h1 = 5381, h2 = 52711;
    for (var i = 0; i < raw.length; i++) { var c = raw.charCodeAt(i); h1 = ((h1 << 5) + h1 + c) >>> 0; h2 = ((h2 << 5) + h2) ^ c; h2 = h2 >>> 0; }
    return 'sub-' + h1.toString(36) + h2.toString(36) + '-' + raw.length.toString(36);
  }
  async function keDoSend(continueAfter) {
    if (keSending) { status('送信中です。完了までお待ちください。'); return; }
    var title = $('ke-title').value.trim(), date = $('ke-date').value;
    if (!title || !date) { status('タイトルと日付は必須です。'); return; }
    var catEl = $('ke-category');
    if (!catEl || !String(catEl.value || '').trim()) { status('カテゴリは必須です。カテゴリを選んでください。'); var sec = document.querySelector('[data-ke-sec="6"]') || catEl; if (sec) sec.scrollIntoView({ block: 'center' }); return; }
    /* 役割アカウントの更新範囲チェック（2026-12-09）: 修正は対象イベントの
       現在の登録内容で判定し、新規登録は入力内容で判定する */
    var roleScope = keRoleScope();
    if (roleScope) {
      var isNewEv = $('ke-kind').value === 'new';
      var linked;
      if (isNewEv) {
        linked = keRoleLinked(roleScope, lines('ke-performers'), $('ke-organizer').value.trim(), $('ke-venue').value.trim());
      } else {
        var curEv = (window.KGEditorBridge && window.KGEditorBridge.getById) ? window.KGEditorBridge.getById($('ke-target').value.trim()) : null;
        if (!curEv) { status('対象イベントを読み込めていないため、更新範囲の確認ができません。再読み込みしてからお試しください。'); return; }
        var cp = curEv.performers;
        if (typeof cp === 'string') cp = cp ? cp.split(/[、,\n]/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
        linked = keRoleLinked(roleScope, cp || [], curEv.organizerName || '', curEv.venue || '');
      }
      if (!linked) { status(keRoleBlockMsg(roleScope, isNewEv)); return; }
    }
    /* 保存前の確認（パリティ第4弾: スペース版の保存前警告→確認ダイアログと
       同じ流れ）。過去日・重複候補・会場の表記ゆれを警告としてまとめ、
       要約と一緒に確認パネルへ出す。「この内容で保存する」で送信される */
    var warns = [];
    /* エリア・府県空欄の警告（2026-12-19）: 会場から導出を試みたうえで、
       空欄なら知らせるだけ（保存は止めない） */
    brushVenueInput();
    /* 保存前検証: 特殊URL（data:/blob:/上限超）をURL欄に残したまま
       保存しない。data: は添付へ移して公開URL化し、復元不能分は
       外して知らせる（2026-12-30 Kota報告対策） */
    if (typeof keExtractSpecialImageUrls === 'function') keExtractSpecialImageUrls();
    if (!$('ke-area').value.trim() || !$('ke-pref').value) {
      warns.push('エリア・府県が空欄です。会場から自動入力できませんでした。このまま保存できますが、地域の絞り込みに出ない場合があります。');
    }
    if (lines('ke-images').length > 30) warns.push('画像が' + lines('ke-images').length + '枚あります。送信されるのは先頭30枚までです（31枚目以降は送られません）。');
    if (stagedImages.length > 30) warns.push('添付画像が' + stagedImages.length + '枚あります。送信されるのは30枚までです。');
    if (lines('ke-images').length + stagedImages.length > 30) warns.push('画像はURL欄と添付の合計で30枚までです（現在合計' + (lines('ke-images').length + stagedImages.length) + '枚）。30枚を超える分は登録されません。');
    if ($('ke-kind').value === 'new' && date < keTodayStr()) warns.push('過去の日付（' + date + '）です。');
    if ($('ke-kind').value === 'new') {
      var cands2 = (window.KGEditorBridge && window.KGEditorBridge.findOnDate) ? window.KGEditorBridge.findOnDate(date) : [];
      var venueVal2 = $('ke-venue').value.trim();
      var exact2 = cands2.filter(function (c) { return c.title === title && venueVal2 && c.venue === venueVal2; });
      if (exact2.length) warns.push('この公演は既に登録されています（ID ' + exact2[0].id + '）。修正したい場合は、その公演を開いて編集してください。このまま保存すると重複登録になります。');
      /* 部確認はタイトル（部の表記を除いた本体）が一致するときだけ。
         会場だけ同じ別公演に「1部・2部ですか」と聞かない（v1121） */
      var partBase = function (t) {
        return String(t || '').normalize('NFKC').replace(/[\s　]/g, '')
          .replace(/[（(【\[［](?:第?[0-9]+部|昼公演|夜公演|夕公演|昼回|夜回|夕方回|午前公演|午後公演)[）)】\]］]$/, '')
          .replace(/(?:第?[0-9]+部|昼公演|夜公演|夕公演|昼回|夜回|夕方回|午前公演|午後公演)$/, '');
      };
      var titleBase2 = partBase(title);
      var hitsTitle = cands2.filter(function (c) { return titleBase2 && partBase(c.title) === titleBase2; });
      var hitsVenue = cands2.filter(function (c) { return venueVal2 && c.venue === venueVal2 && hitsTitle.indexOf(c) < 0; });
      if (hitsTitle.length) warns.push('同じ日付でタイトルが一致する既存イベントがあります: ' + hitsTitle.slice(0, 5).map(function (c) { return '「' + c.title + '」(' + (c.venue || '会場未定') + '/ID ' + c.id + ')'; }).join('、') + '。1部・2部や別公演であれば別件として登録できます。');
      if (hitsVenue.length) warns.push('同じ日付・同じ会場の既存イベントがあります: ' + hitsVenue.slice(0, 5).map(function (c) { return '「' + c.title + '」(' + (c.venue || '会場未定') + '/ID ' + c.id + ')'; }).join('、') + '。別の公演であれば別件として登録できます。');
    }
    if (venueKeys.length && $('ke-venue').value.trim() && venueKeys.indexOf($('ke-venue').value.trim()) < 0) warns.push('会場が会場DBの正式キーと一致しません（表記ゆれの可能性があります）。');
    /* 送信前の競合確認（2026-12-28）: 読み込み後に他AI・他端末が
       シートを更新していたら、古いフォーム内容で上書きする前に知らせる */
    if ($('ke-kind').value === 'edit' && keLoadedBase && loadedEventId
        && window.KGEditorBridge && window.KGEditorBridge.fetchEventFresh) {
      try {
        var freshEv = await window.KGEditorBridge.fetchEventFresh(loadedEventId);
        if (freshEv) {
          var normC = function (x) { return String(x == null ? '' : x).replace(/[\s　]/g, ''); };
          var normT = function (x) { return normC(x).replace(/OPEN|START|CLOSE|END|開場|開演|終演/gi, '').replace(/：/g, ':'); };
          var changedFields = [];
          [['title','タイトル'],['date','日付'],['venue','会場'],['price','料金'],
           ['performers','出演者'],['description','詳細文'],['organizerName','主催者'],
           ['linkWeb','公式リンク'],['linkTicket','チケットリンク'],['linkX','公式X'],
           ['linkInstagram','公式Instagram'],['imageUrl','画像']].forEach(function (pair) {
            if (normC(freshEv[pair[0]]) !== normC(keLoadedBase[pair[0]])) changedFields.push(pair[1]);
          });
          if (normT(freshEv.timeLabel) !== normT(keLoadedBase.timeLabel)) changedFields.push('時刻');
          if (changedFields.length) warns.push('読み込み後にシート側で変更されています（' + changedFields.join('・') + '）。このまま保存すると、その新しい変更を上書きする可能性があります。内容を確認してから保存してください。');
        }
      } catch (_) {}
    }
    var sig = [$('ke-kind').value, $('ke-target').value.trim(), title, date, $('ke-venue').value.trim()].join('|');
    if (confirmSig !== sig) {
      confirmSig = sig; pendingContinue = continueAfter; pendingSendMode = keSendModeWanted || (continueAfter ? 'continue' : 'send'); keSendModeWanted = '';
      var cbody = $('ke-confirm-body');
      if (cbody) cbody.innerHTML = '<div>種別: ' + ($('ke-kind').value === 'new' ? '新規登録' : '修正（ID ' + escT($('ke-target').value.trim()) + '）') + '</div>'
        + '<div>タイトル: ' + escT(title) + '</div>'
        + '<div>日付: ' + escT(date) + ($('ke-dateend').value ? ' 〜 ' + escT($('ke-dateend').value) : '') + '</div>'
        + '<div>会場: ' + escT($('ke-venue').value.trim() || '（未入力）') + '</div>'
        + '<div>カテゴリ: ' + escT(([$('ke-category').value.trim()].concat(lines('ke-categories')).filter(Boolean).join('、')) || '（未選択）') + '</div>'
        + (stagedImages.length ? '<div>添付画像: ' + (cfg.uploadEndpoint ? stagedImages.length + '枚（アップロードして登録します）' : (function () { var f2 = fitAttachImages(stagedImages); if (!f2.out.length && !f2.shrunk) return stagedImages.length + '枚'; var t2 = stagedImages.length + '枚中' + f2.in.length + '枚を送信します'; if (f2.shrunk) t2 += '（うち' + f2.shrunk + '枚は容量制限のため画質を落として送ります）'; if (f2.out.length) t2 += '（残り' + f2.out.length + '枚は容量制限で送れません）'; return t2; })()) + '</div>' : '')
        + (warns.length ? '<div style="color:#c26900;font-weight:700;margin-top:6px">' + warns.map(function (w) { return escT(w); }).join('<br>') + '</div>' : '');
      var cpanel = $('ke-confirm');
      if (cpanel) { cpanel.style.display = ''; cpanel.scrollIntoView({ block: 'center', behavior: 'smooth' }); var csb = $('ke-confirm-send'); if (csb) { try { csb.focus({ preventScroll: true }); } catch (e) {} } }
      status('内容を確認して「この内容で保存する」を押してください。');
      return;
    }
    confirmSig = '';
    keSetSending(true);
    try {
    /* 送信中表示を先に描画してから重い処理（画像・ペイロード構築）へ進む */
    status('送信しています…');
    await kePaintYield();
    /* 添付画像（貼り付け・ドロップ・OCR元画像）: ゲートウェイがあれば
       URL化して画像欄へ入れ、無ければペイロードへ同梱する（GAS側で保存） */
    var attachFailed = [];
    if (stagedImages.length) {
      status('添付画像を処理しています…');
      for (var si = 0; si < stagedImages.length; si++) {
        var simg = stagedImages[si];
        var doneUp = false;
        if (cfg.uploadEndpoint) {
          status('添付画像をアップロードしています（' + (si + 1) + '/' + stagedImages.length + '）…');
          for (var attempt = 0; attempt < 3 && !doneUp; attempt++) {
            try {
              var upUrl = await uploadStagedImage(simg, attempt > 0 && !!simg.small);
              if (upUrl && (/^(data:|blob:)/i.test(upUrl) || upUrl.length > 4000)) throw new Error('bad url');
              if (upUrl) {
                var curImgs = lines('ke-images');
                if (curImgs.indexOf(upUrl) < 0 && curImgs.length < 30) { curImgs.push(upUrl); setLines('ke-images', curImgs); saveDraftNow(); }
                else if (curImgs.indexOf(upUrl) < 0) { status('画像は30枚までです。添付画像' + (si + 1) + '枚目は上限を超えるため登録されません。'); }
                imagesTouched = true; doneUp = true;
              }
            } catch (e) {
              /* 自己解決: 大きい画像で失敗したら縮小版で再試行し、それでも駄目なら
                 送信内容へ同梱してGAS側で保存する。画像問題で送信全体を止めない */
              if (attempt === 2) status('添付画像' + (si + 1) + '枚目は同梱して送ります（保存側で処理されます）。');
            }
          }
        }
        if (!doneUp) attachFailed.push(simg);
      }
    }
    /* ゲートウェイ直接送信にはフォームの容量上限がないため、同梱上限
       （最大20枚）までそのまま送る。フォーム経路のときだけ容量に
       収まる分に絞る */
    var fit = attachFailed.length ? (cfg.uploadEndpoint ? { in: attachFailed.slice(0, 30), out: attachFailed.slice(30) } : fitAttachImages(attachFailed)) : { in: [], out: [] };
    var attachDropped = fit.out.length;
    var attachShrunk = fit.shrunk || 0;
    var payload = buildEventPayload(fit.in);
    payload._attachedDataUrls = fit.in.map(function (im) { return (im.small && im.small.dataUrl) || im.dataUrl || ''; }).filter(Boolean);
    keStripUnchanged(payload);
    payload.submissionId = keSubmissionId(payload);
    try { payload.draftId = keDraftId(); } catch (_) {}
    if (payload.kind === 'edit' && loadedEventId !== '' && unloadedSnapshot) {
      var nowState = unloadedState(), dropped = [];
      Object.keys(unloadedSnapshot).forEach(function (k) {
        if (nowState[k] === unloadedSnapshot[k]) { delete payload[k]; dropped.push(k); }
      });
      if (dropped.length) payload.preservedUnloadedFields = dropped;
    }
    if (!kgLoggedIn()) { applyEditorGate(); status('ログインが必要です。ログインしてから送信してください。入力内容は送信されていません。'); keSetSending(false); return; }
    if (!cfg.formAction && !cfg.uploadEndpoint) { status('送信先が未設定です（受付の準備中）。入力内容はまだ送信されていません。'); keSetSending(false); return; }
    var sendBtn = $('ke-send');
    var contBtn = $('ke-send-cont');
    status('送信しています…');
    var sendGen = keEditGen;
    var sendFormGen = keFormGen;
    /* 通信の前に送信箱へ保持する。ここでタブが落ちても内容は残り、
       反映待ちの自動再送・読み戻し確認が引き継ぐ（2026-12-19） */
    savePending(payload, 'sending', '');
    keSetSaveStage('sending');
    keMarkUnverified(payload.submissionId);
    saveDraftNow();
    keMarkDraftSent(payload.submissionId);
    /* 保持を読み戻して確かめる。保持できていれば、送信完了を待たずに
       編集画面を閉じて次の作業へ行ける（Kota指示 2026-12-19）。
       送信・再送・反映確認は裏で続く */
    var heldOk = false;
    try {
      var pendBack = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]');
      heldOk = (Array.isArray(pendBack) ? pendBack : []).some(function (x) { return x.payload && x.payload.submissionId === payload.submissionId; });
    } catch (_) {}
    keOutboxHeld = heldOk;
    keOutboxHeldGen = sendGen;
    if (heldOk) status('送信箱に保持しました。編集画面を閉じて次の作業へ進んで大丈夫です。送信・再送・シート反映の確認は裏で続け、反映できたら下書きも消えます。' + (attachShrunk ? ' ※添付画像' + attachShrunk + '枚は容量制限のため画質を落として保存しました。' : '') + (attachDropped ? ' ※添付画像' + attachDropped + '枚は容量制限で送れませんでした（画像URLで入れるか、ゲートウェイ設置後に貼り付けで送れます）。' : ''));
    var sendModeNow = pendingSendMode; pendingSendMode = 'send';
    delete payload._attachedDataUrls;
    var bgSend = (async function () {
      try {
        /* 画像の多い送信はGAS側の画像処理が長くても打ち切らない
           （v1279/v1286: 本文60KB超は150秒、通常は35秒。キュー待機中に時計が
           進まないよう payload._timeoutMs で実送信開始時から計測する） */
        var keSendBig = JSON.stringify(payload).length > 60000;
        payload._timeoutMs = keSendBig ? 150000 : 35000;
        var okSend = await kgSendPayload(payload, null);
        delete payload._timeoutMs;
        var sameForm = (keFormGen === sendFormGen);
        var lastRes = window.__kgLastSend || {};
        var confirmedOk = !!(lastRes.ok && !lastRes.uncertain);
        if (okSend) {
          savePending(payload, 'accepted', '');
          if (sameForm) {
            keSetSaveStage('accepted');
            if (keEditGen === sendGen) keDirty = false;
            if (stagedImages.length && !attachDropped) { stagedImages = []; renderStaged(); }
          }
          if (!heldOk || (sameForm && !keDirty)) {
            if (confirmedOk) {
              var idNote = lastRes.id ? '（ID ' + lastRes.id + '）' : '';
              status('✓ 送信完了：サーバーへの保存を受け付けました' + idNote + '。シートと検索への反映を裏で自動確認しています…（編集画面を閉じても大丈夫です）');
            } else {
              status('応答が時間内に返りませんでした（サーバー側で保存済みの可能性があります）。シートへの反映を裏で自動確認しています…');
            }
          }
          if (confirmedOk) {
            try { if (window.KGEditorBridge && window.KGEditorBridge.refreshEvents) window.KGEditorBridge.refreshEvents(); } catch (_re) {}
          }
          keScheduleAutoVerify(payload);
        } else {
          var sendErr = lastRes.error || '';
          savePending(payload, 'failed', sendErr);
          if (!heldOk || sameForm) {
            if (sameForm) keSetSaveStage('failed');
            status((sendErr ? ('送信できませんでした：' + sendErr) : '送信できませんでした。') + '内容は「反映待ち」に保持し、自動で再送します。閉じても消えません。');
          }
        }
      } catch (e) {
        delete payload._timeoutMs;
        savePending(payload, 'failed', '応答なし');
        if (!heldOk || keFormGen === sendFormGen) {
          if (keFormGen === sendFormGen) keSetSaveStage('failed');
          status('送信の確認ができませんでした。内容は「反映待ち」に保持し、届いていなければ自動で再送します。');
        }
      }
    })();
    if (!heldOk) await bgSend;
    keSetSending(false);
    } catch (e2) { keSetSending(false); throw e2; }
    if (heldOk) {
      /* 保存完了はシート読み戻し確認後（2026-12-19事故対策）。
         受付時点で下書きを消すと、届いていなかったときに復元できない */
      /* 送信中に追加で編集していたら、その分は未保存として残す */
      if (sendModeNow === 'next' || sendModeNow === 'nextIncomplete') {
        keNavAfterSend(sendModeNow);
      } else if (continueAfter) {
        var carry = {
          date: $('ke-date').value, dateEnd: $('ke-dateend').value,
          venue: $('ke-venue').value, venueSpace: $('ke-venuespace').value, pref: $('ke-pref').value, area: $('ke-area').value,
          category: $('ke-category').value, categories: lines('ke-categories'), subCategories: lines('ke-subcategories')
        };
        var useDate = $('ke-carry-date').checked, useVenue = $('ke-carry-venue').checked, useCat = $('ke-carry-cat').checked;
        resetEditorForm();
        if (useDate) { $('ke-date').value = carry.date; $('ke-dateend').value = carry.dateEnd; }
        if (useVenue) { $('ke-venue').value = carry.venue; lastResolvedVenue = resolveVenueKey(carry.venue || '') || (carry.venue || ''); $('ke-venuespace').value = carry.venueSpace; $('ke-pref').value = carry.pref; $('ke-area').value = carry.area; }
        if (useCat) { $('ke-category').value = carry.category; setLines('ke-categories', carry.categories); setLines('ke-subcategories', carry.subCategories); }
        syncChipsFromFields(); keDateCheck(); jumpProgress();
        status('送信箱に保持しました。引き継ぎ項目を残して、次の登録を続けられます。');
      }
    }
  }
  /* keDoSend は async のため、途中で例外が出ると呼び出し側に伝わらず
     「ボタンを押しても何も起きない」状態になる。必ずこのラッパー経由で
     呼び、エラーはステータス表示に出す（v646） */
  var keSendBusy = false;
  function keDoSendSafe(continueAfter, btn) {
    if (keSendBusy) { status('保存処理中です。完了までお待ちください。'); return; }
    keSendBusy = true;
    if (btn) { btn.classList.add('ke-pressing'); btn.setAttribute('aria-busy', 'true'); }
    /* 押した反応を描画してから検証・確認パネル構築へ進む */
    kePaintYield().then(function () { return keDoSend(continueAfter); }).catch(function (e) {
      try { status('保存処理でエラーが発生しました（' + (e && e.message ? e.message : e) + '）。入力内容は送信されていません。'); } catch (_) {}
      keSetSending(false);
    }).then(function () {
      keSendBusy = false;
      if (btn) { btn.classList.remove('ke-pressing'); if (!keSending) btn.removeAttribute('aria-busy'); }
    });
  }
  function keEvIncomplete(ev) {
    var noImg = !ev.imageUrl && !(ev.imageUrls && ev.imageUrls.length) && !(ev.images && ev.images.length);
    var noPerf = !(ev._perfList && ev._perfList.length) && !String(ev.performers || '').trim() && !ev.performersNone;
    return noImg || noPerf || ev.startMin == null || !String(ev.price || '').trim();
  }
  function keNavAfterSend(mode) {
    if (!window.allEvents || !window.allEvents.length) { status('送信しました。'); return; }
    var cur = $('ke-target').value.trim();
    var sorted = window.allEvents.slice().sort(function (a, b) {
      var d = String(a.date || '').localeCompare(String(b.date || ''));
      return d !== 0 ? d : (Number(a.id) || 0) - (Number(b.id) || 0);
    });
    var idx = -1;
    for (var i = 0; i < sorted.length; i++) { if (String(sorted[i].id) === cur) { idx = i; break; } }
    if (idx < 0) { status('送信しました。'); return; }
    if (mode === 'next') {
      var nxt = sorted[idx + 1];
      if (!nxt) { status('送信しました。次のイベントはありません。'); return; }
      $('ke-target').value = String(nxt.id); loadTarget();
      status('送信しました。次のイベントを読み込みました。');
      return;
    }
    for (var j = idx + 1; j < sorted.length + idx; j++) {
      var cand = sorted[j % sorted.length];
      if (keEvIncomplete(cand)) {
        $('ke-target').value = String(cand.id); loadTarget();
        status('送信しました。次の未完了イベント（' + (cand.date || '') + '「' + (cand.title || '') + '」）を読み込みました。');
        return;
      }
    }
    status('送信しました。未完了のイベントは見つかりませんでした。');
  }
  /* 反映の確認: 送信済み（反映待ち）の内容と、いまアプリが読み込んでいる
     ガイド側データを突き合わせて、シートへ届いたかをこの場で確かめる */
  /* 保存完了の確認（v648、Kota指示）: 反映の一致だけでなく、本体の検索と
     同じ土台でタイトル・会場・出演者の多角検索をかけ、保存したイベントが
     ヒットすることと、別イベントが誤って一緒に出てこないことを確認して
     初めて「保存完了」にする。検索不備・検索バグの早期発見も兼ねる */
  function keFindSavedEvent(entry) {
    /* 反映待ちを重ねた表示用データではなく、シート読み戻しそのもので確認する。
       表示用で確認すると自分の送信が自分にヒットして保存済みに見えていた */
    var evs = window.__kgLastSheetEvents || [], pev = entry.ev || {};
    if (entry.kind === 'edit') {
      for (var i = 0; i < evs.length; i++) if (String(evs[i].id) === String(entry.targetId)) return evs[i];
      return null;
    }
    var hit = null;
    evs.forEach(function (e) { if (e.title === pev.title && e.date === pev.date && (e.venue || '') === (pev.venue || '')) hit = e; });
    return hit;
  }
  function keRunVerify(entry) {
    var pev = entry.ev || {};
    var lines = [];
    var found = keFindSavedEvent(entry);
    if (!found) return { done: false, lines: ['反映: まだガイド側のデータに見つかりません。'] };
    var fieldOk = found.title === pev.title && found.date === pev.date && (found.venue || '') === (pev.venue || '');
    lines.push('反映: ' + (fieldOk ? 'タイトル・日付・会場が送信内容と一致しています。' : 'イベントはありますが、内容がまだ送信前のままです。'));
    if (!fieldOk) return { done: false, lines: lines };
    if (entry.kind === 'edit') {
      var tOk = (found.timeLabel || '') === (pev.timeLabel || ''), pOk = (found.price || '') === (pev.price || '');
      lines.push('時刻・料金: ' + ((tOk && pOk) ? '送信内容と一致しています。' : 'まだ送信前の内容です。'));
      if (!tOk || !pOk) return { done: false, lines: lines };
    }
    var wantImgs = (pev.importImageUrls && pev.importImageUrls.length) ? pev.importImageUrls : (pev.imageUrl ? [pev.imageUrl] : []);
    if (wantImgs.length) {
      var gotImgs = (found.imageUrls && found.imageUrls.length) ? found.imageUrls : (found.imageUrl ? [found.imageUrl] : []);
      lines.push('画像: ' + (gotImgs.length ? ('反映されています（' + gotImgs.length + '枚）。') : 'まだ反映されていません。'));
      if (!gotImgs.length) return { done: false, lines: lines };
    }
    var B = window.KGEditorBridge;
    if (!B || !B.searchCheck) { lines.push('検索確認: この環境では検索確認が使えません。'); return { done: true, lines: lines }; }
    var queries = [{ label: 'タイトル', q: pev.title }];
    var vshort = String(pev.venue || '').replace(/（[^）]*）\s*$/, '').trim();
    if (vshort && vshort !== pev.title) queries.push({ label: '会場', q: vshort });
    var perfs = Array.isArray(pev.performers) ? pev.performers : [];
    if (perfs.length && perfs[0] !== pev.title) queries.push({ label: '出演者', q: perfs[0] });
    var coHits = {}, coList = [], allHit = true;
    queries.forEach(function (qq) {
      if (!qq.q) return;
      var res = B.searchCheck(qq.q, 40) || [];
      var mine = res.filter(function (r) { return String(r.id) === String(found.id); });
      lines.push('検索「' + qq.label + ': ' + qq.q + '」: ' + (mine.length ? 'ヒットしました（全' + res.length + '件中）。' : 'ヒットしませんでした。'));
      if (!mine.length) allHit = false;
      res.forEach(function (r) {
        if (String(r.id) === String(found.id) || coHits[r.id]) return;
        if (qq.label === 'タイトル' || r.date === found.date) { coHits[r.id] = 1; coList.push(r); }
      });
    });
    if (coList.length) {
      lines.push('一緒にヒットした別イベント（誤ヒットの可能性を確認してください）:');
      coList.slice(0, 5).forEach(function (r) { lines.push('・' + r.date + ' 「' + r.title + '」（' + (r.venue || '会場未定') + ' / ID ' + r.id + '）'); });
    } else {
      lines.push('誤ヒット: 一緒に出てきた別イベントはありませんでした。');
    }
    return { done: allHit, lines: lines };
  }
  function keRenderVerify(res, finalLabel) {
    var box = $('ke-verify-result');
    if (box) box.innerHTML = res.lines.map(function (l) { return '<div>' + escT(l) + '</div>'; }).join('');
    if (finalLabel) status(finalLabel);
  }
  /* シートへの反映を直接読みに行く確認（v652）: アプリの表示データは
     読み込みガードやキャッシュで遅れることがあり、表示データだけで判定すると
     「保存できていない」ように見えてしまう。まずシート（events_lite）そのもの
     に保存内容が現れたかを見て、現れたら表示データの検索確認へ進む */
  function keSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function keSheetReflectCheck(entry, rows) {
    var pev = entry.ev || {};
    if (!rows) return null;
    /* 時刻・料金も比べる（タイトル・日付・会場だけだと、時刻・料金だけの
       修正が未適用でも反映済みと誤判定して下書きを消す）。表記差は吸収する */
    function tKey(x) { return String(x || '').normalize('NFKC').replace(/(開場|開演|終演|OPEN|START|CLOSE|END)/gi, '').replace(/[\s／/|｜・:：]/g, '').replace(/[～〜~]/g, '~'); }
    function pKey(x) { return String(x || '').normalize('NFKC').replace(/[,，\s円¥￥]/g, '').replace(/[～〜~]/g, '~'); }
    /* 本体判定（kgPendJudge）と同じ表記差の吸収（2026-12-31）: 完全一致
       だと会場の自治体名つきキー化・空白差でシート確認が永遠に終わらず、
       反映済みでも仮表示・反映待ちが残った */
    function nKey(x) { return String(x == null ? '' : x).normalize('NFKC').replace(/[\u3000\s]+/g, ' ').trim(); }
    function vKey(x) { return nKey(x).replace(/[（(][^（）()]*[）)]\s*$/, '').replace(/\s+/g, ''); }
    function rowOk(r) {
      if (nKey(r.title) !== nKey(pev.title) || r.date !== pev.date || vKey(r.venue) !== vKey(pev.venue)) return false;
      if (pev.timeLabel && r.timeLabel != null && tKey(r.timeLabel) !== tKey(pev.timeLabel)) return false;
      if (pev.price && r.price != null && pKey(r.price) !== pKey(pev.price)) return false;
      if (pev.imagesTouched) {
        var expUrls = Array.isArray(pev.imageUrls) ? pev.imageUrls : (Array.isArray(pev.importImageUrls) ? pev.importImageUrls : []);
        var baseUrls = Array.isArray(pev.baselineImageUrls) ? pev.baselineImageUrls : [];
        var wantCount = (typeof pev.imageCount === 'number') ? pev.imageCount : expUrls.length + (Array.isArray(pev.attachedImages) ? pev.attachedImages.length : (pev.attachedCount || 0));
        if (wantCount === 0) { if (r.imageUrl) return false; }
        else if (!r.imageUrl) return false;
        else if (expUrls.length && expUrls[0] && r.imageUrl !== expUrls[0]) {
          /* GAS再ホストでURLが保全先へ変わる正常系を未反映にしない
             （2026-12-30: テキスト反映済みでも画像URL不一致で確認が
             終わらず仮表示・反映待ちが残った）。基準と同一のままなら
             未適用、保全先URLへ変わっていれば反映済み */
          var hostedRe2=/drive\.google\.com|googleusercontent\.com|cdn\.jsdelivr\.net|raw\.githubusercontent\.com|github\.io|notion/;
          if (!(hostedRe2.test(r.imageUrl) && !hostedRe2.test(expUrls[0]) && r.imageUrl !== baseUrls[0])) return false;
        }
        else if (!expUrls.length && baseUrls[0] && r.imageUrl === baseUrls[0]) return false;
      }
      return true;
    }
    if (entry.kind === 'edit') {
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].id) === String(entry.targetId)) {
          return rowOk(rows[i]) ? { found: true, id: rows[i].id } : { found: false, id: rows[i].id };
        }
      }
      return { found: false, id: '' };
    }
    var hit = null;
    rows.forEach(function (r) { if (rowOk(r)) hit = r; });
    return hit ? { found: true, id: hit.id } : { found: false, id: '' };
  }
  var keVerifyBusy = false;
  var keVerifyQueue = [];
  async function keVerifyAsync(entry, maxTries, intervalMs, quiet) {
    /* 次の登録を始めても前の反映確認が止まらないよう、確認は順番待ちにする。
       自動確認（quiet）は入力中のステータス表示を上書きしない */
    if (keVerifyBusy) { keVerifyQueue.push([entry, maxTries, intervalMs, quiet]); return; }
    keVerifyBusy = true;
    try {
      var B = window.KGEditorBridge;
      for (var t = 1; t <= maxTries; t++) {
        keRenderVerify({ lines: ['反映を確認しています…（' + t + '回目）シートを直接読んで確認します。'] }, '');
        var rows = (B && B.fetchLiteIndex) ? await B.fetchLiteIndex() : null;
        /* 連続投稿時は待機中の反映確認も同じ読み戻しでまとめて判定する。
           1件ずつ最大3分待つ直列確認だと、後続の確認・下書き消去が
           滞留して反映待ちが残って見える（2026-12-19） */
        if (rows && keVerifyQueue.length) {
          var stillQ = [];
          keVerifyQueue.forEach(function (q) {
            var qc = keSheetReflectCheck(q[0], rows);
            if (qc && qc.found) { keMarkVerified(q[0], true); }
            else stillQ.push(q);
          });
          if (stillQ.length !== keVerifyQueue.length) { keVerifyQueue = stillQ; if (quiet) renderSubs(); }
        }
        var chk = keSheetReflectCheck(entry, rows);
        if (chk && chk.found) {
          if (B && B.refreshEvents) B.refreshEvents();
          var res = keRunVerify(entry);
          if (res.done) { keMarkVerified(entry); keRenderVerify(res, quiet ? '' : '保存完了（シートへの反映と検索ヒットを確認しました）。'); if (quiet) renderSubs(); return; }
          if (!quiet) status('シートへの反映は確認できました。アプリの表示データの更新を待っています…');
          await keSleep(6000);
          if (B && B.refreshEvents) B.refreshEvents();
          var res2 = keRunVerify(entry);
          if (res2.done) { keMarkVerified(entry); keRenderVerify(res2, quiet ? '' : '保存完了（シートへの反映と検索ヒットを確認しました）。'); if (quiet) renderSubs(); return; }
          keMarkVerified(entry); keRenderVerify(res2, quiet ? '' : 'シートへの反映は確認できました（ID ' + chk.id + '）。アプリの表示は次回のデータ更新で切り替わります。'); if (quiet) renderSubs();
          return;
        }
        if (t < maxTries) await keSleep(intervalMs);
      }
      var resF = keRunVerify(entry);
      keRenderVerify(resF, quiet ? '' : '送信は受け付けられましたが、シートへの反映をまだ確認できません。「反映を確認」ボタンで再確認できます。');
    } catch (e) {
      if (!quiet) status('反映の確認でエラーが発生しました（' + (e && e.message ? e.message : e) + '）。「反映を確認」ボタンで再確認できます。');
    } finally { keVerifyBusy = false; var nx = keVerifyQueue.shift(); if (nx) keVerifyAsync(nx[0], nx[1], nx[2], nx[3]); }
  }
  function keVerifyReflected() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]'); } catch (e) {}
    if (!Array.isArray(list) || !list.length) { status('この端末に反映待ちの送信はありません。'); return; }
    var entry = null, cur = $('ke-target').value.trim();
    if ($('ke-kind').value === 'edit' && cur) {
      for (var i = list.length - 1; i >= 0; i--) { if (list[i].kind === 'edit' && String(list[i].targetId) === cur) { entry = list[i]; break; } }
    }
    if (!entry) entry = list[list.length - 1];
    keVerifyAsync(entry, 3, 4000);
  }
  function keScheduleAutoVerify(payload) {
    if (!payload || (payload.kind !== 'new' && payload.kind !== 'edit')) return;
    /* savePending と同じ判定: targetId の無い edit は新規として照合する */
    var isEdit = payload.kind === 'edit' && !!payload.targetId;
    var storedEv = null;
    try {
      var pendList = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]');
      (Array.isArray(pendList) ? pendList : []).forEach(function (p) { if (p.payload && payload.submissionId && p.payload.submissionId === payload.submissionId) storedEv = p.ev; });
    } catch (_) {}
    var entry = { kind: isEdit ? 'edit' : 'new', targetId: isEdit ? String(payload.targetId) : '', ev: storedEv || payload, submissionId: payload.submissionId || '' };
    setTimeout(function () { keVerifyAsync(entry, 12, 8000, true); }, 3000);
  }
  $('ke-send').onclick = function () { keDoSendSafe(false, $('ke-send')); };
  $('ke-send-cont').onclick = function () { keDoSendSafe(true, $('ke-send-cont')); };
  keBindPress('ke-send'); keBindPress('ke-send-cont');
  /* ================= パリティ第3弾（v626、2026-12-08） =================
     スペース版との差分表（editor-parity-spec）のうち、シート列や GAS の
     追加を要しないもの: ジャンプバー＋必須進捗／下書き（自動保存と再開）／
     料金の補助チップ（ドリンク表記・定型文）／画像の並び替え・削除／
     出演者・タイトルの候補／関連イベントの検索チップ／タイムテーブルの
     補助（出演者から生成・テキスト取り込み・一括シフト）／複製して
     新規作成／削除の送信／保存して続けて登録 */
  /* ---------- ジャンプバー＋必須進捗 ---------- */
  var REQUIRED_SECTIONS = { '1 タイトル': 'ke-title', '2 日付': 'ke-date', '4 会場': 'ke-venue', '6 カテゴリ': 'ke-category' };
  function syncScrollPad() {
    var bar = $('ke-jumpbar'); if (!bar || !dlg) return;
    var mode = $('ke-jump-mode') ? $('ke-jump-mode').value : 'follow';
    var h = (mode === 'follow' && !bar.classList.contains('jhide')) ? bar.offsetHeight : 0;
    dlg.style.scrollPaddingTop = (52 + h) + 'px';
  }
  var jumpProgQueued = false;
  function jumpProgress() {
    /* 入力のたびに offsetHeight 読みでレイアウトを強制しないよう
       1フレームにまとめる（ボタンの反応を塞がない） */
    if (jumpProgQueued) return;
    jumpProgQueued = true;
    requestAnimationFrame(function () { jumpProgQueued = false; jumpProgressNow(); });
  }
  function jumpProgressNow() {
    var names = Object.keys(REQUIRED_SECTIONS), done = 0, miss = {};
    names.forEach(function (n) { var el = $(REQUIRED_SECTIONS[n]); var ok = el && String(el.value || '').trim(); if (ok) done++; else miss[n] = 1; });
    var prog = $('ke-jump-prog');
    if (prog) prog.textContent = '必須項目 ' + done + '/' + names.length + '（' + Math.round(done / names.length * 100) + '%）' + (done < names.length ? ' — 未入力: ' + names.filter(function (n) { return miss[n]; }).join('・') : '');
    var btns = $('ke-jump-btns');
    if (btns) btns.querySelectorAll('button').forEach(function (b) { b.classList.toggle('miss', !!miss[b.getAttribute('data-sec')]); });
    syncScrollPad();
  }
  (function buildJumpBar() {
    var box = $('ke-jump-btns'); if (!box) return;
    secHeads.forEach(function (secRec) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = secRec.name; b.setAttribute('data-sec', secRec.name);
      b.addEventListener('click', function () {
        secRec.body.classList.add('open'); secRec.head.classList.add('open');
        var head = secRec.head;
        requestAnimationFrame(function () {
          // 固定表示の見出し（44px）と、ついてくるジャンプバーに隠れない位置へ
          var mode = $('ke-jump-mode') ? $('ke-jump-mode').value : 'follow';
          var bar = $('ke-jumpbar');
          var off = 52 + (mode === 'follow' && bar ? bar.offsetHeight : 0);
          var r = head.getBoundingClientRect();
          var sr = dlg.getBoundingClientRect();
          dlg.scrollTo({ top: dlg.scrollTop + (r.top - sr.top) - off, behavior: 'smooth' });
        });
      });
      box.appendChild(b);
    });
  })();
  /* ---------- 下書き（自動保存・再開） ---------- */
  /* 保存状態（2026-12-19 保存安定化）: keDirty=未保存の変更、
     keEditGen=編集の世代（送信中に増えた分を未保存として残す）、
     keUnverifiedIds=シート読み戻し未確認の送信ID集合 */
  var keDirty = false, keEditGen = 0, keUnverifiedIds = {};
  /* 保存後すぐ次へ（2026-12-19 Kota指示）: 送信箱へ保持できた時点で
     編集画面を閉じて次の作業へ行ける。keFormGen はフォームの世代で、
     次の編集を始めた後に前の送信完了処理が新しい入力を触らないための印。
     keOutboxHeldGen は保持時点の編集世代（追加編集があれば未保存として扱う） */
  var keFormGen = 0, keOutboxHeldGen = -1, keOutboxHeld = false;
  function keMarkUnverified(id) { if (id) keUnverifiedIds[id] = 1; }
  function keHasUnverified() {
    var ids = Object.keys(keUnverifiedIds);
    if (!ids.length) return false;
    /* 反映待ちから外れた（反映済み・取り消し）送信は未確認扱いを終える */
    try {
      var list = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]');
      var alive = {};
      (Array.isArray(list) ? list : []).forEach(function (p) { if (p.payload && p.payload.submissionId) alive[p.payload.submissionId] = 1; });
      ids.forEach(function (id) { if (!alive[id]) delete keUnverifiedIds[id]; });
    } catch (_) {}
    return Object.keys(keUnverifiedIds).length > 0;
  }
  var DRAFT_KEY = 'kg_editor_draft_v1';
  var draftTimer = null;
  function collectFormState() {
    var st = { v: 2, ts: Date.now(), draftId: keDraftId(), fields: {}, checks: {}, tt: ttRows(), ttStages: ttStagesFromBlocks() };
    ['ke-kind', 'ke-target', 'ke-paste', 'ke-images', 'ke-title', 'ke-date', 'ke-dateend', 'ke-time', 'ke-start', 'ke-end', 'ke-venue', 'ke-venuespace', 'ke-venues', 'ke-performers', 'ke-appearing', 'ke-absent', 'ke-cancelled', 'ke-category', 'ke-categories', 'ke-subcategories', 'ke-area', 'ke-price', 'ke-ticket', 'ke-tickets', 'ke-linkweb', 'ke-linkx', 'ke-linkig', 'ke-linkeventpage', 'ke-photonote', 'ke-desc', 'ke-organizer', 'ke-orgweb', 'ke-orgx', 'ke-orgig', 'ke-notes', 'ke-related', 'ke-next-title', 'ke-next-date', 'ke-next-dateend', 'ke-next-venue', 'ke-next-image', 'ke-wiki-src', 'ke-quick-text'].forEach(function (id) { var el = $(id); if (el) st.fields[id] = el.value; });
    ['ke-isfree', 'ke-collab', 'ke-closed', 'ke-tba', 'ke-next-inherit', 'ke-perf-none', 'ke-view-live', 'ke-view-delayed', 'ke-view-paid', 'ke-view-free'].forEach(function (id) { var el = $(id); if (el) st.checks[id] = !!el.checked; });
    st.pref = $('ke-pref').value; st.source = $('ke-source').value;
    /* 添付画像（貼り付け・ドロップ）も下書きに保持する。従来は保持されず、
       送信前にタブ・PWAが落ちると画像だけ消えた。縮小版を合計約900KBまで（不足時は古い下書きの画像から外す） */
    st.staged = [];
    var stagedBytes = 0;
    (typeof stagedImages !== 'undefined' ? stagedImages : []).forEach(function (im) {
      var sm = im.small || im;
      if (sm && sm.b64 && stagedBytes + sm.b64.length <= 900000) {
        st.staged.push({ name: im.name, mime: 'image/jpeg', b64: sm.b64 });
        stagedBytes += sm.b64.length;
      }
    });
    st.imagesTouched = !!imagesTouched;
    st.stagedExpected = (typeof stagedImages !== 'undefined' ? stagedImages.length : 0);
    if (st.staged.length < st.stagedExpected) st.stagedDropped = true;
    st.keEndAuto = keEndAutoValue; st.keStartAuto = keStartAutoValue;
    return st;
  }
  function applyFormState(st) {
    if (!st) return;
    keFormGen++;
    Object.keys(st.fields || {}).forEach(function (id) { var el = $(id); if (el) el.value = st.fields[id]; });
    Object.keys(st.checks || {}).forEach(function (id) { var el = $(id); if (el) el.checked = !!st.checks[id]; });
    if (st.pref) $('ke-pref').value = st.pref;
    if (st.source) $('ke-source').value = st.source;
    keEndAutoValue = st.keEndAuto || ''; keStartAutoValue = st.keStartAuto || '';
    if (st.ttStages && st.ttStages.length) ttWriteStages(st.ttStages); else ttWriteStages(ttStagesFromRows(st.tt || []));
    imagesTouched = (typeof st.imagesTouched === 'boolean') ? st.imagesTouched : !!((st.fields || {})['ke-images'] || '').trim();
    if (Array.isArray(st.staged)) {
      stagedImages = st.staged.map(function (im) { var du = im.dataUrl || ('data:' + (im.mime || 'image/jpeg') + ';base64,' + im.b64); return { name: im.name, mime: im.mime || 'image/jpeg', b64: im.b64, dataUrl: du, small: { b64: im.b64, dataUrl: du } }; });
      if (typeof renderStaged === 'function') renderStaged();
      if (stagedImages.length) imagesTouched = true;
    }
    if (st.stagedDropped) { try { status('下書きの添付画像の一部は端末容量上限で保持できていません。必要な画像は再添付してください。'); } catch (_) {} }
    loadedEventId = ''; ttTouched = true; noteTouched = true;
    syncChipsFromFields(); applyPerfNoneLock(); perfPreview(); imgPreview(); updatePcAuto(); keDateCheck(); openFilledSections(); renderRelChips(); jumpProgress(); buildVenueRows(); buildTicketRows();
  }
  function draftSyncPush() { try { if (window.kgUdPushSoon) window.kgUdPushSoon(); } catch (_) {} }
  /* 複数下書き（2026-12-19 Kota指示「快適に更新を続けられるように」）:
     従来は下書き1件分で、別イベントの編集を始めると前の下書きが上書きされた。
     対象ID（新規は下書きID）ごとに最大12件保持する。旧キー
     kg_editor_draft_v1 は最新1件の写しとして残し、アカウント同期と
     旧版の再開経路を壊さない */
  var DRAFTS_KEY = 'kg_editor_drafts_v2';
  var keSaveStage = '';
  function keSetSaveStage(stage, extra) {
    keSaveStage = stage;
    var el = $('ke-savestate'); if (!el) return;
    var t = new Date(), hm = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2) + ':' + ('0' + t.getSeconds()).slice(-2);
    var map = {
      dirty: '保存状態：未保存の変更があります（下書き保存待ち）',
      draft: '保存状態：下書き保存済み ' + hm + '（この端末・アカウント。ガイドへは未反映）',
      prepare: '保存状態：下書き保存済み・裏で掲載準備済み（未送信。ガイドへは未反映）',
      sending: '保存状態：送信中…（内容は送信箱に保持済み）',
      accepted: '保存状態：受付済み・シート未確認（反映待ち。まだ保存完了ではありません）',
      failed: '保存状態：未達・自動再送対象（内容は送信箱と下書きに保持中）',
      verified: '保存状態：保存完了（シートへの反映を確認済み）'
    };
    el.textContent = (map[stage] || '') + (extra ? ' ' + extra : '');
    el.style.color = stage === 'verified' ? '#1a7f37' : (stage === 'failed' ? '#b92b37' : (stage === 'accepted' || stage === 'dirty' ? '#b26a00' : ''));
  }
  function keDraftKeyOf(st) {
    var f = (st && st.fields) || {};
    if (f['ke-kind'] === 'edit' && String(f['ke-target'] || '').trim()) return 'edit:' + String(f['ke-target']).trim();
    return 'new:' + ((st && st.draftId) || ((f['ke-title'] || '') + '|' + (f['ke-date'] || '') + '|' + (f['ke-venue'] || '')));
  }
  function keLoadDraftMap() {
    var map = {};
    try { var o = JSON.parse(localStorage.getItem(DRAFTS_KEY) || 'null'); if (o && typeof o === 'object' && o.drafts) map = o.drafts; } catch (_) {}
    if (!Object.keys(map).length) {
      try { var legacy = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (legacy && legacy.fields) map[keDraftKeyOf(legacy)] = legacy; } catch (_) {}
    }
    return map;
  }
  function keDraftTombstones() {
    try { var o = JSON.parse(localStorage.getItem(DRAFTS_KEY) || 'null'); return (o && o.deleted && typeof o.deleted === 'object') ? o.deleted : {}; } catch (_) { return {}; }
  }
  function keWriteDraftMap(map, deletedOpt) {
    var keys = Object.keys(map).sort(function (a, b) { return (map[b].ts || 0) - (map[a].ts || 0); });
    keys.slice(12).forEach(function (k) { delete map[k]; });
    /* 削除の墓標: 同期の和集合合流で、反映済み・破棄した下書きが
       他端末やサーバー側の写しから復活しないようにする。
       墓標より新しい保存（削除後の再編集）は残す */
    var deleted = deletedOpt || keDraftTombstones();
    Object.keys(deleted).forEach(function (k) {
      if (Date.now() - deleted[k] > 30 * 24 * 3600 * 1000) delete deleted[k];
      else if (map[k] && (map[k].ts || 0) <= deleted[k]) delete map[k];
    });
    function tryWrite(m) {
      try {
        var raw = JSON.stringify({ v: 2, ts: Date.now(), drafts: m, deleted: deleted });
        localStorage.setItem(DRAFTS_KEY, raw);
        return localStorage.getItem(DRAFTS_KEY) === raw;
      } catch (_) { return false; }
    }
    if (tryWrite(map)) return true;
    /* 容量不足: 古い下書きの添付画像から外し、本文は必ず残す */
    var slim = JSON.parse(JSON.stringify(map));
    var oldFirst = Object.keys(slim).sort(function (a, b) { return (slim[a].ts || 0) - (slim[b].ts || 0); });
    for (var i = 0; i < oldFirst.length; i++) {
      if (slim[oldFirst[i]].staged && slim[oldFirst[i]].staged.length) {
        slim[oldFirst[i]].staged = [];
        slim[oldFirst[i]].stagedDropped = true;
        if (tryWrite(slim)) { Object.keys(map).forEach(function (k) { map[k] = slim[k]; }); return true; }
      }
    }
    return false;
  }
  function keMirrorLegacyDraft(map) {
    var keys = Object.keys(map).sort(function (a, b) { return (map[b].ts || 0) - (map[a].ts || 0); });
    try {
      if (keys.length) localStorage.setItem(DRAFT_KEY, JSON.stringify(map[keys[0]]));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (_) {}
  }
  function saveDraftNow() {
    try {
      var st = collectFormState();
      var has = ((st.fields['ke-title'] || '').trim() || (st.fields['ke-performers'] || '').trim() || (st.fields['ke-desc'] || '').trim() || (st.fields['ke-wiki-src'] || '').trim() || (st.fields['ke-quick-text'] || '').trim() || (st.fields['ke-images'] || '').trim() || (st.staged && st.staged.length));
      var map = keLoadDraftMap();
      var key = keDraftKeyOf(st);
      if (!has) {
        if (map[key]) { delete map[key]; keWriteDraftMap(map); keMirrorLegacyDraft(map); draftSyncPush(); }
        return;
      }
      var prev = map[key];
      if (prev) {
        var a = Object.assign({}, prev, { ts: 0 }), b = Object.assign({}, st, { ts: 0 });
        if (JSON.stringify(a) === JSON.stringify(b)) return;
      }
      map[key] = st;
      if (keWriteDraftMap(map)) { keMirrorLegacyDraft(map); draftSyncPush(); keSetSaveStage(keSaveStage === 'accepted' || keSaveStage === 'sending' ? keSaveStage : 'draft'); }
      else keSetSaveStage('failed', '（端末容量不足で下書きを保存できませんでした）');
    } catch (_) {}
  }
  function scheduleDraftSave(markDirty) {
    if (markDirty !== false) { keDirty = true; keEditGen++; keSetSaveStage('dirty'); }
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, 800);
    schedulePrepare();
  }
  /* 裏で掲載準備（2026-12-16 Kota指示）: 下書きは従来どおり残しながら、
     入力中に画像保存・下書き行作成をGAS側で進め、保存時は即時適用する。
     画像なし編集でも動かす（2026-12-19）。ロック競合を避けるため
     画像なしは入力停止30秒後・画像ありは10秒後、内容が変わったときだけ送る */
  var prepareTimer = null, prepareBusy = false, lastPrepareKey = '';
  function keDraftId() {
    try {
      var id = localStorage.getItem('kg_editor_draft_id_v1');
      if (!id) { id = 'draft-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('kg_editor_draft_id_v1', id); }
      return id;
    } catch (_) { return 'draft-' + Date.now().toString(36); }
  }
  function schedulePrepare() {
    if (prepareTimer) clearTimeout(prepareTimer);
    var hasImg = (typeof stagedImages !== 'undefined' && stagedImages.length) || imagesTouched;
    prepareTimer = setTimeout(kePrepareDraft, hasImg ? 10000 : 30000);
  }
  async function kePrepareDraft() {
    if (prepareBusy || keSending) return;
    var title = ($('ke-title') || {}).value || '', date = ($('ke-date') || {}).value || '', venue = ($('ke-venue') || {}).value || '';
    if (!title.trim() || !date || !venue.trim()) return;
    var submitter = currentSubmitter();
    if (submitter !== 'admin' && submitter.indexOf('member:') !== 0) return;
    var gen = keEditGen;
    var payload = buildEventPayload(stagedImages.slice(0, 30));
    var key = keSubmissionId(payload);
    if (key === lastPrepareKey) return;
    payload.kind = 'draftPrepare';
    payload.draftId = keDraftId();
    prepareBusy = true;
    try {
      var res = await window.KGSendPayload(payload, null);
      if (res && res.ok) {
        lastPrepareKey = key;
        if (gen === keEditGen && !keDirty) keSetSaveStage('prepare');
        if (res.warnings && res.warnings.length) status('掲載準備中：' + res.warnings.join('・'));
      }
    } catch (_) {} finally { prepareBusy = false; }
  }
  function clearDraft(keyOpt) {
    try {
      var map = keLoadDraftMap();
      var key = keyOpt || keDraftKeyOf(collectFormState());
      if (map[key]) {
        delete map[key];
        var deleted = keDraftTombstones(); deleted[key] = Date.now();
        keWriteDraftMap(map, deleted); keMirrorLegacyDraft(map); draftSyncPush();
      }
      else if (!keyOpt && localStorage.getItem(DRAFT_KEY) != null && !Object.keys(map).length) { localStorage.removeItem(DRAFT_KEY); draftSyncPush(); }
    } catch (_) {}
  }
  function refreshDraftBar() {
    var bar = $('ke-draftbar'); if (!bar) return;
    var map = keLoadDraftMap();
    var keys = Object.keys(map).sort(function (a, b) { return (map[b].ts || 0) - (map[a].ts || 0); });
    if (!keys.length) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    var titleEl = $('ke-draft-title');
    if (titleEl) titleEl.textContent = '下書きが残っています（' + keys.length + '件）';
    var list = $('ke-draft-list'); if (!list) return;
    list.innerHTML = keys.map(function (k) {
      var st = map[k], f = st.fields || {};
      var label = (f['ke-kind'] === 'edit' ? '修正' : '新規') + '：' + (f['ke-title'] || '（タイトル未入力）') + ' ' + (f['ke-date'] || '') + (f['ke-venue'] ? ' ＠' + f['ke-venue'] : '');
      return '<div style="display:flex;gap:6px;align-items:center;padding:6px 0;border-top:1px solid #dbe7f5">'
        + '<span style="flex:1;font-size:13px">' + escT(label) + '<br><span class="mini">保存日時: ' + fmtTs(st.ts) + (st.staged && st.staged.length ? '／添付画像' + st.staged.length + '枚' : '') + (st.stagedDropped ? '／添付画像は容量不足で保持できていません' : '') + '</span></span>'
        + '<button type="button" data-draft-resume="' + escA(k) + '" style="min-height:36px">再開</button>'
        + '<button type="button" data-draft-discard="' + escA(k) + '" style="min-height:36px">破棄</button></div>';
    }).join('');
    list.querySelectorAll('[data-draft-resume]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!keGuardOverwrite('下書きの再開')) return;
        var st = keLoadDraftMap()[b.getAttribute('data-draft-resume')];
        if (st) {
          if (st.draftId) { try { localStorage.setItem('kg_editor_draft_id_v1', st.draftId); } catch (_) {} }
          applyFormState(st); keDirty = false; keSetSaveStage('draft'); status('下書きを再開しました。');
        }
        bar.style.display = 'none';
      });
    });
    list.querySelectorAll('[data-draft-discard]').forEach(function (b) {
      b.addEventListener('click', function () {
        clearDraft(b.getAttribute('data-draft-discard'));
        refreshDraftBar(); status('下書きを破棄しました。');
      });
    });
  }
  dlg.addEventListener('input', function (e) { jumpProgress(); scheduleDraftSave(!(e.target && KE_DIRTY_IGNORE[e.target.id])); });
  dlg.addEventListener('change', function (e) { jumpProgress(); scheduleDraftSave(!(e.target && KE_DIRTY_IGNORE[e.target.id])); });
  /* タブ切替・バックグラウンド・PWA終了で下書きを取りこぼさない。
     beforeunload は iOS/PWA で発火しないことがあるため pagehide と
     visibilitychange(hidden) でも即時保存する（2026-12-19） */
  window.addEventListener('pagehide', function () { if (dlg.open) saveDraftNow(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && dlg.open) saveDraftNow(); });
  /* ---------- 保存事故対策（2026-12-19 Kota指示） ----------
     「保存されたと思って編集ページを閉じたが保存されていなかった」事故の再発防止。
     未保存の変更・送信中・シート未確認の送信がある間は、閉じる操作と
     ページ離脱で必ず警告する。送信中は閉じさせない */
  var KE_DIRTY_IGNORE = { 'ke-pick-q': 1, 'ke-rel-q': 1, 'ke-reuse-q': 1, 'ke-tmpl-q': 1, 'ke-url-in': 1, 'ke-perf-add': 1 };
  /* 送信した下書きに送信IDの印を付ける。送信後に追加編集すると
     saveDraftNow が印なしの内容で上書きするため、反映確認で消えるのは
     送信時点のままの下書きだけになる（新しい未保存分を消さない） */
  function keMarkDraftSent(submissionId) {
    try {
      var map = keLoadDraftMap();
      var key = keDraftKeyOf(collectFormState());
      if (map[key] && submissionId) {
        map[key].sentSubmissionId = submissionId;
        map[key].sentAt = Date.now();
        keWriteDraftMap(map); keMirrorLegacyDraft(map); draftSyncPush();
      }
    } catch (_) {}
  }
  function keMarkVerified(entry, keepStage) {
    var sid = (entry && (entry.submissionId || (entry.ev && entry.ev.submissionId) || (entry.payload && entry.payload.submissionId))) || '';
    if (sid) delete keUnverifiedIds[sid];
    /* まとめ判定で古い送信を確認したとき、編集中フォームの保存状態表示を
       上書きしない。追加入力が無ければ自動確認完了でもステータスへ明示する */
    if (!keepStage) {
      keSetSaveStage('verified');
      if (!keDirty) status('✓ 保存完了（シートへの反映を確認済みです）。');
    }
    /* シート読み戻しで確認できた送信は反映待ちから外す（2026-12-29
       Kota指摘）: 従来は verifiedOnSheet の印だけ付け、本体判定の
       全項目差分で未反映扱いのまま「保存確認済・仮表示」と一覧に
       残り続けた。確認済み＝反映済みとして即座に消し、墓標同期で
       他端末・別ブラウザの一覧と仮表示も消えるようにする */
    if (sid) {
      try {
        var plist = JSON.parse(localStorage.getItem('kg_trial_pending_events_v1') || '[]');
        if (Array.isArray(plist)) {
          var remain = plist.filter(function (p) { return !(p && p.payload && p.payload.submissionId === sid); });
          if (remain.length !== plist.length) {
            keWritePendings(remain);
            window.dispatchEvent(new CustomEvent('kg:pending-change'));
          }
        }
      } catch (_) {}
    }
    try {
      var map = keLoadDraftMap();
      var curKey = '';
      try { curKey = keDraftKeyOf(collectFormState()); } catch (_) {}
      Object.keys(map).forEach(function (k) {
        var st = map[k], f = st.fields || {};
        /* 印が一致する下書きだけ消す。印のない旧下書きは、送信より前に
           保存された同一対象のものだけ（送信後の追加編集は ts が新しい） */
        var hit = !!(sid && st.sentSubmissionId && st.sentSubmissionId === sid);
        if (!hit && !st.sentSubmissionId && entry && entry.ts && (st.ts || 0) <= entry.ts + 60000) {
          hit = (entry.targetId && k === 'edit:' + String(entry.targetId))
            || (entry.ev && entry.ev.title && (f['ke-title'] || '') === entry.ev.title && (f['ke-date'] || '') === (entry.ev.date || ''));
        }
        if (hit && !(k === curKey && keDirty && keEditGen !== keOutboxHeldGen)) clearDraft(k);
      });
      if (typeof refreshDraftBar === 'function') refreshDraftBar();
    } catch (_) {}
  }
  /* 別タブでの送信完了・シート反映確認をこのタブの編集画面にも即時反映する */
  window.addEventListener('storage', function (ev) {
    if (!ev || ev.key !== 'kg_trial_pending_events_v1') return;
    try { if (typeof renderSubs === 'function') renderSubs(); } catch (_) {}
    try {
      var curPend = JSON.parse(ev.newValue || '[]');
      if (!Array.isArray(curPend)) curPend = [];
      var activeIds = {};
      curPend.forEach(function (p) {
        var psid = p && p.payload && p.payload.submissionId;
        if (psid) activeIds[psid] = p;
      });
      var anyCleared = false;
      Object.keys(keUnverifiedIds).forEach(function (usid) {
        var hit = activeIds[usid];
        if (!hit || hit.verifiedOnSheet) { delete keUnverifiedIds[usid]; anyCleared = true; }
      });
      if (anyCleared && !keDirty && !keSending) {
        keSetSaveStage('verified');
        status('✓ 保存完了（別タブまたは自動確認でシートへの反映を確認しました）。');
      }
    } catch (_) {}
  });
  function keCloseGuardReason() {
    /* 送信箱へ保持済みで追加編集が無ければ、送信中・シート未確認でも
       閉じて次の作業へ行ける（再送・反映確認は裏で続く）。保持できて
       いない送信中と、保持後の追加編集だけ警告する */
    if (keSending && !keOutboxHeld) return 'sending';
    if (keOutboxHeld && keEditGen === keOutboxHeldGen) return '';
    if (keDirty) return 'dirty';
    if (keHasUnverified() && !keOutboxHeld) return 'unverified';
    return '';
  }
  /* 編集中の内容を別の読み込み・新規開始で上書きする前の確認（2026-12-19）。
     パネル／ポップアップ表示では背後を操作できるため、別イベントの編集を
     開いただけで未保存分が消える経路があった。送信中は上書きさせない */
  function keGuardOverwrite(actionLabel) {
    if (keSending && !keOutboxHeld) { status('送信の保持処理中です。少しだけお待ちください。'); return false; }
    if (keOutboxHeld && keEditGen === keOutboxHeldGen) return true;
    if (!keDirty) return true;
    saveDraftNow();
    return window.confirm('未保存の変更があります。' + (actionLabel || '読み込み') + 'で現在の入力を上書きしますか？\n（現在の入力は下書きに保存してから進みます）');
  }
  function keConfirmClose() {
    var r = keCloseGuardReason();
    if (!r) return true;
    if (r === 'sending') { status('送信内容を保持しているところです。保持が終わるまで編集ページを閉じないでください。'); return false; }
    saveDraftNow();
    var msg = r === 'dirty'
      ? '未保存の変更があります。保存せずに閉じますか？\n（入力内容は下書きとしてこの端末・アカウントに残りますが、ガイドへは反映されません）'
      : '送信は受け付けましたが、シートへ届いたことをまだ確認できていません。\n届いていなかった場合、閉じると気づけないことがあります。内容は「反映待ち」と下書きに保持され、再送できます。それでも閉じますか？';
    return window.confirm(msg);
  }
  window.__kgEditorCloseGuard = keConfirmClose;
  dlg.addEventListener('cancel', function (e) { if (!keConfirmClose()) e.preventDefault(); });
  dlg.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.kg-closebar button, #ke-cancel') : null;
    if (!b) return;
    if (!keConfirmClose()) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  window.addEventListener('beforeunload', function (e) {
    if (!dlg.open) return;
    if (!keCloseGuardReason()) return;
    saveDraftNow();
    e.preventDefault();
    e.returnValue = '';
  });
  /* ---------- 料金の補助チップ（スペース版 DRINK_PRESETS / PRICE_CHIPS と同一） ---------- */
  var DRINK_PRESETS = [['ドリンク代別', '（ドリンク代別）'], ['別途1ドリンク 500円', '（別途1ドリンク500円）'], ['別途1ドリンク 600円', '（別途1ドリンク600円）'], ['別途1ドリンク 700円', '（別途1ドリンク700円）'], ['別途1ドリンク 800円', '（別途1ドリンク800円）'], ['+1D', '（+1D）'], ['+2D', '（+2D）'], ['ドリンク代込み', '（ドリンク代込み）'], ['1ドリンク付き', '（1ドリンク付き）']];
  var PRICE_CHIPS = ['入場無料', '入場無料（ドリンク代別）', '観覧無料', '観覧無料（優先入場あり）', 'ドリンク代のみ', '一般チケット無料', '前売り', '当日', '+1ドリンク600円', '（+1D）', '要確認'];
  (function buildPriceChips() {
    var dbox = $('ke-drink-chips'), pbox = $('ke-price-chips');
    if (dbox) DRINK_PRESETS.forEach(function (p) {
      dbox.appendChild(chipBtn(p[0], false, function () {
        var el = $('ke-price');
        if (/ドリンク|[+＋][12]D/.test(String(el.value).normalize('NFKC'))) { status('ドリンク表記はすでに入っているため、追加しませんでした。'); return; }
        el.value = String(el.value).replace(/[\s　]+$/, '') + p[1];
        updatePcAuto(); scheduleDraftSave();
      }));
    });
    if (pbox) PRICE_CHIPS.forEach(function (chip) {
      pbox.appendChild(chipBtn(chip, false, function () {
        var el = $('ke-price'); var cur = el.value;
        el.value = cur ? (chip.charAt(0) === '（' || chip.charAt(0) === '+' ? cur + chip : cur + ' ' + chip) : chip;
        updatePcAuto(); scheduleDraftSave();
      }));
    });
  })();
  /* ---------- 画像の並び替え・削除（プレビューのボタン） ---------- */
  var imgPrevBox = $('ke-img-preview');
  if (imgPrevBox) imgPrevBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-imgact]'); if (!b) return;
    var idx = parseInt(b.getAttribute('data-idx'), 10), act = b.getAttribute('data-imgact');
    var urls = lines('ke-images');
    if (isNaN(idx) || idx < 0 || idx >= urls.length) return;
    if (act === 'del') urls.splice(idx, 1);
    else if (act === 'up' && idx > 0) { var t1 = urls[idx - 1]; urls[idx - 1] = urls[idx]; urls[idx] = t1; }
    else if (act === 'down' && idx < urls.length - 1) { var t2 = urls[idx + 1]; urls[idx + 1] = urls[idx]; urls[idx] = t2; }
    else return;
    imagesTouched = true;
    setLines('ke-images', urls);
    imgPreview(); scheduleDraftSave();
  });
  /* ---------- 出演者・タイトルの候補 ---------- */
  function sugButtons(box, names, attr) {
    box.innerHTML = names.map(function (k) { return '<button type="button" data-' + attr + '="' + escA(k) + '">' + escT(k) + '</button>'; }).join('');
    box.classList.add('show');
  }
  var perfInput = $('ke-performers'), perfSug = $('ke-perf-sug');
  function hidePerfSug() { if (perfSug) { perfSug.classList.remove('show'); perfSug.innerHTML = ''; } }
  function showPerfSug() {
    if (!perfSug || !dictNames.length) { hidePerfSug(); return; }
    var parts = perfInput.value.split('\n');
    var cur = (parts[parts.length - 1] || '').trim();
    if (!cur) { hidePerfSug(); return; }
    var hits = perfSuggestions(cur, 8).map(function (sg) { return sg.name; });
    if (!hits.length) { hidePerfSug(); return; }
    sugButtons(perfSug, hits, 'psug');
  }
  if (perfInput && perfSug) {
    perfInput.addEventListener('input', showPerfSug);
    perfInput.addEventListener('blur', function () { setTimeout(hidePerfSug, 150); });
    perfSug.addEventListener('mousedown', function (e) {
      var b = e.target.closest('[data-psug]'); if (!b) return;
      var parts = perfInput.value.split('\n');
      parts[parts.length - 1] = b.getAttribute('data-psug');
      perfInput.value = parts.join('\n');
      hidePerfSug(); perfPreview(); scheduleDraftSave();
    });
  }
  /* 1アーティストずつ候補で追加する入力（従来のテキストエリアはそのまま残す） */
  var perfAddInput = $('ke-perf-add'), perfAddSug = $('ke-perf-add-sug'), perfAddBtn = $('ke-perf-add-btn');
  function hidePerfAddSug() { if (perfAddSug) { perfAddSug.classList.remove('show'); perfAddSug.innerHTML = ''; } }
  function resolveArtistName(name) {
    var q = String(name || '').trim(); if (!q) return '';
    var canon = perfCanonOf(q); if (canon) return canon;
    if (dictNames.indexOf(q) >= 0) return q;
    var pre = dictNames.filter(function (n) { return n.indexOf(q) === 0; });
    if (pre.length === 1) return pre[0];
    var inc = dictNames.filter(function (n) { return n.indexOf(q) >= 0; });
    if (inc.length === 1) return inc[0];
    return q;
  }
  function addPerformerLine(name) {
    name = String(name || '').trim(); if (!name) return;
    if ($('ke-perf-none') && $('ke-perf-none').checked) { status('「出演者なし確定」がオンのため追加できません。先にチェックを外してください。'); return; }
    if (perfList().some(function (n) { return perfCanonical(n) === perfCanonical(name); })) { status('「' + perfCanonical(name) + '」は既に出演者に入っています。'); return; }
    var ta = $('ke-performers');
    var cur = ta.value.replace(/\n+$/, '');
    ta.value = (cur ? cur + '\n' : '') + name + '\n';
    perfPreview(); scheduleDraftSave();
  }
  function addPerformerFromInput() {
    if (!perfAddInput) return;
    var raw = perfAddInput.value.trim(); if (!raw) return;
    addPerformerLine(resolveArtistName(raw));
    perfAddInput.value = ''; hidePerfAddSug(); perfAddInput.focus();
  }
  if (perfAddInput && perfAddSug) {
    perfAddInput.addEventListener('input', function () {
      if (!dictNames.length) loadDictNames();
      var q = perfAddInput.value.trim();
      if (!q || !dictNames.length) { hidePerfAddSug(); return; }
      var hits = perfSuggestions(q, 8).map(function (sg) { return sg.name; });
      if (!hits.length) { hidePerfAddSug(); return; }
      sugButtons(perfAddSug, hits, 'asug');
    });
    perfAddInput.addEventListener('blur', function () { setTimeout(hidePerfAddSug, 150); });
    perfAddInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addPerformerFromInput(); } });
    perfAddSug.addEventListener('mousedown', function (e) {
      var b = e.target.closest('[data-asug]'); if (!b) return;
      addPerformerLine(b.getAttribute('data-asug'));
      perfAddInput.value = ''; hidePerfAddSug(); perfAddInput.focus();
    });
    if (perfAddBtn) perfAddBtn.addEventListener('click', addPerformerFromInput);
  }
  var titleInput = $('ke-title'), titleSug = $('ke-title-sug');
  function hideTitleSug() { if (titleSug) { titleSug.classList.remove('show'); titleSug.innerHTML = ''; } }
  function showTitleSug() {
    if (!titleSug || !window.KGEditorBridge || !window.KGEditorBridge.findByTitle) { hideTitleSug(); return; }
    var q = titleInput.value.trim();
    if (q.length < 2) { hideTitleSug(); return; }
    var hits = window.KGEditorBridge.findByTitle(q, 6).map(function (h) { return h.title; }).filter(function (t, i, a) { return a.indexOf(t) === i && t !== q; });
    if (!hits.length) { hideTitleSug(); return; }
    sugButtons(titleSug, hits, 'tsug');
  }
  if (titleInput && titleSug) {
    titleInput.addEventListener('input', showTitleSug);
    titleInput.addEventListener('blur', function () { setTimeout(hideTitleSug, 150); });
    titleSug.addEventListener('mousedown', function (e) {
      var b = e.target.closest('[data-tsug]'); if (!b) return;
      titleInput.value = b.getAttribute('data-tsug');
      hideTitleSug(); jumpProgress(); scheduleDraftSave();
    });
  }
  /* ---------- 関連イベント（検索チップ） ---------- */
  function relatedIds() { return $('ke-related').value.split(/[、,\s]+/).map(function (x) { return x.trim(); }).filter(function (x) { return /^\d+$/.test(x); }); }
  /* 関連イベントへの追加（スペース版と同じガード: 自分自身・重複・最大50件） */
  function addRelatedId(id) {
    id = String(id);
    var selfId = $('ke-kind').value === 'edit' ? $('ke-target').value.trim() : '';
    if (selfId && id === selfId) { status('編集中のイベント自身は関連イベントにできません。'); return false; }
    var ids = relatedIds();
    if (ids.indexOf(id) >= 0) { status('そのイベントは既に関連イベントに追加されています。'); return false; }
    if (ids.length >= 50) { status('関連イベントは最大50件までです。'); return false; }
    ids.push(id); $('ke-related').value = ids.join(', '); renderRelChips(); scheduleDraftSave();
    return true;
  }
  function renderRelChips() {
    var box = $('ke-rel-chips'); if (!box) return;
    box.innerHTML = relatedIds().map(function (id) {
      var t = '';
      if (window.KGEditorBridge && window.KGEditorBridge.getById) { var ev = window.KGEditorBridge.getById(id); if (ev) t = '「' + ev.title + '」' + (ev.date ? ' ' + ev.date : ''); }
      return '<span class="ke-rel-chip">' + escT(t || ('ID ' + id)) + '<button type="button" data-reldel="' + id + '" aria-label="関連から外す">×</button></span>';
    }).join('');
  }
  var relChipsBox = $('ke-rel-chips');
  if (relChipsBox) relChipsBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-reldel]'); if (!b) return;
    var id = b.getAttribute('data-reldel');
    $('ke-related').value = relatedIds().filter(function (x) { return x !== id; }).join(', ');
    renderRelChips(); scheduleDraftSave();
  });
  var relInput = $('ke-related');
  if (relInput) relInput.addEventListener('input', renderRelChips);
  var relQ = $('ke-rel-q'), relList = $('ke-rel-list');
  if (relQ && relList) relQ.addEventListener('input', function () {
    var q = relQ.value.trim();
    relList.innerHTML = '';
    if (!q || !window.KGEditorBridge || !window.KGEditorBridge.findByTitle) return;
    window.KGEditorBridge.findByTitle(q, 8).forEach(function (h) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px;font-size:14px';
      b.textContent = '「' + h.title + '」 ' + (h.date || '') + (h.venue ? ' ＠ ' + h.venue : '') + '（ID ' + h.id + '）';
      b.onclick = function () {
        addRelatedId(h.id);
        relList.innerHTML = '';
      };
      relList.appendChild(b);
    });
  });
  /* ---------- 次回開催の簡易登録 ---------- */
  var nextCreateBtn = $('ke-next-create');
  if (nextCreateBtn) nextCreateBtn.addEventListener('click', async function () {
    try {
      if ($('ke-kind').value !== 'edit' || !$('ke-target').value.trim() || !loadedEventId) { status('次回開催の簡易登録は、修正でイベントを読み込んでから使ってください。'); return; }
      var nTitle = $('ke-next-title').value.trim() || $('ke-title').value.trim();
      var nDate = $('ke-next-date').value;
      var nEnd = $('ke-next-dateend').value;
      var nVenue = $('ke-next-venue').value.trim() || $('ke-venue').value.trim();
      if (!nTitle || !nDate) { status('次回分のタイトルと開催日を入力してください。'); return; }
      if (nEnd && nEnd < nDate) { status('次回分の終了日は開始日以降の日付にしてください。'); return; }
      if (relatedIds().length >= 50) { status('関連イベントは最大50件までです。'); return; }
      if (!kgLoggedIn()) { applyEditorGate(); status('ログインが必要です。ログインしてから送信してください。'); return; }
      if (!cfg.formAction && !cfg.uploadEndpoint) { status('送信先が未設定です（受付の準備中）。'); return; }
      var payload = {
        kind: 'nextEvent',
        baseTargetId: $('ke-target').value.trim(),
        snapshot: buildEventPayload([]),
        nextTitle: nTitle, nextDate: nDate, nextDateEnd: nEnd, nextVenue: nVenue,
        nextInherit: $('ke-next-inherit').checked,
        nextImageUrl: $('ke-next-image').value.trim(),
        submitter: currentSubmitter(),
        _subject: '【編集入力】次回開催の簡易登録：' + nTitle, _template: 'table', _captcha: 'false'
      };
      payload.submissionId = keSubmissionId(payload);
      var nextEv = { title: nTitle, date: nDate, venue: nVenue };
      savePendingGeneric(payload, nextEv, 'sending', '');
      keMarkUnverified(payload.submissionId);
      nextCreateBtn.disabled = true;
      status('次回分を送信しています…');
      var nextOk = await kgSendPayload(payload, null);
      if (nextOk) {
        savePendingGeneric(payload, nextEv, 'accepted', '');
        status('次回分（' + nDate + '「' + nTitle + '」）の簡易登録を受け付けました。シートへ届いて読み戻せるまで「反映待ち」に保持します。');
      } else {
        var nextErr = (window.__kgLastSend && window.__kgLastSend.error) || '';
        savePendingGeneric(payload, nextEv, 'failed', nextErr);
        status('次回分を送信できませんでした' + (nextErr ? '：' + nextErr : '') + '。内容は「反映待ち」に保持し、自動で再送します。');
      }
    } catch (e) {
      status('次回開催の簡易登録でエラーが発生しました（' + (e && e.message ? e.message : e) + '）。内容は「反映待ち」に保持され、自動で再送します。');
    } finally {
      nextCreateBtn.disabled = false;
    }
  });
  /* ---------- 複製して新規作成 ---------- */
  var dupBtn = $('ke-duplicate');
  if (dupBtn) dupBtn.addEventListener('click', function () {
    if ($('ke-kind').value !== 'edit' || !$('ke-target').value.trim()) { status('複製は、修正でイベントを読み込んでから使ってください。'); return; }
    $('ke-kind').value = 'new';
    $('ke-target').value = '';
    loadedEventId = ''; unloadedSnapshot = null; dupArmKey = ''; pastArmKey = '';
    status('複製しました。このまま送信すると新しいイベントとして登録されます。タイトルや日付を確認してください。');
    scheduleDraftSave();
  });
  /* ---------- 削除の送信 ---------- */
  var deleteArmed = false;
  var delBtn = $('ke-delete');
  if (delBtn) delBtn.addEventListener('click', async function () {
    var tid = $('ke-target').value.trim();
    if ($('ke-kind').value !== 'edit' || !tid) { status('削除は、修正でイベントを読み込んでから使ってください。'); return; }
    if (!deleteArmed) { deleteArmed = true; $('ke-delete-note').style.display = ''; status('削除の確認です。取り消せません。'); return; }
    keCatSyncFromDesc();
    deleteArmed = false; $('ke-delete-note').style.display = 'none';
    if (!kgLoggedIn()) { applyEditorGate(); status('ログインが必要です。ログインしてから送信してください。'); return; }
    if (!cfg.formAction && !cfg.uploadEndpoint) { status('送信先が未設定です（受付の準備中）。'); return; }
    var submitter = '未ログイン';
    try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1')) submitter = 'admin'; } catch (_) {}
    if (submitter === '未ログイン') { try { if (localStorage.getItem('kg_guest_mode_v1') === '1') submitter = 'guest'; } catch (_) {} }
    if (submitter === '未ログイン') { try { if (!window.kgPreviewPublic || !window.kgPreviewPublic()) { var ms = JSON.parse(localStorage.getItem('kg_member_session_v2') || 'null'); if (ms && ms.acct) submitter = 'member:' + ms.acct.slice(0, 12); } } catch (_) {} }
    var payload = { kind: 'delete', targetId: tid, title: $('ke-title').value.trim(), date: $('ke-date').value, venue: ($('ke-venue') ? $('ke-venue').value : ''), submitter: submitter, _subject: '【編集入力】削除：' + $('ke-title').value.trim(), _template: 'table', _captcha: 'false' };
    payload.submissionId = keSubmissionId(payload);
    var delEv = { title: payload.title, date: payload.date, venue: payload.venue };
    savePendingGeneric(payload, delEv, 'sending', '');
    keMarkUnverified(payload.submissionId);
    delBtn.disabled = true;
    status('削除を送信しています…');
    try {
      var delOk = await kgSendPayload(payload, null);
      if (!delOk) { var delErr = (window.__kgLastSend && window.__kgLastSend.error) || ''; savePendingGeneric(payload, delEv, 'failed', delErr); status((delErr ? ('削除を送信できませんでした：' + delErr) : '削除を送信できませんでした。') + '内容は「反映待ち」に保持し、自動で再送します。'); return; }
      savePendingGeneric(payload, delEv, 'accepted', '');
      status('削除を受け付けました。まだ完了ではありません。シートから消えたことを読み戻し確認できるまで「反映待ち」に保持します。');
    } catch (e) { savePendingGeneric(payload, delEv, 'failed', '応答なし'); status('削除の送信確認ができませんでした。内容は「反映待ち」に保持し、自動で再送します。'); }
    finally { delBtn.disabled = false; }
  });
  /* ================= タイムテーブル パリティ（v655、スペース版と同一仕様） =================
     スペース版 App.tsx の fixTtStages / shiftTtStageFromRow /
     parseTtImportText / ttPaste.ts と同じ規則で動く。行モデルは
     {time, stage, label, text}、ステージ文字列は「名前」か
     「物販」「物販：名前」で種別を表す（保存形式はスペース版の
     buildDescription と同一: {rows, note, stages}）。 */
  /* ---------- 日程の複製・日別に分割（2026-12-10、GAS kg-editor の
     duplicateDates / splitDays への送信 UI） ---------- */
  var dupDates = [];
  function daysStatus(t) { var el = $('ke-days-status'); if (el) el.textContent = t; }
  function renderDupList() {
    var box = $('ke-dup-list'); if (!box) return;
    box.innerHTML = '';
    dupDates.forEach(function (d, i) {
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = d + ' ';
      var x = document.createElement('button');
      x.type = 'button'; x.textContent = '×'; x.title = 'この日付を外す';
      x.addEventListener('click', function () { dupDates.splice(i, 1); renderDupList(); });
      chip.appendChild(x);
      box.appendChild(chip);
    });
  }
  var dupAddBtn = $('ke-dup-add');
  if (dupAddBtn) dupAddBtn.addEventListener('click', function () {
    var v = ($('ke-dup-date') && $('ke-dup-date').value) || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { daysStatus('複製先の日付を選んでください。'); return; }
    if (dupDates.indexOf(v) >= 0) { daysStatus('その日付は既に追加されています。'); return; }
    dupDates.push(v); renderDupList(); daysStatus('');
  });
  function daysRequireEdit() {
    if ($('ke-kind').value !== 'edit' || !$('ke-target').value.trim()) { daysStatus('修正でイベントを読み込んでから使ってください。'); return false; }
    if (currentSubmitter() !== 'admin') { daysStatus('複製・分割は管理者だけが適用されます。'); return false; }
    if (!kgLoggedIn()) { applyEditorGate(); daysStatus('ログインが必要です。'); return false; }
    return true;
  }
  var dupSendBtn = $('ke-dup-send');
  if (dupSendBtn) dupSendBtn.addEventListener('click', async function () {
    if (!daysRequireEdit()) return;
    if (!dupDates.length) { daysStatus('複製先の日付を追加してください。'); return; }
    var payload = { kind: 'duplicateDates', targetId: $('ke-target').value.trim(), dates: dupDates.slice(), submitter: currentSubmitter(), _subject: '【編集入力】複数日程へ複製：' + $('ke-title').value.trim(), _template: 'table', _captcha: 'false' };
    payload.submissionId = keSubmissionId(payload);
    var dupEv = { title: $('ke-title').value.trim(), date: $('ke-date').value, venue: $('ke-venue').value.trim() };
    savePendingGeneric(payload, dupEv, 'sending', '');
    keMarkUnverified(payload.submissionId);
    dupSendBtn.disabled = true; daysStatus('複製を送信しています…');
    var ok = await kgSendPayload(payload, null);
    dupSendBtn.disabled = false;
    if (ok) { savePendingGeneric(payload, dupEv, 'accepted', ''); daysStatus('複製を受け付けました。読み戻し確認まで「反映待ち」に保持します（同じタイトル・同じ日の掲載がある日付は飛ばされます）。'); dupDates = []; renderDupList(); }
    else { var er = (window.__kgLastSend && window.__kgLastSend.error) || ''; savePendingGeneric(payload, dupEv, 'failed', er); daysStatus((er ? ('送信できませんでした：' + er) : '送信できませんでした。') + '内容は「反映待ち」に保持し、自動で再送します。'); }
  });
  function keDayAdd(dateStr, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr); if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n);
    function p2(x) { return ('0' + x).slice(-2); }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }
  function keDayDiff(a, b) {
    var pa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a), pb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
    if (!pa || !pb) return 0;
    return Math.round((Date.UTC(+pb[1], +pb[2] - 1, +pb[3]) - Date.UTC(+pa[1], +pa[2] - 1, +pa[3])) / 86400000);
  }
  function keMinOf(v) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    return m ? (Number(m[1]) * 60 + Number(m[2])) : null;
  }
  var splitPrepBtn = $('ke-split-prep'), splitSendBtn = $('ke-split-send');
  if (splitPrepBtn) splitPrepBtn.addEventListener('click', function () {
    if (!daysRequireEdit()) return;
    var d0 = $('ke-date').value, d1 = $('ke-dateend').value;
    var total = keDayDiff(d0, d1) + 1;
    if (!d0 || !d1 || total < 2) { daysStatus('分割は、開始日と終了日のある期間イベントで使えます（日付と終了日を確認してください）。'); return; }
    if (total > 31) { daysStatus('分割は31日までです。'); return; }
    var box = $('ke-split-rows'); box.innerHTML = '';
    var perf0 = lines('ke-performers').join('、');
    var price0 = ($('ke-price') ? $('ke-price').value : '');
    for (var i = 0; i < total; i++) {
      var dt = keDayAdd(d0, i);
      var row = document.createElement('div');
      row.className = 'ke-day-row';
      row.setAttribute('data-date', dt);
      row.style.cssText = 'border-top:1px dashed var(--line);padding:8px 0';
      row.innerHTML = '<p style="margin:0 0 4px"><strong>' + dt + '</strong> <label><input type="checkbox" class="kd-conf"> この日の内容を確認した</label></p>'
        + '<p style="margin:0 0 4px"><input type="text" class="kd-title" placeholder="タイトル" style="width:100%"></p>'
        + '<p style="margin:0 0 4px">開始 <input type="text" class="kd-start" placeholder="18:00" size="6"> 終了 <input type="text" class="kd-end" placeholder="20:00" size="6"> 料金 <input type="text" class="kd-price" placeholder="料金"></p>'
        + '<p style="margin:0"><input type="text" class="kd-perf" placeholder="出演者（、区切り）" style="width:100%"></p>';
      row.querySelector('.kd-title').value = $('ke-title').value;
      row.querySelector('.kd-perf').value = perf0;
      row.querySelector('.kd-price').value = price0;
      box.appendChild(row);
    }
    if (splitSendBtn) splitSendBtn.style.display = '';
    daysStatus('各日の内容を確認し、確認チェックを入れてから「分割を送信」を押してください。全日そろっていないと送信できません。');
  });
  if (splitSendBtn) splitSendBtn.addEventListener('click', async function () {
    if (!daysRequireEdit()) return;
    var rows = $('ke-split-rows').querySelectorAll('.ke-day-row');
    if (!rows.length) { daysStatus('先に「日別に分割の準備をする」を押してください。'); return; }
    var days = [], bad = '';
    rows.forEach(function (row) {
      var dt = row.getAttribute('data-date');
      if (!row.querySelector('.kd-conf').checked) { bad = dt; return; }
      var day = { date: dt, confirmed: true, title: row.querySelector('.kd-title').value.trim() };
      var sm = keMinOf(row.querySelector('.kd-start').value), em = keMinOf(row.querySelector('.kd-end').value);
      if (sm != null) day.startMin = sm;
      if (em != null) day.endMin = em;
      var pf = row.querySelector('.kd-perf').value.trim(); if (pf) day.performers = pf;
      var pr = row.querySelector('.kd-price').value.trim(); if (pr) day.price = pr;
      days.push(day);
    });
    if (bad) { daysStatus(bad + ' の確認チェックが入っていません。全日確認してから送信してください。'); return; }
    var payload = { kind: 'splitDays', targetId: $('ke-target').value.trim(), days: days, submitter: currentSubmitter(), _subject: '【編集入力】日別に分割：' + $('ke-title').value.trim(), _template: 'table', _captcha: 'false' };
    payload.submissionId = keSubmissionId(payload);
    var splitEv = { title: $('ke-title').value.trim(), date: $('ke-date').value, venue: $('ke-venue').value.trim() };
    savePendingGeneric(payload, splitEv, 'sending', '');
    keMarkUnverified(payload.submissionId);
    splitSendBtn.disabled = true; daysStatus('分割を送信しています…');
    var ok = await kgSendPayload(payload, null);
    splitSendBtn.disabled = false;
    if (ok) { savePendingGeneric(payload, splitEv, 'accepted', ''); daysStatus('分割を受け付けました。読み戻し確認まで「反映待ち」に保持します。反映後は、この公演は初日の公演として残り、残りの日は別公演になります。'); }
    else { var er2 = (window.__kgLastSend && window.__kgLastSend.error) || ''; savePendingGeneric(payload, splitEv, 'failed', er2); daysStatus((er2 ? ('送信できませんでした：' + er2) : '送信できませんでした。') + '内容は「反映待ち」に保持し、自動で再送します。'); }
  });


  /* TT-PARITY-BEGIN */
  function ttFmtMin(m) { return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
  var TT_RANGE_RE2 = /(\d{1,2})[:：](\d{2})\s*[〜～~\-－―–—]\s*(\d{1,2})[:：](\d{2})/g;
  function ttNormalizeClockText(s) {
    return String(s || '').replace(TT_RANGE_RE2, '$1:$2 - $3:$4').replace(/(\d{1,2})：(\d{2})/g, '$1:$2');
  }
  function ttNormalizeActNotes(act) {
    return String(act || '').replace(/[（(][^（）()]*[）)]/g, function (seg) { return ttNormalizeClockText(seg); });
  }
  function ttParseTimeCell(raw) {
    var t = ttNormalizeClockText(String(raw || '').trim());
    var range = /^(\d{1,2}):(\d{2}) - (\d{1,2}):(\d{2})$/.exec(t);
    if (range) {
      var sh = +range[1], sm = +range[2], eh = +range[3], em = +range[4];
      if (sh > 29 || eh > 29 || sm > 59 || em > 59) return null;
      return { start: sh * 60 + sm, end: eh * 60 + em };
    }
    var single = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (single) {
      var h = +single[1], m2 = +single[2];
      if (h > 29 || m2 > 59) return null;
      return { start: h * 60 + m2, end: null };
    }
    return null;
  }
  function ttFormatTimeCell(start, end) { return end != null ? ttFmtMin(start) + ' - ' + ttFmtMin(end) : ttFmtMin(start); }
  function ttRowStartMin(time) { var p = ttParseTimeCell(time); if (p) return p.start; var m = /(\d{1,2}):(\d{2})/.exec(String(time || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  var TT_NON_SLOT_RE = /開場|開演|終演|閉場|休憩/;
  function ttFixStages(stages, opts) {
    var changedRows = 0, completedRows = 0;
    var out = stages.map(function (stage) {
      var rows = stage.rows.map(function (r) {
        if (!opts.unify) return { time: r.time, act: r.act };
        var parsed = ttParseTimeCell(r.time);
        var time = parsed ? ttFormatTimeCell(parsed.start, parsed.end) : ttNormalizeClockText(r.time);
        var act = ttNormalizeActNotes(r.act);
        if (time !== r.time || act !== r.act) changedRows++;
        return { time: time, act: act };
      });
      if (opts.complete) {
        var starts = rows.map(function (r) { var p = ttParseTimeCell(r.time); return p ? p.start : ttRowStartMin(r.time); });
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          var parsed2 = ttParseTimeCell(row.time);
          if (!parsed2 || parsed2.end != null) continue;
          if (row.act.trim() === '' || TT_NON_SLOT_RE.test(row.act)) continue;
          var end = null;
          if (opts.mode === 'duration') {
            end = parsed2.start + opts.durationMin;
          } else {
            var nextStart = null;
            for (var j = i + 1; j < rows.length; j++) { if (starts[j] != null) { nextStart = starts[j]; break; } }
            if (nextStart != null) {
              var cand = nextStart - (opts.useGap ? opts.gapMin : 0);
              if (cand > parsed2.start) end = cand;
            } else {
              end = parsed2.start + opts.durationMin;
            }
          }
          if (end != null && end > parsed2.start) { rows[i] = { time: ttFormatTimeCell(parsed2.start, end), act: row.act }; completedRows++; }
        }
      }
      return { name: stage.name, venue: stage.venue || '', kind: stage.kind, rows: rows };
    });
    return { stages: out, changedRows: changedRows, completedRows: completedRows };
  }
  function ttShiftStageFromRow(stage, fromIdx, newStartMin) {
    var anchor = stage.rows[fromIdx];
    if (!anchor) return null;
    var ap = ttParseTimeCell(anchor.time);
    var anchorStart = ap ? ap.start : ttRowStartMin(anchor.time);
    if (anchorStart == null) return null;
    var delta = newStartMin - anchorStart;
    if (delta === 0) return { stage: stage, delta: 0 };
    var rows = stage.rows.map(function (r, i) {
      if (i < fromIdx) return r;
      var p = ttParseTimeCell(r.time);
      if (!p) return r;
      return { time: ttFormatTimeCell(p.start + delta, p.end != null ? p.end + delta : null), act: r.act };
    });
    return { stage: { name: stage.name, venue: stage.venue || '', kind: stage.kind, rows: rows }, delta: delta };
  }
  function ttHalfDigits(s) { return String(s).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }
  /* 貼り付け変換の整え（Kota 2026-12-10）: 開始時刻だけの行は、次の行の開始時刻までを
     終了時刻として補う（18:30〜 ELEVYZ / 19:10〜 CANTOY → 18:30 - 19:10 ELEVYZ）。
     開場・開演・終演・休憩の行は補わない。並行物販・並行特典会の行は書かれた時刻を
     そのまま残し、前の行の終了時刻の基準にもしない。OPEN/START/CLOSE/END の行は
     開場・開演・終演に統一する */
  function ttNormalizeTimeCellText(raw) {
    var t = ttHalfDigits(String(raw || '').trim());
    t = t.replace(/(\d{1,2})時(\d{1,2})分/g, function (m, h, mi) { return h + ':' + ('0' + mi).slice(-2); });
    t = t.replace(/(\d{1,2})時/g, '$1:00');
    t = ttNormalizeClockText(t);
    t = t.replace(/^(\d{1,2}:\d{2})\s*[〜～~]\s*$/, '$1');
    return t;
  }
  function ttArrangeRows(rows) {
    var NONSLOT = /^(開場|開演|終演|閉場|休憩)$/;
    var PARALLEL = /^並行(物販|特典会)/;
    (rows || []).forEach(function (r) {
      r.time = ttNormalizeTimeCellText(r.time);
      var a = String(r.act || '').trim();
      if (/^OPEN$/i.test(a)) a = '開場';
      else if (/^START$/i.test(a)) a = '開演';
      else if (/^(CLOSE|END)$/i.test(a)) a = '終演';
      else a = a.replace(/^(開場|開演|終演)\s+(OPEN|START|CLOSE|END)$/i, '$1');
      r.act = ttNormalizeActNotes(a);
    });
    var starts = (rows || []).map(function (r) { var p = ttParseTimeCell(r.time); return p ? p.start : null; });
    for (var i = 0; i < (rows || []).length; i++) {
      var p = ttParseTimeCell(rows[i].time);
      if (!p || p.end != null) continue;
      var act = String(rows[i].act || '').trim();
      if (!act || NONSLOT.test(act) || PARALLEL.test(act)) continue;
      var end = null;
      for (var j = i + 1; j < rows.length; j++) {
        if (starts[j] == null) continue;
        if (PARALLEL.test(String(rows[j].act || '').trim())) continue;
        end = starts[j]; break;
      }
      if (end != null && end > p.start) rows[i].time = ttFormatTimeCell(p.start, end);
    }
    return rows;
  }
  /* 会場名だけの見出し行（SUN HALL／FANJ twice／ナンバーゲート等、空白や
     表記ゆれで会場キーに解決できないもの）をステージ見出しとして拾う。
     空行の後（または先頭）にあり、次行が時刻行か前半・後半の小見出しの
     ときだけ見出し化する（2026-12-21 VIVID SOUND CIRCUIT: 会場見出しが
     行に潰れて全会場が1帯に平坦化した事故の対策）。前半（左列）・
     後半（右列）は小見出しなので行にしない */
  function ttMarkVenueHeadings(text) {
    var lines = String(text || '').split(/\r?\n/);
    var timeRe = /^[０-９\d]{1,2}[:：][０-９\d]{2}/;
    var subRe = /^(前半|後半)(（.*）)?$/;
    return lines.map(function (raw, i) {
      var line = raw.trim();
      if (!line || subRe.test(line)) return subRe.test(line) ? '' : raw;
      if (line.length > 48 || timeRe.test(line) || /[０-９\d]{1,2}[:：][０-９\d]{2}/.test(line)) return raw;
      if (/^[#■□◆●【]/.test(line)) return raw;
      var prevBlank = i === 0 || !lines[i - 1].trim();
      if (!prevBlank) return raw;
      var next = '';
      for (var j = i + 1; j < lines.length; j++) { if (lines[j].trim()) { next = lines[j].trim(); break; } }
      if (next && (timeRe.test(next) || subRe.test(next))) return '# ' + line;
      return raw;
    }).join('\n');
  }
  function ttParseImportText(text) {
    var stages = [], cur = null;
    function ensure() { if (!cur) { cur = { name: '', venue: '', kind: 'stage', rows: [] }; stages.push(cur); } return cur; }
    String(ttMarkVenueHeadings(text)).split('\n').forEach(function (rawLine) {
      var line = rawLine.trim();
      if (!line) return;
      var header = /^#+\s*(.+)$/.exec(line) || /^■\s*(.+)$/.exec(line) || /^【(.+?)】$/.exec(line);
      if (header) {
        var nameRaw = (header[1] || '').trim();
        var merch = /物販/.test(nameRaw);
        var name = nameRaw === '物販' ? '' : nameRaw.replace(/^物販[:：]\s*/, '');
        cur = { name: name, venue: '', kind: merch ? 'merch' : 'stage', rows: [] };
        stages.push(cur);
        return;
      }
      /* 記号なしの見出し行（第N部・〜ステージ・物販）でも分ける */
      var ph = ttPasteHeaderOf(line);
      if (ph) {
        cur = { name: ph.name, venue: '', kind: ph.kind, rows: [] };
        stages.push(cur);
        return;
      }
      var stage = ensure();
      var par0 = /^並行(物販|特典会)[\s　]*([０-９\d]{1,2})[:：]([０-９\d]{2})(?:\s*[〜～~\-－―–—−]\s*([０-９\d]{1,2})[:：]([０-９\d]{2}))?[\s　]*(.*)$/.exec(line);
      if (par0) {
        var ps0 = Number(ttHalfDigits(par0[2])) * 60 + Number(ttHalfDigits(par0[3]));
        var pe0 = par0[4] != null ? Number(ttHalfDigits(par0[4])) * 60 + Number(ttHalfDigits(par0[5])) : null;
        var prest0 = ttNormalizeActNotes((par0[6] || '').trim());
        stage.rows.push({ time: pe0 != null ? ttFormatTimeCell(ps0, pe0) : ttFmtMin(ps0), act: '並行' + par0[1] + (prest0 ? ' ' + prest0 : '') });
        return;
      }
      var m = /^([０-９\d]{1,2})[:：]([０-９\d]{2})(?:\s*[〜～~\-－―–—−]\s*([０-９\d]{1,2})[:：]([０-９\d]{2})|\s*[〜～~]\s*)?[\s　]*(.*)$/.exec(line);
      if (m) {
        var start = Number(ttHalfDigits(m[1] || '0')) * 60 + Number(ttHalfDigits(m[2] || '0'));
        var time = ttFmtMin(start);
        if (m[3] != null && m[4] != null) time = ttFormatTimeCell(start, Number(ttHalfDigits(m[3])) * 60 + Number(ttHalfDigits(m[4])));
        stage.rows.push({ time: time, act: ttNormalizeActNotes((m[5] || '').trim()) });
      } else if ((function () {
        /* 出演者と時間が逆の行（例: NEO BREAK　19:00〜19:25）も直して取り込む（2026-12-16 Kota実例） */
        var rev = /^(.+?)[\s\u3000\t|]+([0-9０-９]{1,2})[:：]([0-9０-９]{2})(?:\s*[〜～~\-－―–—−]\s*([0-9０-９]{1,2})[:：]([0-9０-９]{2}))?$/.exec(line);
        if (!rev || /[0-9０-９]{1,2}[:：][0-9０-９]{2}/.test(rev[1])) return false;
        var rs = Number(ttHalfDigits(rev[2])) * 60 + Number(ttHalfDigits(rev[3]));
        var re2 = rev[4] != null ? Number(ttHalfDigits(rev[4])) * 60 + Number(ttHalfDigits(rev[5])) : null;
        stage.rows.push({ time: re2 != null ? ttFormatTimeCell(rs, re2) : ttFmtMin(rs), act: ttNormalizeActNotes(rev[1].trim()) });
        return true;
      })()) {
      } else {
        /* 会場名だけの行は、次のブロックの会場として分ける */
        var vk = resolveVenueKey(line);
        if (vk) {
          cur = { name: '', venue: vk, kind: 'stage', rows: [] };
          stages.push(cur);
          return;
        }
        stage.rows.push({ time: '', act: line });
      }
    });
    stages.forEach(function (s) { ttArrangeRows(s.rows); });
    return stages.filter(function (s) { return s.rows.length > 0; });
  }
  /* --- ttPaste.ts の移植（貼り付け変換） --- */
  function ttPasteHalfDigits(s) { return String(s).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }
  function ttPasteNormalizeClockText(s) {
    return String(s || '').replace(/(\d{1,2})[:：](\d{2})\s*[〜～~\-－―–—−]\s*(\d{1,2})[:：](\d{2})/g, '$1:$2 - $3:$4').replace(/(\d{1,2})：(\d{2})/g, '$1:$2');
  }
  function ttPasteNormalizeActNotes(act) {
    return String(act || '').replace(/[（(][^（）()]*[）)]/g, function (seg) { return ttPasteNormalizeClockText(/[:：]/.test(seg) ? ttPasteHalfDigits(seg) : seg); });
  }
  function ttPasteHeaderFromName(rawName) {
    var name = String(rawName || '').trim();
    if (name === '物販' || name === '物販タイムテーブル') return { name: '', kind: 'merch' };
    var merch = /^物販\s*[:：]\s*(.*)$/.exec(name);
    if (merch) return { name: (merch[1] || '').trim(), kind: 'merch' };
    return { name: name, kind: 'stage' };
  }
  var TT_BU_HEADER_RE = /^(?:第\s*)?[0-9０-９]+\s*部(?:\s*[（(].*[）)])?\s*$|^(?:第\s*)?[一二三四五六七八九十]+\s*部(?:\s*[（(].*[）)])?\s*$/;
  function ttPasteIsHeaderName(t) {
    if (!t || t.length > 40) return false;
    if (t === '物販' || t === '物販タイムテーブル') return true;
    if (/^物販\s*[:：]/.test(t)) return true;
    if (/ステージ\s*$/.test(t)) return true;
    if (TT_BU_HEADER_RE.test(t)) return true;
    return false;
  }
  function ttPasteHeaderOf(line) {
    var t = String(line || '').trim();
    var hash = /^#{1,}\s*(.+)$/.exec(t);
    if (hash) return ttPasteHeaderFromName(hash[1] || '');
    var bracket = /^【(.+?)】\s*$/.exec(t);
    if (bracket) return ttPasteHeaderFromName(bracket[1] || '');
    var deco = /^[■□◆●◼]\s*(.+)$/.exec(t);
    if (deco && ttPasteIsHeaderName((deco[1] || '').trim())) return ttPasteHeaderFromName(deco[1] || '');
    if (ttPasteIsHeaderName(t)) return ttPasteHeaderFromName(t);
    return null;
  }
  var TT_PASTE_TIME_ROW_RE = /^([０-９\d]{1,2})[:：]([０-９\d]{2})(?:\s*[〜～~\-－―–—−]\s*([０-９\d]{1,2})[:：]([０-９\d]{2})|\s*[〜～~]\s*)?[\s　]*(.*)$/;
  function ttPasteClockMinutes(hRaw, mRaw) {
    var h = Number(ttPasteHalfDigits(hRaw)), m = Number(ttPasteHalfDigits(mRaw));
    if (!isFinite(h) || !isFinite(m) || h < 0 || h > 29 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }
  function ttParsePasteText(text, targetStageName) {
    var stages = [], cur = null, hasHeaders = false;
    function ensure() { if (!cur) { cur = { name: targetStageName || '', kind: 'stage', rows: [] }; stages.push(cur); } return cur; }
    String(ttMarkVenueHeadings(text)).split(/\r?\n/).forEach(function (rawLine) {
      var line = rawLine.trim();
      if (!line) return;
      var header = ttPasteHeaderOf(line);
      if (header) { hasHeaders = true; cur = { name: header.name, kind: header.kind, rows: [] }; stages.push(cur); return; }
      var work = line.replace(/^[■□◆●・\-*※]+\s*/, '');
      /* 会場名だけの行は、次のブロックの会場として分ける */
      var vk2 = resolveVenueKey(work);
      if (vk2) { hasHeaders = true; cur = { name: '', venue: vk2, kind: 'stage', rows: [] }; stages.push(cur); return; }
      var stage = ensure();
      var after = /^終演後[\s　]*(.*)$/.exec(work);
      if (after) { stage.rows.push({ time: '終演後', act: ttPasteNormalizeActNotes((after[1] || '').trim()), unconverted: false, include: true }); return; }
      /* 並行物販・並行特典会だけの行は、書かれた時刻のまま行にする（残す） */
      var par = /^並行(物販|特典会)[\s　]*([０-９\d]{1,2})[:：]([０-９\d]{2})(?:\s*[〜～~\-－―–—−]\s*([０-９\d]{1,2})[:：]([０-９\d]{2}))?[\s　]*(.*)$/.exec(work);
      if (par) {
        var ps = ttPasteClockMinutes(par[2], par[3]);
        var pe = par[4] != null ? ttPasteClockMinutes(par[4], par[5]) : null;
        if (ps != null && (par[4] == null || pe != null)) {
          var prest = ttPasteNormalizeActNotes((par[6] || '').trim());
          stage.rows.push({ time: pe != null ? ttFmtMin(ps) + ' - ' + ttFmtMin(pe) : ttFmtMin(ps), act: '並行' + par[1] + (prest ? ' ' + prest : ''), unconverted: false, include: true });
          return;
        }
      }
      var m = TT_PASTE_TIME_ROW_RE.exec(work);
      if (m) {
        var start = ttPasteClockMinutes(m[1] || '', m[2] || '');
        var end = (m[3] != null && m[4] != null) ? ttPasteClockMinutes(m[3], m[4]) : null;
        if (start != null && (m[3] == null || end != null)) {
          stage.rows.push({ time: end != null ? ttFmtMin(start) + ' - ' + ttFmtMin(end) : ttFmtMin(start), act: ttPasteNormalizeActNotes((m[5] || '').trim()), unconverted: false, include: true });
          return;
        }
      }
      /* 出演者と時間が逆の行（例: てんぽぷりも 18:20 - 18:40 / てんぷりも\t18:20）も
         時間と出演者に直して取り込む（2026-12-16 Kota指示） */
      var rev = /^(.+?)[\s\u3000\t|]+([0-9０-９]{1,2})[:：]([0-9０-９]{2})(?:\s*[〜～~\-－―–—−]\s*([0-9０-９]{1,2})[:：]([0-9０-９]{2}))?$/.exec(work);
      if (rev && !/[0-9０-９]{1,2}[:：][0-9０-９]{2}/.test(rev[1])) {
        var rs = ttPasteClockMinutes(rev[2], rev[3]);
        var re2 = rev[4] != null ? ttPasteClockMinutes(rev[4], rev[5]) : null;
        if (rs != null && (rev[4] == null || re2 != null)) {
          stage.rows.push({ time: re2 != null ? ttFmtMin(rs) + ' - ' + ttFmtMin(re2) : ttFmtMin(rs), act: ttPasteNormalizeActNotes(rev[1].trim()), unconverted: false, include: true });
          return;
        }
      }
      stage.rows.push({ time: '', act: line, unconverted: true, include: true });
    });
    stages.forEach(function (s) { ttArrangeRows(s.rows); });
    return { stages: ttNormalizeStagesDup(stages.filter(function (s) { return s.rows.length > 0; })), hasHeaders: hasHeaders };
  }
  var TT_AI_TEMPLATE_STR = 'タイムテーブル（フライヤー画像やSNS投稿の文字起こし）を、次の形式で出力してください。書かれている内容だけを書いてください。分からない部分は推測で埋めないでください。\n\n- 1行に1枠、「開始時刻 - 終了時刻 内容」の形で書いてください（例：18:20 - 18:40 てんぽぷりも）。\n- 終了時刻が書かれていない枠は、開始時刻だけを書いてください（例：19:25 Break the Limit）。\n- 開場・開演・終演なども、そのまま1行で書いてください（例：18:00 開場）。\n- 並行特典会などの注記は、行の末尾に括弧で入れてください（例：18:20 - 18:40 てんぽぷりも（※並行特典会 18:45 - 19:45））。\n- 複数ステージの場合は、ステージごとに「# ステージ名」の行を入れて区切ってください（例：# BLUE STAGE）。\n- 物販（グッズ販売）の時間割がある場合は、「# 物販」の行を入れて、物販の行だけをその下に書いてください。\n- 時刻は24時間表記（18:20 のように）で書いてください。';
  /* TT-PARITY-END */
  /* ---------- 行モデル ⇔ ステージ の相互変換 ---------- */
  var ttStageVenues = {};
  function ttStageKeyOf(stageStr) {
    var s = String(stageStr || '').trim();
    if (s === '物販') return { name: '', kind: 'merch', key: '物販' };
    var m = /^物販\s*[:：]\s*(.*)$/.exec(s);
    if (m) { var nm = (m[1] || '').trim(); return { name: nm, kind: 'merch', key: nm ? '物販：' + nm : '物販' }; }
    return { name: s, kind: 'stage', key: s };
  }
  function ttActOf(r) {
    var label = r.label || '', text = r.text || '';
    if (!label) return text;
    if (!text) return label;
    return text.indexOf(label) === 0 ? text : label + ' ' + text;
  }
  function ttStagesFromRows(rows) {
    var order = [], byKey = {};
    (rows || []).forEach(function (r) {
      var sk = ttStageKeyOf(r.stage);
      if (!byKey[sk.key]) { byKey[sk.key] = { name: sk.name, venue: ttStageVenues[sk.key] || '', kind: sk.kind, rows: [] }; order.push(sk.key); }
      byKey[sk.key].rows.push({ time: r.time || '', act: ttActOf(r) });
    });
    return order.map(function (k) { return byKey[k]; });
  }
  /* ブロック単位でステージを読む: 同じ名前・同じ会場のブロックでも
     絶対にまとめない（スペース版と同じく、ブロック=ステージの単位）。
     ttStagesFromRows は行しか無いデータ（旧形式・下書きなし読み込み）用 */
  /* タイムテーブル丸ごと多重の防御（2026-12-19 BBB id13224）:
     同一シーケンスの前半/後半・完全一致ステージだけを1回に畳む。
     部・日付見出し・ステージ名/会場が異なる正規の繰り返しは残す。 */
  function ttDedupeExactRows(rows) {
    var out = rows || [];
    while (out.length >= 8 && out.length % 2 === 0) {
      var half = out.slice(0, out.length / 2);
      if (JSON.stringify(half) !== JSON.stringify(out.slice(out.length / 2))) break;
      out = half;
    }
    return out;
  }
  function ttNormalizeStagesDup(stages) {
    var seen = {};
    return (stages || []).map(function (s) {
      var c = Object.assign({}, s);
      c.rows = ttDedupeExactRows(c.rows || []);
      return c;
    }).filter(function (s) {
      var key = JSON.stringify([s.name || '', s.venue || '', s.kind || 'stage', (s.rows || []).map(function (r) { return [r.time || '', r.act || '']; })]);
      if (seen[key]) return false;
      seen[key] = 1;
      return true;
    });
  }
  function ttStagesFromBlocks() {
    var out = [];
    ttBox.querySelectorAll('.ttstage').forEach(function (block) {
      var rows = [];
      block.querySelectorAll('.ttrow').forEach(function (row) {
        rows.push({ time: row.querySelector('.tt-time').value, act: ttActOf({ label: row.querySelector('.tt-label').value, text: row.querySelector('.tt-text').value }) });
      });
      out.push({ name: block.querySelector('.ts-name').value.trim(), venue: block.querySelector('.ts-venue').value.trim(), kind: block.querySelector('.ts-kind').value === 'merch' ? 'merch' : 'stage', rows: rows });
    });
    return out;
  }
  /* タイムテーブルから終了時刻（分）を取る（v1106、Kota指摘 2026-12-17）。
     根拠になるのは明示された時刻だけ: 「終演」行の時刻と、出演枠の
     終了時刻（範囲表記の後ろ）。最終枠が開始時刻だけで尺が不明なときは
     推測で作らない（前の枠の終了時刻で代用もしない）。物販ステージ・
     並行物販／並行特典会・終演後物販・転換などは終演の根拠にしない */
  function ttEndMinFromStages(stages) {
    var best = null, lastStart = null;
    (stages || []).forEach(function (st) {
      if (!st || st.kind === 'merch') return;
      (st.rows || []).forEach(function (r) {
        var act = String((r && r.act) || '').trim();
        var p = ttParseTimeCell(ttNormalizeTimeCellText(r && r.time));
        if (!p) return;
        if (/^終演($|[\s　])/.test(act)) {
          if (best == null || p.start > best) best = p.start;
          return;
        }
        if (/^(開場|開演|閉場|休憩|幕間|転換|時間調整|調整時間|準備|物販|特典会|並行物販|並行特典会|終演後)/.test(act)) return;
        if (lastStart == null || p.start > lastStart) lastStart = p.start;
        if (p.end != null && p.end > p.start && (best == null || p.end > best)) best = p.end;
      });
    });
    if (best == null) return null;
    /* 最後の出演枠が開始時刻だけ（終了不明）なら、実際の終演はその後。
       前の枠の終了時刻を入れると誤りになるため自動入力しない */
    if (lastStart != null && best < lastStart) return null;
    return best;
  }
  /* タイムテーブルから開始時刻（分）を取る（v1172、Kota指摘 2026-12-18）。
     「開演」行があればその時刻、無ければ出演枠の最早開始。開場・物販
     ステージ・物販／特典会・転換・休憩等は開始の根拠にしない */
  function ttStartMinFromStages(stages) {
    var open = null, earliest = null;
    (stages || []).forEach(function (st) {
      if (!st || st.kind === 'merch') return;
      (st.rows || []).forEach(function (r) {
        var act = String((r && r.act) || '').trim();
        var p = ttParseTimeCell(ttNormalizeTimeCellText(r && r.time));
        if (!p) return;
        if (/^開演($|[\s　])/.test(act)) {
          if (open == null || p.start < open) open = p.start;
          return;
        }
        if (/^(開場|終演|閉場|休憩|幕間|転換|時間調整|調整時間|準備|物販|特典会|並行物販|並行特典会|終演後)/.test(act)) return;
        if (earliest == null || p.start < earliest) earliest = p.start;
      });
    });
    return open != null ? open : earliest;
  }
  /* 開始・終了時刻欄への自動入力（v1106終了＋v1172開始・入力即時）。
     欄が空、または前回自動入力した値のままのときだけ入れる／更新する。
     手入力済み・既存値・表示文由来の値は上書きしない。
     clearMissing=false（入力途中）は、時刻が未完成で根拠が一時的に
     消えても自動入力した値を消さない。24時以降は欄に表せないため入れない */
  function ttAutoFillTimes(clearMissing) {
    var stages = ttStagesFromBlocks();
    var startEl = $('ke-start'), endEl = $('ke-end');
    if (startEl) {
      var curS = startEl.value || '';
      if (!curS || curS === keStartAutoValue) {
        var startMin = ttStartMinFromStages(stages);
        if (startMin == null || startMin >= 1440) {
          if (clearMissing !== false && curS && curS === keStartAutoValue) { startEl.value = ''; keStartAutoValue = ''; }
        } else {
          var vs = ('0' + Math.floor(startMin / 60)).slice(-2) + ':' + ('0' + (startMin % 60)).slice(-2);
          startEl.value = vs; keStartAutoValue = vs;
        }
      }
    }
    if (!endEl) return;
    var cur = endEl.value || '';
    if (cur && cur !== keEndAutoValue) return;
    var endMin = ttEndMinFromStages(stages);
    var sm = startEl && /^(\d{1,2}):(\d{2})$/.exec(startEl.value || '');
    var startMin2 = sm ? (+sm[1]) * 60 + (+sm[2]) : null;
    if (endMin == null || endMin >= 1440 || (startMin2 != null && endMin <= startMin2)) {
      if (clearMissing !== false && cur && cur === keEndAutoValue) { endEl.value = ''; keEndAutoValue = ''; }
      return;
    }
    var v = ('0' + Math.floor(endMin / 60)).slice(-2) + ':' + ('0' + (endMin % 60)).slice(-2);
    endEl.value = v;
    keEndAutoValue = v;
  }
  /* 1つのブロックにまとまったタイムテーブルを、区切り行で分割する。
     区切りとみなす行:
     - 見出し行（第N部・N部・漢数字の部／物販／「…ステージ」で終わる名前。
       ttPasteHeaderOf の規則をそのまま使う）
     - 会場名だけの行（時刻が無く、会場DBの正式キーに解決できる行）
       → 新しいブロックの会場にその会場を設定する
     区切り行そのものは行として残さない。ブロックの先頭にある区切りは、
     空のブロックを作らず、そのブロックの名前・会場として取り込む */
  function ttSplitStages(stages) {
    var out = [], splits = 0, absorbed = 0;
    (stages || []).forEach(function (st) {
      var cur = { name: st.name || '', venue: st.venue || '', kind: st.kind === 'merch' ? 'merch' : 'stage', rows: [] };
      var started = false;
      (st.rows || []).forEach(function (r) {
        var act = String(r.act || '').trim();
        var header = act ? ttPasteHeaderOf(act) : null;
        var venueKey = '';
        if (!header && act && !String(r.time || '').trim()) venueKey = resolveVenueKey(act);
        if (header || venueKey) {
          var named = header ? { name: header.name, venue: '', kind: header.kind } : { name: '', venue: venueKey, kind: 'stage' };
          if (!started && !cur.name && !cur.venue) {
            cur.name = named.name; if (named.venue) cur.venue = named.venue; cur.kind = named.kind;
            started = true; absorbed++;
          } else {
            out.push(cur);
            cur = { name: named.name, venue: named.venue, kind: named.kind, rows: [] };
            started = true; splits++;
          }
          return;
        }
        cur.rows.push({ time: r.time || '', act: r.act || '' });
        started = true;
      });
      out.push(cur);
    });
    return { stages: out.filter(function (s) { return s.rows.length || s.name || s.venue; }), splits: splits, absorbed: absorbed };
  }
  function ttStageKeyOfObj(s) { return s.kind === 'merch' ? (s.name ? '物販：' + s.name : '物販') : (s.name || s.venue || ''); }
  function ttAppendRowsToStageKey(key, srows) {
    var stages = ttStagesFromBlocks();
    var ti = -1;
    stages.forEach(function (st, i) { if (ti < 0 && ttStageKeyOfObj(st) === key) ti = i; });
    var objs = (srows || []).map(function (sr) { return { time: sr.time || '', act: sr.act || '' }; });
    if (ti < 0) stages.push({ name: key.indexOf('物販') === 0 ? key.replace(/^物販：?/, '') : key, venue: '', kind: key.indexOf('物販') === 0 ? 'merch' : 'stage', rows: objs });
    else stages[ti].rows = stages[ti].rows.concat(objs);
    ttWriteStages(stages);
  }
  function ttRowFromStageRow(stageKey, sr) {
    var act = String(sr.act || '');
    var label = '', text = act;
    var lm = /^(開場|開演|終演|特典会)(?:\s+(.*))?$/.exec(act);
    if (lm) { label = lm[1]; text = lm[2] || ''; }
    else if (stageKey !== '物販' && act.indexOf('物販') !== 0) { var mm = /^物販(?:\s+(.*))?$/.exec(act); if (mm) { label = '物販'; text = mm[1] || ''; } }
    return { time: sr.time || '', stage: stageKey === '' ? '' : stageKey, label: label, text: text };
  }
  function ttWriteStages(stages) {
    ttBox.innerHTML = '';
    ttStageVenues = {};
    var list = ttNormalizeStagesDup((stages || []).filter(function (s) { return s && ((s.rows && s.rows.length) || s.name || s.venue); }));
    if (!list.length) list = [{ name: '', venue: '', kind: 'stage', rows: [] }];
    list.forEach(function (s) {
      var key = s.kind === 'merch' ? (s.name ? '物販：' + s.name : '物販') : (s.name || s.venue || '');
      if (s.venue) ttStageVenues[key] = s.venue;
      var block = ttStageBlock(s);
      (s.rows || []).forEach(function (sr) {
        var r = ttRowFromStageRow(key, sr);
        ttRow({ time: r.time, label: r.label, text: r.text }, block);
      });
      if (!block.querySelector('.ttrow')) ttRow(null, block);
    });
    refreshTtStageSelects();
    /* 貼り付け適用・取り込み・自動生成・一括修正・読み込みなど、表を
       書き換える全経路で終了時刻欄へ自動入力する（v1106） */
    ttAutoFillTimes();
  }
  function ttSortStageRows(rows) {
    var deco = rows.map(function (r, i) { return { r: r, i: i, s: ttRowStartMin(r.time) }; });
    /* 時刻なし行（転換・時間調整など）は末尾へ送らず、直前の時刻行に付随させて
       タイムテーブル通りの位置を保つ（Kota指示 2026-12-09） */
    var firstS = null, runS = null;
    deco.forEach(function (x) { if (x.s != null && firstS == null) firstS = x.s; });
    deco.forEach(function (x) { if (x.s != null) runS = x.s; else x.s = (runS != null ? runS : firstS); });
    return deco.sort(function (a, b) {
      if (a.s != null && b.s != null) return a.s - b.s || a.i - b.i;
      return a.i - b.i;
    }).map(function (x) { return x.r; });
  }
  function ttCleanStages(stages) {
    return ttNormalizeStagesDup((stages || []).map(function (s) {
      return { name: String(s.name || '').trim(), venue: String(s.venue || '').trim(), kind: s.kind === 'merch' ? 'merch' : 'stage', rows: ttArrangeRows(ttSortStageRows((s.rows || []).map(function (r) { return Array.isArray(r) ? { time: r[0] || '', act: r[1] || '' } : { time: r.time || '', act: r.act || '' }; }).filter(function (r) { return String(r.time || '').trim() !== '' || String(r.act || '').trim() !== ''; }))) };
    }).filter(function (s) { return s.rows.length > 0; }));
  }
  /* 保存形式（スペース版 buildDescription と同一） */
  function ttBuildDescriptionText(stages, note) {
    var clean = ttCleanStages(stages);
    if (!clean.length) return note ? JSON.stringify({ rows: [], note: note }) : note;
    var single = clean[0];
    if (clean.length === 1 && single.name === '' && single.venue === '' && single.kind !== 'merch') {
      return JSON.stringify({ rows: single.rows.map(function (r) { return [r.time, r.act]; }), note: note });
    }
    var merged = [];
    clean.forEach(function (s) {
      s.rows.forEach(function (r) {
        var prefix = s.kind === 'merch' ? (s.name ? '【物販：' + s.name + '】' : '【物販】') : (s.name ? '【' + s.name + '】' : '');
        merged.push([r.time, prefix + r.act]);
      });
    });
    return JSON.stringify({ rows: merged, note: note, stages: clean.map(function (s) { return { name: s.name, venue: s.venue, kind: s.kind, rows: s.rows.map(function (r) { return [r.time, r.act]; }) }; }) });
  }
  function ttMergedPairs(stages) {
    var clean = ttCleanStages(stages);
    if (!clean.length) return [];
    var single = clean[0];
    if (clean.length === 1 && single.name === '' && single.venue === '' && single.kind !== 'merch') {
      return single.rows.map(function (r) { return [r.time, r.act]; });
    }
    var merged = [];
    clean.forEach(function (s) {
      s.rows.forEach(function (r) {
        var prefix = s.kind === 'merch' ? (s.name ? '【物販：' + s.name + '】' : '【物販】') : (s.name ? '【' + s.name + '】' : '');
        merged.push([r.time, prefix + r.act]);
      });
    });
    return merged;
  }
  function ttFixOpts() {
    return {
      unify: $('ke-fix-unify').checked, complete: $('ke-fix-complete').checked,
      mode: $('ke-fix-mode').value === 'duration' ? 'duration' : 'next',
      durationMin: Math.max(1, Math.floor(Number($('ke-fix-duration').value)) || 20),
      useGap: $('ke-fix-gap').checked, gapMin: Math.max(0, Math.floor(Number($('ke-fix-gapmin').value)) || 0)
    };
  }
  function refreshTtStageSelects() {
    var keys = [], seen = {};
    ttRows().forEach(function (r) { var k = ttStageKeyOf(r.stage).key; if (!seen[k]) { seen[k] = 1; keys.push(k); } });
    if (!keys.length) keys = [''];
    function fill(id, withBlank) {
      var sel = $(id); if (!sel) return;
      var cur = sel.value;
      sel.innerHTML = '';
      keys.forEach(function (k) {
        var o = document.createElement('option');
        o.value = k;
        o.textContent = k === '' ? '（ステージなし）' : (k.indexOf('物販') === 0 ? k : 'ステージ「' + k + '」');
        sel.appendChild(o);
      });
      if (withBlank) { var o2 = document.createElement('option'); o2.value = '__new__'; o2.textContent = '新しいステージ名を下の欄で指定'; sel.appendChild(o2); }
      if (cur && keys.indexOf(cur) >= 0) sel.value = cur;
    }
    fill('ke-gen-stage'); fill('ke-shift-stage'); fill('ke-paste-target');
    refreshShiftRowSelect();
  }
  function refreshShiftRowSelect() {
    var sel = $('ke-shift-row'); if (!sel) return;
    var stageSel = $('ke-shift-stage');
    var key = stageSel ? stageSel.value : '';
    sel.innerHTML = '';
    ttRows().filter(function (r) { return ttStageKeyOf(r.stage).key === key; }).forEach(function (r, i) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = ((r.time || '（時刻なし）') + ' ' + ttActOf(r)).trim();
      sel.appendChild(o);
    });
  }
  /* ---------- 出演者から自動生成 ---------- */
  var ttGenPending = null;
  function ttIsPlaceholderPerf(name) {
    var t = String(name || '').trim();
    return t === '' || t.indexOf('公式未公開') >= 0 || t.indexOf('要確認') === 0 || t === '未定' || t === '未公開';
  }
  $('ke-gen-start').addEventListener('input', function () { $('ke-gen-start').dataset.touched = '1'; });
  var keStartEl = $('ke-start');
  if (keStartEl) keStartEl.addEventListener('input', function () { var g = $('ke-gen-start'); if (g && !g.dataset.touched) g.value = keStartEl.value; });
  document.querySelectorAll('[data-gen-dur]').forEach(function (b) {
    b.addEventListener('click', function () { $('ke-gen-dur').value = b.getAttribute('data-gen-dur'); });
  });
  $('ke-gen-turn-sel').addEventListener('change', function () { if ($('ke-gen-turn-sel').value !== 'custom') $('ke-gen-turn').value = $('ke-gen-turn-sel').value; });
  $('ke-gen-run').addEventListener('click', function () {
    var msg = $('ke-gen-msg');
    var list = perfList().filter(function (n) { return !ttIsPlaceholderPerf(n); });
    if (!list.length) { ttGenPending = null; $('ke-gen-pending').style.display = 'none'; msg.textContent = '出演者が登録されていないため生成できません。先に「出演者」欄で出演者を追加してください。'; return; }
    var startVal = ($('ke-gen-start').value || $('ke-start').value || '').trim();
    var sm = /^(\d{1,2}):(\d{2})$/.exec(startVal);
    if (!sm) { ttGenPending = null; $('ke-gen-pending').style.display = 'none'; msg.textContent = '開始時刻を入力してください（上の開始時刻の欄でも構いません）。'; return; }
    var startMin = (+sm[1]) * 60 + (+sm[2]);
    var dur = Math.max(1, Math.floor(Number($('ke-gen-dur').value)) || 20);
    var turn = Math.max(0, Math.floor(Number($('ke-gen-turn').value)) || 0);
    var genRows = list.map(function (name, i) {
      var s = startMin + i * (dur + turn);
      return { time: ttFmtMin(s) + ' - ' + ttFmtMin(s + dur), act: name };
    });
    var targetKey = $('ke-gen-stage').value;
    var targetStage = ttStagesFromBlocks().filter(function (s) { return ttStageKeyOfObj(s) === targetKey; })[0];
    var hasRows = targetStage && targetStage.rows.some(function (r) { return r.time.trim() !== '' || r.act.trim() !== ''; });
    if (hasRows) {
      ttGenPending = { rows: genRows, targetKey: targetKey };
      $('ke-gen-pending').style.display = '';
      msg.textContent = '生成先のステージには既存の行が ' + targetStage.rows.length + ' 件あります。置き換えるか、末尾に追加するか選んでください。';
      return;
    }
    ttApplyGenerated('append', genRows, targetKey);
    msg.textContent = list.length + ' 組ぶんの行を生成しました（持ち時間 ' + dur + ' 分・転換 ' + turn + ' 分）。';
  });
  function ttApplyGenerated(mode, genRows, targetKey) {
    genRows = genRows || (ttGenPending && ttGenPending.rows);
    targetKey = targetKey != null ? targetKey : (ttGenPending && ttGenPending.targetKey);
    if (!genRows) return;
    var stages = ttStagesFromBlocks();
    var ti = -1;
    stages.forEach(function (st, i) { if (ti < 0 && ttStageKeyOfObj(st) === targetKey) ti = i; });
    var objs = genRows.map(function (gr) { return { time: gr.time || '', act: gr.act || '' }; });
    if (ti < 0) stages.push({ name: targetKey.indexOf('物販') === 0 ? targetKey.replace(/^物販：?/, '') : targetKey, venue: '', kind: targetKey.indexOf('物販') === 0 ? 'merch' : 'stage', rows: objs });
    else if (mode === 'replace') stages[ti].rows = objs;
    else stages[ti].rows = stages[ti].rows.concat(objs);
    ttWriteStages(stages);
    ttGenPending = null;
    $('ke-gen-pending').style.display = 'none';
    ttTouched = true; refreshTtStageSelects(); scheduleDraftSave();
  }
  $('ke-gen-replace').addEventListener('click', function () { ttApplyGenerated('replace'); $('ke-gen-msg').textContent = '生成した行で置き換えました。'; });
  $('ke-gen-append').addEventListener('click', function () { ttApplyGenerated('append'); $('ke-gen-msg').textContent = '生成した行を末尾に追加しました。'; });
  $('ke-gen-cancel').addEventListener('click', function () { ttGenPending = null; $('ke-gen-pending').style.display = 'none'; $('ke-gen-msg').textContent = ''; });
  /* ---------- 表記統一・一括修正 ---------- */
  $('ke-fix-run').addEventListener('click', function () {
    var msg = $('ke-fix-msg');
    var opts = ttFixOpts();
    if (!opts.unify && !opts.complete) { msg.textContent = '「表記を統一する」か「開始時刻だけの行を補完する」のどちらかにチェックを入れてください。'; return; }
    var res = ttFixStages(ttStagesFromBlocks(), opts);
    ttWriteStages(res.stages);
    ttTouched = true; scheduleDraftSave();
    msg.textContent = '一括修正しました（全ステージ・物販が対象）：表記を直した行 ' + res.changedRows + '件、開始時刻だけの行を補完した行 ' + res.completedRows + '件。開場・開演・終演などの行は補完していません。各行は今まで通り手動でも直せます。';
  });
  /* ---------- 連動シフト ---------- */
  $('ke-shift-stage').addEventListener('change', refreshShiftRowSelect);
  $('ke-shift-run').addEventListener('click', function () {
    var msg = $('ke-shift-msg');
    var key = $('ke-shift-stage').value;
    var rowIdx = Number($('ke-shift-row').value || 0);
    var tm = /^(\d{1,2}):(\d{2})$/.exec(($('ke-shift-time').value || '').trim());
    if (!tm) { msg.textContent = 'ずらす先の開始時刻を入力してください。'; return; }
    var stages = ttStagesFromBlocks();
    var si = -1;
    stages.forEach(function (s, i) { var k = s.kind === 'merch' ? (s.name ? '物販：' + s.name : '物販') : s.name; if (k === key) si = i; });
    if (si < 0) { msg.textContent = '対象のステージがありません。'; return; }
    var res = ttShiftStageFromRow(stages[si], rowIdx, (+tm[1]) * 60 + (+tm[2]));
    if (!res) { msg.textContent = '選んだ行に時刻が入っていないため、ずらせません。'; return; }
    stages[si] = res.stage;
    ttWriteStages(stages);
    ttTouched = true; scheduleDraftSave();
    msg.textContent = res.delta === 0 ? '時刻が変わらないため、変更はありません。' : ((res.delta > 0 ? '+' : '') + res.delta + '分ずらしました（選んだ行と、それ以降の行の時刻をすべて連動しました。各行の長さと行間の間隔はそのままです）。');
  });
  /* ---------- 部分け・会場／ステージ分割 ---------- */
  $('ke-tt-split-run').addEventListener('click', function () {
    var msg = $('ke-tt-split-msg');
    var res = ttSplitStages(ttStagesFromBlocks());
    if (!res.splits && !res.absorbed) { msg.textContent = '分割できる区切りが見つかりませんでした。「第1部」「2部」のような部の見出し行、「〜ステージ」「物販」の見出し行、会場名だけの行（時刻なし）が区切りになります。'; return; }
    ttWriteStages(res.stages);
    refreshTtStageSelects();
    ttTouched = true; scheduleDraftSave();
    msg.textContent = (res.splits ? res.splits + 'か所で区切り、' : '') + res.stages.length + 'ブロックに分かれました。各ブロックの名前・会場はそのまま手直しできます。保存するまで公開されません。';
  });
  /* ---------- テキストから取り込む（候補方式） ---------- */
  var ttImportPending = null;
  /* 時刻欄（表示文・開始時刻）に開場／開演が入っていて、貼り付けた表に
     開場・開演の行が無ければ先頭へ追加する（Kota指示 2026-12-16） */
  function ttAddOpenStartRows(stages) {
    var label = ($('ke-time') && $('ke-time').value || '');
    var openM = /開場\s*(\d{1,2})[:：](\d{2})/.exec(label);
    var startM = /開演\s*(\d{1,2})[:：](\d{2})/.exec(label);
    var startVal = ($('ke-start') && $('ke-start').value || '').trim();
    var pad = function (h, m) { return ('0' + h).slice(-2) + ':' + m; };
    var openT = openM ? pad(openM[1], openM[2]) : '';
    var startT = startM ? pad(startM[1], startM[2]) : startVal;
    if (!openT && !startT) return stages;
    var target = null;
    (stages || []).forEach(function (st) { if (!target && st.kind !== 'merch') target = st; });
    if (!target) return stages;
    var has = function (word) { return target.rows.some(function (r) { return String(r.act || '').indexOf(word) === 0; }); };
    var add = [];
    if (openT && !has('開場')) add.push({ time: openT, act: '開場' });
    if (startT && !has('開演')) add.push({ time: startT, act: '開演' });
    if (add.length) target.rows = add.concat(target.rows);
    return stages;
  }
  $('ke-tt-import-run').addEventListener('click', function () {
    var msg = $('ke-tt-import-msg');
    var parsed = ttParseImportText($('ke-tt-import').value);
    var rowCount = parsed.reduce(function (n, s) { return n + s.rows.length; }, 0);
    if (!rowCount) { ttImportPending = null; $('ke-tt-import-pending').style.display = 'none'; msg.textContent = '変換できる行がありませんでした。1行に「時刻 内容」の形で貼り付けてください。'; return; }
    var opts = ttFixOpts();
    var res = ttFixStages(parsed, { unify: true, complete: opts.complete, mode: opts.mode, durationMin: opts.durationMin, useGap: opts.useGap, gapMin: opts.gapMin });
    ttImportPending = ttAddOpenStartRows(res.stages);
    var box = $('ke-tt-import-list');
    box.innerHTML = '';
    res.stages.forEach(function (s) {
      var h = document.createElement('p');
      h.style.cssText = 'font-weight:700;font-size:13px;margin:6px 0 2px';
      h.textContent = (s.kind === 'merch' ? (s.name ? '物販「' + s.name + '」' : '物販') : (s.name ? 'ステージ「' + s.name + '」' : 'ステージ')) + (s.venue ? '（会場：' + s.venue + '）' : '');
      box.appendChild(h);
      s.rows.forEach(function (r) {
        var d = document.createElement('div');
        d.style.cssText = 'font-size:13.5px;display:flex;gap:8px';
        d.innerHTML = '<span style="font-weight:700;white-space:nowrap"></span><span></span>';
        d.children[0].textContent = r.time || '（時刻なし）';
        d.children[1].textContent = r.act;
        box.appendChild(d);
      });
    });
    $('ke-tt-import-pending').style.display = '';
    msg.textContent = rowCount + '行を変換しました（' + res.stages.length + 'ステージ分' + (opts.complete ? '、開始時刻だけの行を' + res.completedRows + '件補完' : '') + '）。下の候補は下書きです。内容を確認してから「追加する」か「置き換える」を押してください。そのままでは保存されません。';
  });
  function ttApplyImport(mode) {
    if (!ttImportPending) return;
    if (mode === 'replace') { ttWriteStages(ttImportPending); }
    else {
      /* 追加はブロックの連結: 既存ブロックと同名・同会場でもまとめない */
      ttWriteStages(ttStagesFromBlocks().concat(ttImportPending));
      refreshTtStageSelects();
    }
    ttImportPending = null;
    $('ke-tt-import-pending').style.display = 'none';
    ttTouched = true; scheduleDraftSave();
    $('ke-tt-import-msg').textContent = mode === 'replace' ? '候補で置き換えました。各行はそのまま手直しできます。保存するまで公開されません。' : '候補を追加しました。各行はそのまま手直しできます。保存するまで公開されません。';
  }
  $('ke-tt-import-append').addEventListener('click', function () { ttApplyImport('append'); });
  $('ke-tt-import-replace').addEventListener('click', function () { ttApplyImport('replace'); });
  $('ke-tt-import-cancel').addEventListener('click', function () { ttImportPending = null; $('ke-tt-import-pending').style.display = 'none'; $('ke-tt-import-msg').textContent = ''; });
  $('ke-tt-template-copy').addEventListener('click', function () {
    var done = function () { $('ke-tt-import-msg').textContent = '他のAIへの指示文（タイムテーブル用）をコピーしました。'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(TT_AI_TEMPLATE_STR).then(done, function () { $('ke-tt-import').value = TT_AI_TEMPLATE_STR; $('ke-tt-import-msg').textContent = 'コピーできませんでした。取り込み欄に指示文を入れました。'; });
    else { $('ke-tt-import').value = TT_AI_TEMPLATE_STR; $('ke-tt-import-msg').textContent = '取り込み欄に指示文を入れました。'; }
  });
  /* ---------- 貼り付けて変換（プレビュー方式） ---------- */
  var ttPastePending = null, ttPasteHasHeaders = false;
  $('ke-tt-paste-run').addEventListener('click', function () {
    var msg = $('ke-tt-paste-msg');
    var targetSel = $('ke-paste-target');
    var targetName = targetSel ? ttStageKeyOf(targetSel.value).name : '';
    var res = ttParsePasteText($('ke-tt-paste2').value, targetName);
    var rowCount = res.stages.reduce(function (n, s) { return n + s.rows.length; }, 0);
    if (!rowCount) { ttPastePending = null; $('ke-tt-paste-pending').style.display = 'none'; msg.textContent = '変換できる行がありませんでした。タイムテーブルのテキストを貼り付けてください。'; return; }
    var stages = res.stages;
    var opts = ttFixOpts();
    if (opts.complete) {
      var fixed = ttFixStages(stages.map(function (s) { return { name: s.name, venue: s.venue || '', kind: s.kind, rows: s.rows.map(function (r) { return { time: r.time, act: r.act }; }) }; }), { unify: true, complete: true, mode: opts.mode, durationMin: opts.durationMin, useGap: opts.useGap, gapMin: opts.gapMin });
      stages = stages.map(function (s, si) {
        return { name: s.name, venue: s.venue || '', kind: s.kind, rows: s.rows.map(function (r, ri) { var fr = fixed.stages[si] && fixed.stages[si].rows[ri]; return fr ? { time: fr.time, act: fr.act, unconverted: r.unconverted, include: r.include } : r; }) };
      });
    }
    ttPastePending = ttAddOpenStartRows(stages);
    ttPasteHasHeaders = res.hasHeaders;
    ttRenderPastePreview();
    var unconverted = stages.reduce(function (n, s) { return n + s.rows.filter(function (r) { return r.unconverted; }).length; }, 0);
    $('ke-tt-paste-pending').style.display = '';
    msg.textContent = rowCount + '行を変換しました' + (unconverted > 0 ? '（うち変換できなかった行が' + unconverted + '件あります。プレビューで「注記行として含める」か「除外する」かを選べます）' : '') + '。プレビューでは行の文言修正と削除ができます。「適用する」を押すまで、いまの表は変わりません。';
  });
  function ttRenderPastePreview() {
    var box = $('ke-tt-paste-list');
    box.innerHTML = '';
    (ttPastePending || []).forEach(function (s, si) {
      var h = document.createElement('p');
      h.style.cssText = 'font-weight:700;font-size:13px;margin:6px 0 2px';
      h.textContent = (s.kind === 'merch' ? (s.name ? '物販「' + s.name + '」' : '物販') : (s.name ? 'ステージ「' + s.name + '」' : 'ステージ')) + (s.venue ? '（会場：' + s.venue + '）' : '');
      box.appendChild(h);
      s.rows.forEach(function (r, ri) {
        var d = document.createElement('div');
        d.style.cssText = 'display:flex;gap:6px;align-items:center;margin:3px 0';
        var tIn = document.createElement('input');
        tIn.type = 'text'; tIn.value = r.time; tIn.placeholder = '時刻'; tIn.style.cssText = 'width:130px;flex:none';
        tIn.addEventListener('input', function () { ttPastePending[si].rows[ri].time = tIn.value; });
        var aIn = document.createElement('input');
        aIn.type = 'text'; aIn.value = r.act; aIn.placeholder = '内容'; aIn.style.cssText = 'flex:1;min-width:0';
        aIn.addEventListener('input', function () { ttPastePending[si].rows[ri].act = aIn.value; });
        d.appendChild(tIn); d.appendChild(aIn);
        if (r.unconverted) {
          var lab = document.createElement('label');
          lab.style.cssText = 'font-size:12px;white-space:nowrap';
          var cb = document.createElement('input');
          cb.type = 'checkbox'; cb.checked = r.include;
          cb.addEventListener('change', function () { ttPastePending[si].rows[ri].include = cb.checked; });
          lab.appendChild(cb);
          lab.appendChild(document.createTextNode(' 注記行として含める'));
          d.appendChild(lab);
        }
        var del = document.createElement('button');
        del.type = 'button'; del.textContent = '×'; del.setAttribute('aria-label', '行を削除');
        del.addEventListener('click', function () { ttPastePending[si].rows.splice(ri, 1); ttRenderPastePreview(); });
        d.appendChild(del);
        box.appendChild(d);
      });
    });
  }
  function ttApplyPaste(mode) {
    if (!ttPastePending) return;
    var converted = [];
    ttPastePending.forEach(function (s) {
      var rows = s.rows.filter(function (r) { return !r.unconverted || r.include; }).map(function (r) { return { time: r.time, act: r.act }; });
      if (rows.length) converted.push({ name: s.name, venue: s.venue || '', kind: s.kind, rows: rows });
    });
    if (!converted.length) { $('ke-tt-paste-msg').textContent = '適用できる行がありませんでした（すべての行が除外されています）。'; return; }
    if (mode === 'replace') { ttWriteStages(converted); }
    else if (!ttPasteHasHeaders && converted.length === 1) {
      /* ヘッダーなしの貼り付けは、選んだステージのブロックへ行だけ足す */
      ttAppendRowsToStageKey($('ke-paste-target').value, converted[0].rows);
      refreshTtStageSelects();
    } else {
      /* ヘッダーありはブロックの連結: 同名・同会場でも既存とまとめない */
      ttWriteStages(ttStagesFromBlocks().concat(converted));
      refreshTtStageSelects();
    }
    ttPastePending = null;
    $('ke-tt-paste-pending').style.display = 'none';
    ttTouched = true; scheduleDraftSave();
    $('ke-tt-paste-msg').textContent = mode === 'replace' ? 'プレビューの内容でいまの表を置き換えました。各行はそのまま手直しできます。保存するまで公開されません。' : 'プレビューの内容を適用しました。各行はそのまま手直しできます。保存するまで公開されません。';
  }
  $('ke-tt-paste-append').addEventListener('click', function () { ttApplyPaste('append'); });
  $('ke-tt-paste-replace').addEventListener('click', function () { ttApplyPaste('replace'); });
  $('ke-tt-paste-cancel').addEventListener('click', function () { ttPastePending = null; $('ke-tt-paste-pending').style.display = 'none'; $('ke-tt-paste-msg').textContent = ''; });
  ttBox.addEventListener('change', function () { refreshTtStageSelects(); ttAutoFillTimes(); });
  /* 行へ時刻を入力した時点で開始・終了時刻欄へ反映する（v1172）。
     欄を離れるまで待たない。入力途中の未完成な時刻では消さない */
  ttBox.addEventListener('input', function () { ttAutoFillTimes(false); });
  /* タイムテーブルの行を離れたら、そのステージ分を整える（Kota 2026-12-10）。
     「18:00〜」のような表記でも、時刻の表記統一・終了時刻の補完（次の行の
     開始時刻まで）・OPEN→開場などを自動で行う。並行物販の時刻は残す */
  function ttSplitActLabel(act) {
    var labels = ['開場', '開演', '終演', '物販', '特典会', 'その他'];
    for (var i = 0; i < labels.length; i++) {
      if (act === labels[i]) return { label: labels[i], text: '' };
      if (act.indexOf(labels[i] + ' ') === 0) return { label: labels[i], text: act.slice(labels[i].length + 1) };
    }
    return { label: '', text: act };
  }
  ttBox.addEventListener('focusout', function (e) {
    var t = e.target;
    if (!t || !t.classList || !(t.classList.contains('tt-time') || t.classList.contains('tt-text'))) return;
    var block = t.closest ? t.closest('.ttstage') : null;
    if (!block) return;
    var rowEls = Array.prototype.slice.call(block.querySelectorAll('.ttrow'));
    var rows = rowEls.map(function (row) {
      return { time: row.querySelector('.tt-time').value, act: ttActOf({ label: row.querySelector('.tt-label').value, text: row.querySelector('.tt-text').value }) };
    });
    var before = JSON.stringify(rows);
    ttArrangeRows(rows);
    if (JSON.stringify(rows) !== before) {
      rows.forEach(function (r, i) {
        var row = rowEls[i];
        row.querySelector('.tt-time').value = r.time;
        var sp = ttSplitActLabel(r.act);
        row.querySelector('.tt-label').value = sp.label;
        row.querySelector('.tt-text').value = sp.text;
      });
      ttTouched = true; if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    }
    /* 行編集で最終枠の終了時刻が変わったら終了時刻欄へも反映する（v1106）。
       整えで変化が無い場合も、未入力ならここで入れる */
    ttAutoFillTimes();
  });

  /* ================= パリティ第4弾（v627、2026-12-08） =================
     デザイン／UIUX の一致（全画面シート化・節カード・テーマ変数・節の
     折りたたみ廃止・保存ボタン群の並びと名前）と、残りの部品差分:
     追加会場の行追加式／チケット販売ページのラベル＋URL行／画像の
     使い回し／保存前の確認パネル／編集時の前後イベント移動 */
  var confirmSig = '', pendingContinue = false;
  var pendingSendMode = 'send', keSendModeWanted = '';
  /* ---------- 追加会場の行追加式 ---------- */
  var venueRowsBox = $('ke-venue-rows');
  function syncVenuesFromRows() {
    if (!venueRowsBox) return;
    var vals = [];
    venueRowsBox.querySelectorAll('.venue-row-input').forEach(function (i) { var v = i.value.trim(); if (v) vals.push(v); });
    setLines('ke-venues', vals);
  }
  function venueRow(val) {
    var row = document.createElement('div');
    row.className = 'ttrow';
    row.innerHTML = '<span class="ke-venue-wrap" style="flex:1"><input class="tt-text venue-row-input" type="text" placeholder="会場名（名称（自治体））。入力すると候補が出ます" value="" autocomplete="off"><span class="ke-sug venue-row-sug"></span></span><button type="button" class="tt-del" aria-label="会場を削除">×</button>';
    var inp = row.querySelector('input'), sug = row.querySelector('.venue-row-sug');
    inp.value = val || '';
    row.querySelector('.tt-del').onclick = function () { row.remove(); syncVenuesFromRows(); };
    function hideSug() { sug.classList.remove('show'); sug.innerHTML = ''; }
    function showSug() {
      var q = inp.value.trim();
      if (!venueKeys.length) loadVenues();
      if (!q || !venueKeys.length) { hideSug(); return; }
      var hits = venueSugHits(q);
      if (!hits.length) { hideSug(); return; }
      sug.innerHTML = hits.map(function (k) { return '<button type="button" data-vsug="' + escA(k) + '">' + escT(k) + '</button>'; }).join('');
      sug.classList.add('show');
    }
    inp.addEventListener('input', function () { syncVenuesFromRows(); showSug(); });
    inp.addEventListener('focus', showSug);
    inp.addEventListener('blur', function () { setTimeout(hideSug, 150); });
    sug.addEventListener('mousedown', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-vsug]') : null;
      if (!b) return;
      inp.value = b.getAttribute('data-vsug'); hideSug(); syncVenuesFromRows(); scheduleDraftSave();
    });
    /* 入力が終わったら、会場DBの正式キーへ自動修正する */
    inp.addEventListener('change', function () {
      var key = resolveVenueKey(inp.value);
      if (key && key !== inp.value) { inp.value = key; syncVenuesFromRows(); scheduleDraftSave(); }
    });
    venueRowsBox.appendChild(row);
    return row;
  }
  /* 複数会場の表記を分割して、会場DBに紐付けて振り分ける */
  function distributeVenues(text) {
    var parts = splitVenueText(text);
    if (!parts.length) return;
    if (!venueKeys.length) { status('会場DBを読み込み中です。少し待ってからもう一度お試しください。'); loadVenues(); return; }
    if (!Object.keys(venueAlias).length) loadDictNames();
    var solved = 0, unsolved = [];
    var mainVal = $('ke-venue').value.trim();
    var existing = [];
    venueRowsBox.querySelectorAll('.venue-row-input').forEach(function (i) { var v = i.value.trim(); if (v) existing.push(v); });
    parts.forEach(function (part, idx) {
      var key = resolveVenueKey(part);
      var val = key || part;
      if (key) solved++; else unsolved.push(part);
      if (idx === 0 && !mainVal) {
        $('ke-venue').value = val; mainVal = val;
        if (key) applyVenueArea(key);
      } else if (val !== mainVal && existing.indexOf(val) < 0) {
        venueRow(val); existing.push(val);
      }
    });
    venueRowsBox.querySelectorAll('.venue-row-input').forEach(function (i) { if (mainVal && i.value.trim() === mainVal) { var rw = i.closest('.ttrow'); if (rw) rw.remove(); } });
    syncVenuesFromRows(); scheduleDraftSave();
    status('会場を' + parts.length + '件に分割しました（会場DBと紐付け ' + solved + '件' + (unsolved.length ? '／未解決: ' + unsolved.join('、') + ' ― 候補から選び直すか、そのまま保存できます' : '') + '）');
  }
  var venueBulkBtn = $('ke-venue-bulk-btn');
  if (venueBulkBtn) venueBulkBtn.addEventListener('click', function () {
    var t = $('ke-venue-bulk').value;
    if (!splitVenueText(t).length) { status('分割する会場表記を貼り付けてください。'); return; }
    distributeVenues(t); $('ke-venue-bulk').value = '';
  });
  function buildVenueRows() {
    if (!venueRowsBox) return;
    venueRowsBox.innerHTML = '';
    lines('ke-venues').forEach(function (v) { venueRow(v); });
  }
  var venueAddBtn = $('ke-venue-add');
  if (venueAddBtn) venueAddBtn.addEventListener('click', function () { venueRow(''); });
  /* ---------- チケット販売ページの行（ラベル＋URL） ---------- */
  var ticketRowsBox = $('ke-ticket-rows');
  function parseTicketEntry(u) {
    var up = String(u || ''); var li = up.indexOf('|');
    if (li > 0 && /^https?:\/\//i.test(up.slice(li + 1))) return { label: up.slice(0, li).trim(), url: up.slice(li + 1).trim() };
    return { label: '', url: up.trim() };
  }
  function syncTicketsFromRows() {
    if (!ticketRowsBox) return;
    var vals = [];
    ticketRowsBox.querySelectorAll('.ticket-row').forEach(function (row) {
      var url = row.querySelector('.tk-url').value.trim();
      var label = row.querySelector('.tk-label').value.trim();
      if (url) vals.push(label ? (label + '|' + url) : url);
    });
    setLines('ke-tickets', vals);
  }
  function ticketRow(entry) {
    var e = entry || { label: '', url: '' };
    var row = document.createElement('div');
    row.className = 'ttrow ticket-row';
    row.innerHTML = '<input class="tt-stage tk-label" type="text" placeholder="販売サイト名" value=""><input class="tt-text tk-url" type="url" placeholder="https://…" value=""><button type="button" class="tt-del" aria-label="販売ページを削除">×</button>';
    row.querySelector('.tk-label').value = e.label || '';
    row.querySelector('.tk-url').value = e.url || '';
    row.querySelector('.tt-del').onclick = function () { row.remove(); syncTicketsFromRows(); };
    row.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', syncTicketsFromRows); });
    ticketRowsBox.appendChild(row);
    return row;
  }
  function buildTicketRows() {
    if (!ticketRowsBox) return;
    ticketRowsBox.innerHTML = '';
    lines('ke-tickets').forEach(function (u) { ticketRow(parseTicketEntry(u)); });
  }
  var ticketAddBtn = $('ke-ticket-add');
  if (ticketAddBtn) ticketAddBtn.addEventListener('click', function () { ticketRow(); });
  /* ---------- 画像の使い回し ---------- */
  var reuseOpenBtn = $('ke-img-reuse-open'), reuseBox = $('ke-img-reuse');
  if (reuseOpenBtn && reuseBox) reuseOpenBtn.addEventListener('click', function () {
    reuseBox.style.display = reuseBox.style.display === 'none' ? '' : 'none';
  });
  var reuseQ = $('ke-reuse-q'), reuseList = $('ke-reuse-list'), reuseImgs = $('ke-reuse-imgs');
  if (reuseQ && reuseList) reuseQ.addEventListener('input', function () {
    var q = reuseQ.value.trim();
    reuseList.innerHTML = ''; if (reuseImgs) reuseImgs.innerHTML = '';
    if (!q || !window.KGEditorBridge || !window.KGEditorBridge.findByTitle) return;
    window.KGEditorBridge.findByTitle(q, 8).forEach(function (h) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px;font-size:14px';
      b.textContent = '「' + h.title + '」 ' + (h.date || '') + (h.venue ? ' ＠ ' + h.venue : '') + '（ID ' + h.id + '）';
      b.onclick = function () {
        var ev = window.KGEditorBridge.getById(h.id);
        var urls = (ev && ev.imageUrls && ev.imageUrls.length) ? ev.imageUrls : (ev && ev.imageUrl ? [ev.imageUrl] : []);
        if (!urls.length) { reuseImgs.innerHTML = '<p class="mini">このイベントに画像はありません。</p>'; return; }
        reuseImgs.innerHTML = urls.map(function (u, i) {
          return '<label style="display:inline-block;margin:6px 6px 0 0;text-align:center"><img referrerpolicy="no-referrer" src="' + escA(thumbUrl(u, 160)) + '" data-orig="' + escA(u) + '" alt="" loading="lazy" decoding="async" onerror="if(!this.dataset.o){this.dataset.o=1;this.src=this.dataset.orig}else{this.style.display=\'none\'}" style="width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid #bbb;display:block"><input type="checkbox" class="ke-reuse-chk" value="' + escA(u) + '" checked style="width:18px;height:18px;min-height:0;margin-top:4px"></label>';
        }).join('');
      };
      reuseList.appendChild(b);
    });
  });
  var reuseAddBtn = $('ke-reuse-add');
  if (reuseAddBtn) reuseAddBtn.addEventListener('click', function () {
    var sel = [];
    document.querySelectorAll('.ke-reuse-chk').forEach(function (c) { if (c.checked) sel.push(c.value); });
    if (!sel.length) { status('使う画像が選ばれていません。'); return; }
    var cur = lines('ke-images');
    sel.forEach(function (u) { if (cur.indexOf(u) < 0 && cur.length < 30) cur.push(u); });
    imagesTouched = true;
    setLines('ke-images', cur);
    imgPreview(); scheduleDraftSave();
    status(sel.length + ' 件の画像を追加しました。');
  });
  /* ---------- 保存前の確認パネル ---------- */
  var confirmSendBtn = $('ke-confirm-send'), confirmBackBtn = $('ke-confirm-back');
  keBindPress('ke-confirm-send'); keBindPress('ke-confirm-back');
  if (confirmSendBtn) confirmSendBtn.addEventListener('click', function () {
    $('ke-confirm').style.display = 'none';
    keDoSendSafe(pendingContinue, confirmSendBtn);
  });
  if (confirmBackBtn) confirmBackBtn.addEventListener('click', function () {
    $('ke-confirm').style.display = 'none';
    confirmSig = '';
    status('保存をやめました。内容を直してから保存してください。');
  });
  dlg.addEventListener('input', function () {
    if (confirmSig) { confirmSig = ''; var cp = $('ke-confirm'); if (cp) cp.style.display = 'none'; }
  });
  /* ---------- 編集時の前後イベント移動 ---------- */
  function navEvent(dir) {
    if (!window.allEvents || !window.allEvents.length) { status('イベントデータの読み込みが終わっていません。'); return; }
    var cur = $('ke-target').value.trim();
    var sorted = window.allEvents.slice().sort(function (a, b) {
      var d = String(a.date || '').localeCompare(String(b.date || ''));
      return d !== 0 ? d : (Number(a.id) || 0) - (Number(b.id) || 0);
    });
    var idx = -1;
    for (var i = 0; i < sorted.length; i++) { if (String(sorted[i].id) === cur) { idx = i; break; } }
    if (idx < 0) { status('先に修正でイベントを読み込んでください。'); return; }
    var nxt = sorted[idx + dir];
    if (!nxt) { status(dir > 0 ? '次のイベントはありません。' : '前のイベントはありません。'); return; }
    $('ke-target').value = String(nxt.id);
    loadTarget();
  }
  var prevEvBtn = $('ke-prev-ev'), nextEvBtn = $('ke-next-ev');
  if (prevEvBtn) prevEvBtn.addEventListener('click', function () { navEvent(-1); });
  if (nextEvBtn) nextEvBtn.addEventListener('click', function () { navEvent(1); });
  var sendNextBtn = $('ke-send-next'), sendNextIncBtn = $('ke-send-nextinc'), verifyBtn = $('ke-verify');
  if (sendNextBtn) sendNextBtn.addEventListener('click', function () { keSendModeWanted = 'next'; keDoSendSafe(false, sendNextBtn); });
  if (sendNextIncBtn) sendNextIncBtn.addEventListener('click', function () { keSendModeWanted = 'nextIncomplete'; keDoSendSafe(false, sendNextIncBtn); });
  if (verifyBtn) verifyBtn.addEventListener('click', function () { keVerifyReflected(); });
  /* ---------- 下書き保存ボタン／節トグルの整理 ---------- */
  var draftSaveBtn = $('ke-draft-save');
  if (draftSaveBtn) draftSaveBtn.addEventListener('click', function () { saveDraftNow(); refreshDraftBar(); status('下書きを保存しました（ログイン中はアカウントにも同期されます）。'); });
  var toggleAllBtn = $('ke-toggle-all');
  if (toggleAllBtn) toggleAllBtn.style.display = 'none';
  /* ================= パリティ第5弾（v628、2026-12-08） =================
     取り込みの実働化: ラベル付きテキスト／URL／画像OCRから項目ごとの
     候補を出す方式（スペース版 textImport と同じ考え方）、画像の
     貼り付けを「送信時に一緒に送る添付」として実働化（ゲートウェイ
     未設置でも GAS 側保存で完結）、テンプレート・前回開催の呼び出し、
     他のAIへの指示文コピー、下書きの定期保存 */
  var TEXT_IMPORT_AI_TEMPLATE = 'イベント情報を調べたら、次の形式で出力してください。分かる項目だけで構いません。分からない項目は推測で埋めず、行ごと省略してください。\n\nタイトル：（公演名のみ。日付・曜日はタイトルに含めないでください — 日付は下の日付欄にだけ書いてください。チケットサイトの「12/29(火)〇〇」のような日付始まりの表記も、タイトルは「〇〇」の部分だけにしてください）\n日付：YYYY年M月D日（複数日にわたる場合は「開始日 〜 終了日」）\n時間：開場 0:00／開演 0:00（分からなければ開催時間帯のまま）\n会場：\n料金：\n出演者：（カンマ区切りで、公式に発表されている全員）\nチケット：（販売ページのURL）\n公式サイト：（URL）\nX：（URL または @アカウント）\nInstagram：（URL または @アカウント）\n主催：\nカテゴリ：（出演者の公表ジャンルが分かる場合のみ。例：アイドル、ダンスボーカル、バンド。分からなければ省略）\n備考：（雨天時の扱い・注意事項など）\n\n※料金・時刻・出演者は、公式サイトや公式SNSに実際に書かれている内容だけを書いてください。';
  var TT_AI_TEMPLATE = 'タイムテーブル（フライヤー画像やSNS投稿の文字起こし）を、次の形式で出力してください。書かれている内容だけを書いてください。分からない部分は推測で埋めないでください。\n\n- 1行に1枠、「開始時刻 - 終了時刻 内容」の形で書いてください（例：18:20 - 18:40 てんぽぷりも）。\n- 終了時刻が書かれていない枠は、開始時刻だけを書いてください（例：19:25 Break the Limit）。\n- 開場・開演・終演なども、そのまま1行で書いてください（例：18:00 開場）。\n- 並行特典会などの注記は、行の末尾に括弧で入れてください（例：18:20 - 18:40 てんぽぷりも（※並行特典会 18:45 - 19:45））。\n- 複数ステージの場合は、ステージごとに「# ステージ名」の行を入れて区切ってください（例：# BLUE STAGE）。\n- 物販（グッズ販売）の時間割がある場合は、「# 物販」の行を入れて、物販の行だけをその下に書いてください。\n- 時刻は24時間表記（18:20 のように）で書いてください。';
  /* ---------- 2026-12-27: URL分析の根本見直し ----------
     (1) 本文ノイズの行を落とす（メニュー・利用規約・©等の定型文）
     (2) SNS投稿URLを特別扱い（アカウント候補・投稿文・リンク先を候補化）
     (3) 候補の出典（JSON-LD／本文／SNS／OCR）をチップで表示 */
  var NOISE_DROP = [
    /menu|メニュー|MENU/i, /ログイン|会員情報|新規登録|アカウント作成/i,
    /利用規約|プライバシー(ポリシー|ポリシー)|特定商取引法|お問い合わせ|販売事業者|運営会社/i,
    /copyright|©|all rights reserved|無断転載/i, /^\s*(top|home|トップ(ページ)?)\s*[»＞>]?\s*$/i,
    /ページの先頭|このページ(の先頭|について)/i, /cookie|クッキー/i, /検索|キーワードを入力|カート|買い物かご|購入手続き/i,
    /このサイト(について|の使い方)|サイトマップ|RSS/i, /SNS\s*(で|を)?(シェア|フォロー)|シェアする|ツイート/i,
    /loading|読み込み中|javascript/i, /外部サイト(へ|に)?(遷移|移動)|遠隔地へのリンク/i,
    /お気に入りに追加|この記事を評価|PR\s*$|広告/i
  ];
  function kgTextNoise(text){
    var lines = String(text || '').split(/\n+/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/[ \t　]+/g, ' ').trim();
      if (!l || l.length > 300) continue;
      var dl = false;
      for (var j = 0; j < NOISE_DROP.length; j++) { if (NOISE_DROP[j].test(l)) { dl = true; break; } }
      if (!dl) out.push(l);
    }
    return out.join('\n');
  }
  function kgIsTicketUrl(u){
    return /tiget|livepocket|eplus|ticketdive|pia\.jp|l-tike|zaiko|confetti|peatix|passmarket|ticketboard|fany|cnplayguide|emtg|bitfan\.|fanmily|stageplus|gettiis|teket|ticketpay|eventernote|rakuten[-.](co|ticket)|チケット/i.test(u);
  }
  /* SNS投稿URLの判定。投稿 vs 公式アカウントを区別する */
  function kgSnsOf(u){
    u = String(u || '');
    var m;
    if ((m = u.match(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\/([A-Za-z0-9_]{1,20})(\/|$)/i))) {
      if (/^(home|search|explore|i|intent|share|hashtag)$/i.test(m[3])) return { kind: 'x-search' };
      return { kind: 'x', handle: m[3], account: 'https://x.com/' + m[3] };
    }
    if ((m = u.match(/^https?:\/\/(www\.)?instagram\.com\/([A-Za-z0-9_.]{1,40})(\/|$)/i))) {
      if (/^(p|reel|reels|stories|explore|accounts)$/i.test(m[2])) return { kind: 'ig-post' };
      return { kind: 'ig', handle: m[2], account: 'https://www.instagram.com/' + m[2] + '/' };
    }
    if ((m = u.match(/^https?:\/\/(www\.)?tiktok\.com\/@([A-Za-z0-9_.]{2,30})/i))) return { kind: 'tiktok', handle: '@' + m[2], account: 'https://www.tiktok.com/@' + m[2] };
    if ((m = u.match(/^https?:\/\/(www\.)?(youtube\.com\/(channel\/|c\/|@)|youtu\.be)/i))) return { kind: 'yt' };
    if (/facebook\.com/i.test(u)) return { kind: 'fb' };
    return null;
  }
  function kgSnsPostOf(u){
    u = String(u || '');
    if (/(x\.com|twitter\.com)\/[A-Za-z0-9_]{1,20}\/status(es)?\//i.test(u)) return 'x';
    if (/instagram\.com\/(p|reel|reels)\//i.test(u)) return 'ig';
    if (/tiktok\.com\/@[^\/]+\/video\//i.test(u)) return 'tiktok';
    return null;
  }
  function tagCand(c, tag){ if (c) c.tag = tag; return c; }
  function have2(cands, key){ return cands.some(function (c) { return c.key === key; }); }

  /* ---------- 取り込み解析（ラベル＋パターン。推測では埋めない） ---------- */
  var IMPORT_LABELS = [
    ['title', /^(タイトル|イベント名|公演名)[:：]\s*(.+)$/],
    ['date', /^(日付|開催日|日時)[:：]\s*(.+)$/],
    ['time', /^(時間|時刻)[:：]\s*(.+)$/],
    ['venue', /^(会場|場所)[:：]\s*(.+)$/],
    ['price', /^(料金|価格|チケット代)[:：]\s*(.+)$/],
    ['performers', /^(出演者|出演|キャスト)[:：]\s*(.+)$/],
    ['linkTicket', /^(チケット|チケットURL|チケットリンク)[:：]\s*(https?:\/\/\S+)$/],
    ['linkWeb', /^(公式サイト|公式リンク|公式ページ|URL)[:：]\s*(https?:\/\/\S+)$/],
    ['linkX', /^X[:：]\s*(\S+)$/],
    ['linkInstagram', /^(Instagram|インスタグラム)[:：]\s*(\S+)$/],
    ['organizerName', /^(主催|主催者|主催者名)[:：]\s*(.+)$/],
    ['categories', /^(カテゴリ|カテゴリー|ジャンル)[:：]\s*(.+)$/],
    ['photoNote', /^(撮影について|撮影)[:：]\s*(.+)$/],
    ['notes', /^(備考|注意事項)[:：]\s*(.+)$/]
  ];
  function currentOf(id) { var el = $(id); return el ? String(el.value || '').trim() : ''; }
  function mkCand(key, label, value, extra, currentId, tag) {
    return { key: key, label: label, value: value, extra: extra || {}, current: currentId ? currentOf(currentId) : '', tag: tag || '' };
  }
  /* チケットサイト名ラベル＆403ホットリンク防止フィルタ（v1286） */
  var KE_TICKET_PLATFORMS = [
    [/livepocket\.jp/i, 'LivePocket'],
    [/tiget\.net/i, 'TIGET'],
    [/eplus\.jp/i, 'e+'],
    [/ticketdive\.com/i, 'TicketDive'],
    [/pia\.jp/i, 'チケットぴあ'],
    [/l-tike\.com/i, 'ローチケ'],
    [/zaiko\.io/i, 'ZAIKO'],
    [/teket\.jp/i, 'teket'],
    [/peatix\.com/i, 'Peatix'],
    [/passmarket\.yahoo\.co\.jp/i, 'PassMarket'],
    [/confetti-web\.com/i, 'カンフェティ'],
    [/ticket\.rakuten\.co\.jp/i, '楽天チケット'],
    [/fany\.lol|yoshimoto\.funity\.jp/i, 'FANYチケット'],
    [/cnplayguide\.com/i, 'CNプレイガイド'],
    [/tixplus\.jp|emtg\.jp/i, 'チケプラ'],
    [/bitfan\.id/i, 'Bitfan'],
    [/ticketpay\.jp/i, 'チケットペイ'],
    [/gettiis\.jp/i, 'Gettii'],
    [/eventernote\.com/i, 'イベンターノート']
  ];
  function keTicketPlatformLabel(u) {
    for (var i = 0; i < KE_TICKET_PLATFORMS.length; i++) {
      if (KE_TICKET_PLATFORMS[i][0].test(u)) return KE_TICKET_PLATFORMS[i][1];
    }
    return '';
  }
  /* 一覧・検索・アーティスト/会場ページ・トップはその公演の販売ページではない
     （2026-12-29 チケット差し違え対策）。候補抽出・連鎖取得で共通判定。 */
  function keTicketLinkIssue(u) {
    u = String(u || '').trim();
    if (!/^https?:\/\//i.test(u)) return 'URL形式ではありません';
    if (/tiget\.net\/events(\?|\/?$)|livepocket\.jp\/(event\/search|p\/)|ticketdive\.com\/(artist|venue)\/|eplus\.jp\/sf\/(venue|word|play|genre|area)|ticket\.fany\.lol\/?$|ticket\.fany\.lol\/(search|ngk|morinomiya|manzaigekijyo)|ticket\.bleague\.jp\/?$|ticket-v\.jp\/teams|jleague-ticket\.jp\/we\/club/i.test(u))
      return '一覧・検索・アーティスト/会場ページ・トップのURLです（その公演の販売ページではありません）';
    return '';
  }
  function keIsTicketUrl(u) { if (keTicketLinkIssue(u)) return false;
    return !!keTicketPlatformLabel(u) || /ticketboard|fanmily|stageplus/i.test(String(u || ''));
  }
  function keFormatTicketEntry(u) {
    var clean = String(u || '').trim().replace(/[)）\]】>＞,、。]+$/, '');
    var lb = keTicketPlatformLabel(clean);
    return lb ? (lb + '|' + clean) : clean;
  }
  function keIsUsableImportImage(u) {
    var s = String(u || '').trim();
    if (!/^https:\/\//i.test(s)) return false;
    /* Instagram/Facebook CDN・PR TIMES直リンク等403になりやすいドメインや極小アイコンを除外 */
    if (/cdninstagram\.com|fbcdn\.net|lookaside\.fbsbx\.com|prtimgs\.com/i.test(s)) return false;
    if (/(?:favicon|apple-touch-icon|spacer\.gif|1x1|blank\.gif|sprite|\/logo[_.-]|profile_images\/|emoji\/)/i.test(s)) return false;
    return true;
  }
  function keCleanImportedTitle(rawTitle) {
    var t = String(rawTitle || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    /* サイト名サフィックスを除去（公式の公演名そのものは保持） */
    t = t.replace(/\s*(?:\||｜| - | ― | – )\s*(?:LivePocket[^|｜]*|TIGET[^|｜]*|イープラス[^|｜]*|e\+\([^)]*\)[^|｜]*|チケットぴあ[^|｜]*|ローチケ[^|｜]*|ZAIKO[^|｜]*|teket[^|｜]*|Peatix[^|｜]*|TicketDive[^|｜]*|イベント情報・チケット購入.*|チケットの購入・予約.*|X \(formerly Twitter\)|Bluesky)$/i, '').trim();
    /* チケットサイト見出し先頭の日付「2026/12/29(火) 」「12/29(火) 」のみ除去 */
    t = t.replace(/^(?:20\d{2}[年\/.-])?\d{1,2}[月\/.-]\d{1,2}日?\s*[（(［\[][月火水木金土日祝A-Za-z.]+[）)］\]]\s*/, '').trim();
    return t;
  }
  function keParseDateVal(v) {
    var s = String(v || '').normalize('NFKC');
    var range = s.split(/\s*(?:[〜～~]| - | から |–|—)\s*/);
    function one(x, baseYear, baseMonth) {
      var m = x.match(/(20\d{2})\s*[年\/.-]\s*(\d{1,2})\s*[月\/.-]\s*(\d{1,2})\s*日?/);
      if (m) return { str: m[1] + '-' + ('0' + (+m[2])).slice(-2) + '-' + ('0' + (+m[3])).slice(-2), y: +m[1], mo: +m[2] };
      var m2 = x.match(/(?:^|[^\d])(\d{1,2})\s*(?:月|\/|\.)\s*(\d{1,2})\s*日?(?=\s*[（(\[［月火水木金土日祝]|$|\s)/);
      if (!m2) m2 = x.match(/(\d{1,2})月(\d{1,2})日/);
      if (m2 && +m2[1] >= 1 && +m2[1] <= 12 && +m2[2] >= 1 && +m2[2] <= 31) {
        var now = new Date();
        var y = baseYear || now.getFullYear();
        if (!baseYear) {
          var cand = new Date(y, (+m2[1]) - 1, +m2[2]);
          if (cand.getTime() < now.getTime() - 45 * 86400000) y++;
        }
        return { str: y + '-' + ('0' + (+m2[1])).slice(-2) + '-' + ('0' + (+m2[2])).slice(-2), y: y, mo: +m2[1] };
      }
      if (baseYear && baseMonth) {
        var md = x.match(/^\s*(\d{1,2})\s*日?(?:\s*[（(][月火水木金土日祝]+[）)])?\s*$/);
        if (md && +md[1] >= 1 && +md[1] <= 31) {
          return { str: baseYear + '-' + ('0' + baseMonth).slice(-2) + '-' + ('0' + (+md[1])).slice(-2), y: baseYear, mo: baseMonth };
        }
      }
      return { str: '', y: 0, mo: 0 };
    }
    var d1 = one(range[0] || '', 0, 0);
    var d2 = range.length > 1 ? one(range[1] || '', d1.y, d1.mo) : { str: '' };
    return { date: d1.str, dateEnd: (d2.str && d2.str !== d1.str) ? d2.str : '' };
  }
  function keExtractTimeVal(v) {
    var s = String(v || '').normalize('NFKC');
    function pad(x) { var p = x.split(':'); return ('0' + (+p[0])).slice(-2) + ':' + ('0' + (+p[1])).slice(-2); }
    var o = s.match(/(?:開場|OPEN)\s*[:：]?\s*(\d{1,2}:\d{2})/i) || s.match(/(\d{1,2}:\d{2})\s*(?:開場|OPEN)/i);
    var st = s.match(/(?:開演|START)\s*[:：]?\s*(\d{1,2}:\d{2})/i) || s.match(/(\d{1,2}:\d{2})\s*(?:開演|START)/i);
    var en = s.match(/(?:終演|CLOSE|END)\s*[:：]?\s*(\d{1,2}:\d{2})/i) || s.match(/(\d{1,2}:\d{2})\s*(?:終演|CLOSE|END)/i);
    var parts = [];
    if (o) parts.push('開場 ' + pad(o[1]));
    if (st) parts.push('開演 ' + pad(st[1]));
    if (en) parts.push('終演 ' + pad(en[1]));
    var label = parts.length ? parts.join(' / ') : v.trim();
    return { label: label, start: st ? pad(st[1]) : (o ? pad(o[1]) : ''), end: en ? pad(en[1]) : '' };
  }
  function parseImportText(text) {
    var raw = String(text || '').replace(/\r\n?/g, '\n');
    var cands = [];
    var labeled = {};
    var consumed = {};
    var rawLines = raw.split('\n');
    for (var li = 0; li < rawLines.length; li++) {
      var t = rawLines[li].trim(); if (!t) continue;
      var matchedLabel = false;
      for (var k = 0; k < IMPORT_LABELS.length; k++) {
        var m = t.match(IMPORT_LABELS[k][1]);
        if (m) { if (labeled[IMPORT_LABELS[k][0]] == null) labeled[IMPORT_LABELS[k][0]] = m[2].trim(); consumed[t] = 1; matchedLabel = true; break; }
      }
      if (matchedLabel) continue;
      /* 【出演】や ACT: など見出し単独行→後続の箇条書き出演者ブロックを取得 */
      if (!labeled.performers && /^(?:[【\[［]\s*(?:出演者?|ACT|CAST|LINE\s*UP|PERFORMERS?)\s*[】\]］]|(?:出演者?|ACT|CAST|LINE\s*UP)\s*[:：]?)$/i.test(t)) {
        var pAcc = [];
        for (var pj = li + 1; pj < rawLines.length && pAcc.length < 40; pj++) {
          var pln = rawLines[pj].trim();
          if (!pln) { if (pAcc.length) break; else continue; }
          if (/^(?:[【\[［■◆▼🎫📍🗓⏰]|(?:日付|開催日|日時|時間|時刻|開場|開演|OPEN|START|会場|場所|VENUE|料金|価格|TICKET|チケット|主催|備考|注意事項)\s*[:：\s])/i.test(pln)) break;
          if (/^https?:\/\//i.test(pln) || /^\d{1,2}:\d{2}\s/.test(pln)) break;
          pAcc.push(pln.replace(/^[・･•\-*▶▷▸]\s*/, ''));
          consumed[pln] = 1;
        }
        if (pAcc.length) { labeled.performers = pAcc.join('、'); consumed[t] = 1; }
      }
    }
    if (labeled.title) cands.push(mkCand('title', 'タイトル', keCleanImportedTitle(labeled.title), {}, 'ke-title'));
    var dateSrc = labeled.date
      || (raw.match(/(20\d{2})\s*[年\/.-]\s*\d{1,2}\s*[月\/.-]\s*\d{1,2}\s*日?(?:\s*[（(][月火水木金土日祝A-Za-z.]+[）)])?(?:\s*[〜～~\-]\s*(?:20\d{2}[年\/.-])?(?:\d{1,2}[月\/.-])?\d{1,2}日?)?/) || [])[0]
      || (raw.match(/\d{1,2}\s*[月\/]\s*\d{1,2}\s*日?\s*[（(][月火水木金土日祝A-Za-z.]+[）)]/) || [])[0]
      || '';
    if (dateSrc) { var pd = keParseDateVal(dateSrc); if (pd.date) cands.push(mkCand('date', '日付', pd.date + (pd.dateEnd ? ' 〜 ' + pd.dateEnd : ''), pd, 'ke-date')); }
    var timeSrc = labeled.time || '';
    if (!timeSrc) {
      var tlHit = rawLines.filter(function (x) { return /(?:開場|開演|終演|OPEN|START)/i.test(x) && /\d{1,2}[:：]\d{2}/.test(x); })[0] || '';
      if (tlHit) timeSrc = tlHit;
    }
    if (timeSrc) { var pt = keExtractTimeVal(timeSrc); if (pt.start || pt.label) cands.push(mkCand('time', '時間', pt.label, pt, 'ke-time')); }
    var venueSrc = labeled.venue || '';
    if (!venueSrc) {
      var atV = raw.match(/(?:📍|会場\s*[:：]|VENUE\s*[:：]|(?:^|\s)[@＠])\s*([^\n｜|]{3,40})/im);
      if (atV && !/^https?:/i.test(atV[1]) && !/^[A-Za-z0-9_]{3,20}$/.test(atV[1].trim())) {
        var rvk = (typeof resolveVenueKey === 'function') ? resolveVenueKey(atV[1].trim()) : '';
        if (rvk) venueSrc = rvk;
      }
    }
    if (!venueSrc && venueKeys.length) {
      var best = '';
      venueKeys.forEach(function (k) {
        var shortK = k.replace(/（[^）]*）$/, '');
        if (raw.indexOf(k) >= 0 && k.length > best.length) best = k;
        else if (shortK.length >= 4 && raw.indexOf(shortK) >= 0 && k.length > best.length) best = k;
      });
      venueSrc = best;
    }
    if (venueSrc) {
      var resolvedV = (typeof resolveVenueKey === 'function' && resolveVenueKey(venueSrc)) || venueSrc;
      cands.push(mkCand('venue', '会場', resolvedV, {}, 'ke-venue'));
    }
    if (labeled.price) cands.push(mkCand('price', '料金', labeled.price, {}, 'ke-price'));
    else {
      var priceLines = rawLines.map(function (x) { return x.trim(); }).filter(function (x) {
        return x && !/^https?:\/\//.test(x) && (/(?:前売|当日|優先|一般|ADV|DOOR|S席|A席|自由席|観覧無料|入場無料)/i.test(x) || /(?:[¥￥]\s*\d|\d[\d,]*\s*円)/.test(x));
      });
      if (priceLines.length) cands.push(mkCand('price', '料金', priceLines.slice(0, 2).join(' / '), {}, 'ke-price'));
    }
    if (labeled.performers) cands.push(mkCand('performers', '出演者', labeled.performers, {}, 'ke-performers'));
    var urls = (raw.match(/https?:\/\/[^\s　"'<>）)】\]］]+/g) || []).map(function (u) { return u.replace(/[.,、。!！?？]+$/, ''); });
    var ticketUrls = [], webSet = false, evPageSet = false;
    urls.forEach(function (u) {
      if (keIsTicketUrl(u)) {
        var fmtT = keFormatTicketEntry(u);
        if (ticketUrls.indexOf(fmtT) < 0) ticketUrls.push(fmtT);
      } else if (/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/([A-Za-z0-9_]{1,20})(?:\/|$)/i.test(u)) {
        var xm = u.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/([A-Za-z0-9_]{1,20})/i);
        if (xm && xm[1].toLowerCase() !== 'i' && xm[1].toLowerCase() !== 'intent' && !labeled.linkX) {
          labeled.linkX = 'https://x.com/' + xm[1];
        }
      } else if (/instagram\.com\/([A-Za-z0-9_.]+)/i.test(u)) {
        if (!labeled.linkInstagram) cands.push(mkCand('linkInstagram', 'Instagram', u, {}, 'ke-linkig'));
      } else if (!/^https?:\/\/t\.co\//i.test(u)) {
        try {
          var uo = new URL(u);
          if (uo.pathname && uo.pathname !== '/' && /\/(?:events?|schedule|live|news|posts?|articles?|stage|detail|shows?|concerts?)\b/i.test(uo.pathname)) {
            if (!evPageSet) { evPageSet = true; cands.push(mkCand('linkEventPage', '個別イベントページ', u, {}, 'ke-linkeventpage')); }
          } else if (!webSet && !labeled.linkWeb) {
            webSet = true; cands.push(mkCand('linkWeb', '公式サイト', u, {}, 'ke-linkweb'));
          }
        } catch (_ue) {}
      }
    });
    if (labeled.linkTicket) {
      var lft = keFormatTicketEntry(labeled.linkTicket);
      if (ticketUrls.indexOf(lft) < 0) ticketUrls.unshift(lft);
    }
    if (ticketUrls.length) {
      var firstRawUrl = parseTicketEntry(ticketUrls[0]).url || ticketUrls[0];
      cands.push(mkCand('linkTicket', 'チケットURL', firstRawUrl, {}, 'ke-ticket'));
      if (ticketUrls.length > 1) cands.push({ key: 'extraTickets', label: 'チケット販売ページ（追加分 ' + (ticketUrls.length - 1) + '件）', value: ticketUrls.slice(1).join('\n'), extra: { urls: ticketUrls.slice(1) }, current: '' });
    }
    if (labeled.linkWeb) cands.push(mkCand('linkWeb', '公式サイト', labeled.linkWeb, {}, 'ke-linkweb'));
    if (labeled.linkX) { var xv = labeled.linkX; if (xv.charAt(0) === '@') xv = 'https://x.com/' + xv.slice(1); cands.push(mkCand('linkX', 'X', xv, {}, 'ke-linkx')); }
    if (labeled.linkInstagram) { var iv = labeled.linkInstagram; if (iv.charAt(0) === '@') iv = 'https://www.instagram.com/' + iv.slice(1) + '/'; cands.push(mkCand('linkInstagram', 'Instagram', iv, {}, 'ke-linkig')); }
    if (labeled.organizerName) cands.push(mkCand('organizerName', '主催者名', labeled.organizerName, {}, 'ke-organizer'));
    if (labeled.categories) {
      var cats = labeled.categories.split(/[、,・\/／]/).map(function (x) { return x.trim(); }).filter(function (x) { return CATS28.indexOf(x) >= 0; });
      if (cats.length) cands.push({ key: 'categories', label: 'カテゴリ', value: cats.join('、'), extra: { cats: cats }, current: currentOf('ke-category') });
    }
    if (labeled.photoNote) cands.push(mkCand('photoNote', '撮影について', labeled.photoNote, {}, 'ke-photonote'));
    if (labeled.notes) cands.push(mkCand('notes', '備考', labeled.notes, {}, 'ke-notes'));
    /* タイムテーブル行（時刻＋出演者/枠が2行以上）があればJSON-rows候補として提案 */
    if (typeof ttParsePasteText === 'function') {
      var ttCandidateLines = rawLines.filter(function (ln) {
        return /^\s*\d{1,2}[:：]\d{2}\s*(?:[〜～~\-－ー]\s*\d{1,2}[:：]\d{2})?\s+\S+/.test(ln)
          || /^\s*(?:[【\[■#]\s*.+(?:ステージ|STAGE|部|物販|特典会).*)$/i.test(ln);
      });
      if (ttCandidateLines.length >= 2) {
        var ttParsed = ttParsePasteText(ttCandidateLines.join('\n'), '');
        var ttTotal = (ttParsed && ttParsed.stages) ? ttParsed.stages.reduce(function (n, s) { return n + (s.rows ? s.rows.length : 0); }, 0) : 0;
        if (ttTotal >= 2) {
          var ttPreviewStr = ttParsed.stages.map(function (s) {
            return (s.name ? '[' + s.name + '] ' : '') + s.rows.slice(0, 4).map(function (r) { return (r.time || '') + ' ' + r.act; }).join(' ／ ') + (s.rows.length > 4 ? ' …計' + s.rows.length + '枠' : '');
          }).join(' ｜ ');
          cands.push({ key: 'ttStages', label: 'タイムテーブル枠（' + ttTotal + '枠）', value: ttPreviewStr, extra: { stages: ttParsed.stages }, current: '' });
        }
      }
    }
    var left = rawLines.map(function (x) { return x.trim(); }).filter(function (x) { return x && !consumed[x] && !/^https?:\/\/\S+$/.test(x); }).join('\n');
    if (left && left !== (labeled.title || '')) cands.push(mkCand('desc', '説明文（本文メモ）', left.slice(0, 3000), {}, 'ke-desc'));
    return cands;
  }
  function applyImportValue(c) {
    var v = c.value;
    switch (c.key) {
      case 'title': $('ke-title').value = v; break;
      case 'date': $('ke-date').value = c.extra.date || ''; $('ke-dateend').value = c.extra.dateEnd || ''; keDateCheck(); break;
      case 'time': $('ke-time').value = normalizeTimeLabel(v); if (c.extra.start) $('ke-start').value = c.extra.start; if (c.extra.end) $('ke-end').value = c.extra.end; break;
      case 'venue': $('ke-venue').value = v; brushVenueInput(); break;
      case 'price': $('ke-price').value = normalizePriceText(v); updatePcAuto(); break;
      case 'performers': setLines('ke-performers', splitPerformers(v)); perfPreview(); break;
      case 'linkTicket': $('ke-ticket').value = v; break;
      case 'extraTickets':
        var curTk = lines('ke-tickets');
        (c.extra.urls || []).forEach(function (tu) { if (curTk.indexOf(tu) < 0) curTk.push(tu); });
        setLines('ke-tickets', curTk); buildTicketRows();
        break;
      case 'linkWeb': $('ke-linkweb').value = v; break;
      case 'linkEventPage': if ($('ke-linkeventpage')) $('ke-linkeventpage').value = v; break;
      case 'linkX': $('ke-linkx').value = v; break;
      case 'linkInstagram': $('ke-linkig').value = v; break;
      case 'organizerName': $('ke-organizer').value = v; break;
      case 'categories': selCats = keSeparateIdolCats(c.extra.cats.slice()); syncCatFieldsFromSel(); renderCatChips(); renderSubChips(); break;
      case 'photoNote': $('ke-photonote').value = v; break;
      case 'notes': $('ke-notes').value = v; break;
      case 'desc': $('ke-desc').value = v; noteTouched = true; keCatSyncFromDesc(); break;
      case 'ttStages':
        if (c.extra && Array.isArray(c.extra.stages) && typeof ttWriteStages === 'function') {
          ttWriteStages(ttAddOpenStartRows ? ttAddOpenStartRows(c.extra.stages) : c.extra.stages);
          if (typeof refreshTtStageSelects === 'function') refreshTtStageSelects();
          ttTouched = true;
        }
        break;
      case 'images':
        var curImgsM = lines('ke-images');
        (c.extra.urls || []).forEach(function (iu) {
          if (keIsUsableImportImage(iu) && curImgsM.indexOf(iu) < 0 && curImgsM.length < 30) curImgsM.push(iu);
        });
        setLines('ke-images', curImgsM); imagesTouched = true; imgPreview();
        break;
      case 'image':
        if (keIsUsableImportImage(v)) {
          var curI = lines('ke-images');
          if (curI.indexOf(v) < 0) {
            if (curI.length >= 30) { status('画像は30枚までです。取り込んだ画像は追加されませんでした。'); }
            else { curI.unshift(v); setLines('ke-images', curI); imagesTouched = true; imgPreview(); }
          }
        }
        break;
    }
  }
  var pendingCands = [];
  function showCandidates(cands, note) {
    var box = $('ke-cands'); if (!box) return;
    pendingCands = cands || [];
    box.style.display = '';
    if (!pendingCands.length) {
      box.innerHTML = '<p class="mini" style="margin-top:8px">取り込める項目が見つかりませんでした。ラベル付きの形式（タイトル：〜、日付：〜 など）で貼ってください。</p>';
      return;
    }
    box.innerHTML = '<p style="font-weight:700;margin:10px 0 4px">取り込み候補' + (note ? '（' + escT(note) + '）' : '') + '</p>' + pendingCands.map(function (c, i) {
      var cur = c.current ? '<br><span class="mini">現在の値: ' + escT(c.current.length > 60 ? c.current.slice(0, 60) + '…' : c.current) + '</span>' : '';
      var defaultOn = (c.key !== 'desc' || !c.current);
      var tagChip = c.tag ? '<span class="ke-cand-tag">' + escT(c.tag) + '</span>' : '';
      return '<label class="chk" style="align-items:flex-start"><input type="checkbox" class="ke-cand-chk" data-ci="' + i + '"' + (defaultOn ? ' checked' : '') + '><span>' + tagChip + '<b>' + escT(c.label) + '</b>: ' + escT(String(c.value).length > 160 ? String(c.value).slice(0, 160) + '…' : c.value) + cur + '</span></label>';
    }).join('') + '<p><button id="ke-cands-apply" type="button">選んだ項目を反映する</button></p>';
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('ke-cands-apply').addEventListener('click', function () {
      var n = 0;
      box.querySelectorAll('.ke-cand-chk').forEach(function (chk) {
        if (chk.checked) { var c = pendingCands[parseInt(chk.getAttribute('data-ci'), 10)]; if (c) { applyImportValue(c); n++; } }
      });
      box.style.display = 'none'; box.innerHTML = '';
      jumpProgress(); scheduleDraftSave();
      status(n + ' 項目を反映しました。各欄を確認してから保存してください。');
    });
  }
  /* ---------- URL取り込み（FxEmbed / Bluesky / YouTube / JSON-LD / pagefetch 統合・v1286） ---------- */
  function keDomToStructuredPage(doc, url) {
    function og(name) {
      var el = doc.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]');
      return el ? (el.getAttribute('content') || '').trim() : '';
    }
    var images = [];
    function pushImg(u) {
      if (!u) return;
      try { u = new URL(u, url).href; } catch (_) {}
      if (keIsUsableImportImage(u) && images.indexOf(u) < 0) images.push(u);
    }
    pushImg(og('og:image'));
    pushImg(og('twitter:image'));
    var st = {};
    /* JSON-LD (Event / MusicEvent / TheaterEvent / ComedyEvent / Festival / @graph) */
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(function (sc) {
      try {
        var raw = JSON.parse(sc.textContent || 'null');
        var queue = Array.isArray(raw) ? raw.slice() : (raw ? [raw] : []);
        while (queue.length) {
          var item = queue.shift();
          if (!item || typeof item !== 'object') continue;
          if (Array.isArray(item['@graph'])) queue = queue.concat(item['@graph']);
          var tp = String(item['@type'] || '');
          if (/Event|Festival/i.test(tp)) {
            if (!st.title && item.name) st.title = keCleanImportedTitle(item.name);
            if (!st.date && item.startDate) {
              var d1 = String(item.startDate).slice(0, 10);
              if (/^20\d{2}-\d{2}-\d{2}$/.test(d1)) st.date = d1;
              var tm = String(item.startDate).match(/T(\d{2}:\d{2})/);
              if (tm && tm[1] !== '00:00' && !st.start) { st.start = tm[1]; st.timeLabel = '開演 ' + tm[1]; }
            }
            if (!st.dateEnd && item.endDate) {
              var d2 = String(item.endDate).slice(0, 10);
              if (/^20\d{2}-\d{2}-\d{2}$/.test(d2) && d2 !== st.date) st.dateEnd = d2;
            }
            if (!st.venue && item.location) {
              var loc = Array.isArray(item.location) ? item.location[0] : item.location;
              if (typeof loc === 'string') st.venue = loc;
              else if (loc && loc.name) st.venue = loc.name;
            }
            if (!st.price && item.offers) {
              var ofs = Array.isArray(item.offers) ? item.offers : [item.offers];
              var pParts = [];
              ofs.forEach(function (o) {
                if (!o) return;
                var pv = o.price != null ? o.price : (o.lowPrice != null ? o.lowPrice : '');
                if (pv !== '') pParts.push((o.name ? o.name + ' ' : '') + (pv == 0 ? '無料' : '¥' + Number(pv).toLocaleString()));
              });
              if (pParts.length) st.price = pParts.slice(0, 4).join(' / ');
            }
            if (!st.performers && item.performer) {
              var pfs = Array.isArray(item.performer) ? item.performer : [item.performer];
              var pNames = pfs.map(function (p) { return typeof p === 'string' ? p : (p && p.name ? p.name : ''); }).filter(Boolean);
              if (pNames.length) st.performers = pNames.join('、');
            }
            if (!st.organizer && item.organizer) {
              var ogz = Array.isArray(item.organizer) ? item.organizer[0] : item.organizer;
              st.organizer = typeof ogz === 'string' ? ogz : (ogz && ogz.name ? ogz.name : '');
            }
            var ldImgs = Array.isArray(item.image) ? item.image : (item.image ? [item.image] : []);
            ldImgs.forEach(function (im) { pushImg(typeof im === 'string' ? im : (im && im.url ? im.url : '')); });
          }
        }
      } catch (_lde) {}
    });
    /* 本文内のイベントフライヤー画像（article/main内）も補助収集 */
    doc.querySelectorAll('main img[src], article img[src], .event-detail img[src], .main_image img[src]').forEach(function (im) {
      var src = im.getAttribute('src') || '';
      if (src && !/data:/i.test(src)) pushImg(src);
    });
    /* 改行を保持したテキスト抽出（旧実装の .replace(/\s+/g,' ') による行構造消失を解消） */
    var clone = doc.body ? doc.body.cloneNode(true) : null;
    var bodyText = '';
    if (clone) {
      clone.querySelectorAll('script, style, noscript, svg, nav, footer').forEach(function (el) { el.remove(); });
      clone.querySelectorAll('br').forEach(function (el) { el.replaceWith('\n'); });
      clone.querySelectorAll('p, div, li, tr, dt, dd, h1, h2, h3, h4, h5, h6, section, article').forEach(function (el) {
        el.appendChild(doc.createTextNode('\n'));
      });
      bodyText = (clone.textContent || '').replace(/[ \t\f\v]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 16000);
    }
    return {
      title: keCleanImportedTitle(st.title || og('og:title') || doc.title || ''),
      image: images[0] || '',
      images: images.slice(0, 12),
      description: og('og:description') || og('description'),
      text: bodyText,
      structured: st,
      url: url
    };
  }
  /* FxEmbed / Bluesky / YouTube / Mastodon 等の公開CORS APIによるSNS高速直接取得 */
  async function keFetchSocialDirect(url) {
    var u = String(url || '').trim();
    /* 1. X / Twitter (FxEmbed: api.fxtwitter.com -> api.vxtwitter.com 予備) */
    var xm = u.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/(?:([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d+)|i\/(?:web\/)?status\/(\d+))/i);
    if (xm) {
      var xUser = xm[1] || 'i';
      var xId = xm[2] || xm[3];
      try {
        var fxR = await fetch('https://api.fxtwitter.com/' + encodeURIComponent(xUser) + '/status/' + xId);
        if (fxR.ok) {
          var fxJ = await fxR.json();
          var tw = fxJ && fxJ.tweet;
          if (tw) {
            var fullText = (tw.raw_text && tw.raw_text.text) ? String(tw.raw_text.text) : String(tw.text || '');
            var linkedUrls = [];
            /* raw_text.facets で t.co 短縮URLを実URLへ展開 */
            if (tw.raw_text && Array.isArray(tw.raw_text.facets)) {
              var urlFacets = tw.raw_text.facets.filter(function (f) { return f && f.replacement && /^https?:\/\//i.test(f.replacement); });
              urlFacets.slice().sort(function (a, b) { return ((b.indices && b.indices[0]) || 0) - ((a.indices && a.indices[0]) || 0); }).forEach(function (f) {
                linkedUrls.unshift(f.replacement);
                if (Array.isArray(f.indices) && f.indices.length === 2) {
                  fullText = fullText.slice(0, f.indices[0]) + f.replacement + fullText.slice(f.indices[1]);
                }
              });
            }
            var imgs = [];
            if (tw.media && Array.isArray(tw.media.photos)) tw.media.photos.forEach(function (p) { if (p && p.url && imgs.indexOf(p.url) < 0) imgs.push(p.url); });
            if (tw.media && Array.isArray(tw.media.all)) tw.media.all.forEach(function (m) { if (m && m.type === 'photo' && m.url && imgs.indexOf(m.url) < 0) imgs.push(m.url); });
            if (tw.quote) {
              var qtText = (tw.quote.raw_text && tw.quote.raw_text.text) || tw.quote.text || '';
              if (qtText) fullText += '\n\n' + qtText;
              if (tw.quote.media && Array.isArray(tw.quote.media.photos)) {
                tw.quote.media.photos.forEach(function (p) { if (p && p.url && imgs.indexOf(p.url) < 0) imgs.push(p.url); });
              }
            }
            var screenName = (tw.author && tw.author.screen_name) || (xUser !== 'i' ? xUser : '');
            var authorName = (tw.author && tw.author.name) || '';
            var firstLine = fullText.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && !/^https?:\/\//.test(l); })[0] || '';
            return {
              ok: true,
              sourceKind: 'x',
              title: '',
              titleHint: firstLine.slice(0, 80),
              authorName: authorName,
              linkX: screenName ? ('https://x.com/' + screenName) : '',
              linkEventPage: screenName ? ('https://x.com/' + screenName + '/status/' + xId) : u,
              image: imgs[0] || '',
              images: imgs,
              text: fullText,
              linkedUrls: linkedUrls,
              url: u
            };
          }
        }
      } catch (_fxe) {}
      try {
        var vxR = await fetch('https://api.vxtwitter.com/' + encodeURIComponent(xUser) + '/status/' + xId);
        if (vxR.ok) {
          var vxJ = await vxR.json();
          if (vxJ && vxJ.text != null) {
            var vImgs = Array.isArray(vxJ.mediaURLs) ? vxJ.mediaURLs.filter(function (m) { return /\.(?:jpe?g|png|webp)(?:[?#]|$)/i.test(m) || /pbs\.twimg\.com\/media/i.test(m); }) : [];
            var vScreen = vxJ.user_screen_name || (xUser !== 'i' ? xUser : '');
            return {
              ok: true,
              sourceKind: 'x',
              title: '',
              authorName: vxJ.user_name || '',
              linkX: vScreen ? ('https://x.com/' + vScreen) : '',
              linkEventPage: vScreen ? ('https://x.com/' + vScreen + '/status/' + xId) : u,
              image: vImgs[0] || '',
              images: vImgs,
              text: String(vxJ.text || ''),
              linkedUrls: [],
              url: u
            };
          }
        }
      } catch (_vxe) {}
    }
    /* 2. Bluesky (public.api.bsky.app XRPC) */
    var bm = u.match(/^https?:\/\/bsky\.app\/profile\/([^\/?#]+)\/post\/([A-Za-z0-9]+)/i);
    if (bm) {
      try {
        var actor = decodeURIComponent(bm[1]);
        var rkey = bm[2];
        var did = actor;
        if (actor.indexOf('did:') !== 0) {
          var rh = await fetch('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(actor));
          if (rh.ok) { var rhJ = await rh.json(); if (rhJ && rhJ.did) did = rhJ.did; }
        }
        var bt = await fetch('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=' + encodeURIComponent('at://' + did + '/app.bsky.feed.post/' + rkey) + '&depth=0');
        if (bt.ok) {
          var btJ = await bt.json();
          var post = btJ && btJ.thread && btJ.thread.post;
          if (post && post.record) {
            var bImgs = [];
            var emb = post.embed || {};
            var embImgs = emb.images || (emb.media && emb.media.images) || [];
            embImgs.forEach(function (im) { if (im && im.fullsize && bImgs.indexOf(im.fullsize) < 0) bImgs.push(im.fullsize); });
            var bLinks = [];
            if (Array.isArray(post.record.facets)) {
              post.record.facets.forEach(function (fc) {
                (fc.features || []).forEach(function (ft) { if (ft && ft.uri && bLinks.indexOf(ft.uri) < 0) bLinks.push(ft.uri); });
              });
            }
            var bText = String(post.record.text || '') + (bLinks.length ? '\n' + bLinks.join('\n') : '');
            return {
              ok: true,
              sourceKind: 'bluesky',
              title: '',
              authorName: (post.author && post.author.displayName) || '',
              linkEventPage: u,
              image: bImgs[0] || '',
              images: bImgs,
              text: bText,
              linkedUrls: bLinks,
              url: u
            };
          }
        }
      } catch (_bse) {}
    }
    /* 3. YouTube oEmbed */
    if (/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|live\/|shorts\/)|youtu\.be\/)/i.test(u)) {
      try {
        var ytR = await fetch('https://www.youtube.com/oembed?url=' + encodeURIComponent(u) + '&format=json');
        if (ytR.ok) {
          var ytJ = await ytR.json();
          if (ytJ && ytJ.title) {
            return {
              ok: true,
              sourceKind: 'youtube',
              title: keCleanImportedTitle(ytJ.title),
              authorName: ytJ.author_name || '',
              image: ytJ.thumbnail_url || '',
              images: ytJ.thumbnail_url ? [ytJ.thumbnail_url] : [],
              text: ytJ.title + (ytJ.author_name ? '\n主催：' + ytJ.author_name : ''),
              linkedUrls: [],
              url: u
            };
          }
        }
      } catch (_yte) {}
    }
    /* 4. Mastodon 公開API (/@user/123456) */
    var mm = u.match(/^(https?:\/\/[^\/]+)\/@[^\/]+\/(\d{5,})(?:[\/?#]|$)/i);
    if (mm) {
      try {
        var msR = await fetch(mm[1] + '/api/v1/statuses/' + mm[2]);
        if (msR.ok) {
          var msJ = await msR.json();
          if (msJ && msJ.content != null) {
            var mDoc = new DOMParser().parseFromString(String(msJ.content), 'text/html');
            mDoc.querySelectorAll('br').forEach(function (el) { el.replaceWith('\n'); });
            mDoc.querySelectorAll('p').forEach(function (el) { el.appendChild(mDoc.createTextNode('\n')); });
            var mImgs = (msJ.media_attachments || []).map(function (a) { return a && a.url; }).filter(keIsUsableImportImage);
            return {
              ok: true,
              sourceKind: 'mastodon',
              title: '',
              authorName: (msJ.account && msJ.account.display_name) || '',
              linkEventPage: u,
              image: mImgs[0] || '',
              images: mImgs,
              text: (mDoc.body ? mDoc.body.textContent : '').trim(),
              linkedUrls: [],
              url: u
            };
          }
        }
      } catch (_mse) {}
    }
    return null;
  }
  async function fetchPageForImport(url) {
    /* SNS等の公開APIで直接取れるURLは最優先で構造化取得する */
    var social = await keFetchSocialDirect(url);
    if (social && social.ok) return social;
    /* GAS pagefetch を最優先（v889）。旧 kind:fetchPage は現行GASに無く、
       uploadEndpoint 設定時にそこで失敗して使えなかった。失敗しても次へ落ちる */
    /* GAS 20h: pagefetch は管理者認証必須。管理者端末だけIDトークンを付け
       （旧GASでは無視される）、非管理者は従来どおり直接取得へ落ちる */
    var pfTok = '';
    try {
      if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1') && typeof window.kgCurrentIdToken === 'function') pfTok = (await window.kgCurrentIdToken()) || '';
    } catch (eTok) {}
    var pfBody = { op: 'pagefetch', url: url }; if (pfTok) pfBody.idToken = pfTok;
    if (window.kgAcctCall) {
      try {
        var j0 = await window.kgAcctCall(pfBody);
        if (j0 && j0.ok) return j0;
      } catch (e0) {}
    }
    if (cfg.uploadEndpoint) {
      try {
        var r = await fetch(cfg.uploadEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(pfBody) });
        var j = await r.json();
        if (j && j.ok) return j;
      } catch (e1) {}
    }
    /* GAS 経由でサーバー側から読む（v772）。ブラウザ直接取得は CORS で
       大半のサイトが読めず、スペース版と差が出ていた。GAS 未更新の間は
       失敗して下の直接取得に落ちる */
    var r2 = await fetch(url);
    if (!r2.ok) throw new Error('http');
    var html = await r2.text();
    var doc = new DOMParser().parseFromString(html, 'text/html');
    return keDomToStructuredPage(doc, url);
  }
  function keCollectCandidatesFromPage(page, url) {
    var cands = [];
    var have = {};
    function addCand(c) {
      if (!c || !c.value || have[c.key]) return;
      cands.push(c);
      have[c.key] = 1;
    }
    var st2 = page.structured || {};
    var cleanTitle = keCleanImportedTitle(st2.title || page.title || '');
    if (cleanTitle) addCand(mkCand('title', 'タイトル', cleanTitle, {}, 'ke-title', st2.title ? 'JSON-LD' : 'og:title'));
    var allImgs = [];
    if (Array.isArray(page.images)) page.images.forEach(function (im) { if (keIsUsableImportImage(im) && allImgs.indexOf(im) < 0) allImgs.push(im); });
    if (st2.image && keIsUsableImportImage(st2.image) && allImgs.indexOf(st2.image) < 0) allImgs.unshift(st2.image);
    if (page.image && keIsUsableImportImage(page.image) && allImgs.indexOf(page.image) < 0) allImgs.unshift(page.image);
    if (allImgs.length > 1) {
      addCand({ key: 'images', label: '画像（' + allImgs.length + '枚まとめて追加）', value: allImgs.join('\n'), extra: { urls: allImgs }, current: currentOf('ke-images') });
      have['image'] = 1;
    } else if (allImgs.length === 1) {
      addCand(mkCand('image', '画像', allImgs[0], {}, 'ke-images', 'og:image'));
    }
    if (st2.date) addCand(mkCand('date', '日付', st2.date + (st2.dateEnd ? ' 〜 ' + st2.dateEnd : ''), { date: st2.date, dateEnd: st2.dateEnd || '' }, 'ke-date', 'JSON-LD'));
    if (st2.timeLabel) addCand(mkCand('time', '時間', st2.timeLabel, { label: st2.timeLabel, start: st2.start || '', end: st2.end || '' }, 'ke-time', 'JSON-LD'));
    if (st2.venue) {
      var rv = (typeof resolveVenueKey === 'function' && resolveVenueKey(st2.venue)) || st2.venue;
      addCand(mkCand('venue', '会場', rv, {}, 'ke-venue', 'JSON-LD'));
    }
    if (st2.price) addCand(mkCand('price', '料金', st2.price, {}, 'ke-price', 'JSON-LD'));
    if (st2.performers) addCand(mkCand('performers', '出演者', st2.performers, {}, 'ke-performers', 'JSON-LD'));
    if (st2.organizer) addCand(mkCand('organizerName', '主催者名', st2.organizer, {}, 'ke-organizer', 'JSON-LD'));
    if (page.linkX) addCand(mkCand('linkX', 'X（公式アカウント）', page.linkX, {}, 'ke-linkx'));
    /* SNS投稿/アカウント（v1293 URL分析強化）: アカウント候補・投稿文・投稿日を候補化。投稿URLそのものは公式欄へ入れない */
    var sns = page.sns || null;
    var snsAcct = (typeof kgSnsOf === 'function') ? kgSnsOf(url) : null;
    if (snsAcct && snsAcct.account) {
      if (snsAcct.kind === 'x') addCand(mkCand('linkX', 'X（アカウント）', snsAcct.account, {}, 'ke-linkx', 'SNS'));
      else if (snsAcct.kind === 'ig') addCand(mkCand('linkInstagram', 'Instagram（アカウント）', snsAcct.account, {}, 'ke-linkig', 'SNS'));
      else if (snsAcct.kind === 'tiktok') addCand(mkCand('linkWeb', '公式サイト候補（TikTok）', snsAcct.account, {}, 'ke-linkweb', 'SNS'));
    }
    if (sns && sns.authorUrl) {
      if (/(x\.com|twitter\.com)/i.test(sns.authorUrl)) addCand(mkCand('linkX', 'X（投稿者アカウント）', sns.authorUrl, {}, 'ke-linkx', 'SNS投稿'));
      else if (/instagram\.com/i.test(sns.authorUrl)) addCand(mkCand('linkInstagram', 'Instagram（投稿者アカウント）', sns.authorUrl, {}, 'ke-linkig', 'SNS投稿'));
    }
    var snsBody = (sns && sns.text) ? String(sns.text).trim() : '';
    if (snsBody) addCand(mkCand('desc', '投稿文（SNS）', snsBody, {}, 'ke-desc', 'SNS投稿'));
    /* 本文は定型ノイズ行を落としてから解析（落ちすぎる場合は原文） */
    var rawText = String(page.text || '');
    var cleanText = (typeof kgTextNoise === 'function') ? kgTextNoise(rawText) : rawText;
    if (cleanText.length < 200 && rawText.length > cleanText.length) cleanText = rawText;
    parseImportText(cleanText).forEach(function (c) {
      if (c.key === 'extraTickets' && have['extraTickets']) return;
      if (!c.tag) tagCand(c, '本文');
      addCand(c);
    });
    /* リンク先URL（GAS抽出 href・本文中URL）からチケット/公式サイト候補 */
    var extraLinks = ((sns && sns.links) ? sns.links.slice() : []).concat(page.links || []).concat((rawText.match(/https?:\/\/[^\s\u3000\u3001\u3002\uff09\u3011)]+/g) || []));
    var ticketSeen = {}, webCand = '';
    extraLinks.forEach(function (u) {
      u = String(u || '').replace(/[、。,，.)）\]】〉>]+$/, '');
      if (/^https?:\/\//.test(u) && u !== url && !/^https?:\/\/(t\.co|x\.com|twitter\.com|instagram\.com|fb\.com|facebook\.com)\//i.test(u)) {
        if (((typeof kgIsTicketUrl === 'function' && kgIsTicketUrl(u)) || keIsTicketUrl(u)) && !keTicketLinkIssue(u)) {
          if (!have['linkTicket'] && !ticketSeen[u]) { ticketSeen[u] = 1; addCand(mkCand('linkTicket', 'チケットURL（リンク先）', u, {}, 'ke-ticket', 'リンク先')); }
        } else if (!webCand && !have['linkWeb']) webCand = u;
      }
    });
    if (webCand) addCand(mkCand('linkWeb', '公式サイト（リンク先）', webCand, {}, 'ke-linkweb', 'リンク先'));
    /* 投稿文の日付っぽい行も補完 */
    if (snsBody && !have['date']) {
      var d2 = snsBody.match(/(20\d{2})[年\/-](\d{1,2})[月\/-](\d{1,2})日?/) || snsBody.match(/(\d{1,2})月(\d{1,2})日/);
      if (d2) { var pd = parseImportText(snsBody).filter(function (c) { return c.key === 'date'; })[0]; if (pd) { tagCand(pd, 'SNS投稿'); addCand(pd); } }
    }
    /* SNS投稿に明示タイトルが無い場合のみ1行目ヒントを候補末尾に添える */
    if (!have['title'] && page.titleHint) addCand(mkCand('title', 'タイトル候補（投稿1行目）', keCleanImportedTitle(page.titleHint), {}, 'ke-title'));
    if (keIsTicketUrl(url)) {
      if (!have['linkTicket']) addCand(mkCand('linkTicket', 'チケットURL（' + (keTicketPlatformLabel(url) || '販売ページ') + '）', url, {}, 'ke-ticket'));
    } else if (/instagram\.com\/([A-Za-z0-9_.]+)/i.test(url)) {
      var igm = url.match(/instagram\.com\/([A-Za-z0-9_.]+)/i);
      if (igm && igm[1] !== 'p' && igm[1] !== 'reel' && !have['linkInstagram']) addCand(mkCand('linkInstagram', 'Instagram', 'https://www.instagram.com/' + igm[1] + '/', {}, 'ke-linkig'));
      if (!have['linkEventPage']) addCand(mkCand('linkEventPage', '個別イベントページ（告知URL）', url, {}, 'ke-linkeventpage'));
    } else if (page.linkEventPage && !have['linkEventPage']) {
      addCand(mkCand('linkEventPage', '個別イベントページ（告知URL）', page.linkEventPage, {}, 'ke-linkeventpage'));
    } else if (!have['linkEventPage'] && !have['linkWeb']) {
      try {
        var uObj = new URL(url);
        if (uObj.pathname && uObj.pathname !== '/') addCand(mkCand('linkEventPage', '個別イベントページ', url, {}, 'ke-linkeventpage'));
        else addCand(mkCand('linkWeb', '公式サイト', url, {}, 'ke-linkweb'));
      } catch (_u2) {}
    }
    if (page.description && !have['desc']) addCand(mkCand('desc', '説明文', page.description, {}, 'ke-desc', 'og:description'));
    return cands;
  }
  var findBtnsBox = $('ke-find-btns');
  if (findBtnsBox) findBtnsBox.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-ke-find]') : null;
    if (!b) return;
    var site = b.getAttribute('data-ke-find');
    var q = ($('ke-find-q') ? $('ke-find-q').value.trim() : '') || ($('ke-title') ? $('ke-title').value.trim() : '');
    var addKansai = $('ke-find-kansai') && $('ke-find-kansai').checked;
    var qKansai = q ? (addKansai && !/大阪|京都|兵庫|神戸|滋賀|奈良|和歌山|関西/.test(q) ? q + ' (大阪 OR 京都 OR 神戸 OR 関西)' : q) : (addKansai ? 'ライブ 大阪' : 'ライブ');
    var qSimple = q ? (addKansai && !/大阪|京都|兵庫|神戸|滋賀|奈良|和歌山|関西/.test(q) ? q + ' 大阪' : q) : '大阪';
    var targetUrl = '';
    if (site === 'x') targetUrl = 'https://x.com/search?q=' + encodeURIComponent(qKansai + ' (開場 OR 開演 OR チケット OR 出演)') + '&f=live';
    else if (site === 'livepocket') targetUrl = 'https://t.livepocket.jp/search?word=' + encodeURIComponent(qSimple);
    else if (site === 'tiget') targetUrl = 'https://tiget.net/events?q=' + encodeURIComponent(qSimple);
    else if (site === 'eplus') targetUrl = 'https://eplus.jp/sf/search?block=true&koen_kw=' + encodeURIComponent(qSimple);
    else if (site === 'pia') targetUrl = 'https://t.pia.jp/pia/search_all.do?kw=' + encodeURIComponent(qSimple);
    else if (site === 'ltike') targetUrl = 'https://l-tike.com/search/?keyword=' + encodeURIComponent(qSimple);
    else if (site === 'fany') targetUrl = 'https://ticket.fany.lol/search/event?keywords=' + encodeURIComponent(q || 'なんばグランド花月');
    else targetUrl = 'https://www.google.com/search?q=' + encodeURIComponent((q || '関西 イベント') + (addKansai ? ' 大阪 関西' : '') + ' (site:t.livepocket.jp OR site:tiget.net OR site:eplus.jp OR site:t.pia.jp OR site:x.com)');
    try { window.open(targetUrl, '_blank', 'noopener'); } catch (_e) { location.href = targetUrl; }
  });
  var clipBtn = $('ke-url-clip-btn');
  if (clipBtn) clipBtn.addEventListener('click', async function () {
    var st = $('ke-url-status');
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      if (st) st.textContent = 'このブラウザでは自動読み取りが許可されていません。上のURL欄へ手動で貼り付けてください。';
      if ($('ke-url-in')) $('ke-url-in').focus();
      return;
    }
    try {
      var txt = String(await navigator.clipboard.readText() || '').trim();
      if (!/https?:\/\//i.test(txt)) {
        if (st) st.textContent = 'クリップボードにURLが見つかりませんでした（コピーしてから押してください）。';
        return;
      }
      var curIn = $('ke-url-in').value.trim();
      $('ke-url-in').value = curIn ? (curIn + '\n' + txt) : txt;
      if (urlBtn) urlBtn.click();
    } catch (_err) {
      if (st) st.textContent = 'クリップボード読み取りが拒否されました。上のURL欄へ貼り付けて「URLを取り込む」を押してください。';
      if ($('ke-url-in')) $('ke-url-in').focus();
    }
  });
  var urlBtn = $('ke-url-btn');
  if (urlBtn) urlBtn.addEventListener('click', async function () {
    var rawInput = $('ke-url-in').value.trim();
    var st = $('ke-url-status');
    var inputUrls = [];
    (rawInput.match(/https?:\/\/[^\s　"'<>）)】\]］]+/g) || []).forEach(function (u) {
      var clean = u.replace(/[.,、。!！?？]+$/, '');
      if (inputUrls.indexOf(clean) < 0 && inputUrls.length < 6) inputUrls.push(clean);
    });
    if (!inputUrls.length) { if (st) st.textContent = 'https:// から始まるURLを入れてください（複数行でまとめて貼り付けもできます）。'; return; }
    if (!venueKeys.length && typeof loadVenues === 'function') { try { loadVenues(); } catch (_) {} }
    if (st) st.textContent = 'URLを解析しています（1/' + inputUrls.length + '）…';
    try {
      var mergedByKey = {}, mergedOrder = [], mergedImgs = [], mergedTickets = [], sourcesOk = 0, igNote = false;
      function mergePageCands(list) {
        list.forEach(function (c) {
          if (c.key === 'image') { if (mergedImgs.indexOf(c.value) < 0) mergedImgs.push(c.value); return; }
          if (c.key === 'images') { (c.extra.urls || []).forEach(function (iu) { if (mergedImgs.indexOf(iu) < 0) mergedImgs.push(iu); }); return; }
          if (c.key === 'linkTicket') {
            var fe = keFormatTicketEntry(c.value);
            if (mergedTickets.indexOf(fe) < 0) mergedTickets.push(fe);
            return;
          }
          if (c.key === 'extraTickets') {
            (c.extra.urls || []).forEach(function (tu) { var fe2 = keFormatTicketEntry(parseTicketEntry(tu).url || tu); if (mergedTickets.indexOf(fe2) < 0) mergedTickets.push(fe2); });
            return;
          }
          if (!mergedByKey[c.key]) { mergedByKey[c.key] = c; mergedOrder.push(c.key); }
        });
      }
      var chainedUrls = [];
      for (var ui = 0; ui < inputUrls.length; ui++) {
        var curU = inputUrls[ui];
        if (/instagram\.com/i.test(curU)) igNote = true;
        if (st) st.textContent = '読み取り中（' + (ui + 1) + '/' + inputUrls.length + '）…';
        try {
          var page = await fetchPageForImport(curU);
          if (page) {
            sourcesOk++;
            mergePageCands(keCollectCandidatesFromPage(page, curU));
            /* SNS投稿内にチケットURL・公式イベントURLが含まれていれば最大2件まで連鎖取得して補完 */
            var discovered = (page.linkedUrls || []).concat((page.text || '').match(/https?:\/\/[^\s　"'<>）)】\]］]+/g) || []);
            discovered.forEach(function (du) {
              var dc = String(du || '').replace(/[.,、。!！?？]+$/, '');
              if (inputUrls.indexOf(dc) >= 0 || chainedUrls.indexOf(dc) >= 0 || chainedUrls.length >= 2) return;
              if (keIsTicketUrl(dc) || (!/x\.com|twitter\.com|t\.co\/|bsky\.app|instagram\.com|youtube\.com|youtu\.be/i.test(dc) && /^https?:\/\//i.test(dc))) {
                chainedUrls.push(dc);
              }
            });
          }
        } catch (_uErr) {}
      }
      /* チケットサイト等の構造化項目（正確な公演タイトル・日時・料金）を優先するため先に評価して補完 */
      for (var ci = 0; ci < chainedUrls.length; ci++) {
        var chUrl = chainedUrls[ci];
        if (st) st.textContent = '投稿内のリンク先も自動補完しています（' + (ci + 1) + '/' + chainedUrls.length + '）…';
        try {
          var chPage = await fetchPageForImport(chUrl);
          if (chPage) {
            sourcesOk++;
            var chCands = keCollectCandidatesFromPage(chPage, chUrl);
            /* SNS側の仮タイトル（投稿1行目）よりチケットページの正式タイトルを優先 */
            chCands.forEach(function (cc) {
              if (cc.key === 'title' && mergedByKey['title'] && /投稿1行目/.test(mergedByKey['title'].label)) {
                mergedByKey['title'] = cc;
              }
            });
            mergePageCands(chCands);
          }
        } catch (_chErr) {
          /* 連鎖取得に失敗してもチケットURL自体は候補へ残す */
          if (keIsTicketUrl(chUrl)) {
            var feCh = keFormatTicketEntry(chUrl);
            if (mergedTickets.indexOf(feCh) < 0) mergedTickets.push(feCh);
          }
        }
      }
      if (!sourcesOk) throw new Error('all_failed');
      var finalCands = [];
      /* タイトル→日付→時間→会場→料金→出演者→タイムテーブル→チケット→各種リンク→画像→備考→説明文の順で整理 */
      if (mergedTickets.length) {
        var primaryTkUrl = parseTicketEntry(mergedTickets[0]).url || mergedTickets[0];
        mergedByKey['linkTicket'] = mkCand('linkTicket', 'チケットURL（' + (keTicketPlatformLabel(primaryTkUrl) || '販売ページ') + '）', primaryTkUrl, {}, 'ke-ticket');
        if (mergedOrder.indexOf('linkTicket') < 0) mergedOrder.push('linkTicket');
        if (mergedTickets.length > 1) {
          mergedByKey['extraTickets'] = { key: 'extraTickets', label: 'チケット販売ページ（追加分 ' + (mergedTickets.length - 1) + '件）', value: mergedTickets.slice(1).join('\n'), extra: { urls: mergedTickets.slice(1) }, current: '' };
          if (mergedOrder.indexOf('extraTickets') < 0) mergedOrder.push('extraTickets');
        }
      }
      if (mergedImgs.length > 1) {
        mergedByKey['images'] = { key: 'images', label: '画像（' + mergedImgs.length + '枚まとめて追加）', value: mergedImgs.join('\n'), extra: { urls: mergedImgs }, current: currentOf('ke-images') };
        if (mergedOrder.indexOf('images') < 0) mergedOrder.push('images');
      } else if (mergedImgs.length === 1) {
        mergedByKey['image'] = mkCand('image', '画像', mergedImgs[0], {}, 'ke-images');
        if (mergedOrder.indexOf('image') < 0) mergedOrder.push('image');
      }
      var prefOrder = ['title', 'date', 'time', 'venue', 'price', 'performers', 'ttStages', 'organizerName', 'categories', 'linkTicket', 'extraTickets', 'linkEventPage', 'linkWeb', 'linkX', 'linkInstagram', 'images', 'image', 'photoNote', 'notes', 'desc'];
      prefOrder.forEach(function (k) { if (mergedByKey[k]) { finalCands.push(mergedByKey[k]); delete mergedByKey[k]; } });
      mergedOrder.forEach(function (k) { if (mergedByKey[k]) finalCands.push(mergedByKey[k]); });
      if (st) st.textContent = '✓ ' + sourcesOk + '件のソースから ' + finalCands.length + ' 項目を抽出しました' + (chainedUrls.length ? '（投稿内リンク ' + chainedUrls.length + '件も連鎖解析）' : '') + (igNote ? ' ※Instagram画像は直リンク403防止のため除外しています（保存して画像添付をご利用ください）' : '');
      showCandidates(finalCands, sourcesOk + '件のURL解析');
      if (typeof renderImageFetchButton === 'function') renderImageFetchButton(mergedImgs.length ? mergedImgs[0] : '');
    } catch (e) {
      if (st) st.textContent = '読み取れませんでした。非公開ページまたはサーバー側の読み込み（pagefetch）未対応サイトの可能性があります。本文をコピーして「かんたん更新」へ貼り付けることもできます。';
    }
  });
  /* ---------- 取り込み済み画像の文字起こし（2026-12-27） ----------
     og:image が見つかったら「画像を文字起こし」を出す。GAS pagefetch v2 の
     imagefetch でサーバー側から画像をbase64でもらい、Tesseractへ渡す。
     GAS未更新の端末では直接取得を試み、駄目なら手順を案内する */
  function renderImageFetchButton(imgUrl) {
    var wrap = $('ke-imgfetch-wrap'); if (!wrap) return;
    wrap.innerHTML = '';
    if (!imgUrl || !/^https:\/\//.test(imgUrl)) return;
    var host = ''; try { host = new URL(imgUrl).hostname; } catch (e) { host = imgUrl; }
    wrap.innerHTML = '<button id="ke-imgfetch-btn" type="button">画像を文字起こしして候補に追加（' + escT(host) + '）</button> <span id="ke-imgfetch-status" class="mini"></span>';
    $('ke-imgfetch-btn').addEventListener('click', async function () {
      var st2 = $('ke-imgfetch-status');
      if (st2) st2.textContent = '画像を読み取り中…（初回は辞書の読み込みで時間がかかります）';
      try {
        var imgFile = null;
        var j = null;
        if (window.kgAcctCall) {
          try {
            var pfTok = '';
            try { if ((!(window.kgPreviewPublic && window.kgPreviewPublic()) && localStorage.getItem('kg_admin_mode_v1') === '1') && typeof window.kgCurrentIdToken === 'function') pfTok = (await window.kgCurrentIdToken()) || ''; } catch (eTok) {}
            var body = { op: 'imagefetch', url: imgUrl }; if (pfTok) body.idToken = pfTok;
            j = await window.kgAcctCall(body);
          } catch (e0) { j = null; }
        }
        if (j && j.ok && j.base64) {
          var bin = atob(j.base64);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          imgFile = new File([arr], 'flyer.' + ((j.mimeType || 'image/jpeg').split('/')[1] || 'jpg'), { type: j.mimeType || 'image/jpeg' });
        }
        await loadTesseract();
        var worker = await window.Tesseract.createWorker('jpn+eng');
        var text = '';
        if (imgFile) { var res = await worker.recognize(imgFile); text = (res && res.data && res.data.text) || ''; }
        else { var res2 = await worker.recognize(imgUrl); text = (res2 && res2.data && res2.data.text) || ''; }
        await worker.terminate();
        if (!text.trim()) { if (st2) st2.textContent = '文字を拾えませんでした。画像の保存→「画像から取り込む」をお試しください。'; return; }
        var ocrCands = parseImportText(kgTextNoise(text));
        ocrCands.forEach(function (c) { tagCand(c, '画像OCR'); });
        if (!ocrCands.length) ocrCands = [{ key: 'desc', label: '説明文（画像の文字起こし）', value: text.trim().slice(0, 1500), extra: {}, current: '', tag: '画像OCR' }];
        if (st2) st2.textContent = '';
        var merged = (pendingCands || []).concat(ocrCands);
        showCandidates(merged, '画像OCRの追加分あり');
      } catch (e) {
        if (st2) st2.textContent = '画像の取得に失敗しました。GASの貼り替え（pagefetch v2＋imagefetch）後に再度お試しください。難しい場合は画像を保存→「画像から取り込む」へ。';
      }
    });
  }

  /* ---------- 画像OCR ---------- */
  var tesseractPromise = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.0.5/dist/tesseract.min.js';
      sc.onload = function () { res(); };
      sc.onerror = function () { rej(new Error('load')); };
      document.head.appendChild(sc);
    });
    return tesseractPromise;
  }
  var ocrBtn = $('ke-ocr-btn');
  if (ocrBtn) ocrBtn.addEventListener('click', async function () {
    var st = $('ke-ocr-status');
    var f = $('ke-ocr-file').files && $('ke-ocr-file').files[0];
    if (!f) { if (st) st.textContent = '画像ファイルを選んでください。'; return; }
    if (st) st.textContent = '文字起こし中…（初回は辞書の読み込みで時間がかかります）';
    try {
      await loadTesseract();
      var worker = await window.Tesseract.createWorker('jpn+eng');
      var res = await worker.recognize(f);
      await worker.terminate();
      if (st) st.textContent = '';
      stageImageFile(f);
      showCandidates(parseImportText(res.data.text || ''), '画像から取り込み');
    } catch (e) {
      if (st) st.textContent = '読み取れませんでした（通信環境をご確認ください）。';
    }
  });
  /* ---------- 添付画像（貼り付け・ドロップ・選択・OCR元画像） ---------- */
  var stagedImages = [];
  function renderStaged() {
    var box = $('ke-img-staged'); if (!box) return;
    if (!stagedImages.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="mini" style="margin:8px 0 2px">添付画像（送信時に一緒に送られます）:</p>' + stagedImages.map(function (im, i) {
      return '<figure style="display:inline-block;margin:0 8px 4px 0;width:96px;vertical-align:top"><img src="' + im.dataUrl + '" alt="" style="width:96px;height:96px;object-fit:cover;border-radius:8px;border:1px solid #bbb;display:block"><figcaption style="font-size:11px;color:#666;margin-top:3px;text-align:center">添付' + (i + 1) + ' <button type="button" data-staged-up="' + i + '" style="min-height:24px">前へ</button> <button type="button" data-staged-down="' + i + '" style="min-height:24px">後へ</button> <button type="button" data-staged-del="' + i + '" style="min-height:24px">削除</button></figcaption></figure>';
    }).join('');
  }
  var stagedBox = $('ke-img-staged');
  if (stagedBox) stagedBox.addEventListener('click', function (e) {
    var bd = e.target.closest('[data-staged-del]');
    var bu = e.target.closest('[data-staged-up]');
    var bn = e.target.closest('[data-staged-down]');
    if (bd) { stagedImages.splice(parseInt(bd.getAttribute('data-staged-del'), 10), 1); }
    else if (bu) { var iu = parseInt(bu.getAttribute('data-staged-up'), 10); if (iu > 0) { var tu = stagedImages[iu - 1]; stagedImages[iu - 1] = stagedImages[iu]; stagedImages[iu] = tu; } }
    else if (bn) { var idn = parseInt(bn.getAttribute('data-staged-down'), 10); if (idn >= 0 && idn < stagedImages.length - 1) { var tn = stagedImages[idn + 1]; stagedImages[idn + 1] = stagedImages[idn]; stagedImages[idn] = tn; } }
    else return;
    imagesTouched = true;
    renderStaged(); scheduleDraftSave();
  });
  /* 特殊URL（data:/blob:/上限超4000字）の画像をURL欄から外す。
     data: は添付画像へ移して保存時に公開URL化する。blob: と上限超は
     復元できないため外して知らせる（無言で保存しない）。
     戻り値: 外した復元不能URLの件数 */
  function keExtractSpecialImageUrls() {
    var urls = lines('ke-images');
    if (!urls.length) return 0;
    var keep = [], bad = 0, moved = 0;
    urls.forEach(function (u) {
      var m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(u);
      if (m) {
        if (stagedImages.length < 30) {
          stagedImages.push({ name: 'image.jpg', mime: m[1], b64: m[2], dataUrl: u, small: null });
          moved++;
        } else bad++;
        return;
      }
      if (/^blob:/i.test(u) || u.length > 4000) { bad++; return; }
      keep.push(u);
    });
    if (moved || bad) {
      setLines('ke-images', keep);
      imagesTouched = true;
      renderStaged(); imgPreview(); scheduleDraftSave();
      keImgStatus('特殊な形式の画像URL' + (moved + bad) + '件をURL欄から外しました。'
        + (moved ? moved + '件は添付画像へ移し、保存時に公開URLへ変換します（並び替えできます）。' : '')
        + (bad ? bad + '件は復元できない形式のため外しました。必要な画像はファイルから再添付してください。' : ''));
    }
    return bad;
  }
  window.keExtractSpecialImageUrls = keExtractSpecialImageUrls;
  /* 送信前1600px JPEG化（v1024）: ゲートウェイ成功時は原本、フォーム予備・
     失敗時は small を送る。HEIC/AVIF/SVG は端末で変換できなければ
     添付時に明示エラーにする（無言で落とさない） */
  function keMakeSmall(file) {
    return new Promise(function (resolve) {
      var url = null;
      try { url = URL.createObjectURL(file); } catch (e) { resolve(null); return; }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) { URL.revokeObjectURL(url); resolve(null); return; }
          var scale = Math.min(1, 1600 / Math.max(w, h));
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(w * scale));
          cv.height = Math.max(1, Math.round(h * scale));
          var cx = cv.getContext('2d');
          cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
          cx.drawImage(img, 0, 0, cv.width, cv.height);
          var dataUrl = cv.toDataURL('image/jpeg', 0.85);
          URL.revokeObjectURL(url);
          resolve({ b64: dataUrl.split(',')[1] || '', dataUrl: dataUrl });
        } catch (e) { try { URL.revokeObjectURL(url); } catch (_) {} resolve(null); }
      };
      img.onerror = function () { try { URL.revokeObjectURL(url); } catch (_) {} resolve(null); };
      img.src = url;
    });
  }
  var keStagedChain = Promise.resolve();
  function stageImageFile(file) {
    /* 複数選択でも選択順のまま積む（読込完了順でメイン画像が入れ替わらない） */
    keStagedChain = keStagedChain.then(function () { return stageImageFileInner(file); }).catch(function () {});
    return keStagedChain;
  }
  function stageImageFileInner(file) {
    if (!keIsImageFile(file)) return Promise.resolve();
    if (stagedImages.length >= 30) { keImgStatus('添付画像は30枚までです（上限を超えた分は添付されません）。'); return; }
    var needConvert = /heic|heif|avif|svg/i.test(file.type) || /\.(heic|heif|avif|svg)$/i.test(file.name || '');
    var reader = new FileReader();
    reader.onload = async function () {
      var dataUrl = String(reader.result || '');
      var small = await keMakeSmall(file);
      if (needConvert && !small) {
        keImgStatus('「' + (file.name || '画像') + '」はこの端末で変換できない形式（HEIC/AVIF/SVG等）のため添付できませんでした。JPEG/PNGに変換してから添付してください。');
        return;
      }
      if (needConvert && small) {
        /* 変換できた場合はJPEG化したものを原本として扱う */
        stagedImages.push({ name: (file.name || 'image').replace(/\.[^.]+$/, '') + '.jpg', mime: 'image/jpeg', b64: small.b64, dataUrl: small.dataUrl, small: small });
      } else {
        stagedImages.push({ name: file.name || 'image.jpg', mime: file.type || (/\.png$/i.test(file.name || '') ? 'image/png' : /\.gif$/i.test(file.name || '') ? 'image/gif' : /\.webp$/i.test(file.name || '') ? 'image/webp' : 'image/jpeg'), b64: dataUrl.split(',')[1] || '', dataUrl: dataUrl, small: small });
      }
      renderStaged();
      scheduleDraftSave();
      /* 添付した時点で公開URL化を試みる（2026-12-30 Kota報告対策）。
         短い公開URLになればURL欄へ入って前へ/後へで並び替えでき、
         特殊URL（data:等）のまま保存されることがない。失敗したら
         添付のまま残し、保存時に再試行する（無言で落とさない） */
      var justStaged = stagedImages[stagedImages.length - 1];
      if (cfg.uploadEndpoint && justStaged) {
        keImgStatus('画像をアップロードしています…');
        try {
          var upUrl0 = await uploadStagedImage(justStaged, false);
          if (upUrl0 && !/^(data:|blob:)/i.test(upUrl0) && upUrl0.length <= 4000) {
            var pos0 = stagedImages.indexOf(justStaged);
            if (pos0 >= 0) stagedImages.splice(pos0, 1);
            var cur0 = lines('ke-images');
            if (cur0.indexOf(upUrl0) < 0 && cur0.length < 30) { cur0.push(upUrl0); setLines('ke-images', cur0); }
            imagesTouched = true;
            renderStaged(); imgPreview(); scheduleDraftSave();
            keImgStatus('画像をアップロードしました。画像欄の「前へ」「後へ」で並び替えできます。');
            return;
          }
          throw new Error('bad url');
        } catch (eUp) {
          keImgStatus('画像を添付しました（アップロードは保存時に再試行します。添付画像の「前へ」「後へ」で並び替えできます）。');
          return;
        }
      }
      keImgStatus('画像を添付しました（送信時に一緒に送られます。添付画像の「前へ」「後へ」で並び替えできます）。');
    };
    return new Promise(function (resolve) {
      var origOnload = reader.onload;
      reader.onload = async function () { try { await origOnload(); } catch (_) {} resolve(); };
      reader.onerror = function () { keImgStatus('画像を読み取れませんでした：' + (file.name || '')); resolve(); };
      reader.readAsDataURL(file);
    });
  }
  async function uploadStagedImage(simg, useSmall) {
    var body = (useSmall && simg.small)
      ? { kind: 'imageUpload', name: simg.name, mime: 'image/jpeg', b64: simg.small.b64, token: window.kgAdminToken ? window.kgAdminToken() : (cfg.uploadToken || '') }
      : { kind: 'imageUpload', name: simg.name, mime: simg.mime, b64: simg.b64, token: window.kgAdminToken ? window.kgAdminToken() : (cfg.uploadToken || '') };
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { ctl.abort(); }, 60000) : null;
    /* 応答本文の読み取りまでタイマーを延伸する（2026-12-25 送信停止対策。
       ヘッダー受信で解除すると本文滞留時に無期限待ちになる） */
    var r, j = null;
    try {
      r = await fetch(cfg.uploadEndpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      try { j = await r.json(); } catch (eJ) { j = null; }
    } finally { if (tm) clearTimeout(tm); }
    if (j && j.ok && j.url) return j.url;
    throw new Error('upload');
  }
  /* ---------- テンプレート・前回開催から呼び出す ---------- */
  var tmplOpenBtn = $('ke-tmpl-open');
  if (tmplOpenBtn) tmplOpenBtn.addEventListener('click', function () {
    var t = $('ke-tmpl'); if (t) t.style.display = t.style.display === 'none' ? '' : 'none';
  });
  var tmplQ = $('ke-tmpl-q'), tmplList = $('ke-tmpl-list');
  if (tmplQ && tmplList) tmplQ.addEventListener('input', function () {
    var q = tmplQ.value.trim();
    tmplList.innerHTML = '';
    if (!q || !window.KGEditorBridge || !window.KGEditorBridge.findByTitle) return;
    window.KGEditorBridge.findByTitle(q, 8).forEach(function (h) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px;font-size:14px';
      b.textContent = '「' + h.title + '」 ' + (h.date || '') + (h.venue ? ' ＠ ' + h.venue : '') + '（ID ' + h.id + '）';
      b.onclick = function () {
        $('ke-target').value = String(h.id);
        if (!loadTarget()) return;
        $('ke-kind').value = 'new';
        $('ke-target').value = '';
        loadedEventId = ''; unloadedSnapshot = null; dupArmKey = ''; pastArmKey = '';
        $('ke-date').value = ''; $('ke-dateend').value = '';
        $('ke-title').value = $('ke-title').value
          .replace(/(第\s?)(\d+)(回)/, function (_, a, n, c) { return a + (parseInt(n, 10) + 1) + c; })
          .replace(/(Vol\.?\s?)(\d+)/i, function (_, a, n) { return a + (parseInt(n, 10) + 1); });
        keDateCheck(); jumpProgress(); scheduleDraftSave();
        status('前回開催を呼び出しました。日付を入れてください（タイトルの回数は次の回へ進めてあります。違えば直してください）。');
        tmplList.innerHTML = '';
      };
      tmplList.appendChild(b);
    });
  });
  /* ---------- 他のAIへの指示文コピー ---------- */
  function copyTextBtn(t, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { status(msg); }, function () { status('コピーできませんでした。'); });
    } else status('この環境ではコピーできません。');
  }
  var aiCopyBtn = $('ke-ai-copy');
  if (aiCopyBtn) aiCopyBtn.addEventListener('click', function () { copyTextBtn(TEXT_IMPORT_AI_TEMPLATE, '他のAIへの指示文をコピーしました。'); });
  var aiCopyTtBtn = $('ke-ai-copy-tt');
  if (aiCopyTtBtn) aiCopyTtBtn.addEventListener('click', function () { copyTextBtn(TT_AI_TEMPLATE, 'タイムテーブル用の指示文をコピーしました。'); });
  /* ---------- 下書きの定期保存（開いている間30秒ごと） ---------- */
  setInterval(function () {
      if (!dlg.open || document.hidden) return;
      if (window.kgIdle) window.kgIdle(function () { if (dlg.open) saveDraftNow(); }, 0, {key:'draft-autosave',priority:26});
      else saveDraftNow();
    }, 30000);
  /* 入口：ヘッダー（ログイン/同期の隣、スペース版と同じメイン画面の位置）に
     「＋ 新規登録・修正」ボタンを常時出す。送信は受付への申請形式なので、
     誰が見えても掲載に直接は影響しない。「ログイン・同期」ダイアログの中からも開ける。 */
  /* 開くたびに前回の入力を残さない（下書き扱いはしない） */
  function resetEditorForm() {
    keFormGen++;
    ['ke-target', 'ke-pick-q', 'ke-paste', 'ke-images', 'ke-title', 'ke-time', 'ke-venue', 'ke-venuespace', 'ke-venues', 'ke-performers', 'ke-appearing', 'ke-absent', 'ke-cancelled', 'ke-category', 'ke-categories', 'ke-subcategories', 'ke-area', 'ke-price', 'ke-ticket', 'ke-tickets', 'ke-linkweb', 'ke-linkx', 'ke-linkig', 'ke-photonote', 'ke-desc', 'ke-organizer', 'ke-orgweb', 'ke-orgx', 'ke-orgig', 'ke-linkeventpage', 'ke-notes', 'ke-related', 'ke-start', 'ke-end', 'ke-rel-q', 'ke-tt-import', 'ke-tt-paste2', 'ke-next-title', 'ke-next-date', 'ke-next-dateend', 'ke-next-venue', 'ke-next-image', 'ke-url-in', 'ke-venue-bulk', 'ke-perf-add', 'ke-reuse-q', 'ke-tmpl-q', 'ke-gen-start', 'ke-gen-turn', 'ke-shift-time', 'ke-wiki-src', 'ke-quick-text'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    /* 前回の作業の残り（URL・各種メッセージ・削除の確認状態）を消す（Kota 2026-12-10） */
    ['ke-url-status', 'ke-ocr-status', 'ke-gen-msg', 'ke-fix-msg', 'ke-shift-msg', 'ke-tt-split-msg', 'ke-tt-import-msg', 'ke-tt-paste-msg', 'ke-days-status'].forEach(function (id) { var el = $(id); if (el) el.textContent = ''; });
    deleteArmed = false;
    var dn = $('ke-delete-note'); if (dn) dn.style.display = 'none';
    $('ke-kind').value = 'new';
    $('ke-date').value = ''; $('ke-dateend').value = '';
    $('ke-isfree').checked = false; $('ke-collab').checked = false; $('ke-closed').checked = false; keClosedKnown = true; $('ke-tba').checked = false; keTbaKnown = true; $('ke-next-inherit').checked = false;
    ['ke-view-live', 'ke-view-delayed', 'ke-view-paid', 'ke-view-free'].forEach(function (id) { var el = $(id); if (el) el.checked = false; });
    var upSt = $('ke-img-up-status'); if (upSt) upSt.textContent = '';
    imagesTouched = false;
    stagedImages = []; if (typeof renderStaged === 'function') renderStaged();
    $('ke-perf-none').checked = false; applyPerfNoneLock();
    $('ke-source').value = 'primary';
    if ($('ke-pick-list')) $('ke-pick-list').innerHTML = '';
    if ($('ke-perf-preview')) $('ke-perf-preview').textContent = '';
    if ($('ke-img-preview')) $('ke-img-preview').innerHTML = '';
    if ($('ke-rel-chips')) $('ke-rel-chips').innerHTML = '';
    if ($('ke-rel-list')) $('ke-rel-list').innerHTML = '';
    buildVenueRows(); buildTicketRows();
    var cf = $('ke-confirm'); if (cf) cf.style.display = 'none';
    keEndAutoValue = ''; keStartAutoValue = '';
    ttWriteStages([]);
    ttTouched = false; noteTouched = false; loadedEventId = ''; dupArmKey = ''; unloadedSnapshot = null; keDirty = false;
    try { localStorage.removeItem('kg_editor_draft_id_v1'); } catch (_) {}
    pastArmKey = ''; keDateCheck();
    status('');
    updatePcAuto();
    syncChipsFromFields(); resetSections();
  }
  /* ログイン必須ゲート（Kota指示 2026-11-24）: 管理者モード／会員コード／Google のいずれかの
     ログイン状態でなければ、送信フォームは使えない。判定キーは本体の kgHasLocalSession と同一 */
  function kgLoggedIn() {
    try {
      if (window.kgPreviewPublic && window.kgPreviewPublic()) return false;
      return !!localStorage.getItem('kg_admin_mode_v1')
        || !!localStorage.getItem('kg_member_session_v2')
        || !!localStorage.getItem('kg_account_selected_user_v1');
    } catch (e) { return false; }
  }
  function applyEditorGate() {
    var gate = $('kg-editor-gate'); if (!gate) return;
    var ok = kgLoggedIn();
    gate.style.display = ok ? 'none' : 'block';
    Array.prototype.forEach.call(dlg.children, function (ch) {
      if (ch === gate || ch.classList.contains('kg-closebar') || ch.tagName === 'H2' || ch.id === 'kg-editor-status') return;
      ch.style.display = ok ? '' : 'none';
    });
    var lb = $('kg-editor-tologin');
    if (lb && !lb._kgWired) {
      lb._kgWired = 1;
      lb.addEventListener('click', function () {
        try { dlg.close(); } catch (e) {}
        var b = document.getElementById('kg-account-open');
        if (b) b.click();
      });
    }
  }
  /* ポップアップ表示の判定（PC幅＋設定。設定はガイド本体の prefs と同じ
     localStorage を読む。未設定・スマホでは従来どおり全画面） */
  function keInEditorWin() {
    /* この文書自体が「編集用の別ウィンドウ」として開かれているか */
    try { return /[?&]kewin=1(&|$)/.test(location.search || ''); } catch (err) { return false; }
  }
  /* 開き方の判定（PC幅＋設定 pcOpenMode。設定はガイド本体の prefs と同じ
     localStorage を読む。window=別ウィンドウ / panel=画面内の窓 / full=従来。
     未設定時は旧 editorPcStyle から互換で決める） */
  function keEditorMode() {
    try {
      if (keInEditorWin() || /[?&]kgpanel=/.test(location.search || '')) return 'full';
      if (!window.matchMedia || !window.matchMedia('(min-width:700px)').matches) return 'full';
      var p = JSON.parse(localStorage.getItem('kg_trial_prefs_v1') || '{}');
      if (p.pcOpenMode === 'window' || p.pcOpenMode === 'panel' || p.pcOpenMode === 'full') return p.pcOpenMode;
      return p.editorPcStyle === 'full' ? 'full' : 'window';
    } catch (err) { return 'full'; }
  }
  function kePopupMode() { return keEditorMode() === 'panel'; }
  /* 編集をブラウザの別ウィンドウで開く（2026-12-10 Kota指示の「ウィンドウ」の正体）。
     本命は Document Picture-in-Picture の窓（常に手前に浮く。Chrome/Edge のPC）。
     非対応・失敗時は通常のポップアップ窓、それも駄目なら呼び出し側が画面内の窓へ。
     親ウィンドウとは localStorage の郵便受けで対象を受け渡す */
  var KG_EDITOR_WIN_REQ = 'kg_editor_win_req_v1';
  var kePipWin = null, kePopupWin = null, kePipPending = false;
  function keOpenPopupWindow() {
    if (kePopupWin && !kePopupWin.closed) { try { kePopupWin.focus(); } catch (err) {} return true; }
    var w = null;
    try { w = window.open(location.pathname + '?kewin=1&kgrole=editor', 'kg-editor-win', 'popup=yes,width=860,height=920'); } catch (err) {}
    if (w) { kePopupWin = w; try { w.focus(); } catch (err) {} return true; }
    return false;
  }
  /* 設定「ウィンドウを手前に固定」がオフのときは小窓（PiP）を使わない（v744） */
  function keWinPlain() {
    try { var p = JSON.parse(localStorage.getItem('kg_trial_prefs_v1') || '{}'); return p.pcWinPip === 'plain'; } catch (err) { return false; }
  }
  function keOpenInBrowserWindow(id, fallbackFn, focusId) {
    try { var _rj = JSON.stringify({ kind: 'editor', target: 'editor', id: (id == null ? null : id), focus: focusId || null, ts: Date.now() }); localStorage.setItem('kg_editor_only_win_req_v1', _rj); localStorage.setItem(KG_EDITOR_WIN_REQ, _rj); } catch (err) {}
    if (kePipWin && !kePipWin.closed) { try { kePipWin.focus(); } catch (err) {} return; }
    if (kePipPending) return;
    if (!keWinPlain() && window.documentPictureInPicture && typeof documentPictureInPicture.requestWindow === 'function' && !(kePopupWin && !kePopupWin.closed)) {
      kePipPending = true;
      documentPictureInPicture.requestWindow({ width: 860, height: 920 }).then(function (pipWin) {
        kePipPending = false; kePipWin = pipWin;
        try {
          pipWin.document.title = 'イベントの新規登録・修正';
          pipWin.document.body.style.margin = '0';
          var ifr = document.createElement('iframe');
          ifr.name = 'kg-editor-win';
          ifr.src = location.pathname + '?kewin=1&kgrole=editor';
          ifr.style.cssText = 'border:0;width:100%;height:100%;display:block';
          pipWin.document.body.appendChild(ifr);
          pipWin.addEventListener('pagehide', function () { if (kePipWin === pipWin) kePipWin = null; });
        } catch (err) {}
      }).catch(function () { kePipPending = false; if (!keOpenPopupWindow() && fallbackFn) fallbackFn(); });
      return;
    }
    if (!keOpenPopupWindow() && fallbackFn) fallbackFn();
  }
  function keApplyPopupClass(forcePanel) {
    var on = forcePanel || kePopupMode();
    dlg.classList.toggle('ke-popup', on);
    /* 並べて表示（v747）: 広い画面では元の画面を左へ寄せ、右の編集と左右に並べる。
       ドラッグで動かし始めたら寄せは解除して浮動表示にする */
    try { document.body.classList.toggle('kg-split-e', !!on && window.innerWidth >= 1100); } catch (err) {}
    /* 全画面に戻すときは、ドラッグで付けた位置指定を消す */
    if (!on) { dlg.style.left = ''; dlg.style.top = ''; dlg.style.right = ''; dlg.style.bottom = ''; }
  }
  /* ポップアップ時はモーダルにしない（2026-12-10 Kota指示）:
     背後のページ（タブ切り替え・スクロール・イベントを開く）を操作でき、
     編集画面は手前に残り続ける。全画面（従来）は今までどおりモーダル */
  /* ポップアップのドラッグ移動（2026-12-10）: 閉じるバー／見出しを掴んで動かす。
     位置は要素に残るので、閉じて開き直しても同じ場所に出る */
  var keDrag = null;
  dlg.addEventListener('pointerdown', function (ev) {
    if (!dlg.classList.contains('ke-popup')) return;
    var t = ev.target;
    if (t.closest('button') || t.closest('select') || t.closest('input') || t.closest('textarea') || t.closest('a') || t.closest('label')) return;
    if (!(t.closest('.kg-closebar') || t.closest('h2'))) return;
    var r = dlg.getBoundingClientRect();
    try { document.body.classList.remove('kg-split-e'); } catch (err) {}
    keDrag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
    dlg.style.left = r.left + 'px'; dlg.style.top = r.top + 'px'; dlg.style.right = 'auto'; dlg.style.bottom = 'auto';
    ev.preventDefault();
  });
  window.addEventListener('pointermove', function (ev) {
    if (!keDrag) return;
    var w = dlg.offsetWidth;
    var x = Math.min(Math.max(ev.clientX - keDrag.dx, -w + 90), window.innerWidth - 90);
    var y = Math.min(Math.max(ev.clientY - keDrag.dy, 0), window.innerHeight - 44);
    dlg.style.left = x + 'px'; dlg.style.top = y + 'px';
  });
  window.addEventListener('pointerup', function () { keDrag = null; });
  dlg.addEventListener('close', function () { try { document.body.classList.remove('kg-split-e'); } catch (err) {} });
  function keShowDialog(forcePanel) {
    /* 表記統一・一括修正と連動シフトは設定でオンのときだけ出す（既定オフ、Kota 2026-12-10） */
    try {
      var ttOn = false;
      try { ttOn = JSON.parse(localStorage.getItem('kg_trial_prefs_v1') || '{}').editorTtTools === true; } catch (e2) {}
      var fb = document.getElementById('ke-tt-fixbox'); if (fb) fb.style.display = ttOn ? '' : 'none';
      var sb = document.getElementById('ke-tt-shiftbox'); if (sb) sb.style.display = ttOn ? '' : 'none';
      var genOn=false; try { genOn = JSON.parse(localStorage.getItem('kg_trial_prefs_v1') || '{}').editorGen === true; } catch (e3) {}
      var gb=document.getElementById('ke-gen-box'); if(gb) gb.style.display = genOn ? '' : 'none';
    } catch (err) {}
    keApplyPopupClass(forcePanel);
    if (dlg.open) return;
    if (forcePanel || kePopupMode()) dlg.show(); else dlg.showModal();
  }
  function openEditor() {
    if (keEditorMode() === 'window') { keOpenInBrowserWindow(null, function () { openEditorInPage(true); }); return; }
    if (keEditorMode() === 'panel' && window.kgPanelOpen && kgPanelOpen({ kind: 'editor', unique: true, title: 'イベントの新規登録・修正' })) return;
    openEditorInPage(false);
  }
  function openEditorInPage(forcePanel) {
    if ((dlg.open || keSending) && !keGuardOverwrite('新規登録の開始')) { keShowDialog(forcePanel); return; }
    resetEditorForm(); applyEditorGate(); refreshDraftBar(); jumpProgress(); keShowDialog(forcePanel); keScheduleDictLoad();
  }
  /* 反映待ち管理から下書きを呼び出して編集する（2026-12-19 Kota指示）。
     未保存分があるときは上書きガードを通し、現在の入力は下書きへ
     保存してから切り替える */
  function keOpenDraftInPage(key, forcePanel) {
    var st = keLoadDraftMap()[key];
    if (!st) { status('下書きが見つかりませんでした（反映済みで消えた可能性があります）。'); return false; }
    if (dlg.open && !keGuardOverwrite('下書きの呼び出し')) { keShowDialog(forcePanel); return false; }
    applyEditorGate(); keScheduleDictLoad();
    if (st.draftId) { try { localStorage.setItem('kg_editor_draft_id_v1', st.draftId); } catch (_) {} }
    applyFormState(st);
    keDirty = false; keSetSaveStage('draft');
    refreshDraftBar();
    keShowDialog(forcePanel);
    status('下書きを呼び出しました。保存すると送信箱へ保持され、反映できたら下書きは消えます。');
    return true;
  }
  window.KGEditorOpenDraft = function (key) {
    if (keEditorMode() === 'window') {
      try { localStorage.setItem('kg_editor_draft_req_v1', JSON.stringify({ key: key, ts: Date.now() })); } catch (_) {}
      keOpenInBrowserWindow(null, function () { keOpenDraftInPage(key, true); });
      return;
    }
    if (keEditorMode() === 'panel' && window.kgPanelOpen) {
      try { localStorage.setItem('kg_editor_draft_req_v1', JSON.stringify({ key: key, ts: Date.now() })); } catch (_) {}
      if (kgPanelOpen({ kind: 'editor', unique: true, title: 'イベントの新規登録・修正' })) return;
    }
    keOpenDraftInPage(key, false);
  };
  /* 詳細モーダルからの導線: 対象イベントがセット済みの状態で開く */
  window.KGEditorOpenWithId = function (id, focusId) {
    if (keEditorMode() === 'window') { keOpenInBrowserWindow(id, function () { KGEditorOpenWithIdInPage(id, focusId, true); }, focusId); return; }
    if (keEditorMode() === 'panel' && window.kgPanelOpen && kgPanelOpen({ kind: 'editor', id: id, focus: focusId || null, title: 'イベントの編集' })) return;
    KGEditorOpenWithIdInPage(id, focusId, false);
  };
  function KGEditorOpenWithIdInPage(id, focusId, forcePanel) {
    if (dlg.open && String($('ke-target').value || '') === String(id == null ? '' : id)) {
      keShowDialog(forcePanel);
      if (focusId) setTimeout(function () { keFocusField(focusId); }, 60);
      return;
    }
    if ((dlg.open || keSending) && !keGuardOverwrite('別のイベントの編集')) { keShowDialog(forcePanel); return; }
    resetEditorForm(); applyEditorGate(); refreshDraftBar(); keScheduleDictLoad();
    /* パネル表示時は、詳細モーダルの下に隠れないよう詳細を閉じてから開く */
    if ((forcePanel || kePopupMode()) && !dlg.open) { try { if (typeof window.closeModal === 'function') window.closeModal(); } catch (err) {} }
    $('ke-kind').value = 'edit';
    $('ke-target').value = String(id == null ? '' : id);
    keShowDialog(forcePanel);
    loadTarget();
    /* データ読み込み前に開くと空欄＝新規作成に見える。読み込めるまで
       自動で再試行し、対象が入るまで完了にしない */
    if (id != null && !$('ke-title').value) {
      var _try = 0;
      var _iv = setInterval(function () {
        _try++;
        if ($('ke-title').value || _try > 40) {
          clearInterval(_iv);
          if (focusId && $('ke-title').value) keFocusField(focusId);
          return;
        }
        $('ke-kind').value = 'edit'; $('ke-target').value = String(id);
        loadTarget();
        if (focusId && $('ke-title').value) { clearInterval(_iv); keFocusField(focusId); }
      }, 750);
    }
    /* 管理画面の不備の印やWiki編集導線から来たときは、該当欄までスクロールして目立たせる */
    if (focusId) setTimeout(function () { keFocusField(focusId); }, 400);
  };
  if (/[?&]kgpanel=editor/.test(location.search || '')) {
    var kgPanelTarget = new URLSearchParams(location.search).get('target');
    var kgPanelFocus = new URLSearchParams(location.search).get('focus');
    setTimeout(function () {
      var draftReq = null;
      try { draftReq = JSON.parse(localStorage.getItem('kg_editor_draft_req_v1') || 'null'); } catch (_) {}
      if (draftReq && draftReq.key && Date.now() - (draftReq.ts || 0) < 60000) {
        try { localStorage.removeItem('kg_editor_draft_req_v1'); } catch (_) {}
        if (keOpenDraftInPage(draftReq.key, false)) return;
      }
      if (kgPanelTarget) KGEditorOpenWithIdInPage(kgPanelTarget, kgPanelFocus || null, false);
      else openEditorInPage(false);
    }, 600);
  }
  if (keInEditorWin()) {
    /* 窓の役割: kg-view-win は閲覧用（タイムライン・詳細）、それ以外は編集用。
       郵便受けの target が自分の役割と違うものは受け取らない（窓が複数あるときの誤作動防止） */
    var keWinRole = /[?&]kgrole=view(&|$)/.test(location.search || '') ? 'view' : ((window.name === 'kg-view-win') ? 'view' : 'editor');
    var keWinLastTs = 0, keWinDone = false;
    var keWinRetry = null;
    var keWinProcess = function () {
      try {
        /* 役割専用の郵便受けを先に読む（v885）。共有箱だけだと詳細と編集が上書きし合う */
        var raw = localStorage.getItem(keWinRole === 'view' ? 'kg_view_win_req_v1' : 'kg_editor_only_win_req_v1') || localStorage.getItem(KG_EDITOR_WIN_REQ); if (!raw) return;
        var req = JSON.parse(raw); if (!req || !req.ts || req.ts <= keWinLastTs) return;
        var target = req.target || ((req.kind && req.kind !== 'editor') ? 'view' : 'editor');
        if (target !== keWinRole) { keWinLastTs = req.ts; return; }
        if (req.kind === 'timeline') {
          if (typeof window.openTimeline === 'function') {
            window.openTimeline();
            var ov = document.getElementById('tlOverlay');
            if (ov && ov.classList.contains('open')) { keWinLastTs = req.ts; keWinDone = true; }
          }
          return;
        }
        if (req.kind === 'event') {
          /* 詳細が「そのイベントで」開くまで完了にしない（v885）。前に開いていた
             別の詳細が開いているだけで完了にすると、違う詳細が残る */
          if (req.ev && typeof window.openModal === 'function') { try { req.ev._keepInPage = true; window.openModal(req.ev); } catch (err) {} }
          else if (req.id != null) { try { location.hash = '#/event/' + req.id; } catch (err) {} }
          var eov = document.getElementById('overlay');
          var shownId = (window.__kgModalEv && window.__kgModalEv.id != null) ? String(window.__kgModalEv.id) : '';
          if (eov && eov.classList.contains('open') && shownId === String(req.id)) { keWinLastTs = req.ts; keWinDone = true; if (keWinRetry) { clearInterval(keWinRetry); keWinRetry = null; } }
          else {
            if (req.id != null && typeof window.kgOpenHashTarget === 'function') { try { window.kgOpenHashTarget({ kind: 'event', value: String(req.id) }); } catch (err) {} }
            if (!keWinRetry) { var _n = 0; keWinRetry = setInterval(function () { if (++_n > 24) { clearInterval(keWinRetry); keWinRetry = null; return; } keWinProcess(); }, 750); }
          }
          return;
        }
        /* 編集（従来形式 {id} も含む）: 「その対象で」開くまで完了にしない（v885）。
           別の対象で開いている場合は開き直す。同じ対象なら入力中を消さない */
        var edlg = document.getElementById('kg-editor');
        var curTarget = ''; try { curTarget = String(document.getElementById('ke-target').value || ''); } catch (err) {}
        var wantTarget = (req.id == null) ? '' : String(req.id);
        var draftReq2 = null;
        try { draftReq2 = JSON.parse(localStorage.getItem('kg_editor_draft_req_v1') || 'null'); } catch (err) {}
        if (draftReq2 && draftReq2.key && Date.now() - (draftReq2.ts || 0) < 60000) {
          try { localStorage.removeItem('kg_editor_draft_req_v1'); } catch (err) {}
          keOpenDraftInPage(draftReq2.key, false);
        } else if (edlg && edlg.open && curTarget === wantTarget) {
          if (req.focus) keFocusField(req.focus);
        } else {
          if (req.id == null) openEditor(); else window.KGEditorOpenWithId(req.id, req.focus || undefined);
        }
        if (edlg && edlg.open) { keWinLastTs = req.ts; keWinDone = true; }
      } catch (err) {}
    };
    window.addEventListener('storage', function (ev2) { if (ev2.key === KG_EDITOR_WIN_REQ || ev2.key === 'kg_view_win_req_v1' || ev2.key === 'kg_editor_only_win_req_v1') keWinProcess(); });
    window.addEventListener('focus', keWinProcess);
    /* データ読み込みが遅い環境ではタイムライン等の処理が間に合わないため、
       起動後の再試行は長めに取り、フォーカス時にも処理する（v740） */
    var keWinTries = 0;
    var keWinBoot = function () { keWinTries++; keWinProcess(); if (!keWinDone && keWinTries < 60) setTimeout(keWinBoot, 750); };
    setTimeout(keWinBoot, 600);
  }
  var headerBtn = document.getElementById('kg-editor-open');
  function refreshEditorEntry() { if (headerBtn) headerBtn.hidden = false; }
  if (headerBtn) { headerBtn.onclick = openEditor; refreshEditorEntry(); }
  /* アカウントダイアログ最下部への編集ボタン追加は廃止（v53 Minor）。
     入口はヘッダーの「＋ 新規登録・修正」だけに統一する */
  /* ---------- パリティ第7弾（v631）: ジャンプバーの表示選択 ---------- */
  var jumpModeSel = $('ke-jump-mode'), jumpShowBtn = $('ke-jump-show');
  function applyJumpMode(mode) {
    var bar = $('ke-jumpbar'); if (!bar) return;
    if (mode !== 'top' && mode !== 'hide') mode = 'follow';
    bar.classList.toggle('static', mode === 'top');
    bar.classList.toggle('jhide', mode === 'hide');
    if (jumpModeSel) jumpModeSel.value = mode;
    if (jumpShowBtn) jumpShowBtn.style.display = (mode === 'hide') ? '' : 'none';
    try { localStorage.setItem('kg_editor_jumpbar_v1', mode); } catch (e) {}
    syncScrollPad();
  }
  var savedJumpMode = 'follow';
  try { savedJumpMode = localStorage.getItem('kg_editor_jumpbar_v1') || 'follow'; } catch (e) {}
  applyJumpMode(savedJumpMode);
  if (jumpModeSel) jumpModeSel.addEventListener('change', function () { applyJumpMode(jumpModeSel.value); });
  if (jumpShowBtn) jumpShowBtn.addEventListener('click', function () { applyJumpMode('follow'); });
  var accountDlg = document.getElementById('kg-account-dialog') || document.getElementById('kg-account');
  if (accountDlg) {
    accountDlg.addEventListener('close', refreshEditorEntry);
  }
})();
