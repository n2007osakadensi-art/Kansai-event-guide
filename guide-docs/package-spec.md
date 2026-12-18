# パッケージ形式仕様（v1173、2026-12-18）

スキン・設定・マイタブ／リスト・推し／フォローを「ガイドの使い方一式」
として束ねる形式。共有リンク（`#pkg=…`）、ファイル（`.kgpkg.json`）、
ストア公開（kind=`package`）で同じJSONを使う。外部AIはこの形式の
ファイルを作れば、利用者がストア画面「パッケージ」から取り込める。
スキン単体の形式は `skin-spec.md` が正本で、ここでは再定義しない。

## 形式

```json
{
  "kgPackage": 1,
  "name": "地下アイドル回し用",
  "desc": "どんな使い方のパッケージか（300字まで）",
  "createdAt": 0,
  "skin": {
    "selected": "ticket",
    "byDevice": { "phone": "ticket", "pc": "standard" },
    "bySurface": { "card": "photo", "detail": "" },
    "custom": [ { "kgSkin": 1, "id": "myskin", "name": "自作", "colors": { "accent": "#d81b60" } } ]
  },
  "prefs": { "gridColsPC": 3, "partStyle": "merge", "theme": "auto" },
  "tabs": [
    { "name": "地下アイドル", "artists": [], "venues": [], "organizers": [],
      "events": [], "conds": { "cats": ["アイドル"], "kw": "", "free": 0, "multi": 0 },
      "fav": 0, "want": 0, "int": 0, "plan": 0, "oshiAll": 0, "intAll": 0 }
  ],
  "lists": [
    { "name": "気になる", "events": [], "artists": [], "venues": [], "organizers": [] }
  ],
  "oshi": ["アーティスト名"],
  "follows": { "venues": ["会場の正式名"], "organizers": ["主催者名"] }
}
```

## ルール

- 含めたい項目だけ書く。省略した項目は取り込む側で何も変わらない。
- `skin.selected` / `byDevice` / `bySurface` は組み込みスキンID
  （standard / ticket / folder / photo / livehouse）か `custom:<id>`。
  自作スキンは `skin.custom` に skin-spec.md 形式で入れ、既存の
  スキン検証（危険CSS除去含む）を通る。任意のJSは実行されない。
- `prefs` は表示・列数・昼夜表示などの設定値のみ。ログイン情報・
  個人データ（推し一覧そのもの、選択中タブID等）は含めない・
  取り込み側でも捨てられる。
- `tabs` / `lists` は実体のコピー。取り込む側では新しいマイタブ／
  リストとして追加され、同名が既にあれば追加されない。
- `oshi` / `follows` は取り込む側で既定は追加（マージ）。
  置き換えは利用者が明示選択したときだけ。
- 未知の項目は捨てられ、検証結果として表示される。
- 大きさ上限: ファイル200KB、ストア公開はJSON 60KBまで。
  共有リンクは大きいと向きでないため、大きい場合はファイルを使う。
- 取り込みはプレビューで項目ごとに選んで適用する。適用前の状態は
  退避され、ストア画面から戻せる（マイタブ／リストの追加分は残る）。
