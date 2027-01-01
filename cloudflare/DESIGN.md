# 関西イベントガイド — Cloudflare 無料枠強化 設計書

> 2026-12-31 作成。Cloudflare Pages・Workers・R2・D1 の無料枠範囲で、既存機能とPWAを壊さず、画像の消失・差し違えを防ぎながら強化する設計。

## 絶対条件の遵守方針

| 条件 | 設計上の対応 |
|---|---|
| **既存機能・PWAを壊さない** | 既存の gviz 直読み・assets JSON・static/ 個別HTML・images/・pwa-worker.js は**一切無改変**。Cloudflare 基盤は「追加経路」として働き、D1 が空/失敗時は gviz/assets へ自動フォールバック。既存のを取り除かない。 |
| **スプレッドシートは読み書きの正本として維持（バックアップ不止）** | スプレッドシートは**バックアップだけでなく、読み書きの正本**として維持する。GitHub や Cloudflare が使えない AI・ツールも、スプレッドシートを経由して読み書きできる。**D1 へは時差で移行する（置き換えではない）**。全部を D1/Cloudflare に置き換えてしまうと、それら経路が使えない AI・ツールでできることが制約されるため、スプレッドシート経路は完全に残す。 |
| **画像の消失・差し違えを防ぐ** | `image_map`（イベント画像）と `profile_image_map`（アーティスト/会場/メンバー画像）で「元ID・元URL・SHA-256・R2キー」を記録。`status` が `verified` のものだけ R2 を参照。未移行/失敗分は元URLへフォールバック。元画像データは全件検証完了まで削除しない。 |
| **Google検索・AIでも情報が出る** | `sitemap.xml` / `llms.txt` を Worker が D1 から生成配信。個別HTML（JSON-LD）は既存の static/ を無改変で維持。D1 の events/artists/venues が AI や検索クローラーが読める形で配信。 |

---

## 1. 変更前後の全体構成と GitHub リポジトリの見直し案

### 変更前（現状）

```
GitHub repo (main)
├─ index.html          ← gviz 直読み（シート）＋assets JSON で全データ表示
├─ pwa-worker.js       ← Service Worker（シェル＋画像ランタイムキャッシュ）
├─ editor.js / account.js  ← 編集・アカウント
├─ assets/*.json       ← artists / venues / readings / event-images / venue-supp / dict 等
├─ data/*.json         ← 月別 shard（lite_/det_。GAS 生成）
├─ static/
│  ├─ ev/*.html        ← 個別イベントHTML（JSON-LD。10572件）
│  ├─ venue/*.html     ← 個別会場HTML（3728件）
│  └─ *.html           ← 月別・用語集等
├─ images/*.svg        ← イベント画像（1428件・816MB）
└─ apps-script/*.gs    ← GAS モジュール（kg-core 等）

公開: Cloudflare Pages（kansai-event-guide.pages.dev）← GitHub main に pushing で公開
データ: Google Sheets（gviz 直読み）が正本。GAS がシート書き込み＋静的生成。
```

**現状の課題**
- 閲覧のたびに gviz（Google Sheets）へ外部取得。レート制限・遅延・依存リスク。
- 画像 816MB を GitHub リポジトリ直置き。容量・配信効率の問題。
- アーティスト/会場データを静的 JSON として直置き。更新時の差分反映が手動。
- 分析・検索に柔軟なクエリが使えない。

### 変更後（目標）

```
GitHub repo (main)                     Cloudflare 無料枠
├─ index.html（無改変）                ├─ Cloudflare Pages（静的配信・既存）
├─ pwa-worker.js（無改変）             ├─ Cloudflare Workers（_worker.js・追加経路）
├─ editor.js / account.js（無改変）    ├─ Cloudflare D1（events/artists/venues/image_map/sync_log/events_fts/categories）
├─ assets/*.json（無改変・フォールバック）├─ Cloudflare R2（画像保存・検証済み配信）
├─ data/*.json（無改変・フォールバック）│
├─ static/（無改変・個別HTML）        │  Worker ルート:
├─ .github/workflows/（新規・自動デプロイ）├─ D1（正本の鏡＋全文検索・集約） │
│  ├─ cloudflare-deploy.yml           │   GET  /api/events|artists|venues  → D1（gviz/assets フォールバック）
├─ cloudflare/（新規）                  │   GET  /api/search                   → D1 FTS5＋LIKE（gviz フォールバック）
│  ├─ schema.sql                      │   GET  /api/categories               → D1 集約（gviz フォールバック）
│  ├─ _worker.js                      │   GET  /api/event/:id               → D1 詳細（gviz フォールバック）
│  ├─ wrangler.toml                   │   GET  /api/image/:id/:pos          → R2（検証済み）/ 元URL
│  ├─ _headers / _redirects           │   GET  /sitemap.xml / llms.txt      → D1 から生成
│  ├─ DESIGN.md                     │   GET  /feed/events.xml             → D1 から生成（RSS）
│  └─ deploy-cloudflare.sh            │   POST /api/sync                   → GAS から時差反映
└─ apps-script/kg-d1-bridge-*.gs（新規）│   POST /api/image/migrate|verify   → 画像安全切替
                                         └─ D1 が空/失敗時 → gviz / assets へ自動フォールバック

GAS（kg-core 無改変）→ kg-d1-bridge（新規・独立補助）
   ├─ kgD1BridgeSyncAll() 等でシート → D1 へ時差反映（固定ID＋updated_at 差分）
   └─ image_map に元URL・位置を記録。R2 保存→表示検証→verified の順で切替。
```

**変更後の特長**
- **D1 が正本の鏡**。閲覧時に gviz 直取得しなくて済む（Worker が D1 から配信）。D1 が未導入/空の間は gviz 直読みがそのまま機能（完全な後方互換）。
- **画像は R2 へ段階移行**。検証済みのみ参照先を切り替え、未移行は元の GitHub Pages URL を維持。
- **sitemap.xml / llms.txt** を Worker が D1 から生成。SEO・AI 向け配信を無料枠で実現。

### GitHub リポジトリの見直し案

既存のコード管理・自動デプロイの土台は活かしつつ、以下を整理する。**本体機能を壊さない範囲で、配置の最適化のみ。**

| 対象 | 現状 | 見直し案 | 影響 |
|---|---|---|---|
| **`images/`（816MB）** | リポジトリ直置き | **R2 へ移行**。リポジトリは検証済みのみ残置、または完全移行後にリポジトリからは除く（R2 配信＋元URLフォールバックで表示維持）。移行は `image_map` 検証制御で安全に。 | 表示は R2/元URL で維持。リポジトリ容量削減。 |
| **`data/*.json`（月別shard）** | GAS 生成・直置き | **当面維持**（既存の lite/det 読み込み経路のため）。D1 導入後は Worker が D1 から生成配信可能だが、既存経路を崩さないため並行維持。 | 無改変。追加経路として D1 配信。 |
| **`assets/*.json`** | 直置き | **当面維持**（フォールバック用）。D1 への反映は GAS ブリッジが担う。 | 無改変。 |
| **`static/` 個別HTML** | 直置き | **当面維持**（既存の読み込み経路のため）。D1 導入後は Worker が D1 から生成可能。 | 無改変。 |
| **`cloudflare/`** | 不在 | **新規追加**。Worker・スキーマ・設定一式。GitHub が土台、Cloudflare が配信面。 | 純粋な追加。 |
| **`apps-script/kg-d1-bridge-*.gs`** | 不在 | **新規追加**。GAS 側の時差反映ブリッジ（独立補助）。 | 純粋な追加。 |
| **ルートのドキュメント群**（OPERATIONS.md 等） | 直置き | 必要に応じて `docs/` 等へ整理。**機能には影響しない**。 | 整理のみ。 |

**GitHub を見直す判断基準**：既存の読み込み経路（gviz・assets・static・data）を無改変で残すことが絶対条件のため、**データの「正本」はシート、Cloudflare は「鏡＋配信面」**とする。画像は唯一、容量理由で R2 移行が明確に利益になるため、安全切替机制を実装して移行する。

---

## 2. EmDash の採用判断

### EmDash とは
Cloudflare 製の **Astro 向け CMS**。D1 をバックエンドに、管理画面＋静的生成（SSG）を提供する。

### 判断: **本体導入は見送る**。その理由:

1. **既存の PWA を壊す**
   本サイトは自前 PWA（`pwa-worker.js` の Service Worker、オフライン保存、ホーム画面追加、バージョンチェック）を構築済み。EmDash は Astro の SSG ベースで、既存の静的HTML単体＋Service Worker のアーキテクチャとは根本的に違う。EmDash に移行すると PWA の仕組みを再構築が必要になり、**絶対条件1（既存機能・PWAを壊さない）に反する**。

2. **独自機能を妨げる**
   検索設定・類音展開・URL検索・マイTT・回しプラン・印・メモ・公認コード編集等の独自機能は、既存の `index.html`（3.8MB・大規模なクライアント側ロジック）上に構築されている。EmDash のコンテンツモデルに無理にねじ込むと、既存ロジックの移植が破綻し、**機能追加を妨げる設計になる**（絶対条件1違反）。

3. **無料枠の制約**
   EmDash のサンドボックス型プラグインは **Workers 有料プラン対象**。無料枠ではプラグイン拡張が制限され、既存の独自処理をプラグイン化しても再現できない可能性がある。

4. **GitHub 基盤との併用が重的**
   ユーザーが「GitHub を基盤・土台にしてる」前提のため、EmDash の管理画面を別途運用すると、正本（シート→GAS→GitHub）と EmDash の二重管理になり、**差分・権限の混乱**を招く。GitHub を土台とする方針と競合する。

### 見送った場合の対応: **EmDash の設計思想を Workers API に取り入れる**

以下の EmDash の考え方を、本設計の `_worker.js` に反映済み:

| EmDash の思想 | 本設計での取り入れ方 |
|---|---|
| **D1 をバックエンドに** | `events`/`artists`/`venues`/`image_map` の D1 テーブルを正本の鏡として定義（schema.sql）。 |
| **R2 連携** | 画像保存を R2 へ。`image_map` で管理。 |
| **MCP 経由の更新口** | GAS ブリッジ（`kg-d1-bridge`）が `POST /api/sync` で D1 を更新。トークン認証。これが「更新口」。 |
| **権限分離** | 読み取り（`GET /api/*`）は公開。書き込み（`POST /api/sync`, `/api/image/migrate`）はトークン認証。GAS 側と Worker 側で密钥を分離。 |
| **静的生成** | `sitemap.xml`/`llms.txt` を D1 から Worker が生成配信。既存の `static/` 個別HTML は無改変で残しつつ、追加経路として D1 生成も可能。 |

> **結論**: EmDash 本体は導入しない（PWA・独自機能・無料枠制約・GitHub基盤競合のため）。その思想は Workers API 設計に完全に取り入れ、同等の利益（D1正本・R2連携・権限分離・更新口）を無料枠で実現する。

---

## 3. D1 テーブル定義・時差反映手順・画像対応表と安全な切替手順

### 3-1. D1 テーブル定義

詳細は `cloudflare/schema.sql` を参照。概要:

| テーブル | 用途 | 主キー | 更新時刻 |
|---|---|---|---|
| `meta` | 同期状態・版管理 | key | updated_at |
| `events` | イベント（events シート30列） | id（A列固定ID） | updated_at |
| `artists` | アーティスト | id（名前由来sha256稳定ID） | updated_at |
| `venues` | 会場 | id（名前由来sha256稳定ID） | updated_at |
| `image_map` | イベント画像対応表（元ID・元URL・ハッシュ・R2キー） | AUTOINCREMENT + UNIQUE(event_id, original_url) | updated_at |
| `profile_image_map` | アーティスト/会場/メンバー画像対応表 | AUTOINCREMENT + UNIQUE(kind, profile_name, member_name, original_url) | updated_at |
| `timeline_index` | タイムライン用軽量インデックス（events 派生） | id（events.id と一致） | updated_at |
| `sync_log` | 同期ログ（監査・二重防止） | AUTOINCREMENT | timestamp |

**固定ID の考え方**
- `events`: 既存の A列 `id` をそのまま固定ID。再採番しない。
- `artists`/`venues`: 名前から SHA-256 相当の 16桁 hex を生成。**名前が同一なら同一ID**（稳定）。表記ゆれは別IDだが、kg-core の統合済みデータを正本とするため、既存の json キー名を正として扱う。

### 3-2. スプレッドシートからの時差反映手順（正本はスプレッドシート、D1 は時差移行）

> **基本方針**: スプレッドシートは**読み書きの正本**。GitHub や Cloudflare が使えない AI・ツールもスプレッドシートを経由して読み書きする。D1 はその正本の**鏡として時差で移行**する。**全部を D1/Cloudflare に置き換えることはしない**（そうするとスプレッドシート経路が使えなくなった AI・ツールでできることが制約される）。既存の gviz 直読み・シートへの直接書き込み経路は完全に維持する。

```
スプレッドシート（読み書きの正本・バックアップ不止）
   │  ※ AI・ツール・GAS が直接読み書き。既存の取り込み・反映フローは無改変。
   ▼
GAS ブリッジ kg-d1-bridge-2026-12-31.gs
   │  kgD1BridgeSyncAll() 等を手動実行、または Worker cron で定期呼出
   │  ・events / artists / venues を固定ID + updated_at で差分upsert
   │  ・image_map に元URL・位置を記録（status=pending）
   ▼
POST /api/sync （Worker、トークン認証）
   │  ・固定IDで存在確認 → insert / update（差分反映）
   │  ・二重登録・上書き事故を防ぐ
   ▼
Cloudflare D1（正本の鏡・時差移行先）
   │  ・GET /api/events|artists|venues で配信（追加経路）
   │  ・D1 空/失敗時は gviz/assets フォールバック（既存表示維持）
   │
   └─ ※ D1 は正本の置き換えではない。スプレッドシート経路は完全に維持。

**手差反映の手順（Kota が実施）**

1. **D1 作成**: `wrangler d1 create kansai-event-guide --location=apac` → database_id を `wrangler.toml` に設定。
2. **R2 バケット作成**: `wrangler r2 bucket create kansai-event-guide-images`。
3. **トークン設定**: `wrangler secret put SYNC_TOKEN` → GAS スクリプトプロパティ `D1_SYNC_TOKEN` に同じ値を設定。
4. **スキーマ適用**: `wrangler d1 execute kansai-event-guide --local --file=cloudflare/schema.sql`（本番は `--remote`）。
5. **Worker デプロイ**: Pages に `cloudflare/` をデプロイ（GitHub 連携で自動、または手動）。
6. **GAS ブリッジ貼り替え**: `apps-script/kg-d1-bridge-2026-12-31.gs` を新規スクリプトファイルとして貼り付け。プロパティ `D1_WORKER_BASE` / `D1_SYNC_TOKEN` / `D1_STATUS_TAB` を設定。
7. **初回同期**: `kgD1BridgeSyncAll()` を実行。D1 に events/artists/venues/image_map が反映される。
8. **時差運用**: Worker 側 cron（30分ごと）または GAS の `kgD1BridgeSyncAll()` 定期実行で時差反映。

**差分反映の仕組み（二重登録・上書き事故防止）**
- 各レコードは**固定ID**で照合。存在すれば update、存在しなければ insert。
- `updated_at` で反映時刻を記録。同じIDで再送しても上書きはが発生しない（最新が反映される）。
- `sync_log` に全反映を記録。監査可能。

### 3-3. 画像対応表と安全な切替手順

**image_map の記録項目**

| 項目 | 内容 |
|---|---|
| event_id | 元レコードID（固定） |
| original_url | 元URL（GitHub Pages 等） |
| r2_key | R2 オブジェクトキー |
| r2_url | R2 配信URL |
| sha256 | ファイルハッシュ（SHA-256） |
| status | pending → uploaded → verified / failed |
| position | 画像位置（複数画像対応） |
| verified_at | 検証時刻 |

**安全な切替手順（絶対条件2 の中核）**

```
ステップ1: 移行準備（元画像は一切削除しない）
  ├─ GAS ブリッジが events_images から image_map に元URL・位置を記録（status=pending）
  └─ 元画像（GitHub Pages の images/*.svg）はそのまま保持

ステップ2: 1件ずつ R2 保存 + ハッシュ記録
  ├─ POST /api/image/migrate で元画像取得 → SHA-256計算 → R2 保存 → image_map に記録（status=uploaded）
  └─ 元画像取得失敗は status=failed（元URLはそのまま保持）

ステップ3: 表示検証
  ├─ POST /api/image/verify で R2 配信の表示確認
  └─ 成功なら status=verified、失敗なら failed

ステップ4: 参照先切り替え（検証済みのみ）
  ├─ GET /api/image/:id/:pos は status=verified のものだけ R2 から配信
  └─ 未移行(pending)/失敗(failed)は元URL（GitHub Pages）へフォールバック

ステップ5: 全件検証完了後
  ├─ 全画像が verified になってから、元画像データの削除を検討
  └─ 削除前にも再度表示確認
```

**差し違え防止の仕組み**
- `image_map` は `UNIQUE(event_id, original_url)`。同一イベントの同一URLは1件に集約。
- `position` で位置を管理。複数画像も位置ごとに対応。
- R2 保存時に SHA-256 を記録。表示検証でハッシュ一致を確認。
- `kgImgOwnerOk_`（既存の所有確認ロジック）と連携し、別イベントの画像を取り違えないようにする。

---

## 4. 既存機能を壊さない段階的な実装ステップ

### フェーズ0: 基盤整備（既存に一切触らない）

| ステップ | 内容 | 既存への影響 |
|---|---|---|
| 0-1 | `cloudflare/schema.sql` 作成（D1 テーブル定義） | 無。新規ファイル。 |
| 0-2 | `cloudflare/_worker.js` 作成（追加経路・gviz フォールバック内蔵） | 無。新規ファイル。既存 index.html は無改変。 |
| 0-3 | `cloudflare/wrangler.toml` / `_headers` / `_redirects` 作成 | 無。新規ファイル。 |
| 0-4 | `apps-script/kg-d1-bridge-2026-12-31.gs` 作成（GAS 側時差反映ブリッジ） | 無。新規ファイル。kg-core に依存しない独立補助。 |
| 0-5 | 構文チェック（node --check） | 検証のみ。 |

**このフェーズで既存機能は一切動かない**（Cloudflare 側にデプロイしていないため）。既存の gviz 直読みがそのまま機能。

### フェーズ1: D1 導入＋鏡同期（表示は既存のまま）

| ステップ | 内容 | 既存への影響 |
|---|---|---|
| 1-1 | Cloudflare で D1 作成・スキーマ適用 | 無。D1 は空の状態。 |
| 1-2 | R2 バケット作成 | 無。空の状態。 |
| 1-3 | Worker デプロイ（追加経路。既存の静的配信は無改変） | **無**。Worker は `/api/*` 等の追加ルートのみ。既存の index.html/gviz 直読みは影響なし。 |
| 1-4 | GAS ブリッジ貼り替え＋初回同期 | 無。kg-core に影響しない独立ファイル。D1 が鏡としてデータを保持。 |
| 1-5 | `kgD1BridgeStatus()` で D1 同期状況を確認 | 読み取りのみ。 |

**このフェーズの状態で、既存の表示は完全に既存どおり**（gviz 直読み）。D1 は裏で鏡として動く。

### フェーズ2: 画像の安全な R2 移行（検証制御付き）

| ステップ | 内容 | 既存への影響 |
|---|---|---|
| 2-1 | `kgD1BridgeSyncImageMap()` で image_map に元URL・位置を記録（status=pending） | 無。記録のみ。 |
| 2-2 | `POST /api/image/migrate` で 1件ずつ R2 保存＋ハッシュ記録（status=uploaded） | 無。R2 への保存のみ。元画像は保持。 |
| 2-3 | `POST /api/image/verify` で表示検証（status=verified） | 検証のみ。 |
| 2-4 | `GET /api/image/:id/:pos` で検証済みのみ R2 配信、未検証は元URLフォールバック | 既存の画像表示は元URLのまま。検証済みが増えるほど R2 配信に移行。**表示が切れない**。 |
| 2-5 | 全件検証完了後、元画像データの削除を検討（Kota 判断） | 削除は検証完了後のみ。 |

**このフェーズでも既存の画像表示は维持**。未検証の画像は元の GitHub Pages URL をそのまま使う。

### フェーズ3: D1 配信への段階的切り替え（任意・置き換えではない）

> **方針**: フェーズ3 は**読み取り元を並行追加する任意の選択肢**であり、スプレッドシート正本の**置き換えではない**。スプレッドシート（gviz 直読み）経路は完全に維持する。D1 配信を有効にしても、スプレッドシート経路・既存ロジック・PWA は無改変。これにより、GitHub/Cloudflare が使えない AI・ツールがスプレッドシートを通す経路を失わない。

| ステップ | 内容 | 既存への影響 |
|---|---|---|
| 3-1 | `GET /api/events|artists|venues` を既存の gviz/assets 読み込みに並行して追加 | 無。追加経路。既存読み込みは維持。 |
| 3-2 | index.html のデータ読み込みを gviz → D1 API へ切り替え（版バンプ・任意） | **既存機能は同じ形で維持**。読み取り元が変わるだけで、表示・検索・類音・マイTT等のロジックは無改変。切り替えは版バンプで段階的。**スプレッドシート（gviz）経路は並行維持し、切替後もフォールバックとして機能**。 |
| 3-3 | sitemap.xml / llms.txt を Worker 配信（既存の静的生成と並行） | 追加経路。既存の静的ファイルは維持。 |
| 3-4 | D1 を並行配信先として運用。スプレッドシートは読み書き正本＋バックアップ＋分析用として残す | スプレッドシート経路は完全に維持。D1 は追加の鏡・配信面。 |

**このフェーズでも絶対条件を満たす**: 読み取り元を変えても、既存のロジック・PWA・機能は無改変。D1 が失敗時は gviz フォールバックが動作する。**スプレッドシート正本を D1 で置き換えることはない**。

### フェーズ4: GitHub リポジトリの整理（画像移行後の容量削減）

| ステップ | 内容 | 既存への影響 |
|---|---|---|
| 4-1 | 画像の R2 移行が完了し、全件 verified を確認 | 検証完了が前提。 |
| 4-2 | リポジトリの `images/` から移行済み画像を整理 | **表示は R2 配信で維持**。元URLフォールバックも維持。 |
| 4-3 | 必要に応じて `data/` `assets/` の整理（D1 配信が本格化後） | D1 配信が本格化してから。既存経路を無改変で残す範囲で。 |

---

## 既存機能の保護メカニズム一覧

| 保護 | 仕組み |
|---|---|
| **スプレッドシート正本の維持（読み書き）** | スプレッドシートはバックアップ不止、**読み書きの正本**として完全に維持。GitHub/Cloudflare が使えない AI・ツールもシート経由で読み書き可能。D1 へは時差で移行する鏡であり、**置き換えではない**。全部を D1/Cloudflare に置き換えない。 |
| **gviz 直読みの維持** | D1 が空/失敗時は `/api/*` が gviz/assets へ自動フォールバック。既存表示が切れない。 |
| **PWA の維持** | `pwa-worker.js`・`index.html` は無改変。Cloudflare 基盤は追加経路のみ。 |
| **画像の消失防止** | `image_map` で検証制御。未検証は元URLフォールバック。元画像は検証完了まで削除しない。 |
| **画像の差し違え防止** | `UNIQUE(event_id, original_url)`＋SHA-256＋position 管理。既存の `kgImgOwnerOk_` と連携。 |
| **二重登録・上書き防止** | 固定ID＋updated_at の差分upsert。`sync_log` で監査。 |
| **権限分離** | 読み取りは公開、書き込みはトークン認証。GAS と Worker で密钥分離。 |
| **段階的実装** | フェーズ0〜4で、各段階で既存機能を無改変のまま追加。切り替えは版バンプで。 |

## 5. 2026-11-25 強化: 全文検索・カテゴリ集約・イベント詳細・RSS・GitHub Actions

既存基盤（D1/R2/Worker）を拡張し、「できなかったこと」を可能にする形で追加。既存機能は一切無改変。

### 5-1. 全文検索（`GET /api/search?q=...&limit=&offset=`）

- **FTS5 を使用**。Cloudflare D1 は SQLite ベースで FTS5 を公式サポート（`events_fts` ビューリアルテーブル）。
- **対象**: タイトル・出演者・会場・説明・カテゴリ。
- **日本語対応**: FTS5 のみでは日本語の部分一致が拾いにくいため、**FTS5＋LIKE の併用**。FTS5 で拾えなかった分を LIKE（部分一致）で補完し、ID で重複排除。
- **フォールバック**: D1 が空/失敗時は `source: 'fallback'` を返す。既存の index.html 側のクライアント検索は無改変で残る。
- **安全化**: クエリの引用符を除去し、SQL インジェクションを防止。
- **エンジン明示**: レスポンスの `engine` で `fts5+like` か `like_only` かを明示。

### 5-2. カテゴリ集約（`GET /api/categories`）

- D1 の `events` から `category` 別に件数集計。既存の index.html 側のジャンル絞り込みは無改変。
- 集計は安定するため `max-age=300` のキャッシュ。

### 5-3. イベント詳細（`GET /api/event/:id`）

- D1 から固定IDで1件取得。既存の `static/ev/<id>.html`（JSON-LD）は無改変。
- D1 に存在しない場合は 404。既存の静的HTMLが正本として機能する。

### 5-4. RSS フィード（`GET /feed/events.xml`）

- D1 の events から最新100件をRSS 2.0 で生成。既存の静的配信は影響しない。
- XML エスケープで安全性確保。`link_web` があればそれを、無ければ個別HTMLをリンク先に。

### 5-5. GitHub Actions 自動デプロイ（`.github/workflows/cloudflare-deploy.yml`）

- push で `cloudflare/deploy-cloudflare.sh` を実行し、D1/R2/Pages を一気通貫デプロイ。
- スキーマ適用とAPI のスモークテストも実行。
- **クレカ不要**。Cloudflare 無料枠のみ。`CLOUDFLARE_API_TOKEN` を GitHub Secrets から渡す。
- 手動実行（`workflow_dispatch`）も可能。

### 5-6. 既存機能への影響ゼロ

- 新規ルートは既存ルートの**並列追加**。既存の `/api/events` 等の挙動は無改変。
- 新規テーブル（`events_fts` / `categories` / `venue_artist_rel`）は既存テーブルに影響しない。`CREATE ... IF NOT EXISTS` で二重適用安全。
- `_headers` は既存設定を残したまま追加。既存のキャッシュ設定は無改変。

## 6. 読み込み・イベント情報管理の更新（2026-11-25）

スプレッドシートをバックアップとして残しつつ時差で D1 へ移行し、関西イベントガイドの読み込みとイベント情報管理を更新。イベント・画像表示が壊れないよう、**D1 優先・gviz フォールバック**と**画像の分散配信**を実装。保存済み画像は変更しない。

### 6-1. イベント読み込み（D1 優先・gviz フォールバック）

- **`startNetworkLoad` を更新**: D1（`/api/events`）を優先試行。成功時は即適用、失敗/空時は既存の gviz 段階読み込み（`startNetworkLoadInner`）へフォールバック。
- **モード尊重**: D1 フル読み込みは「latest（全件）」モード時のみ。`near`/`upcoming`/`category` の範囲指定モードは既存の段階読み込みを維持（端末負荷・範囲制約の意図を尊重）。
- **キー変換**: D1 の snake_case を gviz 互換の camelCase に変換（`kgD1RowToEvent`）し、既存の `applyDataSafe` / `render` / `evCachePut` へ流す。既存ロジックは無改変。
- **世代ガード**: D1 適用時も `kgLoadGen` で並行取得の古い応答を排除。
- **スプレッドシート正本の維持**: 管理の正本はスプレッドシート。D1 は時差移行の鏡。GAS ブリッジ（`kg-d1-bridge`）による時差反映は既存どおり。

### 6-2. 画像の分散配信（保存先容量対応）

保存先の容量がいっぱいになったため、画像を **Cloudflare R2（分散）＋元URLリダイレクト**で配信。保存済み画像はそのまま。

- **Worker `/api/image/:id/:pos` の更新**: 未検証時の応答を JSON から **302 リダイレクト**へ変更。`<img src>` として直接使える（検証済みは R2 から配信、未検証は元URLへリダイレクト）。`?json=1` で従来の JSON 応答を維持。
- **本体 `kgThumbUrl` の更新**: `kgImgWorkerRewrite` で `images/ev{ID}-{pos}.ext` の URL を Worker 経由（`/api/image/{ID}/{pos}`）に書き換え。**Worker 不在（GitHub Pages 配信）時は元URLのまま**（表示維持）。
- **Worker 検出**: `kgWorkerProbe` が `location.hostname`（`.pages.dev`）で同步判定＋`/api/sync-meta` で非同期確認。Cloudflare Pages 配信時は Worker 経由、GitHub Pages 配信時は元URL。
- **保存済み画像は変更しない**: R2 移行済み（verified）は R2 から、未移行は元URLリダイレクト。元画像データは全件検証完了まで削除しない（既存の絶対条件2 を維持）。

### 6-3. 表示が壊れないことの確認

| ケース | 動作 |
|---|---|
| Cloudflare Pages + D1 同期済み | イベントは D1 から、画像は Worker（R2/リダイレクト）から配信 |
| Cloudflare Pages + D1 未同期/空 | イベントは gviz フォールバック、画像は元URLリダイレクト |
| GitHub Pages（Worker 不在） | イベントは gviz、画像は元URLのまま（従来どおり） |
| 範囲指定モード | 段階読み込み（gviz）を維持。D1 は使わない |

## 7. アーティスト・会場DBのD1化と情報補完（2026-11-25）

アーティスト・会場データベースを D1 に情報保管切替し、切り替えながら公式サイト・SNS からアイコン・ヘッダー・プロフィール・概要を引用して不足情報を埋める。

### 7-1. D1 スキーマの拡張（データ損失ゼロ）

- **artists テーブル**: `av`（アイコン）・`al`（別名）・`t`（備考）を追加。**全JSONを `profile_json` に保持**。
- **venues テーブル**: `hi`（ヘッダー）・`lt/lg`（座標）・`gg`（敷地）・`al`（別名）等を追加。**全JSONを `profile_json` に保持**。
- **`profile_json` の意義**: 元JSONの全フィールドをそのまま保持。Worker が `profile_json` を優先して完全なオブジェクトを返すため、**切り替えでフィールドが失われない**。既存のマッピング列はクエリ用に残す（後方互換）。

### 7-2. 同期・配信の更新

- **GAS ブリッジ**: `kgD1BridgeSyncArtists` / `kgD1BridgeSyncVenues` が全フィールド＋`profile_json` を同期（`al` は配列JSON、`lt/lg` は数値）。
- **Worker `/api/artists`・`/api/venues`**: `profile_json` があればそれを優先して完全なオブジェクトを返す。無ければ既存のマッピング列から再構成（後方互換）。
- **guide `loadProfiles`**: D1（`/api/venues`・`/api/artists`）を優先し、assets JSON はフォールバック。D1 が空/失敗時は assets で表示維持。

### 7-3. 既存 D1 へのマイグレーション（同期エラー根治・2026-11-25）

タスク7で artists/venues に新列（`profile_json` 等）を追加したが、**既存の D1 データベースは `CREATE TABLE IF NOT EXISTS` で作られているため新列が追加されない**。そのため更新済み GAS ブリッジが新列を含むレコードを同期すると「カラムが存在しない」エラーで同期が落ちる。

- **マイグレーション**: `cloudflare/migrate-add-columns-2026-11-25.sql` で既存 D1 に新列を `ALTER TABLE ADD COLUMN` で追加。既存データは消さない（追加のみ）。
- **デプロイスクリプト**: `deploy-cloudflare.sh` と GitHub Actions がスキーマ適用後に本マイグレーションを自動適用（エラーは無視して続行）。
- **Worker 堅牢化**: `handleSync` が `PRAGMA table_info` で実カラムを取得し、payload を実カラムに絞る。マイグレーション前でも既存列の同期は通る（データ損失ゼロ）。マイグレーション後は全列が反映される。

### 7-4. 画像表示の改善（分散保存対応）

- **Worker `serveImage`**: 未検証時のリダイレクト先を `image_map.original_url` **優先**に変更。Google Drive・直リンク等の実URLを正しくリダイレクト（従来の GitHub Pages 想定URLではない）。
- **分散保存（R2）の時差対応**: R2 移行済み（verified）は R2 から、未移行は元URLリダイレクト。保存済み画像は変更しない。表示を損なわない。

### 7-5. 情報補完（SNS・公式サイトからの引用）

`kg-enrich-profiles-2026-11-25.gs` で不足フィールドを埋める：

| 対象 | 埋めるフィールド | 補完元 |
|---|---|---|
| アーティスト | `av`（アイコン） | 公式サイト `og:image` / X プロフィール画像 |
| アーティスト | `p`（プロフィール） | 公式サイト `og:description` / `og:title` |
| 会場 | `hi`（ヘッダー） | 公式サイト `og:image` |
| 会場 | `sm`（概要） | 公式サイト `og:description` / `og:title` |

- **既存情報は上書きしない**（不足/空のフィールドのみ埋める）。
- スプレッドシート（正本）の `artists` / `venues` タブに書き戻し、GAS ブリッジが時差で D1 へ反映。
- 取得・解析失敗は無視（フィールドは空のまま）。表示を壊さない。
- 実行: GAS で `kgEnrichProfiles()` を実行（`{maxArtists, maxVenues, useX}` で件数制御）。

## 出力物（この設計に対応するファイル）

| ファイル | 内容 |
|---|---|
| `cloudflare/schema.sql` | D1 テーブル定義（events/artists/venues/image_map/sync_log/meta + FTS5全文検索 events_fts + categories + venue_artist_rel） |
| `cloudflare/_worker.js` | Cloudflare Worker（追加経路・D1配信・全文検索・カテゴリ集約・イベント詳細・RSS・画像安全切替・時差反映受信） |
| `cloudflare/wrangler.toml` | Cloudflare 設定（D1/R2 binding・環境変数） |
| `cloudflare/_headers` | キャッシュ・ヘッダー設定（既存API＋search/categories/event/RSS） |
| `cloudflare/DESIGN.md` | 本設計書 |
| `cloudflare/deploy-cloudflare.sh` | Cloudflare 一気通貫デプロイスクリプト（D1/R2/Pages） |
| `.github/workflows/cloudflare-deploy.yml` | GitHub Actions 自動デプロイ（push で Cloudflare Pages へ） |
| `apps-script/kg-d1-bridge-2026-12-31.gs` | GAS 側時差反映ブリッジ（独立補助） |

## 実施が必要な Cloudflare / GAS 側操作（Kota が実施）

1. `wrangler d1 create` / `wrangler r2 bucket create` / `wrangler secret put SYNC_TOKEN`
2. `wrangler d1 execute` でスキーマ適用
3. Pages へ `cloudflare/` をデプロイ
4. GAS に `kg-d1-bridge-2026-12-31.gs` を貼り替え、プロパティ設定
5. `kgD1BridgeSyncAll()` 初回実行
6. 画像移行（migrate → verify → 切替）はフェーズ2で段階的実施

**AI（私）ができること**: 統合済みファイルの作成・検証まで。Cloudflare デプロイ・GAS貼り替え・プロパティ設定は Kota 本人の操作。


## 7-6 版数チェックの数値比較化（2026-11-25）

**発端**：ユーザーが「v1402 にアップデートしたのに v1397 にダウングレードされた」
「その前から手動での更新や削除が反映されず、時間が経つと差し戻される」と報告。

**調査結果**：
- 版数マーカーは `index.html` の `__kgShell`（3802行）と
  `pwa-worker.js` の `CACHE_NAME=CACHE_PREFIX+' vX'`（13行）。
- v1402 はリポジトリ・git履歴（全ブランチ・全オブジェクト・stash）・ワークスペース・
  公開サイト（GitHub Pages=v1397、Cloudflare Pages ドメインは DNS 不通）のどこにも存在しない。
  確認できた最高版数は v1397（ブランチ v1395・公開 GitHub Pages）。
  → v1402 はシステム上存在しない版数であり、ユーザーの認識と実システムの版数が不一致。

**直接原因**：版数チェック（index.html 13800-13854）と手動更新（kgForceUpdate）
が版数を**等値比較（===）のみ**で判定していた。
- 版数チェック：サーバー版≠ローカル版なら「新版あり」と判定してバナー表示。
  ローカルが新しい（例: 手元v1402・サーバーv1397）場合もサーバー側の旧版を
  「新版」として出し、更新ボタンで旧版へ force-update ＝ 実質ダウングレード。
- kgForceUpdate：`latest===__kgShell` 以外ならキャッシュ消去＋再読み込み。
  ローカルが新版のときも旧版へ戻る。
- これが「更新・削除が差し戻される」体感の直接原因（ローカル編集を載せた
  新しい画面が、公開旧版への強制更新で上書きされて見える）。

**修正内容**（3箇所、等値比較→数値比較）：
1. 版数チェックロジック（index.html 13813-13824）：`_vNum()` で版数を数値化し、
   `_vNum(server)<=_vNum(local)` の場合はバナーを出さず `__kgUpdateReady` を null に。
   サーバーがローカルより古い・等しい場合は無視。
2. kgForceUpdate()（index.html 36355 付近）：`_lfv<=_cfv` で数値比較。
   ローカルが新版のときは更新せず「公開中の版は手元より旧版のため更新しません」と通知。
   等しいときは従来どおり「すでに最新版」。
3. 設定のデバッグ表示（index.html 31977-31985）：数値比較に変更し、
   手元が新版のときは「この端末は新版です」と緑で表示（旧ロジックは「旧版」と誤表示）。

**効果**：ローカルがサーバーより新しい場合に公開旧版へ戻るダウングレードを防止。
サーバーが真に新しい場合のみバナー・更新が動く（従来機能は維持）。

**検証**：index.html 全16スクリプトブロックを node --check で構文検証 → 全部OK。
実機でのバナー非表示・更新抑止は未検証（デプロイ後に確認）。

**未解決**：ユーザーが「v1402」と認識した版の素性。実システムに存在しないため、
別端末・別ブラウザのローカルキャッシュか、版数の読み違えの可能性。
版数チェック修正後は、たとえ手元が未知の新版でもダウングレードされなくなる。
