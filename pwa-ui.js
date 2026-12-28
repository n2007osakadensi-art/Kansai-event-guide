/* PWA install help and service-worker registration for the Kansai Event Guide. */
(function(){
  'use strict';

  var swStatus='このブラウザではオフライン用キャッシュを利用できません。';
  var secureContext=location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1';
  if('serviceWorker' in navigator&&secureContext){
    /* 更新は裏処理で完結させる（v394、Kota指示）:
       新しい版は裏で受け取って入れ替え、開いている画面は読み直さない。
       見ている最中にトップページへ戻されることがないよう、更新による
       自動リロードはしない。新しい版は、次にアプリを開いたときに反映される。 */
    var hadController=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange',function(){
      if(!hadController) return;
      window.__kgUpdateReady=true; /* 次回起動で新版になる合図だけ残す */
      /* 起動できていない画面（構文エラー等の壊れた旧シェル）は
         新SWへ切り替わった時点で1回だけ読み直して復旧する */
      if(!window.__kgBooted && !window.__kgRecoveryReloaded){
        window.__kgRecoveryReloaded=true;
        setTimeout(function(){ if(!window.__kgBooted) location.reload(); },1500);
      }
    });
    navigator.serviceWorker.register('./pwa-worker.js',{scope:'./',updateViaCache:'none'})
      .then(function(reg){
        swStatus='オフライン用の画面キャッシュを準備しました。';
        /* 登録自体が更新確認を兼ねるため、直後の reg.update() は
           行わない（v1239 起動白画面対策: 起動直後の重複した更新
           インストールが回線を奪っていた）。以後の確認は30分間隔と
           復帰時（下記）＋版ずれ確認の遅延実行で足りる */
        /* 開きっぱなしのタブでも新版を取りに行く: 30分ごと＋画面に戻ったとき */
        var lastSwCheck=Date.now();
        setInterval(function(){
          if(!reg||!reg.update||document.hidden) return;
          lastSwCheck=Date.now();
          if(window.kgIdle) window.kgIdle(function(){ reg.update().catch(function(){}); },0,{key:'sw-update',priority:60});
          else reg.update().catch(function(){});
        }, 30*60*1000);
        /* v1124: 復帰のたびに更新確認を走らせない（30分に1回まで）。
           新しい版は裏で受け取り、次回起動で切り替わる */
        document.addEventListener('visibilitychange',function(){
          if(document.hidden||!reg||!reg.update) return;
          if(Date.now()-lastSwCheck<30*60*1000) return;
          lastSwCheck=Date.now();
          if(window.kgIdle) window.kgIdle(function(){ reg.update().catch(function(){}); },3000,{key:'sw-update',priority:60});
          else setTimeout(function(){ reg.update().catch(function(){}); },3000);
        });
        setStatus();
      })
      .catch(function(err){
        console.warn('PWAの登録に失敗しました:',err);
        swStatus='オフライン用キャッシュを登録できませんでした。HTTPSの公開URLで開いてください。';
        setStatus();
      });
  }

  var meta=document.querySelector('.meta-line');
  var trigger=document.createElement('button');
  trigger.type='button';
  trigger.id='kg-pwa-open';
  var isStandalone=false;
  try{isStandalone=(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||window.navigator.standalone===true;}catch(e){}
  function refreshTriggerLabel(){
    /* v1327: 多くの利用者がPWA（ダウンロードしたソフト感覚）で使えるよう、
       状態が一目で分かる表示にする。導入可能なら入口自体で知らせ、
       導入済み（standalone）では導入案内を繰り返さない */
    trigger.textContent=isStandalone?'アプリ版で利用中':(deferredInstall?'アプリを入れる':'アプリ・オフライン');
  }
  trigger.textContent='アプリ・オフライン';
  trigger.setAttribute('aria-label','ホーム画面への追加とオフライン利用について');
  trigger.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:4px 12px;min-height:40px;cursor:pointer';
  if(meta) meta.appendChild(trigger);
  else document.body.prepend(trigger);

  var dialog=document.createElement('dialog');
  dialog.id='kg-pwa-dialog';
  dialog.setAttribute('aria-labelledby','kg-pwa-title');
  dialog.style.cssText='width:min(92vw,500px);max-height:88vh;overflow:auto;border:1px solid var(--line);border-radius:16px;padding:20px;background:var(--surface);color:var(--ink);box-shadow:0 8px 30px #0005';
  dialog.innerHTML=
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px">'+
      '<h2 id="kg-pwa-title" style="font-size:20px;margin:0">アプリ・オフライン</h2>'+
      '<button type="button" id="kg-pwa-close" aria-label="閉じる" style="min-width:44px">✕</button>'+ 
    '</div>'+
    (isStandalone
      ? '<p style="line-height:1.7">アプリ版（ホーム画面に追加した形）で利用中です。画面と保存済みイベントはこの端末に保持され、通信が不安定なときも開けます。最新情報の取得だけ通信を使います。</p>'
      : '<p style="line-height:1.7">ホーム画面に追加すると、関西イベントガイドをアプリのように起動できます。画面と保存済みイベントが端末に残るため、2回目以降の起動と表示が軽くなります。</p>')+
    '<p style="line-height:1.7"><strong>iPhone：</strong>Safariの共有メニューから「ホーム画面に追加」<br><strong>Android：</strong>ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」</p>'+
    '<button type="button" id="kg-pwa-install" hidden style="min-height:44px;padding:8px 14px;border:0;border-radius:9px;background:#c62828;color:#fff;font-weight:700">アプリをインストール</button>'+
    '<p id="kg-pwa-status" role="status" aria-live="polite" style="font-size:13px;line-height:1.6"></p>'+
    '<p id="kg-pwa-storage" style="font-size:13px;line-height:1.6"></p>'+
    '<p style="font-size:13px;line-height:1.65">初回にオンラインで開いた後は、画面の基本部分をこのブラウザに保存し、通信が不安定なときにも開ける場合があります。保存済みイベントが表示できる場合もありますが、最新情報や外部リンク・画像の取得には通信が必要です。</p>'+
    '<p style="font-size:13px;line-height:1.65"><strong>プッシュ通知は未接続です。</strong>別のブラウザ・端末へ移すときは、会員コードでログインするとクラウド同期で引き継げます。手元のファイルで移す場合は「データ引っ越し」からバックアップしてください。</p>'+
    '<p style="font-size:12px;line-height:1.6;color:var(--muted)">PWAはこの端末でのオフライン利用を助ける機能です。公開サービスやURL自体の継続を保証するものではありません。</p>';
  document.body.appendChild(dialog);

  var status=dialog.querySelector('#kg-pwa-status');
  var installButton=dialog.querySelector('#kg-pwa-install');
  var deferredInstall=null;
  refreshTriggerLabel();
  function setStatus(extra){status.textContent=extra?swStatus+' '+extra:swStatus;}
  function refreshStorage(){
    var el=dialog.querySelector('#kg-pwa-storage');
    if(!el||!navigator.storage||!navigator.storage.estimate)return;
    navigator.storage.estimate().then(function(est){
      var used=est&&est.usage?Math.round(est.usage/1048576*10)/10:0;
      var persisted='';
      var done=function(){el.textContent='この端末への保存量: 約'+used+'MB'+persisted;};
      if(navigator.storage.persisted){navigator.storage.persisted().then(function(p){persisted=p?'（消えにくい保存が有効）':'（ブラウザの空き容量により消える場合があります）';done();}).catch(done);}
      else done();
    }).catch(function(){});
  }
  setStatus();

  window.addEventListener('beforeinstallprompt',function(event){
    event.preventDefault();
    deferredInstall=event;
    installButton.hidden=false;
    refreshTriggerLabel();
  });
  installButton.addEventListener('click',function(){
    if(!deferredInstall)return;
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function(choice){
      if(choice&&choice.outcome==='accepted')setStatus('ホーム画面への追加を受け付けました。');
      else setStatus('ホーム画面への追加はキャンセルされました。');
      deferredInstall=null;
      installButton.hidden=true;
      refreshTriggerLabel();
    }).catch(function(){deferredInstall=null;installButton.hidden=true;refreshTriggerLabel();});
  });
  window.addEventListener('appinstalled',function(){
    isStandalone=true;
    deferredInstall=null;
    refreshTriggerLabel();
    installButton.hidden=true;
    setStatus('ホーム画面への追加が完了しました。');
  });

  trigger.addEventListener('click',function(){
    if(dialog.showModal)dialog.showModal();
    else dialog.setAttribute('open','');
    setStatus();
    refreshStorage();
  });
  dialog.querySelector('#kg-pwa-close').addEventListener('click',function(){
    if(dialog.close)dialog.close();
    else dialog.removeAttribute('open');
  });
  dialog.addEventListener('click',function(event){
    if(event.target===dialog){if(dialog.close)dialog.close();else dialog.removeAttribute('open');}
  });
})();
