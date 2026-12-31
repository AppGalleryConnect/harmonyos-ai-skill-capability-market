import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { tracePage, tracePages, entryPaths } from '../../runtime/page-trace.mjs';
import { scanPageGraph } from '../../runtime/page-graph.mjs';
import { generatePageCases, resolveNavigation, writePageCases } from '../../runtime/page-cases.mjs';
import { hasMeasuredHit } from '../../runtime/hit-test.mjs';
import { validatePlan, createSource } from '../../runtime/contracts.mjs';
import { semanticUnits } from '../../runtime/semantic-baseline.mjs';
import { fixture } from './fixtures/runtime/plan.mjs';
import { renderTestReport } from '../../runtime/report-html.mjs';
import { applyObservations } from '../../runtime/judgments.mjs';
import { auditPages } from '../../runtime/page-audit.mjs';
import { pageIdentity } from '../../runtime/page-model.mjs';
import { portableRelative, sha256 } from '../io/fs-utils.mjs';
import { readVerification } from '../platform/task-view.mjs';
import { parseCodeLocation } from '../platform/paths.mjs';

test('启动弹窗容器和按钮必须具名且绑定修改前判据', () => {
  const plan = fixture(), pre = plan.cases.cases[0].preconditions;
  const original = semanticUnits(plan, 3);
  const popup = { id: 'intro', container: { key: 'dialog' }, button: { text: '关闭' } };
  pre.startupPopups = [popup];
  assert.doesNotThrow(() => validatePlan(plan));
  assert.notDeepEqual(semanticUnits(plan, 3), original);
  pre.startupPopups.push(popup);
  assert.throws(() => validatePlan(plan), /startupPopups.*重复/);
  delete pre.startupPopups;
  assert.deepEqual(semanticUnits(plan, 3), original);
});

test('白盒候选解析 ArkUI 资源引用、模块语言和实际控件属性', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-resource-hints-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const main = (...parts) => path.join(root, ...parts);
  async function write(parts, data) {
    const file = main(...parts);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }
  for (const [name, qualifier, value] of [['entry', 'base', 'Confirm'], ['entry', 'zh_CN', '确定'], ['shared', 'base', '继续']]) {
    await write([name, 'src', 'main', 'module.json5'], JSON.stringify({ module: { name } }));
    await write([name, 'src', 'main', 'resources', qualifier, 'element', 'string.json'],
      JSON.stringify({ string: [{ name: 'confirm', value }] }));
  }
  const source = ['entry', 'src', 'main', 'ets', 'Index.ets'];
  await write(source, "@Entry\n@Component\nstruct Index {\n  build() {\n    Button($r('app.string.confirm')) { Text('内文') }\n    TextInput({ placeholder: '请输入' })\n    Text($r(this.label))\n    TabContent().tabBar('工具')\n  }\n}");
  const facts = await tracePage(root, source.join('/') + ':5');
  const hints = facts.pageCandidates.find(candidate => candidate.name === 'Index').uiHints;
  const button = hints.find(item => item.component === 'Button');
  assert.equal(button.resource, 'app.string.confirm');
  assert.deepEqual(button.candidates.map(({ module, qualifier, value }) => [module, qualifier, value]),
    [['entry', 'base', 'Confirm'], ['entry', 'zh_CN', '确定'], ['shared', 'base', '继续']]);
  assert.ok(hints.some(item => item.component === 'Text' && item.text === '内文'));
  assert.ok(hints.some(item => item.attribute === 'placeholder' && item.text === '请输入'));
  assert.ok(hints.some(item => item.component === 'tabBar' && item.text === '工具'));
  assert.ok(hints.some(item => item.reason === 'DYNAMIC_RESOURCE'));
});

test('批量白盒保留重复行和缺文件，不把静态路径冒充业务覆盖', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-batch-trace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = path.join(root, 'features', 'nested');
  await mkdir(path.join(moduleRoot, 'src', 'main'), { recursive: true });
  await writeFile(path.join(root, 'build-profile.json5'), JSON.stringify({ modules: [{ name: 'entry', srcPath: path.relative(root, moduleRoot) }] }));
  await writeFile(path.join(moduleRoot, 'src', 'main', 'module.json5'), '{module:{name:"entry"}}');
  await writeFile(path.join(moduleRoot, 'Page.ets'), '@Entry\nstruct Page { build() { Button("OK") } }');
  const csv = Buffer.from('Code Location,Rule ID\r\nentry/Page.ets:2,A\r\nentry/Page.ets:2,B\r\nmissing.ets:1,C\r\n');
  const source = createSource(csv, 'app', 'all');
  const result = await tracePages(root, [source]);
  assert.equal(result.entries.length, 3);
  assert.equal(result.entries[0].facts.anchor.declaration.name, 'Page');
  assert.notEqual(result.entries[0].rowId, result.entries[1].rowId);
  assert.deepEqual(result.entries[0].facts, result.entries[1].facts);
  assert.equal(result.entries[0].facts.anchor.path, 'entry/Page.ets');
  assert.equal(result.entries[0].facts.anchor.projectRelative, 'features/nested/Page.ets');
  assert.equal(result.entries[2].sourceUnavailable, true);
  assert.match(result.entries[2].reason, /ENOENT/);
  assert.equal(result.sources[0].sha256, source.sha256);
  const invalid = structuredClone(source); invalid.rows.pop();
  await assert.rejects(tracePages(root, [invalid]), /来源身份/);
});

test('trace-page从组件声明反查引用页面，并为未唯一确认路径保留unresolved', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-page-trace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = path.join(root, 'entry', 'src', 'main', 'ets', 'components', 'Helper.ets');
  const page = path.join(root, 'entry', 'src', 'main', 'ets', 'pages', 'Index.ets');
  await mkdir(path.dirname(component), { recursive: true }); await mkdir(path.dirname(page), { recursive: true });
  await writeFile(component, 'export function confirmAction() {\n  return true;\n}\n');
  await writeFile(page, 'import { confirmAction } from "../components/Helper";\n@Entry\n@Component\nstruct Index {\n  build() { Button("OK").onClick(confirmAction) }\n}\n');
  const result = await tracePage(root, path.relative(root, component) + ':2');
  assert.equal(result.anchor.declaration.name, 'confirmAction');
  assert.ok(result.references.some(reference => reference.path === portableRelative(root, page)));
  assert.ok(result.pageCandidates.some(candidate => candidate.name === 'Index'));
  assert.deepEqual(result.unresolved, []);
  await assert.rejects(tracePage(root, path.join('..', 'outside.ets') + ':1'), /escapes project root|越出工程根目录/);
});

test('路由图读取route_map、main_pages、NavDestination及push和embed静态边', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-page-graph-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const main = path.join(root, 'entry', 'src', 'main');
  await mkdir(path.join(main, 'resources', 'base', 'profile'), { recursive: true });
  await mkdir(path.join(main, 'ets', 'pages'), { recursive: true });
  await writeFile(path.join(main, 'module.json5'), '{ module: { name: "entry", pages: "$profile:main_pages" } }');
  await writeFile(path.join(main, 'resources', 'base', 'profile', 'main_pages.json'), '{ src: ["pages/Index"], }');
  await writeFile(path.join(main, 'resources', 'base', 'profile', 'route_map.json'), '{ routerMap: [{ name: "Detail", pageSourceFile: "src/main/ets/pages/Detail.ets", buildFunction: "buildDetail" }] }');
  const index = path.join(main, 'ets', 'pages', 'Index.ets'), detail = path.join(main, 'ets', 'pages', 'Detail.ets');
  await writeFile(index, '@Entry\nstruct Index {\n  build() { buildDetail(); stack.pushPathByName("Detail", {}) }\n}');
  await writeFile(detail, '@Component\nstruct Detail {\n  build() { NavDestination() }\n}');
  const graph = await scanPageGraph(root);
  assert.equal(graph.routeMapFiles, 1);
  assert.ok(graph.pages.some(page => page.component === 'Index' && page.confidence === 'registered'));
  assert.ok(graph.pages.some(page => page.component === 'Detail' && page.kind === 'nav-destination'));
  assert.ok(graph.edges.some(edge => edge.type === 'push' && edge.to === 'route:entry:Detail'));
  assert.ok(graph.edges.some(edge => edge.type === 'embed' && edge.to === 'route:entry:Detail'));
});

test('页面用例按每个目标页生成并将route rowRefs限制在获批页面范围', () => {
  const plan = fixture(), refs = plan.sources[0].rows.map(row => ({ sourceId: 'app', rowId: row.rowId }));
  plan.routeMap.routes[0].targetPage = 'Index';
  plan.routeMap.routes[0].pageCompareRowRefs = [refs[0]];
  scopeFor(plan, [refs[0]]);
  const generated = generatePageCases(plan.routeMap, plan.spec, plan.cases.cases);
  const pageCase = generated.cases.find(item => item.type === 'page');
  assert.ok(pageCase.id.startsWith('page_'));
  assert.equal(pageCase.draft, true);
  assert.equal(pageCase.assertions[0].rowRefs.length, 1);
  assert.deepEqual(pageCase.steps.filter(step => step.action === 'capture-page').map(step => step.region), ['target']);
  assert.equal(pageCase.capturePoints.filter(cp => cp.region === 'target').length, 1);
  plan.cases = generated;
  scopeFor(plan, [refs[0]]);
  assert.throws(() => validatePlan(plan), /仍是草稿/);
  finalizePage(pageCase);
  assert.equal(validatePlan(plan).cases, 2);
  assert.throws(() => generatePageCases(plan.routeMap, plan.spec, generated.cases), /标识冲突/);
});

test('HTML报告页面对比章节并排显示前后图、差异和rowId', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-page-report-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const plan = fixture(), ref = { sourceId: 'app', rowId: plan.sources[0].rows[0].rowId };
  const before = path.join(root, 'before.jpg'), after = path.join(root, 'after.jpg');
  await writeFile(path.join(root, 'before-target.jpg'), 'before-target'); await writeFile(path.join(root, 'after-target.jpg'), 'after-target');
  await writeFile(before, 'before'); await writeFile(after, 'after'); await mkdir(path.join(root, 'inputs'));
  await writeFile(path.join(root, 'inputs', 'plan.json'), JSON.stringify(plan));
  await writeFile(path.join(root, 'manifest.json'), JSON.stringify({ createdAt: '2026-11-13T00:00:00Z', packages: {} }));
  const summary = { runId: 'R1', mode: 'COMPARE', device: { serial: 'D1', api: '26' }, packages: {}, executionStatus: 'FINISHED',
    sources: [], rows: [], phases: {}, problems: [], counts: { selected: 0, complete: 0, comparable: 0, compared: 0, afterPassed: 0, afterFailed: 0, visuallyVerified: 0 },
    pageComparisons: [{ routeId: 'home', targetPage: 'Index', rowRefs: [ref], difference: 'EXPECTED_CHANGE',
      reason: 'spec与官方描述范围内变化', specSource: 'spec.md#item-1', officialSource: '官方变更章节',
      evidence: [{ phase: 'before', captureId: 'overview', screenshot: path.basename(before) }, { phase: 'after', captureId: 'overview', screenshot: path.basename(after) },
        { phase: 'before', captureId: 'target', screenshot: 'before-target.jpg' }, { phase: 'after', captureId: 'target', screenshot: 'after-target.jpg' }] }] };
  const html = await renderTestReport(root, summary);
  assert.match(html, /页面前后对比/); assert.match(html, /符合预期变化/); assert.match(html, /spec\.md#item-1/);
  assert.ok(html.includes(ref.rowId)); assert.match(html, /before\.jpg/); assert.match(html, /after\.jpg/);
  assert.match(html, /before-target\.jpg/); assert.match(html, /after-target\.jpg/); assert.match(html, /导航路径 home/);
});

function scopeFor(plan, refs = plan.routeMap.routes.flatMap(route => route.pageCompareRowRefs ?? [])) {
  for (const route of plan.routeMap.routes) if (route.pageCompareRowRefs?.length) {
    route.steps.forEach(step => { step.desc ??= '启动后核对Index'; step.expectPage ??= 'Index'; });
    route.codeAnchors = route.pageCompareRowRefs.map(ref => {
      const source = plan.sources.find(source => source.sourceId === ref.sourceId), row = source.rows.find(row => row.rowId === ref.rowId);
      const location = parseCodeLocation(row.codeLocation);
      return { ...ref, path: location.file, line: location.line, componentChain: [{ path: location.file, line: location.line, name: 'Index' }] };
    });
  }
  refs = [...new Map(refs.map(ref => [JSON.stringify(ref), ref])).values()];
  plan.spec.classifications = [{ category: '可选适配', rowRefs: plan.sources.flatMap(source => source.rows.filter(row => row.selected).map(row => ({ sourceId: source.sourceId, rowId: row.rowId }))) }];
  plan.routeMap.pageComparison = { schemaVersion: 1, mode: 'COMPARE', gaps: [], bindings: plan.sources.map(source => {
    const approvedRows = refs.filter(ref => ref.sourceId === source.sourceId).map(ref => ({ rowId: ref.rowId, category: '可选适配', action: 'ACCEPT_NEW_BEHAVIOR',
      approvalId: 'accept-toast', assessmentSha256: 'assessment-hash', specSha256: 'spec-hash', answer: '接受新行为', source: 'conversation:1' }));
    return { sourceId: source.sourceId, sourceSha256: source.sha256, selectedRowIds: source.rows.filter(row => row.selected).map(row => row.rowId), taskFile: path.join(os.tmpdir(), 'task.json'), projectPath: os.tmpdir(), approvedRows, basisSha256: sha256(JSON.stringify(approvedRows)) };
  }) };
  return plan;
}
function finalizePage(c) {
  delete c.draft;
  for (const b of c.branches ?? []) b.trigger = [{ op: 'click', args: [{ text: '确定' }] }];
}
function pageFixture(csv) {
  const plan = fixture(csv);
  plan.routeMap.routes[0].targetPage = 'Index'; plan.routeMap.routes[0].pageCompareRowRefs = plan.routeMap.routes[0].rowRefs;
  scopeFor(plan); plan.cases = generatePageCases(plan.routeMap, plan.spec, plan.cases.cases);
  for (const c of plan.cases.cases) finalizePage(c);
  return plan;
}
function pageEvidence(plan) {
  const c = plan.cases.cases.find(c => c.type === 'page'), phases = {}, evidence = [];
  for (const phase of ['before', 'after']) {
    const captures = c.capturePoints.map(cp => ({ captureId: cp.id, screenshotSha256: phase + cp.id, layoutSha256: 'tree-' + phase + cp.id,
      screenshot: phase + '-' + cp.id + '.png', layoutTree: phase + '-' + cp.id + '.json' }));
    phases[phase] = { [c.id]: { valid: true, dataVerified: true, branches: Object.fromEntries(c.branches.map(b => [b.id, { valid: true }])), captures } };
    for (const capture of captures) evidence.push({ ...capture, caseId: c.id, phase, targetFullyVisible: true });
  }
  return { c, phases, check: { caseId: c.id, branchId: c.branches[0].id, routeId: c.routeId, targetPage: plan.routeMap.routes[0].targetPage,
    rowRefs: plan.routeMap.routes[0].rowRefs, difference: 'SAME', reason: '已核对两阶段同一分支的目标图', evidence } };
}

test('page-cases实际写回已有文件，保留功能用例；重复调用不覆盖人工修改', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-page-write-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const plan = pageFixture(); plan.cases.cases = plan.cases.cases.filter(c => c.type !== 'page');
  const [binding] = plan.routeMap.pageComparison.bindings;
  plan.spec.requireFunctionalCoverage = true;
  plan.spec.smoke = { schemaVersion: 1, mode: 'COMPARE', semanticBaselineRequired: true, bindings: [{
    ...binding, mode: 'COMPARE', testContract: 2, rowIds: binding.selectedRowIds, assessments: binding.approvedRows,
    answer: '全部选中行', source: 'test'
  }] };
  const functional = plan.cases.cases[0];
  functional.branches = [{ id: 'B1', pointId: 'confirm', routeId: 'home', state: {}, reset: '重新打开页面',
    statePolicy: { kind: 'STATELESS', reason: '此夹具无可变状态' }, trigger: [{ op: 'click', args: [{ text: '确定' }] }],
    navigation: [{ ...plan.routeMap.routes[0].steps[0], id: 'S1', expectAnchor: { text: '确定' } }] }];
  functional.assertions[0].branchId = 'B1';
  for (const [name, data] of Object.entries({ 'route-map.json': plan.routeMap, 'test-spec.json': plan.spec, 'sources.json': plan.sources, 'test-cases.json': plan.cases }))
    await writeFile(path.join(root, name), JSON.stringify(data));
  await assert.rejects(writePageCases(root), /先构建并归档 before/);
  const packages = path.join(root, 'packages');
  await mkdir(path.join(packages, 'before'), { recursive: true });
  await writeFile(path.join(packages, 'before', 'package.json'), JSON.stringify({
    phase: 'before', original: true, evidenceVersion: 2, buildBinding: { files: [] }
  }));
  await writePageCases(root);
  const result = await readFile(path.join(root, 'test-cases.json'), 'utf8'), generated = JSON.parse(result);
  assert.deepEqual(generated.cases[0], plan.cases.cases[0]); assert.equal(generated.cases.filter(c => c.type === 'page').length, 1);
  assert.throws(() => validatePlan({ ...plan, cases: generated }, { allowDraftPages: true }), /缺少状态策略/);
  await assert.rejects(writePageCases(root), /标识冲突/); assert.equal(await readFile(path.join(root, 'test-cases.json'), 'utf8'), result);
});

test('页面范围拒绝未获批/无需适配行及漏行，允许无可视页面具名缺口，兼容旧计划', () => {
  assert.doesNotThrow(() => validatePlan(fixture()));
  const plan = pageFixture(); assert.doesNotThrow(() => validatePlan(plan));
  const missing = structuredClone(plan); missing.routeMap.routes[0].pageCompareRowRefs = [missing.routeMap.routes[0].rowRefs[0]];
  missing.cases.cases = missing.cases.cases.filter(c => c.type !== 'page');
  assert.throws(() => validatePlan(missing), /缺少目标页或具名缺口/);
  const unapproved = structuredClone(plan), binding = unapproved.routeMap.pageComparison.bindings[0];
  binding.approvedRows.pop(); binding.basisSha256 = sha256(JSON.stringify(binding.approvedRows));
  assert.throws(() => validatePlan(unapproved), /未获批或无需适配行/);
  const wrong = structuredClone(plan); wrong.spec.classifications[0].category = '无需适配';
  assert.throws(() => validatePlan(wrong), /分类/);
  const gap = structuredClone(plan); delete gap.routeMap.routes[0].pageCompareRowRefs;
  gap.cases.cases = gap.cases.cases.filter(c => c.type !== 'page');
  gap.routeMap.pageComparison.gaps = [{ rowRefs: gap.routeMap.routes[0].rowRefs, reasonCode: 'NO_VISIBLE_PAGE', reason: 'Ability后台生命周期没有页面' }];
  assert.doesNotThrow(() => validatePlan(gap));
});

test('同一目标页多入口只生成一个用例，逐分支独立采证并保留路线', () => {
  const plan = pageFixture(), route = structuredClone(plan.routeMap.routes[0]); route.id = 'alternate';
  plan.routeMap.routes.push(route); plan.spec.points.push({ ...structuredClone(plan.spec.points[0]), id: 'cancel', routeId: route.id, trigger: '取消弹窗' });
  const generated = generatePageCases(plan.routeMap, plan.spec); assert.equal(generated.cases.length, 1);
  const c = generated.cases[0]; assert.deepEqual(c.routeIds, ['home', 'alternate']); assert.equal(c.capturePoints.length, 2);
  assert.equal(new Set(c.capturePoints.map(cp => cp.id)).size, 2);
  const branchSteps = c.steps.filter(step => ['trigger-row-branch', 'capture-page'].includes(step.action));
  assert.deepEqual(branchSteps.map(step => step.action), ['trigger-row-branch', 'capture-page', 'trigger-row-branch', 'capture-page']);
  plan.cases = generated; finalizePage(c); assert.doesNotThrow(() => validatePlan(plan));
});

test('同一页面分支同时断言功能并采集视觉，保留原始行关联', () => {
  const plan = pageFixture();
  const point = plan.spec.points[0];
  point.functionalExpectation = { before: true, after: true };
  plan.spec.requireFunctionalCoverage = true;
  plan.cases = generatePageCases(plan.routeMap, plan.spec, [], { shared: true });
  const [c] = plan.cases.cases;
  finalizePage(c);
  assert.equal(c.branches.length, 1);
  assert.deepEqual(c.assertions.map(a => a.kind), ['visual', 'functional']);
  const target = c.capturePoints.find(cp => cp.region === 'target');
  assert.equal(target.assertionIds.length, 2);
  assert.deepEqual(c.assertions[1].rowRefs, point.rowRefs);
  assert.doesNotThrow(() => validatePlan(plan));
});

test('共享页面断言在准备阶段校验两阶段预期，历史运行保留原判据', () => {
  const plan = pageFixture();
  const point = plan.spec.points[0];
  point.functionalExpectation = { before: { value: 0, visible: false }, after: '' };
  plan.cases = generatePageCases(plan.routeMap, plan.spec, [], { shared: true });
  const [c] = plan.cases.cases;
  finalizePage(c);
  const assertion = c.assertions.find(a => a.kind === 'functional');
  assertion.beforeExpected = { visible: false, value: 0 };
  assert.doesNotThrow(() => validatePlan(plan));
  for (const phase of ['before', 'after']) {
    const invalid = structuredClone(plan);
    invalid.cases.cases[0].assertions.find(a => a.kind === 'functional')[phase + 'Expected'] = '其他弹层';
    assert.throws(() => validatePlan(invalid), new RegExp(phase + ' 预期与测试点 confirm 不一致'));
    assert.doesNotThrow(() => validatePlan(invalid, { checkPointBindings: false }));
  }
});

test('页面分支允许同一弹层调用的多条扫描行，拒绝跨弹层合并', () => {
  const makePlan = line => pageFixture(Buffer.from([
    'Code Location,Api Definition,Rule ID',
    'entry/Settings.ets:115,bindSheet(isShow: boolean),A',
    `entry/Settings.ets:${line},bindSheet(isShow: boolean),B`,
  ].join('\r\n')));
  assert.doesNotThrow(() => validatePlan(makePlan(115)));
  const mixed = makePlan(131);
  assert.throws(() => validatePlan(mixed), /confirm.*不同 bindSheet/);
  assert.doesNotThrow(() => validatePlan(mixed, { checkPointBindings: false }));
});

test('页面审计只接受完整同例同点前后证据，拒绝功能用例图片、漏图、错点及区域未完整入镜', () => {
  const plan = pageFixture(), { phases, check } = pageEvidence(plan);
  const problems = []; assert.equal(auditPages(plan, phases, 'COMPARE', { pageChecks: [check] }, problems)[0].difference, 'SAME'); assert.deepEqual(problems, []);
  for (const mutate of [
    check => check.evidence.pop(),
    check => { check.evidence[0].caseId = 'C1'; },
    check => { check.evidence[0].captureId = 'different'; },
    check => { check.evidence[0].screenshotSha256 = 'old'; },
    check => { check.evidence.find(e => e.captureId.startsWith('target')).targetFullyVisible = false; },
  ]) { const invalid = structuredClone(check); mutate(invalid); assert.equal(auditPages(plan, phases, 'COMPARE', { pageChecks: [invalid] }, [])[0].difference, 'UNVERIFIED'); }
  const absent = structuredClone(phases); for (const phase of Object.values(absent)) for (const record of Object.values(phase)) record.captures = [];
  assert.equal(auditPages(plan, absent, 'COMPARE', { pageChecks: [check] }, [])[0].difference, 'UNVERIFIED');
  assert.equal(auditPages(plan, phases, 'COMPARE', { pageChecks: [check, check] }, [])[0].difference, 'UNVERIFIED');
});

test('最终runtime登记读取页面差异：非预期为FAIL、未验证为UNVERIFIED，按rowId限定', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-page-verification-')); t.after(() => rm(root, { recursive: true, force: true }));
  const p = fixture(), rowId = p.sources[0].rows[0].rowId;
  const audit = { mode: 'COMPARE', sources: [{ sourceId: 'app', sha256: p.sources[0].sha256 }], problems: [],
    rows: [{ sourceId: 'app', rowId, coverage: 'COMPLETE', compared: true, after: { functional: 'PASS', visual: 'PASS' } }],
    pageComparisons: [{ rowRefs: [{ sourceId: 'app', rowId }], difference: 'UNEXPECTED_CHANGE' }] };
  await writeFile(path.join(root, 'screenshots-by-source.json'), '{}');
  for (const [difference, expected] of [['UNEXPECTED_CHANGE', 'FAIL'], ['UNVERIFIED', 'UNVERIFIED'], ['SAME', 'PASS'], ['EXPECTED_CHANGE', 'PASS']]) {
    audit.pageComparisons[0].difference = difference; await writeFile(path.join(root, 'audit.json'), JSON.stringify(audit));
    const actual = await readVerification({ participant: { outputLayout: { deliveryDirectory: root } }, raw: { sha256: p.sources[0].sha256 } }, { kind: 'runtime', sourceId: 'app', rowIds: [rowId], record: 'audit.json' });
    assert.equal(actual.status, expected);
  }
});

test('trace-page跨helper与组件递归追踪别名import，局部变量/字符串/注释不改变所属声明', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-chain-')); t.after(() => rm(root, { recursive: true, force: true }));
  const ets = path.join(root, 'entry', 'src', 'main', 'ets');
  for (const folder of ['utils', 'components', 'pages']) await mkdir(path.join(ets, folder), { recursive: true });
  const helper = path.join(ets, 'utils', 'helper.ets');
  await writeFile(helper, 'export function showNotice() {\n  const message = "} struct Fake {";\n  const pattern = /[{}]/;\n  prompt.showToast({message});\n}\n');
  await writeFile(path.join(ets, 'components', 'Panel.ets'), 'import {showNotice as notify} from "../utils/helper";\n@Component\nstruct Panel {\n confirm() { notify() }\n build() { Button("确定").onClick(() => this.confirm()) }\n}\n');
  await writeFile(path.join(ets, 'pages', 'Index.ets'), 'import {Panel} from "../components/Panel";\n@Entry\nstruct Index {\n build() { Panel() }\n}\n');
  await writeFile(path.join(ets, 'pages', 'Unrelated.ets'), '@Entry\nstruct Unrelated {\n build() { Text("showNotice"); /* showNotice() */ }\n}\n');
  const result = await tracePage(root, path.relative(root, helper) + ':4');
  assert.equal(result.anchor.declaration.name, 'showNotice');
  assert.deepEqual(result.pageCandidates.map(page => page.name), ['Index']);
  assert.ok(result.componentChain.some(component => component.name === 'Panel'));
  assert.ok(result.pageCandidates[0].entryPaths.length);
  assert.deepEqual(result.unresolved, []);
  const direct = await tracePage(root, path.relative(root, path.join(ets, 'pages', 'Index.ets')) + ':4');
  assert.deepEqual(direct.pageCandidates.map(page => page.name), ['Index']);
});

test('页面反查覆盖pages目录外NavDestination与逆向多跳入口，动态跳转保留unresolved', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-nav-chain-')); t.after(() => rm(root, { recursive: true, force: true }));
  const main = path.join(root, 'entry', 'src', 'main'), ets = path.join(main, 'ets');
  await mkdir(path.join(main, 'resources', 'base', 'profile'), { recursive: true }); await mkdir(path.join(ets, 'views'), { recursive: true });
  await writeFile(path.join(main, 'module.json5'), '{module:{name:"entry",pages:"$profile:main_pages"}}');
  await writeFile(path.join(main, 'resources', 'base', 'profile', 'main_pages.json'), '{src:["views/Index"]}');
  await writeFile(path.join(main, 'resources', 'base', 'profile', 'route_map.json'), '{routerMap:[{name:"Middle",pageSourceFile:"src/main/ets/views/Middle.ets"},{name:"Detail",pageSourceFile:"src/main/ets/views/Detail.ets"}]}');
  await writeFile(path.join(ets, 'views', 'Index.ets'), '@Entry({routeName: "Index"})\nstruct Index { build() { Button("GO").onClick(() => stack.pushPathByName("Middle", {})) } }');
  await writeFile(path.join(ets, 'views', 'Middle.ets'), '@Component\nstruct Middle { build() { NavDestination() { Button("GO").onClick(() => stack.pushPathByName("Detail", {})) } } }');
  const detail = path.join(ets, 'views', 'Detail.ets');
  await writeFile(detail, '@Component\nstruct Detail {\n build() { NavDestination() { Text("Hello") } }\n}');
  let result = await tracePage(root, path.relative(root, detail) + ':3');
  assert.deepEqual(result.pageCandidates.map(page => page.name), ['Detail']);
  assert.equal(result.pageCandidates[0].entryPaths[0].edges.length, 2);
  await writeFile(detail, '@Component\nstruct Detail {\n build() { NavDestination() { Text("Hello") } }\n open(name: string) { stack.pushPathByName(name, {}) }\n}');
  result = await tracePage(root, path.relative(root, detail) + ':3');
  assert.ok(result.unresolved.some(item => item.reason === 'dynamic-route'));
});

test('Windows反斜杠/大小写与图中的便携路径一致；符号链接或junction越界明确拒绝', async t => {
  const graph = { nodes: [{ id: 'home', page: 'entry/src/main/ets/Index.ets', entry: true }, { id: 'detail', page: 'entry/src/main/ets/Detail.ets' }], edges: [{ from: 'home', to: 'detail' }] };
  const target = path.win32.join('ENTRY', 'src', 'main', 'ets', 'DETAIL.ets');
  assert.equal(entryPaths(graph, target, 'win32')[0].entry, 'home');
  assert.equal(pageIdentity(target, 'win32'), pageIdentity(graph.nodes[1].page, 'win32'));
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-trace-link-')), outside = await mkdtemp(path.join(os.tmpdir(), 'runtime-trace-outside-'));
  t.after(() => rm(root, { recursive: true, force: true })); t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(path.join(outside, 'Out.ets'), 'function outside() {}');
  await symlink(outside, path.join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(tracePage(root, path.join('linked', 'Out.ets') + ':1'), /越出工程根目录/);
});

test('静态页采完整目标并校验无交互触发，导航引用随路线展开', () => {
  const plan = fixture(), route = plan.routeMap.routes[0];
  route.targetPage = 'Index';
  route.pageCompareRowRefs = plan.spec.points[0].rowRefs;
  scopeFor(plan);
  plan.spec.points[0].captureMode = 'static';
  plan.cases = generatePageCases(plan.routeMap, plan.spec, plan.cases.cases);
  const page = plan.cases.cases.at(-1);
  page.draft = false;
  assert.deepEqual(page.capturePoints.map(cp => cp.region), ['target']);
  page.branches[0].navigation = [{ routeStep: 'S1', expectAnchor: { text: 'Index' } }];
  plan.cases = resolveNavigation(plan.cases, plan.routeMap);
  assert.equal(plan.cases.cases.at(-1).branches[0].navigation[0].action, route.steps[0].action);
  validatePlan(plan);

  const input = { action: 'input', locator: { hint: 'Search' }, desc: '输入选定检索词' };
  route.steps.push(input);
  const navigation = plan.cases.cases.at(-1).branches[0].navigation;
  navigation.push({ ...input, id: 'S2', expectAnchor: { text: 'Results' } });
  assert.throws(() => validatePlan(plan), /navigation\.S2\.text/);
  assert.doesNotThrow(() => validatePlan(plan, { checkNavigation: false }));
  input.text = navigation[1].text = 'Example';
  validatePlan(plan);
  input.locator = navigation[1].locator = { container: 'Search' };
  assert.throws(() => validatePlan(plan), /navigation\.S2\.locator/);
  route.steps.pop(); navigation.pop();
  plan.cases.cases.at(-1).branches[0].trigger = [{ op: 'click', args: [{ text: '打开' }] }];
  assert.throws(() => validatePlan(plan), /静态首屏/);
});

test('简式审阅填入真实观察并保留模板中的证据身份', () => {
  const identity = { caseId: 'C1', phase: 'after', captureId: 'header' };
  const template = { schemaVersion: 2, runId: 'one', reviews: [{ ...identity, screenshotSha256: 'original' }], checks: [], pageChecks: [] };
  const review = { ...identity, imageObservation: '标题完整入镜', layoutObservation: '标题位于窗口内', targetFullyVisible: true };
  const input = { reviewer: 'host', runId: 'one', reviews: [review] };
  const result = applyObservations(template, input);
  assert.equal(result.reviews[0].screenshotSha256, 'original');
  assert.equal(result.reviews[0].status, 'REVIEWED');
  assert.throws(() => applyObservations(template, { ...input, reviews: [{ ...review, screenshotSha256: 'other' }] }), /只读字段/);
  assert.throws(() => applyObservations(template, { ...input, runId: 'old' }), /runId/);
});

test('新冒烟保留已核实的路线锚点并在同一业务分支核验状态与热区差带', () => {
  const csv = Buffer.from('Code Location,Rule ID\r\nentry/Page.ets:3,CH2026031846233\r\n');
  const plan = pageFixture(csv);
  const route = plan.routeMap.routes[0], point = plan.spec.points[0];
  const [binding] = plan.routeMap.pageComparison.bindings;
  plan.spec.requireFunctionalCoverage = true;
  plan.spec.smoke = { schemaVersion: 1, mode: 'COMPARE', semanticBaselineRequired: true, bindings: [{
    ...binding, mode: 'COMPARE', testContract: 3, rowIds: binding.selectedRowIds, assessments: binding.approvedRows,
    answer: '验证热区', source: 'reply'
  }] };
  point.initialState = { selected: false };
  point.functionalExpectation = { before: false, after: false };
  point.hitTest = { axis: 'y', originalRange: [0, 1], changedRange: [-2 / 28, 1 + 2 / 28], basis: '夹具按钮 28vp，新默认 32vp' };
  route.steps[0].expectAnchor = { key: 'list-page' };
  plan.cases = generatePageCases(plan.routeMap, plan.spec);
  const [c] = plan.cases.cases;
  finalizePage(c);
  const [branch] = c.branches;
  assert.deepEqual(branch.navigation[0].expectAnchor, route.steps[0].expectAnchor);
  assert.equal(c.combined, true);
  assert.equal(branch.statePolicy.kind, 'STATEFUL');
  assert.throws(() => validatePlan(plan), /差异带/);
  branch.trigger = [{ op: 'click_at', args: [{ key: 'toggle' }, 0.5, 0.5] }];
  assert.throws(() => validatePlan(plan), /差异带/);
  branch.trigger[0].args[2] = -0.04;
  assert.equal(validatePlan(plan).cases, 1);
  const touch = { locator: { key: 'toggle' }, relative: [0.5, -0.04], bounds: [5, 10, 55, 60], pixel: [30, 8] };
  assert.equal(hasMeasuredHit(branch.trigger, point.hitTest, [touch]), true);
  assert.equal(hasMeasuredHit(branch.trigger, point.hitTest, [{ ...touch, pixel: [30, 10] }]), false);
  assert.equal(hasMeasuredHit(branch.trigger, point.hitTest, []), false);
  branch.state = {};
  assert.throws(() => validatePlan(plan), /initialState/);
  branch.state = { selected: false };
  c.phaseActions = { probe: { source: '两阶段定位', before: branch.trigger, after: [{ op: 'click', args: [{ key: 'toggle' }] }] } };
  delete branch.trigger;
  branch.phaseTrigger = 'probe';
  assert.throws(() => validatePlan(plan), /差异带/);
  plan.spec.gaps = [{ pointId: point.id, kind: 'functional', evidenceKind: 'hitTest', rowRefs: point.rowRefs, reason: '当前设备边界无法可靠定位' }];
  assert.doesNotThrow(() => validatePlan(plan));
  plan.spec.gaps = [];
  plan.spec.smoke.bindings[0].testContract = 2;
  assert.doesNotThrow(() => validatePlan(plan));
});
