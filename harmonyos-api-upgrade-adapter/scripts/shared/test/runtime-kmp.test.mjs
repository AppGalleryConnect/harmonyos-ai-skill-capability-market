import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture, rule, range } from '../../scanner/test/helpers/kmp-fixture.mjs';
import { runScanInBatch } from '../../scanner/test/helpers/scan-batch.mjs';
import { initTask, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { main as csv } from '../../csv/cli.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { fixture as runtimePlan } from './fixtures/runtime/plan.mjs';
import { hap } from './fixtures/runtime/hap.mjs';
import { main as cli } from '../../runtime/cli.mjs';
import { tracePage, tracePages } from '../../runtime/page-trace.mjs';
import { preparePageScope } from '../../runtime/page-scope.mjs';
import { prepareSmokeScope, verifySmokeScope } from '../../runtime/smoke-scope.mjs';
import { beforeBuildInputs, collectBaselineSources, sealTestSpec } from '../../runtime/semantic-baseline.mjs';
import { generateCaseTemplate } from '../../runtime/generate.mjs';
import { archiveFromReceipt } from '../../runtime/phase-archive.mjs';
import { freezeRun, verifyRun } from '../../runtime/runs.mjs';
import { runBuild } from '../../toolchain/build.mjs';

// The POSIX rule only gives guidance. Use a CPF change with an actionable
// solution for the two tests that exercise approval and implementation.
async function swiperFixture(f) {
  const gradle = path.join(f.module, 'build.gradle.kts');
  await writeFile(gradle, 'plugins { alias(libs.plugins.kotlinMultiplatform) }\n' + await readFile(gradle, 'utf8'));
  await f.write(['gradle', 'libs.versions.toml'], '[versions]\nkotlin = "2.2.21-1.3.0"\n[plugins]\n' +
    'kotlinMultiplatform = { id = "org.jetbrains.kotlin.multiplatform", version.ref = "kotlin" }\n');
  const symbol = 'NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL';
  await f.write(['sdk', 'native', 'sysroot', 'usr', 'include', 'arkui', 'native_node.h'], 'enum cpf { ' + symbol + ' };\n');
  await writeFile(f.source, 'import platform.ArkUI.ArkUI_NativeModule.' + symbol + ' as eventId\n' +
    'fun length(event: Any, value: Float, density: Float = 1f) = value * density\nfun check(p: String) {\n' +
    '  length(eventId, 100f, 2f); length(eventId, 50f, 2f)\n}\n');
  const { documents } = JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json', import.meta.url)));
  const doc = documents.find(d => d.changeId === 'CH2026042449863');
  const affectedApis = [{ implementLanguage: 'c', interfaceName: symbol, interfaceType: 'enum_instance',
    methodDefinition: symbol, completePath: '/interface/sdk_c/arkui/ace_engine/native/native_node.h' }];
  return { ...rule, ruleId: doc.changeId, title: doc.title, changedInSdk: doc.version, url: doc.officialEntryUrl,
    sourceReference: doc.path + ':' + doc.startLine, affectedApis, rawEntry: { affectedApis, interfaceChanges: { id: doc.changeId } } };
}

async function setup(t, change) {
  const f = await fixture(t);
  const scanRule = change ? await change(f) : rule;
  const helper = await f.write(['composeApp', 'src', 'ohosArm64Main', 'kotlin', 'Bridge.kt'],
    'fun bridge(p: String) = check(p)\n');
  const { taskFile } = await initTask(f.root, { projects: [f.host] });
  const options = { projectPath: f.host, taskFile, sourceId: 'app', mode: 'upgrade' };
  const layout = await beginTaskScan(taskFile, options);
  await runScanInBatch('upgrade', { project: f.project, range, rules: [scanRule], toolchain: f.toolchain,
    batchId: layout.batchId, outputLayout: { ...layout, rawCsv: layout.workRawCsv }, collectThirdPartyLibs: false });
  await completeTaskScan(taskFile, layout.batchId);
  const bytes = await readFile(layout.rawCsv);
  const plan = runtimePlan(bytes);
  const location = plan.sources[0].rows[0].codeLocation;
  const alias = location.split(':')[0];
  // A decoy must never be accepted as the source, even when the mapping is lost.
  await f.write(['harmonyApp', ...alias.split('/')], 'unrelated\n');
  const sourcesFile = await f.write(['runtime', 'sources.json'], JSON.stringify(plan.sources));
  return { ...f, helper, plan, location, alias, layout, options, sourcesFile, directory: path.dirname(sourcesFile) };
}

test('KMP tracing preserves original locations and rejects missing, unrelated or stale scan evidence', async t => {
  const f = await setup(t);
  const { sources } = f.plan;
  const blocked = await tracePages(f.host, sources);
  assert.ok(blocked.entries.every(entry => entry.sourceUnavailable && entry.reason.includes('--task')));
  const output = path.join(f.directory, 'trace.json');
  const messages = [];
  t.mock.method(console, 'log', text => messages.push(JSON.parse(text)));
  await cli(['trace-pages', f.host, f.sourcesFile, '--task', f.options.taskFile, '--output', output]);
  assert.deepEqual(messages[0], { entries: 2, unavailable: 0, sourceErrors: [] });
  const { entries } = JSON.parse(await readFile(output));
  assert.deepEqual(entries.map(item => item.rowId), sources[0].rows.map(row => row.rowId));
  assert.deepEqual(entries.map(item => item.facts.anchor.column), [3, 20]);
  const { facts } = entries[0];
  assert.equal(facts.anchor.path, f.alias);
  assert.equal(facts.anchor.kotlinModule, ':composeApp');
  assert.match(facts.anchor.text, /canAccess/);
  assert.equal(facts.sourceEvidence[0].fileSha256, sha256(await readFile(f.source)));
  assert.deepEqual(facts.pageCandidates, []);
  assert.match(facts.unresolved[0].reason, /桥接/);
  await cli(['trace-page', f.host, f.location, '--task', f.options.taskFile]);
  assert.deepEqual(messages[1], facts);
  await cli(['trace-page', f.root, f.location, '--task', f.options.taskFile]);
  assert.deepEqual(messages[2], facts);
  await assert.rejects(tracePage(f.host, f.alias + ':1', f.options), /调用证据/);
  const other = runtimePlan(Buffer.from((await readFile(f.layout.rawCsv, 'utf8')).replaceAll('Sandbox access', 'Other')));
  const mixed = await tracePages(f.host, [...sources, ...other.sources], f.options);
  assert.equal(mixed.entries.length, 4);
  assert.ok(mixed.entries.slice(2).every(entry => entry.sourceUnavailable && entry.reason.includes('原扫描')));
  await writeFile(f.layout.scanJson, '{}');
  await assert.rejects(collectBaselineSources(f.plan, [f.options]), /扫描JSON来源已变化/);
});

test('KMP evidence and anchors reject unknown paths, publication changes and redirected source trees', async t => {
  const f = await setup(t);
  const route = f.plan.routeMap.routes[0];
  const collect = () => collectBaselineSources(f.plan, [f.options], { extract: true });
  await f.write(['composeApp', 'src', 'ohosArm64Main', 'kotlin', 'Other.kt'], 'fun other() = Unit');
  await assert.rejects(tracePage(f.host, f.alias.replace('Use.kt', 'Bridge.kt') + ':1', f.options), /调用证据/);
  route.sourceEvidence = [{ path: f.alias.replace('Use.kt', 'Other.kt'), startLine: 4, endLine: 4 }];
  await assert.rejects(collect(), /调用证据/);
  route.sourceEvidence[0].path = f.alias.replaceAll('/', '\\');
  const expected = [{ path: await realpath(f.source), sha256: sha256(await readFile(f.source)) }];
  assert.deepEqual(await collect(), expected);
  assert.match(route.sourceEvidence[0].text, /canAccess/);
  route.codeAnchors = [{ ...route.rowRefs[0], path: f.alias, line: 3, componentChain: [] }];
  await assert.rejects(collect(), /调用证据/);
  delete route.codeAnchors;
  route.targetPage = f.alias;
  await assert.rejects(collect(), /目标页面/);
  delete route.targetPage;
  const settings = path.join(f.root, 'settings.gradle.kts'), original = await readFile(settings);
  await writeFile(settings, '');
  await assert.rejects(collect(), /编译输入/);
  await writeFile(settings, original);
  const folder = path.dirname(f.source), outside = path.join(f.root, 'outside');
  await rename(folder, outside);
  await symlink(outside, folder, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(collect(), /编译输入/);
});

async function approveKotlinRepair(f, rowIds) {
  const { taskFile, projectPath } = f.options;
  const args = ['--task', taskFile, '--project', projectPath, '--mode', 'upgrade'];
  const { groups: [group] } = await csv(['prepare', ...args]);
  await csv(['prefilter-assessment', ...args]);
  await assert.rejects(prepareSmokeScope(f.directory, f.options, { mode: 'AFTER_ONLY', selection: rowIds,
    scope: 'IMPLEMENTATION', answer: '验证修改行', source: 'test:unapproved' }), /有效批准集合/);
  const target = [...args, '--group', group.id];
  const draftFile = path.join(f.root, 'assessment.json');
  await csv(['draft-assessment', ...target, '--output', draftFile]);
  const draft = JSON.parse(await readFile(draftFile));
  assert.equal(draft.solutionSource.adaptationSolutionCategory, 'CLEAR_FIX');
  const description = '移除两处 Swiper 回调主轴长度的重复密度换算';
  draft.items = [{ rowIds, category: '必须适配', outcome: 'PENDING', reason: '新版本回调已返回实际长度',
    solution: { scenario: 'Kotlin 读取滑动事件', proposal: description },
    compatibility: 'target26', evidence: [f.alias], changes: [], next: '调整调用' }];
  await writeFile(draftFile, JSON.stringify(draft));
  const { assessmentSha256 } = await csv(['import-assessment', ...target, '--input', draftFile]);
  const item = { id: 'kotlin-swiper', groupId: group.id, rowIds, assessmentSha256,
    action: 'APPLY_APPROVED_CHANGE', description };
  const proposal = await f.write(['proposal.json'], JSON.stringify({ narrative: item.description, items: [item] }));
  const plan = path.join(f.layout.deliveryDirectory, 'spec.md');
  const { proposalSha256 } = await csv(['prepare-spec', ...args, '--input', proposal, '--output', plan]);
  const decision = await f.write(['approval.json'], JSON.stringify({ plan, proposalSha256,
    approvedItemIds: [item.id], answer: '批准修改两处调用', source: 'test:approval' }));
  await csv(['record-approval', ...args, '--input', decision]);

  return async () => {
    const file = path.join(f.root, 'resolution.json');
    await csv(['draft-resolution', ...target, '--approval', item.id, '--output', file]);
    const patch = JSON.parse(await readFile(file));
    Object.assign(patch.updates[0], { next: '', changes: [item.description],
      resolution: { reason: '已修改两处调用', evidence: [f.alias] } });
    await writeFile(file, JSON.stringify(patch));
    await csv(['update-resolution', ...target, '--input', file]);
  };
}

for (const mode of ['AFTER_ONLY', 'COMPARE']) test(mode + ' freezes Kotlin calls, evidence and host inputs from the same task', async t => {
  const f = await setup(t, swiperFixture);
  const { plan, options, directory } = f;
  const compare = mode === 'COMPARE', packagesDirectory = path.join(directory, 'packages');
  const profile = await realpath(path.join(f.host, 'build-profile.json5')), kotlin = await realpath(f.source);
  const page = await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'Index.ets'], 'struct Index {}');
  const expected = new Set([profile, kotlin, await realpath(page), await realpath(f.helper)]);
  const selection = plan.sources[0].rows.map(row => row.rowId);
  assert.equal(selection.length, 2);
  const recordChanges = await approveKotlinRepair(f, selection);
  const { facts } = (await tracePages(f.host, plan.sources, options)).entries[0];
  const route = plan.routeMap.routes[0], c = plan.cases.cases[0];
  route.steps[0].target = 'Ability';
  const helperPath = f.alias.replace('Use.kt', 'Bridge.kt');
  route.sourceEvidence = [...facts.sourceEvidence, {
    path: helperPath, startLine: 1, endLine: 1, text: 'fun bridge(p: String) = check(p)',
  }];
  route.targetPage = 'entry/src/main/ets/Index.ets';
  route.codeAnchors = route.rowRefs.map(ref => ({ ...ref, path: f.alias, line: 4, componentChain: [
    { path: f.alias, line: 3, name: 'check' }, { path: helperPath, line: 1, name: 'bridge' },
    { path: route.targetPage, line: 1, name: 'Index' },
  ] }));
  await f.write(['runtime', 'route-map.json'], JSON.stringify(plan.routeMap));
  async function archive(phase, inputs, semanticBaseline) {
    const artifact = await f.write(['entry.hap'], hap(26));
    const build = await runBuild({ project: f.host, environment: { tools: {
      ohpm: { path: process.execPath }, hvigorw: { path: process.execPath } } },
      evidenceDirectory: path.join(f.root, 'build'), args: ['assembleApp'], inputFiles: inputs, artifactFiles: [artifact] },
    { run: async () => ({ exitCode: 0, stdout: 'fixture build', stderr: '' }) });
    await archiveFromReceipt(build.receiptPath, { phase, original: phase === 'before', packagesDirectory,
      ...(compare ? { evidenceVersion: 2 } : {}), semanticBaseline, deviceKind: 'emulator', product: 'default', module: 'entry',
      package: 'example.app', ability: 'Ability', target: '26', compatible: '22', sourceDescription: 'test fixture' });
  }
  if (compare) {
    await preparePageScope(directory, options);
    plan.routeMap = JSON.parse(await readFile(path.join(directory, 'route-map.json')));
    plan.routeMap.pageComparison.gaps = [{ rowRefs: route.rowRefs, reasonCode: 'PAGE_NOT_APPLICABLE',
      reason: 'Kotlin 回调仅计算数值，未用于界面渲染' }];
    await f.write(['runtime', 'route-map.json'], JSON.stringify(plan.routeMap));
    const inputs = await beforeBuildInputs(directory, []);
    assert.deepEqual(new Set(inputs), expected);
    await archive('before', inputs);
  }
  const authorization = { mode, selection, scope: 'IMPLEMENTATION', answer: '获批的两处调用', source: 'test' };
  await assert.rejects(prepareSmokeScope(directory, options, { ...authorization, selection: 'all' }), /不允许全量选择/);
  await prepareSmokeScope(directory, options, authorization);
  const spec = JSON.parse(await readFile(path.join(directory, 'test-spec.json')));
  plan.spec = { ...spec, points: plan.spec.points };
  c.assertions[0].branchId = 'B1';
  c.branches = [{ id: 'B1', pointId: 'confirm', routeId: 'home', state: {}, reset: '无业务数据',
    statePolicy: { kind: 'STATELESS', reason: '固定输入' }, trigger: [{ op: 'click', args: [{ key: 'input' }] }],
    navigation: [{ ...route.steps[0], id: 'S1', expectAnchor: { key: 'fixture' } }] }];
  await f.write(['runtime', 'test-spec.json'], JSON.stringify(plan.spec));
  await f.write(['runtime', 'test-cases.json'], JSON.stringify(plan.cases));
  const sealed = await sealTestSpec(directory, compare ? { beforeDirectory: packagesDirectory } : {});
  assert.deepEqual(new Set(sealed.requiredBuildInputs), expected);
  const original = await readFile(kotlin, 'utf8');
  await assert.rejects(verifySmokeScope(plan, { requireModified: true }), /尚未实施/);
  const modified = original.replaceAll(', 2f)', ')');
  assert.match(modified, /length\(eventId, 100f\); length\(eventId, 50f\)/);
  await writeFile(kotlin, modified);
  await recordChanges();
  await verifySmokeScope(plan, { requireModified: true });
  await archive('after', sealed.requiredBuildInputs, sealed.file);
  const run = await freezeRun(directory, plan, { mode, packagesDirectory, scripts: { C1: generateCaseTemplate(c) },
    ...(compare ? { semanticBaselineFile: sealed.file } : {}), python: 'python3',
    device: { serial: 'fake', api: '26', kind: 'emulator', instance: 'fixture' } });
  const { manifest } = await verifyRun(run);
  assert.deepEqual(manifest.packageIssues, []);
  for (const phase of compare ? ['before', 'after'] : ['after']) {
    const records = manifest.packages[phase].inputs.filter(input => input.path === kotlin);
    assert.equal(records.length, 1);
    assert.equal(records[0].sha256, sha256(phase === 'before' ? original : modified));
  }
});
