-- D1 スキーマ（関西イベントガイド公開データの読み取りミラー）
-- 作成: 2026-12-31 / 正本は常にGoogleスプレッドシート。D1は「表示用ミラー」。
-- 適用: wrangler d1 execute kansai-event-guide --file=./cloudflare/schema.sql
--   （--local でローカル試行可。本番は --remote）

CREATE TABLE IF NOT EXISTS events_lite (
  id TEXT PRIMARY KEY,
  title TEXT, date TEXT, dateEnd TEXT, timeLabel TEXT,
  startMin TEXT, endMin TEXT, venue TEXT, area TEXT, prefecture TEXT,
  category TEXT, categories TEXT, price TEXT, imageUrl TEXT,
  venueSpaceNote TEXT, isFree TEXT, priceClass TEXT,
  views TEXT, impressions TEXT, performersNone TEXT, relatedEventIds TEXT
);
CREATE INDEX IF NOT EXISTS idx_lite_date       ON events_lite(date);
CREATE INDEX IF NOT EXISTS idx_lite_prefecture ON events_lite(prefecture);
CREATE INDEX IF NOT EXISTS idx_lite_category   ON events_lite(category);

-- 表示用ミラー用（同上）。events_details は日付列がないため、__sync_map の
-- date 列に「対応する events_lite 側の開催日」を入れて開催窓・purge を
-- 一元管理する。差分同期は changed のみ INSERT OR REPLACE。主キーは id。
CREATE TABLE IF NOT EXISTS events_details (
  id TEXT PRIMARY KEY,
  performers TEXT, description TEXT, linkWeb TEXT, linkTicket TEXT,
  linkX TEXT, linkInstagram TEXT, organizerName TEXT, notes TEXT,
  venues TEXT, ticketLinks TEXT, viewingOptions TEXT, linkEventPage TEXT,
  appearingMembers TEXT, absentMembers TEXT, cancelledPerformers TEXT
);

-- 差分検出用マップ（全件書き換えを避け、変更行だけを書き込むためのハッシュ表）
CREATE TABLE IF NOT EXISTS __sync_map (
  tab  TEXT NOT NULL,
  id   TEXT NOT NULL,
  date TEXT,
  hash TEXT NOT NULL,
  PRIMARY KEY (tab, id)
);
CREATE INDEX IF NOT EXISTS idx_map_tab_date ON __sync_map(tab, date);

-- 同期メタ情報（/api/sync-meta で読む）
CREATE TABLE IF NOT EXISTS sync_meta (
  k TEXT PRIMARY KEY,
  v TEXT
);
