/*
 * 関西イベントガイド：ブラウザをまたぐ手動データ移行
 *
 * お気に入り等は同一サイトURL・同一ブラウザにlocalStorageで自動保存。
 * ブラウザを変える場合だけJSONファイルへ書き出し、移行先で読み込む方式です。
 * アカウント情報・パスワード・Cookie・同期セッションは書き出しません。
 */
(function(){
  'use strict';

  var KEYS={
    favorites:'kg_trial_fav_events_v1',
    want:'kg_trial_want_events_v1',
    interest:'kg_trial_interest_events_v1',
    plan:'kg_trial_plan_v1',
    plans:'kg_trial_plans_v1',
    lists:'kg_trial_lists_v1',
    follows:'kg_trial_follows_v1',
    performers:'kg_trial_fav_performers_v1',
    calendars:'kg_trial_calendars_v1',
    memos:'kg_trial_memos_v1',
    logs:'kg_eventlog_v1',
    heat:'kg_trial_heat_v1',
    siglog:'kg_trial_siglog_v1',
    frames:'kg_frames_v1',
    oshicalc:'kg_oshicalc_v1',
    ttf:'kg_ttf_v1',
    planParts:'kg_plan_parts_v1',
    chklist:'kg_chklist_v1',
    chkimports:'kg_chklist_imports_v1',
    chkdeleted:'kg_chklist_deleted_v1',
    intakeq:'kg_intake_queue_v1',
    chkhist:'kg_check_note_history_v1',
    viewcnt:'kg_viewcnt_v1',
    words:'kg_trial_saved_words_v1',
    profiles:'kg_filter_profiles_v1',
    preferences:'kg_trial_prefs_v1',
    learned:'kg_trial_learn_v1',
    showEnded:'kg_trial_show_ended'
  };
  var FORMAT='kansai-event-guide-local-backup';
  var VERSION=1;
  var MAX_FILE_BYTES=2*1024*1024;
  var DEFAULT_PREFS={onboarded:false,cats:[],artists:[],prefs:[],areas:[],free:false,weekend:false,collab:false,dismissed:[]};
  var DEFAULT_LEARNED={cats:{},artists:{},areas:{}};

  // 通常のlocalStorage保存は常時使用。対応ブラウザでは、容量逼迫時の
  // 自動消去を避ける永続化もユーザー操作なしでベストエフォート要求する。
  try{
    var storage=navigator.storage;
    if(storage&&typeof storage.persist==='function'){
      Promise.resolve(typeof storage.persisted==='function'?storage.persisted():false)
        .then(function(persisted){if(!persisted)return storage.persist();})
        .catch(function(){});
    }
  }catch(ignore){}

  function deepClone(value){ return JSON.parse(JSON.stringify(value)); }
  function parseStored(key,fallback){
    var raw=localStorage.getItem(key);
    return raw===null ? deepClone(fallback) : JSON.parse(raw);
  }
  function stringArray(value,label,maxCount){
    if(value==null) return [];
    if(!Array.isArray(value)) throw new Error(label+'の形式が正しくありません。');
    if(value.length>maxCount) throw new Error(label+'の件数が上限を超えています。');
    var out=[],seen=new Set();
    value.forEach(function(v){
      if(typeof v!=='string' || v.length>300) throw new Error(label+'に読み取れない項目があります。');
      if(!seen.has(v)){ seen.add(v); out.push(v); }
    });
    return out;
  }
  function safePrefs(value){
    value=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    var out={};
    ['cats','artists','prefs','areas','dismissed'].forEach(function(k){out[k]=stringArray(value[k]||[], '好みの'+k, 5000);});
    ['onboarded','free','weekend','collab'].forEach(function(k){out[k]=!!value[k];});
    return out;
  }
  function safeMap(value,label){
    if(value==null) return {};
    if(typeof value!=='object'||Array.isArray(value)) throw new Error(label+'の形式が正しくありません。');
    var out=Object.create(null),keys=Object.keys(value);
    if(keys.length>5000) throw new Error(label+'の件数が上限を超えています。');
    keys.forEach(function(k){
      var n=Number(value[k]);
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>300||!Number.isFinite(n)||n<0) return;
      out[k]=Math.min(30,n);
    });
    return out;
  }
  function safeLearned(value){
    value=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    return {cats:safeMap(value.cats,'学習データ'),artists:safeMap(value.artists,'学習データ'),areas:safeMap(value.areas,'学習データ')};
  }
  function safeProfiles(value){
    if(value==null) return [];
    if(!Array.isArray(value)||value.length>30) throw new Error('保存した絞り込み条件の形式または件数が上限を超えています。');
    var out=[],seen=new Set();
    value.forEach(function(row){
      if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.name!=='string'||!row.name.trim()||row.name.length>60||!row.state||typeof row.state!=='object'||Array.isArray(row.state)){
        throw new Error('保存した絞り込み条件に読み取れない項目があります。');
      }
      var name=row.name.trim();
      if(seen.has(name)) throw new Error('同じ名前の絞り込み条件が重複しています。');
      seen.add(name);
      out.push({name:name,version:Number.isFinite(Number(row.version))?Number(row.version):1,state:deepClone(row.state)});
    });
    return out;
  }
  function safeLists(value){
    if(value==null) return [];
    if(!Array.isArray(value)||value.length>200) throw new Error('マイリストの形式または件数が上限を超えています。');
    var out=[],seen=new Set();
    value.forEach(function(row){
      if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.id!=='string'||!row.id||row.id.length>100||typeof row.name!=='string'||!row.name.trim()||row.name.length>60){
        throw new Error('マイリストに読み取れない項目があります。');
      }
      if(seen.has(row.id)) throw new Error('マイリストのIDが重複しています。');
      seen.add(row.id);
      out.push({id:row.id,name:row.name.trim(),events:stringArray(row.events||[],'マイリストのイベント',50000),artists:stringArray(row.artists||[],'マイリストの推し',5000),venues:stringArray(row.venues||[],'マイリストの会場',5000),organizers:stringArray(row.organizers||[],'マイリストの主催',5000),createdAt:Number.isFinite(Number(row.createdAt))?Number(row.createdAt):0});
    });
    return out;
  }
  function safePlansObj(v){
    if(!v||typeof v!=='object'||Array.isArray(v)) return {patterns:[],active:null};
    var pats=Array.isArray(v.patterns)? v.patterns : [];
    var out=[];
    pats.slice(0,50).forEach(function(p){
      if(!p||typeof p!=='object'||!p.id) return;
      out.push({id:String(p.id), name:String(p.name||'プラン'), ids:stringArray(p.ids||[],'回しプラン',50000)});
    });
    return {patterns:out, active:(v.active!=null? String(v.active) : null)};
  }
  function safeCals(v){
    if(!Array.isArray(v)) return [];
    var out=[];
    v.slice(0,20).forEach(function(c){
      if(!c||typeof c!=='object'||!c.id||!c.name) return;
      out.push({id:String(c.id), name:String(c.name), artists:stringArray(c.artists||[],'カレンダー',5000), venues:stringArray(c.venues||[],'カレンダー',5000), organizers:stringArray(c.organizers||[],'カレンダー',5000), fav:!!c.fav, want:!!c.want, int:!!c.int, plan:!!c.plan});
    });
    return out;
  }
  function safeWords(v){
    if(!Array.isArray(v)) return [];
    var out=[];
    v.slice(0,50).forEach(function(x){
      if(!x||typeof x!=='object'||!x.w) return;
      out.push({w:String(x.w).slice(0,100), on:x.on!==false});
    });
    return out;
  }
  function safeMemos(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('メモの形式が正しくありません。');
    var keys=Object.keys(v);
    if(keys.length>5000) throw new Error('メモの件数が上限を超えています。');
    var out=Object.create(null);
    keys.forEach(function(k){
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>300) return;
      var m=v[k];
      if(!m || typeof m!=='object' || typeof m.t!=='string') return;
      out[k]={t:m.t.slice(0,2000), at:Number(m.at)||0};
    });
    return out;
  }
  function safeLogs(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('推し活ログの形式が正しくありません。');
    var keys=Object.keys(v);
    if(keys.length>5000) throw new Error('推し活ログの件数が上限を超えています。');
    var out=Object.create(null);
    var strArr=function(a,cap){ if(!Array.isArray(a)) return []; return a.filter(function(x){ return typeof x==='string'&&x.length<=300; }).slice(0,cap); };
    keys.forEach(function(k){
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>300) return;
      var o=v[k]; if(!o || typeof o!=='object') return;
      var w=Math.floor(Number(o.w)||0); if(w<0)w=0; if(w>5)w=5;
      var row={w:w, seen:strArr(o.seen,200), goods:strArr(o.goods,200), cheki:{}, u:Number(o.u)||0};
      if(o.cheki && typeof o.cheki==='object' && !Array.isArray(o.cheki)){
        Object.keys(o.cheki).forEach(function(n){
          if(n==='__proto__'||n==='constructor'||n==='prototype'||n.length>100) return;
          var c=Math.floor(Number(o.cheki[n])); if(!Number.isFinite(c)||c<=0) return;
          row.cheki[n]=Math.min(999,c);
        });
      }
      out[k]=row;
    });
    return out;
  }
  function safeHeat(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('気持ちの度合いの形式が正しくありません。');
    var keys=Object.keys(v);
    if(keys.length>20000) throw new Error('気持ちの度合いが多すぎます。');
    var out=Object.create(null);
    keys.forEach(function(k){
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>300) return;
      var n=Math.floor(Number(v[k]));
      if(!Number.isFinite(n)||n<1||n>5) return;
      out[k]=n;
    });
    return out;
  }
  function safeCountMap(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('閲覧記録の形式が正しくありません。');
    var keys=Object.keys(v);
    if(keys.length>20000) throw new Error('閲覧記録が多すぎます。');
    var out=Object.create(null);
    keys.forEach(function(k){
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>300) return;
      var n=Math.floor(Number(v[k]));
      if(!Number.isFinite(n)||n<0) return;
      out[k]=Math.min(n,1e9);
    });
    return out;
  }
  function safeChklist(v){
    if(v==null) return [];
    if(!Array.isArray(v)) throw new Error('チェックリストの形式が正しくありません。');
    var str=function(s,cap){ return (s==null?'':String(s)).slice(0,cap); };
    var out=[];
    v.slice(0,20000).forEach(function(row){
      if(!row||typeof row!=='object') return;
      var title=str(row.title,300); if(!title) return;
      var defects={};
      if(row.defects && typeof row.defects==='object' && !Array.isArray(row.defects)){
        Object.keys(row.defects).slice(0,20).forEach(function(k){
          if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>60) return;
          defects[k]=str(row.defects[k],2000);
        });
      }
      out.push({date:str(row.date,10), time:str(row.time,5), title:title, venue:str(row.venue,300), cat:str(row.cat,60),
                done:!!row.done, doneManual:!!row.doneManual, memo:str(row.memo,2000),
                defects:defects, defectsManual:!!row.defectsManual, eventId:str(row.eventId,60)});
    });
    return out;
  }
  function safeChkimports(v){
    if(v==null) return [];
    if(!Array.isArray(v)) throw new Error('チェック取り込みの形式が正しくありません。');
    var str=function(s,cap){ return (s==null?'':String(s)).slice(0,cap); };
    var out=[];
    v.slice(0,500).forEach(function(row){
      if(!row||typeof row!=='object') return;
      var rec={from:str(row.from,10), to:str(row.to,10)};
      if(row.calId) rec.calId=str(row.calId,60);
      else if(row.venue) rec.venue=str(row.venue,300);
      else if(row.cat) rec.cat=str(row.cat,60);
      out.push(rec);
    });
    return out;
  }
  function safeIntakeq(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('掲載キューの形式が正しくありません。');
    var keys=Object.keys(v);
    if(keys.length>5000) throw new Error('掲載キューが多すぎます。');
    var out=Object.create(null);
    keys.forEach(function(k){
      if(k==='__proto__'||k==='constructor'||k==='prototype'||k.length>60) return;
      var it=v[k]; if(!it||typeof it!=='object') return;
      var url=String(it.url||'').slice(0,1000), note=String(it.note||'').slice(0,2000);
      if(!url && !note) return;
      out[k]={id:String(it.id||k).slice(0,60), url:url, kind:String(it.kind||'').slice(0,30), note:note,
              status:String(it.status||'inbox').slice(0,20),
              createdAt:Number(it.createdAt)||0, updatedAt:Number(it.updatedAt)||0};
    });
    return out;
  }
  function safeChkhist(v){
    if(v==null) return [];
    if(!Array.isArray(v)) throw new Error('メモ履歴の形式が正しくありません。');
    var out=[];
    v.slice(-500).forEach(function(e){
      if(!e||typeof e!=='object') return;
      var kind=String(e.kind||'').slice(0,40), name=String(e.name||'').slice(0,300), note=typeof e.note==='string'?e.note.slice(0,2000):'';
      if(!kind||!name||!note) return;
      out.push({kind:kind, name:name, note:note, at:Number(e.at)||0});
    });
    return out;
  }
  function safeSiglog(v){
    if(v==null) return [];
    if(!Array.isArray(v)) throw new Error('シグナル履歴の形式が正しくありません。');
    var out=[];
    v.slice(-400).forEach(function(r){
      if(!r||typeof r!=='object'||Array.isArray(r)) return;
      var k=String(r.k||'').slice(0,40), id=String(r.id||'').slice(0,300), vv=Number(r.v)||0, at=Number(r.at)||0;
      if(!k) return;
      out.push({k:k, id:id, v:vv, at:at});
    });
    return out;
  }
  function safeFrames(v){
    if(v==null) return [];
    if(!Array.isArray(v)) throw new Error('撮影会の枠の形式が正しくありません。');
    var out=[];
    v.slice(0,10000).forEach(function(f){
      if(!f||typeof f!=='object') return;
      var fid=String(f.fid||'').slice(0,60); if(!fid) return;
      out.push({fid:fid, evId:String(f.evId||'').slice(0,60), date:String(f.date||'').slice(0,10), title:String(f.title||'').slice(0,120), venue:String(f.venue||'').slice(0,120), model:String(f.model||'').slice(0,60), part:String(f.part||'').slice(0,60), memo:String(f.memo||'').slice(0,500)});
    });
    return out;
  }
  function safeOshicalc(v){
    if(v==null) return {};
    if(typeof v!=='object'||Array.isArray(v)) throw new Error('推し活電卓の形式が正しくありません。');
    var out={};
    ['cheki','frame','trans','drink'].forEach(function(k){
      if(!(k in v)) return;
      var n=Math.floor(Number(v[k]));
      if(Number.isFinite(n)&&n>=0&&n<1e9) out[k]=n;
    });
    return out;
  }
  function safeFollows(v){
    if(!v||typeof v!=='object'||Array.isArray(v)) return {venues:[],organizers:[]};
    return { venues:stringArray(v.venues||[],'フォロー中の会場',5000), organizers:stringArray(v.organizers||[],'フォロー中の主催',5000) };
  }
  function unionStrings(a,b){ var s=new Set(a||[]); (b||[]).forEach(function(x){ s.add(x); }); return Array.from(s); }
  function readCurrent(){
    var eventIds=parseStored(KEYS.favorites,[]),performers=parseStored(KEYS.performers,[]);
    var profiles=parseStored(KEYS.profiles,[]),preferences=parseStored(KEYS.preferences,DEFAULT_PREFS);
    var learned=parseStored(KEYS.learned,DEFAULT_LEARNED);
    return {
      favorites:stringArray(eventIds,'お気に入り',50000),
      want:stringArray(parseStored(KEYS.want,[]),'行きたい',50000),
      interest:stringArray(parseStored(KEYS.interest,[]),'気になる',50000),
      lists:safeLists(parseStored(KEYS.lists,[])),
      follows:safeFollows(parseStored(KEYS.follows,{venues:[],organizers:[]})),
      performers:stringArray(performers,'推し',50000),
      filterProfiles:safeProfiles(profiles),
      preferences:safePrefs(preferences),
      learned:safeLearned(learned),
      showEnded:localStorage.getItem(KEYS.showEnded)==='1',
      plan:stringArray(parseStored(KEYS.plan,[]),'回しプラン（単一）',50000),
      plans:safePlansObj(parseStored(KEYS.plans,null)),
      calendars:safeCals(parseStored(KEYS.calendars,[])),
      memos:safeMemos(parseStored(KEYS.memos,{})),
      logs:safeLogs(parseStored(KEYS.logs,{})),
      heat:safeHeat(parseStored(KEYS.heat,{})),
      siglog:safeSiglog(parseStored(KEYS.siglog,[])),
      frames:safeFrames(parseStored(KEYS.frames,[])),
      oshicalc:safeOshicalc(parseStored(KEYS.oshicalc,null)),
      ttf:stringArray(parseStored(KEYS.ttf,[]),'タイムテーブルフォロー',50000),
      planParts:stringArray(parseStored(KEYS.planParts,[]),'回しプランの取り込み',50000),
      chklist:safeChklist(parseStored(KEYS.chklist,[])),
      chkimports:safeChkimports(parseStored(KEYS.chkimports,[])),
      chkdeleted:stringArray(parseStored(KEYS.chkdeleted,[]),'チェックの削除記録',2000),
      intakeq:safeIntakeq(parseStored(KEYS.intakeq,{})),
      chkhist:safeChkhist(parseStored(KEYS.chkhist,[])),
      viewcnt:safeCountMap(parseStored(KEYS.viewcnt,{})),
      words:safeWords(parseStored(KEYS.words,[]))
    };
  }
  function normalizeBackup(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||value.format!==FORMAT||value.version!==VERSION||!value.data||typeof value.data!=='object'||Array.isArray(value.data)){
      throw new Error('このアプリのバックアップファイルではないか、対応していない形式です。');
    }
    var d=value.data;
    ['favorites','performers','filterProfiles','preferences','learned','showEnded'].forEach(function(k){
      if(!Object.prototype.hasOwnProperty.call(d,k)) throw new Error('バックアップに必要な項目がありません（'+k+'）。');
    });
    if(typeof d.showEnded!=='boolean') throw new Error('終了イベント表示の設定が正しくありません。');
    return {
      favorites:stringArray(d.favorites,'お気に入り',50000),
      want:Array.isArray(d.want)?stringArray(d.want,'行きたい',50000):[],
      interest:Array.isArray(d.interest)?stringArray(d.interest,'気になる',50000):[],
      lists:Array.isArray(d.lists)?safeLists(d.lists):[],
      follows:(d.follows&&typeof d.follows==='object'&&!Array.isArray(d.follows))?safeFollows(d.follows):{venues:[],organizers:[]},
      performers:stringArray(d.performers,'推し',50000),
      filterProfiles:safeProfiles(d.filterProfiles),
      preferences:safePrefs(d.preferences),
      learned:safeLearned(d.learned),
      showEnded:d.showEnded,
      plan:Array.isArray(d.plan)?stringArray(d.plan,'回しプラン（単一）',50000):[],
      plans:(d.plans&&typeof d.plans==='object')?safePlansObj(d.plans):{patterns:[],active:null},
      calendars:Array.isArray(d.calendars)?safeCals(d.calendars):[],
      memos:(d.memos&&typeof d.memos==='object'&&!Array.isArray(d.memos))?safeMemos(d.memos):{},
      logs:(d.logs&&typeof d.logs==='object'&&!Array.isArray(d.logs))?safeLogs(d.logs):{},
      heat:(d.heat&&typeof d.heat==='object'&&!Array.isArray(d.heat))?safeHeat(d.heat):{},
      siglog:Array.isArray(d.siglog)?safeSiglog(d.siglog):[],
      frames:Array.isArray(d.frames)?safeFrames(d.frames):[],
      oshicalc:(d.oshicalc&&typeof d.oshicalc==='object'&&!Array.isArray(d.oshicalc))?safeOshicalc(d.oshicalc):{},
      ttf:Array.isArray(d.ttf)?stringArray(d.ttf,'タイムテーブルフォロー',50000):[],
      planParts:Array.isArray(d.planParts)?stringArray(d.planParts,'回しプランの取り込み',50000):[],
      chklist:Array.isArray(d.chklist)?safeChklist(d.chklist):[],
      chkimports:Array.isArray(d.chkimports)?safeChkimports(d.chkimports):[],
      chkdeleted:Array.isArray(d.chkdeleted)?stringArray(d.chkdeleted,'チェックの削除記録',2000):[],
      intakeq:(d.intakeq&&typeof d.intakeq==='object'&&!Array.isArray(d.intakeq))?safeIntakeq(d.intakeq):{},
      chkhist:Array.isArray(d.chkhist)?safeChkhist(d.chkhist):[],
      viewcnt:(d.viewcnt&&typeof d.viewcnt==='object'&&!Array.isArray(d.viewcnt))?safeCountMap(d.viewcnt):{},
      words:Array.isArray(d.words)?safeWords(d.words):[]
    };
  }
  function union(a,b){
    var seen=new Set(a),out=a.slice();
    b.forEach(function(v){if(!seen.has(v)){seen.add(v);out.push(v);}});
    return out;
  }
  function mergeProfiles(a,b){
    var out=a.map(function(x){return deepClone(x);});
    b.forEach(function(row){
      var i=out.findIndex(function(x){return x.name===row.name;});
      if(i>=0) out[i]=deepClone(row); else out.push(deepClone(row));
    });
    if(out.length>30) throw new Error('統合後の保存条件が30件を超えます。不要な条件を削除するか、「置き換える」を選んでください。');
    return out;
  }
  function mergePrefs(a,b){
    var out={};
    ['cats','artists','prefs','areas','dismissed'].forEach(function(k){out[k]=union(a[k]||[],b[k]||[]);});
    ['onboarded','free','weekend','collab'].forEach(function(k){out[k]=!!(a[k]||b[k]);});
    return out;
  }
  function mergeLearned(a,b){
    var out={};
    ['cats','artists','areas'].forEach(function(k){
      out[k]=Object.create(null);
      Object.keys(a[k]||{}).forEach(function(name){if(name!=='__proto__'&&name!=='constructor'&&name!=='prototype')out[k][name]=Number(a[k][name])||0;});
      Object.keys(b[k]||{}).forEach(function(name){if(name!=='__proto__'&&name!=='constructor'&&name!=='prototype')out[k][name]=Math.max(Number(out[k][name])||0,Number(b[k][name])||0);});
    });
    return out;
  }
  function mergeLists(a,b){
    var out=(a||[]).map(function(x){return deepClone(x);});
    (b||[]).forEach(function(row){
      var i=out.findIndex(function(x){return x.id===row.id;});
      if(i>=0){ out[i].events=union(out[i].events,row.events); out[i].artists=union(out[i].artists,row.artists); out[i].venues=union(out[i].venues||[],row.venues||[]); out[i].organizers=union(out[i].organizers||[],row.organizers||[]); out[i].name=row.name; }
      else out.push(deepClone(row));
    });
    if(out.length>200) throw new Error('統合後のマイリストが200件を超えます。不要なリストを削除するか、「置き換える」を選んでください。');
    return out;
  }
  function mergePlansObj(a,b){
    var out=(a.patterns||[]).map(function(x){return deepClone(x);});
    (b.patterns||[]).forEach(function(row){
      var i=out.findIndex(function(x){return String(x.id)===String(row.id);});
      if(i>=0) out[i].ids=union(out[i].ids||[],row.ids||[]);
      else out.push(deepClone(row));
    });
    if(out.length>50) throw new Error('統合後のプランが50件を超えます。不要なプランを削除するか、「置き換える」を選んでください。');
    var act=a.active;
    if(!out.some(function(p){return String(p.id)===String(act);})) act=b.active;
    return {patterns:out, active:act};
  }
  function mergeCals(a,b){
    var out=(a||[]).map(function(x){return deepClone(x);});
    (b||[]).forEach(function(row){
      var i=out.findIndex(function(x){return String(x.id)===String(row.id);});
      if(i>=0) out[i]=deepClone(row); else out.push(deepClone(row));
    });
    return out.slice(0,20);
  }
  function mergeWords(a,b){
    var out=(a||[]).map(function(x){return {w:x.w, on:x.on!==false};});
    (b||[]).forEach(function(row){
      var ex=null; out.forEach(function(x){ if(x.w===row.w) ex=x; });
      if(ex) ex.on=(ex.on||row.on!==false);
      else out.push({w:row.w, on:row.on!==false});
    });
    return out.slice(0,50);
  }
  function mergeAtWin(a,b){
    var out={};
    [a||{},b||{}].forEach(function(src){ Object.keys(src).forEach(function(k){ if(k==='__proto__'||k==='constructor'||k==='prototype') return; var cur=out[k], nxt=src[k]; if(!cur){ out[k]=nxt; return; } if(Number(nxt.at||0)>=Number(cur.at||0)) out[k]=nxt; }); });
    return out;
  }
  function mergeUWin(a,b){
    var out={};
    [a||{},b||{}].forEach(function(src){ Object.keys(src).forEach(function(k){ if(k==='__proto__'||k==='constructor'||k==='prototype') return; var cur=out[k], nxt=src[k]; if(!cur){ out[k]=nxt; return; } if(Number(nxt.u||0)>=Number(cur.u||0)) out[k]=nxt; }); });
    return out;
  }
  function mergeHeat(a,b){
    var out={};
    [a||{},b||{}].forEach(function(src){ Object.keys(src).forEach(function(k){ if(k==='__proto__'||k==='constructor'||k==='prototype') return; var n=Math.floor(Number(src[k])); if(Number.isFinite(n)&&n>(Number(out[k])||0)) out[k]=n; }); });
    return out;
  }
  function mergeSiglog(a,b){
    var seen={}, res=[];
    (a||[]).concat(b||[]).forEach(function(r){ if(!r) return; var k=(r.at||0)+'|'+r.k+'|'+r.id; if(seen[k]) return; seen[k]=1; res.push(r); });
    res.sort(function(x,y){ return (x.at||0)-(y.at||0); });
    return res.slice(-400);
  }
  function mergeFrames(a,b){
    var out=(a||[]).map(deepClone);
    (b||[]).forEach(function(f){
      var i=out.findIndex(function(x){ return x.fid===f.fid; });
      if(i>=0) out[i]=deepClone(f); else out.push(deepClone(f));
    });
    return out.slice(0,10000);
  }
  function mergeOshicalc(a,b){
    a=a||{}; b=b||{};
    var out={};
    ['cheki','frame','trans','drink'].forEach(function(k){
      var v=(k in b && Number.isFinite(Number(b[k])))? Number(b[k]) : Number(a[k]);
      if(Number.isFinite(v)) out[k]=Math.floor(v);
    });
    return out;
  }
  function mergeChklist(a,b){
    var byKey={};
    [a||[],b||[]].forEach(function(arr){ arr.forEach(function(row){
      if(!row||!row.title) return;
      var key=[row.date||'',row.time||'',row.title,row.venue||''].join('|');
      var ex=byKey[key];
      if(!ex){ byKey[key]=deepClone(row); return; }
      var isB=arr===b;
      if(isB){ if(row.memo) ex.memo=row.memo; if(row.eventId) ex.eventId=row.eventId; if(row.cat && !ex.cat) ex.cat=row.cat; }
      ex.done=!!(ex.done||row.done);
      if(ex.doneManual||row.doneManual) ex.doneManual=true;
      if(ex.defectsManual||row.defectsManual) ex.defectsManual=true;
      if(row.defects && Object.keys(row.defects).length && (!ex.defectsManual || isB===false)) ex.defects=Object.assign(ex.defects||{}, row.defects);
    }); });
    return Object.keys(byKey).map(function(k){ return byKey[k]; });
  }
  function mergeChkimports(a,b){
    var byKey={};
    [a||[],b||[]].forEach(function(arr){ arr.forEach(function(row){
      if(!row) return;
      var key=row.calId? ('cal:'+row.calId) : row.venue? ('venue:'+row.venue) : row.cat? ('cat:'+row.cat) : JSON.stringify([row.from||'',row.to||'']);
      byKey[key]=deepClone(row);
    }); });
    return Object.keys(byKey).map(function(k){ return byKey[k]; });
  }
  function mergeIntakeq(a,b){
    a=a||{}; b=b||{};
    var out={};
    Object.keys(a).concat(Object.keys(b)).forEach(function(k){
      var x=a[k], y=b[k];
      if(x && !y){ out[k]=deepClone(x); return; }
      if(y && !x){ out[k]=deepClone(y); return; }
      out[k]=deepClone((Number(y.updatedAt)||0) >= (Number(x.updatedAt)||0) ? y : x);
    });
    return out;
  }
  function mergeChkhist(a,b){
    var seen={}, res=[];
    (a||[]).concat(b||[]).forEach(function(e){ if(!e) return; var k=e.kind+'|'+e.name+'|'+(e.at||0)+'|'+e.note; if(seen[k]) return; seen[k]=1; res.push(e); });
    res.sort(function(x,y){ return (x.at||0)-(y.at||0); });
    return res.slice(-500);
  }
  function mergeMaxNum(a,b){
    var out={};
    [a||{},b||{}].forEach(function(src){ Object.keys(src).forEach(function(k){ if(k==='__proto__'||k==='constructor'||k==='prototype') return; var n=Number(src[k]); if(Number.isFinite(n) && n>(Number(out[k])||0)) out[k]=n; }); });
    return out;
  }
  function mergeData(a,b){
    return {
      favorites:union(a.favorites,b.favorites),
      want:union(a.want||[],b.want||[]),
      interest:union(a.interest||[],b.interest||[]),
      lists:mergeLists(a.lists,b.lists),
      follows:{venues:unionStrings((a.follows||{}).venues,(b.follows||{}).venues),organizers:unionStrings((a.follows||{}).organizers,(b.follows||{}).organizers)},
      performers:union(a.performers,b.performers),
      filterProfiles:mergeProfiles(a.filterProfiles,b.filterProfiles),
      preferences:mergePrefs(a.preferences,b.preferences),
      learned:mergeLearned(a.learned,b.learned),
      showEnded:a.showEnded||b.showEnded,
      plan:union(a.plan||[],b.plan||[]),
      plans:mergePlansObj(a.plans||{patterns:[],active:null},b.plans||{patterns:[],active:null}),
      calendars:mergeCals(a.calendars,b.calendars),
      memos:mergeAtWin(a.memos,b.memos),
      logs:mergeUWin(a.logs,b.logs),
      heat:mergeHeat(a.heat,b.heat),
      siglog:mergeSiglog(a.siglog,b.siglog),
      frames:mergeFrames(a.frames,b.frames),
      oshicalc:mergeOshicalc(a.oshicalc,b.oshicalc),
      ttf:union(a.ttf||[],b.ttf||[]),
      planParts:union(a.planParts||[],b.planParts||[]),
      chklist:mergeChklist(a.chklist,b.chklist),
      chkimports:mergeChkimports(a.chkimports,b.chkimports),
      chkdeleted:union(a.chkdeleted||[],b.chkdeleted||[]).slice(-2000),
      intakeq:mergeIntakeq(a.intakeq,b.intakeq),
      chkhist:mergeChkhist(a.chkhist,b.chkhist),
      viewcnt:mergeMaxNum(a.viewcnt,b.viewcnt),
      words:mergeWords(a.words,b.words)
    };
  }
  function summary(d){
    return 'お気に入り '+d.favorites.length+'件・推し '+d.performers.length+'件・保存条件 '+d.filterProfiles.length+'件';
  }
  function countSummary(d){
    return 'お気に入り '+d.favorites.length+'件、行きたい '+(d.want||[]).length+'件、気になる '+(d.interest||[]).length+'件、マイリスト '+(d.lists||[]).length+'件、推し '+d.performers.length+'件、フォロー 会場'+((d.follows||{}).venues||[]).length+'件・主催'+((d.follows||{}).organizers||[]).length+'件、保存した絞り込み '+d.filterProfiles.length+'件、好み設定 '+(d.preferences.onboarded?'あり':'なし')+'、メモ '+Object.keys(d.memos||{}).length+'件・推し活ログ '+Object.keys(d.logs||{}).length+'件・撮影会の枠 '+(d.frames||[]).length+'件・チェック '+(d.chklist||[]).length+'件・掲載キュー '+Object.keys(d.intakeq||{}).length+'件';
  }
  function writeData(d){
    var values={};
    values[KEYS.favorites]=JSON.stringify(d.favorites);
    values[KEYS.want]=JSON.stringify(d.want||[]);
    values[KEYS.interest]=JSON.stringify(d.interest||[]);
    values[KEYS.lists]=JSON.stringify(d.lists||[]);
    values[KEYS.follows]=JSON.stringify(d.follows||{venues:[],organizers:[]});
    values[KEYS.performers]=JSON.stringify(d.performers);
    values[KEYS.profiles]=JSON.stringify(d.filterProfiles);
    values[KEYS.preferences]=JSON.stringify(d.preferences);
    values[KEYS.learned]=JSON.stringify(d.learned);
    values[KEYS.showEnded]=d.showEnded?'1':'0';
    values[KEYS.plan]=JSON.stringify(d.plan||[]);
    values[KEYS.plans]=JSON.stringify(d.plans||{patterns:[],active:null});
    values[KEYS.calendars]=JSON.stringify(d.calendars||[]);
    values[KEYS.memos]=JSON.stringify(d.memos||{});
    values[KEYS.logs]=JSON.stringify(d.logs||{});
    values[KEYS.heat]=JSON.stringify(d.heat||{});
    values[KEYS.siglog]=JSON.stringify(d.siglog||[]);
    values[KEYS.frames]=JSON.stringify(d.frames||[]);
    values[KEYS.oshicalc]=JSON.stringify(d.oshicalc||{});
    values[KEYS.ttf]=JSON.stringify(d.ttf||[]);
    values[KEYS.planParts]=JSON.stringify(d.planParts||[]);
    values[KEYS.chklist]=JSON.stringify(d.chklist||[]);
    values[KEYS.chkimports]=JSON.stringify(d.chkimports||[]);
    values[KEYS.chkdeleted]=JSON.stringify(d.chkdeleted||[]);
    values[KEYS.intakeq]=JSON.stringify(d.intakeq||{});
    values[KEYS.chkhist]=JSON.stringify(d.chkhist||[]);
    values[KEYS.viewcnt]=JSON.stringify(d.viewcnt||{});
    values[KEYS.words]=JSON.stringify(d.words||[]);
    var before={};
    Object.keys(values).forEach(function(k){before[k]=localStorage.getItem(k);});
    try{
      Object.keys(values).forEach(function(k){localStorage.setItem(k,values[k]);});
    }catch(e){
      Object.keys(before).forEach(function(k){
        try{if(before[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,before[k]);}catch(ignore){}
      });
      throw new Error('ブラウザの保存容量が足りず、データを変更できませんでした。元のデータは可能な範囲で戻しました。');
    }
    // ログイン中の同期試作が開いている場合は、変更差分を同期キューへ渡す。
    var bridge=window.KGAccountBridge;
    if(bridge&&bridge.keys&&typeof bridge.read==='function'){
      var previous=bridge.read();
      window.dispatchEvent(new CustomEvent('kg:favorites-change',{detail:{key:bridge.keys.event,before:previous.event||[],after:d.favorites}}));
      window.dispatchEvent(new CustomEvent('kg:favorites-change',{detail:{key:bridge.keys.artist,before:previous.artist||[],after:d.performers}}));
      window.dispatchEvent(new CustomEvent('kg:profiles-change',{detail:d.filterProfiles}));
      window.dispatchEvent(new Event('kg:profiles-refresh'));
    }
  }
  function dateStamp(){return new Date().toISOString().slice(0,10);}
  function makeBackup(){
    return {format:FORMAT,version:VERSION,createdAt:new Date().toISOString(),data:readCurrent()};
  }
  function downloadBackup(backup){
    var json=JSON.stringify(backup,null,2);
    if(new Blob([json]).size>MAX_FILE_BYTES) throw new Error('バックアップが2MBを超えるため保存できません。不要な保存条件を減らしてください。');
    var file=new File([json],'kansai-event-guide-backup-'+dateStamp()+'.json',{type:'application/json'});
    if(navigator.share&&navigator.canShare){
      try{
        if(navigator.canShare({files:[file]})){
          navigator.share({files:[file],title:'関西イベントガイドのバックアップ',text:'端末データの引っ越し用ファイルです。'}).then(function(){setStatus('共有メニューから「ファイルに保存」などを選んでください。');}).catch(function(e){if(e&&e.name!=='AbortError')downloadFile(file);});
          return;
        }
      }catch(e){}
    }
    downloadFile(file);
  }
  function downloadFile(file){
    var url=URL.createObjectURL(file),a=document.createElement('a');
    a.href=url;a.download=file.name;a.style.display='none';document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},30000);
    setStatus('バックアップを保存しました。移行先のブラウザで同じファイルを読み込んでください。');
  }
  function readFile(file){
    return new Promise(function(resolve,reject){
      if(file.size>MAX_FILE_BYTES){reject(new Error('バックアップファイルが大きすぎます（上限2MB）。'));return;}
      if(typeof file.text==='function'){file.text().then(resolve,reject);return;}
      var r=new FileReader();r.onload=function(){resolve(String(r.result||''));};r.onerror=function(){reject(new Error('ファイルを読み込めませんでした。'));};r.readAsText(file);
    });
  }

  /* v1062: 初期表示では読み込まず、入口ボタンだけ先に出す。押されて
     読み込まれた時はそのボタンを再利用し、二重に出さない */
  var trigger=document.getElementById('kg-device-transfer-open');
  if(!trigger){
    trigger=document.createElement('button');
    trigger.type='button';trigger.id='kg-device-transfer-open';trigger.textContent='データ引っ越し';
    trigger.setAttribute('aria-label','お気に入りなどの端末データをバックアップ・移行');
    trigger.style.cssText='border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:4px 12px;min-height:40px;cursor:pointer';
    var anchor=document.getElementById('kg-account-open');
    if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(trigger,anchor.nextSibling);
    else{var meta=document.querySelector('.meta-line');if(meta)meta.appendChild(trigger);else document.body.prepend(trigger);}
  }
  trigger.onclick=null;

  var dialog=document.createElement('dialog');
  dialog.id='kg-device-transfer-dialog';
  dialog.style.cssText='width:min(92vw,520px);max-height:90vh;overflow:auto;border:1px solid #aaa;border-radius:16px;padding:20px;background:Canvas;color:CanvasText;box-shadow:0 8px 30px #0005';
  dialog.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0;font-size:20px">データ引っ越し</h2><button id="kg-device-transfer-close" type="button" aria-label="閉じる" style="min-width:44px">✕</button></div>'+
    '<p style="line-height:1.65">お気に入り・推し・好み・保存条件は同じサイトURL・同じブラウザに自動保存されます。通常はタブ切替、ページ再読込、アプリ終了、スマホ再起動後も残ります。対応ブラウザでは保存領域の保護も自動で要求します（許可されない場合もあります）。サイトデータ消去やプライベートモードは例外です。</p>'+
    '<p style="padding:10px 12px;border-radius:10px;background:rgba(180,30,40,.10);line-height:1.6"><strong>別のブラウザへ移すときだけ、以下のバックアップを使ってください。</strong>ブラウザ間で保存領域は共有されないため、旧ブラウザで保存し、新ブラウザで読み込みます。</p>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button id="kg-device-export" type="button" style="min-height:44px;padding:8px 14px;border:0;border-radius:9px;background:#b92b37;color:#fff;font-weight:700">バックアップを保存</button><button id="kg-device-import" type="button" style="min-height:44px;padding:8px 14px;border:1px solid #888;border-radius:9px;background:transparent;color:inherit;font-weight:700">バックアップを読み込む</button><button id="kg-device-itinerary" type="button" style="min-height:44px;padding:8px 14px;border:1px solid #888;border-radius:9px;background:transparent;color:inherit;font-weight:700">行程表テキストを書き出す</button></div>'+
    '<p style="margin:10px 0 0;font-size:12.5px;line-height:1.6;opacity:.85">行程表テキストは、お気に入りのイベントを日付順に文章化したものです。GPTやGeminiなどのAIに渡すと、旅のしおりの下書き作りなどに使えます。</p>'+
    '<input id="kg-device-file" type="file" accept=".json,application/json" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">'+
    '<div id="kg-device-preview" hidden style="margin-top:14px;padding:12px;border:1px solid #aaa;border-radius:10px"><p id="kg-device-file-summary" style="margin:0 0 10px"></p><div style="display:flex;gap:8px;flex-wrap:wrap"><button id="kg-device-merge" type="button" style="min-height:42px;padding:7px 12px;border:1px solid #888;border-radius:8px;background:transparent;color:inherit">追加・統合</button><button id="kg-device-replace" type="button" style="min-height:42px;padding:7px 12px;border:1px solid #b92b37;border-radius:8px;background:#b92b37;color:#fff">置き換える</button><button id="kg-device-cancel" type="button" style="min-height:42px;padding:7px 12px;border:0;border-radius:8px;background:transparent;color:inherit">キャンセル</button></div><p style="margin:8px 0 0;font-size:12.5px;opacity:.8">「追加・統合」はお気に入りを追加し、同名の保存条件はファイル側で上書きします。</p></div>'+
    '<p id="kg-device-status" role="status" aria-live="polite" style="min-height:1.5em;margin:12px 0 6px;font-weight:600"></p>'+
    '<hr style="border:0;border-top:1px solid #aaa;opacity:.45;margin:12px 0">'+
    '<p style="margin:0;font-size:12.5px;line-height:1.6;opacity:.85">ファイルにはアカウントID・パスワード・ログイン状態は入りません。JSON形式で内容を読めるため、保存先や共有先にご注意ください。回しプランはお気に入りから再生成します。端末内データはブラウザやサイトURLごとに分かれます。</p>';
  document.body.appendChild(dialog);
  var statusEl=dialog.querySelector('#kg-device-status'),fileEl=dialog.querySelector('#kg-device-file');
  var pending=null;
  function setStatus(text){statusEl.textContent=text;}
  function resetPreview(){pending=null;dialog.querySelector('#kg-device-preview').hidden=true;dialog.querySelector('#kg-device-file-summary').textContent='';}
  function open(){if(!dialog.open){if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');}setStatus('');resetPreview();}
  function close(){if(dialog.close)dialog.close();else dialog.removeAttribute('open');}
  trigger.addEventListener('click',open);
  if(window.__kgDeviceTransferAutoOpen){ window.__kgDeviceTransferAutoOpen=false; open(); }
  dialog.querySelector('#kg-device-transfer-close').addEventListener('click',close);
  dialog.addEventListener('click',function(e){if(e.target===dialog)close();});
  dialog.querySelector('#kg-device-export').addEventListener('click',function(){
    try{
      var backup=makeBackup();
      downloadBackup(backup);
      setStatus('バックアップの保存を開始しました。内容：'+summary(backup.data));
    }catch(e){setStatus(e.message||'現在のデータを読み取れませんでした。');}
  });
  function buildItinerary(){
    var ids=parseStored(KEYS.favorites,[]);
    var byId={};(window.allEvents||[]).forEach(function(ev){byId[String(ev.id)]=ev;});
    var list=ids.map(function(id){return byId[String(id)];}).filter(Boolean);
    list.sort(function(a,b){var d=String(a.date).localeCompare(String(b.date));if(d)return d;return (a.startMin||9999)-(b.startMin||9999);});
    var wdays=['日','月','火','水','木','金','土'];
    var out=['# 関西イベントガイド お気に入り行程表',''];
    var cur='';
    list.forEach(function(ev){
      if(ev.date!==cur){cur=ev.date;var dt=new Date(cur+'T00:00:00');out.push('## '+cur+'（'+wdays[dt.getDay()]+'）','');}
      var line='- ';
      if(ev.timeLabel)line+=ev.timeLabel+' ';
      line+='**'+(ev.title||'')+'**';
      var bits=[];
      if(ev.venue)bits.push('会場：'+ev.venue);
      if(ev._perfList&&ev._perfList.length)bits.push('出演：'+ev._perfList.join('、'));
      if(ev.price)bits.push('料金：'+ev.price);
      if(bits.length)line+='（'+bits.join('／')+'）';
      out.push(line);
      var links=[];
      if(ev.linkOfficial)links.push('公式：'+ev.linkOfficial);
      if(ev.linkTicket)links.push('チケット：'+ev.linkTicket);
      if(links.length)out.push('  '+links.join(' '));
    });
    if(!list.length)out.push('（お気に入りのイベントがありません）');
    out.push('','※関西イベントガイドのお気に入りから作成');
    return {text:out.join('\n'),count:list.length,total:ids.length};
  }
  dialog.querySelector('#kg-device-itinerary').addEventListener('click',function(){
    var r=buildItinerary();
    if(!r.count){setStatus(r.total?'イベント情報の読み込みが終わっていないため、行程表を作れませんでした。読み込み完了後にお試しください。':'お気に入りのイベントがありません。');return;}
    var file=new File([r.text],'kansai-event-guide-itinerary-'+dateStamp()+'.md',{type:'text/markdown'});
    downloadFile(file);
    setStatus('行程表テキストを保存しました（'+r.count+'件）。GPTやGeminiに渡すと、旅のしおりの下書きなどに使えます。');
  });
  dialog.querySelector('#kg-device-import').addEventListener('click',function(){fileEl.click();});
  fileEl.addEventListener('change',function(){
    var file=fileEl.files&&fileEl.files[0];fileEl.value='';if(!file)return;
    readFile(file).then(function(text){
      var parsed=normalizeBackup(JSON.parse(text));
      pending=parsed;
      dialog.querySelector('#kg-device-file-summary').textContent='読み込み内容：'+countSummary(parsed)+(parsed.createdAt?'（作成：'+String(parsed.createdAt).slice(0,10)+'）':'');
      dialog.querySelector('#kg-device-preview').hidden=false;
      setStatus('「追加・統合」か「置き換える」を選んでください。');
    }).catch(function(e){resetPreview();setStatus(e.message||'バックアップを読み込めませんでした。');});
  });
  dialog.querySelector('#kg-device-merge').addEventListener('click',function(){
    if(!pending)return;
    try{var next=mergeData(readCurrent(),pending);writeData(next);resetPreview();setStatus('取り込み完了：'+summary(next)+'。画面を更新します。');setTimeout(function(){location.reload();},700);}
    catch(e){setStatus(e.message||'統合できませんでした。');}
  });
  dialog.querySelector('#kg-device-replace').addEventListener('click',function(){
    if(!pending)return;
    if(!confirm('このブラウザの現在の端末データを、バックアップの内容に置き換えます。よろしいですか？'))return;
    try{var next=deepClone(pending);writeData(next);resetPreview();setStatus('置き換え完了：'+summary(next)+'。画面を更新します。');setTimeout(function(){location.reload();},700);}
    catch(e){setStatus(e.message||'取り込めませんでした。');}
  });
  dialog.querySelector('#kg-device-cancel').addEventListener('click',function(){resetPreview();setStatus('取り込みをキャンセルしました。');});
})();
