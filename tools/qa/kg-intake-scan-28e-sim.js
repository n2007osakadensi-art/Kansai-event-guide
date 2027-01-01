// 28e intake走査シミュレーション: 実コード（28d/28e）をモックGASで実行し、
// 本体837件滞留＋月別末尾1件で月別が初回実行で処理されることを示す。
// 実行: node tools/qa/kg-intake-scan-28e-sim.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const HEADER = ['処理状況','対象イベントID','イベント名','開催日','終了日','時刻ラベル','会場','会場補足','カテゴリ','料金','出演者','詳細・タイムテーブル','チケットリンク','公式リンク','画像URL','指摘・提案内容','根拠URL','記入者','記入日時','処理メモ'];
while (HEADER.length < 37) HEADER.push('col' + HEADER.length);
function makeSheet(name, lastRow, freshRows) {
  const rows = [HEADER.slice()];
  for (let r = 2; r <= lastRow; r++) {
    const row = new Array(37).fill('');
    row[0] = freshRows.has(r) ? '未処理' : '掲載済み';
    row[2] = 'イベント' + r; row[3] = '2027-01-02'; row[6] = '会場';
    row[17] = 'sim'; row[18] = '2027-01-01 10:00';
    rows.push(row);
  }
  return { _name: name, rows,
    getName() { return name; },
    getLastRow() { return rows.length; },
    getLastColumn() { return 37; },
    getRange(r, c, n, m) { return { getValues() {
      const out = [];
      for (let i = 0; i < n; i++) out.push((rows[r - 1 + i] || new Array(37).fill('')).slice(c - 1, c - 1 + m));
      return out; } }; },
    getDataRange() { return { getValues: () => rows }; } };
}
function makeWorld(scenario) {
  const sheets = {};
  const mainFresh = new Set(), monthlyFresh = new Set();
  if (scenario === 'main-backlog') {
    for (let r = 5466; r <= 6302; r++) mainFresh.add(r); // 本体837件滞留
    monthlyFresh.add(740); // 月別末尾1件（ゼスト御池行740相当）
  } else { // monthly-backlog: 逆向き（月別滞留＋本体末尾1件）
    for (let r = 2; r <= 838; r++) monthlyFresh.add(r);
    mainFresh.add(6302);
  }
  sheets['外部AI入力'] = makeSheet('外部AI入力', 6302, mainFresh);
  sheets['外部AI入力_202701'] = makeSheet('外部AI入力_202701', scenario === 'main-backlog' ? 740 : 900, monthlyFresh);
  for (let m = 2; m <= 10; m++) {
    const n = '外部AI入力_2027' + String(m).padStart(2, '0');
    sheets[n] = makeSheet(n, 20, new Set());
  }
  ['events','events_lite','events_details','events_images','venues'].forEach(n => {
    sheets[n] = makeSheet(n, 2, new Set());
  });
  const ss = { getName: () => 'public', getSheetByName: n => sheets[n] || null,
    getSheets: () => Object.values(sheets) };
  const extSheets = [makeSheet('外部AI入力', 20, new Set()), makeSheet('外部AI入力', 20, new Set()), makeSheet('外部AI入力', 20, new Set())];
  let extIdx = 0;
  const props = {};
  const processed = [];
  const sandbox = {
    console, Logger: { log() {} },
    Utilities: { sleep() {}, computeDigest: () => [], DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      setProperties: o => Object.keys(o).forEach(k => { props[k] = String(o[k]); }),
      deleteProperty: k => { delete props[k]; } }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ss,
      openById: id => id === '1oUuy1PvoQgNa5f1HoXqMHgLUfdPW_ctVNxyHih0cNbw' ? ss
        : { getName: () => 'ext' + extIdx, getSheetByName: () => extSheets[extIdx++ % 3] } },
    ScriptApp: { getProjectTriggers: () => [] },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    DriveApp: {}, UrlFetchApp: {}, ContentService: {}, Session: {},
  };
  sandbox.globalThis = sandbox;
  return { sandbox, props, processed, sheets };
}
function run(file, scenario, runs) {
  const { sandbox, props, processed } = makeWorld(scenario);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  // 処理本体・索引は差し替え、走査・配分・処理順は実コードのまま
  sandbox.handleIntakeRow_ = (ss, intake, rowNum) => {
    processed.push(intake.getName() + ':' + rowNum);
    intake.rows[rowNum - 1][0] = '掲載済み';
  };
  sandbox.buildVenueMap = () => ({});
  sandbox.kgBuildIntakeIndex_ = () => ({ byIdRow: {}, byIdInfo: {}, dupKeys: {},
    imageOwners: {}, imageOwnerAll: {}, byIdLoc: {}, ticketOwners: {},
    noteTicketOwner() {}, tombById: {}, tombList: [], noteImageOwner() {}, maxId: 0 });
  const results = [];
  for (let i = 0; i < runs; i++) {
    const before = processed.length;
    const res = sandbox.kgPromoteIntakeRun27c_(true, 5000);
    results.push({ res, processedThisRun: processed.slice(before),
      nextEntry: props.kgIntakeScanNextEntry || '(none)' });
  }
  return results;
}
const root = path.join(__dirname, '..', '..');
let fail = 0;
function check(label, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (detail ? ' :: ' + detail : ''));
  if (!cond) fail++;
}
// 旧28d: 本体837件滞留では月別末尾へ届かず、次回開始も本体に固定される
const oldRuns = run(path.join(root, 'kg-core-2026-12-28d.gs'), 'main-backlog', 2);
oldRuns.forEach((r, i) => console.log('28d run' + (i + 1), JSON.stringify({
  processed: r.res.processed, scanTruncated: r.res.scanTruncated,
  monthly740: r.processedThisRun.includes('外部AI入力_202701:740'),
  nextEntry: r.nextEntry })));
check('28d: 月別末尾740は2回実行しても処理されない（飢餓再現）',
  oldRuns.every(r => !r.processedThisRun.includes('外部AI入力_202701:740')));
check('28d: 次回開始タブが本体に固定される',
  oldRuns.every(r => r.nextEntry.endsWith('|外部AI入力')));
// 新28e: 同条件で月別末尾が初回に処理され、総処理数は上限36のまま
const newRuns = run(path.join(root, 'kg-core-2026-12-28e.gs'), 'main-backlog', 1);
const nr = newRuns[0];
console.log('28e run1', JSON.stringify({ processed: nr.res.processed,
  scanTruncated: nr.res.scanTruncated, remainingFresh: nr.res.remainingFresh,
  freshByTab: nr.res.freshByTab, nextEntry: nr.nextEntry,
  firstProcessed: nr.processedThisRun.slice(0, 4) }));
check('28e: 月別末尾740が初回実行で候補・処理に入る',
  nr.processedThisRun.includes('外部AI入力_202701:740'));
check('28e: 総処理数は上限36以内', nr.res.processed <= 36, 'processed=' + nr.res.processed);
check('28e: 本体も最低枠以上処理される（逆飢餓なし）',
  nr.processedThisRun.filter(x => x.startsWith('外部AI入力:')).length >= 2);
check('28e: 次回開始タブは本体に固定されない', !nr.nextEntry.endsWith('|外部AI入力'), nr.nextEntry);
// 逆向き: 月別837件滞留＋本体末尾1件でも本体が初回に処理される
const rev = run(path.join(root, 'kg-core-2026-12-28e.gs'), 'monthly-backlog', 1)[0];
console.log('28e reverse', JSON.stringify({ processed: rev.res.processed,
  mainTail: rev.processedThisRun.includes('外部AI入力:6302'), freshByTab: rev.res.freshByTab }));
check('28e逆向き: 本体末尾6302が初回実行で処理される',
  rev.processedThisRun.includes('外部AI入力:6302'));
check('28e逆向き: 総処理数は上限36以内', rev.res.processed <= 36);
process.exit(fail ? 1 : 0);
