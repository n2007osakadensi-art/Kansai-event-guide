# 複数AIでの作業分担・版数・引き継ぎのルール（multi-ai-handoff）

2026-12-25 確定（運営者 Kota 方針）: イベント情報の更新はさまざまなAIから行い、
サイト設計・改修は **Arena AI をメイン**に触っていく。Muse への引き継ぎと、
AIが変わっても同じ品質で作業を続けるためのルールをここに定める。
既存のルール（`AGENTS.md`／`DEVELOPERS.md`／`guide-docs/site-design-rules.md`／
`guide-docs/release-checklist.md`）と矛盾しない範囲での補強であり、食い違いは
`DEVELOPERS.md` を正とする。

## 1. 役割の既定

| 担当 | 実行するAI | 入口・手順 |
|---|---|---|
| イベント調査・既存分の二重チェック・外部AI入力への提出 | どの外部AIでも（Gemini / GPT / Claude / Grok / Arena AI 等） | `docs/instruction-for-ai.md` の指示文＋`guide-docs/external-ai-submission.md`（提出先は「外部AI入力」タブ1か所） |
| 本体への登録・シート同期・画像・定期ジョブ・クローラー | Muse（環境ごと引き継ぎ） | `guide-docs/workflow.md`／`OPERATIONS.md` |
| サイト設計・改修（index.html / *.js のシェル側） | **Arena AI メイン**。Muse・Gemini等も本書の手順で担当可能 | 本書 §2〜§4＋`guide-docs/site-design-rules.md`＋`guide-docs/release-checklist.md` |
| push（=公開） | PAT（認証情報）を持つ環境のAI・運営者 | 本書 §4。PR経由が原則（`AGENTS.md`） |

## 2. 版数ルール（複数AIでも衝突させない）

- 版数は**公開した瞬間に意味を持つ**。手元の作業ブランチの版数は仮置きでよい。
- **公開時の手順**: push 直前に `origin/main` を取り込み、自分の手元より main が
  進んでいたら rebase し、版数を「**公開時点の live 版数 + 1**」へ振り直してから公開する。
  （例: live が v1276 のまま自分の v1277 を出す → v1277 で公開。先に誰かが v1277 を
  出していたら → 自分の変更は v1278 に振り直して公開）
- `__kgShell`（index.html）と `CACHE_NAME`（pwa-worker.js）は**必ず同値**に上げる。
  feed 側を変えたら `feed/feed-worker.js` の版数も（既存ルールどおり）。
- 飛び番・空番は作らない。利用者端末の更新は SW キャッシュ版数比較で行われるため、
  整番運用は「誰がいつ何を出したか」を追跡可能にするための運用規律。
- 版数を上げたのに公開していない変更が積み上がっている状態を作らない。
  未公開変更は §4 の台帳（下記「現在の状態」）に必ず記録する。

## 3. 作業の引き継ぎプロトコル（AI↔AI・環境をまたぐ）

AIの実行環境は作業ファイルが揮発することが普通（例: Arena AI の `.cache`）。
**パッチ交換を正本の受け渡しとし、文書と検証結果をセットで引き継ぐ。**

1. **実装は commit 単位**。メッセージは「vNNN 何を直したか」（1行目・日本語可）。
2. **パッチ化**: `git format-patch origin/main`（ブランチ全体）または `-N`（直近N件）。
   出力したパッチファイルは**揮発しない場所へ保存**して相手に渡す
   （Arena AI 側の恒久置き場: `kansai-ops/payloads/site_vNNN/`）。
3. **受け側**: `git am <patch...>` で適用。競合したら当該関数の近傍を手当てし、
   版数を振り直してから公開する。
4. **検証セット（引き継ぎに必ず付ける・ブラウザ不要で再現できること）**:
   - `node test_v592.js` の結果（passed/failed の件数）
   - `python3 tools/regression/static_checks.py` → ALL PASS（版数一致を含む）
   - `node guide-docs/stability_gate.js --data` の結果（下記「ゲートの現状」参照）
   - 変更機能の実データでの確認結果（該当IDの描画例など）
5. **検証は新鮮 clone + am で再現できること**。パッチ1枚から同じ結果が出ない
   引き継ぎは未完了として扱う。
6. **未検証事項は明記する**（運営者の実機確認が必要な表示等。既存ルールどおり）。

### テストの合格基準（現実の取扱い・2026-12-25）

- `node test_v592.js` は v1276 時点で **2020 passed / 66 failed** がベースライン。
  66件は版数ピン留め（`__kgShell='v1274'` 等を期待）の**陳腐化した既存アサーション**で、
  v1275・v1276 の公開時に掃除されなかったもの。`AGENTS.md` の「全件パス（現在79件）」は
  この点で陳腐。
- **当面の合格基準**: ① failed がベースライン（直近公開版の件数）より**増えないこと**
  ② `static_checks.py` ALL PASS ③ 安定性ゲートの FAIL **件数・種類がベースラインより
  増えないこと**。陳腐行の掃除（期待版数の更新か、アサーション自体の削除）は別作業として
  どのAIでも実施してよい（削除は履歴が分かる形で）。

### 安定性ゲートの現状（2026-12-25 計測）

- ゲートは **v1276 の時点で既に 15 FAIL**（予算 `stability-budget.json` が v1274 で
  停留、perf 計測が v1239 で停留、index.html 等のバイト超過、画像所有者・原寸URLの
  しきい値超過）。v1275・v1276 の公開時に予算・計測が更新されなかったことが原因で、
  特定の変更の問題ではない。
- v1277（タイムテーブル日付帯）は **FAIL 件数・種類を増やしていない**
  （index.html のコード約6KB分の成長のみ。addEventListener / rAF / innerHTML /
  querySelectorAll の各カウントはベースラインと同一）。
- **予算更新・perf再計測・ゲートの再グリーン化は未消化タスク**。どのAIが担当してもよいが、
  予算を上げるときは `stability-budget.json` の `justification` に理由を書くこと
  （`guide-docs/release-checklist.md` の規定）。

## 4. push（=公開）と事故時の担当

- **PAT は運営者が管理**。push は PAT を持つ環境が実行する（PR経由が原則）。
  PAT が無いAIは「commit + パッチ + 検証結果」までを行い、台帳に未pushとして残す。
- push 後は公開URLで `__kgShell` の新版数と変更機能を実際に確認してから報告する
  （Pages のキャッシュで最大10分遅れ。古い版数のまま判定しない）。
- 公開後に実機で不具合が出たら、**原因究明より先にロールバック**（直前の版の
  ファイル一式を復元して push し直す）。どのAIが発見しても同じ手順。

## 5. 現在の状態（この節は push のたびに更新する）

- **公開**: v1276（commit 85af9090、2026-12-24時点の main）
- **未push**: v1277 タイムテーブル日付帯修正＋複数AI運用ルール＋送信停止対策
  （ブランチ `tt-date-bands-v1277`、パッチ3枚: ①本体修正 ②本書の追加
  ③送信停止対策＝editor-config.js/editor.js の「送信しています…」固まり対策
  〔fetchタイマーをjson()読み取りまで延伸＋送信キュー120秒watchdog〕）。
  PAT 待ち。詳細はコミットログと運営者側の恒久フォルダ
  （`site_v1277/FIX_REPORT.md`・`site_v1277/0003-v1277-send-queue-hardening.patch`）参照。
- **既存の未push**: GAS 分支 `multi-agent-dup-guard-20261125`（commit e525acba）。
- **未消化タスク**: ゲートの再グリーン化（§3 ゲートの現状）／test_v592.js の
  陳腐FAIL掃除／14034 col12 料金の運営者裁定。
