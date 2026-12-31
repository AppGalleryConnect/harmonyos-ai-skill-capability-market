import { isDeepStrictEqual } from 'node:util';
import { branchesNeedingRetry } from './retry-scope.mjs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { freezeRun, verifyRun, caseFile, CASE_FORMAT } from './runs.mjs';
import { auditRun } from './report.mjs';
import { fingerprint, inside, readJson } from './io.mjs';
import { requireValue, rowKey } from './contracts.mjs';
import { taskPageBinding } from './page-scope.mjs';
import { taskSmokeBinding } from './smoke-scope.mjs';

export function recoveryWork(plan, audit) {
  const rerun = [], judgments = [];
  for (const c of plan.cases.cases) {
    const rows = audit.rows.filter(r => r.cases.includes(c.id));
    const needsRun = rows.some(r => r.coverage !== 'COMPLETE' || r.pageDifference === 'UNEXPECTED_CHANGE' ||
      ['before', 'after'].some(phase => r[phase]?.assertions.some(a => a.caseId === c.id &&
        (a.status === 'FAIL' || a.kind === 'functional' && a.status !== 'PASS')))) ||
      (audit.mode === 'COMPARE' ? ['before', 'after'] : ['after']).some(phase => {
        const record = audit.phases?.[phase]?.[c.id];
        return !record?.valid || (c.branches && c.branches.some(b => !record.branches?.[b.id]?.valid)) ||
          c.capturePoints.some(cp => !record.captures?.some(actual => actual.captureId === cp.id));
      });
    if (needsRun) rerun.push(c.id);
    else if (rows.some(r => audit.mode === 'COMPARE' && !r.compared ||
      ['before', 'after'].some(phase => r[phase]?.assertions.some(a => a.caseId === c.id && a.kind === 'visual' && a.status === 'UNVERIFIED')))) judgments.push(c.id);
  }
  return { rerun, judgments };
}

// Follow only linked executions in this run family. Directory timestamps alone do not identify a correction.
export async function correctedRegressionSource(previous, verified, options = {}) {
  if (!verified.manifest.formalOnly) return previous;
  const parent = path.dirname(path.resolve(previous));
  const children = new Map();
  for (const item of await readdir(parent, { withFileTypes: true })) {
    if (!item.isDirectory()) continue;
    const directory = path.join(parent, item.name);
    let receipt;
    try { receipt = await readJson(await inside(directory, 'execution.json')); }
    catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) continue; throw error; }
    if (!receipt.retryFrom || receipt.runId !== item.name || receipt.mode !== 'COMPARE') continue;
    const key = receipt.retryFrom.executionSha256;
    const siblings = children.get(key) ?? [];
    siblings.push({ directory, receipt });
    children.set(key, siblings);
  }
  let current = previous, source = previous;
  const samePackages = (left, right) => ['before', 'after'].every(phase =>
    isDeepStrictEqual(left[phase]?.artifacts.map(a => a.sha256).sort(), right[phase]?.artifacts.map(a => a.sha256).sort()));
  const visited = new Set();
  while (true) {
    let hash;
    try { hash = await fingerprint(await inside(current, 'execution.json')); }
    catch (error) { if (error.code === 'ENOENT') break; throw error; }
    const candidates = children.get(hash) ?? [];
    if (!candidates.length) break;
    requireValue(candidates.length === 1, '原运行有多条复验路线，请指定目标复验 run 或使用 --exact-source');
    const { directory, receipt } = candidates[0];
    requireValue(!visited.has(directory), '复验来源成环');
    visited.add(directory);
    const { manifest, plan } = await verifyRun(directory);
    const original = verified.manifest;
    requireValue(manifest.formalOnly && manifest.mode === 'COMPARE' && manifest.runId === receipt.runId &&
      receipt.retryFrom.runId === path.basename(path.resolve(current)) &&
      original.hashes[original.independentBaseline] === manifest.hashes[manifest.independentBaseline] &&
      isDeepStrictEqual(original.device, manifest.device) && samePackages(original.packages, manifest.packages) &&
      isDeepStrictEqual(plan.sources, verified.plan.sources), '复验后继与原范围、基线、设备或阶段包不一致');
    current = directory;
    if (receipt.status === 'FINISHED' && !receipt.failedAssertions && !receipt.blockedBranches && !receipt.retryFrom.deferred?.length &&
        receipt.completedBranches > 0 && receipt.completedBranches === receipt.retryFrom.branches.length * 2) {
      const audit = await auditRun(directory, { ...options, persist: false });
      if (!audit.globalProblems.length && !branchesNeedingRetry(plan, audit, receipt).length) source = directory;
    }
  }
  return source;
}

export async function prepareRegression(previous, config, directory, options = {}) {
  const requestedSource = path.resolve(previous);
  const requested = await verifyRun(previous);
  const chosen = options.exactSource ? previous : await correctedRegressionSource(previous, requested, options);
  const { manifest, plan: original } = chosen === previous ? requested : await verifyRun(chosen);
  requireValue(manifest.caseFormat === CASE_FORMAT, '历史Python用例只供报告，请重新生成JSON操作清单');
  const audit = await auditRun(previous, options);
  const recovery = recoveryWork(requested.plan, audit);
  const initial = config.caseIds ?? recovery.rerun;
  if (config.caseIds === undefined && !initial.length && recovery.judgments.length) return {
    status: 'JUDGMENT_REQUIRED', runDirectory: path.resolve(previous), caseIds: recovery.judgments,
    note: '现有执行和采证完整；读取本run证据补全judgments.json后重新report/csv，无需重新操作设备。' };
  requireValue(Array.isArray(initial) && initial.length > 0 && new Set(initial).size === initial.length &&
    initial.every(id => original.cases.cases.some(c => c.id === id)), '没有可复验用例或caseIds包含未知/重复用例');
  previous = chosen;
  // Expand through shared rows so a passing sibling branch is not silently lost.
  const ids = new Set(initial), rows = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of original.cases.cases) {
      const refs = c.assertions.flatMap(a => a.rowRefs);
      if (ids.has(c.id) || refs.some(r => rows.has(rowKey(r)))) {
        if (!ids.has(c.id)) { ids.add(c.id); changed = true; }
        for (const ref of refs) if (!rows.has(rowKey(ref))) { rows.add(rowKey(ref)); changed = true; }
      }
    }
  }
  const plan = JSON.parse(JSON.stringify(original));
  const filtered = refs => refs.filter(ref => rows.has(rowKey(ref)));
  const groups = items => items.map(item => ({ ...item, rowRefs: filtered(item.rowRefs) })).filter(item => item.rowRefs.length);
  for (const source of plan.sources) for (const row of source.rows) row.selected = rows.has(rowKey({ sourceId: source.sourceId, rowId: row.rowId }));
  plan.cases.cases = plan.cases.cases.filter(c => ids.has(c.id));
  plan.spec.points = groups(plan.spec.points);
  plan.spec.gaps = groups(plan.spec.gaps ?? []);
  if (plan.spec.allowedChanges) plan.spec.allowedChanges = groups(plan.spec.allowedChanges);
  if (plan.spec.classifications) plan.spec.classifications = groups(plan.spec.classifications);
  if (plan.spec.smoke) plan.spec.smoke.bindings = await Promise.all(plan.spec.smoke.bindings.map(async binding => {
    const source=plan.sources.find(source=>source.sourceId===binding.sourceId);
    const current=await taskSmokeBinding(source,{...binding,regressionSubset:true});
    requireValue(current.mode===binding.mode && current.answer===binding.answer && current.source===binding.source &&
      JSON.stringify(current.assessments)===JSON.stringify(binding.assessments.filter(row=>rows.has(rowKey({sourceId:binding.sourceId,rowId:row.rowId})))),
      '复验评估、批准或测试授权已变化，请重新生成用例');
    return current;
  }));
  plan.routeMap.routes = groups(plan.routeMap.routes).map(route => {
    if (route.pageCompareRowRefs) {
      route.pageCompareRowRefs = filtered(route.pageCompareRowRefs);
      if (!route.pageCompareRowRefs.length) delete route.pageCompareRowRefs;
    }
    if (route.codeAnchors) route.codeAnchors = filtered(route.codeAnchors);
    return route;
  });
  if (plan.routeMap.unresolved) plan.routeMap.unresolved = groups(plan.routeMap.unresolved);
  if (plan.routeMap.pageComparison) {
    const scope = plan.routeMap.pageComparison;
    scope.gaps = groups(scope.gaps);
    scope.bindings = await Promise.all(scope.bindings.map(async binding => {
      const source = plan.sources.find(s => s.sourceId === binding.sourceId);
      const current = await taskPageBinding(source, binding);
      requireValue(JSON.stringify(current.approvedRows) === JSON.stringify(binding.approvedRows.filter(r => rows.has(rowKey({ sourceId: binding.sourceId, rowId: r.rowId })))),
        '复验批准或预期已变化，请重新生成用例');
      return current;
    }));
  }
  requireValue(config.mode === manifest.mode, '复验必须沿用原测试方式');
  if (manifest.mode === 'COMPARE') {
    requireValue(manifest.packages.before, '原run缺少有效before，不能补造对比基线');
    const before = await readJson(path.join(config.packagesDirectory, 'before', 'package.json'));
    requireValue(JSON.stringify(before.artifacts.map(a => a.sha256)) === JSON.stringify(manifest.packages.before.artifacts.map(a => a.sha256)),
      '复验必须保留原始before包，不得重建或替换');
  }
  const scripts = {};
  for (const c of plan.cases.cases) scripts[c.id] = await readFile(path.join(previous, caseFile(c.id, manifest.caseFormat)), 'utf8');
  const originalScope = manifest.hashes['inputs/regression.json']
    ? (await readJson(await inside(previous, 'inputs/regression.json'))).originalScope
    : undefined;
  const regression = { originalScope: originalScope ?? original.sources.flatMap(source => source.rows.filter(row => row.selected).map(row => ({
    sourceId: source.sourceId, rowId: row.rowId, gaps: (original.spec.gaps ?? []).filter(gap =>
      gap.rowRefs.some(ref => ref.sourceId === source.sourceId && ref.rowId === row.rowId)).map(gap => gap.reason)
  }))), requestedSource, sourceRun: path.resolve(previous), sourceRunId: manifest.runId, sourcePlanSha256: manifest.hashes['inputs/plan.json'],
    requestedCaseIds: initial, pendingJudgmentCaseIds: recovery.judgments.filter(id => !ids.has(id)), selectedCaseIds: [...ids], expandedCaseIds: [...ids].filter(id => !initial.includes(id)),
    note: '共享行的必要分支一起复验；只复用原用例和操作清单，不继承旧截图或通过。预期变更须重新设计。' };
  const root = await freezeRun(directory, plan, { ...config, scripts, regression, semanticBaselineFile: manifest.independentBaseline
    ? await inside(previous, manifest.independentBaseline) : undefined });
  return { runDirectory: root, ...regression };
}
