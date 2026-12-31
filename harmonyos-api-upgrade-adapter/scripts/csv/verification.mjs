import { readFile, realpath } from 'node:fs/promises';
import { comparisonBasis } from '../shared/platform/comparison-basis.mjs';
import path from 'node:path';
import { taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { buildPhase, readVerification, verificationBasis } from '../shared/platform/task-view.mjs';
import { onlyKeys, strings } from '../shared/platform/assessment-source.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { acceptanceCounts } from '../shared/platform/runtime-verdict.mjs';

export async function recordVerification(options) {
  const {participant}=await taskProject(options), layout=participant.outputLayout;
  const state=await readGroupResults(participant,options.mode,{strict:true});
  const source=options.value ? {value:options.value,snapshot:null} : await jsonInput(options.input), input=source.value;
  onlyKeys(input,['kind','record','sourceId','rowIds','name','details','purpose','phase'],options.input);
  if (input.purpose !== undefined && !['SMOKE','REPAIR'].includes(input.purpose)) throw new Error('验证purpose必须为SMOKE或REPAIR');
  if (typeof input.record!=='string' || !input.record.trim()) throw new Error('验证引用缺少 record 路径');
  strings(input.rowIds,options.input,'rowIds');
  if (!input.rowIds.length && input.kind!=='build') throw new Error('rowIds 不能为空；仅 build 验证可为空，表示任务级验证');
  if (input.phase !== undefined && (input.kind !== 'build' || !['baseline', 'final'].includes(input.phase)))
    throw new Error('仅构建引用支持 phase=baseline 或 final');
  if (input.phase === 'baseline' && input.rowIds.length) throw new Error('适配前基线构建的 rowIds 必须为空');
  if (new Set(input.rowIds).size!==input.rowIds.length || input.rowIds.some(id=>!state.canonical.has(id))) throw new Error('验证范围含未知或重复行');
  for (const key of ['name','details']) if(input[key]!==undefined && typeof input[key]!=='string') throw new Error(`${key}必须为字符串`);
  if (!(input.kind==='runtime' && input.purpose==='SMOKE') && input.rowIds.some(id=>state.canonical.get(id).outcome==='NOT_IMPLEMENTED')) throw new Error('不实施行不安排修复验收；明确授权的功能冒烟使用purpose=SMOKE');
  const reference={...input,record:path.resolve(layout.deliveryDirectory,input.record),basisSha256:verificationBasis(state,input.rowIds)};
  const actual=await readVerification(state,reference);
  if (input.purpose==='SMOKE') {
    const authorization=actual.authorization?.bindings?.find(item=>item.sourceId===input.sourceId);
    const decision=state.progress.value.decisions?.runtime?.selections?.find(item=>item.sourceId===input.sourceId);
    if (!authorization || !decision || decision.sourceSha256!==state.raw.sha256 || authorization.mode!==decision.mode ||
      authorization.answer!==decision.answer || authorization.source!==decision.source ||
      JSON.stringify(authorization.rowIds)!==JSON.stringify(input.rowIds) || input.rowIds.some(id=>!decision.rowIds.includes(id))) throw new Error('功能冒烟缺少匹配的实际测试授权');
  }
  if (actual.audit?.mode === 'COMPARE')
    reference.comparisonBasis = comparisonBasis(actual.audit.packages, actual.audit.mode);
  reference.sha256=actual.snapshots[0].hash;
  reference.files=actual.snapshots.slice(1).filter(snapshot=>!(actual.inputBasis ?? []).some(item=>samePath(item.file,snapshot.file)));
  const historical = input.kind === 'build' && buildPhase(input) === 'baseline';
  reference.inputs=(historical ? [] : actual.inputBasis ?? []).map(item=>({file:item.file,hash:item.hash}));
  const files=new Set(state.inspected.rows.filter(row=>input.rowIds.includes(row.rowId)).map(row=>row.physicalFile).filter(Boolean));
  if (!historical) files.add(await realpath(path.join(participant.projectRoot,'build-profile.json5')));
  for (const file of files) if (!reference.inputs.some(item=>samePath(item.file,file))) {
    if (input.kind==='build' && actual.inputBasis?.length) throw new Error(`构建时输入未包含验证范围文件: ${file}`);
    reference.inputs.push({file,hash:sha256(await readFile(file))});
  }
  return locked(layout,async()=>{
    await unchanged(state,[source.snapshot,...actual.snapshots,...reference.inputs].filter(Boolean));
    const previous=state.progress.value.verificationSources ?? [];
    if (reference.kind === 'build' && previous.some(old => old.kind === 'build'
      && samePath(path.resolve(layout.deliveryDirectory, old.record), reference.record) && buildPhase(old) !== buildPhase(reference)))
      throw new Error('适配前和修改后构建需要各自的真实回执');
    const references = [];
    for (const old of previous) {
      const replaces = old.kind === reference.kind && old.sourceId === reference.sourceId &&
        (reference.kind !== 'build' || buildPhase(old) === buildPhase(reference)) &&
        JSON.stringify(old.rowIds) === JSON.stringify(reference.rowIds);
      if (!replaces) {
        references.push(old);
      } else if (actual.comparisonKey &&
          !samePath(path.resolve(layout.deliveryDirectory, old.record), reference.record)) {
        // A partial run can use the same authorized row list as a prior complete run.
        // Keep its independently verified results available for those partial rows.
        let prior;
        try { prior = await readVerification(state, old); }
        catch { references.push(old); continue; }
        if (prior.comparisonKey === actual.comparisonKey &&
            reference.rowIds.some(id => ['PASS', 'FAIL'].includes(prior.rowStatuses[id]) &&
              (actual.partialRowIds.has(id) || ['PASS', 'FAIL'].includes(actual.rowStatuses[id]) &&
                prior.rowStatuses[id] !== actual.rowStatuses[id])))
          references.push(old);
      }
    }
    const runtimeHistory = new Map((state.progress.value.runtimeReportHistory ?? []).map(item => [item.record, item]));
    if (reference.kind === 'runtime') {
      for (const old of previous) if (old.kind === 'runtime' && !references.includes(old) &&
          !samePath(path.resolve(layout.deliveryDirectory, old.record), reference.record)) {
        runtimeHistory.set(old.record, { record: old.record, sha256: old.sha256 });
      }
    }
    await updateProgress(state.progress,{...state.progress.value,verificationSources:[...references,reference],
      ...(runtimeHistory.size ? { runtimeReportHistory: [...runtimeHistory.values()] } : {})});
    const errors=(actual.problems ?? []).filter(problem=>problem.location)
      .map(problem=>({file:problem.location.file,line:problem.location.line,column:problem.location.column,text:problem.text}));
    return {kind:reference.kind,status:actual.status,rowCount:input.rowIds.length,record:reference.record,errors,
      ...(actual.rowStatuses ? { rowCounts: acceptanceCounts(actual.rowStatuses) } : {})};
  });
}
