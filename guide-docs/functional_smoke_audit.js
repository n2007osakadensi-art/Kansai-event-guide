#!/usr/bin/env node
/* Code-only functional/design smoke audit. No LLM, no network, no writes.
   Run from guide-repo: node guide-docs/functional_smoke_audit.js [--no-run] [--json]
   Exit 1 on failure/new gap/stale manifest. Known gaps are printed, not hidden. */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const args = new Set(process.argv.slice(2));
const manifest = JSON.parse(read('guide-docs/functional-smoke-manifest.json'));
const html = read('index.html');
const worker = read('pwa-worker.js');
const tests = read('test_v592.js');
const failures = [], gaps = [], notes = [];
const fail = (id, msg) => failures.push({id, msg});
const uniq = a => [...new Set(a)];
function versionOf(re, src) { const m = src.match(re); return m ? m[1] : null; }
const shell = versionOf(/__kgShell='(v\d+)'/, html);
const cache = versionOf(/CACHE_PREFIX\+'(v\d+)'/, worker);
if (!shell || shell !== cache) fail('version-pwa-delivery', `shell/cache mismatch shell=${shell} cache=${cache}`);
if (manifest.lastVerifiedVersion !== shell) fail('manifest-stale', `manifest lastVerifiedVersion=${manifest.lastVerifiedVersion} current=${shell}; run audit and update manifest only after outcome checks pass`);

/* Syntax gate (2026-12-21 incident): a sed edit broke one parenthesis in
   index.html, the whole main script died, and string-match tests plus this
   audit still passed. Every inline script and shipped JS file must parse. */
try {
  const vm = require('vm');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  inline.forEach((m, i) => { try { new vm.Script(m[1]); } catch (e) { fail('inline-script-parse', `inline script #${i} does not parse: ${e.message}`); } });
  for (const f of ['editor.js', 'pwa-worker.js']) {
    try { new vm.Script(read(f)); } catch (e) { fail('js-parse', `${f} does not parse: ${e.message}`); }
  }
} catch (e) { fail('js-parse', `parse gate itself failed: ${e.message}`); }

const ids = new Set();
for (const s of manifest.surfaces || []) {
  if (!s.id || ids.has(s.id)) fail('manifest', `duplicate/missing surface id ${s.id}`);
  ids.add(s.id);
  if (!s.outcome) fail(s.id, 'missing outcome statement');
  if (!Array.isArray(s.neighbours) || !s.neighbours.length) fail(s.id, 'missing neighbouring-surface regression matrix');
  if (!Array.isArray(s.sharedMechanisms) || !s.sharedMechanisms.length) fail(s.id, 'missing shared mechanisms');
  if (!Array.isArray(s.tests) || !s.tests.length) fail(s.id, 'missing outcome test mapping');
  for (const t of s.tests || []) if (!tests.includes(t)) fail(s.id, `mapped outcome test not found in test_v592.js: ${t}`);
  if (s.coverage === 'partial-gap') {
    if (!s.knownGap) fail(s.id, 'partial-gap without knownGap explanation');
    else gaps.push({id:s.id, gap:s.knownGap});
  }
}
for (const s of manifest.surfaces || []) for (const n of s.neighbours || []) if (!ids.has(n)) fail(s.id, `neighbour not in manifest: ${n}`);

function compareInventory(id, actual, expected) {
  const a = uniq(actual).sort(), e = uniq(expected || []).sort();
  const added = a.filter(x => !e.includes(x)), removed = e.filter(x => !a.includes(x));
  if (added.length) fail(id, `new unmapped controls: ${added.join(', ')}`);
  if (removed.length) fail(id, `manifest controls no longer present: ${removed.join(', ')}`);
  notes.push(`${id}: ${a.length} controls inventoried`);
}
const sortBlock = (html.match(/<select class="sort-sel" id="sortSel"[\s\S]*?<\/select>/) || [''])[0];
compareInventory('sort-options', [...sortBlock.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]), manifest.inventories.sortOptions);
compareInventory('launcher-items', [...html.matchAll(/\{id:"([a-zA-Z0-9_-]+)", label:"/g)].map(m=>m[1]), manifest.inventories.launcherItems);
compareInventory('settings-toggles', [...html.matchAll(/togRow\("([a-zA-Z0-9_-]+)"/g)].map(m=>m[1]), manifest.inventories.settingsToggles);

/* Cross-entry contracts that presence-only tests missed. */
const contracts = [
  ['ended-toggle', 'els.showEndedChk.addEventListener("change", function(){ showEnded=els.showEndedChk.checked; syncEndedUI(); render(); });'],
  ['ended-toggle', 'els.endedBtn.addEventListener("click", function(){ showEnded=!showEnded; syncEndedUI(); render(); });'],
  ['ended-toggle', 'else if(k==="ended"){ var cb=document.getElementById("showEndedChk"); if(cb) cb.click(); }'],
  ['ended-toggle', 'localStorage.setItem("kg_trial_show_ended", showEnded?"1":"0")'],
  ['checklist-settings', "ov.querySelectorAll('[data-chk]')"],
  ['checklist-settings', "seg.addEventListener('click',function(e){ var b=e.target.closest('[data-chktab]');"],
  ['checklist-settings', "var b=e.target.closest('[data-chkpin]');"],
  ['dock-launcher-detail-tt-checklist-visibility', 'id="kgFabMenu"'],
  ['visual-truncation-overflow', 'grid-template-columns:86px minmax(0,1fr)'],
  ['skin-containment', '.kg-fab-menu.open{display:block!important']
];
for (const [id, needle] of contracts) if (!html.includes(needle)) fail(id, `contract missing: ${needle}`);

let testResult = null;
if (!args.has('--no-run')) {
  const r = cp.spawnSync(process.execPath, ['test_v592.js'], {cwd: root, encoding: 'utf8', timeout: 120000});
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const m = out.match(/(\d+) passed, (\d+) failed/);
  testResult = m ? {passed:+m[1], failed:+m[2], status:r.status} : {passed:null, failed:null, status:r.status};
  if (r.status !== 0 || !m || +m[2] !== 0) fail('test_v592', `regression suite failed status=${r.status} summary=${m ? m[0] : 'none'}`);
  const failLines = out.split('\n').filter(x => x.startsWith('FAIL ')).slice(0, 30);
  for (const line of failLines) fail('test_v592', line);
}
const report = {version:shell, manifestVersion:manifest.lastVerifiedVersion, surfaces:(manifest.surfaces||[]).length,
  outcomeSurfaces:(manifest.surfaces||[]).filter(s=>s.coverage==='outcome').length,
  handlerOutcomeSurfaces:(manifest.surfaces||[]).filter(s=>s.coverage==='handler-outcome').length,
  partialGapSurfaces:gaps.length, testResult, notes, gaps, failures};
if (args.has('--json')) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`functional smoke audit: version=${shell} surfaces=${report.surfaces} outcome=${report.outcomeSurfaces} handler-outcome=${report.handlerOutcomeSurfaces} partial-gap=${report.partialGapSurfaces}`);
  if (testResult) console.log(`test_v592.js: ${testResult.passed} passed, ${testResult.failed} failed`);
  for (const n of notes) console.log(`INVENTORY ${n}`);
  for (const g of gaps) console.log(`KNOWN-GAP ${g.id}: ${g.gap}`);
  for (const f of failures) console.log(`FAIL ${f.id}: ${f.msg}`);
  console.log(failures.length ? `RESULT FAIL (${failures.length})` : 'RESULT PASS (known gaps above remain)');
}
process.exit(failures.length ? 1 : 0);
