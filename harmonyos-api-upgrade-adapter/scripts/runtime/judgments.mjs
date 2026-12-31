import { readFile } from 'node:fs/promises';
import { atomicWrite } from '../shared/io/fs-utils.mjs';
import { auditRun } from './report.mjs';
import { verifyRun } from './runs.mjs';
import { inside, readJson, writeJson } from './io.mjs';
import { pageGroups } from './page-model.mjs';
import { requireCaptureReview } from './visual-review.mjs';
import { requireValue, rowKey } from './contracts.mjs';

function bindReviewPoints(template, plan) {
  for (const review of template.reviews ?? []) {
    const c = plan.cases.cases.find(c => c.id === review.caseId);
    const capture = c?.capturePoints.find(cp => cp.id === review.captureId);
    requireValue(capture, '审阅采集点不属于冻结用例');
    for (const key of ['branchId', 'pointId']) {
      requireValue(review[key] === undefined || review[key] === capture[key], '审阅分支或测试点与采集点不匹配');
      if (capture[key] !== undefined) review[key] = capture[key];
    }
  }
  return template;
}

export function judgmentTemplate(manifest, plan, audit) {
  const perImage = manifest.scenarioAdmissionVersion === 1;
  const result = { schemaVersion: perImage ? 2 : 1, runId: manifest.runId, planSha256: manifest.hashes['inputs/plan.json'], reviewer: '', reviews: [], checks: [], pageChecks: [] };
  const phases = manifest.mode === 'COMPARE' ? ['before', 'after'] : ['after'];
  const evidence = (phase, c, ids) => (audit.phases[phase]?.[c.id]?.captures ?? []).filter(cp => ids.includes(cp.captureId)).map(cp =>
    ({ phase, caseId: c.id, captureId: cp.captureId, screenshotSha256: cp.screenshotSha256, layoutSha256: cp.layoutSha256,
      ...(!perImage && c.capturePoints.find(p => p.id === cp.captureId)?.region === 'target' ? { targetFullyVisible: false } : {}) }));
  for (const phase of phases) for (const c of plan.cases.cases) {
    for (const cp of audit.phases[phase]?.[c.id]?.captures ?? []) {
      if (perImage && cp.branchId && !audit.phases[phase][c.id].branches?.[cp.branchId]?.valid) continue;
      result.reviews.push({ phase, caseId: c.id, captureId: cp.captureId,
      screenshot: cp.screenshot, layoutTree: cp.layoutTree, screenshotSha256: cp.screenshotSha256, layoutSha256: cp.layoutSha256,
      ...(manifest.layoutWitnessRequired ? { layoutWitness: { attribute: '', value: '', bounds: '' } } : {}),
      status: 'UNVERIFIED', reviewedAt: null, imageObservation: '', layoutObservation: '',
      ...(perImage && c.capturePoints.find(p => p.id === cp.captureId)?.region === 'target' ? { targetFullyVisible: false } : {}) });
    }
    for (const a of c.assertions.filter(a => a.kind === 'visual')) {
      if (perImage && a.branchId && !audit.phases[phase]?.[c.id]?.branches?.[a.branchId]?.valid) continue;
      result.checks.push({ phase, caseId: c.id, assertionId: a.id,
      status: 'UNVERIFIED', difference: 'UNVERIFIED', reason: '尚未逐图审阅并核对本阶段判据',
      evidence: evidence(phase, c, c.capturePoints.filter(cp => cp.assertionIds.includes(a.id)).map(cp => cp.id)) });
    }
  }
  if (manifest.mode === 'COMPARE') for (const group of pageGroups(plan.routeMap.routes)) {
    const c = plan.cases.cases.find(c => c.type === 'page' && group.routes.some(r => r.id === c.routeId));
    if (!c) continue;
    const units = c.pageJudgmentVersion === 2 ? c.branches : [null];
    for (const branch of units) {
      if (perImage && branch && !phases.every(phase => audit.phases[phase]?.[c.id]?.branches?.[branch.id]?.valid)) continue;
      const assertions = c.assertions.filter(a => (!branch || a.branchId === branch.id) && (!c.combined || a.kind === 'visual'));
      const refs = branch ? [...new Map(assertions.flatMap(a => a.rowRefs).map(r => [rowKey(r), r])).values()] : group.rowRefs;
      const ids = c.capturePoints.filter(cp => (!branch || cp.branchId === branch.id) && (!c.combined || cp.assertionIds.some(id => assertions.some(a => a.id === id)))).map(cp => cp.id);
      result.pageChecks.push({ caseId: c.id, ...(branch ? { branchId: branch.id } : {}), targetPage: group.targetPage, rowRefs: refs,
        difference: 'UNVERIFIED', reasonCode: 'OTHER', reason: '尚未逐图审阅两阶段同点证据', evidence: phases.flatMap(p => evidence(p, c, ids)) });
    }
  }
  return bindReviewPoints(result, plan);
}

export function pairedReviewInputs(template, plan) {
  const groups = new Map();
  for (const item of template.reviews) {
    const c = plan.cases.cases.find(c => c.id === item.caseId);
    const capture = c.capturePoints.find(cp => cp.id === item.captureId);
    const key = JSON.stringify([item.caseId, item.captureId]);
    if (!groups.has(key)) groups.set(key, { caseId: item.caseId, branchId: capture.branchId, captureId: item.captureId,
      region: capture.region, pointId: capture.pointId });
    groups.get(key)[item.phase] = { screenshot: item.screenshot, layoutTree: item.layoutTree };
  }
  return [...groups.values()];
}

const observationGroups = [
  ['reviews', ['phase', 'caseId', 'captureId'], ['imageObservation', 'layoutObservation', 'layoutWitness', 'targetFullyVisible']],
  ['checks', ['phase', 'caseId', 'assertionId'], ['status', 'difference', 'reason', 'allowedDifferenceIds']],
  ['pageChecks', ['caseId', 'branchId'], ['difference', 'reasonCode', 'reason', 'stageExpectationsMet', 'allowedDifferenceIds']]
];

export function observationDraft(template) {
  const draft = { runId: template.runId, reviewer: template.reviewer };
  for (const [group, keys, editable] of observationGroups) {
    draft[group] = template[group].map(entry => Object.fromEntries(
      [...keys, ...(group === 'reviews' ? ['branchId', 'pointId'] : []), ...editable].filter(key => Object.hasOwn(entry, key)).map(key => [key, entry[key]])));
  }
  return draft;
}

export function captureReviewPair(template, caseId, captureId) {
  const reviews = template.reviews.filter(r => r.caseId === caseId && r.captureId === captureId);
  requireValue(reviews.length, '本轮没有该用例和采集点的正式证据');
  return {
    files: reviews.map(({ phase, screenshot, layoutTree, status }) => ({ phase, screenshot, layoutTree, status })),
    observations: observationDraft({ ...template, reviews, checks: [], pageChecks: [] })
  };
}

export async function readReviewPair(root, caseId, captureId) {
  const { manifest, plan } = await verifyRun(root);
  const template = await readJson(await inside(root, 'judgments.json'));
  requireValue(template.schemaVersion === 2 && template.runId === manifest.runId &&
    template.planSha256 === manifest.hashes['inputs/plan.json'], '先生成本轮审阅草稿');
  return captureReviewPair(bindReviewPoints(template, plan), caseId, captureId);
}

async function createDraft(file, content) {
  try { await writeJson(file, content, true); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
}

export async function prepareJudgments(root, options = {}) {
  const { manifest, plan } = await verifyRun(root), audit = await auditRun(root, options);
  const file = await inside(root, 'judgments.json'), template = judgmentTemplate(manifest, plan, audit);
  await createDraft(file, template);
  const current = await readJson(file);
  requireValue(current.schemaVersion === template.schemaVersion && current.runId === template.runId &&
    current.planSha256 === template.planSha256, '已有审阅文件与当前冻结 run 不匹配');
  let observationsFile;
  if (template.schemaVersion === 2) {
    observationsFile = await inside(root, 'observations.draft.json');
    await createDraft(observationsFile, observationDraft(bindReviewPoints(current, plan)));
  }
  return { file, observationsFile, runId: manifest.runId, reviewPairs: pairedReviewInputs(template, plan),
    reviews: template.reviews.length, checks: template.checks.length, pageChecks: template.pageChecks.length,
    status: current.reviewer ? 'EXISTING' : 'UNVERIFIED' };
}


// Reviewers supply conclusions keyed to entries already bound to the formal evidence.
export function applyObservations(template, observations) {
  requireValue(template.schemaVersion === 2 && observations.runId === template.runId &&
    typeof observations.reviewer === 'string' && observations.reviewer.trim(), '简式审阅须指定本次 runId 和审阅人');
  requireValue(!template.reviewer || template.reviewer === observations.reviewer, '增补观察需沿用已有审阅人');
  const result = structuredClone(template);
  result.reviewer = observations.reviewer;
  let count = 0;
  for (const [group, keys, editable] of observationGroups) {
    const updates = observations[group] ?? [];
    requireValue(Array.isArray(updates), group + ' 须为数组');
    const seen = new Set();
    for (const update of updates) {
      const entry = result[group].find(item => keys.every(key => item[key] === update[key]));
      requireValue(entry && !seen.has(entry) && Object.keys(update).every(key => keys.includes(key) || editable.includes(key) ||
        group === 'reviews' && ['branchId', 'pointId'].includes(key) && update[key] === entry[key]),
        group + ' 含有未知、重复引用或只读字段');
      seen.add(entry);
      if (group === 'reviews') {
        requireValue(['imageObservation', 'layoutObservation'].every(key => typeof update[key] === 'string' && update[key].trim()),
          '逐图审阅需要图片和布局观察');
        entry.status = 'REVIEWED';
        entry.reviewedAt = new Date().toISOString();
      }
      Object.assign(entry, update);
      count++;
    }
  }
  requireValue(count > 0, '简式审阅缺少观察或判断');
  return result;
}

export async function submitJudgments(root, source, options = {}) {
  const { manifest, plan } = await verifyRun(root);
  const output = await inside(root, 'judgments.json');
  const current = async () => readFile(output, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  const original = await current();
  const input = await readJson(source);
  if (options.compact) requireValue(original, '请先生成本轮 judgments 模板');
  const submitted = options.compact ? applyObservations(bindReviewPoints(JSON.parse(original), plan), input) : input;
  requireValue(submitted.schemaVersion === 2 && submitted.runId === manifest.runId &&
    submitted.planSha256 === manifest.hashes['inputs/plan.json'] &&
    ['reviews', 'checks', 'pageChecks'].every(key => Array.isArray(submitted[key])), '审阅文件身份或结构不匹配');
  bindReviewPoints(submitted, plan);
  for (const check of submitted.pageChecks) requireValue(!Object.hasOwn(check, 'targetFullyVisible') &&
    Array.isArray(check.evidence) && check.evidence.every(e => !Object.hasOwn(e, 'targetFullyVisible')),
    `${check.caseId}/${check.branchId ?? '页面'} 完整入镜确认只填写在对应 reviews 条目`);
  for (const check of submitted.pageChecks) requireValue(check.stageExpectationsMet === undefined ||
    check.stageExpectationsMet === true && ['SAME', 'EXPECTED_CHANGE'].includes(check.difference),
    `${check.caseId}/${check.branchId ?? '页面'} 仅在确认两个阶段均满足冻结判据且差异符合预期后填写 stageExpectationsMet:true`);
  for (const check of submitted.checks) {
    const key = `${check.phase}/${check.caseId}/${check.assertionId}`;
    requireValue(['PASS', 'FAIL', 'UNVERIFIED'].includes(check.status), `${key} 视觉判定使用 PASS、FAIL 或 UNVERIFIED`);
    requireValue(['SAME', 'ALLOWED_CHANGE', 'REGRESSION', 'UNVERIFIED'].includes(check.difference), `${key} 阶段差异使用 SAME、ALLOWED_CHANGE、REGRESSION 或 UNVERIFIED`);
    requireValue(check.status !== 'UNVERIFIED' || check.difference === 'UNVERIFIED', `${key} 未验证的阶段断言不能填写已判定的差异`);
  }
  const audit = await auditRun(root, { ...options, judgmentsInput: submitted, persist: false });
  const errors = [];
  if (manifest.layoutWitnessRequired) for (const review of submitted.reviews.filter(r => r.status === 'REVIEWED')) {
    const capture = audit.phases[review.phase]?.[review.caseId]?.captures.find(cp => cp.captureId === review.captureId);
    if (!capture?.layoutWitnessVerified) errors.push(`${review.phase}/${review.caseId}/${review.captureId}: layoutWitness 与本张布局的节点属性/bounds 不匹配`);
  }
  for (const check of submitted.pageChecks.filter(c => c.difference !== 'UNVERIFIED')) {
    const match = audit.pageComparisons.find(item => item.caseId === check.caseId && item.branchId === check.branchId);
    if (match?.difference !== check.difference || check.stageExpectationsMet && !match.stageExpectationsMet)
      errors.push(`${check.caseId}/${check.branchId ?? '页面'}: ${match?.reason ?? '页面证据无效'}`);
  }
  for (const check of submitted.checks.filter(c => c.status !== 'UNVERIFIED')) {
    const value = audit.phases[check.phase]?.[check.caseId]?.visuals[check.assertionId];
    if (value?.status !== check.status || value?.difference !== check.difference &&
      !(value?.fromPageCheck && check.difference === 'UNVERIFIED'))
      errors.push(`${check.phase}/${check.caseId}/${check.assertionId}: ${audit.problems.find(problem =>
        problem.startsWith(`${check.phase}/${check.caseId}/${check.assertionId}视觉未验证:`)) ?? '视觉证据无效'}`);
  }
  requireValue(!errors.length, errors.join('\n'));
  requireValue(await current() === original, '审阅记录在验证期间变化，请重试');
  await atomicWrite(output, JSON.stringify(submitted, null, 2) + '\n');
  let reviewed = 0;
  let pendingReviews = 0;
  for (const [phase, cases] of Object.entries(audit.phases)) {
    for (const [caseId, entry] of Object.entries(cases)) {
      for (const capture of entry.captures) {
        if (capture.branchId && !entry.branches?.[capture.branchId]?.valid) continue;
        try {
          requireCaptureReview(submitted, phase, caseId, capture);
          reviewed++;
        } catch {
          pendingReviews++;
        }
      }
    }
  }
  const recorded = submitted.reviews.filter(r => r.status === 'REVIEWED');
  const distinctPoints = new Set(recorded.map(r => JSON.stringify([r.caseId, r.captureId])));
  const uniform = distinctPoints.size > 1 && ['imageObservation', 'layoutObservation'].every(field =>
    new Set(recorded.map(r => r[field]?.trim())).size === 1);
  return { file: output, status: 'RECORDED', reviewed, pendingReviews, acceptance: audit.acceptance,
    ...(uniform ? { reviewWarning: '不同采集点使用了完全相同的图片及布局观察，请核对是否误用了默认文案' } : {}) };
}
