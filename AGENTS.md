# AGENTS.md — AIエージェント共通の入口（最初に読む）

関西イベントガイド（スマホ対応版が正。スペース版はバックアップ）を更新する
すべてのAI（Muse / Arena AI / Gemini / その他GitHubが触れるエージェント）と
人のための共通ルール。**作業前にこのファイルと `AI-HANDOVER.md` を読むこと。**
詳細は AI-HANDOVER.md、運用の正本は `OPERATIONS.md`、掲載ルールは
`guide-docs/external-ai-submission.md` ほか guide-docs/ 配下。

最終更新: 2026-12-27（公開 v1295 / GAS kg-core 2026-12-27c 時点）

## 読む順序

1. このファイル（AGENTS.md）
2. `AI-HANDOVER.md`（同時更新手順・機能の所在・GAS引き継ぎ・分担）
3. 作業対象に応じて `OPERATIONS.md` の該当版履歴、`guide-docs/` の該当文書
4. `HANDOVER.md` は 2026-11-25 時点で古い（SW v106 表記など）。全体像の
   参考にはなるが、版数・状態は AI-HANDOVER.md と実物を優先する。

## 現在の正本（2026-12-27 時点、作業開始時に必ず実物で再確認）

- リポジトリ: `n2007osakadensi-art/Kansai-event-guide`、main ブランチ。
  push = GitHub Pages へ自動反映。公開URL:
  https://n2007osakadensi-art.github.io/Kansai-event-guide/
- 公開版数: **v1295**（index.html `__kgShell='v1295'` /
  pwa-worker.js `CACHE_PREFIX+'v1295'` / tools/pwa/shell.lock）。
  版数はこの3か所＋外部JSの `?v=1295` が常に一致していなければならない。
- 本体は `index.html`（全部入り）。補助: `editor.js`（編集フォーム・
  タイムテーブル貼り付け）、`account.js`（ログイン・同期）、
  `profile-editor.js`、`pwa-worker.js`（Service Worker）。
- イベントデータの正本は Googleスプレッドシート
  「関西イベントガイド公開データ（試作）」
  id `1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw`。
  サイトは開くたびにシートを読む。**コードの更新とデータの更新は別物**。
- GAS本番: **kg-core 2026-12-27c**（詳細は AI-HANDOVER.md §5）。
  リポジトリ内の `kg-core-2026-12-18j.gs` は旧系譜（中身は25a）で、
  **貼り付け厳禁**。

## 絶対禁止（実事故から）

1. **盲目上書き禁止**。手元のファイルが公開版より古い系譜の可能性がある。
   2026-12-27、zip v1293 は v1280 分岐で、盲目上書きすると公開 v1288 の
   v1281〜v1288 が消えるところだった。作業開始前に必ず公開版の版数と
   head を確認し、手元が古ければ三方向マージする（手順は AI-HANDOVER.md §3）。
2. **旧系譜GASの貼り付け禁止**。ファイル名と中身の版数が違うことがある
   （`kg-core-2026-12-18j.gs.txt` の中身は25aで、本番20gの約93関数を欠き、
   貼ると巻き戻るところだった）。GASは先頭行の `// version:` と関数数で
   系譜を確認してから触る。
3. **版数の手作業更新禁止**。シェル構成ファイルを変えたら
   `python3 tools/pwa/bump_shell.py` で版数を上げる（__kgShell /
   CACHE_NAME / shell.lock / ?v= を一括同期）。手で数字だけ変えない。
4. **gate の FAIL 行を読まずに公開禁止**。2026-12-21、括弧1つの構文エラーで
   読み込みが止まったのに stability gate の FAIL を既存分と決めつけて公開した。
   FAIL は全行読み、新規FAILが1つでもあれば公開しない。
5. **連続公開禁止**。修正はまとめて検証してから1回だけ公開する。
   数分で全体公開を繰り返すと GitHub Pages の反映合間に404が出て、
   利用者がサイトを見られなくなる（2026-12-14 実測）。
6. **「公開した＝直った」と報告しない**。実機（KotaのiPhone/PC）で確認
   できていないものは「未検証」と明記する。シートの行・公開版数は
   完了の証明ではない。
7. **同じキューを複数AIで同時に触らない**（掲載キュー、外部AI入力、
   反映待ち、画像レーン等）。担当を分けてから始める（AI-HANDOVER.md §6）。
8. **勝手な削除・統合・改名禁止**。重複の統合は証拠がある場合のみ。
   1部/2部・昼夜・店舗違い・延期前後は別公演として残す。

## 公開前チェック（ワンコマンド）

```
python3 tools/prepublish_check.py
```

構文解析 → bump_shell --check → test_v592（JST）→ functional smoke →
stability gate の順に実行し、FAIL行をすべて表示する。
既知の失敗（test_v592 の artists/readings 閾値1件、stability gate の
既存FAIL）は切り分けて表示するが、**新規FAILがあれば公開しない**。
個別実行は AI-HANDOVER.md §4。

## 同時更新の要点（詳細は AI-HANDOVER.md §3）

- 作業開始前に公開版の版数とリポジトリ head を確認する。
- 版数は公開直前に bump_shell.py で採番する。作業中の仮版数を
  公開物に混ぜない。複数AIが同時に版数を上げたら、後から公開する側が
  最新 head に合わせて再採番する。
- ブランチ/PRが使えるAIはブランチで作業し、main へは検証後に1回で入れる。
  uploadコミットしかできないAI（Arena等）は、公開直前に head を再確認し、
  自分の変更ファイルだけを上げる（全体上書きしない）。
- 競合したら三方向マージ（共通祖先／公開版／自分の変更）。両方の変更を
  残すのが原則で、片方を捨てる場合は理由を記録する。
- 公開後は公開URLが200で新版を返すことを複数回確認してから報告する。

## 報告の作法

- 「動いている／コード修正済み・未公開／未検証／Kotaの操作が必要／
  品質の残り」を分けて報告する。全件完了のような一括表現をしない。
- 変更ファイル一覧、版数、テスト結果（通過/失敗の実数）、gate FAILの
  内訳を添える。
- GASを変更したら個別の .gs ファイルで渡す。変更のないGASを再送しない。
