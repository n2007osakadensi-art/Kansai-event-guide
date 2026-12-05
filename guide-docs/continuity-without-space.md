# 継続手順書：スペース版・Muse が無くなっても関西イベントガイドを続ける

作成: 2026-12-05（Kota指示）。この文書は「そのまま実行すれば復旧・運用継続できる」粒度で書く。
対象は関西イベントガイド本体（スペース版、slug: guan-xi-ibentopuratutohuomu-que-ren-yong）と、
その公開データ（Googleスプレッドシート＋スマホ対応版＝試作サイト）の継続である。

## 1. 設計原則

- **最終形は「スマホ対応版だけで完結」**。閲覧だけでなく、掲載・修正・データ再生成までが
  スマホ側の資産（シート＋ポータブル正本＋スクリプト）だけで回る形を完成形とする。
  スペース版は「便利な編集画面」であって、正本の置き場所をスペースに固定しない。
- **AI・サービスに固定しない**。データは JSON / CSV / スプレッドシートという標準形式、
  手順とルールはプレーンな MD ファイル、処理はプレーンな Python スクリプトに置く。
  特定のAIや特定サービスの機能に依存するのは「シートへ書き込む手段」1点だけに絞り、
  それも入力形式（行JSON・CSV）を固定して差し替え可能にしてある。
  Kotaの言葉では「時代と障害と闘う」ための設計である。
- 正本の控え（ポータブル正本）はスペースの getbootstrap 全件JSONそのもの。
  形式を変えないので、既存の書き出しスクリプトが無改造で使える。

## 2. 資産の所在一覧（2026-12-05 実測）

| 資産 | 所在 | 実測 |
|---|---|---|
| イベント正本（スペース版DB） | スペース版ガイドのアクション経由でのみ書込 | イベント 11,043件（最大ID 11344） |
| ポータブル正本 | `~/workspace/goals/kansai-live-event-research-and-listing/hidden_files/integration-2026-11-17/continuity/master.json` | bootstrap形式の全件JSON。全イベントが全62フィールドを持つ。生成元・件数・SHA256は同フォルダの `manifest.json` |
| 公開シート | 「関西イベントガイド公開データ（試作）」id `1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw` | タブ: events / events_lite / events_details / 検索辞書 / artists / venues / readings / organizers 他 |
| プロフィール | ポータブル正本内 | アーティスト 173件、会場 3,737件、読み 511件、主催者プロフィール 4件（シートの organizers タブはイベントから導出した 2,435件） |
| 検索辞書 | ポータブル正本内 | 1,256エントリ |
| 画像（公開URL対応表） | integration フォルダの `image_migration_state.json`（continuity 内にも控え） | 状態エントリ 4,166件。画像のあるイベント 4,108件中、公開URLあり 4,040件、未反映 68件。差し替え未反映（stale）7位置 |
| 画像DB | Notion「関西イベントガイド画像（試作）」https://app.notion.com/p/41b75911401781de83b5e43db18581cf | 公開URLの実体 |
| 画像（GitHub側） | リポジトリ `n2007osakadensi-art/Kansai-event-guide-images`、対応表は `~/workspace/guide-repo/assets/event-images.json` | 複数画像イベント用 |
| 画像blob控え | `~/workspace/research_notes/public-snapshot-2026-11-10/blob_cache/` | 901ファイル |
| 閲覧側（スマホ対応版） | リポジトリ `n2007osakadensi-art/Kansai-event-guide`、正本ファイル `~/workspace/guide-repo/index.html`（単一HTML） | シートを gviz で読むだけ。スペースには依存しない |
| 書き出しスクリプト | integration フォルダ（正）と continuity フォルダ（自己完結コピー） | build_rows.py / write_sheets.py / write_profiles.py / sync_one_event.py |
| 継続レーン | integration フォルダ内 `continuity/` | master.json、guide_edit.py（編集CLI）、regen.py（再生成＋検証＋CSV）、refresh_master.py（正本の鮮度更新）、build_profiles_local.py、run_test.py（実地テスト）、test/（テスト証跡）、csv/（全タブのCSV） |
| ルール・手順 | `~/workspace/guide-repo/guide-docs/`（本書含む）、登録スキル `~/workspace/custom-skills/kansai_event_guide_registration/SKILL.md`、台帳類 | MDファイルが長期記憶。AIが変わってもここから再開する |

既知のデータ側の事実（継続とは無関係に存在するもの）:
- 会場（venue）が空欄のイベントが10件ある（会場未定のまま登録されたもの。
  ids 5533, 6289, 6297, 6300, 6301, 6307, 6311, 7926, 8186, 10859）。
  ポータブル正本の検証（guide_edit.py validate）で一覧できる。

## 3. スペース停止の判定

次の状態が複数回続いたら「スペース停止」とみなす。
- 公開ミラー同期ジョブ（kansai-public-mirror-sync）が getbootstrap /
  getpublicsyncstatus の失敗を繰り返す。
- スペース版ガイドの画面・アクションに到達できない。

判定したら、まず同期ジョブを止める（この後はこちらが正本になるため、
ジョブが生きているとシートを古いスペース側データで上書きし合う）。

## 4. 切り替え手順（スペース停止 → スマホ側運用へ）

作業フォルダ: `~/workspace/goals/kansai-live-event-research-and-listing/hidden_files/integration-2026-11-17/continuity/`

1. 同期ジョブ（kansai-public-mirror-sync）を停止する。
2. 正本の鮮度を確認する: `cat manifest.json` で生成日時と件数を見る。
   スペースが生きているうちに保存された bootstrap が源泉なので、
   最終保存分までの掲載はすべて含まれている。停止直前の掲載が
   含まれていない疑いがある場合は、integration フォルダの最新
   `bootstrap-*.json` を確認し、`python3 refresh_master.py` で
   正本を作り直す（スペース不要、保存済みファイルから作る）。
3. 整合を確認する: `python3 guide_edit.py validate`
   （会場空欄10件の PROBLEM は既知の既存分。それ以外のエラーが
   出たら正本の破損を疑い、manifest の SHA256 と突き合わせる）
4. シートを正本から再生成できることを確認する: `python3 regen.py`
   → `REGEN PASSED` と出れば、シート全タブ分の行データと CSV が
   `rows/` `rows_profiles/` `csv/` に揃っている。
5. 以後の掲載・修正は 5 節の日常手順で行う。

## 5. スマホ側だけで続ける日常運用

### 5.1 新規掲載

1. 調査と掲載判断は従来どおり（ルールは docs と登録スキルに従う）。
2. イベントを JSON で書く（フィールドは既存レコードと同じ62項目。
   必須は title / date（YYYY-MM-DD）/ venue）。
3. 登録する:
   `python3 guide_edit.py create <event.json>`
   - 登録直前の三点照合（同日×同会場／同日×出演者／表記ゆれ解決後の
     タイトル）が自動で走り、当たれば登録を拒否する。その場合は
     新規ではなく既存レコードへの補完（update）として処理する。
     どうしても別公演なら `--force` で通せる。
   - ID は既存最大+1 で自動採番、updatedAt は自動更新。
   - 編集履歴は `edits.log` に残る。直前の状態は `master.prev.json`。

### 5.2 修正

`python3 guide_edit.py update <id> <patch.json>`
- patch は変更フィールドだけの JSON でよい。内部では現在の完全な
  レコードへ重ねてから保存するので、スペース版の「完全な
  フィールドセットで送らないと消える」事故は起きない。
- 未知のフィールド名は拒否される（タイプミス防止）。
- 1件確認: `python3 guide_edit.py show <id>` / `find <語句>`。

### 5.3 シートへ反映（公開）

1. `python3 regen.py`（再生成＋件数・ID照合＋CSV書き出し。
   write_profiles.py 用に master の bootstrap 名コピーも自動で
   最新化される）
2. 全タブ書き込み: `python3 write_sheets.py`
   （continuity 内のコピー。events / events_lite / events_details /
   検索辞書 を書き、続けてプロフィールタブも自動で書く）
   - 1件だけ急ぐ場合: `python3 sync_one_event.py <id> master.json`
3. 反映確認: スマホ対応版（試作サイト）を開き、対象イベントが
   表示されることを見る。サイトはシートを読むだけなので、
   シートに書けばそのまま公開される。

### 5.4 画像

- 既存の公開URLはシート側に残っているので、そのまま表示され続ける。
- 新規画像: 公開できる場所（GitHub画像リポジトリ等）へ画像を置き、
  そのURLを continuity の `image_migration_state.json` に
  `"<イベントID>": {"proxy": "<公開URL>", "srcKey": "<任意のキー>"}` で
  追加し、イベントの imageKey / imageKeys にそのキーを入れてから
  5.3 の反映を行う（build_rows.py が URL をシートへ載せる）。

### 5.5 鮮度の維持（スペースが生きている間）

- スペース運用中は、`python3 refresh_master.py` を大きな登録の
  後などに実行し、ポータブル正本を新しい状態に保つ。
  源泉の bootstrap は同期ジョブが毎回保存するので、正本は常に
  数分以内の状態から作り直せる。

## 6. 閲覧側（試作サイト）の再ホスト

- 実体は `~/workspace/guide-repo/index.html` の単一HTML。GitHub Pages
  （リポジトリ `n2007osakadensi-art/Kansai-event-guide`）で公開中。
- 別の場所へ移す場合: index.html を任意の静的ホスティングに置けば
  そのまま動く。データはシートID
  `1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw` を gviz で読む
  （シートがリンク閲覧可能な状態であることが前提）。
- シート自体を移す場合: continuity の `csv/` にある全タブCSVを
  新しいスプレッドシートへ取り込み、index.html 内のシートIDを
  新しいIDへ書き換える。

## 7. AI・サービスを乗り換える際の切り分け

### 引き継げるもの（そのまま持って行ける）
- ポータブル正本 `master.json` と全タブCSV（データそのもの）
- 画像ファイルと URL 対応表（image_migration_state.json /
  event-images.json / blob_cache）
- スクリプト群（Python。入力は JSON / CSV で固定）
- ルール・手順・台帳の MD ファイル一式（docs、登録スキル、本書）
- 編集履歴（edits.log）とテスト証跡（continuity/test/）

### 作り直しになるもの（乗り換え先で1つ用意する）
- シートへの書き込み手段: 現行はこの環境の
  `/opt/hatch/bin/hatch_gws_cli`（Google Sheets API）を使う。
  乗り換え先では同等の Sheets API クライアントを1つ用意すれば、
  入力の行JSON（rows/）はそのまま使える。最悪の場合は CSV を
  手作業でインポートしても公開は続けられる。
- 自動巡回・同期の実行基盤（cron 等のジョブ定義自体は移し替え）。
- スペース版固有の管理機能（編集フォーム、閲覧数・集計UI、
  ログインや個人の保存機能など）は再現範囲外。公開と掲載・修正の
  継続には含めない。

### 欠け（乗り換え前に知っておくこと）
- 出典（sourceRefs）の私有ストアはスペース内にあり、bootstrap には
  含まれない。スペースが止まると出典の構造化データは失われる
  （イベント本体・説明・備考は正本に残る）。必要になったら
  スペースが生きている間に別途エクスポートする課題として残す。
- 利用者個人のデータ（お気に入り・予定・閲覧履歴）はポータブル
  正本の対象外（掲載データではないため）。

## 8. 引き継ぎ者が最初に読むファイル

1. 本書（guide-docs/continuity-without-space.md）
2. guide-docs/mindset.md（心得）、guide-docs/event-listing-rules.md（掲載ルール）
3. 登録スキル `~/workspace/custom-skills/kansai_event_guide_registration/SKILL.md`
4. guide-docs/reminder-workflow.md（日々の運用サイクル）
5. 台帳: guide-docs/check-venues.md / guide-docs/check-artists.md /
   `~/workspace/event_registry/future_research_prep.md`

## 9. 検証の記録

2026-12-05、スペースのアクションを一切使わずに実地テストを実施し、
全工程が通った（証跡: continuity/test/TESTLOG.txt）。
- ポータブル正本の生成（11,043件）
- 重複イベントの create が三点照合で拒否されること
- テストイベント1件の追加（ID 11345）と既存1件の修正
- シート形式への再生成（11,044行）で追加・修正が正しく現れること
- 本番の正本・シート・スペースに変更が入っていないこと
