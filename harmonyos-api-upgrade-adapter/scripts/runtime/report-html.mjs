import { shareable } from '../shared/io/sensitive.mjs';
import { heroIntro, heroStyles } from '../report/hero.mjs';
import { runtimeRowStatuses } from '../shared/platform/runtime-verdict.mjs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inside, readJson } from './io.mjs';
import { requireValue, rowKey } from './contracts.mjs';
import { CASE_FORMAT, caseFile } from './runs.mjs';
import { displayUpgradeAssessment } from '../shared/format/upgrade-results.mjs';

const templatePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates', 'upgrade-test-report.html');
const h = value => String(value ?? '未记录').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const value = item => item === undefined ? '未记录' : typeof item === 'string' ? item : JSON.stringify(item);
const code = item => `<code>${h(value(item))}</code>`;
const labels = { PASS: '通过', FAIL: '失败', UNVERIFIED: '未验证', NOT_REQUIRED: '不适用', COMPLETE: '完整实测', PARTIAL: '部分实测', NOT_RUN: '未执行',
  SAME: '一致', FIXED: '修改前失败、修改后通过', ALLOWED_CHANGE: '获批差异', EXPECTED_CHANGE: '符合预期变化', UNEXPECTED_CHANGE: '非预期变化', REGRESSION: '回归', BOTH_FAIL: '两阶段均失败', SEE_ASSERTIONS: '见实际断言' };
const badge = status => `<span class="state" data-tone="${['PASS', 'SAME', 'EXPECTED_CHANGE'].includes(status) ? 'success' : ['FAIL', 'UNEXPECTED_CHANGE'].includes(status) ? 'error' : ['UNVERIFIED', 'PARTIAL'].includes(status) ? 'warning' : 'neutral'}">${h(labels[status] ?? status)}</span>`;
const facts = pairs => `<dl class="detail-grid">${pairs.map(([label, text]) => `<div><dt>${h(label)}</dt><dd>${code(text)}</dd></div>`).join('')}</dl>`;
const details = (title, content) => `<details><summary>${h(title)}</summary><div class="detail-body">${content}</div></details>`;
const panel = (id, title, content, caption = '') => `<section class="panel" aria-labelledby="${id}"><div class="section-heading"><h2 id="${id}">${h(title)}</h2><span class="caption">${h(caption)}</span></div>${content}</section>`;
const phaseLabel = phase => phase === 'before' ? '修改前' : '修改后';

async function renderDiagnostics(issues, resource) {
  const categories = { TEST_SCRIPT: '定位或脚本', PRODUCT: '产品行为', ENVIRONMENT: '设备环境',
    TOOL: '工具或回执', UNCLASSIFIED: '待复核' };
  const items = await Promise.all(issues.map(async item => {
    const location = [item.phase && phaseLabel(item.phase), item.caseId, item.branchId, item.stepId, item.assertionId].filter(Boolean);
    return `<li><strong>${h(location.join(' / ') || '整轮运行')} · ${h(item.reasonCode)}</strong>
      ${h(item.reason ?? '')}<p class="caption">${h([categories[item.category], item.stage, item.suggestion].filter(Boolean).join(' · '))}
      ${item.evidence ? ' · ' + await resource(item.evidence, '原始回执与现场') : ''}</p></li>`;
  }));
  return items.length ? `<ul class="todo-list">${items.join('')}</ul>` : '';
}

function renderResource({ target, exists, url }, label, image) {
  if (!exists) return `<span class="caption">${h(label)}：未生成或已缺失</span>`;
  if (url === null) return `<span class="caption">${h(label)}：${h(target)}（跨盘路径）</span>`;
  return image ? `<figure><figcaption class="caption">${h(label)}</figcaption><a class="evidence-link" href="${h(url)}" aria-label="查看原图 · ${h(label)}"><img class="evidence-image" loading="lazy" src="${h(url)}" alt="${h(label)}"><span>查看原图</span></a></figure>`
    : `<a href="${h(url)}">${h(label)}</a>`;
}

function screenshotComparison(id, row, captures) {
  const byCapture = phase => new Map(captures
    .filter(entry => entry.phase === phase && entry.file.url !== null)
    .map(entry => [JSON.stringify([entry.capture.caseId, entry.capture.captureId, entry.capture.branchId ?? null]), entry]));
  const after = byCapture('after');
  const pairs = [];
  for (const [key, before] of byCapture('before')) {
    const match = after.get(key);
    if (!match) continue;
    const { caseId, branchId, captureId } = before.capture;
    const captureLabel = `用例 ${caseId}${branchId ? ` / 分支 ${branchId}` : ''} / 采集点 ${captureId}`;
    const images = [before, match].map(entry => `<div>${renderResource(entry.file, phaseLabel(entry.phase), true)}</div>`).join('');
    pairs.push(`<div class="comparison-pair"><h4>${h(captureLabel)}</h4><div class="comparison-images">${images}</div></div>`);
  }
  if (!pairs.length) return '';
  return `<button class="comparison-trigger" type="button" popovertarget="${id}" aria-haspopup="dialog">查看截图对比</button>
    <dialog class="comparison-popup" id="${id}" popover="auto" aria-labelledby="${id}-title">
      <header class="comparison-popup-header"><div><h3 id="${id}-title">修改前后截图对比</h3><p class="caption">${h(row.sourceId)} · 逻辑行 ${h(row.logicalRow)}</p></div>
      <button class="comparison-close" type="button" popovertarget="${id}" popovertargetaction="hide" autofocus>关闭</button></header>
      <div class="comparison-popup-body">${pairs.join('')}</div>
    </dialog>`;
}

export function reportResourceUrl(reportDirectory, target, platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const relative = api.relative(api.resolve(reportDirectory), api.resolve(target));
  if (api.isAbsolute(relative)) return null;
  return relative.split(api.sep).map(part => encodeURIComponent(part).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())).join('/');
}

// 只投影 auditRun 已核对的事实；不执行测试，也不重新计算业务断言。
// A path in the comparison evidence can suggest a review candidate, never attribution.
export function differenceCandidates(item,source) {
  if (item.difference!=='UNEXPECTED_CHANGE' || !source || !item.rowRefs.some(ref=>ref.sourceId===source.sourceId)) return [];
  const rows=source.rows.map(row=>({row,location:row.codeLocation?.replaceAll('\\','/').match(/^(.+\.(?:ets|ts|cpp|kt)):(\d+)(?::\d+)?$/)}));
  const matches=new Set();
  for (const [,file,start,end] of (item.reason ?? '').replaceAll('\\','/').matchAll(/([\w./-]+\.(?:ets|ts|cpp|kt)):(\d+)(?:[-–](\d+))?/g)) {
    const paths=new Set(rows.flatMap(({location:l})=>l && (l[1]===file || l[1].endsWith('/'+file)) ? [l[1]] : []));
    if (paths.size!==1) continue;
    for (const {row,location:l} of rows) if (l && paths.has(l[1]) && +l[2]>=+start && +l[2]<=+(end??start)
      && !item.rowRefs.some(ref=>ref.sourceId===source.sourceId && ref.rowId===row.rowId)) matches.add(row);
  }
  return [...matches];
}

export async function renderTestReport(root, summary, reportDirectory = root, task) {
  const phases = summary.mode === 'COMPARE' ? ['before', 'after'] : ['after'];
  const contexts = new Map();
  function context(directory) {
    if (contexts.has(directory)) return contexts.get(directory);
    async function resolveResource(relative) {
      const target = await inside(directory, relative);
      const exists = await stat(target).then(info => info.isFile()).catch(error => {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
        throw error;
      });
      return { target, exists, url: exists ? reportResourceUrl(reportDirectory, target) : null };
    }
    const resource = async (relative, label, image = false) => renderResource(await resolveResource(relative), label, image);
    const result = { resource, resolveResource };
    contexts.set(directory, result);
    return result;
  }
  const readContext = new Map();
  function readRun(directory) {
    if (!readContext.has(directory)) readContext.set(directory, Promise.all([
      inside(directory, path.join('inputs', 'plan.json')).then(readJson),
      inside(directory, 'manifest.json').then(readJson),
      inside(directory, 'execution.json').then(readJson).catch(error => { if (error.code === 'ENOENT') return null; throw error; }),
    ]).then(([plan, manifest, execution]) => ({ ...context(directory), plan, manifest, execution })));
    return readContext.get(directory);
  }
  const [template, { plan, manifest, execution, resource, resolveResource }] = await Promise.all([
    readFile(templatePath, 'utf8'), readRun(root),
  ]);
  const total = summary.sources.reduce((n, source) => n + source.totalRows, 0);
  const planned = summary.rows.filter(row => row.cases.length > 0).length;
  const executed = summary.rows.filter(row => phases.some(phase => row[phase]?.assertions.some(assertion =>
    ['PASS', 'FAIL'].includes(assertion.status)))).length;
  const failed = summary.rows.filter(row => phases.some(phase => ['functional', 'visual'].some(kind => row[phase]?.[kind] === 'FAIL'))).length;
  const unverified = summary.rows.filter(row => phases.some(phase => ['functional', 'visual'].some(kind => row[phase]?.[kind] === 'UNVERIFIED'))).length;
  const unclassified = plan.sources.flatMap(source => source.rows.map(row => ({ sourceId: source.sourceId, rowId: row.rowId })))
    .filter(ref => !(plan.spec.classifications ?? []).some(item => item.category !== '待分类' && item.rowRefs.some(r => r.sourceId === ref.sourceId && r.rowId === ref.rowId))).length;
  const pageFailed = (summary.pageComparisons ?? []).some(item => item.difference === 'UNEXPECTED_CHANGE');
  const pageUnverified = (summary.pageComparisons ?? []).some(item => item.difference === 'UNVERIFIED');
  const elapsedMs = Date.parse(execution?.finishedAt) - Date.parse(execution?.startedAt);
  const progress = summary.executionProgress;
  const allBranchesBlocked = progress?.blockedBranches > 0 && !progress.completedBranches;
  const verdict = task ? summary.acceptance.status
    : failed || pageFailed ? 'FAIL' : summary.executionStatus === 'BLOCKED' || allBranchesBlocked ? 'BLOCKED'
    : !summary.counts.selected || !executed ? 'NOT_RUN'
    : summary.problems.length || summary.counts.complete !== summary.counts.selected || unverified || pageUnverified ||
      summary.mode === 'COMPARE' && summary.counts.compared !== summary.counts.selected ? 'UNVERIFIED' : 'PASS';
  const [overall,tone] = {PASS:['通过','success'],FAIL:['存在失败','error'],BLOCKED:['受阻','warning'],
    NOT_RUN:['未执行','neutral'],UNVERIFIED:['部分完成','warning']}[verdict];
  const acceptance = summary.acceptance;
  let body = `<div class="template-note"><strong>HarmonyOS · API 适配</strong><span>${task ? `工程 ${h(task.projectKey)} · 验收汇总` : `运行 ${h(summary.runId)} · ${h(manifest.createdAt ?? '时间未记录')}`}</span></div>
    <header class="hero">${heroIntro('API 行为适配测试报告',overall,tone,`
    <dl class="hero-meta"><div><dt>测试方式</dt><dd>${summary.mode === 'COMPARE' ? '前后对比' : '仅修改后验证'}</dd></div><div><dt>设备</dt><dd>${h(summary.device.serial)}</dd></div><div><dt>系统 API</dt><dd>${h(summary.device.api)}</dd></div></dl>
    ${progress ? `<p hidden>执行 ${h(summary.executionStatus)}${elapsedMs >= 0 ? ` · 正式运行耗时 ${(elapsedMs / 1000).toFixed(1)} 秒` : ''} · 用例已尝试 ${progress.attemptedCases}/${progress.plannedCases}${progress.plannedBranches ? ` · 分支完成 ${progress.completedBranches}/${progress.plannedBranches}，受阻 ${progress.blockedBranches}` : ''}${summary.mode === 'COMPARE' ? ` · ${summary.counts.compared} 行完成对比` : ''}</p>` : ''}
    ${summary.comparisonBasis ? `<p class="comparison-basis">${h(summary.comparisonBasis.reason)}</p>` : ''}
    ${task?.usageHtml ?? ''}`)}
    <div class="hero-results">
    ${acceptance ? `<div class="acceptance"><h2>行级验收 <span class="caption">选中 ${h(acceptance.selected)} 行</span>${acceptance.selected ? ' · 通过比例 ' + (acceptance.passed * 100 / acceptance.selected).toFixed(1) + '%' : ''}</h2><dl class="acceptance-counts">
      ${[['通过', acceptance.passed, 'success'], ['失败', acceptance.failed, 'error'], ['未验证', acceptance.unverified, 'warning']]
        .map(([label, count, status]) => `<div><dt>${label}</dt><dd data-tone="${status}">${h(count)}</dd></div>`).join('')}</dl></div>` : ''}
    ${summary.scope ? `<p class="scope"><span>原授权 ${summary.scope.authorized} 行</span><span>纳入计划 ${summary.scope.planned} 行</span><span>具备执行条件 ${summary.scope.executable ?? '未知'} 行</span><span>实际执行 ${summary.scope.executed} 行</span><span>范围外 ${summary.scope.outside} 行</span></p>` : ''}
    <dl class="metrics">${[['选中行', summary.counts.selected], ['完整实测', summary.counts.complete], ['修改后功能通过', summary.counts.afterPassed], ['修改后功能失败', summary.counts.afterFailed]]
      .map(([label, count]) => `<div class="metric"><dt>${label}</dt><dd>${h(count)}</dd></div>`).join('')}</dl>
    <div class="supplement" hidden><span>原始逻辑行 ${total}</span><span>已规划行 ${planned}（至少一个用例）</span><span>功能用例覆盖 ${summary.counts.functionalPlanned ?? '未记录'}</span><span>已取证行 ${executed}（至少一个有效断言）</span><span>视觉已验证 ${summary.counts.visuallyVerified ?? '未获取'}</span>
    ${summary.mode === 'COMPARE' ? `<span>具备对比条件 ${summary.counts.comparable} / 已完成有效对比 ${summary.counts.compared}</span>` : ''}</div></div></header>
    <nav class="report-nav" aria-label="报告目录">
      <a href="#results-title">测试结果</a><a href="#page-comparison-title">页面前后对比</a><a href="#coverage-title">覆盖与未完成项</a>${task ? '<a href="#history-title">运行记录</a>' : ''}<a href="#next-title">待办与交付</a>
    </nav>`;
  const renderedRows = await Promise.all(summary.rows.map(async (row, index) => {
    const source = task?.rowEvidence.get(rowKey(row));
    const evidence = source ? await readRun(source.root) : { plan, manifest, execution, resource, resolveResource };
    const { plan: rowPlan, manifest: rowManifest, execution: rowExecution } = evidence;
    const issues = (source?.audit.issues ?? summary.issues ?? [])
      .filter(item => item.rowRefs?.some(ref => rowKey(ref) === rowKey(row)));
    const diagnostics = await renderDiagnostics(issues, evidence.resource);
    const assertions = phases.flatMap(phase => (row[phase]?.assertions ?? []).map(assertion => `<tr data-phase="${phase}"><td>${phaseLabel(phase)} / ${h(assertion.caseId)} / ${h(assertion.assertionId)}<br>${h(assertion.kind)}</td><td>${code(assertion.expected)}</td><td>${code(assertion.actual)}</td><td>${badge(assertion.status)}<br>${h(assertion.reason)}</td></tr>`)).join('');
    const cases = await Promise.all(row.cases.map(async id => {
      const c = rowPlan.cases.cases.find(item => item.id === id);
      const points = rowPlan.spec.points.filter(point => row.pointIds.includes(point.id) &&
        c.assertions.some(a => a.pointId === point.id && a.rowRefs.some(ref => ref.sourceId === row.sourceId && ref.rowId === row.rowId)));
      const routes = rowPlan.routeMap.routes.filter(route => points.some(point => point.routeId === route.id));
      const rowPhases = source?.audit.phases ?? summary.phases;
      return details(`用例 ${id} · 前置条件与操作`, facts([
        ['前置条件 / 数据复位', c.preconditions], ['操作步骤', c.steps], ['本行路线与源码依据', routes],
        ['用例与预期来源', points],
        ['实际前置数据核对', Object.fromEntries(phases.map(phase => [phase, rowPhases[phase]?.[id]?.dataVerified ?? false]))],
        ...(c.branches ? [['冻结分支与导航锚点', c.branches], ['逐分支执行/复位结果', Object.fromEntries(phases.map(phase => [phase, rowPhases[phase]?.[id]?.branches ?? {}]))]] : []),
      ]) + `<p>${await evidence.resource(caseFile(id, rowManifest.caseFormat), rowManifest.caseFormat === CASE_FORMAT ? '冻结操作清单' : '历史脚本快照')}</p>`);
    }));
    const captures = await Promise.all(phases.flatMap(phase => (row[phase]?.screenshots ?? []).map(async capture =>
      ({ phase, capture, file: await evidence.resolveResource(capture.screenshot) }))));
    const pictures = await Promise.all(captures.map(async ({ phase, capture: cp, file }) =>
      `<div>${renderResource(file, `${phaseLabel(phase)} / ${cp.caseId} / ${cp.captureId}`, true)}<p class="caption">采集时间 ${h(cp.time ?? '未记录')} · ${cp.layoutTree ? await evidence.resource(cp.layoutTree, '实际布局树') : '布局树未记录'}</p>${facts([['图片 / 布局身份', { screenshotSha256: cp.screenshotSha256, layoutSha256: cp.layoutSha256 }]])}</div>`));
    const logs = await Promise.all(phases.flatMap(phase => row.cases.map(async id => {
      const entry = rowExecution?.phases?.[phase]?.cases?.[id];
      return entry?.directory ? evidence.resource(path.join(entry.directory, 'result.json'), `${phaseLabel(phase)} / ${id} 执行回执`) : '';
    })));
    const assessment = displayUpgradeAssessment(row.category, { preserveOutOfScope: true });
    return `<article class="result" id="row-${index + 1}"><div class="result-heading"><div class="result-copy"><h3>${h(row.ruleId || '未提供规则')}</h3><p class="path">${h(row.codeLocation)}</p><p class="summary-text">${h(row.sourceId)} · 逻辑行 ${row.logicalRow} · ${h(assessment)}${row.gaps.length ? ' · ' + h(row.gaps.join('；')) : ''}</p>${source ? `<p class="caption">证据 ${await evidence.resource('audit.json', source.audit.runId)}</p>` : ''}</div>${badge(task?.rowStatuses.get(rowKey(row)) ?? row.coverage)}</div>
      <dl class="phase-grid">${phases.map(phase => `<div class="phase" data-phase="${phase}"><dt>${phaseLabel(phase)}</dt><dd><span>功能 ${badge(row[phase].functional)}</span><span>视觉 ${badge(row[phase].visual)}</span></dd></div>`).join('')}</dl>
      <p>修改后功能断言 ${badge(row.after.functional)} · 修改点视觉核验 ${row.visualDifference && row.visualDifference!=='UNVERIFIED' ? badge(row.visualDifference) : '未单独核实'} · 页面整体比较 ${badge(row.pageDifference ?? 'NOT_REQUIRED')} · 最终验收 ${badge(task?.rowStatuses.get(rowKey(row)) ?? runtimeRowStatuses(summary,row.sourceId,[row.rowId])[row.rowId])}</p>
      ${summary.mode === 'COMPARE' ? screenshotComparison(`row-${index + 1}-comparison`, row, captures) : ''}
      ${diagnostics ? details('正式执行诊断', diagnostics) : ''}
      ${details('原始行、实际断言与证据', facts([
        ['完整来源身份', { sourceId: row.sourceId, logicalRow: row.logicalRow, rowId: row.rowId }], ['必测点 / 用例', { points: row.pointIds, cases: row.cases }],
        ['覆盖与缺口', { coverage: row.coverage, gaps: row.gaps }],
        ...(summary.mode === 'COMPARE' ? [['可比性 / 有效对比 / 差异', { comparable: row.comparable, compared: row.compared, functional: labels[row.difference] ?? row.difference, visual: labels[row.visualDifference] ?? row.visualDifference, page: labels[row.pageDifference] ?? row.pageDifference }]] : []),
      ]) + `<div><p class="caption table-hint">横向滚动可查看完整断言表。</p><div class="assertion-scroll" tabindex="0" role="region" aria-label="实际断言"><table class="assertion-table"><caption>实际断言</caption><thead><tr><th scope="col">阶段 / 断言</th><th scope="col">业务预期</th><th scope="col">实际值</th><th scope="col">结果与依据</th></tr></thead><tbody>${assertions || '<tr><td colspan="4">未取得有效断言，不能据此判定通过。</td></tr>'}</tbody></table></div></div>`
        + cases.join('') + logs.filter(Boolean).map(link => `<p>${link}</p>`).join('') + (pictures.length ? `<div class="evidence-grid">${pictures.join('')}</div>` : '<p class="caption">无有效截图；非视觉项无需截图，视觉项以实际判定和缺口为准。</p>'))}</article>`;
  }));
  body += panel('results-title', '测试结果', renderedRows.join('') || '<p class="summary-text">本次没有选中行，未执行测试，不构成业务验收通过。</p>', '逐原始逻辑行保留，重复行不合并');
  const pageRows = await Promise.all((summary.pageSummaries ?? summary.pageComparisons ?? []).map(async (item, index) => {
    const source = task?.pageEvidence.get(item);
    const evidenceRun = source ? await readRun(source.root) : { resource, plan };
    const captureIds = [...new Set(item.evidence.map(entry => entry.captureId ?? 'page-view'))];
    const pairs = await Promise.all(captureIds.map(async captureId => {
      const images = await Promise.all(['before', 'after'].map(async phase => {
        const evidence = item.evidence.find(entry => entry.phase === phase && (entry.captureId ?? 'page-view') === captureId);
        if (!evidence) return `<div class="page-image"><p class="caption">${phaseLabel(phase)} / ${h(captureId)}：缺少有效截图</p></div>`;
        return `<div class="page-image">${await evidenceRun.resource(evidence.screenshot, `${phaseLabel(phase)} / ${item.targetPage} / ${captureId}`, true)}<p class="caption">${h(evidence.pointId ?? '')} · ${h(evidence.region ?? '')}</p></div>`;
      }));
      return `<div class="page-comparison-images">${images.join('')}</div>`;
    }));
    const routes = item.routes ?? evidenceRun.plan.routeMap.routes.filter(route => (item.routeIds ?? [item.routeId]).includes(route.id));
    const candidates=evidenceRun.plan.sources.flatMap(input=>differenceCandidates(item,input).map(row=>
      `${input.sourceId} · 原始行 ${row.logicalRow} · ${row.ruleId} · ${row.codeLocation}`));
    return `<article class="result" id="page-comparison-${index + 1}"><div class="result-heading"><div class="result-copy"><h3>${h(item.targetPage)}</h3><p class="summary-text">${h(item.caseId ?? '')} · 路线 ${h((item.routeIds ?? [item.routeId]).filter(Boolean).join('、'))} · 行 ${h(item.rowRefs.map(ref => `${ref.sourceId}:${ref.rowId}`).join('、'))}</p></div>${badge(item.difference)}</div><p>${h(item.reasonCode ?? '')} ${h(item.reason)}</p>${candidates.length ? `<p>同位置候选变更（仅供核查，根因未确认） ${h(candidates.join('；'))}</p>` : ''}${routes.map(route => details(`导航路径 ${route.id}`, `<ol>${route.steps.map(step => `<li>${h(step.desc ?? step.action)}${step.expectPage ? ` → ${h(step.expectPage)}` : ''}${step.locator ? ` · ${code(step.locator)}` : ''}</li>`).join('')}</ol>`)).join('')}${item.difference === 'EXPECTED_CHANGE' && item.specSource ? `<p class="caption">获批 spec：${h(item.specSource)} · 官方变更：${h(item.officialSource)}</p>` : ''}${item.branches ? details('逐分支判定与对应行', facts(item.branches.map(b => [b.branchId ?? '页面', { difference: b.difference, rowRefs: b.rowRefs, reason: b.reason, allowedDifferenceIds: b.allowedDifferenceIds }]))) : ''}${pairs.join('') || '<p class="caption">无有效页面证据；补齐页面路径与采集缺口后重新运行。</p>'}</article>`;
  }));
  body += panel('page-comparison-title', '页面前后对比', pageRows.join('') || '<p class="summary-text">本次没有登记页面级对比目标；页面对比不适用于未选行或无可视页面的行。</p>', `已判定 ${(summary.pageSummaries ?? summary.pageComparisons ?? []).filter(item => ['SAME','EXPECTED_CHANGE','UNEXPECTED_CHANGE'].includes(item.difference)).length} / ${(summary.pageSummaries ?? summary.pageComparisons ?? []).filter(item => item.applicable !== false).length} · 不适用 ${(summary.pageSummaries ?? summary.pageComparisons ?? []).filter(item => item.applicable === false).length}`);
  if (summary.admission) body += panel('admission-title', '分支准入结果', facts([
    ['两阶段试跑通过', summary.admission.filter(a => a.status === 'ADMITTED').length],
    ['本轮未运行的分支及原因', summary.admission.filter(a => a.status === 'NOT_ADMITTED')]
  ]));
  if (summary.trialDiagnostics?.length) {
    const entries = await Promise.all(summary.trialDiagnostics.map(async item => {
      const testCase = plan.cases.cases.find(c => c.id === item.caseId);
      const branch = testCase?.branches?.find(b => b.id === item.branchId);
      const route = plan.routeMap.routes.find(r => r.id === (branch?.routeId ?? testCase?.routeId));
      const captures = await Promise.all(item.captures.map(async cp =>
        `<div>${await resource(cp.screenshot, cp.kind === 'overview' ? '到达页面 · 触发前' : '阻断现场', true)}<p>${await resource(cp.layoutTree, '对应布局树')}</p></div>`));
      return details(`${route?.targetPage ?? item.caseId} · ${item.branchId}${item.phase ? ' · ' + phaseLabel(item.phase) : ''}`,
        facts([['阻断原因', item.reason], ['失败阶段', item.failureStage],
          ['已完成导航步骤', item.totalSteps === undefined ? undefined : `${item.routeSteps}/${item.totalSteps}`],
          ...(item.evidenceIssue ? [['诊断附件问题', item.evidenceIssue]] : [])]) +
        (captures.length ? `<div class="evidence-grid">${captures.join('')}</div>` : '<p class="caption">未取得可展示的试跑截图。</p>'));
    }));
    body += panel('trial-diagnostics-title', '未准入分支的试跑诊断', entries.join(''), '仅供定位问题，不计入正式验收');
  }
  if (summary.retryFrom) body += panel('retry-source', '本轮复验的来源与范围',
    facts([['原运行', summary.retryFrom.runId], ['原证据目录', summary.retryFrom.directory],
      ['原执行回执 SHA-256', summary.retryFrom.executionSha256],
      ['本轮复验分支', summary.retryFrom.branches.map(b => b.caseId + ' / ' + b.branchId).join('、')]]),
    '本报告只统计本轮证据，其余分支请查阅原运行');
  if (summary.originalScope) body += panel('original-scope', '原授权与本轮复验范围',
    facts([['原授权行数', summary.originalScope.authorized], ['本轮选中', summary.counts.selected],
      ['本轮未复验的原授权行及原有缺口', summary.originalScope.omitted]]));
  if (task) {
    const entries = await Promise.all(task.history.map(async ({ root: directory, runId, audit, trace, disposition }) => {
      if (trace) {
        const run = context(directory);
        const optionalResource = (relative, label) => run.resource(relative, label)
          .catch(() => `<span class="caption">${h(label)}：证据路径不可用</span>`);
        const links = await Promise.all([optionalResource('execution.json', '原始执行回执'),
          optionalResource(path.join('inputs', 'plan.json'), '冻结路线与用例')]);
        return details(`${trace.runId} · ${disposition}`,
          facts([['正式执行', trace.status], ['结束时间', trace.finishedAt], ['分支已尝试', trace.attemptedBranches],
            ['分支已完成', trace.completedBranches], ['分支受阻', trace.blockedBranches]]) +
          await renderDiagnostics(trace.issues, optionalResource) +
          `<div class="resources">${links.map(link => `<div>${link}</div>`).join('')}</div>`);
      }
      if (!audit) return `<p>${h(runId ?? (directory && path.basename(directory)))} · ${h(disposition)}</p>`;
      const run = context(directory);
      const links = await Promise.all([
        run.resource('audit.json', '结构化审计'), run.resource('execution.json', '原始执行回执'),
        run.resource(path.join('inputs', 'plan.json'), '冻结路线与用例'),
      ]);
      const counts = audit.acceptance;
      return details(`${audit.runId} · ${disposition}`,
        facts([['正式执行', audit.executionStatus],
          ['本轮行级验收', counts && `通过 ${counts.passed}，失败 ${counts.failed}，未验证 ${counts.unverified}`],
          ['本轮问题', audit.problems?.length ? audit.problems : '无记录']]) +
        await renderDiagnostics(audit.issues ?? [], run.resource) +
        `<div class="resources">${links.map(link => `<div>${link}</div>`).join('')}</div>`);
    }));
    body += panel('history-title', '运行记录', entries.join(''), '复验来源供诊断追溯，行级验收依照已登记并采纳的运行证据');
  }
  body += panel('coverage-title', '覆盖与未完成项', facts([
    [`未选 / ${displayUpgradeAssessment('待分类')}（原始行）`, `${total - summary.counts.selected} / ${unclassified}`],
    ['未执行 / 未验证（选中行）', `${summary.counts.selected - executed} / ${unverified}`],
    ['任一阶段失败（选中行）', failed], ...(summary.mode === 'COMPARE' ? [['不可比（选中行）', summary.counts.selected - summary.counts.comparable]] : []),
  ]) + details('来源身份与冻结输入', facts(summary.sources.map(source => [source.sourceId, source])) + (task ? '' :
    `<p>${await resource(path.join('inputs', 'plan.json'), '原始 CSV 字节、选择、路线、规格及完整用例快照')}</p>`)));
  const stages = await Promise.all(phases.map(async phase => {
    const pkg = summary.packages[phase];
    if (!pkg) return `<div data-phase="${phase}"><h3>${phaseLabel(phase)}</h3><p class="summary-text">缺少有效归档阶段包，不能推断安装或实测通过。</p></div>`;
    const artifacts = await Promise.all(pkg.artifacts.map(async artifact => `<li>${await resource(artifact.path, artifact.path)} · SHA-256 ${h(artifact.sha256)} · signed=${h(artifact.signed)}</li>`));
    const installed = execution?.events?.find(event => event.type === 'installed' && event.phase === phase);
    return `<div data-phase="${phase}"><h3>${phaseLabel(phase)}</h3>${facts([
      ['源码 / 配置来源与归档时间', { source: pkg.sourceDescription, archivedAt: pkg.archivedAt, inputs: pkg.inputs }],
      ['包身份 / product / 模块', { bundle: pkg.package, ability: pkg.ability, product: pkg.product, module: pkg.module }],
      ['声明配置与实际包身份', { target: pkg.target, compatible: pkg.compatible, rawIdentity: pkg.rawIdentity }],
      ['构建命令 / cwd / 退出码', { command: pkg.build.command, cwd: pkg.build.cwd, exitCode: pkg.build.exitCode }],
      ...(!task ? [['实际安装与设备', installed ? { time: installed.time, packageInfo: installed.packageInfo, device: summary.device } : '未取得实际安装回执；归档不表示已运行']] : []),
      ['宿主 / ABI', { host: pkg.host ?? '归档凭据未提供', abi: pkg.abi ?? '归档凭据未提供' }],
    ])}<ul>${artifacts.join('')}</ul><p>${await resource(pkg.build.log, '冻结构建日志')}</p>${pkg.semanticBaseline ? `<p>${await resource(pkg.semanticBaseline.path, '修改前测试语义与依据原文')}</p>` : ''}</div>`;
  }));
  body += `<div class="environment">${details('阶段包、构建与执行环境', facts([['设备', summary.device],
    ...(!task ? [['执行状态', summary.executionStatus]] : [])]) + stages.join(''))}</div>`;
  const resources = task ? [] : await Promise.all([
    resource('audit.json', '结构化审计'), resource('execution.json', '实际执行与阶段顺序'), resource('manifest.json', '阶段包与冻结身份'),
    resource('judgments.json', '视觉判定'), resource('screenshots-by-source.json', '逐来源截图索引'),
  ]);
  body += panel('next-title', '待办与交付', `<ul class="todo-list">${summary.problems.map(problem => `<li>${h(problem)}</li>`).join('') || '<li>未发现执行完整性问题；业务与视觉结论以上述实际断言为准。</li>'}
    ${failed ? '<li>核对失败断言的预期、实测值和对应分支。产品源码或构建配置有改动时重建受影响的包。</li>' : ''}${unverified || summary.counts.complete < summary.counts.selected ? '<li>补齐尚未执行或未验证的必测项，再核对完整覆盖。</li>' : ''}
    <li>实例清理由主流程按授权执行；本运行工具不提供清理成功回执，不能据此填写已清理。</li></ul>
    <div class="resources">${resources.map(link => `<div>${link}</div>`).join('')}</div>`);
  body += `<footer class="footer"><span>${task ? h(task.projectKey) : `运行 ${h(summary.runId)}`} · 原始逻辑行 ${total}，选中 ${summary.counts.selected}</span><span>统计与断言来自结构化审计</span></footer>`;
  const start = '<!-- runtime:report -->', end = '<!-- /runtime:report -->';
  requireValue(template.split(start).length === 2 && template.split(end).length === 2 && template.indexOf(start) < template.indexOf(end), '测试 HTML 模板缺少唯一内容区域');
  return shareable(template.replace('/* shared-report-hero */',heroStyles).replace(/<!-- runtime:report -->[\s\S]*?<!-- \/runtime:report -->/, () => body)
    .replace(/<title>[\s\S]*?<\/title>/, () => '<title>API 行为适配测试报告</title>')
    .replace(/<!--[\s\S]*?-->/g, ''));
}
