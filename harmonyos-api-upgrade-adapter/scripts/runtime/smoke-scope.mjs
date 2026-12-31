import { access, readFile, realpath } from 'node:fs/promises';
import { beforeCaseDesign } from './before-case-design.mjs';
import path from 'node:path';
import { implementationScope, taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { locked, unchanged } from '../csv/storage.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { apiLevelOf } from '../shared/platform/version.mjs';
import { findSpecOption } from '../shared/platform/spec-source.mjs';
import { activeDecision } from '../shared/platform/assessment-source.mjs';
import { readJson } from './io.mjs';
import { assertSourceMatches, rowKey, requireValue, textValue } from './contracts.mjs';

const assessments = (state, rowIds) => rowIds.map(rowId => {
  const group = state.records.find(record => record.value?.rowResults?.some(row => row.rowId === rowId))?.value;
  return { rowId, category: state.canonical.get(rowId).category, assessmentSha256: group?.assessmentSource?.sha256 ?? null,
    ...(group?.changelogAssessment ? { changelogAssessmentSha256: sha256(JSON.stringify(group.changelogAssessment)) } : {}),
    reviewRequired: state.reviewRowIds.has(rowId),
    decisionSha256: sha256(JSON.stringify([...(state.progress.value.decisions?.repair?.approvedItems ?? []),...(state.progress.value.decisions?.repair?.declinedItems ?? [])]
      .filter(item=>item.rowIds?.includes(rowId) && activeDecision(item,state.progress.value.decisions.repair,rowId)))) };
});

// A package is evidence about the original product, not a replacement for its configuration.
export function checkBeforeVersion(state, before) {
  const { versions, decisions } = state.progress.value;
  const old = versions?.oldTarget, measured = before.rawIdentity?.targetApi;
  const declared = apiLevelOf(old), implicit = before.targetSource === 'pack.info';
  if (!measured || !old || !(declared && (implicit || declared !== measured) || implicit && /兜底/.test(old))) return;
  const repair = decisions?.repair;
  const affected = (repair?.approvedItems ?? []).filter(item => activeDecision(item, repair)).map(item => ({
    groupId: item.groupId, itemId: item.id, rowIds: item.rowIds,
    shared: findSpecOption(state.specSource?.proposal, item.id)?.option.requiresSharedItems ?? []
  }));
  throw new Error(`原配置记录“${old}”与原包证据冲突（${implicit ? '未显式配置，' : ''}实测 API ${measured}）。` +
    '请核对 product 和构建回执，按第 4、5 步复核关联方案，勘误后用 record-versions 更新配置事实。待核对批准项：' +
    JSON.stringify(affected));
}

export async function taskSmokeBinding(source, options) {
  const { participant } = await taskProject({ ...options, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  assertSourceMatches(source, state.raw);
  const decision = state.progress.value.decisions?.runtime?.selections?.find(item => item.sourceId === source.sourceId);
  const selected = source.rows.filter(row => row.selected).map(row => row.rowId);
  requireValue(decision && decision.sourceSha256 === source.sha256 && ['COMPARE', 'AFTER_ONLY'].includes(decision.mode) &&
    textValue(decision.answer) && textValue(decision.source) &&
    (options.regressionSubset === true ? selected.every(id=>decision.rowIds.includes(id)) : JSON.stringify(decision.rowIds) === JSON.stringify(selected)), '冒烟选择或授权已变化，重新执行smoke-scope');
  requireValue(decision.scope === 'IMPLEMENTATION' && decision.authorizationAssessments, '旧授权仅供查阅，请重新确认实施修改行');
  {
    const scope = implementationScope(state);
    const eligible = new Set(options.requireModified ? scope.modifiedRowIds : scope.rowIds);
    if (decision.authorizationAssessments) requireValue(JSON.stringify(decision.authorizationAssessments.filter(row=>selected.includes(row.rowId))) ===
      JSON.stringify(assessments(state,selected)), '执行行评估或批准已变化，请重新确认');
    requireValue(selected.every(id => eligible.has(id)), '实施修改行范围变化或尚未实施，请核对修改结果并缩小测试范围');
  }
  return { ...decision, ...(options.regressionSubset === true ? { rowIds: selected, authorizationRowIds: decision.rowIds, regressionSubset: true } : {}),
    taskFile: path.resolve(options.taskFile), projectPath: participant.projectRoot,
    ...(options.projectKey ? { projectKey: options.projectKey } : {}), assessments: assessments(state, selected) };
}

// The preparation directory may change after merging parts. Bind the digest to
// the original authorization in task progress, independently of editable files.
export async function recordImplementationBaseline(plan,file) {
  for (const binding of plan.spec.smoke.bindings.filter(b=>b.scope==='IMPLEMENTATION')) {
    const {participant}=await taskProject({...binding,mode:'upgrade'});
    await locked(participant.outputLayout,async()=>{
      const state=await readGroupResults(participant,'upgrade',{strict:true});
      const progress=state.progress.value, runtime=progress.decisions.runtime;
      const decision=runtime.selections.find(item=>item.sourceId===binding.sourceId);
      const source=plan.sources.find(item=>item.sourceId===binding.sourceId);
      const current=await taskSmokeBinding(source,binding);
      requireValue(JSON.stringify(current)===JSON.stringify(binding),'封存期间授权已变化');
      const authorization=sha256(JSON.stringify(decision));
      const digest=sha256(await readFile(file));
      const baselines=runtime.implementationBaselines ?? [];
      const prior=baselines.find(b=>b.authorization===authorization);
      requireValue(!prior || prior.sha256===digest,'同一批准已封存测试基线，变更判据请返回第 5 步');
      if (prior) return;
      await unchanged(state,[]);
      runtime.implementationBaselines=[...baselines,{authorization,sha256:digest,file}];
      await updateProgress(state.progress,progress);
    });
  }
}

export async function verifySmokeScope(plan, { requireModified = false } = {}) {
  const omitted = new Set();
  if (plan.routeMap?.pageComparison?.bindings?.length && requireModified)
    requireValue(plan.spec.smoke?.bindings?.length, '页面验证缺少实施修改行授权');
  for (const binding of plan.spec.smoke?.bindings ?? []) {
    const source = plan.sources.find(item => item.sourceId === binding.sourceId);
    requireValue(source && JSON.stringify(await taskSmokeBinding(source, { ...binding, requireModified })) === JSON.stringify(binding), '冒烟授权绑定已变化');
    if (binding.authorizedRowIds) {
      const removed=binding.authorizedRowIds.filter(id=>!(binding.authorizationRowIds ?? binding.rowIds).includes(id));
      requireValue(JSON.stringify(removed)===JSON.stringify(binding.excludedRows?.map(row=>row.rowId))
        && binding.excludedRows.every(row=>textValue(row.reason)), '授权差集与排除原因不一致');
      if (requireModified && removed.length && binding.rowIds.length) requireValue(binding.baselineSha256,'缩小前缺少已登记的原语义基线');
    }
    for (const rowId of binding.authorizedRowIds ?? binding.authorizationRowIds ?? []) {
      if (!binding.rowIds.includes(rowId)) omitted.add(rowKey({sourceId:binding.sourceId,rowId}));
    }
  }
  return omitted;
}

// New preparation directories may reuse a before package, but cannot erase the fact that
// its approved comparison already produced an after package.
export async function checkOriginalComparison(binding) {
  if (!binding.originalPackagesDirectory) return;
  const archived = path.join(binding.originalPackagesDirectory, 'after', 'package.json');
  try { await access(archived); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw new Error('该授权的原阶段目录已有 after 归档。定位修订沿用原基线定点复验；业务路线或判据改变请返回第 5 步记录差异和新的确认来源。');
}

export async function prepareSmokeScope(directory, options, input) {
  const sources = await readJson(path.join(directory, 'sources.json'));
  const source = sources.find(item => item.sourceId === options.sourceId);
  requireValue(source && ['COMPARE', 'AFTER_ONLY'].includes(input.mode) && textValue(input.answer) && textValue(input.source), '冒烟授权缺少来源、明确方式及真实答复');
  requireValue(input.scope === 'IMPLEMENTATION' && Array.isArray(input.selection), '实施修改行设备范围必须为 IMPLEMENTATION 和明确的 rowId 数组，不允许全量选择');
  const rowIds = source.rows.filter(row => input.selection.includes(row.rowId)).map(row => row.rowId);
  requireValue((new Set(input.selection).size === input.selection.length && input.selection.length === rowIds.length) &&
    JSON.stringify(rowIds) === JSON.stringify(source.rows.filter(row => row.selected).map(row => row.rowId)), 'sources选择与用户授权不一致');
  const { participant } = await taskProject({ ...options, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  assertSourceMatches(source, state.raw);
  const decision = { testContract: 3, sourceId: source.sourceId, sourceSha256: source.sha256, mode: input.mode, rowIds, answer: input.answer, source: input.source };
  const runtimeState=state.progress.value.decisions?.runtime;
  const prior=runtimeState?.selections?.find(item=>item.sourceId===source.sourceId);
  if (prior) {
    requireValue(prior.scope==='IMPLEMENTATION' || prior.source!==input.source,'历史全量授权不能用于新验证');
    const expansion=prior.rowIds && rowIds.some(id=>!prior.rowIds.includes(id));
    if (prior.scope==='IMPLEMENTATION' && (expansion || prior.mode!==input.mode || prior.scope!==input.scope))
      requireValue(prior.source!==input.source,'扩大范围或改变授权须提供新的确认来源');
    const {history=[],...previous}=prior;
    decision.history=[...history,previous];
  }
  {
    const scope = implementationScope(state);
    const narrowed = prior?.scope === 'IMPLEMENTATION' && prior.mode === input.mode && prior.sourceSha256 === source.sha256
      && rowIds.every(id => prior.rowIds.includes(id) && scope.modifiedRowIds.includes(id));
    requireValue(Array.isArray(input.selection) && (narrowed || rowIds.length > 0 && JSON.stringify(rowIds) === JSON.stringify(scope.rowIds)),
      '实施修改行必须匹配本工程有效批准集合，或缩小到原授权内已实施的行');
    decision.scope = input.scope;
    decision.authorizationAssessments = assessments(state,rowIds);
    if (narrowed && (rowIds.length < prior.rowIds.length || prior.authorizedRowIds)) {
      decision.authorizationAssessments = prior.authorizationAssessments ?? assessments(state,prior.rowIds);
      requireValue(JSON.stringify(decision.authorizationAssessments.filter(row=>rowIds.includes(row.rowId))) ===
        JSON.stringify(assessments(state,rowIds)), '保留行的评估或批准已变化，请重新确认');
      const sealed=runtimeState.implementationBaselines?.find(b=>b.authorization===sha256(JSON.stringify(prior)));
      decision.baselineSha256=prior.baselineSha256 ?? sealed?.sha256;
      if (!decision.baselineSha256) delete decision.baselineSha256;
      decision.authorizedRowIds = prior.authorizedRowIds ?? prior.rowIds;
      decision.excludedRows = decision.authorizedRowIds.filter(id => !rowIds.includes(id))
        .map(rowId => ({ rowId, reason: scope.modifiedRowIds.includes(rowId) ? '本次缩小执行范围' : scope.rowIds.includes(rowId) ? '未实施' : '批准已失效' }));
    }
  }
  if (input.mode === 'COMPARE') {
    const packages = options.beforeDirectory ?? (decision.authorizedRowIds && prior.originalPackagesDirectory) ?? path.join(directory, 'packages');
    let before;
    if (decision.authorizedRowIds) {
      // An after archive prevents redesign, but does not invalidate the sealed before package.
      requireValue(decision.baselineSha256 && prior.beforePackageSha256, '缩小前缺少已封存的原包或基线');
      const bytes=await readFile(path.join(packages,'before','package.json'));
      requireValue(sha256(bytes)===prior.beforePackageSha256,'缩小授权不能更换原包或构建依据');
      before=JSON.parse(bytes);
      decision.beforePackageSha256=prior.beforePackageSha256;
    } else {
      if (prior?.source === input.source) await checkOriginalComparison(prior);
      const archive=await beforeCaseDesign(packages);
      before=archive.before;
      if (decision.scope==='IMPLEMENTATION') decision.beforePackageSha256=sha256(await readFile(archive.file));
    }
    checkBeforeVersion(state, before);
    if (before.targetSource === 'pack.info' || before.rawIdentity?.targetApi && before.buildBinding?.sha256) {
      requireValue(before.rawIdentity?.targetApi && before.buildBinding?.sha256, '原包缺少实测 target 或构建回执');
      decision.beforeVersion = { targetApi: before.rawIdentity.targetApi, target: before.rawIdentity.target,
        compatible: before.rawIdentity.compatible, source: 'pack.info', buildSha256: before.buildBinding.sha256,
        artifacts: before.artifacts.map(a => a.sha256) };
    }
    decision.originalPackagesDirectory = await realpath(packages);
    if (decision.authorizedRowIds) requireValue(prior.originalPackagesDirectory===decision.originalPackagesDirectory &&
      JSON.stringify(prior.beforeVersion)===JSON.stringify(decision.beforeVersion), '缩小授权不能更换原包或构建依据');
  }
  const file = path.join(directory, 'test-spec.json');
  let original = null;
  try { original = await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const spec = original === null ? { schemaVersion: 1, points: [], gaps: [] } : JSON.parse(original);
  requireValue(!spec.smoke || spec.smoke.mode === input.mode, '多个来源必须使用相同冒烟方式');
  const binding = { ...decision, taskFile: path.resolve(options.taskFile), projectPath: participant.projectRoot,
    ...(options.projectKey ? { projectKey: options.projectKey } : {}), assessments: assessments(state,rowIds) };
  spec.requireFunctionalCoverage = true;
  spec.classifications = (spec.classifications ?? []).map(item=>({...item,rowRefs:item.rowRefs.filter(ref=>ref.sourceId!==source.sourceId)})).filter(item=>item.rowRefs.length);
  for (const category of new Set(binding.assessments.map(row=>row.category))) spec.classifications.push({ category,
    rowRefs:binding.assessments.filter(row=>row.category===category).map(row=>({sourceId:source.sourceId,rowId:row.rowId})) });
  spec.smoke = { schemaVersion: 1, semanticBaselineRequired: true, mode: input.mode, bindings: [...(spec.smoke?.bindings ?? []).filter(b => b.sourceId !== source.sourceId), binding] };
  const preparationDirectory = await realpath(directory);
  await locked(participant.outputLayout, async () => {
    await unchanged(state, []);
    let current = null;
    try { current = await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    requireValue(current === original, '冒烟规格在登记期间变化');
    const progress = state.progress.value, runtime = progress.decisions?.runtime ?? {};
    await updateProgress(state.progress, { ...progress, decisions: { ...progress.decisions,
      runtime: { ...runtime, mode: input.mode, selections: [...(runtime.selections ?? []).filter(d => d.sourceId !== source.sourceId), decision],
        preparationDirectories: { ...runtime.preparationDirectories, [source.sourceId]: preparationDirectory } } } });
    await atomicWrite(file, JSON.stringify(spec, null, 2) + '\n');
  });
  return rowIds.length ? binding : {...binding,skipRun:true};
}
