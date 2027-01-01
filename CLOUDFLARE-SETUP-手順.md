# 関西イベントガイド — Cloudflare 強化 セットアップ手順（初心者向け）

> この手順は「そもそも何やるのか」「どうやってやるのか」を、技術的に不懂でも
> 一から順にやれるように書いてあります。ZIP の中身を GitHub にあげて、
> Cloudflare にデプロイし、スプレッドシートのデータを D1 に移行するまでの
> 一連の流れです。

---

## 0. まず結論：ZIP の中身を GitHub にアップロードしていい？

**はい、それで正しいです。** ZIP をそのままアップするのではなく、
**中身を展開して、既存リポジトリの「正しい場所」に配置**します。

「なぜ？」→ このサイトはもともと GitHub 上のリポジトリ（`n2007osakadensi-art/Kansai-event-guide`）が土台です。
Cloudflare の強化ファイルは**そのリポジトリの中の一部**として追加する形なので、
GitHub に上げて公開（push）するのが正しい手順です。

### ZIP の中身と、配置する場所の対応表

ZIP（`kansai-event-guide-cloudflare-2026-11-25.zip`）を展開すると、中身は次のようになります。
これを既存リポジトリの対応する場所へ配置します。

| ZIP の中身 | 配置先（リポジトリ内） | 説明 |
|---|---|---|
| `index.html` | `index.html`（**上書き**） | 本体。読み込みロジックを更新した版 |
| `cloudflare/`（フォルダ一式） | `cloudflare/`（**新規追加**） | Cloudflare の設定・Worker・スキーマ |
| `.github/workflows/cloudflare-deploy.yml` | `.github/workflows/`（**新規追加**） | push で自動デプロイする設定 |
| `apps-script/kg-d1-bridge-2026-12-31.gs` | `apps-script/kg-d1-bridge-2026-12-31.gs`（**上書き**） | スプレッドシート→D1 の時差反映ブリッジ |

> **ZIP ファイル自体は GitHub に上げなくてOK**です。中身を展開して、上記の場所に配置してください。

---

## 1. やることをまず把握する（3 つの作業）

全体はこれだけです。順にやっていきましょう。

1. **GitHub にファイルを追加して公開する**（ZIP の中身を配置）
2. **Cloudflare にデプロイする**（GitHub に上げるだけで自動、または手動）
3. **スプレッドシートのデータを D1 に移行する**（GAS スクリプトで同期）

> 用語の説明：
> - **GitHub**：ファイルの保管場所・公開場所。これが土台。
> - **Cloudflare**：ウェブサイトを高速に配信するサービス。無料枠で使える。
> - **D1**：Cloudflare のデータベース（スプレッドシートのコピーを置く場所）。
> - **GAS**：Google の「Apps Script」。スプレッドシートを自動操作するスクリプト。

---

## 2. 手順①：GitHub にファイルを配置して公開する

ZIP の中身を既存リポジトリに置きます。2 つの方法がありますが、**方法A（Web画面）が一番簡単**です。

### 方法A：GitHub の Web 画面で配置（推奨・簡単）

1. **ZIP を展開**する。
   - パソコンに `kansai-event-guide-cloudflare-2026-11-25.zip` をダウンロードし、展開します。
   - 展開すると `kg-cf-pkg/` というフォルダができ、その中に上記の対応表のファイルが入っています。

2. **GitHub のリポジトリ画面**を開く。
   - アドレスバーに `https://github.com/n2007osakadensi-art/Kansai-event-guide` と入力。

3. **ファイルをアップロード**する。
   - リポジトリ画面で「Add file」→「Upload files」をクリック。
   - 展開したフォルダ（`kg-cf-pkg/`）の中身をドラッグ＆ドロップでアップロード。
   - **注意**: フォルダごとアップすると、中身のパス（`cloudflare/`、`.github/workflows/`）がそのまま保たれます。

4. **上書き確認**。
   - `index.html` と `apps-script/kg-d1-bridge-2026-12-31.gs` は既存ファイルの**上書き**になります。
   - GitHub が「This file was modified」といった上書きの表示が出る場合、「Keep my version」ではなく**変更を反映（Commit changes）**を選んでください。

5. **「Commit changes」** ボタンを押して公開（push）します。

### 方法B：git でコミット（普段 git を使っている場合）

```bash
# ZIP を展開した中身をリポジトリに配置（既存のリポジトリディレクトリで実行）
# cloudflare/ は新規、index.html と kg-d1-bridge は上書き
cp -r kg-cf-pkg/cloudflare .
cp kg-cf-pkg/index.html .
cp kg-cf-pkg/.github/workflows/cloudflare-deploy.yml .github/workflows/
cp kg-cf-pkg/apps-script/kg-d1-bridge-2026-12-31.gs apps-script/

# 変更を追加・コミット・公開
git add cloudflare .github/workflows/cloudflare-deploy.yml index.html apps-script/kg-d1-bridge-2026-12-31.gs
git commit -m "Cloudflare 強化セット（2026-11-25）"
git push
```

> **ここで公開（push）した時点で、Cloudflare への自動デプロイが走ります**（手順④の GitHub Actions が有効なら）。

---

## 3. 手順②：GitHub Secrets に Cloudflare のトークンを設定する

GitHub から Cloudflare を操作するために、**Cloudflare の API トークン**を GitHub に教えてあげます。
**クレジットカード不要・Cloudflare 無料枠**でできます。

### 3-1. Cloudflare の API トークンを作成する

1. Cloudflare のダッシュボードを開く（`https://dash.cloudflare.com`）。
2. 右上のプロフィール→「My Profile」→「API Tokens」を開く。
3. 「Create Token」→「Create Custom Token」（カスタムトークン）を選ぶ。
4. 権限を設定：
   - **Account** → **Workers & Pages** → **Edit**（編集）を許可。
5. 「Continue to summary」→「Create Token」で作成。
6. 出てきた**トークン値を控える**（あとで GitHub に入れる）。

> このトークンは Cloudflare アカウントを操作するだけの「鍵」です。他人には教えなくて大丈夫です。

### 3-2. GitHub の Secrets に設定する

1. GitHub のリポジトリ画面で「Settings」→「Secrets and variables」→「Actions」を開く。
2. 「New repository secret」をクリック。
3. 次を2つ登録する：

| Secret の名前 | 入れる値 | 説明 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | 手順3-1で作成したトークン | Cloudflare を操作するための鍵 |
| `SYNC_TOKEN` | 自分で決めた英数字（例：`kg-sync-xxxxxxxxxxxx`） | D1 同期用の合鍵。**GAS側と同じ値を使う** |

> **SYNC_TOKEN は自分で決めた値**にしてください。この値を GAS スクリプト側にも同じように入れるため、
> あとで覚えておく必要があります。ランダムな長文を選んでOKです。

---

## 4. 手順③：Cloudflare にデプロイする

ファイルを GitHub に上げて Secrets を設定したら、**自動でデプロイされます**（GitHub Actions）。

### 自動デプロイ（推奨）

1. 手順②でファイルを push したあと、GitHub のリポジトリ画面で「Actions」タブを開く。
2. 「Cloudflare Deploy」というワークフローの実行が見える。
3. 数分で完了する。青字（成功）になっていればOK。
4. 成功したら、`https://kansai-event-guide.pages.dev` を開いて、サイトが表示されるか確認。

> **もし Actions が走らない・失敗する場合**は、手順④の手動デプロイを試してください。

### 手動デプロイ（バックアップ・確認用）

ローカルで直接 Cloudflare にデプロイする方法です。手動で進捗を見たい場合はこちら。

```bash
# 1. ツール（wrangler）をインストール
npm install -g wrangler

# 2. Cloudflare にログイン（ブラウザが開く）
wrangler login

# 3. 環境変数を設定（手順3-1のトークン）
export CLOUDFLARE_API_TOKEN="ここで作成したトークン"

# 4. デプロイスクリプトを実行（cloudflare/ フォルダで）
cd cloudflare
bash deploy-cloudflare.sh
```

このスクリプトが、D1 データベース・R2 バケットの作成、スキーマ適用、Pages へのデプロイを一気通貫でやってくれます。

---

## 5. 手順④：スプレッドシートのデータを D1 に移行する（初回同期）

Cloudflare 側の準備ができたら、**スプレッドシート（正本）のデータを D1 に移行**します。
これは GAS スクリプト（`kg-d1-bridge`）を貼り付けて実行します。

### 5-1. GAS スクリプトを貼り付ける

1. スプレッドシート（公開データ本体）を開く。
   - アドレス：`https://docs.google.com/spreadsheets/d/1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw/`
2. メニュー「Extensions」→「Apps Script」を開く。
3. 既存のスクリプトがあれば、**新しいファイル `kg-d1-bridge-2026-12-31.gs` を貼り付ける**（ZIP の中身を全コピー＆ペースト）。
   - 既存に同じ名前がある場合は、その内容を新しい版で上書き。

### 5-2. スクリプトの設定（プロパティ）を設定する

GAS エディタで「サービス」の設定（スクリプトプロパティ）を開く：
- メニュー「プロパティ」→「スクリプトプロパティ」→「ユーザープロパティ」

次の2つを入力：

| プロパティ名 | 値 | 説明 |
|---|---|---|
| `D1_WORKER_BASE` | `https://kansai-event-guide.pages.dev` | Cloudflare のサイトのアドレス |
| `D1_SYNC_TOKEN` | 手順3-2で設定した `SYNC_TOKEN` と同じ値 | 同期用の合鍵（Cloudflare 側と同じ） |

### 5-3. 初回同期を実行

1. GAS エディタで、関数を選ぶドロップダウンから **`kgD1BridgeSyncAll`** を選ぶ。
2. 「実行」ボタンを押す。
3. 初回は権限の承認が出るので「許可」する。
4. ログ（Logger）に `D1 全量反映完了: {...}` と出れば成功。

これで、スプレッドシートのイベント・アーティスト・会場のデータが D1 に移行されます。

### 5-4. 配信が始動したことを確認する

同期が成功すると、新しい API が動きます。ブラウザで確認：

```
https://kansai-event-guide.pages.dev/api/events      → イベント一覧（D1 から）
https://kansai-event-guide.pages.dev/api/search?q=アイドル
https://kansai-event-guide.pages.dev/api/categories
https://kansai-event-guide.pages.dev/feed/events.xml  → RSS
```

これらが JSON や RSS を返せば、移行完了です。

---

## 手順⑤: アーティスト・会場の情報を補完する（任意・推奨）

アーティスト・会場のデータベースも D1 に切り替えます。切り替えながら、**不足しているアイコン・ヘッダー・プロフィール・概要を公式サイト・SNS から自動で埋めます**。

1. **補完スクリプトを貼り付ける**
   - 手順④と同じ Apps Script 画面で、新しいファイル `kg-enrich-profiles-2026-11-25.gs` を貼り付ける（ZIP の中身を全コピー＆ペースト）。

2. **補完を実行する**
   - 関数のドロップダウンで **`kgEnrichProfiles`** を選び「実行」。
   - 初回は権限承認が出るので「許可」。
   - ログに `プロフィール補完完了: {...}` と出れば成功。
   - 件数を抑えたい場合: `kgEnrichProfiles({ maxArtists: 50, maxVenues: 50, useX: true })` のように実行。

3. **何が起きるか**
   - アーティストの**アイコン**(`av`)・**プロフィール**(`p`)と、会場の**ヘッダー**(`hi`)・**概要**(`sm`)のうち、**空のものだけ**を公式サイトの画像・説明から埋める。
   - **既にある情報は上書きしない**（不足分のみ）。取得できないものはそのまま（表示を壊さない）。
   - スプレッドシート（正本）に書き戻し、GAS ブリッジが時差で D1 へ反映。

4. **D1 へ反映して確認**
   - 手順④の `kgD1BridgeSyncAll()` を**もう一度実行**して D1 に反映。
   - サイトを再読み込みすると、アーティストのアイコン・会場のヘッダー・概要が表示される。

> **補完元の内訳**: 公式サイトの `og:image`（アイコン・ヘッダー）と `og:description`（プロフィール・概要）が主。X のプロフィール画像も試すが、成功率は低い（取れなくても問題なし）。

---

## 手順⑥: 同期エラーが出たら確認する（重要・2026-11-25）

**「同期エラー」「カラムが存在しない」が出る場合**、既存の D1 データベースに新しい列（`profile_json` 等）がまだ足りていない可能性があります。

**原因**: アーティスト・会場テーブルに新しい項目を追加した際、既存の D1 は古い作りのため、新しい列が自動では追加されません。更新した同期ブリッジが新しい列を含むデータを送ると「カラムが存在しない」で同期が止まります。

**対処（デプロイ時に自動で対応済み）**:
1. **デプロイスクリプト（`deploy-cloudflare.sh`）が自動でマイグレーションを適用**します。`migrate-add-columns-2026-11-25.sql` というファイルで、既存の D1 に新しい列を**追加するだけ**（既存データは消しません）。
2. **GitHub Actions でデプロイした場合も自動適用**されます。
3. **手動で適用したい場合**（手順④の GAS 同期前に）:
   - Cloudflare の D1 画面か `wrangler` で、`cloudflare/migrate-add-columns-2026-11-25.sql` を実行します。
   - コマンド: `wrangler d1 execute kansai-event-guide --remote --file=cloudflare/migrate-add-columns-2026-11-25.sql`
4. **確認**: `wrangler d1 execute kansai-event-guide --remote --command="PRAGMA table_info(artists);"` で `profile_json` などの列が出ているか確認。出ているなら同期エラーは解消しています。

> **安心 point**: このマイグレーションは**既存データを消さない**（列を足すだけ）。フォロー・メモ・印などのアカウント同期データはスプレッドシート（正本）側にそのまま残るので、消える心配はありません。同期エラーが直ったら、手順④の `kgD1BridgeSyncAll()` を再実行して D1 へ反映してください。

---

## 6. 注意点・よくある質問

**Q. スプレッドシートのデータは消える？**
→ **消えません。** スプレッドシートはバックアップ＋読み書きの正本として残ります。D1 はそのコピー（鏡）です。

**Q. 既存の GitHub Pages サイト（n2007osakadensi-art.github.io）は消える？**
→ **消えません。** Cloudflare は追加の配信経路です。Cloudflare をやめても、GitHub Pages はそのまま動きます。

**Q. 画像は変わる？**
→ **保存済み画像はそのまま。** 容量がいっぱいなので、Cloudflare の R2（分散）に移行した分だけ R2 から、まだ移行していない分は元の URL から配信されます。表示は壊れません。

**Q. デプロイ方法は自動と手動、どっちがいい？**
→ 初心者なら **自動（GitHub Actions）** がラクです。push するだけで Cloudflare に反映されます。

**Q. Actions が失敗する場合は？**
→ 手順④の手動デプロイ（`deploy-cloudflare.sh`）を試す。Cloudflare 側で D1・R2 が既に作られているか、
> Cloudflare ダッシュボードの「Workers & Pages」で確認してください。

**Q. トークンなどの値はどこに書いたらダメ？**
→ チャット・スプレッドシート・リポジトリには**書かないで**、設定画面（GitHub Secrets・GASプロパティ・Cloudflare）の中にだけ入れてください。

---

## 7. 全部終わったら

1. GitHub にファイルが上がっている（cloudflare/、.github/workflows/、index.html 更新、kg-d1-bridge 更新、kg-enrich-profiles 追加）
2. GitHub Secrets に `CLOUDFLARE_API_TOKEN` と `SYNC_TOKEN` が設定されている
3. `https://kansai-event-guide.pages.dev` でサイトが開ける
4. GAS で `kgD1BridgeSyncAll()` を実行して D1 にデータが反映されている
5. （任意）`kgEnrichProfiles()` を実行してアーティスト・会場のアイコン・ヘッダー・概要を補完し、再度 `kgD1BridgeSyncAll()` で反映

この5つが揃えば、Cloudflare 強化のセットアップは完了です。
