/**
 * 関西イベントガイド — Sheets → D1 表示用ミラー Worker（2026-12-31・実験用）
 *
 * 正本は常に公開スプレッドシート。D1 は読み取り専用の表示用コピーで、
 * 時差（既定 30 分）で書き換わる。本体（index.html）は無改変。
 *
 * 無料枠（2026-12 時点・公式docs確認）の抑え方:
 *   Workers 100,000req/日、D1 読み500万行/日・書き10万行/日・5GB・10 DB。
 *   - 同期は「開催窓（today-SINCE〜today+UNTIL）の events_lite 行だけ」を
 *     21日スライスに分割し、1リクエスト1スライスの自己連鎖で処理
 *     （CPU 10ms/req を超えないため。full 全件同期はしない）
 *   - 書き込みはハッシュ差分のみ（変更行だけ INSERT OR REPLACE）
 *   - スライス内でシートから消えた id はそのスライスの範囲でだけ削除
 *   - cron は 30 分に1回（変更がなければ D1 書き0）。events_details は
 *     1日1回（00:07 JST）に開催窓のIDぶんだけ差分同期（表示はlite先行・details後追い）
 *   - WORKER_HOST 未設定でも動く（その場合は全スライスを連続処理。
 *     スライスごとにコミットされるので途中でCPU上限に達しても次の cron で続きから）
 *
 * ルート:
 *   GET  /api/health       … {ok:true}
 *   GET  /api/sync-meta    … sync_meta の中身（最終同期・行数・エラー）
 *   GET  /api/lite         … ?days=90&from=YYYY-MM-DD&limit=500&category=&prefecture=&q=
 *                             開催窓内（既定は今日以降・date昇順）の events_lite を返す
 *   GET  /api/details?id=NNN … events_details を1件（なければ404）
 *   POST /sync             … SYNC_TOKEN が必要。events_lite の手動同期を起動
 *   POST /sync-details     … SYNC_TOKEN が必要。events_details の手動同期を起動
 *   POST /purge-stale      … SYNC_TOKEN が必要。窓より古い行と孤立 details を削除
 *   （それ以外のパスは 404。/sync /sync-details /purge-stale は SYNC_TOKEN 未設定だと 403）
 *
 * 環境変数（wrangler.toml [vars]）:
 *   SYNC_SINCE_DAYS（既定30）… 今日から何日前までを同期対象にするか
 *   SYNC_UNTIL_DAYS（既定180）… 今日から何日先までを同期対象にするか
 *   ALLOWED_ORIGIN（既定*）… CORS の Access-Control-Allow-Origin
 *   WORKER_HOST … この Worker のホスト名（例 kansai-event-guide-d1.<account>.workers.dev）。
 *                 cron 連鎖用に必須。未設定だと全スライスを連続処理に落ちる
 * シークレット（wrangler secret put）:
 *   SYNC_TOKEN … /sync /purge-stale の Bearer トークン
 */

const SHEET_ID = '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw';
const LITE_COLS = ['id','title','date','dateEnd','timeLabel','startMin','endMin','venue','area','prefecture','category','categories','price','imageUrl','venueSpaceNote','isFree','priceClass','views','impressions','performersNone','relatedEventIds'];
const DETAIL_COLS = ['id','performers','description','linkWeb','linkTicket','linkX','linkInstagram','organizerName','notes','venues','ticketLinks','viewingOptions','linkEventPage','appearingMembers','absentMembers','cancelledPerformers'];
const DETAIL_LETTERS = 'ABCDEFGHIJKLMNOP'; // events_details の A..P（16列）
const DETAIL_CHUNK = 250; // gvizに投げるIDの数（OR連結・150→250でもURL約3KB）
const SLICE_DAYS = 21;
const MAX_CHAIN = 40; // 自己連鎖の上限（無限ループ防止）

function todayJst() {
  // JST (UTC+9) の YYYY-MM-DD
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}
function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function parseGvizJson(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('gviz応答の形式が想定外です');
  const json = JSON.parse(text.slice(start, end + 1));
  if (json.status === 'error') throw new Error('gvizがエラーを返しました: ' + JSON.stringify(json.errors || []));
  const table = json && json.table;
  if (!table || !table.rows) throw new Error('gviz応答にtableがありません');
  const cols = table.cols || [];
  let headers = cols.map(c => String((c && c.label) || '').trim());
  let rows = table.rows.slice();
  const labelsEmpty = headers.every(h => !h) || headers.filter(Boolean).length < 3;
  if (labelsEmpty && rows.length) {
    headers = (rows[0].c || []).map(c => (c && c.v != null ? String(c.v) : '').trim());
    rows = rows.slice(1);
  }
  return { headers, rows };
}
function cellText(cell) {
  if (!cell) return '';
  if (cell.f != null && cell.f !== '') return String(cell.f);
  if (cell.v == null) return '';
  const s = String(cell.v);
  const m = s.match(/^Date\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) return m[1] + '-' + String(+m[2] + 1).padStart(2, '0') + '-' + String(+m[3]).padStart(2, '0');
  return s;
}
function rowsToObjects(parsed) {
  const out = [];
  for (const row of parsed.rows) {
    const cells = row.c || [];
    const o = {};
    for (const col of LITE_COLS) {
      const i = parsed.headers.indexOf(col);
      o[col] = i >= 0 ? cellText(cells[i]).trim() : '';
    }
    out.push(o);
  }
  return out;
}
function rowsToDetailObjects(parsed) {
  const out = [];
  for (const row of parsed.rows) {
    const cells = row.c || [];
    const o = {};
    for (const col of DETAIL_COLS) {
      const i = parsed.headers.indexOf(col);
      o[col] = i >= 0 ? cellText(cells[i]) : '';
    }
    o.id = String(o.id).trim();
    out.push(o);
  }
  return out;
}
async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// 同期対象の開催窓を21日スライスへ分割
function makeSlices(sinceDays, untilDays) {
  const from0 = addDays(todayJst(), -sinceDays);
  const to0 = addDays(todayJst(), untilDays);
  const slices = [];
  let a = from0;
  while (a < to0 && slices.length < MAX_CHAIN) {
    let b = addDays(a, SLICE_DAYS);
    if (b > to0) b = to0;
    slices.push([a, b]);
    a = b;
  }
  return slices;
}
function gvizLiteRangeUrl(from, to) {
  // select * だとシートの空の余分列（実計測で35列）まで返るので、A..Uだけを明示する
  const tq = `select A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U where C >= '${from}' and C < '${to}'`;
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?sheet=events_lite&headers=1&tqx=out:json&tq=` + encodeURIComponent(tq);
}
async function fetchLiteSlice(from, to) {
  const resp = await fetch(gvizLiteRangeUrl(from, to), { cf: { cacheTtl: 0 } });
  if (!resp.ok) throw new Error('gviz HTTP ' + resp.status);
  const text = await resp.text();
  return rowsToObjects(parseGvizJson(text));
}

// 1スライス分を差分同期。書き込みは変更行のみ。
async function syncLiteSlice(env, from, to) {
  const rows = await fetchLiteSlice(from, to);
  const byId = new Map();
  for (const o of rows) { if (o.id) byId.set(o.id, o); }
  const ids = [...byId.keys()];

  // このスライスの日付範囲に属する既存マップ
  const map = new Map();
  const mkRange = await env.DB.prepare(`SELECT id, hash FROM __sync_map WHERE tab='lite' AND date>=? AND date<?`).bind(from, to).all();
  for (const r of (mkRange.results || [])) map.set(r.id, r.hash);
  // 日付が窓外に動いた id の捕捉（mapのdate基準では漏れるので id でも補完）
  const CHUNK = 100;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const ph = chunk.map(() => '?').join(',');
    const ex = await env.DB.prepare(`SELECT id, hash FROM __sync_map WHERE tab='lite' AND id IN (${ph})`).bind(...chunk).all();
    for (const r of (ex.results || [])) if (!map.has(r.id)) map.set(r.id, r.hash);
  }

  const upserts = [];
  for (const o of byId.values()) {
    const h = await sha256Hex(JSON.stringify(o));
    if (map.get(o.id) === h) continue; // 変更なし
    o._hash = h;
    upserts.push(o);
  }
  const seen = new Set(ids);
  const deletes = [];
  for (const r of (mkRange.results || [])) {
    if (!seen.has(r.id)) deletes.push(r.id);
  }

  for (let i = 0; i < upserts.length; i += 50) {
    const batch = [];
    for (const o of upserts.slice(i, i + 50)) {
      batch.push(env.DB.prepare(`INSERT OR REPLACE INTO events_lite (${LITE_COLS.join(',')}) VALUES (${LITE_COLS.map(() => '?').join(',')})`).bind(...LITE_COLS.map(c => o[c])));
      batch.push(env.DB.prepare(`INSERT OR REPLACE INTO __sync_map (tab,id,date,hash) VALUES ('lite',?,?,?)`).bind(o.id, o.date || '', o._hash));
    }
    await env.DB.batch(batch);
  }
  for (let i = 0; i < deletes.length; i += 50) {
    const batch = [];
    for (const id of deletes.slice(i, i + 50)) {
      batch.push(env.DB.prepare(`DELETE FROM events_lite WHERE id = ?`).bind(id));
      batch.push(env.DB.prepare(`DELETE FROM __sync_map WHERE tab='lite' AND id = ?`).bind(id));
    }
    await env.DB.batch(batch);
  }
  return { slice: [from, to], sheetRows: byId.size, upserted: upserts.length, deleted: deletes.length };
}

// ── events_details の同期 ───────────────────────────────────────────────
// gviz は IN を受け付けないことが実機確認済み（PARSE_ERROR）。A = 'id' or …
// のOR連結で取る。details は日付列がないので、開催窓の id 集合は D1 の
// events_lite から読み、__sync_map.date には対応する lite 側の date を入れて
// purge を一元管理する。差分がなければ D1 書き0。1日1回の cron で動かす
// （lite 30分毎と違い、details は出演者などの後追い反映で十分なため）。
function detailGvizUrl(ids) {
  const where = ids.map(id => `A = '${String(id).replace(/'/g, "")}'`).join(' or ');
  const cols = DETAIL_LETTERS.split('').join(',');
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?sheet=events_details&headers=1&tqx=out:json&tq=` + encodeURIComponent(`select ${cols} where ${where}`);
}
async function syncDetailsStep(env, chunkIdx, ctx, host) {
  const sinceDays = parseInt(env.SYNC_SINCE_DAYS || '30', 10) || 30;
  const untilDays = parseInt(env.SYNC_UNTIL_DAYS || '180', 10) || 180;
  const from = addDays(todayJst(), -sinceDays), to = addDays(todayJst(), untilDays);
  const win = await env.DB.prepare(`SELECT id, date FROM events_lite WHERE date >= ? AND date < ? ORDER BY date`).bind(from, to).all();
  const winRows = win.results || [];
  const dateById = new Map(winRows.map(r => [r.id, r.date || '']));
  const ids = winRows.map(r => r.id);
  const totalChunks = Math.ceil(ids.length / DETAIL_CHUNK);

  if (chunkIdx >= totalChunks) {
    // 全チャンク完了 → メタ確定
    const done = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='details_chain_totals'`).first();
    const meta = done && done.v ? JSON.parse(done.v) : { chunks: totalChunks, sheetRows: 0, upserted: 0, errors: [] };
    const lastRun = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_last_run',?)`).bind(lastRun),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_last_result',?)`).bind(JSON.stringify(meta)),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_chain_totals',?)`).bind(''),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_last_error',?)`).bind((meta.errors || []).join(' | ').slice(0, 500)),
    ]);
    return { finished: true, totals: meta };
  }

  const chunk = ids.slice(chunkIdx * DETAIL_CHUNK, (chunkIdx + 1) * DETAIL_CHUNK);
  let result;
  try {
    const resp = await fetch(detailGvizUrl(chunk), { cf: { cacheTtl: 0 } });
    if (!resp.ok) throw new Error('gviz HTTP ' + resp.status);
    const objects = rowsToDetailObjects(parseGvizJson(await resp.text()));
    // 既存ハッシュ（このチャンクのIDぶんだけ）
    const map = new Map();
    const CHUNK = 100;
    for (let i = 0; i < chunk.length; i += CHUNK) {
      const sub = chunk.slice(i, i + CHUNK);
      const ph = sub.map(() => '?').join(',');
      const ex = await env.DB.prepare(`SELECT id, hash FROM __sync_map WHERE tab='details' AND id IN (${ph})`).bind(...sub).all();
      for (const r of (ex.results || [])) map.set(r.id, r.hash);
    }
    const upserts = [];
    for (const o of objects) {
      if (!o.id) continue;
      const h = await sha256Hex(JSON.stringify(o));
      if (map.get(o.id) === h) continue;
      o._hash = h;
      upserts.push(o);
    }
    for (let i = 0; i < upserts.length; i += 50) {
      const batch = [];
      for (const o of upserts.slice(i, i + 50)) {
        batch.push(env.DB.prepare(`INSERT OR REPLACE INTO events_details (${DETAIL_COLS.join(',')}) VALUES (${DETAIL_COLS.map(() => '?').join(',')})`).bind(...DETAIL_COLS.map(c => o[c])));
        batch.push(env.DB.prepare(`INSERT OR REPLACE INTO __sync_map (tab,id,date,hash) VALUES ('details',?,?,?)`).bind(o.id, dateById.get(o.id) || '', o._hash));
      }
      await env.DB.batch(batch);
    }
    result = { chunk: chunkIdx, queried: chunk.length, sheetRows: objects.length, upserted: upserts.length };
  } catch (e) {
    result = { chunk: chunkIdx, error: String((e && e.message) || e).slice(0, 200) };
  }

  const acc = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='details_chain_totals'`).first();
  const totalsAcc = acc && acc.v ? JSON.parse(acc.v) : { chunks: totalChunks, sheetRows: 0, upserted: 0, errors: [] };
  if (result.error) totalsAcc.errors.push(result.error + ' @chunk' + chunkIdx);
  else { totalsAcc.sheetRows += result.sheetRows; totalsAcc.upserted += result.upserted; }
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_chain_totals',?)`).bind(JSON.stringify(totalsAcc)).run();

  if (host) {
    const next = 'https://' + host + '/internal/details-chain?i=' + (chunkIdx + 1);
    ctx.waitUntil(fetch(new Request(next, { method: 'POST' })));
    return { chunk: chunkIdx, result, queued: chunkIdx + 1, totalChunks };
  }
  if (chunkIdx + 1 <= MAX_CHAIN) return syncDetailsStep(env, chunkIdx + 1, ctx, null);
  return { chunk: chunkIdx, halted: 'MAX_CHAIN', totalChunks };
}

// 連鎖同期の1ステップ。host があれば次スライスを新規 invocation へ、なければインライン継続。
async function runSyncStep(env, i, ctx, host) {
  const sinceDays = parseInt(env.SYNC_SINCE_DAYS || '30', 10) || 30;
  const untilDays = parseInt(env.SYNC_UNTIL_DAYS || '180', 10) || 180;
  const slices = makeSlices(sinceDays, untilDays);

  if (i >= slices.length) {
    // 全スライス完了 → メタ確定＋（任意）R2スナップショット
    const done = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='chain_totals'`).first();
    const meta = done && done.v ? JSON.parse(done.v) : { slices: slices.length, sheetRows: 0, upserted: 0, deleted: 0, errors: [] };
    const fin = [
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('last_run',?)`).bind(new Date().toISOString()),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('last_result',?)`).bind(JSON.stringify(meta)),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('chain_totals',?)`).bind(''),
      env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('last_error',?)`).bind((meta.errors || []).join(' | ').slice(0, 500)),
    ];
    await env.DB.batch(fin);
    if (env.SNAPSHOT) {
      try {
        const all = await env.DB.prepare(`SELECT * FROM events_lite WHERE date >= ? ORDER BY date, startMin`).bind(todayJst()).all();
        const count = (all.results || []).length;
        ctx.waitUntil(env.SNAPSHOT.put('data/lite.json', JSON.stringify({ ok: true, syncedAt: new Date().toISOString(), count, events: all.results || [] }), { httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'public, max-age=300' } }));
      } catch (eSnap) { /* スナップショット失敗は本体同期を止めない */ }
    }
    return { finished: true, totals: meta };
  }

  const [from, to] = slices[i];
  let result;
  try {
    result = await syncLiteSlice(env, from, to);
  } catch (e) {
    result = { slice: [from, to], error: String((e && e.message) || e).slice(0, 200) };
  }
  const acc = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='chain_totals'`).first();
  const totalsAcc = acc && acc.v ? JSON.parse(acc.v) : { slices: slices.length, sheetRows: 0, upserted: 0, deleted: 0, errors: [] };
  if (result.error) totalsAcc.errors.push(result.error + ' @' + from);
  else { totalsAcc.sheetRows += result.sheetRows; totalsAcc.upserted += result.upserted; totalsAcc.deleted += result.deleted; }
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('chain_totals',?)`).bind(JSON.stringify(totalsAcc)).run();

  if (host) {
    // 次スライスは別 invocation へ（CPU上限対策）
    const next = 'https://' + host + '/internal/sync-chain?i=' + (i + 1);
    ctx.waitUntil(fetch(new Request(next, { method: 'POST' })));
    return { sliceIndex: i, result, queued: i + 1 };
  }
  // ホスト不明 → インラインで続きを処理（スライス毎にコミット済み）
  return runSyncStep(env, i + 1, ctx, null);
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Vary': 'Origin',
  };
}
function json(env, status, obj, extra) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' }, corsHeaders(env), extra || {}),
  });
}
function authed(request, env) {
  if (!env.SYNC_TOKEN) return false;
  const h = request.headers.get('Authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/);
  return !!m && m[1] === env.SYNC_TOKEN;
}

export default {
  async scheduled(event, env, ctx) {
    // cron 2本立て: */30 → lite 差分同期・00:07 JST → details 差分同期
    const cron = (event && event.cron) || '';
    const host = env.WORKER_HOST || null;
    ctx.waitUntil((async () => {
      if (cron === '7 15 * * *') {
        await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_chain_totals','')`).run();
        await syncDetailsStep(env, 0, ctx, host).catch(e => console.error('details sync failed', e));
        return;
      }
      await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('chain_totals','')`).run();
      await runSyncStep(env, 0, ctx, host).catch(e => console.error('sync failed', e));
    })());
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }
    const host = url.host;
    try {
      if (path === '/api/health') return json(env, 200, { ok: true, time: new Date().toISOString() });

      if (path === '/api/sync-meta') {
        const all = await env.DB.prepare(`SELECT k, v FROM sync_meta`).all();
        const meta = {};
        for (const r of (all.results || [])) {
          if (r.k === 'chain_totals' || r.k === 'details_chain_totals') continue;
          try { meta[r.k] = JSON.parse(r.v); } catch { meta[r.k] = r.v; }
        }
        return json(env, 200, { ok: true, meta });
      }

      if (path === '/api/lite') {
        const since = url.searchParams.get('from') || todayJst();
        const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '90', 10) || 90, 1), 400);
        const to = addDays(since, days);
        const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 2000);
        const category = url.searchParams.get('category') || '';
        const prefecture = url.searchParams.get('prefecture') || '';
        const q = (url.searchParams.get('q') || '').trim();
        let where = `date >= ? AND date < ?`;
        const binds = [since, to];
        if (category) { where += ` AND category = ?`; binds.push(category); }
        if (prefecture) { where += ` AND prefecture = ?`; binds.push(prefecture); }
        if (q) { where += ` AND (instr(lower(title), lower(?)) > 0 OR instr(lower(venue), lower(?)) > 0 OR instr(lower(area), lower(?)) > 0)`; binds.push(q, q, q); }
        const stmt = env.DB.prepare(`SELECT * FROM events_lite WHERE ${where} ORDER BY date, startMin LIMIT ?`).bind(...binds, limit);
        const rs = await stmt.all();
        const meta = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='last_run'`).first();
        return json(env, 200, { ok: true, syncedAt: meta ? meta.v : null, from: since, to, count: (rs.results || []).length, events: rs.results || [] });
      }

      if (path === '/api/details') {
        const id = (url.searchParams.get('id') || '').trim();
        if (!id) return json(env, 400, { ok: false, error: 'id を指定してください' });
        const rs = await env.DB.prepare(`SELECT * FROM events_details WHERE id = ?`).bind(id).first();
        const meta = await env.DB.prepare(`SELECT v FROM sync_meta WHERE k='details_last_run'`).first();
        if (!rs) return json(env, 404, { ok: false, error: 'details が未同期か存在しません', syncedAt: meta ? meta.v : null });
        return json(env, 200, { ok: true, syncedAt: meta ? meta.v : null, detail: rs });
      }

      if (path === '/sync-details' && request.method === 'POST') {
        if (!authed(request, env)) return json(env, 403, { ok: false, error: 'SYNC_TOKEN が必要です（未設定の場合は /sync-details は無効）' });
        ctx.waitUntil((async () => {
          await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('details_chain_totals','')`).run();
          await syncDetailsStep(env, 0, ctx, host);
        })());
        return json(env, 202, { ok: true, message: 'events_details の同期を開始しました（/api/sync-meta の details_* で進捗を確認）' });
      }

      if (path === '/internal/details-chain' && request.method === 'POST') {
        const i = parseInt(url.searchParams.get('i') || '0', 10) || 0;
        if (i < 1 || i > MAX_CHAIN) return json(env, 400, { ok: false, error: 'chunk index out of range' });
        ctx.waitUntil(syncDetailsStep(env, i, ctx, host).catch(e => console.error('details-chain failed', e)));
        return json(env, 202, { ok: true, chunk: i });
      }

      if (path === '/sync' && request.method === 'POST') {
        if (!authed(request, env)) return json(env, 403, { ok: false, error: 'SYNC_TOKEN が必要です（未設定の場合は /sync は無効）' });
        ctx.waitUntil((async () => {
          await env.DB.prepare(`INSERT OR REPLACE INTO sync_meta (k,v) VALUES ('chain_totals','')`).run();
          await runSyncStep(env, 0, ctx, host);
        })());
        return json(env, 202, { ok: true, message: '同期を開始しました（/api/sync-meta で進捗を確認）' });
      }

      if (path === '/internal/sync-chain' && request.method === 'POST') {
        // 自己連鎖用。スライスは冪等・差分のみで、i は MAX_CHAIN に制限
        const i = parseInt(url.searchParams.get('i') || '0', 10) || 0;
        if (i < 1 || i > MAX_CHAIN) return json(env, 400, { ok: false, error: 'slice index out of range' });
        ctx.waitUntil(runSyncStep(env, i, ctx, host).catch(e => console.error('chain failed', e)));
        return json(env, 202, { ok: true, slice: i });
      }

      if (path === '/purge-stale' && request.method === 'POST') {
        if (!authed(request, env)) return json(env, 403, { ok: false, error: 'SYNC_TOKEN が必要です' });
        const cutoff = addDays(todayJst(), -(parseInt(env.SYNC_SINCE_DAYS || '30', 10) || 30));
        // 1) 開催窓より古い details（map の date 基準）を削除
        const stale = await env.DB.prepare(`SELECT id FROM __sync_map WHERE tab='details' AND date < ?`).bind(cutoff).all();
        const staleIds = (stale.results || []).map(r => r.id);
        for (let i = 0; i < staleIds.length; i += 50) {
          const batch = staleIds.slice(i, i + 50).map(id => env.DB.prepare(`DELETE FROM events_details WHERE id = ?`).bind(id));
          try { await env.DB.batch(batch); } catch (e) { /* 続行 */ }
        }
        // 2) lite・map の古い行を削除
        const batch = await env.DB.batch([
          env.DB.prepare(`DELETE FROM events_lite WHERE date < ?`).bind(cutoff),
          env.DB.prepare(`DELETE FROM __sync_map WHERE tab='lite' AND date < ?`).bind(cutoff),
          env.DB.prepare(`DELETE FROM __sync_map WHERE tab='details' AND date < ?`).bind(cutoff),
        ]);
        // 3) lite に存在しない孤立した details を削除
        let orphans = null;
        try { const r = await env.DB.prepare(`DELETE FROM events_details WHERE id NOT IN (SELECT id FROM events_lite)`).run(); orphans = (r && r.meta && r.meta.changes) || 0; } catch (e) { orphans = -1; }
        return json(env, 200, { ok: true, cutoff, changes: batch.map(r => (r && r.meta && r.meta.changes) || 0), detailsStaleDeleted: staleIds.length, detailsOrphansDeleted: orphans });
      }

      return json(env, 404, { ok: false, error: 'not found', path });
    } catch (e) {
      return json(env, 500, { ok: false, error: String((e && e.message) || e).slice(0, 300) });
    }
  },
};
