-- ============================================================
-- 関西イベントガイド Cloudflare D1 スキーマ
-- スプレッドシートを正本とし、時差（バッチ/手動トリガー）で反映。
-- 各レコードに固定IDと updated_at を持たせて差分反映。
-- 画像対応表で「元ID・元URL・ハッシュ・R2キー」を管理し、安全な切替を実現。
-- 既存の gviz 直読み・assets JSON・static/ は無改変で残す（バックアップ）。
-- ============================================================

-- === メタ情報（同期状態・版管理） ===
CREATE TABLE IF NOT EXISTS meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- === イベント（events シート正本・30列を反映） ===
-- 固定ID = 既存の A列 id。updated_at で差分反映。
CREATE TABLE IF NOT EXISTS events (
  id               TEXT PRIMARY KEY,        -- A列 id（固定ID）
  title            TEXT,
  date             TEXT,
  date_end         TEXT,
  time_label       TEXT,
  start_min        INTEGER,
  end_min          INTEGER,
  venue            TEXT,
  area             TEXT,
  prefecture       TEXT,
  category         TEXT,
  categories       TEXT,
  price            TEXT,
  performers       TEXT,
  description      TEXT,
  link_web         TEXT,
  link_ticket      TEXT,
  link_x           TEXT,
  link_instagram   TEXT,
  organizer_name   TEXT,
  image_url        TEXT,
  venue_space_note TEXT,
  is_free          TEXT,
  price_class      TEXT,
  views            INTEGER,
  impressions      INTEGER,
  performers_none  TEXT,
  related_event_ids TEXT,
  source_row       INTEGER,                -- シート行番号（追跡用）
  updated_at       INTEGER NOT NULL        -- 反映時刻（epoch ms）
);

-- === アーティスト（assets/artists.json 相当・全フィールド対応） ===
-- 固定ID = 名前由来の sha256(16桁) で稳定化。名前変動でも同一IDを維持。
-- 2026-11-25 拡張: av(アイコン)・al(別名)・t を追加し、全JSONを profile_json に保持。
-- データ損失ゼロで D1 へ切り替え（既存のマッピング列はクエリ用に残す）。
CREATE TABLE IF NOT EXISTS artists (
  id            TEXT PRIMARY KEY,         -- 名前由来の稳定ID
  name          TEXT NOT NULL,
  category      TEXT,                     -- c
  profile       TEXT,                     -- p
  website       TEXT,                     -- w
  x_url         TEXT,                     -- x
  instagram     TEXT,                     -- i
  members_json  TEXT,                     -- m（JSON文字列）
  avatar        TEXT,                     -- av（アイコン画像URL・2026-11-25追加）
  aliases_json  TEXT,                     -- al（別名配列JSON・2026-11-25追加）
  note          TEXT,                     -- t（備考・2026-11-25追加）
  profile_json  TEXT,                     -- 完全な元JSON（データ損失ゼロ・2026-11-25追加）
  source_row    INTEGER,
  updated_at    INTEGER NOT NULL,
  UNIQUE(name)
);
CREATE INDEX IF NOT EXISTS idx_artists_avatar ON artists(avatar);

-- === 会場（assets/venues.json 相当・全フィールド対応） ===
-- 2026-11-25 拡張: hi(ヘッダー)・lt/lg(座標)・gg(敷地)・al(別名)等を追加し、
-- 全JSONを profile_json に保持。データ損失ゼロで D1 へ切り替え。
CREATE TABLE IF NOT EXISTS venues (
  id         TEXT PRIMARY KEY,           -- 名前由来の稳定ID
  name       TEXT NOT NULL,
  address    TEXT,                        -- ad
  access     TEXT,                        -- ac
  website    TEXT,                        -- ws
  x_url      TEXT,                        -- x
  instagram  TEXT,                        -- ig
  type       TEXT,                        -- tp（会場種別）
  genre      TEXT,                        -- gn
  summary    TEXT,                        -- sm
  header     TEXT,                        -- hi（ヘッダー画像URL・2026-11-25追加）
  lat        REAL,                        -- lt（緯度・2026-11-25追加）
  lng        REAL,                        -- lg（経度・2026-11-25追加）
  ground     TEXT,                        -- gg（敷地種別・2026-11-25追加）
  aliases_json TEXT,                      -- al（別名配列JSON・2026-11-25追加）
  access_note TEXT,                       -- am（アクセス備考・2026-11-25追加）
  capacity   TEXT,                        -- cp（定員等・2026-11-25追加）
  floor_map  TEXT,                        -- fm（見取図・2026-11-25追加）
  genre_sub  TEXT,                        -- gs（サブジャンル・2026-11-25追加）
  hours      TEXT,                        -- hr（営業時間・2026-11-25追加）
  misc       TEXT,                        -- mi（その他・2026-11-25追加）
  profile_json TEXT,                      -- 完全な元JSON（データ損失ゼロ・2026-11-25追加）
  source_row INTEGER,
  updated_at INTEGER NOT NULL,
  UNIQUE(name)
);
CREATE INDEX IF NOT EXISTS idx_venues_header ON venues(header);
CREATE INDEX IF NOT EXISTS idx_venues_coord ON venues(lat, lng);

-- === 画像対応表（絶対条件2: 消失・差し違え防止の中核） ===
-- 元レコードID・元URL・ファイルハッシュ(SHA-256)・R2キーを記録。
-- status: pending(未移行) / uploaded(R2保存済) / verified(表示検証済) / failed
-- 1件ずつR2保存→表示検証→status更新。未移行/失敗分は元URLへフォールバック。
-- 元画像データは全件検証完了まで削除しない。
CREATE TABLE IF NOT EXISTS image_map (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id      TEXT NOT NULL,           -- 元レコードID
  original_url  TEXT NOT NULL,           -- 元URL（GitHub Pages等）
  r2_key        TEXT,                    -- R2オブジェクトキー
  r2_url        TEXT,                    -- R2配信URL
  sha256        TEXT,                    -- ファイルハッシュ
  status        TEXT NOT NULL,          -- pending/uploaded/verified/failed
  position      INTEGER,                -- 画像位置（複数画像対応）
  verified_at   INTEGER,
  updated_at    INTEGER NOT NULL,
  UNIQUE(event_id, original_url)
);

-- === 同期ログ（監査・二重登録防止・差分追跡） ===
CREATE TABLE IF NOT EXISTS sync_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,              -- events/artists/venues
  action     TEXT NOT NULL,              -- insert/update/skip/error
  record_id  TEXT,                       -- 対象レコードID
  status     TEXT NOT NULL,              -- ok/skip/error
  message    TEXT,
  timestamp  INTEGER NOT NULL
);

-- === プロフィール画像対応表（アーティスト/会場/メンバー画像のR2移行） ===
-- 既存の「プロフィール画像」タブ（A=種別/B=名前/C=メンバー/D=画像URL/E=更新日時）
-- を正本とし、時差でR2へ保存。検証済みのみ参照先を切り替え。
-- 未移行/失敗分は元URL（pbs.twimg.com等）へフォールバックで表示維持。
-- kind: artist / venue / member。固定IDは kind + プロフィール名 で稳定化。
CREATE TABLE IF NOT EXISTS profile_image_map (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  kind          TEXT NOT NULL,           -- artist / venue / member
  profile_name  TEXT NOT NULL,           -- プロフィール名（アーティスト/会場名）
  member_name   TEXT,                    -- メンバー名（member のとき）
  original_url  TEXT NOT NULL,           -- 元画像URL（pbs.twimg.com等）
  r2_key        TEXT,                    -- R2オブジェクトキー
  r2_url        TEXT,                    -- R2配信URL
  sha256        TEXT,                    -- ファイルハッシュ
  status        TEXT NOT NULL,          -- pending/uploaded/verified/failed
  updated_at    INTEGER NOT NULL,
  UNIQUE(kind, profile_name, member_name, original_url)
);

-- === タイムライン用（本体のタイムラインパネルが読む events の派生） ===
-- 本体 timeline.html は index.html?kgpanel=timeline の別パネルで、
-- データは events と同じ。D1 の events を正本とし、時差反映で自動カバー。
-- ここにはタイムライン表示用の軽量インデックス（日付順・カテゴリ集約）を置く。
CREATE TABLE IF NOT EXISTS timeline_index (
  id            TEXT PRIMARY KEY,       -- events.id と一致（固定ID）
  date          TEXT,
  date_end      TEXT,
  title         TEXT,
  venue         TEXT,
  category      TEXT,
  time_label    TEXT,
  updated_at    INTEGER NOT NULL
);

-- === インデックス ===
CREATE INDEX IF NOT EXISTS idx_events_date      ON events(date);
CREATE INDEX IF NOT EXISTS idx_events_venue     ON events(venue);
CREATE INDEX IF NOT EXISTS idx_events_category  ON events(category);
CREATE INDEX IF NOT EXISTS idx_artists_name     ON artists(name);
CREATE INDEX IF NOT EXISTS idx_venues_name      ON venues(name);
CREATE INDEX IF NOT EXISTS idx_image_map_event  ON image_map(event_id);
CREATE INDEX IF NOT EXISTS idx_image_map_status ON image_map(status);
CREATE INDEX IF NOT EXISTS idx_sync_log_ts      ON sync_log(timestamp);
CREATE INDEX IF NOT EXISTS idx_profile_img_kind  ON profile_image_map(kind);
CREATE INDEX IF NOT EXISTS idx_profile_img_status ON profile_image_map(status);
CREATE INDEX IF NOT EXISTS idx_timeline_date     ON timeline_index(date);

-- ============================================================
-- 全文検索（FTS5）— イベントのタイトル・出演者・会場・説明を対象
-- Cloudflare D1 は SQLite ベースで FTS5 に対応。
-- スプレッドシート正本から時差反映される events を索引し、
-- /api/search で高速な部分一致検索を提供。
-- 既存の gviz 直読み・index.html 側のクライアント検索は無改変で残る。
-- ============================================================
CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
  title,
  performers,
  venue,
  description,
  category,
  content='events',
  content_rowid='rowid'
);

-- events の rowid を固定IDと紐付けるトリガー（差分反映時に自動再索引）
-- rowid は events テーブルの物理行ID。固定ID(id)とは別に、FTS の content_rowid に使う。
-- D1 では rowid が安定するため、差分更新時に FTS も自動更新する。
CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
  INSERT INTO events_fts(rowid, title, performers, venue, description, category)
  VALUES (new.rowid, new.title, new.performers, new.venue, new.description, new.category);
END;
CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, title, performers, venue, description, category)
  VALUES ('delete', old.rowid, old.title, old.performers, old.venue, old.description, old.category);
END;
CREATE TRIGGER IF NOT EXISTS events_au AFTER UPDATE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, title, performers, venue, description, category)
  VALUES ('delete', old.rowid, old.title, old.performers, old.venue, old.description, old.category);
  INSERT INTO events_fts(rowid, title, performers, venue, description, category)
  VALUES (new.rowid, new.title, new.performers, new.venue, new.description, new.category);
END;

-- ============================================================
-- カテゴリ集約 — イベントのカテゴリ/ジャンル別集計
-- /api/categories でジャンル一覧と件数を提供。
-- ============================================================
CREATE TABLE IF NOT EXISTS categories (
  category   TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- ============================================================
-- 会場×アーティスト 関連（出演者と会場のマッピング）
-- スプレッドシートの artists / venues タブから時差反映。
-- 必要に応じて "この会場でよく出演するアーティスト" 等の関連表示に活用。
-- ============================================================
CREATE TABLE IF NOT EXISTS venue_artist_rel (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id   TEXT NOT NULL,
  artist_id  TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(venue_id, artist_id)
);
CREATE INDEX IF NOT EXISTS idx_va_venue ON venue_artist_rel(venue_id);
CREATE INDEX IF NOT EXISTS idx_va_artist ON venue_artist_rel(artist_id);
