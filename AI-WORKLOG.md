# AI-WORKLOG.md — 作業宣言と完了記録（1行1作業）

複数AIが並行して更新するための作業宣言の置き場所。
同じ調査・同じファイル・同じキューを重複して触らないために使う。
入口は `AGENTS.md`、手順は `AI-HANDOVER.md` §6・§9。

## 書き方

- 作業開始前に「進行中」へ1行追加する。対象が既存行と重なったら、
  担当を分けるか監査レーンに回る。
- 終わったら同じ行を「完了」へ移し、結果・版数・未検証を追記する。
- 長い記録は OPERATIONS.md や作業記録ファイルへ書き、ここは1行に保つ。
- 採用しなかった案も、理由つきで完了行に残す（代替案になる）。

形式: `日付 | 担当AI | レーン | 対象（ファイル/キュー/機能） | 土台版数 | 状態・結果`

担当の前提（Kota、2026-12-27）: Muse と Arena AI は総合担当
（実装・監査・UI/UX・GAS・掲載まで全般）。スプレッドシートの読み書きしか
できないAIは、イベント調査と掲載（外部AI入力への提出）専任で、提出ルールは
AI-HANDOVER.md §6.0 と `guide-docs/external-ai-submission.md` に従う。
総合担当同士でも同じファイル・同じキューは同時に触らない。

## 進行中

| 日付 | 担当 | レーン | 対象 | 土台 | 状態 |
|---|---|---|---|---|---|
| 2026-12-31 | Arena AI | 保守・画像容量（Kota指示） | 画像保存先を新規のみ GitHub（jsDelivr）へ、既存（Notion/Drive）はそのまま表示継続。AGENTS.md追記2・`docs/gas-31a-image-apply.md`（貼り替え手順・GITHUB_TOKEN・デプロイは新バージョン・一括移行は実行しない）新規。functional-smoke-manifest の store-package マッピングを改名テストへ追随（FAIL 33→32）。別チャット／Gemini向け指示書 `docs/arena-handoff-2026-12-31.md` を作成（実測・禁止事項・Kota本人操作の切り分け・zip対応表）。zip 2本を作成：`kansai-event-guide-gas-2026-12-31.zip`（GAS貼り替えキット：kg-core-2026-12-31a.gs／kg-d1-bridge／貼り替え手順2件）、`Kansai-event-guide-v1401-update.zip`（origin/main V1399 → arena-v1386 の全差分＝公開用）。あわせて `~/Kansai-event-guide`（v1334頃の古いclone）は使用禁止として指示書に明記。ローカル実測（git push不可・認証なし）: prepublish v1401＝test 2352 passed/76 failed（歴史的版数系のみ・新規0）、functional smoke は manifest-stale＋既知76のみ残、stability gate は budget v1274 stale＋bytes/counts over 等＝監査/更新はKota判断（budgetは触らない）。GAS貼り替え・GITHUB_TOKEN発行・push/publishはKota待ち | v1401（arena-v1386） | 作業完了（やれる範囲）。push/publish不可（git認証なし）。一括移行は未実行。GAS貼り替え後の実測で完了報告 |
| 2026-12-31 | Arena AI | 実験・切り分けPWA | Cloudflare D1/R2 ミラー実験（シート→Worker同期：lite 30分毎差分＋details 1日1回00:07。表示用API /api/lite・/api/details。切り分けPWA special/d1tl.html＝D1経由タイムライン＋60秒自動の時差置き換え。Kota 2026-12-31「本体、土台は今のところそのまま」）。本体 index.html 無改変。設計のみ docs/d1-delayed-swap-design.md。Kotaは「デプロイ代行」希望（2026-12-31）。追加分（2026-12-31 追記）: ①公開シートの旧 `引き継ぎノート` タブは削除し、Kota専用の非公開ノートへ移行（公開シートには `D1同期ステータス` タブのみ）②AGENTS.md にGitHub非到達AI向け導線追記 ③`apps-script/kg-d1-bridge-2026-12-31.gs`＝GAS貼り替え用D1連携ブリッジ（新規ファイルとして貼るだけ・既存kg-core関数は呼ばない・既定は読み取り専用。Kota貼り替え待ち） | v1401（arena-v1386 HEAD 774cf927） | 実装・node --check/gviz検証済み。ローカルMiniflareで公開gviz→ローカルD1の同期を実測（events_lite 7451件・details 7451件・2回目は0 upsert・API/検索/詳細取得OK）。未デプロイ。Cloudflare認証（APIトークン）待ち。push・公開はKota承認待ち。GAS貼り替え・非公開ノートの運用開始はKota確認待ち |
| 2026-12-29 | Muse | 実装・発見性 | デザイン不変の最小差分: ?q=検索ディープリンク（外部/SNS/検索エンジンから検索済み一覧へ直接到達、JSON-LD SearchActionと対）＋OGP locale/Twitterメタ補完、プロフィール共有文に次回公演1行（index.htmlのみ、ボタン・画面追加なし） | v1380公開 | v1382公開手続き中。test 2281 passed/76 failed（v1380土台とFAIL集合同一・歴史的版数系）、smoke manifest-stale＋既知、stability既存19（renderCalls増加なし）。実機未検証 |
| 2026-12-29 | Muse | ドキュメント | 対策指示へ仮表示・反映待ち改善（v1380 verifiedOnSheet即時除去・墓標同期）と項目別隔離・詳細画像不備なし掲載手順を反映し、外部AI指示・引き継ぎ・AGENTS/AI-HANDOVER/guide-docsの古い版数をv1380/GAS28cへ更新（シェル不触・公開なし） | v1380 / GAS 28c | 完了（文書のみ。v1380実機未検証は各文書に明記） |
| 2026-12-29 | Muse | 実装 | 軽量版トップは軽量版のまま（詳細/絞り込み/ランチャー/設定は本体）＋イベント読み込み障害対策（tq範囲指定・停滞短縮） | v1368 | 公開手続き中。test 2346/既知1、smoke既知のみ、stability既存19。実機未検証 |
| 2026-12-29 | Muse | 実装 | 全PWA（軽量版/タイムライン/特集）のイベント読み込み・バージョンアップ・ログイン/同期継続（kgpwa印で子画面扱い解除、更新時URL保持、シェル precache） | v1366 | 公開手続き中。test 2344/既知1、smoke既知のみ、stability既存19。実機未検証 |
| 2026-12-29 | Muse | 実装 | 軽量版PWAを本体土台へ統一（詳細・絞り込み/こだわり・ランチャー・設定は本体そのまま、読み込む期間だけ軽量版設定。PCのみ本体へ戻るボタン） | v1365 | 公開手続き中。test 2340/既知1、smoke既知のみ、stability既存19。実機未検証 |
| 2026-12-29 | Muse | 実装 | ゲーム機・ソフト発想の端末負担（スクロールかくつき対策: 表示中カードDOM再利用・分割描画12件化と配線範囲限定・画像先読み、S2 martシャード読み替え管理者試験＋古い/壊れたら現行パス退避） | v1351公開 | v1353公開手続き中。test 2309 passed/既知1、smoke manifest-stale+既知、stability既存19。実機未検証 |
| 2026-12-29 | Muse | 実装 | QR表示中のランチャー非表示＋ランチャーからイベントQR即時表示＋QR画像保存/共有＋スマホショートカット用URL/設定（QR画面のデザイン選択は設定機能のみのまま） | v1341 | 公開予定。prepublish既知FAILのみ。実機未検証 |
| 2026-12-29 | Muse | 実装 | QRデザイン選択の置き場所修正（Kota指摘: 設定は設定機能のこと。QR画面内の表示切替・デザイン・色のボタン群を削除し表示のみに。選択は設定›表示›イベントQRのデザインのみ、保存済み選択は維持） | v1339 | v1340公開手続き中。test 2275 passed/既知1、stability既存18。実機・公開Pages新版表示未検証 |
| 2026-12-29 | Muse | 実装 | v1338へ更新できない指摘対応（公開側worker/shell.lock/headはv1338実測。新版通知が2.2秒トーストのみで押せなかったため、自動再読み込みなしのまま押せる更新バナー「更新する」＋✕を追加。タップはkgForceUpdate） | v1338 | v1339公開済み（small 7f0174d8／index 0cb1e967）。test 2275 passed/既知1、stability既存18。実機・公開Pages新版表示未検証 |
| 2026-12-29 | Muse | 実装 | QRデザイン追加（画像ポスター／海外フェス風／航空券風、既存候補維持、QR画面に設定›表示›イベントQRのデザイン導線明記、設定検索語追加、画像なし代替表示） | v1336 | v1338公開済み（small 8fca6ce5／index e041d46c）。実機・公開Pages新版表示未検証 |
| 2026-12-29 | Muse | 実装 | QRデザイン候補（大QR／半券／ウォレット／紙チケット＋QRのみ、QR画面と設定›表示で選択、参照元名はUIに出さない） | v1335 | v1336公開済み（small c271d224／index 53125327）。実機・公開Pages新版表示未検証 |
| 2026-12-29 | Muse | 実装 | 取得済み2,684件停止修正（アーカイブ詳細4並行＋進捗監視120秒＋lite先行表示＋未知3,000件超は全件詳細分割取得＋詳細欠け完了を控え保存しない＋進捗中の取得を世代交代で殺さない） | v1331 | v1332公開手続き中。実機未検証 |
| 2026-12-29 | Muse | 実装 | 反映待ち滞留・仮表示解消（判定の空欄保持/再ホスト画像/仮ID結び直し、仮表示は変更項目だけ、自動再送は受付済み・ログイン必須を除外、外部AI仮表示の月別タブ＋[上書き]重ね＋専用列。未達5件を外部AI入力へ実提出） | v1329 | v1331公開（小05214e7a・index b529f335）。実測31件シミュレーションで24件反映済み判定・残7件中5件は実提出してシート読み戻し反映確認（月別2件は項目反映済み・処理状況欄は空白のまま）。test 2257 passed/既知2（ttNow時刻境界・artists閾値）、smoke manifest-stale＋既知、stability既存18。Kota実機で反映待ちが消えるか未検証 |
| 2026-12-29 | Muse | 実装・監査 | チケット販売ページリンク差し違え対策強化（一覧/検索/会場・トップURL除外、editor/Wiki候補ガード、GAS 28c所有者隔離[チケット所有確認]・過去公演所有照合、tools/ticket_link_audit.py、既存将来分強疑い14URL検出） | v1329 | 公開済み（GAS 28c貼り替えは未実施・Kota作業、実機未検証） |
| 2026-12-28 | Muse | 実装 | チェック管理（非公開）不具合修正（検索欄保持でIME繰り返し防止・変換ガード付きライブ検索・正規化/読み照合、メモ履歴のアカウント同期 chkhist、台帳60秒再取得、DB詳細チェック管理をタブ外へ） | v1323 | v1324公開手続き中。test 2229 passed/既知1、smoke manifest-stale+既知、stability既存18。実機未検証 |
| 2026-12-28 | Muse | 実装 | 各所カレンダーに日程で検索（メイン・タイムライン内・アーティストDB・公演・日程切替/NMB。日付指定でその日へ移動・選択、公演/出演が無い日は明示、今日ボタン付き） | v1322 | v1323公開手続き中。test 2225 passed/既知1。実機未検証 |
| 2026-12-28 | Muse | 実装 | アーティスト・会場DBの絞り込みメニューをデフォルトで閉じる（見出し1行に折りたたみ、選択中条件を見出しに表示、アーティスト／会場切替で閉じ直し、スマホはチップ横スワイプ1行） | v1321 | v1322公開手続き中。test 2222 passed/既知1、smoke manifest-stale+既知、stability既存18。実機未検証 |
| 2026-12-28 | Muse | 実装 | スマホのアーティスト表示統一（検索の対象カード「プロフィールを開く」はスマホ幅699px以下でDB詳細 openDirDetail へ。カレンダー等DBと同じ情報。PCは従来のプロフィールシート） | v1320 | v1321公開手続き中。test 2220 passed/既知1。実機未検証 |
| 2026-12-28 | Muse | 実装 | こだわり検索の設定（設定でよく使うこだわり条件を1つ選び、絞り込み行にワンタップのトグルボタンを出す。デフォルトは未設定＝今のまま。prefs.kodQuick、selKodawariと連動） | v1319 | v1320公開（未公開だったv1319詳細前面修正を同梱）。test 2219 passed/既知1、smoke manifest-stale+既知、stability既存18。実機未検証 |
| 2026-12-28 | Muse | 実装 | 詳細がシート裏で開く不具合（profSheet z180>詳細z165/prof-above160、LPはシート裏の通常画面に描画）。開いているシート最大z+1へ詳細を置く kgBringDetailFront、シート表示中はLPでなくモーダル | v1318 | v1319公開手続き中。test 2217 passed/既知1。実機未検証 |
| 2026-12-28 | Muse | 実装 | こだわり条件パネル追加（既存絞り込みは残し、エリア/ジャンル/開催日/予算/こだわり16条件/並び替えをチェックボックス＋件数で選ぶ別入口。状態は既存と共有、selKodawari新設）＋未公開v1317同梱 | v1317 | v1318公開手続き中。test 2215 passed/既知1。実機未検証 |
| 2026-12-28 | Muse | 実装 | 検索「もっと見る」で開いた分が裏の再描画で閉じる不具合（条件同一時は開いた件数保持・分割埋め・スクロール復元） | v1315 | v1316公開手続き中。実機未検証 |
| 2026-12-28 | Muse | 基盤・可搬性 | 長期差し違え/差し戻し対策と移行可能性（tools/portable_snapshot.py export/verify/compare、guide-docs/portability-and-long-term-integrity.md、実輸出45タブ13,416件・墓標ID現存16件検出） | v1315 | アプリ変更なし・版数据え置き。合成テストで縮小/墓標なし消失/項目消失/ID同一性変化を検出。実機対象外 |
| 2026-12-28 | Muse | 実装 | 手動更新とAI作業の同時進行対策（修正保存は変更項目だけ送信 keStripUnchanged・AI提出は変更列だけのルール明記） | v1314 | v1315公開手続き中。test 2209 passed/既知1、functional smoke manifest-stale+既知、stability既存。実機未検証 |
| 2026-12-28 | Muse | 実装 | 画像・詳細修正の端末間ずれ対策（events_images→imageUrl同期・アーカイブ控え24時間→60分・一覧行変化IDの詳細再取得・詳細オープン時個別再取得常時化）id11061シート画像は正しいAWARDフライヤーで差し戻しなし | v1312 | v1313公開手続き中。test 2200 passed/既知1、functional smoke manifest-stale+既知、stability既存17。実機未検証 |
| 2026-12-28 | Muse | 実装 | キャッシュ・差し戻し総合対策（未来時刻で再取得が止まる経路、アーカイブ詳細の部分取得で詳細が消える経路、空欄復活、仮掲載の無期限重ね、反映待ち競合の仮表示・自動再送、編集送信前の競合確認） | v1313 | v1314公開手続き中。test 2208 passed/既知1、functional smoke manifest-stale+既知、stability既存17。実機未検証 |
| 2026-12-28 | Muse | 実装 | PWAヘッダーstandalone非表示・ストアから専用ページ直接インストール導線復旧・特集ページPWA設定（special/curated.html） | v1305 | v1306公開・v1307で特集ごとの専用manifest明確化。test 2184 passed/既知1、stability既存17。実機未検証 |
| 2026-12-28 | Muse | 実装 | タイムラインPWA起動遅延・ヘッダー残留修正（special/timeline.html・kgpanel=timeline先行表示・ストア枠） | v1304 | v1305公開手続き中。test 2179 passed/既知1、stability既存17。実機未検証 |
| 2026-12-28 | Muse | 同期ガード・復旧 | 巻き戻りループ対策（reverse_sync収束検証・衝突シート優先・events_images保護/上限撤廃・loss guard保護置換拒否）＋id14090/5290/12673復旧 | v1302 / GAS 27d | 同期スクリプト側のみ、アプリ/GAS変更なし。合成テスト新規ALL PASS・既存7件ALL PASS（test_sync_timeoutは既存失敗）。復旧3件は外部AI提出00:26処理＋読み戻し済み。12681-12692/14105-14116正ID裁定・id12673/13824統合・base-versionは未了。実機未検証 |
| 2026-12-27 | Muse | 実装 | タイムライン独立PWA試作（special/timeline.html＋専用manifest＋アイコン、ストアPWA一覧枠） | v1301 | 公開手続き中。iOS/Android実機インストール未検証 |

## 完了（直近）

| 日付 | 担当 | レーン | 対象 | 土台 | 結果 |
|---|---|---|---|---|---|
| 2026-12-30 | Arena | 実装 | v1387: Kota指摘「軽量版でイベントの読み込む期間の設定機能がなくってて期間が固定されちゃってました」への対応。実測では 設定 › 読み込み の期間ボタン（7日／14日／30日／3ヶ月・v1365から存在）は実際に効くことも確認済み（直近30日保存→リロード→バッジ「軽量版｜この先30日」→選択中移動・ページエラーなし）。真因は**設定の検索（SETTINGS_INDEX）にこの項目が無く**「軽量版」「期間」で引けず発見できなかったこと＋見出しが無所属っぽく目立たないこと。対応＝SETTINGS_INDEXへ「軽量版で読み込む期間」を追加（kw: 軽量版/軽量/PWA/ライト/期間/読み込む/直近/7日/14日/30日/3ヶ月/軽く）＋見出しに現在値を明記（例: 現在：直近14日・期間ボタンは設定 › 読み込み） | v1387 | 実装完了（bump_shell v1386→v1387 contenthash 43be3f9e7aad…）。test 2285 passed/76 failed＝既知のみ（新規0）。static_checks ALL PASS／browser_smoke ALL PASS（8766）／headlessで設定検索ヒット→ジャンプflash確認・見出しに現在値表示・ページエラーなし |
| 2026-12-30 | Arena | 実装 | 「未反映・仮表示」「反映待ちを確認」の滞留を根本対応。経緯＝他系統が画像再ホスト判定（全枚差し替えで提出URLが全て外部・シート側が全て保全先なら反映済み／基準は imageUrl からも取る。editor.js 側の同趣旨判定あり）を b163eaba（index）/4f795da2（small）に実装したが、GitHub Webアップロードの 84f93242「Add files via upload」で **index.html 側の判定だけが撤去**（pendImageOk の hostedRe ブロック・kgSaveEditPending の baselineImageUrls を現在のシート画像から取る fallback）され、editor.js 側だけが残る不一致のまま版数 v1384 で公開されていた（公開3点 v1384 実測・Kota「確認できず」は正しかった）。この版で origin/main への統合（軽量版専用トップ＝Kota確定の面を維持）＋撤去分を再適用し bump_shell で v1385→v1386 へ | v1386 | 実装完了（merge 595ff471＋bump_shell）。test 2285 passed/76 failed＝既知のみ（新規0・再ホスト回帰2件pass・軽量版専用トップ回帰2件pass）。static_checks ALL PASS／bump --check OK／browser_smoke ALL PASS（8766）／check_pwa_faces OK／functional_smoke_audit FAIL1＝manifest-stale既知のみ。store chain A1/A2/B/B2 OK・軽量版専用面headless確認OK（目印「軽量版｜この先14日」・設定/FAB可達・ストア非復帰）。Kotaが公開し v1386 3点一致を実測確認済み。push・公開はKota承認制＝未実施。実機（iPhone standalone・反映待ち一覧の実挙動）未検証 |
| 2026-12-29 | Arena | 実装 | 「軽量版トップは専用の軽い面＋設定/ランチャーは必ず開く＋目印」へKota確定（v1383の全表示化を差し戻し）: タブ帯・カテゴリチップ・ティッカー・週表示・情報行・フッター・ステージトップタブ・カテゴリ/並び替えピルを出さない＋.wrap 640px＋タイトル末尾「 軽量版｜この先N日」目印（data-kg-lite・kg_lite_days連動）＋#bnavは設定と使い方のみ表示（v1368の設定不能化は繰り返さない）＋イベント詳細は本体と同一のまま（lite差し込みなし） | v1385 | 実装完了（headlessで専用面・目印描画・設定シート開閉・FAB開閉・ストア非復帰・詳細同一を確認）。test 2283 passed/76 failed＝既知のみ（新規0・新規回帰2件pass追加）。ALL PASS。push・公開はKota承認制＝未実施。実機（iPhone standalone）未検証 |
| 2026-12-29 | Arena | 実装 | 軽量版PWAが起動のたび本体内ストア（#/store）へ戻される実機不具合の切り分け・修正。原因＝v120「画面状態の保存と復元」`kgUiRestore` がPWA面判定を持たず、ストア訪問後に保存された `kg_ui_state_v1` の view=store を軽量版起動時に書き戻していた（maybeApplyStartView側の抑止だけでは防げなかった経路）。修正＝kgUiRestore冒頭に `kglite=1|kgpwa=|kgpanel=timeline` の面ゲート追加＋test_v592回帰2行 | v1384 | 実装完了（ヘッドレスChromiumで再現→修正確認：ストア→カード→軽量版がストア非復帰・kg_last_page_v1=#/store＋startView=restoreでも非復帰・通常面の復帰は維持・直起動でもトップ到達・ALL PASS・test 2282 passed/76 failed＝既存のみ・新規0）。push・公開はKota承認制＝未実施（実機反映はKotaの再アップロード後）。未検証＝実機iOS standalone |
| 2026-12-29 | Arena | 実装 | 切り分けPWA修正（軽量版トップ＝違うトップページにしない・設定とランチャーを本体同一に。タイムライン＝段階到着の二重組み直しを署名判定に変更し位置保持を維持、裏の自動更新でスライドが頭出しに戻るのを抑止。timeline manifest説明文「試作」を修正）。origin/main v1382 へリベース後 bump_shell.py で **v1383** を生成 | v1383 | 実装完了（その後Kotaがv1383を公開。Arenaが公開URLのindex.htmlと手元のv1383ビルドがバイト一致することを実測）。test 2281 passed／76 failed＝v1380/v1382とも同一（追加FAILなし・stage guarantee 3件は時刻依存の既知flaky）。check_pwa_faces OK。browser smoke ALL PASS。公開前は prepublish_check.py のFAIL全行読み必須（v1383で新規扱いになった1件＝lite-pwa-main-parity：テスト改名に functional-smoke-manifest.json のマッピング未追随、を特定し同テスト名へ更新→新規0化。manifest-stale(lastVerifiedVersion=v1368)は既存FAILのまま＝監査後の更新手順に従うこと。深夜0時台はttNow/ontime系が落ちてtest_v592が2814行目で停止する時間依存既知現象（v1382素の作業ツリーと出力一致を実測））。iOS standalone実機のPWA保存・ログイン・読み込みは未検証 |
| 2026-12-29 | Muse | 実装・二次使用 | 埋め込み・二次使用導線（special/embed.html新設：event/artist/venue/organizer/cat/pref/q別に今後の公演を出典表示つき自動更新表示、パラメータ無しは無料の埋め込みコード作成ページ。イベント詳細共有メニューに「ブログ・サイトに貼る（埋め込み）」、プロフィールシートに「埋め込みコード」追加。SNS制限に頼らず誰でも無料で広められる形） | v1327 | v1328公開手続き中。test 2246 passed/既知1（昼間実行時。深夜0時台はttNow系11件が時刻境界で落ちる既存問題）、smoke manifest-stale＋既知、stability既存18。実機未検証 |
| 2026-12-28 | Muse | 実装・PWA | v1326インストール（土台v1325 0094c853一致・三方マージ不要）＋PWAブラッシュアップ（導入可能時は入口「アプリを入れる」、standalone時は「アプリ版で利用中」と導入案内を出さない、保存量・消えにくい保存の表示） | v1325 | v1327公開手続き中。実機未検証 |
| 2026-12-28 | Arena AI | 実装・基盤強化 | 無料枠内の耐負荷・高PV/多アカウント強化（index.html 外部AI入力tq未処理限定 6.70MB→1.9KB・events_details 600件matches一括化・集計管理の管理者限定化・nowget 15秒GASスリープ抑止＆4秒/60秒周期化・ttctlget 8秒/60秒スロットル・未反映0件の一般ログイン閲覧者の60秒/復帰自動pendget停止・補助マスタCache API保持＋自己保存5分/更新バイパス、account.js閉モーダル裏kvGet廃止・docCache 120秒化・再試行ジッター、pwa-worker.js assets再検証15分制限＋raw.githubusercontent.com自動退避＋画像キャッシュ800件化、任意適用GAS kg-core-2026-12-28b.gs / account-sync/Code.gs のCacheService kv/行番号/IDトークンキャッシュ。jsDelivrは50MB超制限でvenues/dataが403のため不採用としraw.githubusercontent.com実測200を採用） | v1325 (0094c853) / GAS 27d | v1326実装完了・Kota公開待ち（Web単体で現行GAS 27dのまま有効、28b.gs貼付は任意）。test 2240 passed/既知1、smoke新規FAIL 0、stability既存20（fetch 24/setInterval 34維持・新規FAIL 0）。390pxスマホ・PWA実機表示は未検証 |
| 2026-12-28 | Arena AI | 実装・ドキュメント | こだわり検索全面刷新（index.html #kodPanel・#kodQuickBar・KG_KODAWARI 37項目7小分類・PC左ナビ2カラム/SPセクションタブ＆固定決定バー・都道府県→主要街16種→市区町村階層・大分類ジャンル表・日時30分刻み・予算下限〜上限 __kgMinPrice 配線・動的交差件数）＋Muse並行運用更新 | v1324 (e7d45354) / GAS 27d | v1325公開済み（0094c853）。test 2233 passed/既知1、smoke PASS、stability既存20（新規FAIL 0）。390pxスマホ・PWA実機表示は未検証 |
| 2026-12-28 | Muse | 実装 | ストア内完結（PWAインストール案内をストア内パネル化・公開一覧タブにPWA追加・公開一覧→作る/公開するの2部構成・マイタブ管理をストア内で開く） | v1302 | v1304公開。test 2177 passed/既知1、stability既存17。iOS/Android実機インストール・ストア実機表示未検証 |
| 2026-12-27 | Muse | 実装 | ストア画面ブラッシュアップ（3種入口・種類フィルター・パッケージ手順） | v1296 | 実装完了・未公開。test 2158 passed/既知1 failed、smoke既知FAILのみ、stability既存17件。PWA一覧枠は実物待ちで見送り。実機未検証 |
| 2026-12-27 | Muse | GAS | 旧ファイル退役・リンク修正実反映確認 | 27d・デプロイ157 / v1295 | プロジェクト55→12件（core27d・aux・issuance・aggregate・profile-image・dict・audit・related・QualityGate・CategoryGuard・CellUsageCheck・SiteDiag）、デプロイ158、トリガー10件。id11880・id10859のリンク修正が実際に反映され、旧ファイル後勝ち上書きが原因と実証。27e一意名化は不要の可能性が高い。残存12件の同名上書き可能性は未確認 |
| 2026-12-27 | Muse | ドキュメント | チャット切り替え引き継ぎ（読む順序・劣化兆候・記録の型・所在集約） | v1295 / 27d | AGENTS.md・AI-HANDOVER.md §10・本ファイル更新。未公開 |
| 2026-12-27 | Muse | ドキュメント | 分担記述の訂正（総合担当／シート専任） | v1295 | AGENTS.md・AI-HANDOVER.md §6・本ファイル更新。公開済み（43cab399） |
| 2026-12-27 | Muse | 実装 | 反映待ち判定一本化・48時間棚卸し厳格化 | v1293 | v1294として実装、v1295に同梱公開。実機未検証 |
| 2026-12-27 | Muse | 実装 | 3段階読み込み（直近→3ヶ月→アーカイブ） | v1294 | v1295公開。焼き込み件数廃止。実機未検証 |
| 2026-12-27 | Muse | ドキュメント | AGENTS.md / AI-HANDOVER.md / prepublish_check | v1295 | 公開済み（68e9cf28）。得意分野・レーン・選定基準は本日追記 |
| 2026-12-27 | Arena AI | 実装 | 掲載キュー・特集ページ・URL分析 | v1280分岐 | 三方向マージでv1293公開。土台版数の明記が次回からの必須事項 |
| 2026-12-29 | Muse | 実装 | Arena v1332→v1334パッケージ取込（ログアウト同期・チケット風QR・埋め込みビーコン既定無効・minisite/NMB48 PWA・計測/静的化受け皿）＋QR画像サムネイル経路修正でv1335 | v1332 head 99d1e7f3 | 公開手続き中。実機未検証 |
| 2026-12-29 | Muse | 実装・公開修復 | v1341公開途中（small filesのみ公開・index未push）で更新空回り。バナーはindex版数で裏取り、最新版なら強制更新空回り防止、設定行に公開中版数表示、tools/check_published_version.py新設（公開3点一致確認） | v1340公開/index未反映v1341 | v1342公開手続き中。test 2284 passed/既知1、smoke既知のみ、stability既存18＋fetch件数1（版数裏取り用・不一致時のみ）。実機未検証 |
| 2026-12-29 | Muse | 実装・公開修復 | イベント詳細スクロール末端修正（全画面詳細の下余白をsafe-area＋ランチャー回避120px、modal/LPにtouchスクロール、プロフィール/LP下余白96px） | v1343公開 | v1344公開手続き中。test 2291 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |
| 2026-12-29 | Arena AI | 実装 | チケット風QR（イベント詳細QRをチケットサイト風カード表示でも選べる形に・既存QRのみ表示は残置・イベントのみトグル表示・テーマ3色） | v1333→v1334（ローカルのみ・push未） | 詳細はdocs/arena-ticket-qr.md。回帰＋Playwright14項目＋スクショ確認。入場券ではない旨を明記。公開は未実施

| 2026-12-29 | Muse | 実装 | ステージ検索修正（検索語の条件ボタン化廃止・入力欄DOM保持でIME/キーボード維持・変換中描画停止・ジャンル別候補・各タブ索引を検索語で絞り込み） | v1345公開 | v1346公開手続き中。test 2296 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |
| 2026-12-29 | Muse | 実装 | 検索監査・強化（エリア同義語表KG_AREA_SYNONYMSでアメリカ村/アメ村・読み・駅前表記からエリア会場が当たる、住所hayは検索設定addrに従う、サジェストにエリア候補追加・自分の略称登録で索引無効化・履歴と頻出の重複排除、ギア-GEAR-辞書追加） | v1346公開 | v1347公開手続き中。test 2300 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | QR共有画像の文字とQR重なり修正（描画前に文字量を測り、収まらない場合は文字・QRを段階的に縮小してQRを必ず文字の下へ。poster含む全デザイン） | v1349公開 | v1350公開手続き中。test 2302 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | QR共有画像に選んだデザインを反映（ラベル・書体・QR大きさ・装飾をデザイン別に。ファイル名にもデザイン名） | v1350公開 | v1351公開手続き中。test 2303 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |

## 切り替え引き継ぎ（チャット切り替え時にここへ書く）

Museの劣化兆候（同じ修正の繰り返し、指示の取り違え、既存機能を
新規提案、版数・状態の誤認、未確認を完了報告）が出たら、作業を
安全な区切りで止め、次の型でここへ記録してから切り替える。
詳細は AI-HANDOVER.md §10。新チャットは AGENTS.md の「読む順序」
から入り、ここの最新記録の「次の一手」から再開する。

型:

```
### 引き継ぎ YYYY-MM-DD HH:MM JST（旧チャット→新チャット）
- 進行中作業:
- 未完了の検証:
- Kota実機確認待ち:
- 戻り地点: サイト版数＋コミットSHA / GAS版数＋デプロイ番号
- 触ってはいけないもの:
- 次の一手:
- 記録ファイル:
```

（まだ切り替え記録はない。最初の切り替え時にここへ追記する）

| 2026-12-29 | Muse | 実装 | 読み込み方式を設定›読み込みで選択（常に最新／直近だけ／開催予定だけ／特定カテゴリだけ＋都道府県。範囲は期間×カテゴリ×都道府県で持ち将来横展開できる土台、他地域版は作らない。絞った取得は全件表示を名乗らず範囲表示、手動再読み込みで全件。軽量版PWAも同じ範囲パラメータで開ける） | v1354公開 | v1356公開手続き中。test 2318 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | QR画像共有の再修正（File事前生成をそのままshareへ、canShare falseでも共有を試み拒否時はエラー名表示＋長押し用画像表示＋保存へ、クリックはclosest判定、qrcode.jsは本体場所から解決） | v1357公開 | v1359公開手続き中。test 2318 passed/既知1、smoke既知のみ、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | 検索の関係ない一致対策（検索素材を1つずつ正規化し境界区切りで結合してフィールド・出演者名またぎの偽一致を除去。実測ギア65件中18件・さくら46件が境界のみ。正規化2文字の語はタイトル含む／正式名・読み・辞書の完全・先頭一致を強い一致として前に出し残りはその他の一致に分ける。検索の核・絞り込み・サジェストは不変） | v1359公開 | v1360公開手続き中。test 2326 passed/既知1、smoke manifest-stale+既知、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | 設定からの拡張ファイル読み込み（設定›拡張ファイル。辞書JSON/dict-additions形式/自分の読み書き出し/名前=読みテキストをプレビュー・差分・検証・確認つきで取り込み、自動保存なし・既存を消さず統合。拡張はオン/オフ・書き出し・削除でき、パッケージextensionsに含めてストア公開・共有可能。重さは読み込み方式・軽量版PWAと組み合わせ） | v1360公開 | v1362公開手続き中。実機未検証 |

| 2026-12-29 | Muse | 実装 | 軽量版PWA未反映修正（本体SWがspecial/*.html遷移を保存済みindexで代用しstoreNavが軽量版応答でindexキャッシュを上書きしていた。special配下はネットワーク優先・自分のキャッシュのみ落ち先に分離、storeNavは本体シェル遷移のみ。段階保証テストのsandbox不足globalも補正） | v1362公開 | v1363公開手続き中。test 2337 passed/既知1、smoke manifest-stale+既知、stability既存19。実機未検証 |

| 2026-12-29 | Muse | 実装 | ストアPWA導線を単純化（Kota: 共有から保存するだけ、ボタン不要）。軽量版・タイムラインともカード1枚の直接リンクのみ、インストール案内パネル・?install=1中間ページ・QR/コピー/枠ボタン・追加の開く/インストールボタンを廃止。special両ページは即時遷移のみ。開いた画面そのままで共有から保存できるよう本体headでkgpwa面のmanifest・名前・アイコンを切替。#/store引き継ぎなし・前回ページ復元なしでストア戻りを断つ | v1373公開 | v1375公開（small ce16e300／index 17c0e51c、公開URL3点一致・special両ページ実測）。test 2271 passed/76 failed（既存歴史的版数系）、smoke manifest-staleのみ、stability既存19。実機で共有から保存・起動は未検証 |

| 2026-12-29 | Muse | 実装 | 軽量版・タイムラインPWA実証と共通型（head切替はapple-touch-icon要素が後方にあり無効＋SVGアイコンをiOSが読まない問題をPNG data URI化・解析後再適用で修正。軽量版トップを起動時フィード/アンケートで覆わない。タイムラインは段階到着で更新しフィード位置保持。面レジストリ__kgPwaFaces＋生成tools/pwa/new_pwa_face.py＋整合判定check_pwa_faces.pyをprepublishへ組み込み、型をdocs/pwa-split-template.mdへ確定） | v1375公開 | v1378公開手続き中（small fae9df3e／index 2c36f239）。test 2276 passed/76 failed（既存歴史的版数系、stage guaranteeは再実行で通過）、smoke manifest-staleのみ、stability既存19。実機で共有から保存・起動は未検証 |

| 2026-12-30 | Arena AI | 実装 | 軽量版フォロー矢の補完（会場フォローのみ・3ヶ月先まで）／範囲を絞った読み込みで詳細結合済み判定（タイムライン関門が開かない不具合）／端末ミラーの対象を個人データ84キーへ拡張＋壊れた控えは復元しない＋復元後の再読込拡張／「データ引っ越し」に chklist・intakeq・chkhist・viewcnt 等と memos・logs・heat・siglog・frames・oshicalc を追加（全て消さないマージ）／`kgpwa=lite` 単独起動も軽量版扱い（ホーム画面追加後に通常トップへ戻る感覚の是正）／軽量版の空状態メッセージを3分岐化 | v1392（commitのみ・pushなし） | static ALL PASS、browser smoke ALL PASS、test 2285 passed/76 failed（既存歴史的版数系＝v1387と同数・新規FAILなし／stash再確認）、functional smoke・stability gate とも既存と同数、prepublish --quick（構文OK・全件検証14項目OK・PWA面OK）、headless 390px で期間外補完・空状態3分岐・ミラー復元・kgpwa=lite 判定を確認。実機未検証。公開はKota承認待ち |

| 2026-12-30 | Arena AI | 実装（バグ修正） | 切り分けPWAが起動時に本体トップへ巻き戻る実機不具合を修正。special/lite・timeline の manifest の start_url/id を入口stubから本体最終URL（../index.html?...&kgpwa=<slug>）へ直指定し、保存経路（iOS＝保存時URL／iOS 16.4+・Android＝manifest）によらず必ず面へ着地。入口stubはストアカードの入口として従来どおり。curated は自己完結型のため据え置き。check_pwa_faces（start_url直指定を機械判定）・new_pwa_face（型生成）・bump_shell（curated.webmanifestを版数対象へ）・docs/pwa-split-template.md を更新。test_v592 の面manifestテストを新型へ合わせて更新 | v1394（commitのみ・pushなし） | test 2285 passed/76 failed（既存歴史的版数系＝ベースライン同数・新規FAILなし）、PWA面整合OK、prepublish --quick（構文OK・全件検証OK・既知FAILのみ）、headless で直指定起動・stub経由・オフライン起動を確認。実機の保存→起動は未検証。公開はKota承認待ち |

| 2026-12-30 | Arena AI | 実装（保険＋再取得） | 「出演者情報を読み込み中です」永久停止の間欠バグ対策。v1392 のスコープ結合修正では残っていた未確定経路（union 空・finishAll/finishFail が detailsState を触らない・applyUnion 連続例外）を、決定的終端（finishAll の完了/スコープ出口で merged、finishFail で failed、例外3連続で failed）へ直し、pending/none の最終手段として 60s ウォッチドッグ（allEvents があれば merged・空なら failed、取得ビート中は延長）を全 arm 箇所に配線。タイムライン関門と各面のブロックに「今すぐ再取得」ボタン（[data-tl-retry]）を常設し、capture pointerup 委譲で story 面のタップ判定より先に load(true) を叩く（二重起動 guard 付き、キーボードは click で受ける） | v1395→v1400（commitのみ・pushなし） | test 2290 passed/76 failed（既存歴史的版数系のみ＝ベースライン同数・新規FAILなし）、PWA面整合OK、headless 390×844・Asia/Tokyo でliteキャッシュ60件＋シート不通（ハング/即死）条件の間欠再現を確認：関門が「読み込み中」で止まらず、タップ再取得が効き、仮想6分で merged へ確定（読み込めた範囲で表示）まで観測。pageerror なし。実機（実回線・実シート・Kota端末）では未検証。公開はKota承認待ち |
| 2026-12-30 | Muse | 実装（バグ修正） | タイムライン「フォロー中」/マイタブが読み込み中のまま固定される不具合（Kota報告20:13）。原因は2つ重なり: ①フィード表示（一覧）だけが詳細データ未着の関門で、既に判定できた公演（会場フォロー等）まで隠していた（スライド表示は出していた） ②段階到着の再描画署名が公演の中身だけで、関門が開いても今後の公演の中身が同じだと再描画が見送られ「出演者情報を読み込み中です」が固定された。修正: 署名 tlItemsSig() に関門状態＋範囲を含め applyData/tlRefreshIfOpen で共用、フィードは1件でも判定できていれば関門中でも表示、定義が同期・ミラー復元で後から来たら resyncLocalState で開いているタイムラインを組み直し＋kgMyCalGen++（カレンダー走査キャッシュ無効化）、軽量版の会場フォロー補完は会場集合が変われば取り直し＋マイタブ指定会場も対象、カレンダー面マイタブの詳細未着空表示を読み込み中に変更（0件確定しない） | v1394公開 | v1395公開手続き中。実ブラウザ（headless Chromium＋実シートデータ、390px）で再現→修正後フォロー/マイタブともフィード表示・軽量版フォロー・検索・詳細・通常一覧を確認。test 2293 passed/80 failed（新規FAILなし、既存歴史的版数系＋PWA面整合NG2件はv1394公開分でも発生する既存分）、functional smoke既存のみ、stability既存19、構文PARSE OK。Kota実機未検証 |
| 2026-12-30 | Muse | 実装（バグ修正）＋GAS | マイタブ・カレンダー一部欠落（Kota報告21:45 ヨドバシ梅田／新春よしもとお笑いステージ id13918-13921）: 原因3つ。①カレンダー選択日一覧の重複除去キーがタイトル＋会場のみで、同日同題同会場の別回（1/1 12:30/15:30・1/3 12:00/14:30）が1件に潰れていた（セル件数3/2に対し一覧2/1を実ブラウザ390px＋実データで再現）→キーに時刻ラベル＋開始時刻を追加。②マイタブ条件キーワードの照合素材に会場別名が無く「ヨドバシ梅田」では正式名会場の公演が当たらなかった→会場・主催者の正式名＋別名、エリア・府県を素材へ追加（kgCalKwHay_）。③マイタブ判定/走査キャッシュ署名に詳細到着状態が無かった→detailsStateを追加。あわせてマイタブ管理の候補検索も別名で当たるよう修正（kgCalPoolHay_）。会場条件（正式名/別名）・キーワード条件とも1/1=3件・1/3=2件でセルと一致を再検証。GAS 28d: 会場未登録でも保留にせず最小スタブ（正式名＋導出エリア・府県）を自動作成して掲載、導出不能はエリア不明/府県不明で隔離、処理メモ・更新履歴に未整備と根拠URL。既存会場未登録保留50行（本体4・202701 33・202702 13、会場35件。実測2026-12-30夜）は保留再試行で自動掲載へ進み再提出不要。外部AI指示の会場未登録記述も更新 | v1395公開 / GAS 28c本番 | v1396公開手続き中。test 2300 passed/80 failed（既存歴史的版数系＝v1395同数、新規7件pass追加）。prepublish FAILは既存分のみ（PWA start_url整合2・manifest-stale・stability budget・stage guarantee flaky）。GAS 28dはファイル用意のみで貼り替えはKota（対象ファイル kg-core-2026-12-20g.gs.gs の中身を28dへ置換、新規デプロイ禁止）。Kota実機未検証 |
| 2026-12-31 | Muse | 実装（バグ修正）＋GAS | ローカルアップロード画像が特殊URL（data:/blob:/上限超）で保存され並び替えできない問題（Kota報告2026-12-30 23:30）: 添付直後に公開URL化を試み短いURLで画像欄へ入れ前へ/後へ可能に、添付画像自体にも前へ/後へ追加、読み込み・保存前に特殊URLをURL欄から外しdata:は添付へ移して公開URL化・復元不能分は知らせて外す、保存時アップロード結果URLも検証、プロフィール画像も特殊URLをそのまま保存しない。GAS 28dに kgSanitizeImageUrls_ を追加し外部AI入力・編集ペイロード・プロフィール画像指示の全経路でdata:→Drive公開URL変換、blob:/上限超4000字は除外＋更新履歴記録。シート棚卸し: events/events_images/artists/venues/organizers/プロフィール画像/特集にdata:/blob:は0件、最長はInstagram CDN約700字（正常）で移行対象なし | v1396公開 / GAS 28c本番 | v1397公開手続き中。test 2308 passed/80 failed（既存歴史的版数系、新規8件pass）。prepublish FAILは既存分のみ（PWA start_url整合2・manifest-stale・stability budget）。GAS 28dは貼り替え待ち（会場未登録対策と同梱）。Kota実機未検証 |

| 2026-12-31 | Muse | 実装（バグ修正） | 未達・仮表示が残る問題（Kota報告2026-12-31 00:51）: 原因3経路を修正。①同期マージでシート確認済みを墓標なしで落とし、未確認の他端末が復活させて消えては戻る繰り返し→墓標つきで落とす。②データ未読込（src<=100）で反映待ち整理が早期returnし確認済みが残留→確認済み・期限切れ・置換済みは未読込でも整理。③編集側シート確認（keSheetReflectCheck）がタイトル・会場完全一致で、本体判定と基準が違い会場自治体名つきキー化等で確認が終わらない→NFKC・空白・会場サフィックスを吸収。シート実測（12/31 02:00）: 未処理の実提出6件（202701に5・202705に1、いずれも数時間以内）、保留63件（本体12・202701 33・202702 13・202703 2・202704 2・202705 1、主因は会場未登録でGAS 28d貼り替え待ち）、一部未適用62件 | v1397公開 / GAS 28c本番 | v1398公開手続き中。test 2312 passed/80 failed（既存歴史的版数系＝v1397同数、新規4件pass）。prepublish FAILは既存分のみ（PWA start_url整合・manifest-stale・stability budget・perf）。GAS変更なし（28dは貼り替え待ちのまま、保留63件は28dで自動掲載へ進む見込み）。Kota実機未検証 |
| 2026-12-31 | Muse | 実装（バグ修正）＋GAS | アカウント同期エラー対策（Kota報告2026-12-31 03:17「たまに同期エラー吐き出します」）: ①一時失敗は3回連続までエラー表示を出さず静かに再送（理由つき表示は破損・上限・認証と連続失敗のみ）②通信断・非JSON応答を一時障害として再送（AbortControllerで二重送信回避）③userdata送信に楽観ロック（udmerge: base不一致なら現在分を返して統合再送、旧GASは従来経路退避）④会員コード推し・お気に入りは書く前に最新を読み墓標除去和集合 ⑤端末JSON破損・端末書き込み失敗時は送信停止（空・欠けで上書きしない）、クラウド応答は型検証してから適用 ⑥巨大データは履歴・集計系を間引いて送信（恒常失敗回避）⑦再送は指数バックオフ上限5分で成功まで継続（userdata・推し行列・会員推し・受信）。GAS 28d追加: getVal_破損（分割欠け・JSON破損）で例外にして上書き停止、udmerge競合応答、アカウント文書の前世代バックアップ（key#bak） | v1398公開 / GAS 28c本番 | v1399公開手続き中。test 2342 passed/81 failed（既存歴史的版数系＋stage guarantee flaky、新規30件pass）。prepublish FAILは既存分のみ（PWA start_url整合2・manifest-stale・lite parity・stability budget19）。headless Chromium 390pxで起動・同期ダイアログ確認。GAS 28dは貼り替え待ち（会場未登録・特殊画像URL対策と同梱、貼り替え前でも表示側で競合・破損対策は退避動作）。Kota実機・実アカウント未検証 |

| 2026-12-31 | Arena AI | 実装（分散化・ストレージ容量対策） | Drive容量問題への恒久対応。画像保存先をGitHub(jsDelivr)へ完全切替の土台を構築: ①新規画像をGitHubへ保存（8MB上限・Contents/Git Data両対応・失敗時はDrive退避＝取り込み欠落なし） ②既存Drive参照1006件（events U列／events_lite N列）を一括移行するGAS関数群（書換前に `画像バックアップ_20261231` タブへ自動退避・冪等、dry-run/apply、結果は `画像移行_20261231` タブへ1画像1行記録） ③Sheets正本の変更を受けて静的lite/det JSON＋shard-index.jsonを再生成する `tools/build_static_data.py`（gviz CSV・外部依存なし）と日次03:15 JSTの bot PR ワークフロー ④Cloudflare R2/Pages ミラー準備（手動ワークフロー・`--delete`なし、手順は guide-docs/cloudflare-setup.md）。GASは単一ファイル置換用に `kg-core-2026-12-31a.gs` を生成（28d＋本件。貼り替えはKota・同梱で28dも反映） | commitのみ・pushなし（承認待ち） | static ALL PASS、browser smoke ALL PASS（port 8765の失敗は別ディレクトリ旧v1334サーバによる誤検知と特定・8766で再検証）、prepublish_check は base(94fdad86)と failure set 完全一致（74件、新規FAILゼロ・stage guarantee は flaky）、v1401更新ZIP作成（`Kansai-event-guide-v1401-storage-distribution.zip`、配布はKota承認待ち）。実機・貼り替え後の移行実行はKota待ち（手順: GITHUB_TOKEN登録→dry-run→apply）。公開はKota承認待ち |

| 2026-12-31 | Arena AI | 分散化・改良2（Kota指示「画像repoは渡したもの・足りなくなったら増やすだけ・高画質無理なら他の方法を」） | ①保存先repoは既存の Kansai-event-guide-images{,-2,-3,-4…} を使う。新規作成不要。GITHUB_IMAGE_REPOS カンマ区切りで順に試行・満杯repoは自動スキップ（連番新設はKota操作、追記で増設可）②一括移行の取得を DriveApp（元ファイル完全画質）優先→uc?export=download→thumbnail-fallback の順に変更（従来はsz=w1600サムネイルを fetch していた＝画質劣化していた）③jsDelivr 単一ファイル上限20MB に合わせ上限を8MB→19MBへ④19MB超の高画質オリジナルは R2 直接PUT（SigV4/S3互換・KG_R2_* 未設定ならDrive退避へ安全に戻る）⑤ログに method/bytes を追加、サムネイル品質の移行は 'ok(サムネイル品質)' と明記⑥Sheets実測: drive参照は events!U=1018件/events_lite!N=1016件（計2034） | commitのみ・pushなし（承認待ち） | node --check 両ファイルOK（単一ファイル版 kg-core-2026-12-31a.gs 再生成）、static ALL PASS。実機では未検証。GAS貼付・dry-run→apply・Actions・R2・push はすべてKota待ち |

| 2027-01-01 | Arena AI | 実装（表示修正） | 期間イベント「まとめる／日ごとに分ける」（periodStyle）と昼夜・1部2部（partStyle）を、通常一覧＋タイムライン全経路（検索含む）に適用。① 連日同シリーズ・同会場の単日レコード（Snow Man DOME TOUR型、relatedEventIds無し）を seriesBaseKey+会場キーで束ねて初日カードに畳む（チェーン全員が表示中の場合のみ。カードはdateEnd=最終日・末尾の日付/DAY括弧を除去・_seriesMergedIds保持、詳細の日程切り替えは初日自分を含めて出す）。② simpleTitleKey が NormSearch で括弧を先に消すため day suffix（（1/4公演）等）で鍵がばらつく問題を、括弧除去を先に行うことで解消（MAN WITH A MISSION型・CRAZY型も同時に解消）。③ 「日ごとに分ける」は FM802型（期間イベント＋日付行）を日別カードに展開（expandSplitDays）。④ kgApplyDisplayGrouping 共通関数を新設し、通常一覧（renderInner）とタイムライン（buildTimelineItems 検索経路／buildTimelineItemsRaw の cal・推し・プラン・フォロー・その他の各分岐）で同じ順序（期間→split展開→partStyle）に統一。タイムラインのプラン分岐は展開カードを日付順キーで並べる。イベント詳細の日程切り替えは集約済みカードでも初日を含め全日出る | commitのみ・pushなし（承認待ち） | 実シート由来データ（802光のコンサート=日付行11件、Snow Man 13579-13582、MAN WITH A MISSION 13744/45、CRAZY 13510/12983/3416、デュオこうべ型 P/A/B/C）で検証スクリプト実行: 一覧まとめ38項目全PASS・タイムライン経路8項目全PASS（single畳み/split展開11日・日別・親除去・検索経路の畳み）。node --check 全scriptブロックOK、test_v592.js は 2352 passed/76 failed（既存の歴史的版数系76件と同数＝ベースライン一致・新規FAILなし）。プリパブリッシュゲート FAIL（既存分）のまま公開しない。公開・push・deploy・GAS貼り替えはKota承認待ち。実機未検証 |

| 2027-01-01 | Arena AI | 実装（バグ修正・Kota報告） | 「期間イベントの表示：1件にまとめて表示」を選んでいるのに個別日程掲載が残り、多重掲載に見える不具合を修正。① 連日同シリーズ単日レコードの畳み条件を「チェーン全員が表示中のときだけ」から「2件以上が表示中のとき」に変更（検索・条件で一部が絞られた状態でも1枚に畳む。1件だけのときは畳まない）。② 初日が一覧に無い（終了非表示など）ときは、表示中の最初の日を代表に畳み、カードの id/date をその日にする（畳むだけで全部消える不具合を防止）。タイムライン経路も同じ変換を共有しているため同時に反映される。検証スクリプトを更新（畳み44項目・タイムライン8項目 全PASS、test_v592.js 2352/76＝既存ベースライン同数・stage guarantee は今回の再実行で既存flaky扱い） | commitのみ・pushなし（承認待ち） | 実ブラウザ・公開版では未検証（公開版はv1400のままで、本修正は入っていない）。公開はKota決裁待ち |
| 2027-01-01 | Arena AI | 実装（バグ修正＋総点検） | 設定画面の総点検で「保存しても再起動・再読み込みで消える設定」を5件発見・修正。normalizePrefs が空Prefsに無い未知キーを捨てる設計のため、catMainOff（メイン詳細の共通項目）／catLpOff（LP専用カテゴリ別項目）／kodBarOff（こだわりバー）／kodQuick（よく使うこだわり条件）／qrDesign（イベントQRのデザイン）は切り替えても再表示で既定へ戻っていた（prefs 本体には切替値が入るが、load 時の正規化でキーごと落とされていた）。emptyPrefs へ初期値を追加し、normalizePrefs で検証つき保持（kodQuick は KG_KODAWARI_LABELS の実在キーのみ・qrDesign は8デザインの実在値のみ・loadPrefs 時点の KG 参照順を避けてリテラル判定）。あわせて総点検: togRow 描画34キーはハンドラ全て存在・goRow 18キーは settingsAction 全て処理・検索ジャンプ51件の遷移先解決・別blob設定（検索設定/IGサイズ/画像デザイン/QRモード/nav）は往復とも成立・`detailcal` ハンドラは旧切替UIの残骸（現行UIは calmode 3択）で実害なしを確認。検証: 保存→load 往復スクリプト 8/8 PASS、node --check 全scriptブロック OK、期間畳み 44/44・タイムライン 8/8、test_v592 2352/76（ベースライン同数） | commitのみ・pushなし（承認待ち） | 実ブラウザ・公開版では未検証（公開版はv1400のまま）。公開はKota決裁待ち |
| 2027-01-01 | Arena AI | 運用（版数同期） | v1401 の pwa-worker/index/shell.lock は、設定総点検修正（fdff5d66）と畳み修正（872c9c8e）で index.html が変わった後も再bumpされておらず、bump_shell --check が contenthash 不一致で NG になる状態だった（「版は上がったのに中身が取りこぼされる」再発の手前）。tools/pwa/bump_shell.py で v1402 へ自動上げ（CACHE_NAME / __kgShell / ?v= / shell.lock を一括更新、--check OK）。v1402 更新ZIP作成 | commitのみ・pushなし（承認待ち） | node --check 全script OK、期間畳み44/44・タイムライン8/8・設定往復8/8、test_v592 2352/76（ベースライン同数）。公開版は v1400 のまま。公開・pushはKota承認待ち |

| 2027-01-02 | Arena AI | 統合（表示・反映・Cloudflare） | GitHub main（Pages/D1/Worker手動アップロード）とローカル v1402 の分岐を統合した v1405 候補。Cloudflare スキーマ・_worker・bridge のリモート側を正として統合し、ローカルの v1401系表示修正（期間イベント・まとめ表示・設定永続化・QR前面化）、Muse系の v1398アカウント同期/Muse期間なしシリーズ判定、反映待ち墓標・確認済み保持、カレンダー別名/詳細状態、timeline tlItemsSig を再導入して保持。`pwa-worker.js`／shell.lock／index v1405 を3点一致。公開URL3点は v1398/v1398/v1402 で不整合だった問題を、ローカルで再解消（公開は未push）。 | v1402→v1405（merge e577273c、commitのみ・pushなし） | test_v592 2354 passed/76 failed（HEAD比で新規FAILなし、3件のstage予備FAILが解消）。bump_shell OK、node --check JS OK、公開URL3点は未更新のため現時点では不整合のまま。prepublish --quick は NG 継続（manifest-stale・安定性budget・既知歴史的FAILおよび bytes over）。公開・push・deploy・GAS貼り替えはKota承認待ち。実機未検証 |
