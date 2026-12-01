import test from 'node:test';
import assert from 'node:assert/strict';
import { assertionInputs } from '../../runtime/assertion-inputs.mjs';
import { pairedReviewInputs } from '../../runtime/judgments.mjs';

test('识别把页面锚点文本当作角标值的固定矛盾，允许观测不同属性和阶段预期', () => {
  const assertion = { id: 'count', beforeExpected: '3', afterExpected: '3' };
  const c = { id: 'mine', assertions: [assertion] };
  const read = { op: 'require_visible', args: [{ text: '上传我的菜谱' }], save: 'node' };
  const check = { op: 'check', args: ['count', { $ref: ['node', 'attributes', 'text'] }] };
  const program = { branches: [{ id: 'badge', scenarios: [read, check] }] };
  assert.throws(() => assertionInputs(c, program), /mine.*badge.*count.*上传我的菜谱/);
  read.args[0] = { key: 'badge' };
  assert.equal(assertionInputs(c, program)[0].field.at(-1), 'text');
  read.args[0] = { text: '旧' };
  assertion.beforeExpected = '旧';
  assert.equal(assertionInputs(c, program).length, 1);
});

test('同名采集点按用例分别配对，缺少一阶段时保留实际证据', () => {
  const cases = ['one', 'two'].map(id => ({ id, capturePoints: [{ id: 'target', branchId: 'B1', region: 'target' }] }));
  const reviews = [['one', 'before'], ['two', 'after'], ['one', 'after']].map(([caseId, phase]) =>
    ({ caseId, phase, captureId: 'target', screenshot: caseId + phase, layoutTree: 'tree' }));
  const pairs = pairedReviewInputs({ reviews }, { cases: { cases } });
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].before.screenshot, 'onebefore');
  assert.equal(pairs[0].after.screenshot, 'oneafter');
  assert.equal(pairs[1].before, undefined);
});

test('存在性比较在冻结时核对两阶段和嵌套实际值，不猜测节点的其他属性类型', () => {
  const assertion = { id: 'a', beforeExpected: { opened: false }, afterExpected: { opened: '跳转到详情页' } };
  const c = { id: 'c', assertions: [assertion] };
  const program = { scenarios: [{ op: 'observe', args: [{ key: 'details' }], save: 'found' },
    { op: 'check', args: ['a', { opened: { $ref: ['found', 'present'] } }] }] };
  assert.throws(() => assertionInputs(c, program), /c.*a.*after.*opened.*布尔/);
  assertion.afterExpected.opened = true;
  assert.equal(assertionInputs(c, program).length, 1);
});
