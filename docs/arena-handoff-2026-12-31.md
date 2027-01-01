# 別チャット／他AI 引き継ぎ指示書（2026-12-31・Arena AI）

> この文書は、関西イベントガイドの作業を **別のArena AIチャットやGemini等の外部AI** が引き継いで安全に進めるための一次情報。
> 読み手が読んでほしいのは「今どうなっているか」「何をしてよいか」「何を触ってはいけないか」の3点と、Kota本人しかできない操作の切り分け。
> 内容は2026-12-31 実測時点。**未検証のものを完了と報告しないこと。**

## 0. 使い方

- リポジトリ／zipを読めるAI（Arena AI）: `AGENTS.md` → `AI-WORKLOG.md` 最新行 → `AI-HANDOVER.md` → この文書 の順に読む。
- リポジトリを直接読めないAI（Gemini等）: この文書と、Kota から渡される該当ファイル（例: イベント情報を作る場合は `guide-docs/external-ai-submission.md`）だけに基づくこと。記憶から「一般的な手順」を持ち出して手順を捏造しない。

## 1. 現在の実測（2026-12-31・Arena AI ローカル検証時点）

- **公開中のサイト = V1399**（`origin/main`）。版数整合は `python3 tools/prepublish_check.py` で v1401（ローカルbranch）側を確認済み。
- **ローカルbranch `arena-v1386` = V1401**。`origin/main` より 21+ コミット先行、逆方向差分は 0（fast-forward 可能）。**push は未実行**。コミット例: `774cf927`（D1ミラー実験一式）、`16d4db5b`（D1ローカル実測記録）、`c11b38bf`（画像容量対策の指示記録＋貼り替え手順）。
- `test_v592`: **2352 passed / 76 failed**（すべて「歴史的版数系」＝既知のまま・新規0）。`PARSE OK`。PWA faces OK。
- `functional smoke`: **FAIL(32)**＝manifest-stale（manifest lastVerifiedVersion=v1368→1401 は監査後の更新手順のため据え置き）＋ test_v592既知76。なお store-package の stale マッピング1件は 2026-12-31 に改名テストへ追随して修正済み。
- `stability gate`: **FAIL**（`budget-stale`＝budget が v1274 で更新されていない、bytes/counts over budget、`image ownership` 6>4、`image-original` 634>590 など）。budget・manifest は**監査を通さずに上げない**（Kota判断）。
- `tools/prepublish_check.py` の結論は **「公開しないこと」**。公開には (a) 既知FAILを許容するKotaの明示判断、または (b) 監査を経た budget/manifest 更新、が必要。
- GAS 本番: kg-core **2026-12-28c**（デプロイ158 相当）。**貼り替え待ち**: `kg-core-2026-12-31a.gs`（28d＋画像保存先GitHub化）。詳細手順は `docs/gas-31a-image-apply.md`。
- **D1 ミラー実験**: ローカルMiniflareで公開gviz→ローカルD1の同期を実測済み（events_lite 7451件・details 7451件・再実行で upserted 0・`/api/lite` `/api/details` 応答OK）。**本番Cloudflareは未デプロイ**。D1ブリッジ `apps-script/kg-d1-bridge-2026-12-31.gs` も**未貼り替え**（`D1_SYNC_TOKEN` `D1_WORKER_BASE` 設定＋`kgD1BridgeStatus` 実行が必要）。
- **画像**: Notion・Google Drive に保存済みの画像URL・ファイルは**そのまま表示継続**（Kota指示 2026-12-31）。**これからの新規保存だけ GitHub**（`Kansai-event-guide-images-2` `-3`・jsDelivr 配信・`images/` 直下）へ。一括移行（`kgMigrateApply`）は未実行・実行しない。
- **D1 or 旧シート直読みのどちらも残しておく**（Kota指示 2026-12-31・保険とバックアップ）。急な切り替えはしない。**本体 index.html は無改変**方針を維持。

## 1b. 権限の切り分け（GitHub／スプレッドシート／Drive／GAS・Cloudflare・2026-12-31 実測）

軸を4つに分けて考える。(a) GitHubの**読み** (b) GitHubへの**push・公開** (c) スプレッドシートの**読み書き** (d) GAS/Cloudflare（ブラウザでしか行えない設定作業）。

| 環境 | (a) GitHub 読み | (b) push・公開 | (c) 公開シート（公開データ試作） | (c) 非公開ノート（Kota専用） | Drive（画像・ファイル） | (d) GAS貼り替え | Cloudflare |
|---|---|---|---|---|---|---|---|
| このセッション（Arena AI・repoあり） | ○（`arena-v1386` を参照） | **×**（git認証なし） | 読み/書き可（接続済み） | **読み/書き可（接続済み）** | 読み可（**画像は触らない**） | × | × |
| 別Arena AI（repo共有あり） | ○（Kotaが共有した時のみ） | ×（Kota承認＋認証が必要） | 接続セッション次第 | 接続セッション次第（IDを渡した範囲のみ） | 接続次第（画像は触らない） | × | × |
| Gemini等（GitHubなし） | ×（zipと文書のみ） | × | GeminiにSheets接続があれば可（原則読み取り） | 同上（Kotaが渡した分だけ） | 接続次第（画像は触らない） | × | × |
| Kota本人（ブラウザ） | ○ | ○ | ○ | ○ | ○ | ○ | ○ |

実測の補足（このセッション・2026-12-31）:

- 公開シート（公開データ試作）のメタデータ取得可。タブ一覧・D1同期ステータスも確認できる。
- 非公開ノート（引き継ぎノート・Kota専用）も**このセッションの接続済みGoogleアカウントから閲覧・更新できる**ことを確認した（= このチャットを使える人／そのアカウントに繋がるツールは中身を見られる）。ID/URLを公開リポジトリ・公開文書・zipに含めないこと。この文書自身にもIDは書かない。
- 公開シートの**読み取り自体は認証なしで誰でも可能**（サイトがgvizで読んでいるのと同じ）。書き込みだけがGoogleアカウントの認証を要する。

運用ルール:

1. 「シートを触れる」＝「自由に書いてよい」ではない。公開シートへの書き込みは原則「読み取り＋調査」まで。書き込みは Kota の明示指示があるときだけ。
2. 公開シートの `D1同期ステータス` タブは **AIが手で書かない**（GASブリッジ `kg-d1-bridge-2026-12-31.gs` が追記する）。
3. 非公開ノートのIDを渡された環境は、そのIDをどこにも転記しない（チャット・コミット・文書・zip含む）。
4. GitHubに触れない環境へ依頼するときは、依頼文に必ず添える:
   「pushしない／公開しない／シートを書き換えない／stability budget と manifest の verifiedVersion・lastVerifiedVersion を上げない／完了報告は実測後」。
5. GitHubに触れる環境でも同じ。zipは「読み物」であって書き込み権限ではない。
6. シートは正本。GitHub（コード・文書）と食い違ったら、まずシート実物を確認し、削除・書き換えはKota判断に倒す。
7. Driveに保存済みの画像（Notion/DriveのURLを含む）は表示を継続する。触らない。容量対策は新規保存分（GitHub/jsDelivr）だけ。

## 2. Kota 本人しかできない操作（AIは実行できず、手順の提示だけ）

1. `git push`（この環境には認証情報がなく `git push --dry-run` すら失敗する。→ Kota の端末で `git push origin arena-v1386:main`。force不要・fast-forward）
2. 公開の可否判断（prepublish ゲートの既知FAIL許容 or 監査）
3. GAS プロジェクトへの貼り替え（`kg-core-2026-12-31a.gs`）とデプロイの「新バージョン」化（新規デプロイは作らない）→ `docs/gas-31a-image-apply.md`
4. `GITHUB_TOKEN`（fine-grained PAT・Contents read/write）の発行と `GITHUB_IMAGE_REPOS=n2007osakadensi-art/Kansai-event-guide-images-2,n2007osakadensi-art/Kansai-event-guide-images-3` のスクリプトプロパティ設定
5. Cloudflare アカウントでの `wrangler d1 create`・`wrangler deploy`・`wrangler secret put SYNC_TOKEN`・GAS `kg-d1-bridge` 貼り替え・D1同期ステータスタブ運用
6. `kgMigrateApply`（一括画像移行）— 今は実行しない。`kgMigrateDryRun()` のみ観察可。

## 3. 他AIがやってよいこと／やってはいけないこと

### やってよい
- 質問への回答（未確認は「未確認」と答える。存在しないタブ・関数・URLをでっち上げない）
- シートの読み取り・棚卸し・欠落調査（書き込み前にKota承認を取る）
- イベント情報の提出（外部AIは `guide-docs/external-ai-submission.md` の形式のみ。会場未登録は掲載を止めない方向の新ルールに従う）
- docs / AGENTS.md / AI-WORKLOG.md への事実の追記（日付・数値は実測のみ）
- テスト・check の実行と結果の記録（完了報告は実測後にのみ）

### やってはいけない
- **本体 index.html の改変**（Kota承認があるときだけ）
- **画像URLの書き換え・Driveファイルの削除**（`kgMigrateApply` 含む）
- **stability budget / functional-smoke manifest の verifiedVersion・lastVerifiedVersion の引き上げ**（監査後の手順なしに）
- **push / 公開 / デプロイ / 本番GASの貼り替え**
- **版バンプ**（`__kgShell` 系）を勝手に上げる
- **公開シートの内容変更**（`D1同期ステータス` タブ以外）
- **非公開の引き継ぎノート（シート）のID/URLを公開リポジトリ・コミット・共通文書に書く**
- `~/Kansai-event-guide`（ホーム直下・v1334頃の古いclone）から push・ビルド・配布しない。正しい作業場所は作業用リポジトリ（このリポジトリ）またはそこからのzip。

## 4. 役割分担（AGENTS.md と整合）

- 掲載データ・シート編集 = Kota（＋許可したAI）
- 外部AI（Gemini等）= イベント情報の収集・提出まで。サイト改変・公開・GAS操作はしない
- Arena AI（別チャット含む）= 実装・修正・検証・文書。公開はKota承認制
- 画像 = 新規は GitHub（jsDelivr）。保存済みは触らない
- D1 ミラー = 実験中。旧シート直読みを残したまま、D1→切替はKota判断

## 5. zip とファイルの対応（2026-12-31 作成）

- `kansai-event-guide-gas-2026-12-31.zip` … GAS貼り替えキット（`kg-core-2026-12-31a.gs` / `apps-script/kg-d1-bridge-2026-12-31.gs` / `docs/gas-31a-image-apply.md` / `docs/gas-d1-bridge-apply.md`）
- `Kansai-event-guide-v1401-update.zip` … `origin/main(V1399)..arena-v1386` の全差分（本体・PWA・docs・ツール・テスト・GAS・ワークフロー）。**公開用の更新zip。** 中には非公開ノートIDは含まれない
- 既存の `Kansai-event-guide-v1401-storage-distribution.zip` は画像分散化の小さなzip（旧・参考）

## 6. 問題が起きたとき

- 引き継ぎは `AI-WORKLOG.md` の「切り替え引き継ぎ」節の型に従う（AI-HANDOVER.md §10）。
- 「課題が出たので直す」の前に、まず事実（版数・URL・エラー行・実測）を書き出す。推測で完了報告しない。
- 破損・上書き事故は `guide-docs/portability-and-long-term-integrity.md` とバックアップ（「画像バックアップ_20261231」タブ等）を参照。
