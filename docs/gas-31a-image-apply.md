# 画像保存先 → GitHub（jsDelivr）切替の貼り替え手順（kota 2026-12-31 指示対応）

作成: 2026-12-31 / 対象: `kg-core-2026-12-31a.gs`（= kg-core 2026-12-28d ＋ 画像保存先GitHub化。単一ファイル貼り替え用・約8,900行）

## Kota の指示（2026-12-31・厳守）

1. **元々保存してある画像（Notion・Google Drive に保存済み）はそのまま**表示を継続する。
2. **これから保存する画像は GitHub（images/ 直下・jsDelivr 配信）へ**。
3. D1 ミラー実験も含め、**しばらくは従来の仕組みと新仕組みを両方残す**（急な切替はしない・保険とバックアップ）。

→ この手順は「新規保存分だけ GitHub へ」切り替えるもので、**既存の画像URL・シート・Driveファイルは一切書き換えない**。
   一括移行関数（`kgMigrateApply`）は**今は実行しない**。

## 何をする／何をしない

| する | しない |
|---|---|
| 新規アップロード画像を GitHub → jsDelivr で保存 | 既存画像URL（Drive/Notion）の書き換え・削除 |
| GitHub失敗時は従来どおり Drive 退避（取り込み欠落なし） | 本体index.htmlの改変 |
| バックアップ・ロールバック手順の提示 | GASプロジェクトの新規作成・Webアプリの新URL発行 |

## 前提

- intake/editor 用 GAS プロジェクト（`kg-intake.gs` / `kg-editor.gs` / `kg-core-…` が置かれたプロジェクト）が現行。
- 本番は 2026-12-31 時点で **kg-core 2026-12-28c・デプロイ158** 相当。
- 貼り替えは Kota 自身（または許可を受けた作業者）が GAS エディタで行う。新規デプロイは作らない。

## 手順

### 1) GITHUB_TOKEN（fine-grained PAT）を発行

1. GitHub にログイン → 右上アバター → **Settings** → 左メニュー最下部 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**
2. 設定:
   - Token name: `kansai-event-guide-images`（例）
   - Expiration: 任意（例 1年。切れたら画像保存が Drive 退避に落ちるだけ＝取り込みは止まらない）
   - Repository access: **Only select repositories** → `Kansai-event-guide-images-2` と `Kansai-event-guide-images-3`（＋必要なら `Kansai-event-guide-images`）
   - Permissions → Repository permissions → **Contents: Read and write**（他は No access のまま）
3. 発行された `github_pat_…` をコピー。**このトークンをリポジトリ・このチャット・共有Googleドキュメントに貼らない。**

### 2) スクリプトプロパティを設定

GAS エディタ → 左メニュー歯車「**プロジェクトの設定**」→「**スクリプト プロパティ**」で追加:

| プロパティ | 値 |
|---|---|
| `GITHUB_TOKEN` | 発行した fine-grained PAT |
| `GITHUB_IMAGE_REPOS` | `n2007osakadensi-art/Kansai-event-guide-images-2,n2007osakadensi-art/Kansai-event-guide-images-3`（`-2`を優先・`-3`は予備・満杯repoは自動スキップ） |

※ トークンは GAS のプロパティにのみ保存される。リポジトリには含まれない。設定は 5 分で終わる。

### 3) kg-core ファイルを貼り替え

1. GAS エディタで `kg-core-….gs`（現行の中身が kg-core 2026-12-28c/28d のもの）を開く。
2. **全選択 → 削除**し、`kg-core-2026-12-31a.gs`（リポジトリ直下）の中身を**全文**貼り付ける。
   - 28d の変更（会場未登録でも掲載を止めない／画像URLサニタイズ／udmerge競合応答／アカウント文書バックアップ等）もこの中に含まれる。28d 待ちだった分も同時に反映される。
   - 上書き前に現行ファイルの全文をコピーして手元に残す（任意・ロールバック用）。
3. 保存（Ctrl/Cmd+S）。

### 4) デプロイを「新バージョン」に

1. 右上「**デプロイ**」→「**デプロイの管理**」。
2. 一覧のウェブアプリ（cat / 編集者用）の右の鉛筆アイコン → **バージョン: 新バージョン** を選択 →「**デプロイ**」。
   - **「新しいデプロイ」は作らない**（URLが変わり、editor/upload の参照が切れる）。
   - 本体の editor-config.js / uploadEndpoint はそのまま有効。
3. 「ウェブ アプリ」のURLが変わっていないことだけ確認する。

### 5) 動作確認（本番・1枚だけでよい）

1. 管理画面 or intake から、テストイベントに小さい画像（数十〜数百KB）を1枚添付して保存。
2. events（または events_lite）の imageUrl が
   `https://cdn.jsdelivr.net/gh/n2007osakadensi-art/Kansai-event-guide-images-2@main/images/…` の形になっていること。
3. 従来イベント（Drive/Notion画像）がこれまでどおり表示されること。
4. うまくいかない場合: 画像が Drive 退避（`https://drive.google.com/thumbnail?…`）で残るだけで取り込みは欠落しない。
   Apps Script の実行ログで原因（`GITHUB_TOKEN 未設定`／push 拒否＝repo 満杯 等）を確認。

## ロールバック

- ① で残した現行ファイルの中身に貼り戻す → 保存 → 手順4で「新バージョン」へ。これだけで元に戻る。
- GitHub に保存済みの画像はそのまま表示され続ける（消えない）。
- 万一シートを書き換えてしまった場合は「画像バックアップ_20261231」タブに退避済みの値から復元できる
  （一括移行を実行していなければそのタブは作られない＝何も書き換えていない）。

## 一括移行（kgMigrateApply）について — 今は実行しない

- 既存の Drive 画像URLを GitHub URL へ書き換える機能。実行すると以後の表示は jsDelivr 依存になるが、
  Kota 指示により**既存画像はそのまま表示継続**のため、今回は見送る。
- 今後やりたくなったら: `kgMigrateDryRun()`（読み取りのみ）で件数確認 → `kgMigrateApply()` →
  貼り替え後の表示確認 → （Kota判断）Drive 元ファイルを削除して容量回収。
- 容量の「今後の増分」は手順1〜5で止まる（新規保存が GitHub へ逃がされるため）。

## 掲載側で知っておくこと

- 表示側は jsDelivr を遅延読み込みする実装済み（IntersectionObserver + data-kg-defer）。現行 V1399 でもそのまま表示できる。
- Notion の `www.notion.so/image/…` URL はそのまま。Drive URL もそのまま。
