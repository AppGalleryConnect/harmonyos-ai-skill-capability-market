import { pageGroups, pageIdentity, pageReasonCodes } from './page-model.mjs';
import { validateAllowedChange } from './semantic-baseline.mjs';
import { rowKey, requireValue, textValue } from './contracts.mjs';
import { requireCaptureReview } from './visual-review.mjs';

export function auditPages(plan, phases, mode, judgments, problems, { requireReviews = false } = {}) {
  const results = [], checks = judgments?.pageChecks ?? [];
  const known = new Set();
  for (const group of pageGroups(plan.routeMap.routes)) {
    const routes = group.routes.map(route => ({ id: route.id, steps: route.steps }));
    const testCase = plan.cases.cases.find(c => c.type === 'page' && group.routes.some(route => route.id === c.routeId));
    const branchMode = testCase?.pageJudgmentVersion === 2 || checks.some(check => check.caseId === testCase?.id && check.branchId);
    const units = branchMode ? (testCase?.branches ?? []).map(branch => ({ branchId: branch.id,
      rowRefs: [...new Map(testCase.assertions.filter(a => a.branchId === branch.id && (!testCase.combined || a.kind === 'visual')).flatMap(a => a.rowRefs).map(ref => [rowKey(ref), ref])).values()],
      captures: testCase.capturePoints.filter(cp => cp.branchId === branch.id && (!testCase.combined ||
        cp.assertionIds.some(id => testCase.assertions.some(a => a.id === id && a.kind === 'visual')))) })) : [{ rowRefs: group.rowRefs, captures: testCase?.capturePoints ?? [] }];
    for (const unit of units) {
      const base = { branchId: unit.branchId, targetPage: group.targetPage, caseId: testCase?.id, routeId: testCase?.routeId ?? routes[0].id,
        routeIds: routes.map(route => route.id), routes, rowRefs: unit.rowRefs };
      const selected = checks.filter(check => (check.caseId ? check.caseId === testCase?.id : check.routeId === base.routeId) && (!branchMode || check.branchId === unit.branchId));
      for (const check of selected) known.add(check);
      try {
        requireValue(mode === 'COMPARE' && testCase, '缺少页面对比用例或COMPARE模式');
        requireValue(selected.length === 1, selected.length ? '页面存在重复判定' : '缺少页面级宿主判定');
        const check = selected[0];
        requireValue(pageIdentity(check.targetPage ?? '') === pageIdentity(group.targetPage), '页面目标与冻结用例不一致');
        requireValue(['SAME', 'EXPECTED_CHANGE', 'UNEXPECTED_CHANGE', 'UNVERIFIED'].includes(check.difference) && textValue(check.reason), '页面差异结论/理由缺失');
        requireValue(Array.isArray(check.rowRefs) && check.rowRefs.length === unit.rowRefs.length &&
          new Set(check.rowRefs.map(rowKey)).size === unit.rowRefs.length && unit.rowRefs.every(ref => check.rowRefs.some(item => rowKey(item) === rowKey(ref))), '页面判定必须完整引用授权行');
        if (check.difference === 'UNVERIFIED') {
          requireValue(pageReasonCodes.includes(check.reasonCode), '页面未验证缺少分类原因');
          results.push({ ...base, difference: 'UNVERIFIED', reason: check.reason, reasonCode: check.reasonCode, evidence: [] });
          continue;
        }
        if (check.difference === 'EXPECTED_CHANGE') {
          if (plan.spec.smoke?.semanticBaselineRequired) validateAllowedChange(check, plan, testCase.assertions.filter(a => !unit.branchId || a.branchId === unit.branchId), unit.rowRefs);
          else requireValue(textValue(check.specSource) && textValue(check.officialSource), '符合预期变化须引用获批spec和官方描述');
        }
        requireValue(Array.isArray(check.evidence), '页面证据必须为数组');
        const seen = new Set(), evidence = [];
        for (const item of check.evidence) {
          const key = JSON.stringify([item.phase, item.captureId]);
          requireValue(['before', 'after'].includes(item.phase) && item.caseId === testCase.id && !seen.has(key), '页面证据阶段/用例错误或重复');
          seen.add(key);
          const expected = unit.captures.find(cp => cp.id === item.captureId), record = phases[item.phase]?.[testCase.id];
          const capture = record?.captures.find(cp => cp.captureId === item.captureId);
          requireValue(expected && record.valid && (branchMode ? record.branches?.[unit.branchId]?.valid : record.dataVerified) && capture &&
            capture.screenshotSha256 === item.screenshotSha256 && capture.layoutSha256 === item.layoutSha256, '页面证据缺失、过期或未复位');
          const perImage = judgments.schemaVersion === 2;
          const review = requireReviews || perImage ? requireCaptureReview(judgments, item.phase, testCase.id, capture) : null;
          const visible = perImage ? review.targetFullyVisible : item.targetFullyVisible;
          if (expected.region === 'target') requireValue(visible === true,
            `${item.phase}/${testCase.id}/${item.captureId} 目标区域未确认完整入镜${perImage ? '；请填写对应 reviews 条目' : ''}`);
          evidence.push({ ...capture, phase: item.phase, caseId: testCase.id, region: expected.region, pointId: expected.pointId,
            targetFullyVisible: visible });
        }
        for (const phase of ['before', 'after']) for (const capture of unit.captures)
          requireValue(seen.has(JSON.stringify([phase, capture.id])), `页面证据不完整: ${phase}/${capture.id}`);
        requireValue(seen.size === unit.captures.length * 2, '页面证据数量错误');
        if (check.stageExpectationsMet !== undefined) {
          const assertion = sharedStageAssertion(plan, testCase, unit, check, judgments, phases);
          const difference = check.difference === 'SAME' ? 'SAME' : 'ALLOWED_CHANGE';
          for (const phase of ['before', 'after']) {
            phases[phase][testCase.id].visuals[assertion.id] = {
              status: 'PASS', difference, reason: check.reason, fromPageCheck: true,
              allowedDifferenceIds: check.allowedDifferenceIds, evidence: evidence.filter(item => item.phase === phase)
            };
          }
        }
        results.push({ ...base, difference: check.difference, reason: check.reason, stageExpectationsMet: check.stageExpectationsMet,
          allowedDifferenceIds: check.allowedDifferenceIds, specSource: check.specSource, officialSource: check.officialSource, evidence });
      } catch (error) {
        problems.push(`${group.targetPage}页面对比未验证: ${error.message}`);
        results.push({ ...base, difference: 'UNVERIFIED', reasonCode: 'CAPTURE_INCOMPLETE', reason: error.message, evidence: [] });
      }
    }
  }
  if (checks.some(check => !known.has(check))) problems.push('页面判定包含未知或未授权目标');
  for (const gap of plan.routeMap.pageComparison?.gaps ?? []) results.push({ targetPage: '页面范围缺口', routes: [], routeIds: [],
    rowRefs: gap.rowRefs, applicable: gap.reasonCode !== 'NO_VISIBLE_PAGE', difference: gap.reasonCode === 'NO_VISIBLE_PAGE' ? 'NOT_REQUIRED' : 'UNVERIFIED',
    reasonCode: gap.reasonCode, reason: gap.reason, evidence: [] });
  return results;
}

function sharedStageAssertion(plan, testCase, unit, check, judgments, phases) {
  requireValue(judgments.schemaVersion === 2 && check.stageExpectationsMet === true &&
    ['SAME', 'EXPECTED_CHANGE'].includes(check.difference), '合并判定需要确认两阶段各自的冻结判据');
  const assertions = testCase.assertions.filter(a => a.kind === 'visual' && a.branchId === unit.branchId);
  const [assertion] = assertions;
  requireValue(testCase.combined && unit.branchId && assertions.length === 1 &&
    unit.rowRefs.length === assertion.rowRefs.length && unit.rowRefs.every(ref => assertion.rowRefs.some(r => rowKey(r) === rowKey(ref))) &&
    unit.captures.some(cp => cp.region === 'target') &&
    testCase.capturePoints.filter(cp => cp.assertionIds.includes(assertion.id)).length === unit.captures.length &&
    unit.captures.every(cp => cp.assertionIds.includes(assertion.id)),
  '仅同一分支且行范围与采集点完全一致的单条视觉断言可合并判定');
  if (check.difference === 'EXPECTED_CHANGE') {
    if (plan.spec.smoke?.semanticBaselineRequired) validateAllowedChange(check, plan, [assertion], assertion.rowRefs);
    else requireValue(assertion.allowedDifferences?.length, '合并的视觉断言没有获批差异声明');
  }
  const difference = check.difference === 'SAME' ? 'SAME' : 'ALLOWED_CHANGE';
  for (const phase of ['before', 'after']) {
    const manual = judgments.checks.filter(j => j.phase === phase && j.caseId === testCase.id && j.assertionId === assertion.id);
    requireValue(manual.length <= 1 && manual.every(j => j.difference === 'UNVERIFIED' && j.status === 'UNVERIFIED' ||
      j.status === 'PASS' && ['UNVERIFIED', difference].includes(j.difference) && phases[phase][testCase.id].visuals[assertion.id] === j),
    `${phase}/${testCase.id}/${assertion.id} 阶段视觉断言与合并判定矛盾`);
  }
  return assertion;
}

export function summarizePages(results) {
  const groups = new Map();
  for (const item of results) {
    const key = JSON.stringify([item.targetPage, item.caseId, item.applicable]);
    if (!groups.has(key)) groups.set(key, { ...item, rowRefs: [], evidence: [], branches: [] });
    const page = groups.get(key);
    for (const ref of item.rowRefs) if (!page.rowRefs.some(r => rowKey(r) === rowKey(ref))) page.rowRefs.push(ref);
    page.evidence.push(...item.evidence); page.branches.push(item);
  }
  return [...groups.values()].map(page => ({ ...page, branchId: undefined,
    difference: ['UNEXPECTED_CHANGE', 'UNVERIFIED', 'EXPECTED_CHANGE', 'SAME', 'NOT_REQUIRED'].find(d => page.branches.some(b => b.difference === d)),
    reason: page.branches.map(b => `${b.branchId ?? '页面'}: ${b.reason}`).join('；') }));
}
