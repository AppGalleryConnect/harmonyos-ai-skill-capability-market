import { readFile } from 'node:fs/promises';
import { beforeCaseDesign } from './before-case-design.mjs';
import path from 'node:path';
import { taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { locked, unchanged } from '../csv/storage.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { activeDecision } from '../shared/platform/assessment-source.mjs';
import { readJson } from './io.mjs';
import { assertSourceMatches, requireValue, textValue } from './contracts.mjs';

const assessments = (state, rowIds) => rowIds.map(rowId => ({ rowId, category: state.canonical.get(rowId).category,
  assessmentSha256: state.records.find(record=>record.value?.rowResults?.some(row=>row.rowId===rowId))?.value.assessmentSource?.sha256 ?? null,
  reviewRequired: state.reviewRowIds.has(rowId),
  decisionSha256: sha256(JSON.stringify([...(state.progress.value.decisions?.repair?.approvedItems ?? []),...(state.progress.value.decisions?.repair?.declinedItems ?? [])]
    .filter(item=>item.rowIds?.includes(rowId) && activeDecision(item,state.progress.value.decisions.repair)))) }));

export async function taskSmokeBinding(source, options) {
  const { participant } = await taskProject({ ...options, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  assertSourceMatches(source, state.raw);
  const decision = state.progress.value.decisions?.runtime?.selections?.find(item => item.sourceId === source.sourceId);
  const selected = source.rows.filter(row => row.selected).map(row => row.rowId);
  requireValue(decision && decision.sourceSha256 === source.sha256 && ['COMPARE', 'AFTER_ONLY'].includes(decision.mode) &&
    textValue(decision.answer) && textValue(decision.source) &&
    (options.regressionSubset === true ? selected.every(id=>decision.rowIds.includes(id)) : JSON.stringify(decision.rowIds) === JSON.stringify(selected)), '冒烟选择或授权已变化，重新执行smoke-scope');
  return { ...decision, ...(options.regressionSubset === true ? { rowIds: selected, authorizationRowIds: decision.rowIds, regressionSubset: true } : {}),
    taskFile: path.resolve(options.taskFile), projectPath: participant.projectRoot, assessments: assessments(state, selected) };
}

export async function verifySmokeScope(plan) {
  for (const binding of plan.spec.smoke?.bindings ?? []) {
    const source = plan.sources.find(item => item.sourceId === binding.sourceId);
    requireValue(source && JSON.stringify(await taskSmokeBinding(source, binding)) === JSON.stringify(binding), '冒烟授权绑定已变化');
  }
}

export async function prepareSmokeScope(directory, options, input) {
  const sources = await readJson(path.join(directory, 'sources.json'));
  const source = sources.find(item => item.sourceId === options.sourceId);
  requireValue(source && ['COMPARE', 'AFTER_ONLY'].includes(input.mode) && textValue(input.answer) && textValue(input.source), '冒烟授权缺少来源、明确方式及真实答复');
  requireValue(input.selection === 'all' || Array.isArray(input.selection), '冒烟选择必须为all或完整rowId数组');
  const rowIds = source.rows.filter(row => input.selection === 'all' || input.selection.includes(row.rowId)).map(row => row.rowId);
  requireValue((input.selection === 'all' || new Set(input.selection).size === input.selection.length && input.selection.length === rowIds.length) &&
    JSON.stringify(rowIds) === JSON.stringify(source.rows.filter(row => row.selected).map(row => row.rowId)), 'sources选择与用户授权不一致');
  const { participant } = await taskProject({ ...options, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  assertSourceMatches(source, state.raw);
  const decision = { testContract: 2, sourceId: source.sourceId, sourceSha256: source.sha256, mode: input.mode, rowIds, answer: input.answer, source: input.source };
  if (input.mode === 'COMPARE') await beforeCaseDesign(options.beforeDirectory ?? path.join(directory, 'packages'));
  const file = path.join(directory, 'test-spec.json');
  let original = null;
  try { original = await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const spec = original === null ? { schemaVersion: 1, points: [], gaps: [] } : JSON.parse(original);
  requireValue(!spec.smoke || spec.smoke.mode === input.mode, '多个来源必须使用相同冒烟方式');
  const binding = { ...decision, taskFile: path.resolve(options.taskFile), projectPath: participant.projectRoot, assessments: assessments(state,rowIds) };
  spec.requireFunctionalCoverage = true;
  spec.classifications = (spec.classifications ?? []).map(item=>({...item,rowRefs:item.rowRefs.filter(ref=>ref.sourceId!==source.sourceId)})).filter(item=>item.rowRefs.length);
  for (const category of new Set(binding.assessments.map(row=>row.category))) spec.classifications.push({ category,
    rowRefs:binding.assessments.filter(row=>row.category===category).map(row=>({sourceId:source.sourceId,rowId:row.rowId})) });
  spec.smoke = { schemaVersion: 1, semanticBaselineRequired: true, mode: input.mode, bindings: [...(spec.smoke?.bindings ?? []).filter(b => b.sourceId !== source.sourceId), binding] };
  await locked(participant.outputLayout, async () => {
    await unchanged(state, []);
    let current = null;
    try { current = await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    requireValue(current === original, '冒烟规格在登记期间变化');
    const progress = state.progress.value, runtime = progress.decisions?.runtime ?? {};
    await updateProgress(state.progress, { ...progress, decisions: { ...progress.decisions,
      runtime: { ...runtime, mode: input.mode, selections: [...(runtime.selections ?? []).filter(d => d.sourceId !== source.sourceId), decision] } } });
    await atomicWrite(file, JSON.stringify(spec, null, 2) + '\n');
  });
  return binding;
}
