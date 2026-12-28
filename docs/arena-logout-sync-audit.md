# ログアウト／同期まわり監査（2026-12-29 Arena AI、account.js を v1332 基準で読んだ結果）

目的: 「作業中ログアウトで同期が途切れる経路」を潰す。実装は最小の1件だけ入れ、他は提案止まり。

## 実装済みの修正（このコミット）
- **Google側ログアウトで会員コード側の推し・お気に入りが未送信のまま消える経路を遮断**:
  Googleログアウト（`kg-signout-yes`）は userdata のみ強制フラッシュしており、favブリッジ
  （`bridge.keys.event/artist`＝推し・お気に入り。member と Google が同じ貸し領域）は
  会員コード経由の同期側にしかフラッシュが無かった。wipeLocalUserData() で bridge ごと
  消去→再ログインで お気に入り が初期化、という混在アカウント環境のデータ消失経路。
  修正: signOut 前に `memberPushFavorites(member.acct)` を必須化し、失敗時は中止。
  影響: 会員コード未併用の純Google利用者には無影響（member がいなければ即素通り）。
  動作上の表示変化なし。回帰（static＋ブラウザ）PASS。

## 確認した既存の防御（良い点）
- kg-signout は favorites キューが残っていればブロック（「まず同期してから」の案内）。
- signOut 直前に `udPushNow(true)` と `flushWait` を強制実行し、失敗時は中止（v1087相当）。
- beforeunload / visibilitychange(hidden) / 45秒interval / セッション復帰時に各push（Best effort）。
- 会員コード側ログアウトでも `udPushNow(true)`＋`memberPushFavorites` を先に流し、失敗で中止。
- クラウド接続失敗は2分のcircuit breaker＋自動復帰（v1085/v1086）。復帰時に userdata＋favキューを再送。
- 二次ストレージとして cookie 控え（v1124）と IndexedDBミラーからの遅延復帰（2回再試行）。

## 提案（未実装・要Kota判断）
1. **beforeunload の push を keepalive 付き fetch に寄せる**: 現状は `udPushNow()` 直呼びで、
   アンロードと同時に殺られる可能性。sendBeacon/keepalive 化すれば着地率が上がるが、
   ペイロードが大きい（〜900KB上限）ため分割送信や、小さい envelope だけ keepalive に
   する設計が要る。小さく入れるなら「visibilitychange(hidden) でも flush() を試す」で様子を見る。
   既に hidden で udPushNow は呼んでいる（account.js:1476）ため、実効は限定的と思われる。
2. **wipeLocalUserData を Google経路で使わない形への段階的移行**: 現状「ログアウト＝この端末内データを全消去」を
   パネル文言が明示しているので UX 的には正しい。ただし member-only 経路は wipe しない実装で、
   2つのログアウトで残りデータの扱いが不一致。統一するなら member 側も userdata 系のみ wipe する案を要検討
   （会員コード控えなしの人が戻れなくなるリスクと表裏）。これは UX 方針の判断なので実装しない。
3. **localStorage 容量超過時の通知強化**: udPushNow は >900KB で「端末内には保存済み」を
   kg_last_cloud_err_v1 に書くが、UI表示は同期エラーパネル経由のみ。送信できない状態が続くことを
   182行目のヘッダー判定で目立たせるかは別論点。要タスク化するかは Kota が判断。
4. **v110 circuit breaker の停止延長バグは既に修正済み**（v1085）: 停止中エラーを失敗に数えると
   無限延長→2026-12-17 Kota報告→2分上限＋復帰時に fav キュー等まで再送、まで入っていることを確認。

## 残課題（変えていない）
- 公開データ同期（events 読み戻し 13,438行 / ID衝突 12693〜12705 / id5290 損失ガード）は
  **Kotaの裁定なしに触れていません**。再開条件・自動復旧の可否は PanKota判断待ち。
- member と Google 混在端末での「どちらを主ログインとするか」の UX は未整理（現状は両方OK・ログアウトで両方消えるが、
  Google経路の fav 未送信のみ今回修正）。さらなる統一は UI 変更を伴うので保留。
