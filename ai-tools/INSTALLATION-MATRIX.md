# GPT AIツール導入レーン — 関西イベントガイド

最終更新: 2026-12-28
作業ブランチ: `gpt/ai-tools-bootstrap-20261228`
開始時点: `main` commit `7b7f54acaa23f860c229d48c060f4dfc95c08bf9`（v1312）
担当: GPT（調査・導入設計・サイト実装補完）

## 目的

ChatGPTの不得意な大量巡回・動的ページ閲覧・継続監視・SNS情報収集を外部ツールで補い、関西2府4県のイベント調査と関西イベントガイドのサイト改善を支援する。

## 重要な実行環境の境界

- GitHubコネクタからリポジトリの読み取り、ブランチ作成、ファイル追加・更新、PR作成は可能。
- このChatGPT会話から、ChatGPTホスト自身やMuse/Arena AIのVMにシェルコマンドを実行することはできない。
- このブランチの作成は完了したが、MCPサーバーや常駐サービスのインストール・起動が完了したことを意味しない。
- 実導入には、Muse/Arenaの実行環境にあるシェル／コンテナ実行権限、または管理されたCodespace等が必要。
- 秘密情報、Cookie、APIキー、ブラウザプロファイル、認証トークンをGitHubへ保存しない。

## 導入対象（重複URLは1件に統合）

| # | プロジェクト | 主な役割 | 導入方式・前提 | このプロジェクトでの扱い |
|---:|---|---|---|---|
| 1 | [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) | Chrome操作、Console/Network/Performance検査 | Node.js LTS、npm、Chrome。MCPは `npx -y chrome-devtools-mcp@latest` | 優先導入。ブラウザ検証・サイト回帰に使用 |
| 2 | [Lightpanda](https://github.com/lightpanda-io/browser) | AI/自動化向け軽量ブラウザ | Linux/macOS/WSL2等。公式インストーラーまたはDocker。MCPは `lightpanda mcp` | 優先導入。Chromeとの使い分けを計測 |
| 3 | [Muse Grok X Search](https://github.com/kgmkm/muse-grok-x-search) | X投稿・反応調査 | Muse shell、Grok Build CLI、利用可能なGrok/XアカウントまたはXAI APIキー | Muse側スキル。GPTへ認証情報を移さない |
| 4 | [Scrapling](https://github.com/D4Vinci/Scrapling) | HTML/ブラウザスクレイピング、MCP | Python 3.10+。MCPは `pip install "scrapling[ai]"`。ブラウザ利用時は `scrapling install` | 優先導入。robots.txt・規約・レート制限を尊重 |
| 5 | [torch](https://github.com/AgentComputerAI/torch) | 自己修復型スクレイピングエージェント | Node.js 20+、Chrome、エージェント用APIキー。公式install.shまたはソース導入 | **隔離環境で要審査**。Chromeプロファイル複製、CAPTCHA回避、プロキシ、内部API解析を標準利用しない。公開情報のみ、規約順守の範囲に制限 |
| 6 | [Crawlee Skill](https://terminalskills.io/skills/crawlee) | クローラー設計スキル | 対応エージェントへSkill導入。Crawlee自体はNode.js/npm。Playwright利用時はChromiumも必要 | 導入候補。開発時は同時実行数・取得件数・robots.txtを制限 |
| 7 | [Agent Reach](https://github.com/Panniantong/Agent-Reach) | Web、YouTube、GitHub、SNS等のチャネル接続 | 公式GitHub Releaseのzipをuv toolで導入。PyPI同名パッケージは使用禁止 | 導入候補。公式install.mdに従い、チャネルごとに権限と認証を確認 |
| 8 | [TrendRadar](https://github.com/sansan0/TrendRadar) | ニュース・トレンド監視、任意MCP分析 | Docker Composeまたはuv。MCP分析は別サービス構成・設定が必要 | 導入候補。関西イベント関連語を設定し、通知先・保存先を限定 |
| 9 | [FxEmbed](https://github.com/FxEmbed/FxEmbed) | X/Bluesky投稿の埋め込み変換 | Cloudflare Workers。セルフホストはDocker Compose/Wrangler | サイトのSNS表示で必要な場合に導入。既存URLや表示仕様への影響を検証 |
| 10 | [Muse Hub](https://github.com/Atlas-Agents-Hub/muse-hub) | Muse向け専門家キット・スキル・ワークフロー集 | ZIP/専門家キットを取得しMuse側へ読み込む。単一の常駐MCPサーバーではない | Muse向け知識パッケージ。GPTに導入可能な形式は内容を選別して移植 |
| 11 | [changedetection.io](https://github.com/dgtlmoon/changedetection.io) | Webページ更新監視 | Docker Compose、またはPython pip。UIは既定でlocalhost:5000 | 優先導入。監視URL・頻度・通知先を限定し、公開告知ページの変更検知に使用 |

## 導入順序

1. 実行環境の棚卸し（OS、Node、Python/uv、Docker、Chrome、空き容量、ネットワーク、権限）。
2. Chrome DevTools MCPとLightpandaを導入し、ブラウザ起動・MCP handshake・ページ取得を確認。
3. ScraplingとCrawleeを導入し、許可された公開テストページで抽出・robots.txt遵守を確認。
4. changedetection.ioとTrendRadarを導入し、永続ボリューム・ヘルスチェック・通知を確認。
5. Agent Reachを公式手順で導入し、利用するチャネルだけ有効化。
6. Muse Grok X SearchとMuse HubをMuse側へ導入。本人による認証・権限承認が必要な場合は本人が操作。
7. FxEmbedを独立環境で起動してAPI/埋め込み結果を検証。
8. torchは他ツールから独立した隔離環境でコード監査後に評価。認証済みブラウザプロファイルの複製、CAPTCHA突破、アクセス制御回避、非公開APIの抽出を無効化・不使用にできない場合は本番導入しない。

## 運用・安全基準

- まず読み取り専用。イベント掲載や本番シート書き込みは別工程で、人の承認と既存の掲載ルールを通す。
- 公式主催者・会場・出演者・チケット販売元の一次情報を優先し、取得時刻とURLを記録する。
- robots.txt、利用規約、著作権、個人情報、アクセス制御を尊重する。ログイン必須ページや会員限定情報は無断取得しない。
- CAPTCHA回避、認証トークンの抽出、Cookie/プロファイルのコピー、IP/指紋偽装による制限回避を行わない。
- 各サービスをインターネットへ公開する場合は認証・TLS・アクセス制限を先に設定する。MCPのローカルポートを不用意に外部公開しない。
- APIキー・Cookie・セッション情報は環境変数またはシークレット管理に置き、Gitへコミットしない。
- 取得データは重複排除・一次情報再確認後にのみ掲載候補とする。

## 完了判定

各ツールについて、次を個別に記録する。

- `not started` / `installed` / `configured` / `running` / `smoke-tested` の状態
- バージョン、実行環境、インストールログ
- MCP接続またはHTTPヘルスチェックの結果
- 読み取り専用のテスト結果
- 未設定の認証・ユーザー操作・未検証事項

「GitHubに設定を書いた」「パッケージを取得した」だけではインストール完了としない。実際に起動し、接続し、テストに成功したものだけを稼働済みとする。

## 2026-12-28 実行検証の追記

### 現在の実測状態

- Muse/Arenaの実行ホスト：この会話からシェル接続できず、実態未確認。
- ChatGPT会話用コンテナ：Linux x86_64、Node.js v22.16.0、Python 3.13.5、Chromiumあり。Dockerなし。
- npm registry：`registry.npmjs.org` のDNS解決で `EAI_AGAIN`。Chrome DevTools MCPは取得失敗、未導入。
- Lightpanda配布元：`pkg.lightpanda.io` のDNS解決で失敗。Lightpandaは未導入。
- このコンテナにGoogle Chrome Stableがあるとは確認できていない。ChromiumだけではChrome DevTools MCPの公式サポート条件を満たしたと判定しない。
- GitHub Actionsの対象コミットにworkflow_dispatch実行履歴なし。Muse/Arenaラベルのself-hosted runnerが登録済みかも未確認。
- よって、現時点の実導入・稼働確認は **0/11**。1・2件目はネットワーク取得段階で停止。

### 失敗を再発させない導入手順

1. まずGitHub Actionsの対象runnerでネットワーク・Node・Google Chrome Stable・Docker等を確認する。
2. 1・2件目は専用の `AI tools install first two` workflowで、runner上にユーザー権限で導入し、CLI起動・ページ取得を確認する。
3. workflowが成功しても、MCPホスト設定は別工程。Muse/Arenaが実際に読む設定ファイルへ登録し、MCP initialize/tools/listまで確認して初めて利用可能とする。
4. Muse/Arena runnerが未登録なら、GitHubのSettings → Actions → Runnersから対象ホストにrunnerを登録する必要がある。チャットからホストへ勝手に接続・登録はできない。
5. GitHub Actions runnerは常時稼働のMCPホストではない。対象ホストに導入するworkflowは、そのホスト上で実行される場合に限り永続インストールとなる。

### 重要な要件補正

- Chrome DevTools MCPの公式要件はNode.js LTSとGoogle Chrome Stable。単にChromiumが存在するだけでは合格にしない。
- Lightpanda単体バイナリの導入は公式installerで可能。LightpandaのNodeクライアント連携を選ぶ場合は、公式Quickstart記載のNode.js 22.23.4以上が別途必要。
- Lightpanda MCPホスト設定では、MCPホストがPATHを引き継がない場合があるため、`command -v lightpanda`で得た絶対パスを指定する。

## 参照した公式導入資料

- Chrome DevTools MCP README / client configuration
- Lightpanda README
- Scrapling README / MCP server guide
- Crawlee Skill installation guide
- Agent Reach official README / docs/install.md
- TrendRadar README-EN
- FxEmbed self-hosting guide
- Muse Hub getting started / host compatibility
- changedetection.io README
- AgentComputerAI/torch README and install.sh

