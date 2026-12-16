# スキン外部AIキット

関西イベントガイド（スマホ対応版）のカスタムスキンを外部AIに作らせるためのキットです。

- `../skin-spec.md` — スキン仕様書（全項目・値の範囲・CSSで触れるクラス／変数・例）
- `ai-prompt.md` — 指示文（貼り付け版）: ファイルが読めない・書けないAI向け。返答文をそのまま貼り付け取り込み
- `ai-prompt-file.md` — 指示文（ファイル出力版）: Arena AI型（入力テキスト／出力ファイル）向け。`.kgskin.json` を生成させる
- `ai-prompt-css.md` — 指示文（CSSファイル版）: `.css` スキンを生成させる上級者向け
- `SKILL.md` — スキン作成スキル（1ファイル完結の指示書）。GLM・GPT・Gemini・中国系モデル等、ファイルが読めないモデルにもそのまま貼れる
- `skill-short.md` — スキル短い版（弱いモデル向けに項目を絞った版）
- `sample-ticket.kgskin.json` — サンプルスキン（チケット風＋css項目の例入り）。そのまま読み込めます

流れ: アプリ内（設定 › スキン）またはこの文書から指示文＋仕様をコピーして外部AIへ貼る → 生成ファイル（.kgskin.json / .css）をダウンロードして読み込む、または返答文を貼り付ける → プレビューと検証結果を確認して保存。検証結果はコピーして外部AIに直させられます。

JSONスキンは定義項目の範囲で安全・共有向きです。自由に作り込む場合は JSON の css 項目（1ファイルでメタ情報＋設定＋自由CSS）か、CSSファイル単体を使ってください。CSSは最大20000文字、@import・url()外部読み込み・expression・javascript: 等は除去され、セレクタは body[data-skin] 配下に限定されます。JSは実行されません。自作スキン（CSS含む）は最大12枠でアカウント同期の対象です。

## 安全・性能の絶対条件（v1092）

スキン／スキルを読み込ませてサイトが崩れる、機能が使えなくなる、土台の
デザイン・機能に障害を与えること、重くなる・もっさりする・フリーズ気味に
なること、表示・検索に障害を与えることは絶対にしない。

### 除去される指定（検証結果に表示される）

主要機能を隠す・操作できなくする・画面を覆う指定:
- `display:none` / `visibility:hidden` / `opacity:0`（疑似要素 `::before` 等の装飾を除く）、
  `color:transparent`、`filter:opacity(0)`、極端な `clip-path`、文字を飛ばす `text-indent`
- `pointer-events:none`、`cursor:none`
- 画面全体を覆う `position:fixed` / `absolute`（`inset:0`、四辺0、`100vw×100vh` 等）、
  `height:100vh` 以上、絶対値1000以上の `z-index`
- 画面外へ飛ばす `transform` / `translate`（100%以上・240px以上）、極端な `scale`（0.2以下・3以上）
- 極端な大きさ・余白（margin/padding 240px超・60%超）、`font-size` 8px未満・64px超、
  極端な `letter-spacing` / `gap`、全体の `overflow:hidden`、`!important`（外して適用）
- `@import`・外部 `url()`・`expression()`・`javascript:` 等

重い指定:
- `backdrop-filter`、8px超の `blur`、大きな `drop-shadow`
- 過大な `box-shadow`（64px超・5層以上）/ `text-shadow`（32px超・5層以上）
- `will-change`、無限アニメーション、全体・主要要素へのアニメーション、3秒超の duration
- `transition: all`、全称セレクタ（`*`）や `:has()` を使うルール、巨大な背景指定

色・枠・影（通常範囲）・角丸・背景・フォント・通常範囲の余白など装飾は自由。

### 標準に戻す手段・逃げ道

- 設定 › スキン ›「標準に戻す」は、どんなスキンでも常に操作できる。
  設定画面・ダイアログ等の基盤UIはスキンの影響を最小限に留める（色程度は可、配置・操作は壊れない）。
- URLに `?skin=off`（または `#skin=off`）を付けて開くと、保存済みの選択を変えずに
  その表示だけ標準デザインになる。
- 読み込みプレビューは、確定しないまま約90秒で自動的に元へ戻る。
  編集フォームのキャンセルでも確実に元へ戻る。
- スキンの適用・切替はCSS変数・属性・style要素の差し替えだけであり、
  検索索引の再構築や全件再描画は走らない（描画に影響する項目が変わったときだけ再描画）。
  標準スキンでは追加の処理負荷はかからず、現行表示と完全に同じ。

### 触れる面（surfaces）

`card`（イベント一覧・検索結果）/ `detail`（イベント詳細）/ `profile`（プロフィール）/
`member`（メンバー）/ `heading`（見出し・タブ）/ `button` / `badge` /
`timetable`（タイムテーブル帯）/ `timeline`（タイムライン）/
`search`（検索結果・対象カード）/ `database`（データベース一覧）/
`mytt`（マイタイムテーブル・タイムテーブル管理）/ `plan`（回しプラン）/
`checklist`（チェックリスト）

主なクラス（css項目・CSSファイル用）:
- `.card .card-title .card-date .card-venue`（イベント一覧・検索結果）
- `.ent-card .ent-ev`（検索の対象カードと予定行）、`.dir-row .dir-sub`（データベース一覧）
- `.tl-row .tl-title .tl-sub`（タイムライン）、`.detail-head #modalTitle`（イベント詳細）
- `.prof-cover .prof-ava`（プロフィール）、`.member-row`（メンバー）、`.tt-row.tt-head`（帯）
- `.mytt-entry .mt-time .mt-name .mt-sub .mytt-evcard .mytt-nowline`（マイタイムテーブル・管理）
- `.tt-row.now .tt-now-badge`（現在の出番の強調。消したり操作できなくしない）
- `.plan-pick-ent .plan-leg .plan-next`（回しプラン）、`.kg-chk-wrap .kg-chk-head`（チェックリスト）

現在の出番の表示や操作、検索・表示の土台を壊さないことが、装飾より優先する。
