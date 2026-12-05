# guide-docs — 関西イベントガイドの文書フォルダ

ガイドのルール・手順・仕様・引き継ぎ文書の置き場です（2026-12-05 にリポジトリ内へ集約）。担当するAIや人が変わっても、ここを読めば同じ運用が続けられるようにするための一式です。

## 最初に読む順番

1. `HANDOVER.md` — 統合引き継ぎの入口（全体像・規模・現在の状態・残作業）
2. `../OPERATIONS.md` — 運用方針と変更履歴の正本（リポジトリ直下）
3. `mindset.md` — 心得（7原則）
4. `preflight-checklist.md` — 作業前チェックリスト
5. 作業に応じて: 掲載・調査は `event-listing-rules.md` と `research-and-categories.md`、登録の実務は `registration-procedure.md` と `workflow.md`、定期チェックは `reminder-workflow.md`、項目定義とリソースの正式名は `data-dictionary.md`

## フォルダの中身

- 引き継ぎ・運用: `HANDOVER.md` / `automation-inventory.md`（自動化の一覧）/ `job-processing-specs.md`（定例ジョブの処理仕様）/ `continuity-without-space.md` / `ai-limitations-and-challenges.md`（AIの限界の登録簿）/ `no-unauthorized-fixes.md`（勝手な修正の禁止）/ `recurrence-prevention.md`（再発防止）/ `countermeasures-2026-11-26.md`
- 掲載・調査のルール: `event-listing-rules.md`（掲載の定義・ルールの正本）/ `research-and-categories.md`（調査ガイド・カテゴリ体系の正本）/ `data-dictionary.md`（項目定義・用語集・リソースの定義名）/ `check-targets-and-doublecheck.md` / `check-artists.md`・`check-venues.md`（巡回先の台帳）/ `misrecognition-patterns.md`（誤認パターン）
- 手順: `workflow.md`（書き込み→反映→表示）/ `registration-procedure.md`（本体への登録・更新の実務）/ `sheet-direct-write.md`（シート直書き＝スマホ対応版への直接反映の手順）/ `reminder-workflow.md`（定期チェックの実行手順と巡回サイクル）/ `release-checklist.md` / `preflight-checklist.md`
- サイト・設計: `site-design-rules.md`（サイト設計の正本）/ `unified-site-spec.md` / `editor-spec.md` / `login-design-spec.md` / `search-system.md`（検索の仕組み）/ `after-expo-feature-spec.md` / `directory-spec.md` / `loading-and-search-audit-20261128.md` / `name-collision-list-20261128.md`
- 外部AI連携: `external-ai-submission.md`（外部AI向けの提出仕様）
- `specs/` — 機能ごとの設計仕様（71本）
- `rules-2026-11-26-v1/` — 2026-11-26 時点のルール一式の凍結スナップショット（旧版。現行ルールは上記を使う）

## フォルダの外にあるもの

- 外部AIへの指示文 3 点は `../docs/` にあります（フォルダには入れない決まり）: `../docs/instruction-for-ai.md`（担当AIへの指示文）/ `../docs/gemini-setup.md`（Gemini用セットアップ指示文）/ `../docs/arena-setup.md`（Arena AI用セットアップ指示文）
- リポジトリ直下: `../OPERATIONS.md`（運用・変更履歴）/ `../LOGIN_SETUP.md` / `../EDITOR_SETUP.md` / `../EDITOR_GATEWAY_SETUP.md` / `../ACCOUNT_SHEET_SETUP.md` / `../README.md`

## リソースの定義名

GitHub リポジトリ名、Notion、スプレッドシートの ID・タブ名などの正式な定義は `data-dictionary.md` の「リソースの定義名」が正本です。
