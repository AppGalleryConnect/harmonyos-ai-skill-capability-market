import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { firstDifference } from './plan-difference.mjs';
import { auditRun } from './report.mjs';
import { verifyRun } from './runs.mjs';
import { inside, readJson, fingerprint } from './io.mjs';
import { requireValue, scenarioKey } from './contracts.mjs';

export function branchesNeedingRetry(plan, audit, previous, row) {
  const selected = previous.retryFrom && new Set(previous.retryFrom.branches.map(scenarioKey));
  const branches = [];
  const rowBranches = [];
  if (row) requireValue(plan.sources.some(s => s.sourceId === row.sourceId &&
    s.rows.some(r => r.selected && r.rowId === row.rowId)), '复验行不属于本轮已选来源与范围');
  for (const c of plan.cases.cases) for (const b of c.branches) {
    const ref = { caseId: c.id, branchId: b.id };
    if (!row && selected && !selected.has(scenarioKey(ref))) continue;
    if (!row && previous.selection && (previous.selection.caseId !== c.id ||
        previous.selection.branchId && previous.selection.branchId !== b.id)) continue;
    const assertions = c.assertions.filter(a => a.branchId === b.id);
    if (row) {
      if (!assertions.some(a => a.rowRefs.some(r => r.sourceId === row.sourceId && r.rowId === row.rowId))) continue;
      rowBranches.push(ref);
    }
    const captures = c.capturePoints.filter(cp => cp.branchId === b.id);
    const failed = ['before', 'after'].some(phase => {
      const rec = audit.phases[phase]?.[c.id];
      return !rec?.valid || !rec.branches?.[b.id]?.valid ||
        assertions.some(a => a.kind === 'functional' ? rec.observations[a.id] !== 'PASS' : rec.visuals[a.id]?.status === 'FAIL') ||
        captures.some(cp => !rec.captures.some(actual => actual.captureId === cp.id));
    });
    if (failed || audit.pageComparisons.some(p => p.caseId === c.id && p.branchId === b.id && p.difference === 'UNEXPECTED_CHANGE'))
      branches.push(ref);
  }
  if (row) requireValue(rowBranches.length, '该行没有绑定可执行的业务分支');
  return row && branches.length ? rowBranches : branches;
}

export async function retryScope(previousDirectory, current, currentDirectory, options) {
  const directory = path.resolve(previousDirectory);
  const { manifest, plan } = await verifyRun(directory);
  requireValue(current.runId !== manifest.runId && current.formalOnly && manifest.directExecution && manifest.mode === 'COMPARE',
    '复验需要原正式对比 run 及另一个已冻结的新 run');
  if (current.hashes[current.independentBaseline] !== manifest.hashes[manifest.independentBaseline]) {
    const original = await readJson(await inside(directory, manifest.independentBaseline));
    const revised = await readJson(await inside(currentDirectory, current.independentBaseline));
    const change = firstDifference(original.units, revised.units);
    throw new Error(change ? '复验业务判据发生变化：' + JSON.stringify(change) + '。请记录原因并按新设计确认'
      : '业务字段相同，但冻结基线身份不同；复验请沿用原 semantic-baseline.json');
  }
  requireValue(isDeepStrictEqual(current.device, manifest.device), '复验须使用原设备');
  for (const phase of ['before', 'after']) {
    const artifacts = pkg => pkg?.artifacts.map(a => a.sha256).sort();
    requireValue(current.packages[phase] && manifest.packages[phase] &&
      isDeepStrictEqual(artifacts(current.packages[phase]), artifacts(manifest.packages[phase])), '复验阶段包与原运行不一致：' + phase);
  }
  const file = await inside(directory, 'execution.json');
  const execution = await readJson(file);
  requireValue(execution.runId === manifest.runId && execution.mode === 'COMPARE' && ['FINISHED', 'BLOCKED'].includes(execution.status),
    '复验来源需要已经结束的正式执行回执');
  const audit = await auditRun(directory, { ...options, persist: false });
  const branches = branchesNeedingRetry(plan, audit, execution, options.row);
  requireValue(branches.length, '无须设备复验；缺少视觉结论时在原 run 补充审阅');
  return { runId: manifest.runId, directory, executionSha256: await fingerprint(file), ...(options.row ? { row: options.row } : {}), branches };
}
