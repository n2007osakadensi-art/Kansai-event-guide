# Arena 強化計画（2026-12-29 作成 → 同日夕方 更新）
この版での実装状況: D=受け皿GAS＋埋め込み側フック（既定空）まで／F=S1シャード生成スクリプトまで／C=ログアウト同期の小さい修正（未公開）／E=仕様のみ。いずれも公開はKota承認後。

位置づけ: 引き継ぎ書（2026-12-29 01:50 JST）と `guide-docs/stability-gate.md`（Kota絶対条件 2026-12-20）に従う。
機能追加より先に安定性を固める。既存表示・検索・詳細・編集を壊さず、小さく・回帰つきで進める。

## 現状実測（2026-12-29 早朝 JST）
- 公開: `https://n2007osakadensi-art.github.io/Kansai-event-guide/` → `__kgShell = v1332`（200 / 約3.7MB）。※CDN経路含む・実機未確認
- `origin/main` = `99d1e7f3`（v1332＋event 14174 画像フォールバック）
- Arena ローカル旧16コミットは Muse 再実装へ取り込み済みを確認し `backup/arena-local-20261229` に退避のうえ `main=origin/main` へリセット。Arena独自分（minisite.py 等）を再適用して `33f417c9`。回帰 ALL PASS
- 本番GAS = kg-core 2026-12-27d デプロイ158。28a/28b/28c は貼り替え未実施。公開データ同期は停止中（id5290損失ガード／ID衝突 12693〜12705 の13件）
- 安定性ゲートの perf 計測は `perf-unverified` でFAIL相当（実機操作性能が未計測）。画像成功率は2026-12-20実測60/60成功・平均154KB/枚

## Kota がボトルネックになっている事項（着手待ち）
1. v1332 公開の実機確認（一覧が全件読めるか／反映待ちが減るか／一般閲覧者の反映待ち自動取得停止が効くか）
2. GAS 貼り替え: 28a（intake走査回転を本体タブ含め修正／KG_CONFIG未定義→NaN化対策・27b固定値退避を含む）→ 28b（28a収録＋CacheService kvキャッシュ90KB/6h・verifyGoogleUser_ をSHA-256鍵+JWT有効期限連動の最大5分キャッシュ化＝UrlFetchApp 2万回/日削減）→ 28c（28b収録＋チケットURL差し違え隔離）。28a/28b/28cの最新は28cで、いずれも27dを包含する累積版。→ 既存デプロイを新バージョンで。新規デプロイを作らない
3. id5290 と ID衝突13件の裁定。裁定なしに同期を再開しない／同一ID別公演を自動統合・削除・振り直ししない
4. 安定性ゲート用の実機操作性能計測（同一条件で記録を `guide-docs/perf-measurement.json` へ）
5. ストアPWAタブ／timeline・curated PWA の実機インストール確認（iOS/Android）

## 私（Arena）側の作業順序（A→F、未実装はこの文書が最新版）
A. v1332 実機確認結果を待ち、異常があれば再現手順つきで修正
B. GAS 28a/28b/28c 反映後の動作確認（pagefetch/imagefetch/nowget が動くか、差し違えガードが効くか）
C. 信頼性の実効確認: 部分取得・反映待ち・ログアウト同期・チケット／画像差し違えの再発防止チェックリスト化と、ログアウト経路の優先潰し（実装は v1332 系と干渉しない小さい版だけ）
D. 計測0点（下記）
E. 埋め込みの濃淡化（設置数のビーコン化・共有文生成・ICS/カレンダー導線・RSS/JSON）
F. 帯域・静的化の設計（月別・カテゴリ別JSON＋差分取得。Pages→CDN併用の分岐点はPV月10万目安）

## D. 計測0点（受け皿GAS作成済み・埋め込み側フックは既定空＝無効のまま。有効化はKota承認後）
- 成否指標と手順の詳細は `docs/arena-measurement-impl.md`、受け皿は `apps-script/kg-beacon.gs`（別プロジェクトへ貼る・本番無改修）。埋め込みの `EMBED_BEACON_URL`（special/embed.html、既定空）にURLを設定した時だけ1x1ビーコンが発火。
- 目的: 「10万U／100万PV」への到達可否を推測でなく数字で判断する。新機能の羅列でなくゲートに載せる。
- 指標（privacy-light、Cookieレス、PIIなし）: 訪問数（日/週/月）、UU相当（日付ハッシュ＋UA簡易）、埋め込み設置数と初回表示回数、イベント詳細→外部チケットURL遷移数、反映までの中央値時間（編集送信→一覧反映）、画像読込成功率。
- 実装案: 埋め込み（embed.html）から出典ドメイン＋バケット統計のみ送る軽量ビーコン（1x1 GIF相当）。保存先は Google Sheets か Cloudflare Worker（無料枠）。本体ページへの計装は KoA 承認後。
- 既存の `guide-docs/perf-measurement.json`（画像性能）と `stability-gate.md`（安定性ゲート）を壊さず、 Dの指標を別シート/別ファイルに分ける。

## F. 静的化・帯域（S1シャード生成スクリプト作成済み＝読み替えは未実装。設計詳細は `docs/arena-static-data-design.md`）
- S1: `apps-script/kg-mart.gs`（別プロジェクト・本番無改修・Driveへ月別mart JSON＋index.jsonを出力）。S2（管理者フラグで読み替え）以降は未実装・承認後。
- 現状: イベントデータは Google Sheets 経由（gviz/JSONP相当）、アーカイブ詳細を600件分割×4並行（v1332）。15万件級では直読みが律速になる。
- 方針: 表示パスは変えず、データ供給だけを段階置換: 月別・地域別・カテゴリ別の事前結合JSON（例: `data/mart-YYYY-MM.json`＋インデックス）をGAS日次トリガーで生成→Pages/CDN配信。差分ハッシュで端末の更新チェックを軽くする。
- 画像: WebP化＋幅段階（400/800/1200）。Pages帯域の目安(≈100GB/月)を超えたら画像だけCDN（Cloudflare Images等）。分岐点はPV月10万／月あたり。
- アカウント同期: イベントデータと切り離し済み（小さい情報だけ userdata 同期）はMuse仕様どおり維持。

## C. 信頼性・ログアウト同期（小さい修正1件を実装・未公開）
- Google側ログアウトで会員コード側の推し・お気に入りが未送信のまま `wipeLocalUserData` で消える経路を修正（account.js。v1333候補）。詳細・提案（未実装）は `docs/arena-logout-sync-audit.md`。
- 公開データ同期（events読み戻し13,438行）・id5290・ID衝突12693〜12705は引き続き停止中＝裁定なしで触らない。

## E. 流通導線（仕様のみ）
- 埋め込み計測化（Dとセット）／共有文コピー／ICS／RSS・JSON／QRカード。実装はE-1から順に、Kota承認後。詳細は `docs/arena-distribution-spec.md`。

## やらないこと（ガードレール）
- ID衝突（id5290 含む）とデータ同期の裁定なし再開／自動修復／自動振り直し
- Museの公開工程・v1332 実装の巻き戻し／上書き
- 未承認の index.html 本体への大幅な手出し、SNS連携強化や新機能の独断追加
- 予算の根拠なき緩和（stability-gate）
- push（Museの公開工程に委ねる）
