# GAS 貼り替え手順: kg-d1-bridge-2026-12-31.gs

この文書は、Cloudflare D1 ミラー（新しい仕組み）に GAS から関与できるようにする
貼り替え用ファイル `apps-script/kg-d1-bridge-2026-12-31.gs` の導入手順と、
安全に両方の仕組みを併存させるための運用ルールをまとめたものです。

対象読者: Kota（実施者）および、許可を得た作業者。
**このファイルを勝手に本番GASへ貼らないこと。実施はKota本人の操作で。**

## 0. 前提

- 2026-12-31 時点で、D1 ミラー本体（cloudflare/worker.js・schema.sql）は
  リポジトリ内でのみ存在する。Cloudflare へのデプロイはまだ実施されていない。
- 本体 index.html は未改変。公開版は V1399。
- 従来の仕組み（シート gviz 直接読み）と新しい仕組み（D1 ミラー）は、
  **しばらくの間、両方を同時に残す**（Kota 2026-12-31）。急な切り替えはしない。

## 1. 何をするファイルか

`kg-d1-bridge-2026-12-31.gs` は、既存の `kg-core-*.gs` に一切依存しない
**独立した補助ファイル**である。できることは以下に限定される:

- `kgD1BridgeStatus()` … Worker の `/api/sync-meta` を読み、最終同期・
  結果・エラーを返す／Logger 出力。`D1_STATUS_TAB=1` が設定され、かつ
  公開シートに「D1同期ステータス」というタブが実在する場合だけ、その
  タブへ1行追記する（他の既存タブには書き込まない）。
- `kgD1BridgeTriggerLiteSync()` … `POST /sync`（events_lite の手動同期。任意）。
- `kgD1BridgeTriggerDetailsSync()` … `POST /sync-details`（events_details の手動同期。任意）。
- `kgD1BridgeBuildNote()` … 非公開ノートへ追記すべき文面案を組み立てて返す
  （書き込みはしない）。

やらないこと: イベント系タブ・events_lite/events_details・kv・要対応キュー等への
書き込み経路は持たない。kg-core の取り込み・反映フローからは呼ばれない。

## 2. 貼り替え手順（Kota が実施）

1. 拡張機能 → Apps Script を開く。
2. **既存ファイル（kg-core-2026-12-31a.gs など）には触らない。**
   「＋」→「スクリプト」で新規ファイルを作り、名前を `kg-d1-bridge` にする。
3. `apps-script/kg-d1-bridge-2026-12-31.gs` の中身を全文貼り付ける。
4. 「プロジェクトの設定」→「スクリプト プロパティ」に次を設定する:
   - `D1_WORKER_BASE` … Worker の https ベースURL（例 `https://xxxx.workers.dev`）
   - `D1_SYNC_TOKEN` … Worker 環境変数 `SYNC_TOKEN` と同じ値
   - `D1_STATUS_TAB` … `1`（ステータスをシートへ追記したい場合のみ）
   トークンはこのファイル・シート・チャットに書かず、プロパティにだけ入れる。
5. エディタ上部の関数選択で `kgD1BridgeStatus` を選び「実行」。
   - 初回は権限承認が出る（UrlFetchApp・SpreadsheetApp・PropertiesService）。
   - 成功すると Logger に同期サマリが出る。`D1_STATUS_TAB=1` の場合、
     公開シートの「D1同期ステータス」タブに1行追記される。
6. （任意）`kgD1BridgeTriggerLiteSync()` / `kgD1BridgeTriggerDetailsSync()` も
   同様に実行できる。通常は Worker 側 cron（30分ごと・00:07 JST）に任せ、
   手動実行は Worker デプロイ直後の初回同期など、必要なときだけ。

## 3. 従来仕組みとの併存（当面の運用）

- 本番の表示・取り込み・反映は従来どおりシート経路で動かす。
- D1 ミラーは「鏡」として裏で動かし、表示に使い始めるかは別途Kotaが判断する
  （本体への組み込みは docs/d1-delayed-swap-design.md の承認後）。
- GASブリッジも読み取り＋任意の手動トリガーに限定する。kg-core への組み込み、
  定時トリガー化、取り込みフローとの連動は行わない（行う場合は設計を追記して
  Kota の承認を得ること）。

## 4. うまく動かないとき

- `sync-meta の取得に失敗` … Worker が未デプロイか、`D1_WORKER_BASE` が誤り。
- `D1_SYNC_TOKEN 未設定のため実行しない` … プロパティ未設定。手動同期は不要なら何もしなくてよい。
- 「D1同期ステータス タブが無いので追記しない」… 公開シートのタブ名を
  厳密に `D1同期ステータス` にする（既に用意済み・2026-12-31）。

## 5. 元に戻す（ロールバック）

Apps Script で `kg-d1-bridge` ファイルを削除するだけ。kg-core・トリガー・
デプロイ・シートは一切変更していないため、それ以外に戻す作業はない。

## 6. 未決事項（Kota 判断待ち）

- GAS 側に定時監視トリガーを付けるか（現状は Worker cron に任せる前提）。
- D1 ミラーを表示に使い始める時期と、本体（index.html）への組み込み可否。
- Cloudflare デプロイの実施方法（Kota がトークンを渡す／Kota が wrangler を
  実行する／保留）。
