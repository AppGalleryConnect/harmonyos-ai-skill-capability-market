import { readFile, realpath, lstat } from 'node:fs/promises';
import path from 'node:path';
import { relativePathInside } from './paths.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { activeDecision } from './assessment-source.mjs';
import { buildSpecView } from './spec-view.mjs';

const cell = value => String(value).replaceAll('|', '&#124;').replaceAll('\n', '<br>');

export const SPEC_FORMAT_VERSION = 6;
const NUMBERED_FORMAT_VERSION = 5;
const BASELINE_FORMAT_VERSION = 4;
const DECISION_FIRST_FORMAT_VERSION = 3;
const ROW_DETAIL_FORMAT_VERSION = 2;

export const usesVersionedSpec = proposal => proposal.formatVersion !== undefined;

const recordedDecisions = repair => [
  ...(repair.approvedItems ?? []), ...(repair.approvedSharedItems ?? []),
  ...(repair.declinedItems ?? []), ...(repair.declinedSharedItems ?? []),
];

export function findSpecOption(proposal, id) {
  const item = proposal?.items.find(entry => entry.id === id || entry.alternative?.id === id)
    ?? proposal?.retained?.find(entry => entry.id === id);
  if (!item) return undefined;
  if (item.id === id) return { item, option: item };
  const { groupId, rowIds, assessmentSha256 } = item;
  return { item, option: { ...item.alternative, groupId, rowIds, assessmentSha256 } };
}

function specHeading({project,target}) {
  const name = [project, target && `目标版本 ${target}`, '行为变更适配方案'].filter(Boolean).join(' ');
  return `# ${cell(name)}\n\n`;
}

export function renderSpec(proposal, repair = {}, proposalHash) {
  if (proposal.formatVersion >= BASELINE_FORMAT_VERSION) {
    const body = proposal.formatVersion === SPEC_FORMAT_VERSION
      ? buildSpecView(proposal,repair).body : renderDecisionSummary(proposal, repair);
    return specHeading(proposal.context)+body;
  }
  if (proposal.formatVersion === DECISION_FIRST_FORMAT_VERSION) {
    return `# API 行为变更适配方案\n\n${renderDecisionSummary(proposal, repair)}`;
  }
  if (proposal.formatVersion === ROW_DETAIL_FORMAT_VERSION) {
    let text = `# API 行为变更适配方案\n\n${renderDecisionSummary(proposal, repair)}\n## 方案项与原始行范围\n`;
    for (const item of proposal.items) {
      text += `\n### ${cell(item.id)}\n\n${renderScope(item)}`;
    }
    return text + (proposal.assessmentOverview ?? '');
  }
  const approved = recordedDecisions(repair).filter(item => item.proposalSha256 === proposalHash);
  const selected = new Map(approved.map(item => [item.id, item]));
  const all = [...proposal.items, ...proposal.sharedItems];
  const declined=approved.filter(item=>item.decision==='NOT_IMPLEMENTED').length;
  const status = !all.length ? '评估完成，无需实施批准' : declined===all.length ? '不实施方案' : approved.length === all.length ? declined ? '决定已记录，部分实施' : '全部批准' : approved.length ? '部分决定已记录' : '待确认';
  let text = `# API 行为变更适配方案\n\n状态为${status}。\n\n${proposal.narrative.trim()}\n${proposal.assessmentOverview ?? ''}\n## 方案项与原始行范围\n`;
  for (const item of proposal.items) {
    text += `\n### ${cell(item.id)}\n\n`;
    if (item.alternative) {
      const alternative = item.alternative;
      text += `本组可任选一种做法。\n\n- 推荐做法 ${cell(item.id)}（${item.action}）。${cell(item.description)}\n`;
      text += `- 备选做法 ${cell(alternative.id)}（${alternative.action}）。${cell(alternative.description)}\n\n`;
    } else {
      text += `${item.description}\n\n动作为 ${item.action}。`;
    }
    text += `原始行 ${item.rowIds.length} 条，独立代码位置 ${item.locationCount} 个。\n\n${renderScope(item)}`;
  }
  text += '\n## 共享修改\n';
  for (const item of proposal.sharedItems) text += `\n- ${cell(item.id)} ${item.description}\n`;
  text += '\n## 用户确认\n';
  for (const item of all) {
    const decision = selected.get(item.id) ?? selected.get(item.alternative?.id);
    text += `\n- ${cell(decision?.id ?? item.id)} ${decision ? `${decision.decision==='NOT_IMPLEMENTED'?'未实施':'已批准'}。实际答复 ${cell(decision.answer)}。来源 ${cell(decision.source)}` : '待确认'}\n`;
  }
  return text;
}

function renderScope(item) {
  let text = '| 完整 rowId | 物理文件与调用位置 | API 定义 |\n| --- | --- | --- |\n';
  for (const row of item.rows) text += `| ${cell(row.rowId)} | ${cell(row.physicalFile)} · ${cell(row.codeLocation)} | ${cell(row.apiDefinition)} |\n`;
  return text;
}

function selectedDecisions(repair) {
  return new Map(recordedDecisions(repair).filter(item=>activeDecision(item,repair)).map(item=>[item.id,item]));
}

function availableOptions(item, selected) {
  return [item,item.alternative].filter(option=>option &&
    !option.requiresSharedItems?.some(id=>selected.get(id)?.decision==='NOT_IMPLEMENTED'));
}

export function specDecisionOptions(proposal, repair = {}) {
  if (proposal.formatVersion === SPEC_FORMAT_VERSION) return buildSpecView(proposal,repair).options;
  const selected = proposal.formatVersion >= BASELINE_FORMAT_VERSION ? selectedDecisions(repair) : new Map();
  const numbered = proposal.formatVersion === NUMBERED_FORMAT_VERSION;
  const choice = ({id,action,description,requiresSharedItems,expected,acceptance,implementations}) => ({
    id, action, description, ...(requiresSharedItems?.length ? {requiresSharedItems} : {}),
    ...(expected ? {expected} : {}), ...(acceptance ? {acceptance} : {}),
    ...(implementations ? {implementations:implementationSummary(implementations)} : {}),
  });
  return {
    items: arrangeItems(proposal)
      .filter(({item,retained})=>!retained && !selected.has(item.id) && !selected.has(item.alternative?.id))
      .map(({item,number}) => {
        const options = availableOptions(item,selected);
        return {
          id: item.id, rowCount:item.rowIds.length, locationCount:item.locationCount,
          ...(numbered ? {section:number} : {}),
          ...(item.decisionScope ? {decisionScope:item.decisionScope} : {}),
          ...(item.changeTitle ? {changeTitle:item.changeTitle, changeId:item.changeId, impact:item.impact} : {}),
          ...(options.includes(item) ? {recommended:choice(item)} : {}),
          ...(options.includes(item.alternative) ? {alternative:choice(item.alternative)} : {}),
        };
      }),
    sharedItems: proposal.sharedItems
      .map((item,index)=>numbered ? {...item,section:`3.${index+1}`} : item)
      .filter(item=>!selected.has(item.id)),
  };
}

function implementationSummary(parts) {
  return parts.map(({title,description,rowIds})=>({title,description,rowCount:rowIds.length}));
}

// Archived v4 specs had a heading per item, in the original input order.
function arrangeItems(proposal) {
  const items = [...proposal.items,...(proposal.retained ?? [])];
  const retained = new Set(proposal.retained);
  if (proposal.formatVersion !== NUMBERED_FORMAT_VERSION) {
    return items.map((item,index)=>({item,number:index+1,retained:retained.has(item)}));
  }
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.groupId)) groups.set(item.groupId, []);
    groups.get(item.groupId).push(item);
  }
  return [...groups.values()].flatMap((group,index) => {
    const section = `3.${proposal.sharedItems.length+index+1}`;
    return group.map((item,position) => ({
      item, section, first:position===0, retained:retained.has(item),
      number:group.length===1 ? section : `${section}.${position+1}`,
    }));
  });
}

function renderBaseline(proposal, repair) {
  const {context, sharedItems} = proposal;
  const numbered = proposal.formatVersion === NUMBERED_FORMAT_VERSION;
  const chapter = (number,name) => numbered ? `## ${number} ${name}` : `## ${name}`;
  const items = [...proposal.items, ...(proposal.retained ?? [])];
  const selected = selectedDecisions(repair);
  const rowCount = items.reduce((sum,item)=>sum+item.rowIds.length,0);
  const overview = proposal.summary ?? (items.length || sharedItems.length
    ? `核对 ${context.project} 的系统行为变化，按下列范围确定适配方案。`
    : `评估 ${context.project} 的系统行为变化，本次无需实施批准。`);
  const text = [
    chapter(1,'需求概述'), '', overview, '',
    `本次规格包含 ${items.length} 项变更方案和 ${sharedItems.length} 项共享修改，覆盖 ${rowCount} 条扫描记录。`,
    '', chapter(2,'升级范围与约束'), '',
    `- 工程：${cell(context.project)}${context.product ? `，产品 ${cell(context.product)}` : ''}`,
    `- 原配置目标版本：${cell(context.oldTarget || '待核实')}`,
    `- 原包实测目标版本：${cell(context.packageTarget || '待核实')}`,
    `- 本次目标版本：${cell(context.target || '待确定')}`,
    `- 最低兼容版本：${cell(context.compatible || '待核实')}`,
  ];
  if (context.scanFrom) {
    const source = {target:'原 target',compatible:'最低兼容版本',explicit:'指定起点'}[context.scanFromSource];
    text.push(`- 扫描起点：${cell(context.scanFrom)}${source ? `（来自${source}）` : ''}`);
  }
  if (proposal.constraints) text.push('', proposal.constraints.trim());
  text.push('', chapter(3,'适配方案'));
  const checks = [];
  const sharedNames = new Map();
  for (const [index, shared] of sharedItems.entries()) {
    const name = shared.title || `共享修改 ${index + 1}`;
    sharedNames.set(shared.id,name);
    const decision = selected.get(shared.id);
    const declined = decision?.decision === 'NOT_IMPLEMENTED';
    const status = declined ? '未实施' : decision ? '已批准' : '待确认';
    const section = `3.${index+1}`;
    text.push('', `### ${numbered ? section+' ' : ''}${cell(name)} · ${status}`);
    if (declined) continue;
    text.push('',shared.description);
    if (shared.acceptance) checks.push([name,shared.acceptance,section]);
  }
  for (const {item,number,section,first} of arrangeItems(proposal)) {
    const decision = selected.get(item.id) ?? selected.get(item.alternative?.id);
    const name = item.changeTitle;
    if (first) {
      const code = item.changeId ? `（${cell(item.changeId)}）` : '';
      text.push('', `### ${section} ${cell(name)}${code}`);
    }
    const scope = item.rowIds.length === item.locationCount
      ? `涉及 ${item.locationCount} 处调用`
      : `原始行 ${item.rowIds.length} 条，独立代码位置 ${item.locationCount} 个`;
    if (numbered) {
      if (number !== section) text.push('', `#### ${number} ${cell(item.decisionScope || item.acceptanceTitle || '独立范围')}`);
      else if (item.decisionScope) text.push('', `**适用范围**　${cell(item.decisionScope)}`);
      text.push('', `${scope}。`);
    } else {
      const code = item.changeId ? `${cell(item.changeId)} · ` : '';
      text.push('', `### ${cell(name)}`, '', `${code}方案 ${number} · ${scope}。`);
    }
    if (decision?.decision === 'NOT_IMPLEMENTED') {
      text.push('', '**本次未实施**');
      continue;
    }
    if (item.impact) text.push('', `**变更影响**　${item.impact}`);
    const options = decision ? [decision.id === item.id ? item : item.alternative] : availableOptions(item,selected);
    if (!options.length) text.push('', '依赖的共享修改已拒绝，需重新评估做法或明确不实施。');
    for (const option of options) {
      const action = option.action === 'ACCEPT_NEW_BEHAVIOR' ? '接受新行为' : '实施修改';
      const label = option === item ? '推荐做法' : '备选做法';
      const heading = decision ? `已批准${action}` : `${label} · ${action}`;
      text.push('', `**${heading}**　${option.description}`);
      if (option.implementations) {
        text.push('');
        for (const part of implementationSummary(option.implementations)) {
          const unit = item.rowIds.length === item.locationCount ? '处' : '条';
          text.push(`- **${cell(part.title)}（${part.rowCount} ${unit}）**　${cell(part.description)}`);
        }
      }
      if (option.requiresSharedItems?.length) {
        text.push('', `**共享依赖**　${option.requiresSharedItems.map(id=>cell(sharedNames.get(id))).join('、')}`);
      }
      if (option.expected) text.push('', `**预期结果**　${option.expected}`);
      if (option.acceptance) {
        const subject = numbered ? item.acceptanceTitle || item.decisionScope || '行为验收' : `方案 ${number} · ${name}`;
        checks.push([subject+(options.length > 1 ? `（${label}）` : ''),option.acceptance,number]);
      }
    }
    if (!decision) text.push('', '**待确认**');
  }
  const hasScope = items.length || sharedItems.length;
  if (!hasScope) text.push('', '本次没有需批准的适配项。');
  text.push('', chapter(4,'验收标准'), '');
  const allDeclined = hasScope && [...items,...sharedItems].every(item=>selected.get(item.id)?.decision==='NOT_IMPLEMENTED');
  if (numbered) text.push(`### 4.1 ${hasScope && !allDeclined ? '工程验收' : '评估交付'}`, '');
  if (allDeclined) text.push('已明确不实施，本次交付评估结果。');
  else if (proposal.acceptance) text.push(proposal.acceptance);
  else text.push(hasScope ? '逐项核对获批范围与实际行为，按约定保留验证依据。' : '核对评估范围、原始扫描记录和报告。');
  if (numbered) {
    for (const [index,[name,criterion,section]] of checks.entries()) {
      text.push('', `### 4.${index+2} ${cell(name)}（对应 ${section}）`, '', criterion);
    }
  } else if (checks.length) {
    text.push('', '| 验收项 | 通过条件 |', '| --- | --- |');
    for (const [name, criterion] of checks) text.push(`| ${cell(name)} | ${cell(criterion)} |`);
  }
  // Section ownership stays with the renderer, including for multiline model input.
  return text.map(part=>part.replace(/\n[ \t]{0,3}(#{1,6})[ \t]+([^\n]*)/g, '\n**$2**')).join('\n') + '\n';
}

export function renderDecisionSummary(proposal, repair, proposalHash) {
  if (proposal.formatVersion === SPEC_FORMAT_VERSION) return buildSpecView(proposal,repair).summary;
  if (proposal.formatVersion >= BASELINE_FORMAT_VERSION) return renderBaseline(proposal,repair);
  const compact = proposal.formatVersion === DECISION_FIRST_FORMAT_VERSION;
  const selected = new Map(recordedDecisions(repair)
    .filter(item => usesVersionedSpec(proposal) ? activeDecision(item, repair) : item.proposalSha256 === proposalHash)
    .map(item => [item.id, item]));
  const status = item => {
    const decision = selected.get(item.id) ?? selected.get(item.alternative?.id);
    if (!decision) return '待确认';
    const label = decision.decision === 'NOT_IMPLEMENTED' ? '未实施' : '已批准';
    if (compact) return `${label} ${cell(decision.id)}`;
    return `${label} ${cell(decision.id)}。实际答复 ${cell(decision.answer)}。来源 ${cell(decision.source)}`;
  };

  let text = '## 待决定事项\n';
  const rowCount = proposal.items.reduce((count, item) => count + item.rowIds.length, 0);
  text += proposal.items.length || proposal.sharedItems.length
    ? `\n${proposal.items.length} 组行方案 · ${proposal.sharedItems.length} 项共享修改 · ${rowCount} 条原始行\n`
    : '\n评估完成，无需实施批准。\n';
  for (const item of proposal.sharedItems) {
    text += `\n### 共享修改 ${cell(item.id)}\n\n${item.description}\n\n${status(item)}\n`;
  }
  const describeChoice = option => {
    const dependencies = option.requiresSharedItems ?? [];
    const suffix = dependencies.length ? ` 需获批的共享项：${dependencies.map(cell).join('、')}。` : '';
    return `${cell(option.id)}（${option.action}）。${cell(option.description)}${suffix}`;
  };
  for (const item of proposal.items) {
    text += `\n### ${cell(item.id)}\n\n原始行 ${item.rowIds.length} 条，独立代码位置 ${item.locationCount} 个。\n\n`;
    text += `- 推荐做法 ${describeChoice(item)}\n`;
    if (item.alternative) {
      const alternative = item.alternative;
      text += `- 备选做法 ${describeChoice(alternative)}\n`;
    }
    text += `\n${status(item)}\n`;
  }
  const narrative = proposal.narrative.trim();
  if (compact && /^## /u.test(narrative)) return text + `\n${narrative}\n`;
  return text + `\n## 验证安排与限制\n\n${narrative}\n`;
}

// A follow-up review shows outstanding choices, while the delivery file holds the baseline.
export function specReview(proposal, repair, hash) {
  if (proposal.formatVersion !== SPEC_FORMAT_VERSION) {
    return {decisionSummary:renderDecisionSummary(proposal,repair,hash),decisionOptions:specDecisionOptions(proposal,repair)};
  }
  const view = buildSpecView(proposal,repair);
  const shown = view.followUp ? view.summary : specHeading(proposal.context)+view.body;
  return {decisionSummary:view.summary,decisionOptions:view.options,reviewSha256:sha256(shown),
    reviewMarkdown:shown,followUp:view.followUp};
}

export function specTestSuggestions(state) {
  const proposal = state.specSource?.proposal;
  if (proposal?.formatVersion !== SPEC_FORMAT_VERSION) return [];
  const repair = state.progress.value.decisions.repair;
  const assessments = new Map(state.records.map(({value})=>[value?.id,value?.assessmentSource?.sha256]));
  const valid = item => item.assessmentSha256 === assessments.get(item.groupId)
    && item.rowIds.every(id=>state.canonical.has(id) && !state.reviewRowIds.has(id) && !state.canonical.get(id).decisionOutdated);
  return buildSpecView(proposal,repair).suggestions.filter(entry=>valid(entry.item))
    .map(({ title, notes, item }) => ({ title, notes, rowIds: item.rowIds }));
}

export async function readSpecSource(layout, repair, { allowPendingPublication = false } = {}) {
  const source = repair?.proposal;
  if (!source) return null;
  const file = path.resolve(layout.deliveryDirectory, source.record);
  const plan = path.resolve(source.plan);
  for (const target of [file, plan]) {
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink() || relativePathInside(layout.deliveryDirectory, target) === null
      || relativePathInside(await realpath(layout.deliveryDirectory), await realpath(target)) === null)
      throw new Error(`方案来源越界或不是普通文件：${target}`);
  }
  const bytes = await readFile(file);
  if (sha256(bytes) !== source.sha256) throw new Error('方案来源已变化，需要重新生成方案并核对批准');
  const proposal = JSON.parse(bytes.toString('utf8'));
  if (usesVersionedSpec(proposal) && ![ROW_DETAIL_FORMAT_VERSION,DECISION_FIRST_FORMAT_VERSION,BASELINE_FORMAT_VERSION,NUMBERED_FORMAT_VERSION,SPEC_FORMAT_VERSION].includes(proposal.formatVersion))
    throw new Error(`不支持的方案格式版本：${proposal.formatVersion}`);
  const decisions = recordedDecisions(repair);
  const approvedSnapshots = new Map();
  for (const item of decisions) {
    const carried = usesVersionedSpec(proposal) && activeDecision(item, repair);
    if (item.proposalSha256 !== source.sha256 && !carried) continue;
    const archived = path.resolve(item.plan);
    if (!approvedSnapshots.has(archived)) {
      if (relativePathInside(layout.deliveryDirectory,archived) === null
        || relativePathInside(await realpath(layout.deliveryDirectory),await realpath(archived)) === null)
        throw new Error('批准方案快照路径越界');
      approvedSnapshots.set(archived,{file:archived,hash:sha256(await readFile(archived))});
    }
    if (approvedSnapshots.get(archived).hash !== item.specSha256) throw new Error('批准方案快照已变化');
  }
  const current = await readFile(plan), expected = renderSpec(proposal, repair, source.sha256);
  if (proposal.formatVersion === SPEC_FORMAT_VERSION) {
    const pending = repair.pendingPublication;
    if (pending && !allowPendingPublication) throw new Error('方案 spec 未同步，请用原批准输入完成登记');
    if (current.toString('utf8') !== expected && pending?.beforeSha256 !== sha256(current))
      throw new Error(`方案 spec 已变化：${plan}`);
  } else if (current.toString('utf8') !== expected) {
    const pending = decisions.some(item => item.proposalSha256 === source.sha256 && item.specSha256 === sha256(current));
    if (!allowPendingPublication || !pending) throw new Error(`方案 spec 已变化或确认区未同步：${plan}`);
  }
  return { proposal, expected, source, snapshots: [{file,hash:sha256(bytes)}, {file:plan,hash:sha256(current)}, ...approvedSnapshots.values()] };
}
