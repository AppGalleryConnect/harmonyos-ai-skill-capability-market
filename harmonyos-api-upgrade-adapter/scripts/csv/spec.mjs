import { requireRuleGapReviews } from '../shared/platform/rule-gap-reviews.mjs';
import { requirePrefilter } from '../shared/platform/prefilter-proof.mjs';
import path from 'node:path';
import { implementationScope, readGroupResults, taskProject } from '../shared/platform/group-results.mjs';
import { assertApprovable, activeDecision, equalData, onlyKeys, strings } from '../shared/platform/assessment-source.mjs';
import { ensureBatchDirectory } from '../shared/platform/artifact-layout.mjs';
import { relativePathInside } from '../shared/platform/paths.mjs';
import { findSpecOption, renderSpec, specReview, SPEC_FORMAT_VERSION } from '../shared/platform/spec-source.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { jsonInput, exclusive, locked, unchanged } from './storage.mjs';

const markdownHeading = /^[ \t]{0,3}(?:#{1,6}(?:\s|$)|(?:=+|-+)\s*$|<h[1-6](?:\s|>))/im;

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`方案的 ${field} 需要非空文本`);
  if (field !== 'narrative' && markdownHeading.test(value))
    throw new Error(`方案的 ${field} 只填写正文，章节标题由工具生成`);
}

const processNotes = /本轮验证方式|仅编译构建|不运行设备测试|未构建原包|未在设备上确认|跳过补充评估|规则包未覆盖|按用户决定|缺口保留|请确认|用户已选择|三方库.{0,80}需自行确认/;

function checkBaselineText(input) {
  for (const field of ['summary','constraints','acceptance']) {
    const value = input[field];
    if (!value) continue;
    if (processNotes.test(value)) {
      throw new Error(`${field} 只填写开发要求，测试选择和评估进度请记录到进度或报告`);
    }
  }
}

function checkSuggestions(option) {
  if (option.testSuggestions === undefined) return;
  const field = `${option.id}.testSuggestions`;
  if (!Array.isArray(option.testSuggestions) || !option.testSuggestions.length)
    throw new Error(`${field} 需要非空测试建议数组`);
  for (const note of option.testSuggestions) {
    requireText(note,field);
    if (processNotes.test(note)) throw new Error(`${field} 仅写适用环境、操作和预期效果`);
  }
  if (option.acceptance !== undefined) throw new Error(`${field} 与旧版做法 acceptance 二选一`);
}

function reviewFields(proposal,repair,hash) {
  const {decisionSummary,decisionOptions,reviewSha256,followUp} = specReview(proposal,repair,hash);
  return {decisionSummary,decisionOptions,reviewSha256,followUp};
}

function checkImplementations(option, rowIds, file) {
  if (option.implementations === undefined) return;
  const field = `${option.id}.implementations`;
  if (option.action !== 'APPLY_APPROVED_CHANGE' || !Array.isArray(option.implementations) || !option.implementations.length)
    throw new Error(`${field} 仅适用于实施修改，需提供非空数组`);
  const remaining = new Set(rowIds);
  const names = new Set();
  for (const part of option.implementations) {
    onlyKeys(part, ['title','description','rowIds'],file);
    requireText(part.title, `${field}.title`);
    requireText(part.description, `${field}.description`);
    strings(part.rowIds,file,`${field}.rowIds`);
    if (!part.rowIds.length || names.has(part.title.trim())) throw new Error(`${field} 范围为空或名称重复`);
    names.add(part.title.trim());
    for (const id of part.rowIds) {
      if (!remaining.delete(id)) throw new Error(`${field} 含重复或越界的 rowId：${id}`);
    }
  }
  if (remaining.size) throw new Error(`${field} 未覆盖方案的全部 rowIds，缺少 ${remaining.size} 条`);
}

// Each separate decision in a group must be identifiable before a user approves it.
function checkDecisionScopes(items) {
  const groups = new Map();
  for (const item of items) {
    const scopes = groups.get(item.groupId) ?? new Set();
    const scope = item.decisionScope?.trim();
    if (scopes.size && (!scope || scopes.has(undefined) || scopes.has(scope))) {
      throw new Error(`同一变更 ${item.changeId ?? item.groupId} 的不同写法请合为一个方案并填写 implementations。确需独立批准时，每项须填写不同的 decisionScope`);
    }
    scopes.add(scope);
    groups.set(item.groupId, scopes);
  }
}

function changeIdentity(group, row, scanMetadata) {
  const changeTitle = group.solutionSource?.title || group.overview || row.title || '应用行为变更';
  let changeId = group.solutionSource?.changeId || row.ruleId || undefined;
  if (changeId?.startsWith('RNOH-')) {
    const matches = (scanMetadata?.officialComparison?.entries ?? []).filter(entry =>
      row.sourceReference && [entry.sourceReference,entry.localReference].includes(row.sourceReference)
      && entry.title === row.title && entry.changedInSdk === row.version);
    changeId = matches.length === 1 ? matches[0].changeId : undefined;
  }
  return {changeTitle,changeId};
}

function countLocations(rows) {
  return new Set(rows.map(row => JSON.stringify([row.physicalFile,row.line ?? row.codeLocation,row.column]))).size;
}

function specificationContext(input, state) {
  const {participant, scanMetadata, progress} = state;
  const versions = progress.value.versions ?? {};
  const range = scanMetadata?.versionResolution;
  return {
    project: participant.projectKey,
    product: participant.inputs?.product,
    oldTarget: versions.oldTarget,
    scanFrom: range?.scanFromSdkVersion ?? versions.from,
    scanFromSource: versions.scanFromSource,
    packageTarget: input.originalPackageTarget,
    target: versions.target,
    compatible: versions.compatible ?? versions.oldCompatible,
  };
}

// This estimate is advisory. Never filter approved row IDs or infer reachability from a category.
export function summarizeReachability(rowIds, entries = []) {
  if (!Array.isArray(entries)) throw new Error('可达性输入必须为数组');
  const counts = { PATH: 0, CONDITIONAL: 0, BLOCKED: 0, UNKNOWN: 0 };
  const remaining = new Set(rowIds);
  for (const [index,entry] of entries.entries()) {
    const invalid = message => { throw new Error(`可达性记录 [${index}] ${entry?.rowId}：${message}`); };
    if (!remaining.delete(entry?.rowId)) invalid(rowIds.includes(entry?.rowId) ? 'rowId 重复，必须唯一' : 'rowId 越界');
    if (typeof entry.status !== 'string' || !Object.hasOwn(counts,entry.status)) invalid('status 仅支持 PATH、CONDITIONAL、BLOCKED、UNKNOWN');
    if (typeof entry.reason !== 'string' || !entry.reason.trim()) invalid('reason 缺少证据说明');
    counts[entry.status]++;
  }
  counts.UNKNOWN += remaining.size;
  return { counts, unassessedRowIds: [...remaining], entries };
}

export async function inspectSpec(options) {
  const { participant } = await taskProject(options);
  const state = await readGroupResults(participant, 'upgrade', {strict:true});
  const { specSource } = state;
  if (!specSource) throw new Error('尚未生成 spec，请先运行 prepare-spec');
  const repair = state.progress.value.decisions.repair;
  const { proposal } = specSource;
  const selection = options.itemId === undefined ? null : findSpecOption(proposal, options.itemId);
  if (options.itemId !== undefined && !selection) throw new Error(`未知行方案做法：${options.itemId}`);
  const assessments = new Map(state.records.map(({value}) => [value.id, value.assessmentSource?.sha256]));
  const scopes = selection ? [selection.item] : [...proposal.items,...(proposal.retained ?? [])];
  const stale = scopes.find(item=>assessments.get(item.groupId)!==item.assessmentSha256);
  if (stale) throw new Error(`方案项 ${stale.id} 的原始评估已更新，请重新生成 spec 并确认受影响事项`);
  const active = item => activeDecision(item, repair)
    && (!item.groupId || assessments.get(item.groupId) === item.assessmentSha256);
  const decisions = Object.fromEntries(['approvedItems','approvedSharedItems','declinedItems','declinedSharedItems']
    .map(key => [key, (repair[key] ?? []).filter(active).map(item => item.rowIds ? {...item,rowIds:item.rowIds.filter(id=>activeDecision(item,repair,id))} : item)]));
  const estimates = options.reachability ? await jsonInput(options.reachability) : null;
  const scope = implementationScope(state);
  await unchanged(state, estimates ? [estimates.snapshot] : []);
  const reference = {
    output: specSource.source.plan,
    proposalSha256: specSource.source.sha256,
  };
  if (selection) {
    const { id, action, description, groupId, assessmentSha256, rowIds, requiresSharedItems = [], expected, acceptance } = selection.option;
    const { rows, locationCount, changeTitle, changeId, impact } = selection.item;
    return {...reference, item: {id, action, description, groupId, assessmentSha256, rowIds, rows, locationCount, requiresSharedItems,
      changeTitle, changeId, impact, expected, acceptance, acceptanceTitle:selection.item.acceptanceTitle,
      decisionScope:selection.item.decisionScope,
      implementations:selection.option.implementations,testSuggestions:selection.option.testSuggestions},
      approval: decisions.approvedItems.find(approval=>approval.id===options.itemId) ?? null};
  }
  return {
    ...reference,
    ...reviewFields(proposal,repair,specSource.source.sha256),
    recommendedTestScope: scope,
    reachabilityTemplate: scope.rowIds.map(rowId=>({rowId,status:"UNKNOWN",reason:"尚未判断"})),
    reachability: summarizeReachability(scope.rowIds, estimates?.value),
    versionFacts: state.progress.value.versions ?? {},
    decisions,
  };
}

export async function prepareSpec(options, io = {}) {
  const {participant} = await taskProject(options), layout = participant.outputLayout;
  const state = await readGroupResults(participant, 'upgrade', {strict:true});
  await requireRuleGapReviews(state);
  const source = await jsonInput(options.input), input = source.value;
  onlyKeys(input, ['summary','constraints','originalPackageTarget','acceptance','narrative','items','sharedItems'], options.input);
  if (!Array.isArray(input.items)) throw new Error('方案需要明确的 items 数组');
  const structured = input.summary !== undefined;
  if (structured && input.narrative !== undefined) throw new Error('请用 summary 和 constraints 填写新版规格，勿混用旧 narrative');
  requireText(structured ? input.summary : input.narrative, structured ? 'summary' : 'narrative');
  if (structured || input.acceptance !== undefined) requireText(input.acceptance, 'acceptance');
  for (const field of ['constraints','originalPackageTarget']) if (input[field] !== undefined) requireText(input[field], field);
  checkBaselineText(input);
  const seen = new Set(), selectedRows = new Map();
  const identify = item => {
    if (typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)
      || typeof item.description !== 'string' || !item.description.trim()) throw new Error('方案项ID缺失/重复或缺少具体说明');
    if (structured) requireText(item.description, `${item.id}.description`);
    seen.add(item.id);
  };
  for (const id of new Set(input.items.map(item => item.groupId))) {
    const group = state.records.find(entry => entry.value?.id === id)?.value;
    if (group) await requirePrefilter(state, group);
  }
  const items = input.items.map(item => {
    onlyKeys(item, ['id','description','groupId','rowIds','action','assessmentSha256','alternative','requiresSharedItems',
      'impact','expected','acceptance','testSuggestions','implementations','decisionScope','acceptanceTitle'], options.input);
    identify(item); strings(item.rowIds, options.input, 'rowIds');
    const entry = state.records.find(record => record.value?.id === item.groupId);
    if (!entry?.value.assessmentSource || item.assessmentSha256 !== entry.value.assessmentSource.sha256)
      throw new Error('方案必须关联当前分组的原始评估来源');
    if (!item.rowIds.length) throw new Error(`方案项 ${item.id} 的 rowIds 为空，需列出该项覆盖的全部原始行`);
    if (new Set(item.rowIds).size !== item.rowIds.length) throw new Error(`方案项 ${item.id} 的 rowIds 内有重复，每个 rowId 只写一次`);
    if (!['ACCEPT_NEW_BEHAVIOR','APPLY_APPROVED_CHANGE'].includes(item.action))
      throw new Error(`方案项 ${item.id} 缺少 action 或取值无效，可用值为 ACCEPT_NEW_BEHAVIOR、APPLY_APPROVED_CHANGE`);
    const alternative = item.alternative;
    if (alternative !== undefined) {
      onlyKeys(alternative, ['id','action','description','requiresSharedItems','expected','acceptance','testSuggestions','implementations'], options.input);
      identify(alternative);
      const otherAction = item.action === 'ACCEPT_NEW_BEHAVIOR' ? 'APPLY_APPROVED_CHANGE' : 'ACCEPT_NEW_BEHAVIOR';
      if (alternative.action !== otherAction)
        throw new Error(`方案项 ${item.id} 与 ${alternative.id} 的互斥做法必须分别使用 ACCEPT_NEW_BEHAVIOR 和 APPLY_APPROVED_CHANGE 两种动作`);
    }
    if (structured || item.impact !== undefined) requireText(item.impact, `${item.id}.impact`);
    if (item.decisionScope !== undefined) requireText(item.decisionScope, `${item.id}.decisionScope`);
    if (item.acceptanceTitle !== undefined) requireText(item.acceptanceTitle, `${item.id}.acceptanceTitle`);
    for (const option of [item, alternative].filter(Boolean)) {
      checkImplementations(option, item.rowIds, options.input);
      checkSuggestions(option);
      if (structured || option.expected !== undefined) requireText(option.expected,`${option.id}.expected`);
      if (!option.testSuggestions && (structured || option.acceptance !== undefined))
        requireText(option.acceptance,`${option.id}.acceptance 或 testSuggestions`);
    }
    const owned = new Set(entry.value.rowResults.map(row=>row.rowId));
    const rows = item.rowIds.map(id => {
      const row = state.inspected.rows.find(row=>row.rowId===id);
      if (!row) throw new Error(`方案项 ${item.id} 含当前扫描结果中不存在的rowId：${id}`);
      if (!owned.has(id)) throw new Error(`方案项 ${item.id} 的rowId不属于分组 ${item.groupId}：${id}`);
      if (selectedRows.has(id)) throw new Error(`rowId 已在方案项 ${selectedRows.get(id)} 中，不能再写入方案项 ${item.id}：${id}。每个原始行只属于一个方案项，同组的互斥做法用 alternative 表达`);
      selectedRows.set(id, item.id);
      assertApprovable(state.canonical.get(id), entry.value.solutionSource, entry.file);
      const category = state.canonical.get(id).category;
      if (alternative && category !== '可选适配') throw new Error(`方案项 ${item.id} 的互斥做法只适用于可选适配行：${id}`);
      if (item.action === 'ACCEPT_NEW_BEHAVIOR' ? category !== '可选适配' : !['必须适配','可选适配'].includes(category))
        throw new Error(`方案动作不适用于本行评估分类：${id}`);
      return {rowId:id,physicalFile:row.physicalFile ?? '',codeLocation:row.cells['Code Location'],line:row.line,column:row.column,
        apiDefinition:row.cells['Api Definition'] ?? '',
        ...(row.cells.Language === 'Kotlin' ? { language:'Kotlin', kotlinBinding:row.evidence?.kotlinBinding,
          compilationModule:row.kotlinModule, compilationAbis:row.kotlinAbis } : {})};
    });
    const scanned = state.inspected.rows.find(row=>row.rowId===item.rowIds[0]);
    return {...item,...changeIdentity(entry.value,scanned,state.scanMetadata),rows,locationCount:countLocations(rows)};
  });
  if (structured) checkDecisionScopes(items);
  if (input.sharedItems !== undefined && !Array.isArray(input.sharedItems)) throw new Error('sharedItems必须为数组');
  const sharedItems = (input.sharedItems ?? []).map(item => {
    onlyKeys(item, ['id','title','description','acceptance','standalone'], options.input);
    identify(item);
    if (item.standalone !== undefined && typeof item.standalone !== 'boolean')
      throw new Error(`${item.id}.standalone 必须为布尔值`);
    if (structured || item.title !== undefined) requireText(item.title, `${item.id}.title`);
    if (item.acceptance !== undefined) requireText(item.acceptance, `${item.id}.acceptance`);
    return item;
  });
  const sharedIds = new Set(sharedItems.map(item=>item.id));
  for (const item of items) for (const option of [item,item.alternative]) {
    if (option?.requiresSharedItems === undefined) continue;
    const ids = option.requiresSharedItems;
    strings(ids, options.input, 'requiresSharedItems');
    if (new Set(ids).size!==ids.length || ids.some(id=>!sharedIds.has(id)))
      throw new Error(`方案做法 ${option.id} 的 requiresSharedItems 含重复或未知共享项`);
  }
  if (structured) {
    const checks = [...items,...items.map(item=>item.alternative).filter(Boolean),...sharedItems];
    for (const item of checks) {
      if (item.acceptance && processNotes.test(item.acceptance))
        throw new Error(`${item.id}.acceptance 只填写可观察的通过条件，测试选择和评估进度请记录到进度或报告`);
      if (item.acceptance && input.acceptance.includes(item.acceptance.trim()))
        throw new Error(`工程级 acceptance 重复了 ${item.id} 的验收条件，请仅保留共性要求`);
    }
  }
  const legacyText = input.narrative && !markdownHeading.test(input.narrative) && !processNotes.test(input.narrative)
    ? input.narrative : undefined;
  const proposal = {
    formatVersion: SPEC_FORMAT_VERSION, context: specificationContext(input, state),
    summary:input.summary, acceptance:input.acceptance,
    constraints:input.constraints ?? legacyText,
    narrative:input.narrative, items, sharedItems,
  };
  const plan = path.resolve(options.output);
  if (relativePathInside(layout.deliveryDirectory,plan) === null) throw new Error('方案输出必须位于当前工程交付目录内');
  return locked(layout, async () => {
    await io.beforeWrite?.(); await unchanged(state,[source.snapshot]);
    const repair = state.progress.value.decisions?.repair ?? {};
    const prior = state.specSource?.proposal;
    const supersededRows = new Map(Object.entries(repair.supersededRows ?? {}));
    const superseded = new Set(repair.supersededItems ?? []);
    const retained = [];
    for (const decision of [...(repair.approvedSharedItems ?? []),...(repair.declinedSharedItems ?? [])]) {
      const old = prior?.sharedItems.find(item=>item.id===decision.id);
      const current = sharedItems.find(item=>item.id===decision.id);
      if (!current || current.title!==old?.title || current.description!==old?.description
        || current.acceptance!==old?.acceptance) superseded.add(decision.id);
    }
    for (const decision of [...(repair.approvedItems ?? []),...(repair.declinedItems ?? [])]) {
      const previousSelection = findSpecOption(prior,decision.id);
      const selection = findSpecOption(proposal,decision.id);
      const old = previousSelection?.option;
      const current = selection?.option;
      if (superseded.has(decision.id)) continue;
      const dependenciesUnchanged = (old?.requiresSharedItems ?? []).every(
        id => sharedIds.has(id) && !superseded.has(id),
      );
      if (!current && dependenciesUnchanged && !sharedIds.has(decision.id)) {
        // A partial replacement can leave part of a previous decision in force.
        const replaced = decision.rowIds.filter(id => !activeDecision(decision,repair,id) || selectedRows.has(id));
        const group = state.records.find(entry=>entry.value.id===decision.groupId)?.value;
        if (old && replaced.length < decision.rowIds.length && group?.assessmentSource?.sha256===decision.assessmentSha256) {
          if (replaced.length) supersededRows.set(decision.id,replaced);
          const ids = decision.rowIds.filter(id=>!replaced.includes(id));
          const kept = new Set(ids);
          const rows = previousSelection.item.rows.filter(row=>kept.has(row.rowId));
          const implementations = old.implementations?.map(part=>({
            ...part,rowIds:part.rowIds.filter(id=>kept.has(id)),
          })).filter(part=>part.rowIds.length);
          const scanned = state.inspected.rows.find(row=>row.rowId===ids[0]);
          retained.push({id:decision.id,groupId:decision.groupId,assessmentSha256:decision.assessmentSha256,
            ...changeIdentity(group,scanned,state.scanMetadata),impact:previousSelection.item.impact,description:old.description,
            action:old.action,expected:old.expected,acceptance:old.acceptance,testSuggestions:old.testSuggestions,
            decisionScope:previousSelection.item.decisionScope,acceptanceTitle:previousSelection.item.acceptanceTitle,implementations,
            requiresSharedItems:old.requiresSharedItems,rowIds:ids,rows,locationCount:countLocations(rows)});
          continue;
        }
        if (!old && !replaced.length) continue;
      }
      const dependencies = current?.requiresSharedItems ?? [];
      if (!current || current.description!==old?.description
        || current.expected!==old?.expected || current.acceptance!==old?.acceptance
        || !equalData(current.testSuggestions,old?.testSuggestions)
        || selection.item.impact!==previousSelection?.item.impact
        || selection.item.decisionScope!==previousSelection?.item.decisionScope
        || selection.item.acceptanceTitle!==previousSelection?.item.acceptanceTitle
        || !equalData(current.implementations,old?.implementations)
        || !equalData(dependencies,old?.requiresSharedItems ?? [])
        || (decision.decision !== 'NOT_IMPLEMENTED' && dependencies.some(id=>superseded.has(id)))
        || !['groupId','assessmentSha256','action','rowIds'].every(key=>equalData(current[key],decision[key]))) superseded.add(decision.id);
    }
    for (const id of seen) {
      if (superseded.has(id)) throw new Error(`方案项 ${id} 已有不同决定或内容，请使用新的方案 ID`);
    }
    if (retained.length) proposal.retained=retained;
    const bytes = JSON.stringify(proposal,null,2)+'\n', hash = sha256(bytes);
    const directory = path.join(layout.evidenceDirectory,'plans');
    await ensureBatchDirectory(layout,directory);
    const file = path.join(directory,`proposal-${hash}.json`);
    const currentRepair = {...repair,plan,supersededRows:Object.fromEntries(supersededRows),supersededItems:[...superseded],
      proposal:{record:path.relative(layout.deliveryDirectory,file),sha256:hash,plan}};
    await exclusive(file,bytes);
    await ensureBatchDirectory(layout,path.dirname(plan));
    try { await exclusive(plan,renderSpec(proposal,currentRepair,hash)); }
    catch (error) {
      if (!String(error.message).startsWith('文件已存在且不同')) throw error;
      throw new Error(`该路径已有内容不同的 spec：${plan}。方案有实质变化时保留原文件不动，把 --output 换成同目录下的新文件名（如 spec-v2.md）重新生成，批准时 plan 填新路径；不要删除、移动或覆盖原 spec，已登记的方案记录仍引用它`);
    }
    await unchanged(state,[source.snapshot]);
    const progress = structuredClone(state.progress.value);
    progress.decisions = {...progress.decisions,repair:currentRepair};
    await atomicWrite(layout.progressPath,JSON.stringify(progress,null,2)+'\n');
    return {output:plan,proposalSha256:hash,...reviewFields(proposal,currentRepair,hash),
      itemCount:items.length,sharedItemCount:sharedItems.length,
      rowCount:items.reduce((count,item)=>count+item.rowIds.length,0)};
  });
}
