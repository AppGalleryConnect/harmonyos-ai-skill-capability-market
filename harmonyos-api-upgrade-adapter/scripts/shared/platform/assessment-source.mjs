import { readFile, realpath, lstat } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';
import { relativePathInside } from './paths.mjs';

export const assessmentCategories = ['必须适配', '可选适配', '无需适配', '待分类', '范围外'];
export const resultOutcomes = ['PENDING', 'MODIFIED', 'NO_CHANGE', 'DECISION_REQUIRED', 'EVIDENCE_GAP', 'OUT_OF_SCOPE', 'NOT_IMPLEMENTED', 'REPORT_ONLY'];
export const assessmentFields = ['category', 'reason', 'compatibility', 'evidence', 'solution'];
export const equalData = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function activeDecision(item, repair, rowId) {
  if (repair?.supersededItems?.includes(item.id)) return false;
  const rows=repair?.supersededRows;
  return !rows || !Object.hasOwn(rows,item.id) || !rows[item.id].includes(rowId);
}
export function changeSummary(value, file) {
  onlyKeys(value, ['before','after','targetIsolation','keyDecision','proposal','business'], file);
  for (const [key, text] of Object.entries(value)) if (typeof text !== 'string')
    throw assessmentError(file,null,`changeSummary/${key}`,'需要字符串');
  return value;
}
export function shown(value) {
  return value === undefined ? '缺失' : typeof value === 'string' ? value : JSON.stringify(value);
}
export function assessmentError(file, rowId, field, message, extra) {
  const details = {file, rowId, field, jsonPath:`/${field}`, ...(extra ?? {})};
  return Object.assign(new Error(`${file}；rowId=${rowId ?? '—'}；${field}：${message}`), {code:'ASSESSMENT_INVALID',details});
}
export function onlyKeys(value, keys, file, rowId=null) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw assessmentError(file,rowId,'结构','需要对象');
  for (const key of Object.keys(value)) if (!keys.includes(key)) throw assessmentError(file,rowId,key,`字段不允许在当前操作中修改；本操作可用字段：${keys.join('、')}`);
}
export function strings(value, file, field, rowId=null) {
  if (!Array.isArray(value) || value.some(item=>typeof item !== 'string')) throw assessmentError(file,rowId,field,'需要字符串数组');
}
// Keep the recorded source unchanged. An unresolved source is not a verified null category.
export function reportsPossibleImpact(source) {
  return source?.adaptationSolutionCategory === null && source.noAdaptationRequired !== true;
}

const fixTypes = new Set(['CLEAR_FIX', 'PARTIAL_FIX']);

export function allowedActions(row, source) {
  if (['REPORT_ONLY','EVIDENCE_GAP'].includes(row.outcome) ||
      (source !== undefined && (!fixTypes.has(source?.adaptationSolutionCategory) || !row.solution?.proposal?.trim()))) return [];
  if (row.category === '必须适配') return ['APPLY_APPROVED_CHANGE'];
  return row.category === '可选适配' ? ['APPLY_APPROVED_CHANGE','ACCEPT_NEW_BEHAVIOR'] : [];
}

export function assertApprovable(row, source, file) {
  // Historical records and RNOH groups predate the changelog classification contract.
  if (source === undefined && !['REPORT_ONLY','EVIDENCE_GAP'].includes(row.outcome)) return;
  if (!allowedActions(row,source).length)
    throw assessmentError(file, row.rowId, '批准范围', '仅 CLEAR_FIX、PARTIAL_FIX 的明确修改行可以提交批准');
}

export function checkReportSolution(solution, type, file, id) {
  const fields = type === null ? ['scenario']
    : type === 'UI_IMPACT_ONLY' ? ['component', 'scenario', 'before', 'after'] : ['advice'];
  onlyKeys(solution, fields[0] === 'advice' ? ['advice', 'scenario'] : fields, file, id);
  if (fields.some(key => !solution[key]) || Object.values(solution).some(value => typeof value !== 'string' || !value.trim()))
    throw assessmentError(file, id, 'solution', `${type ?? '仅提示可能影响'} 需填写 ${fields.join('、')}`);
}

function checkSolution(item, source, file, allowDraft, stored) {
  const id = item.rowIds[0], type = source?.adaptationSolutionCategory;
  const impactOnly = reportsPossibleImpact(source);
  const fail = (message, extra) => { throw assessmentError(file, id, 'solution', message, extra); };
  if (source === undefined) {
    if (item.solution !== undefined || item.outcome === 'REPORT_ONLY') fail('缺少方案类别来源，请先执行 prefilter-assessment');
    return;
  }
  const solution = item.solution ?? {};
  const fields = ['scenario', 'proposal', 'advice', 'component', 'before', 'after'];
  onlyKeys(solution, fields, file, id);
  if (Object.values(solution).some(value => typeof value !== 'string' || !value.trim())) fail('已填写的场景和方案字段必须为非空字符串');
  if (allowDraft && item.category === '待分类' && item.outcome === 'PENDING') return;
  if (['无需适配','范围外','待分类'].includes(item.category)) {
    if (item.category === '待分类' && item.outcome !== 'EVIDENCE_GAP') fail('未完成评估时应记录 EVIDENCE_GAP');
    if (item.category === '无需适配' && item.outcome !== 'NO_CHANGE') fail('无需适配应记录 NO_CHANGE');
    if (item.category === '范围外' && !['OUT_OF_SCOPE','NO_CHANGE'].includes(item.outcome)) fail('范围外应记录 OUT_OF_SCOPE 或 NO_CHANGE');
    if (item.outcome === 'REPORT_ONLY' || Object.keys(solution).some(key => key !== 'scenario')) fail('未触发、范围外或待分类行不能提交方案');
    return;
  }
  if (!type && !impactOnly) fail('无法确认方案类别，请标为待分类并记录证据缺口');
  if (!item.reason.trim() || !item.evidence.some(text => text.trim())) fail('需提供业务理由和调用证据');
  if (type === 'PARTIAL_FIX' && !solution.scenario) fail('PARTIAL_FIX 需说明匹配的业务场景');
  if (item.outcome === 'REPORT_ONLY') {
    if (item.category !== '可选适配' || item.next.trim() || type === 'CLEAR_FIX') fail('仅提示行应为可选适配，无批准待办');
    checkReportSolution(solution, impactOnly ? null : type, file, id);
    return;
  }
  if (impactOnly) fail('空类别仅允许 REPORT_ONLY，不生成修改项');
  if (!fixTypes.has(type)) fail(`${type} 仅允许 REPORT_ONLY，不生成修改项`);
  onlyKeys(solution, ['proposal', 'scenario'], file, id);
  if (!solution.proposal || !['PENDING', 'DECISION_REQUIRED'].includes(item.outcome)) fail('拟修改行需要具体 proposal 及待实施或待决定状态');
  if (item.category === '可选适配') {
    // Older imported PARTIAL_FIX records could offer an implementation choice.
    if (type === 'PARTIAL_FIX' && stored) return;
    if (type === 'PARTIAL_FIX') fail('PARTIAL_FIX 有明确修改方案时应为必须适配，无方案时仅提示影响');
    if (item.outcome !== 'DECISION_REQUIRED') fail('可选修改方案须由开发者决定是否实施');
  }
}

export function expandAssessment(input, { groupId, sourceSha256, rowIds, file, solutionSource, allowDraft = false, stored = false }) {
  onlyKeys(input,['schemaVersion','groupId','sourceSha256','groupSha256','items','knowledge','changeSummary','solutionSource'],file);
  const errors = [];
  const record = (error, prefix = '') => {
    if (error?.code !== 'ASSESSMENT_INVALID') throw error;
    if (prefix && error.details) error.details.jsonPath = `${prefix}${error.details.jsonPath}`;
    errors.push(error);
  };
  const guard = (prefix, run) => { try { return run(); } catch (error) { record(error, prefix); return undefined; } };
  const failAll = () => {
    const first = errors[0];
    const details = { ...first.details, errors: errors.map(error => ({ ...error.details, message: error.message })) };
    const message = errors.length === 1 ? first.message
      : `${first.message}；另有 ${errors.length - 1} 处错误，全部见 details.errors`;
    throw Object.assign(new Error(message), { code: 'ASSESSMENT_INVALID', details });
  };
  guard('', () => {
    if (!equalData(input.solutionSource, solutionSource))
      throw assessmentError(file,null,'solutionSource','必须与分组的方案类别来源完全一致，原样保留工具提供的对象，不要增删字段',
        {expected:solutionSource ?? null,actual:input.solutionSource ?? null});
  });
  if (input.changeSummary !== undefined) guard('', () => {
    changeSummary(input.changeSummary,file);
    if (reportsPossibleImpact(solutionSource) && input.changeSummary.proposal?.trim())
      throw assessmentError(file,null,'changeSummary/proposal','仅提示可能影响的条目不允许提交修改方案');
  });
  guard('', () => {
    if (input.schemaVersion !== 1)
      throw assessmentError(file,null,'schemaVersion',`需要 1，实际 ${shown(input.schemaVersion)}`,{expected:1,actual:input.schemaVersion});
  });
  guard('', () => {
    if (input.groupId !== groupId)
      throw assessmentError(file,null,'groupId',`必须匹配当前分组；期望 ${groupId}，实际 ${shown(input.groupId)}`,{expected:groupId,actual:input.groupId});
  });
  guard('', () => {
    if (input.sourceSha256 !== sourceSha256)
      throw assessmentError(file,null,'sourceSha256',
        `必须匹配当前工程原始 CSV 哈希；期望 ${sourceSha256}（64 位），实际 ${shown(input.sourceSha256)}（${typeof input.sourceSha256 === 'string' ? input.sourceSha256.length : 0} 位）`,
        {expected:sourceSha256,actual:input.sourceSha256});
  });
  guard('', () => {
    if (!/^[a-f0-9]{64}$/.test(input.groupSha256))
      throw assessmentError(file,null,'groupSha256',
        `需要 64 位小写十六进制哈希，实际 ${shown(input.groupSha256)}（${typeof input.groupSha256 === 'string' ? input.groupSha256.length : 0} 位）`,
        {expected:'64 位小写十六进制哈希',actual:input.groupSha256});
  });
  if (!Array.isArray(input.items)) {
    record(assessmentError(file,null,'items','需要明确rowId集合'));
    failAll();
  }
  if (input.knowledge !== undefined) guard('', () => {
    const knowledge = input.knowledge;
    if (!knowledge || typeof knowledge !== 'object' || Array.isArray(knowledge))
      throw assessmentError(file,null,'knowledge','需要顶层对象；多个来源放入knowledge.sources数组');
    if (knowledge.sources !== undefined && (!Array.isArray(knowledge.sources)
      || knowledge.sources.some(source=>!source || typeof source!=='object' || Array.isArray(source))))
      throw assessmentError(file,null,'knowledge/sources','需要对象数组，完整保留多个来源');
  });
  const expected = new Set(rowIds), resolved = new Map();
  for (const [index, item] of input.items.entries()) {
    const prefix = `/items/${index}`;
    const shape = { invalid: false };
    const check = run => {
      try { return run(); }
      catch (error) { record(error, prefix); shape.invalid = true; return undefined; }
    };
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      record(assessmentError(file,null,'结构','需要对象'), prefix);
      continue;
    }
    // apiDefinition/fileIndex 是簇骨架的机械定位键，仅用于模型组织条目与工具装配，不写入逐行结果。
    check(() => onlyKeys(item,['rowIds','apiDefinition','fileIndex',...assessmentFields,'outcome','changes','next','reportSummary'],file));
    let rowIdsOk = false, first = null;
    check(() => {
      strings(item.rowIds,file,'rowIds');
      if (!item.rowIds.length) throw assessmentError(file,null,'rowIds','集合不能为空');
      rowIdsOk = true; first = item.rowIds[0];
    });
    check(() => { if (!assessmentCategories.includes(item.category)) throw assessmentError(file,first,'category',assessmentCategories.join('/')); });
    check(() => {
      if (!resultOutcomes.includes(item.outcome) || ['MODIFIED','NOT_IMPLEMENTED'].includes(item.outcome))
        throw assessmentError(file,first,'outcome','只读评估不能代替实施或用户决定');
    });
    check(() => {
      if (item.outcome === 'NO_CHANGE' && ['必须适配','可选适配','待分类'].includes(item.category))
        throw assessmentError(file,first,'outcome','本分类不能在只读评估中直接关闭，需明确用户决定');
    });
    for (const key of ['reason','compatibility','next']) check(() => {
      if (typeof item[key] !== 'string') throw assessmentError(file,first,key,'需要字符串');
    });
    if (item.reportSummary !== undefined) check(() => {
      if (typeof item.reportSummary !== 'string') throw assessmentError(file,first,'reportSummary','需要字符串');
    });
    check(() => {
      if (typeof item.reason === 'string' && !['MODIFIED','NOT_IMPLEMENTED'].includes(item.outcome)
        && item.outcome !== 'PENDING' && !item.reason.trim())
        throw assessmentError(file,first,'reason','需要具体评估理由或缺口');
    });
    check(() => strings(item.evidence,file,'evidence',first));
    check(() => strings(item.changes,file,'changes',first));
    check(() => {
      if (Array.isArray(item.changes) && item.changes.length) throw assessmentError(file,first,'changes','评估阶段不填写实际修改');
    });
    if (rowIdsOk && !shape.invalid) {
      check(() => checkSolution(item, solutionSource, file, allowDraft, stored));
    }
    if (rowIdsOk) for (const rowId of item.rowIds) {
      if (!expected.has(rowId) || resolved.has(rowId)) {
        record(assessmentError(file,rowId,'rowId','未知、跨组或重复身份'), prefix);
        continue;
      }
      const {rowIds:ignored, apiDefinition:_api, fileIndex:_file, ...fields} = item;
      resolved.set(rowId,{rowId,...structuredClone(fields)});
    }
  }
  for (const rowId of rowIds) if (!resolved.has(rowId)) record(assessmentError(file,rowId,'覆盖','缺少明确评估，不允许用默认值补齐'));
  if (errors.length) failAll();
  return rowIds.map(rowId=>resolved.get(rowId));
}

export async function readAssessmentSource(layout, group, owner, sourceSha256) {
  const source = group.assessmentSource;
  if (!source || typeof source.record!=='string' || !/^[a-f0-9]{64}$/.test(source.sha256)) throw assessmentError(group.id,null,'评估来源','缺少有效路径和哈希');
  const file = path.resolve(layout.deliveryDirectory,source.record);
  if (relativePathInside(layout.deliveryDirectory,file) === null) throw assessmentError(file,null,'来源路径','越界');
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || relativePathInside(await realpath(layout.deliveryDirectory),await realpath(file)) === null)
    throw assessmentError(file,null,'来源路径','必须是本工程内的普通文件');
  const bytes = await readFile(file), hash = sha256(bytes);
  if (hash !== source.sha256) throw assessmentError(file,null,'评估来源哈希','来源已变化');
  const input=JSON.parse(bytes.toString('utf8').replace(/^\ufeff/,''));
  const rows = expandAssessment(input, {groupId:group.id,sourceSha256,rowIds:[...owner],file,solutionSource:group.solutionSource,stored:true});
  // Business prose is editable presentation; the original behavior and proposal remain protected.
  const behavior = summary => Object.fromEntries(Object.entries(summary ?? {}).filter(([key]) => key !== 'business'));
  if (input.changeSummary!==undefined && !equalData(behavior(group.changeSummary),behavior(input.changeSummary))) throw assessmentError(file,null,'changeSummary','与原始评估不一致');
  return { rows:new Map(rows.map(row=>[row.rowId,row])), snapshot:{file,hash} };
}

export async function checkResolution(row, original, group, progress, file, specCache=new Map()) {
  const resolution = row.resolution;
  if (group.reviewRowIds?.includes(row.rowId)) return;
  const processingChanged = row.outcome !== original.outcome || !equalData(row.changes,original.changes);
  if (processingChanged && !resolution?.approvalId) throw assessmentError(file,row.rowId,'resolution','处理状态变更缺少获批决定');
  if (!resolution) return;
  for (const kind of ['review','verification']) {
    const update = resolution[kind];
    if (!update) continue;
    if (typeof update.reason !== 'string' || !update.reason.trim() || update.assessmentSha256 !== group.assessmentSource.sha256)
      throw assessmentError(file,row.rowId,`resolution.${kind}`,'验证说明或评估来源不匹配');
    strings(update.evidence,file,`resolution.${kind}.evidence`,row.rowId);
  }
  if (!resolution.approvalId) return;
  const repair = progress?.decisions?.repair;
  const item = [...(repair?.approvedItems ?? []),...(repair?.declinedItems ?? [])].find(item=>item && item.id === resolution.approvalId);
  if (!item || !Array.isArray(item.rowIds) || !item.rowIds.includes(row.rowId) || item.groupId !== group.id
    || item.assessmentSha256 !== group.assessmentSource.sha256 || resolution.assessmentSha256 !== group.assessmentSource.sha256
    || sha256(JSON.stringify(item)) !== resolution.approvalSha256)
    throw assessmentError(file,row.rowId,'批准范围/来源','当前决定不匹配已批准方案');
  if (!['ACCEPT_NEW_BEHAVIOR','APPLY_APPROVED_CHANGE'].includes(item.action) || !item.answer?.trim() || !item.source?.trim())
    throw assessmentError(file,row.rowId,'批准记录','缺少明确动作和真实答复来源');
  if (!specCache.has(item.plan)) specCache.set(item.plan,{file:item.plan,hash:sha256(await readFile(item.plan))});
  const spec=specCache.get(item.plan);
  if (spec.hash !== item.specSha256) throw assessmentError(file,row.rowId,'批准方案','spec已变化，需要重新核对');
  if (typeof resolution.reason !== 'string' || !resolution.reason.trim()) throw assessmentError(file,row.rowId,'resolution.reason','需要处理说明');
  strings(resolution.evidence,file,'resolution.evidence',row.rowId);
  if (item.decision === 'NOT_IMPLEMENTED' ? row.outcome !== 'NOT_IMPLEMENTED' || row.changes.length
    : item.action === 'ACCEPT_NEW_BEHAVIOR' && (row.category !== '可选适配' || row.outcome !== 'NO_CHANGE')
      || item.action === 'APPLY_APPROVED_CHANGE' && (!['可选适配','必须适配'].includes(row.category) || row.outcome !== 'MODIFIED'))
    throw assessmentError(file,row.rowId,'resolution/outcome','处理动作、评估分类与状态不一致');
  return spec;
}
