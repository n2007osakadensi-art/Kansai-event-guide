# 回帰ハーネス（tools/regression/）

**更新のたびに同じバグが新しく入らないためのガードです。** 運営方針（OPERATIONS.md）の
「作業のたびに確認」を機械化したものです。機能開発の前に、また commit/push の前に必ず回してください。

## 使い方

```sh
sh tools/regression/run.sh
```

- 終了コード 0 = 全通過、1 = 失敗（失敗したチェック名と理由が出ます）
- 静的チェック（数秒）→ ブラウザスモーク（約1分、Playwright と chromium が必要）
- ローカルサーバ（:8765）は未起動なら run.sh が自動で立てます

個別実行:

```sh
python3 tools/regression/static_checks.py          # ブラウザ不要
python3 tools/regression/browser_smoke.py --base http://127.0.0.1:8765
```

## 何を守っているか（過去に入った実事故ベース）

| チェック | 守る事故 |
|---|---|
| `__kgShell` と pwa-worker `CACHE_NAME` の一致 | v1275: シェルを変えてもSWキャッシュ版数を上げ忘れ、利用者に旧版が残り続けた |
| シェル内容ハッシュと shell.lock の一致（bump 忘れ検出） | v1275事故の構造的防止（2026-12-25）。`python3 tools/pwa/bump_shell.py` で解消 |
| JSONPの `delete window[cbName]` 禁止 | v1275: 応答前にコールバックを削除し `__kgSheetCbN is not defined` |
| `rows.length < CH` 早期終了の禁止＋MAXCH≥16 | v1274: gvizの非表示行省略でchunk取得が全停止し約4,997件しか出なかった |
| フォールバック表の https・形状・オーナーID一致 | 別イベントの画像が差し替わる／壊れたURLが静かに無効になる |
| 全件ロード（allEvents>10,000） | 上記chunk停止の退行 |
| 深いリンク ?event= が開く＋param消える | v1276: キャッシュ初回描画でパラメータを早期消費し時々開かない |
| 検索・モーダル・pageerrors 0・主要アセット HTTP<400 | 日常の操作坏了全般 |

## 失敗したら

1. 失敗したチェック名とメッセージを読む（原因の当たりが書いてあります）
2. 直したらもう一度 `sh tools/regression/run.sh`
3. 通ってから commit。push 後に公開面でも1回だけ目視（GitHub Pagesは最大10分キャッシュ）

新しい事故が出たら: この表に行を足し、同じ現象を再発させるチェックを static_checks.py か
browser_smoke.py に追加してから修正を入れてください（チェック→赤→修正→緑の順）。
