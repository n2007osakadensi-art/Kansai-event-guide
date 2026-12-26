#!/usr/bin/env node
/**
 * 外部AI入力取り込み（kg-intake.gs）のタイムテーブル構造化シミュレーション。
 * Apps Script 環境をモックして、新規登録／補完／上書き／少数行の4経路を
 * ネットワークなしで検証する（2026-12-25 追加）。
 * 使い方: node tools/qa/kg-intake-simulate-tt.js
 */
const fs = require('fs');
const src = fs.readFileSync('/home/user/Kansai-event-guide/apps-script/kg-intake.gs', 'utf8');
class FakeRange {
  constructor(sheet, r, c, nr, nc) { this.sheet = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sheet.cell(this.r + i, this.c + j)); out.push(row); } return out; }
  setValue(v) { this.sheet.setCell(this.r, this.c, v); }
}
class FakeSheet {
  constructor(name, header) { this.name = name; this.grid = [header.slice()]; }
  cell(r, c) { const row = this.grid[r - 1]; return row ? (row[c - 1] !== undefined ? row[c - 1] : '') : ''; }
  setCell(r, c, v) { while (this.grid.length < r) this.grid.push([]); const row = this.grid[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getDataRange() { return { getValues: () => this.grid.map(r => r.slice()) }; }
  getLastRow() { return this.grid.length; }
  getLastColumn() { return Math.max(...this.grid.map(r => r.length)); }
  getRange(r, c, nr, nc) { return new FakeRange(this, r, c, nr || 1, nc || 1); }
  appendRow(row) { this.grid.push(row.slice()); }
  deleteRow(r) { this.grid.splice(r - 1, 1); }
  getName() { return this.name; }
}
const setC = (arr, cols, key, val) => { arr[cols.indexOf(key)] = val; };
function run(label, opts) {
  const sheets = {};
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => { const s = new FakeSheet(n, []); sheets[n] = s; return s; }
  };
  const api = {
    SpreadsheetApp: { openById: () => ss, getActiveSpreadsheet: () => ss },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    DriveApp: { getFolderById: () => { throw new Error('no drive'); }, getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => { throw new Error('no drive'); } },
    UrlFetchApp: { fetch: () => { throw new Error('network disabled'); } },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }), deleteTrigger: () => {} },
    Utilities: { formatDate: () => '2026/12/25 00:00' },
    Session: { getActiveUser: () => ({ getEmail: () => 'sim' }) },
    console
  };
  const names = ['SpreadsheetApp','LockService','DriveApp','UrlFetchApp','ScriptApp','Utilities','Session','console'];
  const fn = new Function(...names, src + '\n;return { kgPromoteIntake, EVENTS_COLS, LITE_COLS, DETAILS_COLS, INTAKE_COLS };');
  const m = fn(...names.map(n => api[n]));
  const { EVENTS_COLS, LITE_COLS, DETAILS_COLS, INTAKE_COLS } = m;
  sheets['events'] = new FakeSheet('events', EVENTS_COLS);
  sheets['events_lite'] = new FakeSheet('events_lite', LITE_COLS);
  sheets['events_details'] = new FakeSheet('events_details', DETAILS_COLS);
  sheets['events_images'] = new FakeSheet('events_images', ['id', 'imageCount', 'imageUrls']);
  sheets['venues'] = new FakeSheet('venues', ['name', 'json']);
  sheets['venues'].appendRow(['テストホール（大阪市）', '{"pr":"大阪府","ar":"大阪市"}']);
  sheets['更新履歴'] = new FakeSheet('更新履歴', ['日時','経路','記入者','種別','イベントID','イベント名','内容']);
  const evRow = new Array(EVENTS_COLS.length).fill('');
  setC(evRow, EVENTS_COLS, 'id', '9999'); setC(evRow, EVENTS_COLS, 'title', '既存テストイベント');
  setC(evRow, EVENTS_COLS, 'date', '2026-12-31'); setC(evRow, EVENTS_COLS, 'venue', 'テストホール（大阪市）');
  setC(evRow, EVENTS_COLS, 'description', opts.prefilled || '');
  sheets['events'].appendRow(evRow);
  const ltRow = new Array(LITE_COLS.length).fill('');
  setC(ltRow, LITE_COLS, 'id', '9999'); setC(ltRow, LITE_COLS, 'title', '既存テストイベント');
  setC(ltRow, LITE_COLS, 'date', '2026-12-31'); setC(ltRow, LITE_COLS, 'venue', 'テストホール（大阪市）');
  setC(ltRow, LITE_COLS, 'area', '大阪市'); setC(ltRow, LITE_COLS, 'prefecture', '大阪府');
  sheets['events_lite'].appendRow(ltRow);
  const dtRow = new Array(DETAILS_COLS.length).fill('');
  setC(dtRow, DETAILS_COLS, 'id', '9999'); setC(dtRow, DETAILS_COLS, 'description', opts.prefilled || '');
  sheets['events_details'].appendRow(dtRow);
  const TT4 = '出演：テストバンド\n【タイムテーブル】\n・18:00 開場\n・18:30-19:30 テストバンド\n・19:45-20:45 二組目\n・21:00 終演\n持ち物：チケット持参';
  const TT2 = 'メモ\n19:00 開場\n20:00 開演\n持ち物：特になし';
  const mkRow = (obj) => INTAKE_COLS.map(c => obj[c] !== undefined ? obj[c] : '');
  const intake = new FakeSheet('外部AI入力', INTAKE_COLS);
  const rowObj = Object.assign({
    '対象イベントID': '9999', 'イベント名': '既存テストイベント', '開催日': '2026-12-31',
    '会場': 'テストホール（大阪市）', '詳細・タイムテーブル': TT4,
    '公式リンク': 'https://example.com/x', '根拠URL': 'https://example.com/x', '記入者': 'Arenaテスト',
    // 37列（U〜AK）相当の提出項目: 取り込まれることを確認する
    '出演者': 'テストバンド',
    '出演メンバー': 'A君・B君', '欠席メンバー': 'C君', '主催者': 'テスト主催',
    '公式X': 'https://x.com/testofficial', '公式Instagram': 'https://www.instagram.com/testofficial/',
    'イベント詳細ページ': 'https://example.com/event/123', '備考': '雨天時は中止',
    '視聴オプション': 'なんばグランド花月で当日生中継', '出演キャンセル': 'Dユニット'
  }, opts.rowExtra || {});
  if (opts.rowDelete) for (const k of opts.rowDelete) delete rowObj[k];
  intake.appendRow(mkRow(rowObj));
  sheets['外部AI入力'] = intake;
  m.kgPromoteIntake();
  const finalDesc = String(sheets['events'].grid[sheets['events'].grid.length - 1][EVENTS_COLS.indexOf('description')] || '');
  const sI = INTAKE_COLS.indexOf('処理状況'), memoI = INTAKE_COLS.indexOf('処理メモ');
  const isJson = finalDesc.trim().charAt(0) === '{';
  console.log('---', label);
  console.log('  intake 処理状況:', intake.grid[1][sI], '| memo:', String(intake.grid[1][memoI]).slice(0, 80));
  if (isJson) { const o = JSON.parse(finalDesc); console.log('  description: JSON rows=' + o.rows.length, JSON.stringify(o.rows), 'note=' + JSON.stringify(o.note)); }
  else console.log('  description(raw):', JSON.stringify(finalDesc));
  const ev = sheets['events'].grid[sheets['events'].grid.length - 1];
  const det = sheets['events_details'].grid[sheets['events_details'].grid.length - 1];
  const colOf = (cols, name) => cols.indexOf(name);
  const pick = (grid, cols, name) => String(grid[colOf(cols, name)] || '');
  console.log('  events: linkX=%s linkInstagram=%s organizer=%s', pick(ev, EVENTS_COLS, 'linkX') || '(blank)', pick(ev, EVENTS_COLS, 'linkInstagram') || '(blank)', pick(ev, EVENTS_COLS, 'organizerName') || '(blank)');
  console.log('  details: notes=%j viewingOptions=%j linkEventPage=%j appear=%j absent=%j cancelled=%j', pick(det, DETAILS_COLS, 'notes'), pick(det, DETAILS_COLS, 'viewingOptions'), pick(det, DETAILS_COLS, 'linkEventPage'), pick(det, DETAILS_COLS, 'appearingMembers'), pick(det, DETAILS_COLS, 'absentMembers'), pick(det, DETAILS_COLS, 'cancelledPerformers'));
}
run('A. 空欄9999へTT4行補完（上書き指定なし）→ JSONで埋まるはず', { prefilled: '' });
run('B. 既存説明あり・補完（上書き指定なし）→ 既存説明は保持されるはず', { prefilled: '既存の説明文' });
run('C. 既存説明あり・[上書き]TT変更 → JSONで上書きされるはず', { prefilled: '既存の説明文', rowExtra: { '指摘・提案内容': '[上書き] タイムテーブル変更' } });
run('D. 空欄9999・TT2行のみ → 平文のまま（JSON化しないはず）', { prefilled: '', rowExtra: { '詳細・タイムテーブル': 'メモ\n19:00 開場\n20:00 開演\n持ち物：特になし' } });
run('E. 三点照合NG: 既存とタイトルが違い日付も違う → 保留・書き込みなし', { prefilled: '', rowExtra: { 'イベント名': 'まったく別の公演', '開催日': '2027-01-15' } });
run('F. [上書き] なのに対象ID空 → 保留', { prefilled: '', rowDelete: ['対象イベントID'], rowExtra: { '指摘・提案内容': '[上書き] タイムテーブル変更' } });
run('G. 対象ID 99999（存在しない）→ 保留・新規登録しない', { prefilled: '', rowExtra: { '対象イベントID': '99999' } });
run('H. タイトルが違っても日付・会場が一致（軽微な表記ゆれ）→ 補完は通るはず', { prefilled: '', rowExtra: { 'イベント名': '既存テストイベント！' } });
run('I. 新規登録（対象IDなし・画像なし明記）→ 新規イベントが37列の値とともに作成されるはず', { rowDelete: ['対象イベントID'], rowExtra: { 'イベント名': '新規テスト公演', '開催日': '2027-02-20', '指摘・提案内容': '画像なし（公式に存在しない）' } });
