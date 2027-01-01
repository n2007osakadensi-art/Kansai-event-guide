# 本体への「時差置き換え」組み込み設計（2026-12-31・設計のみ／未実装）

Kota 2026-12-31:
「シームレスと柔軟性な更新はスプレッドシートの掲載ままに、後からスプレッドシートを
読んでイベント情報をあとからスプレッドシートより良いサービスに保管して、
そちらを時差でそちらに置き換えて表示する仕組みと無理ですかね？」
→ 可能。2026-12-31 に Cloudflare 側のミラー（Worker＋D1）と、確認用の切り分けPWA
`special/d1tl.html`（D1経由タイムライン・60秒自動で時差置き換え）まで実装済み。
本書は「本体（index.html）に同じことを組み込む」ための設計で、**本体は今のところ無改変**。

## 0. 前提と現状

- 正本は常に Googleスプレッドシート「関西イベントガイド公開データ（試作）」
  `1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw`。投稿・修正はシート経由のまま。
- 現在の本体データ経路（index.html）:
  - gviz JSONP/JSON 取得 → `parseGvizObject()` (~L6010) → イベント配列
  - 軽量先行（events_lite の tq 範囲クエリ）→ details を後追い結合（`mergeDetails()` ~L33030）
  - 起動時表示の本流は `startNetworkLoadInner()` (~L30400) → `applyData()` (~L28666) → `applyDataInner()` (~L28989)
  - キャッシュ（IndexedDB/localStorage）で即時表示 → バックグラウンドで最新化、の二段構え
- 実験基盤（コミット未・Kota確認待ち）:
  - `cloudflare/schema.sql`（D1: events_lite / events_details / __sync_map / sync_meta）
  - `cloudflare/worker.js`（同期＋API）・`cloudflare/wrangler.toml`・`cloudflare/README.md`
  - `special/d1tl.html` + `special/d1tl.webmanifest`（切り分けPWA）

## 1. 目標 / 非目標

目標:
- 起動・再読み込み時に **D1 のコピーを正として表示**し、失敗時は **従来のシート経路へ自動退避**。
- 表示中に D1 の同期が進んだら **丸ごと差し替え**（PWAで実装したのと同じ「時差置き換え」）。
- 変更は **index.html のみ・フラグ無効時は現行動作と完全に同一**。土台の作り替えはしない。
- 本体の版数（`__kgShell` と shell.lock と ?v=）の整合は通常のリリース手順に従う。

非目標:
- シートを書き換る・置き換える（投稿経路・GAS・反映待ちフローは一切触らない）
- SW（pwa-worker.js）の書き換え
- 画像CDNの置き換え（R2退路は別件・Task #1 系）
- エディタ/アカウント/同期まわりの変更

## 2. 設計の骨子（推奨: 方法A）

**方法A（推奨）: 起動時ソース分岐＋入力差し替え**
- 新しい小さな層 `kgStore`（選択）と `kgD1LiteToEvent()`（行→イベントオブジェクト変換）を足すだけ。
- gviz の出力形に合わせようとしない。D1の行（plain JSON）を
  既存の lite イベントオブジェクト（id,title,date,…,startMin,endMin,venue,…,relatedEventIds）へ写す。
  列名は events_lite とほぼ同名なので **1対1の浅いコピー＋型矯正（startMin/endMin=数値化）** で足りる。
- `applyData()` への入力だけ入れ替える。表示・検索・関連イベント・タイムライン・地図などは
  すべて `allEvents` 経由なので、**差し替え点は applyData の入口1か所でよい**。

方法B（不採用）: Worker が gviz互換JSONを返し parseGvizObject をそのまま通す案。
- 変換層はゼロになるが、Worker側で「headers/cols/rows/f/v」まで再現する必要があり、
  実装・テストともに重い。Aを基本にする。

## 3. データフロー（Phase 2組み込み後）

```
起動
 ├─ キャッシュがあれば即 applyData（現行どおり）
 ├─ ?kgstore=d1 or localStorage kg.store==='d1' ? 
 │    ├─ try: Worker /api/lite?from=今日&days=kgLiteDays||...  →  kgD1LiteToEvent[]
 │    │      成功時: applyData(配列, now, false, true)（lite扱い）
 │    └─ catch/欠損/空: 従来の startNetworkLoad() へ退避（トースト「シートから読み込みます」）
 └─ 編集中・反映待ち・kgLoadBusy 中は差し替え保留
```

details（出演者・主催者）は従来どおり `mergeDetails()` 経由で後追い結合する。
D1側にも `/api/details?id=NNN` と日次同期があるが、Phase 2では使わない
（フォロー/推しの判定精度は現行の details 後追いと同等でよい）。Phase 3以降で検討。

## 4. 時差置き換え（PWAで実装済みの移植）

`special/d1tl.html` の `checkForUpdate()` を本体の起動後初期化へ移植する:

```js
/* 60秒ごと（非表示中は停止）に /api/sync-meta の last_run を確認し、
   現在のデータの syncedAt より新しければ D1 から読み直して applyData()。
   編集中・反映待ち中・kgLoadBusy 中は次回へ持ち越す。 */
setInterval(kgStoreCheckForUpdate, 60000); /* visibilitychange 連動は同一に */
```

- 差し替え直後は必ず `render()`／`tlRefreshIfOpen()`／開いているモーダルの内容更新を行う。
  PWA版は全面再描画だけで済むが、本体では **入力欄・スクロール位置・選択状態の保持**が要る。
  `applyData()` が既存の再描画系（render・kgRelIdxCache 再構築）を適切に呼ぶかを実装時に確認する。
- 差し替え時のトースト: 「新しい掲載を反映しました」(PWAと同じ文言)。

## 5. 変更点の地図（見込み・index.htmlのみ・無効フラグ時は完全同一動作）

| 箇所 (2026-12-31時点・編集セッションで再確認する) | 変更 |
|---|---|
| `SHEET_BASE`/`kgSheetRange` 付近 (~L5770) | 触らない |
| `parseGvizObject` (~L6010) | 触らない（D1経路では通らない） |
| `startNetworkLoadInner` lite先行 (~L30400-30500) | 先頭で `if (kgStoreIsD1()) return kgD1FirstLoad(background);` を追加 |
| 新規 `kgStoreIsD1()` / `kgD1FirstLoad()` / `kgD1LiteToEvent()` | +120行程度 |
| 起動後初期化（`load()` 成功系の末尾） | `kgStoreStartAutoSwap()` を追加（+40行） |
| 設定画面「読み込み」節 | `kg.store` の選択を1行追加（任意・Phase 2b） |

フラグ: `?kgstore=d1` で一度開くと localStorage `kg.store='d1'` を保存、`?kgstore=sheet` で戻す。
ゲート: D1応答が `ok:true` かつ `count>=0`（欠損時0件も退避と区別できるよう `syncedAt` 必須）。
タイムアウト: 4秒で退避。

## 6. リスクと対策

- **D1とgvizの値のズレ**（日付型/数値型/空文字）: `cellText`相当の矯正を `kgD1LiteToEvent()` に集約し、
  実データ（13,817件）で snapshot テストを取る。`startMin/endMin` は NaN を 99999 へ。
- **反映待ち・編集中の上書き事故**: 差し替えは `kgLoadBusy`・反映待ち・モーダル開放中は保留。
  D1読み直し→applyData は「空配列で上書きしない」ガードを必須（PWAの load() と同じ）。
- **SW キャッシュ**: 本設計は SW を触らない。D1取得は `cache: 'no-store'` で統一し、
  pwa-worker.js の NetworkFirst に乗せない。
- **無料枠**: /api/lite は K/B ops 換算で極めて軽微（1万件未満）。cron 48回＋閲覧分のみ。
  details の日次同期は窓内 id のOR連結fetch（250件/chunk）。D1 書き込みは差分のみ。
- **時刻ずれ**: D1の `last_run` は ISO(UTC)。端末時計ずれでは誤判定しないよう、
  比較は Date.parse、不正値は差し替えしない（PWA実装と同じ）。
- **CORS**: ALLOWED_ORIGIN を本番URL（https://n2007osakadensi-art.github.io）に絞るか要検討。
- **再現性**: Phase 2 導入後も `?kgstore=sheet`（既定）では1バイトも動作が変わらないことを、
  既存テスト（node test）とスモークで担保する。テストの閾値・条件は上げない・緩めない。

## 7. 検証計画（Phase 2）

1. `wrangler dev --local` + ローカルD1へ実シート由来のデータを同期（手動 /sync）し、
   本体を `?kgstore=d1` で起動 → キャッシュあり/なし・details結合・検索・関連イベント・タイムラインを確認。
2. D1 Worker を停止した状態で起動 → シート経路へ退避することを確認（トーストが出る）。
3. シートに1件修正 → lite の /api/lite に現れるまで30分以内であること、
   60秒後に画面が差し替わることを確認。
4. test スイートは既知FAIL集合（v1399/1401由来の歴史的版数系など）が増減しないことだけ確認。
   FAILを消すためのテスト改変は行わない。
5. 実機（iOS/Android）でホーム画面追加→起動→60秒後の差し替え挙動を確認。

## 8. Kota 判断事項（未解決）

1. Cloudflare デプロイの実行方法（代行希望=2026-12-31。APIトークンとAccount IDが必要。
   R2 を有効化する場合は R2 の checkout も必要）
2. Phase 2（本体組み込み）の実施可否・タイミング（本体土台に触る最初の step）
3. 公開版数の扱い（本体組み込み時は通常の v-bump 手順。`__kgShell`/shell.lock/?v= の3点整合）
4. CORS を `*` のままにするか本番ドメインへ絞るか
5. R2 スナップショットを本当に有効化するか（現状バインディングはコメントアウトのまま）

---

## 付録A. タイムライン専用の読み込み不具合対策（Kota 2026-12-31 指示）

「手始めにタイムラインのイベント読み込みだけを仕組み変えるつもりでいます。
だからまた、ここだけタイムラインで読み込み不具合が起きないような対策も必要なわけです。」

現在の本体タイムラインで、これまで報告・観測された症状（2026-12-29〜30 Kota報告）と、
新仕組み側の対策の対応表。

| 症状・原因（既知） | 新仕組みでの対策 |
|---|---|
| JSONPが広告ブロッカー・拡張機能に遮断／CORSで失敗 → 一覧もタイムラインも空 | D1取得は **CORS付きplain fetch・`cache:'no-store'`・JSONP不使用**。拡張機能の巻き添えを受けない |
| tq 範囲クエリ（`kgStageQuery`）の構文依存・条件式エラー | D1はSQL＋インデックス（date/category/prefecture）で取得。プレーンなパラメータ束縛のみ |
| detailsState が pending/none のまま固まる（フォロー/推し/検索で永久スピナー） | 既存の watchdog（2026-12-30）をそのまま残しつつ、詳細は details 後追いを維持。タイムライン専用には **上限60sで「読めた範囲で表示」へ確定**（kgDetailsWatchFire と同等挙動） |
| 軽量版（kgLiteMode）の期間外公演が無い＝「フォロー死亡」に見える | 新仕組みでは日数指定（?days=）で同じ挙動を踏襲するが、状態表示に「軽量版・直近N日分です」を必ず併記（tlStateBlock と同じ案内を維持） |
| キャッシュ毒入り／初回に古いデータ | 起動時キャッシュ即時表示＋**60秒後の自動差し替え**（PWA実装済み）。壊れた応答は `syncedAt` が無ければ差し替えしない |
| 取得0件の偽陰性（同期停止・権限失効）| **空0件でも syncedAt が無効ならシート経路へ自動退避**。「イベントが無い」と「取得に失敗した」を混同しない |
| タイムアウト未設定で接続ハング | D1取得は4sでabort→1回retry(2s/6s)→失敗でシート退避。無限スピナーを残さない |
| SW（pwa-worker）が古いAPI応答をキャッシュ | D1取得はno-store。SWのprecache・runtime cacheともに触らない |
| 複数タブ/画面が毎回フル取得で重複負荷 | PWA実装どおり **60s間隔・非表示中停止・変わった時だけ再取得**（/api/sync-metaの last_run 比較）。将来 localStorage でタブ間の最終確認時刻を共有して更に間引く余地あり |
| 差し替えで表示内容・選択状態が飛ぶ | 本体組込時は差し替え直後に render()＋tlRefreshIfOpen() を呼び、スクロール位置・入力・選択を保持。PWA版はシンプルに全面再描画 |
| 「再読み込み」が手動のみの端末で詰む | 状態バーに「最終同期 MM/DD HH:mm・N件」を常時表示（PWA実装済み）。異常時はトースト＋本体の既存「今すぐ再取得」経路をそのまま利用 |
| 反映待ち・編集との競合 | kgLoadBusy・反映待ち・モーダル開放中は差し替え保留（§5参照） |

原則（タイムラインに限らない）:
1. **読めたデータだけで表示する**（空でも失敗でも画面を壊さない）
2. **正本は常にシート**（D1はコピー）— 差し替えは「新しいほど正しい」比較でのみ行う
3. **失敗したら黙ってシートへ**（ユーザーに技術的事情を見せない・トーストまで）
4. **見える化**（最終同期時刻・件数・エラー有無を小さく常時表示）

未決（付録Aで新たに生まれた論点）:
- 本体タイムラインで D1 の60s自動差し替えを有効にするフラグの既定（?kgstore=d1 明示か、kgpwa=timeline相当のみか）
- 差し替えをスキップする具体条件（編集中判定と反映待ち判定の組合せ）の実装時確定
