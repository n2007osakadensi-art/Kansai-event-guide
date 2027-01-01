# 関西イベントガイド — Cloudflare 基盤 インストール・設定手順書

> Cloudflare Pages / Workers / R2 / D1 の無料枠強化基盤を本番にインストール・設定するための完全手順。
> **本体（index.html / pwa-worker.js / editor.js / 既存データ）は無改変。**
> 既存の gviz 直読み・assets JSON・static/・images/・PWA は一切壊さない。

## 絶対条件（絶対に守ること）

1. **土台・機能を崩さない**: 本体ファイルは無改変。Cloudflare 基盤は追加経路のみ。
2. **イベントが読み込めなくなることを避ける**: D1 が空/失敗時は gviz 直読みへ自動フォールバック。
3. **スプレッドシートは読み書きの正本として維持（バックアップ不止）**: スプレッドシートはバックアップだけでなく**読み書きの正本**として完全に維持する。GitHub や Cloudflare が使えない AI・ツールもスプレッドシートを経由して読み書きできる。**D1 へは時差で移行する（置き換えではない）**。全部を D1/Cloudflare に置き換えてしまうと、それら経路が使えない AI・ツールでできることが制約されるため、スプレッドシート経路は残す。
4. **画像の消失・差し違えを避ける**: `image_map` / `profile_image_map` で検証制御。未検証は元URLフォールバック。元画像は全件検証完了まで削除しない。
5. **保存できなくなることを避ける**: GAS ブリッジは独立補助ファイル。kg-core の取り込みフローは無改変。

---

## パッケージ構成

ZIP: `kansai-event-guide-cloudflare-2026-11-25.zip`（2026-11-25 強化版：全文検索・カテゴリ集約・イベント詳細・RSS・GitHub Actions 追加）

```
cloudflare/
├─ schema.sql          D1 テーブル定義（既存8テーブル＋FTS5全文検索 events_fts＋categories＋venue_artist_rel）
├─ _worker.js          Cloudflare Worker（追加経路・D1配信・全文検索・カテゴリ集約・イベント詳細・RSS・画像安全切替・時差反映受信）
├─ wrangler.toml       Cloudflare 設定（D1/R2 binding・環境変数）
├─ _headers           キャッシュ・ヘッダー設定（既存API＋search/categories/event/RSS）
├─ deploy-cloudflare.sh  Cloudflare 一気通貫デプロイスクリプト
├─ DESIGN.md           設計書
└─ APPLY-GUIDE.md      本手順書

.github/workflows/
└─ cloudflare-deploy.yml  GitHub Actions 自動デプロイ（push で Cloudflare Pages へ）

apps-script/
├─ kg-d1-bridge-2026-12-31.gs   GAS 側時差反映ブリッジ（独立補助・2026-11-25 強化版対応・artists/venues 全フィールド同期）
└─ kg-enrich-profiles-2026-11-25.gs   アーティスト・会場のプロフィール情報補完（公式サイト/SNS から不足フィールドを埋める）
```

> **GitHub Actions（`.github/workflows/cloudflare-deploy.yml`）の配置先**: リポジトリルートの `.github/workflows/` へ。Cloudflare Pages の GitHub 連携を有効化する場合、このワークフローか Pages 連携のどちらか一方のデプロイ経路を選ぶ（併用は二重デプロイの原因になるため推奨しない）。

---

## 前提条件

### 0-1. 環境準備

**必要なもの**:
- Cloudflare アカウント（無料枠で可）
- Node.js（Wrangler CLI の安装に必要）
- リポジトリをクローンしたローカル環境

**Wrangler CLI の安装**:
```bash
# npm で wrangler をインストール（グローバル）
npm install -g wrangler

# インストール確認
wrangler --version
# 出力例: 4.x.x 之类的版本号
```

**Cloudflare ログイン**:
```bash
wrangler login
# ブラウザが開き、Cloudflare アカウントへログイン
# ログイン成功后、以下のように出力される
# ✨ Successfully logged into cloudflare
```

**確認**: ログイン成功后、Cloudflare アカウントの Workers & Pages にアクセスできることを確認。

---

## ステップ1: リポジトリの準備

ZIP を解凍し、`cloudflare/` と `apps-script/kg-d1-bridge-2026-12-31.gs` をリポジトリの該当パスへ配置。

```bash
# ZIP を解凍
unzip kansai-event-guide-cloudflare-2026-11-25.zip -d /tmp/kg-cf

# リポジトリに配置（リポジトリパスは適宜修正）
cp -r /tmp/kg-cf/cloudflare /path/to/Kansai-event-guide/
cp /tmp/kg-cf/apps-script/kg-d1-bridge-2026-12-31.gs /path/to/Kansai-event-guide/apps-script/

# GitHub Actions 自動デプロイ（任意・推奨）を配置
mkdir -p /path/to/Kansai-event-guide/.github/workflows
cp /tmp/kg-cf/.github/workflows/cloudflare-deploy.yml /path/to/Kansai-event-guide/.github/workflows/

# 配置確認
ls /path/to/Kansai-event-guide/cloudflare/
# 出力: APPLY-GUIDE.md  DESIGN.md  _headers  _worker.js  schema.sql  wrangler.toml  deploy-cloudflare.sh
ls /path/to/Kansai-event-guide/.github/workflows/
# 出力: cloudflare-deploy.yml
```

**注意**: 既存の `index.html` / `pwa-worker.js` / `editor.js` / `assets/` / `static/` / `images/` には**一切触らない**。

---

## ステップ2: Cloudflare D1 データベースの作成

### 2-1. D1 作成

```bash
cd /path/to/Kansai-event-guide/cloudflare
wrangler d1 create kansai-event-guide --location=apac
```

**出力例**:
```
🔨 Creating a new D1 database in region: apac
✨ Created new D1 database kansai-event-guide
   database_id: <64文字のUUID>
```

**`database_id` を控える**。ステップ2-3 で `wrangler.toml` に貼る。

### 2-2. wrangler.toml の修正

`cloudflare/wrangler.toml` を開き、以下の項目を修正:

```toml
[[d1_databases]]
binding = "DB"
database_name = "kansai-event-guide"
database_id = "<ステップ2-1で控えたdatabase_idをここに貼る>"
migrations_table = "d1_migrations"

[[r2_buckets]]
binding = "IMAGES"
bucket_name = "kansai-event-guide-images"

[vars]
SYNC_TOKEN = "<ステップ3-1で生成するトークンをここに貼る（またはsecretで管理）>"
D1_SYNC_TOKEN = "<同上>"
WORKER_BASE = "https://kansai-event-guide.pages.dev"
GVI_FALLBACK = "https://docs.google.com/spreadsheets/d/1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw/gviz/tq"
R2_PUBLIC_BASE = "https://kansai-event-guide.pages.dev/api/image"
ORIGIN_IMAGE_BASE = "https://n2007osakadensi-art.github.io/Kansai-event-guide"
```

### 2-3. スキーマ適用（D1 にテーブル作成）

**ローカルでテスト（推奨・初回）**:
```bash
wrangler d1 execute kansai-event-guide --local --file=schema.sql
```

**本番に適用**:
```bash
wrangler d1 execute kansai-event-guide --remote --file=schema.sql
```

**確認**:
```bash
# テーブルとビューリアルテーブルが作成されたか確認
wrangler d1 execute kansai-event-guide --remote --command="SELECT name, type FROM sqlite_master WHERE type IN ('table','view') ORDER BY name;"
# 出力: categories, events, events_fts(virtual), image_map, meta, profile_image_map, sync_log, timeline_index, venues, artists, venue_artist_rel
```

> **FTS5 について**: D1 は SQLite ベースで FTS5 を公式サポート。`events_fts` は `events` の `INSERT/UPDATE/DELETE` をトリガーで自動索引するため、GAS からの時差反映（`/api/sync`）で自動的に検索対象が更新される。**手動での再索引は不要。**

---

## ステップ3: Cloudflare R2 バケットの作成

```bash
wrangler r2 bucket create kansai-event-guide-images
```

**出力例**:
```
🔨 Creating R2 bucket: kansai-event-guide-images
✨ Created R2 bucket kansai-event-guide-images
```

**確認**: Cloudflare Dashboard → R2 Object Storage でバケットが確認できること。

---

## ステップ4: 同期トークンの設定

GAS から D1 を更新するためのトークンを設定。

```bash
# トークンを生成（ランダムな32文字以上）
TOKEN=$(openssl rand -hex 32)
echo "$TOKEN"  # この値を控える

# Cloudflare に secret として設定
echo "$TOKEN" | wrangler secret put SYNC_TOKEN
```

**出力例**:
```
🔨 Creating the secret: SYNC_TOKEN
✨ Successfully uploaded 1 secret
```

**控えたトークン値**は:
- `wrangler.toml` の `SYNC_TOKEN` / `D1_SYNC_TOKEN` にも設定（または本番は secret のみで管理）
- GAS 側のスクリプトプロパティにも設定（ステップ7）

**注意**: トークンはチャット・シート・リポジトリには書かず、設定画面にのみ入れる。

---

## ステップ5: Cloudflare Pages への Worker デプロイ

### 5-1. Pages プロジェクトの作成/設定

Cloudflare Dashboard → Workers & Pages → **Create** → **Pages**

- **プロジェクト名**: `kansai-event-guide`
- **接続方法**: 既存の GitHub 連携（`n2007osakadensi-art/Kansai-event-guide`）を継続

### 5-2. ビルド設定の確認

Pages プロジェクトの **Settings → Build & Deploy**:
- **Build command**: 空（静的配信のため）
- **Output directory**: リポジトリルート（既定）

### 5-3. Functions の設定（Worker の配置）

Worker（`_worker.js`）は Pages Functions として配信する。リポジトリの `cloudflare/` を Pages の Functions ルートに配置する。

**方法A: GitHub 連携で自動（推奨）**
リポジトリに `cloudflare/` をコミット済み。Pages の Functions ルートを `cloudflare` に設定:
- **Settings → Functions → Directory**: `cloudflare`

**方法B: 手動デプロイ**
```bash
cd /path/to/Kansai-event-guide
wrangler pages deploy cloudflare/ --project-name=kansai-event-guide
```

### 5-4. wrangler.toml の binding 確認

Pages Functions で D1/R2 binding を使うには、`wrangler.toml` の binding 設定が Pages プロジェクトに反映される必要がある。Cloudflare Dashboard → **Settings → Variables and Secrets →非変量** で:
- **D1 binding**: `DB` → `kansai-event-guide`
- **R2 binding**: `IMAGES` → `kansai-event-guide-images`
- **Environment variables**: `SYNC_TOKEN` / `D1_SYNC_TOKEN` / `WORKER_BASE` / `GVI_FALLBACK` / `R2_PUBLIC_BASE` / `ORIGIN_IMAGE_BASE`

---

## ステップ6: デプロイ後の動作確認

Worker が正しく配信されているか確認。デプロイ后、以下の URL をブラウザ/curl でアクセス:

```bash
# Worker エンドポイント確認
BASE="https://kansai-event-guide.pages.dev"

# 1. events API（D1 空なら gviz フォールバック）
curl -s "$BASE/api/events" | head -c 200
# 期待: {"source":"gviz","count":...,"data":{...}} または {"source":"d1",...}

# 2. artists API（D1 空なら assets フォールバック）
curl -s "$BASE/api/artists" | head -c 200
# 期待: {"source":"assets",...} または {"source":"d1",...}

# 3. venues API
curl -s "$BASE/api/venues" | head -c 200

# 4. sitemap.xml
curl -s "$BASE/sitemap.xml" | head -c 200
# 期待: <?xml version="1.0" ...

# 5. llms.txt
curl -s "$BASE/llms.txt"
# 期待: # 関西イベントガイド ...

# 6. sync-meta（同步状态）
curl -s "$BASE/api/sync-meta"
# 期待: {"ok":true,"status":"synced","counts":{...}}
```

**重要**: この段階で D1 がまだ空なら、`/api/events` は gviz フォールバックで既存データを返す。**既存の公開サイトの表示は変わらない**。

---

## ステップ7: GAS ブリッジのインストール

### 7-1. Apps Script の開啟

1. スプレッドシート（`1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw`）を開く
2. メニュー → **拡張機能** → **Apps Script**

### 7-2. 新規ファイルの作成

1. **既存ファイル（kg-core 等）には触らない**
2. **「＋」→「スクリプト」** で新規ファイルを作成
3. ファイル名を `kg-d1-bridge` とする

### 7-3. 内容の貼り付け

`apps-script/kg-d1-bridge-2026-12-31.gs` の**全文**を、新規ファイルに貼り付ける。

### 7-4. スクリプトプロパティの設定

**「プロジェクトの設定」→「スクリプト プロパティ」** に設定:

| プロパティ名 | 値 |
|---|---|
| `D1_WORKER_BASE` | `https://kansai-event-guide.pages.dev` |
| `D1_SYNC_TOKEN` | ステップ4で控えたトークン値 |
| `D1_STATUS_TAB` | `1`（ステータスをシートへ追記する場合） |

**注意**: トークンはプロパティにだけ入れる。チャット・シート・リポジトリには書かない。

### 7-5. 権限承認

エディタ上部の関数選択で `kgD1BridgeStatus` を選び「実行」。
- 初回は権限承認が出る（UrlFetchApp・SpreadsheetApp・PropertiesService）
- 承認后、Logger に同期サマリが出力

### 7-6. 接続確認

```javascript
// エディタで実行
kgD1BridgeStatus()
```

Logger に以下の内容が出力されれば接続成功:
```
D1 ステータス: {"ok":true,"status":"synced","counts":{...}}
```

---

## ステップ8: 初回同期

### 8-1. 全量同期

```javascript
// エディタで実行
kgD1BridgeSyncAll()
```

Logger に以下が出力される:
```
D1 全量反映完了: {"events":{...},"artists":{...},"venues":{...},"imageMap":{...},"profileImages":{...},"timeline":{...}}
```

### 8-2. 同步状态の確認

```javascript
kgD1BridgeStatus()
```

`counts` に各テーブルの件数が出力される:
- `events`: シートのイベント件数
- `artists`: アーティスト件数
- `venues`: 会場件数
- `image_map`: イベント画像対応表
- `profile_image_map`: プロフィール画像対応表
- `timeline_index`: タイムライン索引

### 8-3. D1 API の再確認

同期后、`/api/*` が D1 から配信されるようになる:
```bash
curl -s "$BASE/api/events" | head -c 200
# 期待: {"source":"d1","count":...,"events":[...]}
```

**この段階でも、D1 が失敗時は gviz フォールバックが動作する**。既存表示は維持。

---

## ステップ9: 画像の安全な R2 移行（段階的・任意）

### 9-1. イベント画像（images/）

```javascript
// 1. image_map に元URL・位置を記録（status=pending）
kgD1BridgeSyncImageMap()

// 2-3. R2保存→表示検証は Worker のエンドポイント経由で1件ずつ
//   （自動化の場合は別途スクリプトで migrate → verify を順次実行）
```

### 9-2. プロフィール画像（アーティスト/会場/メンバー）

```javascript
// 1. profile_image_map に元URLを記録（status=pending）
kgD1BridgeSyncProfileImages()

// 2-3. R2保存→表示検証を1件ずつ
```

**安全切替の仕組み**:
- `status=verified` のものだけ `GET /api/image/*` / `GET /api/profile-image/*` が R2 を参照
- 未移行(pending)/失敗(failed)は元URLへフォールバック
- 元画像データは全件検証完了まで削除しない

---

## ステップ10: 時差運用（定时同期）

### 10-1. Cloudflare Cron Trigger（推奨）

Cloudflare Dashboard → Workers & Pages → `kansai-event-guide` → **Triggers** → **Add Cron Trigger**
- **Schedule**: `*/30 * * * *`（30分ごと）
- **用途**: D1 のデータ鲜度維持

### 10-2. GAS 側の定期トリガー（任意）

```javascript
// 5分ごとの同期トリガー（任意・ Cloudflare Cron と併用可）
function kgD1BridgeSetupCron() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'kgD1BridgeSyncAll') return;
  }
  ScriptApp.newTrigger('kgD1BridgeSyncAll').timeBased().everyHours(1).create();
}
```

---

## 新規API（2026-11-25 強化・無料枠）

同期完了後、以下の追加エンドポイントが動作する（既存APIは無改変）：

| エンドポイント | 用途 | 備考 |
|---|---|---|
| `GET /api/search?q=...&limit=&offset=` | 全文検索（FTS5＋LIKE） | 日本語部分一致対応。D1空時はフォールバック |
| `GET /api/categories` | カテゴリ別件数集計 | `max-age=300` キャッシュ |
| `GET /api/event/:id` | イベント1件詳細 | 既存 `static/ev/<id>.html` は無改変 |
| `GET /feed/events.xml` | RSS 2.0 フィード | 最新100件。XMLエスケープ済み |

```bash
BASE="https://kansai-event-guide.pages.dev"
curl -s "$BASE/api/search?q=アイドル&limit=5" | head -c 200
curl -s "$BASE/api/categories"
curl -s "$BASE/feed/events.xml" | head -c 200
```

## 読み込み・イベント情報管理の更新（2026-11-25）

スプレッドシートをバックアップとして残しつつ時差で D1 へ移行し、本体の読み込みを更新。イベント・画像表示は壊れない。

- **イベント読み込み（D1 優先・gviz フォールバック）**: 本体 `index.html` の `startNetworkLoad` が D1（`/api/events`）を優先試行。成功時は即適用、失敗/空時は既存の gviz 段階読み込みへフォールバック。「latest（全件）」モードのみ D1 フル読み込み。範囲指定モードは段階読み込みを維持。D1 の snake_case は gviz 互換の camelCase に変換して既存ロジックへ流す。
- **画像の分散配信（保存先容量対応）**: Worker `/api/image/:id/:pos` が未検証時は元URLへ **302 リダイレクト**（img src として直接使える）。本体 `kgThumbUrl` が `images/ev{ID}-{pos}.ext` を Worker 経由に書き換え。**Worker 不在（GitHub Pages）時は元URLのまま**。保存済み画像は変更しない（R2 移行済みは R2、未移行は元URLリダイレクト）。
- **管理の正本はスプレッドシート**: イベント情報の管理正本はスプレッドシート。D1 は時差移行の鏡。GAS ブリッジ（`kg-d1-bridge`）による時差反映は既存どおり。

> **本体ファイルの更新**: `index.html` の読み込みロジックのみ更新（`kgLoadD1Events` / `kgWorkerProbe` / `kgImgWorkerRewrite` 追加、`startNetworkLoad` / `kgThumbUrl` 更新）。表示・検索・PWA 等の既存機能は無改変。

## アーティスト・会場DBのD1化と情報補完（2026-11-25）

アーティスト・会場データベースを D1 に情報保管切替し、公式サイト・SNS から不足情報を埋める。

- **D1 スキーマ拡張**: `artists` に `av`(アイコン)・`al`(別名)・`t`、`venues` に `hi`(ヘッダー)・`lt/lg`(座標)・`gg`(敷地)等を追加。**全JSONを `profile_json` に保持**（データ損失ゼロ）。既存のマッピング列は残す。
- **同期**: GAS ブリッジ（`kg-d1-bridge`）の `kgD1BridgeSyncArtists` / `kgD1BridgeSyncVenues` が全フィールド＋`profile_json` を時差反映。
- **配信**: Worker `/api/artists`・`/api/venues` が `profile_json` 優先で完全なオブジェクトを返す。
- **読み込み切替**: 本体 `loadProfiles` が D1 を優先、assets JSON はフォールバック。D1 が空/失敗時は assets で表示維持。
- **画像表示改善**: Worker `serveImage` の未検証リダイレクト先を `image_map.original_url` 優先（Google Drive・直リンク等も正しく表示）。

### 既存 D1 へのマイグレーション（同期エラー根治・2026-11-25）

アーティスト・会場テーブルに新列（`profile_json` 等）を追加したが、**既存 D1 は `CREATE TABLE IF NOT EXISTS` で作られているため新列が自動追加されない**。更新済み GAS ブリッジが新列を含むレコードを同期すると「カラムが存在しない」エラーで同期が落ちる。

- **マイグレーションファイル**: `cloudflare/migrate-add-columns-2026-11-25.sql` で既存 D1 に新列を `ALTER TABLE ADD COLUMN` で追加。**既存データは消さない（追加のみ）**。
- **自動適用**: `deploy-cloudflare.sh` と GitHub Actions がスキーマ適用後に自動適用（エラーは無視して続行）。
- **Worker 堅牢化**: Worker が `PRAGMA table_info` で実カラムを取得し、payload を実カラムに絞る。マイグレーション前でも既存列の同期は通る。マイグレーション後は全列が反映。
- **デプロイ後確認**: `wrangler d1 execute kansai-event-guide --remote --command="PRAGMA table_info(artists);"` で新列（profile_json 等）が存在することを確認。

### 情報補完の手順（GAS）

不足しているアイコン・ヘッダー・プロフィール・概要を公式サイト・SNS から埋める。

1. **スクリプト貼り付け**: `apps-script/kg-enrich-profiles-2026-11-25.gs` を公開スプレッドシートの Apps Script に貼り付け。
2. **実行**: エディタで `kgEnrichProfiles()` を実行（初回は権限承認）。
   - オプション: `kgEnrichProfiles({ maxArtists: 50, maxVenues: 50, useX: true })` で件数制御。
3. **動作**: 公式サイトの `og:image` / `og:description` と X のプロフィール画像を引用。**既存情報は上書きせず、不足フィールドのみ埋める**。スプレッドシート（正本）に書き戻し、GAS ブリッジが時差で D1 へ反映。
4. **反映確認**: 書き戻後、`kgD1BridgeSyncAll()` を再実行して D1 に反映。本体を再読み込みでアイコン・ヘッダー・概要が表示。

> **注意**: X のプロフィール画像は JS 依存で成功率が低い（ベストエフォート）。取得できなければアイコンは空のまま（表示を壊さない）。

## GitHub Actions 自動デプロイ（任意・推奨）

`.github/workflows/cloudflare-deploy.yml` により、push で Cloudflare Pages へ自動デプロイ可能。

**GitHub Secrets に設定**:
- `CLOUDFLARE_API_TOKEN`: Cloudflare API トークン（Account > Workers & Pages > Edit 以上の権限）
- `SYNC_TOKEN`: D1 同期トークン（任意。未設定時は自動生成）

**動作**: push → `deploy-cloudflare.sh` 実行 → D1 スキーマ適用 → API スモークテスト。
クレカ不要。Cloudflare 無料枠のみ使用。手動実行（`workflow_dispatch`）も可能。

> **注意**: 自動デプロイは `cloudflare/` 配下・本体ファイルの変更でトリガー。既存の GitHub Pages 配信（`n2007osakadensi-art.github.io`）とは独立。Cloudflare Pages を無効化しても既存配信は維持される。

---

## 検証チェックリスト

| 項目 | 確認方法 | 期待 |
|---|---|---|
| D1 テーブル作成 | `wrangler d1 execute --command="SELECT name FROM sqlite_master WHERE type IN ('table','view')"` | 既存8テーブル＋events_fts/categories/venue_artist_rel |
| R2 バケット | Dashboard → R2 | `kansai-event-guide-images` |
| Worker デプロイ | `curl $BASE/api/sync-meta` | `{"ok":true}` |
| gviz フォールバック | `curl $BASE/api/events`（D1空時） | `{"source":"gviz"}` |
| 全文検索 | `curl $BASE/api/search?q=test` | `{"source":"d1",...}`（D1同期後） |
| カテゴリ集約 | `curl $BASE/api/categories` | `{"source":"d1",...}`（D1同期後） |
| RSS フィード | `curl $BASE/feed/events.xml` | RSS 2.0 |
| GAS ブリッジ接続 | `kgD1BridgeStatus()` | 件数表示 |
| 初回同期 | `kgD1BridgeSyncAll()` | 全テーブル反映 |
| 既存サイト無改変 | 公開サイト表示確認 | 既存どおり |
| PWA 無改変 | `index.html`/`pwa-worker.js` 版確認 | 無改変のまま |

---

## 出问题时的回退

| 問題 | 回退方法 |
|---|---|
| **D1 が異常** | Worker が gviz/assets へ自動フォールバック。既存表示は維持。D1 の同期を停止するだけで可 |
| **Worker が異常** | Cloudflare Pages の静的配信は影響なし（Worker は追加ルートのみ）。Worker を無効化で可 |
| **GAS ブリッジが異常** | kg-core は独立。既存の取り込みフローは影響なし。ブリッジを無効化で可 |
| **全領域异常** | GitHub の既存ファイル（index.html 等）を以前の版に戻すだけで復旧。Cloudflare 基盤は追加物なので除去可能 |

**回退の核心**: Cloudflare 基盤は「追加経路」であるため、除去しても既存の gviz 直読みがそのまま機能する。既存機能を壊す構造になっていない。
