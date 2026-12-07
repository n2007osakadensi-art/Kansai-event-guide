# GEMINI.md — 関西イベントガイド（スマホ対応版）で作業するGeminiへの指示

正本リポジトリ: `n2007osakadensi-art/Kansai-event-guide`（main ブランチ＝そのまま公開サイト）
公開URL: https://n2007osakadensi-art.github.io/Kansai-event-guide/

**作業前に必ず `DEVELOPERS.md` と `AGENTS.md` を全文読むこと。**
食い違う場合は `DEVELOPERS.md` を正とする。

## 絶対ルール（要点）

- **変更は最小範囲。** 触る仕組みを共有している箇所を先に洗い出し、修正後に
  その近傍も確認する。対象箇所だけの確認で「完了」にしない。
- **版数は2か所同時に上げる**: `index.html` の `window.__kgShell='vNNN'` と
  `pwa-worker.js` の `CACHE_NAME`（同じ `vNNN`）。
- **公開条件**: `node test_v592.js` が全件パス（現在79件）。失敗したら公開しない。
- **公開はプルリクエスト経由が原則。** main へ直接 push しない
  （運営者が明示した場合を除く）。マージ＝公開（GitHub Pages、反映まで1〜3分）。
- 公開後は公開URLで新版数と変更機能を実確認してから報告する。
- 実機で不具合が出たら原因究明より先にロールバックする。
- データ系JSON（`dict.json` / `artists.json` / `venues.json` / `readings.json` /
  `event-images.json`）はシートの写し。手で編集しない。
- gviz 読み込みの `headers=1`（先頭チャンクのみ、以降 `headers=0`）と、
  詳細カバー率ガード・件数ガードを壊さない。判定は解析後の件数と
  `parsedNumHeaders=1` で行う。
- カテゴリは増やさない。外部リンクは一次情報のみ。詳細は `DEVELOPERS.md` §5。

## 作業報告の形

変更内容／新版数／テスト結果／プルリクエストのURL／公開URLでの確認結果。
