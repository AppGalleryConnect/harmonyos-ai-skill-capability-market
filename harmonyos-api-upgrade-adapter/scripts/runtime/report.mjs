import path from 'node:path';
import { distinguishesHitRegions, hasMeasuredHit } from './hit-test.mjs';
import { realpath } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { runProcess } from '../shared/platform/process.mjs';
import { atomicWrite } from '../shared/io/fs-utils.mjs';
import { rowKey, scenarioKey, requireValue } from './contracts.mjs';
import { fingerprint, inside, readJson } from './io.mjs';
import { CASE_FORMAT, caseFile, toolWorkingDirectory, verifyRun, workerArgs, comparisonBasis } from './runs.mjs';
import { packageIdentity, checkInstalled } from './package-identity.mjs';
import { renderTestReport } from './report-html.mjs';
import { validateAllowedChange } from './semantic-baseline.mjs';
import { auditPages, summarizePages } from './page-audit.mjs';
import { matchesLayoutWitness, requireVisualReviews } from './visual-review.mjs';
import { runtimeRowStatuses, acceptanceCounts } from '../shared/platform/runtime-verdict.mjs';
import { relativePathInside } from '../shared/platform/paths.mjs';
import { readTrialDiagnostic } from './trial-diagnostics.mjs';
import { bindDiagnosticRows, blockedDiagnostic, caseDiagnostics } from './diagnostics.mjs';

const status = values => !values.length ? 'NOT_REQUIRED' : values.includes('FAIL') ? 'FAIL' : values.every(v => v === 'PASS') ? 'PASS' : 'UNVERIFIED';
const assertionRecord = (record, assertion) => !assertion.branchId ? record : { ...record,
  valid: record?.valid && record.branches?.[assertion.branchId]?.valid,
  dataVerified: record?.branches?.[assertion.branchId]?.valid,
  reason: record?.branches?.[assertion.branchId]?.reason ?? '缺少有效分支回执' };
export function validateVisualVerdict(judgment) {
  requireValue(judgment.difference !== 'REGRESSION' || judgment.status === 'FAIL', '视觉回归与阶段通过结论矛盾');
}
export function aggregateRows(plan, phases, mode) {
  const phaseNames = mode === 'COMPARE' ? ['before', 'after'] : ['after'];
  return plan.sources.flatMap(s => s.rows.filter(r => r.selected).map(row => {
    const key = rowKey({ sourceId: s.sourceId, rowId: row.rowId });
    const points = plan.spec.points.filter(p => p.rowRefs.some(r => rowKey(r) === key));
    const gaps = (plan.spec.gaps ?? []).filter(g => g.rowRefs.some(r => rowKey(r) === key));
    const bindings = plan.cases.cases.flatMap(c => c.assertions.filter(a => a.rowRefs.some(r => rowKey(r) === key)).map(a => ({ c, a })));
    const result = { sourceId: s.sourceId, rowId: row.rowId, logicalRow: row.logicalRow, codeLocation: row.codeLocation,
      category: (plan.spec.classifications ?? []).find(c => c.rowRefs.some(r => rowKey(r) === key))?.category ?? '未提供分类',
      ruleId: row.ruleId, pointIds: points.map(p => p.id), gaps: gaps.map(g => g.reason), cases: [...new Set(bindings.map(b => b.c.id))] };
    let complete = points.length > 0 && gaps.length === 0;
    for (const phase of phaseNames) {
      const relevant = bindings.map(({ c, a }) => ({ ...a, caseId: c.id, record: assertionRecord(phases[phase]?.[c.id], a) }));
      const covered = points.every(p => relevant.some(a => a.pointId === p.id && a.record?.valid)) && relevant.every(a =>
        a.record?.valid && (a.kind !== 'functional' || ['PASS', 'FAIL'].includes(a.record.observations[a.id])) &&
          plan.cases.cases.find(c => c.id === a.caseId).capturePoints.filter(cp => cp.assertionIds.includes(a.id))
            .every(cp => a.record.captures.some(actual => actual.captureId === cp.id)));
      complete &&= covered;
      result[phase] = { functional: status(relevant.filter(a => a.kind === 'functional').map(a => a.record?.valid ? a.record.observations[a.id] ?? 'UNVERIFIED' : 'UNVERIFIED')),
        visual: status(relevant.filter(a => a.kind === 'visual').map(a => a.record?.valid ? a.record.visuals[a.id]?.status ?? 'UNVERIFIED' : 'UNVERIFIED')),
        assertions: relevant.map(a => ({ caseId: a.caseId, assertionId: a.id, kind: a.kind,
          expected: phase === 'before' ? a.beforeExpected : a.afterExpected,
          actual: a.record?.valid ? a.kind === 'visual' ? a.record.visuals[a.id]?.reason : a.record.actuals?.[a.id] : undefined,
          status: !a.record?.valid ? 'UNVERIFIED' : a.kind === 'functional' ? a.record.observations[a.id] ?? 'UNVERIFIED' : a.record.visuals[a.id]?.status ?? 'UNVERIFIED',
          reason: a.kind === 'visual' ? a.record?.visuals[a.id]?.reason ?? '未取得有效视觉判定' : a.record?.reason ?? '未取得有效执行证据' })),
        screenshots: relevant.flatMap(a => (a.record?.valid ? a.record.captures : []).filter(cp => cCapture(plan, a.caseId, cp.captureId)?.assertionIds.includes(a.id))
          .map(cp => ({ caseId: a.caseId, ...cp }))) };
      if (gaps.length || !points.every(p => relevant.some(a => a.pointId === p.id))) {
        for (const dimension of ['functional', 'visual']) if (result[phase][dimension] === 'PASS') result[phase][dimension] = 'UNVERIFIED';
        if (!relevant.length) result[phase].functional = result[phase].visual = 'UNVERIFIED';
      }
    }
    result.coverage = complete ? 'COMPLETE' : bindings.some(b => phaseNames.some(p => phases[p]?.[b.c.id]?.valid)) ? 'PARTIAL' : 'NOT_RUN';
    result.comparable = mode === 'COMPARE' && complete && bindings.every(b => phaseNames.every(p => assertionRecord(phases[p]?.[b.c.id], b.a)?.dataVerified));
    const visualChecks = bindings.filter(b => b.a.kind === 'visual').map(b => phases.after?.[b.c.id]?.visuals[b.a.id]);
    result.compared = result.comparable && phaseNames.every(p => !['functional', 'visual'].some(d => result[p][d] === 'UNVERIFIED')) &&
      visualChecks.every(j => ['SAME', 'ALLOWED_CHANGE', 'REGRESSION'].includes(j?.difference));
    result.difference = !result.comparable ? 'UNVERIFIED' : result.before.functional === 'PASS' && result.after.functional === 'FAIL' ? 'REGRESSION' :
      result.before.functional === 'FAIL' && result.after.functional === 'FAIL' ? 'BOTH_FAIL' :
      result.before.functional === 'FAIL' && result.after.functional === 'PASS' ? 'FIXED' :
      result.before.functional === 'PASS' && result.after.functional === 'PASS'
        ? bindings.some(b => b.a.kind === 'functional' && !isDeepStrictEqual(b.a.beforeExpected, b.a.afterExpected)) ? 'EXPECTED_CHANGE' : 'SAME'
        : 'SEE_ASSERTIONS';
    result.visualDifference = !result.compared ? 'UNVERIFIED' : visualChecks.some(j => j?.difference === 'REGRESSION') ? 'REGRESSION' :
      visualChecks.some(j => j?.difference === 'ALLOWED_CHANGE') ? 'ALLOWED_CHANGE' : visualChecks.every(j => j?.difference === 'SAME') ? 'SAME' : 'SEE_ASSERTIONS';
    return result;
  }));
}
const cCapture = (plan, caseId, captureId) => plan.cases.cases.find(c => c.id === caseId)?.capturePoints.find(cp => cp.id === captureId);

export async function auditRun(root, { invoke = runProcess, judgmentsInput, persist = true } = {}) {
  const { manifest: m, plan } = await verifyRun(root), phases = {}, problems = [], globalProblems = [];
  const localPython = process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  // Historical Python archives are data, including their declared executables.
  const python = m.caseFormat === CASE_FORMAT && m.visualReviewVersion === 1 ? m.python || localPython : localPython;
  if (path.isAbsolute(python)) {
    const physical = await realpath(python).catch(error => { if (error.code === 'ENOENT') return path.resolve(python); throw error; });
    requireValue(relativePathInside(await realpath(root), physical) === null, '图片解码器不能来自归档目录');
  }
  const execution = await readJson(await inside(root, 'execution.json')).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  const diagnostics = [];
  problems.push(...(m.packageIssues ?? []));
  globalProblems.push(...(m.packageIssues ?? []));
  if (execution?.status === 'BLOCKED') problems.push('执行阻断: ' + execution.reason);
  if (execution?.status === 'BLOCKED') globalProblems.push('执行阻断: ' + execution.reason);
  if (execution) {
    requireValue(execution.runId === m.runId && execution.mode === m.mode, '执行记录不属于本轮');
    const previous=execution.retryFrom, proof=previous?.retryEvidence;
    if (proof && typeof proof==='object') {
      try {
        const file=await inside(previous.directory,proof.file);
        requireValue(await fingerprint(file)===proof.sha256, '复验前置状态证据已变化');
        const record=await readJson(file);
        requireValue(record.runId===previous.runId && record.executionSha256===previous.executionSha256 &&
          record.capturedAt===proof.capturedAt && scenarioKey(record)===scenarioKey(proof) &&
          previous.branches.some(b=>scenarioKey(b)===scenarioKey(record)), '复验前置证据与执行分支不一致');
      } catch {
        problems.push('复验前置状态证据缺失或已变化');
        globalProblems.push('复验前置状态证据缺失或已变化');
      }
    }
    const starts = execution.events.filter(e => e.type === 'phase-start').map(e => e.phase);
    requireValue(JSON.stringify(starts) === JSON.stringify((m.mode === 'COMPARE' ? ['before', 'after'] : ['after']).slice(0, starts.length)), '阶段执行顺序错误');
    if (starts.includes('after') && m.mode === 'COMPARE') {
      const beforeEnd = execution.events.findIndex(e => e.type === 'phase-end' && e.phase === 'before');
      const reset = execution.events.findIndex(e => e.type === 'reset');
      const afterStart = execution.events.findIndex(e => e.type === 'phase-start' && e.phase === 'after');
      requireValue(beforeEnd >= 0 && reset > beforeEnd && afterStart > reset, '未完成before或未记录复位即开始after');
    }
    if (execution.status === 'BLOCKED') {
      const diagnostic = execution.events.find(e => e.type === 'blocked')?.diagnostic;
      diagnostics.push(blockedDiagnostic(execution, { ...diagnostic,
        phase: starts.includes(diagnostic?.phase) ? diagnostic.phase : undefined, reason: execution.reason }));
    }
  }
  let judgments = null;
  try {
    judgments = judgmentsInput ?? await readJson(path.join(root, 'judgments.json'));
    requireValue((m.scenarioAdmissionVersion !== 1 || judgments.schemaVersion === 2) &&
      judgments.runId === m.runId && judgments.planSha256 === m.hashes['inputs/plan.json'] && Array.isArray(judgments.checks) &&
      (judgments.pageChecks === undefined || Array.isArray(judgments.pageChecks)), '视觉判定来源已过期');
  } catch (error) { if (error.code !== 'ENOENT') problems.push('视觉未验证: ' + error.message); judgments = null; }
  const admission = execution?.admission ?? [];
  const notAdmitted = new Map(admission.filter(a => a.status === 'NOT_ADMITTED').map(a => [scenarioKey(a), a.reason]));
  const trialDiagnostics = (m.packages.after?.beforeTrialDiagnostics ?? []).filter(item => notAdmitted.has(scenarioKey(item)));
  for (const entry of admission.filter(a => a.status === 'NOT_ADMITTED' && a.trialReceipt)) {
    const c = plan.cases.cases.find(item => item.id === entry.caseId && item.branches?.some(b => b.id === entry.branchId));
    if (!c) continue;
    try {
      const file = await inside(root, entry.trialReceipt);
      requireValue(await fingerprint(file) === entry.trialSha256, '两阶段试跑回执哈希不一致');
      const receipt = await readJson(file);
      requireValue(receipt.runId === m.runId && receipt.acceptance === false && receipt.trial?.phase === 'both', '试跑回执不属于本轮');
      for (const phase of ['before', 'after']) {
        const diagnostic = await readTrialDiagnostic(root, file, receipt, m, c, entry.branchId, phase);
        if (!diagnostic) continue;
        const captures = diagnostic.captures.map(cp => ({ ...cp,
          screenshot: path.relative(root, cp.screenshot), layoutTree: path.relative(root, cp.layoutTree) }));
        trialDiagnostics.push({ ...diagnostic, captures });
      }
    } catch (error) {
      trialDiagnostics.push({ caseId: c.id, branchId: entry.branchId, evidenceIssue: error.message, captures: [] });
    }
  }
  const checkMeasuredHits = plan.spec.smoke?.bindings.some(b => b.testContract >= 3);
  const phaseNames = m.mode === 'COMPARE' ? ['before', 'after'] : ['after'];
  for (const phase of phaseNames) {
    phases[phase] = {};
    for (const c of plan.cases.cases) {
      const record = phases[phase][c.id] = { valid: false, dataVerified: false, observations: {}, actuals: {}, captures: [], visuals: {} };
      const entry = execution?.phases[phase]?.cases[c.id], frozen = m.hashes[caseFile(c.id, m.caseFormat)];
      let dir, workerReceipt;
      try {
        if (!entry && c.branches?.length && c.branches.every(b => notAdmitted.has(scenarioKey({ caseId: c.id, branchId: b.id })))) {
          record.reason = c.branches.map(b => notAdmitted.get(scenarioKey({ caseId: c.id, branchId: b.id }))).join('；');
          continue;
        }
        requireValue(entry, '本阶段未执行该例');
        dir = await inside(root, entry.directory);
        const r = await readJson(await inside(dir, 'result.json'));
        if (!entry.processFailure && entry.status === r.status && r.runId === m.runId && r.phase === phase &&
            r.caseId === c.id && typeof frozen === 'string' && r.scriptSha256 === frozen) workerReceipt = r;
        requireValue(entry.status === 'EXECUTED' && r.status === 'EXECUTED' && r.runId === m.runId && r.phase === phase && r.caseId === c.id &&
          typeof frozen === 'string' && r.scriptSha256 === frozen, '缺少本轮有效执行回执');
        const installed = execution.events.find(e => e.type === 'installed' && e.phase === phase);
        requireValue(installed && r.startedAt * 1000 >= installed.time && r.finishedAt >= r.startedAt, '执行早于实际安装或缺少时间');
        const pkg = m.packages[phase];
        const identities = await Promise.all(pkg.artifacts.map(async a => packageIdentity(await inside(root, a.path), pkg.module)));
        const primary = identities.filter(i => i.primary); requireValue(primary.length === 1, '归档主模块身份不唯一');
        checkInstalled(installed.packageInfo, primary[0]);
        if (c.branches) {
          requireValue(Array.isArray(r.branches) && r.branches.length === c.branches.length && new Set(r.branches.map(b => b.id)).size === c.branches.length, '分支回执遗漏或重复');
          record.branches = {};
          for (const branch of c.branches) {
            const actual = r.branches.find(b => b.id === branch.id);
            const deferredReason = notAdmitted.get(scenarioKey({ caseId: c.id, branchId: branch.id }));
            requireValue(!deferredReason || actual?.status === 'NOT_RUN', '未准入分支违规执行');
            const valid = actual?.status === 'EXECUTED' && actual.startedAt >= r.startedAt && actual.finishedAt <= r.finishedAt && actual.finishedAt >= actual.startedAt &&
              actual.routeSteps === branch.navigation.length && actual.triggeredAt >= actual.startedAt && actual.triggeredAt <= actual.finishedAt && actual.dataState &&
              actual.dataState.verifiedAt >= actual.startedAt && actual.dataState.verifiedAt <= actual.triggeredAt &&
              (branch.statePolicy?.kind !== 'STATEFUL' || actual.resetAt >= actual.startedAt && actual.resetAt <= actual.dataState.verifiedAt) &&
              isDeepStrictEqual(actual.dataState.actual, branch.state) && isDeepStrictEqual(actual.dataState.expected, branch.state);
            const probe = plan.spec.points.find(point => point.id === branch.pointId)?.hitTest;
            const actions = branch.trigger ?? c.phaseActions?.[branch.phaseTrigger]?.[phase];
            const missingTouch = checkMeasuredHits && valid && distinguishesHitRegions(actions, probe) && !hasMeasuredHit(actions, probe, actual.boundaryTouches);
            const reason = missingTouch ? '缺少与冻结触点一致且仍落在差异带内的实际像素回执' : deferredReason;
            record.branches[branch.id] = { ...actual, ...(reason ? { reason } : {}), valid: !!valid && !missingTouch };
            if (missingTouch) problems.push(`${phase}/${c.id}/${branch.id}: ${reason}`);
            if (!valid) problems.push(`${phase}/${c.id}/${branch.id}分支未验证: ${actual?.reason || '复位、导航或触发时序缺少有效回执'}`);
          }
          record.dataVerified = Object.values(record.branches).every(b => b.valid);
        } else {
          requireValue(r.dataState && isDeepStrictEqual(r.dataState.actual, c.preconditions.state) && isDeepStrictEqual(r.dataState.expected, c.preconditions.state), '前置数据复位没有实际验证');
          record.dataVerified = true;
        }
        for (const obs of r.observations) {
          const a = c.assertions.find(a => a.id === obs.assertionId && a.kind === 'functional');
          requireValue(a && !Object.hasOwn(record.observations, a.id), '未知或重复功能断言');
          requireValue(!a.branchId || obs.branchId === a.branchId, '功能断言分支不一致');
          if (a.branchId) requireValue(obs.time >= record.branches[a.branchId]?.triggeredAt && obs.time <= record.branches[a.branchId]?.finishedAt, '功能观测不在分支触发后');
          const expected = phase === 'before' ? a.beforeExpected : a.afterExpected;
          requireValue(isDeepStrictEqual(obs.expected, expected), '执行使用了不同预期');
          const observed = isDeepStrictEqual(obs.actual, expected) ? 'PASS' : 'FAIL';
          requireValue(obs.status === observed, '功能状态与实际值矛盾');
          record.observations[a.id] = observed; record.actuals[a.id] = obs.actual;
        }
        record.valid = true; record.reason = r.reason ?? '';
        const seen = new Set();
        for (const cp of r.captures) {
          try {
          requireValue(cCapture(plan, c.id, cp.captureId) && !seen.has(cp.captureId) && cp.runId === m.runId && cp.phase === phase &&
            cp.caseId === c.id && cp.attempt === r.attempt && cp.time >= r.startedAt && cp.time <= r.finishedAt, '采集点身份/时间错误'); seen.add(cp.captureId);
          const expectedCapture = cCapture(plan, c.id, cp.captureId);
          if (expectedCapture.branchId) {
            const branch = record.branches[expectedCapture.branchId];
            requireValue(branch?.valid && cp.branchId === branch.id && cp.time >= branch.startedAt && cp.time <= branch.finishedAt, '采集点分支/时间无效');
            requireValue(expectedCapture.region === 'overview' ? cp.time <= branch.triggeredAt : cp.time >= branch.triggeredAt, '采证不在声明的触发前后阶段');
          }
          const image = await inside(dir, cp.screenshot), tree = await inside(dir, cp.layoutTree);
          requireValue(await fingerprint(image) === cp.screenshotSha256 && await fingerprint(tree) === cp.layoutSha256, '证据哈希漂移');
          const layout = await readJson(tree); requireValue(layout && !Array.isArray(layout) && typeof layout === 'object', '布局树无效');
          const check = await invoke(python, workerArgs('image', image), { cwd: toolWorkingDirectory, timeoutMs: 30_000 });
          requireValue(check.exitCode === 0 && !check.timedOut && !check.error && !check.signal,
            `图片解码校验失败（Python: ${python}）: ${check.errorCode || check.error || check.stderr || '图片格式无效'}`);
          const capture = { ...cp };
          // This field is derived from the verified layout, never trusted from the worker.
          delete capture.layoutWitnessVerified;
          if (m.layoutWitnessRequired) {
            const review = judgments?.reviews?.find(r => r.phase === phase && r.caseId === c.id && r.captureId === cp.captureId);
            capture.layoutWitnessVerified = matchesLayoutWitness(layout, review?.layoutWitness);
          }
          record.captures.push({ ...capture, screenshot: path.relative(root, image), layoutTree: path.relative(root, tree) });
          } catch (error) { problems.push(`${phase}/${c.id}/${cp.captureId}: ${error.message}`); }
        }
        for (const a of c.assertions.filter(a => a.kind === 'visual')) {
          try {
          const checks = judgments?.checks.filter(j => j.phase === phase && j.caseId === c.id && j.assertionId === a.id) ?? [];
          if (checks.length !== 1) continue;
          const j = checks[0];
          requireValue(assertionRecord(record, a).valid, '缺少本分支有效执行');
          requireValue(['PASS', 'FAIL', 'UNVERIFIED'].includes(j.status) && typeof j.reason === 'string' && j.reason.trim(), '视觉结论/理由缺失');
          requireValue(['SAME', 'ALLOWED_CHANGE', 'REGRESSION', 'UNVERIFIED'].includes(j.difference), '视觉差异结论缺失');
          validateVisualVerdict(j);
          if (j.difference === 'ALLOWED_CHANGE') {
            if (plan.spec.smoke?.semanticBaselineRequired) validateAllowedChange(j, plan, [a], a.rowRefs);
            else requireValue(Array.isArray(a.allowedDifferences) && a.allowedDifferences.length > 0, '没有获批差异声明');
          }
          const expected = c.capturePoints.filter(cp => cp.assertionIds.includes(a.id)).map(cp => cp.id);
          requireValue(Array.isArray(j.evidence) && expected.every(id => j.evidence.some(e => e.captureId === id)) &&
            j.evidence.every(e => record.captures.some(cp => cp.captureId === e.captureId && cp.screenshotSha256 === e.screenshotSha256 && cp.layoutSha256 === e.layoutSha256)), '视觉证据引用缺失/过期');
          if (m.visualReviewVersion === 1 && (j.status !== 'UNVERIFIED' || j.difference !== 'UNVERIFIED'))
            requireVisualReviews(judgments, phase, c, record.captures,
              phase === 'after' && m.mode === 'COMPARE' && j.difference !== 'UNVERIFIED' ? phases.before?.[c.id] : null, a);
          record.visuals[a.id] = j;
          } catch (error) { problems.push(`${phase}/${c.id}/${a.id}视觉未验证: ${error.message}`); }
        }
      } catch (error) { record.valid = false; record.captures = []; record.reason = error.message; problems.push(`${phase}/${c.id}: ${error.message}`); }
      if (entry) {
        let receipt = 'result.json', diagnosticRecord = workerReceipt;
        if (!workerReceipt && dir && entry.status === 'BLOCKED') {
          const failure = await inside(dir, 'process-failure.json').then(readJson).catch(() => null);
          if (failure?.runId === m.runId && failure.phase === phase && failure.caseId === c.id &&
              (failure.scriptSha256 === undefined || failure.scriptSha256 === frozen) && failure.status === 'BLOCKED') {
            diagnosticRecord = failure;
            receipt = 'process-failure.json';
          }
        }
        if (!record.valid && diagnosticRecord?.status !== 'BLOCKED') {
          diagnosticRecord = { status: 'BLOCKED', reason: record.reason, failureDetail: { reasonCode: 'RECEIPT_UNAVAILABLE' } };
          receipt = undefined;
        }
        diagnostics.push(...caseDiagnostics(execution, { phase, caseId: c.id, directory: entry.directory, receipt,
          record: diagnosticRecord, observations: record.valid ? workerReceipt?.observations?.filter(item =>
            !item.branchId || record.branches?.[item.branchId]?.valid) : [] }));
      }
    }
  }
  const pageComparisons = auditPages(plan, phases, m.mode, judgments, problems, { requireReviews: m.visualReviewVersion === 1 });
  if (problems.includes('页面判定包含未知或未授权目标')) globalProblems.push('页面判定包含未知或未授权目标');
  const pageSummaries = summarizePages(pageComparisons);
  const rows = aggregateRows(plan, phases, m.mode);
  for (const row of rows) {
    const relevant = pageComparisons.filter(page => page.rowRefs.some(ref => ref.sourceId === row.sourceId && ref.rowId === row.rowId));
    row.pageDifference = relevant.some(page => page.difference === 'UNEXPECTED_CHANGE') ? 'UNEXPECTED_CHANGE'
      : relevant.some(page => page.difference === 'UNVERIFIED') ? 'UNVERIFIED'
      : relevant.some(page => page.difference === 'EXPECTED_CHANGE') ? 'EXPECTED_CHANGE' : relevant.some(page => page.difference === 'SAME') ? 'SAME' : 'NOT_REQUIRED';
    if (row.pageDifference === 'UNVERIFIED') row.compared = false;
  }
  const caseEntries = Object.values(execution?.phases ?? {}).flatMap(phase => Object.values(phase.cases ?? {}));
  const executionProgress = { attemptedCases: caseEntries.length, plannedCases: plan.cases.cases.length * phaseNames.length,
    plannedBranches: plan.cases.cases.reduce((sum, c) => sum + (c.branches?.length ?? 0), 0) * phaseNames.length,
    completedBranches: Object.values(phases).reduce((sum, phase) => sum + Object.values(phase)
      .reduce((count, entry) => count + Object.values(entry.branches ?? {}).filter(branch => branch.valid).length, 0), 0),
    blockedBranches: caseEntries.reduce((sum, entry) => sum + (entry.blockedBranches ?? 0), 0) };
  const summary = { executionProgress, ...(execution?.retryFrom ? { retryFrom: execution.retryFrom } : {}),
    ...(admission.length ? { admission } : {}), ...(trialDiagnostics.length ? { trialDiagnostics } : {}),
    schemaVersion: 1, rowStatusVersion: 1, globalProblems, ...(plan.spec.smoke?{smoke:plan.spec.smoke}:{}), runId: m.runId, mode: m.mode, device: m.device, packages: m.packages, executionStatus: execution?.status ?? 'NOT_RUN',
    comparisonBasis: comparisonBasis(m.packages, m.mode),
    sources: plan.sources.map(s => ({ sourceId: s.sourceId, sha256: s.sha256, totalRows: s.rows.length, selectedRows: s.rows.filter(r => r.selected).length })),
    counts: { sourceRows: plan.sources.reduce((n, s) => n + s.rows.length, 0),
      notSelected: plan.sources.reduce((n, s) => n + s.rows.filter(r => !r.selected).length, 0),
      functionalPlanned: rows.filter(r => r.after.assertions.some(a => a.kind === 'functional')).length,
      selected: rows.length, complete: rows.filter(r => r.coverage === 'COMPLETE').length, comparable: rows.filter(r => r.comparable).length,
      compared: rows.filter(r => r.compared).length,
      afterPassed: rows.filter(r => r.after.functional === 'PASS').length, afterFailed: rows.filter(r => r.after.functional === 'FAIL').length,
      visuallyVerified: rows.filter(r => ['PASS', 'FAIL'].includes(r.after.visual)).length,
      pageBranches: pageComparisons.filter(c => c.branchId).length,
      pageComparisons: pageSummaries.filter(c => c.applicable !== false).length, pageNotApplicable: pageSummaries.filter(c => c.applicable === false).length,
      pageCompared: pageSummaries.filter(c => ['SAME', 'EXPECTED_CHANGE', 'UNEXPECTED_CHANGE'].includes(c.difference)).length,
      pageFailed: pageSummaries.filter(c => c.difference === 'UNEXPECTED_CHANGE').length, pageUnverified: pageSummaries.filter(c => c.difference === 'UNVERIFIED').length }, rows, phases, pageComparisons, pageSummaries, problems,
    issues: bindDiagnosticRows(diagnostics, plan) };
  const regressionPath = 'inputs/regression.json';
  if (Object.hasOwn(m.hashes, regressionPath)) {
    const regression = await readJson(await inside(root, regressionPath));
    if (regression.originalScope) {
      const selected = new Set(rows.map(rowKey));
      summary.originalScope = { authorized: regression.originalScope.length,
        omitted: regression.originalScope.filter(ref => !selected.has(rowKey(ref))) };
    }
  }
  summary.acceptance = acceptanceCounts(Object.fromEntries(plan.sources.flatMap(source => Object.entries(
    runtimeRowStatuses(summary, source.sourceId, rows.filter(r => r.sourceId === source.sourceId).map(r => r.rowId)))
    .map(([id, verdict]) => [rowKey({ sourceId: source.sourceId, rowId: id }), verdict]))));
  if (persist) await atomicWrite(await inside(root, 'audit.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

export async function writeReport(root, deliveryDirectory, options = {}) {
  const summary = await auditRun(root, options), screenshots = Object.create(null);
  for (const row of summary.rows) {
    screenshots[row.sourceId] ??= {};
    screenshots[row.sourceId][row.rowId] = [...new Set(['before', 'after'].flatMap(phase => (row[phase]?.screenshots ?? []).map(cp =>
      `${phase}/${cp.caseId}/${cp.captureId}: ${path.relative(deliveryDirectory, path.join(root, cp.screenshot))}`)))].join('\n');
  }
  await atomicWrite(await inside(root, 'screenshots-by-source.json'), JSON.stringify(screenshots, null, 2) + '\n');
  await atomicWrite(await inside(root, 'test-report.html'), await renderTestReport(root, summary));
  return summary;
}
