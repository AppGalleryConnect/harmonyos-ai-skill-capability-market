import { requireRuleGapReviews } from '../shared/platform/rule-gap-reviews.mjs';
import { requirePrefilter } from '../shared/platform/prefilter-proof.mjs';
import { lstat, readFile, mkdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inspectProjectGroups, readGroupResults, taskProject, checkSnapshot } from '../shared/platform/group-results.mjs';
import { assertApprovable, activeDecision, equalData, expandAssessment, onlyKeys, strings, assessmentError, readAssessmentSource, checkResolution, shown, allowedActions } from '../shared/platform/assessment-source.mjs';
import { ensureBatchDirectory } from '../shared/platform/artifact-layout.mjs';
import { isOpenCodeSessionId, recordChildSession } from '../shared/platform/task-context.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';

const digest = value => sha256(JSON.stringify(value));
import { samePath } from '../shared/platform/paths.mjs';
import { findSpecOption, readSpecSource, renderSpec, specReview, SPEC_FORMAT_VERSION, usesVersionedSpec } from '../shared/platform/spec-source.mjs';
import { jsonInput, exclusive, locked, unchanged } from './storage.mjs';
const counts = rows => rows.reduce((result,row)=>{result[row.category]=(result[row.category]??0)+1;return result;},{});
function requireUpgrade(options) { if (options.mode !== 'upgrade') throw new Error('评估接收与处理更新仅支持upgrade'); }
async function context(options) {
  requireUpgrade(options);
  const {result,state} = await inspectProjectGroups(options,options.groupId);
  const entry = state.records.find(entry=>(entry.value?.id ?? entry.reference.id ?? path.basename(entry.file,'.json')) === options.groupId);
  if (!entry || !result.group) throw new Error('分组未在当前工程唯一登记');
  if (entry.value?.changelogAssessment) throw new Error('该分组已依据 changelog 登记为无需适配，无需生成或导入评估');
  return {options,state,entry,result,layout:state.participant.outputLayout,ids:result.rows.map(row=>row.rowId)};
}
async function saveGroup(ctx,value) {
  await ensureBatchDirectory(ctx.layout,path.dirname(ctx.entry.file));
  const bytes = JSON.stringify(value,null,2)+'\n'; await atomicWrite(ctx.entry.file,bytes);
  if (await readFile(ctx.entry.file,'utf8') !== bytes) throw new Error('分组回读不一致');
  return sha256(bytes);
}
function identity(ctx,input) {
  if (input.groupId !== ctx.options.groupId)
    throw assessmentError(ctx.entry.file,null,'groupId',`必须匹配当前分组；期望 ${ctx.options.groupId}，实际 ${shown(input.groupId)}`,
      {expected:ctx.options.groupId,actual:input.groupId});
  if (input.sourceSha256 !== ctx.state.raw.sha256)
    throw assessmentError(ctx.entry.file,null,'sourceSha256',
      `必须匹配当前工程原始 CSV 哈希；期望 ${ctx.state.raw.sha256}（64 位），实际 ${shown(input.sourceSha256)}（${typeof input.sourceSha256 === 'string' ? input.sourceSha256.length : 0} 位）`,
      {expected:ctx.state.raw.sha256,actual:input.sourceSha256});
  const snapshot = ctx.state.snapshots.find(snapshot=>snapshot.file === ctx.entry.file);
  if (input.groupSha256 !== snapshot.hash)
    throw assessmentError(ctx.entry.file,null,'groupSha256',
      `分组已变化（分组哈希不一致），请重新读取当前分组，不覆盖现有判断；期望 ${snapshot.hash}，实际 ${shown(input.groupSha256)}`,
      {expected:snapshot.hash,actual:input.groupSha256});
}

function currentApproval(ctx, id) {
  const repair = ctx.state.progress.value?.decisions?.repair;
  const item = repair?.approvedItems?.find(approval => approval?.id === id);
  if (!item || !activeDecision(item, repair) || item.groupId !== ctx.options.groupId
    || item.assessmentSha256 !== ctx.entry.value.assessmentSource?.sha256)
    throw new Error('缺少对应的当前批准方案');
  if (!['ACCEPT_NEW_BEHAVIOR', 'APPLY_APPROVED_CHANGE'].includes(item.action)) throw new Error('批准动作无效');
  return item;
}

function approvalOutcome(item) {
  return item.action === 'ACCEPT_NEW_BEHAVIOR' ? 'NO_CHANGE' : 'MODIFIED';
}

export async function draftResolution(options) {
  const ctx = await context(options);
  if (!ctx.entry.value.assessmentSource) throw new Error('处理草稿需要当前原始评估来源');
  if (!options.review && options.approvalId === undefined) throw new Error('处理草稿需要指定 --approval');
  const item = options.approvalId === undefined ? null : currentApproval(ctx, options.approvalId);
  const rowIds = options.rowIds ?? item?.rowIds.filter(id=>activeDecision(item,ctx.state.progress.value.decisions.repair,id)) ?? [];
  strings(rowIds, options.output, 'rowIds');
  const owned = new Set((ctx.entry.value.rowResults ?? []).map(row => row.rowId));
  if (!rowIds.length || new Set(rowIds).size !== rowIds.length || rowIds.some(id => !owned.has(id)))
    throw new Error('草稿需要明确的当前分组 rowId，范围含未知、跨组或重复身份');
  if (item && rowIds.some(id => !item.rowIds.includes(id) || !activeDecision(item,ctx.state.progress.value.decisions.repair,id))) throw new Error('草稿不能扩大批准集合');
  const groupSha256 = ctx.state.snapshots.find(snapshot => snapshot.file === ctx.entry.file).hash;
  const patch = { rowIds, next: null, resolution: { reason: '', evidence: [] } };
  if (options.review) patch.reviewOnly = true;
  else {
    patch.approvalId = item.id;
    patch.outcome = approvalOutcome(item);
    if (patch.outcome === 'MODIFIED') patch.changes = [];
  }
  const draft = { groupId: options.groupId, sourceSha256: ctx.state.raw.sha256, groupSha256, updates: [patch] };
  const output = path.resolve(options.output);
  await mkdir(path.dirname(output), { recursive: true });
  await unchanged(ctx.state, item ? [{ file: item.plan, hash: item.specSha256 }] : []);
  await exclusive(output, JSON.stringify(draft, null, 2) + '\n');
  return { output, groupId: options.groupId, rowCount: rowIds.length, groupSha256 };
}

function assessmentDraft({ group, sourceSha256, groupSha256, rows, apiDefs }) {
  const base = {schemaVersion:1,groupId:group.id,sourceSha256,groupSha256,
    ...(group.solutionSource !== undefined ? { solutionSource: group.solutionSource } : {}),
    knowledge:{sources:[]},changeSummary:{before:'',after:'',targetIsolation:'',proposal:'',business:''}};
  // 簇骨架：按机械键预生成 item，只填机械结构（rowIds 用完整 rowId、apiDefinition、单一 fileIndex），
  // 不预填 category/outcome 等语义结论。模型可自行拆分、合并，工具在接收时按完整 rowId 装配为逐行记录。
  // 只读输入的行内 api 是 apiDefs 索引；簇骨架在生成侧直接还原为 apiDefinition 文本。
  const defs = Array.isArray(apiDefs) ? apiDefs : null;
  const clusters = new Map();
  for (const row of rows) {
    const api = defs ? String(defs[row.api] ?? '').trim() : String(row.apiDefinition ?? '').trim();
    const key = api ? `api:${api}` : `file:${row.fileIndex ?? '?'}`;
    const cluster = clusters.get(key) ?? { rowIds: [], api, fileIndexes: new Set() };
    cluster.rowIds.push(row.rowId); cluster.fileIndexes.add(row.fileIndex); clusters.set(key, cluster);
  }
  const items = [...clusters.values()].map(cluster => {
    const [fileIndex] = cluster.fileIndexes;
    return {
      rowIds: cluster.rowIds,
      ...(cluster.api ? { apiDefinition: cluster.api } : {}),
      ...(cluster.fileIndexes.size === 1 && fileIndex !== undefined ? { fileIndex } : {}),
      category:'待分类',outcome:'PENDING',reason:'',reportSummary:'',compatibility:'',evidence:[],changes:[],next:'',
    };
  });
  return {...base, items};
}

export async function draftAssessment(options) {
  const ctx = await context(options), draft = assessmentDraft(ctx.result);
  const output = path.resolve(options.output);
  // Exclusive output never replaces an input, including aliases and user-edited drafts.
  await mkdir(path.dirname(output),{recursive:true}); await unchanged(ctx.state);
  await exclusive(output,JSON.stringify(draft,null,2)+'\n');
  return {output,groupId:options.groupId,rowCount:ctx.ids.length,groupSha256:draft.groupSha256,prefilterStatus:ctx.result.group.prefilterStatus,
    ...(ctx.result.group.prefilterStatus==='PENDING' ? {next:'prefilter-assessment'} : {})};
}

async function writeAssessmentFile(file, value) {
  const content = JSON.stringify(value, null, 2) + '\n';
  try { await writeFile(file, content, { flag: 'wx' }); return null; }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const info = await lstat(file);
  if (!info.isFile() || info.nlink !== 1) throw new Error(`评估文件必须为独立的普通文件：${file}`);
  return readFile(file, 'utf8');
}

const unassessed = row => row.category === '待分类' && row.outcome === 'PENDING';

async function completedRows({ state, entry, options, ids }, source) {
  await requirePrefilter(state, entry.value);
  const resolved = expandAssessment(source.value, { groupId: options.groupId, sourceSha256: state.raw.sha256,
    rowIds: ids, file: options.input, solutionSource: entry.value.solutionSource });
  const pending = resolved.find(unassessed);
  if (pending) throw assessmentError(options.input, pending.rowId, 'outcome', '未完成评估，仍有待分类的初始占位行');
  return resolved;
}

// 只给出派发顺序。是否在途及当前空位由宿主和主 agent 掌握。
function assessmentTasks(ready, all) {
  const tasks = [], small = [], rnoh = [];
  const compare = (a, b) => b.rowCount - a.rowCount || a.groupId.localeCompare(b.groupId, 'en');
  const pack = groups => tasks.push({ groupIds: groups.map(g => g.groupId),
    rowCount: groups.reduce((count, g) => count + g.rowCount, 0) });
  for (const group of ready) {
    if (group.status !== 'NEEDS_ASSESSMENT' || group.prefilterStatus === 'PENDING') continue;
    if (all.get(group.groupId).ruleId?.startsWith('RNOH-')) rnoh.push(group);
    else if (group.rowCount <= 5) small.push(group);
    else pack([group]);
  }
  small.sort(compare);
  for (let i = 0; i < small.length; i += 4) pack(small.slice(i, i + 4));
  if (rnoh.length) pack(rnoh.sort(compare));
  return tasks.sort((a, b) => b.rowCount - a.rowCount || a.groupIds[0].localeCompare(b.groupIds[0], 'en'));
}

// inspectProjectGroups 已核验原始行归属、来源和唯一性。--group 只缩小材料范围。
function assessmentCoverage(state, groups) {
  const covered = new Set(state.changelogAssessmentRows);
  for (const { value } of state.records) {
    if (value?.assessmentSource) for (const row of value.rowResults ?? []) {
      if (!unassessed(row)) covered.add(row.rowId);
    }
  }
  const remainingRows = state.raw.rowIds.filter(id => !covered.has(id)).length;
  const remainingGroupIds = groups.filter((_, index) =>
    state.inspected.groups[index].rowIds.some(id => !covered.has(id))).map(group => group.id);
  return { totalRows: state.raw.rowIds.length, skippedRows: state.changelogAssessmentRows.size,
    importedRows: covered.size - state.changelogAssessmentRows.size, remainingRows, remainingGroupIds,
    complete: remainingRows === 0 };
}

// U04.1、U04.2 可与主表并行。补评计数变化不影响本组输入的身份和证据。
function matchesAssessmentInput(input, detail) {
  const stable = ({ ruleGapCount, ruleGapReviewDecision, ruleGapDecisionRequired, ruleGapSkippedCount,
    ruleGapCandidateCount, ruleComparisonPendingCount, ruleComparisonSourceStale, ruleGapAssessedCount, ruleGapPendingCount, ruleGapActionCount, ruleGapRechecks,
    rnohReviewAssessedCount, rnohReviewPendingCount, rnohReviewExcludedCount, ...rest }) => rest;
  return input?.result && equalData({ ...input, result: stable(input.result) }, { ok: true, result: stable(detail) });
}

export async function prepareAssessment(options) {
  requireUpgrade(options);
  const { participant } = await taskProject(options), layout = participant.outputLayout;
  const directory = path.join(layout.internalDirectory, options.mode, participant.projectKey, 'assessment');
  return locked(layout, async () => {
    const { result, state, groupResult } = await inspectProjectGroups(options);
    const all = new Map(result.groups.map(group => [group.id, group]));
    const registered = new Map(state.records.map(entry => [entry.value?.id ?? entry.reference.id, entry.value]));
    const ids = options.groupIds ?? [...all.keys()];
    if (new Set(ids).size !== ids.length || ids.some(id => !all.has(id))) throw new Error('评估材料请求包含未知或重复分组');
    if (ids.some(id => !registered.get(id))) throw new Error('请先运行 csv prepare 初始化分组');
    const groups = ids.map(id => all.get(id))
      .filter(group => !group.assessmentSkipped && !registered.get(group.id).assessmentSource);
    if (groups.length) await ensureBatchDirectory(layout, directory);
    await unchanged(state);
    const ready = [], blocked = [];
    for (const group of groups) {
      try {
        if (!/^[\w-]+$/.test(group.id)) throw new Error('分组 ID 含无效文件名字符');
        if (registered.get(group.id).rowResults.some(row => row.outcome !== 'PENDING'))
          throw new Error('已有旧评估判断，请按重新评估流程处理');
        const detail = await groupResult(group.id), draft = assessmentDraft(detail);
        const base=group.prefilterStatus==='PENDING' ? group.id+'-pending' : group.id;
        const inputFile = path.join(directory, `${base}-input.json`), draftFile = path.join(directory, `${base}-draft.json`);
        const existingInput = await writeAssessmentFile(inputFile, { ok: true, result: detail });
        if (existingInput !== null && !matchesAssessmentInput(JSON.parse(existingInput), detail))
          throw new Error(`已有只读输入与当前分组不一致：${inputFile}`);
        const existingDraft = await writeAssessmentFile(draftFile, draft);
        const value = existingDraft === null ? draft : JSON.parse(existingDraft.replace(/^\ufeff/, ''));
        if (value?.groupSha256 !== draft.groupSha256) throw new Error(`已有草稿的分组哈希已过期：${draftFile}`);
        const rows = expandAssessment(value, { groupId: group.id, sourceSha256: draft.sourceSha256,
          rowIds: detail.rows.map(row => row.rowId), file: draftFile,
          solutionSource: group.solutionSource, allowDraft: true });
        ready.push({ groupId: group.id, prefilterStatus: group.prefilterStatus, ...(group.prefilterStatus==='PENDING' ? {next:'prefilter-assessment'} : {}), titles: group.titles, version: group.version, sourceReference: group.sourceReference,
          ...(group.solutionSource !== undefined ? { solutionSource: group.solutionSource } : {}),
          rowCount: group.rowCount, inputFile, draftFile, status: rows.some(unassessed) ? 'NEEDS_ASSESSMENT' : 'READY_TO_IMPORT' });
      } catch (error) { blocked.push({ groupId: group.id, message: error.message }); }
    }
    const { ruleGapActionRequired, ruleComparisonSourceStale } = state.ruleGaps?.status ?? {};
    return { projectKey: result.projectKey, coverage: assessmentCoverage(state, result.groups),
      ruleGapActionRequired, ruleComparisonSourceStale,
      ...(ruleGapActionRequired ? { ruleGapNext: ruleComparisonSourceStale
        ? '补评来源已变化，请重新取得同区间比对' : '主 Agent 在最后一批任务派出后执行 prepare-rule-gaps' } : {}),
      tasks: assessmentTasks(ready, all), blocked, groups: ready };
  });
}

export async function checkAssessment(options) {
  const ctx = await context(options), source = await jsonInput(options.input);
  const rows = await completedRows(ctx, source);
  identity(ctx, source.value);
  await unchanged(ctx.state, [source.snapshot]);
  return {validationScope:'STRUCTURE_ONLY',groupId:options.groupId,rowCount:rows.length,
    assessmentSha256:source.snapshot.hash,categoryCounts:counts(rows)};
}

export async function importAssessment(options, io={}) {
  const {childSessionId} = options;
  if (childSessionId !== undefined && !isOpenCodeSessionId(childSessionId)) throw new Error('无效的 OpenCode 子会话 ID');
  const result = await acceptAssessment(options, io);
  // Release the group lock first. Replaying an accepted input can finish
  // registration without changing the group or overwriting an earlier ID.
  if (childSessionId !== undefined) {
    try { result.usageSource = await recordChildSession(options.taskFile, childSessionId); }
    catch (cause) {
      throw new Error(`评估已接收，子会话登记失败，可用原输入重试：${cause.message}`, { cause });
    }
  }
  return result;
}

async function acceptAssessment(options, io) {
  const ctx = await context(options), source = await jsonInput(options.input), group = ctx.entry.value;
  const rows = await completedRows(ctx, source);
  const receipt = hash => ({groupId:options.groupId,rowCount:rows.length,assessmentSha256:source.snapshot.hash,
    groupSha256:hash,categoryCounts:counts(rows), actionOptions: rows.map(row => ({rowId:row.rowId, actions:allowedActions(row,group.solutionSource)}))});
  if (group.assessmentSource?.sha256 === source.snapshot.hash) return receipt(ctx.state.snapshots.find(s=>s.file===ctx.entry.file).hash);
  if (group.assessmentSource && !options.reassess) throw new Error('已有不同评估，必须显式重新评估 --reassess --reason，不能普通重导入');
  if (!group.assessmentSource && group.rowResults.some(row=>row.outcome!=='PENDING') && !options.reassess)
    throw new Error('旧记录已有判断但缺评估来源，必须显式重新评估，不能自动补造来源');
  if (options.reassess && !options.reason?.trim()) throw new Error('重新评估必须注明 --reason 并重新核对spec和批准');
  identity(ctx,source.value);
  return locked(ctx.layout,async()=>{
    await io.beforeWrite?.(); await unchanged(ctx.state,[source.snapshot]);
    const directory = path.join(ctx.layout.evidenceDirectory,'assessments'); await ensureBatchDirectory(ctx.layout,directory);
    const archived = path.join(directory,`assessment-${source.snapshot.hash}.json`); await exclusive(archived,source.bytes);
    const value = structuredClone(group);
    value.assessmentSource = {record:path.relative(ctx.layout.deliveryDirectory,archived),sha256:source.snapshot.hash};
    if (source.value.knowledge !== undefined) {
      if (!source.value.knowledge || typeof source.value.knowledge !== 'object' || Array.isArray(source.value.knowledge)) throw new Error('knowledge必须为对象');
      value.knowledge=structuredClone(source.value.knowledge);
    }
    if (source.value.changeSummary !== undefined) value.changeSummary=structuredClone(source.value.changeSummary);
    value.rowResults = rows.map(row=>{
      if (!options.reassess) return row;
      const previous=ctx.state.canonical.get(row.rowId);
      const modified=previous.outcome==='MODIFIED';
      // Reassessment retains real changes, but its presentation must be reviewed afresh.
      delete row.reportSummary;
      return {...row,...(modified ? {outcome:previous.outcome,changes:previous.changes} : {}),
        ...((previous.resolution ?? previous.previousResolution) ? {previousResolution:previous.resolution ?? previous.previousResolution} : {}),
        next:[...new Set([previous.next,row.next].filter(Boolean))].join('；')};
    });
    delete value.rowClassifications;
    if (options.reassess) { value.reviewRowIds=[...ctx.ids]; value.reassessmentReason=options.reason; }
    const original=await readAssessmentSource(ctx.layout,value,new Set(ctx.ids),ctx.state.raw.sha256);
    await unchanged(ctx.state,[source.snapshot,original.snapshot]);
    return receipt(await saveGroup(ctx,value));
  });
}

export async function recordApproval(options, io={}) {
  requireUpgrade(options);
  const {participant}=await taskProject(options), state=await readGroupResults(participant,'upgrade',{strict:true,allowPendingSpec:true});
  await requireRuleGapReviews(state);
  const source=await jsonInput(options.input), input=source.value, layout=participant.outputLayout;
  onlyKeys(input,['plan','proposalSha256','reviewSha256','answer','source','approvedItems','approvedItemIds','approvedSharedItems','declinedItems','declinedSharedItems'],options.input);
  for (const field of ['plan','answer','source']) if (typeof input[field] !== 'string' || !input[field].trim()) throw new Error(`批准记录缺少实际${field}`);
  const hasItemIds = Object.hasOwn(input, 'approvedItemIds');
  if (hasItemIds && Object.hasOwn(input, 'approvedItems')) throw new Error('approvedItemIds 与 approvedItems 必须二选一');
  const approvedItemIds = hasItemIds ? input.approvedItemIds : [];
  strings(approvedItemIds, options.input, 'approvedItemIds');
  const explicitItems = input.approvedItems ?? [];
  if (!Array.isArray(explicitItems) || (!explicitItems.length && !approvedItemIds.length && !input.approvedSharedItems?.length && !input.declinedItems?.length && !input.declinedSharedItems?.length)) throw new Error('决定必须明确方案项和rowIds，空集合不表示全部批准');
  const plan=path.resolve(layout.deliveryDirectory,input.plan), seen=new Set();
  const repair = state.progress.value.decisions?.repair ?? {};
  const spec = state.specSource;
  if (!spec || !samePath(await realpath(spec.source.plan),await realpath(plan))) throw new Error('新批准需要先用prepare-spec生成明确方案');
  if ((usesVersionedSpec(spec.proposal) || input.proposalSha256 !== undefined)
    && input.proposalSha256 !== spec.source.sha256)
    throw new Error('proposalSha256 缺失或与当前方案不一致，请核对实际展示的版本并确认受影响事项');
  const planBytes = await readFile(plan);
  const directory = path.join(layout.evidenceDirectory,'plans');
  const currentFormat = spec.proposal.formatVersion === SPEC_FORMAT_VERSION;
  const review = currentFormat && specReview(spec.proposal,repair,spec.source.sha256);
  const displayed = review ? review.reviewMarkdown : planBytes;
  const displayHash = sha256(displayed);
  const archived = path.join(directory,`approved-spec-${displayHash}.md`);
  const retry = currentFormat && repair.pendingPublication;
  if (retry && retry.requestSha256!==digest(input))
    throw new Error('方案未同步，请用原批准输入完成登记后再提交新决定');
  let hasNewDecision = false;
  function approvalSource(item, proposed, previous) {
    if (!proposed || ['groupId','action','assessmentSha256'].some(key=>!equalData(item[key],proposed[key]))
      || item.rowIds && (item.rowIds.length!==proposed.rowIds.length || item.rowIds.some(id=>!proposed.rowIds.includes(id))))
      throw new Error(`批准范围或动作与方案明细不一致：${item.id}`);
    if (item.rowIds) item={...item,rowIds:proposed.rowIds};
    const prior = previous.find(old=>old?.id===item.id);
    if (prior) {
      if (prior.proposalSha256!==spec.source.sha256 || prior.answer!==input.answer || prior.source!==input.source
        || Object.keys(item).some(key=>!equalData(prior[key],item[key]))) throw new Error('已有方案项ID内容不同，不扩大旧批准');
      return prior;
    }
    hasNewDecision = true;
    return {...item,plan:archived,specSha256:displayHash,answer:input.answer,source:input.source,proposalSha256:spec.source.sha256};
  }
  const rowItemFields = ['id','groupId','rowIds','action','assessmentSha256'];
  const selectedItems = hasItemIds ? approvedItemIds.map(id => {
    const proposed = findSpecOption(spec.proposal,id)?.option;
    if (!proposed) throw new Error(`未知行方案项：${id}`);
    return Object.fromEntries(rowItemFields.map(key => [key, proposed[key]]));
  }) : explicitItems;
  for (const id of new Set(selectedItems.map(item => item.groupId))) {
    const group = state.records.find(entry => entry.value?.id === id)?.value;
    if (group) await requirePrefilter(state, group);
  }
  const items=selectedItems.map(item=>{
    onlyKeys(item,rowItemFields,options.input);
    if (typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)) throw new Error('批准方案项ID缺失或重复'); seen.add(item.id);
    strings(item.rowIds,options.input,'rowIds');
    const entry=state.records.find(entry=>entry.value?.id===item.groupId);
    if (!entry?.value.assessmentSource || item.assessmentSha256!==entry.value.assessmentSource.sha256) throw new Error('批准必须关联当前原始评估来源');
    const owned=new Set(entry.value.rowResults.map(row=>row.rowId));
    if (!item.rowIds.length || new Set(item.rowIds).size!==item.rowIds.length || item.rowIds.some(id=>!owned.has(id))) throw new Error('批准范围含未知、重复或跨组rowId');
    if (!['ACCEPT_NEW_BEHAVIOR','APPLY_APPROVED_CHANGE'].includes(item.action)) throw new Error('批准动作必须明确接受新行为或实施修改');
    for (const id of item.rowIds) {
      assertApprovable(state.canonical.get(id), entry.value.solutionSource, entry.file);
      const category=state.canonical.get(id).category;
      if (item.action==='ACCEPT_NEW_BEHAVIOR' ? category!=='可选适配' : !['可选适配','必须适配'].includes(category))
        throw assessmentError(entry.file,id,'批准动作','不能将未触发/未评估行混入处理范围');
    }
    return approvalSource(item,findSpecOption(spec.proposal,item.id)?.option,repair.approvedItems ?? []);
  });
  strings(input.approvedSharedItems ?? [],options.input,'approvedSharedItems');
  const shared = (input.approvedSharedItems ?? []).map(id=>{
    if (seen.has(id)) throw new Error('批准方案项ID重复'); seen.add(id);
    const proposed=spec.proposal.sharedItems.find(item=>item.id===id);
    return approvalSource({id},proposed,repair.approvedSharedItems ?? []);
  });
  const previousShared = (repair.approvedSharedItems ?? []).filter(item=>activeDecision(item,repair));
  const approvedSharedIds = new Set([...previousShared,...shared].map(item=>item.id));
  for (const item of items) {
    const required = findSpecOption(spec.proposal,item.id).option.requiresSharedItems ?? [];
    const missing = required.filter(id=>!approvedSharedIds.has(id));
    if (missing.length) throw new Error(`方案做法 ${item.id} 缺少共享项批准：${missing.join('、')}`);
  }
  strings(input.declinedItems ?? [],options.input,'declinedItems');
  strings(input.declinedSharedItems ?? [],options.input,'declinedSharedItems');
  const decline = (id, shared) => {
    if (seen.has(id)) throw new Error('决定方案项ID重复'); seen.add(id);
    const rowOption = shared ? null : findSpecOption(spec.proposal,id);
    const proposed = shared ? spec.proposal.sharedItems.find(item=>item.id===id) : rowOption?.item;
    if (!proposed) throw new Error(`未知方案项：${id}`);
    if (proposed.id!==id) throw new Error(`不实施决定作用于整组，请使用方案项 ${proposed.id} 的 ID`);
    if (!shared) for (const rowId of proposed.rowIds) {
      const row=state.canonical.get(rowId);
      if (row.outcome==='MODIFIED' || row.changes.length) throw new Error('不实施决定不能撤销已实施修改');
      const entry=state.records.find(entry=>entry.value.id===proposed.groupId);
      if (entry?.value.assessmentSource?.sha256!==proposed.assessmentSha256) throw new Error('不实施决定需要当前评估来源');
    }
    const fields=shared ? {id} : Object.fromEntries(rowItemFields.map(key=>[key,proposed[key]]));
    return {...approvalSource(fields,proposed,shared ? repair.declinedSharedItems ?? [] : repair.declinedItems ?? []),decision:'NOT_IMPLEMENTED'};
  };
  const declinedItems=(input.declinedItems ?? []).map(id=>decline(id,false));
  const declinedSharedItems=(input.declinedSharedItems ?? []).map(id=>decline(id,true));
  const rowDecisions = [...items,...declinedItems];
  const previousRowDecisions = [...(repair.approvedItems ?? []),...(repair.declinedItems ?? [])];
  for (const item of rowDecisions) for (const id of item.rowIds) {
    const conflict = previousRowDecisions.find(old=>old.id!==item.id && old.assessmentSha256===item.assessmentSha256
      && old.rowIds.includes(id) && activeDecision(old,repair,id));
    if (conflict) throw new Error(`互斥方案项 ${conflict.id} 与 ${item.id} 已有有效决定：${id}`);
  }
  for (const scope of spec.proposal.items) {
    if (!scope.alternative) continue;
    const selected = rowDecisions.filter(item=>item.id===scope.id || item.id===scope.alternative.id);
    if (selected.length > 1) throw new Error(`方案项 ${scope.id} 与 ${scope.alternative.id} 互斥，同一组只登记一个决定`);
    const decision = selected[0];
    if (decision && previousRowDecisions.some(old=>old.id!==decision.id && activeDecision(old,repair)
      && old.assessmentSha256===decision.assessmentSha256 && old.rowIds.some(id=>activeDecision(old,repair,id) && decision.rowIds.includes(id))))
      throw new Error(`互斥方案项 ${scope.id} 已有有效决定，请生成新版本并重新确认`);
  }
  for (const item of [...items,...shared,...declinedItems,...declinedSharedItems]) {
    const opposite=item.decision ? [...(repair.approvedItems ?? []),...(repair.approvedSharedItems ?? [])] : [...(repair.declinedItems ?? []),...(repair.declinedSharedItems ?? [])];
    if (opposite.some(old=>old.id===item.id && activeDecision(old,repair))) throw new Error('方案项已有相反决定，请使用新方案ID明确改变决定');
  }
  if (currentFormat && hasNewDecision && (review.followUp || input.reviewSha256!==undefined)
    && input.reviewSha256!==displayHash)
    throw new Error('reviewSha256 缺失或展示内容已变化，请回读 inspect --spec，展示剩余事项并确认');
  if (!currentFormat && usesVersionedSpec(spec.proposal) && planBytes.toString('utf8') !== spec.expected) {
    const snapshotHash = sha256(planBytes);
    const recorded = [...(repair.approvedItems ?? []),...(repair.approvedSharedItems ?? []),
      ...(repair.declinedItems ?? []),...(repair.declinedSharedItems ?? [])];
    const pending = recorded.filter(item=>item.proposalSha256===spec.source.sha256 && item.specSha256===snapshotHash);
    const requested = [...items,...shared,...declinedItems,...declinedSharedItems];
    if (pending.some(item=>!requested.some(next=>equalData(next,item)))
      || requested.some(item=>!recorded.some(previous=>equalData(previous,item))))
      throw new Error('方案确认区未同步，请用原批准输入完成登记后再提交新决定');
  }
  const receipt = {projectKey:participant.projectKey,approvedItems:items.length,approvedSharedItems:shared.length,
    declinedItems:declinedItems.length,declinedSharedItems:declinedSharedItems.length,
    rowCount:[...items,...declinedItems].reduce((n,item)=>n+item.rowIds.length,0),plan};
  return locked(layout,async()=>{
    await io.beforeWrite?.(); await unchanged(state,[source.snapshot,{file:plan,hash:sha256(planBytes)}]);
    if (currentFormat && !hasNewDecision && !retry) return receipt;
    await ensureBatchDirectory(layout,directory);
    if (hasNewDecision) await exclusive(archived,displayed);
    const progress=structuredClone(state.progress.value), approved=[...(repair.approvedItems ?? [])];
    for (const item of items) {
      const prior=approved.find(old=>old?.id===item.id);
      if (prior && !equalData(prior,item)) throw new Error('已有方案项ID内容不同，重新确认后使用新的批准ID，不扩大旧批准');
      if (!prior) approved.push(item);
    }
    const approvedSharedItems=[...(repair.approvedSharedItems ?? [])];
    for (const item of shared) if (!approvedSharedItems.some(old=>old.id===item.id)) approvedSharedItems.push(item);
    const merge=(old,next)=>[...(old ?? []),...next.filter(item=>!(old ?? []).some(prior=>prior.id===item.id))];
    progress.decisions={...progress.decisions,repair:{...repair,plan,answer:input.answer,source:input.source,approvedItems:approved,approvedSharedItems,
      declinedItems:merge(repair.declinedItems,declinedItems),declinedSharedItems:merge(repair.declinedSharedItems,declinedSharedItems)}};
    // Later reviews can differ from the baseline, or leave it byte-identical.
    // Bind recovery to the original request, not the displayed candidate hash.
    if (currentFormat && hasNewDecision) {
      progress.decisions.repair.pendingPublication = {beforeSha256:sha256(planBytes),requestSha256:digest(input)};
    }
    const progressBytes = JSON.stringify(progress,null,2)+'\n';
    await atomicWrite(layout.progressPath,progressBytes);
    await io.afterProgress?.();
    for (const entry of state.records) {
      const selected=declinedItems.filter(item=>item.groupId===entry.value.id);
      const restore=entry.value.rowResults.filter(row=>row.resolution && !row.changes.length
        && ['NOT_IMPLEMENTED','NO_CHANGE'].includes(row.outcome)
        && items.some(item=>item.id!==row.resolution.approvalId && item.groupId===entry.value.id && item.rowIds.includes(row.rowId)));
      if (!selected.length && !restore.length) continue;
      await checkSnapshot(state.snapshots.find(snapshot=>snapshot.file===entry.file));
      const group=structuredClone(entry.value);
      if (restore.length) {
        const original=await readAssessmentSource(layout,group,new Set(group.rowResults.map(row=>row.rowId)),state.raw.sha256);
        for (const row of restore) {
          (group.resolutionHistory ??= []).push(row);
          group.rowResults[group.rowResults.findIndex(r=>r.rowId===row.rowId)]=original.rows.get(row.rowId);
        }
      }
      for (const item of selected) for (const row of group.rowResults.filter(row=>item.rowIds.includes(row.rowId))) {
        delete row.reportSummary;
        row.outcome='NOT_IMPLEMENTED'; row.next='';
        row.resolution={reason:`用户选择不实施：${item.answer}`,evidence:[item.source],approvalId:item.id,
          approvalSha256:digest(item),assessmentSha256:item.assessmentSha256};
      }
      await atomicWrite(entry.file,JSON.stringify(group,null,2)+'\n');
    }
    await checkSnapshot({file:plan,hash:sha256(planBytes)});
    await atomicWrite(plan,renderSpec(spec.proposal,progress.decisions.repair,spec.source.sha256));
    if (progress.decisions.repair.pendingPublication) {
      await checkSnapshot({file:layout.progressPath,hash:sha256(progressBytes)});
      delete progress.decisions.repair.pendingPublication;
      await atomicWrite(layout.progressPath,JSON.stringify(progress,null,2)+'\n');
    }
    await readSpecSource(layout,progress.decisions.repair);
    return receipt;
  });
}

export async function updateResolution(options, io={}) {
  const ctx=await context(options), source=await jsonInput(options.input), input=source.value;
  onlyKeys(input,['groupId','sourceSha256','groupSha256','updates','summaryOnly','business'],options.input); identity(ctx,input);
  if (input.summaryOnly !== undefined && typeof input.summaryOnly !== 'boolean') throw new Error('summaryOnly必须为boolean');
  if (input.summaryOnly === true) {
    if (!Array.isArray(input.updates) || (!input.updates.length && input.business === undefined)) throw new Error('简述更新需要明确updates或business');
    if (input.business !== undefined && typeof input.business !== 'string') throw new Error('business必须为字符串');
    const value=structuredClone(ctx.entry.value), rows=new Map((value.rowResults ?? []).map(row=>[row.rowId,row])), seen=new Set();
    for (const patch of input.updates) {
      onlyKeys(patch,['rowIds','reportSummary'],options.input);
      strings(patch.rowIds,options.input,'rowIds');
      if (!patch.rowIds.length || typeof patch.reportSummary !== 'string') throw new Error('简述更新需要非空rowIds和字符串reportSummary');
      for (const id of patch.rowIds) {
        if (!rows.has(id) || !ctx.ids.includes(id) || seen.has(id)) throw assessmentError(ctx.entry.file,id,'范围','未知、跨组或重复rowId');
        seen.add(id); rows.get(id).reportSummary=patch.reportSummary;
      }
    }
    if (input.business !== undefined) value.changeSummary={...value.changeSummary,business:input.business};
    return locked(ctx.layout,async()=>{
      await io.beforeWrite?.(); await unchanged(ctx.state,[source.snapshot]);
      return {groupId:options.groupId,updatedRows:seen.size,summaryOnly:true,groupSha256:await saveGroup(ctx,value)};
    });
  }
  if (input.business !== undefined) throw new Error('business仅允许在summaryOnly更新');
  if (!ctx.entry.value.assessmentSource || !Array.isArray(input.updates)) throw new Error('处理更新必须有当前原始评估和明确updates');
  const value=structuredClone(ctx.entry.value), rows=new Map(value.rowResults.map(row=>[row.rowId,row])), seen=new Set(), extra=[];
  for (const patch of input.updates) {
    onlyKeys(patch,['rowIds','approvalId','outcome','changes','next','resolution','verificationOnly','reviewOnly','reportSummary'],options.input);
    if (patch.reportSummary !== undefined && typeof patch.reportSummary !== 'string') throw new Error('reportSummary必须为字符串');
    if (patch.verificationOnly!==undefined && typeof patch.verificationOnly!=='boolean') throw new Error('verificationOnly必须为boolean');
    if (patch.reviewOnly!==undefined && typeof patch.reviewOnly!=='boolean') throw new Error('reviewOnly必须为boolean');
    if (patch.reviewOnly && patch.verificationOnly) throw new Error('reviewOnly和verificationOnly不能同时使用');
    const reviewOnly = patch.reviewOnly === true || patch.verificationOnly === true;
    strings(patch.rowIds,options.input,'rowIds'); if (!patch.rowIds.length) throw new Error('处理范围不能为空');
    onlyKeys(patch.resolution,['reason','evidence'],options.input);
    if (typeof patch.resolution.reason!=='string' || !patch.resolution.reason.trim()) throw new Error('需要实际处理/验证说明');
    strings(patch.resolution.evidence,options.input,'resolution.evidence');
    if (patch.next!==undefined && typeof patch.next!=='string') throw new Error('next必须为字符串，省略时保留');
    if (patch.changes!==undefined) strings(patch.changes,options.input,'changes');
    if (patch.reviewOnly && (typeof patch.next !== 'string' || !patch.resolution.evidence.some(value=>value.trim())))
      throw new Error('复核更新必须明确next和实际复核证据');
    if (reviewOnly) {
      if (patch.outcome!==undefined || patch.changes!==undefined || patch.approvalId!==undefined) throw new Error('复核或验证更新不能修改处理状态或实际差异');
    }
    const item = reviewOnly ? null : currentApproval(ctx, patch.approvalId);
    if (item) { const bytes=await readFile(item.plan); if (sha256(bytes)!==item.specSha256) throw new Error('批准spec已变化'); extra.push({file:item.plan,hash:item.specSha256}); }
    for (const id of patch.rowIds) {
      const row=rows.get(id);
      if (!row || seen.has(id)) throw assessmentError(ctx.entry.file,id,'范围','未知或重复rowId'); seen.add(id);
      if (!reviewOnly) {
        if (!item.rowIds.includes(id) || !activeDecision(item,ctx.state.progress.value.decisions.repair,id)) throw assessmentError(ctx.entry.file,id,'批准范围','不能扩大批准集合');
        const expected = approvalOutcome(item);
        if (patch.outcome!==expected || row.outcome==='MODIFIED' && expected==='NO_CHANGE') throw new Error('处理状态与获批动作不一致，不自动撤销已实施修改');
        const changes=patch.changes ?? row.changes;
        if (expected==='NO_CHANGE' && changes.length) throw new Error('接受新行为不能记录未获批准的实际差异');
        if (expected==='MODIFIED' && !changes.some(text=>text.trim())) throw new Error('MODIFIED必须有本行实际差异');
        delete row.reportSummary;
        row.outcome=patch.outcome; if (patch.changes!==undefined) row.changes=structuredClone(patch.changes);
        row.resolution={...row.resolution,...patch.resolution,approvalId:item.id,approvalSha256:digest(item),assessmentSha256:value.assessmentSource.sha256};
      } else row.resolution={...row.resolution,[patch.reviewOnly ? 'review' : 'verification']:{...patch.resolution,assessmentSha256:value.assessmentSource.sha256}};
      if (patch.next!==undefined) row.next=patch.next;
      if (patch.reportSummary!==undefined) row.reportSummary=patch.reportSummary;
    }
  }
  value.reviewRowIds=(value.reviewRowIds ?? []).filter(id=>!seen.has(id) || rows.get(id).outcome==='MODIFIED' && !rows.get(id).resolution?.approvalId);
  return locked(ctx.layout,async()=>{
    await io.beforeWrite?.(); await unchanged(ctx.state,[source.snapshot,...extra]);
    const original=await readAssessmentSource(ctx.layout,value,new Set(ctx.ids),ctx.state.raw.sha256), specCache=new Map();
    for (const row of value.rowResults) await checkResolution(row,original.rows.get(row.rowId),value,ctx.state.progress.value,ctx.entry.file,specCache);
    await unchanged(ctx.state,[source.snapshot,...extra]);
    return {groupId:options.groupId,updatedRows:seen.size,groupSha256:await saveGroup(ctx,value)};
  });
}
