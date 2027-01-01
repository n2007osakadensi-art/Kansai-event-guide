# 関西イベントガイド — Cloudflare R2/D1（実験・2026-12-31）

スプレッドシートを正本のまま、**表示用のミラー**を Cloudflare に作る実験です。
本体（`index.html`）は無改変。timeline 用の実験PWAは `special/d1tl.html`。

## この構成で守ること（Kota 2026-12-31 指示）

- **本体・土台は触らない**。切り分けたPWAで試す。
- **公開スプレッドシートはそのまま掲載面**。投稿・修正はこれまでどおりシートへ。
  D1 は「時差で置き換わる」読み取り専用の表示先。正本は常にシート。
- **Cloudflare 無料枠の範囲だけ**。有料プランへの切り替えは行わない。
- 実装は **events_lite（30分毎）と events_details（1日1回・00:07 JST）の2本の cron**。
  D1 は差分のみ書き込み。R2 スナップショットは任意（有効化しなければ未使用）。

## 無料枠の実際の上限（公式ドキュメント 2026-10〜11 確認）

| サービス | 無料枠 | この用途での見込み |
|---|---|---|
| Workers | 100,000 req/日・CPU 10ms/req・subrequest 50 | cron 48回/日＋details 1回/日＋閲覧分。十分余裕 |
| D1 | 読み 500万行/日・書き 10万行/日・合計 5GB・10 DB | 13,817行 lite＋13,983行 details でも数十MB級。同期は差分のみ |
| R2 | 10GB/月保管・Class A 100万回・Class B 1,000万回/月・**egress無料** | スナップショットを30分毎に上書きしても Class A 48回/日 |

D1 を超える（5万行×書き換え等）運用にはしない。同期は開催窓
（既定 今日−30日〜今日＋180日）の events_lite のみ・21日スライス分割・
ハッシュ差分書き込み・消えた行はそのスライス範囲だけ削除、という設計。

## ファイル

- `schema.sql` … D1 のテーブル定義（events_lite / events_details / __sync_map / sync_meta）
- `worker.js` … 同期＋読み取りAPI の Worker（cron 30分に1回 lite・1日1回 details）
- `wrangler.toml` … D1 バインディング・cron・環境変数のテンプレート

## ローカル実測（2026-12-31・Miniflare＋ローカルD1）

Cloudflare アカウントには接続せず、ローカル環境で worker.js をそのまま実行した。
schema.sql 適用後、`scheduled` 相当（cron `*/30 * * * *` と `7 15 * * *`）を投入して公開 gviz から同期し、
`/api/lite`・`/api/details`・`/api/sync-meta` を確認した。

- lite: 開催窓 2026-12-01〜2027-06-29 相当で **7451行** を初回同期（upserted 7451・deleted 0）
- details: 開催窓ぶん **7451行・30チャンク** を初回同期（upserted 7451）
- 再実行: lite/details とも **upserted 0**（ハッシュ差分が機能）
- `/api/lite?q=東大寺` → 3件、`/api/details?id=4761` → 本文を返却
- ローカルでのみ検証。Cloudflare 上でのデプロイ・D1 作成・本体組込みは未実施。

## 手順（Kota が実行：ここから先はCloudflareアカウントが必要）

1. Cloudflare アカウントを用意（無料のまま）。R2 を使う場合は
   R2 の利用開始（checkout 画面で $0 で有効化）が必要。D1 だけなら不要。
2. Wrangler を入れる: `npm i -g wrangler` → `wrangler login`
3. D1 作成: `wrangler d1 create kansai-event-guide`
   出力された `database_id` を `wrangler.toml` の `PASTE_DATABASE_ID_HERE` に貼る。
4. スキーマ適用: `wrangler d1 execute kansai-event-guide --file=./cloudflare/schema.sql --remote`
5. デプロイ: `cd cloudflare && wrangler deploy`
6. デプロイされた URL を `wrangler.toml` の `WORKER_HOST` に貼って再度 `wrangler deploy`
   （これを埋めると cron がスライスを1つずつ別リクエストへ連鎖します。
     埋める前でも全スライスを連続処理します）
7. 手動で初回同期（任意・確認用）:
   `wrangler secret put SYNC_TOKEN` でトークンを決め、
   `curl -XPOST -H "Authorization: Bearer <token>" https://<worker-host>/sync`          # lite
   `curl -XPOST -H "Authorization: Bearer <token>" https://<worker-host>/sync-details`  # details
   進捗は `https://<worker-host>/api/sync-meta` で見えます（lite は `last_run`、details は `details_last_run`）。
8. `https://<worker-host>/api/lite` が JSON を返せばOK。次にPWAのセットアップ画面へURLを入れる
   （または `../special/d1tl.html?api=https://<worker-host>`）。

## 実験PWA（special/d1tl.html）の使い方

- そのまま GitHub Pages 等で `/special/d1tl.html` を開くとセットアップ画面が出る。
- Worker のURL（例 `https://kansai-event-guide-d1.xxxxx.workers.dev`）を入れると、
  この端末（localStorage `kg.d1api`）に保存され、以後そのURLから events_lite を読む。
- URL に `?api=https://...` を付けて一度開けばセットアップ画面を省略できる。
- **時差置き換えは60秒毎に自動で効く**：`/api/sync-meta` の `last_run` が
  表示中データの `syncedAt` より新しくなっていたら、トースト「新しい掲載を反映しました」を出して
  一覧を丸ごと差し替える（ページ非表示中はポーリング停止・表示復帰時に即時確認）。
- バッジ「D1・実験」つき。最終同期時刻と件数を常時表示し、
  「再読み込み」と「本体のタイムラインへ」リンクを置く。
- 一覧に出るイベントをタップすると**本体の詳細画面**（`../index.html#/event/<id>`）へ飛ぶ。

## 置換（時差で切り替え）の仕組み

1. シートに投稿 → lite は30分毎・details は1日1回（00:07 JST）に Worker が D1 を差分同期
   （R2 有効時は開催予定の JSON スナップショット `data/lite.json` も更新）。
2. PWA / 本体が `/api/lite`（または R2 のスナップショット）を読み、
   `syncedAt` が「最後にシート側を見に行った時刻」より新しければ表示を丸ごと差し替える。
   **PWA 側は60秒毎の自動チェックで実装済み**（`last_run > syncedAt` で差し替え）。
3. どちらかの取得に失敗したら、もう片方（シート直読み）へフォールバックする
   （本体側の切り替えは未着手。設計のみ `docs/d1-delayed-swap-design.md` に記載。まず PWA で挙動を固める）。

## 既知の制限・未実装（実験のため意図的）

- events_details の同期は「開催窓の id ぶんを1日1回」。全件のフル再同期ではない。
  シート側で **id を付け替えて**過去に大きく編集した場合は `/purge-stale` 後に
  lite を再同期すれば、窓内の details も翌日の cron で自動的に追随する。
- gviz は `IN` を受け付けない（実機確認：PARSE_ERROR）。details の取得は
  `A = 'id' or A = 'id' or …` のOR連結（250件ずつ・URL約3KB）で行う。
  シート側の共有設定が「リンクを知っている全員が閲覧可」である前提は lite と同じ。
- 削除の掃除は lite のスライス範囲内の id だけを見る。古い窓は `/purge-stale`（SYNC_TOKEN 必須）。
- cron が重なった場合のロックは未実装。INSERT OR REPLACE と差分 DELETE のみなので
  重なっても結果は「あと勝ち」で、次の cron で自己修復する。気になる場合は
  WORKER_HOST 連鎖を必ず設定し、cron 間隔を 30 分以上に保つこと。
- 画像URLはシートの値をそのまま使う（画像CDN の置き換えは別件）。
- WORKER_HOST 未設定だと連鎖せず1回の起動で全スライスを処理するため、
  CPU 10ms に達した時点で途中終了しうる（各スライスはコミット済みなので、
  途中まで終わった範囲は次の cron で続きからになる。初回だけ /sync を数回押せば完走する）。

## 申し送り（Kota 判断が要ること）

- Cloudflare アカウントの作成・R2 有効化（checkout）はアカウント保有者しかできない。
- Worker のデプロイ／D1 作成／secret 設定も同様。手順どおり実行するか、
  必要なトークンを預かってもらえれば代行できる。
- 本体の「時差で置換」への組み込み（R2/D1 優先＋シート・フォールバック）は、
  PWA での実績を見てから判断する。
