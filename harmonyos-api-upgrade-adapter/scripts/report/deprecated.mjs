import { activeDecision } from '../shared/platform/assessment-source.mjs';
import { buildComparison } from './independent-verification.mjs';
import { deprecatedStates, labels, h, linkify, counts, countText, panel, narrativeFor,
  statusText, upgradeStatus, codeBlock, scanTable, scanCell, navigation } from './components.mjs';

const distinct = items => [...new Set(items.filter(Boolean))];
const outcome = row => row.result['处理结论'];
const modified = row => outcome(row) === 'MODIFIED';
const position = row => row.cells['Code Location'];
const scanState = project => ({ NOT_STARTED: '未开始扫描', SCAN_FAILED: '扫描失败', SCANNING: '扫描中' })[project.status] ?? '未取得扫描结果';
const pill = (value, tone = 'info') => `<span class="status-pill pill-${tone}">${h(value)}</span>`;
const info = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : '';
const table = (columns, rows) => `<div class="overview-table-wrap"><table class="project-table"><thead><tr>${columns.map(label =>
  `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row =>
  `<tr>${row.map((value,i) => `<td data-label="${columns[i]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const identifier = value => h(value).replace(/([.#])/g, '$1<wbr>');

export function migrationDecisions(project) {
  const { repair, runtime, baselineBuild } = project.progressSnapshot.value?.decisions ?? {};
  const explicit = decision => typeof decision?.answer === 'string' && decision.answer.trim()
    && decision.source && decision.source !== 'workflow-default';
  const records = [];
  if (explicit(baselineBuild)) records.push(['迁移前构建', baselineBuild.answer]);
  const index = new Map(project.rows.map(row => [row.rowId, row]));
  const covered = new Set();
  for (const [items, choice] of [[repair?.approvedItems, '已批准'], [repair?.declinedItems, '暂不修改']]) {
    for (const item of items ?? []) {
      if (!Array.isArray(item?.rowIds) || !explicit(item) && !explicit(repair)) continue;
      const rows = distinct(item.rowIds ?? []).filter(id => index.has(id) && activeDecision(item, repair, id)
        && !project.rowStates.get(id)?.decisionOutdated && !project.reviewRowIds.has(id)).map(id => index.get(id));
      if (!rows.length) continue;
      if (choice === '已批准') rows.forEach(row => covered.add(row.rowId));
      const action = typeof item.action === 'string' && item.action && !/^[A-Z_]+$/.test(item.action) ? item.action.replaceAll(' -> ', ' → ') : distinct(rows.map(apiName)).join('、');
      const done = rows.filter(modified).length;
      const result = done ? `已修改 ${done} 处` : '未实施';
      records.push([action, `${choice} ${rows.length} 处，${result}`]);
    }
  }
  if (explicit(repair) && !covered.size && !repair.approvedItems?.length && !repair.declinedItems?.length)
    records.push(['迁移方案', repair.answer]);
  if (covered.size && repair.sharedChanges) records.push(['共享修改', repair.sharedChanges]);
  if (explicit(runtime)) records.push(['真机验证', runtime.answer]);
  return { records, covered };
}

function apiName(row) {
  return row.evidence?.sdkEvidence?.qualifiedName || row.title.replace(/[：:]\s*API\s*废弃\s*$/, '') || row.cells['Api Definition'] || '名称待核实';
}

function groupsFor(project, index) {
  const byId = new Map(project.rows.map(row => [row.rowId, row]));
  return project.groups.map((group, n) => {
    const rows = group.rowIds.map(id => byId.get(id));
    const first = rows[0], sdk = first.evidence?.sdkEvidence;
    const replacement = distinct(rows.map(row => row.cells['Replacement API'] || row.evidence?.['Replacement API']
      || row.evidence?.sdkEvidence?.replacementApi)).join('、');
    const since = first.evidence?.['Deprecated Since'] || sdk?.deprecatedSince;
    const version = since ? (/^\d+$/.test(since) ? `API ${since}` : since) : group.version || '待核实';
    const url = rows.find(row => row.titleUrl)?.titleUrl;
    return { id: `${index}-${n}`, rows, changes: rows.filter(modified), name: apiName(first), version, url,
      replacement: replacement || (sdk && sdk.replacementApi === '' ? 'SDK 未指定' : '待核实'),
      summary: narrativeFor(project.input, group) ?? {} };
  });
}

function scanRow(project, row, index, decision) {
  const result = row.result, state = project.rowStates.get(row.rowId);
  const reason = state?.reason?.trim() || result['处理说明'];
  const brief = state?.reportSummary?.trim();
  const explanation = brief || state?.impact || result['业务影响'];
  const evidence = [
    info('业务影响', brief ? linkify(result['业务影响']) : ''),
    info('处理依据', explanation && reason !== explanation ? linkify(reason) : ''),
    info('兼容性说明', linkify(result['兼容性说明'])),
    info('声明与验证依据', linkify(result['验证证据']?.split('\n').filter(line =>
      !/^evidence[/\\].*receipt\.json\s+BUILD_|^复扫 scans[/\\].*findingCount/.test(line)).join('\n'))),
  ].join('');
  const detail = evidence ? `<details class="row-evidence"><summary>完整依据</summary><dl class="chg-meta">${evidence}</dl></details>` : '';
  const next = [result['后续事项'], ...row.gaps];
  if (modified(row) && !result['兼容性说明']?.trim()) next.push('补充最低版本和兼容处理依据。');
  if (modified(row) && !decision.covered.has(row.rowId)) next.push('请核对本处修改的批准范围。');
  return `<tr data-source="${h(project.projectKey)}" data-row-id="${h(row.rowId)}" id="scan-row-${index}-${row.logicalRow}" data-outcome="${labels[outcome(row)]}">
    <td><code>${h(position(row))}</code></td><td>${labels[outcome(row)]}</td><td>${linkify(explanation || reason)}${detail}</td><td>${linkify(distinct(next).join('\n') || '—')}</td></tr>`;
}

function scanEntry(project, group, index, decision) {
  const { id, rows, name, version, url, replacement, changes, summary } = group;
  const badges = Object.entries(counts(rows.map(outcome))).map(([state, n]) =>
    pill(`${labels[state]} ${n} 处`, state === 'MODIFIED' ? 'info' : state === 'NO_CHANGE' ? 'pass' : 'warn')).join('');
  const first = rows[0], sdk = first.evidence?.sdkEvidence;
  const declaration = sdk?.relativePath && sdk.line ? `${sdk.relativePath}:${sdk.line}` : first.sourceReference;
  const original = first.cells['Api Definition'];
  const compare = [['迁移前', summary.before], ['迁移方案', summary.after]].filter(([,value]) => value)
    .map(([label,value]) => `<div><strong>${label}</strong><p>${linkify(value)}</p></div>`).join('');
  const title = url ? `<a href="${h(url)}">${identifier(name)}</a>` : identifier(name);
  const link = changes.length ? `<a href="#change-${id}">查看本次迁移</a>` : '';
  return `<article class="result scan-entry" id="api-${id}"><details class="report-fold change-fold">
    <summary class="scan-columns hit-columns"><h4 class="scan-main">${title}</h4>${scanCell('废弃版本', h(version))}
    ${scanCell('推荐替代 API', identifier(replacement))}${scanCell('调用', rows.length + ' 处')}${scanCell('处理结果', `<span class="scan-badges">${badges}</span>`)}</summary>
    <div class="scan-body">${original ? `<p><code>${h(original)}</code></p>` : ''}
    <p class="caption">${declaration ? '声明来源　' + linkify(declaration) + '　' : ''}${link}</p>
    ${compare ? `<div class="scan-comparison">${compare}</div>` : ''}
    <div class="rows-table-scroll" role="region" tabindex="0" aria-label="${h(name)} 调用明细"><table class="rows-table">
      <colgroup><col style="width:26%"><col style="width:12%"><col style="width:44%"><col style="width:18%"></colgroup>
      <thead><tr><th>代码位置</th><th>处理结论</th><th>处理说明</th><th>后续事项</th></tr></thead>
      <tbody>${rows.map(row => scanRow(project,row,index,decision)).join('')}</tbody></table></div>
    </div></details></article>`;
}

function scanProject(project, index, groups, decision, multi) {
  const entries = groups.map(group => scanEntry(project, group, index, decision)).join('');
  const empty = project.statistics ? '本次初扫未发现废弃调用。' : scanState(project) + '，原始行数未知。' + h(project.scanFailure);
  const filter = '<label>处理状态 <select><option value="">全部</option>' + deprecatedStates.map(state =>
    `<option>${labels[state]}</option>`).join('') + '</select></label><span role="status"></span>';
  const body = entries ? scanTable(entries, ['废弃 API','废弃版本','推荐替代 API','调用','处理结果'],filter) : `<p>${empty}</p>`;
  const issues = distinct([...project.gaps, ...(project.input.nextSteps ?? [])]).filter(gap =>
    !/^(逐行判断尚有待办|逐行后续事项|原始扫描未取得|当前构建未通过核验|真机验证尚未完成|分组逐行判断缺失|评估待定)/.test(gap)
    && !/^[0-9a-f]{64}:\d+：/.test(gap) && gap !== project.migration?.rescan.details);
  const notices = issues.map(gap => `<li>${h(gap.replace(/[0-9a-f]{64}:(\d+)/g, '原表第 $1 条'))}</li>`).join('');
  return `<section class="scan-project" aria-labelledby="project-${index}"><h3 id="project-${index}"${multi ? '' : ' class="visually-hidden"'}>${h(project.projectKey)}</h3>
    ${body}${notices ? `<ul class="todo-list">${notices}</ul>` : ''}</section>`;
}

// changes 是逐行登记的真实差异。仅将可识别的位置和增删行呈现为代码，不推算上下文。
function changeCode(project, group, owners, index) {
  const files = new Map(), links = new Map(), shared = new Set(), notes = [];
  for (const row of group.changes) {
    const lines = project.rowStates.get(row.rowId)?.changes ?? row.result['变更文件']?.split('\n') ?? [];
    for (const change of lines.filter(Boolean)) {
      if (owners.has(change)) {
        if (owners.get(change) !== group.id) shared.add(owners.get(change));
        continue;
      }
      owners.set(change, group.id);
      const match = change.match(/^(.+?):(\d+)[：:]\s*([+-]) ?([^\r\n]*)$/);
      if (!match) { notes.push(change); continue; }
      const [, file, number, mark, value] = match;
      if (!files.has(file)) files.set(file, []);
      const line = { number, mark, value };
      files.get(file).push(line);
      links.set(line, `scan-row-${index}-${row.logicalRow}`);
    }
  }
  const blocks = [...files].map(([file, lines]) => `<p class="chg-path">${h(file)}</p>${codeBlock({lines},links)}`).join('');
  return (blocks ? `<details class="code-fold"><summary><b>修改内容</b>${files.size} 个文件<span class="code-fold-hint"></span></summary>${blocks}</details>` : '')
    + notes.map(note => `<p>${h(note)}</p>`).join('')
    + [...shared].map(id => `<a href="#change-${id}">查看共用改动</a>`).join('');
}

function changeCards(project, groups, index, multi) {
  const owners = new Map(), prefix = multi ? h(project.projectKey) + ' · ' : '';
  const cards = groups.filter(group => group.changes.length).map(group => {
    const { id, changes, name, summary } = group;
    const compatible = distinct(changes.map(row => row.result['兼容性说明']));
    const reason = summary.after || changes[0].result['处理说明'];
    const compatibility = compatible.length === 1 ? linkify(compatible[0]) : compatible.length
      ? `<details><summary>兼容处理 · ${compatible.length} 项</summary>${compatible.map(note => `<p>${linkify(note)}</p>`).join('')}</details>` : '';
    return `<article class="chg-card" id="change-${id}"><h3 class="chg-title">${prefix}${h(name)}　${pill('已修改 ' + changes.length + ' 处')}</h3>
      <p>${linkify(reason)}</p>${changeCode(project,group,owners,index)}
      <dl class="chg-meta">${info('兼容性', compatibility)}${info('核对结果', `<a href="#api-${id}">查看对应调用</a>　<a href="#verify-${index}">构建${statusText(project.migration.build)} · 复扫${project.migration.rescan.status}</a>`)}</dl></article>`;
  });
  const config = project.progressSnapshot.value?.configurationImplementation || project.input.configuration?.implementation;
  if (config && config !== '未登记配置实施事实') cards.unshift(`<p class="config-note"><strong>${prefix}工程配置</strong>　${h(config)}</p>`);
  return cards.join('');
}

function verification(project, index, multi, renderSummary, renderIssues) {
  if (!project.migration) return `<p>${h(project.projectKey)} · ${scanState(project)}，暂无验证结果。</p>`;
  const { builds, rescan, runtime, build } = project.migration;
  const problems = entry => {
    if (entry.status === 'PASS') return '';
    const issue = renderIssues(entry, true);
    return issue && build === 'PASS' ? `<details><summary>历史构建问题</summary>${issue}</details>` : issue;
  };
  const compile = buildComparison(project, builds, renderSummary, problems) || '<p>按用户选择跳过构建。</p>';
  const residuals = rescan.rows?.length ? table(['废弃 API','代码位置','残留类型','原因','后续建议'],
    rescan.rows.map(row => [row.title,row.location,row.kind,row.reason || '待核实',row.next].map(h))) : '';
  const section = (title, content) => `<section class="verify-block"><div class="subsec-heading"><h3>${title}</h3></div>${content}</section>`;
  const note = item => `<p>${indicator(item.status)}　${h(item.details)}　${item.links?.join(' · ') ?? ''}</p>`;
  const review = project.progressSnapshot.value?.verification?.staticNote;
  return `<div id="verify-${index}">${multi ? `<h3>${h(project.projectKey)}</h3>` : ''}
    ${review ? section('迁移语义复核',`<p>${h(review)}</p>`) : ''}
    ${section('编译构建',compile)}${section('废弃复扫',note(rescan) + residuals)}${section('真机验证',note(runtime))}</div>`;
}

const indicator = value => value === '未发现残留' ? pill(value,'pass')
  : ['未要求','未执行','NOT_RUN'].includes(value) ? pill(statusText(value),'neutral') : upgradeStatus(value);

function overview(projects, sections) {
  const available = projects.filter(p => p.statistics);
  const missing = projects.length - available.length;
  const rows = available.flatMap(p => p.rows);
  const totals = counts(rows.map(outcome));
  // 已修改、无需修改固定展示；其余四类仅在非零时出现，避免四个 0 占位。正文不再重复枚举各类数量。
  const styles = { MODIFIED: 'none', NO_CHANGE: 'advice', DECISION_REQUIRED: 'pending', EVIDENCE_GAP: 'pending', PENDING: 'pending', OUT_OF_SCOPE: 'advice' };
  const fixed = new Set(['MODIFIED', 'NO_CHANGE']);
  const cards = rows.length ? deprecatedStates.filter(key => fixed.has(key) || totals[key]).map(key =>
    `<div class="metric m-${totals[key] ? styles[key] : 'pending'}"><dt>${labels[key]}</dt><dd>${totals[key] ?? 0}<span class="metric-unit">处</span></dd></div>`).join('') : '';
  const lead = [];
  if (available.length) {
    const groupCount = available.reduce((n,p) => n + p.groups.length,0);
    lead.push(`${missing ? '已取得的扫描结果中' : '本次'}共发现 ${rows.length} 处废弃调用，按接口分为 ${groupCount} 组。`);
    if (projects.length === 1) {
      const { build, rescan, runtime } = available[0].migration;
      lead.push(`编译构建${statusText(build)}，复扫${rescan.status}。${runtime.gap ? '真机验证' + statusText(runtime.status) + '。' : runtime.details || '真机验证' + statusText(runtime.status) + '。'}`);
    }
  }
  if (missing) lead.push(`${missing} 个工程尚无扫描结果，原始行数未知。`);
  const summary = projects.map(p => {
    const { target, oldTarget, compatible } = p.versionDisplay ?? {};
    const version = oldTarget && oldTarget !== target ? `${oldTarget} → ${target || '未知'}` : target || '未知';
    const sdk = p.scanMetadata?.versionResolution?.scanToSdkVersion || p.progressSnapshot.value?.versions?.to;
    const results = p.migration ? [p.migration.build, p.migration.rescan.status, p.migration.runtime.status].map(indicator)
      : [h(scanState(p)), '—', '—'];
    return [`<div><strong>${h(p.projectKey)}</strong>${p.product && p.product !== 'default' ? `<p class="caption">产品　${h(p.product)}</p>` : ''}</div>`,
      h(sdk || '未知'), h(version), h(compatible || '未知'), ...results];
  });
  const ranges = projects.map(p => {
    const stats = p.statistics;
    const details = stats ? `${p.rows.length} 处调用 · ${stats.codeLocationCount} 个代码位置 · ${stats.physicalFileCount == null ? '文件数未知' : stats.physicalFileCount + ' 个文件'}`
      + (projects.length > 1 ? ' · ' + h(countText(p.rows.map(outcome))) : '') : scanState(p);
    const scope = projects.length > 1 || p.scanDirectory !== p.projectKey ? h(p.scanDirectory) + ' · ' : '';
    return `<p class="metrics-caption">扫描范围　${scope}${details}</p>`;
  }).join('');
  const guide = sections.map(([id, title, , note]) => `<li><a href="#${id}">${title}</a><span>${note}</span></li>`).join('');
  return panel('projects-title','迁移总览',`<p class="overview-lead">${h(lead.join(''))}</p>`
    + table(['工程','扫描目标 SDK','target 版本','最低兼容版本','编译构建','废弃复扫','真机验证'],summary)
    + ranges + (cards ? `<dl class="metrics">${cards}</dl>` : '')
    + `<nav class="overview-guide" aria-label="后续章节指引"><h3>阅读指引</h3><ul>${guide}</ul></nav>`);
}

export function renderMigration(projects, title, header, renderSummary, renderIssues) {
  const multi = projects.length > 1;
  const choices = [], changes = [], scans = [], files = [];
  for (const [index, project] of projects.entries()) {
    const groups = groupsFor(project, index), decision = project.migration?.decisions ?? { records: [] };
    const prefix = multi ? h(project.projectKey) + ' · ' : '';
    choices.push(...decision.records.map(([name,answer]) => [prefix + h(name), h(answer)]));
    changes.push(changeCards(project,groups,index,multi));
    scans.push(scanProject(project,index,groups,decision,multi));
    const links = distinct([...project.links, ...(project.scanEvidence?.links ?? []), ...(project.migration?.rescan.links ?? [])]);
    if (links.length) files.push(`<h3>${prefix}相关文件</h3><ul class="todo-list">${links.map(item => `<li>${item}</li>`).join('')}</ul>`);
  }
  const appendix = `<div class="overview-notes-grid"><div class="overview-card"><h3>统计口径</h3>
    <p>初扫原表每条记录计一处，重复记录分别保留。代码位置和物理文件分别去重，同一改动只展示一次。</p>
    <p>复扫按当前命中统计。保留低版本回退需有兼容依据。构建、复扫和真机功能验证分别判定。</p></div>
    ${files.length ? `<div class="overview-card">${files.join('')}</div>` : ''}</div>`;
  const verificationBody = projects.map((p,i) => verification(p,i,multi,renderSummary,renderIssues)).join('');
  const sections = [
    ['decisions-title','用户确认记录', choices.length ? table(['确认事项','用户选择与执行情况'], choices) : '', '查看迁移范围和验证安排'],
    ['changes-title','本次迁移', changes.join(''), '查看代码改动和兼容处理'],
    ['scan-title','废弃 API 扫描', scans.join(''), '按接口核对替代方案、调用位置和后续事项'],
    ['verification-title','验证结果', verificationBody, '核对构建回执、复扫残留和真机验证'],
    ['appendix-title','附录', appendix, '查看统计口径与相关文件'],
  ].filter(([, , body]) => body);
  const nav = navigation(title, [['projects-title','迁移总览'], ...sections]);
  return `<div class="page-shell">${nav}<main class="report migration">${header}` + overview(projects,sections)
    + sections.map(([id,label,body]) => panel(id,label,body, id === 'changes-title' && projects.some(p => p.rows.some(modified))
      ? '<b class="lg-del">红色</b>为改动前，<b class="lg-add">绿色</b>为改动后' : '')).join('');
}
