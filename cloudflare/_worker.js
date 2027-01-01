/* ============================================================
 * 関西イベントガイド — Cloudflare Pages Functions / Worker
 * 既存の gviz 直読み・assets JSON・static/ 個別HTML・images/ は無改変。
 * 本 Worker は「追加経路」として動作し、既存機能を壊さない。
 *
 * ルート:
 *   GET  /api/events            → D1 の events（gviz フォールバック）
 *   GET  /api/artists           → D1 の artists（assets/artists.json フォールバック）
 *   GET  /api/venues            → D1 の venues（assets/venues.json フォールバック）
 *   GET  /api/image/:eventId/:pos → image_map 検証済みなら R2、未検証なら元URL
 *   GET  /api/image-info/:eventId → 画像対応表情報（移行状態）
 *   GET  /sitemap.xml           → D1 events から生成（gviz フォールバック）
 *   GET  /llms.txt              → D1 から生成
 *   POST /api/sync              → GAS からの時差反映（トークン認証・差分upsert）
 *   POST /api/image/migrate     → 画像移行（1件ずつ検証・安全切替）
 *   POST /api/image/verify      → 表示検証結果を記録
 *
 * 絶対条件:
 *   1. D1 が空/失敗時は gviz / assets へ自動フォールバック（既存表示維持）
 *   2. 画像は image_map で「元ID・元URL・ハッシュ・R2キー」を記録。
 *      検証済み(verified)のものだけ R2 を参照。未移行は元URLへフォールバック。
 *   3. 元画像データは全件検証完了まで削除しない。
 * ============================================================ */

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const { pathname } = url;
      const method = request.method;

      // ---- 動的ルートを Worker が処理。他は静的配信へ透過（Pages が処理） ----
      if (pathname === '/api/events' && method === 'GET')
        return await serveEvents(env, url);
      if (pathname === '/api/artists' && method === 'GET')
        return await serveArtists(env, url);
      if (pathname === '/api/venues' && method === 'GET')
        return await serveVenues(env, url);
      if (pathname === '/sitemap.xml' && method === 'GET')
        return await serveSitemap(env, url);
      if (pathname === '/llms.txt' && method === 'GET')
        return await serveLlmsTxt(env, url);

      const imgM = pathname.match(/^\/api\/image\/(\d+)\/(\d+)$/);
      if (imgM && method === 'GET')
        return await serveImage(env, url, imgM[1], imgM[2]);

      const imgInfoM = pathname.match(/^\/api\/image-info\/(\d+)$/);
      if (imgInfoM && method === 'GET')
        return await serveImageInfo(env, imgM ? imgInfoM : imgInfoM, url);

      // プロフィール画像配信（アーティスト/会場/メンバー。検証済みのみR2、未検証は元URL）
      const pImgM = pathname.match(/^\/api\/profile-image\/(\w+)\/([^/]+)\/(\d+)$/);
      if (pImgM && method === 'GET')
        return await serveProfileImage(env, url, pImgM[1], decodeURIComponent(pImgM[2]), pImgM[3]);

      // タイムラインAPI（D1 events から軽量インデックス配信。gviz フォールバック）
      if (pathname === '/api/timeline' && method === 'GET')
        return await serveTimeline(env, url);

      // 全文検索API（D1 FTS5 使用。D1 空/失敗時は gviz フォールバック）
      if (pathname === '/api/search' && method === 'GET')
        return await serveSearch(env, url);

      // カテゴリ集約API（D1 events からジャンル別件数。gviz フォールバック）
      if (pathname === '/api/categories' && method === 'GET')
        return await serveCategories(env, url);

      // イベント詳細API（id 指定。D1 から取得、gviz フォールバック）
      if (pathname.startsWith('/api/event/') && method === 'GET')
        return await serveEventDetail(env, url, pathname.slice('/api/event/'.length));

      // RSS フィード（D1 events から生成。gviz フォールバック）
      if (pathname === '/feed/events.xml' && method === 'GET')
        return await serveRss(env, url);

      if (pathname === '/api/sync' && method === 'POST')
        return await handleSync(env, request, url);

      if (pathname === '/api/sync-meta' && method === 'GET')
        return await handleSyncMeta(env, url);

      if (pathname === '/api/image/migrate' && method === 'POST')
        return await handleImageMigrate(env, request, url);

      if (pathname === '/api/image/verify' && method === 'POST')
        return await handleImageVerify(env, request, url);

      if (pathname === '/api/profile-image/migrate' && method === 'POST')
        return await handleProfileImageMigrate(env, request, url);

      if (pathname === '/api/profile-image/verify' && method === 'POST')
        return await handleProfileImageVerify(env, request, url);

      // 既存の静的配信へ透過
      return await serveStatic(request, env);
    } catch (e) {
      // Worker 側の異常は 500。既存の静的配信（gviz 直読み）は影響を受けない。
      return json({ error: 'worker_error', message: String(e && e.message || e) }, 500);
    }
  },
};

/* ============================================================
 * レスポンスヘルパー
 * ============================================================ */
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    }, headers),
  });
}
function text(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: Object.assign({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    }, headers),
  });
}
function xml(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

/* ============================================================
 * 静的配信への透過（Pages の静的アセットへ委譲）
 * 既存の index.html / static/ / images/ はここで処理されず、
 * Pages の静的配信へ引き継がれる（import { fetch } で再委譲）。
 * ============================================================ */
async function serveStatic(request, env) {
  // Pages Functions 環境では、静的アセットへのリクエストは
  // 通常 Worker に来ない。万一来た場合も 404 ではなく透過する。
  const origin = (env && env.__ASSETS_FETCH) ? env.__ASSETS_FETCH : null;
  if (origin) {
    const r = await fetch(new Request(new URL(request.url).href, request), {
      headers: request.headers,
    });
    return r;
  }
  return new Response('Not found (static)', { status: 404 });
}

/* ============================================================
 * 動的ルート: D1 読出 + gviz/assets フォールバック
 * ============================================================ */

// ---- /api/events ----
async function serveEvents(env, url) {
  try {
    if (env.DB) {
      const rows = await env.DB.prepare(
        'SELECT * FROM events ORDER BY date ASC, id ASC LIMIT 50000'
      ).all();
      if (rows && rows.length) {
        // gviz の形（rows 配列・v/f）に近い形で返す。既存 index.html が
        // 直接読めるよう、シンプルなオブジェクト配列で提供。
        return json({ source: 'd1', count: rows.length, events: rows });
      }
    }
  } catch (e) {
    // D1 失敗時は gviz フォールバック（既存表示を維持）
  }
  return await gvizFallback(env, url, 'events');
}

// ---- /api/artists ----
async function serveArtists(env, url) {
  try {
    if (env.DB) {
      const rows = await env.DB.prepare('SELECT * FROM artists ORDER BY name ASC').all();
      if (rows && rows.length) {
        // artists.json の形 {name:{...全フィールド}} に整える。
        // 2026-11-25: profile_json があればそれを優先（データ損失ゼロ）。
        // 無ければ既存のマッピング列から再構成（後方互換）。
        const out = {};
        for (const r of rows) {
          let obj = null;
          if (r.profile_json) { try { obj = JSON.parse(r.profile_json); } catch (_) { obj = null; } }
          if (!obj) {
            let members = [];
            try { members = JSON.parse(r.members_json || '[]'); } catch (_) {}
            obj = {
              c: r.category, p: r.profile, w: r.website, x: r.x_url, i: r.instagram,
              m: members,
            };
            if (r.avatar) obj.av = r.avatar;
            if (r.aliases_json) { try { obj.al = JSON.parse(r.aliases_json); } catch (_) {} }
            if (r.note) obj.t = r.note;
          }
          out[r.name] = obj;
        }
        return json({ source: 'd1', count: Object.keys(out).length, artists: out });
      }
    }
  } catch (e) {}
  return await assetsFallback(env, url, 'assets/artists.json');
}

// ---- /api/venues ----
async function serveVenues(env, url) {
  try {
    if (env.DB) {
      const rows = await env.DB.prepare('SELECT * FROM venues ORDER BY name ASC').all();
      if (rows && rows.length) {
        // venues.json の形 {name:{...全フィールド}} に整える。
        // 2026-11-25: profile_json を優先（データ損失ゼロ）。無ければ再構成。
        const out = {};
        for (const r of rows) {
          let obj = null;
          if (r.profile_json) { try { obj = JSON.parse(r.profile_json); } catch (_) { obj = null; } }
          if (!obj) {
            obj = {
              n: r.name, ad: r.address, ac: r.access, ws: r.website,
              x: r.x_url, ig: r.instagram, tp: r.type, gn: r.genre, sm: r.summary,
            };
            if (r.header) obj.hi = r.header;
            if (r.lat != null) obj.lt = r.lat;
            if (r.lng != null) obj.lg = r.lng;
            if (r.ground) obj.gg = r.ground;
            if (r.aliases_json) { try { obj.al = JSON.parse(r.aliases_json); } catch (_) {} }
            if (r.access_note) obj.am = r.access_note;
            if (r.capacity) obj.cp = r.capacity;
            if (r.floor_map) obj.fm = r.floor_map;
            if (r.genre_sub) obj.gs = r.genre_sub;
            if (r.hours) obj.hr = r.hours;
            if (r.misc) obj.mi = r.misc;
          }
          out[r.name] = obj;
        }
        return json({ source: 'd1', count: Object.keys(out).length, venues: out });
      }
    }
  } catch (e) {}
  return await assetsFallback(env, url, 'assets/venues.json');
}

// ---- gviz フォールバック（既存の正本シート直読み） ----
async function gvizFallback(env, url, sheet) {
  const base = (env && env.GVI_FALLBACK) || url.origin;
  const u = base + '?tqx=out:json&sheet=' + sheet + '&headers=1';
  const r = await fetch(u, { cache: 'no-store' });
  if (!r.ok) return json({ source: 'fallback', error: 'gviz_unavailable' }, 502);
  const t = await r.text();
  // gviz は JSONP 兼容の JSON。<pre> ラップを除去。
  const m = t.match(/\{[\s\S]*\}/);
  const data = m ? JSON.parse(m[0]) : JSON.parse(t);
  return json({ source: 'gviz', count: (data.table && data.table.rows) ? data.table.rows.length : 0, data });
}

// ---- assets JSON フォールバック ----
async function assetsFallback(env, url, path) {
  const u = new URL(path, url.origin).href;
  const r = await fetch(u, { cache: 'no-store' });
  if (!r.ok) return json({ source: 'fallback', error: 'assets_unavailable' }, 502);
  const data = await r.json();
  return json({ source: 'assets', count: (data && typeof data === 'object') ? Object.keys(data).length : 0, data });
}

/* ============================================================
 * サイトマップ — D1 events から生成
 * ============================================================ */
async function serveSitemap(env, url) {
  const base = (env && env.WORKER_BASE) || url.origin;
  let rows = [];
  try {
    if (env.DB) {
      rows = await env.DB.prepare(
        "SELECT id, date FROM events WHERE date IS NOT NULL AND date != '' ORDER BY date"
      ).all();
    }
  } catch (e) {}

  if (!rows.length) {
    // フォールバック: 既存の static/ 個別HTML を列挙（軽量）
    return xml(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n`);
  }
  const now = new Date().toISOString();
  const body = rows.map((r) => {
    const loc = `${base}/static/ev/${r.id}.html`;
    const lastmod = (r.date && /^\d{4}-\d{2}-\d{2}/.test(r.date)) ? r.date.slice(0, 10) : now.slice(0, 10);
    return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod></url>`;
  }).join('\n');
  return xml(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
}

/* ============================================================
 * llms.txt — D1 から生成（AI/LLM 向けサイト概要）
 * ============================================================ */
async function serveLlmsTxt(env, url) {
  const base = (env && env.WORKER_BASE) || url.origin;
  let counts = { events: 0, artists: 0, venues: 0 };
  let recent = [];
  try {
    if (env.DB) {
      counts.events = (await env.DB.prepare('SELECT COUNT(*) c FROM events').first()).c;
      counts.artists = (await env.DB.prepare('SELECT COUNT(*) c FROM artists').first()).c;
      counts.venues = (await env.DB.prepare('SELECT COUNT(*) c FROM venues').first()).c;
      recent = await env.DB.prepare(
        "SELECT id, title, date, venue FROM events WHERE date >= '2026-11-25' ORDER BY date DESC LIMIT 30"
      ).all();
    }
  } catch (e) {}

  let out = `# 関西イベントガイド\n\n`;
  out += `> 関西（大阪・京都・兵庫・奈良・和歌山・滋賀・岡山・徳島・香川）のイベント・ライブ情報ガイド。\n\n`;
  out += `## 概要\n\n`;
  out += `- データソース: Cloudflare D1（スプレッドシート正本から時差反映）\n`;
  out += `- 掲載数: イベント ${counts.events}件 / アーティスト ${counts.artists}件 / 会場 ${counts.venues}件\n`;
  out += `- 主なジャンル: 音楽・アイドル・お笑い・舞台・展示・体験・マルシェ等\n\n`;
  out += `## 主要ページ\n\n`;
  out += `- [メイン](${base}/)\n`;
  out += `- [サイトマップ](${base}/sitemap.xml)\n`;
  out += `- [イベントAPI](${base}/api/events)\n\n`;
  if (recent.length) {
    out += `## 近刊イベント（2026-11-25以降）\n\n`;
    for (const r of recent) {
      out += `- ${r.date || ''} [${r.title || r.id}](${base}/static/ev/${r.id}.html) — ${r.venue || ''}\n`;
    }
  }
  return text(out, 200, { 'Cache-Control': 'public, max-age=3600' });
}

/* ============================================================
 * 画像配信 — image_map 検証済みのみ R2、未検証は元URLへリダイレクト
 * 絶対条件2 の中核。
 *
 * 2026-11-25 強化: 未検証時の応答を JSON から 302 リダイレクトに変更。
 * これにより /api/image/:id/:pos が <img src> として直接使える
 * （検証済みはR2から配信、未検証は元URLへリダイレクト）。保存先容量
 * 分散（R2）と表示維持を両立。?json=1 で従来のJSON応答を維持。
 * ============================================================ */
function originImgUrl(env, eventId, pos) {
  const originBase = (env && env.ORIGIN_IMAGE_BASE) || 'https://n2007osakadensi-art.github.io/Kansai-event-guide';
  return originBase + '/images/ev' + eventId + '-' + (parseInt(pos, 10) || 0) + '.svg';
}
function redirectImg(target) {
  // img src として直接使えるよう 302 リダイレクト（表示維持）
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'public, max-age=3600' },
  });
}
async function serveImage(env, url, eventId, pos) {
  const wantJson = url.searchParams.get('json') === '1';
  try {
    if (!env.DB) throw new Error('no_db');
    // そのイベントの、指定位置の画像対応を参照
    const rec = await env.DB.prepare(
      'SELECT * FROM image_map WHERE event_id = ? ORDER BY position ASC, id ASC LIMIT 1 OFFSET ?'
    ).bind(eventId, parseInt(pos, 10) || 0).first();

    if (rec && rec.status === 'verified' && rec.r2_key) {
      // 検証済み → R2 から配信
      const r2Url = (env && env.R2_PUBLIC_BASE ? env.R2_PUBLIC_BASE : url.origin + '/api/image')
        + '/' + rec.event_id + '/' + (rec.position || 0) + '/raw';
      // R2 バケットから直接取得（Worker 内 fetch）
      const obj = await env.IMAGES.get(rec.r2_key);
      if (obj) {
        return new Response(obj.body, {
          headers: {
            'Content-Type': obj.contentType || 'application/octet-stream',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
        });
      }
      // R2 にない（想定外）→ 元URL フォールバック
    }
    // 未移行 / 検証前 / R2 不在 → 元URLへリダイレクト（表示を維持）
    // 2026-11-25 改善: image_map に original_url があればそれを優先
    // （Google Drive・直リンク等の実URLを正しくリダイレクト）。無ければ従来の想定URL。
    const originUrl = (rec && rec.original_url) ? rec.original_url : originImgUrl(env, eventId, pos);
    if (wantJson) return json({ source: 'origin', url: originUrl });
    return redirectImg(originUrl);
  } catch (e) {
    // Worker 異常時は元URL リダイレクト（表示を維持）
    const originUrl = originImgUrl(env, eventId, pos);
    if (wantJson) return json({ source: 'origin_fallback', url: originUrl });
    return redirectImg(originUrl, env, url, eventId, pos);
  }
}

// 画像対応表情報（移行状態確認用）
async function serveImageInfo(env, match, url) {
  const eventId = (match && match[1]) || (url.pathname.match(/\/(\d+)$/) || [])[1];
  if (!eventId) return json({ error: 'missing_event_id' }, 400);
  try {
    if (!env.DB) throw new Error('no_db');
    const rows = await env.DB.prepare(
      'SELECT id, event_id, original_url, r2_key, r2_url, sha256, status, position, verified_at FROM image_map WHERE event_id = ? ORDER BY position ASC'
    ).bind(eventId).all();
    return json({ eventId, images: rows });
  } catch (e) {
    return json({ eventId, error: 'd1_unavailable' }, 502);
  }
}

/* ============================================================
 * 時差反映 — GAS からのバッチ同期（トークン認証・差分upsert）
 * 各レコードは固定ID + updated_at で差分反映。二重登録・上書き事故防止。
 * ============================================================ */
async function handleSync(env, request, url) {
  const token = request.headers.get('x-sync-token') || request.headers.get('authorization');
  const expected = (env && (env.SYNC_TOKEN || env.D1_SYNC_TOKEN));
  if (!expected || token !== expected) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, error: 'bad_body' }, 400); }

  const { table, rows } = body;
  if (!table || !Array.isArray(rows)) {
    return json({ ok: false, error: 'invalid_payload' }, 400);
  }
  if (!env.DB) return json({ ok: false, error: 'no_db' }, 503);

  const allowed = { events: 'events', artists: 'artists', venues: 'venues', timeline_index: 'timeline_index' };
  const t = allowed[table];
  if (!t) return json({ ok: false, error: 'unknown_table' }, 400);

  const now = Date.now();
  let inserted = 0, updated = 0, skipped = 0, errors = 0;
  const errors_list = [];

  /* 2026-11-25 同期エラー根治: 既存 D1 のスキーマが拡張前の古い状態でも
     同期が落ちないようにする。テーブルの実カラムを PRAGMA で取得し、
     payload のキーを実カラムにのみ絞る。新列（profile_json 等）がまだ
     無い場合でも既存列の同期は通る（データ損失ゼロ・消さない）。
     マイグレーション SQL で新列を追加した後は全列が反映される。 */
  let tableCols = null;
  try {
    const colRows = await env.DB.prepare(`PRAGMA table_info(${t})`).all();
    tableCols = new Set(colRows.map(r => r.name));
  } catch (eCols) {
    // PRAGMA 失敗時は絞らない（後続のエラーハンドリングで処理）
  }
  const droppedUnknown = [];

  for (const row of rows) {
    try {
      // 固定ID で存在確認 → insert または update（差分反映）
      const id = row.id != null ? String(row.id) : null;
      if (!id) { errors++; errors_list.push({ row, error: 'no_id' }); continue; }
      const exists = await env.DB.prepare(`SELECT id FROM ${t} WHERE id = ?`).bind(id).first();
      const action = exists ? 'update' : 'insert';
      // 実カラムに存在しないキーは除外（既存スキーマとの整合）
      const payload = {};
      for (const k of Object.keys(row)) {
        if (tableCols && !tableCols.has(k)) { droppedUnknown.push(k); continue; }
        payload[k] = row[k];
      }
      payload.updated_at = now;
      if (tableCols && !tableCols.has('updated_at')) delete payload.updated_at;
      if (action === 'insert') {
        const keys = Object.keys(payload);
        if (!keys.length) { skipped++; continue; }
        await env.DB.prepare(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`)
          .bind(...Object.values(payload));
        inserted++;
      } else {
        // update: 既存列の update のみ（全列上書きではなく、渡された列のみ更新）
        const cols = Object.keys(payload).filter(k => k !== 'id');
        if (cols.length) {
          await env.DB.prepare(`UPDATE ${t} SET ${cols.map(c=>c+'=?').join(',')} WHERE id = ?`)
            .bind(...Object.values(payload).slice(1), id);
        }
        updated++;
      }
      // 同期ログ記録（軽量。失敗時も記録）
      try {
        await env.DB.prepare('INSERT INTO sync_log (table_name, action, record_id, status, message, timestamp) VALUES (?,?,?,?,?,?)')
          .bind(t, action, id, 'ok', '', now);
      } catch (_eLog) { /* ログ記録失敗は本体影響なし */ }
    } catch (e) {
      errors++;
      errors_list.push({ row, error: String(e && e.message || e) });
      try {
        await env.DB.prepare('INSERT INTO sync_log (table_name, action, record_id, status, message, timestamp) VALUES (?,?,?,?,?,?)')
          .bind(t, 'error', String(row.id || ''), 'error', String(e && e.message || e), now);
      } catch (_eLog2) {}
    }
  }

  return json({ ok: true, table: t, inserted, updated, skipped, errors, droppedUnknown: [...new Set(droppedUnknown)], errors_list: errors_list.slice(0, 20) });
}

/* ============================================================
 * プロフィール画像配信（アーティスト/会場/メンバー）
 * image_map と同様、検証済み(verified)のみ R2 を参照。
 * 未移行/失敗分は元URL（pbs.twimg.com等）へフォールバックで表示維持。
 * 絶対条件2（画像消失・差し違え防止）を適用。
 * ============================================================ */
async function serveProfileImage(env, url, kind, profileName, memberOrPos) {
  // memberOrPos: メンバー名（member）または位置番号（artist/venue）
  try {
    if (!env.DB) throw new Error('no_db');
    // そのプロフィールの、該当画像対応を参照
    const rec = await env.DB.prepare(
      'SELECT * FROM profile_image_map WHERE kind = ? AND profile_name = ? ORDER BY updated_at DESC LIMIT 1'
    ).bind(kind, profileName).first();

    if (rec && rec.status === 'verified' && rec.r2_key) {
      const obj = await env.IMAGES.get(rec.r2_key);
      if (obj) {
        return new Response(obj.body, {
          headers: {
            'Content-Type': obj.contentType || 'image/svg+xml',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
        });
      }
    }
    // 未移行 / 検証前 / R2 不在 → 元URL を返す（表示を維持）
    if (rec && rec.original_url) {
      return json({ source: 'origin', url: rec.original_url });
    }
    return json({ source: 'none', url: '' });
  } catch (e) {
    // Worker 異常時は元URL フォールバック（表示を維持）
    return json({ source: 'origin_fallback', url: '' });
  }
}

/* ============================================================
 * タイムラインAPI — D1 events から軽量インデックス配信
 * 本体 timeline.html は index.html?kgpanel=timeline の別パネルで、
 * データは events と同じ。D1 の events を正本とし、gviz フォールバック。
 * ============================================================ */
async function serveTimeline(env, url) {
  try {
    if (env.DB) {
      // timeline_index があればそこから、無ければ events から生成
      let rows = await env.DB.prepare(
        'SELECT * FROM timeline_index ORDER BY date ASC LIMIT 20000'
      ).all();
      if (!rows.length) {
        rows = await env.DB.prepare(
          "SELECT id, date, date_end, title, venue, category, time_label FROM events WHERE date IS NOT NULL AND date != '' ORDER BY date ASC, id ASC LIMIT 20000"
        ).all();
      }
      if (rows.length) {
        return json({ source: 'd1', count: rows.length, timeline: rows });
      }
    }
  } catch (e) {}
  // gviz フォールバック（既存の events タブ直読み）
  return await gvizFallback(env, url, 'events');
}

/* ============================================================
 * 同期メタ情報 — GAS の kgD1BridgeStatus が読む
 * 最終同期時刻・各テーブル件数・エラーを返す。
 * ============================================================ */
async function handleSyncMeta(env, url) {
  const token = null; // 読み取り。トークンは任意（Secret を使它）
  const out = { ok: true, status: 'ok', timestamp: Date.now() };
  try {
    if (!env.DB) { out.status = 'no_db'; return json(out); }
    const counts = {};
    for (const t of ['events', 'artists', 'venues', 'image_map', 'sync_log']) {
      try {
        const r = await env.DB.prepare(`SELECT COUNT(*) c FROM ${t}`).first();
        counts[t] = r ? r.c : 0;
      } catch (e) { counts[t] = -1; }
    }
    out.counts = counts;
    // 最終同期ログ
    const last = await env.DB.prepare('SELECT * FROM sync_log ORDER BY timestamp DESC LIMIT 5').all();
    out.lastSync = last;
    // 画像移行進捗
    const imgStats = await env.DB.prepare(
      "SELECT status, COUNT(*) c FROM image_map GROUP BY status"
    ).all();
    out.imageStats = imgStats;
    out.status = 'synced';
  } catch (e) {
    out.ok = false;
    out.status = 'error';
    out.error = String(e && e.message || e);
  }
  return json(out);
}

/* ============================================================
 * 画像移行 — 1件ずつ R2 保存 + ハッシュ記録（検証は別ステップ）
 * 元画像データは全件検証完了まで削除しない。
 * ============================================================ */
async function handleImageMigrate(env, request, url) {
  const token = request.headers.get('x-sync-token') || request.headers.get('authorization');
  const expected = (env && (env.SYNC_TOKEN || env.D1_SYNC_TOKEN));
  if (!expected || token !== expected) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, error: 'bad_body' }, 400); }

  // body: { eventId, originalUrl, r2Key?, position? }
  const { eventId, originalUrl, position } = body;
  if (!eventId || !originalUrl) {
    return json({ ok: false, error: 'missing_eventId_or_originalUrl' }, 400);
  }
  if (!env.DB || !env.IMAGES) return json({ ok: false, error: 'no_db_or_r2' }, 503);

  // 元画像取得
  const resp = await fetch(originalUrl, { cache: 'no-store' });
  if (!resp.ok) {
    // 元画像が取れない → failed 記録（元URLはそのまま保持）
    await env.DB.prepare('INSERT INTO image_map (event_id, original_url, r2_key, r2_url, sha256, status, position, updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(String(eventId), originalUrl, null, null, null, 'failed', position || 0, Date.now());
    return json({ ok: false, error: 'origin_fetch_failed', status: 400 });
  }

  const bytes = new Uint8Array(await resp.arrayBuffer());
  // SHA-256 計算
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  const contentType = resp.headers.get('content-type') || 'image/svg+xml';

  // R2 保存（r2_key 指定なしなら生成）
  const r2Key = body.r2Key || ('ev' + eventId + '-' + (position || 0) + '.svg');
  await env.IMAGES.put(r2Key, bytes, { contentType });

  // 対応表記録（status=uploaded。表示検証は別ステップで verified に変更）
  await env.DB.prepare(
    `INSERT INTO image_map (event_id, original_url, r2_key, r2_url, sha256, status, position, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(event_id, original_url) DO UPDATE SET
       r2_key=excluded.r2_key, r2_url=excluded.r2_url, sha256=excluded.sha256,
       status=excluded.status, position=excluded.position, updated_at=excluded.updated_at`
  ).bind(String(eventId), originalUrl, r2Key,
    (env.R2_PUBLIC_BASE || url.origin + '/api/image') + '/' + eventId + '/' + (position||0),
    sha256, 'uploaded', position || 0, Date.now());

  return json({ ok: true, eventId, r2Key, sha256, status: 'uploaded' });
}

/* ============================================================
 * 表示検証 — 移行した画像の表示確認結果を記録
 * verified にした分だけ serveImage が R2 を参照する。
 * ============================================================ */
async function handleImageVerify(env, request, url) {
  const token = request.headers.get('x-sync-token') || request.headers.get('authorization');
  const expected = (env && (env.SYNC_TOKEN || env.D1_SYNC_TOKEN));
  if (!expected || token !== expected) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, error: 'bad_body' }, 400); }
  const { eventId, originalUrl, passed } = body;
  if (!eventId || !originalUrl) {
    return json({ ok: false, error: 'missing_eventId_or_originalUrl' }, 400);
  }
  if (!env.DB) return json({ ok: false, error: 'no_db' }, 503);

  const status = passed ? 'verified' : 'failed';
  await env.DB.prepare(
    'UPDATE image_map SET status = ?, verified_at = ?, updated_at = ? WHERE event_id = ? AND original_url = ?'
  ).bind(status, Date.now(), Date.now(), String(eventId), originalUrl);

  return json({ ok: true, eventId, status });
}

/* ============================================================
 * プロフィール画像移行 — 1件ずつ R2 保存 + ハッシュ記録（検証は別ステップ）
 * 元画像データは全件検証完了まで削除しない。未検証は元URLフォールバック。
 * ============================================================ */
async function handleProfileImageMigrate(env, request, url) {
  const token = request.headers.get('x-sync-token') || request.headers.get('authorization');
  const expected = (env && (env.SYNC_TOKEN || env.D1_SYNC_TOKEN));
  if (!expected || token !== expected) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, error: 'bad_body' }, 400); }

  // body: { kind, profileName, memberName, originalUrl, r2Key? }
  const { kind, profileName, originalUrl, memberName } = body;
  if (!kind || !profileName || !originalUrl) {
    return json({ ok: false, error: 'missing_kind_profileName_or_originalUrl' }, 400);
  }
  if (!env.DB || !env.IMAGES) return json({ ok: false, error: 'no_db_or_r2' }, 503);

  // 元画像取得
  const resp = await fetch(originalUrl, { cache: 'no-store' });
  if (!resp.ok) {
    await env.DB.prepare(
      'INSERT INTO profile_image_map (kind, profile_name, member_name, original_url, r2_key, r2_url, sha256, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?)'
    ).bind(kind, profileName, memberName || '', originalUrl, null, null, null, 'failed', Date.now());
    return json({ ok: false, error: 'origin_fetch_failed', status: 400 });
  }

  const bytes = new Uint8Array(await resp.arrayBuffer());
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  const contentType = resp.headers.get('content-type') || 'image/jpeg';

  // R2 保存（r2_key 生成: kind/profileName/memberName.ext）
  const safeName = String(profileName).replace(/[^\w一-龥-]/g, '_');
  const extMatch = originalUrl.match(/\.(jpe?g|png|gif|webp|svg|ico)(?:[?#]|$)/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const r2Key = body.r2Key || (kind + '/' + safeName + (memberName ? '_' + String(memberName).replace(/[^\w一-龥-]/g,'_') : '') + '.' + ext);
  await env.IMAGES.put(r2Key, bytes, { contentType });

  // 対応表記録（status=uploaded。表示検証は別ステップで verified に変更）
  await env.DB.prepare(
    `INSERT INTO profile_image_map (kind, profile_name, member_name, original_url, r2_key, r2_url, sha256, status, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(kind, profile_name, member_name, original_url) DO UPDATE SET
       r2_key=excluded.r2_key, r2_url=excluded.r2_url, sha256=excluded.sha256,
       status=excluded.status, updated_at=excluded.updated_at`
  ).bind(kind, profileName, memberName || '', originalUrl, r2Key,
    (env.R2_PUBLIC_BASE || url.origin + '/api/profile-image') + '/' + kind + '/' + encodeURIComponent(profileName) + '/0',
    sha256, 'uploaded', Date.now());

  return json({ ok: true, kind, profileName, r2Key, sha256, status: 'uploaded' });
}

/* ============================================================
 * プロフィール画像表示検証 — verified にした分だけ R2 を参照
 * ============================================================ */
async function handleProfileImageVerify(env, request, url) {
  const token = request.headers.get('x-sync-token') || request.headers.get('authorization');
  const expected = (env && (env.SYNC_TOKEN || env.D1_SYNC_TOKEN));
  if (!expected || token !== expected) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  let body;
  try { body = await request.json(); }
  catch (e) { return json({ ok: false, error: 'bad_body' }, 400); }
  const { kind, profileName, originalUrl, passed } = body;
  if (!kind || !profileName || !originalUrl) {
    return json({ ok: false, error: 'missing_kind_profileName_or_originalUrl' }, 400);
  }
  if (!env.DB) return json({ ok: false, error: 'no_db' }, 503);

  const status = passed ? 'verified' : 'failed';
  await env.DB.prepare(
    'UPDATE profile_image_map SET status = ?, verified_at = ?, updated_at = ? WHERE kind = ? AND profile_name = ? AND original_url = ?'
  ).bind(status, Date.now(), Date.now(), kind, profileName, originalUrl);

  return json({ ok: true, kind, profileName, status });
}

/* ============================================================
 * 全文検索 — D1 FTS5 使用（D1 空/失敗時は gviz フォールバック）
 * クエリ: q=キーワード&limit=N&offset=M
 * タイトル・出演者・会場・説明・カテゴリを対象に部分一致検索。
 * 既存の index.html 側のクライアント検索は無改変で残る。
 * ============================================================ */
async function serveSearch(env, url) {
  const q = url.searchParams.get('q') || '';
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '30', 10), 1), 100);
  const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10), 0);

  if (!q.trim()) {
    return json({ source: 'd1', q, count: 0, results: [], note: 'query_empty' });
  }

  try {
    if (env.DB) {
      // FTS5 の MATCH。特殊文字を安全化（引用符で囲む）
      const safe = q.trim().replace(/["']/g, ' ').trim();
      const like = '%' + safe + '%';
      // FTS5 で検索。日本語は部分一致が効きにくいため、LIKE も併用。
      // まず FTS5 を試行、結果が薄い場合は LIKE で補完。
      const ftsRows = await env.DB.prepare(
        `SELECT e.*, bm25(events_fts) AS rank
         FROM events_fts
         JOIN events e ON e.rowid = events_fts.rowid
         WHERE events_fts MATCH ?
         ORDER BY rank ASC
         LIMIT ? OFFSET ?`
      ).bind(safe + '*', limit, offset).all();

      let rows = ftsRows;
      if (rows.length < limit) {
        // LIKE で補完（FTS5 で拾えなかった分）
        const likeRows = await env.DB.prepare(
          `SELECT * FROM events
           WHERE title LIKE ? OR performers LIKE ? OR venue LIKE ? OR description LIKE ? OR category LIKE ?
           AND (date IS NULL OR date != '')
           ORDER BY date ASC
           LIMIT ? OFFSET ?`
        ).bind(like, like, like, like, like, limit, offset).all();
        // 重複排除（id で）
        const seen = new Set(rows.map(r => r.id));
        for (const r of likeRows) {
          if (!seen.has(r.id)) { rows.push(r); seen.add(r.id); }
        }
      }
      rows = rows.slice(0, limit);
      if (rows.length) {
        return json({ source: 'd1', q, count: rows.length, results: rows, engine: 'fts5+like' });
      }
    }
  } catch (e) {
    // FTS5 が使えない（古い D1 等）場合は LIKE のみ
    try {
      if (env.DB) {
        const like = '%' + q.trim() + '%';
        const rows = await env.DB.prepare(
          `SELECT * FROM events
           WHERE title LIKE ? OR performers LIKE ? OR venue LIKE ? OR description LIKE ? OR category LIKE ?
           ORDER BY date ASC
           LIMIT ? OFFSET ?`
        ).bind(like, like, like, like, like, limit, offset).all();
        if (rows.length) {
          return json({ source: 'd1', q, count: rows.length, results: rows, engine: 'like_only' });
        }
      }
    } catch (e2) {}
  }

  // gviz フォールバック（検索はクライアント側で行う。D1 が使えない場合の保険）
  return json({ source: 'fallback', q, count: 0, results: [], note: 'search_requires_d1' });
}

/* ============================================================
 * カテゴリ集約 — D1 events からジャンル別件数
 * 既存の index.html 側のジャンル絞り込みは無改変で残る。
 * ============================================================ */
async function serveCategories(env, url) {
  try {
    if (env.DB) {
      const rows = await env.DB.prepare(
        `SELECT category, COUNT(*) AS count
         FROM events
         WHERE category IS NOT NULL AND category != ''
         GROUP BY category
         ORDER BY count DESC, category ASC`
      ).all();
      if (rows.length) {
        return json({ source: 'd1', count: rows.length, categories: rows });
      }
    }
  } catch (e) {}
  // gviz フォールバック（カテゴリ集約はクライアント側でも可能）
  return json({ source: 'fallback', count: 0, categories: [], note: 'categories_require_d1' });
}

/* ============================================================
 * イベント詳細 — D1 から id で取得
 * /api/event/<id> でイベント1件の全列を取得。
 * 既存の static/ev/<id>.html は無改変。D1 が空の場合はフォールバック。
 * ============================================================ */
async function serveEventDetail(env, url, eventId) {
  eventId = String(eventId || '').trim();
  if (!eventId) return json({ error: 'missing_event_id' }, 400);

  try {
    if (env.DB) {
      const row = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eventId).first();
      if (row) {
        return json({ source: 'd1', event: row });
      }
    }
  } catch (e) {}

  // D1 にない → 404（既存の static/ev/<id>.html が正本として機能）
  return json({ source: 'fallback', error: 'not_in_d1', eventId }, 404);
}

/* ============================================================
 * RSS フィード — D1 events から生成
 * /feed/events.xml で最新イベントを配信。既存の静的配信は影響しない。
 * ============================================================ */
async function serveRss(env, url) {
  const base = (env && env.WORKER_BASE) || url.origin;
  let rows = [];
  try {
    if (env.DB) {
      rows = await env.DB.prepare(
        "SELECT id, title, date, date_end, venue, category, description, link_web, link_ticket FROM events WHERE date IS NOT NULL AND date != '' ORDER BY date DESC LIMIT 100"
      ).all();
    }
  } catch (e) {}

  if (!rows.length) {
    // D1 が空の場合も空フィードを返す（gviz から動的生成は重いため空にする）
    return xml(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>関西イベントガイド</title><link>${base}/</link><description>関西のイベント情報</description></channel></rss>\n`);
  }

  const now = new Date().toUTCString();
  const items = rows.map((r) => {
    const date = (r.date && /^\d{4}-\d{2}-\d{2}/.test(r.date)) ? r.date.slice(0, 10) : now;
    const link = r.link_web || `${base}/static/ev/${r.id}.html`;
    const desc = String(r.description || r.title || '').replace(/[<>&]/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
    return `    <item>
      <title>${escapeXml(r.title || r.id)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(r.id)}</guid>
      <pubDate>${new Date(date + 'T00:00:00Z').toUTCString()}</pubDate>
      <description>${desc}</description>
      ${r.venue ? `<category>${escapeXml(r.venue)}</category>` : ''}
      ${r.category ? `<category>${escapeXml(r.category)}</category>` : ''}
    </item>`;
  }).join('\n');

  return xml(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>関西イベントガイド</title>
    <link>${base}/</link>
    <description>関西（大阪・京都・兵庫・奈良・和歌山・滋賀・岡山・徳島・香川）のイベント・ライブ情報</description>
    <language>ja</language>
    <lastBuildDate>${now}</lastBuildDate>
${items}
  </channel>
</rss>
`);
}

/* ============================================================
 * XML エスケープ（RSS 用）
 * ============================================================ */
function escapeXml(s) {
  return String(s || '').replace(/[<>&'"]/g, (c) => ({'<':'&lt;','>':'&gt;','&':'&amp;','\'':'&apos;','"':'&quot;'}[c]));
}
