# ミニPWA（サブサイト）切り出しガイド（2026-12-27 Arena AI）

関西イベントガイドを土台のまま残し、テーマ別に小さなPWAを切り出すための手順と注意点。
パイロット: `special/nmb48-34th-ajihen.html`（NMB48 握手会ナビ／非公式）。

## 基本思想
- 土台（関西イベントガイド）は触らない。サブサイトは追加のみ
- 各サブサイトは「そのテーマの特設ページ」であり、かつ「PWAとしてインストールできる」単位
- 全てのサブサイトから土台（`../`）へ必ず戻れるようにする

## 2つの切り出し形
1. ディレクトリ型（新規）: `special/<slug>/` に index.html + manifest + icons
2. 単独HTML型（既存）: `special/<name>.html` + `special/<name>.webmanifest` + `special/icons/<name>-*.png` + head差し込み

生成ツール: `tools/pwa/minisite.py`

```sh
# テーマのミニサイト（汎用トップページ型）
python3 tools/pwa/minisite.py --slug circuit-navi --kind theme --name "サーキット応援ナビ（非公式）" \
  --short-name "サーキットナビ" --accent "#0f766e" --initials "SR"
# 指定イベントの特設PWA（ガイドの ?event=<id> を開く）
python3 tools/pwa/minisite.py --slug event-9090 --kind event --event-id 9090 \
  --name "○○ライブ 特設（非公式）" --short-name "○○ライブ" --accent "#c2410c" --initials "CT"
# 特集ページ（シート「まとめページ」のslug）のPWA（#/curated/<slug> を開く）
python3 tools/pwa/minisite.py --slug xmas-2026 --kind curated --curated-slug <特集slug> \
  --name "年末年始特集（非公式）" --short-name "年末年始" --accent "#166534" --initials "NY"
# 既存HTMLをPWA化
python3 tools/pwa/minisite.py --existing special/foo.html --name "…（非公式）" --short-name "…" --accent "#d63384" --initials "XX"
```

- event / curated 型は「入口ランディングページ＋大きなCTAボタン」で、PWAとしてインストールしたあと
  ボタンからガイドの該当イベント／特集ページを開きます（scopeは各PWA配下に限定）。
  実際の掲載情報はガイド本体が正（二重管理しない）。
- 土台への導線（../../ = ガイドのルート）は全テンプレに組込み済み。

## インストール条件（OS別）
- Android（Chrome/Edge）: HTTPS・有効なmanifest・192/512アイコンがあれば「アプリをインストール」可。
  scopeをサブディレクトリに絞れば、同じドメインから別々のPWAを何個でも共存インストールできる。
- iPhone/iPad（Safari）: manifest解釈は不完全。`<link rel="apple-touch-icon">`（PNG 180）と
  `apple-mobile-web-app-capable` / `apple-mobile-web-app-title` メタタグを併記すること（本ツールが自動で入れる）。
  "ホーム画面に追加" からのみ追加でき、インストールプロンプトは出ない。share_target非対応。
- PC（Chrome/Edge）: アドレスバーのインストールアイコン。

## スコープ設計
- start_urlとscopeをそのページ（単独型）またはそのディレクトリ（新規型）に限定する。
- scope外への遷移はPWAウィンドウではなくブラウザで開く（意図的な挙動。土台へ戻る＝ブラウザで土台が開く）。
- ルートのService Worker（pwa-worker.js）はサブサイトにも共有される（ナビゲーションはネットワーク優先→キャッシュフォールバック）。サブサイト専用SWは作らない（二重管理防止）。

## 公式/非公式の線引き（重要）
- 非公式（ファン・愛好家）サイトは、対象物の名称を説明的に使うこと自体は一般に許容されやすいが、
  次は避ける: 公式ロゴ/公式配色の模倣、「公式」「公認」表記、購買を誤認させる表現、権利者の声明。
- 「公認」を名乗るには主催者・権利者との合意が必須。申し出→書面合意が必要で、こちらから認定はできない。
- 名前の末尾に（非公式）を入れる／本文に免責文を置く（テンプレに組込み済み）。
- ストア公開にはプライバシーポリシーと連絡先が必須。AdMob等を入れるなら利用規約も。
- これは法律相談ではない。商用化・大きな集客を見込む段階では専門家に確認すること。

## ストア展開の現実
- Google Play: PWAは直接登録不可。TWA（Trusted Web Activity）＋ Bubblewrap / PWA Builder で変換。
  必要: Play Console 25ドル(一回)・/.well-known/assetlinks.json（SHA-256フィンガープリント、GitHub Pagesの静的ファイルで設置可）・512アイコン・スクリーンショット・プライバシーポリシー。
- Microsoft Store: PWA Builder でそのまま提出可能。
- Apple App Store: PWAをそのまま提出不可。WKWebViewの殻（Capacitor等）が必要で、ガイドライン4.2（最低限の機能性）で
  リジェクトされることが多い。通すにはプッシュ通知・カメラ・オフライン機能などネイティブらしい付加価値が必要。
  最優先なら Play / Microsoft Store を先に。App Storeは設計してから判断。

## 運用チェックリスト（新規サブサイトごと）
1. minisite.pyで雛形生成（非公式表記・土台への導線あり）
2. コンテンツを特設ページとして肉付け（公式発表のリンク・掲載条件メモ）
3. manifestとapple meta が入っているか（view-sourceで確認）
4. Android/Chrome で実機インストール確認（専用アイコンで別アプリとして入るか）
5. iPhone/Safari でホーム画面に追加確認（アイコンはapple-touch-iconが出るか）
6. 特集ページ（#/curated/...）と結びつけて土台から導線を作る（任意）
7. （ストアへ出す段階になったら）assetlinks.json設置→TWA化→Play Console

## やらないこと
- 既存の土台本体（index.html）・タイムライン・Wikiへの手出し（Museとの衝突回避）
- サブサイト内に「新しい掲載データベース」を作る（土台のシート＋特集ページへのリンクに徹する）
