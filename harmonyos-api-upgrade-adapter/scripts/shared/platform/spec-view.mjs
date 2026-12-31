import { activeDecision } from './assessment-source.mjs';

const line = value => String(value).replace(/[\r\n]+/g,' ');
const dependencies = option => option.requiresSharedItems ?? [];
const choices = item => [item,item.alternative].filter(Boolean);
function suggestions(option) {
  const notes = option.testSuggestions ?? (option.acceptance ? [option.acceptance] : []);
  return [...new Set(notes.map(note=>line(note).trim()))];
}

function decisionMap(repair) {
  const entries = ['approvedItems','approvedSharedItems','declinedItems','declinedSharedItems']
    .flatMap(key=>repair[key] ?? []).filter(entry=>activeDecision(entry,repair));
  return new Map(entries.map(entry=>[entry.id,entry]));
}

function describeOption(option) {
  const {id,action,description,expected,acceptance,requiresSharedItems,implementations} = option;
  return {id,action,description,expected,acceptance,requiresSharedItems,
    testSuggestions:suggestions(option),
    implementations:implementations?.map(({title,description,rowIds})=>({title,description,rowCount:rowIds.length}))};
}

// Determine ownership across the whole proposal. A reused switch stays independent
// even when only one of its consumers is currently in the delivery file.
function inlineOwners(items, shared) {
  const owners = new Map();
  for (const item of items) for (const option of choices(item)) {
    for (const id of dependencies(option)) owners.set(id,owners.has(id) ? null : option.id);
  }
  for (const config of shared) if (config.standalone) owners.delete(config.id);
  return owners;
}

function layout(entries, configs, owners) {
  const visible = new Set(entries.flatMap(entry=>entry.options.map(option=>option.id)));
  const included = new Set(configs.map(config=>config.id));
  const separate = configs.filter(config=>!visible.has(owners.get(config.id)));
  const sections = new Map(separate.map((config,index)=>[config.id,`3.${index+1}`]));
  const groups = new Map();
  for (const entry of entries) {
    const key = entry.item.groupId;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(entry);
  }
  const rows = [...groups.values()].flatMap((group,index)=>{
    const section = `3.${separate.length+index+1}`;
    return group.map((entry,position)=>{
      const number = group.length === 1 ? section : `${section}.${position+1}`;
      for (const option of entry.options) for (const id of dependencies(option)) {
        if (included.has(id) && owners.get(id) === option.id) sections.set(id,number);
      }
      return {...entry,section,number,first:position===0};
    });
  });
  return {rows,separate,sections,configs};
}

function decisionOptions(view) {
  return {
    items:view.rows.map(({item,options,number})=>({
      id:item.id,section:number,rowCount:item.rowIds.length,locationCount:item.locationCount,
      changeTitle:item.changeTitle,changeId:item.changeId,decisionScope:item.decisionScope,impact:item.impact,
      ...(options.includes(item) ? {recommended:describeOption(item)} : {}),
      ...(options.includes(item.alternative) ? {alternative:describeOption(item.alternative)} : {}),
    })),
    sharedItems:view.configs.map(config=>({...config,section:view.sections.get(config.id)})),
  };
}

function overview(proposal,view,full) {
  const {context} = proposal;
  const count = view.rows.reduce((sum,{item})=>sum+item.rowIds.length,0);
  const names = [...new Set([...view.separate.map(config=>config.title),
    ...view.rows.map(({item})=>item.decisionScope || item.acceptanceTitle || item.changeTitle)])];
  const summary = full && proposal.summary ? proposal.summary : `${context.project} 本次适配涉及${names.map(name=>'「'+line(name)+'」').join('、')}。`;
  const text = ['## 1 需求概述','',summary,'',
    `本次规格包含 ${view.rows.length} 项变更方案和 ${view.configs.length} 项共享修改，覆盖 ${count} 条扫描记录。`,
    '','## 2 升级范围与约束','',
    `- 工程：${line(context.project)}${context.product ? '，产品 '+line(context.product) : ''}`,
    `- 原配置目标版本：${line(context.oldTarget || '待核实')}`,
    `- 原包实测目标版本：${line(context.packageTarget || '待核实')}`,
    `- ${full ? '目标版本' : '评估目标版本'}：${line(context.target || '待确定')}`,
    `- 最低兼容版本：${line(context.compatible || '待核实')}`];
  if (context.scanFrom) {
    const source = {target:'原 target',compatible:'最低兼容版本',explicit:'指定起点'}[context.scanFromSource];
    text.push(`- 扫描起点：${line(context.scanFrom)}${source ? '（来自'+source+'）' : ''}`);
  }
  if (full && proposal.constraints) text.push('',proposal.constraints.trim());
  return text;
}

function renderView(proposal,view,configById,{candidate,full,followUp=false}) {
  const text = overview(proposal,view,full);
  if (followUp) text.unshift('# 补充确认事项','');
  text.push('','## 3 适配方案');
  const checks = [], tests = [];
  const checkConfig = config => {
    if (config.acceptance) checks.push({config,number:view.sections.get(config.id)});
  };
  for (const config of view.separate) {
    const suffix = candidate ? ' · 待确认' : '';
    text.push('',`### ${view.sections.get(config.id)} ${line(config.title)}${suffix}`,'',config.description);
    checkConfig(config);
  }
  for (const {item,first,number,section,options} of view.rows) {
    if (first) {
      const code = item.changeId ? `（${line(item.changeId)}）` : '';
      text.push('',`### ${section} ${line(item.changeTitle)}${code}`);
    }
    if (section!==number) text.push('',`#### ${number} ${line(item.decisionScope || item.acceptanceTitle || '独立范围')}`);
    else if (item.decisionScope) text.push('','**适用范围**　'+line(item.decisionScope));
    const distinct = item.rowIds.length === item.locationCount;
    text.push('',distinct ? `涉及 ${item.locationCount} 处调用。` : `原始行 ${item.rowIds.length} 条，独立代码位置 ${item.locationCount} 个。`);
    if (item.impact) text.push('','**变更影响**　'+item.impact);
    if (!options.length) text.push('','所需配置不可用，可暂缓或明确不实施。');
    for (const option of options) {
      const action = option.action==='ACCEPT_NEW_BEHAVIOR' ? '接受新行为' : '实施修改';
      const label = option===item ? '推荐做法' : '备选做法';
      const heading = candidate ? label+' · '+action : action;
      text.push('',`**${heading}**　${option.description}`);
      if (option.implementations) {
        text.push('');
        for (const part of option.implementations)
          text.push(`- **${line(part.title)}（${part.rowIds.length} ${distinct?'处':'条'}）**　${line(part.description)}`);
      }
      for (const id of dependencies(option)) {
        const config = configById.get(id);
        const ref = view.sections.get(id);
        if (ref===number) {
          const title = candidate ? '需同时授权的配置' : '配置';
          const detail = config.description.trim() === option.description.trim() ? '' : '　'+config.description;
          text.push('',`**${title} · ${line(config.title)}**${detail}`);
          checkConfig(config);
        } else {
          const note = ref ? `（见 ${ref}）` : '（已生效）';
          text.push('','**共享依赖**　'+line(config.title)+note);
        }
      }
      if (option.expected) text.push('','**预期结果**　'+option.expected);
      const notes = suggestions(option);
      if (notes.length) {
        const title = item.acceptanceTitle || item.decisionScope || item.changeTitle;
        tests.push({item,number,title:line(title)+(options.length>1 ? `（${label}）` : ''),notes});
      }
    }
    if (candidate) text.push('','**待确认**');
  }
  const engineering = proposal.acceptance || '核对工程配置与适配范围，检查修改引入的编译问题。';
  text.push('','## 4 工程验收标准','','### 4.1 工程检查','',engineering);
  for (const [index,{config,number}] of checks.entries())
    text.push('',`### 4.${index+2} ${line(config.title)}（对应 ${number}）`,'',config.acceptance);
  text.push('','## 5 测试建议','');
  if (!tests.length) text.push('本次范围没有单独的行为回归建议。');
  else text.push('以下场景供回归测试使用。实际执行情况见报告的“独立验证”。');
  for (const [index,{title,number,notes}] of tests.entries()) {
    text.push('',`### 5.${index+1} ${title}（对应 ${number}）`,'');
    for (const note of notes) text.push('- '+line(note));
  }
  return {body:text.join('\n')+'\n',tests};
}

export function buildSpecView(proposal,repair={}) {
  const selected = decisionMap(repair);
  const items = [...proposal.items,...(proposal.retained ?? [])];
  const configs = proposal.sharedItems.map((config,index)=>({...config,title:config.title || `共享修改 ${index+1}`}));
  const configById = new Map(configs.map(config=>[config.id,config]));
  const owners = inlineOwners(items,configs);
  const approved = id => selected.has(id) && selected.get(id).decision!=='NOT_IMPLEMENTED';
  const pending = [], effective = [];
  for (const item of items) {
    const options = choices(item);
    const choice = options.find(option=>approved(option.id));
    if (choice && dependencies(choice).every(approved)) effective.push({item,options:[choice]});
    else if (!options.some(option=>selected.has(option.id))) {
      pending.push({item,options:options.filter(option=>dependencies(option).every(id=>selected.get(id)?.decision!=='NOT_IMPLEMENTED'))});
    }
  }
  const review = layout(pending,configs.filter(config=>!selected.has(config.id)),owners);
  const active = layout(effective,configs.filter(config=>approved(config.id)),owners);
  const options = decisionOptions(review);
  const hasReview = review.rows.length+review.configs.length>0;
  const full = view => view.rows.length===items.length && view.configs.length===configs.length
    && view.rows.every(({item,options})=>options.includes(item));
  const followUp = hasReview && selected.size>0;
  const candidate = hasReview ? renderView(proposal,review,configById,{candidate:true,full:full(review),followUp}) : null;
  if (hasReview && !followUp) return {body:candidate.body,summary:candidate.body,options,suggestions:[],followUp};
  const baseline = active.rows.length || active.configs.length
    ? renderView(proposal,active,configById,{candidate:false,full:full(active)})
    : {body:assessmentOnly(proposal,items),tests:[]};
  return {body:baseline.body,summary:candidate?.body ?? baseline.body,options,suggestions:baseline.tests,followUp};
}

function assessmentOnly(proposal,items) {
  const {context,summary,sharedItems} = proposal;
  const scope = !items.length && !sharedItems.length && summary
    ? summary : `${line(context.project)} 的目标版本行为变更评估。`;
  return ['## 1 评估范围','',scope,'','## 2 评估结论','',
    '当前仅交付评估结果，逐行结论见结果表与报告。',''].join('\n');
}
