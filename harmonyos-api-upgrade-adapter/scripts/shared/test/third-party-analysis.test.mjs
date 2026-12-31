import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';
import { loadThirdPartyAnalysis, matchThirdPartyAnalysis, parseThirdPartyDataset } from '../platform/third-party-analysis.mjs';
import { resolveThirdPartyEntries, thirdPartyReviewValue } from '../platform/third-party-reviews.mjs';
import { THIRD_PARTY_ALL_SCOPE } from '../format/third-party-results.mjs';
import { loadThirdPartyTable } from '../../knowledge/third-party-source.mjs';
import { landAnalysis } from './helpers/analysis-fixture.mjs';

const scope = { from: '5.0.0(12) Release', target: '26.0.0(26) Release' };
const impact = { changedInSdk: '5.1.0(18) Release', changeIds: ['337'], impact: '动画变化', suggestion: '调整时机。' };
function fixture() {
  return { schemaVersion: 3, fromSdk: { version: scope.from, apiLevel: 12 }, targetSdk: { version: scope.target, apiLevel: 26 },
    packages: { lib: { category: 'arkts-native-sysapi', assessments: [
      { versions: ['1.0.0'], impacts: [{ ...impact, changedInSdk: scope.target, impact: '正式版变化' }, impact] },
      { versions: ['1.1.0'], impacts: [impact] }, { versions: ['1.2.0'], reason: '未调用相关接口。' },
    ] } } };
}
const parse = data => parseThirdPartyDataset(Buffer.from(JSON.stringify(data)));

test('root v3 file is required and hashed', async t => {
  const root = await landAnalysis(t, []);
  const file = path.join(root, 'analysis.json');
  const analysis = await loadThirdPartyAnalysis(root);
  assert.equal(analysis.dataset.table.sha256, sha256(await readFile(file)));
  assert.equal(matchThirdPartyAnalysis(analysis, 'lib', '1.2.0', scope).status, 'LIB_NOT_FOUND');
  await writeFile(file, JSON.stringify({ schemaVersion: 1, rows: [] }));
  await assert.rejects(loadThirdPartyAnalysis(root), /仅支持 schemaVersion 3/);
  await assert.rejects(loadThirdPartyAnalysis(path.join(root, 'missing')), { code: 'ENOENT' });
});

test('knowledge lookup accepts only the shared analysis document with one complete v3 JSON table', async t => {
  const previousOffline = process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
  process.env.HARMONYOS_KNOWLEDGE_OFFLINE = '0';
  t.after(() => {
    if (previousOffline === undefined) delete process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
    else process.env.HARMONYOS_KNOWLEDGE_OFFLINE = previousOffline;
  });
  const name = 'kms-rag/harmonyos-api-adapter/analysis#0';
  const local = await loadThirdPartyAnalysis();
  const content = '```json\n' + await readFile(path.join(local.root, 'analysis.json'), 'utf8') + '```';
  const lookup = (documents, parents = [name]) => loadThirdPartyTable(async operation => {
    if (operation === 'search') return parents.map(parent => ({ parent }));
    return documents;
  });
  const title = '三方库升级影响评估表';
  const remote = await lookup([{ name, title, content }]);
  assert.equal(remote.tableIdentifier, name);
  assert.equal(remote.root, null);
  assert.deepEqual(remote.dataset.byName, local.dataset.byName);
  const result = await lookup([{ name, title, content: '\uFEFF' + content.replaceAll('\n', '\r\n') }]);
  assert.deepEqual(result.dataset.table, remote.dataset.table);
  assert.equal(matchThirdPartyAnalysis(result, '@ohos/axios', '2.2.15', scope).status, 'HIT');
  // An interval neither table covers is reported against the table actually consulted.
  const beyond = { from: scope.from, target: '27.0.0(27) Release' };
  assert.equal(matchThirdPartyAnalysis(result, 'dayjs', '1.11.13', beyond).row.reason, undefined);
  assert.match(matchThirdPartyAnalysis(result, 'dayjs', '1.11.13', scope).row.reason, /constructor.name/);
  assert.match(matchThirdPartyAnalysis(result, '@ohos/axios', '2.2.15', beyond).row.coverageNotice, /^知识库评估表未完整覆盖 26\.0\.0\(26\) Release → 27\.0\.0\(27\) Release，需自行确认。$/);
  assert.match(matchThirdPartyAnalysis(local, '@ohos/axios', '2.2.15', beyond).row.coverageNotice, /^内置分析表未完整覆盖 /);
  const fallback = async (pending, reason) => {
    const analysis = await pending;
    assert.equal(analysis.fallbackReason, reason);
    assert.equal(analysis.tableIdentifier, undefined);
    assert.deepEqual(analysis.dataset.table, local.dataset.table);
  };
  await fallback(lookup([], []), 'DOCUMENT_NOT_FOUND');
  await fallback(lookup([], [name, name.replace('#0', '#1')]), 'AMBIGUOUS_DOCUMENT');
  await fallback(lookup([{ name: name + 'x', title, content }]), 'DOCUMENT_MISMATCH');
  await fallback(lookup([{ name, content }]), 'DOCUMENT_MISMATCH');
  await fallback(lookup([{ name, title: title + ' 26', content }]), 'DOCUMENT_MISMATCH');
  // A document without a complete v3 table is unusable; a legacy v2 table is rejected like any other.
  const legacy = { schemaVersion: 2, targetSdk: local.dataset.targetSdk, packages: {} };
  for (const body of [content.slice(0, -3), content + '\n' + content, '```json\n{}\n```', '```json\n{\n```',
    '```json\n' + JSON.stringify(legacy) + '\n```'])
    await fallback(lookup([{ name, title, content: body }]), 'INVALID_JSON_TABLE');
  await fallback(loadThirdPartyTable(async () => { throw new Error('offline'); }), 'KNOWLEDGE_ERROR');
});

test('rejects legacy data, malformed records, ambiguous versions and out-of-range impacts', () => {
  for (const patch of [
    data => { data.schemaVersion = 1; }, data => { data.schemaVersion = 2; },
    data => { data.fromSdk = data.targetSdk; }, data => { data.targetSdk.apiLevel = 20; },
    data => { data.fromSdk.version = '12'; }, data => { data.packages = []; },
    data => { data.packages.lib.assessments[0].reason = '冲突'; },
    data => { data.packages.lib.assessments[2].reason = ' '; },
    data => { data.packages.lib.assessments[2].reason = 123; },
    data => { data.packages.lib.assessments = { '1.0.0': { impacts: [] } }; },
    data => { data.packages.lib.assessments[0].versions = ['latest']; },
    data => { data.packages.lib.assessments[0].versions = []; },
    data => { data.packages.lib.assessments[2].versions.push('1.0.0'); },
    data => { data.packages.lib.assessments[2].versions.push('1.2.0'); },
    data => { data.packages.lib.assessments[0].impacts = []; },
    data => { data.packages.lib.assessments[0].impacts[0].changeIds = []; },
    data => { data.packages.lib.assessments[0].impacts[0].suggestion = ' '; },
    data => { data.packages.lib.assessments[0].impacts[0] = { changedInSdk: scope.target, evaluation: '旧意见' }; },
    data => { data.packages.lib.assessments[0] = { affected: false, evaluation: '旧表' }; },
    data => { data.packages.lib.assessments[0] = {}; },
    data => { data.packages.lib.assessments[0].impacts.push(impact); },
    ...[scope.from, '27.0.0(27) Release', '18'].map(changedInSdk => data => {
      data.packages.lib.assessments[0].impacts.push({ ...impact, changedInSdk });
    }),
    data => { data.packages.lib.assessments[0].impacts.push({ ...impact, impact: ' ' }); },
  ]) {
    const data = fixture();
    patch(data);
    assert.throws(() => parse(data), { code: 'THIRD_PARTY_ANALYSIS_INVALID' });
  }
});

test('filters (from, target] including channel boundaries and only suggests fully covered upgrades', () => {
  const analysis = { dataset: parse(fixture()) };
  const find = (from, target, version = '1.0.0') => matchThirdPartyAnalysis(analysis, 'lib', version, { from, target });
  assert.deepEqual(find('12', '26').row.impacts.map(item => item.impact), ['动画变化', '正式版变化']);
  assert.equal(find('12', '18').row.affected, true);
  assert.equal(find('18', '24').row.affected, false);
  assert.equal(find('26.0.0(26) Beta2', '26').row.impacts[0].impact, '正式版变化');
  const beta1 = '26.0.0(26) Beta1', beta2 = '26.0.0(26) Beta2';
  for (const [from, target] of [['20', beta1], ['20', beta2], [beta1, beta2]]) {
    const { row } = find(from, target);
    assert.equal(row.coverageStatus, 'FULL');
    assert.equal(row.coverageNotice, '');
    assert.equal(row.affected, false);
  }
  assert.equal(find('20', beta2, '0.9.0').upgradeHint.version, '1.0.0');
  assert.equal(find('20', '26').upgradeHint.version, '1.1.0');
  assert.equal(find('12', '26').upgradeHint.version, '1.2.0');
  assert.equal(find('12', '26', '1.0.1').upgradeHint.version, '1.2.0');
  assert.equal(find('20', '27.0.0(27) Release', '1.0.1').upgradeHint, undefined);
  assert.equal(find('18', '18').status, 'SDK_MISMATCH');
  assert.equal(find(null, '26').status, 'SDK_MISMATCH');
});

test('a Beta2 table covers earlier betas and stops at the exact channel number', () => {
  const data = fixture();
  const sdk = channel => `26.0.0(26) ${channel}`;
  data.targetSdk.version = sdk('Beta2');
  data.packages.lib.assessments[0].impacts = [
    { ...impact, changedInSdk: sdk('Beta1'), impact: '第一次变化' },
    { ...impact, changedInSdk: sdk('Beta2'), impact: '第二次变化' },
  ];
  const analysis = { dataset: parse(data) };
  const find = (from, channel) => matchThirdPartyAnalysis(analysis, 'lib', '1.0.0', { from, target: sdk(channel) });
  const early = find('20', 'Beta1').row;
  assert.equal(early.coverageStatus, 'FULL');
  assert.deepEqual(early.impacts.map(item => item.impact), ['第一次变化']);
  const next = find(sdk('Beta1'), 'Beta2').row;
  assert.equal(next.coverageStatus, 'FULL');
  assert.deepEqual(next.impacts.map(item => item.impact), ['第二次变化']);
  for (const channel of ['Beta3', 'Beta10', 'Release']) {
    const partial = find('20', channel);
    assert.equal(partial.row.coverageStatus, 'PARTIAL');
    assert.equal(partial.row.impacts.length, 2);
    assert.equal(partial.upgradeHint, undefined);
    const uncovered = find(sdk('Beta2'), channel).row;
    assert.equal(uncovered.coverageStatus, 'NONE');
    assert.equal(uncovered.affected, null);
  }
});

test('bundled analysis matches exact library versions and compares upgrade candidates numerically', async () => {
  const analysis = await loadThirdPartyAnalysis();
  for (const version of ['2.2.15', '2.2.9', '2.2.8']) {
    const match = matchThirdPartyAnalysis(analysis, '@ohos/axios', version, scope);
    assert.equal(match.status, 'HIT');
    assert.deepEqual(match.analysisVersions, [version]);
  }
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11', scope).status, 'HIT');
  const older = matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.10', scope);
  assert.equal(older.status, 'VERSION_MISMATCH');
  assert.deepEqual(older.upgradeHint, { version: '1.1.11', targetSdk: scope.target });
  assert.ok(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11-rc.2', scope).upgradeHint);
  for (const version of ['1.1.12', '1.1.11+build.7', 'file:./ffrt.har'])
    assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', version, scope).upgradeHint, undefined);
  assert.deepEqual(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.10', { ...scope, from: '5.0.0(12) Release' }).upgradeHint, older.upgradeHint);
  assert.equal(matchThirdPartyAnalysis(analysis, '@ppd/ffrt', '1.1.11', { ...scope, from: '5.0.0(12) Release' }).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'fflate', '0.8.3', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'fflate', '0.8.2', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, '@abner/dialog', '1.2.6', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, '@abner/dialog', '1.2.8', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/sax', '1.2.4', scope).status, 'VERSION_MISMATCH');
  assert.equal(matchThirdPartyAnalysis(analysis, 'opus', '0.0.0', scope).status, 'LIB_NOT_FOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, '@lengain/opusohos', '1.0.1', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'pako', '2.1.0', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, '@types/pako', '2.0.0', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'bugly', '0.7.2', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'bugly', '1.0.0', scope).status, 'VERSION_MISMATCH');
});

test('all bundled versions preserve their own impacts when recording a full-range review', async () => {
  const analysis = await loadThirdPartyAnalysis();
  const { packages, fromSdk, targetSdk } = JSON.parse(await readFile(path.join(analysis.root, 'analysis.json'), 'utf8'));
  const libs = Object.entries(packages).flatMap(([name, pkg]) =>
    pkg.assessments.flatMap(group => group.versions).map(version => ({ name, version, versionResolved: true })));
  const resolved = resolveThirdPartyEntries(analysis, { thirdPartyLibs: { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, libs } },
    { versions: { oldTarget: fromSdk.version, target: targetSdk.version } });
  const { reviews } = thirdPartyReviewValue(resolved);
  assert.equal(reviews.length, libs.length);
  for (const review of reviews) {
    const { impacts = [], reason } = packages[review.name].assessments.find(group => group.versions.includes(review.version));
    assert.equal(review.reason, reason);
    if (!impacts.length) assert.match(reason, /^(?:[^。]+。){2,3}$/u);
    assert.equal(review.coverageStatus, 'FULL');
    assert.deepEqual(review.impacts, impacts);
    assert.equal(review.conclusion, impacts.length ? 'AFFECTED' : 'NOT_AFFECTED');
    for (const item of impacts) assert.ok(review.evaluation.includes(item.impact));
  }
});

test('retains known impacts and reports missing coverage on either side of the table', () => {
  const analysis = { dataset: parse(fixture()) };
  const find = (from, target) => matchThirdPartyAnalysis(analysis, 'lib', '1.0.0', { from, target }).row;
  const partial = find('20', '27.0.0(27) Release');
  assert.equal(partial.coverageStatus, 'PARTIAL');
  assert.equal(partial.affected, true);
  assert.match(partial.evaluation, /正式版变化.*\n适配建议：调整时机。\n.*27\.0\.0/);
  assert.equal(find('26', '27.0.0(27) Release').coverageStatus, 'NONE');
  assert.equal(find('26', '27.0.0(27) Release').affected, null);
  assert.equal(find('4.1.0(11) Release', '13').affected, null);
});

test('a scan supplies the release channel when the project only specifies the platform', () => {
  const analysis = { dataset: parse(fixture()) };
  const scan = { versionResolution: { scanFromSdkVersion: '26.0.0(26) Beta2', scanToSdkVersion: scope.target },
    thirdPartyLibs: { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, libs: [{ name: 'lib', version: '1.0.0', versionResolved: true }] } };
  const lookup = oldTarget => resolveThirdPartyEntries(analysis, scan, { versions: { oldTarget, target: '26' } });
  assert.equal(lookup('26.0.0').entries[0].table.impacts.length, 1);
  assert.throws(() => lookup('26.0.0(26) Beta1'), { code: 'THIRD_PARTY_SCAN_RANGE_MISMATCH' });
  assert.throws(() => lookup('26.1.0(26)'), { code: 'THIRD_PARTY_SCAN_RANGE_MISMATCH' });
});

test('two-part releases match exactly and only suggest other two-part releases', () => {
  const data = fixture();
  data.packages.lib.assessments = [
    { versions: ['1.15', '1.14', '1.10', '1.13.1', '2.0.0'], reason: '未涉及相关接口。' },
    { versions: ['1.13'], impacts: [impact] },
  ];
  const analysis = { dataset: parse(data) };
  const find = version => matchThirdPartyAnalysis(analysis, 'lib', version, scope);
  assert.equal(find('1.13').row.affected, true);
  assert.equal(find('1.13').upgradeHint.version, '1.14');
  assert.equal(find('1.9').upgradeHint.version, '1.10');
  assert.equal(find('1.15-beta.1').upgradeHint.version, '1.15');
  assert.equal(find('1.15').row.affected, false);
  assert.equal(find('1.15.0').status, 'VERSION_MISMATCH');
  assert.equal(find('1.16').upgradeHint, undefined);
  assert.equal(find('1.13.2').upgradeHint.version, '2.0.0');
});
