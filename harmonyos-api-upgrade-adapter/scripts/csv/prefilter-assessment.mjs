import { frameworkGroup, stamp } from '../shared/platform/prefilter-proof.mjs';
import { realpath } from 'node:fs/promises';
import { taskReferences } from '../knowledge/task-references.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { loadChangelogIndex } from '../shared/platform/changelog-index.mjs';
import { changelogResult, confirmChangelogSource, findChangelogSource } from '../shared/platform/changelog-assessment.mjs';
import { evaluatePrefilter } from '../shared/platform/prefilter-rules.mjs';
import { checkSnapshot, inspectProjectGroups, taskProject } from '../shared/platform/group-results.mjs';
import { atomicWrite } from '../shared/io/fs-utils.mjs';
import { locked, unchanged } from './storage.mjs';

const untouched = row => row.category === '待分类' && row.outcome === 'PENDING'
  && !row.reason && !row.compatibility && !row.next && !row.changes.length && !row.evidence.length
  && row.reportSummary === undefined && row.impact === undefined;

export async function prefilterAssessment(options) {
  const { task, participant } = await taskProject(options);
  return locked(participant.outputLayout, async () => {
    const { result, state } = await inspectProjectGroups(options);
    const entries = new Map(state.records.map(entry => [entry.value?.id ?? entry.reference.id, entry]));
    const groups = result.groups.map(group => ({ ...group, entry: entries.get(group.id) }));
    if (groups.some(group => !group.entry?.value)) throw new Error('请先运行 csv prepare 初始化原始行分组');
    const eligible = groups.filter(({ entry }) => {
      const group = entry.value;
      return !group.assessmentSource && !group.changelogAssessment && !group.changeSummary && !group.knowledge
        && !group.reviewRowIds?.length && !group.rowClassifications?.length && group.rowResults?.every(untouched);
    });
    const warnings = [], skipped = new Set(groups.filter(({ entry }) => entry.value.changelogAssessment).map(group => group.id));
    if (eligible.length) {
      let root, index;
      try {
        const refs = await taskReferences(task);
        root = await realpath(options.referenceRoot ?? refs.root);
        if (task.officialReferences && !samePath(root,await realpath(refs.root)))
          throw new Error('免评估目录与扫描资料不一致');
        index = await loadChangelogIndex(root, { allowInvalidAdaptationFlags: true });
        if (index.schemaVersion !== 2) throw new Error('缺少 v2 changelog 索引');
      } catch (error) { warnings.push(`免评估资料不可用，其余分组继续评估：${error.message}`); }
      const rawRows = new Map(state.inspected.rows.map(row => [row.rowId, row]));
      const inspectedGroups = new Map(state.inspected.groups.flatMap(group => group.rowIds.map(id => [id, group])));
      const updates = [], verified = new Map();
      for (const { id, entry } of eligible) {
        const group = entry.value, ids = group.rowResults.map(row => row.rowId);
        const inspected = inspectedGroups.get(ids[0]);
        if (!inspected || ids.length !== inspected.rowIds.length || ids.some((id, i) => id !== inspected.rowIds[i])) continue;
        if (frameworkGroup(state, ids.map(id => rawRows.get(id)))) {
          if (group.prefilter?.status!=='FRAMEWORK') updates.push({id,entry,value:{...group,prefilter:{status:'FRAMEWORK'}}});
          continue;
        }
        const candidate = index?.schemaVersion === 2 && findChangelogSource(index.documents, ids.map(id => rawRows.get(id)));
        if (candidate && !verified.has(candidate.document.path)) {
          verified.set(candidate.document.path, await confirmChangelogSource(root, candidate, index).catch(() => null));
        }
        const snapshot = candidate ? verified.get(candidate.document.path) : null;
        if (!snapshot && candidate) warnings.push(`类别、免评估标记或正文无法核对，继续评估：${candidate.document.path}`);
        // 静态预筛：工程级规则直接命中。
        const prefilter = snapshot && !candidate.source.noAdaptationRequired
          ? await evaluatePrefilter({ document: candidate.document, rows: ids.map(rowId => rawRows.get(rowId)),
            target: state.progress.value?.versions?.target })
          : null;
        if (!snapshot || !candidate.source.noAdaptationRequired && !prefilter) {
          const solutionSource = snapshot ? {
            changeId: candidate.source.changeId, title: candidate.source.title, version: candidate.source.version,
            localReference: candidate.source.localReference, documentSha256: candidate.source.documentSha256,
            adaptationSolutionCategory: candidate.document.adaptationSolutionCategory ?? null,
          } : null;
          const prefilterStamp = stamp(state,group,ids,snapshot ? 'CHECKED' : 'UNRESOLVED',index,root);
          if (JSON.stringify(group.solutionSource) !== JSON.stringify(solutionSource) || JSON.stringify(group.prefilter) !== JSON.stringify(prefilterStamp))
            updates.push({ id, entry, snapshot, value: { ...group, solutionSource, prefilter: prefilterStamp } });
          continue;
        }
        const changelogAssessment = { ...candidate.source, ...(prefilter ? { prefilter } : {}), indexSha256: index.source.hash };
        updates.push({ id, entry, snapshot, value: { ...group, changelogAssessment, prefilter: stamp(state,group,ids,'SKIPPED',index,root),
          rowResults: ids.map(rowId => changelogResult(rowId, changelogAssessment)) } });
      }
      if (updates.length) {
        await unchanged(state, [index?.source, ...new Set(updates.map(update => update.snapshot))].filter(Boolean));
        for (const { id, entry, value } of updates) {
          await checkSnapshot(state.snapshots.find(snapshot => snapshot.file === entry.file));
          await atomicWrite(entry.file, JSON.stringify(value, null, 2) + '\n');
          if (value.changelogAssessment) skipped.add(id);
        }
      }
    }
    return { projectKey: result.projectKey, rowCount: state.raw.rows.length,
      assessmentGroupIds: groups.filter(group => !skipped.has(group.id)).map(group => group.id),
      skippedGroupIds: [...skipped], skippedRowCount: groups.filter(group => skipped.has(group.id)).reduce((sum, group) => sum + group.rowCount, 0),
      ...(warnings.length ? { warnings: [...new Set(warnings)] } : {}) };
  });
}
