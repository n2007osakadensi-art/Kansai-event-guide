# シート直書きの手順（スマホ対応版への直接反映）

2026-12-06 制定（Kota指示）。関西イベントガイドの正本は公開スプレッドシートであり、書き手（Muse／外部AI／スクリプト）を問わず、シートに正しく書かれていればスマホ対応版（試作サイト）に表示される。スペース版ガイドはバックアップ扱いとし、スペース登録→シート同期の二重更新は行わない。

## 対象シート

- 公開データシート: spreadsheetId `1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw`（正式名は `data-dictionary.md` の「リソースの定義名」）
- イベントは次の3タブに、同じ id で1行ずつ書く。3タブ揃って初めて表示が完結する
  - `events`（28列）: id / title / date / dateEnd / timeLabel / startMin / endMin / venue / area / prefecture / category / categories / price / performers / description / linkWeb / linkTicket / linkX / linkInstagram / organizerName / imageUrl / venueSpaceNote / isFree / priceClass / views / impressions / performersNone / relatedEventIds
  - `events_lite`（21列）: id / title / date / dateEnd / timeLabel / startMin / endMin / venue / area / prefecture / category / categories / price / imageUrl / venueSpaceNote / isFree / priceClass / views / impressions / performersNone / relatedEventIds（一覧表示用の軽量版。events と共通する列は同じ値を書く）
  - `events_details`（13列）: id / performers / description / linkWeb / linkTicket / linkX / linkInstagram / organizerName / notes / venues / ticketLinks / viewingOptions / linkEventPage（詳細表示用）
- 各列の意味・値の決め方は `data-dictionary.md` と `event-listing-rules.md` が正本。views / impressions は閲覧数の集計列なので、登録・修正では触らない（新規行では空でよい）
- プロフィール類は `artists` / `venues` / `organizers` / `readings` タブ、検索辞書は `検索辞書` タブ（A=正式名 / B=種別 / C=検索ワード / D=出典 / E=メモ）。出典が「クローラー管理」の行は同期で消えない

## IDの採番

- 新規イベントの id は、events タブの現在の最大 id ＋1。削除した id は再利用しない
- 採番前に必ず最新の最大 id を読み直す（他の書き手と同時進行しうるため）

## 新規登録の手順

1. 掲載済みでないことを確認する（タイトル・開催日・会場で events タブを検索。重複の疑いがあるものは登録せず保留へ）
2. 内容は一次情報で確認する（ルールは `event-listing-rules.md`。タイトルは主催の正式名称そのまま、日付や曜日を先頭に足さない）
3. 3タブ分の行を作る。派生項目は次のとおり決める
   - startMin / endMin: 開始・終了時刻の分換算（0:00=0）。時刻が未定なら空
   - isFree / priceClass: 料金からの判定（無料→ isFree=TRUE かつ priceClass=free、有料→ FALSE / paid、一部有料→ FALSE / partial）
   - categories: category の値をそのまま（複数カテゴリのときはガイド側の表記に合わせる）
   - performersNone: 出演者なしが確定している公演だけ TRUE
   - imageUrl: 最終的な公開URLを書く（下記の「画像」参照）。events と events_lite で同じ値にする
4. 3タブへ行を追加し、gviz で読み戻して id・タイトル・日付が一致することを確認する
5. スマホ対応版は起動時にシートを読むため、反映はアプリの次回起動時。その場で開いているアプリには出ない

## 修正の手順

- 対象 id の行を3タブで探し、変わるセルだけを書き換える（スペース版の全項目置換とは違い、シート直書きは部分更新でよい。ただし events と events_lite の共通列は両方を同じ値にそろえる）
- 書き換えたら gviz で読み戻して確認する
- タイトル・日付を変える修正は、重複や取り違えの元になるため、変更前後の値を記録に残す

## 削除の手順

- 対象 id の行を3タブすべてから消し（行削除または空白化）、読み戻して消えたことを確認する
- 中止になったイベントは削除しない（掲載したまま、中止であることが分かる形にするのがガイドのルール）

## 画像

- imageUrl には「最終的な公開URL」を書く。元の告知ページの画像URLをそのまま書いてよいのは、長期的に安定している置き場（公式サイト、Xの画像CDN等）だけ。期限で切れるURL（InstagramのCDN等）はそのまま書かない
- 現行の公開レーン: 公式画像を GitHub の画像リポジトリ（`n2007osakadensi-art/Kansai-event-guide-images` 系）へ保存し、jsDelivr 経由のURLを書く。無劣化SVGラップ方式と移行状態の管理は integration フォルダのスクリプト群と `image_migration_state.json` が担う（所在は `automation-inventory.md` と `continuity-without-space.md`）
- 画像の公開置き場は Google ドライブの公開フォルダとし、取り込みスクリプト（Apps Script）が自動でコピーして公開URL化する（2026-12-06 実装。スクリプトは `apps-script/kg-intake.gs`、手順は `job-processing-specs.md`）。手動で登録する場合も、公開URL化したうえでそのURLを書く

## 二重書きの防止と記録

- 書き込みの前に、必ず「タイトル・開催日・会場」で既存行を確認する。機械的に一致が確認できたものだけを「掲載済み」として扱い、判定が曖昧なものは登録せず保留にする
- 外部AIの提出分は、`外部AI入力` タブの処理状況・処理メモに結果を記入してから本体へ書く（同じ提出を二度取り込まないため）
- 登録・修正の記録は、調査クローラー管理コンソールのログ（logjobrun／logguideaddition）に残す。どの経路（編集入力／外部AI入力／巡回／手動）で入ったかも書く

## 保留の扱い

- 判断が要るもの（重複の疑い、一次情報同士の食い違い、表記ゆれの同一判定）は、推測で書かず保留にする
- 保留の置き場: 外部AI分は `外部AI入力` タブの処理メモ、それ以外はコンソールの「要チェック」台帳。理由を必ず書く
- 保留は、判断できる者（Kota／担当AI）が後から裁定する。仕組み側は保留を自動で掲載に進めない
