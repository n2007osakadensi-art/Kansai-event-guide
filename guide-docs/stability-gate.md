# 安定性ゲート（2026-12-20 Kota絶対条件）

Kota指示（2026-12-20 13:06–13:07 JST）:
「サイトが重たくなるPWAが重たくなるフリーズする、画像が読み込めなくなる、差し違えるは絶対にやめてください。本格的にサイトを広められません」「便利な機能も追加していけません。」

## 順序（機能追加より先）

1. **安定性ゲート** `node guide-docs/stability_gate.js --data` を通す。
2. 機能・デザイン スモーク `node guide-docs/functional_smoke_audit.js` を通す。
3. その後にだけ便利機能の追加・公開へ進む。

ゲートがFAILの間は、便利機能の追加と公開を止める。予算（`stability-budget.json`）を上げる変更は、理由を `justification` に書いたレビュー対象の変更として扱い、黙って通さない。所有者疑い件数の上限は下げる方向にだけ動かす。

## ゲートが止めるもの

- 版不整合（shell／PWAキャッシュ／account・editor・profile-editorクエリ）と、予算未再検証の版上げ
- JSバイト予算超過（index/editor/profile-editor/account/pwa-worker）
- タイマー・リスナー・rAF・fetch・render・innerHTML・localStorage書込み・querySelectorAll の無言の増加
- 許可リスト外の5秒未満インターバル、現在の出番1秒タイマーの無条件走査、60秒未満のheartbeat書込み
- 画像タグの lazy/priority・onerror・referrerpolicy 欠落の増加、表示幅1200超、400px超サムネイル取得の増加
- 遅い画像の同一URL再送、opaque応答の画像キャッシュ保存（壊れた画像の固定化）、再検証キュー無制限、完了画像の再走査
- `--data`: シャード内ID重複、墓標IDの再出現、共有画像URL・所有者疑い（会場＋タイトル相違）・`ev<id>`所有者不一致・原寸URL件数の増加

## 限界（未検証として残す）

コード監査とシャード監査であり、iPhone実機の体感・PWA復帰・細い回線・実画像の目視所有確認の代わりにはならない。実機で重い・固まる・画像が出ない報告があったら、ゲートPASSでも未解決として扱い、再現経路をゲートへ追加してから直す。
