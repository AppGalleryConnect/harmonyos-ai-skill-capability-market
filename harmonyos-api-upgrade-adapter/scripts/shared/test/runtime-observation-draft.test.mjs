import test from 'node:test';
import assert from 'node:assert/strict';
import { observationDraft, applyObservations } from '../../runtime/judgments.mjs';

test('审阅草稿绑定阶段和分支，只填写观察；空白草稿不能通过', () => {
  const target = { caseId: 'C1', captureId: 'target', branchId: 'B', pointId: 'p' };
  const template = {
    schemaVersion: 2, runId: 'R1', reviewer: '',
    reviews: ['before', 'after'].map(phase => ({ ...target, phase, screenshotSha256: phase,
      imageObservation: '', layoutObservation: '', targetFullyVisible: false })),
    checks: [{ caseId: 'C1', phase: 'after', assertionId: 'A', status: 'UNVERIFIED', difference: 'UNVERIFIED', evidence: [] }],
    pageChecks: [{ caseId: 'C1', branchId: 'B', difference: 'UNVERIFIED', rowRefs: ['row'], evidence: [] }]
  };
  const draft = observationDraft(template);
  assert.equal(draft.pageChecks[0].branchId, 'B');
  assert.equal(draft.checks[0].assertionId, 'A');
  assert.ok(!Object.hasOwn(draft.pageChecks[0], 'evidence'));
  draft.reviewer = 'tester';
  assert.throws(() => applyObservations(template, draft), /图片和布局观察/);
  for (const item of draft.reviews) {
    assert.ok(!Object.hasOwn(item, 'screenshotSha256'));
    Object.assign(item, { imageObservation: '输入框内可见 1', layoutObservation: '重量输入框位于弹层内', targetFullyVisible: true });
  }
  assert.equal(draft.reviews[0].branchId, 'B');
  assert.equal(draft.reviews[0].pointId, 'p');
  assert.throws(() => applyObservations(template, { ...draft, reviews: [{ ...draft.reviews[0], branchId: 'wrong' }] }), /只读字段/);
  const reviewed = applyObservations(template, draft);
  assert.deepEqual(reviewed.reviews.map(item => item.screenshotSha256), ['before', 'after']);
  assert.equal(reviewed.checks[0].status, 'UNVERIFIED');
  assert.equal(reviewed.pageChecks[0].difference, 'UNVERIFIED');
});
