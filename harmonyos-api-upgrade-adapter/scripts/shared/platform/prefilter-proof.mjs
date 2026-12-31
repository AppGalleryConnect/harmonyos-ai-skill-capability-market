import { sha256 } from '../io/fs-utils.mjs';
import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadChangelogIndex } from './changelog-index.mjs';
import { confirmChangelogSource, findChangelogSource, matchesAssessmentSource } from './changelog-assessment.mjs';
const defaultReferences = fileURLToPath(new URL('../../../references/changelogs/', import.meta.url));
export function frameworkGroup(state, rows) {
  return rows.length && rows.every(row => row.ruleId?.startsWith('RNOH-')
    && row.evidence?.['Detection Source'] === 'RNOH_STATIC_RULE'
    && state.scanMetadata?.rnoh?.rules?.some(rule => rule.ruleId === row.ruleId))
    && state.participant.attempts.some(item => item.batchId === state.participant.initialBatchId && item.origin === 'SCANNER');
}

export function stamp(state, group, ids, status, index, root) {
  return { status, batch: state.participant.initialBatchId, groupId: group.id,
    csv: state.raw.sha256, rows: sha256(JSON.stringify(ids)), index: index?.source?.hash, root };
}

export async function requirePrefilter(state, group) {
  if (!state.participant.assessmentContract && !state.progress.value?.assessmentContract && !group.prefilter) return;
  const ids = group.rowResults.map(row => row.rowId);
  const rows = state.inspected.rows.filter(row => ids.includes(row.rowId));
  const original=state.inspected.groups.find(g=>g.rowIds.includes(ids[0]));
  if (!original || JSON.stringify(ids)!==JSON.stringify(original.rowIds)) throw new Error(`预筛选分组 ${group.id} 与原始行不一致`);
  if (frameworkGroup(state, rows)) return;
  const proof = group.prefilter;
  const fail = () => { throw new Error(`分组 ${group.id} 预筛选未完成或依据已变化，请执行 prefilter-assessment 并复核来源`); };
  if (group.changelogAssessment ? proof?.status !== 'SKIPPED' : !proof || !['CHECKED','UNRESOLVED'].includes(proof.status) || group.solutionSource === undefined) fail();
  const root = await realpath(proof.root ?? defaultReferences);
  const index = state.prefilterIndexes?.get(root) ?? await loadChangelogIndex(root, { allowInvalidAdaptationFlags:true });
  state.prefilterIndexes?.set(root,index);
  if (!state.snapshots.includes(index.source)) state.snapshots.push(index.source);
  if (JSON.stringify(proof) !== JSON.stringify(stamp(state,group,ids,proof.status,index,root))) fail();
  if (proof.status === 'UNRESOLVED') {
    if (group.solutionSource !== null) fail();
    return;
  }
  const candidate = findChangelogSource(index.documents, rows);
  // 免评估来源两类都放行：noAdaptationRequired 标记与静态预筛规则命中（changelogAssessment.prefilter）。
  if (group.changelogAssessment) {
    if (!candidate || group.changelogAssessment.documentSha256 !== candidate.source.documentSha256
      || !matchesAssessmentSource({ ...group.changelogAssessment, indexSha256: group.changelogAssessment.indexSha256 ?? index.source.hash }, rows)) fail();
  } else if (!candidate || candidate.source.noAdaptationRequired || !sameSolution(group.solutionSource,candidate)) fail();
  const snapshot = await confirmChangelogSource(root, candidate, index);
  if (!snapshot) fail();
  state.snapshots.push(snapshot);
}

function sameSolution(solution, {source, document}) {
  return solution && ['changeId','title','version','localReference','documentSha256'].every(k => solution[k] === source[k])
    && solution.adaptationSolutionCategory === (document.adaptationSolutionCategory ?? null);
}
