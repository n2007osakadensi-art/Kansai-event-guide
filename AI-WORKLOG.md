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

| 2026-12-30 | Muse | 実装（バグ修正） | タイムライン「フォロー中」/マイタブが読み込み中のまま固定される不具合（Kota報告20:13）。原因は2つ重なり: ①フィード表示（一覧）だけが詳細データ未着の関門で、既に判定できた公演（会場フォロー等）まで隠していた（スライド表示は出していた） ②段階到着の再描画署名が公演の中身だけで、関門が開いても今後の公演の中身が同じだと再描画が見送られ「出演者情報を読み込み中です」が固定された。修正: 署名 tlItemsSig() に関門状態＋範囲を含め applyData/tlRefreshIfOpen で共用、フィードは1件でも判定できていれば関門中でも表示、定義が同期・ミラー復元で後から来たら resyncLocalState で開いているタイムラインを組み直し＋kgMyCalGen++（カレンダー走査キャッシュ無効化）、軽量版の会場フォロー補完は会場集合が変われば取り直し＋マイタブ指定会場も対象、カレンダー面マイタブの詳細未着空表示を読み込み中に変更（0件確定しない） | v1394公開 | v1395公開手続き中。実ブラウザ（headless Chromium＋実シートデータ、390px）で再現→修正後フォロー/マイタブともフィード表示・軽量版フォロー・検索・詳細・通常一覧を確認。test 2293 passed/80 failed（新規FAILなし、既存歴史的版数系＋PWA面整合NG2件はv1394公開分でも発生する既存分）、functional smoke既存のみ、stability既存19、構文PARSE OK。Kota実機未検証 |
