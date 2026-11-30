import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stringifyCsv } from '../format/csv.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { canonicalHarmonyVersion, parseVersion } from '../platform/version.mjs';
import { THIRD_PARTY_ANALYSIS_COLUMNS, THIRD_PARTY_ANALYSIS_HEADERS, loadThirdPartyAnalysis, matchThirdPartyAnalysis } from '../platform/third-party-analysis.mjs';

const HEADERS = ['SDK名称', '计数', '是否扫描', '是否受升级影响', '评估意见', '备注'];
const row = (name, count, scanned, affected, evaluation = '', remarks = '') =>
  Object.fromEntries(HEADERS.map((header, column) => [header, [name, String(count), scanned, affected, evaluation, remarks][column]]));
const A = row('@ohos/a', 12, '是', '否', 'a 无需适配'), B = row('@ohos/b', 7, '是', '是', 'b 一处需改');
const KNOWN = row('closed', 5, '否', '是', '仅初步判断', '非开源'), DESCRIPTION = row('described', 4, '否', '', '腾讯质量监控SDK', '非开源');
const BARE = row('bare', 1, '', '', '', ''), ALIAS_ROW = row('alias-row', 3, '是', '否', '', '同@ohos/a');
const VERSIONS = { schemaVersion: 1, checkedAt: '2026-11-25', registries: { ohpm: 'https://ohpm.example', npm: 'https://npm.example' },
  packages: { '@ohos/a': { ohpm: '1.0.0' }, '@ohos/b': { ohpm: '2.0.0', npm: '2.0.1' }, 'alias-row': { npm: '0.0.1' } } };

async function land(rows, { target = '26.0.0(26)', directory, aliases, versions = VERSIONS, patch } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-analysis-'));
  await writeDataset(root, rows, { target, directory, aliases, patch });
  if (versions) await writeFile(path.join(root, 'versions.json'), `${JSON.stringify(versions, null, 2)}\n`);
  return root;
}

async function writeDataset(root, rows, { target = '26.0.0(26)', directory, aliases, patch } = {}) {
  const dir = path.join(root, directory ?? parseVersion(target).platformVersion);
  await mkdir(dir, { recursive: true });
  const csv = Buffer.from(stringifyCsv(HEADERS, rows), 'utf8');
  await writeFile(path.join(dir, 'analysis.csv'), csv);
  const index = { schemaVersion: 1,
    source: { title: '三方库表', url: 'https://example.doc/sheet/1', exportedAt: '2026-11-25', sha256: 'b'.repeat(64) },
    table: { path: 'analysis.csv', sha256: sha256(csv), rows: rows.length, columns: { ...THIRD_PARTY_ANALYSIS_COLUMNS } },
    targetSdk: { version: canonicalHarmonyVersion(target), apiLevel: parseVersion(target).apiLevel },
    ...(aliases ? { aliases } : {}) };
  await writeFile(path.join(dir, 'index.json'), `${JSON.stringify(patch ? patch(index, csv) : index, null, 2)}\n`);
}

async function temporary(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-analysis-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const statusOf = (analysis, name, version, apiLevel = 26) =>
  matchThirdPartyAnalysis(analysis, name, version, { apiLevel }).status;

test('legacy registry versions and aliases are advisory', async t => {
  const analysis = await loadThirdPartyAnalysis(await land([A, B, KNOWN, DESCRIPTION, BARE, ALIAS_ROW],
    { aliases: { 'alias-row': '@ohos/a', 'alias-only': '@ohos/b' } }));
  t.after(() => rm(analysis.root, { recursive: true, force: true }));
  const [dataset] = analysis.datasets;
  assert.equal(dataset.name, '26.0.0');
  assert.equal(dataset.dir, path.join(analysis.root, '26.0.0'));
  assert.deepEqual(dataset.rows.map(item => item.analyzed), [true, true, false, false, false, true]);
  assert.deepEqual(dataset.rows.map(item => item.versions), [['1.0.0'], ['2.0.0', '2.0.1'], [], [], [], ['0.0.1']]);
  assert.equal(statusOf(analysis, '@ohos/a', '1.0.0'), 'ANALYSIS_UNBOUND');
  assert.equal(statusOf(analysis, '@ohos/b', '2.0.1'), 'ANALYSIS_UNBOUND');
  assert.equal(statusOf(analysis, '@ohos/a', '1.0.0', 20), 'SDK_MISMATCH');
  assert.equal(statusOf(analysis, 'closed', '1.0.0'), 'TABLE_UNANALYZED');
  assert.equal(statusOf(analysis, 'described', '1.0.0'), 'TABLE_UNANALYZED');
  assert.equal(statusOf(analysis, '@ohos/unknown', '1.0.0'), 'LIB_NOT_FOUND');
  const alias = matchThirdPartyAnalysis(analysis, 'alias-row', '0.0.1', { apiLevel: 26 });
  assert.equal(alias.status, 'ANALYSIS_UNBOUND');
  assert.equal(alias.row.name, '@ohos/a');
});

test('the target SDK selects the analysis set', async t => {
  const root = await temporary(t);
  await writeDataset(root, [A, B, row('@ohos/both', 1, '是', '否', '26 的结论')]);
  await writeDataset(root, [row('@ohos/both', 1, '是', '是', '20 的结论'), row('@ohos/old', 1, '是', '否', '仅在 20 分析集'), row('@ohos/none', 1, '否', '', '', '')],
    { target: '6.0.0(20)' });
  const analysis = await loadThirdPartyAnalysis(root);
  assert.deepEqual(analysis.datasets.map(dataset => dataset.name), ['26.0.0', '6.0.0']);
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/both', '1.0.0', { apiLevel: 20 }).row.evaluation, '20 的结论');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/both', '1.0.0', { apiLevel: 26 }).row.evaluation, '26 的结论');
  // Only the 26 set is analyzed for it, so a task targeting API 20 must not reuse that conclusion.
  assert.equal(statusOf(analysis, '@ohos/a', '1.0.0', 20), 'SDK_MISMATCH');
  assert.equal(statusOf(analysis, '@ohos/old', '1.0.0', 26), 'SDK_MISMATCH');
  assert.equal(statusOf(analysis, '@ohos/none', '1.0.0', 26), 'TABLE_UNANALYZED');
  assert.equal(statusOf(analysis, '@ohos/unknown', '1.0.0', 20), 'LIB_NOT_FOUND');
});

test('a broken analysis set fails loudly', async t => {
  const cases = [
    ['hash mismatch', { patch: index => ({ ...index, table: { ...index.table, sha256: '0'.repeat(64) } }) }, /哈希不一致/],
    ['changed header', { patch: index => ({ ...index, table: { ...index.table, columns: { ...index.table.columns, name: '名称' } } }) }, /表头与列映射不一致/],
    ['duplicate header', { patch: index => ({ ...index, table: { ...index.table, columns: { ...index.table.columns, scanned: index.table.columns.name } } }) }, /重复表头/],
    ['row count', { patch: index => ({ ...index, table: { ...index.table, rows: index.table.rows + 1 } }) }, /行数与索引登记不一致/],
    ['source', { patch: index => ({ ...index, source: { ...index.source, exportedAt: '' } }) }, /来源信息不完整/],
    ['target', { patch: index => ({ ...index, targetSdk: { ...index.targetSdk, apiLevel: 20 } }) }, /目标 SDK 与目录名或 API 级不一致/],
    ['unsafe path', { patch: index => ({ ...index, table: { ...index.table, path: path.join('..', 'outside.csv') } }) }, /必须是目录内的相对路径/],
    ['schema', { patch: index => ({ ...index, schemaVersion: 2 }) }, /索引版本不受支持/],
    ['rows', { rows: [row('a', 1, 'yes', '', 'x')], patch: null }, /取值无法识别：yes/],
    ['duplicates', { rows: [row('a', 1, '是', '否', 'x'), row('a', 2, '否', '', '', '')] }, /库名重复：a/],
    ['empty name', { rows: [row('', 1, '', '', '')] }, /第 2 行库名为空/],
    ['alias target', { rows: [A, B, KNOWN, ALIAS_ROW], aliases: { 'alias-row': '@ohos/a', x: 'missing' } }, /别名 x 指向的行不存在或没有评估意见/],
    ['alias with evaluation', { rows: [A, B, KNOWN, ALIAS_ROW], aliases: { 'alias-row': '@ohos/a', '@ohos/b': '@ohos/a' } }, /别名 @ohos\/b 自身已有评估意见/],
    ['alias to itself', { rows: [A, B, KNOWN, ALIAS_ROW], aliases: { 'alias-row': '@ohos/a', '@ohos/a': '@ohos/a' } }, /别名登记无效/],
    ['versions entry', { versions: { ...VERSIONS, packages: { '@ohos/a': { version: '1.0.0' } } } }, /条目无效：@ohos\/a/],
    ['versions registry', { versions: { ...VERSIONS, packages: { '@ohos/a': { github: '1.0.0' } } } }, /条目无效：@ohos\/a/],
    ['versions value', { versions: { ...VERSIONS, packages: { '@ohos/a': { ohpm: 'latest' } } } }, /条目无效：@ohos\/a/],
    ['versions shape', { versions: { schemaVersion: 1, checkedAt: '2026-11-25', packages: {} } }, /格式无效/],
    ['versions registries', { versions: { ...VERSIONS, registries: {} } }, /没有登记仓库地址/],
  ];
  for (const [label, options, expected] of cases) {
    const root = await land(options.rows ?? [A, B, KNOWN], { ...options, patch: options.patch ?? undefined });
    await assert.rejects(loadThirdPartyAnalysis(root), error => error.code === 'THIRD_PARTY_ANALYSIS_INVALID' && expected.test(error.message), label);
    await rm(root, { recursive: true, force: true });
  }
  const missing = await loadThirdPartyAnalysis(path.join(os.tmpdir(), 'third-party-analysis-absent'));
  assert.deepEqual(missing.datasets, []);
  assert.equal(missing.versions, null);
  assert.equal(missing.lookup('@ohos/a'), null);
});

test('bundled analysis matches documented versions at the target SDK regardless of the starting SDK', async () => {
  const analysis = await loadThirdPartyAnalysis();
  const [dataset] = analysis.datasets;
  assert.equal(dataset.targetSdk.apiLevel, 26);
  assert.equal(dataset.rows.length, 142);
  assert.deepEqual(Object.values(dataset.columns), [...THIRD_PARTY_ANALYSIS_HEADERS, '分析版本']);
  assert.equal(dataset.rows.filter(row => row.binding).length, 125);
  assert.ok(dataset.rows.every(item => item.scanned === true));
  assert.equal(analysis.versions.packages.size, 141);
  assert.ok([...analysis.versions.packages.keys()].every(name => dataset.byName.has(name)));
  const scope = { apiLevel: 26, target: '26.0.0(26) Release' };
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11', scope).status, 'HIT');
  const older = matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.10', scope);
  assert.equal(older.status, 'VERSION_MISMATCH');
  assert.deepEqual(older.upgradeHint, { version: '1.1.11', targetSdk: scope.target });
  assert.ok(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11-rc.2', scope).upgradeHint);
  for (const version of ['1.1.12', '1.1.11+build.7', 'file:./ffrt.har'])
    assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', version, scope).upgradeHint, undefined);
  assert.deepEqual(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.10', { ...scope, from: '5.0.0(12) Release' }).upgradeHint, older.upgradeHint);
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11', { ...scope, from: '5.0.0(12) Release' }).status, 'HIT');
  const beta = { ...scope, target: '26.0.0(26) Beta1' };
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11', beta).status, 'SDK_MISMATCH');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.10', beta).upgradeHint, undefined);
  assert.equal(matchThirdPartyAnalysis(analysis, 'fflate', '0.8.3', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'fflate', '0.8.2', scope).status, 'VERSION_MISMATCH');
  assert.equal(matchThirdPartyAnalysis(analysis, '@abner/dialog', '1.2.6', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, '@abner/dialog', '1.2.8', scope).status, 'VERSION_MISMATCH');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/sax', '1.2.4', scope).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, 'opus', '0.0.0', scope).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, 'pako', '2.1.0', scope).status, 'ANALYSIS_UNBOUND');
  assert.equal(statusOf(analysis, '@types/pako', '2.0.0'), 'ANALYSIS_UNBOUND');
  assert.equal(statusOf(analysis, 'bugly', '1.0.0'), 'LIB_NOT_FOUND');
});
