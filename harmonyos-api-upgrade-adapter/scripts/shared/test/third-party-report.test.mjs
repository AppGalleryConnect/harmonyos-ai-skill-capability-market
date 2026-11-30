import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { initTask, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { stringifyCsv, parseCsv, UPGRADE_HEADERS, DEPRECATED_HEADERS } from '../format/csv.mjs';
import { attachThirdPartyReviews, checkThirdPartyResultColumns, formatThirdPartyResults,
  THIRD_PARTY_DIRECT_SCOPE } from '../format/third-party-results.mjs';
import { loadThirdPartyAnalysis } from '../platform/third-party-analysis.mjs';
import { currentThirdPartyReviews, resolveThirdPartyEntries, scanReviewBasis, thirdPartyReviewValue, thirdPartyUsageFingerprint } from '../platform/third-party-reviews.mjs';
import { renderReport } from '../../report/render.mjs';
import { main as csvTool } from '../../csv/cli.mjs';
import { lookupThirdParty } from '../../csv/third-party.mjs';
import { detectThirdPartyLibs } from '../../scanner/third-party/libs.mjs';
import { analysisRow, landAnalysis } from './helpers/analysis-fixture.mjs';

const row = { 'Code Location': 'entry/src/A.ets:1', Title: '标题', 'Changed in SDK': '26.0.0(26) Release', 'Rule ID': 'CH1',
  Language: 'ArkTS', 'Change Type': 'Behavior Change' };

async function report(t, mode, thirdPartyLibs, { progressValue = null, lookupAnalysis } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'third-party-report-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'build-profile.json5'), '{modules:[]}');
  const scanInventory = typeof thirdPartyLibs === 'function' ? await thirdPartyLibs(root) : thirdPartyLibs;
  const task = await initTask(root, { projects: [root], mode });
  const layout = await beginTaskScan(task.taskFile, { projectPath: root, mode });
  await mkdir(path.dirname(layout.workRawCsv), { recursive: true });
  await mkdir(layout.scannerDirectory, { recursive: true });
  await writeFile(layout.workRawCsv, stringifyCsv(mode === 'upgrade' ? UPGRADE_HEADERS : DEPRECATED_HEADERS, []));
  await writeFile(layout.scanJson, JSON.stringify({ mode, batchId: layout.batchId, findings: [],
    ...(scanInventory ? { thirdPartyLibs: scanInventory } : {}) }));
  await completeTaskScan(task.taskFile, layout.batchId);
  await writeFile(layout.progressPath, JSON.stringify(progressValue ?? { groups: [], decisions: {}, delivery: {},
    versions: { oldTarget: '20', target: '26', compatible: '20' } }));
  if (lookupAnalysis) await lookupThirdParty({ taskFile: task.taskFile, projectPath: root, mode, analysis: lookupAnalysis, record: true });
  const result = await renderReport({ taskFile: task.taskFile, mode });
  const html = await readFile(result.output, 'utf8');
  const panelStart = html.indexOf('<section class="panel" aria-labelledby="third-party-libs">');
  const tail = panelStart >= 0 ? html.slice(panelStart) : '';
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  return { root, result, html, tail, progress, layout, csvOptions: ['verify', '--task', task.taskFile, '--project', root, '--mode', mode] };
}

const inventory = {
  schemaVersion: 3, status: 'COMPLETE', libCount: 4, excludedCount: 2, localModuleCount: 5, overrideCount: 1,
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

test('direct-dependency lookup delivers exact table conclusions, reasons and version hints in the upgrade report', async t => {
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('affected', '是', '是', '需要复核调用'),
    analysisRow('safe', '是', '否', '当前版本无影响'),
    analysisRow('old', '是', '否', '较高版本无影响'),
    analysisRow('unmarked', '是', '', '原始评估意见'),
  ], { bindings: { affected: '1.0.0', safe: '1.0.0', old: '2.0.0', unmarked: '1.0.0' } }));
  const libs = [
    { name: 'affected', version: '1.0.0', modules: ['.', 'entry'], versionResolved: true },
    { name: 'safe', version: '1.0.0', versionResolved: true },
    { name: 'old', version: '1.0.0', versionResolved: true },
    { name: 'unmarked', version: '1.0.0', versionResolved: true },
    { name: 'unknown', version: '1.0.0', versionResolved: true },
    { name: 'har', version: 'file:libs/sdk.har', versionResolved: false },
  ];
  const direct = { schemaVersion: 4, scope: THIRD_PARTY_DIRECT_SCOPE, status: 'MODULE_LOCK_FALLBACK', libs, fingerprint: 'a'.repeat(64),
    gaps: ['未找到主工程的 ohpm lock，直接依赖根据工程模块的声明与锁文件核对', '. 的模块锁文件缺失或未提供解析记录，无法确认部分依赖版本'] };
  const { tail, progress, layout, csvOptions } = await report(t, 'upgrade', direct, {
    lookupAnalysis: analysis, progressValue: { groups: [], decisions: {}, delivery: {},
      versions: { oldTarget: '24', target: '26', compatible: '24' } },
  });
  assert.match(tail, /传递依赖未评估。 直接依赖 6 个，已有适用结论 2 个，需自行确认 4 个/);
  assert.match(tail, /<code>ohpm install<\/code> 后重新扫描/);
  assert.match(tail, /<details><summary>需自行确认 · 4 个（版本待确认 1 个）<\/summary>/);
  assert.match(tail, /<details><summary>依赖清单缺口 · 1 条<\/summary>[\s\S]*工程根目录的模块锁文件缺失/);
  assert.match(tail, /<details class="third-party-modules"><summary>2 个模块<\/summary>[\s\S]*<li>工程根目录<\/li><li>entry<\/li>/);
  assert.doesNotMatch(tail.slice(0, tail.indexOf('<summary>需自行确认')), /版本待确认|需自行确认。缺少主工程安装锁/);
  assert.match(tail, /<td data-label="说明">当前库版本经评估，在目标 SDK 下存在影响，具体影响见评估意见。<\/td>/);
  assert.match(tail, /<td data-label="说明">当前库版本经评估，在目标 SDK 下不受影响，可保留当前库版本并升级工程 targetSdkVersion。<\/td>/);
  assert.match(tail, /<td data-label="说明">缺少当前库版本可复用的评估依据。缺少主工程安装锁，无法核对库 target API。2\.0\.0 版本经评估在目标 SDK 下无影响，可作为升级候选。<\/td>/);
  assert.match(tail, /<td data-label="说明">该库在目标 SDK 下暂无评估结论，需自行确认。缺少主工程安装锁，无法核对库 target API。<\/td>/);
  assert.match(tail, /<details><summary>评估意见 · 3 条<\/summary>[\s\S]*<p class="third-party-analysis-text">需要复核调用<\/p>/);
  assert.doesNotMatch(tail, /可参考的库版本|内置分析表暂无该库记录/);
  assert.doesNotMatch(tail, /库targetAPI|库源码分析|低于目标/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.headers.length, 13);
  assert.ok(csv.rows.every(row => row['库targetAPI'] === ''));
  assert.deepEqual(csv.rows.map(row => [row['升级影响'], row['分析说明']]), [
    ['受影响', '需要复核调用'], ['不受影响', '当前版本无影响'], ['需自行确认', '评估记录对应的库版本不同。缺少主工程安装锁，无法核对库 target API'],
    ['需自行确认', '有评估意见，影响未标注\n原始评估意见'], ['需自行确认', '内置分析表暂无该库记录。缺少主工程安装锁，无法核对库 target API'],
    ['需自行确认', '锁文件未提供可用于查表的确切库版本'],
  ]);
  assert.equal(csv.rows.at(-1)['安装版本'], '版本待确认');
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  const changed = { ...progress.thirdPartyReview, matches: { ...progress.thirdPartyReview.matches, 'unknown@1.0.0': 'RANGE_MISMATCH' } };
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: changed }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});

test('only CSV misses read installed target declarations and a match to target stays separate from upgrade impact', async t => {
  const analysis = await loadThirdPartyAnalysis(await landAnalysis(t, [
    analysisRow('hit', '是', '是', '版本匹配，存在影响'),
    analysisRow('below', '是', '否', '较高版本无影响'),
    analysisRow('meets', '是', '否', '同名库意见尚未绑定版本'),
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
    return (await detectThirdPartyLibs({ root }, { directOnly: true })).summary;
  };
  const { root, tail, progress, layout, csvOptions } = await report(t, 'upgrade', createInventory, { lookupAnalysis: analysis });
  assert.match(tail, /已有适用结论 1 个，库 target API 已达标 2 个，需自行确认 3 个/);
  assert.match(tail, /<td data-label="核对结果">库 target API 已达标<\/td><td data-label="说明">已找到相关评估意见，但缺少适用于当前库版本的核实依据。库声明 API 26，工程目标 API 26。<\/td>/);
  assert.doesNotMatch(tail, /同名库意见尚未绑定版本/);
  assert.match(tail, /<td data-label="核对结果">需自行确认<\/td><td data-label="说明">缺少当前库版本可复用的评估依据。库声明 API 12，工程目标 API 26。2\.0\.0 版本经评估在目标 SDK 下无影响，可作为升级候选。<\/td>/);
  const { routes, targetChecks } = progress.thirdPartyReview;
  assert.equal(routes['hit@1.0.0'], 'TABLE');
  assert.ok(!Object.hasOwn(targetChecks, 'hit@1.0.0'));
  assert.equal(routes['archived@file:libs/demo.har'], 'TARGET_MET');
  assert.match(targetChecks['meets@1.0.0'].evidence.file, /meets@1\.0\.0\/oh_modules\/meets\/src\/main\/module\.json$/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  const rows = Object.fromEntries(csv.rows.map(item => [item['库名'], item]));
  assert.equal(rows.hit['升级影响'], '受影响');
  assert.deepEqual([rows.meets['库targetAPI'], rows.meets['规范化API级'], rows.meets['覆盖分类'], rows.meets['升级影响']],
    ['260000026', '26', '达标', '']);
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
  assert.equal(result.entries.find(entry => entry.name === 'meets').targetCheck.readStatus, 'LOCK_CHANGED');
});

// Wording that described a capability the skill did not have yet must not come back; naming the
// analysis itself, and a library that is waiting for one, is the point of the panel now.
const RESERVED_WORDING = /分析状态|后续影响分析|保留后续/;
const source = (name, version, extra = {}) => ({ name, version, specifier: '^1.0.0', form: 'SOURCE', modules: ['entry'], readStatus: 'OK',
  targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 }, ...extra });
const binary = (name, extra = {}) => ({ name, version: '1.0.0', specifier: '^1.0.0', form: 'BINARY', modules: ['entry'], readStatus: 'OK',
  targetApiLevel: 12, apiVersions: { minAPIVersion: 12, targetAPIVersion: 12 }, ...extra });
const LIB = 'oh_modules/.ohpm/lib-open@1.0.0/oh_modules/lib-open';
const ANALYZED = {
  schemaVersion: 3, status: 'COMPLETE', libCount: 6, excludedCount: 0, localModuleCount: 0, fingerprint: 'b'.repeat(64), gaps: [],
  libs: [
    source('@ohos/lottie', '2.0.0'),
    binary('lib-native', { targetApiLevel: 18 }),
    source('lib-open', '1.0.0', { usage: { engine: 'TEXT_RETRIEVAL', status: 'SCANNED', fileCount: 2, hitCount: 1, fingerprint: 'u'.repeat(64) } }),
    source('lib-pending', '1.0.0'),
    binary('lib-closed'),
    source('dayjs', '1.11.13', { readStatus: 'MODULE_JSON_MISSING', targetApiLevel: null, apiVersions: undefined }),
  ],
};
const TABLE_ROWS = [analysisRow('@ohos/lottie', '是', '是', '@ohos/lottie 库源码零修改\n随工程重编译即可'),
  analysisRow('lib-native', '是', '否', '无行为变更命中'), analysisRow('dayjs', '是', '否', '纯 JS 日期库')];
const TABLE_VERSIONS = { '@ohos/lottie': '2.0.0', 'lib-native': '1.0.0', dayjs: '1.11.13' };

for (const mode of ['upgrade', 'deprecated']) test(`${mode} report renders the third-party panel after the project panels`, async t => {
  const { html, tail, progress, layout, csvOptions } = await report(t, mode, inventory);
  // The panel sits between the per-project panels and the tail content (upgrade: before the
  // follow-up card; deprecated: at the report end), never after the follow-up panel.
  if (mode === 'upgrade') {
    const thirdParty = html.indexOf('third-party-libs'), followUp = html.indexOf('follow-up-title');
    assert.ok(thirdParty > 0 && followUp > thirdParty, 'third-party panel must precede the follow-up panel');
  } else {
    assert.ok(html.indexOf('third-party-libs') > html.lastIndexOf('aria-labelledby="project-'), 'panel follows all projects');
  }
  assert.match(tail, /三方库依赖与版本覆盖/);
  // Per-project figures render as one compact table: labels in the header, figures in a single row.
  assert.match(tail, /<h3 id="third-party-\d+">[^<]*<\/h3><table class="project-table"><thead><tr><th>依赖条目<\/th><th>低于目标<\/th>/);
  assert.match(tail, /<td data-label="低于目标">2<\/td>/);
  assert.match(tail, /<td data-label="达标">0<\/td>/);
  assert.match(tail, /<td data-label="未声明 \/ 无法判定">2<\/td>/);
  assert.match(tail, /<td data-label="RNOH 包排除">2<\/td>/);
  // In-project local modules are project code: the panel only states how many were left out.
  assert.match(tail, /<td data-label="工程内本地模块">5<\/td>/);
  assert.match(tail, /工程内本地模块属于工程源码并随主扫描处理，不计入依赖条目/);
  assert.match(tail, /aaaaaaaaaaaa/);
  // Below-target table keeps original and normalized values side by side.
  assert.match(tail, /<td data-label="库targetAPI">50100018<\/td><td data-label="规范化API级">18<\/td>/);
  assert.doesNotMatch(tail, RESERVED_WORDING);
  // The behavior report adds the analysis column; the deprecated report lists libraries only.
  assert.match(tail, new RegExp(`<th>来源模块</th>${mode === 'upgrade' ? '<th>升级影响</th>' : ''}</tr></thead>`));
  assert.doesNotMatch(tail, /<th>后续建议<\/th>/);
  // A single source module shows its path; several fold behind a count so the row stays short.
  assert.match(tail, /<td data-label="来源模块">entry<\/td>/);
  assert.match(tail, /<td data-label="来源模块"><details class="third-party-modules"><summary>2 个模块<\/summary><div class="detail-body"><ul><li>app<\/li><li>common_base<\/li><\/ul><\/div><\/details><\/td>/);
  assert.match(tail, /<li>lib-gone@1\.0\.0 未安装/);
  // A local source directory outside the project's own source territory states why it stays UNDECLARED.
  assert.match(tail, /<li><code>lib-local<\/code> file:\.\.\/folder · 本地源码模块不在工程源码范围内/);
  assert.match(tail, /未声明或无法判定的依赖 · 2 条/);
  assert.match(tail, /完整清单 · 4 条/);
  // Every below-target row carries the same advice: one sentence above the table, no per-row column.
  assert.match(tail, /<p class="caption third-party-note">以下 2 个库声明的 target API 低于工程目标版本；建议升级库版本或联系上游确认兼容性。<\/p>/);
  if (mode === 'upgrade') {
    // Nothing was looked up or recorded yet: a package that ships source waits for its analysis.
    assert.match(tail, /<td data-label="升级影响"><strong>待分析<\/strong><\/td>/);
    assert.match(tail, /<td data-label="升级影响"><strong>仅列举<\/strong><\/td>/);
    assert.match(tail, /报告引用该表的结论并标注来源/);
  } else assert.match(tail, /当前仅列举依赖与版本覆盖/);
  assert.doesNotMatch(tail, /分析详情/);
  // Third-party content never leaks into the follow-up panel or main gaps.
  assert.doesNotMatch(html.slice(0, html.indexOf('third-party-libs')), /lib-gone|ohpm install 后重新扫描/);
  assert.equal(progress.delivery.thirdPartyCsv, layout.thirdPartyCsv);
  assert.match(progress.delivery.thirdPartyCsv, /third-party-results-\w+\.csv$/);
  // The CSV lists the same entries as the panel: one header plus every listed library.
  const thirdPartyCsv = await readFile(progress.delivery.thirdPartyCsv, 'utf8');
  assert.equal(thirdPartyCsv.split('\r\n').filter(Boolean).length, 5);
  assert.match(thirdPartyCsv, /本地源码模块不在工程源码范围内/);
  assert.equal(parseCsv(thirdPartyCsv).headers.length, mode === 'upgrade' ? 13 : 10);
  // Delivery gating (csv verify) exists on the upgrade path only; deprecated keeps panel + delivery record.
  if (mode === 'upgrade') {
    assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
    await writeFile(progress.delivery.thirdPartyCsv, '库名\r\n篡改\r\n');
    await assert.rejects(csvTool(csvOptions), /三方库结果 CSV 已变化/);
  }
});

test('reports without an inventory render no third-party panel or CSV', async t => {
  const { html, progress } = await report(t, 'upgrade', null);
  assert.doesNotMatch(html, /三方库依赖与版本覆盖/);
  assert.equal(progress.delivery.thirdPartyCsv, undefined);
});

test('a missing lock still surfaces its gap inside the panel', async t => {
  const { tail } = await report(t, 'upgrade', { schemaVersion: 1, status: 'NO_LOCK', libCount: 0, libs: [],
    gaps: ['未找到 oh_modules/.ohpm/lock.json5，需先执行 ohpm install 后重新扫描'], excludedCount: 0, fingerprint: null });
  assert.match(tail, /三方库依赖与版本覆盖/);
  assert.match(tail, /未找到 oh_modules\/\.ohpm\/lock\.json5/);
  // Inventories scanned before in-project local modules were counted carry no such figure.
  assert.doesNotMatch(tail, /工程内本地模块<\/(th|td)|data-label="工程内本地模块"/);
});

test('the behavior report shows the recorded analysis conclusions and leaves stale ones out', async t => {
  const analysisRoot = await landAnalysis(t, TABLE_ROWS, { versions: TABLE_VERSIONS, bindings: TABLE_VERSIONS });
  const analysis = await loadThirdPartyAnalysis(analysisRoot);
  const progressBase = { groups: [], decisions: {}, delivery: {}, versions: { oldTarget: '20', target: '26.0.0', compatible: '20' } };
  const resolved = resolveThirdPartyEntries(analysis, { thirdPartyLibs: ANALYZED }, progressBase);
  const scan = (name, conclusion, summary, fingerprint, rest = {}) => ({ id: `${name}@1.0.0`, name, version: '1.0.0', source: 'SOURCE_SCAN',
    conclusion, summary, evidence: [`${LIB}/src/main/ets/a.ets:2`], basis: scanReviewBasis(resolved, fingerprint), ...rest });
  // lib-pending's review names usage candidates that are no longer the ones in the scan.
  const record = thirdPartyReviewValue(resolved, [
    scan('lib-open', 'NOT_AFFECTED', '候选均未触发', thirdPartyUsageFingerprint(ANALYZED.libs[2].usage)),
    scan('lib-pending', 'AFFECTED', '已过期的旧结论', 'gone-fingerprint')]);
  // Three table hits and two scan reviews cover five of the six libraries; every library has a route.
  assert.deepEqual([record.reviews.length, Object.keys(record.routes).length], [5, 6]);
  const { tail, html, progress, csvOptions, root, layout } = await report(t, 'upgrade', ANALYZED, { progressValue: { ...progressBase, thirdPartyReview: record } });
  const current = currentThirdPartyReviews({ thirdPartyLibs: ANALYZED }, { ...progressBase, thirdPartyReview: record });
  assert.deepEqual([current.routed, current.stale, current.reviews.size], [true, 1, 4]);
  // The table only carries the short label with its source, and affected libraries come first.
  assert.match(tail, /以下 5 个库声明的 target API 低于工程目标版本；建议升级库版本或联系上游确认兼容性。其中 2 个取自内置分析表（受影响 1 个），1 个已按库源码分析，1 个待分析，1 个仅列举。<\/p>/);
  const rows = tail.indexOf('third-party-libraries');
  const positions = ['@ohos/lottie', 'lib-native', 'lib-open', 'lib-pending', 'lib-closed'].map(name => tail.indexOf(`<td data-label="库名">${name}</td>`, rows));
  assert.ok(positions.every(position => position > 0) && positions.every((position, index) => index === 0 || position > positions[index - 1]));
  assert.match(tail, /<td data-label="升级影响"><strong>受影响<\/strong><span class="caption"> · 内置分析表<\/span><\/td>/);
  // Once in the main table for lib-native, and twice more in the folded complete list (lib-native, dayjs).
  const notAffectedTable = '<td data-label="升级影响"><strong>不受影响</strong><span class="caption"> · 内置分析表</span></td>';
  assert.equal(tail.split(notAffectedTable).length - 1, 3);
  assert.match(tail, /<td data-label="升级影响"><strong>不受影响<\/strong><span class="caption"> · 库源码分析<\/span><\/td>/);
  assert.match(tail, /<td data-label="升级影响"><strong>待分析<\/strong><\/td>/);
  assert.match(tail, /<td data-label="升级影响"><strong>仅列举<\/strong><\/td>/);
  assert.doesNotMatch(tail, RESERVED_WORDING);
  // The full texts are folded below the table, quotes as written, with the versions they apply to.
  assert.match(tail, /<details><summary>分析详情 · 4 条<\/summary>/);
  assert.match(tail, /<code>@ohos\/lottie@2\.0\.0<\/code> <strong>受影响<\/strong> · 内置分析表<span class="caption">（目标 SDK 26\.0\.0\(26\) Release，分析对应版本 2\.0\.0）<\/span><\/p><p class="third-party-analysis-text">@ohos\/lottie 库源码零修改\n随工程重编译即可<\/p>/);
  assert.match(tail, /<code>lib-open@1\.0\.0<\/code> <strong>不受影响<\/strong> · 库源码分析<\/p><p class="third-party-analysis-text">候选均未触发<\/p><p class="third-party-analysis-text"><span class="caption">证据：<\/span>oh_modules\/\.ohpm\/lib-open@1\.0\.0\/oh_modules\/lib-open\/src\/main\/ets\/a\.ets:2<\/p>/);
  assert.doesNotMatch(tail, /已过期的旧结论/);
  assert.match(tail, /有 1 条分析结论需按当前扫描区间和依据重新核对/);
  // A library without a declaration can still carry an analysis; it stays in the folded list with its label.
  assert.match(tail, /未声明或无法判定的依赖 · 1 条/);
  assert.match(tail, /<li><code>dayjs<\/code> 1\.11\.13 · <strong>不受影响<\/strong><span class="caption"> · 内置分析表<\/span><\/li>/);
  assert.match(tail, /<th>覆盖分类<\/th><th>升级影响<\/th>/);
  // Third-party conclusions stay in their panel.
  assert.doesNotMatch(html.slice(0, html.indexOf('third-party-libs')), /lib-open|lib-closed/);
  assert.equal(html.indexOf('third-party-libs') < html.indexOf('follow-up-title'), true);
  // The result CSV carries the same conclusions in three more columns.
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.equal(csv.headers.length, 13);
  assert.deepEqual(csv.headers.slice(10), ['分析来源', '升级影响', '分析说明']);
  const byName = Object.fromEntries(csv.rows.map(item => [item['库名'], item]));
  assert.deepEqual([byName['@ohos/lottie']['分析来源'], byName['@ohos/lottie']['升级影响'], byName['@ohos/lottie']['分析说明']],
    ['内置分析表', '受影响', '@ohos/lottie 库源码零修改\n随工程重编译即可']);
  assert.deepEqual([byName['lib-open']['分析来源'], byName['lib-open']['分析说明']], ['库源码分析', `候选均未触发\n${LIB}/src/main/ets/a.ets:2`]);
  assert.deepEqual([byName['lib-pending']['分析来源'], byName['lib-closed']['分析说明']], ['', '']);
  const expected = attachThirdPartyReviews((await import('../format/third-party-results.mjs')).classifyThirdPartyCoverage(ANALYZED.libs, '26.0.0').rows, current.reviews);
  checkThirdPartyResultColumns(await readFile(progress.delivery.thirdPartyCsv), expected, { analysis: true });
  assert.throws(() => checkThirdPartyResultColumns(Buffer.from(formatThirdPartyResults(expected, { analysis: true }).toString().replace('候选均未触发', '被改写'), 'utf8'), expected, { analysis: true }), /与登记不一致：lib-open@1\.0\.0/);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: {
    ...record, reviews: record.reviews.map(review => review.id === 'lib-open@1.0.0' ? { ...review, conclusion: 'AFFECTED' } : review) } }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
  await writeFile(layout.progressPath, JSON.stringify(progress));
  // Rewriting a conclusion inside the delivered CSV is caught by the delivery check.
  await writeFile(progress.delivery.thirdPartyCsv, (await readFile(progress.delivery.thirdPartyCsv, 'utf8')).replace('候选均未触发', '被改写'));
  await assert.rejects(csvTool(csvOptions), /三方库结果 CSV 已变化/);
  // A rescan moves the inventory fingerprint on: the whole record is stale until the lookup runs again.
  const rescanned = { ...ANALYZED, fingerprint: 'c'.repeat(64) };
  const moved = await report(t, 'upgrade', rescanned, { progressValue: { ...progressBase, thirdPartyReview: record } });
  assert.match(moved.tail, /有 5 条分析结论需按当前扫描区间和依据重新核对/);
  assert.doesNotMatch(moved.tail, /候选均未触发|分析详情/);
  assert.match(moved.tail, /<td data-label="升级影响"><strong>待分析<\/strong><\/td>/);
  assert.ok(root);
});

test('the behavior report shows the evaluated higher version alongside the installed version', async t => {
  const reviewRows = [
    analysisRow('lib-check', '是', '否', '较高版本经评估不受影响'),
    analysisRow('lib-unknown', '是', '否', '较高版本经评估不受影响'),
    analysisRow('lib-affected', '是', '是', '较高版本仍受影响'),
    analysisRow('lib-met', '是', '否', '较高版本经评估不受影响'),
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
  const scanReview = { id: 'lib-check@1.9.0', source: 'SOURCE_SCAN', conclusion: 'AFFECTED', summary: '当前版本需要适配',
    basis: scanReviewBasis(resolved, null) };
  const thirdPartyReview = thirdPartyReviewValue(resolved, [scanReview]);
  const { tail, progress, layout, csvOptions } = await report(t, 'upgrade', thirdPartyLibs, {
    progressValue: { ...progressBase, thirdPartyReview }, lookupAnalysis: analysis });
  assert.match(tail, /可参考的库版本/);
  assert.match(tail, /<code>lib-check<\/code> 当前安装 <code>1\.9\.0<\/code>。内置分析表中 <code>1\.10\.0<\/code> 经评估在目标 SDK 26\.0\.0\(26\) Release 下无影响，可作为升级候选。<\/li>/);
  assert.match(tail, /当前版本需要适配/);
  assert.match(tail, /<code>lib-unknown<\/code> 当前安装 <code>1\.0\.0<\/code>。内置分析表中 <code>2\.0\.0<\/code>[^<]*当前安装版本的影响待确认。/);
  assert.doesNotMatch(tail, /<code>lib-(?:affected|met)<\/code> 当前安装/);
  const csv = parseCsv(await readFile(progress.delivery.thirdPartyCsv, 'utf8'));
  assert.deepEqual(csv.rows.slice(0, 2).map(row => row['升级影响']), ['受影响', '']);
  assert.equal((await csvTool(csvOptions)).reportSourceStatus, 'MATCH');
  await writeFile(layout.progressPath, JSON.stringify({ ...progress, thirdPartyReview: { ...thirdPartyReview, upgradeHints: [] } }));
  await assert.rejects(csvTool(csvOptions), /报告来源三方库分析已变化/);
});
