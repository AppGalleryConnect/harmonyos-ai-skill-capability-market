import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { initTask, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { stringifyCsv, UPGRADE_HEADERS } from '../format/csv.mjs';
import { loadThirdPartyAnalysis, thirdPartyLibraryId } from '../platform/third-party-analysis.mjs';
import { main as csvTool } from '../../csv/cli.mjs';
import { thirdPartyUsageFingerprint } from '../platform/third-party-reviews.mjs';
import { lookupThirdParty, recordThirdPartyReview } from '../../csv/third-party.mjs';
import { analysisRow, landAnalysis } from './helpers/analysis-fixture.mjs';

const LIB = 'oh_modules/.ohpm/open-lib@3.0.0/oh_modules/open-lib';
const source = (name, version, extra = {}) => ({ name, version, form: 'SOURCE', readStatus: 'OK', targetApiLevel: 12,
  directory: `oh_modules/.ohpm/${name}@${version}/oh_modules/${name}`, ...extra });
const binary = (name, extra = {}) => ({ name, version: '1.0.0', form: 'BINARY', readStatus: 'OK', targetApiLevel: 12, ...extra });
const INVENTORY = [
  source('hit-lib', '1.0.0'),
  source('affected-lib', '2.0.0'),
  source('old-lib', '0.9.0'),
  binary('closed-lib'),
  source('open-lib', '3.0.0', { readStatus: 'MODULE_JSON_MISSING',
    usage: { engine: 'TEXT_RETRIEVAL', status: 'SCANNED', fileCount: 2, hitCount: 1, fingerprint: 'u'.repeat(64),
      hits: [{ ruleId: 'CH1', title: '按钮默认高度变更', changedInSdk: '26.0.0(26) Release', api: 'Button', file: `${LIB}/src/main/ets/a.ets`, line: 2 }] } }),
  binary('binary-miss'),
  source('meet-lib', '1.0.0', { targetApiLevel: 26 }),
  source('pure-js', '1.0.0', { readStatus: 'MODULE_JSON_MISSING' }),
  source('rnoh-lib', '1.0.0'),
];
const ROWS = [analysisRow('hit-lib', '是', '否', 'hit-lib 无需适配\n第二行'), analysisRow('affected-lib', '是', '是', '一处需改'),
  analysisRow('old-lib', '是', '否', '仅对 1.0.0 分析过'), analysisRow('closed-lib', '否', '', '非开源'), analysisRow('pure-js', '是', '否', '纯 JS')];
const VERSIONS = { 'hit-lib': '1.0.0', 'affected-lib': '2.0.0', 'old-lib': '1.0.0', 'pure-js': '1.0.0' };
const EVIDENCE = `${LIB}/src/main/ets/a.ets:2`;

async function task(t, { libs = INVENTORY, target = '26.0.0', rnoh = false, withInventory = true } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'third-party-review-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, ROWS, { versions: VERSIONS, bindings: VERSIONS }));
  await writeFile(path.join(root, 'build-profile.json5'), '{modules:[]}');
  // open-lib ships one real source file so evidence locations can be checked against disk.
  await mkdir(path.join(root, LIB, 'src/main/ets'), { recursive: true });
  await writeFile(path.join(root, LIB, 'src/main/ets/a.ets'), 'export {}\nexport {}\n');
  const created = await initTask(root, { projects: [root], mode: 'upgrade' });
  const layout = await beginTaskScan(created.taskFile, { projectPath: root, mode: 'upgrade' });
  await mkdir(path.dirname(layout.workRawCsv), { recursive: true });
  await mkdir(layout.scannerDirectory, { recursive: true });
  await writeFile(layout.workRawCsv, stringifyCsv(UPGRADE_HEADERS, []));
  await writeFile(layout.scanJson, JSON.stringify({ mode: 'upgrade', batchId: layout.batchId, findings: [], ...(withInventory
    ? { thirdPartyLibs: { schemaVersion: 3, status: 'COMPLETE', libCount: libs.length, libs, excludedCount: 0, localModuleCount: 0, fingerprint: 'f'.repeat(64) } } : {}) }));
  await completeTaskScan(created.taskFile, layout.batchId);
  await writeFile(layout.progressPath, JSON.stringify({ groups: [], decisions: {}, delivery: {}, versions: target ? { target, oldTarget: '20' } : {},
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
  assert.deepEqual(result.counts, { total: 9, table: 3, sourceScan: 3, sourceScanPending: 3, listOnly: 2, notRequired: 1,
    scanned: 0, affected: 1, evidenceGap: 0 });
  assert.deepEqual(result.sourceScanPending, ['old-lib@0.9.0', 'open-lib@3.0.0', 'rnoh-lib@1.0.0']);
  assert.deepEqual(result.sdk, { target: '26.0.0', apiLevel: 26 });
  assert.equal(result.table.targetSdk, '26.0.0(26) Release');
  assert.deepEqual(result.stale, []);
  const byName = new Map(result.entries.map(entry => [entry.name, entry]));
  const routeOf = name => [byName.get(name).route, byName.get(name).match];
  assert.deepEqual(routeOf('hit-lib'), ['TABLE', 'HIT']);
  assert.deepEqual(routeOf('affected-lib'), ['TABLE', 'HIT']);
  assert.deepEqual(routeOf('pure-js'), ['TABLE', 'HIT']);
  // A library that already declares the target API is not looked up at all.
  assert.deepEqual(routeOf('meet-lib'), ['NOT_REQUIRED', null]);
  assert.deepEqual(routeOf('rnoh-lib'), ['SOURCE_SCAN', 'LIB_NOT_FOUND']);
  assert.deepEqual(routeOf('old-lib'), ['SOURCE_SCAN', 'VERSION_MISMATCH']);
  assert.deepEqual(byName.get('old-lib').analysisVersions, ['1.0.0']);
  assert.deepEqual(routeOf('open-lib'), ['SOURCE_SCAN', 'LIB_NOT_FOUND']);
  assert.deepEqual(routeOf('closed-lib'), ['LIST_ONLY', 'TABLE_UNANALYZED']);
  assert.deepEqual(routeOf('binary-miss'), ['LIST_ONLY', 'LIB_NOT_FOUND']);
  // The table analysis is handed over verbatim, with the identity of the table it came from.
  assert.equal(byName.get('hit-lib').table.evaluation, 'hit-lib 无需适配\n第二行');
  assert.equal(byName.get('hit-lib').conclusion, 'NOT_AFFECTED');
  assert.equal(byName.get('affected-lib').conclusion, 'AFFECTED');
  assert.equal(byName.get('hit-lib').id, thirdPartyLibraryId('hit-lib', '1.0.0'));
  assert.equal(result.table.sha256, options.analysis.datasets[0].table.sha256);
  // Usage candidates collected by the scanner travel with the library that has to be analyzed.
  assert.equal(byName.get('open-lib').usage.hits[0].line, 2);
  assert.equal(byName.get('hit-lib').usage, null);
});

test('--record writes table hits verbatim and is idempotent', async t => {
  const { options, progress, layout } = await task(t);
  const first = await lookupThirdParty({ ...options, record: true });
  assert.equal(first.result.recorded, true);
  // rnoh-lib has no RNOH review here, so it is a plain source library the table does not know.
  assert.equal(first.result.counts.sourceScanPending, 3);
  const record = (await progress()).thirdPartyReview;
  assert.deepEqual({ ...record.basis, entries: 'hash' }, { version: 2, inventoryFingerprint: 'f'.repeat(64), target: '26.0.0', apiLevel: 26, from: '6.0.0(20) Release', scanTo: '26.0.0(26) Release', dataset: '26.0.0',
    tableSha256: first.result.table.sha256, entries: 'hash' });
  assert.match(record.basis.entries, /^[0-9a-f]{64}$/);
  assert.deepEqual(record.reviews.map(review => [review.id, review.source, review.conclusion]),
    [['hit-lib@1.0.0', 'BUILTIN_TABLE', 'NOT_AFFECTED'], ['affected-lib@2.0.0', 'BUILTIN_TABLE', 'AFFECTED'], ['pure-js@1.0.0', 'BUILTIN_TABLE', 'NOT_AFFECTED']]);
  assert.deepEqual(record.reviews[0], { id: 'hit-lib@1.0.0', name: 'hit-lib', version: '1.0.0', source: 'BUILTIN_TABLE', conclusion: 'NOT_AFFECTED',
    evaluation: 'hit-lib 无需适配\n第二行', analysisVersions: ['1.0.0'], analysisFrom: '6.0.0(20) Release', targetSdk: '26.0.0(26) Release' });
  const written = await readFile(layout.progressPath, 'utf8');
  await lookupThirdParty({ ...options, record: true });
  assert.equal(await readFile(layout.progressPath, 'utf8'), written);
  // A plain lookup reports the recorded hits and does not touch the file.
  const readonly = await lookupThirdParty(options);
  assert.equal(readonly.result.entries.find(entry => entry.name === 'hit-lib').conclusion, 'NOT_AFFECTED');
  assert.equal(await readFile(layout.progressPath, 'utf8'), written);
});

test('record-third-party-review stores scan conclusions beside the table hits', async t => {
  const { options, progress, root } = await task(t);
  const input = path.join(root, 'review.json'), write = value => writeFile(input, JSON.stringify(value)).then(() => input);
  const result = await recordThirdPartyReview({ ...options, input: await write({ reviews: [
    { id: 'open-lib@3.0.0', conclusion: 'NOT_AFFECTED', summary: '触发条件均不成立', evidence: [EVIDENCE] },
    { id: 'old-lib@0.9.0', conclusion: 'EVIDENCE_GAP', summary: '规则包缺失' }] }) });
  assert.deepEqual([result.counts.table, result.counts.scanned, result.counts.sourceScanPending, result.sourceScanPending], [3, 2, 1, ['rnoh-lib@1.0.0']]);
  const record = (await progress()).thirdPartyReview;
  assert.deepEqual(record.reviews.map(review => review.id), ['hit-lib@1.0.0', 'affected-lib@2.0.0', 'pure-js@1.0.0', 'old-lib@0.9.0', 'open-lib@3.0.0']);
  assert.deepEqual(record.reviews[4], { id: 'open-lib@3.0.0', name: 'open-lib', version: '3.0.0', source: 'SOURCE_SCAN', conclusion: 'NOT_AFFECTED',
    summary: '触发条件均不成立', evidence: [EVIDENCE], basis: { version: 2, target: '26.0.0', apiLevel: 26, from: '6.0.0(20) Release', scanTo: '26.0.0(26) Release',
      usageFingerprint: thirdPartyUsageFingerprint(INVENTORY[4].usage) } });
  // old-lib has no usage candidates recorded, so its review carries a null usage fingerprint.
  assert.deepEqual([record.reviews[3].conclusion, record.reviews[3].basis.usageFingerprint], ['EVIDENCE_GAP', null]);
  // A later record refreshes the table hits and keeps the scan reviews that are still current.
  const affected = await recordThirdPartyReview({ ...options, input: await write({ reviews: [{ id: 'open-lib@3.0.0', conclusion: 'AFFECTED',
    summary: '默认高度变化影响按钮', evidence: [EVIDENCE.replace(':2', ':1')], proposal: '由应用侧覆盖高度' }] }) });
  assert.equal(affected.counts.affected, 2);
  assert.deepEqual((await progress()).thirdPartyReview.reviews.slice(3).map(review => [review.id, review.conclusion]),
    [['old-lib@0.9.0', 'EVIDENCE_GAP'], ['open-lib@3.0.0', 'AFFECTED']]);
});

test('record-third-party-review rejects conclusions it cannot stand behind', async t => {
  const { options, root, layout } = await task(t);
  const input = path.join(root, 'review.json');
  const before = await readFile(layout.progressPath, 'utf8');
  const attempt = async (value, expected) => {
    await writeFile(input, JSON.stringify(value));
    await assert.rejects(recordThirdPartyReview({ ...options, input }), expected);
    // Nothing is written when any review in the input is rejected.
    assert.equal(await readFile(layout.progressPath, 'utf8'), before);
  };
  const open = { id: 'open-lib@3.0.0', conclusion: 'NOT_AFFECTED', summary: '触发条件均不成立', evidence: [EVIDENCE] };
  const one = review => ({ reviews: [review] });
  for (const id of ['hit-lib@1.0.0', 'closed-lib@1.0.0', 'binary-miss@1.0.0', 'unknown@1.0.0'])
    await attempt(one({ ...open, id }), /不能登记源码分析结论的库/);
  await attempt(one({ ...open, conclusion: 'NO_CHANGE' }), /conclusion 取值为 NOT_AFFECTED、AFFECTED、EVIDENCE_GAP/);
  await attempt(one({ ...open, evidence: [] }), /结论需要至少一条证据位置/);
  await attempt(one({ ...open, evidence: ['entry/src/main/ets/A.ets:1'] }), /证据位置不在该库目录内/);
  await attempt(one({ ...open, evidence: [`${LIB}/src/main/ets/missing.ets:1`] }), /证据文件不存在/);
  await attempt(one({ ...open, evidence: [`${LIB}/src/main/ets/a.ets`] }), /证据位置格式无法识别/);
  await attempt(one({ ...open, evidence: [`${LIB}/../../other/ets/a.ets:1`] }), /证据位置不在该库目录内/);
  await attempt(one({ ...open, evidence: 'text' }), /需要字符串数组/);
  await attempt(one({ ...open, conclusion: 'AFFECTED' }), /proposal（受影响时写明处理建议） 需要非空字符串/);
  await attempt(one({ ...open, proposal: 1 }), /proposal 需要字符串/);
  await attempt(one({ ...open, summary: ' ' }), /summary 需要非空字符串/);
  await attempt({ reviews: [open, open] }, /同一次输入里库重复出现/);
  await attempt(one({ ...open, extra: 1 }), /字段不允许在当前操作中修改/);
  await attempt({ reviews: [], other: true }, /字段不允许在当前操作中修改/);
  await attempt({ reviews: {} }, /reviews 需要数组/);
});

test('a changed target makes recorded scan reviews stale until they are recorded again', async t => {
  const { options, progress, root, layout } = await task(t);
  const input = path.join(root, 'review.json');
  await writeFile(input, JSON.stringify({ reviews: [{ id: 'open-lib@3.0.0', conclusion: 'NOT_AFFECTED', summary: '触发条件均不成立', evidence: [EVIDENCE] }] }));
  await recordThirdPartyReview({ ...options, input });
  assert.equal((await progress()).thirdPartyReview.reviews.length, 4);
  // The registered target moves to API 20, for which no analysis set exists.
  await writeFile(layout.progressPath, JSON.stringify({ ...await progress(), versions: { target: '6.0.0(20)' } }));
  const lookup = await lookupThirdParty(options);
  assert.deepEqual(lookup.result.stale, ['open-lib@3.0.0']);
  assert.match(lookup.result.notice, /不再沿用/);
  assert.equal(lookup.result.entries.find(entry => entry.name === 'hit-lib').match, 'SDK_MISMATCH');
  assert.equal(lookup.result.counts.table, 0);
  // The file still holds the old review until the model records again.
  assert.equal((await progress()).thirdPartyReview.reviews.length, 4);
  const recorded = await lookupThirdParty({ ...options, record: true });
  assert.equal(recorded.result.recorded, true);
  assert.deepEqual((await progress()).thirdPartyReview.reviews, []);
});

test('lookup needs a registered target and reports a missing inventory', async t => {
  const unregistered = await task(t, { target: '' });
  await assert.rejects(lookupThirdParty(unregistered.options), error => error.code === 'THIRD_PARTY_TARGET_UNRESOLVED' && /record-versions/.test(error.message));
  await assert.rejects(recordThirdPartyReview({ ...unregistered.options, input: unregistered.options.taskFile }), /record-versions/);
  const imported = await task(t, { withInventory: false });
  const { result } = await lookupThirdParty(imported.options);
  assert.equal(result.status, 'NO_INVENTORY');
  assert.equal(result.recorded, false);
  assert.equal(result.entries.length, 0);
  assert.equal(typeof result.projectKey, 'string');
  await assert.rejects(recordThirdPartyReview({ ...imported.options, input: imported.options.taskFile }), /没有三方库清单/);
});

test('the CSV tool exposes the lookup and guards its arguments', async t => {
  const { root, options } = await task(t);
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
  await assert.rejects(csvTool(['record-third-party-review', '--task', options.taskFile, '--project', root, '--mode', 'upgrade']), /Missing required argument --input/);
});
