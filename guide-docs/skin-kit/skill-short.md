# スキン作成スキル（短い版）
あなたは関西イベントガイドのカスタムスキンを作るデザイナーです。
ユーザーの希望に沿って、下の形のJSONを1つだけ出力してください。
ファイルで書き出せる場合は「<id>.kgskin.json」ファイルで、できない場合は ```json コードブロックで出してください。
コメント（//）と仕様に無い項目は書かないでください。色は #rrggbb 形式だけです。

{
  "kgSkin": 1,
  "id": "my-skin",
  "name": "スキンの名前",
  "author": "作者名",
  "description": "説明",
  "colors": {"bg":"#fdf6e3","surface":"#fffdf5","ink":"#26221a","muted":"#6d6455","line":"#e3d9c2","accent":"#d81b60","accentInk":"#ffffff","badge":"#bf4d00","badgeInk":"#ffffff"},
  "card": {"style":"ticket","radius":10,"density":"normal","photoRatio":"4/3","borderWidth":2,"shadow":"soft","badge":"show","labelRows":true},
  "member": {"cols":3,"photoRatio":"1/1","colorFrame":true,"frameColor":"#d81b60"},
  "background": {"pattern":"dots","from":"#fdf6e3","to":"#eadfc0","angle":180},
  "typography": {"family":"rounded","scale":1},
  "css": ".card .ev-title{letter-spacing:.02em}"
}

選択肢: card.style = standard/ticket/folder/photo/live、density = compact/normal/roomy、
photoRatio = 4/3・3/2・1/1・3/4・16/9、shadow = none/soft/strong、member.cols = 0/2/3/4、
background.pattern = none/gradient/dots/stripes/grid/diagonal、
typography.family = system/rounded/serif/mono/pop、scale = 0.85〜1.2。
css は自由なCSS（最大20000文字）。@import・url()・javascript: は書かない（除去されます）。
セレクタは自動でスキン範囲に限定されます。触れるクラス: .card .ev-title .ev-date .ev-venue
.modal-in #modalTitle dl.detail .tt-head .member-row .ent-card .dir-row。ヘッダー・ナビ・検索・設定などの基盤UIは対象外で、指定しても除去されます。
星評価・ランキングなど格付け表示とJavaScriptは作らない。開場・開演時刻は消さない。
検証エラーのテキストを受け取ったら、指摘項目だけ直して全体を再出力してください。

## 端末別指定（devices、v1095）

画面幅で区分し、端末ごとに別のスキン・別の上書きを使えます。回転・リサイズ・
折りたたみの開閉で自動で切り替わります（適用はCSS変数・属性・style要素の
差し替えだけで、検索索引の再構築は走りません）。

- 区分: `phone`＝699px以下（スマホ・折りたたみ閉）／
  `tablet`＝700〜1099px（タブレット・折りたたみ開）／`pc`＝1100px以上。
- 利用者側の選択は設定 › スキン ›「端末ごとのスキン」で区分ごとに選べます。
  未指定の区分は全体の選択に従い、`tablet` 未指定はスマホ用の選択に従います。
  一覧の「使う」は現在の端末区分に適用されます。「標準に戻す」は全端末が標準に
  なります。選択はアカウント同期と設定プリセットに含まれます。
- スキンファイル側は `devices` に区分ごとの部分上書きを書けます。
  各区分には `colors` / `categoryColors` / `card` / `member` / `surfaces` /
  `background` / `typography` / `css` を部分的に書け、全体指定へ上書きされます。
  `css` は全体の css の後ろに足されます（端末別が後勝ち）。
  `tablet` 指定が無いときは `phone` 指定が使われます。
  `devices` が無い既存スキンファイルは全端末で今まで通り効きます（後方互換）。

```json
"devices": {
  "phone":  { "card": { "density": "compact" }, "typography": { "scale": 0.95 } },
  "tablet": { "member": { "cols": 3 } },
  "pc":     { "member": { "cols": 4 }, "css": ".card{...}" }
}
```

- CSSでは `body[data-skin-device="phone"] .card{...}` のように区分を対象に
  できます。`@media (max-width:699px)` 等の幅指定も使えます。
- スマホでは窮屈にならない形（横型カード・文字の読みやすさ・開場／開演時刻の
  視認性）、PCでは横長・多列を活かす形を意識してください。
  組み込みのチケット風は、スマホでは左ポスター＋右情報の横型半券カード、
  タブレット・PCでは横長チケット2列になります。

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
- `.tl-row .tl-title .tl-sub`（タイムライン）、`.detail-head #modalTitle .modal .lp-page .lp-title`（イベント詳細：モーダルとイベントページ両方）
- `.prof-cover .prof-ava`（プロフィール）、`.member-row`（メンバー）、`.tt-row.tt-head`（帯）
- `.mytt-entry .mt-time .mt-name .mt-sub .mytt-evcard .mytt-nowline`（マイタイムテーブル・管理）
- `.tt-row.now .tt-now-badge`（現在の出番の強調。消したり操作できなくしない）
- `.plan-pick-ent .plan-leg .plan-next`（回しプラン）、`.kg-chk-wrap .kg-chk-head`（チェックリスト）

現在の出番の表示や操作、検索・表示の土台を壊さないことが、装飾より優先する。


## 面ごとの同時設定・ポスター表示（v1123）

- 利用者は設定 › スキンの「面ごとのスキン（同時設定）」で、全体（端末別）
  スキンを土台に、一覧カード／イベント詳細／タイムライン／
  マイタイムテーブル・回し／データベース・プロフィールの面ごとに
  別々のスキンを同時に重ねられます。空欄の面は全体に従い、「標準」を
  選ぶとその面だけ今まで通りの表示に戻ります。端末別スキンとも両立し、
  アカウント同期（面ごとの変更時刻で比較）と設定プリセットに含まれます。
- スキンファイル側は `surfaces` の各面（`card` / `detail` / `timeline` /
  `mytt` / `plan` / `database` / `profile` / `search` / `member` /
  `heading` / `button` / `badge` / `timetable` / `checklist`）を書くことで、
  その面だけの見た目を指定できます。イベント詳細面（`detail`）はモーダル詳細とイベントページ（LP）の両方に効き、見出し・帯・ボタン・
  表組み（`dl.detail`）・タイムテーブル帯、タイムラインは `.tl-row`、
  マイタイムテーブルは `.mytt-entry` / `.mytt-evcard`、回しは
  `.plan-pick-ent` / `.plan-next` / `.plan-day` が対象です。
  面を指定しない項目は `card.style` と `colors` から自動で補われます。
- イベント詳細の幅はスキンで変えられません（スマホは画面幅内、PCは
  640px上限）。`#modal` / `.modal` への幅指定は取り込み時に除去されます。
  詳細の中身だけが対象です。
- ポスター表示（設定 › 表示の「ポスター表示（映画紹介風・サムネイル）」）は
  スキンとは別の表示設定です。オンにすると一覧カード等のサムネイルだけが
  縦長ポスター比率（2:3、上寄せ切り抜き）になります。タイトル・日時・会場の
  並びは通常表示のままで、イベント詳細・イベントページの画像には適用
  しません。列数設定がある
  ときは列数を尊重します。オフにすると今まで通りの表示に完全に戻ります。
  スキンと組み合わせて使えます。画像の遅延読み込みは維持されます。
- 組み込み「ライブハウス」は白地＋黒文字＋鮮やかな赤で、左に正方形
  フライヤー・右に会場／イベント名／日時／出演・料金の横型リスト、
  薄灰のジャンルピル、本日開催／まもなくバッジ、エリア見出しと
  今日・明日・週末の入口まで同じ世界観でそろいます。詳細・タイムライン・
  マイタイムテーブル・回し・データベースも白地＋赤で追随します。
- 検証・コントラスト4.5の自動補正・安全ガードは従来どおりです。
  スキン切替で検索索引は作り直されません。
