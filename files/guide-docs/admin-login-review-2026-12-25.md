# 管理者モード・ログインの見直し（2026-12-25、Arena AI）

## 依頼（Kota）
「管理者モードでのログインが不具合、不安定になったようなので見直しを。そうしないと直接サイトで更新できません。」
報告シンプトム: PWAで「ログイン中（同期OK）」と表示される。

## 認証・管理経路の構造（コード調査で確定）
- 管理者の有効化はGoogleログイン時の自動判定のみ（`noteAdminAccount()`：Googleメールのsha256が埋め込みハッシュと一致したら端末に `kg_admin_mode_v1=1` を保存）。パスフレーズ方式は2026-11-27廃止。
- ヘッダー表示は `stateLabel()`（account.js）→ 従来は無条件に「ログイン中（同期ON）」「管理者モード（同期ON）」。
- 実際の管理者認可は、編集送信時にGAS編集用ゲートウェイ（editor-config.js uploadEndpoint、kgSendPayloadNow）へ`idToken`を添付し、GAS側が本人か検証する方式（editor-config.js / editor.js submitter判定）。ゲートウェイ未認証なら「管理者の保存には Google ログイン（本人確認）が必要です」で送信自体が止まる（無言で適用されることはない）。
- `kgCurrentIdToken()` は認証復元を最大16×500ms待つ。`kg_admin_mode_v1`が残っていれば待つが、待っても戻らない場合は空を返し、送信はブロックされる。
- PWA（app.webmanifest display:standalone）では、Googleログインはポップアップ優先・失敗時リダイレクト自動切替（account.js）。実機で「最後まで進んでもログインにならない」事象が記録されており（同コメント）、ホーム画面アプリではGoogle側の制約で完了しないことがある。
- 同期の実体は `udPullMerge()` 成功時のみ `markSynced()`（kg_last_sync_v1=現在刻）が呼ばれる。失敗時は noteCloudFail が `kg_last_cloud_err_v1={m,t}` を記録。syncPanelRender は最終同期時刻とエラーをパネルに表示するが、ヘッダー文言は反映していなかった（＝「表示は同期OKだが実際は失敗」という報告の主因）。

## 今回入れた対応（最小・表示と診断の誠実化）
1. ヘッダー文言を実態連動に（account.js stateLabel/syncHealth/syncVerdict）: エラー>成功の時は「同期エラー」、成功記録あり=「同期ON」（従来文言を維持）、記録なし=「未同期」。
2. 管理者パネルに「管理者認識」行と「この端末の管理者認識を再確認する」ボタンを追加（adminRecheck()）。sha256照合と強制IDトークン取得で、管理者として認識されているかを画面に出す。誤認識（非管理者Google）なら印を解除し、再ログインで復帰する旨を表示。
3. PWA（standalone）ではログインフォームに「ログインが完了しないことがある／ブラウザで開く／会員コードはアプリ内でも使える」旨のヒントを表示。
4. SWシェル版数を v1277 に更新（index.html __kgShell と pwa-worker.js CACHE_NAME を一致。static_checks が検査）。
5. OPERATIONS.md に変更履歴を追記。

## 意図的に変えていない点
- 管理者モードの仕組み（端末ローカルの印＋GASゲートウェイでの本人確認）は維持。ポップアップ優先・リダイレクト自動切替の既存ロジックも維持。
- 会員コード経路・同期経路・送信経路・GASゲートウェイのコードは未変更。
- `kg_admin_mode_v1` は従来どおりGoogleログアウトでは消えない（パネルの「管理者モードを解除する」でのみ消える）。今回の変更はその印の「見え方」と「自己確認手段」の追加のみ。

## 検証 / 未検証
- 検証済み（ローカル）: tools/regression/run.sh 全通過。Playwrightで: 管理者フラグのみの端末でヘッダーが「管理者モード（未同期）」、パネルの警告表示、再確認ボタン押下でGoogleログイン警告、pageerrors 0。デスクトップではPWAヒント非表示。
- 未検証（Kota実機が必要）: PWA上でのGoogleログイン完了、管理者登録・修正の送信E2E、ヘッダー「同期エラー」表示の実感、他端末での再確認ボタン。
- ゲートウェイの生存は確認済み: GET https://script.google.com/macros/s/AKfycbzkh_zMgrR4FW-KQhJcWccIPC2J4WoczVX2nwvd26k_RYpu493jC4lEU2DrRT5e-MwN/exec → {"ok":true,...,"version":"kg-core 2026-12-20g"}（2026-12-25 確認。POSTは送信していない）。
