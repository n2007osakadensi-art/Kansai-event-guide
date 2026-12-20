# スマホ対応版だけで完結する仕組み 一式（phone-only-kit）

> **2026-12-21 現在値（この節が下の旧記述より優先）**
> - 提出形式の正本は `docs/external-ai-submission.md`（canonicalと同一）。このキットの旧 `gas/`（kg-intake／kg-editor／kg-all等）は現行GASではないため、新規設置・貼り替えに使わない。稼働中は `kg-core 2026-12-20g`。`kgSetup20g` 実行、aux／issuance 20g貼付、trigger・重複ライターは未確認であり、20h候補も貼らない。
> - 画像URL提出は、画像そのものを開いてタイトル・日付・会場の一致を目視確認した場合だけ `[画像所有確認]` を付ける。同一主催・同一アカウント・同一シリーズは代わりにならない。確認できない画像は提出しない。
> - タイムテーブルはL列へJSON `rows` で提出し、AH判定と読み戻しrows件数まで確認する。平文・備考・指摘欄だけに書かない。
> - メイン共通項目とLPカテゴリ別項目は分離する。対象カテゴリで一次情報にある情報は項目化し、無い場合は未発表／該当なしを区別する。
> - 完了判定は処理メモではなく、サイト詳細・LP・検索・再読込で確認する。未処理行を重ねて再提出しない。


2026-12-06 作成（Kota指示）。関西イベントガイドの正本は公開スプレッドシート
（ID: 1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw）で、書き込みはすべて
シートへ直接行い、スマホ対応版はシートを読んで表示する。スペース版は
不具合時のバックアップ扱い。

## gas/ — Apps Script（公開シートに紐づくプロジェクトへ貼る）

| ファイル | 役割 | 設置 |
|---|---|---|
| kg-intake.gs | 外部AI入力タブの提出を events 系タブへ自動反映（画像URLは提出されたものをそのまま使用） | kgSetup() を1回実行（10分ごと） |
| kg-editor.gs | 編集入力タブと編集フォームの送信を直接反映（イベント登録・修正・削除／スタンプ／タグ／お知らせ／プロフィール部分更新） | kg-intake.gs と同じプロジェクトに貼り、kgSetupEditor() を1回実行（1分ごと） |
| kg-aggregate.gs | 利用データの匿名集計を公開シートの「集計」「集計管理」タブへ書く | kg-intake.gs と同じプロジェクトに貼り、kgSetupAggregate() を1回実行（6時間ごと） |
| kg-profile-image.gs | プロフィール画像URLを「プロフィール画像」タブへ反映 | kg-intake.gs と同じプロジェクトに貼り、kgSetupProfileImages() を1回実行 |
| kg-dict.gs | 「辞書提出」タブの提出（別名・表記ゆれ・読み）を「検索辞書」タブへ反映（出典「外部AI」の行はシート同期でも保持される） | kg-intake.gs と同じプロジェクトに貼り、kgSetupDict() を1回実行（10分ごと） |
| kg-issuance.gs | 会員コード発行のGAS化（下書き・未稼働。ISSUE_ENABLED=false の間は発行しない） | まだ設置しない |
| editor-gateway.gs | アプリの編集送信を受けて「編集入力」タブへ1行追加する受け口 | ウェブアプリとしてデプロイ |

コードを差し替えるときは、古いコードを退避してから置き換える（同名関数の競合防止）。
Apps Script のバージョン履歴からも戻せる。

## account-sync/ — アカウント同期の入口（Apps Script）

- Code.gs: 会員コードの照合・発行、利用者データの同期、集計 aggregateAnalytics の
  実体。アカウント用シート側のプロジェクトへ貼る。
- account-config.js: サイト側の設定（Firebase公開設定と同期先URL）。再設置時は
  syncEndpoint を新しいデプロイURLに差し替える。

## instructions/ — 外部AI向けの指示文

- arena-setup.md / gemini-setup.md: 提出先は公開シートの「外部AI入力」タブ。
  形式は docs/external-ai-submission.md が正本。

## docs/ — 仕様の正本

- sheet-flow-and-workflow.md: スプレッドシートの動線とワークフロー
  （スペース版⇔シートの双方向の反映ルールを含む）
- HANDOVER.md / OPERATIONS.md / release-checklist.md: 引き継ぎ・運用・公開手順
- developer-handover.md: アプリ本体の開発引き継ぎ（デザイン変更・機能追加・
  バグ修正を外部AIが行うための作法・テスト・版数・公開・ロールバック手順）
- relocation-and-restore.md: 移設・復旧手順書（サービス停止・侵害時に
  別ホスト／別アカウントで再開する手順）
- ACCOUNT_SHEET_SETUP.md / LOGIN_SETUP.md: アカウント同期とログインの
  再設置手順（アカウント用シート作成・Code.gs貼り付け・ウェブアプリ公開・
  ログイン設定）。2026-12-07追加。
- sheet-direct-write.md: シート直書きの手順（タブ構成・列・ID採番・保留の扱い）
- external-ai-submission.md: 外部AIの提出形式
- job-processing-specs.md: 定例処理の仕様と役割分担の原則
- data-dictionary.md: データ定義
- search-system.md: 検索の仕組み。検索辞書はシートの「検索辞書」タブ
  （正式名／種別／検索ワード／出典／メモ）が正本で、外部AIも直接編集できる
- ambiguous-name-search-spec-20261129.md / artist-reading-abbr-spec-20261129.md /
  loading-and-search-audit-20261128.md: 検索まわりの個別仕様
- directory-spec.md / artist-page-resolution-spec-20261127.md /
  profile-image-setting-spec-20261127.md / name-collision-list-20261128.md:
  アーティスト・会場データベースまわりの仕様
- event-listing-rules.md: 掲載ルール（何を載せ、何を載せないか）
- research-and-categories.md: 調べるルール（調査の進め方とカテゴリ）
- reminder-workflow.md / check-targets-and-doublecheck.md: 巡回と二重チェックの手順
- check-artists.md / check-venues.md: チェック対象の一覧
- mindset.md: 心得（作業の原則）
- preflight-checklist.md / registration-procedure.md: 登録前チェックと登録手順
- recurrence-prevention.md / misrecognition-patterns.md: 再発防止と誤認パターン
- ai-limitations-and-challenges.md: Muse の弱点の一覧（他AIが補うための資料）

## キット直下

- GAPS.md: 再現に必要なものの一覧と、キットの中身との照合メモ（不足一覧）

## 役割分担

- 列挙・差分・書き込み・反映などの定型は仕組み（GAS／スクリプト）が行う
- 判断（すり合わせ: 照合・重複や食い違いの裁定・保留の仕分け）はAIが行う
- 機能の修正・バグ直し・機能追加は、開発引き継ぎ文書（developer-handover.md）に
  沿って外部AIからも行える（当面の分担として Muse が担う間も同じ手順に従う）
- 判断が要るものは自動で進めず保留にする（表示側は壊れない）

## 残っている切り替え（Muse 側）

- 外部AI入力取り込みは GAS（kg-intake）の動作を確認済み（2026-12-06）のため、
  Muse 側の定期実行は停止済み。編集入力取り込みは GAS（kg-editor）の
  フォーム処理の確認が取れたら Muse 側を止める
- スペース版への逆反映は、バックアップのすり合わせとして低頻度に回す（後段）
