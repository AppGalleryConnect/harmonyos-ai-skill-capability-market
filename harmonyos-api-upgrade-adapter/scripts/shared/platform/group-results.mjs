import { readFile, writeFile, realpath } from 'node:fs/promises';
import { requirePrefilter } from './prefilter-proof.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTask } from './task-context.mjs';
import { requireScanMode } from './scan-mode.mjs';
import { normalizeComparablePath, samePath, relativePathInside } from './paths.mjs';
import { errorWithCode } from './errors.mjs';
import { resolveProjectRoot } from './project-root.mjs';
import { ensureBatchDirectory } from './artifact-layout.mjs';
import { inspectScan } from './scan-inspection.mjs';
import { readSpecSource } from './spec-source.mjs';
import { readRuleGapReviews } from './rule-gap-reviews.mjs';
import { readRnohReviews } from './rnoh-reviews.mjs';
import { readScanInput } from '../format/scan-input.mjs';
import { atomicWrite, sha256 } from '../io/fs-utils.mjs';
import { assessmentCategories, resultOutcomes, assessmentFields, equalData, readAssessmentSource, checkResolution, assessmentError, activeDecision } from './assessment-source.mjs';
import { changelogResult, matchesChangelogRows } from './changelog-assessment.mjs';
import { matchesAssessmentSource } from './changelog-assessment.mjs';
import { loadChangelogIndex } from './changelog-index.mjs';
import { officialReadingView } from './changelog-view.mjs';

export { assessmentCategories, resultOutcomes };
const unresolved = new Set(['PENDING', 'DECISION_REQUIRED', 'EVIDENCE_GAP', 'OUT_OF_SCOPE']);
const display = outcome => outcome === 'REPORT_ONLY' ? '仅提示' : outcome === 'NOT_IMPLEMENTED' ? '未实施' : outcome === 'MODIFIED' ? '已适配' : ['NO_CHANGE','OUT_OF_SCOPE'].includes(outcome) ? '无需适配' : '待决策';
export const unresolvedOutcome = (outcome, mode) => unresolved.has(outcome) && !(mode==='upgrade' && outcome==='OUT_OF_SCOPE');

function pendingFields(row, mode, reviews = new Set()) {
  return [unresolvedOutcome(row.outcome, mode) ? 'outcome' : null, row.next.trim() ? 'next' : null,
    reviews.has(row.rowId) ? 'review' : null,
    row.decisionOutdated ? 'decision' : null,
    mode === 'upgrade' && row.category === '待分类' ? 'category' : null].filter(Boolean);
}

// Legacy deprecated tasks may still point at an old library CSV. Leave its bytes untouched.
export function deliveryForMode(mode, delivery = {}) {
  if (mode !== 'deprecated') return delivery;
  const { thirdPartyCsv, thirdPartyCsvSha256, ...current } = delivery;
  return current;
}

export function readProgress(file) {
  return optionalJson(file, { progress: true });
}

export async function optionalJson(file, { progress = false } = {}) {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return { value: null, hash: null, file };
    throw new Error(`${file}：${error.message}`, { cause: error });
  }

  let value;
  try {
    value = JSON.parse(bytes.toString('utf8').replace(/^\ufeff/, ''));
  } catch (error) {
    const message = progress
      ? `进度文件不是合法 JSON：${file}（${error.message}）。请重新读取并依据可信内容修复后重试，不要重新初始化任务。`
      : `${file}：${error.message}`;
    throw new Error(message, { cause: error });
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    const cause = new Error('根节点必须为 JSON 对象');
    const message = progress
      ? `进度文件${cause.message}：${file}。请核对文件及原有内容后修复，不要重新初始化任务。`
      : `${file}：${cause.message}`;
    throw new Error(message, { cause });
  }
  return { value, hash: sha256(bytes), file };
}

export async function checkSnapshot(snapshot) {
  let hash = null;
  try { hash = sha256(await readFile(snapshot.file)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (hash !== snapshot.hash) throw new Error(`进度或来源文件已变化，未覆盖：${snapshot.file}`);
}

export async function updateProgress(snapshot, value) {
  await checkSnapshot(snapshot);
  const data = JSON.stringify(value, null, 2) + '\n';
  if (snapshot.hash === null) await writeFile(snapshot.file, data, { flag: 'wx' });
  else await atomicWrite(snapshot.file, data);
}

function invalid(participant, file, rowId, field, actual, expected) {
  const error = new Error(`工程 ${participant.projectKey}；${file}；rowId=${rowId ?? '—'}；${field}=${JSON.stringify(actual)}；期望 ${expected}`);
  error.code = 'GROUP_RESULTS_INVALID';
  throw error;
}

export async function taskProject({ taskFile, projectPath, mode, projectKey }) {
  requireScanMode(mode);
  const task = await readTask(path.resolve(taskFile)), physical = await realpath(await resolveProjectRoot(path.resolve(projectPath)));
  const candidates = task.participants.filter(p => p.mode === mode && samePath(p.physicalRoot, physical)
    && (projectKey === undefined || p.projectKey === projectKey));
  if (!candidates.length) throw errorWithCode('任务中没有匹配的工程，请核对 --mode、--project 和 --project-key',
    'TASK_PROJECT_NOT_REGISTERED', { mode, projectPath, projectKey });
  // A failed initial attempt has no published baseline. Never guess between live scopes.
  const published = candidates.filter(p => p.initialBatchId && p.outputLayout?.rawCsv);
  const running = candidates.some(p => !p.initialBatchId && p.status === 'SCANNING');
  if (published.length === 1 && !running) return { task, participant: published[0] };
  const choices = candidates.map(p => {
    const last = p.attempts?.at(-1);
    return { projectKey: p.projectKey, status: p.status, inputs: p.inputs, batchId: p.initialBatchId,
      ...(last?.error ? { error: last.error, diagnosticsPath: last.diagnosticsPath } : {}) };
  });
  if (!published.length) throw errorWithCode(running ? '工程正在扫描，尚未发布原表' : '工程尚无初始原始扫描，请核对失败原因',
    'TASK_BASELINE_REQUIRED', { candidates: choices });
  throw errorWithCode('工程有多个扫描范围，请用 --project-key 指定目标范围', 'TASK_PROJECT_AMBIGUOUS', { candidates: choices });
}

export async function readProjectScan(participant, mode, { includeKotlinInputs = false } = {}) {
  const layout = participant.outputLayout, bytes = await readFile(layout.rawCsv);
  const attempt = participant.attempts.find(a => a.batchId === participant.initialBatchId);
  if (attempt?.source?.csv && !['utf-8','gb18030'].includes(attempt.source.csv.encoding)) throw new Error('导入来源没有确定的 CSV 编码');
  const raw = readScanInput(bytes, { encoding: attempt?.source?.csv?.encoding ?? 'utf-8' });
  if (attempt?.source?.csv?.interpretationSha256 && attempt.source.csv.interpretationSha256 !== raw.interpretationSha256)
    throw new Error('原始扫描表的解码解释已变化');
  if (attempt?.sha256 && attempt.sha256 !== raw.sha256) throw new Error(`工程 ${participant.projectKey} 原始扫描哈希不匹配`);
  const inspect = scanJson => inspectScan(bytes, { mode, projectPath: participant.projectRoot, scanJson, encoding: raw.encoding, includeKotlinInputs });
  let scan = await optionalJson(layout.scanJson), inspected = null;
  if (attempt?.scanJsonSha256 && scan.hash!==attempt.scanJsonSha256) throw new Error('初始扫描JSON来源已变化或缺失');
  if (!scan.value) {
    const candidates = [];
    for (const evidence of attempt?.source?.files ?? []) {
      if (path.extname(evidence.path).toLowerCase() !== '.json') continue;
      let content;
      const imported = await readFile(evidence.path);
      try { content = JSON.parse(imported.toString('utf8').replace(/^\ufeff/, '')); } catch { continue; }
      if (content?.mode !== mode || !Array.isArray(content.findings)) continue;
      if (sha256(imported) !== evidence.sha256) throw new Error(`导入扫描证据哈希不匹配：${evidence.path}`);
      try {
        const view = await inspect(content);
        candidates.push({ value: content, file: evidence.path, hash: evidence.sha256, view });
      } catch (error) { throw new Error(`导入扫描 JSON 与原表不匹配：${evidence.path}：${error.message}`); }
    }
    if (candidates.length > 1) throw new Error('存在多个可匹配的导入扫描 JSON，无法唯一确认来源');
    if (candidates.length === 1) { scan = candidates[0]; inspected = scan.view; }
  }
  inspected ??= await inspect(scan.value);
  return { bytes, raw, inspected, scanMetadata: scan.value, scanMetadataFile: scan.hash ? scan.file : null,
    snapshots: [{ file: layout.rawCsv, hash: raw.sha256 }, ...(scan.hash ? [{ file: scan.file, hash: scan.hash }] : [])] };
}

async function groupFile(layout, record) {
  const file = path.resolve(layout.deliveryDirectory, record);
  if (relativePathInside(layout.deliveryDirectory, file) === null) throw new Error(`分组路径越界：${record}`);
  try {
    if (relativePathInside(await realpath(layout.deliveryDirectory), await realpath(file)) === null)
      throw new Error(`分组物理路径越界：${record}`);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return file;
}

export function classificationMap(items, known, participant, file) {
  const map = new Map();
  if (!Array.isArray(items)) invalid(participant, file, null, 'rowClassifications', items, '分类数组');
  for (const item of items) {
    if (!item || typeof item !== 'object') invalid(participant, file, null, '分类条目', item, '包含 category/rowIds 的对象');
    if (!assessmentCategories.includes(item.category) || !Array.isArray(item.rowIds))
      invalid(participant, file, item.rowIds?.[0], '分类 category', item.category, assessmentCategories.join('/'));
    for (const id of item.rowIds) {
      if (!known.has(id)) invalid(participant, file, id, '分类含未知身份', id, '当前分组的已知 rowId');
      if (map.has(id)) invalid(participant, file, id, '分类重复', item.category, '每行至多一次分类');
      map.set(id, item.category);
    }
  }
  return map;
}

export async function readGroupResults(participant, mode, { strict = false, scan = null, allowPendingSpec = false } = {}) {
  scan ??= await readProjectScan(participant, mode);
  const layout = participant.outputLayout, progress = await readProgress(layout.progressPath);
  if (progress.value?.source?.csv && (progress.value.source.csv.encoding !== scan.raw.encoding
    || progress.value.source.csv.interpretationSha256 !== scan.raw.interpretationSha256)) throw new Error('任务原始扫描解码解释与准备分组时不一致');
  const known = new Set(scan.raw.rowIds), canonical = new Map(), classifications = new Map(), gaps = [];
  const snapshots = [...scan.snapshots, progress], records = [], changelogAssessmentRows = new Set();
  const scannedRows = new Map(scan.inspected.rows.map(row => [row.rowId, row]));
  const specCache=new Map(), prefilterIndexes=new Map(), originals=new Map();
  const specSource = mode==='upgrade' ? await readSpecSource(layout,progress.value?.decisions?.repair,{allowPendingPublication:allowPendingSpec}) : null;
  if (specSource) snapshots.push(...specSource.snapshots);
  if (!progress.value) gaps.push(`进度文件缺失：${layout.progressPath}`);
  const references = progress.value?.groups ?? [];
  if (!Array.isArray(references)) invalid(participant, layout.progressPath, null, 'groups', references, '分组引用数组');
  for (const ref of references) {
    if (!ref || typeof ref.record !== 'string' || !ref.record) invalid(participant, layout.progressPath, null, '分组 record', ref?.record, '分组文件路径');
    const file = await groupFile(layout, ref.record), snapshot = await optionalJson(file);
    records.push({ file, reference: ref, value: snapshot.value }); snapshots.push(snapshot);
    if (!snapshot.value) {
      if (strict) invalid(participant, file, null, '分组文件缺失', null, '已登记且可读取的分组 JSON');
      gaps.push(`证据缺失：${file}`); continue;
    }
    const group = snapshot.value;
    if (group.changeSummary?.business !== undefined && typeof group.changeSummary.business !== 'string')
      invalid(participant, file, null, 'changeSummary.business', group.changeSummary.business, '字符串');
    if (mode==='upgrade' && group.reviewRowIds?.length) gaps.push(`重新评估后仍有${group.reviewRowIds.length}行处理/批准待复核：${file}`);
    if (group.sourceSha256 && group.sourceSha256 !== scan.raw.sha256)
      invalid(participant, file, null, 'sourceSha256', group.sourceSha256, scan.raw.sha256);
    const declared = new Set((group.files ?? []).flatMap(item => item.rowIds ?? []));
    for (const id of declared) if (!known.has(id)) invalid(participant, file, id, '文件关联身份', id, '本批原始行');
    const direct = scan.inspected.groups.find(g => g.identity && (group.identity === g.identity
      || group.identity?.ruleOrSymbol === (g.ruleId ?? g.sourceReference) && group.identity?.version === g.version));
    const owner = direct ? new Set(direct.rowIds) : declared.size ? declared : known;
    let assessment = null;
    const changelog = mode === 'upgrade' ? group.changelogAssessment : null;
    if (changelog || mode === 'upgrade' && group.assessmentSource) await requirePrefilter({...scan,participant,progress,snapshots,prefilterIndexes},group);
    if (changelog) {
      const rowIds = Array.isArray(group.rowResults) ? group.rowResults.map(row => row?.rowId) : [];
      const original = scan.inspected.groups.find(item => item.rowIds[0] === rowIds?.[0]);
      if (group.assessmentSource || group.reviewRowIds?.length || group.sourceSha256 !== scan.raw.sha256
        || !original || !equalData(rowIds, original.rowIds) || !matchesAssessmentSource(changelog, rowIds.map(id => scannedRows.get(id))))
        throw assessmentError(file,null,'免评估来源','必须对应当前原始分组和唯一 changelog 条目');
    } else if (mode === 'upgrade' && group.assessmentSource) {
      assessment = await readAssessmentSource(layout,group,owner,scan.raw.sha256);
      snapshots.push(assessment.snapshot);
    } else if (mode === 'upgrade') {
      const approvals=progress.value?.decisions?.repair?.approvedItems;
      if ((Array.isArray(approvals) && approvals.some(item=>item?.assessmentSha256 && item.groupId===(group.id ?? ref.id)))
        || (Array.isArray(group.rowResults) && group.rowResults.some(row=>row?.resolution)))
        throw assessmentError(file,null,'评估来源','已有处理或批准记录，不能退回无来源旧记录');
      gaps.push(`评估来源未建立：${file}；旧数据未核对原始评估复制一致性`);
    }
    for (const id of declared) if (!owner.has(id)) invalid(participant, file, id, '文件所属分组', id, '当前分组关联的行');
    const identities = new Set(scan.inspected.rows.filter(r => declared.has(r.rowId) && r.identity).map(r => r.identity));
    if (Array.isArray(group.rowResults) && group.identity?.ruleOrSymbol && !direct && identities.size)
      invalid(participant, file, group.rowResults[0]?.rowId, '分组身份', group.identity, '当前扫描中的准确身份及版本');
    if (identities.size > 1) invalid(participant, file, [...declared][0], '分组身份', group.identity, '一个准确变更/符号及精确版本');
    const local = classificationMap(group.rowClassifications ?? [], owner, participant, file);
    if (group.rowResults !== undefined && !Array.isArray(group.rowResults)) invalid(participant, file, null, 'rowResults', group.rowResults, '逐行判断数组');
    for (const row of group.rowResults ?? []) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) invalid(participant, file, null, '逐行条目', row, '包含 rowId 的判断对象');
      const id = row.rowId;
      if (!known.has(id) || !owner.has(id)) invalid(participant, file, id, '逐行身份或所属分组', id, '本批且属于当前分组的 rowId');
      if (canonical.has(id)) invalid(participant, file, id, '逐行判断重复', id, '每行恰有一条判断');
      if (!resultOutcomes.includes(row.outcome)) invalid(participant, file, id, 'outcome', row.outcome, resultOutcomes.join('/'));
      if (row.outcome === 'REPORT_ONLY' && !assessment) throw assessmentError(file,id,'outcome','仅提示必须来自原始行为评估');
      if (mode!=='upgrade' && row.outcome==='NOT_IMPLEMENTED') invalid(participant,file,id,'outcome',row.outcome,'废弃流程的既有六类状态');
      if (mode === 'upgrade' && !assessmentCategories.includes(row.category)) invalid(participant, file, id, '分类 category', row.category, assessmentCategories.join('/'));
      for (const field of ['reason', 'compatibility', 'next']) if (typeof row[field] !== 'string') invalid(participant, file, id, field, row[field], '字符串');
      for (const field of ['changes', 'evidence']) if (!Array.isArray(row[field]) || row[field].some(v => typeof v !== 'string')) invalid(participant, file, id, field, row[field], '字符串数组');
      if (row.impact !== undefined && typeof row.impact !== 'string') invalid(participant, file, id, 'impact', row.impact, '字符串');
      if (row.reportSummary !== undefined && typeof row.reportSummary !== 'string') invalid(participant, file, id, 'reportSummary', row.reportSummary, '字符串');
      if (row.outcome !== 'PENDING' && !row.reason.trim()) invalid(participant, file, id, 'reason', row.reason, '具体业务判断理由');
      if (row.outcome === 'MODIFIED' && !row.changes.some(v => v.trim())) invalid(participant, file, id, 'changes', row.changes, '实际修改说明');
      if (changelog) {
        if (!equalData(row, changelogResult(id, changelog))) throw assessmentError(file,id,'免评估结果','与登记的 changelog 依据不一致');
        changelogAssessmentRows.add(id);
      }
      if (assessment) {
        const original = assessment.rows.get(id);
        originals.set(id,original);
        for (const field of assessmentFields) if (!original || !equalData(row[field],original[field]))
          throw assessmentError(file,id,field,'与原始评估不一致，处理更新不得重写评估');
        const spec=await checkResolution(row,original,group,progress.value,file,specCache);
        if (spec && !snapshots.some(snapshot=>snapshot.file===spec.file)) snapshots.push(spec);
      }
      if (local.has(id) && mode === 'upgrade' && local.get(id) !== row.category) invalid(participant, file, id, '旧分类与逐行分类冲突', local.get(id), row.category);
      canonical.set(id, row);
      if (mode === 'upgrade') local.set(id, row.category);
    }
    for (const [id, category] of local) {
      if (classifications.has(id)) invalid(participant, file, id, '跨分组分类重复', category, '每行一个来源');
      classifications.set(id, category);
    }
  }
  for (const id of known) if (!canonical.has(id)) {
    if (strict) invalid(participant, layout.progressPath, id, '缺少逐行判断', null, '在所属分组填写 rowResults；不能从文件级状态推断');
    gaps.push(`分组逐行判断缺失：${id}`);
  }
  const repair=progress.value?.decisions?.repair;
  const effective=new Map();
  for (const item of [...(repair?.approvedItems ?? []),...(repair?.declinedItems ?? [])]) {
    const group=records.find(r=>r.value?.id===item.groupId)?.value;
    if (!group?.assessmentSource || item.assessmentSha256!==group.assessmentSource.sha256) continue;
    for (const id of item.rowIds) if (activeDecision(item,repair,id)) {
      const prior=effective.get(id);
      if (prior && prior!==item.id) throw new Error(`当前批准冲突：${id}，${prior}、${item.id}`);
      effective.set(id,item.id);
    }
  }
  for (const row of canonical.values()) {
    const decision=[...(repair?.approvedItems ?? []),...(repair?.declinedItems ?? [])].find(item=>item.id===row.resolution?.approvalId);
    if (decision && !activeDecision(decision,repair,row.rowId)) {
      const replacement=effective.get(row.rowId);
      if (replacement && originals.has(row.rowId) && !row.changes.length && ['NOT_IMPLEMENTED','NO_CHANGE'].includes(row.outcome)
        && repair.approvedItems?.some(item=>item.id===replacement)) {
        canonical.set(row.rowId,originals.get(row.rowId));
        continue;
      }
      canonical.set(row.rowId,{...row,decisionOutdated:true});
      gaps.push(`方案变化后需核对当前决定：${row.rowId}`);
    }
  }
  const reviewRowIds = new Set(records.flatMap(record=>record.value?.reviewRowIds ?? []));
  const pendingCount = [...canonical.values()].filter(row => pendingFields(row, mode, reviewRowIds).length).length;
  const pendingCounts = {
    unresolvedCount: [...canonical.values()].filter(row=>unresolvedOutcome(row.outcome,mode) || row.category==='待分类' || row.decisionOutdated).length,
    nextCount: [...canonical.values()].filter(row=>row.next.trim()).length,
    reviewCount: reviewRowIds.size,
  };
  return { ...scan, participant, mode, progress, records, snapshots, specSource, canonical, classifications, gaps, pendingCount, pendingCounts, reviewRowIds, changelogAssessmentRows };
}

// Keep CSV order for runtime sources, including calls that share a code location.
export function implementationScope(state) {
  const repair = state.progress.value?.decisions?.repair;
  const groups = new Map(state.records.map(({ value }) => [value?.id, value]));
  const approved = new Set();
  for (const item of repair?.approvedItems ?? []) {
    const group = groups.get(item.groupId);
    if (item.action !== 'APPLY_APPROVED_CHANGE' || !activeDecision(item, repair) || item.decision === 'NOT_IMPLEMENTED'
      || !group?.assessmentSource || group.assessmentSource.sha256 !== item.assessmentSha256) continue;
    const ids = new Set(item.rowIds.filter(id=>activeDecision(item,repair,id)));
    for (const id of ids) {
      const row=state.canonical.get(id);
      if (row && group.rowResults.some(result=>result.rowId===id) && !state.reviewRowIds.has(row.rowId) && !row.decisionOutdated
        && ['必须适配', '可选适配'].includes(row.category) && ['PENDING', 'DECISION_REQUIRED', 'MODIFIED'].includes(row.outcome))
        approved.add(row.rowId);
    }
  }
  const rowIds = state.raw.rowIds.filter(id => approved.has(id));
  return { label: '实施修改行（推荐）', rowCount: rowIds.length, rowIds,
    modifiedRowIds: rowIds.filter(id => state.canonical.get(id).outcome === 'MODIFIED') };
}

export function solutionDescription(solution) {
  return (solution?.scenario ? `\n适用场景：${solution.scenario}` : '')
    + (solution?.advice ? `\n建议：${solution.advice}` : '')
    + (solution?.component ? `\n${solution.component}：${solution.before} → ${solution.after}` : '');
}

export function projectedResults(state, { partial = false } = {}) {
  return state.raw.rowIds.filter(id => !partial || state.canonical.has(id)).map(id => {
    const row = state.canonical.get(id);
    if (!row) invalid(state.participant, state.participant.outputLayout.progressPath, id, '缺少逐行判断', null, '完整 rowResults');
    const reason = (row.reason.trim() || '尚未评估')
      + solutionDescription(row.solution)
      + (row.previousResolution?.reason ? `\n重评前处理记录：${row.previousResolution.reason}` : '')
      + (row.resolution?.reason ? `\n处理决定：${row.resolution.reason}` : '')
      + (row.resolution?.review?.reason ? `\n复核记录：${row.resolution.review.reason}` : '')
      + (row.resolution?.verification?.reason ? `\n验证说明：${row.resolution.verification.reason}` : '')
      + (row.changes.length ? `\n实际修改：${row.changes.join('；')}` : '');
    return { rowId: id, ...(state.mode === 'upgrade' ? { 评估结论: row.category } : {}),
      处理结论: state.mode === 'upgrade' ? row.decisionOutdated ? '待决策' : display(row.outcome) : row.outcome,
      处理来源: state.changelogAssessmentRows.has(id) ? 'CHANGELOG' : 'MODEL_ASSESSED', 业务影响: row.impact ?? '', 处理说明: reason,
      兼容性说明: row.compatibility, 变更文件: row.changes.join('\n'),
      验证证据: [...row.evidence,...(row.resolution?.evidence ?? []),...(row.resolution?.verification?.evidence ?? []),...(row.resolution?.review?.evidence ?? [])].join('\n'),
      后续事项: row.decisionOutdated ? '方案变化后待确认当前决定' : row.next || (unresolvedOutcome(row.outcome,state.mode) ? '待完成本行判断或补齐证据' : state.reviewRowIds.has(id) ? '重新评估后待复核方案与处理依据' : '') };
  });
}

export async function validateProjectGroups(options, settings = {}) {
  return (await diagnoseProjectGroups(options, settings)).result;
}

export async function diagnoseProjectGroups(options, { details = false } = {}) {
  const { participant } = await taskProject(options);
  const {readTaskView}=await import('./task-view.mjs');
  const state = await readTaskView(participant, options.mode, { strict: true });
  const projected=new Map(state.projectedRows.map(row=>[row.rowId,row]));
  const fields=row=>[...pendingFields(state.canonical.get(row.rowId) ?? row,options.mode,state.reviewRowIds),state.verificationPendingIds.has(row.rowId) ? 'verification' : null].filter(Boolean);
  const pendingGroups = [], owners = new Map();
  for (const entry of state.records) {
    const id = entry.value.id ?? entry.reference.id ?? path.basename(entry.file, '.json');
    const rows = entry.value.rowResults ?? [];
    const count = rows.filter(row => fields(row).length).length;
    if (count) pendingGroups.push({ id, record: entry.reference.record, rowCount: rows.length, pendingCount: count });
    for (const row of rows) owners.set(row.rowId, { groupId: id, record: entry.reference.record });
  }
  const result = { validationScope: 'STRUCTURE_ONLY', projectKey: participant.projectKey, rowCount: state.raw.rows.length, pendingCount: state.pendingCount, ...state.pendingCounts,
    groupCount: state.records.length, gapCount: state.gaps.length + state.inspected.statistics.unresolvedRowCount, pendingGroups,
    ...(state.ruleGaps?.status ?? {}), ...(state.rnohReviews?.counts ?? {}) };
  // 版本缺项显式列出，模型在生成报告前可按第 9 步用 record-versions 补齐有依据的字段。
  if (state.runtimeScope) result.runtimeScope = state.runtimeScope;
  if (options.mode === 'upgrade' && state.versionPending?.length) result.versionPending = state.versionPending;
  if (details) result.pendingRows = state.raw.rowIds.flatMap(rowId => {
    const row = state.canonical.get(rowId), pending = fields(row);
    return pending.length ? [{ rowId, ...owners.get(rowId), category: row.category ?? null, outcome: row.outcome,
      next: state.verificationPendingIds.has(rowId) ? projected.get(rowId)['后续事项'] : row.next, pendingFields: pending }] : [];
  });
  return { result, state };
}

export async function inspectProjectGroups(options, groupId = null) {
  const { participant } = await taskProject(options);
  const state = await readGroupResults(participant, options.mode);
  // 官方正文阅读视图来自随 Skill 分发的 changelog 索引；索引缺失或条目无法确认时省略，不阻断评估输入生成。
  let changelogIndex;
  const changelogRoot = fileURLToPath(new URL('../../../references/changelogs/', import.meta.url));
  const officialDocument = async group => {
    if (options.mode !== 'upgrade' || group.identity === null) return null;
    if (changelogIndex === undefined) {
      try { changelogIndex = await loadChangelogIndex(changelogRoot); }
      catch { changelogIndex = null; }
    }
    if (!changelogIndex?.documents?.length) return null;
    let document = null;
    const source = group.solutionSource;
    if (typeof source?.changeId === 'string' && source.changeId)
      document = changelogIndex.documents.find(doc => doc.changeId === source.changeId) ?? null;
    if (!document && source?.localReference)
      document = changelogIndex.documents.find(doc => `${doc.path}:${doc.startLine}` === source.localReference) ?? null;
    if (!document && group.ruleId) {
      const candidates = changelogIndex.documents.filter(doc => doc.changeId === group.ruleId || doc.path === `${group.ruleId}.md`);
      if (candidates.length === 1) document = candidates[0];
    }
    if (!document && !source && group.sourceReference) {
      const match = String(group.sourceReference).match(/^(.+\.md):([1-9]\d*)$/);
      if (match) {
        const candidates = changelogIndex.documents.filter(doc => doc.path === match[1]
          && (!doc.startLine || String(doc.startLine) === match[2]));
        if (candidates.length === 1) document = candidates[0];
      }
    }
    if (!document) return null;
    if (source?.documentSha256 && document.sha256 !== source.documentSha256) return null;
    return document;
  };
  const loadOfficialView = async group => {
    const document = await officialDocument(group);
    if (!document) return undefined;
    try { return await officialReadingView(changelogRoot, document); }
    catch { return undefined; }
  };
  const groups = state.inspected.groups.map(group => {
    const id = `group-${sha256(JSON.stringify([state.raw.sha256, group.identity, group.rowIds])).slice(0, 12)}`;
    const record = state.records.find(item => item.reference.id === id || item.value?.id === id
      || group.identity !== null && (item.reference.identity === group.identity
        || item.value?.identity?.ruleOrSymbol === (group.ruleId ?? group.sourceReference) && item.value?.identity?.version === group.version));
    return { ...group, prefilterStatus: record?.value?.prefilter?.status, solutionSource: record?.value?.solutionSource,
      id: record?.value?.id ?? record?.reference.id ?? id, ...(record?.value?.changelogAssessment ? { assessmentSkipped: true } : {}) };
  });
  const fileIndexFor = group => {
    const map = new Map();
    group.files.forEach((file, index) => map.set(normalizeComparablePath(file.path), index));
    return map;
  };
  const base = { projectKey: participant.projectKey, mode: options.mode, sourceSha256: state.raw.sha256,
    encoding: state.raw.encoding, bom: state.raw.bom, statistics: state.inspected.statistics };
  if (options.mode==='upgrade') {
    const ruleGaps=await readRuleGapReviews(state.scanMetadata,state.progress.value ?? {},participant);
    if (ruleGaps.known) {
      state.ruleGaps = ruleGaps;
      state.snapshots.push(...ruleGaps.snapshots);
    }
    Object.assign(base, readRnohReviews(state.scanMetadata, state.progress.value ?? {})?.counts ?? {});
  }
  const groupResult = async id => {
    const group = groups.find(group => group.id === id);
    if (!group) throw new Error(`任务中不存在该分组：${id}`);
    const ids = new Set(group.rowIds);
    const entry=state.records.find(entry=>(entry.value?.id ?? entry.reference.id ?? path.basename(entry.file,'.json'))===group.id);
    // RNOH 组的评估要引用扫描给出的框架依据和版本基线；随组输入给出，评估者不必再去翻整份扫描 JSON。
    const rnohSummary = String(group.ruleId ?? '').startsWith('RNOH-') ? state.scanMetadata?.rnoh : null;
    const rnohRule = rnohSummary?.rules?.find(rule => rule.ruleId === group.ruleId) ?? null;
    const rnoh = rnohSummary ? { native: rnohSummary.native ?? [], js: rnohSummary.js ?? null, jsRoot: rnohSummary.jsRoot ?? null,
      coverage: rnohSummary.coverage ?? null, gaps: rnohSummary.gaps ?? [],
      framework: rnohRule?.framework ?? null, ruleStatus: rnohRule?.status ?? null } : null;
    const kotlin = state.inspected.rows.some(row => ids.has(row.rowId) && row.cells.Language === 'Kotlin');
    const kmp = kotlin && state.scanMetadata?.kmp;
    const officialView = await loadOfficialView(group);
    const fileIndexes = fileIndexFor(group);
    // rows 索引化：整组相同或重复的 apiDefinition 收进 apiDefs 数组，行内只留索引，控制只读输入体积。
    const groupRows = state.inspected.rows.filter(row => ids.has(row.rowId));
    const apiDefs = [], apiDefIndex = new Map();
    for (const row of groupRows) {
      const text = row.cells['Api Definition'] ?? '';
      if (!apiDefIndex.has(text)) { apiDefIndex.set(text, apiDefs.length); apiDefs.push(text); }
    }
    return { ...base, ...(state.ruleGaps ? { ruleGapBasis: state.ruleGaps.basis } : {}), groupSha256:entry ? state.snapshots.find(snapshot=>snapshot.file===entry.file)?.hash ?? null : null,
      assessmentSha256:entry?.value?.assessmentSource?.sha256 ?? null,
      group: { id: group.id, identity: group.identity, ruleId: group.ruleId, version: group.version,
        sourceReference: group.sourceReference, titles: group.titles, rowCount: group.rowCount,
        ...(group.prefilterStatus ? {prefilterStatus: group.prefilterStatus} : {}),
        ...(group.solutionSource !== undefined ? { solutionSource: group.solutionSource } : {}),
        ...(group.assessmentSkipped ? { assessmentSkipped: true } : {}),
      files: group.files.map(file => ({ path: file.path, rowCount: file.rowIds.length })) },
      ...(rnoh ? { rnoh } : {}),
      ...(kmp ? { kmp: { roots: kmp.roots ?? [kmp.root].filter(Boolean), artifacts: kmp.artifacts ?? [],
        cpf: kmp.cpf, model: kmp.model, gaps: kmp.gaps ?? [] } } : {}),
      ...(officialView ? { officialView } : {}),
      ...(apiDefs.length ? { apiDefs } : {}),
      rows: groupRows.map(row => {
        const fileIndex = row.physicalFile ? fileIndexes.get(normalizeComparablePath(row.physicalFile)) : undefined;
        return { rowId: row.rowId,
        codeLocation: row.cells['Code Location'], api: apiDefIndex.get(row.cells['Api Definition'] ?? ''),
        ...(fileIndex === undefined ? {} : { fileIndex }),
        ...(row.cells.Language === 'Kotlin' ? { language: 'Kotlin', kotlinBinding: row.evidence?.kotlinBinding,
          compilationModule: row.kotlinModule, compilationAbis: row.kotlinAbis, detectionSource: row.evidence?.['Detection Source'] } : {}),
        line: row.line, ...(row.column === null || row.column === undefined ? {} : { column: row.column }),
        ...(row.version === group.version ? {} : { version: row.version }),
        ...(row.sourceReference === group.sourceReference ? {} : { sourceReference: row.sourceReference }),
        ...(row.gaps?.length ? { gaps: row.gaps } : {}) };
      }) };
  };
  if (groupId !== null) return { result: await groupResult(groupId), state };
  const result = { ...base, groups: groups.map(group => ({ id: group.id, identity: group.identity,
    ruleId: group.ruleId, version: group.version, sourceReference: group.sourceReference, titles: group.titles,
    ...(group.prefilterStatus ? {prefilterStatus: group.prefilterStatus} : {}),
        ...(group.solutionSource !== undefined ? { solutionSource: group.solutionSource } : {}),
    rowCount: group.rowCount, ...(group.assessmentSkipped ? { assessmentSkipped: true } : {}),
    files: group.files.map(file => ({ path: file.path, rowCount: file.rowIds.length })) })) };
  return { result, state, groupResult };
}

export function initialProjectProgress(task, participant, scan) {
  const { mode, outputLayout: layout } = participant;
  return { mode, taskFile: task.taskFile, projectKey: participant.projectKey, project: participant.projectRoot,
    batchId: participant.initialBatchId, versions: {}, decisions: mode === 'upgrade' ? { baselineBuild: { action: 'SKIP' } } : {}, delivery: { directory: layout.deliveryDirectory, adaptedCsv: layout.adaptedCsv },
    source: { copyPath: layout.rawCsv, sha256: scan.raw.sha256, inputRows: scan.raw.rows.length }, groups: [], next: '完成分组评估与逐行判断' };
}

export async function prepareProjectGroups(options) {
  const { task, participant } = await taskProject(options), mode = options.mode, layout = participant.outputLayout;
  const scan = await readProjectScan(participant, mode), progress = await readProgress(layout.progressPath);
  const value = progress.value ?? initialProjectProgress(task, participant, scan);
  if (value.source?.sha256 && value.source.sha256 !== scan.raw.sha256) throw new Error('进度原始扫描身份与当前输入不一致');
  if (!Array.isArray(value.groups)) throw new Error('进度 groups 必须为数组');
  if (value.source?.csv && (value.source.csv.encoding !== scan.raw.encoding
    || value.source.csv.interpretationSha256 !== scan.raw.interpretationSha256)) throw new Error('不能改变已准备任务的 CSV 解码解释');
  value.source = { ...value.source, csv: { encoding: scan.raw.encoding, bom: scan.raw.bom, interpretationSha256: scan.raw.interpretationSha256 } };
  if (participant.assessmentContract) value.assessmentContract = participant.assessmentContract;
  const existing = [];
  for (const ref of value.groups) {
    const file = await groupFile(layout, ref.record), record = await optionalJson(file);
    if (!record.value) throw new Error(`已登记分组缺失，不能创建替代记录：${file}`);
    existing.push(record.value);
  }
  const directory = path.join(layout.deliveryDirectory, 'groups');
  await ensureBatchDirectory(layout, directory);
  for (const group of scan.inspected.groups) {
    const ids = new Set(group.rowIds);
    if (existing.some(record => [...(Array.isArray(record.rowResults) ? record.rowResults : []).map(row => row.rowId), ...(record.files ?? []).flatMap(file => file.rowIds ?? [])].some(id => ids.has(id)))) continue;
    const id = `group-${sha256(JSON.stringify([scan.raw.sha256, group.identity, group.rowIds])).slice(0, 12)}`;
    const record = path.join('groups', `${id}.json`), file = await groupFile(layout, record);
    const body = { id, ...(participant.assessmentContract ? {prefilter:{status:'PENDING'}} : {}), sourceSha256: scan.raw.sha256, identity: { ruleOrSymbol: group.ruleId ?? group.sourceReference,
      version: group.version, reference: group.sourceReference }, overview: group.titles.join(' / '),
      files: group.files.map(item => ({ path: item.path, rowIds: item.rowIds, locations: item.codeLocations, plan: '' })),
      rowResults: group.rowIds.map(rowId => ({ rowId, ...(mode === 'upgrade' ? { category: '待分类' } : {}),
        outcome: 'PENDING', reason: '', changes: [], compatibility: '', evidence: [], next: '' })) };
    try { await writeFile(file, JSON.stringify(body, null, 2) + '\n', { flag: 'wx' }); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const prior = (await optionalJson(file)).value;
      if (prior.sourceSha256 !== scan.raw.sha256 || JSON.stringify(prior.rowResults?.map(r => r.rowId)) !== JSON.stringify(group.rowIds))
        throw new Error(`已有分组与当前扫描冲突，未覆盖：${file}`);
    }
    value.groups.push({ id, identity: group.identity, record, status: 'PENDING' });
  }
  value.statistics = { ...(value.statistics ?? {}), ...scan.inspected.statistics };
  await updateProgress(progress, value);
  return { projectKey: participant.projectKey, progress: layout.progressPath, groups: value.groups, rowCount: scan.raw.rows.length };
}
