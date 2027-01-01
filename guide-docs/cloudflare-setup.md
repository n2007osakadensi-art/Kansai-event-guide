# Cloudflare Phase 3 セットアップ手順（koto/ユーザー作業・2026-12-31）

目的: 画像配信を Cloudflare R2（egress 無料）へミラーし、GitHub 単一障害点と
jsDelivr 依存を下げる。**Pages へ完全移管する話ではない**（サイトは GitHub Pages のままでよい）。

## 1. R2 バケット作成（5分）
1. Cloudflare ダッシュボード → R2 → Create bucket
   - 名前: `kansai-event-guide-images`（任意、以下 `R2_BUCKET`）
   - ロケーション: Asia Pacific（既定で可）
2. Public Access: "Allow Access"（r2.dev サブドメイン）を有効化、またはカスタムドメイン
   （例 `images.example.com` を R2 に CNAME）を割当。
   有効化した公開ベースURLを控える → 後で `KG_PUBLIC_BASE` に設定。
3. R2 → Manage R2 API Tokens → Create API token
   - Permission: Object Read & Write / 対象バケットのみ
   - 控える値: Access Key ID / Secret Access Key / Account ID

## 2. GitHub 側のシークレット登録（メインリポジトリ）
Settings → Secrets and variables → Actions → New repository secret:
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_ACCOUNT_ID`
- `R2_BUCKET`

## 3. ミラー実行
Actions → `mirror-images-to-r2` → Run workflow（手動のみ・--delete なし＝追加専用）。
1006枚規模なら数分。Actions → ログの `mirrored N files` を確認。

## 4. 公開ベースURLの切替（任意・新規保存分のみ）
Apps Script スクリプトプロパティに `KG_PUBLIC_BASE=https://<公開ベース>` を設定。
以降の新規画像の `imageUrl` は R2 公開URLになる。
既存 URL は jsDelivr（GitHub画像リポジトリ）を参照したままでよい。
全量を R2 に向ける場合は `画像移行_20261231` タブの
`newUrl` を参照して別途一括置換（要承認・BACKUP必須）。

## 5. Pages fallback（任意）
GitHub Pages 障害時の避難先として Cloudflare Pages にこのリポジトリを接続すると
同一コンテンツが `*.pages.dev` で配信される。設定のみで費用はかからない。
接続はユーザー作業（リポジトリ選択＋ビルドコマンドなし）。

## D1（任意・今回は未実装）
スタンプ等の軽量書き込みを GAS→D1 へ移す案はあるが、書き込み経路の差し替えは
影響範囲が大きいため、R2 安定後の別タスクとする。

## 費用見込み
- R2: 10GB/月まで無料・Class A/B 上限内は無料。1006枚≒200MB、書込は初回のみ。
- Pages: 無料（商用利用可の範囲、詳細は利用規約確認）。
- D1: 無料枠 5GB/日5M読み出し。今回は不使用。
