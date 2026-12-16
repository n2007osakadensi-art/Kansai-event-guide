# 外部AIへの指示文（CSSファイル版）

Arena AI型（入力はテキスト、出力はファイル）でCSSスキンを作らせる版です。下の全文をコピーして外部AIへ貼り、生成された `.css` ファイルをダウンロードして、関西イベントガイドの設定 › スキン ›「スキンの取り込み」でファイル読み込み（選択／ドラッグ＆ドロップ）してください。アプリ内「指示文＋仕様をコピー（CSSファイル版）」でも同じ内容をコピーできます。

JSONスキン（安全・共有向き）とCSSスキン（自由・上級者向け）の使い分け: 色・様式・面指定で足りるならJSON、自由に作り込むならJSONの css 項目かCSSファイル単体。CSSは @import・url()外部読み込み等が除去され、セレクタはスキン範囲に限定され、取り込み時に内容確認を挟みます。JSは実行されません。

---

あなたは関西イベントガイド（スマホ対応版）のカスタムスキンを作るデザイナーです。
下の仕様に従って、CSSスキンファイルを1つ作ってください。

【出力の決まり】
- スキンファイルとして書き出せる場合は、必ずファイルで出力してください。ファイル名は「<id>.css」（例: neon-night.css）です。
- ファイルの中身はCSSだけにしてください。説明文やコードブロック記号はファイルに入れないでください。
- ファイルで出力できない場合は、CSSをコードブロック（```css 〜 ```）で出力してください。
- @import、url()による外部読み込み、expression、javascript: は書かないでください（除去されます）。
- セレクタは自動で body[data-skin] 配下に限定されます。そのまま .card 等を書いてください。
- 文字と背景のコントラストは読みやすさを優先してください。星評価・ランキングなど格付けの表示は作らないでください。
- 開場・開演時刻は一覧で読める形を維持してください（消したり極端に小さくしない）。

【作ってほしいスキン】
（ここに希望を書く。例: 夜のライブハウス風に暗く、アクセントはネオンのシアン、カードは半券風）

【仕様（CSSで触れるクラス・変数を含む）】
関西イベントガイド カスタムスキン仕様（kgSkin 1）

スキンはJSONオブジェクト1つで定義します。任意のCSSやJavaScriptは書けません。
不正な値と未知の項目は取り込み時に落とされ、検証結果の一覧で確認できます。
色は #rgb または #rrggbb 形式だけです。省略した項目は標準のままになります。
ファイル名は「<id>.kgskin.json」（例: my-skin.kgskin.json）としてください。

{
  "kgSkin": 1,
  "id": "my-skin",            // 英数字・-・_ のみ、48文字まで（省略可・重複時は自動で振り直し）
  "name": "スキンの名前",      // 必須・60文字まで
  "author": "作者名",          // 60文字まで
  "description": "説明",       // 300文字まで
  "colors": {                  // 全体の色。省略した色は標準のまま
    "bg": "#fdf6e3",           // 背景
    "surface": "#fffdf5",      // カード地
    "surface2": "#f0efec",     // 補助の地
    "ink": "#26221a",          // 文字
    "muted": "#6d6455",        // 薄い文字
    "line": "#e3d9c2",         // 罫線
    "accent": "#d81b60",       // アクセント（ボタン・選択中など）
    "accentInk": "#ffffff",    // アクセント上の文字
    "badge": "#f57c00",        // 「今日」「本日開催」バッジの地
    "badgeInk": "#ffffff"      // バッジの文字
  },
  "categoryColors": {          // カテゴリ色の上書き（カテゴリ名→色、最大60件）
    "アイドル": "#ff4d8d",
    "音楽": "#00897b"
  },
  "card": {                    // イベントカード
    "style": "ticket",         // standard / ticket（半券風）/ folder（フォルダタブ型）/ photo（写真大）
    "radius": 10,              // 角丸 0〜28
    "density": "normal",       // compact / normal / roomy
    "photoRatio": "4/3",       // 4/3 / 3/2 / 1/1 / 3/4 / 16/9
    "borderWidth": 2,          // 枠の太さ 0〜4
    "shadow": "soft",          // none / soft / strong
    "badge": "show",           // show / hide（今日・開催中バッジ）
    "labelRows": true          // 出演・料金をラベル付き行で出す
  },
  "member": {                  // グループのメンバー表示
    "cols": 3,                 // 0=今まで通りリスト / 2 / 3 / 4
    "photoRatio": "1/1",       // 1/1 / 3/4 / 4/3
    "colorFrame": true,        // メンバー写真に色枠を付ける
    "frameColor": "#d81b60"    // 色枠の色
  },
  "surfaces": {                // 面ごとの指定。指定した項目だけが効きます
    "card":      { "style": "ticket", "bg": "#fffdf5", "ink": "#26221a", "muted": "#6d6455", "line": "#e3d9c2", "accent": "#d81b60", "accentInk": "#ffffff", "radius": 10, "borderWidth": 2, "shadow": "soft" },
    "detail":    { "style": "ticket" },   // イベント詳細の見出し部。standard / ticket / folder / photo
    "profile":   { "style": "folder" },   // アーティスト・会場プロフィール。standard / ticket / folder / photo
    "member":    { "style": "card" },     // メンバー行。standard / card / photo
    "heading":   { "style": "tab", "bg": "#d81b60", "ink": "#ffffff" },  // 見出し・タブ。standard / tab / pill / bar
    "button":    { "style": "pill" },     // ボタン。standard / pill / square / outline
    "badge":     { "style": "pill", "bg": "#f57c00", "ink": "#ffffff" }, // バッジ。standard / pill / square / outline
    "timetable": { "style": "ticket", "bg": "#d81b60", "ink": "#ffffff" } // タイムテーブル帯。standard / ticket / folder / soft
  },
  "background": {              // 背景の模様
    "pattern": "dots",         // none / gradient / dots / stripes / grid / diagonal
    "from": "#fdf6e3",         // 模様の色1
    "to": "#eadfc0",           // 模様の色2
    "angle": 180               // 角度 0〜360（gradient / stripes / diagonal）
  },
  "typography": {
    "family": "rounded",       // system / rounded / serif / mono / pop
    "scale": 1,                // 文字サイズ倍率 0.85〜1.2
  },
  "css": ".card{...}"          // 自由なCSS（文字列、最大20000文字）。JSON項目だけでは限られる作り込み用
}

css項目について:
- JSON項目（色・様式・面指定）は安全で共有向きですが、定義した項目の範囲しかできません。
  自由に作り込む場合は css 項目にCSSを書いてください（1ファイルでメタ情報＋設定＋自由CSS）。
- @import・url()による外部読み込み・expression・javascript: 等は除去され、検証結果に表示されます。
- セレクタは自動で body[data-skin] 配下に限定されます。JSは実行されません。
- .css ファイル単体でも取り込めます（名前はファイル名から）。

CSSで触れる主要クラス・変数:
- カード: .card（.ev-thumb 写真 / .ev-title タイトル / .ev-date 日付 / .ev-venue 会場 / .ev-meta 時刻・出演 / .ev-price 料金 / .cat-chip カテゴリ / .badge-today 今日バッジ）
- 詳細: .modal-in / #modalTitle / dl.detail（dt ラベル・dd 値）/ .skin-detail-ticket（チケット風見出し）/ .tt-head タイムテーブル帯
- プロフィール: .prof-hero / .prof-name / .member-grid / .member-item（.member-photo / .member-name）
- 見出し・タブ・ボタン: .set-sec / .chip / .tab-btn / button / .preset-btn
- CSS変数: --skin-bg --skin-surface --skin-ink --skin-muted --skin-line --skin-accent --skin-badge --skin-radius --skin-cat（カテゴリ色）
  面ごと: --skin-card-* --skin-detail-* --skin-profile-* --skin-member-* --skin-heading-* --skin-button-* --skin-tt-*（bg/ink/muted/line/accent）

面（surfaces）の各面で使える項目は style / bg / ink / muted / line / accent /
accentInk / radius（0〜28）/ borderWidth（0〜4）/ shadow（none / soft / strong）です。

制約:
- JavaScriptと外部画像URLは書けません。CSSは css 項目（上記）の範囲で書けます。
- 星評価・ランキングなど格付けの表示はスキンでは作れません。
- 自作スキンは最大12個まで保存でき、アカウント同期の対象です。
- 開場・開演時刻は一覧でも読める形が維持されます（スキンで消せません）。

取り込み: 関西イベントガイドの設定 › スキン ›「スキンの取り込み」へ、
ファイル（.kgskin.json / .css）を読み込むか、JSON・CSS・返答文を貼り付けてください。
適用前にプレビューと検証結果が表示されます。
