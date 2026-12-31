import { deprecatedStates, h, decode, linkify, counts, countText, text, panel, narrativeFor, statusText, upgradeStatus, codeBlock, scanTable, scanCell, navigation } from './components.mjs';
import { migrationEvidence, coverageProblem } from './deprecated-evidence.mjs';
import { migrationDecisions, renderMigration } from './deprecated.mjs';
import { ensureThirdPartyReview } from '../csv/third-party.mjs';
import { loadThirdPartyTable } from '../knowledge/third-party-source.mjs';
import { shareable } from '../shared/io/sensitive.mjs';
import { scanScript } from './scan-controls.mjs';
import { heroStyles } from '../report/hero.mjs';
import { readUsage, usageCheck } from './usage.mjs';
import { refreshTestReports } from '../runtime/task-report.mjs';
import { apiLevelOf } from '../shared/platform/version.mjs';
import { independentVerification, deviceSummary, verificationPanel, buildComparison } from './independent-verification.mjs';
import { readFile, writeFile, mkdir, open, unlink, stat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readTaskForReport } from '../shared/platform/task-context.mjs';
import { requireScanMode } from '../shared/platform/scan-mode.mjs';
import { isKotlinScanFinding } from '../shared/platform/source-types.mjs';
import { readScanInput } from '../shared/format/scan-input.mjs';
import { titleText } from '../shared/format/csv.mjs';
import { matchUpgradeResultRows, displayUpgradeAssessment, matchesUpgradeResult } from '../shared/format/upgrade-results.mjs';
import { portablePath, relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { classificationMap, solutionDescription, readProgress, checkSnapshot, unresolvedOutcome } from '../shared/platform/group-results.mjs';
import { publishProgress } from './publication.mjs';
import { ensureBatchDirectory, taskTestReportPath } from '../shared/platform/artifact-layout.mjs';
import { deliveryInputs } from '../csv/delivery.mjs';
import { readTaskView, buildProblemKey } from '../shared/platform/task-view.mjs';
import { physicalOutput, saveGeneratedOutput } from '../shared/platform/generated-output.mjs';
import { writeProjectCsv } from '../csv/project.mjs';
import { activeDecision, equalData, reportsPossibleImpact } from '../shared/platform/assessment-source.mjs';
import { readThirdPartyTargetDeclarations } from '../scanner/third-party/libs.mjs';
import { specTestSuggestions, usesVersionedSpec } from '../shared/platform/spec-source.mjs';
import { entryUrl } from '../shared/platform/document-links.mjs';
import { upgradeVersionDisplay, configurationGapLabel } from '../shared/platform/configuration-versions.mjs';
import { isRnohRuleId, RNOH_LAYERS } from '../scanner/rnoh/rnoh.mjs';
import { rnohConclusionLabels } from '../shared/platform/rnoh-reviews.mjs';
import { classifyThirdPartyCoverage,
  libraryKey, pathsText, THIRD_PARTY_CONFIRM_LABEL, thirdPartyDisplayVersion, thirdPartyConfirmationReason,
  thirdPartyEvaluationText } from '../shared/format/third-party-results.mjs';
import { loadThirdPartyAnalysis } from '../shared/platform/third-party-analysis.mjs';
import { currentThirdPartyReviews, THIRD_PARTY_REVIEW_SOURCES } from '../shared/platform/third-party-reviews.mjs';
import { loadChangelogIndex } from '../shared/platform/changelog-index.mjs';
import { relatedChanges, impactText } from './third-party-impact.mjs';
import { createOfficialBehaviorReader } from './official-behavior.mjs';
import { reportRepairDecisions } from './repair-decisions.mjs';
import { taskReferences } from '../knowledge/task-references.mjs';

const skillRoot = fileURLToPath(new URL('../../', import.meta.url));
const reportTimeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function reportTime(date) {
  const iso = date.toISOString();
  return `<div class="hero-time" data-time-sha256="${sha256(iso)}">报告生成时间 <time datetime="${iso}">${reportTimeFormat.format(date)}（北京时间）</time></div>`;
}

function reportFingerprint(bytes) {
  const html = bytes.toString('utf8');
  const timestamp = html.match(/<div class="hero-time" data-time-sha256="[0-9a-f]{64}">报告生成时间 <time datetime="([^"]+)">[^<]+<\/time><\/div>(?=<\/div>)/);
  if (!timestamp || !bytes.equals(Buffer.from(html))) return sha256(bytes);
  const date = new Date(timestamp[1]);
  // Only ignore a tool-generated time, even after progress points to an alternative file.
  if (!Number.isFinite(date.getTime()) || reportTime(date) !== timestamp[0]) return sha256(bytes);
  return sha256('upgrade-report\0' + html.replace(timestamp[0], ''));
}

const deprecatedFacts = ['处理来源', '业务影响', '兼容性说明', '变更文件', '验证证据'];
const exists = async file => stat(file).then(info => info.isFile()).catch(error => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
  throw error;
});
const assessmentLabel = (project, rowId) => displayUpgradeAssessment(project.classifications.get(rowId) ?? '待分类');
const facts = entries => `<dl class="detail-grid">${entries.map(([key, value]) => `<div><dt>${h(key)}</dt><dd>${h(text(value))}</dd></div>`).join('')}</dl>`;
function scanDirectoryLabel(participant, scope, hasScan) {
  const root = participant.physicalRoot ?? participant.projectRoot;
  const name = path.basename(participant.projectRoot) || participant.projectRoot;
  const roots = scope?.roots ?? [];
  const limits = scope?.scanDirs ?? [];
  // The scanner applies the directory limits and the module roots together.
  const directories = limits.length ? roots.flatMap(base => limits.flatMap(limit => {
    if (relativePathInside(base, limit) !== null) return [limit];
    return relativePathInside(limit, base) !== null ? [base] : [];
  })) : roots;
  if (directories.length) {
    const labels = [...new Set(directories.map(directory => relativePathInside(root, directory) ?? portablePath(directory)))];
    return labels.length === 1 && labels[0] === '' ? name : `${name}（${labels.map(label => label || '工程根目录').join('、')}）`;
  }
  const scanStatus = { NOT_STARTED: '未扫描', SCANNING: '扫描中', SCAN_FAILED: '扫描失败' };
  const status = hasScan
    ? participant.status === 'IMPORTED' ? '仅导入 CSV，范围未核实' : '扫描范围未核实'
    : scanStatus[participant.status] ?? '扫描结果缺失';
  return `${name}（${status}）`;
}

function upgradeConfiguration(project) {
  const progress = project.progressSnapshot.value ?? {};
  const config = project.configuration;
  const display = upgradeVersionDisplay({ versions: progress.versions ?? {}, configuration: config });
  return { ...display, targetUpgrade: `${display.oldTarget || '未知'} → ${display.target || '未知'}`, compatible: display.compatible || '未知' };
}

export function comparisonWarning(project) {
  const device = project.device;
  if (device?.mode !== 'COMPARE' || device.skipped) return '';
  const facts = device.comparison;
  if (!facts || facts.kind === 'UNKNOWN' || !facts.beforeApi || !facts.afterApi)
    return '警告 · 阶段包身份或版本证据不足，无法确认升级对比。';
  const expected = apiLevelOf(project.configuration?.target);
  if (expected && expected !== facts.afterApi)
    return `警告 · 预期 API ${expected}，修改后包实测为 API ${facts.afterApi}。`;
  if (facts.beforeApi > facts.afterApi) return '警告 · 实测 API 级别降低，请核对升级方向。';
  if (facts.kind === 'SAME_TARGET_REPAIR') return '提示 · 前后包 target 相同，仅验证修复前后的表现。';
  if (facts.kind === 'SAME_API_DIFFERENT_TARGET')
    return `提示 · 两包均为 API ${facts.afterApi}，target 编码不同，未验证跨级升级。`;
  return '';
}

const changeTitle = group => group.titles.filter(Boolean).join(' · ') || '未提供变更名称';
const sourceLabel = (type, name) => `<span class="source ${type}">${h(name)}</span>`;

function changeHeading(group, rows) {
  const url = rows.find(row => row.titleUrl)?.titleUrl;
  const title = changeTitle(group);
  return url ? `<a class="change-link" href="${h(url)}">${h(title)}</a>` : h(title);
}

function groupApproval(project, group, narrative) {
  if (project.mode!=='upgrade' || !project.rowStates.size) return narrative?.approval || '未取得明确批准';
  const covered=new Set(), summaries=new Map();
  const add=(label,count)=>summaries.set(label,(summaries.get(label) ?? 0)+count);
  const outdated=id=>project.rowStates.get(id)?.decisionOutdated || project.reviewRowIds.has(id);
  for (const item of project.approvedItems) {
    const ids=group.rowIds.filter(id=>item.rowIds.includes(id) && !covered.has(id) && !outdated(id));
    if (!ids.length) continue;
    ids.forEach(id=>covered.add(id));
    add(item.decision==='NOT_IMPLEMENTED'?'明确不实施':item.action==='ACCEPT_NEW_BEHAVIOR'?'已批准接受新行为':'已批准实施',ids.length);
  }
  const stale=group.rowIds.filter(outdated);
  stale.forEach(id=>covered.add(id));
  if (stale.length) add('决定过期或待复核',stale.length);
  const unneeded=group.rowIds.filter(id=>!covered.has(id) && ['无需适配','范围外'].includes(project.classifications.get(id))
    && ['NO_CHANGE','OUT_OF_SCOPE'].includes(project.rowStates.get(id)?.outcome));
  unneeded.forEach(id=>covered.add(id));
  if (unneeded.length) add('无需修复批准',unneeded.length);
  const notices = group.rowIds.filter(id => !covered.has(id) && project.rowStates.get(id)?.outcome === 'REPORT_ONLY');
  if (notices.length) add('仅提示', notices.length);
  const pending=group.rowIds.length-covered.size-notices.length;
  const result=[...summaries].map(([label,count])=>`${label} ${count} 处`);
  if (pending) result.push(`待批准：${pending} 处未取得明确批准`);
  return result.join('；');
}

function configurationChange(project) {
  const implementation = project.progressSnapshot.value?.configurationImplementation;
  return implementation && !/^(?:仅扫描评估|未修改|未实施|无需修改|保持原配置)/.test(implementation.trim())
    && project.approvedSharedItems.some(item => item.decision !== 'NOT_IMPLEMENTED')
    ? implementation : '';
}

function decisionRows(projects) {
  const rows = [];
  for (const project of projects) {
    const progress = project.progressSnapshot.value ?? {};
    const { baselineBuild, runtime } = progress.decisions ?? {};
    const add = (subject, choice, result) => {
      const name = projects.length === 1 ? '' : '<p class="caption">' + h(project.projectKey) + '</p>';
      rows.push('<tr><td class="verify-type" data-label="决定事项">' + h(subject) + name +
        '</td><td data-label="确认的选择">' + h(choice) + '</td><td data-label="执行结果">' + h(result) + '</td></tr>');
    };
    const confirmed = item => item?.answer?.trim() && item.source?.trim();
    const { builds, runtime: status } = verificationFacts(project);
    if (confirmed(baselineBuild)) {
      const before = builds.find(item => item.phase === 'baseline');
      add('升级前是否先做一次基线构建', baselineBuild.answer, before ? statusText(before.status)
        : baselineBuild.action === 'SKIP' ? '没有单独执行升级前的基线构建' : '未取得基线构建回执');
    }
    if (confirmed(runtime)) add('真机验证方式', runtime.answer, statusText(status));
    const byId = new Map(project.rows.map(row => [row.rowId, row]));
    for (const item of project.repairDecisions) {
      const results = item.rowIds.map(id => byId.get(id)?.result['处理结论']);
      const group = project.groups.find(group => group.rowIds.includes(item.rowIds[0]));
      const declined = item.decision === 'NOT_IMPLEMENTED';
      const accepted = item.action === 'ACCEPT_NEW_BEHAVIOR';
      const description = item.description.split(/[。；\n]/, 1)[0];
      const choice = declined ? '明确不实施' : accepted ? '保留默认行为，不修改代码'
        : description.split(/，(?:并|保持|同步|因此|同时)/, 1)[0];
      const result = accepted && !declined && results.every(v => v === '无需适配') ? '未改动代码，保留系统默认行为'
        : countText(results.map(v => v === '已适配' ? '已实施' : v));
      add(item.title || (group ? changeTitle(group) : item.id), item.id + '：' + choice, result);
    }
    for (const item of project.approvedSharedItems.filter(confirmed)) {
      const declined = item.decision === 'NOT_IMPLEMENTED';
      const shared = project.sharedOptions?.find(option => option.id === item.id);
      const config = configurationChange(project);
      const target = /targetSdkVersion|target(?:[-_ ]|$)|目标版本/i.test([item.id, shared?.title, shared?.description].join(' '));
      const choice = declined ? '明确不实施' : target && project.versionDisplay.target
        ? 'targetSdkVersion 设为 ' + project.versionDisplay.target : shared?.title || shared?.description?.split(/[。；\n]/, 1)[0] || '批准实施';
      add(target ? 'target 版本' : '共享修改', item.id + '：' + choice, declined ? '未实施'
        : config && (target && /target/i.test(config) || project.approvedSharedItems.length === 1)
          ? '已实施，见「本次适配」' : '已批准，未单独登记实施结果');
    }
  }
  return rows;
}

function renderKeyDecisions(projects) {
  const rows = decisionRows(projects);
  // 条数写在章节标题右侧；内层标题只保留给读屏和章节定位，不再重复占一行。
  const table = rows.length ? `<section aria-labelledby="key-decisions-title"><h3 id="key-decisions-title" class="visually-hidden">关键决策点</h3>`
    + `<div class="verify-table-wrap"><table class="verify-table"><colgroup><col style="width:36%"><col style="width:30%"><col style="width:34%"></colgroup><thead><tr><th scope="col">决定事项</th><th scope="col">确认的选择</th><th scope="col">执行结果</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`
    : '<p class="caption">暂无已记录的用户确认。</p>';
  return panel('decisions-title', '用户确认记录', table, `升级过程中用户确认的关键选择，共 ${rows.length} 项`);
}

function noticeLabel(solution) {
  return solution.advice ? '仅建议' : solution.component ? '界面影响' : '可能影响';
}

function groupNotices(project, rows, index, notices) {
  const scenarios = new Map();
  for (const row of rows) {
    const result = project.rowStates.get(row.rowId);
    if (result?.outcome !== 'REPORT_ONLY' || result.decisionOutdated || project.reviewRowIds.has(row.rowId)) continue;
    const source = project.solutionSources.get(row.rowId);
    const impactOnly = reportsPossibleImpact(source);
    if (!impactOnly && !['GUIDANCE_ONLY','UI_IMPACT_ONLY','PARTIAL_FIX'].includes(source?.adaptationSolutionCategory)) continue;
    notices.set(row.rowId, noticeLabel(result.solution));
    const key = JSON.stringify([source.changeId,source.version,result.reason,result.solution]);
    const location = row.cells['Code Location'];
    if (!scenarios.has(key)) scenarios.set(key, {result,impactOnly,firstLocation:location,locations:[]});
    scenarios.get(key).locations.push(`<a class="path" href="#${reportRowAnchor(index,row)}">${h(location)}</a>`);
  }
  const items = [...scenarios.values()];
  const suffixes = noticeSummaries(items);
  return items.map((item,i) => {
    const heading = suffixes[i] ? `<p class="caption">${h(noticeTitle(item))} · ${h(suffixes[i])}</p>` : '';
    return heading + renderImpact(item.result, item.locations.join('、'));
  }).join('');
}

function noticeTitle({result, impactOnly}) {
  if (impactOnly) return result.solution.scenario;
  const {advice,scenario,component}=result.solution;
  return advice ? scenario || result.reason : component;
}

export function noticeSummaries(items) {
  const groups=new Map();
  for(const item of items) {
    const title=noticeTitle(item);
    if(!groups.has(title)) groups.set(title,[]);
    groups.get(title).push(item);
  }
  return items.map(item=>{
    const group=groups.get(noticeTitle(item));
    if(group.length===1) return '';
    const trigger=x=>x.impactOnly || x.result.solution.advice ? x.result.reason : x.result.solution.scenario;
    const text=trigger(item);
    return group.filter(x=>trigger(x)===text).length>1 ? [text,item.firstLocation].filter(Boolean).join(' · ') : text;
  });
}

function reviewField(label, value, style = '') {
  return value ? `<div class="${style}"><dt>${h(label)}</dt><dd>${h(value)}</dd></div>` : '';
}

function renderImpact({solution = {}, reason}, locations, evidence = '') {
  const {scenario, component, before, after, advice} = solution;
  const diff = component ? `<div class="diff">${reviewField('变更前',before)}${reviewField('变更后',after)}</div>` : '';
  const label = component ? '界面影响' : advice ? '业务影响' : '可能影响';
  return `<dl class="review">${reviewField('页面或组件',component)}${reviewField(component?'触发操作':'适用场景',scenario)}
    ${diff}${reviewField(label,reason)}${reviewField('修改建议',advice,'guidance')}${reviewField('评估依据',evidence)}
    ${locations ? `<div class="location"><dt>代码位置</dt><dd>${locations}</dd></div>` : ''}</dl>`;
}

const uniqueNotes = items => [...new Set(items.map(item => item.trim()).filter(Boolean))];
function testCount(project) {
  return project.suggestions.reduce((count, group) => count + group.notes.length, 0);
}
const reportRowAnchor = (projectIndex, row) => `scan-row-${projectIndex}-${row.logicalRow}`;
// 同一变更条目在主表、KMP 补扫和 RNOH 分组里是同一个分组对象，用它把「本次适配」卡片和「变更扫描」条目对应起来。
const changeKey = group => group.identity || `unknown:${group.rowIds[0]}`;
const changeCardAnchor = (projectIndex, groupIndex) => `change-${projectIndex}-${groupIndex}`;

function verificationFacts(project) {
  const builds = project.verification.filter(v => v.kind === 'build' || /编译|构建/.test(v.name));
  const devices = project.verification.filter(v => v.kind === 'runtime' || /运行|设备/.test(v.name));
  const build = builds.length === 1 && builds[0].phase !== 'baseline' ? builds[0].status
    : buildSummary(project) || builds.map(v => v.status).join('；') || '未提供证据';
  const progress = project.progressSnapshot.value;
  const skipped = progress?.decisions?.runtime?.mode === '不运行' || /^NOT_RUN\b/.test(progress?.verification?.runtime ?? '');
  const runtime = project.device?.status || devices.map(v => v.status).join('；') || (skipped ? 'NOT_RUN' : '未提供证据');
  const note = builds.some(v => v.installFailed) ? '依赖下载失败' : builds.some(v => v.installSkipped) ? '依赖下载已跳过' : '';
  return { builds, devices, build, runtime, note };
}

function processingResults(project) {
  const repair = project.progressSnapshot.value?.decisions?.repair;
  const accepted = new Set((repair?.approvedItems ?? []).filter(item =>
    item?.action === 'ACCEPT_NEW_BEHAVIOR' && activeDecision(item, repair)).map(item => item.id));
  return new Map(project.rows.map(row => {
    const state = project.rowStates.get(row.rowId);
    let result = row.result['处理结论'];
    if (result === '已适配') result = project.rowChanges.get(row.rowId).config ? '配置适配' : '已修改';
    else if (result === '无需适配') {
      result = state?.outcome === 'NO_CHANGE' && accepted.has(state.resolution?.approvalId)
        && !project.reviewRowIds.has(row.rowId) ? '保留默认行为' : '无需处理';
    }
    return [row.rowId, result];
  }));
}

function processingMetrics(projects) {
  const results = [], modified = [], retained = [];
  for (const p of projects) {
    for (const row of p.rows) {
      const result = p.processing.get(row.rowId);
      if (result === '已修改' || result === '配置适配') modified.push(assessmentLabel(p, row.rowId));
      if (result === '保留默认行为') retained.push(row.cells['Api Definition'] ?? '');
      results.push(result);
    }
  }
  const configured = results.filter(name => name === '配置适配').length;
  const totals = counts(results.map(name => name === '配置适配' ? '已修改' : name));
  // 已修改卡按评估分类区分必须修改与建议修改，其余分类（如评估后才修改）不强行归入这两类。
  const modifiedBy = counts(modified);
  const must = modifiedBy['必须适配'] ?? 0, optional = modifiedBy['可选适配'] ?? 0;
  const rest = modified.length - must - optional;
  const modifiedSub = [
    must ? `<span class="metric-sub-adapted">必须修改 ${must} 处</span>` : '',
    optional ? `<span class="metric-sub-unadapted">建议修改 ${optional} 处</span>` : '',
    rest ? `<span class="metric-sub-unadapted">其他 ${rest} 处</span>` : '',
  ].filter(Boolean).join('');
  const metrics = [
    ['已修改', 'must', modifiedSub],
    ['保留默认行为', 'opt', '属于建议修改的调用，确认后不改代码，保留系统默认变化'],
    ['无需处理', 'none'],
    ['待决策', 'pending'], ['未实施', 'pending'], ['仅提示', 'advice'],
  ].filter((item, i) => i < 3 || totals[item[0]]);
  const cards = metrics.map(([name, style, sub]) => {
    const count = totals[name] ?? 0;
    const label = configured && name === '已修改' ? '已适配' : name;
    return `<div class="metric m-${style}"><dt>${label}</dt><dd>${count}<span class="metric-unit">处</span></dd>`
      + (sub && count ? `<dd class="metric-sub">${sub}</dd>` : '') + '</div>';
  }).join('');
  return { cards, totals, retained, configured };
}

function overviewConclusion(projects, rowCount, unknownProjects, { totals, retained, configured }) {
  const current = projects.filter(p => p.statistics);
  if (!current.length) return '未取得原始扫描结果，暂时无法判断适配范围。';
  const targets = new Set(current.map(p => p.versionDisplay.target));
  const target = targets.size === 1 && current[0].versionDisplay.target;
  const upgraded = target && current.every(p => p.versionDisplay.oldTarget !== target
    && /target|目标版本/i.test(configurationChange(p)) && configurationChange(p).includes(target));
  const intro = !target ? '' : upgraded ? '把 target 升级到 <b>' + h(target) + '</b> 后，' : '针对目标版本 <b>' + h(target) + '</b>，';
  const modified = totals['已修改'] ?? 0, pending = totals['待决策'] || totals['未实施'];
  const verified = current.map(verificationFacts);
  const modifiedProjects = current.filter(p => p.rows.some(row => row.result['处理结论'] === '已适配'));
  const passed = modifiedProjects.every(p => finalBuildStatus(p) === 'PASS');
  const parts = [];
  if (modified) {
    let result = pending ? '已修改 <b>' + modified + '</b> 处'
      : '有 <b>' + modified + '</b> 处需要修改，现已全部修改';
    if (configured) {
      result = configured === modified ? '有 <b>' + configured + '</b> 处通过配置完成适配'
        : '有 <b>' + modified + '</b> 处已适配，其中 <b>' + configured + '</b> 处通过配置生效';
    }
    parts.push(result + (passed ? '并通过完整构建' : '，完整构建' + (modifiedProjects.some(p => finalBuildStatus(p) === 'FAIL') ? '失败' : '尚未确认通过')));
  }
  if (retained.length) {
    const toast = retained.every(api => /\b(?:showToast|openToast|Toast)\b/i.test(api));
    parts.push('<b>' + retained.length + '</b> 处' + (toast ? ' Toast 的外观会随系统版本变化' : '调用的行为会随系统版本变化') + '，经确认保留默认行为');
  }
  for (const name of ['待决策', '未实施', '仅提示']) {
    if (totals[name]) parts.push('<b>' + totals[name] + '</b> 处' + name);
  }
  const none = totals['无需处理'];
  if (none) parts.push((parts.length ? '其余 ' : '') + '<b>' + none + '</b> 处不受影响');
  let lead = intro + (rowCount ? '扫描命中的 <b>' + rowCount + '</b> 处调用' + (modified && !pending ? '里' : '中，') + parts.join('；') + '。' : '扫描未命中调用。');
  if (unknownProjects) lead += '另有 ' + unknownProjects + ' 个工程未取得扫描结果。';
  const tests = current.reduce((n, p) => n + testCount(p), 0);
  const untested = verified.every(v => statusText(v.runtime) === '未执行');
  if (modified) lead += untested ? (configured ? '本次改动' : '代码改动') + '还没有在真机上验证' : '真机执行结果见「<a href="#verification">验证结果</a>」';
  if (tests) lead += (modified ? '，' : '') + '需要做的 ' + tests + ' 项测试见「<a href="#follow-up-title">用户测试建议</a>」';
  return lead + (modified || tests ? '。' : '');
}

function renderOverview(projects, rowCount, unknownProjects, scan, thirdPartyNote) {
  const metrics = processingMetrics(projects);
  const rows = projects.map(p => {
    const { build, runtime, note } = verificationFacts(p);
    const missing = p.versionDisplay.missing;
    const versionNote = missing.length ? `<p class="caption">${h(configurationGapLabel(missing))}</p>` : '';
    const columns = [['适配对象', `<strong>${h(p.projectKey)}</strong>${versionNote}`], ['target升级', h(p.versionDisplay.targetUpgrade)],
      ['最低兼容版本', h(p.versionDisplay.compatible)], ['编译构建', upgradeStatus(build) + (note ? `<p class="caption">${note}</p>` : '')],
      ['真机执行', upgradeStatus(runtime)]];
    return `<tr>${columns.map(([label, value]) => `<td data-label="${label}">${value}</td>`).join('')}</tr>`;
  }).join('');
  const scope = projects.map((p, index) => {
    const kmp = kmpOverview(p);
    const name = projects.length > 1 ? h(p.projectKey) + ' · ' : '';
    const files = p.statistics?.physicalFileCount;
    const stats = p.statistics ? `${p.rows.length} 处调用 · 去重后 ${p.statistics.codeLocationCount} 个代码位置 · ${files == null ? '文件数未知' : `${files} 个文件`}`
      : `扫描调用数未知（${h(p.status)}）`;
    const directory = p.scanDirectory !== p.projectKey ? ` · ${h(p.scanDirectory)}` : '';
    return `<p class="metrics-caption">${name}扫描范围：${stats}${directory}${kmp ? ` · <a href="#kmp-scan-${index}">${h(kmp)}</a>` : ''}</p>`;
  }).join('');
  const lead = overviewConclusion(projects, rowCount, unknownProjects, metrics);
  return panel('projects-title', '适配总览', `<p class="overview-lead">${lead}</p>`
    + `<div class="overview-table-wrap"><table class="project-table"><thead><tr><th>适配对象</th><th>target升级</th><th>最低兼容版本</th><th>编译构建</th><th>真机执行</th></tr></thead><tbody>${rows}</tbody></table></div>${scope}`
    + (projects.some(p => p.statistics) ? `<dl class="metrics">${metrics.cards}</dl>` : '')
    + renderGuide(projects, scan, thirdPartyNote));
}

// 总览末尾的阅读指引：每个后续章节一行，章节名链接加一句基于本次数据的说明，数字与对应章节取同一来源。
function renderGuide(projects, scan, thirdPartyNote) {
  const single = projects.length === 1;
  const tally = changeTally(projects);
  const suggested = projects.reduce((n, project) => n + testCount(project), 0);
  const verification = single ? verificationFacts(projects[0]) : null;
  const items = [
    ['decisions-title', '用户确认记录', `共 ${decisionRows(projects).length} 项关键选择`],
    ['changes-title', '本次适配', tally || '暂无已登记的改动'],
    ['scan-title', '变更扫描', scan.brief],
    ['verification', '验证结果', verification
      ? `编译构建 · ${h(statusText(verification.build))}，真机执行 · ${h(statusText(verification.runtime))}` : `${projects.length} 个工程的构建与真机执行结果`],
    ['follow-up-title', '用户测试建议', `测试建议 ${suggested} 条`],
    ...(thirdPartyNote ? [['third-party-libs', '三方库依赖', thirdPartyNote]] : []),
    ['appendix-title', '附录', '统计口径与相关文件'],
  ];
  return `<nav class="overview-guide" aria-label="后续章节指引"><h3>阅读指引</h3><ul>${items.map(([id, label, note]) =>
    `<li><a href="#${id}">${label}</a><span>${note}</span></li>`).join('')}</ul></nav>`;
}

function changeTally(projects) {
  let code = 0, config = 0;
  for (const project of projects) {
    const files = new Set();
    if (configurationChange(project)) files.add('build-profile.json5');
    for (const change of project.rowChanges.values()) {
      for (const file of change.configs) files.add(file);
      if (!change.config) code++;
    }
    config += files.size;
  }
  return [code && code + ' 处代码改动', config && config + ' 处配置改动'].filter(Boolean).join(' + ');
}

// 每个 @@ 段保留工具生成的完整上下文。删除行使用旧行号，其余行使用新行号。
async function readChangeHunks(layout, project, resource) {
  const files = await readdir(layout.deliveryDirectory, { withFileTypes: true });
  const patches = files.filter(file => file.isFile() && /^upgrade-changes(?:-\d+)?\.diff$/.test(file.name));
  const revision = file => Number(file.name.match(/-(\d+)\.diff$/)?.[1] ?? 1);
  const latest = patches.sort((a, b) => revision(b) - revision(a))[0];
  if (!latest) return;
  const file = path.join(layout.deliveryDirectory, latest.name);
  const bytes = await readFile(file);
  project.snapshots.push({ file, hash: sha256(bytes) });
  project.diffLink = await resource(file, '查看完整差异');
  const result = new Map();
  const filename = label => label.replace(/^"|"$/g, '').replace(/^[ab]\//, '');
  let oldName, name, hunk, before, after;
  for (const line of bytes.toString('utf8').split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) { oldName = name = hunk = undefined; continue; }
    if (!hunk && line.startsWith('--- ')) { oldName = filename(line.slice(4)); continue; }
    if (!hunk && line.startsWith('+++ ')) {
      name = line === '+++ /dev/null' ? oldName : filename(line.slice(4));
      continue;
    }
    if (!name) continue;
    const header = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (header) {
      before = Number(header[1]);
      after = Number(header[2]);
      hunk = { file: name, lines: [] };
      if (!result.has(name)) result.set(name, []);
      result.get(name).push(hunk);
      continue;
    }
    if (!hunk || !/^[ +\-]/.test(line)) continue;
    const mark = line[0].trim();
    hunk.lines.push({ mark, value: line.slice(1), before, number: mark === '-' ? before : after });
    if (mark !== '+') before++;
    if (mark !== '-') after++;
  }
  return result;
}

// 扫描根和差异根可能不同。仅在文件路径可唯一确定时使用后缀匹配。
function changePatchFile(patches, candidate) {
  const file = candidate.replaceAll('\\', '/').replace(/^\.\//, '');
  if (patches?.has(file)) return file;
  const wanted = file.toLowerCase();
  const matches = [...(patches?.keys() ?? [])].filter(name => {
    const key = name.toLowerCase();
    return key === wanted || key.endsWith('/' + wanted) || wanted.endsWith('/' + key);
  });
  return matches.length === 1 ? matches[0] : null;
}

// 登记内容只提供定位信息。行号范围与实际增删行相交即可关联整个差异块。
function registeredChange(project, row) {
  const state = project.rowStates.get(row.rowId);
  const location = row.cells['Code Location']?.match(/^(.*?):(\d+)(?::\d+)?$/);
  const refs = [];
  for (const text of state?.changes ?? []) {
    for (const match of text.matchAll(/^(.+?\.\w+)(?::(\d+(?:-\d+)?)|（修改([前后])第\s*(\d+(?:-\d+)?)\s*行）)[：:][ \t]*([+-])?/gm)) {
      const [, file, range, side, legacyRange, sign] = match;
      const [start, end = start] = (range ?? legacyRange).split('-').map(Number);
      refs.push({ file: file.replaceAll('\\', '/'), start, end, mark: side ? (side === '前' ? '-' : '+') : sign });
    }
  }
  if (!refs.length && location) {
    const start = Number(location[2]);
    refs.push({ file: location[1], start, end: start, scanned: true });
  }
  const targets = new Set(), matches = new Map();
  let missing = !refs.length;
  for (const ref of refs) {
    const target = changePatchFile(project.changeHunks, ref.file) ?? ref.file;
    targets.add(target);
    let found = false;
    for (const hunk of project.changeHunks?.get(target) ?? []) {
      const hits = hunk.lines.filter(line => {
        const at = ref.scanned ? line.before : line.number;
        return line.mark && (!ref.mark || ref.mark === line.mark) && at >= ref.start && at <= ref.end;
      });
      if (!hits.length) continue;
      found = true;
      if (!matches.has(hunk)) matches.set(hunk, new Set());
      for (const line of hits) matches.get(hunk).add(line);
    }
    if (!found) missing = true;
  }
  const configs = [...targets].filter(name => /(?:^|\/)(?:module|app|build-profile)\.json5$/i.test(name));
  const note = missing && (state?.resolution?.reason || state?.reportSummary || state?.reason || '未能定位对应的代码差异。');
  return { configs, config: configs.length > 0 && configs.length === targets.size, matches, note };
}

function changeDetails(project, selected, notes, owners, card) {
  const files = new Map(), shared = new Set();
  for (const [hunk, links] of selected) {
    if (owners.has(hunk)) {
      shared.add(owners.get(hunk));
      continue;
    }
    owners.set(hunk, card);
    if (!files.has(hunk.file)) files.set(hunk.file, []);
    files.get(hunk.file).push({ hunk, links });
  }
  const names = [...files.keys()];
  const content = [...files].map(([file, parts]) => {
    const order = project.changeHunks.get(file);
    parts.sort((a, b) => order.indexOf(a.hunk) - order.indexOf(b.hunk));
    return (names.length > 1 ? '<p class="chg-path">' + h(file) + '</p>' : '')
      + parts.map(({ hunk, links }) => codeBlock(hunk, links)).join('');
  }).join('');
  const summary = names.length === 1 ? h(names[0]) : names.length + ' 个文件';
  return (content ? codeFold(summary, content) : '')
    + [...shared].map(id => '<p><a href="#' + id + '">查看共用的代码改动</a></p>').join('')
    + uniqueNotes(notes).map(note => '<p>' + h(note) + '</p>').join('')
    + (notes.length && project.diffLink ? '<p>' + project.diffLink + '</p>' : '');
}

function codeDetails(project, index, rows, owners, card) {
  const selected = new Map(), notes = [];
  for (const row of rows) {
    const { matches, note } = project.rowChanges.get(row.rowId);
    if (note) notes.push(note);
    for (const [hunk, hits] of matches) {
      if (!selected.has(hunk)) selected.set(hunk, new Map());
      const links = selected.get(hunk);
      for (const line of hits) if (!links.has(line)) links.set(line, reportRowAnchor(index, row));
    }
  }
  return changeDetails(project, selected, notes, owners, card);
}

function codeFold(summary, content) {
  return '<details class="code-fold"><summary><b>适配内容：</b>' + summary
    + '<span class="code-fold-hint"></span></summary>' + content + '</details>';
}

function finalBuildStatus(project) {
  const finals = project.verification.filter(item => item.kind === 'build' && item.phase === 'final');
  return finals.find(item => item.status !== 'PASS')?.status ?? finals[0]?.status;
}

function changeVerification(project, index, suggestion) {
  const { runtime } = verificationFacts(project);
  const final = finalBuildStatus(project);
  const build = final === 'PASS' ? '完整构建通过' : final ? '完整构建' + statusText(final) : '未取得修改后完整构建回执';
  const device = statusText(runtime) === '未执行' ? '真机还没有验证' : '真机执行' + statusText(runtime);
  const advice = '<a href="#' + suggestion.id + '">「测试建议 · ' + h(suggestion.title) + '」</a>';
  return '<div><dt>验证</dt><dd><a href="#verify-project-' + index + '">' + h(build + '；' + device)
    + '</a>' + '，测试建议见' + advice + '</dd></div>';
}

function renderChanges(projects) {
  const cards = [];
  const tally = changeTally(projects);
  for (const [index, project] of projects.entries()) {
    const extra = project.progressSnapshot.value?.testSuggestions;
    if (extra !== undefined && (!Array.isArray(extra) || extra.some(item => typeof item !== 'string')))
      throw new Error('工程 ' + project.projectKey + '：progress.testSuggestions 必须为字符串数组');
    project.suggestions = [];
    const owners = new Map();
    const suggestionFor = (key, title, notes) => {
      const group = { title, notes, id: 'suggestion-' + index + '-' + key, card: changeCardAnchor(index, key) };
      project.suggestions.push(group);
      return group;
    };
    const byId = new Map(project.rows.map(row => [row.rowId, row]));
    const name = projects.length > 1 ? h(project.projectKey) + ' · ' : '';
    for (const [g, group] of project.groups.entries()) {
      const rows = group.rowIds.map(id => byId.get(id)).filter(row => row?.result['处理结论'] === '已适配');
      if (!rows.length) continue;
      const states = rows.map(row => project.rowStates.get(row.rowId));
      const reason = narrativeFor(project.input, group)?.business || states[0]?.reason;
      const titles = uniqueNotes(states.map(state => state?.reportSummary ?? ''));
      const heading = titles.length === 1 && states.every(state => state?.reportSummary?.trim()) && !rows.some(row => project.reviewRowIds.has(row.rowId)) ? titles[0] : changeTitle(group);
      const specs = (project.specSuggestions ?? []).filter(spec => rows.some(row => spec.rowIds.includes(row.rowId)));
      const notes = uniqueNotes(specs.flatMap(spec => spec.notes));
      if (!notes.length) {
        const locations = uniqueNotes(rows.map(row => row.cells['Code Location'])).join('、');
        notes.push('在升级后的设备上触发「' + changeTitle(group) + '」涉及的功能，检查' + (locations ? locations + ' 对应的' : '') + '调用结果是否符合已确认的适配方案，并在最低兼容版本上复测。');
      }
      const suggestion = suggestionFor(g, specs.length === 1 ? specs[0].title : changeTitle(group), notes);
      const scanLinks = [...new Set(rows.map(row => project.changeAnchors?.get(row.rowId)).filter(Boolean))]
        .map(anchor => ' <a href="#' + anchor + '">变更扫描详情</a>').join('');
      cards.push('<article class="result" id="' + suggestion.card + '"><div class="result-inner"><div class="chg-card"><h3 class="chg-title">' + name + h(heading) + '</h3>'
        + codeDetails(project, index, rows, owners, suggestion.card) + '<dl class="chg-meta">' + (reason ? '<div><dt>原因</dt><dd>' + h(reason) + '</dd></div>' : '')
        + '<div><dt>对应变更</dt><dd>' + changeHeading(group, rows) + scanLinks + '</dd></div>' + changeVerification(project, index, suggestion)
        + '</dl></div></div></article>');
    }
    const config = configurationChange(project);
    if (config) {
      const { target } = project.versionDisplay;
      const hunks = project.changeHunks?.get('build-profile.json5') ?? [];
      const selected = new Map();
      for (const hunk of hunks) {
        if (target && hunk.lines.some(line => line.mark === '+' && /targetSdkVersion["']?\s*:\s*["']?([^"',\s}]+)/.exec(line.value)?.[1] === target))
          selected.set(hunk, new Map());
      }
      const matched = selected.size > 0;
      const replaced = [...selected.keys()].some(hunk => hunk.lines.some(line => line.mark === '-' && line.value.includes('targetSdkVersion')));
      const title = matched ? '根目录 build-profile.json5：' + (replaced ? '修改' : '新增') + ' targetSdkVersion' : '工程配置';
      const reason = matched ? config.split('回读依据：')[0].replace(/^已实施[：:]/, '') : '按确认的方案调整工程配置。';
      const suggestion = suggestionFor('config', matched ? 'target 升级后的安装与启动' : title, [
        '重新构建并核对安装包的 ' + (target ? 'target 版本为 ' + target : '配置与已确认的修改一致') + '，在目标版本和最低兼容版本的设备上分别安装并启动，确认首页正常加载。'
      ]);
      cards.push('<article class="result" id="' + suggestion.card + '"><div class="result-inner"><div class="chg-card"><h3 class="chg-title">' + name + title + '</h3>'
        + changeDetails(project, selected, matched ? [] : [config], owners, suggestion.card)
        + '<dl class="chg-meta"><div><dt>原因</dt><dd>' + h(reason) + '</dd></div>' + changeVerification(project, index, suggestion)
        + '</dl></div></div></article>');
    }
  }
  const legend = ' · 代码里 <b class="lg-del">红色</b>是改动前的写法，<b class="lg-add">绿色</b>是改动后的写法';
  return panel('changes-title', '本次适配', cards.length ? '<div class="assessment-list">' + cards.join('') + '</div>'
    : '<p class="caption">暂无已登记的适配改动。</p>', (tally || '暂无已登记的改动') + legend);
}

function renderVerification(projects) {
  const section = (title, note, content) => `<section class="verify-block"><div class="subsec-heading"><h3>${title}</h3><span class="caption">${note}</span></div>${content}</section>`;
  const table = (status, details) => `<div class="verify-table-wrap"><table class="verify-table status-table"><colgroup><col style="width:18%"><col></colgroup><thead><tr><th>状态</th><th>说明</th></tr></thead><tbody><tr><td data-label="状态">${upgradeStatus(status)}</td><td data-label="说明">${details}</td></tr></tbody></table></div>`;
  const single = projects.length === 1;
  // 状态表的说明列只放文字摘要；明细放在表下方的独立区块，避免表格里再套表格，窄屏下也不会把外层表撑开。
  const extra = content => content ? `<div class="verify-extra">${content}</div>` : '';
  const evidenceOf = items => {
    const parts = items.map(item => [item, verificationEvidence(item)]).filter(([, content]) => content);
    return parts.map(([item, content]) => (parts.length > 1 ? `<h4>${h(item.name)}</h4>` : '') + content).join('');
  };
  const body = projects.map((project, index) => {
    const { builds, devices, runtime } = verificationFacts(project);
    const other = project.verification.filter(item => !builds.includes(item) && !devices.includes(item));
    const testReport = project.testReportLink ? '<p>' + project.testReportLink + '</p>' : '';
    const count = testCount(project);
    const skipped = '本次没有在真机上运行。' + (count ? '请结合「<a href="#follow-up-' + index + '">用户测试建议</a>」中的 ' + count + ' 项测试进行真机回归。' : '');
    const warning = project.warning ? '<p id="verification-warning-' + index + '">' + h(project.warning) + '</p>' : '';
    const stages = builds.filter(item => item.kind === 'build' || item.phase || !['NOT_RUN', '待核对'].includes(item.status));
    const buildMore = buildComparison(project, stages, verificationSummary, renderBuildIssues)
      + builds.filter(item => !stages.includes(item) && !devices.includes(item) && item.details)
        .map(item => verificationSummary(item, true)).join('')
      + uniqueNotes(project.gaps.filter(gap => /^未执行编译构建/.test(gap)))
        .map(gap => '<p class="caption">' + h(gap) + '</p>').join('')
      + other.filter(item => !project.device || item.name !== '设备验证范围').map(renderVerificationEntry).join('');
    let deviceText, deviceMore;
    if (project.device) {
      const model = project.device;
      deviceText = `<p>${h(deviceSummary(model))}</p>` + testReport;
      deviceMore = verificationPanel(model, index);
    } else {
      deviceText = testReport + (devices.map(item => verificationSummary(item)).join('') || (statusText(runtime) === '未执行' ? skipped : '未取得真机验证证据。'));
      deviceMore = evidenceOf(devices);
    }
    return '<div id="verify-project-' + index + '">' + (single ? '' : '<h3>' + h(project.projectKey) + '</h3>') + warning
      + section('编译构建', stages.length ? '各阶段的构建结果与完整日志' : '', extra(buildMore || '<p>未取得构建记录。</p>'))
      + section('真机执行', '设备上的运行与功能场景验证', table(runtime, deviceText) + extra(deviceMore)) + '</div>';
  }).join('');
  return panel('verification-title', '验证结果', body, '', 'verification');
}

function renderAppendix(projects) {
  const files = projects.map(p => {
    const links = [...new Set([...p.links, ...(p.scanEvidence?.links ?? []), ...p.verification.flatMap(v => v.evidence), p.testReportLink].filter(Boolean))];
    return `<h3>${projects.length > 1 ? h(p.projectKey) + ' · ' : ''}相关文件</h3><ul class="todo-list">${links.map(link => `<li>${link}</li>`).join('')}</ul>`;
  }).join('');
  const definitions = facts([['扫描范围', '每条原始 CSV 记录计一处调用。同一位置涉及多项变更时分别统计。调用列为“—”的条目只计入变更项数。'],
    ['处理结果', '适配总览按调用统计，本次适配中的配置改动按工程和配置文件去重。保留默认行为指已确认接受新行为且未修改的调用。其余无需适配的记录归入无需处理。'],
    ['验证', '构建与设备验收分别依据本次回执和审计记录。']]);
  return panel('appendix-title', '附录', `<div class="overview-notes-grid"><div class="overview-card"><h3>口径</h3>${definitions}</div><div class="overview-card">${files}</div></div>`);
}

function renderNavigation(title, dependencies) {
  const items = [['projects-title','适配总览'], ['decisions-title','用户确认记录'], ['changes-title','本次适配'],
    ['scan-title','变更扫描'],
    ['verification','验证结果'], ['follow-up-title','用户测试建议'], ...(dependencies ? [['third-party-libs','三方库依赖']] : []), ['appendix-title','附录']];
  return navigation(title, items);
}

function renderFollowUp(projects) {
  const parts = projects.map((project, index) => {
    const cards = project.suggestions.map(({ title, notes, id, card }, order) =>
      '<div class="followup-group" id="' + id + '"><div class="followup-group-head"><a href="#' + card + '">' + (order + 1) + ' · ' + h(title)
      + '</a><span class="followup-group-type type-info">建议测试</span></div>'
      + '<ol class="followup-test-list">' + notes.map(item => '<li><span>' + h(item) + '</span></li>').join('') + '</ol></div>'
    ).join('');
    const heading = '<h3 id="follow-up-' + index + '"' + (projects.length === 1 ? ' class="visually-hidden"' : '') + '>'
      + h(project.projectKey) + ' · 测试建议 · ' + testCount(project) + ' 条</h3>';
    return '<section class="follow-up-project" aria-labelledby="follow-up-' + index + '">' + heading
      + '<div class="followup-groups">' + (cards || '<p class="caption">本次没有需要回归测试的已登记改动。</p>') + '</div></section>';
  });
  const total = projects.reduce((n, project) => n + testCount(project), 0);
  return panel('follow-up-title', '用户测试建议', parts.join(''), '与「本次适配」各改动对应的测试建议 ' + total + ' 条');
}

export function validateReportHtml(html, expectedRows = null) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  if (!head || !/<style\b[^>]*>\s*\S[\s\S]*?<\/style>/i.test(head)) throw new Error('最终 HTML 缺少完整内联样式');
  const controls = html.includes('class="word-nav"');
  const checked = controls ? html.replace(scanScript, '') : html;
  if ((controls && checked === html) || /<script\b/i.test(checked) || [...html.matchAll(/<[a-z][^>]*>/gi)].some(([tag]) => /\son\w+\s*=|(?:href|src)\s*=\s*["']?javascript:/i.test(tag)))
    throw new Error('最终 HTML 只允许内置的适配报告交互脚本');
  if (/<link\b[^>]*rel=["']stylesheet["']/i.test(html)) throw new Error('最终 HTML 不能依赖外部样式');
  for (const tag of ['html', 'head', 'body', 'main']) {
    if ((html.match(new RegExp(`<${tag}(?:\\s|>)`, 'gi')) ?? []).length !== 1
      || (html.match(new RegExp(`</${tag}>`, 'gi')) ?? []).length !== 1) throw new Error(`最终 HTML 的 ${tag} 结构不完整`);
  }
  if (/模板预览|待填写/.test(html)) throw new Error('最终 HTML 仍有模板残留');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => decode(m[1]));
  if (new Set(ids).size !== ids.length) throw new Error('最终 HTML 包含重复 ID');
  if (expectedRows) {
    const actual = [...html.matchAll(/<tr data-source="([^"]+)" data-row-id="([^"]+)"/g)]
      .map(m => JSON.stringify([decode(m[1]), decode(m[2])]));
    const expected = expectedRows.map(row => JSON.stringify([row.projectKey, row.rowId]));
    if (new Set(actual).size !== actual.length || actual.length !== expected.length || expected.some(key => !actual.includes(key)))
      throw new Error('最终 HTML 的逐行覆盖不完整或重复');
  }
}

async function collectProject(participant, input, mode, reportDirectory, task, {state:providedState=null,generatedCsv=null,officialBehavior}={}) {
  const layout = participant.outputLayout, gaps = [], links = [];
  async function resource(file, label, required = true) {
    if (!file || !await exists(file)) {
      if (required) gaps.push(`证据缺失：${file ?? label}`);
      return h(`${label}（证据缺失）`);
    }
    const relative = path.relative(reportDirectory, file);
    if (path.isAbsolute(relative)) { gaps.push(`证据跨盘，未生成相对链接：${file}`); return h(`${label}：${file}`); }
    return `<a href="${h(relative.split(path.sep).map(encodeURIComponent).join('/'))}">${h(label)}</a>`;
  }
  const model = { mode, projectKey: participant.projectKey, input, gaps, rows: [], groups: [], classifications: new Map(), links,
    configuration: { ...input.configuration }, verification: [], statistics: null, status: participant.status,
    progressSnapshot: await readProgress(layout?.progressPath ?? path.join(task.taskDirectory, mode, participant.projectKey, 'progress.json')),
    snapshots: [], pendingCount: 0, pendingCounts: {}, approvedItems: [], approvedSharedItems: [], repairDecisions: [],
    officialBehavior: new Map(), rowStates: new Map(), reviewRowIds: new Set() };
  model.product = participant.inputs?.product;
  model.scanDirectory = scanDirectoryLabel(participant, null, false);
  for (const entry of input.verification ?? []) {
    const evidence = [];
    for (const file of entry.evidence ?? []) evidence.push(await resource(path.resolve(layout?.deliveryDirectory ?? participant.projectRoot, file), path.basename(file)));
    model.verification.push({ ...entry, evidence });
  }
  if (!layout || !await exists(layout.rawCsv)) {
    gaps.push(`原始扫描未取得：${participant.status}`);
    if (mode === 'deprecated') model.scanFailure = participant.attempts?.findLast(item => item.scanPurpose === 'initial')?.error?.message;
    model.snapshots.push(model.progressSnapshot);
    if (mode === 'upgrade') {
      // 未扫描/仅导入路径不经过 readTaskView，版本缺口在此补齐，与正常路径共用同一结论。
      const missing = upgradeVersionDisplay({ versions: model.progressSnapshot.value?.versions ?? {}, configuration: input.configuration }).missing;
      if (missing.length) gaps.push(configurationGapLabel(missing));
    }
    return model;
  }
  const state = providedState ?? await readTaskView(participant, mode), { raw, inspected } = state;
  if (mode === 'upgrade') {
    model.projectRoot = participant.physicalRoot ?? participant.projectRoot;
    model.csvOnly = participant.status === 'IMPORTED' && !state.scanMetadata;
    model.changelogAssessmentRows = state.changelogAssessmentRows;
  }
  model.scanDirectory = scanDirectoryLabel(participant, state.scanMetadata?.sourceScope, true);
  if (!providedState) {
    const authoritative=state.reportData;
    for (const key of ['oldTarget','target','compatible']) if(authoritative.configuration[key]) {
      if (input.configuration?.[key] && !equalData(input.configuration[key], authoritative.configuration[key])) throw new Error(`旧报告配置与当前进度冲突：${key}`);
      model.configuration[key]=authoritative.configuration[key];
    }
    if (state.progress.value?.configurationImplementation) {
      if (input.configuration?.implementation && input.configuration.implementation!==authoritative.configuration.implementation) throw new Error('旧报告配置实施说明与当前进度冲突');
      model.configuration.implementation=authoritative.configuration.implementation;
    }
    for (const group of inspected.groups) {
      const current=narrativeFor(authoritative,group), supplied=narrativeFor(input,group);
      for (const key of ['before','after','targetIsolation']) if(current?.[key]) {
        if (supplied?.[key] && supplied[key]!==current[key]) throw new Error(`旧报告说明与当前分组冲突：${key}`);
        if (supplied) supplied[key]=current[key];
        else { input.changes ??= []; input.changes.push(current); break; }
      }
      const linked=state.records.some(entry=>entry.value?.assessmentSource && entry.value.rowResults.some(row=>group.rowIds.includes(row.rowId)));
      if (linked && supplied) {
        for (const key of ['business','compatibility','gaps']) {
          if (key==='business' && current[key]===undefined) continue;
          if (supplied[key] && supplied[key]!==current[key]) throw new Error(`旧报告说明与当前分组冲突：${key}`);
          supplied[key]=current[key];
        }
        // Explicit decisions are authoritative; legacy prose cannot invent approval.
        supplied.approval='';
      }
    }
    const decisions = state.progress.value?.decisions;
    const skippedComparison = decisions?.runtime?.mode === 'COMPARE' && decisions.runtime.environment?.status === 'SKIPPED';
    if (state.progress.value?.verificationSources?.length || decisions?.baselineBuild || skippedComparison) {
      for (const old of input.verification ?? []) {
        const current=authoritative.verification.find(item=>item.name===old.name);
        if (current && old.status && old.status!=='待核对' && old.status!==current.status) throw new Error('旧报告验证结论与真实证据冲突');
      }
      model.verification=[];
      for (const entry of authoritative.verification) model.verification.push({...entry,evidence:await Promise.all(entry.evidence.map(file=>resource(file,path.basename(file))))});
    }
  }
  model.progressSnapshot = state.progress; model.snapshots = state.snapshots; model.pendingCount = state.pendingCount;
  if (mode === 'upgrade' && (state.testPublished || state.progress.value?.verificationSources?.some(item => item.kind === 'runtime'))) {
    const current = taskTestReportPath(layout, task);
    const file = await exists(current) ? current : path.join(layout.deliveryDirectory, 'test-report.html');
    if (await exists(file)) {
      model.snapshots.push({ file, hash: sha256(await readFile(file)) });
      model.testReportLink = await resource(file, '设备验收测试报告');
    }
  }
  if (mode==='upgrade') model.device=await independentVerification(state,resource);
  model.solutionSources = new Map();
  for (const { value } of state.records) if (value?.solutionSource !== undefined) {
    for (const row of value.rowResults) model.solutionSources.set(row.rowId, value.solutionSource);
  }
  model.prefilterRules = new Map();
  for (const { value } of state.records) if (value?.changelogAssessment?.prefilter) {
    for (const row of value.rowResults ?? []) model.prefilterRules.set(row.rowId, value.changelogAssessment.prefilter.ruleId);
  }
  model.rowStates=state.canonical; model.reviewRowIds=state.reviewRowIds;
  model.ruleGaps = state.ruleGaps;
  model.rnohReviews = state.rnohReviews;
  model.scanMetadata = state.scanMetadata;
  model.scanEvidence = { ...state.scanEvidence,
    links: await Promise.all(state.scanEvidence.sources.map(file => resource(file, path.basename(file)))) };
  model.pendingCounts=state.pendingCounts;
  const repair=state.progress.value?.decisions?.repair;
  model.approvedItems=[...(repair?.approvedItems ?? []),...(repair?.declinedItems ?? [])].filter(item=>activeDecision(item,repair) && state.records.some(record=>
    record.value?.id===item.groupId && record.value?.assessmentSource?.sha256===item.assessmentSha256));
  if (mode === 'upgrade' && model.approvedItems.length)
    model.repairDecisions = await reportRepairDecisions(state, model.approvedItems, gaps);
  const currentSpec = state.specSource?.proposal;
  model.sharedOptions = currentSpec?.sharedItems;
  if (currentSpec) model.specSuggestions = specTestSuggestions(state);
  model.approvedSharedItems=[...(repair?.approvedSharedItems ?? []),...(repair?.declinedSharedItems ?? [])].filter(item=>activeDecision(item,repair)
    && (currentSpec && usesVersionedSpec(currentSpec) ? currentSpec.sharedItems.some(option=>option.id===item.id)
      : item.proposalSha256===repair?.proposal?.sha256));
  model.classifications = new Map(state.classifications); gaps.push(...state.gaps);
  const projected = new Map(state.projectedRows.map(result => [result.rowId, result]));
  model.rows = inspected.rows; model.groups = inspected.groups; model.statistics = inspected.statistics;
  for (const row of inspected.rows) for (const gap of row.gaps) gaps.push(`${row.rowId}：${gap}`);
  model.rawCsvLink = await resource(layout.rawCsv, mode === 'upgrade' ? path.basename(layout.rawCsv) : '原始扫描');
  model.specLink = state.specSource ? await resource(state.specSource.source.plan, '方案 spec') : '';
  links.push(model.rawCsvLink);
  if (mode === 'upgrade') links.push(model.specLink || await resource(repair?.plan ?? layout.specPath, '方案 spec', false));
  else if (repair?.plan) links.push(await resource(path.resolve(layout.deliveryDirectory, repair.plan), '迁移方案'));
  const adaptedPath=generatedCsv?.output ?? state.progress.value?.delivery?.adaptedCsv ?? layout.adaptedCsv;
  const prefix = input.resultColumnPrefix ? `${input.resultColumnPrefix} ` : '';
  let adapted = null;
  let adaptedById = null;
  if (await exists(adaptedPath)) {
    const bytes = await readFile(adaptedPath);
    adapted = readScanInput(bytes);
    const hash = sha256(bytes);
    if (generatedCsv && hash !== generatedCsv.sha256) throw new Error(`结果CSV已变化：${adaptedPath}`);
    model.snapshots.push({file:adaptedPath,hash});
    if (mode === 'upgrade' && adapted.headers.includes('评估结论') && !raw.headers.includes('评估结论')) {
      if (prefix) throw new Error(`行为结果CSV已有标准结果列：${participant.projectKey}`);
      adaptedById = matchUpgradeResultRows(raw, adapted, projected, {
        classifications: model.classifications, screenshots: state.screenshots, assessmentOnly: Boolean(generatedCsv),
        context: `工程 ${participant.projectKey}，${adaptedPath}：`,
      });
    } else {
      if (adapted.rows.length !== raw.rows.length || raw.headers.some((header, i) => adapted.headers[i] !== header)
        || raw.rows.some((row, i) => raw.headers.some(header => row[header] !== adapted.rows[i][header]
          && !(mode === 'deprecated' && header === 'Title' && titleText(row[header]) === adapted.rows[i][header]))))
        throw new Error(`结果 CSV 原列与原始行不对应：${participant.projectKey}`);
      const required = ['处理结论', '处理说明', '后续事项', ...(mode === 'deprecated' ? ['Row ID', ...deprecatedFacts] : [])];
      if (required.some(header => !adapted.headers.includes(prefix + header) || raw.headers.includes(prefix + header)))
        throw new Error(`结果列缺失或与原列冲突，请明确 resultColumnPrefix：${participant.projectKey}`);
    }
    links.push(await resource(adaptedPath, '逐行结果'));
  } else gaps.push(`结果 CSV 缺失：${adaptedPath}`);
  if (generatedCsv) { model.generatedCsv=generatedCsv; if (generatedCsv.thirdParty) model.generatedThirdPartyCsv=generatedCsv.thirdParty; }
  const legacy = classificationMap(input.rowClassifications ?? [], new Set(raw.rowIds), participant, '报告 JSON');
  for (const [id, category] of legacy) {
    if (model.classifications.has(id) && model.classifications.get(id) !== category)
      throw new Error(`工程 ${participant.projectKey}；报告 JSON；rowId=${id}；分类与分组冲突：${category}，期望 ${model.classifications.get(id)}`);
    if (!model.classifications.has(id)) gaps.push(`评估待定，缺少分组依据：${id}`);
  }
  for (const [i, row] of model.rows.entries()) {
    if (mode === 'upgrade' && !model.classifications.has(row.rowId)) gaps.push(`评估依据缺失：${row.rowId}`);
    if (mode === 'upgrade' && model.classifications.get(row.rowId) === '待分类') gaps.push(`评估待定：${row.rowId}`);
    const values = adaptedById ? adaptedById.get(row.rowId) : adapted?.rows[i];
    const fields = ['处理结论', '处理说明', '后续事项', ...(mode === 'deprecated' ? deprecatedFacts : [])], expected = projected.get(row.rowId);
    if (!adaptedById && values && expected && fields.some(key => mode === 'upgrade'
      ? !matchesUpgradeResult(key, values[prefix + key], expected[key]) : values[prefix + key] !== expected[key]))
      throw new Error(`工程 ${participant.projectKey}；${layout.adaptedCsv}；rowId=${row.rowId}；CSV处理结论或说明与分组逐行判断冲突`);
    row.result = expected ?? (values ? Object.fromEntries(fields.map(key => [key, values[prefix + key]]))
      : { 处理结论: mode === 'upgrade' ? '待决策' : 'EVIDENCE_GAP', 处理说明: '结果表缺失，本行尚无可核对结论', 后续事项: '补齐逐行结果' });
    if (state.canonical.has(row.rowId) && unresolvedOutcome(state.canonical.get(row.rowId).outcome, mode))
      gaps.push(`逐行判断尚有待办：${row.rowId}`);
    const next = mode === 'upgrade' ? row.result['后续事项'] : state.canonical.get(row.rowId)?.next;
    if (next?.trim()) gaps.push(`逐行后续事项：${row.rowId}：${next}`);
    const allowed = mode === 'upgrade' ? ['无需适配', '已适配', '待决策','未实施','仅提示'] : deprecatedStates;
    if (!allowed.includes(row.result['处理结论']) || !row.result['处理说明']?.trim()) throw new Error(`非法逐行结果：${row.rowId}`);
    if (mode === 'deprecated' && values && (values[prefix + 'Row ID'] !== row.rowId || values[prefix + '处理来源'] !== 'MODEL_ASSESSED'))
      throw new Error(`废弃结果身份或处理来源不匹配：${row.rowId}`);
  }
  if (mode === 'upgrade' && state.progress.value) {
    for (const group of state.progress.value.groups ?? []) {
      if (!group.record) continue;
      const file = path.resolve(layout.deliveryDirectory, group.record);
      if (relativePathInside(layout.deliveryDirectory, file) === null) throw new Error('进度分组路径越界');
      links.push(await resource(file, `分组 ${group.id ?? group.record}`));
    }
  } else if (!state.progress.value) gaps.push(`进度文件缺失：${layout.progressPath}`);
  for (const item of input.classificationEvidence ?? []) links.push(await resource(path.resolve(layout.deliveryDirectory, item), '分类依据'));
  for (const group of mode === 'upgrade' ? model.groups : []) {
    if (model.changelogAssessmentRows && group.rowIds.every(id => model.changelogAssessmentRows.has(id))) continue;
    if (!model.csvOnly && !isRnohRuleId(group.ruleId)) {
      const record = state.records.find(({ value }) => value?.rowResults?.some(row => group.rowIds.includes(row.rowId)))?.value;
      const official = await officialBehavior(group, record, state.scanMetadata?.officialComparison);
      if (official) {
        model.officialBehavior.set(group.identity ?? group.rowIds[0], official);
        for (const snapshot of official.snapshots) if (!state.snapshots.some(entry => entry.file === snapshot.file && entry.hash === snapshot.hash))
          state.snapshots.push(snapshot);
      } else gaps.push(`官方原文待核对：${group.ruleId ?? group.titles.join(' / ')}`);
      continue;
    }
    const narrative = narrativeFor(input, group);
    if (!narrative || !narrative.before || !narrative.after || !narrative.targetIsolation)
      gaps.push(`变更业务说明缺失：${group.ruleId ?? group.titles.join(' / ')}`);
  }
  if (mode === 'upgrade' && (configurationChange(model) || model.rows.some(row => row.result['处理结论'] === '已适配')))
    model.changeHunks = await readChangeHunks(layout, model, resource);
  if (mode === 'deprecated') {
    model.migration = await migrationEvidence(state, resource);
    model.migration.decisions = migrationDecisions(model);
    const unconfirmed = model.rows.filter(row => row.result['处理结论'] === 'MODIFIED' &&
      !model.migration.decisions.covered.has(row.rowId));
    const missingCompatibility = model.rows.filter(row => row.result['处理结论'] === 'MODIFIED' && !row.result['兼容性说明']?.trim());
    if (missingCompatibility.length) gaps.push(`${missingCompatibility.length} 处修改缺少兼容依据，请核对替代接口的最低版本和低版本回退。`);
    if (unconfirmed.length) gaps.push(`${unconfirmed.length} 处修改需核对批准范围，详见调用明细。`);
    gaps.push(...model.migration.gaps);
    const incomplete = state.scanMetadata && coverageProblem(state.scanMetadata);
    if (incomplete && !state.scanEvidence.gaps.length) gaps.push(incomplete);
    const display = upgradeVersionDisplay({ versions: state.progress.value?.versions, configuration: model.configuration });
    model.versionDisplay = display;
    if (display.missing.length) gaps.push(configurationGapLabel(display.missing));
  }
  model.reportInputs=deliveryInputs(state);
  if (model.migration) model.reportInputs.buildSources = model.migration.buildSources;
  model.gaps = [...new Set(gaps)];
  return model;
}

function renderOfficialBehavior(official) {
  if (!official) return '<p>官方原文待核对</p>';
  const comparison = official.before && official.after
    ? `<p class="official-excerpt">变更前：${h(official.before)}</p><p class="official-excerpt">变更后：${h(official.after)}</p>`
    : official.comparisonTable ? `<p class="official-excerpt">${h(official.comparisonTable)}</p>` : '';
  return comparison + `<p>target 隔离：${h(official.target)}</p>`;
}

const prefilterNotes = {
  builtinTextStyle: '依据静态预筛（默认显示效果变更，无需逐文件代码适配）直接登记为无需适配' };

// 预筛命中后的报告提醒：命中行仍登记为「无需适配」，但需要让用户在报告中看到人工评估提示。
const prefilterReminders = {
  builtinTextStyle: '内置文本样式优化（孤字换行/小语种行高/音节换行）可能改变组件布局大小，请根据实际显示效果人工评估并调整布局',
};

function assessmentSkipNote(project, group) {
  const rules = new Set(group.rowIds.map(id => project.prefilterRules?.get(id)).filter(Boolean));
  if (rules.size === 1) {
    const [rule] = rules;
    if (prefilterNotes[rule]) return `${prefilterNotes[rule]}。`;
  }
  return '依据 changelog 标记直接登记为无需适配。';
}

function assessmentReminder(project, group) {
  const rules = new Set(group.rowIds.map(id => project.prefilterRules?.get(id)).filter(Boolean));
  if (rules.size !== 1) return '';
  const [rule] = rules;
  return prefilterReminders[rule] ? `<p class="prefilter-reminder"><strong>提醒</strong>${h(prefilterReminders[rule])}</p>` : '';
}

function renderApplicabilityExclusions({ exclusions }, upgrade = false) {
  const items = exclusions.map(item => {
    const url = entryUrl(item.url), title = h(item.title), proof = item.applicabilityProof;
    const reason = item.reason === 'STAGE_MODEL_CONFIRMED' ? '已确认采用 Stage 模型' : item.reason;
    if (upgrade) {
      const scope = proof?.modules?.length ? '适用模块：' + h(proof.modules.join('、')) : '';
      return scanReviewRow({ title: item.title, url, ruleId: item.ruleId, version: item.changedInSdk,
        result: '工程排除', reason, detail: '<p>' + h(reason) + '</p>' + (scope ? '<p>' + scope + '</p>' : '') });
    }
    return `<li>${url ? `<a href="${h(url)}">${title}</a>` : title} · <code>${h(item.ruleId)}</code> · ${h(reason)}`
      + (proof?.modules?.length ? `。适用范围 ${h(proof.modules.join('、'))}` : '') + '</li>';
  });
  return upgrade ? items.join('') : `<ul>${items.join('')}</ul>`;
}

function renderKotlinBinding(row) {
  const binding = row.evidence?.kotlinBinding;
  if (!binding || !isKotlinScanFinding(row.evidence)) return '';
  const origin = row.evidence['Detection Source'];
  const label = { KOTLIN_POSIX_STATIC: 'POSIX', KOTLIN_CPF_STATIC: 'CPF 平台绑定', KOTLIN_CINTEROP_STATIC: '项目自建 cinterop' }[origin];
  const details = (Array.isArray(binding.origin) ? binding.origin : []).map(item =>
    [item.abi, item.version ?? binding.version, item.nativeSymbol, item.sdkDeclarationHeader ?? item.header,
      item.definition, item.declarations].filter(part => typeof part === 'string').join(' · ')).filter(Boolean);
  const name = [binding.name, binding.header, ...(Array.isArray(binding.abis) ? binding.abis : [])].filter(part => typeof part === 'string').join(' · ');
  return `<details class="row-evidence"><summary>${h(label)} 扫描证据</summary><p>${h(name)}</p>${
    details.length ? '<ul>' + details.map(item => `<li>${h(item)}</li>`).join('') + '</ul>' : ''}</details>`;
}

function kmpOverview(project) {
  const kmp = project.scanEvidence?.kmp;
  if (!kmp) return '';
  const hits = project.rows.filter(row => isKotlinScanFinding(row.evidence)).length;
  const cpfPending = Array.isArray(kmp.cpf?.coverage) && kmp.cpf.coverage.some(item => ['INDEX_MISSING', 'VERSION_UNRESOLVED'].includes(item.status));
  const jsPending = kmp.kotlinJs?.length;
  const notes = [cpfPending && 'CPF 绑定待核实', jsPending && 'Kotlin/JS 实现待核查',
    kmp.bridgeCandidates?.length && `互操作线索 ${kmp.bridgeCandidates.length} 处`].filter(Boolean);
  if (!kmp.scannedFileCount && !hits) return ['KMP 已识别 · Kotlin 源码未扫描', ...notes].join(' · ');
  const result = hits ? `命中 ${hits} 处` : '已覆盖范围零命中';
  return [`KMP 扫描 ${kmp.scannedFileCount} 个 Kotlin 文件 · ${result}`,
    kmp.status === 'PARTIAL' && '部分覆盖', ...notes].filter(Boolean).join(' · ');
}

function scanCondition(official, narrative, useOfficial) {
  const condition = useOfficial ? official?.target : narrative.targetIsolation?.split(/[。；\n]/, 1)[0];
  if (!condition) return '生效条件待核对';
  const threshold = condition.match(/^官方已做版本隔离，仅在 targetSdkVersion ≥ (.+) 时生效$/);
  return threshold ? `target ≥ ${threshold[1]}` : condition;
}

function scanLocations(rows, outcomes, index) {
  const groups = new Map();
  for (const [i, row] of rows.entries()) {
    const result = outcomes[i];
    if (!groups.has(result)) groups.set(result, new Map());
    const files = groups.get(result);
    const location = row.cells['Code Location'] || `第 ${row.logicalRow} 条`;
    const [, file, line] = location.match(/^([\s\S]*?)(:\d+(?::\d+)?)?$/);
    const key = line ? file : '';
    if (!files.has(key)) files.set(key, []);
    const label = h(line || location);
    files.get(key).push(`<a href="#${reportRowAnchor(index, row)}">${label}</a>`);
  }
  return [...groups].map(([result, files]) => {
    const count = [...files.values()].reduce((n, values) => n + values.length, 0);
    const list = [...files].map(([file, values]) =>
      `<li><code>${h(file)}${values.join(' ')}</code></li>`).join('');
    return `<div class="scan-positions"><strong>${h(result)} ${count} 处</strong><ul>${list}</ul></div>`;
  }).join('');
}

function scanHit(project, index, group, selected, {
  id, official, useOfficial, narrative, notices, label, link, summary, inline, detail, classifications, results,
}) {
  const url = selected.find(row => row.titleUrl)?.titleUrl ?? official?.url;
  const source = url ? `<a class="change-link" href="${h(url)}">官方变更说明</a>` : '';
  const reference = [group.ruleId && `编号 ${h(group.ruleId)}`, source].filter(Boolean).join(' · ');
  const files = new Set(selected.map(row => row.physicalFile).filter(Boolean));
  const calls = `${selected.length} 处` + (files.size ? ` · ${files.size} 个文件` : '');
  const outcomes = selected.map(row => notices.get(row.rowId) ?? project.processing.get(row.rowId));
  const badges = Object.entries(counts(outcomes)).map(([name, count]) => {
    const tone = name === '已修改' || name === '配置适配' ? 'info' : name === '无需处理' ? 'pass' : 'warn';
    return `<span class="status-pill pill-${tone}">${h(name)} ${count} 处</span>`;
  }).join('');
  const impact = narrative.business || project.rowStates.get(selected[0]?.rowId)?.reason || '';
  const reason = impact.match(/^[^。\n]+。?/)?.[0];
  const conditions = scanCondition(official, narrative, useOfficial);
  return `<article class="result scan-entry" id="scan-change-${id}"><details class="report-fold change-fold">
    <summary class="scan-columns hit-columns">
      <h4 class="scan-main" id="${id}">${label}${h(changeTitle(group))}<span class="caption">${reference}</span></h4>
      ${scanCell('生效条件', h(conditions))}${scanCell('调用', calls)}${scanCell('处理结果', `<span class="scan-badges">${badges}</span>`)}
      ${reason ? `<span class="scan-reason"><strong>原因</strong>${h(reason)}</span>` : ''}
    </summary>
    <div class="scan-body">
      <p class="scan-conclusion">评估：${h(countText(classifications))} · 处理：${h(countText(results))}${link}</p>
      <div class="scan-comparison"><div><strong>变更内容</strong><div class="behavior-summary">${summary}</div></div>
      <div><strong>对本工程的影响</strong><p>${h(impact || '尚未记录工程影响。')}</p></div></div>
      ${inline}<strong>涉及位置</strong>${scanLocations(selected, outcomes, index)}${detail}
    </div></details></article>`;
}

function renderUpgradeScan(project, index) {
  const key = project.projectKey, input = project.input;
  const { groups, rows } = project, useOfficial = !project.csvOnly;
  let body = '';
  for (const [g, group] of groups.entries()) {
    const id = `p${index}-g${g}`, selected = rows.filter(row => group.rowIds.includes(row.rowId));
    const narrative = narrativeFor(input, group) ?? {};
    const classifications = selected.map(row => assessmentLabel(project, row.rowId));
    const notices = new Map();
    const inline = groupNotices(project, selected, index, notices);
    const results = selected.map(row => notices.get(row.rowId) ?? row.result['处理结论']);
    const tableRows = selected.map(row => {
      const state=project.rowStates.get(row.rowId);
      const summary=!state?.decisionOutdated && !project.reviewRowIds.has(row.rowId) ? state?.reportSummary?.trim() : '';
      // The CSV retains the full solution. Render it once above the per-location evidence.
      const explanation = notices.has(row.rowId)
        ? row.result['处理说明'].replace(solutionDescription(state.solution), '') : row.result['处理说明'];
      const description=summary ? `<span class="row-report-summary">${linkify(summary)}</span><details class="row-evidence"><summary>完整依据</summary><div class="detail-body">${linkify(explanation)}</div></details>` : linkify(explanation);
      const anchor = ` id="${reportRowAnchor(index, row)}" tabindex="-1"`;
      return `<tr data-source="${h(key)}" data-row-id="${h(row.rowId)}"${anchor}><td><code class="path">${h(row.cells['Code Location'])}</code></td><td>${h(assessmentLabel(project, row.rowId))}</td><td>${linkify(notices.get(row.rowId) ?? row.result['处理结论'])}</td><td>${description}${renderKotlinBinding(row)}</td><td>${linkify(row.result['后续事项'] || '—')}</td></tr>`;
    }).join('');
    const official = useOfficial ? project.officialBehavior.get(group.identity ?? group.rowIds[0]) : null;
    const exempt = project.changelogAssessmentRows && group.rowIds.every(id => project.changelogAssessmentRows.has(id));
    const summary = exempt
      ? `<p>${h(assessmentSkipNote(project, group))}</p>${assessmentReminder(project, group)}<p>${h(selected[0]?.result['处理说明'])}</p>` : useOfficial ? renderOfficialBehavior(official)
      : `<p>变更前：${h(text(narrative.before))}</p><p>变更后：${h(text(narrative.after))}</p><p>target 隔离：${h(text(narrative.targetIsolation))}</p>`;
    const fields = [['版本隔离的说明', narrative.targetIsolation],
      ['评估方案与取舍', narrative.proposal],
      ['批准与决定', groupApproval(project,group,narrative)], ['兼容分析', narrative.compatibility], ['缺口与下一步', narrative.gaps]]
      .filter(([,value]) => Boolean(value?.trim()));
    const detail = `<details class="detail-fold"><summary>逐行依据与处理明细 · ${selected.length} 处</summary><div class="detail-body"><div class="rows-table-scroll" role="region" tabindex="0" aria-labelledby="${id}"><table class="rows-table"><colgroup><col style="width:23%"><col style="width:8%"><col style="width:8%"><col style="width:39%"><col style="width:22%"></colgroup><thead><tr><th>代码位置</th><th>评估分类</th><th>处理结论</th><th>处理说明</th><th>后续事项</th></tr></thead><tbody>${tableRows}</tbody></table></div>
      <div class="change-summary">${fields.length ? facts(fields) : ''}</div></div></details>`;
    const label = project.csvOnly ? sourceLabel('csv', 'CSV 导入') : '';
    // 条目锚点供「本次适配」卡片的「对应变更」跳转；本条目有已修改的行时在标题行的状态文字里回链到对应的改动卡片。
    const anchor = `scan-change-${id}`;
    for (const row of selected) project.changeAnchors?.set(row.rowId, anchor);
    const adapted = selected.filter(row => row.result['处理结论'] === '已适配').length;
    const card = project.groups.findIndex(item => changeKey(item) === changeKey(group));
    const action = selected.some(row => project.rowChanges.get(row.rowId)?.config) ? '已适配' : '已修改';
    const link = adapted && card >= 0 ? ` · <a href="#change-${index}-${card}">${action} ${adapted} 处，见本次适配</a>` : '';
    body += scanHit(project, index, group, selected, {
      id, official, useOfficial, narrative, notices, label, link, summary, inline, detail, classifications, results,
    });
  }
  return body;
}

function renderKmpEvidence(project, index) {
  const { scanEvidence } = project;
  const kmp = scanEvidence?.kmp;
  const hasKotlinRows = project.rows.some(row => isKotlinScanFinding(row.evidence));
  if (!kmp && !hasKotlinRows) return '';
  const kotlinFileCount = kmp?.scannedFileCount;
  const hasKotlinScope = Number.isSafeInteger(kotlinFileCount) && kotlinFileCount > 0;
  const kotlinModules = Array.isArray(kmp?.roots) ? kmp.roots : [kmp?.root];
  const kotlinModuleNames = kotlinModules
    .filter(root => typeof root?.module === 'string' && Number.isSafeInteger(root.scannedFileCount))
    .map(root => h(root.module) + ' ' + h(root.scannedFileCount) + ' 个');
  const kotlinScope = hasKotlinScope ? `<p class="caption">KMP 补扫范围 ${h(kotlinFileCount)} 个 Kotlin 文件${kotlinModuleNames.length ? '（' + kotlinModuleNames.join('、') + '）' : ''}</p>` : '';
  const cpf = kmp?.cpf;
  const releases = Array.isArray(cpf?.releases) ? cpf.releases : [cpf];
  const cpfScope = releases.filter(release => typeof release?.version === 'string' && Array.isArray(release.abis) && release.abis.length)
    .map(release => `<p class="caption">CPF 绑定索引 ${h(release.version)} · ${h(release.abis.join('、'))}</p>`).join('');
  const coverageGaps = Array.isArray(kmp?.gaps) ? kmp.gaps.filter(gap => typeof gap === 'string') : [];
  const gaps = coverageGaps.length ? `<details open><summary>KMP 覆盖缺口 · ${coverageGaps.length} 项</summary><ul>${
    coverageGaps.map(gap => `<li>${h(gap)}</li>`).join('')}</ul></details>` : '';
  const boundaries = Array.isArray(kmp?.limitations) ? kmp.limitations.filter(item => typeof item === 'string')
    .map(item => `<p class="caption">${h(item)}</p>`).join('') : '';
  const artifacts = Array.isArray(kmp?.artifacts) ? kmp.artifacts.filter(item =>
    typeof item?.path === 'string' && typeof item.module === 'string' && typeof item.abi === 'string') : [];
  const publications = artifacts.length ? `<details><summary>Kotlin/Native 发布产物 · ${artifacts.length} 个</summary><ul>${
    artifacts.map(item => `<li><code>${h(item.module)}</code> · ${h(item.abi)} · <code>${h(item.path)}</code></li>`).join('')}</ul></details>` : '';
  const evidence = kmp && scanEvidence?.links?.length ? `<p class="caption">扫描证据 ${scanEvidence.links.join(' · ')}</p>` : '';
  const candidateRows = kmp?.bridgeCandidates;
  const bridges = Array.isArray(candidateRows) ? candidateRows.filter(bridge =>
    typeof bridge?.codeLocation === 'string' && typeof bridge.member === 'string') : [];
  const bridgeList = bridges.map(bridge => `<li><code>${h(bridge.codeLocation)}</code> · <code>${h(bridge.member)}</code></li>`).join('');
  const bridgeEvidence = bridgeList ? `<details><summary>ArkTS 互操作待核对 · ${bridges.length} 处</summary><p class="caption">已定位字面量成员调用。请核对注册的 ArkTS 接收者和实际实现。</p><ul>${bridgeList}</ul></details>` : '';
  const status = hasKotlinRows ? '' : hasKotlinScope ? 'KMP 补扫未命中相关变更。' : '本轮未扫描 Kotlin 源码。';
  return '<details id="kmp-scan-' + index + '"><summary>KMP 补扫</summary>' + status
    + kotlinScope + cpfScope + gaps + bridgeEvidence + publications + boundaries + evidence + '</details>';
}

function gapConclusion({ review, outdated }) {
  if (outdated || review.recheck) return { type: '待复核', reason: '核对依据已变化，需要重新确认。' };
  if (review.outcome === 'PENDING') return { type: '待评估', reason: review.next || '尚未完成工程核对。' };
  const reason = review.reason.trim().replace(/^【[^】]*复核[^】]*】/, '');
  if (review.outcome === 'REPORT_ONLY') return { type: noticeLabel(review.solution), reason };
  const brief = reason.split(/[。；\n]/, 1)[0].trim();
  return { type: '无需处理', reason: brief ? brief + '。' : reason };
}

function scanReviewRow({ title, url, ruleId, version, result, reason, detail }) {
  const reference = [ruleId && `编号 ${h(ruleId)}`, url && `<a class="change-link" href="${h(url)}">官方变更说明</a>`].filter(Boolean).join(' · ');
  const tone = result === '无需处理' || result === '工程排除' ? 'pass' : 'warn';
  const badge = `<span class="scan-badges"><span class="status-pill pill-${tone}">${h(result)}</span></span>`;
  return `<article class="result scan-entry"><details class="report-fold change-fold">
    <summary class="scan-columns hit-columns"><h4 class="scan-main">${h(title)}<span class="caption">${reference}</span></h4>
      ${scanCell('生效条件', version ? '起始版本 ' + h(version) : '待核对')}${scanCell('调用', '—')}${scanCell('处理结果', badge)}
      <span class="scan-reason"><strong>原因</strong>${h(reason)}</span></summary>
    <div class="scan-body">${detail}</div></details></article>`;
}

function renderRuleGapAssessment(entries, projectRoot) {
  return entries.map(({fact,review,outdated,changedFiles}) => {
    const { type, reason } = gapConclusion({review, outdated});
    const needsReview = outdated || Boolean(review.recheck);
    const files = needsReview ? [] : [...new Set((review.inputs ?? []).map(input => relativePathInside(projectRoot, input.file)).filter(Boolean))];
    const locations = review.locations.join('\n');
    const content = needsReview ? '' : review.outcome === 'REPORT_ONLY' ? renderImpact(review, h(locations))
      : `<dl class="review">${reviewField('评估依据',review.reason)}${reviewField('代码位置',locations,'location')}${reviewField('下一步',review.next)}</dl>`;
    const list = (title, items) => items.length
      ? `<strong>${title}</strong><ul class="scan-proof">${items.map(item => `<li>${h(item)}</li>`).join('')}</ul>` : '';
    const body = needsReview ? `<p>补评依据已变化，需复核。${h(changedFiles.map(file => path.basename(file)).join('、'))}</p>`
      : content + list('核对依据', review.evidence) + list('核对过的工程文件', files);
    const reference = fact.sourceReference || (fact.document && [fact.document, fact.startLine].filter(Boolean).join(':'));
    return scanReviewRow({ title: fact.title, url: fact.sourceUrl, ruleId: fact.changeId, version: fact.changedInSdk || fact.version,
      result: type, reason, detail: body + (reference ? '<p class="caption">官方原文位置：' + h(reference) + '</p>' : '') });
  }).join('');
}

function renderCppTextCandidates(candidates = []) {
  if (!candidates.length) return '';
  const byModule = new Map();
  for (const candidate of candidates) {
    if (!byModule.has(candidate.module)) byModule.set(candidate.module, []);
    byModule.get(candidate.module).push(candidate);
  }
  const details = [...byModule].map(([module, rows]) => `<p><strong>${h(module)}</strong></p><ul>`
    + rows.map(row => `<li><code>${h(row.ruleId)}</code> · <code>${h(row.api)}</code> · <code class="path">${h(row.location)}</code></li>`).join('')
    + '</ul>').join('');
  return `<details><summary>C/C++ 文本候选 · ${candidates.length} 条（待人工核对）</summary><div class="detail-body">${details}</div></details>`;
}

const rnohGroup = (project, group) => isRnohRuleId(group.ruleId)
  || group.rowIds.length > 0 && group.rowIds.every(id => isRnohRuleId(project.rows.find(row => row.rowId === id)?.cells['Rule ID']));

function splitRnoh(project) {
  const groups = project.groups.filter(group => rnohGroup(project, group));
  if (!groups.length) return null;
  const ids = new Set(groups.flatMap(group => group.rowIds));
  return { groups, rows: project.rows.filter(row => ids.has(row.rowId)) };
}

const frameworkLabels = { CONFIRMED: '框架已确认传递', UNVERIFIED: '框架源码无法核对', NOT_USED: '当前版本框架未使用' };

function renderRnohAnalysis(project, split, index) {
  const summary = project.scanEvidence?.rnoh;
  const rows = split?.rows ?? [];
  const native = summary?.native?.length ? summary.native.map(item => `${item.version}（${item.form === 'RELEASE_BINARY' ? 'HAR 二进制' : item.form === 'DEBUG_SOURCE' ? '源码' : item.form}）`).join('、') : '未识别';
  const coverage = summary?.coverage ? Object.entries(summary.coverage).filter(([layer]) => layer !== 'business')
    .map(([layer, value]) => `${RNOH_LAYERS[layer] ?? layer}：${value}`).join('；') : '';
  const rules = Array.isArray(summary?.rules) ? summary.rules : [];
  const frameworkOnly = rules.filter(rule => rule.status === 'FRAMEWORK_ONLY');
  const unscanned = rules.filter(rule => rule.status === 'BUSINESS_NOT_SCANNED'), businessScanned = !summary?.coverage || summary.coverage.business === 'SCANNED';
  const classifications = rows.map(row => assessmentLabel(project, row.rowId));
  let body = '<p class="caption">列出 RNOH 框架受行为变更影响后、会改变 RN 业务 JS 表现的代码位置；RNOH 框架源码只作为只读依据，不列为逐行条目。</p>';
  body += facts([['RNOH 原生框架版本', native],
    ['RNOH JS 包', summary?.js ? `${summary.js.packageName ?? ''} ${summary.js.installedVersion ?? summary.js.declaredVersion ?? ''}`.trim() + (summary.js.reactNativeVersion ? `；react-native ${summary.js.reactNativeVersion}` : '') : '未识别'],
    ['扫描状态', summary?.status ?? '未提供'], ['框架依据核对', coverage],
    ['RN 业务 JS 受影响位置', businessScanned ? `${rows.length} 处，涉及 ${split?.groups.length ?? 0} 项变更` : '未检索（未找到 RN JS 工程）'], ['评估分类', countText(classifications)]]);
  if (summary?.gaps?.length) body += `<ul class="todo-list">${summary.gaps.map(gap => `<li>${h(typeof gap === 'string' ? gap : gap.summary ?? JSON.stringify(gap))}</li>`).join('')}</ul>`;
  if (!split) body += businessScanned ? '<p class="summary-text">RN 业务 JS 中未发现受影响位置。</p>'
    : '<p class="summary-text">RN 业务 JS 未检索：未找到 RN JS 工程，下列规则是否影响业务页面未经检索确认。</p>';
  const review = project.rnohReviews ?? null, reviewOf = id => review?.entries.find(entry => entry.id === id) ?? null;
  const verdict = entry => !review ? '' : entry?.review
    ? ` · <strong>${h(rnohConclusionLabels[entry.review.conclusion] ?? entry.review.conclusion)}</strong>（${h(entry.review.evidenceLevel)}）：${h(entry.review.summary)}`
    : entry?.excluded != null ? ` · <strong>已排除</strong>：${h(entry.excluded)}` : ' · <strong>待核对</strong>';
  const ruleLine = rule =>
    `<li><code>${h(rule.ruleId)}</code> · ${h(rule.changedInSdk)} · ${h(rule.title)} · ${h(frameworkLabels[rule.framework?.status] ?? '')}${rule.framework?.locations?.length ? `：<code class="path">${h(rule.framework.locations.slice(0, 3).map(item => item.location).join('、'))}</code>` : ''}${verdict(reviewOf(rule.ruleId))}</li>`;
  if (frameworkOnly.length) body += `<h4>框架整体影响（无对应业务代码位置）</h4><ul>${frameworkOnly.map(ruleLine).join('')}</ul>`;
  if (unscanned.length) body += `<h4>业务 JS 未检索的规则（有业务触发写法，但未找到 RN JS 工程）</h4><ul>${unscanned.map(ruleLine).join('')}</ul>`;
  if (rules.length) body += `<details><summary>RNOH 规则核对 · ${rules.length} 条</summary><div class="detail-body"><ul>${rules.map(rule => {
    const result = rule.status === 'FRAMEWORK_ONLY' ? '框架整体影响' : rule.status === 'FRAMEWORK_NOT_AFFECTED' ? '不影响业务' : rule.status === 'BUSINESS_NOT_SCANNED' ? '业务 JS 未检索' : `业务位置 ${rule.businessCount ?? 0} 处`;
    return `<li><code>${h(rule.ruleId)}</code> · ${h(rule.changedInSdk)} · ${h(rule.title)} · ${h(frameworkLabels[rule.framework?.status] ?? '')}${rule.framework?.count ? ` ${rule.framework.count} 处` : ''} · ${h(result)}</li>`;
  }).join('')}</ul></div></details>`;
  const uncovered = Array.isArray(summary?.uncoveredEntries) ? summary.uncoveredEntries : [];
  const entryLine = entry => `${h(entry.changedInSdk ?? '')}${entry.kit ? ` · ${h(entry.kit)}` : ''} · ${h(entry.title ?? '')} · <code>${h(entry.sourceReference ?? '')}</code>`;
  if (review && (uncovered.length || review.libraries.length)) {
    const { counts } = review, assessed = review.entries.filter(entry => entry.kind === 'ENTRY' && entry.review);
    const detail = entry => `<li>${entryLine(entry)}<br><strong>${h(rnohConclusionLabels[entry.review.conclusion] ?? entry.review.conclusion)}</strong>（${h(entry.review.evidenceLevel)}） · ${h(entry.review.layer)} · 生效条件：${h(entry.review.condition)}<br>${h(entry.review.summary)}${entry.review.proposal ? `<br>方案：${h(entry.review.proposal)}${entry.review.sharedItemId ? `（<code>${h(entry.review.sharedItemId)}</code>）` : ''}` : ''}${entry.review.evidence.length ? `<br><span class="caption">证据：${h(entry.review.evidence.join('；'))}</span>` : ''}</li>`;
    body += `<h4>无 RNOH 规则条目补充核对</h4><p class="summary-text">共 ${counts.rnohReviewCount} 项（含 RNOH 规则 ${frameworkOnly.length + unscanned.length} 项）：逐条核对 ${counts.rnohReviewAssessedCount} 项，成组排除 ${counts.rnohReviewExcludedCount} 项，待核对 ${counts.rnohReviewPendingCount} 项。${review.stale ? '清单已变化，原登记结论未沿用。' : ''}</p>`;
    if (assessed.length) body += `<ul>${assessed.map(detail).join('')}</ul>`;
    if (review.libraries.length) body += `<h4>三方 RN 鸿蒙库</h4><ul>${review.libraries.map(item => detail({ title: item.id.slice(4), review: item })).join('')}</ul>`;
    for (const group of review.excludedGroups) {
      const members = review.entries.filter(entry => entry.excluded !== null && group.entries.includes(entry.id));
      if (members.length) body += `<details><summary>已排除 · ${members.length} 项 · ${h(group.reason)}</summary><div class="detail-body"><ul>${members.map(entry => `<li>${entryLine(entry)}</li>`).join('')}</ul></div></details>`;
    }
    const pending = review.entries.filter(entry => entry.kind === 'ENTRY' && entry.pending);
    if (pending.length) body += `<details><summary>待核对 · ${pending.length} 项</summary><div class="detail-body"><ul>${pending.map(entry => `<li>${entryLine(entry)}</li>`).join('')}</ul></div></details>`;
  } else if (uncovered.length) body += `<details><summary>无 RNOH 规则的变更条目 · ${uncovered.length} 项</summary><div class="detail-body"><ul>${uncovered.map(entry => `<li>${entryLine(entry)}</li>`).join('')}</ul></div></details>`;
  return body;
}

// 构建问题：报错位置由工具从回执日志确定性提取；原因与解决方案是模型用 record-build-analysis 登记的判断，
// 按报错绑定展示成「位置｜错误｜原因｜解决方案」。没登记的编译错误只在标题和遗留事项里标出，不替模型补写。
// 没有登记分析的日志行与日志文件链接默认折叠，只作证据。构建成功时不出现本区块。
function renderBuildIssues(item, migration = false) {
  const problems = item.problems ?? [];
  const notice = item.installFailed
    ? `<p class="caption">依赖下载失败：ohpm install 尝试 ${h(item.installAttempts ?? '未知')} 次均未成功，本次构建未执行；等待用户决定继续下载或跳过下载直接编译。</p>`
    : item.installSkipped
      ? `<p class="caption">依赖下载已跳过（用户决定）：构建在现有依赖状态下执行，通过与否以构建真实退出码为准；因依赖未下载导致的编译问题见下方依赖下载相关条目。</p>` : '';
  if (!problems.length) return notice;
  const analysis = new Map((item.analysis ?? []).map(entry => [entry.key, entry]));
  const has = problem => analysis.has(buildProblemKey(problem));
  const located = problems.filter(problem => problem.location);
  const missing = located.filter(problem => !has(problem));
  const inTable = problem => has(problem) || migration && problem.location;
  const rows = problems.filter(inTable), rest = problems.filter(problem => !inTable(problem));
  const loose = rest.filter(problem => !problem.location).length;
  const title = located.length ? `构建问题 · ${located.length} 处编译错误` : `构建问题 · ${problems.length} 行日志（未定位到文件）`;
  const notes = [missing.length ? `，其中 ${missing.length} 处未登记原因与解决方案` : '',
    located.length && loose ? `；另有 ${loose} 行未定位到文件的日志` : ''].join('');
  const cell = (label, body) => `<td data-label="${h(label)}">${body}</td>`;
  const position = problem => problem.location
    ? `<code class="path">${h(problem.location.file)}:${problem.location.line}${problem.location.column ? `:${problem.location.column}` : ''}</code>` : '未定位到文件';
  // 错误列：原文加续行；位置已在第一列，去掉续行结尾的 At File（整行都是位置的续行不再输出）。
  const message = problem => `${problem.dependency ? '<span class="caption">依赖下载相关</span><br>' : ''}${h(problem.text)}${
    (problem.continuation ?? []).map(line => line.replace(/\s*At File:\s*\S+$/, '').trim()).filter(Boolean)
      .map(line => `<br>${h(line)}`).join('')}`;
  const table = rows.length ? `<table class="project-table" style="margin-top:8px"><colgroup><col style="width:22%"><col style="width:30%"><col style="width:24%"><col style="width:24%"></colgroup>`
    + `<thead><tr><th scope="col">位置</th><th scope="col">错误</th><th scope="col">原因</th><th scope="col">解决方案</th></tr></thead><tbody>${
      rows.map(problem => { const entry = analysis.get(buildProblemKey(problem)) ?? { cause: '待分析', solution: '待确认' };
        return `<tr>${cell('位置', position(problem))}${cell('错误', message(problem))}${cell('原因', h(entry.cause))}${cell('解决方案', h(entry.solution))}</tr>`; }).join('')
    }</tbody></table>` : '';
  const line = problem => {
    const where = [problem.stage, problem.stream && problem.stream !== 'receipt' ? problem.stream : null,
      problem.line ? `L${problem.line}` : null].filter(Boolean).join(' · ');
    const detail = (problem.continuation ?? []).map(item => `<br>${h(item)}`).join('');
    return `<li>${where ? `<span class="caption">[${h(where)}]</span> ` : ''}${h(problem.text)}${detail}</li>`;
  };
  const group = (label, items) => items.length ? `<p class="caption">${label} · ${items.length} 条</p><ul class="todo-list">${items.map(line).join('')}</ul>` : '';
  const restBlock = rest.length ? `<details${rows.length ? '' : ' open'}><summary>其余日志行 · ${rest.length} 条</summary><div class="detail-body">${
    group('依赖下载相关', rest.filter(problem => problem.dependency))}${group('其他构建问题', rest.filter(problem => !problem.dependency))}</div></details>` : '';
  return notice + `<p class="caption">${title}${notes}</p>` + table + restBlock;
}

// 文字摘要：名称、状态、说明和行内证据链接，不含表格和折叠，可以放进「状态｜说明」表。
function verificationSummary(item, buildCell = false) {
  const foldEvidence = item.kind === 'build' || Boolean(item.problems?.length);
  const inlineLinks = !buildCell && !foldEvidence && item.evidence.length ? ` ${item.evidence.join(' · ')}` : '';
  const kmp = item.kotlinBuild;
  const kotlin = kmp ? '<p class="caption">' + h(['Kotlin/Native', 'Gradle ' + [kmp.version, kmp.gradle].filter(Boolean).join(' '),
    kmp.product, kmp.variant, '已声明产物核对 ' + kmp.status, ...(kmp.packages ?? []).map(entry => entry.hap + ' / ' + entry.entry)]
    .filter(Boolean).join(' · ')) + '</p>' : '';
  const linkage = kmp?.linkageLines
    ? `<p class="caption">Gradle 日志中有 ${h(kmp.linkageLines)} 行未链接或缺失符号的提示。请核对受影响的运行路径。</p>` : '';
  const prefix = buildCell ? '' : `${h(item.name)}：${h(text(item.status))}；`;
  return `<p>${prefix}${h(item.details)}${inlineLinks}</p>${kotlin}${linkage}`;
}

// 明细：构建问题表、其余日志行和完整日志文件，放在状态表下方的独立区块，不在表格里套表格。
function verificationEvidence(item) {
  if (item.kind !== 'build' && !item.problems?.length) return '';
  const logs = item.evidence.length ? `<details><summary>完整日志文件</summary><div class="detail-body"><p class="caption">${item.evidence.join(' · ')}</p></div></details>` : '';
  return renderBuildIssues(item) + logs;
}

function renderVerificationEntry(item) {
  return verificationSummary(item) + verificationEvidence(item);
}

// The upgrade report keeps dependency analysis separate from project gaps.
const thirdPartyCell = (label, value) => `<td data-label="${h(label)}">${h(text(value))}</td>`;
const thirdPartyModules = lib => (Array.isArray(lib.modules) ? lib.modules : []).map(name => name === '.' ? '工程根目录' : name);
function thirdPartyModuleCell(row) {
  const modules = thirdPartyModules(row);
  if (modules.length <= 1) return thirdPartyCell('来源模块', modules[0] ?? '—');
  return `<td data-label="来源模块"><details class="third-party-modules"><summary>${modules.length} 个模块</summary><div class="detail-body"><ul>${modules.map(name => `<li>${h(name)}</li>`).join('')}</ul></div></details></td>`;
}

function candidateAdvice(hint) {
  return `${hint.version} 版本在本次升级区间内无影响，可作为升级候选。`;
}

function pendingAdvice({ lib, review, check, hint }) {
  if (hint) return candidateAdvice(hint);
  if (review?.coverageNotice) return '核对未覆盖区间的新增行为变更。';
  if (lib.versionResolved === false || ['LOCK_UNAVAILABLE', 'NOT_INSTALLED'].includes(check?.readStatus))
    return '安装依赖并核对锁文件后重新扫描。';
  if (check?.readStatus === 'LOCK_CHANGED') return '按当前安装锁重新扫描。';
  return '核对库的发布说明或向维护者确认兼容性。';
}

const conclusions = { affected: '受影响', safe: '不受影响', pending: THIRD_PARTY_CONFIRM_LABEL };
const dependencyCategories = new Map([['arkts-native-sysapi', 'ArkTS / 原生系统 API'], ['pure-js-ts', '纯 JS / TS'], ['third-party-framework', '三方框架']]);

// Keep the original wording in the recorded review and CSV.
const reportWording = value => thirdPartyEvaluationText(value).replaceAll('内置分析表', '评估表').replaceAll('内置文本的组件文本样式优化', '组件默认文本样式优化').replaceAll('内置', '自带');
const note = (label, value) => value ? `<p>${label ? `<strong>${label}</strong>` : ''}${h(reportWording(value))}</p>` : '';

function dependencyNotes(row, documents) {
  const { kind, lib, review, check, hint, match, met } = row;
  if (met) return note(null, `库 targetSdkVersion 已达标。库声明的 API 为 ${row.targetApi}，工程目标 API 为 ${row.targetLevel}。`);
  const evidence = note('备注', review?.remarks);
  if (kind === 'safe') {
    const basis = review.reason || `评估记录与安装版本 ${lib.version} 一致，已覆盖本次升级涉及的 SDK 版本。本次未发现影响该版本的行为变更，可保留当前版本。`;
    return note(null, basis) + evidence;
  }
  if (kind === 'pending') {
    return note('原因', thirdPartyConfirmationReason(lib, review, match, check)) + note('建议', pendingAdvice(row)) + evidence;
  }
  const impacts = review.impacts?.length ? review.impacts : [{ impact: impactText(review.evaluation) }];
  const items = impacts.map(({ changedInSdk, changeIds, impact, suggestion }) => {
    const links = changedInSdk ? relatedChanges(documents, changedInSdk, changeIds).map(({ title, url }) =>
      url ? `<a href="${h(url)}" target="_blank" rel="noopener">${h(reportWording(title))}</a>` : h(reportWording(title))) : [];
    const references = links.length ? `<small>官网变更条目 · ${links.join('、')}</small>` : '';
    const head = changedInSdk ? `<h4>变更版本 ${h(changedInSdk)}${references}</h4>` : '';
    return head + note('变更影响', impact) + note('适配建议', suggestion);
  });
  return items.join('') + note('还需核对', review.coverageNotice) + note('可参考版本', hint && candidateAdvice(hint)) + evidence;
}

function missingTargetApi(status) {
  if (status === 'NOT_INSTALLED') return '未安装';
  if (status === 'OK' || status === 'MODULE_JSON_MISSING') return '未声明';
  return status ? '读取失败' : '—';
}

function dependencyTable(rows, documents) {
  if (!rows.length) return '';
  const filter = '<span class="dependency-filter">'
    + '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M1.75 2.5h12.5L9.5 8v4.25l-3 1.5V8z"/></svg>'
    + '<select aria-label="筛选评估结论"><option value="all">全部</option>'
    + Object.entries(conclusions).map(([key, label]) => `<option value="${key}"${rows.some(row => row.kind === key) ? '' : ' disabled'}>${label}</option>`).join('')
    + '</select></span>';
  const headers = ['SDK名称', 'SDK版本', 'SDK-Targetsdkversion', 'SDK标签', '来源模块', '评估结论' + filter, '原因与建议'];
  // A merged name cell can only span versions with the same conclusion.
  const groups = new Map(Object.keys(conclusions).map(kind => [kind, new Map()]));
  for (const row of rows) {
    const byName = groups.get(row.kind);
    const name = row.lib.name;
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(row);
  }
  const renderRow = (row, index, versions) => {
    const { lib, kind, targetApi, anchor } = row;
    const paths = pathsText(lib);
    const chain = paths ? `<p><strong>引入链路</strong>${h(paths)}</p>` : '';
    // Each version has a summary row and an independently expandable explanation.
    const name = index === 0 ? `<th scope="rowgroup" rowspan="${versions.length * 2}"><code>${h(lib.name)}</code></th>` : '';
    return `<tr id="${anchor}" class="dep-${kind}">${name}`
      + `<td data-label="SDK版本"><code>${h(thirdPartyDisplayVersion(lib))}</code></td>${thirdPartyCell('SDK-Targetsdkversion', targetApi ?? '—')}`
      + `${thirdPartyCell('SDK标签', row.type)}${thirdPartyModuleCell(lib)}${thirdPartyCell('评估结论', conclusions[kind])}`
      + `<td data-label="原因与建议"><label class="dependency-reason"><input type="checkbox" aria-controls="${anchor}-notes" aria-label="${h(lib.name)} ${h(thirdPartyDisplayVersion(lib))} 的原因与建议">`
      + '<span>查看详情</span><span>收起详情</span></label></td></tr>'
      + `<tr class="dependency-notes"><td colspan="6" id="${anchor}-notes"><div class="impact-notes">${dependencyNotes(row, documents)}${chain}</div></td></tr>`;
  };
  const body = [...groups.values()].flatMap(byName => [...byName.keys()]
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    .map(name => `<tbody>${byName.get(name).map(renderRow).join('')}</tbody>`)).join('');
  return '<div class="dependency-scroll" role="region" aria-label="三方库评估结果" tabindex="0">'
    + `<table class="third-party-direct"><thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>${body}</table></div>`;
}

async function loadBuiltinCategories() {
  try {
    const { dataset } = await loadThirdPartyAnalysis();
    return new Map(Array.from(dataset.byName, ([name, pkg]) => [name, pkg.category]));
  } catch (error) {
    if (['ENOENT', 'EACCES', 'EPERM', 'THIRD_PARTY_ANALYSIS_INVALID'].includes(error.code)) return new Map();
    throw error;
  }
}

function renderUpgradeDependencies(inventory, current, ordinal, declarations, target, documents, projectName) {
  const { rows: libs, targetLevel } = classifyThirdPartyCoverage(inventory.libs ?? [], target);
  const entries = libs.map((lib, index) => {
    const id = libraryKey(lib), review = current.reviews.get(id), check = current.targetChecks.get(id);
    // An exact assessment takes precedence over a target read only to populate the display column.
    const declaration = declarations?.get(id);
    const coverage = check?.coverage;
    const met = !review && coverage === 'MEETS_TARGET';
    const kind = review?.conclusion === 'AFFECTED' ? 'affected' : met || review?.conclusion === 'NOT_AFFECTED' ? 'safe' : 'pending';
    const targetApi = lib.targetApiLevel ?? check?.targetApiLevel ?? declaration?.targetApiLevel
      ?? missingTargetApi(lib.readStatus ?? check?.readStatus ?? declaration?.readStatus);
    return { lib, review, check, met, kind, targetApi, targetLevel: check?.projectTargetApiLevel ?? targetLevel,
      type: current.labels.get(lib.name) ?? '/', anchor: `dependency-${ordinal}-lib-${index}`,
      match: current.matches[id], hint: current.upgradeHints.get(id) };
  });
  const count = kind => entries.filter(row => row.kind === kind).length;
  const scope = '直接及间接依赖共 ' + libs.length + ' 条';
  const summary = `${scope}，${count('affected')} 个受影响，${count('safe')} 个不受影响，${count('pending')} 个需自行确认。`;
  const stale = current.stale ? `<p class="caption">有 ${current.stale} 条分析结论需按当前扫描区间和依据重新核对。请重新查表并登记。</p>` : '';
  const lockNotice = inventory.status === 'FALLBACK'
    ? '<p class="caption">主工程的 ohpm 锁文件缺失或不可用，清单来自工程模块声明及可读的模块锁文件。可在工程根目录执行 <code>ohpm install</code> 后重新扫描；若安装已完成，直接重新扫描即可。</p>' : '';
  const gaps = (inventory.gaps ?? []).filter(gap => !gap.startsWith('未找到主工程的 ohpm lock'))
    .map(gap => gap.replace(/^\. 的/, '工程根目录的'));
  const gapDetails = gaps.length ? `<details><summary>依赖清单缺口 · ${gaps.length} 条</summary><div class="detail-body"><ul class="todo-list">${gaps.map(gap => `<li>${h(gap)}</li>`).join('')}</ul></div></details>` : '';
  const totals = [libs.length, count('affected'), count('safe'), count('pending')];
  const body = (projectName ? `<p class="caption dependency-summary"><strong>${h(projectName)}</strong><span>${summary}</span></p>` : '')
    + `<div class="tp-summary-chips">${[['affected','fail','受影响'],['safe','safe','不受影响'],['pending','warn','需自行确认']].map(([key, tone, label]) =>
      count(key) ? `<span class="tp-chip tp-chip-${tone}">${label} · ${count(key)} 个</span>` : '').join('')}</div>`
    + `<details class="tp-list-fold" open><summary>依赖清单明细（${entries.length} 个）<span class="tp-fold-hint"></span></summary>${dependencyTable(entries, documents)}</details>${stale}${gapDetails}${lockNotice}`;
  return { summary, totals, body };
}

function renderThirdPartyLibs(views, documents) {
  const sections = [], summaries = [];
  for (const [key, view] of views) {
    const inventory = view.scanEvidence?.thirdPartyLibs;
    if (!inventory) continue;
    const target = view.reportData?.configuration?.target ?? view.progress?.value?.versions?.target;
    const section = renderUpgradeDependencies(inventory, view.dependencyReviews, sections.length, view.targetDeclarations,
      target, documents, views.size > 1 ? key : null);
    sections.push(section.body);
    summaries.push(section);
  }
  if (!sections.length) return { html: '', guide: '' };
  // 多工程时各自的统计跟随工程名，阅读指引使用合计数。
  const [libs, affected, , pending] = summaries.map(section => section.totals)
    .reduce((sum, totals) => sum.map((value, i) => value + totals[i]), [0, 0, 0, 0]);
  const guide = pending ? `${libs} 个安装版本，${pending} 个需自行确认`
    : affected ? `${libs} 个安装版本，${affected} 个受影响` : `${libs} 个安装版本，均不受影响`;
  const caption = views.size === 1 ? summaries[0].summary : '';
  return { html: panel('third-party-libs', '三方库依赖', sections.join(''), caption), guide };
}

function buildSummary(project) {
  return project.verification.filter(item=>item.kind==='build' || item.phase==='baseline' || item.phase==='final').map(item=>
    (item.phase==='baseline'?'适配前':'修改后')+({PASS:'通过',FAIL:'失败',STALE:'证据过期'}[item.status] ?? '未验证')).join(' · ');
}

function renderScanChapter(projects) {
  let changes = 0, calls = 0;
  const body = projects.map((project, index) => {
    project.changeAnchors = new Map();
    const evidence = project.scanEvidence;
    const gaps = project.ruleGaps?.entries ?? [];
    const excluded = evidence?.exclusions.length ?? 0;
    const split = splitRnoh(project);
    const entries = renderUpgradeScan(project, index)
      + renderRuleGapAssessment(gaps, project.projectRoot)
      + (excluded ? renderApplicabilityExclusions(evidence, true) : '');
    changes += project.groups.length + gaps.length + excluded;
    calls += project.rows.length;
    const empty = project.statistics ? '未发现相关变更。'
      : project.status === 'SCAN_FAILED' ? `原始扫描未取得：${h(project.status)}` : '尚未取得原始扫描结果。';
    const heading = '<h4 id="project-' + index + '"' + (projects.length === 1 ? ' class="visually-hidden"' : '') + '>' + h(project.projectKey) + '</h4>';
    const diagnostics = evidence?.gaps?.length ? '<ul class="todo-list">' + evidence.gaps.map(gap =>
      '<li>' + h(gap.summary) + (evidence.links.length ? ' · 扫描证据 ' + evidence.links.join(' · ') : '') + '</li>').join('') + '</ul>' : '';
    const rnoh = split || evidence?.rnoh ? '<details id="rnoh-' + index + '"><summary>RNOH 业务影响分析</summary>'
      + renderRnohAnalysis(project, split, index) + '</details>' : '';
    return '<section class="scan-project" aria-labelledby="project-' + index + '">' + heading
      + '<div id="csv-assessment-' + index + '">' + (entries ? scanTable(entries) : '<p class="caption">' + empty + '</p>') + '</div>'
      + diagnostics + renderCppTextCandidates(evidence?.textCandidates) + renderKmpEvidence(project, index) + rnoh + '</section>';
  }).join('');
  const brief = projects.some(project => project.statistics) ? '共 ' + changes + ' 项变更，涉及 ' + calls + ' 处调用' : '未取得扫描结果';
  return { html: panel('scan-title', '变更扫描', body, brief), brief };
}

export async function renderReport({ taskFile, mode, data, output = null, dataSnapshot = null, refreshUsage = true, usageUnavailable = false }, io = {}) {
  requireScanMode(mode);
  const unified=data===undefined || data===null;
  if (!unified && !Array.isArray(data.projects)) throw new Error('报告 JSON 必须包含 projects 数组');
  if (dataSnapshot) {
    await checkSnapshot(dataSnapshot);
    if (JSON.stringify(JSON.parse((await readFile(dataSnapshot.file,'utf8')).replace(/^\ufeff/,'')))!==JSON.stringify(data))
      throw new Error('报告输入数据与来源JSON不一致');
  }
  const taskSnapshot={file:path.resolve(taskFile),hash:sha256(await readFile(path.resolve(taskFile)))};
  const task = await readTaskForReport(taskFile, mode);
  await checkSnapshot(taskSnapshot);
  const participants = task.participants.filter(item => item.mode === mode);
  if (!participants.length) throw new Error('任务中没有该功能的参与工程');
  const views=new Map(), generated=new Map();
  if (unified) {
    let builtinCategories, table;
    const getAnalysis = () => table ??= loadThirdPartyTable(io.callMcp);
    data={projects:[]};
    for (const participant of participants) {
      if (!participant.outputLayout || !await exists(participant.outputLayout.rawCsv)) {
        // Prepare only the missing progress record for an unstarted participant.
        const file=participant.outputLayout?.progressPath ?? path.join(task.taskDirectory,mode,participant.projectKey,'progress.json');
        const snapshot=await readProgress(file);
        if (!snapshot.value) { await mkdir(path.dirname(file),{recursive:true}); await writeFile(file,JSON.stringify({groups:[],delivery:{},decisions:mode==='upgrade'?{baselineBuild:{action:'SKIP'}}:{}}),{flag:'wx'}); }
        data.projects.push({projectKey:participant.projectKey}); continue;
      }
      const dependencyInputs = await ensureThirdPartyReview({ taskFile, projectPath: participant.projectRoot, projectKey: participant.projectKey,
        mode, analysis: io.thirdPartyAnalysis, getAnalysis });
      const view=await readTaskView(participant,mode,{strict:true});
      view.snapshots.push(taskSnapshot, ...(dependencyInputs ?? []));
      const inventory = view.scanEvidence?.thirdPartyLibs;
      if (mode === 'upgrade' && inventory) {
        const current = currentThirdPartyReviews(view.scanMetadata ?? { thirdPartyLibs: inventory }, view.progress?.value);
        view.dependencyReviews = current;
        // Only labels fall back by package name. Never merge assessments between tables.
        const knowledge = current.tableSource === THIRD_PARTY_REVIEW_SOURCES.KNOWLEDGE ? current.categories : null;
        current.labels = new Map();
        for (const { name } of inventory.libs ?? []) {
          if (current.labels.has(name)) continue;
          let label = dependencyCategories.get(knowledge?.[name]);
          if (!label) {
            builtinCategories ??= await loadBuiltinCategories();
            label = dependencyCategories.get(builtinCategories.get(name));
          }
          current.labels.set(name, label ?? '/');
        }
        // Only older inventories lack scan-time declaration status.
        const { targetChecks } = view.dependencyReviews;
        const missing = (inventory.libs ?? []).filter(lib => !lib.readStatus && lib.targetApiLevel == null && !targetChecks.has(libraryKey(lib)));
        const declarations = await readThirdPartyTargetDeclarations(participant.projectRoot, inventory, missing);
        view.targetDeclarations = declarations.checks;
        view.snapshots.push(...declarations.snapshots);
      }
      views.set(participant.projectKey,view); data.projects.push(view.reportData);
    }
    await io.beforeWrite?.();
    await checkSnapshot(taskSnapshot);
    for (const view of views.values()) for (const snapshot of view.snapshots) await checkSnapshot(snapshot);
    for (const [key,view] of views) generated.set(key,await writeProjectCsv(view,{track:false}));
  }
  const keys = new Set(participants.map(item => item.projectKey)), inputs = new Map();
  for (const item of data.projects) {
    if (!keys.has(item.projectKey) || inputs.has(item.projectKey)) throw new Error(`未知或重复报告工程：${item.projectKey}`);
    inputs.set(item.projectKey, item);
  }
  let target = path.resolve(output ?? path.join(task.taskDirectory, mode, 'api-adapt-report.html'));
  const usage = await readUsage(task,{refresh:refreshUsage,unavailable:usageUnavailable,publish:true});
  const usageResult=usageCheck(usage);
  if (unified && mode==='upgrade') await refreshTestReports(task,usage,views);
  const projects = [];
  const refs = mode === 'upgrade' ? await taskReferences(task) : null;
  const officialBehavior = createOfficialBehaviorReader(refs?.root ?? path.join(skillRoot, 'references', 'changelogs'));
  let dependencyIndex;
  if (mode === 'upgrade') for (const view of views.values()) {
    if (!view.dependencyReviews || ![...view.dependencyReviews.reviews.values()].some(review => review.impacts?.length)) continue;
    dependencyIndex ??= await loadChangelogIndex(refs.root);
    if (dependencyIndex.source) view.snapshots.push(dependencyIndex.source);
  }
  for (const participant of participants) projects.push(await collectProject(participant, inputs.get(participant.projectKey) ?? {}, mode, path.dirname(target), task,
    {state:views.get(participant.projectKey),generatedCsv:generated.get(participant.projectKey),officialBehavior}));
  for (const project of projects) {
    project.snapshots.push(...usage.files);
    if (project.reportInputs) {
      project.reportInputs.files.push(...usage.files.map(({file,hash})=>({file,hash})));
      project.reportInputs.usageSha256=sha256(JSON.stringify(usageResult));
      if (usage.unavailable) project.reportInputs.usageUnavailable=true;
    }
  }
  if (dataSnapshot) for (const project of projects) {
    project.snapshots.push(dataSnapshot);
    if (project.reportInputs) {
      const layout = participants.find(item=>item.projectKey===project.projectKey).outputLayout;
      const directory = path.join(layout.evidenceDirectory,'reports');
      await ensureBatchDirectory(layout,directory);
      const file = path.join(directory,`report-input-${dataSnapshot.hash}.json`), bytes = await readFile(dataSnapshot.file);
      if (sha256(bytes)!==dataSnapshot.hash) throw new Error('报告输入在归档前已变化');
      try { await writeFile(file,bytes,{flag:'wx'}); }
      catch (error) { if (error.code!=='EEXIST') throw error; if (!(await readFile(file)).equals(bytes)) throw new Error('报告输入归档已变化'); }
      const archived = {file,hash:dataSnapshot.hash};
      project.snapshots.push(archived);
      project.reportInputs.files.push(archived);
    }
  }
  if (mode === 'upgrade') {
    for (const project of projects) {
      project.versionDisplay = upgradeConfiguration(project);
      project.rowChanges = new Map(project.rows.filter(row => row.result['处理结论'] === '已适配')
        .map(row => [row.rowId, registeredChange(project, row)]));
      project.processing = processingResults(project);
    }
  }
  const rowCount = projects.reduce((n, project) => n + project.rows.length, 0);
  const gapCount = projects.reduce((n, project) => n + project.gaps.length, 0);
  const customTitle = mode === 'upgrade' && data.title === 'API 行为变更适配报告' ? undefined : data.title;
  const title = customTitle ?? (mode === 'upgrade' ? 'API版本升级适配报告' : '废弃 API 迁移报告');
  const unknownProjects = projects.filter(p => !p.statistics).length;
  if (mode === 'upgrade') for (const project of projects) project.warning = comparisonWarning(project);
  const fingerprint = reportFingerprint;
  const time = reportTime(io.now?.() ?? new Date());
  const header = `<header class="hero"><div class="hero-intro"><div class="hero-title-group"><h1>${h(title)}</h1>${time}</div></div></header>`;
  let body;
  if (mode === 'upgrade') {
    const thirdParty = renderThirdPartyLibs(views, dependencyIndex?.documents ?? []);
    const dependencies = thirdParty.html;
    // 「变更扫描」先渲染并登记各变更条目的锚点，改动卡片的「对应变更」才能回链到条目。
    const scan = renderScanChapter(projects);
    const changes = renderChanges(projects);
    body = `<div class="page-shell">${renderNavigation(title, dependencies)}<main class="report">${header}`
      + renderOverview(projects, rowCount, unknownProjects, scan, thirdParty.guide) + renderKeyDecisions(projects) + changes
      + scan.html + renderVerification(projects) + renderFollowUp(projects)
      + dependencies + renderAppendix(projects);
  } else {
    body = renderMigration(projects, title, header, verificationSummary, renderBuildIssues);
  }
  body += '</main></div>';
  body = body.replace(/<a\b(?![^>]*\btarget=)([^>]*\bhref="(?!#)[^"]+"[^>]*)>/g, '<a$1 target="_blank" rel="noopener noreferrer">');
  body += scanScript;
  let template = await readFile(path.join(skillRoot, 'templates', mode === 'upgrade' ? 'upgrade-report.html' : 'deprecated-report.html'), 'utf8');
  if (mode === 'deprecated') {
    const common = await readFile(path.join(skillRoot, 'templates', 'upgrade-report.html'), 'utf8');
    const style = common.match(/<style>([\s\S]*?)<\/style>/)?.[1];
    if (!style) throw new Error('缺少适配报告共用样式');
    template = template.replace('/* shared-adapter-styles */', () => style.replace(/\/\* upgrade-only \*\/[\s\S]*?\/\* \/upgrade-only \*\//g, ''));
  }
  const start = '<!-- adapter:report -->', end = '<!-- /adapter:report -->';
  if (template.split(start).length !== 2 || template.split(end).length !== 2) throw new Error('报告模板缺少唯一内容区域');
  const html = shareable(template.replace('/* shared-report-hero */',heroStyles).replace(/<!-- adapter:report -->[\s\S]*?<!-- \/adapter:report -->/, () => body)
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${h(title)}</title>`));
  const expectedRows = projects.flatMap(project => project.rows.map(row => ({ projectKey: project.projectKey, rowId: row.rowId })));
  validateReportHtml(html, expectedRows);
  await checkSnapshot(taskSnapshot);
  for (const project of projects) for (const snapshot of project.snapshots) await checkSnapshot(snapshot);
  await mkdir(path.dirname(target), { recursive: true });
  const prior=projects.find(project=>project.progressSnapshot.value?.delivery?.report)?.progressSnapshot.value.delivery;
  let hash = sha256(html);
  if (unified) {
    const saved=await saveGeneratedOutput(target,html,{file:prior?.report,sha256:prior?.reportSha256},
      projects.flatMap(project=>project.snapshots.map(snapshot=>snapshot.file)), { fingerprint });
    target=saved.output;
    hash=saved.sha256;
  } else {
    const previous = await readFile(target).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (previous) {
      const previousHash = sha256(previous);
      if (previousHash !== hash) {
        const unchanged = fingerprint && fingerprint(previous) === fingerprint(Buffer.from(html));
        const edited = unchanged && prior?.reportSha256 && prior.reportSha256 !== previousHash
          && samePath(await physicalOutput(prior.report), await physicalOutput(target));
        if (!unchanged || edited)
          throw new Error(`报告已存在且内容不同，请使用 --output 另存：${target}`);
      }
      hash = previousHash;
    } else {
      const handle = await open(target, 'wx');
      try { await handle.writeFile(html); }
      catch (error) { await handle.close(); await unlink(target); throw error; }
      await handle.close();
    }
  }
  await io.beforePublish?.();
  for (const project of projects) for (const snapshot of project.snapshots)
    if (snapshot.file !== project.progressSnapshot.file) await checkSnapshot(snapshot);
  const published = await readFile(target);
  if (sha256(published) !== hash) throw new Error(`报告文件已变化，未发布：${target}`);
  validateReportHtml(published.toString('utf8'), expectedRows);
  const progressUpdated = await publishProgress(projects, target, hash, io);
  return { output: target, rowCount, projectCount: projects.length, gapCount, sha256: hash, progressUpdated, usage:usageResult,
    pending:projects.map(project=>({projectKey:project.projectKey,pendingCount:project.pendingCount,...project.pendingCounts})) };
}
