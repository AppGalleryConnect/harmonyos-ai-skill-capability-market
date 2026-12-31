import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { auditPages, summarizePages } from '../../runtime/page-audit.mjs';
import { semanticUnits, semanticHash, verifySemanticBaseline, validateAllowedChange } from '../../runtime/semantic-baseline.mjs';
import { recoveryWork } from '../../runtime/regression.mjs';
import { archivePackage } from '../../runtime/runs.mjs';
import { runBuild } from '../../toolchain/build.mjs';
import { readVerification } from '../platform/task-view.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { fixture } from './fixtures/runtime/plan.mjs';
import { hap } from './fixtures/runtime/hap.mjs';

async function temporary(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'comparison 中文 ')));
  t.after(() => rm(root, { recursive: true, force: true })); return root;
}
function pageSetup() {
  const plan = fixture(), refs = plan.spec.points[0].rowRefs;
  Object.assign(plan.routeMap.routes[0], { targetPage: 'Index', pageCompareRowRefs: refs });
  const c = { id: 'PAGE', type: 'page', pageJudgmentVersion: 2, routeId: 'home', branches: [], assertions: [], capturePoints: [] };
  for (const [i, ref] of refs.entries()) {
    const branchId = `B${i}`; c.branches.push({ id: branchId });
    c.assertions.push({ id: `A${i}`, branchId, rowRefs: [ref] });
    for (const region of ['overview', 'target']) c.capturePoints.push({ id: `${region}${i}`, branchId, region });
  }
  plan.cases.cases = [c];
  const phases = Object.fromEntries(['before', 'after'].map(phase => [phase, { PAGE: { valid: true, dataVerified: false,
    branches: { B0: { valid: false }, B1: { valid: true } },
    captures: c.capturePoints.filter(cp => cp.branchId === 'B1').map(cp => ({ captureId: cp.id, screenshotSha256: phase + cp.id, layoutSha256: 'tree' })) } }]));
  const checks = c.branches.map((b, i) => ({ caseId: 'PAGE', branchId: b.id, targetPage: 'Index', rowRefs: [refs[i]],
    difference: 'SAME', reason: 'actual image observations', evidence: ['before', 'after'].flatMap(phase =>
      phases[phase].PAGE.captures.filter(cp => c.capturePoints.find(p => p.id === cp.captureId).branchId === b.id)
        .map(cp => ({ ...cp, phase, caseId: 'PAGE', targetFullyVisible: true }))) }));
  return { plan, refs, c, phases, checks };
}

test('页面A受阻或异常不污染同页B的行级验收，报告仍按页汇总', async t => {
  const { plan, refs, phases, checks } = pageSetup(), problems = [];
  const pages = auditPages(plan, phases, 'COMPARE', { pageChecks: checks }, problems);
  assert.deepEqual(pages.map(p => p.difference), ['UNVERIFIED', 'SAME']);
  assert.deepEqual(pages[1].rowRefs, [refs[1]]);
  const grouped = summarizePages(pages); assert.equal(grouped.length, 1); assert.equal(grouped[0].branches.length, 2);
  const root = await temporary(t);
  const audit = { rowStatusVersion: 1, globalProblems: [], sources: plan.sources, mode: 'COMPARE', pageComparisons: pages,
    rows: refs.map(ref => ({ ...ref, coverage: 'COMPLETE', compared: true, after: { functional: 'PASS', visual: 'PASS' } })) };
  await writeFile(path.join(root, 'audit.json'), JSON.stringify(audit)); await writeFile(path.join(root, 'screenshots-by-source.json'), '{}');
  const state = { participant: { outputLayout: { deliveryDirectory: root } }, raw: { sha256: plan.sources[0].sha256 } };
  const reference = { kind: 'runtime', record: 'audit.json', sourceId: 'app', rowIds: refs.map(r => r.rowId) };
  let actual = await readVerification(state, reference);
  assert.deepEqual(Object.values(actual.rowStatuses), ['UNVERIFIED', 'PASS']);
  audit.pageComparisons[0].difference = 'UNEXPECTED_CHANGE'; await writeFile(path.join(root, 'audit.json'), JSON.stringify(audit));
  actual = await readVerification(state, reference); assert.deepEqual(Object.values(actual.rowStatuses), ['FAIL', 'PASS']);
});

test('语义冻结允许补定位，拒绝修改预期、漏分支、复验缩小断言', () => {
  const plan = fixture(), units = semanticUnits(plan), baseline = { schemaVersion: 1, units, sha256: semanticHash(units) };
  plan.cases.cases[0].preconditions.startAnchor = { key: 'real-device-id' };
  assert.doesNotThrow(() => verifySemanticBaseline(baseline, plan));
  const changed = structuredClone(plan); changed.cases.cases[0].assertions[0].afterExpected = 'actual-after';
  assert.throws(() => verifySemanticBaseline(baseline, changed), /测试语义已变化/);
  const subset = structuredClone(plan); subset.sources[0].rows[1].selected = false;
  assert.throws(() => verifySemanticBaseline(baseline, subset), /范围已变化/);
  subset.spec.smoke = { bindings: [{ regressionSubset: true }] };
  assert.throws(() => verifySemanticBaseline(baseline, subset), /范围已变化/);
  const omitted=new Set(Object.keys(units).slice(1));
  assert.doesNotThrow(() => verifySemanticBaseline(baseline, subset,omitted));
  subset.cases.cases[0].assertions = [];
  assert.throws(() => verifySemanticBaseline(baseline, subset,omitted), /测试语义已变化/);
});

test('新独立基线冻结两阶段的业务控件、列表对象和落点；旧基线仍按原规则复核', () => {
  const plan = fixture(), c = plan.cases.cases[0];
  c.assertions[0].branchId = 'B1';
  c.branches = [{ id: 'B1', pointId: c.assertions[0].pointId, phaseTrigger: 'act' }];
  const scope = { type: 'ListItem', contains: { text: '条目一' } };
  c.phaseActions = { act: {
    before: [{ op: 'click', args: [{ text: '删除' }, scope] }],
    after: [{ op: 'click_at', args: [{ key: 'delete' }, 0.5, 1.04, scope] }],
  } };
  function baseline(schemaVersion) {
    const units = semanticUnits(structuredClone(plan), schemaVersion);
    return { schemaVersion, units, sha256: semanticHash(units) };
  }
  const current = baseline(3), historical = baseline(2);
  for (const [phase, index, value] of [['before', 0, { text: '其他页签' }],
    ['after', 0, { key: 'other' }], ['after', 2, 0.5], ['after', 3, { contains: { text: '条目二' } }]]) {
    const changed = structuredClone(plan);
    changed.cases.cases[0].phaseActions.act[phase][0].args[index] = value;
    assert.throws(() => verifySemanticBaseline(current, changed), /测试语义已变化/);
    if (index === 0) assert.doesNotThrow(() => verifySemanticBaseline(historical, changed));
  }
  c.phaseActions.act.after[0].args[0].type = 'Button';
  assert.doesNotThrow(() => verifySemanticBaseline(current, plan));
  const typed = baseline(3);
  c.phaseActions.act.after[0].args[0].type = 'Text';
  assert.throws(() => verifySemanticBaseline(typed, plan), /测试语义已变化/);
});

test('归档将修改前语义与原始源码绑定，晚冻结或原始输入漂移拒绝归档', async t => {
  const root = await temporary(t), source = path.join(root, 'Page.ets'), artifact = path.join(root, 'entry.hap');
  await writeFile(source, 'original'); await writeFile(artifact, hap(26));
  const units = semanticUnits(fixture()), baseline = { schemaVersion: 1, createdAt: new Date().toISOString(), units, sha256: semanticHash(units),
    sourceFiles: [{ path: source, sha256: sha256('original') }] };
  const seal = path.join(root, 'semantic-baseline.json'); await writeFile(seal, JSON.stringify(baseline));
  const receipt = await runBuild({ project: root, environment: { tools: { ohpm: { path: process.execPath }, hvigorw: { path: process.execPath } } },
    evidenceDirectory: path.join(root, 'build'), args: ['assembleApp'], inputFiles: [source], artifactFiles: [artifact] },
  { run: async () => ({ exitCode: 0, stdout: 'fixture build', stderr: '' }) });
  const info = { phase: 'before', original: true, product: 'default', module: 'entry', package: 'example.app', ability: 'Ability', target: '26', compatible: '22',
    sourceDescription: 'test fixture', inputs: [source], artifacts: [{ path: artifact, signed: false }], semanticBaseline: seal,
    build: { exitCode: 0, command: 'fixture build', cwd: root, log: path.join(receipt.directory, 'build.stdout.log'), receipt: receipt.receiptPath } };
  const pkg = await archivePackage(path.join(root, 'packages'), 'before', info);
  assert.equal(JSON.parse(await readFile(path.join(root, 'packages', pkg.semanticBaseline.path), 'utf8')).sha256, baseline.sha256);
  await writeFile(seal, JSON.stringify({ ...baseline, createdAt: '2999-01-01T00:00:00Z' }));
  await assert.rejects(archivePackage(path.join(root, 'late'), 'before', info), /构建前冻结/);
  await writeFile(seal, JSON.stringify({ ...baseline, sourceFiles: [{ path: source, sha256: sha256('another original') }] }));
  await assert.rejects(archivePackage(path.join(root, 'drift'), 'before', info), /原始调用源码已变化/);
});

test('预期差异必须属于本分支的冻结编号且覆盖关联行', () => {
  const plan = fixture(), refs = plan.spec.points[0].rowRefs;
  plan.spec.smoke = { semanticBaselineRequired: true };
  plan.spec.allowedChanges = [{ id: 'D1', rowRefs: [refs[0]] }, { id: 'D2', rowRefs: [refs[1]] }];
  const assertions = [{ allowedDifferenceIds: ['D1'] }];
  assert.doesNotThrow(() => validateAllowedChange({ allowedDifferenceIds: ['D1'] }, plan, assertions, [refs[0]]));
  for (const check of [{ specSource: 'anything', officialSource: 'anything' }, { allowedDifferenceIds: ['D2'] }, { allowedDifferenceIds: ['D1', 'D1'] }])
    assert.throws(() => validateAllowedChange(check, plan, assertions, [refs[0]]), /允许变化编号/);
  assert.throws(() => validateAllowedChange({ allowedDifferenceIds: ['D1'] }, plan, assertions, refs), /关联行/);
});

test('复验将完整证据缺判定与需要重跑设备分开', () => {
  const plan = fixture(), c = plan.cases.cases[0];
  const audit = { mode: 'COMPARE', rows: [{ cases: ['C1'], coverage: 'COMPLETE', compared: false, pageDifference: 'UNVERIFIED',
    before: { assertions: [{ caseId: 'C1', kind: 'functional', status: 'PASS' }] }, after: { assertions: [{ caseId: 'C1', kind: 'functional', status: 'PASS' }] } }],
    phases: { before: { C1: { valid: true, captures: [] } }, after: { C1: { valid: true, captures: [] } } } };
  assert.deepEqual(recoveryWork(plan, audit), { rerun: [], judgments: ['C1'] });
  audit.rows[0].after.assertions[0].status = 'FAIL'; assert.deepEqual(recoveryWork(plan, audit), { rerun: ['C1'], judgments: [] });
  audit.rows[0].after.assertions[0].status = 'PASS'; c.capturePoints.push({ id: 'missing' });
  assert.deepEqual(recoveryWork(plan, audit), { rerun: ['C1'], judgments: [] });
});
