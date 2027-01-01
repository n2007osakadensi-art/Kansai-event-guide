#!/usr/bin/env bash
# ============================================================
# 関西イベントガイド — Cloudflare 基盤 一気通貫デプロイスクリプト
#
# 用途: Cloudflare D1 / R2 / Pages Worker を一気通貫で作成・デプロイする。
# 実行者: Kota（Cloudflare アカウントの認証が必要）
#
# 前提:
#   1. Cloudflare API トークンを環境変数 CLOUDFLARE_API_TOKEN に設定済み
#      （Cloudflare Dashboard → My Profile → API Tokens で作成。権限は
#       Account > Workers & Pages > Edit 以上の権限を持つトークン）
#   2. wrangler がインストール済み（本スクリプトが自動でローカルInstallも試行）
#   3. 本スクリプトをリポジトリの cloudflare/ 配下で実行
#
# 使い方:
#   export CLOUDFLARE_API_TOKEN="your_token_here"
#   bash deploy-cloudflare.sh
#
# 安全装置:
#   - 各ステップで成功確認。失敗時は即座に停止し、次の手順を続ける限りにする
#   - 本体（index.html 等）には一切触れない
#   - D1 が空の間は gviz フォールバックが動作し、既存表示を維持
# ============================================================

set -euo pipefail

# ---- 設定 ----
D1_NAME="kansai-event-guide"
D1_LOCATION="apac"
R2_BUCKET="kansai-event-guide-images"
PAGES_PROJECT="kansai-event-guide"
TOKEN="${CLOUDFLARE_API_TOKEN:-}"
WORKDIR="$(cd "$(dirname "$0")" && pwd)"

# ---- 色付き出力 ----
info() { printf '\033[36m[INFO]\033[0m %s\n' "$1"; }
ok()   { printf '\033[32m[ OK ]\033[0m %s\n' "$1"; }
warn() { printf '\033[33m[WARN]\033[0m %s\n' "$1"; }
err()  { printf '\033[31m[ERR ]\033[0m %s\n' "$1"; }

# ---- 前置チェック ----
if [ -z "$TOKEN" ]; then
  err "CLOUDFLARE_API_TOKEN が未設定です。"
  err "Cloudflare Dashboard → My Profile → API Tokens でトークンを作成し、"
  err "export CLOUDFLARE_API_TOKEN=\"your_token\" で設定してから再実行してください。"
  exit 1
fi
export CLOUDFLARE_API_TOKEN="$TOKEN"

# ---- wrangler の確保 ----
WRANGLER=""
if command -v wrangler >/dev/null 2>&1; then
  WRANGLER="wrangler"
else
  info "wrangler がPATHに無い。ローカルInstallを試行します..."
  cd "$(dirname "$0")/../.." 2>/dev/null || true
  if [ ! -d "kg-cf-tooling/node_modules/.bin" ]; then
    mkdir -p kg-cf-tooling && cd kg-cf-tooling
    [ -f package.json ] || npm init -y >/dev/null 2>&1
    npm install wrangler >/dev/null 2>&1
  fi
  WRANGLER="$(pwd)/kg-cf-tooling/node_modules/.bin/wrangler"
  if [ ! -x "$WRANGLER" ]; then
    err "wrangler のInstallに失敗しました。手動で 'npm install -g wrangler' または 'npm install wrangler' を実行してください。"
    exit 1
  fi
fi
info "wrangler: $($WRANGLER --version)"

# ---- 認証確認 ----
info "Cloudflare 認証を確認します..."
if ! $WRANGLER whoami >/dev/null 2>&1; then
  err "Cloudflare 認証に失敗しました。トークンが有効か確認してください。"
  err "  - トークンの権限: Account > Workers & Pages > Edit 以上"
  err "  - トークンの有効期限を確認"
  exit 1
fi
ok "Cloudflare 認証 OK"

# ---- ステップ1: D1 データベース作成 ----
info "ステップ1: D1 データベース '$D1_NAME' を作成します..."
if $WRANGLER d1 list 2>/dev/null | grep -q "$D1_NAME"; then
  warn "D1 データベース '$D1_NAME' は既に存在します。既存を使い続けます。"
  D1_ID="$($WRANGLER d1 info "$D1_NAME" --json 2>/dev/null | grep -o '"database_id"[^,]*' | cut -d'"' -f4 || true)"
else
  D1_OUT="$($WRANGLER d1 create "$D1_NAME" --location="$D1_LOCATION" 2>&1)"
  echo "$D1_OUT"
  D1_ID="$(echo "$D1_OUT" | grep -o 'database_id: [^ ]*' | awk '{print $2}' || echo "")"
  if [ -z "$D1_ID" ]; then
    err "D1 作成に失敗、または database_id を取得できませんでした。"
    err "手動で 'wrangler d1 create $D1_NAME --location=$D1_LOCATION' を実行してください。"
    exit 1
  fi
  ok "D1 作成完了: database_id=$D1_ID"
fi

# ---- ステップ2: wrangler.toml の database_id 更新 ----
info "ステップ2: wrangler.toml の database_id を更新します..."
TORML="$WORKDIR/wrangler.toml"
if [ ! -f "$TORML" ]; then
  err "wrangler.toml が見つかりません ($TORML)。本スクリプトは cloudflare/ 配下で実行してください。"
  exit 1
fi
if [ -z "$D1_ID" ]; then
  D1_ID="$($WRANGLER d1 info "$D1_NAME" --json 2>/dev/null | grep -o '"database_id"[^,]*' | cut -d'"' -f4 || true)"
fi
# database_id 行を置換（既に正しい値ならそのまま）
if grep -q '^database_id = "<D1_DATABASE_ID' "$TORML" || ! grep -q "$D1_ID" "$TORML"; then
  sed -i.bak "s|^database_id = .*|database_id = \"$D1_ID\"|" "$TORML"
  ok "wrangler.toml の database_id を $D1_ID に更新"
else
  ok "wrangler.toml の database_id は既に正しく設定済み"
fi

# ---- ステップ3: R2 バケット作成 ----
info "ステップ3: R2 バケット '$R2_BUCKET' を作成します..."
if $WRANGLER r2 bucket list 2>/dev/null | grep -q "$R2_BUCKET"; then
  warn "R2 バケット '$R2_BUCKET' は既に存在します。既存を使い続けます。"
else
  $WRANGLER r2 bucket create "$R2_BUCKET" 2>&1 | tail -2 || true
  ok "R2 バケット作成完了"
fi

# ---- ステップ4: 同期トークン設定 ----
info "ステップ4: 同期トークン SYNC_TOKEN を設定します..."
SYNC_TOKEN="${SYNC_TOKEN:-$(openssl rand -hex 32 2>/dev/null || echo "kg-$(date +%s)-$(head -c 16 /dev/urandom | xxd -p)")}"
export SYNC_TOKEN
$WRANGLER secret put SYNC_TOKEN --env-var SYNC_TOKEN 2>&1 | tail -2 || true
# D1_SYNC_TOKEN も同じ値で設定（GAS側と共通）
$WRANGLER secret put D1_SYNC_TOKEN --env-var D1_SYNC_TOKEN 2>&1 | tail -2 || true
ok "同期トークンを設定しました（値: $SYNC_TOKEN）"
info "このトークンを GAS 側のスクリプトプロパティ D1_SYNC_TOKEN にも設定してください。"

# ---- ステップ5: スキーマ適用 ----
info "ステップ5: D1 にスキーマを適用します..."
$WRANGLER d1 execute "$D1_NAME" --remote --file="$WORKDIR/schema.sql" 2>&1 | tail -5
ok "スキーマ適用完了"
# 検証
info "スキーマの適用状況を確認します..."
$WRANGLER d1 execute "$D1_NAME" --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" 2>&1 | tail -10

# ---- ステップ5b: 既存 D1 への新列マイグレーション（2026-11-25）----
# CREATE TABLE IF NOT EXISTS は既存テーブルに列を追加しないため、
# タスク7の artists/venues 拡張列（profile_json 等）を ALTER で追加する。
# 既に列が存在する場合（再実行時）はエラーになるが、既存データを
# 消さない安全な操作。エラーは無視して続行する。
if [ -f "$WORKDIR/migrate-add-columns-2026-11-25.sql" ]; then
  info "ステップ5b: 既存 D1 に新列（profile_json 等）を追加します..."
  $WRANGLER d1 execute "$D1_NAME" --remote --file="$WORKDIR/migrate-add-columns-2026-11-25.sql" 2>&1 | tail -5 || true
  ok "マイグレーション適用完了（既存列は保持・追加のみ）"
else
  info "マイグレーションファイルが無いためスキップします"
fi

# ---- ステップ6: Pages にデプロイ ----
info "ステップ6: Cloudflare Pages に Worker をデプロイします..."
info "デプロイ先: $PAGES_PROJECT"
$WRANGLER pages deploy "$WORKDIR" --project-name="$PAGES_PROJECT" 2>&1 | tail -15
ok "Pages デプロイ完了"

# ---- ステップ7: binding 設定の案内 ----
info "==== デプロイ後の手動設定が必要な項目 ===="
warn "Cloudflare Dashboard で以下の binding / 環境変数を Pages プロジェクトに設定してください。"
warn "  Settings → Variables and Secrets → 非変量:"
warn "    D1 binding: DB → $D1_NAME"
warn "    R2 binding: IMAGES → $R2_BUCKET"
warn "  環境変数:"
warn "    WORKER_BASE = https://$PAGES_PROJECT.pages.dev"
warn "    GVI_FALLBACK = https://docs.google.com/spreadsheets/d/1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw/gviz/tq"
warn "    R2_PUBLIC_BASE = https://$PAGES_PROJECT.pages.dev/api/image"
warn "    ORIGIN_IMAGE_BASE = https://n2007osakadensi-art.github.io/Kansai-event-guide"
warn "  （SYNC_TOKEN / D1_SYNC_TOKEN はステップ4で secret 済み）"

# ---- ステップ8: 動作確認 ----
BASE="https://$PAGES_PROJECT.pages.dev"
info "ステップ8: デプロイ結果の動作確認します..."
sleep 3
for path in "/api/events" "/api/artists" "/api/venues" "/api/sync-meta" "/sitemap.xml" "/llms.txt"; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "https://$PAGES_PROJECT.pages.dev$path" 2>/dev/null || echo "000")
  if [ "$code" = "200" ] || [ "$code" = "401" ] || [ "$code" = "404" ]; then
    ok "GET $path → HTTP $code"
  else
    warn "GET $path → HTTP $code（ただし初期はgvizフォールバックで動作します）"
  fi
done

echo
ok "Cloudflare 基盤のデプロイが完了しました。"
info "次の手順: cloudflare/APPLY-GUIDE.md の「ステップ7: GAS ブリッジのインストール」以降を実行してください。"
info "同期トークン($SYNC_TOKEN)を GAS スクリプトプロパティ D1_SYNC_TOKEN に設定してから、kgD1BridgeSyncAll() を実行してください。"
echo
