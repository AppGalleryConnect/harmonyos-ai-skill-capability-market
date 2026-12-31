import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { implementationScope, taskProject, readGroupResults } from '../shared/platform/group-results.mjs';
import { activeDecision } from '../shared/platform/assessment-source.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { assertSourceMatches, requireValue } from './contracts.mjs';
import { readJson } from './io.mjs';

export async function taskPageBinding(source, { taskFile, projectPath, projectKey }) {
  const { participant } = await taskProject({ taskFile, projectPath, projectKey, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  assertSourceMatches(source, state.raw);
  const repair = state.progress.value.decisions?.repair;
  const approvedRows = [];
  const selected = source.rows.filter(row => row.selected);
  const eligible = new Set(implementationScope(state).rowIds);
  requireValue(selected.every(row => eligible.has(row.rowId)), '页面范围仅允许有效批准的实施修改行');
  for (const row of selected) {
    const current = state.canonical.get(row.rowId);
    if (!['必须适配', '可选适配'].includes(current?.category)) continue;
    const approvals = (repair?.approvedItems ?? []).filter(item => activeDecision(item, repair,row.rowId) && item.rowIds.includes(row.rowId));
    if (!approvals.length) continue;
    requireValue(approvals.length === 1, `页面范围批准冲突: ${row.rowId}`);
    const item = approvals[0], record = state.records.find(record => record.value?.id === item.groupId);
    requireValue(!current.decisionOutdated && !state.reviewRowIds.has(row.rowId) && record?.value.rowResults.some(item => item.rowId === row.rowId) &&
      item.assessmentSha256 === record?.value.assessmentSource?.sha256 &&
      item.action === 'APPLY_APPROVED_CHANGE', `页面范围批准已失效: ${row.rowId}`);
    approvedRows.push({ rowId: row.rowId, category: current.category, action: item.action, approvalId: item.id,
      assessmentSha256: item.assessmentSha256, specSha256: item.specSha256, answer: item.answer, source: item.source });
  }
  return { sourceId: source.sourceId, taskFile: path.resolve(taskFile), projectPath: participant.projectRoot, ...(projectKey ? { projectKey } : {}),
    sourceSha256: source.sha256, selectedRowIds: selected.map(row => row.rowId), approvedRows, basisSha256: sha256(JSON.stringify(approvedRows)) };
}

// 此检查只用于准备/冻结；历史run的审计只读取冻结副本。
export async function verifyPageScope(plan) {
  const scope = plan.routeMap.pageComparison;
  if (!scope) return;
  for (const binding of scope.bindings) {
    const source = plan.sources.find(source => source.sourceId === binding.sourceId);
    requireValue(source, '页面批准来源未知');
    const current = await taskPageBinding(source, binding);
    requireValue(JSON.stringify(current) === JSON.stringify(binding), `页面批准或选择已变化: ${binding.sourceId}；重新执行page-scope`);
  }
}

export async function preparePageScope(directory, options) {
  const sources = await readJson(path.join(directory, 'sources.json'));
  const source = sources.find(source => source.sourceId === options.sourceId);
  requireValue(source, 'page-scope需要明确的sourceId');
  const file = path.join(directory, 'route-map.json'), original = await readFile(file, 'utf8'), routeMap = JSON.parse(original);
  const binding = await taskPageBinding(source, options);
  const prior = routeMap.pageComparison;
  routeMap.pageComparison = { schemaVersion: 1, mode: 'COMPARE', bindings: [
    ...(prior?.bindings ?? []).filter(item => item.sourceId !== source.sourceId), binding,
  ], gaps: prior?.gaps ?? [],
    ...(prior?.generatedGaps ? {generatedGaps:prior.generatedGaps} : {}),
    ...(prior?.generatedLinks ? {generatedLinks:prior.generatedLinks} : {}) };
  requireValue(await readFile(file, 'utf8') === original, 'route-map在读取批准期间变化');
  await atomicWrite(file, JSON.stringify(routeMap, null, 2) + '\n');
  return binding;
}
