import assert from 'node:assert/strict';
import test from 'node:test';
import { comparisonBasis } from '../platform/comparison-basis.mjs';
import { summarizeReachability } from '../../csv/spec.mjs';
import { checkBeforeVersion } from '../../runtime/smoke-scope.mjs';
import { planCoverage } from '../../runtime/plan-issues.mjs';
import { combineTaskRuns } from '../../runtime/task-report.mjs';
import { checkInstallConditions } from '../../runtime/preflight.mjs';

const pkg = (target, targetApi) => ({ product: 'default', artifacts: [{ sha256: 'a'.repeat(64) }],
  rawIdentity: { bundle: 'app', module: 'entry', target, targetApi, compatible: 50101019, compatibleApi: 19 } });

test('级别与编码独立判断，历史缺失、身份冲突和单阶段均不推断跨级', () => {
  const before = pkg(260001026, 26);
  const compare = after => comparisonBasis({ before, after }, 'COMPARE');
  assert.equal(compare(before).kind, 'SAME_TARGET_REPAIR');
  const changed = compare(pkg(260000026, 26));
  assert.equal(changed.kind, 'SAME_API_DIFFERENT_TARGET');
  assert.match(changed.reason, /260001026 → 260000026/);
  assert.match(compare(pkg(50101019, 19)).reason, /降级/);
  assert.match(comparisonBasis({ before: pkg(19, 19), after: before }, 'COMPARE').reason, /升级/);
  assert.equal(compare(pkg(260000026, null)).kind, 'UNKNOWN');
  assert.equal(compare(pkg(260000026, 19)).kind, 'UNKNOWN');
  assert.equal(compare(pkg(260001026, 19)).kind, 'UNKNOWN');
  assert.throws(() => checkInstallConditions({ before, after: pkg(260001026, 19) }, {}, ['before', 'after']), /矛盾/);
  assert.equal(compare({ ...before, product: 'other' }).kind, 'UNKNOWN');
  assert.equal(comparisonBasis({ before }, 'AFTER_ONLY'), null);
});

test('原包实测推翻旧版本记录时列出共享项的关联行，勘误不重写批准', () => {
  const approvedItems = ['A','B','old'].map(id => ({ id, groupId: id, rowIds: ['row-' + id] }));
  const repair = { approvedItems, supersededItems: ['old'] };
  const versions = { oldTarget: '5.1.1(19)', scanFromSource: 'compatible' };
  const state = { progress: { value: { versions, decisions: { repair } } },
    specSource: { proposal: { items: approvedItems.map(item => ({ ...item, requiresSharedItems: ['S1'] })) } } };
  const before = { ...pkg(260001026, 26), targetSource: 'pack.info' };
  const snapshot = structuredClone(repair);
  assert.throws(() => checkBeforeVersion(state, before), e =>
    /实测 API 26.*row-A.*S1.*row-B/.test(e.message) && !e.message.includes('row-old'));
  versions.oldTarget = '未显式配置';
  checkBeforeVersion(state, before);
  assert.deepEqual(repair, snapshot);
});

test('51 行范围不因多页或缺口缩小，部分计划不计入完整覆盖', () => {
  const refs = Array.from({ length: 51 }, (_, i) => ({ sourceId: 'app', rowId: String(i) }));
  const ids = refs.map(r => r.rowId), entry = { rowId: '1', status: 'CONDITIONAL', reason: '需要登录' };
  assert.equal(summarizeReachability(ids, [entry]).counts.UNKNOWN, 50);
  assert.throws(() => summarizeReachability(ids, [entry, entry]), /唯一/);
  const gaps = [{ kind: 'functional', rowRefs: refs.slice(17), reason: '未授权支付' }];
  const plan = { sources: [{ sourceId: 'app', rows: refs.map(r => ({ ...r, selected: true })) }],
    spec: { gaps }, routeMap: {}, cases: { cases: [{ assertions: [refs.slice(0, 17), [refs[0]], [refs[0]]]
      .map(rowRefs => ({ kind: 'functional', rowRefs })), branches: [{ trigger: [{ op: 'input' }] }] }] } };
  const coverage = planCoverage(plan);
  assert.equal(coverage.selectedRows, 51);
  assert.equal(coverage.completePlanRows, 17);
  assert.equal(coverage.complete[0].assertions, 3);
  assert.equal(coverage.gapOnlyRows, 34);
  assert.match(coverage.risks[0].checks[0], /键盘/);
  gaps.push({ rowRefs: [refs[0]], reason: '另一测试点受阻' });
  assert.equal(planCoverage(plan).completePlanRows, 16);
  assert.equal(planCoverage(plan).partialPlanRows, 1);
});

test('同一基线通过和失败冲突保留失败证据，顺序不影响验收', () => {
  const row = { rowId: 'r', sourceId: 'app', logicalRow: 1, coverage: 'COMPLETE', after: {} };
  const packages = { before: pkg(19, 19), after: pkg(26, 26) };
  const make = status => ({ rows: [row], reference: { sourceId: 'app', rowIds: ['r'] },
    actual: { status, comparisonKey: 'same', rowStatuses: { r: status } },
    audit: { mode: 'COMPARE', device: {}, packages, runId: status, sources: [], globalProblems: [] } });
  for (const order of [['FAIL','PASS'], ['PASS','FAIL']]) {
    const { summary } = combineTaskRuns(order.map(make), [], new Map());
    assert.equal(summary.acceptance.failed, 1);
    assert.match(summary.problems[0], /冲突/);
  }
});

test('时间按并发区间并集统计，未知与超时独立列出', async () => {
  const { summarizeTiming } = await import('../../runtime/timing.mjs');
  const summary = summarizeTiming([
    { phase: 'task', startedAt: 0, finishedAt: 100 },
    { phase: 'task', startedAt: 50, finishedAt: 130 },
    { phase: 'question', startedAt: 130, finishedAt: 140 },
    { phase: 'task', startedAt: 140, finishedAt: 4731825, timeoutMs: 30000 },
    { phase: 'unknown' },
  ]);
  assert.deepEqual(summary.phaseMs, { task: 130, question: 10 });
  assert.equal(summary.anomalies[0].durationMs, 4731685);
  assert.deepEqual(summary.unknown, [4]);
});
