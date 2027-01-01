-- ============================================================
-- 関西イベントガイド D1 マイグレーション（2026-11-25）
-- タスク7のアーティスト・会場 D1 化で追加した新列を、既存の
-- D1 データベースへ追加する。CREATE TABLE IF NOT EXISTS は
-- 既存テーブルに列を追加しないため、本ファイルで ALTER を適用。
--
-- 対象:
--   artists: avatar / aliases_json / note / profile_json
--   venues:  header / lat / lng / ground / aliases_json /
--            access_note / capacity / floor_map / genre_sub /
--            hours / misc / profile_json
--
-- 安全性:
--   - ALTER TABLE ADD COLUMN は既存データを消さない（追加のみ）。
--   - 既に列が存在する場合（再実行時）はエラーになるが、
--     deploy-cloudflare.sh は本ファイルのエラーを無視して続行する。
--   - マイグレーション後は GAS ブリッジの全フィールド同期が
--     正常に反映される。
-- ============================================================

ALTER TABLE artists ADD COLUMN avatar       TEXT;
ALTER TABLE artists ADD COLUMN aliases_json TEXT;
ALTER TABLE artists ADD COLUMN note         TEXT;
ALTER TABLE artists ADD COLUMN profile_json TEXT;

ALTER TABLE venues ADD COLUMN header       TEXT;
ALTER TABLE venues ADD COLUMN lat          REAL;
ALTER TABLE venues ADD COLUMN lng          REAL;
ALTER TABLE venues ADD COLUMN ground       TEXT;
ALTER TABLE venues ADD COLUMN aliases_json TEXT;
ALTER TABLE venues ADD COLUMN access_note  TEXT;
ALTER TABLE venues ADD COLUMN capacity     TEXT;
ALTER TABLE venues ADD COLUMN floor_map    TEXT;
ALTER TABLE venues ADD COLUMN genre_sub    TEXT;
ALTER TABLE venues ADD COLUMN hours        TEXT;
ALTER TABLE venues ADD COLUMN misc         TEXT;
ALTER TABLE venues ADD COLUMN profile_json TEXT;
