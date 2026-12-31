import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { initTask, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { stringifyCsv, UPGRADE_HEADERS } from '../format/csv.mjs';
import { loadThirdPartyAnalysis, thirdPartyLibraryId } from '../platform/third-party-analysis.mjs';
import { main as csvTool } from '../../csv/cli.mjs';
import { recordVersions } from '../../csv/versions.mjs';
import { ensureThirdPartyReview, lookupThirdParty } from '../../csv/third-party.mjs';
import { analysisRow, landAnalysis } from './helpers/analysis-fixture.mjs';

const source = (name, version, extra = {}) => ({ name, version, form: 'SOURCE', readStatus: 'OK', targetApiLevel: 12,
  directory: `oh_modules/.ohpm/${name}@${version}/oh_modules/${name}`, ...extra });
const binary = (name, extra = {}) => ({ name, version: '1.0.0', form: 'BINARY', readStatus: 'OK', targetApiLevel: 12, ...extra });
const INVENTORY = [
  source('hit-lib', '1.0.0'),
  source('affected-lib', '2.0.0'),
  source('old-lib', '0.9.0'),
  binary('closed-lib'),
  source('open-lib', '3.0.0', { readStatus: 'MODULE_JSON_MISSING' }),
  binary('binary-miss'),
  source('meet-lib', '1.0.0', { targetApiLevel: 26 }),
  source('pure-js', '1.0.0', { readStatus: 'MODULE_JSON_MISSING' }),
  source('rnoh-lib', '1.0.0'),
];
const ROWS = [analysisRow('hit-lib'), analysisRow('affected-lib', '一处需改'),
  analysisRow('old-lib'), analysisRow('closed-lib'), analysisRow('pure-js')];
const VERSIONS = { 'hit-lib': '1.0.0', 'affected-lib': '2.0.0', 'old-lib': '1.0.0', 'pure-js': '1.0.0' };
async function task(t, { libs = INVENTORY, target = '26.0.0', rnoh = false, withInventory = true, schemaVersion = 5, unresolved = false, versionResolution } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'third-party-review-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, ROWS, { bindings: VERSIONS }));
  await writeFile(path.join(root, 'build-profile.json5'), '{modules:[]}');
  const created = await initTask(root, { projects: [root], mode: 'upgrade' });
  const layout = await beginTaskScan(created.taskFile, { projectPath: root, mode: 'upgrade' });
  await mkdir(path.dirname(layout.workRawCsv), { recursive: true });
  await mkdir(layout.scannerDirectory, { recursive: true });
  await writeFile(layout.workRawCsv, stringifyCsv(UPGRADE_HEADERS, []));
  await writeFile(layout.scanJson, JSON.stringify({ mode: 'upgrade', batchId: layout.batchId, versionResolution, findings: [], ...(withInventory
    ? { thirdPartyLibs: { schemaVersion, scope: 'ALL_DEPENDENCIES', status: 'COMPLETE', libCount: libs.length, libs: libs.map(lib => ({ ...lib, versionResolved: !unresolved })), excludedCount: 0, localModuleCount: 0, fingerprint: 'f'.repeat(64) } } : {}) }));
  await completeTaskScan(created.taskFile, layout.batchId);
  if (!versionResolution) await writeFile(layout.progressPath, JSON.stringify({ groups: [], decisions: {}, delivery: {}, versions: target ? { target, oldTarget: '20' } : {},
    ...(rnoh ? { rnohReview: { basis: 'b', excluded: [], reviews: [{ id: 'lib:rnoh-lib', conclusion: 'NOT_AFFECTED', layer: 'l', condition: 'c', evidence: [], evidenceLevel: '实证', summary: 's' }] } } : {}) }));
  return { root, layout, options: { taskFile: created.taskFile, projectPath: root, mode: 'upgrade', analysis },
    progress: () => readFile(layout.progressPath, 'utf8').then(JSON.parse) };
}

test('lookup routes every library and leaves progress untouched without --record', async t => {
  const { options, layout } = await task(t, { rnoh: true });
  const before = await readFile(layout.progressPath, 'utf8');
  const { result, state } = await lookupThirdParty(options);
  assert.equal(result.status, 'RESOLVED');
  assert.equal(result.recorded, false);
  assert.equal(await readFile(layout.progressPath, 'utf8'), before);
  assert.equal(state.snapshots.length, 2);
  assert.deepEqual(result.counts, { total: 9, table: 3, affected: 1, notAffected: 2, meetsTarget: 0, needsConfirmation: 6 });
  assert.equal(result.needsConfirmation.length, 6);
  assert.deepEqual(result.sdk, { target: '26.0.0', apiLevel: 26 });
  assert.equal(result.table.targetSdk, '26.0.0(26) Release');
  const byName = new Map(result.entries.map(entry => [entry.name, entry]));
  const routeOf = name => [byName.get(name).route, byName.get(name).match];
  assert.deepEqual(routeOf('hit-lib'), ['TABLE', 'HIT']);
  assert.deepEqual(routeOf('affected-lib'), ['TABLE', 'HIT']);
  assert.deepEqual(routeOf('pure-js'), ['TABLE', 'HIT']);
  assert.deepEqual(routeOf('meet-lib'), ['CONFIRM', 'LIB_NOT_FOUND']);
  assert.deepEqual(routeOf('rnoh-lib'), ['CONFIRM', 'LIB_NOT_FOUND']);
  assert.deepEqual(routeOf('old-lib'), ['CONFIRM', 'VERSION_MISMATCH']);
  assert.deepEqual(byName.get('old-lib').analysisVersions, ['1.0.0']);
  assert.deepEqual(routeOf('open-lib'), ['CONFIRM', 'LIB_NOT_FOUND']);
  assert.deepEqual(routeOf('closed-lib'), ['CONFIRM', 'TABLE_UNANALYZED']);
  assert.deepEqual(routeOf('binary-miss'), ['CONFIRM', 'LIB_NOT_FOUND']);
  // The table analysis is handed over verbatim, with the identity of the table it came from.
  assert.equal(byName.get('hit-lib').table.evaluation, '本次升级区间内未发现影响该库版本的行为变更。');
  assert.equal(byName.get('hit-lib').conclusion, 'NOT_AFFECTED');
  assert.equal(byName.get('affected-lib').conclusion, 'AFFECTED');
  assert.equal(byName.get('hit-lib').id, thirdPartyLibraryId('hit-lib', '1.0.0'));
  assert.equal(result.table.sha256, options.analysis.dataset.table.sha256);
  assert.equal(byName.get('open-lib').targetCheck.readStatus, 'LOCK_UNAVAILABLE');
});

test('--record writes table hits verbatim and is idempotent', async t => {
  const { options, progress, layout } = await task(t);
  const first = await lookupThirdParty({ ...options, record: true });
  assert.equal(first.result.recorded, true);
  // rnoh-lib has no RNOH review here, so it is a plain source library the table does not know.
  assert.equal(first.result.counts.needsConfirmation, 6);
  const record = (await progress()).thirdPartyReview;
  assert.deepEqual({ ...record.basis, entries: 'hash' }, { version: 2, inventoryFingerprint: 'f'.repeat(64), target: '26.0.0', apiLevel: 26, from: '6.0.0(20) Release', scanTo: '26.0.0(26) Release', dataset: 'analysis.json',
    tableSha256: first.result.table.sha256, entries: 'hash' });
  assert.match(record.basis.entries, /^[0-9a-f]{64}$/);
  assert.deepEqual(record.reviews.map(review => [review.id, review.source, review.conclusion]),
    [['hit-lib@1.0.0', 'BUILTIN_TABLE', 'NOT_AFFECTED'], ['affected-lib@2.0.0', 'BUILTIN_TABLE', 'AFFECTED'], ['pure-js@1.0.0', 'BUILTIN_TABLE', 'NOT_AFFECTED']]);
  assert.deepEqual(record.reviews[0], { id: 'hit-lib@1.0.0', name: 'hit-lib', version: '1.0.0', source: 'BUILTIN_TABLE', conclusion: 'NOT_AFFECTED',
    reason: '已核对实现。未发现相关变更。', impacts: [], coverageStatus: 'FULL', coverageNotice: '', evaluation: '本次升级区间内未发现影响该库版本的行为变更。', analysisVersions: ['1.0.0'], analysisFrom: '6.0.0(20) Release', targetSdk: '26.0.0(26) Release' });
  const written = await readFile(layout.progressPath, 'utf8');
  await lookupThirdParty({ ...options, record: true });
  assert.equal(await readFile(layout.progressPath, 'utf8'), written);
  // A plain lookup reports the recorded hits and does not touch the file.
  const readonly = await lookupThirdParty(options);
  assert.equal(readonly.result.entries.find(entry => entry.name === 'hit-lib').conclusion, 'NOT_AFFECTED');
  assert.equal(await readFile(layout.progressPath, 'utf8'), written);
});

test('lookup rejects legacy inventories before recording any review', async t => {
  for (const schemaVersion of [3, 4]) {
    const { options, layout } = await task(t, { schemaVersion });
    const before = await readFile(layout.progressPath, 'utf8');
    await assert.rejects(lookupThirdParty({ ...options, record: true }), /重新扫描/);
    assert.equal(await readFile(layout.progressPath, 'utf8'), before);
  }
});

test('lookup needs a registered target and reports a missing inventory', async t => {
  const unregistered = await task(t, { target: '' });
  await assert.rejects(lookupThirdParty(unregistered.options), error => error.code === 'THIRD_PARTY_TARGET_UNRESOLVED' && /record-versions/.test(error.message));
  const imported = await task(t, { withInventory: false });
  const { result } = await lookupThirdParty(imported.options);
  assert.equal(result.status, 'NO_INVENTORY');
  assert.equal(result.recorded, false);
  assert.equal(result.entries.length, 0);
  assert.equal(typeof result.projectKey, 'string');
});

test('the CSV tool exposes the lookup and guards its arguments', async t => {
  const { root, options } = await task(t, { unresolved: true });
  // Through the CLI the landed table is the bundled one, where none of the fixture libraries appear.
  const args = ['third-party-lookup', '--task', options.taskFile, '--project', root, '--mode', 'upgrade'];
  const result = await csvTool(args);
  assert.equal(result.status, 'RESOLVED');
  assert.equal(result.entries.length, 9);
  assert.ok(result.entries.every(entry => entry.match !== 'HIT'));
  const saved = path.join(root, 'lookup.json');
  // With --output the full result goes to the file and the call returns where it went plus the counts.
  const stored = await csvTool([...args, '--output', saved]);
  assert.equal(stored.output, saved);
  assert.equal(stored.status, 'RESOLVED');
  assert.equal(stored.counts.total, 9);
  assert.equal(JSON.parse(await readFile(saved, 'utf8')).result.entries.length, 9);
  // Saving the same lookup again to the same path is accepted; it is byte-identical.
  assert.equal((await csvTool([...args, '--output', saved])).output, saved);
  const recordedOutput = path.join(root, 'recorded-lookup.json');
  assert.equal((await csvTool([...args, '--record', '--output', recordedOutput])).output, recordedOutput);
  assert.equal(JSON.parse(await readFile(recordedOutput, 'utf8')).result.recorded, true);
  await assert.rejects(csvTool([...args, '--input', saved]), /不接受 --input 与 --receipt-output/);
  await assert.rejects(csvTool([...args, '--receipt-output', path.join(root, 'receipt.json')]), /--receipt-output 仅用于/);
  await assert.rejects(csvTool([...args.slice(0, -2), '--mode', 'deprecated']), /仅支持upgrade/);
  await assert.rejects(csvTool(['record-third-party-review', '--task', options.taskFile, '--project', root, '--mode', 'upgrade']), /Unknown|不支持|未知/);
});

test('scan range registers before prepare and a partial or outdated table is repaired', async t => {
  const { options, layout, progress } = await task(t, { versionResolution: {
    scanFromSdkVersion: '6.0.0(20) Release', scanToSdkVersion: '26.0.0(26) Release',
  } });
  await ensureThirdPartyReview(options);
  const initial = await progress();
  assert.equal(initial.thirdPartyReview.reviews.length, 3);
  assert.deepEqual(initial.versions, {});
  initial.thirdPartyReview.reviews.pop();
  await writeFile(layout.progressPath, JSON.stringify(initial));
  await ensureThirdPartyReview(options);
  assert.equal((await progress()).thirdPartyReview.reviews.length, 3);
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('hit-lib', '新影响')], { bindings: VERSIONS }));
  await ensureThirdPartyReview({ ...options, analysis });
  const updated = (await progress()).thirdPartyReview;
  assert.equal(updated.basis.tableSha256, analysis.dataset.table.sha256);
  assert.deepEqual(updated.reviews.map(item => item.conclusion), ['AFFECTED']);
});

test('version registration refreshes conclusions when the project range changes', async t => {
  const { options, progress } = await task(t, { target: '', rnoh: true });
  for (const [target, conclusion] of [['24', 'NOT_AFFECTED'], ['26', 'AFFECTED']]) {
    await recordVersions({ ...options, value: { target, oldTarget: '20' } });
    const value = await progress();
    assert.equal(value.thirdPartyReview.reviews.find(row => row.name === 'affected-lib').conclusion, conclusion);
    assert.equal(value.rnohReview.basis, 'b');
  }
});
