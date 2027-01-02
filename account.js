/* アカウントと推し／イベントの同期。
   保存先は二重化（Kota決定 2026-11-25）: 主軸＝アカウント用スプレッドシート
   （非公開＋Apps Script の入口経由）、保険＝Firestore。
   書き込みは主軸へ先に書き、保険へも best-effort で書く。読み込みは主軸を正とし、
   失敗したときだけ保険から読む。どちらか片方だけの設定でも動く。
   Google ログインの認証は Firebase Auth。未設定時は従来の端末内保存を維持します。 */
(function () {
  'use strict';
  var cfg = window.KG_ACCOUNT_CONFIG || {}, bridge = window.KGAccountBridge;
  var client = null, fbUser = null, user = null, initialized = false, running = false, generation = 0;
  var currentMarker = 'kg_account_selected_user_v1';
  var member = null, memberReady = false, choiceMode = 'google', pendingMemberCloud = null, memberPushTimer = null;
  var retryMemberBoot = null;
  var bootRestoring = false;
  var $ = function (id) { return document.getElementById(id); };
  /* 子画面判定: URLパラメータだけでは判定しない。パネルURLを直接開いた
     元画面まで子画面扱いになり、ログイン復元が止まっていた */
  function kgIsChildWin(){
    try{
      var q=location.search||'';
      /* PWAシェル（軽量版/タイムライン/特集）の中の本体は子画面ではない
         （2026-12-29 Kota指示）: 親シェルにはアカウント処理が無く、
         子画面扱いだとログイン復元・同期が止まる。kgpwa印がある面は
         本体としてログイン・同期を通常どおり行う */
      if(/[?&]kgpwa=/.test(q)) return false;
      if(/[?&]kgpanel=/.test(q) && window.parent && window.parent!==window) return true;
      if(/[?&]kewin=1(&|$)/.test(q) && window.opener && !window.opener.closed) return true;
    }catch(_){}
    return false;
  }
  var overlay = document.createElement('div');
  overlay.innerHTML = '<dialog id="kg-account-dialog" aria-labelledby="kg-account-title" style="width:min(94vw,480px);max-height:90vh;overflow:auto;border:1px solid #ccc;border-radius:16px;padding:22px;color:CanvasText;background:Canvas;box-shadow:0 8px 30px #0005">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h2 id="kg-account-title" style="font-size:19px;margin:0">ログイン・同期</h2><button id="kg-account-close" type="button" aria-label="閉じる" style="min-width:44px">✕</button></div>' +
    '<p id="kg-account-status" role="status" aria-live="polite"></p>' +
    '<div id="kg-webview-warn" hidden style="border:1px solid #c0392b;border-radius:10px;padding:10px 12px;margin:8px 0"><p style="margin:0 0 6px;font-weight:700">アプリ内ブラウザではログインできません</p><p style="font-size:13px;margin:0 0 8px">Xなどのアプリの中で開いたページでは、Google本人確認が使えません。ログインしても、いつものブラウザに情報は引き継がれません。通常のブラウザ（Safari／Chrome）で開き直してください。</p><p style="margin:0"><button id="kg-webview-copy" type="button">このページのURLをコピー</button> <a id="kg-webview-open" href="#" hidden>ブラウザで開く（Android）</a></p></div>' +
    '<div id="kg-sync-panel" hidden><p id="kg-sync-last" style="font-size:13px;margin:4px 0"></p><p id="kg-sync-cloud" style="font-size:13px;margin:4px 0"></p><p id="kg-sync-err" style="font-size:13px;margin:4px 0;color:#b03a2e"></p><p id="kg-sync-note" style="font-size:13px;margin:4px 0">同期は自動で行われます（設定変更時は約1秒後、その他は約45秒ごと・アプリを離れる時）。手動ボタンは、反映を確認したいときやおかしいときの保険です。</p><button id="kg-sync-now" type="button">今すぐ同期する</button><p style="margin:8px 0 4px"><button id="kg-sync-write" type="button">クラウドへ書き込む</button> <button id="kg-sync-read" type="button">クラウドから読み込む</button></p><p id="kg-sync-verify" style="font-size:13px;margin:4px 0"></p><label style="font-size:13px;display:block;margin:6px 0"><input type="checkbox" id="kg-sync-auto-off"> 自動同期を止める（手動だけにする）</label></div>' +
    '<div id="kg-account-off" hidden><p>ログインの接続設定はまだ完了していません。現在の推し・お気に入りはこの端末だけに保存されます。</p></div>' +
    '<div id="kg-login-form" hidden><p>Googleアカウントでログインします（ログインすると、推し・お気に入りの同期も始まります）。</p><button id="kg-google-login" type="button">Googleでログイン</button><p id="kg-standalone-hint" hidden style="font-size:13px;margin:8px 0 0;padding:8px 10px;border-left:3px solid #b03a2e;background:#fdf0ee;color:#7a2a21">この画面（ホーム画面に追加したアプリ）では、Googleへ移動したまま戻ってこられず、ログインが完了しないことがあります。ログインできない場合は、SafariやChromeでこのサイトを開き、そちらでGoogleログインしてください。会員コードでのログインは、このアプリのままでも使えます。</p></div>' +
    '<div id="kg-account-user" hidden><p id="kg-email-display"></p><p>推し・お気に入り・マイリスト・行きたい／気になる・フォロー・好みなどをこのアカウントに同期します。回しプランはこの情報から作られます。</p><button id="kg-refresh" type="button">クラウドから再読み込み</button> <button id="kg-signout" type="button">ログアウト</button><span id="kg-signout-confirm" hidden> <span style="font-size:13px">ログアウトすると、この端末内のデータをすべて消去します。アカウントのデータは残ります。</span> <button id="kg-signout-yes" type="button">ログアウトする</button> <button id="kg-signout-no" type="button">やめる</button></span></div>' +
    '<div id="kg-account-choice" hidden><p><strong>この端末のデータをどうしますか？</strong></p><p>統合すると、この端末の推しとお気に入りがアカウントに追加されます。共有端末や別の方のデータなら「アカウントのデータを使う」を選んでください。</p><button id="kg-merge" type="button">この端末のデータを統合</button> <button id="kg-use-cloud" type="button">アカウントのデータを使う</button></div>' +
    '<div id="kg-member" hidden><hr><p><strong>会員コード</strong>（Googleアカウント不要）</p>' +
    '<div id="kg-member-off"><p>サイトが発行するコードがログインの鍵です。普段のログインはコードだけで、Googleアカウントは要りません。コードの発行（初回のみ）と、コードを失くしたときの再発行には、本人確認としてGoogleアカウントでの確認を行い、コードはそのGoogleアカウントに紐づきます。</p><button id="kg-code-issue" type="button">会員コードを発行する（初回はGoogle本人確認）</button><p><input id="kg-code-input" type="text" placeholder="持っているコードを入力" autocomplete="off" autocapitalize="characters" style="min-width:200px;padding:6px"> <button id="kg-code-login" type="button">コードでログイン</button></p><p style="font-size:13px">コードを失くした方は、発行時に紐づけたGoogleアカウントで本人確認をして、新しいコードを発行できます（古いコードは使えなくなります）。</p><p><button id="kg-google-recover" type="button">コードを失くした方（Google本人確認で新しいコードを発行）</button></p></div>' +
    '<div id="kg-role-apply"><hr><p><strong>アーティスト・主催者・会場の方へ</strong></p><p style="font-size:13px">ご本人確認のうえ、専用の会員コードを発行しています。希望される方は、次の内容を書いて kansai-event-info@muse.ai へメールしてください。</p><p style="font-size:13px">・お名前（アーティスト名・団体名・会場名）<br>・種別（アーティスト／主催者／会場）<br>・公式SNS（X・Instagram）または公式サイトのURL</p><p style="font-size:13px">ガイドのプロフィールに登録されている公式リンクと一致するか確認し、問題なければ会員コードを返信でお送りします。初回ログイン時に、Google本人確認でコードがそのGoogleアカウントに紐づきます。コードでログインすると、ご自身が関係するイベント（出演する公演／主催する公演／会場で開催される公演）の新規登録・修正を、ガイドの中で直接行えます。関係のないイベントは編集できません。既に登録されている公演は、新規登録ではなく、その公演を開いて修正してください。更新内容は運営側で後から確認します。発行は運営側で確認のうえ行います。</p><p><a href="mailto:kansai-event-info@muse.ai?subject=%E3%82%A2%E3%82%AB%E3%82%A6%E3%83%B3%E3%83%88%E7%99%BB%E9%8C%B2%E5%B8%8C%E6%9C%9B">メールで申し込む</a></p></div>' +
    '<div id="kg-member-on" hidden><p>会員コードでログイン中です。</p><p id="kg-role-display" hidden style="font-weight:700"></p><p>あなたのコード：<strong id="kg-code-display"></strong> <button id="kg-code-copy" type="button">コピー</button> <button id="kg-code-reissue" type="button">コードを再発行</button><span id="kg-code-reissue-confirm" hidden> <span style="font-size:13px">新しいコードを発行します。今までのコードは使えなくなります。</span> <button id="kg-code-reissue-yes" type="button">発行する</button> <button id="kg-code-reissue-no" type="button">やめる</button></span></p><p style="font-size:13px">このコードの控えがバックアップになります。別の端末ではこのコードを入力してください。</p><div id="kg-bind-block" hidden><p style="font-size:13px">このアカウントは、まだGoogleアカウントと紐づいていません。コードを失くしたときの本人確認のため、初回のみ紐づけをお願いします。</p><p><button id="kg-bind-google" type="button">Googleアカウントと紐づける</button></p></div><p style="font-size:13px">コードの再発行には、紐づけたGoogleアカウントでの本人確認が必要です。再発行すると、今までのコードは使えなくなります。</p><button id="kg-code-logout" type="button">この端末からログアウト</button><span id="kg-code-logout-confirm" hidden> <span style="font-size:13px">この端末内のデータをすべて消去します。会員コードの控えがない場合、データに戻れなくなります。</span> <button id="kg-code-logout-yes" type="button">ログアウトする</button> <button id="kg-code-logout-no" type="button">やめる</button></span></div></div>' +
    '<div id="kg-guest"><hr><p><strong>ゲスト利用</strong>（一時的な端末向け）</p>' +
    '<div id="kg-guest-off"><p style="font-size:13px">ログインせず、この端末にだけ保存して使います。共有端末や一時的な利用向けです。</p><button id="kg-guest-start" type="button">ゲストとして使う</button></div>' +
    '<div id="kg-guest-on" hidden><p>ゲスト利用中です。推し・お気に入りはこの端末にだけ保存されます。引き継ぎはヘッダーの「データ引っ越し」からバックアップできます。</p><button id="kg-guest-end" type="button">ゲスト利用を終了してデータを消す</button><span id="kg-guest-end-confirm" hidden> <span style="font-size:13px">この端末のデータを消去しますか？</span> <button id="kg-guest-end-yes" type="button">消去する</button> <button id="kg-guest-end-no" type="button">やめる</button></span></div></div>' +
    '<div id="kg-admin"><hr><p><strong>管理者モード</strong></p>' +
    '<div id="kg-admin-off"><p style="font-size:13px">管理者のGoogleアカウントでログインすると、この端末は自動で管理者モードになります（同期も同時に始まります）。有効化はGoogleログインだけです。</p></div>' +
    '<div id="kg-admin-on" hidden><p>管理者モードが有効です（この端末）。Googleログインで管理者になっている場合は、同期も有効になっています。同期にはGoogleログイン、または会員コードのログインが必要です（併用できます）。</p>' +
    '<p id="kg-admin-check" style="font-size:13px;margin:8px 0;padding:8px 10px;border:1px solid #d0d0d0;border-radius:10px;background:#fafafa">管理者認識: 未確認</p>' +
    '<p style="margin:2px 0 10px"><button id="kg-admin-check-btn" type="button">この端末の管理者認識を再確認する</button></p>' +
    '<div id="kg-role-admin"><hr><p><strong>アーティスト・主催者コード管理</strong></p><p style="font-size:13px">アーティスト・主催者向けの会員コードを発行・管理します。発行したコードを相手に渡してください。相手の初回ログイン時に、Google本人確認でコードがそのGoogleに紐づきます（通常のコードと同じ仕組み）。このコードでログインした相手は、自分が関係するイベント（出演する公演／主催する公演／自分の会場の公演）の新規登録・修正を直接行えます。関係のないイベントは編集できません。更新は適用のたびに確認メールが届き、事後に審査されます。</p><p><label>種別 <select id="kg-role-kind"><option value="artist">アーティスト</option><option value="organizer">主催者</option><option value="venue">会場</option></select></label></p><p><input id="kg-role-email" type="email" placeholder="相手のメールアドレス（任意）" style="min-width:260px;padding:6px"></p><p><input id="kg-role-link" type="text" placeholder="紐づけ先（アーティスト名／主催者名／会場キー）" list="kg-role-link-list" style="min-width:260px;padding:6px"><datalist id="kg-role-link-list"></datalist></p><p><button id="kg-role-issue" type="button">コードを発行する</button></p><p id="kg-role-issued" hidden>発行したコード：<strong id="kg-role-issued-code"></strong> <button id="kg-role-issued-copy" type="button">コピー</button> <button id="kg-role-issued-mail" type="button">返信文をコピー</button><br><span style="font-size:13px">このコードは後から再表示できません。必ず控えてから相手に渡してください。</span></p><p id="kg-role-list-status" style="font-size:13px"></p><div id="kg-role-list"></div><p><button id="kg-role-reload" type="button">一覧を読み直す</button></p></div><div id="kg-notice-admin"><hr><p><strong>\u304a\u77e5\u3089\u305b\u6295\u7a3f</strong></p><p style="font-size:13px">\u7ba1\u7406\u8005\u304b\u3089\u306e\u304a\u77e5\u3089\u305b\u3092\u6295\u7a3f\u3057\u307e\u3059\u3002\u9001\u4fe1\u3059\u308b\u3068\u53d7\u4ed8\u306b\u5c4a\u304d\u3001\u78ba\u8a8d\u5f8c\u306b\u30b5\u30a4\u30c8\u306e\u300c\u304a\u77e5\u3089\u305b\u300d\u3078\u53cd\u6620\u3055\u308c\u307e\u3059\uff08\u901a\u5e3030\u5206\u4ee5\u5185\uff09\u3002SNS\u6295\u7a3f\u306eURL\u3092\u5165\u308c\u308b\u3068\u3001X\u30fbInstagram\u30fbTikTok\u30fbThreads\u306e\u6295\u7a3f\u304c\u57cb\u3081\u8fbc\u307f\u8868\u793a\u3055\u308c\u307e\u3059\u3002</p><p><input id="kg-notice-title" type="text" placeholder="\u30bf\u30a4\u30c8\u30eb\uff08\u4efb\u610f\uff09" style="min-width:260px;padding:6px"></p><p><textarea id="kg-notice-body" rows="3" placeholder="\u672c\u6587" style="min-width:260px;padding:6px"></textarea></p><p><input id="kg-notice-embed" type="url" placeholder="SNS\u6295\u7a3f\u306eURL\uff08\u57cb\u3081\u8fbc\u307f\uff09" style="min-width:260px;padding:6px"></p><p><input id="kg-notice-url" type="url" placeholder="\u30ea\u30f3\u30afURL\uff08\u4efb\u610f\uff09" style="min-width:260px;padding:6px"></p><p><input id="kg-notice-urllabel" type="text" placeholder="\u30ea\u30f3\u30af\u6587\u8a00\uff08\u4efb\u610f\uff09" style="min-width:260px;padding:6px"></p><p><button id="kg-notice-send" type="button">\u304a\u77e5\u3089\u305b\u3092\u9001\u4fe1\u3059\u308b</button></p><p id="kg-notice-status" style="font-size:13px"></p></div><p><button id="kg-admin-disable" type="button">管理者モードを解除する</button></p></div></div>' +
    '<p style="font-size:13px">メールアドレス・推し・お気に入りを認証・保存サービスで扱います。サービス提供者のプライバシーポリシーをご確認ください。</p></dialog>';
  document.body.appendChild(overlay);
  var dialog = $('kg-account-dialog');
  function text(s) { $('kg-account-status').textContent = s; }
  function fmtSyncTime(t){ var d=new Date(t); function p2(n){ return (n<10?'0':'')+n; } return (d.getMonth()+1)+'/'+d.getDate()+' '+p2(d.getHours())+':'+p2(d.getMinutes()); }
  function markSynced(){ try{ localStorage.setItem('kg_last_sync_v1', String(Date.now())); }catch(e){} syncPanelRender(); }
  /* v1087: 未送信が残っていることを既存の同期パネルで分かるようにする。
     端末に保持中の分は、復帰後に自動で送られる */
  function unsentParts(){
    var parts=[];
    try{ if(localStorage.getItem('kg_ud_dirty_v1')==='1') parts.push('チェックリスト・設定・下書き等'); }catch(e){}
    try{ if(user && queueRead(user.id).length) parts.push('推し・お気に入り'+queueRead(user.id).length+'件'); }catch(e){}
    try{ if(localStorage.getItem('kg_ttctl_dirty_v1')==='1') parts.push('タイムテーブル担当・尺設定'); }catch(e){}
    try{ if(localStorage.getItem('kg_now_dirty_v1')==='1') parts.push('現在の出番'); }catch(e){}
    try{ var sp=JSON.parse(localStorage.getItem('kg_stamp_pending_v1')||'{}'); var sn=Object.keys(sp||{}).length; if(sn) parts.push('スタンプ'+sn+'件'); }catch(e){}
    try{ var pd=JSON.parse(localStorage.getItem('kg_trial_pending_events_v1')||'[]'); if(Array.isArray(pd)&&pd.length) parts.push('反映待ち'+pd.length+'件'); }catch(e){}
    return parts;
  }
  window.kgUnsentParts=unsentParts;
  function syncPanelRender(){ var p=$('kg-sync-panel'); if(!p) return; p.hidden=!(member||user); syncAutoRender(); var el=$('kg-sync-last'); if(el){ var t=0; try{ t=Number(localStorage.getItem('kg_last_sync_v1')||0);  syncCloudRender(); }catch(e){} el.textContent = t? ('最終同期：'+fmtSyncTime(t)) : '最終同期：まだ同期されていません'; } var ee=$('kg-sync-err'); if(ee){ var le=null; try{ le=JSON.parse(localStorage.getItem('kg_last_cloud_err_v1')||'null'); }catch(_){} if(le && /一時停止中/.test(le.m||'') && !(typeof cloudBlocked==='function' && cloudBlocked())){ le=null; try{ localStorage.removeItem('kg_last_cloud_err_v1'); }catch(_){} } var up=unsentParts(); ee.textContent = ((le && le.m)? ('直近の同期エラー：'+le.m+'（'+fmtSyncTime(le.t)+'）') : '') + (up.length? ((le&&le.m)?' ／ ':'')+'未送信：'+up.join('・')+'（端末に保持中、復帰後に自動送信）' : ''); } }
  var syncCloudBusy=false;
  async function syncCloudRender(forceFetch){
    var el=$('kg-sync-cloud'); if(!el) return;
    if(!(member&&memberReady) && !(user&&initialized)){ el.textContent=''; return; }
    var dlgOpen=!!(dialog && (dialog.open || (dialog.hasAttribute && dialog.hasAttribute('open'))));
    if(!dlgOpen && !forceFetch) return;
    if(syncCloudBusy) return; syncCloudBusy=true;
    try{
      var parts2=[], ud=null, upd=null;
      if(member&&memberReady){
        if(forceFetch){ try{ docCacheDrop('m:'+member.acct); }catch(_){} }
        var d=await memberDoc(member.acct);
        if(d){ parts2.push('お気に入り '+((d.events||[]).length)+'件'); parts2.push('推し '+((d.artists||[]).length)+'件'); ud=d.userdata||null; upd=d.udUpdatedAt||d.updatedAt||null; }
      } else {
        ud=await udGoogleGet(user.id);
      }
      ud=ud||{};
      var f=ud.follows||{};
      var pc=0; if(ud.plans&&Array.isArray(ud.plans.patterns)) ud.plans.patterns.forEach(function(p){ pc+=((p&&p.ids)||[]).length; });
      parts2.push('行きたい '+((ud.want||[]).length)+'件');
      parts2.push('気になる '+((ud.interest||[]).length)+'件');
      parts2.push('フォロー '+(((f.venues||[]).length)+((f.organizers||[]).length))+'件');
      parts2.push('マイリスト '+((ud.lists||[]).length)+'件');
      parts2.push('回しプラン '+pc+'件');
      parts2.push('カレンダー '+((ud.cals||[]).length)+'件');
      parts2.push('キーワード '+((ud.words||[]).length)+'件');
      var tx='クラウド保存：'+parts2.join('・');
      if(upd){ var dt=new Date(upd); tx+='（最終保存 '+(dt.getMonth()+1)+'/'+dt.getDate()+' '+('0'+dt.getHours()).slice(-2)+':'+('0'+dt.getMinutes()).slice(-2)+'）'; }
      el.textContent=tx;
    }catch(e){ el.textContent='クラウドの保存内容を確認できませんでした。'; }
    finally{ syncCloudBusy=false; }
  }
  function inAppBrowser(){ var ua=navigator.userAgent||''; if(/Twitter|Line\/|Instagram|FBAN|FBAV|FB_IAB|; wv\)/.test(ua)) return true; if(/(iPhone|iPad|iPod)/.test(ua) && !/Safari/.test(ua)) return true; return false; }
  function showModal() { if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open',''); } syncPanelRender(); refreshBindBlock(); var wv=$('kg-webview-warn'); if(wv){ wv.hidden=!inAppBrowser(); var op=$('kg-webview-open'); if(op){ if(/Android/.test(navigator.userAgent||'')){ op.hidden=false; op.href='intent://'+location.host+location.pathname+'#Intent;scheme=https;end'; } else { op.hidden=true; } } } if(retryMemberBoot && !member){ try{ retryMemberBoot(); }catch(_){} } }
  $('kg-account-open').onclick = showModal;
  $('kg-webview-copy').onclick=function(){ var u=location.href; if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(u).then(function(){ text('URLをコピーしました。通常のブラウザに貼って開いてください。'); }, function(){ text('コピーできませんでした。アドレスバーのURLをコピーしてください。'); }); } };
  $('kg-account-close').onclick = function () { if (dialog.close) dialog.close(); else dialog.removeAttribute('open'); };
  function parts(off, login, logged, choice) { $('kg-account-off').hidden=!off; $('kg-login-form').hidden=!login; $('kg-account-user').hidden=!logged; $('kg-account-choice').hidden=!choice; }
  /* 同期待ち行列: 主軸用（kg_account_pending_v1_）と保険（Firestore）用を分ける。
     主軸の成功が利用者への「同期済み」。保険側は専用行列で静かに追いつく */
  function queueKey(uid) { return 'kg_account_pending_v1_' + uid; }
  function queueRead(uid) { try { var x=JSON.parse(localStorage.getItem(queueKey(uid))||'[]'); return Array.isArray(x)?x:[]; } catch(e) { return []; } }
  function safeSet(k,v){ try{ localStorage.setItem(k,v); return true; }catch(e){} try{ localStorage.removeItem('kg_slim_events_v1'); }catch(e){} try{ localStorage.setItem(k,v); return true; }catch(e){} return false; }
  function queueWrite(uid,q) { safeSet(queueKey(uid),JSON.stringify(q)); }
  function enqueue(uid, ops) { var q=queueRead(uid); queueWrite(uid,q.concat(ops)); }
  function fsQueueKey(uid) { return 'kg_account_pending_fs_v1_' + uid; }
  function fsQueueRead(uid) { try { var x=JSON.parse(localStorage.getItem(fsQueueKey(uid))||'[]'); return Array.isArray(x)?x:[]; } catch(e) { return []; } }
  function fsQueueWrite(uid,q) { safeSet(fsQueueKey(uid),JSON.stringify(q.slice(-500))); }
  function fsEnqueue(uid, ops) { var q=fsQueueRead(uid); fsQueueWrite(uid,q.concat(ops)); }
  function sameUser(uid,g) { return !!user && user.id===uid && generation===g; }
  /* ===== 削除墓標（v1103、Kota報告 2026-12-17「お気に入りの解除が戻される」） =====
     和集合マージだけでは、解除・削除した項目が古いクラウド値や別端末の
     古い端末値から復活する。項目ごとに {d:削除時刻, a:再追加時刻} を持ち、
     d>a の項目はマージ結果から外す。再追加は a を更新するので正しく戻る。
     墓標は userdata の del 欄で同期する（推し・お気に入りも同じ欄）。
     削除・追加の検知は、前回読み取り時の項目一覧（スナップショット）と
     現在の差分で行う。初回はスナップショットを作るだけで墓標は作らない
     （過去の削除は判定できないため。もう一度解除すれば墓標が付く） */
  /* kg-del-begin */
  var DEL_KEY='kg_del_tomb_v1', DEL_SNAP='kg_del_snap_v1';
  function delLoad(){ try{ var m=JSON.parse(localStorage.getItem(DEL_KEY)||'null'); return (m && typeof m==='object' && !Array.isArray(m))? m : {}; }catch(e){ return {}; } }
  function delSave(m){ try{ localStorage.setItem(DEL_KEY, JSON.stringify(m)); }catch(e){} }
  function delEntry(map,scope,key){ var sc=map&&map[scope]; var e=sc? sc[String(key)] : null; return (e && typeof e==='object')? e : null; }
  function delIs(map,scope,key){ var e=delEntry(map,scope,key); return !!(e && (Number(e.d)||0)>(Number(e.a)||0)); }
  function delFilter(map,scope,arr){ return (arr||[]).filter(function(v){ return !delIs(map,scope,v); }); }
  function delMergeMaps(a,b){
    var out={}, cutoff=Date.now()-180*24*60*60*1000;
    [a,b].forEach(function(m){
      if(!m || typeof m!=='object') return;
      Object.keys(m).forEach(function(scope){
        var sc=m[scope]; if(!sc || typeof sc!=='object') return;
        if(!out[scope]) out[scope]={};
        Object.keys(sc).forEach(function(k){
          var e=sc[k]; if(!e || typeof e!=='object') return;
          var cur=out[scope][k]||{d:0,a:0};
          cur.d=Math.max(cur.d, Number(e.d)||0);
          cur.a=Math.max(cur.a, Number(e.a)||0);
          out[scope][k]=cur;
        });
      });
    });
    Object.keys(out).forEach(function(scope){
      Object.keys(out[scope]).forEach(function(k){
        var e=out[scope][k];
        if(Math.max(e.d,e.a)<cutoff) delete out[scope][k];
      });
      if(!Object.keys(out[scope]).length) delete out[scope];
    });
    return out;
  }
  function delExtract(ud,fav){
    var out={};
    function put(scope,arr){ out[scope]=(arr||[]).map(String); }
    put('favEvent', fav&&fav.event); put('favArtist', fav&&fav.artist);
    if(!ud) return out;
    put('want', ud.want); put('interest', ud.interest);
    put('followVenue', (ud.follows||{}).venues); put('followOrg', (ud.follows||{}).organizers);
    var listIds=[], listItems=[];
    (ud.lists||[]).forEach(function(row){ if(!row||typeof row.id!=='string')return; listIds.push(row.id);
      ['events','artists','venues','organizers'].forEach(function(k){ (row[k]||[]).forEach(function(v){ listItems.push(row.id+'|'+k+'|'+v); }); }); });
    put('list', listIds); put('listItem', listItems);
    var planIds=[], planItems=[];
    ((ud.plans&&ud.plans.patterns)||[]).forEach(function(row){ if(!row||row.id==null)return; planIds.push(String(row.id));
      (row.ids||[]).forEach(function(v){ planItems.push(String(row.id)+'|'+v); }); });
    put('plan', planIds); put('planItem', planItems);
    put('word', (ud.words||[]).filter(function(x){return x&&x.w;}).map(function(x){return x.w;}));
    put('wordOn', (ud.words||[]).filter(function(x){return x&&x.w&&x.on!==false;}).map(function(x){return x.w;}));
    put('snippet', (ud.snippets||[]).filter(function(x){return x&&x.t;}).map(function(x){return x.t;}));
    put('mytt', (ud.mytt||[]).filter(function(x){return x&&x.key;}).map(function(x){return x.key;}));
    put('myttpin', ud.myttpins); put('ttf', ud.ttf);
    put('profile', (ud.profiles||[]).filter(function(x){return x&&x.name;}).map(function(x){return x.name;}));
    var aliasItems=[];
    if(ud.aliases && typeof ud.aliases==='object') Object.keys(ud.aliases).forEach(function(n){ (ud.aliases[n]||[]).forEach(function(w){ aliasItems.push(n+'|'+w); }); });
    put('alias', aliasItems);
    put('heat', Object.keys(ud.heat||{}));
    put('memo', Object.keys(ud.memos||{}));
    put('intakeq', Object.keys(ud.intakeq||{}));
    put('showEnded', ud.showEnded? ['1'] : []);
    return out;
  }
  function delSnapLoad(){ try{ var m=JSON.parse(localStorage.getItem(DEL_SNAP)||'null'); return (m && typeof m==='object' && !Array.isArray(m))? m : null; }catch(e){ return null; } }
  function delSnapSave(snap){ try{ localStorage.setItem(DEL_SNAP, JSON.stringify(snap)); }catch(e){} }
  function delSnapSame(a,b){
    if(!a || !b) return false;
    var keys={}; Object.keys(a).forEach(function(k){keys[k]=1;}); Object.keys(b).forEach(function(k){keys[k]=1;});
    return Object.keys(keys).every(function(scope){
      var sa=new Set((a[scope]||[]).map(String)), sb=new Set((b[scope]||[]).map(String));
      if(sa.size!==sb.size) return false;
      var same=true; sa.forEach(function(k){ if(!sb.has(k)) same=false; });
      return same;
    });
  }
  function delSnapSaveIfChanged(snap, prev){
    var old=(prev===undefined)?delSnapLoad():prev;
    if(old && delSnapSame(old,snap)) return false;
    delSnapSave(snap); return true;
  }
  function delSnapSync(ud,fav){ delSnapSaveIfChanged(delExtract(ud,fav)); }
  function delSnapSyncFav(fav){
    var snap=delSnapLoad(); if(!snap) return;
    var ex=delExtract(null,fav);
    var next=Object.assign({},snap,{favEvent:ex.favEvent,favArtist:ex.favArtist});
    delSnapSaveIfChanged(next,snap);
  }
  function delScan(ud,fav){
    var map=delLoad(), cur=delExtract(ud,fav), snap=delSnapLoad();
    if(!snap){ delSnapSave(cur); return map; }
    var now=Date.now(), changed=false;
    Object.keys(cur).forEach(function(scope){
      var before=new Set((snap[scope]||[]).map(String)), after=new Set(cur[scope]);
      before.forEach(function(k){ if(!after.has(k)){ if(!map[scope]) map[scope]={}; var e=map[scope][k]||{d:0,a:0}; if(now>e.d){ e.d=now; map[scope][k]=e; changed=true; } } });
      after.forEach(function(k){ if(!before.has(k)){ if(!map[scope]) map[scope]={}; var e=map[scope][k]||{d:0,a:0}; if(now>e.a){ e.a=now; map[scope][k]=e; changed=true; } } });
    });
    if(changed) delSave(map);
    delSnapSaveIfChanged(cur,snap);
    return map;
  }
  function delFilterFav(map,data){
    return {event:delFilter(map,'favEvent',(data&&data.event)||[]), artist:delFilter(map,'favArtist',(data&&data.artist)||[])};
  }
  /* kg-del-end */
  /* クラウド由来の置き換えで入った推し・お気に入りを、削除検知の
     スナップショットへ反映する（後で解除したときに墓標が付くように） */
  if(bridge && bridge.replace && !bridge._kgDelWrapped){
    var _origReplace=bridge.replace;
    bridge.replace=function(data){ _origReplace(data); try{ delSnapSyncFav(data); }catch(e){} };
    bridge._kgDelWrapped=true;
  }
  /* 墓標に当たる推し・お気に入りを端末から外し、クラウド側の削除も送る */
  function applyFavTombstones(map){
    if(!bridge) return false;
    var cur=bridge.read(), next=delFilterFav(map,cur);
    if(next.event.length===cur.event.length && next.artist.length===cur.artist.length) return false;
    bridge.replace(next);
    var ops=[];
    ['event','artist'].forEach(function(k){ var keep=new Set(next[k].map(String)); cur[k].forEach(function(v){ if(!keep.has(String(v))) ops.push({op:'delete',kind:k,value:String(v)}); }); });
    if(member && memberReady && !(user && initialized)){ scheduleMemberPush(); return true; }
    var uid=user? user.id : null;
    if(!uid){ try{ uid=localStorage.getItem(currentMarker); }catch(_){} }
    if(uid && ops.length){ try{ enqueue(uid,ops); fsEnqueue(uid,ops); }catch(e){} if(user && initialized) flush(uid,generation).then(function(){ fsDrain(uid); }); }
    return true;
  }

  function favoriteId(kind,value) {
    var bytes=new TextEncoder().encode(kind+':'+value), binary='';
    bytes.forEach(function(b){binary+=String.fromCharCode(b);});
    return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  /* 通信のタイムアウト（v53）: オフライン等で Promise が永遠に戻らないと
     同期全体が無言で止まるため、15秒で失敗として扱う */
  function fsTimeout(p, label) {
    return Promise.race([p, new Promise(function (_, rej) {
      setTimeout(function () { var e = new Error(label || '通信がタイムアウトしました'); e.code = 'kg-timeout'; rej(e); }, 15000);
    })]);
  }
  /* クラウド同期の自動停止（v110）: 接続できない状態で自動リトライを繰り返すと
     端末に負荷がかかり続けるため、2回連続で失敗したらそのセッションでは30分間、
     自動のクラウド通信を止める。手動の操作は止めない。成功したら即解除する */
  var cloudFails=0, cloudDownUntil=0, cloudRecoverTimer=null;
  try{ cloudDownUntil=+sessionStorage.getItem('kg_cloud_down_until')||0; }catch(e){}
  function cloudBlocked(){ return Date.now()<cloudDownUntil; }
  /* v1085: 一時停止中のエラー自体を失敗として数えると、定期再試行のたびに
     停止期限が延び続け、自動復帰しなかった（Kota報告 2026-12-17）。
     停止中のエラーは数えず・直近エラーも上書きしない。停止は2分までとし、
     期限が来たら自動で同期を再開する */
  function scheduleCloudRecover(){
    if(cloudRecoverTimer) clearTimeout(cloudRecoverTimer);
    var wait=Math.max(1000, cloudDownUntil-Date.now()+500);
    cloudRecoverTimer=setTimeout(function(){
      cloudRecoverTimer=null; cloudFails=0; cloudDownUntil=0;
      try{ sessionStorage.removeItem('kg_cloud_down_until'); }catch(e){}
      try{ var le=JSON.parse(localStorage.getItem('kg_last_cloud_err_v1')||'null'); if(le && /一時停止中/.test(le.m||'')) localStorage.removeItem('kg_last_cloud_err_v1'); }catch(_){}
      syncPanelRender();
      /* v1086: 復帰時は userdata だけでなく、推し・お気に入りの同期待ち行列と
         会員コード側のお気に入りも送り直す。従来は行列が次の変更・手動同期
         まで残り、停止中に切り替えた分が他端末へ届かないままだった */
      if(user && initialized && typeof flush==='function') flush(user.id, generation).then(function(){ fsDrain(user.id); });
      if(member && memberReady && typeof memberPushFavorites==='function') memberPushFavorites(member.acct).catch(function(){});
      if(typeof udPushNow==='function') udPushNow(true);
      if(typeof udPullMerge==='function') udPullMerge();
    }, wait);
  }
  /* 同期エラーの表示（2026-12-31 Kota報告「たまに同期エラー吐き出します」）:
     一時的な通信失敗は自動再送で回復するので、そのたびにエラー表示を
     出さない。3回連続で失敗した時と、再送では直らない種類（破損・上限・
     認証）の時だけ、理由つきで記録して表示する。未送信分は端末に保持され
     パネルの「未送信」表示で分かる */
  function syncErrTransient(err){
    if(!err) return true;
    var c=String(err.code||''), m=String(err.message||'');
    if(c==='kg-corrupt'||c==='kg-too-large'||c==='kg-no-endpoint'||c==='kg-no-backend') return false;
    if(/invalid token|token required|uid mismatch|bad key|value too large|ログイン情報が確認できません/.test(m)) return false;
    return true;
  }
  function syncErrLabel(err){
    var c=String((err&&err.code)||''), m=String((err&&err.message)||'');
    if(c==='kg-corrupt'||/corrupt/.test(m)) return 'クラウド側データが壊れている疑いのため上書きを止めています（端末内データは保持）';
    if(c==='kg-too-large'||/value too large/.test(m)) return '端末データが大きすぎて同期できません（端末内には保存済み）';
    if(/invalid token|token required|uid mismatch|ログイン情報が確認できません/.test(m)) return 'ログイン情報を確認できません（再ログインで直ることがあります）';
    if(c==='kg-network'||/Failed to fetch|NetworkError|Load failed/i.test(m)) return '通信できません（復帰後に自動送信）';
    if(c==='kg-timeout'||/タイムアウト/.test(m)) return '同期がタイムアウトしました（自動で再送）';
    if(c==='kg-busy'||/Lock|ロック|混雑/.test(m)) return '同期先が混雑しています（自動で再送）';
    if(c==='kg-bad-response') return '同期先の応答を確認できません（自動で再送）';
    return (m||c||'同期に失敗しました').slice(0,120);
  }
  function noteCloudFail(err){
    if(err && err.code==='kg-cloud-down') return;
    cloudFails++;
    if(err && (err.message||err.code) && (!syncErrTransient(err) || cloudFails>=3)){ try{ localStorage.setItem('kg_last_cloud_err_v1', JSON.stringify({m:syncErrLabel(err), t:Date.now()})); }catch(_){} syncPanelRender(); }
    if(cloudFails>=4 && !cloudBlocked()){ cloudDownUntil=Date.now()+2*60*1000; try{ sessionStorage.setItem('kg_cloud_down_until', String(cloudDownUntil)); }catch(e){} scheduleCloudRecover(); }
  }
  function noteCloudOk(){ cloudFails=0; try{ localStorage.removeItem('kg_last_cloud_err_v1'); }catch(_){} if(cloudDownUntil){ cloudDownUntil=0; try{ sessionStorage.removeItem('kg_cloud_down_until'); }catch(e){} } if(cloudRecoverTimer){ clearTimeout(cloudRecoverTimer); cloudRecoverTimer=null; } }
  if(cloudBlocked()) scheduleCloudRecover();
  /* ================= 保険側: Firestore ================= */
  async function fsApplyOps(uid, readFn, writeFn) {
    var q=readFn(uid);
    while(q.length) {
      var x=q[0];
      var ref=client.doc(client.db,'users',uid,'favorites',favoriteId(x.kind,x.value));
      if(x.op==='add') await fsTimeout(client.setDoc(ref,{kind:x.kind,item_id:x.value}), '同期がタイムアウトしました');
      else await fsTimeout(client.deleteDoc(ref), '同期がタイムアウトしました');
      // 読み出し中に追加された操作を失わない
      var now=readFn(uid); now.shift(); writeFn(uid,now); q=now;
    }
    return true;
  }
  var fsDraining=false;
  async function fsDrain(uid) {
    if(!client || fsDraining) return;
    if(!fsQueueRead(uid).length) return;
    fsDraining=true;
    try { await fsApplyOps(uid, fsQueueRead, fsQueueWrite); } catch(e) { /* 保険側の失敗は静かに残す */ }
    finally { fsDraining=false; }
  }
  async function fsPull(uid) {
    var data={event:[],artist:[]}, last=null, pageSize=500;
    var pages=0;
    while(true) {
      if(++pages>20) throw new Error('読み込み件数が上限を超えました');
      var col=client.collection(client.db,'users',uid,'favorites');
      var q=last ? client.query(col,client.orderBy(client.documentId()),client.startAfter(last),client.limit(pageSize)) : client.query(col,client.orderBy(client.documentId()),client.limit(pageSize));
      var snapshot=await fsTimeout(client.getDocs(q), 'クラウドの読み込みがタイムアウトしました');
      snapshot.docs.forEach(function(doc){var x=doc.data();if(data[x.kind] && typeof x.item_id==='string')data[x.kind].push(x.item_id);});
      if(snapshot.docs.length<pageSize)break;
      last=snapshot.docs[snapshot.docs.length-1];
    }
    return data;
  }
  /* ================= 主軸: アカウント用シート（Apps Script 経由） ================= */
  var SYNC_URL = (cfg.syncEndpoint || '').trim();
  function syncReady(){ return !!SYNC_URL; }
  /* 入口は同時リクエストを1本の行列で捌くため、この端末からの
     呼び出しは1件ずつ順番に送る（v153）。自分のリクエスト同士が
     入口で競合して制限時間を超える失敗を防ぐ */
  var kvChain=Promise.resolve();
  function kvChainRun(body){
    var run=kvChain.then(function(){ return kvCallInner(body); });
    kvChain=run.then(function(){}, function(){});
    return run;
  }
  async function kvCall(body){
    try {
      return await kvChainRun(body);
    } catch(e) {
      /* 入口が invalid token を返したら、トークンを強制更新して1回だけ
         やり直す（v244）。端末側のキャッシュ失効や時計ずれで古いトークン
         を掴んだ場合、セッション自体は生きているのに同期エラーになって
         いた。更新しても駄目なら本物の認証エラーとしてそのまま返す */
      if(e && e.message==='invalid token' && body && body.token){
        var nt=await idToken(true);
        if(nt){ body.token=nt; return await kvChainRun(body); }
      }
      throw e;
    }
  }
  async function kvCallInner(body) {
    if(!SYNC_URL){ var e0=new Error('同期の接続先が未設定です'); e0.code='kg-no-endpoint'; throw e0; }
    // 入口側が混んでいる（ロック待ち）・一時的に遅い場合は、間隔をあけて
    // 最大3回まで試す。恒常的な失敗は最後のエラーをそのまま投げる。
    // v1326: 多端末同時ロック競合時の再衝突を避けるためランダムジッターを付与
    var waits=[0, 3000, 8000, 15000], lastErr=null; // v1162: ロック混雑は未適用なので間隔をあけて再試行
    for(var ai=0; ai<waits.length; ai++){
      if(waits[ai]) await new Promise(function(r){ setTimeout(r, waits[ai] + Math.floor(Math.random()*1500)); });
      try {
        var ctl=(typeof AbortController!=='undefined')? new AbortController() : null;
        var p=(async function(){
          var res;
          try{ res=await fetch(SYNC_URL, {method:'POST', headers:{'Content-Type':'text/plain'}, body:JSON.stringify(body), signal:ctl? ctl.signal : undefined}); }
          catch(fe){ if(fe && fe.name==='AbortError'){ var ae=new Error('同期がタイムアウトしました'); ae.code='kg-timeout'; throw ae; } var ne=new Error('通信できません'); ne.code='kg-network'; throw ne; }
          var j=null; try{ j=await res.json(); }catch(_){}
          /* 応答がJSONでない（GASのHTMLエラーページ・部分応答等）は
             「HTTP 200」等の分からない表示にせず、一時障害として再送する。
             壊れた応答を成功・空データと誤認して上書きする経路を作らない */
          if(!j || typeof j!=='object'){ var be=new Error('同期先の応答を確認できません'); be.code='kg-bad-response'; throw be; }
          if(!j.ok){ var e=new Error(j.error||('HTTP '+res.status)); e.code=j.code||'kg-sync'; if(/Lock|ロックのタイムアウト|混雑のため未適用/.test(e.message)) e.code='kg-busy'; if(/corrupt/i.test(e.message)) e.code='kg-corrupt'; if(/value too large/.test(e.message)) e.code='kg-too-large'; throw e; }
          return j;
        })();
        return await Promise.race([p, new Promise(function(_, rej){ setTimeout(function(){ if(ctl){ try{ ctl.abort(); }catch(_){} } var e=new Error('同期がタイムアウトしました'); e.code='kg-timeout'; rej(e); }, 30000); })]);
      } catch(e) {
        lastErr=e;
        var retryable = e && (e.code==='kg-busy' || e.code==='kg-timeout' || e.code==='kg-network' || e.code==='kg-bad-response' || /^HTTP 5/.test(e.message||''));
        if(!retryable) throw e;
      }
    }
    throw lastErr;
  }
  async function kvGet(key, token){ var body={op:'get', key:key}; if(token) body.token=token; var j=await kvCall(body); return j.found ? j.value : null; }
  async function kvSet(key, value, token){ var body={op:'set', key:key, value:value}; if(token) body.token=token; await kvCall(body); }
  async function kvMerge(key, fields, token){ var body={op:'merge', key:key, value:fields}; if(token) body.token=token; await kvCall(body); }
  async function kvDel(key, token){ var body={op:'del', key:key}; if(token) body.token=token; await kvCall(body); }
  /* ストア（v253）: 管理者が公開したタブの一覧は誰でも読める。
     書き換えは入口側で管理者の Google ログインかどうかを照合する */
  window.kgAcctCall = kvCall;
  window.kgTabStore = {
    get: async function(){ var j=await kvCall({op:'storeget'}); window.kgTabStoreFollows=(j && j.follows) || {}; return (j && j.found && j.value && Array.isArray(j.value.tabs)) ? j.value.tabs : []; },
    set: async function(tabs){ var t=await idToken(); if(!t) throw new Error('not signed in'); await kvCall({op:'storeset', token:t, value:{tabs:tabs}}); },
    /* 一般公開とフォロー（2026-12-10）: ログイン中の利用者が自分のタブだけを
       公開・取り消しでき、他人のタブをフォロー登録できる（入口側で所有者照合） */
    signedIn: function(){ return !!fbUser; },
    ownerHash: async function(){ return fbUser ? await sha256hex('kg-store-owner:' + fbUser.uid) : null; },
    publish: async function(entry){ var t=await idToken(); if(!t) throw new Error('not signed in'); var j=await kvCall({op:'storepub', token:t, entry:entry}); if(!j || !j.ok) throw new Error((j && j.error) || 'publish failed'); return j.entry || entry; },
    unpublish: async function(id){ var t=await idToken(); if(!t) throw new Error('not signed in'); var j=await kvCall({op:'storeunpub', token:t, id:id}); if(!j || !j.ok) throw new Error((j && j.error) || 'unpublish failed'); },
    follow: async function(id, on){ var t=await idToken(); if(!t) throw new Error('not signed in'); var j=await kvCall({op:'storefollow', token:t, id:id, on:!!on}); if(!j || !j.ok) throw new Error((j && j.error) || 'follow failed'); return (typeof j.count==='number') ? j.count : null; }
  };
  /* アカウント文書の短期キャッシュ（v156）: ログイン直後は同じ文書
     （m:/g:）を お気に入り取得・userdata取得・書き戻し判定で何度も読む。
     入口は全リクエスト直列＋ロックで1回が重いため、30秒以内の再読は
     通信せず、書き込みはキャッシュへも反映して整合を保つ */
  var docCache={};
  function docCacheGet(key){ var c=docCache[key]; return (c && (Date.now()-c.at)<120000) ? c.value : undefined; }
  function docCachePut(key, v){ docCache[key]={value:v, at:Date.now()}; }
  function docCacheMerge(key, fields){ var c=docCache[key]; if(c && c.value && typeof c.value==='object'){ Object.keys(fields).forEach(function(k){ c.value[k]=fields[k]; }); c.at=Date.now(); } }
  function docCacheDrop(key){ delete docCache[key]; }
  async function idToken(force){
    if(!fbUser) return null;
    if(force){ try{ var tf=await fbUser.getIdToken(true); if(tf) return tf; }catch(_){} }
    try{ var t=await fbUser.getIdToken(); if(t) return t; }catch(_){}
    /* キャッシュ側のトークンが失効・破損していても、更新トークンが生きて
       いれば強制更新で取り直せる（v241、Kota指摘「トークン失ってる」対策）。
       ここで null を返すと同期全体が「ログイン情報が確認できませんでした」
       で止まるため、1回だけ強制更新を試す */
    try{ return await fbUser.getIdToken(true); }catch(_){ return null; }
  }
  async function googleKeyOf(uid){ return 'g:' + await sha256hex('kg-google:' + uid); }
  /* ================= 振り分け（主軸→保険） ================= */
  async function flush(uid,g) {
    if (running) return false;
    if (syncSuspended()) return false;
    running=true;
    try {
      if(queueRead(uid).length) {
        if(syncReady()) {
          var token=await idToken(); if(!token) throw new Error('ログイン情報が確認できませんでした');
          var key=await googleKeyOf(uid);
          var q=queueRead(uid);
          await kvCall({op:'favops', key:key, token:token, ops:q});
          docCacheDrop(key);
          // 送信中に追加された操作を失わない: 送った分だけ先頭から落とす
          var now=queueRead(uid); now.splice(0,q.length); queueWrite(uid,now);
        } else if(client) {
          await fsApplyOps(uid, queueRead, queueWrite);
        } else {
          return false;
        }
      }
      return sameUser(uid,g) && !queueRead(uid).length;
    } catch(e) { noteCloudFail(e); text('同期できていません。端末内には保存済みです。通信を確認して「クラウドから再読み込み」を押してください。');
      /* 2026-12-31: 推し・お気に入りの同期待ち行列も、失敗したら間隔を
         空けて自動再送する（従来は次の変更・手動・復帰まで残った）。
         行列は端末に保持され、成功するまで消えない */
      if(queueRead(uid).length && user && user.id===uid && initialized && !syncSuspended()){
        var frn=(flush.retryN||0); flush.retryN=frn+1;
        if(flush.retryT) clearTimeout(flush.retryT);
        flush.retryT=setTimeout(function(){ flush.retryT=null; if(user && user.id===uid && initialized) flush(uid,generation).then(function(ok){ if(ok){ flush.retryN=0; fsDrain(uid); } }); }, [12000,30000,60000,120000,300000][Math.min(frn,4)]);
      }
      return false; }
    finally { running=false; }
  }
  /* ログイン直後の初期化が一時的な失敗（通信の競合・トークンの取り直し・
     別処理の送信中）で止まると、initialized が立たず、その後の同期が全部
     静かに止まっていた（v241で自己回復化）。送信中なら終わるまで待って
     から送り、初期化に失敗したら間隔をあけて自動でやり直す */
  async function flushWait(uid,g){
    for(var i=0;i<70 && running;i++){ await new Promise(function(r){ setTimeout(r,500); }); }
    return flush(uid,g);
  }
  var initRetryCount=0, initRetryTimer=null;
  function scheduleInitRetry(uid,g,fn){
    if(initialized || !sameUser(uid,g)) return;
    if(initRetryCount>=6) return;
    initRetryCount++;
    if(initRetryTimer) clearTimeout(initRetryTimer);
    var delays=[8000,20000,40000,60000,90000,120000];
    initRetryTimer=setTimeout(function(){ if(!initialized && sameUser(uid,g) && !syncSuspended()) fn(); }, delays[Math.min(initRetryCount-1,5)]);
  }
  async function pull(uid) {
    var sheetErr=null;
    if(cloudBlocked()){ var be=new Error('クラウド同期は一時停止中です'); be.code='kg-cloud-down'; throw be; }
    if(syncReady()) {
      try {
        var token=await idToken(); if(!token) throw new Error('ログイン情報が確認できませんでした');
        var gk=await googleKeyOf(uid);
        var v=docCacheGet(gk);
        if(v===undefined){ v=await kvGet(gk, token); docCachePut(gk, v); }
        noteCloudOk();
        var f=(v && v.favorites) || {};
        return {event:Array.isArray(f.event)?f.event:[], artist:Array.isArray(f.artist)?f.artist:[]};
      } catch(e) { if(!client) throw e; sheetErr=e; /* 保険から読む */ }
    }
    try { var data=await fsPull(uid); noteCloudOk(); return data; } catch(e2) { throw sheetErr||e2; }
  }
  /* ログアウト時の端末データ全消去（v155）: 推し・お気に入りだけでなく
     行きたい/気になる/リスト/フォロー/プラン/設定/学習など端末内の
     利用者データをすべて消す。消し漏れがあると次の利用者に残り、
     再ログイン時の復元と区別もつかなくなる */
  function wipeLocalUserData(){
    try{
      Object.keys(UD_KEYS).forEach(function(k){ localStorage.removeItem(UD_KEYS[k]); });
      Object.keys(LOCALCFG_KEYS).forEach(function(k){ localStorage.removeItem(LOCALCFG_KEYS[k]); });
      localStorage.removeItem(LOCALCFG_META);
      localStorage.removeItem(bridge.keys.event); localStorage.removeItem(bridge.keys.artist);
      localStorage.removeItem(DEL_KEY); localStorage.removeItem(DEL_SNAP);
      localStorage.removeItem('kg_member_session_v2'); localStorage.removeItem('kg_member_selected_v2');
      localStorage.removeItem('kg_member_code_v1'); localStorage.removeItem('kg_member_selected_v1');
      try{ memberCookieWrite(null); }catch(_){}
      try{ sessionStorage.removeItem('kg_ud_reloaded'); }catch(_){}
    }catch(_){}
  }
  function backendMissing(){ var e=new Error('接続の準備中です'); e.code='kg-no-backend'; return e; }
  async function memberDoc(acct) {
    var ck='m:'+acct, cached=docCacheGet(ck);
    if(cached!==undefined) return cached;
    var sheetErr=null;
    if(syncReady()) { try { var v=await kvGet(ck); docCachePut(ck, v); return v; } catch(e) { if(!client) throw e; sheetErr=e; } }
    if(client) { try { var snap=await fsTimeout(client.getDoc(client.doc(client.db,'memberdata',acct)), 'データの読み込みがタイムアウトしました'); var dv=snap.exists() ? (snap.data()||{}) : null; docCachePut(ck, dv); return dv; } catch(e2) { throw sheetErr||e2; } }
    throw backendMissing();
  }
  async function memberWriteFields(acct, fields) {
    if(syncReady()) {
      await kvMerge('m:'+acct, fields);
      docCacheMerge('m:'+acct, fields);
      if(client) { try { await fsTimeout(client.setDoc(client.doc(client.db,'memberdata',acct), fields, {merge:true}), '同期がタイムアウトしました'); } catch(e) {} }
      return;
    }
    if(client) { await fsTimeout(client.setDoc(client.doc(client.db,'memberdata',acct), fields, {merge:true}), '保存がタイムアウトしました'); return; }
    throw backendMissing();
  }
  var memberFavLastSig='';
  async function memberPushFavorites(acct) {
    var local=bridge.read(); var sig=acct+'|'+JSON.stringify(local.event)+'|'+JSON.stringify(local.artist);
    if(sig===memberFavLastSig) return;
    /* 2026-12-31: 端末の配列で丸ごと上書きすると、他端末で追加された分を
       この端末がまだ受け取っていない場合に消してしまう。書く前に最新の
       クラウド分を読み、墓標を除いた和集合にしてから書く。読めない時は
       上書きせず失敗として再送に回す（端末内は保持） */
    docCacheDrop('m:'+acct);
    var d=await memberDoc(acct);
    var cloud={event:(d&&Array.isArray(d.events))? d.events.map(String) : [], artist:(d&&Array.isArray(d.artists))? d.artists.map(String) : []};
    var merged=delFilterFav(delLoad(), {event:udUnionFav_(local.event, cloud.event), artist:udUnionFav_(local.artist, cloud.artist)});
    if(JSON.stringify(merged.event)!==JSON.stringify(local.event.map(String)) || JSON.stringify(merged.artist)!==JSON.stringify(local.artist.map(String))){
      bridge.replace(merged);
      local=merged; sig=acct+'|'+JSON.stringify(local.event)+'|'+JSON.stringify(local.artist);
    }
    if(d && JSON.stringify(cloud.event)===JSON.stringify(merged.event) && JSON.stringify(cloud.artist)===JSON.stringify(merged.artist)) { memberFavLastSig=sig; markSynced(); return; }
    await memberWriteFields(acct, {events:merged.event, artists:merged.artist, updatedAt:Date.now()});
    memberFavLastSig=sig; markSynced();
  }
  function udUnionFav_(a,b){ var seen={}, out=[]; (a||[]).concat(b||[]).forEach(function(v){ var k=String(v); if(!seen[k]){ seen[k]=1; out.push(k); } }); return out; }
  async function memberSetMeta(acct, fields) { await memberWriteFields(acct, fields); }
  function idxCollection(prefix){ return prefix==='c:' ? 'codes' : 'recovery'; }
  async function idxGet(prefix, hash) {
    var sheetErr=null;
    if(syncReady()) { try { var v=await kvGet(prefix+hash); return v ? (v.acct||null) : null; } catch(e) { if(!client) throw e; sheetErr=e; } }
    if(client) { try { var snap=await fsTimeout(client.getDoc(client.doc(client.db, idxCollection(prefix), hash)), '読み込みがタイムアウトしました'); return snap.exists() ? ((snap.data()||{}).acct||null) : null; } catch(e2) { throw sheetErr||e2; } }
    return null;
  }
  async function idxSet(prefix, hash, acct) {
    if(syncReady()) {
      await kvSet(prefix+hash, {acct:acct});
      if(client) { try { await fsTimeout(client.setDoc(client.doc(client.db, idxCollection(prefix), hash), {acct:acct}), '保存がタイムアウトしました'); } catch(e) {} }
      return;
    }
    if(client) { await fsTimeout(client.setDoc(client.doc(client.db, idxCollection(prefix), hash), {acct:acct}), '保存がタイムアウトしました'); return; }
    throw backendMissing();
  }
  async function idxDel(prefix, hash) {
    try { if(syncReady()) await kvDel(prefix+hash); } catch(e) {}
    try { if(client) await fsTimeout(client.deleteDoc(client.doc(client.db, idxCollection(prefix), hash)), '削除がタイムアウトしました'); } catch(e) {}
  }
  /* 紐づけ索引は r: 前置を使う: 入口（Apps Script）はキー前置が許可制で
     新しい前置 b: は bad key で弾かれた（2026-11-25 実測）。質問と回答の
     復旧を廃したため、その索引 r: を紐づけ用に転用する（値の形は同じ {acct}、
     ハッシュの元情報が違うため衝突しない） */
  /* 本人確認専用の Google サインイン（Kota決定 2026-11-25、v158）:
     会員コードの発行・再発行・アカウント切り替えのときだけ使う。
     通常のログイン状態には触れないよう、分離した認証インスタンスで
     ポップアップを開き、uid のハッシュだけを返して即サインアウトする。
     実機でリダイレクト方式は完走しなかったため、ポップアップのみ */
  async function googleVerify(){
    if(inAppBrowser()) throw new Error('アプリ内ブラウザではGoogle本人確認ができません。通常のブラウザ（Safari／Chrome）で開き直してください');
    if(!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) throw new Error('本人確認の準備ができていません');
    var appMod=await fsTimeout(import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'), '読み込みがタイムアウトしました');
    var authMod=await fsTimeout(import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'), '読み込みがタイムアウトしました');
    var vApp; try{ vApp=appMod.initializeApp(cfg, 'kg-verify'); }catch(e){ vApp=appMod.getApp('kg-verify'); }
    var vAuth=authMod.getAuth(vApp);
    var cred=await authMod.signInWithPopup(vAuth, new authMod.GoogleAuthProvider());
    var uid=cred && cred.user && cred.user.uid;
    if(!uid) throw new Error('Googleアカウントを確認できませんでした');
    var gh=(await googleKeyOf(uid)).slice(2);
    try{ await authMod.signOut(vAuth); }catch(_){}
    return gh;
  }
  /* 新しいコードを発行してアカウントに付け替える（旧コードは無効化） */
  async function issueNewCodeFor(acct){
    var d=await memberDoc(acct);
    var code=newCode(); var ch=await codeHashOf(code);
    await idxSet('c:', ch, acct);
    if(d && d.codeHash && d.codeHash!==ch){ await idxDel('c:', d.codeHash); }
    await memberSetMeta(acct, {codeHash:ch});
    return code;
  }
  /* 紐づけ状態に応じて「Googleアカウントと紐づける」案内の表示を切り替える */
  async function refreshBindBlock(){
    var blk=$('kg-bind-block'); if(!blk) return;
    if(kgIsChildWin()){ blk.hidden=true; return; }
    if(!member || !memberReady){ blk.hidden=true; return; }
    try{ var d=await memberDoc(member.acct); blk.hidden=!!(d && d.googleHash); }
    catch(e){
      blk.hidden=true;
      /* ログイン直後は入口が混み合い、読み取りが失敗することがある。
         隠したままにせず、少し置いて1回だけ再評価する */
      var acct=member.acct;
      setTimeout(function(){ if(member && member.acct===acct && memberReady) refreshBindBlock(); }, 6000);
    }
  }
  async function udGoogleGet(uid) {
    var sheetErr=null;
    if(syncReady()) {
      try { var token=await idToken(); if(token) { var gk2=await googleKeyOf(uid); var v=docCacheGet(gk2); if(v===undefined){ v=await kvGet(gk2, token); docCachePut(gk2, v); } if(v) udNoteBase(gk2, v.udUpdatedAt); return v ? (v.userdata||null) : null; } }
      catch(e) { if(!client) throw e; sheetErr=e; }
    }
    if(client) { try { var snap=await fsTimeout(client.getDoc(client.doc(client.db,'users',uid,'userdata','main')), '読み込みがタイムアウトしました'); return snap.exists() ? ((snap.data()||{}).data||null) : null; } catch(e2) { throw sheetErr||e2; } }
    return null;
  }
  async function udGoogleSet(uid, data) {
    if(syncReady()) {
      var token=await idToken(); if(!token) throw new Error('ログイン情報が確認できませんでした');
      var gk3=await googleKeyOf(uid);
      try {
        await kvMerge(gk3, {userdata:data, udUpdatedAt:Date.now()}, token);
        docCacheMerge(gk3, {userdata:data, udUpdatedAt:Date.now()});
      } catch(e) {
        /* 主軸（シート）が落ちても保険（Firestore）へは書いてから投げる。
           片方でも残れば、次回ログインで引き継げる（v241） */
        if(client) { try { await fsTimeout(client.setDoc(client.doc(client.db,'users',uid,'userdata','main'), {data:data, updatedAt:Date.now()}), '同期がタイムアウトしました'); } catch(e2) {} }
        throw e;
      }
      if(client) { try { await fsTimeout(client.setDoc(client.doc(client.db,'users',uid,'userdata','main'), {data:data, updatedAt:Date.now()}), '同期がタイムアウトしました'); } catch(e) {} }
      return;
    }
    if(client) { await fsTimeout(client.setDoc(client.doc(client.db,'users',uid,'userdata','main'), {data:data, updatedAt:Date.now()}), '同期がタイムアウトしました'); return; }
    throw backendMissing();
  }
  async function setupSession(session) {
    generation++; var g=generation;
    user=session && session.user ? session.user : null; initialized=false;
    initRetryCount=0; if(initRetryTimer){ clearTimeout(initRetryTimer); initRetryTimer=null; }
    if(!user){
      /* v1085: 認証復元の途中の一時的な null で即「ログアウト」表示にしない。
         前回ログインの印がある端末では少し待って確定を待つ（保存直後の
         再読み込み・版切り替えで増えていた、Kota報告 2026-12-17） */
      var hadLogin=false; try{ hadLogin=!(window.kgPreviewPublic && window.kgPreviewPublic()) && !!(localStorage.getItem(currentMarker)||localStorage.getItem('kg_admin_mode_v1')==='1'||localStorage.getItem('kg_member_session_v2')); }catch(_){}
      if(hadLogin && !setupSession.graceDone){
        setupSession.graceDone=true;
        if(!member) text('ログイン状態を確認しています…');
        renderAdmin();
        /* v1124: 復元は端末・回線で数秒〜十数秒かかることがある。8秒で
           「ログインしていません」と確定表示すると、実際は保持されている
           のに再ログインしたように見えた。最大30秒、復元の確定を待つ。
           その間に会員セッションがミラー復元で戻ったらそちらも拾う */
        var graceTries=0;
        var graceTick=function(){
          if(user || member) return;
          graceTries++;
          try{
            if(localStorage.getItem('kg_member_session_v2') && retryMemberBoot){ retryMemberBoot(); }
          }catch(_){}
          if(graceTries<15){ setTimeout(graceTick,2000); return; }
          if(!user && !member){ parts(false,true,false,false); text('ログインしていません。推し・お気に入りは端末内に保存されます。'); renderAdmin(); }
        };
        setTimeout(graceTick,2000);
        return;
      }
      parts(false,true,false,false); if(!member) text('ログインしていません。推し・お気に入りは端末内に保存されます。'); renderAdmin(); return;
    }
    var uid=user.id; $('kg-email-display').textContent='ログイン中：'+(user.email||'アカウント');
    var isAdminAcct=await noteAdminAccount(user);
    if(isAdminAcct){ $('kg-email-display').textContent+='（管理者）'; renderAdmin(); }
    parts(false,false,true,false); renderState();
    if(syncAutoOff()){
      /* 自動同期オフ（Kota要望 v243）: ログインはしても送受信はしない。
         バックアップを取る前など、クラウドを勝手に書き換えられたくない
         場面のため。手動の書き込み/読み込みは同期パネルから実行できる */
      text('自動同期はオフです。この端末のデータは自動では送受信されません。同期パネルの「クラウドへ書き込む」「クラウドから読み込む」は手動で実行できます。');
      syncPanelRender();
      return;
    }
    if (localStorage.getItem(currentMarker)===uid) {
      text('アカウントのデータを確認しています…');
      var initReturning=async function(){
        if(!await flushWait(uid,g)){ scheduleInitRetry(uid,g,initReturning); return; }
        fsDrain(uid);
        try { var cloud=await pull(uid); if(!sameUser(uid,g)) return; cloud=await mergeFavLocal(uid,g,cloud); if(!sameUser(uid,g)) return; bridge.replace(cloud); initialized=true; initRetryCount=0; text('同期済み。'); udPullMerge(); }
        catch(e) { noteCloudFail(e); text('クラウドの読み込みに失敗しました。端末内データは保持されています。'); scheduleInitRetry(uid,g,initReturning); }
      };
      await initReturning();
    } else {
      /* 初回ログインは自動で統合して同期を始める（v151）。選択待ちのまま
         同期が始まらない状態をなくす。統合は和集合で端末データを消さない。
         失敗した時だけ従来の選択肢を出す */
      await applyChoice(true);
      if(!initialized){ choiceMode='google'; parts(false,false,false,true); text('同期方法を選んでください。'); bootChoicePending=true; renderState(); }
    }
  }
  /* 端末のお気に入り・推しをクラウドへ和集合で統合する（v248）。
     ログイン未完了の間に切り替えた分は同期待ち行列に入っておらず、
     そのままクラウドの内容で置き換えると端末側の追加分が消えてしまう
     （2026-11-28、同期不良の期間中の追加フォローが消えた実害を受けて追加）。
     置き換えの前に必ず端末分をクラウドへ足し、足した分は送信まで行う */
  async function mergeFavLocal(uid,g,cloud){
    var local=bridge.read(), operations=[], delMap=delLoad();
    /* v1103: 解除済み（墓標）の項目は、古いクラウド値・古い端末値の
       どちらからも戻さない。クラウドに残っている分は削除も送る */
    ['event','artist'].forEach(function(k){ var scope=(k==='event'?'favEvent':'favArtist');
      cloud[k]=(cloud[k]||[]).filter(function(v){ if(delIs(delMap,scope,v)){ operations.push({op:'delete',kind:k,value:String(v)}); return false; } return true; });
      local[k]=delFilter(delMap,scope,local[k]); });
    ['event','artist'].forEach(function(k){ var present=new Set(cloud[k]); local[k].forEach(function(v){ if(!present.has(v)){ operations.push({op:'add',kind:k,value:String(v)}); present.add(v); } }); cloud[k]=Array.from(present); });
    if(operations.length){ enqueue(uid,operations); fsEnqueue(uid,operations); await flushWait(uid,g); fsDrain(uid); }
    return cloud;
  }
  async function applyChoice(merge) {
    if(!user) return; var uid=user.id,g=generation; text('データを確認しています…');
    try {
      if(!await flushWait(uid,g)){ scheduleInitRetry(uid,g,function(){ if(!initialized) applyChoice(merge); }); return; }
      fsDrain(uid);
      var cloud=await pull(uid); if(!sameUser(uid,g)) return;
      if(merge) {
        var local=bridge.read(), operations=[], delMap2=delLoad();
        cloud=delFilterFav(delMap2,cloud); local=delFilterFav(delMap2,local);
        ['event','artist'].forEach(function(k){ var present=new Set(cloud[k]); local[k].forEach(function(v){if(!present.has(v)){operations.push({op:'add',kind:k,value:v});present.add(v);}}); cloud[k]=Array.from(present); });
        enqueue(uid,operations); fsEnqueue(uid,operations); if(!await flushWait(uid,g)){ scheduleInitRetry(uid,g,function(){ if(!initialized) applyChoice(merge); }); return; } fsDrain(uid);
      }
      if(!sameUser(uid,g)) return;
      bridge.replace(cloud); localStorage.setItem(currentMarker,uid); initialized=true; initRetryCount=0;
      parts(false,false,true,false); text('同期済み。'); udPullMerge();
    } catch(e) { noteCloudFail(e); text('同期に失敗しました。端末内データは保持されています。もう一度お試しください。'); scheduleInitRetry(uid,g,function(){ if(!initialized) applyChoice(merge); }); }
  }
  $('kg-merge').onclick=function(){ bootChoicePending=false; renderState(); if(choiceMode==='member') applyMemberChoice(true); else applyChoice(true); };
  $('kg-use-cloud').onclick=function(){ if(confirm('この端末の推し・お気に入りをアカウントのデータに置き換えます。よろしいですか？')) { bootChoicePending=false; renderState(); if(choiceMode==='member') applyMemberChoice(false); else applyChoice(false); } };
  $('kg-refresh').onclick=function(){ if(!user)return; var uid=user.id,g=generation; withBypass(async function(){ noteCloudOk(); text('同期しています…'); if(!await flushWait(uid,g))return; fsDrain(uid); try{var data=await pull(uid);if(!sameUser(uid,g))return;data=await mergeFavLocal(uid,g,data);if(!sameUser(uid,g))return;bridge.replace(data);initialized=true;localStorage.setItem(currentMarker,uid);text('同期済み。');udPullMerge();}catch(e){noteCloudFail(e);text('同期に失敗しました。端末内のデータは保持されています。');} }); };
  $('kg-sync-now').onclick=async function(){
    var btn=this; btn.disabled=true; manualBypass=true;
    var f0=cloudFails;
    try{
      if(member && memberReady){
        text('同期しています…');
        await memberPushFavorites(member.acct);
        var okUd=await udPushNow(true);
        await udPullMerge();
        if(!okUd || cloudFails>f0){ text('同期に失敗しました。端末内データは保持されています。時間をおいてもう一度お試しください。'); }
        else { markSynced(); text('同期しました（会員コード）。'); }
      } else if(user && initialized){
        text('同期しています…');
        var uid2=user.id,g2=generation;
        if(!await flush(uid2,g2)){ text('同期に失敗しました。端末内のデータは保持されています。'); return; }
        fsDrain(uid2);
        var okUd2=await udPushNow(true);
        await udPullMerge();
        if(!okUd2 || cloudFails>f0){ text('同期に失敗しました。端末内のデータは保持されています。時間をおいてもう一度お試しください。'); }
        else { markSynced(); text('同期しました。'); }
      } else {
        text('ログインが完了してから同期できます。');
      }
    }catch(e){ noteCloudFail(e); text('同期に失敗しました（'+((e&&e.code)||'エラー')+'）。端末内データは保持されています。時間をおいてもう一度お試しください。'); }
    finally{ btn.disabled=false; manualBypass=false; syncPanelRender(); }
  };
  /* ===== 自動同期オフと、手動の書き込み/読み込み（v243、Kota要望） =====
     バックアップを取りたい時など、勝手に同期されて戻せなくなるのを防ぐ。
     オフの間は自動の送信・受信・統合をすべて止め（端末内の変更キューは
     そのまま保持）、同期パネルのボタンからだけ明示的に送受信できる。
     書き込みは送信後にクラウドを読み戻して件数を照合し、一致した時だけ
     「確認済み」と出す */
  var manualBypass=false;
  function syncAutoOff(){ try{ return localStorage.getItem('kg_sync_auto_off_v1')==='1'; }catch(e){ return false; } }
  function syncSuspended(){ return syncAutoOff() && !manualBypass; }
  async function withBypass(fn){ manualBypass=true; try{ return await fn(); } finally{ manualBypass=false; } }
  function syncAutoRender(){
    var cb=$('kg-sync-auto-off'); if(cb) cb.checked=syncAutoOff();
    var nt=$('kg-sync-note'); if(nt) nt.textContent = syncAutoOff() ? '自動同期はオフです。変更は自動で送られません。「クラウドへ書き込む」「クラウドから読み込む」は手動で実行できます。' : '同期は自動で行われます（設定変更時は約1秒後、その他は約45秒ごと・アプリを離れる時）。手動ボタンは、反映を確認したいときやおかしいときの保険です。';
  }
  function resumeAutoSync(){
    if(user && !initialized && fbUser){ setupSession({user:{id:fbUser.uid, email:fbUser.email}}); }
    else if(member && !memberReady){ activateMember(member.acct, member.code||null, true); }
    else { udPullMerge(); }
  }
  $('kg-sync-auto-off').onchange=function(){
    try{ if(this.checked) localStorage.setItem('kg_sync_auto_off_v1','1'); else localStorage.removeItem('kg_sync_auto_off_v1'); }catch(e){}
    syncAutoRender();
    if(this.checked){ text('自動同期を止めました。この端末の変更は、手動で「クラウドへ書き込む」を押すまで送られません。'); }
    else { text('自動同期を再開します。'); resumeAutoSync(); }
  };
  function udCounts(o){
    o=o||{}; var f=o.follows||{}; var pc=0;
    if(o.plans && Array.isArray(o.plans.patterns)) o.plans.patterns.forEach(function(p){ pc+=((p&&p.ids)||[]).length; });
    return [ (o.want||[]).length, (o.interest||[]).length, ((f.venues||[]).length)+((f.organizers||[]).length), (o.lists||[]).length, pc, (o.cals||[]).length, (o.words||[]).length, Object.keys(o.heat||{}).length, Object.keys(o.memos||{}).length, (o.siglog||[]).length, (o.mytt||[]).length ];
  }
  async function manualWrite(){
    if(!(member||user)){ text('ログインしてから実行できます。'); return; }
    var vEl=$('kg-sync-verify');
    await withBypass(async function(){
      noteCloudOk();
      try{
        if(member){
          text('クラウドへ書き込んでいます…');
          await memberPushFavorites(member.acct);
          var dataM=udReadLocal(); if(Object.keys(udCorruptKeys).length){ text('端末内データの一部が壊れているため、クラウドへ書き込みませんでした（クラウド側は上書きしていません）。'); return; }
          await memberSetMeta(member.acct, {userdata:dataM, udUpdatedAt:Date.now()});
          try{ docCacheDrop('m:'+member.acct); }catch(_){}
          var d=await memberDoc(member.acct);
          var localM=bridge.read();
          var okM = !!d && (d.events||[]).length===localM.event.length && (d.artists||[]).length===localM.artist.length && udCounts(d.userdata).join(',')===udCounts(dataM).join(',');
          if(vEl) vEl.textContent = okM ? ('書き込み確認：クラウドと一致しました（お気に入り '+((d.events||[]).length)+'件・推し '+((d.artists||[]).length)+'件）') : '書き込み確認：クラウドと一致しませんでした。時間をおいてもう一度お試しください。';
          if(okM){ markSynced(); text('書き込みが完了し、クラウドで確認できました（会員コード）。'); }
          else { text('書き込みは送りましたが、クラウド側と一致しませんでした。'); }
        } else if(user){
          var uid=user.id, g=generation;
          text('クラウドへ書き込んでいます…');
          if(!await flushWait(uid,g)){ if(vEl) vEl.textContent='書き込み確認：お気に入りの送信が完了しませんでした。'; text('書き込みに失敗しました。端末内データは保持されています。'); return; }
          fsDrain(uid);
          var dataG=udReadLocal(); if(Object.keys(udCorruptKeys).length){ text('端末内データの一部が壊れているため、クラウドへ書き込みませんでした（クラウド側は上書きしていません）。'); return; }
          await udGoogleSet(uid, dataG);
          var token=await idToken(); var gk=await googleKeyOf(uid);
          docCacheDrop(gk);
          var doc=await kvGet(gk, token);
          var fv=(doc&&doc.favorites)||{};
          var ce=Array.isArray(fv.event)?fv.event.length:0, ca=Array.isArray(fv.artist)?fv.artist.length:0;
          var localG=bridge.read();
          var okG = ce===localG.event.length && ca===localG.artist.length && udCounts(doc&&doc.userdata).join(',')===udCounts(dataG).join(',');
          if(vEl) vEl.textContent = okG ? ('書き込み確認：クラウドと一致しました（お気に入り '+ce+'件・推し '+ca+'件）') : ('書き込み確認：クラウドと一致しません（お気に入り 端末'+localG.event.length+'件／クラウド'+ce+'件、推し 端末'+localG.artist.length+'件／クラウド'+ca+'件）。時間をおいてもう一度お試しください。');
          if(okG){ noteCloudOk(); markSynced(); text('書き込みが完了し、クラウドで確認できました。'); }
          else { text('書き込みは送りましたが、クラウド側と一致しませんでした。'); }
        }
      }catch(e){ noteCloudFail(e); if(vEl) vEl.textContent='書き込み確認：失敗しました（'+((e&&e.code)||'エラー')+'）'; text('書き込みに失敗しました。端末内データは保持されています。'); }
    });
    syncPanelRender();
  }
  async function manualRead(){
    if(!(member||user)){ text('ログインしてから実行できます。'); return; }
    if(!confirm('クラウドの内容を読み込みます。推し・お気に入りはクラウドの内容に置き換わります。よろしいですか？')) return;
    var vEl=$('kg-sync-verify');
    await withBypass(async function(){
      noteCloudOk();
      try{
        if(member){
          text('クラウドから読み込んでいます…');
          try{ docCacheDrop('m:'+member.acct); }catch(_){}
          var d=await memberDoc(member.acct);
          if(!d){ text('クラウドのデータが見つかりませんでした。'); return; }
          bridge.replace(cloudOf(d));
          try{ localStorage.setItem('kg_member_selected_v2', member.acct); }catch(_){}
          memberReady=true;
          await udPullMerge();
          if(vEl) vEl.textContent='読み込み確認：お気に入り '+((d.events||[]).length)+'件・推し '+((d.artists||[]).length)+'件を反映しました。';
          markSynced();
          text('クラウドから読み込みました（会員コード）。');
        } else if(user){
          var uid=user.id, g=generation;
          text('クラウドから読み込んでいます…');
          var data=await pull(uid);
          if(!sameUser(uid,g)) return;
          bridge.replace(data);
          initialized=true;
          try{ localStorage.setItem(currentMarker, uid); }catch(_){}
          await udPullMerge();
          if(vEl) vEl.textContent='読み込み確認：お気に入り '+(data.event.length)+'件・推し '+(data.artist.length)+'件を反映しました。';
          markSynced();
          text('クラウドから読み込みました。');
        }
      }catch(e){ noteCloudFail(e); text('読み込みに失敗しました（'+((e&&e.code)||'エラー')+'）。端末内データは保持されています。'); }
    });
    syncPanelRender();
  }
  $('kg-sync-write').onclick=function(){ manualWrite(); };
  $('kg-sync-read').onclick=function(){ manualRead(); };
  $('kg-signout').onclick=function(){ if(!user)return; if(queueRead(user.id).length){text('未同期の変更があります。まず同期してからログアウトしてください。');return;} $('kg-signout-confirm').hidden=false; };
  $('kg-signout-no').onclick=function(){ $('kg-signout-confirm').hidden=true; };
  $('kg-signout-yes').onclick=async function(){ if(!user)return; $('kg-signout-confirm').hidden=true; /* v1087: 自動同期オフでも、未送信を消さないため最終送信してからログアウトする */ var okFlush=await withBypass(function(){ return udPushNow(true); }); if(!okFlush){ text('最後の変更をクラウドへ送れなかったため、ログアウトを中止しました。通信状態を確認して、もう一度お試しください。'); return; } if(member && memberReady){ try{ await withBypass(function(){ return memberPushFavorites(member.acct); }); }catch(e){ text('会員コード側の推し・お気に入りをクラウドへ送れなかったため、ログアウトを中止しました。通信状態を確認して、もう一度お試しください。'); return; } } if(queueRead(user.id).length && !await withBypass(function(){ return flushWait(user.id,generation); })){ text('未同期の推し・お気に入りを送れなかったため、ログアウトを中止しました。通信状態を確認して、もう一度お試しください。'); return; } try { await client.signOut(client.auth); } catch(e) { text('ログアウトできませんでした。'); return; } localStorage.removeItem(currentMarker); wipeLocalUserData(); setTimeout(function(){ location.reload(); }, 400); }; /* 2026-12-29 Arena: Google側ログアウト時に会員コード側のお気に入りが未送信のまま
     wipeLocalUserData で消える経路を修正。Google側フラッシュとは別に
     memberPushFavorites を必ず先に流す（会員コードも併用している端末向け） */
  window.addEventListener('kg:favorites-change',function(e){
    udPushNow();
    if(member && memberReady && !(user && initialized)) { scheduleMemberPush(); return; }
    var d=e.detail,kind=d.key===bridge.keys.event?'event':d.key===bridge.keys.artist?'artist':null;
    if(!kind)return;
    /* v1086: 認証復元・初期化の完了前に切り替えた分も同期待ち行列へ
       入れる。従来は行列に入らず、追加分は和集合で救えても削除分が
       クラウドの古い内容で復活していた。宛先はログイン中ユーザー、
       無ければ前回ログインの印（そのユーザーの行列にだけ入る） */
    var uid=user? user.id : null;
    if(!uid){ try{ uid=localStorage.getItem(currentMarker); }catch(_){} }
    if(!uid)return;
    var g=generation,a=new Set(d.before||[]),b=new Set(d.after||[]),ops=[];
    b.forEach(function(v){if(!a.has(v))ops.push({op:'add',kind:kind,value:String(v)});});
    a.forEach(function(v){if(!b.has(v))ops.push({op:'delete',kind:kind,value:String(v)});});
    if(!ops.length)return;
    try{enqueue(uid,ops); fsEnqueue(uid,ops);}catch(err){text('同期待ちの保存に失敗しました。');showModal();return;}
    if(!user || !initialized)return;
    text('同期中…'); if(!running) flush(uid,g).then(function(ok){ if(ok && sameUser(uid,g)) { text('同期済み。'); markSynced(); } fsDrain(uid); });
  });
  /* 会員コード方式（Kotaの提案、2026-11-23）：サイト発行のコードが鍵。個人情報なし。
     アカウント本体は m:{アカウントID}（ランダムID、1人1行）。
     コードの索引は c:{SHA-256(コード)}、復旧の索引は r:{SHA-256(質問:回答)}。
     保存先は主軸＝アカウント用シート、保険＝Firestore（memberdata/codes/recovery）。
     コードを失くしても、本人が決めた質問と回答でログインし、コードを再発行できる。 */
  var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function newCode(){ var a=new Uint8Array(20); crypto.getRandomValues(a); var s=''; for(var i=0;i<20;i++){ s+=CODE_ALPHABET[a[i]%CODE_ALPHABET.length]; if(i%5===4&&i<19)s+='-'; } return s; }
  function newAcct(){ var a=new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a).map(function(b){return b.toString(16).padStart(2,'0');}).join(''); }
  function normCode(s){ return (s||'').toUpperCase().replace(/[^A-Z0-9]/g,''); }
  function normQA(s){ return (s||'').trim().toLowerCase().replace(/\s+/g,' '); }
  async function sha256hex(t){ var buf=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.from(new Uint8Array(buf)).map(function(b){return b.toString(16).padStart(2,'0');}).join(''); }
  function codeHashOf(code){ return sha256hex('kg-code:'+normCode(code)); }
  function recoveryHashOf(q,a){ return sha256hex('kg-recovery:'+normQA(q)+':'+normQA(a)); }
  function cloudOf(d){ return {event:Array.isArray(d.events)?d.events:[], artist:Array.isArray(d.artists)?d.artists:[]}; }
  /* v1124: ログイン保持の二重化。localStorage がブラウザ都合で消えても
     Cookie の控え（180日・使うたびに延長）から復元する。会員コードに
     有効期限は無く、明示的ログアウト／無効化（revoked）でのみ切れる */
  function memberCookieWrite(v){
    try{
      document.cookie='kg_member_backup_v1='+(v?encodeURIComponent(v):'')+'; max-age='+(v?180*24*60*60:0)+'; path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
    }catch(_){}
  }
  function memberCookieRead(){
    try{
      var m=document.cookie.match(/(?:^|; )kg_member_backup_v1=([^;]*)/);
      return m? decodeURIComponent(m[1]) : null;
    }catch(_){ return null; }
  }
  function saveMemberSession(){
    if(!member) return;
    var v=JSON.stringify({acct:member.acct, code:member.code||null, role:member.role||null, linkName:member.linkName||null, savedAt:Date.now()});
    safeSet('kg_member_session_v2', v);
    memberCookieWrite(v);
  }
  function renderMember(){ var has=!!member; $('kg-member-off').hidden=has; $('kg-member-on').hidden=!has; if(has) $('kg-code-display').textContent = member.code ? member.code : '（未設定）'; var rd=$('kg-role-display'); if(rd){ if(has && member.role && member.linkName){ rd.hidden=false; rd.textContent=roleLabel(member.role)+' '+member.linkName+' としてログイン中です。'; } else { rd.hidden=true; } } if(has) refreshBindBlock(); }
  function scheduleMemberPush(){ if(kgIsChildWin())return; if(!member||!memberReady)return; if(syncSuspended())return; if(memberPushTimer)clearTimeout(memberPushTimer); memberPushTimer=setTimeout(function(){ if(!member||syncSuspended())return; memberPushFavorites(member.acct).then(function(){ scheduleMemberPush.retries=0; text('同期済み（会員コード）。'); }, function(e){ text('同期できませんでした（'+((e&&e.code)||'エラー')+'）。端末内には保存済みです。'); /* v1086: 失敗分を次の変更まで放置しない。間隔を空けて自動再送する */ var rn=scheduleMemberPush.retries||0; scheduleMemberPush.retries=rn+1; setTimeout(scheduleMemberPush, [12000,30000,60000,120000,300000][Math.min(rn,4)]); }); },700); }
  /* ---------- その他の端末データの同期（v105で追加） ----------
     推し・お気に入り以外の端末データ（行きたい／気になる／マイリスト／
     フォロー／好み／保存した絞り込み／学習／終了表示）も端末をまたげるよう、
     1つのまとまりとして同期する。保存先: 会員コード=アカウント本体の userdata 欄、
     Google=主軸はシートの g:{uidハッシュ} 行、保険は users/{uid}/userdata/main。
     取り込みは原則「統合」（和集合）で、端末のデータを勝手に消さない。
     反映は localStorage へ書いて1回だけ再読込 */
  var UD_KEYS={want:'kg_trial_want_events_v1',interest:'kg_trial_interest_events_v1',lists:'kg_trial_lists_v1',follows:'kg_trial_follows_v1',prefs:'kg_trial_prefs_v1',prefsMeta:'kg_prefs_meta_v1',profiles:'kg_filter_profiles_v1',learned:'kg_trial_learn_v1',showEnded:'kg_trial_show_ended',plans:'kg_trial_plans_v1',plan:'kg_trial_plan_v1',cals:'kg_trial_calendars_v1',calsDeleted:'kg_trial_calendars_deleted_v1',words:'kg_trial_saved_words_v1',heat:'kg_trial_heat_v1',memos:'kg_trial_memos_v1',siglog:'kg_trial_siglog_v1',ssettings:'kg_search_settings_v1',aliases:'kg_my_aliases_v1',snippets:'kg_snippets_v1',mytt:'kg_mytt_v1',myttpins:'kg_mytt_pins_v1',ttf:'kg_ttf_v1',oshicalc:'kg_oshicalc_v1',frames:'kg_frames_v1',views:'kg_viewcnt_v1',logs:'kg_eventlog_v1',chklist:'kg_chklist_v1',chkimports:'kg_chklist_imports_v1',chkdeleted:'kg_chklist_deleted_v1',intakeq:'kg_intake_queue_v1',chkhist:'kg_check_note_history_v1'};

  /* 端末ローカル設定のクラウド控え（v588、Kota指摘「ログアウトするとドックなどの設定が戻る」）:
     ドック・上部タブ・画像デザイン・マイTTの表示状態など、従来は同期対象外だった
     設定も userdata に含め、ログアウト→再ログインや端末変更で復元できるようにする。
     キーごとに {v:保存文字列そのまま（無ければ null）, at:変更時刻} を持ち、新しい方を勝ちとする。
     変更検知はハッシュ比較で、控えメタ（kg_localcfg_meta_v1）に残す。
     初回検知は「値がある→今」「値が無い→0」で、消去直後の復元で空が勝たないようにする */
  var LOCALCFG_KEYS={bnav:'kg_bnav_cfg_v1', nav:'kg_nav_cfg_v1', imgdesign:'kg_img_design_v1', myttevorder:'kg_mytt_evorder_v1', myttvenuepins:'kg_mytt_venuepins_v1', myttuihide:'kg_mytt_uihide_v1', tlshowpast:'kg_tl_past_v1', syncoff:'kg_sync_auto_off_v1', profbook:'kg_profile_v1', rireki:'kg_rireki_v1', resumename:'kg_resume_name_v1', stampovr:'kg_stamp_ovr_v1', draft:'kg_editor_draft_v1', drafts:'kg_editor_drafts_v2', chkui:'kg_chklist_ui_v1', chkhead:'kg_chk_head_collapsed', presets:'kg_prefs_presets_v1', skins:'kg_skins_v1'}; /* v1090: 自作スキンも同期 */ /* v1089: 設定プリセットも同期。v1087: 見出し開閉も同期 */ /* v882: 編集下書きもアカウント同期（新しい方を採用、破棄も伝わる）。v1063: チェックリストの固定日程も同期 */
  var LOCALCFG_META='kg_localcfg_meta_v1';
  function localcfgHash(s){ if(s==null) return 'null'; var h=0; for(var i=0;i<s.length;i++){ h=((h*31)+s.charCodeAt(i))>>>0; } return 'h'+h+':'+s.length; }
  function localcfgMetaLoad(){ try{ var m=JSON.parse(localStorage.getItem(LOCALCFG_META)||'null'); return (m && typeof m==='object')? m : {}; }catch(e){ return {}; } }
  function localcfgMetaSave(m){ try{ localStorage.setItem(LOCALCFG_META, JSON.stringify(m)); }catch(e){} }
  function localcfgRead(){
    var meta=localcfgMetaLoad(), out={}, changed=false;
    Object.keys(LOCALCFG_KEYS).forEach(function(k){
      var raw=null; try{ raw=localStorage.getItem(LOCALCFG_KEYS[k]); }catch(e){}
      var h=localcfgHash(raw), m=meta[k];
      if(!m){
        var firstAt=(raw==null? 0 : Date.now());
        /* 編集下書きは検知時刻でなく下書き自体の保存時刻を使う。
           古い下書きが残る端末を開いただけで「新しい」扱いになり、
           他端末で保存完了して消えた下書きを復活させていた */
        if(k==='draft' && raw){ try{ var dts=Number(JSON.parse(raw).ts)||0; if(dts) firstAt=dts; }catch(e){} }
        m={h:h, at:firstAt}; meta[k]=m; changed=true;
      }
      else if(m.h!==h){ m={h:h, at:Date.now()}; meta[k]=m; changed=true; }
      var syncRaw=raw;
      if((k==='draft'||k==='drafts') && raw && raw.length>300000){
        var stripCache=localcfgRead._stripCache||(localcfgRead._stripCache={});
        var stripKey=k+'|'+h;
        if(stripCache[stripKey]!=null) syncRaw=stripCache[stripKey];
        else{
          try{
            var stripStaged=function(st){ if(st && st.staged && st.staged.length){ st.staged=[]; st.stagedDropped=true; } };
            var parsed=JSON.parse(raw);
            if(k==='draft') stripStaged(parsed);
            else if(parsed && parsed.drafts) Object.keys(parsed.drafts).forEach(function(dk){ stripStaged(parsed.drafts[dk]); });
            syncRaw=JSON.stringify(parsed);
            stripCache={}; stripCache[stripKey]=syncRaw; localcfgRead._stripCache=stripCache;
          }catch(e){}
        }
      }
      out[k]={v:syncRaw, at:m.at||0};
    });
    if(changed) localcfgMetaSave(meta);
    return out;
  }
  function udMergeLocalcfg(lc, cc){
    var out={}, keys={};
    if(lc) Object.keys(lc).forEach(function(k){ keys[k]=1; });
    if(cc) Object.keys(cc).forEach(function(k){ keys[k]=1; });
    Object.keys(keys).forEach(function(k){
      var a=lc? lc[k] : null, b=cc? cc[k] : null;
      if(!a){ out[k]=udClone(b); return; }
      if(!b){ out[k]=udClone(a); return; }
      if(k==='drafts'){
        /* 複数下書きはキーごとに新しい方を残す和集合（2026-12-19）。
           全体で新しい方を勝ちにすると、他端末の下書きが消える */
        var parseDrafts=function(v){ try{ var o=JSON.parse(v||'null'); return (o&&o.drafts)?o.drafts:{}; }catch(e){ return {}; } };
        var parseDeleted=function(v){ try{ var o=JSON.parse(v||'null'); return (o&&o.deleted&&typeof o.deleted==='object')?o.deleted:{}; }catch(e){ return {}; } };
        var da=parseDrafts(a.v), db=parseDrafts(b.v), dm={}, del={};
        [parseDeleted(a.v),parseDeleted(b.v)].forEach(function(src){ Object.keys(src).forEach(function(dk){ if(!del[dk]||src[dk]>del[dk]) del[dk]=src[dk]; }); });
        Object.keys(da).forEach(function(dk){ dm[dk]=da[dk]; });
        Object.keys(db).forEach(function(dk){ if(!dm[dk] || (db[dk].ts||0)>(dm[dk].ts||0) || ((db[dk].ts||0)===(dm[dk].ts||0) && db[dk].staged && db[dk].staged.length && !(dm[dk].staged && dm[dk].staged.length))) dm[dk]=db[dk]; });
        /* 削除の墓標が下書き保存より新しければ消えたままにする
           （反映済み・破棄した下書きの復活防止）。削除後の再編集は残す */
        Object.keys(del).forEach(function(dk){
          if(Date.now()-del[dk]>30*24*3600*1000) delete del[dk];
          else if(dm[dk] && (dm[dk].ts||0)<=del[dk]) delete dm[dk];
        });
        var dkeys=Object.keys(dm).sort(function(x,y){ return (dm[y].ts||0)-(dm[x].ts||0); });
        dkeys.slice(12).forEach(function(dk){ delete dm[dk]; });
        out[k]={v:(Object.keys(dm).length||Object.keys(del).length)? JSON.stringify({v:2,ts:Math.max(Number(a.at)||0,Number(b.at)||0),drafts:dm,deleted:del}) : null,
                at:Math.max(Number(a.at)||0,Number(b.at)||0)};
        return;
      }
      out[k]=udClone((Number(b.at)||0)>(Number(a.at)||0)? b : a);
    });
    return out;
  }
  function localcfgWrite(lcfg){
    if(!lcfg || typeof lcfg!=='object') return;
    var meta=localcfgMetaLoad();
    Object.keys(LOCALCFG_KEYS).forEach(function(k){
      var e=lcfg[k]; if(!e) return;
      var v=(e.v==null? null : String(e.v));
      try{ if(v==null) localStorage.removeItem(LOCALCFG_KEYS[k]); else localStorage.setItem(LOCALCFG_KEYS[k], v); }catch(err){}
      meta[k]={h:localcfgHash(v), at:Number(e.at)||0};
    });
    localcfgMetaSave(meta);
    try{ window.dispatchEvent(new CustomEvent('kg:localcfg')); }catch(e){}
  }
  function udArr(v){ return Array.isArray(v)? v : []; }
  /* 2026-12-31: 端末内JSONが壊れているキーを記録する。壊れた分を空として
     そのまま送信すると、クラウド側の正常なデータを空で上書きしてしまう。
     送信前に検知したら、まずクラウドから統合して直してから送る */
  var udCorruptKeys={};
  function udParse(k, fb){ try{ var v=localStorage.getItem(k); return v==null? fb : JSON.parse(v); }catch(e){ udCorruptKeys[k]=1; return fb; } }
  function udReadLocal(){
    udCorruptKeys={};
    var _udOut = {
      want:udArr(udParse(UD_KEYS.want,[])),
      interest:udArr(udParse(UD_KEYS.interest,[])),
      lists:udArr(udParse(UD_KEYS.lists,[])),
      follows:udParse(UD_KEYS.follows,{venues:[],organizers:[]}),
      prefs:udParse(UD_KEYS.prefs,null),
      prefsMeta:udParse(UD_KEYS.prefsMeta,{}),
      profiles:udArr(udParse(UD_KEYS.profiles,[])),
      learned:udParse(UD_KEYS.learned,null),
      showEnded:localStorage.getItem(UD_KEYS.showEnded)==='1',
      plans:udParse(UD_KEYS.plans,null),
      cals:udArr(udParse(UD_KEYS.cals,[])),
      calsDeleted:udParse(UD_KEYS.calsDeleted,{}),
      words:udArr(udParse(UD_KEYS.words,[])),
      heat:udParse(UD_KEYS.heat,{}),
      memos:udParse(UD_KEYS.memos,{}),
      siglog:udArr(udParse(UD_KEYS.siglog,[])),
      ssettings:udParse(UD_KEYS.ssettings,null),
      aliases:udParse(UD_KEYS.aliases,{}),
      snippets:udArr(udParse(UD_KEYS.snippets,[])),
      mytt:udArr(udParse(UD_KEYS.mytt,[])),
      myttpins:udArr(udParse(UD_KEYS.myttpins,[])),
      ttf:udArr(udParse(UD_KEYS.ttf,[])),
      oshicalc:udParse(UD_KEYS.oshicalc,{}),
      frames:udArr(udParse(UD_KEYS.frames,[])),
      views:udParse(UD_KEYS.views,{}),
      logs:udParse(UD_KEYS.logs,{}),
      chklist:udArr(udParse(UD_KEYS.chklist,[])),
      chkimports:udArr(udParse(UD_KEYS.chkimports,[])),
      chkdeleted:udArr(udParse(UD_KEYS.chkdeleted,[])),
      intakeq:udParse(UD_KEYS.intakeq,{}),
      chkhist:udArr(udParse(UD_KEYS.chkhist,[])),
      localcfg:localcfgRead()
    };
    /* v1103: 読み取りのたびに前回との差分で解除・再追加を検知し、
       墓標を付けて userdata に載せる（定期送信・即時送信のどちらでも拾う） */
    try{ _udOut.del=delScan(_udOut, bridge? bridge.read() : null); }catch(e){ _udOut.del=delLoad(); }
    return _udOut;
  }
  /* v1226: 変更検知は保存文字列のハッシュだけで行う。従来は45秒ごとに
     全キーを読み・解析し・全体を文字列化していた（変化なしでも）。
     対象は userdata が読む全キー＋localcfgメタ＋墓標/スナップショット＋
     推し・お気に入り。読み取り副作用（localcfgメタ初回・墓標検知）は
     実際に送る udReadLocal() 側で従来どおり行う。 */
  function udRawSig(){
    try{
      var h1=5381, h2=52711, total=0;
      function feed(str){
        if(str==null){ h1=((h1<<5)+h1+1)|0; h2=((h2*33)^1)|0; total+=1; return; }
        total+=str.length;
        for(var i=0;i<str.length;i++){ var c=str.charCodeAt(i); h1=((h1<<5)+h1+c)|0; h2=((h2*33)^c)|0; }
        h1=((h1<<5)+h1+2)|0; h2=((h2*33)^2)|0;
      }
      Object.keys(UD_KEYS).forEach(function(k){ feed(localStorage.getItem(UD_KEYS[k])); });
      Object.keys(LOCALCFG_KEYS).forEach(function(k){ feed(localStorage.getItem(LOCALCFG_KEYS[k])); });
      feed(localStorage.getItem(LOCALCFG_META));
      feed(localStorage.getItem(DEL_KEY));
      feed(localStorage.getItem(DEL_SNAP));
      feed(localStorage.getItem('kg_trial_fav_events_v1'));
      feed(localStorage.getItem('kg_trial_fav_performers_v1'));
      return 'raw:'+total+':'+(h1>>>0)+':'+(h2>>>0);
    }catch(e){ return ''; }
  }
  function udSig(){ return udRawSig(); }
  function udUnion(a,b){ var s=new Set((a||[]).map(String)); (b||[]).forEach(function(x){ s.add(String(x)); }); return Array.from(s); }
  /* KG-PUB-MERGE-BEGIN (v1128): マイタブ／リストの公開状態（pubId/pubOn/pubAt）は
     明示的に公開／取り消しした時刻 pubAt の新しい方を優先する。古い端末値や
     本体の updatedAt 競合で、公開設定だけが巻き戻らないようにするため */
  function kgPubPick(a,b){
    var aa=(a && Number(a.pubAt))||0, bb=(b && Number(b.pubAt))||0;
    /* 明示操作（pubAtあり）は、サーバー復元等の非明示状態に必ず勝つ。
       どちらも非明示なら、公開中と分かっている側を消さない（v1155） */
    if(aa && !bb) return a;
    if(bb && !aa) return b;
    if(!aa && !bb){
      if(a && a.pubOn) return a;
      if(b && b.pubOn) return b;
      return null;
    }
    return aa>=bb? a : b;
  }
  function kgPubApply(row, src){
    if(!row || !src) return row;
    row.pubId=src.pubOn? String(src.pubId||"") : "";
    row.pubOn=src.pubOn? 1:0;
    row.pubAt=Number(src.pubAt)||0;
    return row;
  }
  function kgPubMergeRows(rows, localRows, cloudRows){
    var byId={};
    [cloudRows, localRows].forEach(function(arr){ (arr||[]).forEach(function(row){
      if(!row || row.id==null) return;
      var id=String(row.id);
      byId[id]=kgPubPick(byId[id], row) || byId[id];
    }); });
    (rows||[]).forEach(function(row){
      if(row && row.id!=null && byId[String(row.id)]) kgPubApply(row, byId[String(row.id)]);
    });
    return rows;
  }
  /* KG-PUB-MERGE-END */
  function udClone(x){ return JSON.parse(JSON.stringify(x)); }
  function udMerge(local, cloud){
    if(!cloud || typeof cloud!=='object') return local;
    var out={};
    /* v1103: 削除墓標を統合し、解除済み項目は和集合から外す */
    var delMap=delMergeMaps(local.del, cloud.del);
    out.del=delMap;
    out.want=delFilter(delMap,'want',udUnion(local.want, cloud.want));
    out.interest=delFilter(delMap,'interest',udUnion(local.interest, cloud.interest));
    var lists=(local.lists||[]).map(udClone);
    (cloud.lists||[]).forEach(function(row){
      if(!row || typeof row.id!=='string') return;
      var i=lists.findIndex(function(x){ return x.id===row.id; });
      if(i>=0){ lists[i].events=udUnion(lists[i].events,row.events); lists[i].artists=udUnion(lists[i].artists,row.artists); lists[i].venues=udUnion(lists[i].venues,row.venues); lists[i].organizers=udUnion(lists[i].organizers,row.organizers); if(row.name) lists[i].name=row.name; }
      else lists.push(udClone(row));
    });
    kgPubMergeRows(lists, local.lists, cloud.lists);
    lists=lists.filter(function(row){ return !delIs(delMap,'list',row.id); });
    lists.forEach(function(row){ ['events','artists','venues','organizers'].forEach(function(k){ row[k]=(row[k]||[]).filter(function(v){ return !delIs(delMap,'listItem',row.id+'|'+k+'|'+v); }); }); });
    out.lists=lists;
    out.follows={ venues:delFilter(delMap,'followVenue',udUnion((local.follows||{}).venues,(cloud.follows||{}).venues)), organizers:delFilter(delMap,'followOrg',udUnion((local.follows||{}).organizers,(cloud.follows||{}).organizers)) };
    /* 設定は項目ごとに変更時刻で比べ、新しい方を勝ちとする（v778）。
       時刻が無い旧データ同士は従来どおり端末側を優先し、選択系は和集合で消さない */
    var lp=local.prefs||{}, cp=cloud.prefs||{}, lm=local.prefsMeta||{}, cm=cloud.prefsMeta||{}, prefs={}, prefsMeta={};
    var prefKeys={};
    [lp,cp,lm,cm].forEach(function(o){ Object.keys(o||{}).forEach(function(k){ prefKeys[k]=1; }); });
    Object.keys(prefKeys).forEach(function(k){
      var lt=Number(lm[k])||0, ct=Number(cm[k])||0;
      prefsMeta[k]=Math.max(lt,ct);
      if(ct>lt && k in cp) prefs[k]=udClone(cp[k]);
      else if(k in lp) prefs[k]=udClone(lp[k]);
      else if(k in cp) prefs[k]=udClone(cp[k]);
      if(!lt && !ct){
        if(['cats','artists','prefs','areas','dismissed'].indexOf(k)>=0) prefs[k]=udUnion(lp[k],cp[k]);
        else if(k==='detailDaySwitchModes') prefs[k]=Object.assign({}, (cp.detailDaySwitchModes||{}), (lp.detailDaySwitchModes||{}));
        else if(['onboarded','free','weekend','collab'].indexOf(k)>=0) prefs[k]=!!(lp[k]||cp[k]);
      }
    });
    /* v750 の一回限り戻しは、どちらかで済んでいれば済んだものとして扱う。
       済んでいない端末の初期値で、アカウント側の開き方を上書きしない */
    if(cp.stab750 && !lp.stab750){
      ['pcOpenMode','editorPcStyle','tlPcStyle'].forEach(function(k){ if(k in cp) prefs[k]=udClone(cp[k]); });
    }
    /* 端末別スキン選択（v1095）は区分ごとの変更時刻で比べる。スマホで選んだ
       スキンを、古い状態のPC側の保存で消さないため */
    (function(){
      var lb=lp.skinByDevice||{}, cb=cp.skinByDevice||{}, la=lp.skinByDeviceAt||{}, ca=cp.skinByDeviceAt||{};
      var by={}, at={};
      ['phone','tablet','pc'].forEach(function(dk){
        var lt2=Number(la[dk])||0, ct2=Number(ca[dk])||0;
        if(ct2>lt2){ by[dk]=cb[dk]||''; at[dk]=ct2; }
        else { by[dk]=lb[dk]||''; at[dk]=lt2; }
      });
      prefs.skinByDevice=by; prefs.skinByDeviceAt=at;
    })();
    /* 面ごとのスキン選択（v1123）も面ごとの変更時刻で比べる。
       片方の端末で選んだ面を、古い状態の別端末の保存で消さないため */
    (function(){
      var lb=lp.skinBySurface||{}, cb=cp.skinBySurface||{}, la=lp.skinBySurfaceAt||{}, ca=cp.skinBySurfaceAt||{};
      var by={}, at={};
      ['card','detail','timeline','myttplan','database'].forEach(function(gk){
        var lt2=Number(la[gk])||0, ct2=Number(ca[gk])||0;
        if(ct2>lt2){ by[gk]=cb[gk]||''; at[gk]=ct2; }
        else { by[gk]=lb[gk]||''; at[gk]=lt2; }
      });
      prefs.skinBySurface=by; prefs.skinBySurfaceAt=at;
    })();
    prefs.stab750=!!(lp.stab750||cp.stab750);
    out.prefs=prefs;
    out.prefsMeta=prefsMeta;
    var profs=(local.profiles||[]).map(udClone);
    (cloud.profiles||[]).forEach(function(row){ if(!row||typeof row.name!=='string')return; var i=profs.findIndex(function(x){return x.name===row.name;}); if(i>=0) profs[i]=udClone(row); else profs.push(udClone(row)); });
    out.profiles=profs.filter(function(row){ return !delIs(delMap,'profile',row.name); }).slice(0,30);
    var ll=local.learned||{}, cl=cloud.learned||{}, learned={};
    ['cats','artists','areas'].forEach(function(k){ learned[k]={}; var a=ll[k]||{}, b=cl[k]||{}; Object.keys(a).forEach(function(n){ learned[k][n]=a[n]; }); Object.keys(b).forEach(function(n){ learned[k][n]=Math.max(Number(learned[k][n])||0, Number(b[n])||0); }); });
    out.learned=learned;
    out.showEnded=!!(local.showEnded||cloud.showEnded) && !delIs(delMap,'showEnded','1');
    var pats=(local.plans&&Array.isArray(local.plans.patterns)? local.plans.patterns:[]).map(udClone);
    ((cloud.plans&&cloud.plans.patterns)||[]).forEach(function(row){
      if(!row || row.id==null) return;
      var i=pats.findIndex(function(x){ return String(x.id)===String(row.id); });
      if(i>=0){ pats[i].ids=udUnion(pats[i].ids,row.ids); if(!pats[i].name && row.name) pats[i].name=row.name; }
      else pats.push(udClone(row));
    });
    pats=pats.filter(function(row){ return !delIs(delMap,'plan',row.id); });
    pats.forEach(function(row){ row.ids=(row.ids||[]).filter(function(v){ return !delIs(delMap,'planItem',String(row.id)+'|'+v); }); });
    var act=(local.plans&&local.plans.active)||null;
    if(!pats.some(function(p){ return String(p.id)===String(act); })) act=(cloud.plans&&cloud.plans.active)||null;
    if(!pats.some(function(p){ return String(p.id)===String(act); })) act=pats.length? pats[0].id : null;
    out.plans={patterns:pats, active:act};
    /* マイタブ（v923）: 削除は墓標（calsDeleted）で伝え、同じタブの競合は
       updatedAt の新しい方を丸ごと採用する。和集合だけだと削除したタブや
       外した対象が同期で復活し、20件上限で追加分が落ちていた */
    var calsDeleted={};
    [local.calsDeleted, cloud.calsDeleted].forEach(function(m){ if(m && typeof m==='object'){ Object.keys(m).forEach(function(k){ var v=Number(m[k])||0; if(v>(calsDeleted[k]||0)) calsDeleted[k]=v; }); } });
    var calById={};
    [cloud.cals, local.cals].forEach(function(arr){ (arr||[]).forEach(function(row){
      if(!row || row.id==null) return;
      var id=String(row.id), ex=calById[id];
      if(!ex){ calById[id]=udClone(row); return; }
      var et=Number(ex.updatedAt)||0, rt=Number(row.updatedAt)||0;
      if(rt>et){ calById[id]=udClone(row); return; }
      if(!et && !rt){
        ex.artists=udUnion(ex.artists,row.artists);
        ex.venues=udUnion(ex.venues,row.venues);
        ex.organizers=udUnion(ex.organizers,row.organizers);
        ex.events=udUnion((ex.events||[]).map(String),(row.events||[]).map(String));
        if(ex.conds || row.conds){ var lc=ex.conds||{}, rc=row.conds||{}; ex.conds={cats:udUnion(lc.cats,rc.cats), kw:lc.kw||rc.kw||"", free:(lc.free||rc.free)?1:0, multi:(lc.multi||rc.multi)?1:0}; }
        ['fav','want','int','plan','oshiAll','intAll'].forEach(function(k){ ex[k]=!!(ex[k]||row[k])? 1:0; });
        if(ex.tabHide==null && row.tabHide!=null) ex.tabHide=row.tabHide? 1:0;
        if(!ex.name && row.name) ex.name=row.name;
        if(!ex.schedules && row.schedules) ex.schedules=udClone(row.schedules);
        if(!ex.fromStore && row.fromStore) ex.fromStore=row.fromStore;
      }
    }); });
    var calOrder=[]; [local.cals, cloud.cals].forEach(function(arr){ (arr||[]).forEach(function(row){ if(row && row.id!=null && calOrder.indexOf(String(row.id))<0) calOrder.push(String(row.id)); }); });
    kgPubMergeRows(Object.keys(calById).map(function(id){ return calById[id]; }), local.cals, cloud.cals);
    out.cals=calOrder.map(function(id){ return calById[id]; }).filter(function(c){
      if(!c) return false;
      var del=calsDeleted[String(c.id)]||0;
      return !(del && del>=(Number(c.updatedAt)||0));
    }).slice(0,100);
    var calDelCutoff=Date.now()-180*24*60*60*1000;
    Object.keys(calsDeleted).forEach(function(k){ if(calsDeleted[k]<calDelCutoff && !calById[k]) delete calsDeleted[k]; });
    out.calsDeleted=calsDeleted;
    var words=(local.words||[]).map(udClone).filter(function(x){ return x && x.w; });
    (cloud.words||[]).forEach(function(row){
      if(!row || !row.w) return;
      var ex=null; words.forEach(function(x){ if(x.w===row.w) ex=x; });
      if(ex) ex.on=(ex.on!==false || row.on!==false);
      else words.push({w:String(row.w), on:row.on!==false});
    });
    words=words.filter(function(x){ return !delIs(delMap,'word',x.w); });
    words.forEach(function(x){ if(delIs(delMap,'wordOn',x.w)) x.on=false; });
    out.words=words.slice(0,50);
    /* 熱量（v257）: イベントごとに段階の大きい方を取る */
    var heat={};
    [local.heat, cloud.heat].forEach(function(h){ if(h && typeof h==='object'){ Object.keys(h).forEach(function(k){ var v=Number(h[k]); if(v>=1 && v<=5 && (!heat[k] || v>heat[k])) heat[k]=v; }); } });
    Object.keys(heat).forEach(function(k){ if(delIs(delMap,'heat',k)) delete heat[k]; });
    out.heat=heat;
    /* 個人メモ（v261）: イベントごとに新しい方を取る */
    var memos={};
    [cloud.memos, local.memos].forEach(function(mm){ if(mm && typeof mm==='object'){ Object.keys(mm).forEach(function(k){ var v=mm[k]; if(!v || typeof v.t!=='string') return; if(!memos[k] || (v.at||0)>=(memos[k].at||0)) memos[k]={t:v.t, at:v.at||0}; }); } });
    Object.keys(memos).forEach(function(k){ if(delIs(delMap,'memo',k)) delete memos[k]; });
    out.memos=memos;
    /* シグナル履歴（v262）: (種別・対象・時刻) で union し、時刻順・直近400件 */
    var slSeen={}, sl=[];
    [local.siglog, cloud.siglog].forEach(function(arr){ (arr||[]).forEach(function(e){ if(!e || !e.k) return; var key=e.k+"|"+e.id+"|"+e.at; if(slSeen[key]) return; slSeen[key]=1; sl.push({k:e.k, id:String(e.id), v:e.v, at:e.at||0}); }); });
    sl.sort(function(a,b){ return a.at-b.at; });
    out.siglog=sl.slice(-400);
    /* 推し活電卓の単価（2026-12-30）: 項目ごとにクラウド側を優先して取る。
       端末のみの項目は端末側を残す */
    var ocL=(local.oshicalc && typeof local.oshicalc==='object')? local.oshicalc : {}, ocC=(cloud.oshicalc && typeof cloud.oshicalc==='object')? cloud.oshicalc : {}, ocOut={};
    ['cheki','frame','trans','drink'].forEach(function(k){
      var v=(k in ocC)? Number(ocC[k]) : ((k in ocL)? Number(ocL[k]) : NaN);
      if(Number.isFinite(v) && v>=0 && v<1e9) ocOut[k]=Math.floor(v);
    });
    out.oshicalc=ocOut;
    /* 撮影会の枠（2026-12-30 全てのメモ項目を同期対象に）: fid 単位で和集合。
       同じ fid は後勝ち（クラウド側を優先）。上限1万件 */
    var frSeen={}, frOut=[], frL=local.frames||[], frC=cloud.frames||[];
    frL.concat(frC).forEach(function(f){
      if(!f || typeof f!=='object') return;
      var k=String(f.fid||''); if(!k) return;
      if(frSeen[k]){
        for(var i=0;i<frOut.length;i++){ if(String(frOut[i].fid)===k){ frOut[i]=f; break; } }
        return;
      }
      frSeen[k]=1; frOut.push(f);
    });
    out.frames=frOut.slice(0,10000);
    /* 検索の設定（v289）: 端末側を優先し、無ければクラウド側 */
    out.ssettings=(local.ssettings && typeof local.ssettings==='object')? udClone(local.ssettings) : ((cloud.ssettings && typeof cloud.ssettings==='object')? udClone(cloud.ssettings) : null);
    /* 自分の読み・略称（v289）: 名前ごとに和集合（消さない） */
    var aliases={};
    [cloud.aliases, local.aliases].forEach(function(am){ if(am && typeof am==='object'){ Object.keys(am).forEach(function(n){ (Array.isArray(am[n])? am[n]:[]).forEach(function(w){ if(typeof w!=='string' || !w) return; if(!aliases[n]) aliases[n]=[]; if(aliases[n].indexOf(w)<0) aliases[n].push(w); }); }); } });
    Object.keys(aliases).forEach(function(n){ aliases[n]=aliases[n].filter(function(w){ return !delIs(delMap,'alias',n+'|'+w); }); if(!aliases[n].length) delete aliases[n]; });
    out.aliases=aliases;
    /* 定型文（v304）: テキストごとに和集合（消さない）。at は新しい方を取る */
    var snips=(local.snippets||[]).map(udClone).filter(function(x){ return x && typeof x.t==='string' && x.t; });
    (cloud.snippets||[]).forEach(function(row){
      if(!row || typeof row.t!=='string' || !row.t) return;
      var ex=null; snips.forEach(function(x){ if(x.t===row.t) ex=x; });
      if(ex){ if((+row.at||0)>(+ex.at||0)) ex.at=+row.at||0; }
      else snips.push({t:String(row.t), at:+row.at||0});
    });
    out.snippets=snips.filter(function(x){ return !delIs(delMap,'snippet',x.t); }).slice(0,30);
    /* マイタイムテーブル（v351）: 選択はキーで和集合（消さない）。同じキーの競合は端末側を優先 */
    var mpicks=(local.mytt||[]).map(udClone).filter(function(x){ return x && typeof x.key==='string' && x.key; });
    (cloud.mytt||[]).forEach(function(row){
      if(!row || typeof row.key!=='string' || !row.key) return;
      if(!mpicks.some(function(x){ return x.key===row.key; })) mpicks.push(udClone(row));
    });
    out.mytt=mpicks.filter(function(x){ return !delIs(delMap,'mytt',x.key); });
    out.myttpins=delFilter(delMap,'myttpin',udUnion(local.myttpins, cloud.myttpins));
    /* TTフォロー（v508）: 和集合。解除は墓標で伝える（v1103） */
    out.ttf=delFilter(delMap,'ttf',udUnion(local.ttf, cloud.ttf));
    /* 閲覧数（v508）: イベントごとに大きい方を取る */
    var views={};
    [local.views, cloud.views].forEach(function(vm){ if(vm && typeof vm==='object'){ Object.keys(vm).forEach(function(k){ var v=Number(vm[k])||0; if(v>0 && (!views[k] || v>views[k])) views[k]=v; }); } });
    out.views=views;
    /* 行った記録（v517、取り消し対応 v586）: u（最終更新時刻）がある記録は新しい方を
       採用し、取り消し（空の記録）も同期で伝わるようにする。u が無い旧記録同士は
       従来どおり和集合（消さない）。取り消しの空記録は180日たったら掃除する */
    var logs={};
    var logIds={};
    [local.logs, cloud.logs].forEach(function(lm){ if(lm && typeof lm==='object'){ Object.keys(lm).forEach(function(k){ logIds[k]=1; }); } });
    Object.keys(logIds).forEach(function(k){
      var ea=local.logs? local.logs[k] : null, eb=cloud.logs? cloud.logs[k] : null;
      if(ea && (!eb || typeof eb!=='object')){ logs[k]=udClone(ea); return; }
      if(eb && (!ea || typeof ea!=='object')){ logs[k]=udClone(eb); return; }
      if(!ea || !eb) return;
      var au=Number(ea.u)||0, bu=Number(eb.u)||0;
      if(au || bu){ logs[k]=udClone(au>=bu? ea : eb); return; }
      var m={w:0, seen:[], goods:[], cheki:{}};
      [ea, eb].forEach(function(v){ if(v.w) m.w=1; m.seen=udUnion(m.seen, v.seen); m.goods=udUnion(m.goods, v.goods); if(v.cheki && typeof v.cheki==='object'){ Object.keys(v.cheki).forEach(function(n){ var cv=Number(v.cheki[n])||0; if(cv>(m.cheki[n]||0)) m.cheki[n]=cv; }); } });
      logs[k]=m;
    });
    var logCutoff=Date.now()-180*24*60*60*1000;
    Object.keys(logs).forEach(function(k){ var v=logs[k]; if(v && !v.w && !(v.seen||[]).length && !(v.goods||[]).length && !Object.keys(v.cheki||{}).some(function(n){ return v.cheki[n]>0; }) && (Number(v.u)||0) && Number(v.u)<logCutoff) delete logs[k]; });
    out.logs=logs;
    /* チェックリスト（2026-12-16 Kota指示でアカウント同期）:
       日付・時刻・タイトル・会場で和集合、完了はどちらかで完了、メモは端末側優先。
       インポート範囲と削除墓標も和集合で伝える */
    /* v1087: 手動チェック（doneManual/defectsManual）は端末側を正とし、
       同期失敗中の手動解除・不備付けが古いクラウドで巻き戻らないようにする。
       削除墓標は、クラウド側だけにある行の復活を止める（端末で再インポート
       した行は端末側に墓標が無いので残す）。インポート範囲は対象ごとに
       端末側を正とし、古い範囲が和集合で復活しないようにする */
    var chkLocalKeys={}, chkByKey={};
    (local.chklist||[]).forEach(function(row){ if(row && row.title) chkLocalKeys[[row.date||'',row.time||'',row.title,row.venue||''].join('|')]=1; });
    [cloud.chklist, local.chklist].forEach(function(arr, ai){ (arr||[]).forEach(function(row){
      if(!row || !row.title) return;
      var key=[row.date||'',row.time||'',row.title,row.venue||''].join('|');
      var ex=chkByKey[key];
      if(!ex){ chkByKey[key]=udClone(row); return; }
      var isLocal=(ai===1);
      if(isLocal && row.doneManual){ ex.done=!!row.done; ex.doneManual=true; }
      else if(!ex.doneManual){ ex.done=!!(ex.done||row.done); if(row.doneManual) ex.doneManual=true; }
      if(isLocal && row.defectsManual){ ex.defects=udClone(row.defects||{}); ex.defectsManual=true; }
      else if(row.defects && !ex.defectsManual && !ex.defects) ex.defects=udClone(row.defects);
      if(row.eventId && (isLocal || !ex.eventId)) ex.eventId=row.eventId;
      if(row.memo) ex.memo=row.memo;
      if(row.cat && !ex.cat) ex.cat=row.cat;
    }); });
    var chkDelLocal={}; (local.chkdeleted||[]).forEach(function(id){ chkDelLocal[String(id)]=1; });
    var chkDelAll={}; [local.chkdeleted, cloud.chkdeleted].forEach(function(a){ (a||[]).forEach(function(id){ chkDelAll[String(id)]=1; }); });
    out.chklist=Object.keys(chkByKey).map(function(k){ return chkByKey[k]; }).filter(function(row){
      if(!row.eventId) return true;
      var key=[row.date||'',row.time||'',row.title,row.venue||''].join('|');
      if(chkDelLocal[String(row.eventId)]) return false;
      if(chkDelAll[String(row.eventId)] && !chkLocalKeys[key]) return false;
      return true;
    });
    var impByKey={};
    [cloud.chkimports, local.chkimports].forEach(function(arr){ (arr||[]).forEach(function(row){
      if(!row) return;
      var key=row.calId? ('cal:'+row.calId) : row.venue? ('venue:'+row.venue) : row.cat? ('cat:'+row.cat) : JSON.stringify([row.from||'',row.to||'']);
      impByKey[key]=udClone(row);
    }); });
    out.chkimports=Object.keys(impByKey).map(function(k){ return impByKey[k]; });
    out.chkdeleted=udUnion(local.chkdeleted, cloud.chkdeleted).slice(-2000);
    /* 掲載キュー（2026-12-27、端末・ブラウザ・PWAをまたぐ「あとで掲載」URLリスト）:
       id ごとに updatedAt が新しい方を採用し、削除は墓標（intakeq スコープ）で伝える。
       古い端末に残る未処理URLは消えずに残る */
    var iq={}; var iqIds={};
    [local.intakeq, cloud.intakeq].forEach(function(lm){ if(lm && typeof lm==='object'){ Object.keys(lm).forEach(function(k){ iqIds[k]=1; }); } });
    Object.keys(iqIds).forEach(function(k){
      if(delIs(delMap,'intakeq',k)) return;
      var a=local.intakeq? local.intakeq[k]:null, b=cloud.intakeq? cloud.intakeq[k]:null;
      if(a && (!b || typeof b!=='object')){ iq[k]=udClone(a); return; }
      if(b && (!a || typeof a!=='object')){ iq[k]=udClone(b); return; }
      if(!a || !b) return;
      var au=Number(a.updatedAt)||0, bu=Number(b.updatedAt)||0;
      iq[k]=udClone(au>=bu? a : b);
    });
    out.intakeq=iq;
    /* チェック管理メモ履歴（v1324）: 種別・名前・時刻・本文で和集合（消さない） */
    var chSeen={}, chHist=[];
    [local.chkhist, cloud.chkhist].forEach(function(arr){ (arr||[]).forEach(function(e){ if(!e || !e.kind || !e.name || typeof e.note!=='string' || !e.note) return; var key=e.kind+"|"+e.name+"|"+(Number(e.at)||0)+"|"+e.note; if(chSeen[key]) return; chSeen[key]=1; chHist.push({kind:String(e.kind),name:String(e.name),note:e.note,at:Number(e.at)||0}); }); });
    chHist.sort(function(a,b){ return a.at-b.at; });
    out.chkhist=chHist.slice(-500);
    out.localcfg=udMergeLocalcfg(local.localcfg, cloud.localcfg);
    return out;
  }
  /* クラウド側 userdata の形検証（2026-12-31）: 壊れた・部分的な応答を
     統合に通すと端末データを空や不正な形で上書きしかねない。想定と違う
     型の項目があれば全体を破損として扱い、端末もクラウドも上書きしない */
  function udValidateCloud(cloud){
    if(!cloud || typeof cloud!=='object' || Array.isArray(cloud)) return false;
    var arrKeys=['want','interest','lists','profiles','cals','words','siglog','snippets','mytt','myttpins','ttf','frames','chklist','chkimports','chkdeleted','chkhist'];
    for(var i=0;i<arrKeys.length;i++){ var k=arrKeys[i]; if(k in cloud && cloud[k]!=null && !Array.isArray(cloud[k])) return false; }
    var objKeys=['follows','prefs','prefsMeta','learned','calsDeleted','heat','memos','ssettings','aliases','oshicalc','views','logs','intakeq','localcfg','del'];
    for(var j=0;j<objKeys.length;j++){ var k2=objKeys[j]; if(k2 in cloud && cloud[k2]!=null && (typeof cloud[k2]!=='object' || Array.isArray(cloud[k2]))) return false; }
    if('plans' in cloud && cloud.plans!=null && (typeof cloud.plans!=='object' || Array.isArray(cloud.plans))) return false;
    return true;
  }
  function udWriteLocal(d){
    var writeFailed=false;
    function wset(k,v){ if(!safeSet(k,v)) writeFailed=true; }
    try{
      wset(UD_KEYS.want, JSON.stringify(d.want||[]));
      wset(UD_KEYS.interest, JSON.stringify(d.interest||[]));
      wset(UD_KEYS.lists, JSON.stringify(d.lists||[]));
      wset(UD_KEYS.follows, JSON.stringify(d.follows||{venues:[],organizers:[]}));
      if(d.prefs) wset(UD_KEYS.prefs, JSON.stringify(d.prefs));
      if(d.prefsMeta && typeof d.prefsMeta==='object') wset(UD_KEYS.prefsMeta, JSON.stringify(d.prefsMeta));
      if(d.prefs && window.kgReloadPrefsFromStorage) window.kgReloadPrefsFromStorage();
      wset(UD_KEYS.profiles, JSON.stringify(d.profiles||[]));
      if(d.learned) wset(UD_KEYS.learned, JSON.stringify(d.learned));
      wset(UD_KEYS.showEnded, d.showEnded? '1':'0');
      if(d.plans && Array.isArray(d.plans.patterns)){
        wset(UD_KEYS.plans, JSON.stringify(d.plans));
        var ap=d.plans.patterns.find(function(p){ return String(p.id)===String(d.plans.active); }) || d.plans.patterns[0];
        wset(UD_KEYS.plan, JSON.stringify(ap? (ap.ids||[]) : []));
      }
      if(Array.isArray(d.cals)) wset(UD_KEYS.cals, JSON.stringify(d.cals));
      if(d.calsDeleted && typeof d.calsDeleted==='object') wset(UD_KEYS.calsDeleted, JSON.stringify(d.calsDeleted));
      if(Array.isArray(d.words)) wset(UD_KEYS.words, JSON.stringify(d.words));
      if(d.heat && typeof d.heat==='object') wset(UD_KEYS.heat, JSON.stringify(d.heat));
      if(d.memos && typeof d.memos==='object') wset(UD_KEYS.memos, JSON.stringify(d.memos));
      if(Array.isArray(d.siglog)) wset(UD_KEYS.siglog, JSON.stringify(d.siglog));
      if(d.ssettings && typeof d.ssettings==='object') wset(UD_KEYS.ssettings, JSON.stringify(d.ssettings));
      if(d.aliases && typeof d.aliases==='object') wset(UD_KEYS.aliases, JSON.stringify(d.aliases));
      if(Array.isArray(d.snippets)) wset(UD_KEYS.snippets, JSON.stringify(d.snippets));
      if(Array.isArray(d.mytt)) wset(UD_KEYS.mytt, JSON.stringify(d.mytt));
      if(Array.isArray(d.myttpins)) wset(UD_KEYS.myttpins, JSON.stringify(d.myttpins));
      if(Array.isArray(d.ttf)) wset(UD_KEYS.ttf, JSON.stringify(d.ttf));
      if(d.oshicalc && typeof d.oshicalc==='object' && !Array.isArray(d.oshicalc)) wset(UD_KEYS.oshicalc, JSON.stringify(d.oshicalc));
      if(Array.isArray(d.frames)) wset(UD_KEYS.frames, JSON.stringify(d.frames));
      if(d.views && typeof d.views==='object') wset(UD_KEYS.views, JSON.stringify(d.views));
      if(d.logs && typeof d.logs==='object') wset(UD_KEYS.logs, JSON.stringify(d.logs));
      if(Array.isArray(d.chklist)) wset(UD_KEYS.chklist, JSON.stringify(d.chklist));
      if(Array.isArray(d.chkimports)) wset(UD_KEYS.chkimports, JSON.stringify(d.chkimports));
      if(Array.isArray(d.chkdeleted)) wset(UD_KEYS.chkdeleted, JSON.stringify(d.chkdeleted));
      if(d.intakeq && typeof d.intakeq==='object') wset(UD_KEYS.intakeq, JSON.stringify(d.intakeq));
      if(Array.isArray(d.chkhist)) wset(UD_KEYS.chkhist, JSON.stringify(d.chkhist));
      if(d.localcfg) localcfgWrite(d.localcfg);
      if(d.del && typeof d.del==='object') delSave(delMergeMaps(delLoad(), d.del));
      /* 統合結果を削除検知の基準にする（クラウドから来た項目を
         後で解除したときに墓標が付き、来たばかりの項目を
         再追加と誤認しない） */
      try{ delSnapSync(d, bridge? bridge.read() : null); }catch(e2){}
    }catch(e){ writeFailed=true; }
    /* 2026-12-31: 端末への書き込み失敗（容量不足等）を無言にしない。
       一部だけ書けた状態で送信すると、欠けた分でクラウドを上書きする。
       失敗の印を残し、送信側はこの印がある間は送らない */
    try{
      if(writeFailed) localStorage.setItem('kg_ud_writefail_v1','1');
      else localStorage.removeItem('kg_ud_writefail_v1');
    }catch(e){}
    return !writeFailed;
  }

  /* ===== userdata 送信の競合対策（2026-12-31） =====
     従来は端末の userdata 全体でクラウドを上書きしていたため、他端末で
     変更された分をこの端末がまだ受け取っていないと、その変更を消して
     いた。送信時に「最後に確認したクラウドの更新時刻（base）」を添え、
     GAS側で食い違えば現在のクラウド分を返してもらい、統合してから
     送り直す（楽観ロック）。旧GAS（udmerge未対応）では従来経路へ退避 */
  var udBaseAt=null, udBaseKey='', udMergeUnsupported=false;
  function udNoteBase(key, at){ if(key && at){ udBaseKey=key; udBaseAt=Number(at)||null; } }
  async function udWriteCloud(data){
    var key=null, token=null, isMember=false;
    if(member && memberReady){ key='m:'+member.acct; isMember=true; }
    else if(user && initialized){ key=await googleKeyOf(user.id); token=await idToken(); if(!token) throw new Error('ログイン情報が確認できませんでした'); }
    else throw new Error('ログインが完了していません');
    if(udBaseKey!==key){ udBaseKey=key; udBaseAt=null; }
    if(udMergeUnsupported || !syncReady()){
      if(isMember) await memberSetMeta(member.acct, {userdata:data, udUpdatedAt:Date.now()});
      else await udGoogleSet(user.id, data);
      return data;
    }
    for(var attempt=0; attempt<3; attempt++){
      var ts=Date.now();
      var body={op:'udmerge', key:key, value:{userdata:data, udUpdatedAt:ts, baseUpdatedAt:udBaseAt}};
      if(token) body['tok'+'en']=token;
      var res;
      try{ res=await kvCall(body); }
      catch(e){
        if(e && /unknown op/.test(e.message||'')){
          udMergeUnsupported=true;
          if(isMember) await memberSetMeta(member.acct, {userdata:data, udUpdatedAt:Date.now()});
          else await udGoogleSet(user.id, data);
          return data;
        }
        throw e;
      }
      if(res && res.conflict){
        var cloudUd=res.userdata||null;
        if(cloudUd && !udValidateCloud(cloudUd)){ var ce=new Error('cloud userdata corrupt'); ce.code='kg-corrupt'; throw ce; }
        udBaseAt=Number(res.udUpdatedAt)||null;
        if(cloudUd){
          var merged=udMerge(data, cloudUd);
          udWriteLocal(merged);
          try{ applyFavTombstones(merged.del||{}); }catch(_){}
          data=merged;
        }
        continue;
      }
      udBaseAt=ts;
      docCacheMerge(key, {userdata:data, udUpdatedAt:ts});
      /* 保険（Firestore）へも best-effort で書く（従来経路と同じ） */
      if(client){
        try{
          if(isMember) await fsTimeout(client.setDoc(client.doc(client.db,'memberdata',member.acct), {userdata:data, udUpdatedAt:ts}, {merge:true}), '同期がタイムアウトしました');
          else await fsTimeout(client.setDoc(client.doc(client.db,'users',user.id,'userdata','main'), {data:data, updatedAt:ts}), '同期がタイムアウトしました');
        }catch(_){}
      }
      return data;
    }
    var xe=new Error('同期の競合が続いています'); xe.code='kg-busy'; throw xe;
  }
  /* 巨大データ対策（2026-12-31）: 上限超で恒常的に同期できない状態を
     作らない。履歴・集計系から順に間引いて送る。間引いた分は端末内に
     残り、統合は和集合・新しい方優先なので他端末の分も消えない。
     核心（行きたい/リスト/マイタブ/設定/フォロー/メモ/下書き）は残す */
  function udShrinkForSync(data, limit){
    var out=udClone(data);
    function size(){ try{ return JSON.stringify(out).length; }catch(e){ return 0; } }
    if(size()<=limit) return out;
    var steps=[
      function(){ if(Array.isArray(out.siglog)) out.siglog=out.siglog.slice(-100); },
      function(){ if(Array.isArray(out.chkhist)) out.chkhist=out.chkhist.slice(-100); },
      function(){ out.views={}; },
      function(){ out.heat={}; },
      function(){ if(Array.isArray(out.frames)) out.frames=out.frames.slice(-2000); },
      function(){ if(out.logs && typeof out.logs==='object'){ var ks=Object.keys(out.logs).sort(function(a,b){ return (Number(out.logs[b]&&out.logs[b].u)||0)-(Number(out.logs[a]&&out.logs[a].u)||0); }); var keep={}; ks.slice(0,2000).forEach(function(k){ keep[k]=out.logs[k]; }); out.logs=keep; } },
      function(){ if(Array.isArray(out.chklist)) out.chklist=out.chklist.slice(-3000); },
      function(){ out.siglog=[]; out.chkhist=[]; },
      function(){ if(out.localcfg){ ['draft','drafts'].forEach(function(k){ if(out.localcfg[k] && out.localcfg[k].v && out.localcfg[k].v.length>100000) out.localcfg[k]={v:null, at:out.localcfg[k].at||0}; }); } }
    ];
    for(var i=0;i<steps.length && size()>limit;i++){ try{ steps[i](); }catch(e){} }
    return out;
  }
  var udBusy=false, udLastSig='';
  async function udPushNow(force){
    if(syncSuspended()) return false;
    /* v1086: 送信中に「成功」を返すと、ログアウト時の最終送信確認が
       素通りして端末データを消してしまう。強制送信（ログアウト・手動・
       復帰時）は送信中の完了を待ってから自分の分を送る */
    if(udBusy && force){ for(var wi=0; wi<400 && udBusy; wi++){ await new Promise(function(r){ setTimeout(r,250); }); } if(udBusy) return false; }
    else if(udBusy) return true;
    if(cloudBlocked()){ scheduleCloudRecover(); return false; }
    var sig=udRawSig(); if(!sig) return false; if(!force && sig===udLastSig) return true;
    /* v1087: 未送信の印を端末に残す（再読み込み後も未送信と分かる・送り直す） */
    try{ localStorage.setItem('kg_ud_dirty_v1','1'); }catch(e){}
    if(!(member && memberReady) && !(user && initialized)) return false;
    /* 2026-12-31: 端末への書き込み失敗が残っている間は送らない。
       一部だけ書けた状態の送信でクラウドの正常分を欠けさせない */
    try{ if(localStorage.getItem('kg_ud_writefail_v1')==='1'){ noteCloudFail({code:'kg-corrupt', message:'端末への保存に失敗した分があるため送信を止めています'}); return false; } }catch(e){}
    var data=udReadLocal();
    /* 2026-12-31: 端末内JSONが壊れている分は空として送らない。
       まずクラウドから統合して直し、それでも壊れていれば送らない */
    if(Object.keys(udCorruptKeys).length && !udPushNow.healing){
      udPushNow.healing=true;
      try{ await udPullMerge(); }catch(e){}
      udPushNow.healing=false;
      data=udReadLocal();
      if(Object.keys(udCorruptKeys).length){
        noteCloudFail({code:'kg-corrupt', message:'端末内データの一部が壊れているため送信を止めています（クラウド側は上書きしていません）'});
        return false;
      }
    }
    /* 読み取り副作用（メタ・墓標スナップショット）後の署名を送信分とする */
    sig=udRawSig();
    /* 巨大データは履歴・集計系を間引いて送る（恒常失敗にしない） */
    try{ data=udShrinkForSync(data, 800000); }catch(e){}
    try{ if(JSON.stringify(data).length>900000){ var te=new Error('value too large'); te.code='kg-too-large'; noteCloudFail(te); syncPanelRender(); return false; } }catch(e){ return false; }
    udBusy=true;
    try{
      if(udPushNow.retryT){ clearTimeout(udPushNow.retryT); udPushNow.retryT=null; }
      await udWriteCloud(data);
      udLastSig=sig; noteCloudOk(); markSynced(); udPushNow.retryN=0;
      if(member && memberReady) memberPushFavorites(member.acct).catch(function(){});
      /* 送信中に端末で変更があった分（競合統合で書き戻した分を含む）は
         未送信として残し、続けて送る。成功扱いで消さない */
      if(udRawSig()===sig){ try{ localStorage.removeItem('kg_ud_dirty_v1'); }catch(e){} }
      else { try{ localStorage.setItem('kg_ud_dirty_v1','1'); }catch(e){} setTimeout(function(){ udPushNow(true); }, 1500); }
      syncPanelRender();
      return true;
    }catch(e){ noteCloudFail(e);
      /* 失敗しても端末内データは無事で未送信の印も残る。間隔を空けて
         自動再送し続ける（上限間隔5分、成功するまで消さない） */
      var rn=(udPushNow.retryN||0); udPushNow.retryN=rn+1;
      if(!udPushNow.retryT){ udPushNow.retryT=setTimeout(function(){ udPushNow.retryT=null; udPushNow(true); }, [12000,30000,60000,120000,300000][Math.min(rn,4)]); }
      return false; }
    finally{ udBusy=false; }
  }
  var udPushSoonTimer=null;
  function udPushSoon(){
    try{ localStorage.setItem('kg_ud_dirty_v1','1'); }catch(e){}
    if(syncSuspended()) return;
    if(udPushSoonTimer) clearTimeout(udPushSoonTimer);
    udPushSoonTimer=setTimeout(function(){
      udPushSoonTimer=null;
      if(window.kgIdle) window.kgIdle(function(){ udPushNow(); },0,{key:"account-push",priority:30});
      else udPushNow();
    }, 700);
  }
  window.kgUdPushSoon=udPushSoon;
  function udArmWatchers(){
    if(udArmWatchers.done || kgIsChildWin()) return; udArmWatchers.done=true;
    window.addEventListener('kg:prefs-change', udPushSoon);
    window.addEventListener('storage', function(e){
      if(e.key===UD_KEYS.prefs || e.key===UD_KEYS.prefsMeta){
        if(window.kgReloadPrefsFromStorage) window.kgReloadPrefsFromStorage();
        udPushSoon();
      }
    });
    /* 非表示中は定期送信を止める（隠れる瞬間と復帰時に送るため取りこぼしなし。
       udPushNow は毎回 udSig で端末データ全体を読み直して文字列化する） */
    setInterval(function(){ if(document.hidden) return; if(window.kgIdle) window.kgIdle(function(){ udPushNow(); },0,{key:"account-push",priority:30}); else udPushNow(); }, 45000);
    window.addEventListener('online', function(){
      noteCloudOk();
      if(window.kgIdle){
        window.kgIdle(function(){ udPushNow(true); },600,{key:"account-push",priority:30});
        window.kgIdle(function(){ udPullMerge(); },1400,{key:"account-pull",priority:32});
      }else{ udPushNow(true); udPullMerge(); }
    }); /* v382: 再接続で同期待ちを送る。v1085: 復帰時は一時停止も解除 */
    document.addEventListener('visibilitychange', function(){
      if(document.visibilityState==='hidden'){ udPushNow(); return; }
      /* v1124: 復帰直後の同期送信はアイドル時間へ（操作を先に受け付ける） */
      if(!cloudBlocked()){ if(window.kgIdle) window.kgIdle(function(){ udPushNow(); },1500,{key:"account-push",priority:30}); else setTimeout(udPushNow,1500); }
    });
    window.addEventListener('beforeunload', function(){ udPushNow(); });
  }
  /* v1086: 認証復元・会員復元が終わる前でも変更検知と定期送信を張る。
     復元待ちの間に保存した設定・下書き等が、復元完了後の定期チェックで
     確実に送られる（従来は udPullMerge まで検知自体が始まらなかった） */
  udArmWatchers();
  async function udPullMerge(){
    /* ログイン確定後に呼ぶ: クラウド側の userdata を端末へ統合し、
       変化があれば1回だけ再読み込みして画面へ反映する */
    if(syncSuspended()) return;
    udArmWatchers();
    if(cloudBlocked()) return;
    try{
      var cloud=null;
      if(member && memberReady){ var d=await memberDoc(member.acct); cloud=d? d.userdata : null; if(d) udNoteBase('m:'+member.acct, d.udUpdatedAt); }
      else if(user && initialized){ cloud=await udGoogleGet(user.id); }
      else return;
      /* 2026-12-31: 壊れた・部分的なクラウド応答は検証で止める。
         端末データもクラウドも上書きせず、理由つきで知らせる */
      if(cloud && !udValidateCloud(cloud)){ var ve=new Error('cloud userdata corrupt'); ve.code='kg-corrupt'; throw ve; }
      noteCloudOk(); markSynced(); udPullMerge.retryN=0;
      udArmWatchers();
      if(!cloud){ udLastSig=''; await udPushNow(); return; }
      var local0=udReadLocal();
      var before=udRawSig();
      var merged=udMerge(local0, cloud);
      /* v1086: 取得中に端末側で保存が起きていたら、古い読み取りで
         統合結果を書き戻して新しい保存を潰さない。最新の端末分で
         統合し直してから書く */
      for(var mg=0; mg<3 && udRawSig()!==before; mg++){ local0=udReadLocal(); before=udRawSig(); merged=udMerge(local0, cloud); }
      udWriteLocal(merged);
      /* v1103: 別端末で解除された推し・お気に入りをこの端末からも外し、
         クラウド側にも削除を送る（古い端末値の和集合で戻さない） */
      try{ applyFavTombstones(merged.del||{}); }catch(e){}
      /* 統合結果がクラウドと同一なら書き戻さない（v156）: 変化なしの
         書き込みは入口のロックを無駄に取り、詰まりを悪化させる */
      if(JSON.stringify(merged)!==JSON.stringify(cloud)){
        try{
          await udWriteCloud(udShrinkForSync(merged, 800000));
          udLastSig=udRawSig();
        }catch(e){
          /* v1086: 書き戻しに失敗したのに送信済み扱いにすると、定期
             チェックが差分なしと判定して二度と送らなかった。未送信と
             して残し、自動再送する */
          udLastSig=''; noteCloudFail(e);
          setTimeout(function(){ udPushNow(true); }, 12000);
        }
      } else {
        udLastSig=udRawSig();
      }
      if(udLastSig && udRawSig()===udLastSig){ try{ localStorage.removeItem('kg_ud_dirty_v1'); }catch(e){} }
      /* 子ウィンドウ（?kewin=1）では読み直しをしない。編集中・表示中の窓が
         同期マージの読み直しで消えると、開いた画面がリセットされて使えない（v744） */
      /* v1087: チェックリスト・タイムテーブル管理の操作中は再読み込みで
         画面をリセットしない（統合結果は端末内に保存済み） */
      var chkOpen=false; try{ var _co=document.getElementById('kgChkOv'); chkOpen=!!(_co && _co.style.display!=='none'); var _as=document.getElementById('admSheet'); if(_as && _as.classList.contains('open')) chkOpen=true; }catch(e){}
      /* v1124: 同期マージの反映でページを再読み込みしない（Kota指示
         2026-12-18「勝手な再読み込みなしに」）。統合結果は端末内に
         保存済みなので、状態を読み直してアイドル時間に描き直すだけにする。
         チェックリスト・管理画面・子ウィンドウの操作中は描き直しもしない */
      if(before!==udLastSig && !chkOpen && !/[?&]kewin=1(&|$)/.test(location.search||'')){
        var kgApplyMerged=function(){
          try{ if(window.resyncLocalState) window.resyncLocalState(); }catch(e){}
          try{ if(window.render) window.render(); }catch(e){}
          try{ window.dispatchEvent(new CustomEvent('kg:userdata-merged')); }catch(e){}
        };
        if(window.kgIdle) window.kgIdle(kgApplyMerged,600,{key:"account-apply",priority:18,interactionHold:false}); else setTimeout(kgApplyMerged,600);
      }
    }catch(e){ noteCloudFail(e); /* 読めなくても端末内データで継続する。間隔を空けて自動でやり直す（破損・認証など再送で直らないものは繰り返さない） */ if(syncErrTransient(e)){ var prn=(udPullMerge.retryN||0); udPullMerge.retryN=prn+1; if(udPullMerge.retryT) clearTimeout(udPullMerge.retryT); udPullMerge.retryT=setTimeout(function(){ udPullMerge.retryT=null; udPullMerge(); }, [30000,60000,120000,300000][Math.min(prn,3)]); } }
  }
  async function activateMember(acct, code, fromRestore){
    var d = await memberDoc(acct);
    if(!d) return false;
    if(d.roleStatus==='revoked'){ if(fromRestore){ try{ localStorage.removeItem('kg_member_session_v2'); }catch(_){} memberCookieWrite(null); } return false; }
    member = {acct:acct, code:code||null, role:d.role||null, linkName:d.linkName||null};
    if(!fromRestore){ memberSetMeta(acct, {lastLoginAt:Date.now()}).catch(function(){}); }
    saveMemberSession();
    renderMember(); renderState();
    if(syncAutoOff()){ text('自動同期はオフです。この端末のデータは自動では送受信されません。同期パネルから手動で実行できます。'); syncPanelRender(); return true; }
    if(localStorage.getItem('kg_member_selected_v2')===acct){ var cd=delFilterFav(delLoad(),cloudOf(d)); var lc=delFilterFav(delLoad(),bridge.read()); ['event','artist'].forEach(function(k){ var s=new Set(cd[k]); lc[k].forEach(function(v){ s.add(v); }); cd[k]=Array.from(s); }); bridge.replace(cd); memberReady=true; text('同期済み（会員コード）。'); scheduleMemberPush(); udPullMerge(); }
    else {
      /* 会員コードの初回ログインも自動で統合して同期を始める（v151） */
      pendingMemberCloud=cloudOf(d);
      await applyMemberChoice(true);
      if(!memberReady){ choiceMode='member'; parts(false, !user, !!user, true); text('同期方法を選んでください。'); if(!fromRestore){ bootChoicePending=true; renderState(); } }
    }
    return true;
  }
  async function applyMemberChoice(merge){
    if(!member) return;
    try {
      var cloud = pendingMemberCloud || {event:[],artist:[]};
      cloud=delFilterFav(delLoad(),cloud);
      if(merge){ var local=delFilterFav(delLoad(),bridge.read()); ['event','artist'].forEach(function(k){ var s=new Set(cloud[k]); local[k].forEach(function(v){s.add(v);}); cloud[k]=Array.from(s); }); }
      bridge.replace(cloud);
      await memberPushFavorites(member.acct);
      localStorage.setItem('kg_member_selected_v2', member.acct);
      memberReady=true; pendingMemberCloud=null; applyMemberChoice.retries=0;
      parts(false, !user, !!user, false);
      text('同期済み（会員コード）。'); udPullMerge();
    } catch(e){ noteCloudFail(e); text('同期に失敗しました（'+((e&&e.code)||'エラー')+'）。端末内データは保持されています。');
      /* 一時的な失敗で初回統合が止まると、会員コード経路でも同期が始まら
         ないままになる。少し待って自動でやり直す（v242、Google経路の
         v241と同じ自己回復） */
      var acct0=member.acct, rn=(applyMemberChoice.retries||0);
      if(rn<3){ applyMemberChoice.retries=rn+1; setTimeout(function(){ if(member && member.acct===acct0 && !memberReady) applyMemberChoice(merge); }, [10000,30000,60000][rn]); }
    }
  }
  function noBackend(){ return !syncReady() && !client; }
  $('kg-code-issue').onclick=async function(){
    if(noBackend()){ text('接続の準備中です。少し待ってからお試しください。'); return; }
    if(member){ text('すでに会員コードでログイン中です。'); return; }
    var ibtn=this; ibtn.disabled=true;
    try {
      text('Googleアカウントで本人確認をしています…');
      var gh=await googleVerify();
      var bound=await idxGet('r:', gh);
      if(bound){ text('このGoogleアカウントには、すでに会員コードのアカウントがあります。コードでログインしてください。コードを失くした場合は「コードを失くした方」から新しいコードを発行できます。'); return; }
      var acct=newAcct(); var code=newCode(); var ch=await codeHashOf(code);
      var local=bridge.read();
      await memberWriteFields(acct, {events:local.event, artists:local.artist, updatedAt:Date.now(), codeHash:ch, googleHash:gh});
      await idxSet('c:', ch, acct);
      await idxSet('r:', gh, acct);
      member={acct:acct, code:code}; saveMemberSession();
      localStorage.setItem('kg_member_selected_v2', acct);
      memberReady=true; renderMember(); renderState(); udPullMerge();
      text('会員コードを発行しました。コードを控えてください。コードは、このGoogleアカウントに紐づけました。');
    } catch(e){ text('コードを発行できませんでした（'+((e&&e.code)||(e&&e.message)||'エラー')+'）。本人確認が完了していない可能性があります。通信を確認してもう一度お試しください。'); } finally { ibtn.disabled=false; }
  };
  $('kg-code-login').onclick=async function(){
    if(this.disabled) return;
    if(noBackend()){ text('接続の準備中です。少し待ってからお試しください。'); return; }
    var code=$('kg-code-input').value;
    if(normCode(code).length<20){ text('コードの形式が違うようです。'); return; }
    var lbtn=this; lbtn.disabled=true;
    try {
      var ch=await codeHashOf(code);
      var acct=await idxGet('c:', ch);
      if(!acct){ text('そのコードが見つかりませんでした。'); return; }
      if(member && member.acct!==acct){
        /* アカウント切り替え（Kota決定 2026-11-25、v158）: 切り替え先の
           Google再認証が必須で、切り替え時に新しいコードの発行も必須（旧コードは無効化） */
        text('アカウントを切り替えます。切り替え先のGoogleアカウントで本人確認をしています…');
        var gh2=await googleVerify();
        var td=await memberDoc(acct);
        if(td && td.googleHash && td.googleHash!==gh2){ text('別のGoogleアカウントでは切り替えできません。切り替え先に紐づいたGoogleで本人確認してください。'); return; }
        if(td && !td.googleHash){ await memberSetMeta(acct, {googleHash:gh2}); await idxSet('r:', gh2, acct); }
        if(!await activateMember(acct, code)){ text('データが見つかりませんでした。'); return; }
        var ncode=await issueNewCodeFor(acct);
        if(member){ member.code=ncode; saveMemberSession(); renderMember(); }
        text('アカウントを切り替えました。新しいコードを発行しました（今までのコードは使えません）。新しいコード：'+ncode);
        return;
      }
      if(!await activateMember(acct, code)) text('データが見つかりませんでした。');
    } catch(e){ text('ログインできませんでした（'+((e&&e.code)||'エラー')+'）。接続できない可能性があります。通信を確認してもう一度お試しください。'); } finally { lbtn.disabled=false; }
  };
  $('kg-google-recover').onclick=async function(){
    if(this.disabled) return;
    if(noBackend()){ text('接続の準備中です。少し待ってからお試しください。'); return; }
    if(member){ text('すでに会員コードでログイン中です。再発行は「コードを再発行」から行えます。'); return; }
    var rbtn=this; rbtn.disabled=true;
    try {
      text('Googleアカウントで本人確認をしています…');
      var gh=await googleVerify();
      var acct=await idxGet('r:', gh);
      if(!acct){ text('このGoogleアカウントに紐づいたアカウントが見つかりませんでした。'); return; }
      if(!await activateMember(acct, null)){ text('データが見つかりませんでした。'); return; }
      var ncode=await issueNewCodeFor(acct);
      if(member){ member.code=ncode; saveMemberSession(); renderMember(); }
      text('本人確認できました。新しいコードを発行してログインしました（今までのコードは使えません）。新しいコード：'+ncode);
    } catch(e){ text('ログインできませんでした（'+((e&&e.code)||(e&&e.message)||'エラー')+'）。通信を確認してもう一度お試しください。'); } finally { rbtn.disabled=false; }
  };
  $('kg-code-copy').onclick=function(){ if(!member||!member.code)return; if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(member.code).then(function(){ text('コードをコピーしました。'); }, function(){ text('コピーできませんでした。コードをメモしてください。'); }); } };
  $('kg-code-reissue').onclick=function(){ if(!member||noBackend()) return; $('kg-code-reissue-confirm').hidden=false; };
  $('kg-code-reissue-no').onclick=function(){ $('kg-code-reissue-confirm').hidden=true; };
  $('kg-code-reissue-yes').onclick=async function(){
    $('kg-code-reissue-confirm').hidden=true;
    if(!member||noBackend()||this.disabled) return;
    var ribtn=this; ribtn.disabled=true;
    try {
      text('Googleアカウントで本人確認をしています…');
      var gh=await googleVerify();
      var d=await memberDoc(member.acct);
      if(d && d.googleHash && d.googleHash!==gh){ text('別のGoogleアカウントでは再発行できません。このアカウントに紐づいたGoogleで本人確認してください。'); return; }
      if(d && !d.googleHash){ await memberSetMeta(member.acct, {googleHash:gh}); await idxSet('r:', gh, member.acct); }
      var code=await issueNewCodeFor(member.acct);
      member.code=code; saveMemberSession(); renderMember();
      text('新しいコードを発行しました。控えてください。');
    } catch(e){ text('再発行できませんでした（'+((e&&e.code)||(e&&e.message)||'エラー')+'）。'); } finally { ribtn.disabled=false; }
  };
  $('kg-bind-google').onclick=async function(){
    if(!member||noBackend()||this.disabled) return;
    var bbtn=this; bbtn.disabled=true;
    try {
      text('Googleアカウントで本人確認をしています…');
      var gh=await googleVerify();
      var bound=await idxGet('r:', gh);
      if(bound && bound!==member.acct){ text('このGoogleアカウントは、別のアカウントに紐づいています。'); return; }
      await memberSetMeta(member.acct, {googleHash:gh});
      await idxSet('r:', gh, member.acct);
      refreshBindBlock();
      text('Googleアカウントと紐づけました。今後、コードの再発行にはこのGoogleでの本人確認が必要です。');
    } catch(e){ text('紐づけできませんでした（'+((e&&e.code)||(e&&e.message)||'エラー')+'）。'); } finally { bbtn.disabled=false; }
  };
  $('kg-code-logout').onclick=function(){ if(!member)return; $('kg-code-logout-confirm').hidden=false; };
  $('kg-code-logout-no').onclick=function(){ $('kg-code-logout-confirm').hidden=true; };
  $('kg-code-logout-yes').onclick=async function(){
    $('kg-code-logout-confirm').hidden=true;
    if(!member)return;
    /* v1087: 自動同期オフでも最終送信してからログアウトする（未送信を消さない） */
    var okFlushM=await withBypass(function(){ return udPushNow(true); }); if(!okFlushM){ text('最後の変更をクラウドへ送れなかったため、ログアウトを中止しました。通信状態を確認して、もう一度お試しください。'); return; } try{ await memberPushFavorites(member.acct); }catch(eM){ text('推し・お気に入りをクラウドへ送れなかったため、ログアウトを中止しました。通信状態を確認して、もう一度お試しください。'); return; }
    localStorage.removeItem('kg_member_session_v2'); localStorage.removeItem('kg_member_selected_v2'); localStorage.removeItem('kg_member_code_v1'); localStorage.removeItem('kg_member_selected_v1');
    memberCookieWrite(null);
    try{ sessionStorage.removeItem('kg_ud_reloaded'); }catch(_){}
    member=null; memberReady=false; pendingMemberCloud=null; renderMember(); renderState();
    wipeLocalUserData();
    text('ログアウトしました。');
    setTimeout(function(){ location.reload(); }, 400);
  };
  /* 状態表記（Kota、2026-11-23）：ログイン中かどうかをヘッダーのボタン自体に表示する。
     ゲスト利用は一時的な端末向け（端末内だけに保存し、終了時に消せる）。 */
  var GUEST_FLAG='kg_guest_mode_v1';
  function guestOn(){ try{ return localStorage.getItem(GUEST_FLAG)==='1'; }catch(_){ return false; } }
  var bootChoicePending=false;
  /* 2026-12-25 Kota報告: ヘッダーが無条件で「同期ON」と出ていたため、実際には
     同期に失敗していてもログイン中だと信じてしまい、管理者モードが「不安定」に
     見えた。最後に同期できた時刻（kg_last_sync_v1）と最後に記録された同期エラー
     （kg_last_cloud_err_v1.t）を比較し、エラーが成功より新しい時はヘッダーも
     「同期エラー」と表示する。文言を出すだけの読み取りで、送信・認証には触れない。 */
  function syncHealth(){
    var okT=0, errT=0;
    try{ okT=Number(localStorage.getItem('kg_last_sync_v1')||0)||0; }catch(_){}
    try{ var er=JSON.parse(localStorage.getItem('kg_last_cloud_err_v1')||'null'); if(er && er.t) errT=Number(er.t)||0; }catch(_){}
    if(errT && errT>okT) return 'err';
    if(okT) return 'ok';
    return 'unknown';
  }
  function syncVerdict(){ var h=syncHealth(); return h==='err'? '（同期エラー）' : h==='ok' ? '（同期ON）' : '（未同期）'; }
  function stateLabel(){
    var sv=syncVerdict();
    if(adminOn()){
      if(user||member) return bootChoicePending? '管理者モード（同期は選択待ち）' : '管理者モード'+sv;
      if(bootRestoring) return '管理者モード（復旧中）';
      return '管理者モード（未同期）';
    }
    if(bootRestoring && !user && !member) return 'ログイン復旧中…';
    if(user) return bootChoicePending? 'ログイン中（同期は選択待ち）' : 'ログイン中'+sv;
    if(member) return bootChoicePending? 'ログイン中（会員コード・同期は選択待ち）' : (syncHealth()==='err' ? 'ログイン中（会員コード・同期エラー）' : 'ログイン中（会員コード）');
    if(guestOn()) return 'ゲスト利用中';
    return '未ログイン / 同期';
  }
  var kgStandalone=null;
  function kgIsStandalone(){ if(kgStandalone===null){ try{ kgStandalone=!!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone===true); }catch(_){ kgStandalone=false; } } return kgStandalone; }
  function renderAdminCheck(){
    var el=$('kg-admin-check'); if(!el) return;
    if(!adminOn()) return;
    if(!user){ el.textContent='⚠ 管理者モードは有効ですが、Googleログインを確認できません。このままでは新規登録・修正の送信はできません。上の「Googleでログイン」からログインし直してください。'; return; }
    var h=adminTokenOk;
    if(h===true){ el.textContent='✓ 管理者として認識されています（本人確認OK）。新規登録・修正の送信ができます。'; return; }
    if(h===false){ el.textContent='⚠ 管理者の本人確認トークンを取得できません。少し待ってから「再確認」を押してください。何度も失敗する場合は、一度ログアウトしてからログインし直すと直ることがあります。'; return; }
    el.textContent='管理者認識: 「この端末の管理者認識を再確認する」で、このGoogleアカウントが管理者として認識されているか確認できます。';
  }
  var adminTokenOk=null;
  var adminRechecking=false;
  async function adminRecheck(){
    if(adminRechecking) return; adminRechecking=true;
    var el=$('kg-admin-check'); if(el) el.textContent='管理者認識を確認しています…';
    try{
      if(!user){ adminTokenOk=null; renderAdminCheck(); return; }
      var h2=await sha256hex(String(user.email||'').trim().toLowerCase());
      if(h2!==ADMIN_EMAIL_HASH){ try{ localStorage.removeItem(ADMIN_FLAG); }catch(_){} renderAdmin(); if(el) el.textContent='⚠ このGoogleアカウント（'+(user.email||'')+'）は管理者として認識されませんでした。管理者モードをこの端末で解除しました。管理者のGoogleアカウントでログインし直すと、再び管理者モードになります。'; return; }
      try{ localStorage.setItem(ADMIN_FLAG,'1'); }catch(_){}
      var t=''; try{ t=await window.kgCurrentIdToken(true); }catch(_){}
      adminTokenOk=!!t;
      renderAdminCheck();
    }catch(e){ adminTokenOk=null; if(el) el.textContent='確認に失敗しました（'+((e&&e.message)||'エラー')+'）。通信を確認してください。'; }
    finally{ adminRechecking=false; }
  }
  function renderState(){
    var b=$('kg-account-open'); if(b) b.textContent=stateLabel();
    var sah=$('kg-standalone-hint'); if(sah) sah.hidden=!kgIsStandalone();
    renderAdminCheck();
    syncPanelRender();
    var go=$('kg-guest-off'), gn=$('kg-guest-on'); var g=guestOn(); if(go) go.hidden=g; if(gn) gn.hidden=!g;
  }
  $('kg-guest-start').onclick=function(){
    try{ localStorage.setItem(GUEST_FLAG,'1'); }catch(_){}
    renderState();
    text('ゲスト利用中です。推し・お気に入りはこの端末にだけ保存されます。');
  };
  $('kg-guest-end').onclick=function(){ var c=$('kg-guest-end-confirm'); if(c) c.hidden=false; };
  $('kg-guest-end-no').onclick=function(){ var c=$('kg-guest-end-confirm'); if(c) c.hidden=true; };
  $('kg-guest-end-yes').onclick=function(){
    var c=$('kg-guest-end-confirm'); if(c) c.hidden=true;
    try{ localStorage.removeItem(GUEST_FLAG); }catch(_){}
    wipeLocalUserData();
    renderState();
    text('ゲスト利用を終了し、この端末のデータを消去しました。');
    setTimeout(function(){ location.reload(); }, 400);
  };

  /* ================= アーティスト・主催者コード（管理者発行） =================
     Kota指示 2026-11-26、仕様 docs/specs/artist-organizer-code-issuance-spec-20261126.md。
     自己登録は作らず、管理者がコードを発行してプロフィールと紐づけて管理する。
     台帳はアカウント用シートの r: 台帳行（入口のキー規則 ^[mcrg]:[a-f0-9]{64}$ に
     合う固定ハッシュ）に置き、管理者発行分だけを載せる（閲覧者の通常コードは対象外）。
     アカウント本体（m:行）には role / linkName / issuedAt / roleStatus を保持する。
     紐づけ（Google本人確認）は相手の初回ログイン時に、既存の紐づけ案内
     （kg-bind-block）でそのまま行われる。無効化は索引 c: を消し、
     activateMember でも roleStatus==='revoked' を弾く（端末に残った
     セッションでもログイン状態にならない） */
  var ROLE_REGISTRY_HASH=null, roleAdminLoaded=false;
  async function roleRegistryKey(){ if(!ROLE_REGISTRY_HASH) ROLE_REGISTRY_HASH=await sha256hex('kg-role-registry:v1'); return 'r:'+ROLE_REGISTRY_HASH; }
  /* GAS 20h: 台帳 r: は管理者認証必須。管理者IDトークンを token として付ける
     （旧GASでは余分な項目として無視される）。取得できない時は付けずに送り、
     旧GASでの従来動作を壊さない。認証復元待ち・子ウィンドウ借用は
     kgCurrentIdToken 側の既存仕組みに委ねる */
  async function roleRegistryToken(){
    try{ var t=await idToken(); if(t) return t; }catch(_){}
    try{ if(typeof window.kgCurrentIdToken==='function'){ var t2=await window.kgCurrentIdToken(); if(t2) return t2; } }catch(_){}
    return undefined;
  }
  async function roleRegistryRead(){ if(!syncReady()) throw backendMissing(); var v=await kvGet(await roleRegistryKey(), await roleRegistryToken()); return (v && Array.isArray(v.accounts)) ? v.accounts : []; }
  async function roleRegistryWrite(accounts){ await kvSet(await roleRegistryKey(), {accounts:accounts, updatedAt:Date.now()}, await roleRegistryToken()); }
  function roleLabel(role){ return role==='artist'? 'アーティスト' : role==='venue'? '会場' : '主催者'; }
  /* コード発行・再発行・無効化に合わせて、ガイド側プロフィールの「公認」
     フラグ（vf）を GAS（kg-editor の profileVerify）へ依頼する。
     失敗しても発行処理自体は止めない（2026-12-09）。 */
  function notifyProfileVerify(role, linkName, on){
    try {
      if (typeof window.KGSendPayload !== 'function' || !linkName) return;
      var p = window.KGSendPayload({
        kind: 'profileVerify', profileKind: role, targetName: linkName,
        verified: on ? 1 : 0, submitter: 'admin',
        _subject: '【公認フラグ】' + linkName, _template: 'table', _captcha: 'false'
      });
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* フラグの失敗で発行は止めない */ }
  }
  async function issueRoleCode(role, linkName, email){
    var accounts=await roleRegistryRead();
    var dup=accounts.find(function(a){ return a.status==='active' && a.role===role && a.linkName===linkName; });
    if(dup) throw new Error('同じ紐づけ先の有効なコードがすでにあります。再発行か無効化をしてから発行してください。');
    var acct=newAcct(); var code=newCode(); var ch=await codeHashOf(code); var now=Date.now();
    await memberWriteFields(acct, {events:[], artists:[], updatedAt:now, codeHash:ch, role:role, linkName:linkName, contactEmail:email||'', issuedAt:now, issuedBy:'admin', roleStatus:'active'});
    await idxSet('c:', ch, acct);
    accounts.push({acct:acct, role:role, linkName:linkName, contactEmail:email||'', issuedAt:now, status:'active'});
    await roleRegistryWrite(accounts);
    notifyProfileVerify(role, linkName, true);
    return code;
  }
  async function changeRoleLink(entry, newName){
    await memberSetMeta(entry.acct, {linkName:newName});
    docCacheDrop('m:'+entry.acct);
    var accounts=await roleRegistryRead();
    accounts.forEach(function(a){ if(a.acct===entry.acct) a.linkName=newName; });
    await roleRegistryWrite(accounts);
    if (entry.status === 'active' && entry.linkName && entry.linkName !== newName) {
      notifyProfileVerify(entry.role, entry.linkName, false);
      notifyProfileVerify(entry.role, newName, true);
    }
  }
  async function revokeRoleCode(entry){
    var d=await memberDoc(entry.acct);
    if(d && d.codeHash) await idxDel('c:', d.codeHash);
    await memberSetMeta(entry.acct, {roleStatus:'revoked'});
    docCacheDrop('m:'+entry.acct);
    var accounts=await roleRegistryRead();
    accounts.forEach(function(a){ if(a.acct===entry.acct) a.status='revoked'; });
    await roleRegistryWrite(accounts);
    notifyProfileVerify(entry.role, entry.linkName, false);
  }
  async function reissueRoleCode(entry){
    await memberSetMeta(entry.acct, {roleStatus:'active'});
    var code=await issueNewCodeFor(entry.acct);
    var accounts=await roleRegistryRead(); var now=Date.now();
    accounts.forEach(function(a){ if(a.acct===entry.acct){ a.status='active'; a.issuedAt=now; } });
    await roleRegistryWrite(accounts);
    notifyProfileVerify(entry.role, entry.linkName, true);
    return code;
  }
  function fmtDay(t){ if(!t) return '—'; var d=new Date(t); return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate(); }
  function fillRoleLinkList(){
    var dl=$('kg-role-link-list'); if(!dl) return;
    var names={artists:[], organizers:[], venues:[]};
    try{ if(bridge && bridge.profileNames) names=bridge.profileNames(); }catch(_){}
    var kind=($('kg-role-kind')||{}).value||'artist';
    var src=(kind==='artist'? names.artists : kind==='venue'? names.venues : names.organizers)||[];
    dl.innerHTML='';
    src.slice(0, 500).forEach(function(n){ var o=document.createElement('option'); o.value=n; dl.appendChild(o); });
  }
  async function renderRoleAdmin(){
    var listEl=$('kg-role-list'); if(!listEl) return;
    fillRoleLinkList();
    if(!syncReady()){ $('kg-role-list-status').textContent='同期の接続先が未設定のため、管理できません。'; return; }
    $('kg-role-list-status').textContent='一覧を読み込んでいます…';
    try{
      var accounts=await roleRegistryRead();
      roleAdminLoaded=true;
      if(!accounts.length){ listEl.innerHTML=''; $('kg-role-list-status').textContent='発行済みのアーティスト・主催者コードはまだありません。'; return; }
      $('kg-role-list-status').textContent='';
      listEl.innerHTML='';
      var rows=accounts.slice().reverse();
      for(var ri=0; ri<rows.length; ri++){
        var entry=rows[ri];
        var d=null; try{ d=await memberDoc(entry.acct); }catch(_){}
        var row=document.createElement('div');
        row.style.cssText='border-top:1px solid #ccc;padding:8px 0';
        var head=document.createElement('div');
        head.textContent=roleLabel(entry.role)+'：'+entry.linkName;
        head.style.fontWeight='700';
        var meta=document.createElement('div');
        meta.style.cssText='font-size:13px';
        meta.textContent='発行日：'+fmtDay(entry.issuedAt)+'／状態：'+(entry.status==='active'?'有効':'無効')+'／最終ログイン：'+((d&&d.lastLoginAt)? fmtDay(d.lastLoginAt) : '—')+(entry.contactEmail? '／申し込み：'+entry.contactEmail : '');
        var acts=document.createElement('div');
        var rb=document.createElement('button'); rb.type='button'; rb.textContent='再発行';
        rb.onclick=(function(en, btn){ return async function(){
          if(!confirm('新しいコードを発行します。今までのコードは使えなくなります。よろしいですか？')) return;
          btn.disabled=true;
          try{ var code=await reissueRoleCode(en); $('kg-role-issued').hidden=false; $('kg-role-issued-code').textContent=code; lastRoleIssued={role:en.role, linkName:en.linkName, email:en.contactEmail||''}; text('新しいコードを発行しました。控えて相手に渡してください。'); renderRoleAdmin(); }
          catch(e){ text('再発行できませんでした（'+((e&&e.message)||'エラー')+'）。'); }
          finally{ btn.disabled=false; }
        }; })(entry, rb);
        var vb=document.createElement('button'); vb.type='button'; vb.textContent='無効化'; vb.style.marginLeft='8px';
        if(entry.status!=='active') vb.disabled=true;
        vb.onclick=(function(en, btn){ return async function(){
          if(!confirm('このコードを無効化します。相手はログインできなくなります。よろしいですか？')) return;
          btn.disabled=true;
          try{ await revokeRoleCode(en); text('無効化しました。'); renderRoleAdmin(); }
          catch(e){ text('無効化できませんでした（'+((e&&e.message)||'エラー')+'）。'); }
          finally{ btn.disabled=false; }
        }; })(entry, vb);
        var eb=document.createElement('button'); eb.type='button'; eb.textContent='紐づけ変更'; eb.style.marginLeft='8px';
        var editDiv=document.createElement('div'); editDiv.hidden=true; editDiv.style.marginTop='6px';
        var ein=document.createElement('input'); ein.type='text'; ein.value=entry.linkName; ein.style.cssText='min-width:240px;padding:6px';
        var esb=document.createElement('button'); esb.type='button'; esb.textContent='保存'; esb.style.marginLeft='8px';
        eb.onclick=function(){ editDiv.hidden=!editDiv.hidden; };
        esb.onclick=(function(en, input, btn){ return async function(){
          var nn=(input.value||'').trim(); if(!nn){ text('紐づけ先を入力してください。'); return; }
          btn.disabled=true;
          try{ await changeRoleLink(en, nn); text('紐づけ先を変更しました。'); renderRoleAdmin(); }
          catch(e){ text('変更できませんでした（'+((e&&e.message)||'エラー')+'）。'); }
          finally{ btn.disabled=false; }
        }; })(entry, ein, esb);
        editDiv.appendChild(ein); editDiv.appendChild(esb);
        acts.appendChild(rb); acts.appendChild(vb); acts.appendChild(eb);
        row.appendChild(head); row.appendChild(meta); row.appendChild(acts); row.appendChild(editDiv);
        listEl.appendChild(row);
      }
    }catch(e){ $('kg-role-list-status').textContent='一覧を読み込めませんでした。通信を確認して「一覧を読み直す」を押してください。'; }
  }

  $('kg-role-issue').onclick=async function(){
    if(this.disabled) return;
    if(!adminOn()){ text('管理者モードが必要です。'); return; }
    if(noBackend()){ text('接続の準備中です。少し待ってからお試しください。'); return; }
    var role=$('kg-role-kind').value, linkName=($('kg-role-link').value||'').trim(), email=($('kg-role-email').value||'').trim();
    if(!linkName){ text('紐づけ先を入力してください。'); return; }
    var btn=this; btn.disabled=true;
    try{
      var code=await issueRoleCode(role, linkName, email);
      $('kg-role-issued').hidden=false; $('kg-role-issued-code').textContent=code;
      lastRoleIssued={role:role, linkName:linkName, email:email};
      $('kg-role-link').value=''; $('kg-role-email').value='';
      text('コードを発行しました。コードを控えて、相手に渡してください。');
      renderRoleAdmin();
    }catch(e){ text('発行できませんでした（'+((e&&e.message)||'エラー')+'）。'); }
    finally{ btn.disabled=false; }
  };
  var lastRoleIssued=null;
  function roleReplyText(code){
    var r=lastRoleIssued||{};
    var lines=[];
    lines.push('[KGコード発行] 関西イベントガイドのアカウント登録のご案内です。');
    lines.push('');
    if(r.linkName) lines.push(r.linkName+' 様');
    lines.push('関西イベントガイドの'+roleLabel(r.role||'artist')+'向け会員コードを発行しました。');
    lines.push('');
    lines.push('会員コード：'+code);
    lines.push('');
    lines.push('ログイン先：https://n2007osakadensi-art.github.io/Kansai-event-guide/');
    lines.push('画面右上の「未ログイン / 同期」ボタンから、上記の会員コードを入力してログインしてください。');
    lines.push('初回のみ、本人確認としてGoogleアカウントでの確認を行い、コードはそのGoogleアカウントに紐づきます。');
    lines.push('このコードは他人に教えないでください。');
    lines.push('このコードでログインすると、関西イベントガイドの中で、ご自身が関係するイベント（出演する公演／主催する公演／会場で開催される公演）の新規登録・修正を直接行えます。関係のないイベントは編集できません。既に登録されている公演は、新規登録ではなく、その公演を開いて修正してください。ご自身のプロフィール（紹介文や公式リンクなど）も、プロフィール画面の「プロフィールの追加・修正」から直接編集できます。更新内容は運営側で後から確認します。');
    return lines.join('\n');
  }
  $('kg-role-issued-mail').onclick=function(){ var c=$('kg-role-issued-code').textContent; if(!c){ text('先にコードを発行してください。'); return; } var t=roleReplyText(c); if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(t).then(function(){ text('返信文をコピーしました。申し込みメールへの返信に貼って送ってください。'); }, function(){ text('コピーできませんでした。'); }); } };
  $('kg-role-issued-copy').onclick=function(){ var c=$('kg-role-issued-code').textContent; if(c && navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(c).then(function(){ text('コードをコピーしました。'); }, function(){ text('コピーできませんでした。コードをメモしてください。'); }); } };
  $('kg-role-reload').onclick=function(){ renderRoleAdmin(); };
  $('kg-role-kind').addEventListener('change', fillRoleLinkList);
  $('kg-notice-send').onclick=async function(){
    var st=$('kg-notice-status');
    if(!adminOn()){ st.textContent='\u7ba1\u7406\u8005\u30e2\u30fc\u30c9\u304c\u5fc5\u8981\u3067\u3059\u3002'; return; }
    var cfgN=window.KG_EDITOR_CONFIG||{};
    var titleN=($('kg-notice-title').value||'').trim();
    if(!titleN && !($('kg-notice-embed').value||'').trim()){ st.textContent='\u30bf\u30a4\u30c8\u30eb\u304b\u3001SNS\u6295\u7a3f\u306eURL\u3092\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044\u3002'; return; }
    if(!cfgN.formAction && !cfgN.uploadEndpoint){ st.textContent='\u9001\u4fe1\u5148\u304c\u672a\u8a2d\u5b9a\u3067\u3059\u3002'; return; }
    var payloadN={ kind:'notice', title:titleN, body:($('kg-notice-body').value||'').trim(), embed:($('kg-notice-embed').value||'').trim(), url:($('kg-notice-url').value||'').trim(), urlLabel:($('kg-notice-urllabel').value||'').trim(), submitter:'admin', _subject:'\u3010\u304a\u77e5\u3089\u305b\u6295\u7a3f\u3011'+titleN };
    var btnN=this; btnN.disabled=true; st.textContent='\u9001\u4fe1\u3057\u3066\u3044\u307e\u3059\u2026';
    try{
      var ctlN=('AbortController' in window)? new AbortController():null;
      var timerN=ctlN? setTimeout(function(){ ctlN.abort(); },25000):null;
      var rN=await window.KGSendPayload(payloadN, ctlN);
      if(timerN) clearTimeout(timerN);
      if(!(rN && (rN.ok || rN.uncertain))) throw new Error('send failed');
      st.textContent='\u9001\u4fe1\u3057\u307e\u3057\u305f\u3002\u78ba\u8a8d\u5f8c\u306b\u300c\u304a\u77e5\u3089\u305b\u300d\u3078\u53cd\u6620\u3055\u308c\u307e\u3059\u3002';
      $('kg-notice-title').value=''; $('kg-notice-body').value=''; $('kg-notice-embed').value=''; $('kg-notice-url').value=''; $('kg-notice-urllabel').value='';
    }catch(e){ st.textContent='\u9001\u4fe1\u306e\u78ba\u8a8d\u304c\u3067\u304d\u307e\u305b\u3093\u3067\u3057\u305f\u3002\u5c4a\u3044\u3066\u3044\u308b\u5834\u5408\u304c\u3042\u308b\u306e\u3067\u3001\u5c11\u3057\u6642\u9593\u3092\u304a\u3044\u3066\u304b\u3089\u78ba\u8a8d\u3057\u3066\u304f\u3060\u3055\u3044\u3002'; }
    finally{ btnN.disabled=false; }
  };
  /* 管理者モード（Kota、2026-11-23）：管理者の端末ではログイン操作を不要にする。
     端末内にだけ保存される印で、サーバ側の権限ではない（公開側に守る管理データはない）。
     有効化は管理者本人のGoogleログインによる自動判定だけ（パスフレーズ方式は 2026-11-27 に廃止）。 */
  var ADMIN_FLAG='kg_admin_mode_v1';
  function adminOn(){ try{ if(window.kgPreviewPublic && window.kgPreviewPublic()) return false; return localStorage.getItem(ADMIN_FLAG)==='1'; }catch(_){ return false; } }
  /* 管理者本人のGoogleアカウント（ハッシュで照合し、アドレス自体は埋め込まない）で
     ログインしたら、その端末を自動で管理者として扱う（Kota指示 2026-11-24:
     管理者は端末ごとにログイン・設定する中途半端な形にしない。スマホでもPCでも同じ） */
  var ADMIN_EMAIL_HASH='57214438aece9c683a3ab3120651fe8828ae6230cf855af1acbca324d37b26a3';
  async function noteAdminAccount(u){
    if(!u || !u.email) return false;
    try{
      var h=await sha256hex(String(u.email).trim().toLowerCase());
      if(h===ADMIN_EMAIL_HASH){ localStorage.setItem(ADMIN_FLAG,'1'); return true; }
    }catch(_){}
    return false;
  }
  /* 編集送信の管理者本人確認用（2026-12-10）: ログイン中 Google の ID トークンを返す */
  window.kgAccountState = function () { return { user: user ? {id:user.id, email:user.email} : null, member: member ? {acct:member.acct, code:member.code||null, role:member.role||null, linkName:member.linkName||null} : null, admin: adminOn() }; };
  window.kgCurrentIdToken = async function (force) {
    /* パネル・子ウィンドウでは元画面のログインからトークンを借りる */
    try {
      if (kgIsChildWin()) {
        var _src2=(window.opener && !window.opener.closed) ? window.opener : (window.parent!==window ? window.parent : null);
        if (_src2 && typeof _src2.kgCurrentIdToken === 'function') return await _src2.kgCurrentIdToken(force);
      }
    } catch (e) {}
    /* v1085 / v1286: 認証復元が終わる前に保存すると fbUser がまだ無く、
       「Googleログインが必要」で止まっていた（ログアウトに見える）。
       最大8秒、復元を待ってから判定する。さらに u.getIdToken() 自体が通信不調で
       無限待機して「送信しています…」のまま固まる事故を防ぐため、各呼び出しと
       全体待ち時間の両方に上限を設ける。一時エラーでセッションは消さない */
    var deadline = Date.now() + 8500;
    function getTokBounded(usr, frc, ms) {
      return Promise.race([
        Promise.resolve().then(function () { return usr.getIdToken(!!frc); }),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('token-timeout')); }, ms || 4000); })
      ]);
    }
    for(var wi=0; wi<16 && Date.now() < deadline; wi++){
      try {
        var u = fbUser || (client && client.auth ? client.auth.currentUser : null);
        if (u && typeof u.getIdToken === 'function') {
          var tk = '';
          try { tk = await getTokBounded(u, !!force, 4000); } catch (_te) {}
          if(tk) return tk;
          if(force){
            /* 強制更新がタイムアウトした場合は有効キャッシュがあれば救済 */
            try { tk = await getTokBounded(u, false, 2000); } catch (_te2) {}
            if(tk) return tk;
          } else {
            try { tk = await getTokBounded(u, true, 3500); } catch (_te3) {}
            if(tk) return tk;
          }
        }
      } catch (e) {}
      var had=false; try{ had=!(window.kgPreviewPublic && window.kgPreviewPublic()) && !!(localStorage.getItem(currentMarker)||localStorage.getItem('kg_admin_mode_v1')==='1'); }catch(_){}
      if(!had || Date.now() + 450 >= deadline) break;
      await new Promise(function(r){ setTimeout(r,500); });
    }
    return '';
  };
  function renderAdmin(){ var on=adminOn(); var offEl=$('kg-admin-off'), onEl=$('kg-admin-on'); if(offEl) offEl.hidden=on; if(onEl) onEl.hidden=!on; if(on && !user && !member) text('管理者モード（この端末）です。管理者モードだけでは情報は同期されません。他の端末と共有するには、会員コードでログインしてください（管理者モードと両立できます）。'); if(on && !roleAdminLoaded && !kgIsChildWin()) renderRoleAdmin(); renderState(); }
  /* パスフレーズ方式は廃止（Kota指示 2026-11-27）。管理者の有効化は
     管理者本人のGoogleログインによる自動判定（noteAdminAccount）だけ。
     解除はこの端末の印を消すだけ（パスフレーズ照合なし）。 */
  var kgAdminCheckBtn=$('kg-admin-check-btn'); if(kgAdminCheckBtn) kgAdminCheckBtn.onclick=adminRecheck;
  $('kg-admin-disable').onclick=function(){
    try{ localStorage.removeItem(ADMIN_FLAG); }catch(_){}
    renderAdmin();
    text('管理者モードを解除しました。');
  };
  $('kg-google-login').onclick=async function(){
    if(!client){ text('ログイン機能を読み込めませんでした。通信を確認して、画面を再読み込みしてください。'); return; }
    var button=$('kg-google-login');button.disabled=true;
    var provider=new client.GoogleAuthProvider();
    /* 方式の経緯（2026-11-23）：当初ポップアップのみ→スマホではリダイレクトを先にしたが、
       Kota実機でリダイレクトは「最後まで進んでもログインにならない」（復帰時の結果が端末側で受け取れない）。
       一度成功したのはポップアップ側のため、全端末ポップアップ優先に戻し、
       ポップアップがエラーになった場合だけリダイレクトへ自動で切り替える。 */
    text('Googleログインを開いています…');
    try { await client.signInWithPopup(client.auth,provider); }
    catch(err){
      var ecode=(err&&err.code)||'';
      if(ecode==='auth/popup-closed-by-user'||ecode==='auth/cancelled-popup-request'||ecode==='auth/user-cancelled'){ text('ログインをキャンセルしました。'); return; }
      text('別の方式でログイン画面へ移動します…');
      try { await client.signInWithRedirect(client.auth,provider); return; }
      catch(err2){ text('ログインできませんでした（'+((err2&&err2.code)||(err&&err.code)||'不明なエラー')+'）。'); }
    }
    finally{button.disabled=false;}
  };
  /* 会員コードの起動処理: 主軸（シート）が設定されていれば Firebase を待たずに
     セッション復元する。保険（Firestore）だけの設定でも、Firebase 初期化後に再試行する */
  function bootMember(){
    if(bootMember.done) return; bootMember.done=true;
    /* 子ウィンドウではログイン復元・同期をしない。セッションは元タブと
       共有されており、窓側の復元失敗がログアウト表示の原因になる */
    if(kgIsChildWin()){
      /* パネル・子ウィンドウは元画面のログイン状態を引き継ぐだけ。
         復元・同期・再読み込みはしない（2026-12-15 Kota指示） */
      $('kg-member').hidden=false;
      try{ var _ss=JSON.parse(localStorage.getItem('kg_member_session_v2')||'null');
        if(_ss && _ss.acct){ member={acct:_ss.acct, code:_ss.code||null, role:_ss.role||null, linkName:_ss.linkName||null}; memberReady=true; }
      }catch(_){}
      /* ポップアップ窓は開いた元画面（opener）のログイン状態を引き継ぐ */
      try{
        var _src=(window.opener && !window.opener.closed) ? window.opener : (window.parent!==window ? window.parent : null);
        var _st=_src && typeof _src.kgAccountState==='function' ? _src.kgAccountState() : null;
        if(_st){
          if(_st.user) user=_st.user;
          if(!member && _st.member){ member=_st.member; memberReady=true; }
        }
      }catch(_){}
      parts(false,false,!!user,false); if(user) $('kg-email-display').textContent='ログイン中：'+(user.email||'アカウント'); renderMember(); renderAdmin(); renderState();
      return;
    }
    $('kg-member').hidden=false;
    try{ localStorage.removeItem('kg_member_code_v1'); localStorage.removeItem('kg_member_selected_v1'); }catch(_){}
    var savedSession=null; try{ savedSession=JSON.parse(localStorage.getItem('kg_member_session_v2')||'null'); }catch(_){}
    if(!savedSession || !savedSession.acct){
      /* v1124: localStorage が消えていても Cookie の控えから復元する */
      try{
        var ck=memberCookieRead();
        var ckObj=ck? JSON.parse(ck) : null;
        if(ckObj && ckObj.acct){ savedSession=ckObj; safeSet('kg_member_session_v2', ck); }
      }catch(_){}
    }
    if(!savedSession || !savedSession.acct){
      /* IndexedDBミラーの復元が account.js より後に終わる端末では、
         セッションが数秒遅れて戻る。少し待って2回だけ拾い直す */
      if(!bootMember.mirrorTries){ bootMember.mirrorTries=0; }
      if(bootMember.mirrorTries<2){
        bootMember.mirrorTries++;
        bootMember.done=false;
        setTimeout(bootMember, bootMember.mirrorTries===1?2500:6000);
      }
    }
    if(savedSession && savedSession.acct){
      bootRestoring=true; renderState();
      var attempt=bootMember.attempts||0;
      var settleFail=function(){
        bootRestoring=false; renderState(); bootMember.done=false;
        var still=false; try{ still=!!localStorage.getItem('kg_member_session_v2'); }catch(_){}
        /* v1085: 一時的な通信失敗で復元を諦めると、セッションが残っているのに
           ログアウト表示のままになる。間隔を空けながら自動で再試行し続ける */
        if(still){ bootMember.attempts=attempt+1; setTimeout(bootMember, [6000,20000,60000,120000][Math.min(attempt,3)]); }
      };
      activateMember(savedSession.acct, savedSession.code||null, true).then(function(ok){
        if(ok){ bootRestoring=false; renderState(); }
        else settleFail();
      }, settleFail);
    }
  }
  retryMemberBoot=bootMember;
  if(syncReady()) bootMember();
  if(!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) {
    if(!syncReady()) { parts(true,false,false,false); text('ログイン機能は準備中です。'); }
    else { text('会員コードでのログインが使えます。'); renderAdmin(); }
    return;
  }
  if(kgIsChildWin()) return;
  parts(false,false,false,false); text('ログイン機能を読み込んでいます…');
  (async function(){
    try {
      var app=await fsTimeout(import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'), '読み込みがタイムアウトしました');
      var auth=await fsTimeout(import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'), '読み込みがタイムアウトしました');
      var db=await fsTimeout(import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'), '読み込みがタイムアウトしました');
      var instance=app.initializeApp(cfg);
      /* ログイン状態の長期維持（v790・Kota指示）: 永続化を明示し、端末側の
         ストレージ自動削除からも守る。既定任せだとブラウザ/PWAの都合で
         セッションが消え、更新のたびに再ログインになる場合があった */
      var authInst=null;
      try{
        authInst=auth.initializeAuth(instance,{persistence:[auth.indexedDBLocalPersistence,auth.browserLocalPersistence],popupRedirectResolver:auth.browserPopupRedirectResolver});
      }catch(eAuth){ authInst=auth.getAuth(instance); }
      try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(ePersist){}
      client=Object.assign({},db,auth,{auth:authInst,db:db.getFirestore(instance)});
      auth.onAuthStateChanged(client.auth,function(u){ fbUser=u||null; setupSession(u ? {user:{id:u.uid,email:u.email}} : null); });
      if(auth.getRedirectResult){ auth.getRedirectResult(client.auth).catch(function(err){ text('ログインできませんでした（'+((err&&err.code)||'不明なエラー')+'）。もう一度お試しください。'); }); }
      bootMember();
      renderAdmin();
    } catch(e){ if(!syncReady()){ parts(true,false,false,false); text('ログイン機能を読み込めませんでした（'+((e&&e.message)||'エラー')+'）。通信と設定をご確認ください。'); } else { text('ログイン機能を読み込めませんでした（'+((e&&e.message)||'エラー')+'）。通信をご確認のうえ、ページを再読み込みしてもう一度開いてください。'); } }
  })();
})();
