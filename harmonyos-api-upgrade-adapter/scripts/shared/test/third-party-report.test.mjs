import test from 'node:test';
import assert from 'node:assert/strict';
import { element, elements, sectionBody, texts } from './helpers/report-html.mjs';
import { mkdtemp, mkdir, writeFile, readFile, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { initTask, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { readScanReportEvidence } from '../platform/scan-report-evidence.mjs';
import { stringifyCsv, parseCsv, UPGRADE_HEADERS, DEPRECATED_HEADERS } from '../format/csv.mjs';
import { attachThirdPartyReviews, checkThirdPartyResultColumns, formatThirdPartyResults,
  THIRD_PARTY_ALL_SCOPE, thirdPartyEvaluationText } from '../format/third-party-results.mjs';
import { loadThirdPartyAnalysis } from '../platform/third-party-analysis.mjs';
import { currentThirdPartyReviews, resolveThirdPartyEntries, thirdPartyReviewValue } from '../platform/third-party-reviews.mjs';
import { relatedChanges } from '../../report/third-party-impact.mjs';
import { scanScript } from '../../report/scan-controls.mjs';
import { renderReport } from '../../report/render.mjs';
import { main as csvTool } from '../../csv/cli.mjs';
import { lookupThirdParty } from '../../csv/third-party.mjs';
import { detectThirdPartyLibs } from '../../scanner/third-party/libs.mjs';
import { analysisRow, landAnalysis } from './helpers/analysis-fixture.mjs';

const row = { 'Code Location': 'entry/src/A.ets:1', Title: '标题', 'Changed in SDK': '26.0.0(26) Release', 'Rule ID': 'CH1',
  Language: 'ArkTS', 'Change Type': 'Behavior Change' };

async function report(t, mode, thirdPartyLibs, { progressValue = null, lookupAnalysis, callMcp, kmp } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'third-party-report-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'build-profile.json5'), '{modules:[]}');
  const scanInventory = typeof thirdPartyLibs === 'function' ? await thirdPartyLibs(root) : thirdPartyLibs;
  if (scanInventory?.schemaVersion === 5) scanInventory.libs = scanInventory.libs.map(lib => ({
    dependencyType: 'DIRECT', declaredNames: [lib.name], parents: [], gaps: [], depTypes: ['Dependencies'], ...lib,
  }));
  const task = await initTask(root, { projects: [root], mode });
  const layout = await beginTaskScan(task.taskFile, { projectPath: root, mode });
  await mkdir(path.dirname(layout.workRawCsv), { recursive: true });
  await mkdir(layout.scannerDirectory, { recursive: true });
  await writeFile(layout.workRawCsv, stringifyCsv(mode === 'upgrade' ? UPGRADE_HEADERS : DEPRECATED_HEADERS, []));
  await writeFile(layout.scanJson, JSON.stringify({ mode, batchId: layout.batchId, findings: [], kmp,
    ...(scanInventory ? { thirdPartyLibs: scanInventory } : {}) }));
  await completeTaskScan(task.taskFile, layout.batchId);
  await writeFile(layout.progressPath, JSON.stringify(progressValue ?? { groups: [], decisions: {}, delivery: {},
    versions: { oldTarget: '20', target: '26', compatible: '20' } }));
  const result = await renderReport({ taskFile: task.taskFile, mode }, {
    thirdPartyAnalysis: lookupAnalysis, callMcp: callMcp ?? (async () => { throw new Error('offline'); }),
  });
  const html = await readFile(result.output, 'utf8');
  const tail = mode === 'upgrade' && scanInventory ? sectionBody(html, 'third-party-libs') : '';
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  return { root, result, html, tail, progress, layout, csvOptions: ['verify', '--task', task.taskFile, '--project', root, '--mode', mode] };
}

const dependencyRows = tail => tail.match(/<tr id="dependency-\d+-lib-\d+"[^>]*>[\s\S]*?<\/tr><tr class="dependency-notes">[\s\S]*?<\/tr>/g) ?? [];

const inventory = {
  schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'COMPLETE', libCount: 4, excludedCount: 2, localModuleCount: 5, overrideCount: 1,
  fingerprint: 'a'.repeat(64),
  gaps: ['lib-gone@1.0.0 未安装（ohpm store 无此条目），需先执行 ohpm install 后重新扫描'],
  libs: [
    { name: '@ohos/lottie', version: '2.0.0', specifier: '^2.0.0', form: 'SOURCE', modules: ['entry'],
      readStatus: 'OK', targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 }, analysisState: 'ANALYSIS_ELIGIBLE' },
    { name: 'lib-native', version: '1.0.0', specifier: '^1.0.0', form: 'BINARY', modules: ['app', 'common_base'],
      readStatus: 'OK', targetApiLevel: 18, apiVersions: { minAPIVersion: 12, targetAPIVersion: 50100018 }, analysisState: 'LISTED_ONLY' },
    { name: 'lib-local', version: 'file:../folder', specifier: 'file:../folder', form: 'LOCAL_MODULE', modules: ['entry'],
      readStatus: 'SOURCE_OUTSIDE_PROJECT', analysisState: 'ANALYSIS_ELIGIBLE' },
    { name: 'lib-gone', version: '1.0.0', specifier: '^1.0.0', form: 'BINARY', modules: ['entry'],
      readStatus: 'NOT_INSTALLED', analysisState: 'LISTED_ONLY' },
  ],
};

test('evaluation text drops Markdown escapes and padded blank lines for display only', () => {
  assert.equal(thirdPartyEvaluationText('ohos.permission.READ\\_IMAGEVIDEO\r\n\r\n\r\n\r\n变更前：仅本地。  \n\n'),
    'ohos.permission.READ_IMAGEVIDEO\n\n变更前：仅本地。');
  // Backslashes that belong to the text, such as a Windows path, stay as written.
  assert.equal(thirdPartyEvaluationText('D:\\SDK\\tools'), 'D:\\SDK\\tools');
  assert.equal(thirdPartyEvaluationText(null), '');
});

test('SDK labels use package names even without registered reviews or resolved versions', async t => {
  const libs = ['2.2.15', '2.2.2', '2.1.0', ''].map(version => ({ name: '@ohos/axios', version, versionResolved: Boolean(version) }));
  const { tail } = await report(t, 'upgrade', { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE,
    status: 'COMPLETE', fingerprint: 'a'.repeat(64), libs });
  const rows = dependencyRows(tail);
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.equal(element(row, 'td', { 'data-label': 'SDK标签' }).text, 'ArkTS / 原生系统 API');
    const version = element(row, 'td', { 'data-label': 'SDK版本' }).text;
    assert.equal(element(row, 'td', { 'data-label': '评估结论' }).text, version === '2.2.15' ? '不受影响' : '需自行确认');
  }
});

test('direct dependencies share one knowledge lookup and report only the fenced JSON data', async t => {
  const previousOffline = process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
  process.env.HARMONYOS_KNOWLEDGE_OFFLINE = '0';
  t.after(() => {
    if (previousOffline === undefined) delete process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
    else process.env.HARMONYOS_KNOWLEDGE_OFFLINE = previousOffline;
  });
  const prefix = 'kms-rag/harmonyos-api-adapter/';
  const parent = prefix + 'third-party/analysis.md#7';
  // The shared document carries the same v3 shape as the bundled table.
  const data = { schemaVersion: 3, fromSdk: { version: '5.0.0(12) Release', apiLevel: 12 },
    targetSdk: { version: '26.0.0(26) Release', apiLevel: 26 },
    packages: { dayjs: { category: 'arkts-native-sysapi', assessments: [
      { versions: ['1.0.0'], impacts: [{ changedInSdk: '26.0.0(26) Release', changeIds: ['CH1'], impact: '远端评估原文', suggestion: '远端建议' }] }] } } };
  const content = ['# 无关标题', '正文说明', '```text', '{}', '```', '```json', JSON.stringify(data), '```', '末尾说明'].join('\r\n');
  const calls = [];
  const callMcp = async (operation, args) => {
    calls.push([operation, args]);
    if (operation === 'search') return [prefix + 'analysis-26.0.0#0', 'outside/analysis#0',
      prefix + 'old-analysis#0', parent, parent].map(parent => ({ parent, summary: '忽略搜索摘要' }));
    return [{ name: parent, title: '三方库升级影响评估表', content }];
  };
  const libs = [{ name: 'dayjs', version: '1.0.0', versionResolved: true },
    { name: '@ohos/axios', version: '2.2.15', versionResolved: true }];
  const direct = { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, libs, fingerprint: 'a'.repeat(64), gaps: [] };
  const { tail, progress, csvOptions } = await report(t, 'upgrade', direct, { callMcp });
  assert.deepEqual(calls, [['search', ['--query', '三方库升级影响评估表', '--scene-name', 'harmonyos-api-adapter']],
    ['get', [parent]]]);
  assert.equal(progress.thirdPartyReview.basis.tableIdentifier, parent);
  assert.equal(progress.thirdPartyReview.matches['@ohos/axios@2.2.15'], 'LIB_NOT_FOUND');
  // The fixture deliberately overrides the bundled pure-js-ts category.
  assert.ok(dependencyRows(tail).some(row => row.includes('dayjs') && row.includes('ArkTS / 原生系统 API')));
  assert.ok(dependencyRows(tail).some(row => row.includes('@ohos/axios') && row.includes('ArkTS / 原生系统 API') && row.includes('需自行确认')));
  assert.doesNotMatch(tail, /评估范围|内置|官网变更条目/);
  assert.match(tail, /1 个受影响，0 个不受影响，1 个需自行确认/);
  assert.ok(tail.includes('<h4>变更版本 26.0.0(26) Release</h4><p><strong>变更影响</strong>远端评估原文</p>'));
  assert.match(tail, /评估表暂无该库记录/);
  assert.doesNotMatch(JSON.stringify(progress) + tail, /无关标题|正文说明|末尾说明|忽略搜索摘要/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.rows[0]['分析来源'], '知识库评估表');
  assert.equal(csv.rows[0]['分析说明'], '[26.0.0(26) Release] 远端评估原文 | 适配建议：远端建议');
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  // The same document serves every target: an upgrade that stops before the impact stays a table hit.
  const other = await report(t, 'upgrade', direct, { callMcp,
    progressValue: { groups: [], decisions: {}, delivery: {}, versions: { oldTarget: '20', target: '24', compatible: '20' } } });
  assert.deepEqual(calls.slice(2), calls.slice(0, 2));
  assert.equal(other.progress.thirdPartyReview.basis.tableIdentifier, parent);
  assert.equal(other.progress.thirdPartyReview.matches['dayjs@1.0.0'], 'HIT');
  assert.match(other.tail, /0 个受影响，1 个不受影响，1 个需自行确认/);
  assert.doesNotMatch(other.tail, /远端评估原文/);
});

test('direct-dependency lookup delivers exact table conclusions, reasons and version hints in the upgrade report', async t => {
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('affected', '需要复核调用\\_甲\n\n\n\n补充说明  '),
    analysisRow('safe'),
    analysisRow('old'),
    analysisRow('unassessed'),
  ], { bindings: { affected: '1.0.0', safe: '1.0.0', old: '2.0.0' } }));
  const libs = [
    { name: 'affected', version: '1.0.0', modules: ['.', 'entry'], versionResolved: true },
    { name: 'safe', version: '1.0.0', versionResolved: true },
    { name: 'old', version: '1.0.0', versionResolved: true },
    { name: 'unassessed', version: '1.0.0', versionResolved: true },
    { name: 'unknown', version: '1.0.0', versionResolved: true, category: 'unrecognized' },
    { name: 'har', version: 'file:libs/sdk.har', versionResolved: false },
  ];
  const direct = { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'FALLBACK', libs, fingerprint: 'a'.repeat(64),
    gaps: ['未找到主工程的 ohpm lock，直接依赖根据工程模块的声明与锁文件核对', '. 的模块锁文件缺失或未提供解析记录，无法确认部分依赖版本'] };
  const { tail, progress, layout, csvOptions } = await report(t, 'upgrade', direct, {
    lookupAnalysis: analysis, progressValue: { groups: [], decisions: {}, delivery: {},
      versions: { oldTarget: '24', target: '26', compatible: '24' } },
  });
  assert.doesNotMatch(tail, /工程升级区间|评估范围|覆盖状态|传递依赖未评估|内置|dependency-group/);
  assert.match(tail, /<code>ohpm install<\/code> 后重新扫描/);
  assert.doesNotMatch(tail, /<h3 id="third-party-|aria-labelledby="third-party-\d+"/);
  const heading = element(tail, 'div', { class: 'section-heading' });
  assert.equal(element(heading.body, 'span', { class: 'caption' }).text, '直接及间接依赖共 6 条，1 个受影响，1 个不受影响，4 个需自行确认。');
  assert.deepEqual([...tail.matchAll(/<th scope="col">([^<]+)/g)].map(match => match[1]),
    ['SDK名称', 'SDK版本', 'SDK-Targetsdkversion', 'SDK标签', '来源模块', '评估结论', '原因与建议']);
  assert.deepEqual([...tail.matchAll(/<option value="(\w+)"/g)].map(match => match[1]),
    ['all', 'affected', 'safe', 'pending']);
  assert.match(tail, /SDK-Targetsdkversion<\/th>/);
  assert.match(tail, /评估结论<span class="dependency-filter".*<svg .*<select aria-label="筛选评估结论">/);
  assert.equal(tail.match(/<select[ >]/g).length, 1);
  assert.match(tail, /<summary>依赖清单缺口 · 1 条<\/summary>[\s\S]*工程根目录的模块锁文件缺失/);
  const rows = dependencyRows(tail);
  assert.deepEqual(new Set([...tail.matchAll(/<td data-label="评估结论">([^<]+)<\/td>/g)].map(match => match[1])),
    new Set(['受影响', '不受影响', '需自行确认']));
  assert.equal(rows.length, 6);
  assert.ok(rows.find(item => item.includes('<code>unknown</code>')).includes('<td data-label="SDK标签">/</td>'));
  for (const item of rows) assert.match(item, /<td data-label="原因与建议"><label class="dependency-reason"><input type="checkbox"/);
  assert.match(rows[0], /class="dep-affected".*<summary>2 个模块<\/summary>.*<li>工程根目录<\/li><li>entry<\/li>/);
  assert.ok(rows[0].includes('<h4>变更版本 26.0.0(26) Release</h4><p><strong>变更影响</strong>需要复核调用_甲\n\n补充说明</p>'));
  assert.ok(rows.find(item => item.includes('<code>old</code>')).includes('评估记录对应的库版本不同。缺少主工程安装锁'));
  assert.ok(rows.find(item => item.includes('<code>old</code>')).includes('2.0.0 版本在本次升级区间内无影响，可作为升级候选。'));
  assert.match(tail, /评估表暂无可用评估意见/);
  assert.match(tail, /评估表暂无该库记录/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.headers.length, 24);
  assert.ok(csv.rows.every(row => row['库targetAPI'] === ''));
  assert.deepEqual(csv.rows.map(row => [row['升级影响'], row['分析说明']]), [
    ['受影响', '[26.0.0(26) Release] 需要复核调用\\_甲 | 补充说明 | 适配建议：核对调用。'], ['不受影响', '本次升级区间内未发现影响该库版本的行为变更。'], ['需自行确认', '评估记录对应的库版本不同。缺少主工程安装锁，无法核对库 target API'],
    ['需自行确认', '评估表暂无可用评估意见。缺少主工程安装锁，无法核对库 target API'], ['需自行确认', '评估表暂无该库记录。缺少主工程安装锁，无法核对库 target API'],
    ['需自行确认', '锁文件未提供可用于查表的确切库版本'],
  ]);
  assert.equal(csv.rows.at(-1)['安装版本'], '版本待确认');
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  const changed = { ...progress.thirdPartyReview, matches: { ...progress.thirdPartyReview.matches, 'unknown@1.0.0': 'SDK_MISMATCH' } };
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: changed }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});

const scannedKmp = { status: 'SCANNED', scannedFileCount: 2, root: { module: ':composeApp', scannedFileCount: 2 } };

test('Compose filtering needs Kotlin scan or publication evidence and preserves raw evidence and rejects historical inventories', async () => {
  const bridge = { name: '@cpf-kmp-cmp/compose', type: 'localHar', version: 'file:libs/compose.har', composeBridgeEvidence: 'PACKAGE_NAME' };
  const registry = { name: bridge.name, type: 'remote', version: '1.9.2-1.3.0' };
  const raw = { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, libCount: 2, libs: [bridge, registry] };
  const project = async (kmp, mode = 'upgrade', thirdPartyLibs = raw) => (await readScanReportEvidence({
    participant: { attempts: [] }, mode, scanMetadata: { kmp, thirdPartyLibs },
  })).thirdPartyLibs;
  assert.deepEqual(await project({ status: 'FAILED', scannedFileCount: 0 }), raw);
  assert.deepEqual(await project({ status: 'NOT_SCANNED', kotlinJs: [{ path: 'app.js' }] }), raw);
  assert.equal(await project(scannedKmp, 'deprecated'), null);
  for (const legacy of [{ ...raw, schemaVersion: 4, scope: 'DIRECT_DEPENDENCIES' }, { ...raw, schemaVersion: 3, scope: undefined }]) {
    await assert.rejects(project(scannedKmp, 'upgrade', legacy), /重新扫描/);
    assert.equal(await project(scannedKmp, 'deprecated', legacy), null);
  }
  const projected = await project({ status: 'NOT_SCANNED', artifacts: [{ module: ':composeApp', path: 'entry/libkn.so', abi: 'arm64-v8a' }] });
  assert.deepEqual(projected.libs, [registry]);
  assert.equal(projected.libCount, 1);
  assert.deepEqual(raw.libs, [bridge, registry]);
  assert.equal(raw.libCount, 2);
});

test('a local KMP Compose HAR alone remains in lookup but leaves no pending upgrade rows in HTML or CSV', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('other')]));
  const { tail, progress, csvOptions } = await report(t, 'upgrade', async root => {
    const store = path.join(root, 'oh_modules', '.ohpm');
    await mkdir(store, { recursive: true });
    const modules = { entry: { dependencies: { '@cpf-kmp-cmp/compose': { version: 'file:entry/libs/compose.har' } } } };
    await writeFile(path.join(store, 'lock.json5'), JSON.stringify({ modules }));
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  }, { lookupAnalysis, kmp: scannedKmp });
  assert.match(tail, /直接及间接依赖共 0 条/);
  assert.doesNotMatch(tail, /@cpf-kmp-cmp|版本待确认 [1-9]|dep-pending/);
  assert.deepEqual(progress.thirdPartyReview.routes, { '@cpf-kmp-cmp/compose@file:entry/libs/compose.har': 'CONFIRM' });
  assert.deepEqual(parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8')).rows, []);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
});

test('only a confirmed KMP project hides the renamed bridge, preserving the other HAR and registry target checks', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('other')]));
  const inventoryFromLock = async root => {
    const dependencies = {}, packages = {};
    for (const [name, level] of [['compose', 24], ['ordinary', 27], ['current', 26], ['older', 18]]) {
      const local = name === 'compose' || name === 'ordinary';
      const version = local ? `file:libs/${name}.har` : '1.0.0';
      const storePath = path.join('oh_modules', '.ohpm', name + '@installed');
      const directory = path.join(storePath, 'oh_modules', name);
      const main = path.join(directory, 'src', 'main');
      dependencies[name] = { version, specifier: version };
      packages[`${name}@${version}`] = { storePath, dependencies: name === 'compose' ? {
        'libskikobridge.so': path.join(main, 'cpp', 'types', 'libskikobridge'),
        'libcompose_arkui_utils.so': path.join(main, 'cpp', 'types', 'libcompose_arkui_utils'),
      } : {} };
      await mkdir(path.join(root, main), { recursive: true });
      await writeFile(path.join(root, main, 'module.json'), JSON.stringify({ app: { targetAPIVersion: level } }));
      if (local) await writeFile(path.join(root, directory, 'oh-package.json5'), '{}');
    }
    await writeFile(path.join(root, 'oh_modules', '.ohpm', 'lock.json5'),
      JSON.stringify({ modules: { entry: { dependencies } }, packages }));
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  };
  const plain = await report(t, 'upgrade', inventoryFromLock, { lookupAnalysis });
  const kmp = { ...scannedKmp, status: 'PARTIAL' };
  const filtered = await report(t, 'upgrade', inventoryFromLock, { lookupAnalysis, kmp });
  const original = JSON.parse(await readFile(filtered.layout.scanJson, 'utf8')).thirdPartyLibs;
  assert.equal(original.libCount, 4);
  assert.equal(original.excludedCount, 0);
  assert.deepEqual(filtered.progress.thirdPartyReview, plain.progress.thirdPartyReview);
  assert.equal(filtered.progress.thirdPartyReview.targetChecks['compose@file:libs/compose.har'].targetApiLevel, 24);
  assert.match(plain.tail, /共 4 条/);
  assert.match(plain.tail, /<code>compose<\/code>/);
  assert.match(filtered.tail, /共 3 条.*2 个不受影响.*1 个需自行确认/);
  assert.doesNotMatch(filtered.tail, /<code>compose<\/code>|主工程安装锁与初始扫描不同/);
  const rows = async view => parseCsv(await readFile(view.progress.delivery.thirdPartyCsv, 'utf8')).rows;
  const shown = await rows(filtered);
  assert.deepEqual(shown, (await rows(plain)).filter(row => row['库名'] !== 'compose'));
  assert.deepEqual(shown.map(row => [row['库名'], row['库targetAPI'], row['覆盖分类'], row['升级影响']]), [
    ['current', '26', '达标', '不受影响'], ['older', '18', '低于目标', '需自行确认'], ['ordinary', '27', '达标', '不受影响'],
  ]);
  assert.equal((await csvTool(filtered.csvOptions)).reportSourceStatus, 'MATCH');
});

test('a fully unaffected project has a folded rationale and all three counts', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('safe')], { bindings: { safe: '1.0.0' } }));
  const libs = [{ name: 'safe', version: '1.0.0', versionResolved: true }];
  const { tail } = await report(t, 'upgrade', { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE,
    status: 'COMPLETE', libs, fingerprint: 'd'.repeat(64) }, { lookupAnalysis });
  assert.match(tail, /共 1 条，0 个受影响，1 个不受影响，0 个需自行确认/);
  assert.match(tail, /<label class="dependency-reason"><input type="checkbox".*<p>已核对实现。未发现相关变更。/);
  assert.doesNotMatch(tail, /dependency-group|内置/);
});

test('direct reports retain known impacts and flag the uncovered interval in HTML and CSV', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('known', '已知变化'), analysisRow('pending'),
  ], { bindings: { known: '1.0.0', pending: '1.0.0' } }));
  const libs = ['known', 'pending'].map(name => ({ name, version: '1.0.0', versionResolved: true }));
  const inventory = { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'COMPLETE', libs, fingerprint: 'b'.repeat(64) };
  const { tail, progress, csvOptions } = await report(t, 'upgrade', inventory, {
    lookupAnalysis, progressValue: { groups: [], decisions: {}, delivery: {},
      versions: { oldTarget: '20', target: '27.0.0(27) Release', compatible: '20' } },
  });
  assert.match(tail, /1 个受影响，0 个不受影响，1 个需自行确认/);
  assert.doesNotMatch(tail, /评估覆盖状态|内置/);
  for (const item of dependencyRows(tail)) assert.ok(item.includes('评估表未完整覆盖 26.0.0(26) Release → 27.0.0(27) Release'));
  assert.match(tail, /已知变化/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.deepEqual(csv.rows.map(row => row['升级影响']), ['受影响', '需自行确认']);
  assert.equal(csv.headers.length, 24);
  for (const row of csv.rows) {
    assert.ok(row['分析说明'].includes('26.0.0(26) Release → 27.0.0(27) Release'));
    assert.equal(row['后续建议'], '');
  }
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
});

test('hidden SDK range is still part of the delivery fingerprint with zero package hits', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, []));
  const libs = [{ name: 'unknown', version: '1.0.0', versionResolved: true }];
  const inventory = { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'COMPLETE', libs, fingerprint: 'c'.repeat(64) };
  const { tail, progress, layout, csvOptions } = await report(t, 'upgrade', inventory, {
    lookupAnalysis, progressValue: { groups: [], decisions: {}, delivery: {},
      versions: { oldTarget: '26', target: '27.0.0(27) Beta1', compatible: '20' } },
  });
  assert.doesNotMatch(tail, /工程升级区间|评估范围|覆盖状态|未覆盖区间|内置/);
  assert.match(tail, /0 个不受影响，1 个需自行确认/);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  progress.thirdPartyReview.sdkCoverage.tableTarget = '27.0.0(27) Beta1';
  await writeFile(layout.progressPath, JSON.stringify(progress));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});

test('HTML supplements table hits with installed targets without changing CSV review routes', async t => {
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('hit', '版本匹配，存在影响'),
    analysisRow('below'),
    analysisRow('meets'),
  ], { bindings: { hit: '1.0.0', below: '2.0.0' } }));
  const createInventory = async root => {
    const put = async (relative, bytes) => {
      const file = path.join(root, ...relative.split('/'));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    };
    const names = ['hit', 'meets', 'below', 'undeclared', 'broken', 'archived'];
    const modules = { app: { dependencies: Object.fromEntries(names.map(name => [name,
      { version: name === 'archived' ? 'file:libs/demo.har' : '1.0.0' }])) } };
    await put('oh_modules/.ohpm/lock.json5', JSON.stringify({ modules,
      packages: { 'archived@file:libs/demo.har': { storePath: 'oh_modules/.ohpm/archive-ref' } } }));
    for (const [name, version] of Object.entries({ hit: 260000026, meets: 260000026, below: 50000012, undeclared: null })) {
      await put(`oh_modules/.ohpm/${name}@1.0.0/oh_modules/${name}/src/main/module.json`,
        JSON.stringify({ app: { targetAPIVersion: version } }));
    }
    await put('oh_modules/.ohpm/archive-ref/oh_modules/archived/src/main/module.json', '{"app":{"targetAPIVersion":27}}');
    await put('oh_modules/.ohpm/broken@1.0.0/oh_modules/broken/src/main/module.json', '{bad-json}');
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  };
  const { root, tail, progress, layout, csvOptions } = await report(t, 'upgrade', createInventory, { lookupAnalysis: analysis });
  assert.match(tail, /共 6 条，1 个受影响，2 个不受影响，3 个需自行确认/);
  const items = dependencyRows(tail);
  assert.deepEqual(items.map(item => item.match(/data-label="SDK-Targetsdkversion">([^<]+)/)[1]), ['26', '27', '26', '12', '读取失败', '未声明']);
  assert.match(items[3], /2\.0\.0 版本在本次升级区间内无影响/);
  assert.match(items[0], /class="dep-affected".*版本匹配，存在影响/);
  assert.match(items[1], /版本待确认.*data-label="SDK标签">\/</);
  assert.match(items[4], /broken.*data-label="SDK标签">\/</);
  for (const item of [items[1], items[2]]) assert.match(item, /class="dep-safe".*不受影响.*<p>库 targetSdkVersion 已达标/);
  assert.doesNotMatch(tail, /内置|dep-met/);
  const { routes, targetChecks } = progress.thirdPartyReview;
  assert.equal(routes['hit@1.0.0'], 'TABLE');
  assert.ok(!Object.hasOwn(targetChecks, 'hit@1.0.0'));
  assert.equal(routes['archived@file:libs/demo.har'], 'TARGET_MET');
  assert.match(targetChecks['meets@1.0.0'].evidence.file, /meets@1\.0\.0\/oh_modules\/meets\/src\/main\/module\.json$/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  const rows = Object.fromEntries(csv.rows.map(item => [item['库名'], item]));
  assert.equal(rows.hit['升级影响'], '受影响');
  assert.deepEqual([rows.meets['库targetAPI'], rows.meets['规范化API级'], rows.meets['覆盖分类'], rows.meets['升级影响']],
    ['260000026', '26', '达标', '不受影响']);
  assert.match(rows.meets['分析说明'], /库 target API 已达标/);
  assert.equal(rows.below['覆盖分类'], '低于目标');
  assert.equal(rows.below['升级影响'], '需自行确认');
  assert.match(rows.undeclared['分析说明'], /缺少可解析的 target API/);
  assert.match(rows.broken['分析说明'], /module\.json 无法解析/);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  targetChecks['meets@1.0.0'].targetAPIVersion = 26;
  await writeFile(layout.progressPath, JSON.stringify(progress));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
  await writeFile(path.join(root, 'oh_modules', '.ohpm', 'lock.json5'), '{"modules":{}}');
  const { result } = await lookupThirdParty({ taskFile: csvOptions[2], projectPath: root, mode: 'upgrade', analysis });
  assert.equal(result.counts.meetsTarget, 0);
  assert.equal(result.entries.length, 0);
  assert.ok(result.recheck.removed.includes('meets@1.0.0'));
});

// Wording that described a capability the skill did not have yet must not come back; naming the
// analysis itself, and a library that is waiting for one, is the point of the panel now.
const RESERVED_WORDING = /分析状态|后续影响分析|保留后续/;
const source = (name, version, extra = {}) => ({ name, version, versionResolved: true, specifier: '^1.0.0', form: 'SOURCE', modules: ['entry'], readStatus: 'OK',
  targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 }, ...extra });
const binary = (name, extra = {}) => ({ name, versionResolved: true, version: '1.0.0', specifier: '^1.0.0', form: 'BINARY', modules: ['entry'], readStatus: 'OK',
  targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 }, ...extra });
const LIB = 'oh_modules/.ohpm/lib-open@1.0.0/oh_modules/lib-open';
const ANALYZED = {
  schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'COMPLETE', libCount: 6, excludedCount: 0, localModuleCount: 0, fingerprint: 'b'.repeat(64), gaps: [],
  libs: [
    source('@ohos/lottie', '2.0.0'),
    binary('lib-native', { targetApiLevel: 18 }),
    source('lib-open', '1.0.0', { usage: { engine: 'TEXT_RETRIEVAL', status: 'SCANNED', fileCount: 2, hitCount: 1, fingerprint: 'u'.repeat(64) } }),
    source('lib-pending', '1.0.0'),
    binary('lib-closed'),
    source('dayjs', '1.11.13', { readStatus: 'MODULE_JSON_MISSING', targetApiLevel: null, apiVersions: undefined }),
  ],
};
const TABLE_ROWS = [analysisRow('@ohos/lottie', '@ohos/lottie 库源码零修改\n随工程重编译即可'),
  analysisRow('lib-native'), analysisRow('dayjs')];
const TABLE_VERSIONS = { '@ohos/lottie': '2.0.0', 'lib-native': '1.0.0', dayjs: '1.11.13' };

test('upgrade report renders the third-party panel after the project panels', async t => {
  const { html, tail, progress, layout, csvOptions } = await report(t, 'upgrade', inventory);
  const panels = elements(html, 'section', { class: 'panel' }).map(node => node.attrs['aria-labelledby']);
  const thirdParty = panels.indexOf('third-party-libs');
  assert.ok(panels.includes('scan-title') && thirdParty > panels.lastIndexOf('scan-title'));
  assert.ok(panels.indexOf('follow-up-title') >= 0 && panels.indexOf('follow-up-title') < thirdParty);
  assert.match(tail, /三方库依赖/);
  assert.match(tail, /共 4 条，0 个受影响，0 个不受影响，4 个需自行确认/);
  assert.equal(dependencyRows(tail).length, 4);
  assert.doesNotMatch(tail, /内置|完整清单|待分析|仅列举/);
  assert.doesNotMatch(tail, /分析详情/);
  // Third-party content never leaks into the follow-up panel or main gaps.
  assert.doesNotMatch(html.slice(0, html.indexOf('id="third-party-libs"')), /lib-gone|ohpm install 后重新扫描/);
  assert.equal(progress.delivery.thirdPartyCsv, layout.thirdPartyCsv);
  assert.match(progress.delivery.thirdPartyCsv, /third-party-results-\w+\.csv$/);
  // The CSV lists the same entries as the panel: one header plus every listed library.
  const thirdPartyCsv = await readFile(progress.delivery.thirdPartyCsv, 'utf8');
  assert.equal(thirdPartyCsv.split('\r\n').filter(Boolean).length, 5);
  assert.match(thirdPartyCsv, /当前库版本暂无适用评估/);
  assert.equal(parseCsv(thirdPartyCsv).headers.length, 24);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  await writeFile(progress.delivery.thirdPartyCsv, '库名\r\n篡改\r\n');
  await assert.rejects(csvTool(csvOptions), /三方库结果 CSV 已变化/);
});

test('deprecated reports ignore historical inventories and retire the library CSV delivery reference', async t => {
  const progressValue = { groups: [], decisions: {}, delivery: {} };
  const { html, progress, layout } = await report(t, 'deprecated', async root => {
    const legacy = path.join(root, 'legacy.csv');
    await writeFile(legacy, 'previous delivery');
    progressValue.delivery = { thirdPartyCsv: legacy, thirdPartyCsvSha256: 'a'.repeat(64) };
    return inventory;
  }, { progressValue });
  assert.equal(await readFile(progressValue.delivery.thirdPartyCsv, 'utf8'), 'previous delivery');
  assert.ok(elements(html, 'section', { 'aria-labelledby': 'project-0' }).length);
  assert.doesNotMatch(html, /三方库依赖与版本覆盖|third-party-libs|lib-gone|@ohos\/lottie/);
  assert.equal(layout.thirdPartyCsv, null);
  assert.equal(progress.delivery.thirdPartyCsv, undefined);
  assert.equal(progress.delivery.thirdPartyCsvSha256, undefined);
  assert.ok(await readFile(progress.delivery.adaptedCsv, 'utf8'));
  assert.ok(!(await readdir(layout.deliveryDirectory)).some(file => file.startsWith('third-party-results-')));
  assert.equal(JSON.parse(await readFile(layout.scanJson, 'utf8')).thirdPartyLibs.libCount, 4);
});

test('reports without an inventory render no third-party panel or CSV', async t => {
  const { html, progress } = await report(t, 'upgrade', null);
  assert.equal(elements(html, 'section', { 'aria-labelledby': 'third-party-libs' }).length, 0);
  assert.doesNotMatch(html, /三方库依赖与版本覆盖/);
  assert.equal(progress.delivery.thirdPartyCsv, undefined);
});

test('a missing lock still surfaces its gap inside the panel', async t => {
  const { tail } = await report(t, 'upgrade', { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE, status: 'UNAVAILABLE', libCount: 0, libs: [],
    gaps: ['未找到 oh_modules/.ohpm/lock.json5，需先执行 ohpm install 后重新扫描'], excludedCount: 0, fingerprint: null });
  assert.match(tail, /直接及间接依赖共 0 条/);
  assert.match(tail, /未找到 oh_modules\/\.ohpm\/lock\.json5/);
  // Inventories scanned before in-project local modules were counted carry no such figure.
  assert.doesNotMatch(tail, /工程内本地模块<\/(th|td)|data-label="工程内本地模块"/);
});

test('the behavior report shows the recorded analysis conclusions and leaves stale ones out', async t => {
  const analysisRoot = await landAnalysis(t, TABLE_ROWS, { bindings: TABLE_VERSIONS });
  const analysis = await loadThirdPartyAnalysis(analysisRoot);
  const progressBase = { groups: [], decisions: {}, delivery: {}, versions: { oldTarget: '20', target: '26.0.0', compatible: '20' } };
  const resolved = resolveThirdPartyEntries(analysis, { thirdPartyLibs: ANALYZED }, progressBase);
  const record = thirdPartyReviewValue(resolved);
  assert.deepEqual([record.reviews.length, Object.keys(record.routes).length], [3, 6]);
  const { tail, html, progress, csvOptions, root, layout } = await report(t, 'upgrade', ANALYZED, { lookupAnalysis: analysis, progressValue: { ...progressBase, thirdPartyReview: record } });
  const current = currentThirdPartyReviews({ thirdPartyLibs: ANALYZED }, progress);
  assert.deepEqual([current.routed, current.stale, current.reviews.size], [true, 0, 3]);
  assert.match(tail, /共 6 条，1 个受影响，2 个不受影响，3 个需自行确认/);
  assert.equal(dependencyRows(tail).length, 6);
  assert.doesNotMatch(tail, RESERVED_WORDING);
  assert.ok(tail.includes('@ohos/lottie 库源码零修改\n随工程重编译即可'));
  assert.doesNotMatch(tail, /候选均未触发|库源码分析/);
  assert.match(dependencyRows(tail)[1], /dayjs.*不受影响/);
  // Third-party conclusions stay in their panel.
  assert.doesNotMatch(html.slice(0, html.indexOf('id="third-party-libs"')), /lib-open|lib-closed/);
  assert.equal(html.indexOf('id="follow-up-title"') >= 0 && html.indexOf('id="follow-up-title"') < html.indexOf('id="third-party-libs"'), true);
  // The result CSV carries the same conclusions in three more columns.
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.headers.length, 24);
  assert.deepEqual(csv.headers.slice(10, 13), ['分析来源', '升级影响', '分析说明']);
  const byName = Object.fromEntries(csv.rows.map(item => [item['库名'], item]));
  assert.deepEqual([byName['@ohos/lottie']['分析来源'], byName['@ohos/lottie']['升级影响'], byName['@ohos/lottie']['分析说明']],
    ['内置分析表', '受影响', '[26.0.0(26) Release] @ohos/lottie 库源码零修改 | 随工程重编译即可 | 适配建议：核对调用。']);
  assert.equal(byName['lib-open']['升级影响'], '需自行确认');
  const expected = attachThirdPartyReviews((await import('../format/third-party-results.mjs')).classifyThirdPartyCoverage(ANALYZED.libs, '26.0.0').rows, current.reviews, current.matches, current.targetChecks);
  checkThirdPartyResultColumns(await readFile(progress.delivery.thirdPartyCsv), expected, { analysis: true });
  assert.throws(() => checkThirdPartyResultColumns(Buffer.from(formatThirdPartyResults(expected, { analysis: true }).toString().replace('随工程重编译即可', '被改写'), 'utf8'), expected, { analysis: true }), /与登记不一致：@ohos\/lottie@2\.0\.0/);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: {
    ...record, reviews: record.reviews.map(review => review.id === 'dayjs@1.11.13' ? { ...review, conclusion: 'AFFECTED' } : review) } }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
  await writeFile(layout.progressPath, JSON.stringify(progress));
  // Rewriting a conclusion inside the delivered CSV is caught by the delivery check.
  await writeFile(progress.delivery.thirdPartyCsv, (await readFile(progress.delivery.thirdPartyCsv, 'utf8')).replace('随工程重编译即可', '被改写'));
  await assert.rejects(csvTool(csvOptions), /三方库结果 CSV 已变化/);
  // A rescan moves the inventory fingerprint on: the whole record is stale until the lookup runs again.
  const rescanned = { ...ANALYZED, fingerprint: 'c'.repeat(64) };
  const moved = await report(t, 'upgrade', rescanned, { lookupAnalysis: analysis, progressValue: { ...progressBase, thirdPartyReview: record } });
  assert.equal(moved.progress.thirdPartyReview.basis.inventoryFingerprint, rescanned.fingerprint);
  assert.doesNotMatch(moved.tail, /候选均未触发|分析详情/);
  assert.match(moved.tail, /1 个受影响，2 个不受影响，3 个需自行确认/);
  assert.ok(root);
});

test('library names group interleaved versions regardless of target API or resolution', async t => {
  const libs = [
    source('two', '1.0.0', { targetApiLevel: 12 }),
    source('one', '1.0.0', { targetApiLevel: 23 }),
    source('two', '2.0.0', { versionResolved: false, readStatus: 'VERSION_UNRESOLVED' }),
    source('one', '3.0.0', { targetApiLevel: 18 }),
  ];
  const { tail, html } = await report(t, 'upgrade', { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE,
    status: 'COMPLETE', libs, fingerprint: 'e'.repeat(64) });
  const groups = elements(tail, 'tbody').map(group => dependencyRows(group.body));
  assert.deepEqual(groups.map(group => group.length), [2, 2]);
  assert.deepEqual(texts(tail, 'th', { scope: 'rowgroup', rowspan: '4' }), ['one', 'two']);
  for (const group of groups) assert.doesNotMatch(group[1], /scope="rowgroup"/);
  assert.match(groups[1][1], /版本待确认/);
  assert.doesNotMatch(html, /version-tag|version-popover|version-jump|按SDK-Targetsdkversion排序/);
  assert.match(html, /text-align: center; vertical-align: middle;/);
  for (const key of ['affected', 'safe', 'pending']) {
    assert.ok(html.includes(`tbody:not(:has(.dep-${key}))`));
  }
});

test('each installed version retains its own conclusion and modules under the same library', async t => {
  const analysisRoot = await mkdtemp(path.join(os.tmpdir(), 'third-party-multiversion-'));
  t.after(() => rm(analysisRoot, { recursive: true, force: true }));
  const sdk = '26.0.0(26) Release';
  await writeFile(path.join(analysisRoot, 'analysis.json'), JSON.stringify({ schemaVersion: 3,
    fromSdk: { version: '5.0.0(12) Release', apiLevel: 12 }, targetSdk: { version: sdk, apiLevel: 26 },
    packages: {
      '@ohos/zxing': { category: 'arkts-native-sysapi', assessments: [
        { versions: ['2.1.6'], impacts: [{ changedInSdk: sdk, changeIds: ['CH2026032761266'], impact: 'Toast 默认开启沉浸式系统材质。', suggestion: '核对原有样式。' }] },
        { versions: ['2.1.2'], reason: '未调用 Toast。无需调整样式。' }] },
      '@lynx/lynx': { category: 'third-party-framework', assessments: [{ versions: ['1.0.0'], impacts: [{ changedInSdk: sdk, changeIds: ['CH2'], impact: '单独版本的评估意见。', suggestion: '核对调用。' }] }] },
    } }));
  const analysis = await loadThirdPartyAnalysis(analysisRoot);
  const libs = [
    source('@ohos/zxing', '2.1.2', { modules: ['scan'], versionResolved: true }),
    source('@ohos/zxing', '2.1.5', { modules: ['user'], versionResolved: true }),
    source('@ohos/zxing', '2.1.6', { modules: ['entry', 'home'], versionResolved: true }),
    source('@lynx/lynx', '1.0.0', { versionResolved: true }),
  ];
  const { tail, progress, csvOptions } = await report(t, 'upgrade', { schemaVersion: 5, scope: THIRD_PARTY_ALL_SCOPE,
    status: 'COMPLETE', libs, fingerprint: 'e'.repeat(64) }, { lookupAnalysis: analysis });
  assert.match(tail, /共 4 条，2 个受影响，1 个不受影响，1 个需自行确认/);
  assert.equal(elements(tail, 'tbody').length, 4);
  assert.doesNotMatch(tail, /个版本|版本对照/);
  const ordered = dependencyRows(tail);
  assert.deepEqual(ordered.map(row => elements(row, 'tr')[0].attrs.class), ['dep-affected', 'dep-affected', 'dep-safe', 'dep-pending']);
  const items = [0, 1, 2, 3].map(index => ordered.find(row => row.includes(`id="dependency-0-lib-${index}"`)));
  const name = element(items[0], 'th', { scope: 'rowgroup', rowspan: '2' });
  assert.deepEqual(texts(name.body, 'code'), ['@ohos/zxing']);
  assert.equal(texts(tail, 'code').filter(text => text === '@ohos/zxing').length, 3);
  for (const [index, version, kind] of [[0, '2.1.2', 'safe'], [1, '2.1.5', 'pending'], [2, '2.1.6', 'affected']]) {
    const id = `dependency-0-lib-${index}`;
    const row = element(items[index], 'tr', { id, class: 'dep-' + kind }).body;
    assert.equal(element(row, 'td', { 'data-label': 'SDK版本' }).text, version);
    assert.equal(element(row, 'td', { 'data-label': 'SDK标签' }).text, 'ArkTS / 原生系统 API');
    element(row, 'input', { type: 'checkbox', 'aria-controls': id + '-notes' });
    const notes = element(items[index], 'td', { id: id + '-notes', colspan: '6' });
    assert.equal(notes.text.includes('沉浸式系统材质'), index === 2);
  }
  const modules = element(items[2], 'td', { 'data-label': '来源模块' });
  assert.equal(element(modules.body, 'summary').text, '2 个模块');
  assert.deepEqual(texts(modules.body, 'li'), ['entry', 'home']);
  assert.doesNotMatch(items[2], /官网变更条目/); // The fixture says Release, not Beta1.
  assert.match(items[3], /@lynx\/lynx.*data-label="SDK标签">三方框架<.*单独版本的评估意见/);
  assert.doesNotMatch(items[3], /version-tag|version-popover/);
  // The CSV lists one row per installed version with that version's own conclusion.
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.deepEqual(csv.rows.map(row => [row['库名'], row['安装版本'], row['来源模块'], row['升级影响']]), [
    ['@ohos/zxing', '2.1.2', 'scan', '不受影响'], ['@ohos/zxing', '2.1.5', 'user', '需自行确认'],
    ['@ohos/zxing', '2.1.6', 'entry、home', '受影响'], ['@lynx/lynx', '1.0.0', 'entry', '受影响'],
  ]);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
});

test('the behavior report shows the evaluated higher version alongside the installed version', async t => {
  const reviewRows = [
    analysisRow('lib-check'),
    analysisRow('lib-unknown'),
    analysisRow('lib-affected', '较高版本仍受影响'),
    analysisRow('lib-met'),
  ];
  const bindings = { 'lib-check': '1.10.0', 'lib-unknown': '2.0.0', 'lib-affected': '2.0.0', 'lib-met': '2.0.0' };
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, reviewRows, { bindings }));
  const libs = [
    source('lib-check', '1.9.0'),
    source('lib-unknown', '1.0.0', { readStatus: 'MODULE_JSON_MISSING', targetApiLevel: null }),
    binary('lib-affected'),
    source('lib-met', '1.0.0', { targetApiLevel: 26 }),
  ];
  const thirdPartyLibs = { ...inventory, libCount: libs.length, libs };
  const progressBase = { groups: [], decisions: {}, delivery: {}, versions: { oldTarget: '20', target: '26', compatible: '20' } };
  const resolved = resolveThirdPartyEntries(analysis, { thirdPartyLibs }, progressBase);
  const thirdPartyReview = thirdPartyReviewValue(resolved);
  const { tail, progress, layout, csvOptions } = await report(t, 'upgrade', thirdPartyLibs, {
    progressValue: { ...progressBase, thirdPartyReview }, lookupAnalysis: analysis });
  const items = dependencyRows(tail);
  assert.match(items.find(item => item.includes('lib-check')), /需自行确认.*1\.10\.0 版本.*升级候选/);
  assert.match(items.find(item => item.includes('lib-unknown')), /需自行确认.*2\.0\.0 版本.*升级候选/);
  for (const item of items.filter(item => /lib-affected/.test(item))) assert.doesNotMatch(item, /升级候选/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.deepEqual(csv.rows.slice(0, 2).map(row => row['升级影响']), ['需自行确认', '需自行确认']);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: { ...thirdPartyReview, upgradeHints: [] } }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});

test('two-part installed versions stay distinct through scan, lookup, HTML and CSV', async t => {
  const versions = ['1.15', '1.14', '1.13'];
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('sample')], { bindings: { sample: '1.15' } }));
  const scan = async root => {
    const store = path.join(root, 'oh_modules', '.ohpm');
    await mkdir(store, { recursive: true });
    const modules = Object.fromEntries(versions.map((version, i) => [`app${i}`, { dependencies: { sample: { version } } }]));
    await writeFile(path.join(store, 'lock.json5'), JSON.stringify({ modules }));
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  };
  const { tail, progress } = await report(t, 'upgrade', scan, { lookupAnalysis });
  assert.equal(progress.thirdPartyReview.routes['sample@1.15'], 'TABLE');
  assert.equal(tail.match(/<tbody>/g).length, 2);
  assert.equal(dependencyRows(tail).length, 3);
  for (const version of versions) assert.ok(tail.includes(`<code>${version}</code>`));
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.deepEqual(csv.rows.map(row => row['安装版本']).sort(), [...versions].sort());
});

test('the report connects each impact to its SDK and guidance without editing the CSV', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis();
  const libs = [
    source('@yunkss/eftool', '3.1.1', { versionResolved: true, targetApiLevel: 18 }),
    source('dayjs', '1.11.13', { versionResolved: true, targetApiLevel: 12 }),
    source('sample', '1.0.0', { versionResolved: true, targetApiLevel: 26 }),
    source('@ohos/zxing', '2.1.6', { versionResolved: true, modules: ['entry', 'home'] }),
  ];
  const { tail, html, progress, csvOptions, layout } = await report(t, 'upgrade', async root => {
    const store = path.join(root, 'oh_modules', '.ohpm');
    const manifest = path.join(store, 'sample@1.0.0', 'oh_modules', 'sample', 'src', 'main');
    await mkdir(manifest, { recursive: true });
    const dependencies = Object.fromEntries(libs.map(lib => [lib.name, { version: lib.version }]));
    await writeFile(path.join(store, 'lock.json5'), JSON.stringify({ modules: {
      entry: { dependencies }, home: { dependencies: { '@ohos/zxing': dependencies['@ohos/zxing'] } },
    } }));
    await writeFile(path.join(manifest, 'module.json'), JSON.stringify({ app: { targetAPIVersion: 26 } }));
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  }, { lookupAnalysis });
  assert.match(tail, /共 4 条，2 个受影响，2 个不受影响，0 个需自行确认/);
  const [zxing, eftool, dayjs, sample] = dependencyRows(tail);
  assert.match(dayjs, /纯 JS \/ TS.*不受影响.*<p>dayjs 使用标准 JavaScript Date.*constructor\.name.*普通对象/);
  assert.doesNotMatch(dayjs, /评估记录与安装版本/);
  assert.match(sample, /不受影响.*库 targetSdkVersion 已达标/);
  assert.doesNotMatch(zxing, /其余|扫描命中|逐条核对/);
  assert.match(zxing, /CameraView\.ets.*prompt\.showToast.*uiMaterial\.Material\.empty.*ohos\.arkui\.UIMaterial\.state=disable。/);
  assert.doesNotMatch(await readFile(progress.delivery.thirdPartyCsv, 'utf8'), /其余 8 类扫描命中/);
  assert.match(zxing, /2 个模块.*官网变更条目.*#ch2026032761266.*变更影响.*适配建议.*systemMaterial/);
  assert.match(eftool, /Beta1.*官网变更条目.*变更影响.*适配建议.*Release.*#ch2026082810311.*变更影响.*适配建议.*autoResize\(false\)/);
  assert.doesNotMatch(tail, /判断依据|内置|评估范围|覆盖状态|工程升级区间/);
  assert.doesNotMatch(html.replace(scanScript, ''), /<script\b/i);
  assert.match(await readFile(progress.delivery.thirdPartyCsv, 'utf8'), /Toast 内置文本/);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  progress.thirdPartyReview.categories.dayjs = 'third-party-framework';
  await writeFile(layout.progressPath, JSON.stringify(progress));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});

test('HTML links only explicitly listed changes for the matching SDK release', () => {
  const docs = [
    { version: 'Beta1', changeId: '337', title: '显式关联' },
    { version: 'Release', changeId: '337', title: '其他通道' },
    { version: 'Beta1', changeId: '153', title: '其他变更' },
  ];
  assert.deepEqual(relatedChanges(docs, 'Beta1', ['337']).map(row => row.title), ['显式关联']);
});

test('full graph keeps paths and aliases through target lookup, per-version review, report and CSV', async t => {
  const lookupAnalysis = await loadThirdPartyAnalysis(await landAnalysis(t, [analysisRow('sample', '受影响')],
    { bindings: { sample: '2.0.0' } }));
  const scan = async root => {
    const store = path.join(root, 'oh_modules', '.ohpm');
    const modules = { '.': { dependencies: { alias: { version: 'file:sdk.har' }, sample: { version: '1.0.0' } } } };
    const devDependencies = { '@ohos/hamock': '1.0.0', 'only-types': '1.0.0' };
    modules['.'].devDependencies = devDependencies;
    const packages = {};
    for (const [alias, name, version, lockVersion, dependencies] of [
      ['@ohos/hamock', '@ohos/hamock', '1.0.0', '1.0.0', {}],
      ['only-types', 'only-types', '1.0.0', '1.0.0', {}],
      ['alias', 'sdk', '3.0.0', 'file:sdk.har', { sample: '2.0.0' }],
      ['sample', 'sample', '1.0.0', '1.0.0', {}],
      ['sample', 'sample', '2.0.0', '2.0.0', { shared: '1.0.0' }],
      ['shared', 'shared', '1.0.0', '1.0.0', { sample: '2.0.0' }],
    ]) {
      const storePath = path.join('oh_modules', '.ohpm', alias + '@' + version);
      packages[alias + '@' + lockVersion] = { storePath, dependencies };
      const dir = path.join(root, storePath, 'oh_modules', alias);
      await mkdir(path.join(dir, 'src', 'main'), { recursive: true });
      await writeFile(path.join(dir, 'oh-package.json5'), JSON.stringify({ name, version }));
      if (name === 'only-types') await writeFile(path.join(dir, 'index.d.ts'), 'export {}');
      else await writeFile(path.join(dir, 'src', 'main', 'module.json'), JSON.stringify({ app: { targetAPIVersion: 26 } }));
    }
    packages['orphan@1.0.0'] = {};
    await writeFile(path.join(root, 'oh-package.json5'), JSON.stringify({ devDependencies, dependencies: { alias: './sdk.har', sample: '^1.0.0' } }));
    await writeFile(path.join(store, 'lock.json5'), JSON.stringify({ modules, packages }));
    const { summary } = await detectThirdPartyLibs({ root }, { mode: 'upgrade' });
    assert.equal(summary.status, 'COMPLETE');
    assert.equal(summary.graph.edges.length, 7);
    for (const [name, declared, locked] of [['alias', './sdk.har', 'file:sdk.har'], ['sample', '^1.0.0', '1.0.0']]) {
      const edge = summary.graph.edges.find(item => item.module === '.' && item.declaredName === name);
      assert.equal(edge.declaredSpecifier, declared);
      assert.equal(edge.specifier, locked);
    }
    assert.equal(summary.libCount, 4);
    assert.equal(summary.multiVersionNameCount, 1);
    return summary;
  };
  const { tail, progress, csvOptions } = await report(t, 'upgrade', scan, { lookupAnalysis });
  assert.doesNotMatch(tail, /@ohos\/hamock|only-types/);
  assert.equal(Object.keys(progress.thirdPartyReview.routes).length, 4);
  assert.equal(progress.thirdPartyReview.routes['sample@2.0.0'], 'TABLE');
  assert.equal(progress.thirdPartyReview.routes['sdk@3.0.0'], 'TARGET_MET');
  assert.equal(progress.thirdPartyReview.routes['sample@1.0.0'], 'TARGET_MET');
  assert.match(tail, /sdk@3\.0\.0 → sample@2\.0\.0/);
  const { rows } = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(rows.length, 4);
  assert.equal(rows.find(row => row['库名'] === 'sdk')['声明名称'], 'alias');
  const affected = rows.find(row => row['安装版本'] === '2.0.0');
  assert.equal(affected['依赖类型'], '间接');
  assert.equal(affected['多版本共存'], '是');
  assert.match(affected['后续建议'], /sdk@3\.0\.0/);
  await csvTool(csvOptions);
});

test('changed lock refreshes only affected identities and paths, including replaced same-version HARs', async t => {
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('ui', '新版本触发变更'), analysisRow('vendor'),
  ], { bindings: { ui: '2.0.0', vendor: '1.0.0' } }));
  const put = async (root, parts, value) => {
    const file = path.join(root, ...parts);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  };
  const install = async (root, version, replaced) => {
    const store = ['oh_modules', '.ohpm'];
    const dependencies = { ui: { version }, stable: { version: '1.0.0' }, vendor: { version: 'file:vendor.har' } };
    const packages = { 'vendor@file:vendor.har': { storePath: path.join(...store, 'vendor') },
      'stable@1.0.0': { integrity: 'same' }, ['ui@' + version]: { dependencies: { child: '1.0.0' } }, 'child@1.0.0': {} };
    if (version === '2.0.0') {
      packages['ui@2.0.0'].dependencies.extra = '1.0.0';
      packages['extra@1.0.0'] = {};
    }
    await put(root, [...store, 'lock.json5'], { modules: { entry: { dependencies } }, packages });
    await put(root, ['vendor.har'], { build: replaced ? 2 : 1 });
    for (const name of ['ui', 'vendor', 'stable', 'child']) {
      const v = name === 'ui' ? version : '1.0.0';
      const dir = [...store, name === 'vendor' ? name : name + '@' + v, 'oh_modules', name];
      await put(root, [...dir, 'oh-package.json5'], { name, version: v, main: 'index.ets' });
      await put(root, [...dir, 'src', 'main', 'module.json'], { app: { targetAPIVersion: name === 'ui' ? (v === '2.0.0' ? 19 : 12) : 26 } });
    }
  };
  const { root, layout, csvOptions } = await report(t, 'upgrade', async root => {
    await install(root, '1.0.0', false);
    return (await detectThirdPartyLibs({ root }, { mode: 'upgrade' })).summary;
  }, { lookupAnalysis: analysis });
  const original = await readFile(layout.scanJson, 'utf8');
  await install(root, '2.0.0', false);
  const opts = { taskFile: csvOptions[2], projectPath: root, mode: 'upgrade', analysis };
  const first = (await lookupThirdParty(opts)).result;
  assert.deepEqual(first.entries.find(e => e.name === 'extra').dependencyPaths, [['entry', 'ui@2.0.0', 'extra@1.0.0']]);
  assert.equal(first.entries.find(e => e.name === 'stable').targetCheck.targetApiLevel, 26);
  assert.equal(first.entries.find(e => e.name === 'vendor').route, 'TABLE');
  assert.equal(first.entries.find(e => e.name === 'vendor').targetApiLevel, 26);
  assert.equal(first.entries.find(e => e.name === 'ui').apiVersions.targetAPIVersion, 19);
  assert.deepEqual(first.entries.find(e => e.name === 'child').dependencyPaths, [['entry', 'ui@2.0.0', 'child@1.0.0']]);
  await install(root, '2.0.0', true);
  const rendered = await renderReport({ taskFile: opts.taskFile, mode: 'upgrade' }, { thirdPartyAnalysis: analysis });
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  const record = progress.thirdPartyReview;
  assert.equal(record.routes['ui@2.0.0'], 'TABLE');
  assert.equal(record.matches['vendor@1.0.0'], 'IDENTITY_CONFLICT');
  assert.equal(record.routes['vendor@1.0.0'], 'TARGET_MET');
  assert.equal(record.targetChecks['vendor@1.0.0'].targetApiLevel, 26);
  assert.equal(record.routes['stable@1.0.0'], 'TARGET_MET');
  assert.ok(!record.refresh.inventory.recheck.affected.includes('stable@1.0.0'));
  assert.ok(record.refresh.inventory.recheck.affected.includes('child@1.0.0'));
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.rows.find(r => r['库名'] === 'ui')['规范化API级'], '19');
  const vendor = csv.rows.find(r => r['库名'] === 'vendor');
  assert.deepEqual([vendor['库targetAPI'], vendor['升级影响'], vendor['分析来源']], ['26', '不受影响', '已安装库声明']);
  const html = await readFile(rendered.output, 'utf8');
  const vendorRow = dependencyRows(html).find(row => row.includes('vendor'));
  assert.match(vendorRow, /data-label="SDK-Targetsdkversion">26</);
  assert.match(vendorRow, /不受影响.*库 targetSdkVersion 已达标/);
  assert.ok(!record.reviews.some(review => review.id === 'vendor@1.0.0'));
  assert.match(await readFile(rendered.output, 'utf8'), /需重新核验相关扫描结果/);
  assert.equal(await readFile(layout.scanJson, 'utf8'), original);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  for (const level of [27, 25, null]) {
    await put(root, ['oh_modules', '.ohpm', 'vendor', 'oh_modules', 'vendor', 'src', 'main', 'module.json'],
      { app: { targetAPIVersion: level } });
    const entry = (await lookupThirdParty(opts)).result.entries.find(item => item.name === 'vendor');
    assert.equal(entry.match, 'IDENTITY_CONFLICT');
    assert.equal(entry.route, level === 27 ? 'TARGET_MET' : 'CONFIRM');
    assert.equal(entry.targetApiLevel, level);
  }
});
