import { shareable } from '../shared/io/sensitive.mjs';
import { heroIntro, heroStyles } from '../report/hero.mjs';
import { readUsage, usageHtml } from '../report/usage.mjs';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeComparablePath } from '../shared/platform/paths.mjs';
import { isDeepStrictEqual } from 'node:util';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { readGroupResults, taskProject } from '../shared/platform/group-results.mjs';
import { buildPhase, readVerification } from '../shared/platform/task-view.mjs';
import { acceptanceCounts, runtimeScopeCounts } from '../shared/platform/runtime-verdict.mjs';
import { assertBatchDirectory, taskTestReportPath } from '../shared/platform/artifact-layout.mjs';
import { locked, unchanged } from '../csv/storage.mjs';
import { assertSourceMatches, requireValue, rowKey } from './contracts.mjs';
import { inside } from './io.mjs';
import { comparisonBasis, verifyRun } from './runs.mjs';
import { renderTestReport } from './report-html.mjs';
import { readRetryHistory, reportPackageIdentity } from './report-history.mjs';

function compatible(anchor, run) {
  if (anchor === run) return true;
  if (anchor.reference.sourceId !== run.reference.sourceId || anchor.audit.mode !== run.audit.mode) return false;
  if (!isDeepStrictEqual(anchor.audit.device, run.audit.device)) return false;
  const compare = anchor.audit.mode === 'COMPARE';
  if (compare && (!anchor.actual.comparisonKey || anchor.actual.comparisonKey !== run.actual.comparisonKey)) return false;
  if (!compare && (!anchor.audit.globalProblems || !run.audit.globalProblems ||
      anchor.audit.globalProblems.length || run.audit.globalProblems.length ||
      !isDeepStrictEqual(anchor.plan.spec, run.plan.spec))) return false;
  return (compare ? ['before', 'after'] : ['after']).every(phase =>
    anchor.audit.packages[phase] && run.audit.packages[phase] &&
    isDeepStrictEqual(reportPackageIdentity(anchor.audit.packages[phase]), reportPackageIdentity(run.audit.packages[phase])));
}

function missingRow(row, reason) {
  const phase = { functional: 'UNVERIFIED', visual: 'UNVERIFIED', assertions: [], screenshots: [] };
  return { ...row, pointIds: [], cases: [], before: phase, after: phase, coverage: 'NOT_RUN', comparable: false,
    compared: false, difference: 'UNVERIFIED', visualDifference: 'UNVERIFIED', pageDifference: 'UNVERIFIED', gaps: [reason] };
}

function rowIssues(run, row) {
  const key = rowKey(row);
  return (run?.audit.issues ?? []).filter(issue => issue.rowRefs?.some(ref => rowKey(ref) === key));
}

export function combineTaskRuns(runs, history, finalBuilds) {
  // References are read in registration order. A rebuilding boundary is checked per row.
  const matchesBuild = (run, id) => {
    const hash = finalBuilds.get(id) ?? finalBuilds.get(null);
    return !hash || run.actual.afterReceipt?.hash === hash;
  };
  const eligible = runs.filter(run => run.actual.status !== 'STALE' && run.reference.rowIds.some(id => matchesBuild(run, id)));
  const anchor = eligible.at(-1) ?? runs.at(-1);
  requireValue(anchor, '任务缺少可读取的运行审计；请先用 runtime csv 登记本轮证据');
  const cohort = eligible.filter(run => compatible(anchor, run));
  const conflicts = new Map(), executed = new Set();
  const candidates = new Map(), selected = new Map(), rowEvidence = new Map(), rowStatuses = new Map();
  for (const run of runs) for (const row of run.rows) selected.set(rowKey(row), row);
  for (const run of cohort) for (const row of run.rows) {
    if (!matchesBuild(run, row.rowId)) continue;
    const key = rowKey(row), previous = candidates.get(key);
    if (['COMPLETE','PARTIAL'].includes(row.coverage)) executed.add(key);
    const status = run.actual.rowStatuses[row.rowId];
    if (previous && ['PASS', 'FAIL'].includes(previous.status) && ['PASS', 'FAIL'].includes(status)
        && previous.status !== status) {
      conflicts.set(key, '同一对比出现通过与失败冲突，请复核运行 ' + previous.run.audit.runId + '、' + run.audit.runId);
      if (previous.status === 'FAIL') continue;
    }
    if (conflicts.has(key) && status !== 'FAIL') continue;
    if (status === 'UNVERIFIED' && previous) {
      const incomplete = run.actual.partialRowIds?.has(row.rowId) || row.coverage === 'NOT_RUN';
      if (incomplete && ['PASS', 'FAIL'].includes(previous.status)) continue;
      if (previous.status === 'UNVERIFIED' && row.coverage === 'NOT_RUN' && previous.row.coverage !== 'NOT_RUN') continue;
    }
    candidates.set(key, { row, run, status });
  }
  const problems = new Set();
  const rows = [...selected].sort(([, a], [, b]) => a.sourceId.localeCompare(b.sourceId) || a.logicalRow - b.logicalRow)
    .map(([key, row]) => {
      const chosen = candidates.get(key);
      const status = chosen?.status ?? 'UNVERIFIED';
      rowStatuses.set(key, status);
      if (chosen) {
        rowEvidence.set(key, chosen.run);
        if (status === 'UNVERIFIED') for (const problem of chosen.run.audit.globalProblems ?? []) problems.add(problem);
        if (conflicts.has(key)) {
          const reason = conflicts.get(key);
          problems.add('逻辑行 ' + row.logicalRow + '：' + reason);
          return { ...chosen.row, gaps: [...(chosen.row.gaps ?? []), reason] };
        }
        return chosen.row;
      }
      return missingRow(row, '当前设备、测试基线或最终阶段包下缺少可用的行级证据');
    });
  // Display only the page results that support one or more selected rows in that very run.
  const pageComparisons = [], pageEvidence = new Map();
  for (const run of cohort) for (const item of run.audit.pageComparisons ?? []) {
    const rowRefs = item.rowRefs.filter(ref => rowEvidence.get(rowKey(ref)) === run);
    if (!rowRefs.length) continue;
    const page = { ...item, rowRefs };
    pageComparisons.push(page);
    pageEvidence.set(page, run);
  }
  const acceptance = acceptanceCounts(Object.fromEntries(rowStatuses));
  const sources = [...new Map(runs.flatMap(run => run.audit.sources
    .filter(source => source.sourceId === run.reference.sourceId).map(source => [source.sourceId, source]))).values()]
    .map(source => ({ ...source, selectedRows: rows.filter(row => row.sourceId === source.sourceId).length }));
  const summary = { mode: anchor.audit.mode, device: anchor.audit.device,
    packages: cohort.length ? anchor.audit.packages : {}, comparisonBasis: cohort.length ? comparisonBasis(anchor.audit.packages, anchor.audit.mode) : null,
    phases: {}, sources, rows, pageComparisons, acceptance, problems: [...problems],
    counts: { selected: rows.length, complete: rows.filter(row => row.coverage === 'COMPLETE').length,
      comparable: rows.filter(row => row.comparable).length, compared: rows.filter(row => row.compared).length,
      afterPassed: rows.filter(row => row.after.functional === 'PASS').length,
      afterFailed: rows.filter(row => row.after.functional === 'FAIL').length },
  };
  const usedRuns = new Set(rowEvidence.values());
  return { anchor, summary, executed, rowEvidence, rowStatuses, pageEvidence, history: [
    ...history, ...runs.map(run => ({ ...run, disposition: usedRuns.has(run) ? '已采纳行级证据'
      : run.actual.status === 'STALE' ? '当前源码或任务判据已变化'
      : !eligible.includes(run) ? '与当前 after 构建不匹配'
      : !cohort.includes(run) ? '与当前测试来源、基线、设备或阶段包不同'
      : '已有更完整或更新的行级证据' })),
  ] };
}

export async function readTaskTestReport({ taskFile, projectPath, projectKey }) {
  const { task, participant } = await taskProject({ taskFile, projectPath, projectKey, mode: 'upgrade' });
  const state = await readGroupResults(participant, 'upgrade', { strict: true });
  const report = await readDeviceSummary(state);
  requireValue(report.anchor, '任务缺少可读取的运行审计；请先用 runtime csv 登记本轮证据');
  const layout = participant.outputLayout;
  return { ...report, task, state, layout, projectKey: participant.projectKey, output: taskTestReportPath(layout, task) };
}

// Both reports consume the same verified cohort. A task can have authorization before its first run.
export async function readDeviceSummary(state) {
  const layout = state.participant.outputLayout;
  const progress = state.progress.value ?? {};
  const runs = [], history = [], snapshots = [], finalBuilds = new Map();
  const references = progress.verificationSources ?? [];
  for (const reference of references) {
    if (reference.kind === 'build' && buildPhase(reference) === 'final') {
      for (const id of reference.rowIds.length ? reference.rowIds : [null]) finalBuilds.set(id, reference.sha256);
    }
  }
  const runtime = progress.decisions?.runtime;
  const selections = (runtime?.selections ?? []).filter(s => s.sourceSha256 === state.raw.sha256);
  const planned = new Set(selections.flatMap(s => s.rowIds.map(rowId => rowKey({sourceId:s.sourceId,rowId}))));
  const identity = ref => JSON.stringify([normalizeComparablePath(path.resolve(layout.deliveryDirectory,ref.record)),ref.sha256]);
  const activePaths = new Set(references.filter(ref => ref.kind === 'runtime').map(identity));
  for (const item of progress.runtimeReportHistory ?? []) {
    if (activePaths.has(identity(item))) continue;
    activePaths.add(identity(item));
    const file = path.resolve(layout.deliveryDirectory, item.record), root = path.dirname(file);
    try {
      await inside(layout.deliveryDirectory,path.relative(layout.deliveryDirectory,file));
      const bytes = await readFile(file);
      requireValue(item.sha256 === sha256(bytes), '运行审计已变化');
      snapshots.push({ file, hash:item.sha256 });
      history.push({ root, reference:item, audit: JSON.parse(bytes), disposition: '历史运行（已被后续登记替代）' });
    } catch (error) {
      history.push({ root, reference:item, disposition: `历史运行证据不可用：${error.message}` });
    }
  }
  const loaded = new Map();
  for (const reference of references.filter(ref => ref.kind === 'runtime')) {
    requireValue(reference.rowIds.every(id => state.canonical.has(id)), '运行审计引用包含未知 rowId');
    const file = path.resolve(layout.deliveryDirectory, reference.record), root = path.dirname(file);
    try {
      requireValue(reference.sha256 && path.basename(file) === 'audit.json', '运行审计缺少登记摘要或路径不符');
      const cached = state.verifiedRuns?.get(reference);
      const actual = cached ?? await readVerification(state, reference);
      if (reference.comparisonBasis) requireValue(isDeepStrictEqual(reference.comparisonBasis,
        comparisonBasis(actual.audit.packages,actual.audit.mode)), '登记的对比性质与运行审计包证据不一致');
      const checked = loaded.get(root) ?? await verifyRun(root);
      loaded.set(root, checked);
      const { plan, manifest } = checked, audit = actual.audit;
      requireValue(audit.runId === manifest.runId && audit.mode === manifest.mode &&
        isDeepStrictEqual(audit.device, manifest.device) && isDeepStrictEqual(audit.packages, manifest.packages),
      '运行审计与冻结运行不一致');
      const source = plan.sources.find(item => item.sourceId === reference.sourceId);
      requireValue(source, '冻结运行缺少已登记的扫描来源');
      assertSourceMatches(source, state.raw);
      const selected = new Set(source.rows.filter(row => row.selected).map(row => row.rowId));
      const rows = audit.rows.filter(row => row.sourceId === reference.sourceId && reference.rowIds.includes(row.rowId));
      requireValue(new Set(rows.map(row => row.rowId)).size === reference.rowIds.length && rows.length === reference.rowIds.length &&
        rows.every(row => selected.has(row.rowId)), '运行审计的行范围与登记或冻结用例不一致');
      if (!cached) snapshots.push(...actual.snapshots);
      const included = rows.filter(row => !runtime?.selections?.length || planned.has(rowKey(row)));
      if (runtime?.mode && runtime.mode !== audit.mode) {
        history.push({root,reference,audit,disposition:'与当前验证模式不同'});
        continue;
      }
      if (included.length) runs.push({ root, plan, manifest, audit, reference, actual, rows:included });
      else history.push({root,reference,audit,disposition:'不在当前执行计划内'});
    } catch (error) {
      history.push({ root, reference, disposition: `运行证据不可用：${error.message}` });
    }
  }
  history.push(...await readRetryHistory(layout.evidenceDirectory, runs, history));
  const combined = runs.length ? combineTaskRuns(runs, history, finalBuilds) : {
    history, rowEvidence:new Map(), rowStatuses:new Map(), pageEvidence:new Map(),
    summary:{rows:[],counts:{},problems:[],pageComparisons:[],mode:progress.decisions?.runtime?.mode ?? selections[0]?.mode}
  };
  const { summary, rowStatuses } = combined;
  const intendedRows = selections.length ? selections : references.filter(ref=>ref.kind==='runtime');
  const byId = new Map(state.raw.rowIds.map((id, index) => [id, index]));
  for (const { sourceId, rowIds, authorizedRowIds, excludedRows } of intendedRows) for (const rowId of authorizedRowIds ?? rowIds) {
    const key = rowKey({ sourceId, rowId }), index = byId.get(rowId);
    if (rowStatuses.has(key) || index === undefined) continue;
    const cells = state.raw.rows[index];
    rowStatuses.set(key, 'UNVERIFIED');
    summary.rows.push(missingRow({ sourceId, rowId, logicalRow: index + 1, codeLocation: cells['Code Location'],
      ruleId: cells['Rule ID'], category: state.canonical.get(rowId)?.category }, excludedRows?.find(row=>row.rowId===rowId)?.reason ?? '未登记可用的行级证据'));
  }
  summary.rows.sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.logicalRow - b.logicalRow);
  summary.acceptance = acceptanceCounts(Object.fromEntries(rowStatuses));
  summary.counts.selected = summary.acceptance.selected;
  const adopted = summary.rows.filter(row => combined.rowEvidence.has(rowKey(row)));
  summary.counts.visuallyVerified = adopted.every(row => row.after?.visual)
    ? adopted.filter(row=>['PASS','FAIL'].includes(row.after.visual)).length : null;
  summary.sources = [...new Set(summary.rows.map(row => row.sourceId))].map(sourceId => ({
    sourceId, sha256: state.raw.sha256, totalRows: state.raw.rowIds.length,
    selectedRows: summary.rows.filter(row => row.sourceId === sourceId).length,
  }));
  if (selections.length) {
    summary.scope=runtimeScopeCounts(selections,state.raw.rowIds,combined.executed ?? new Set());
    summary.scope.executable=new Set([...new Set(combined.rowEvidence.values())]
      .flatMap(run=>run.plan.cases.cases.flatMap(c=>c.assertions.filter(a=>a.kind==='functional')
        .flatMap(a=>a.rowRefs.map(rowKey)))).filter(key=>planned.has(key))).size;
  }
  return { ...combined, snapshots, selections };
}

export async function writeTaskTestReport(options) {
  const report = await readTaskTestReport(options);
  const { anchor, summary, layout, state, snapshots, output } = report;
  const directory = path.dirname(output);
  const usage=options.usage ?? await readUsage(report.task);
  snapshots.push(...usage.files);
  const primary = path.basename(output)==='test-report.html';
  report.usageHtml=usageHtml(usage,true,primary?undefined:report.projectKey)+(options.links??'');
  const html = await renderTestReport(anchor.root, summary, directory, report);
  await locked(layout, async () => {
    await unchanged(state, snapshots);
    await assertBatchDirectory(layout, directory);
    await atomicWrite(await inside(directory, path.basename(output)), html);
  });
  const rows = summary.rows.map(row => {
    const key = rowKey(row), status = report.rowStatuses.get(key), run = report.rowEvidence.get(key);
    const issue = status !== 'PASS' && rowIssues(run, row)[0];
    return { sourceId: row.sourceId, logicalRow: row.logicalRow, rowId: row.rowId, coverage: row.coverage, status,
      runId: run?.audit.runId,
      ...(status !== 'PASS' ? { reason: issue?.reason || row.gaps[0] ||
        (row.coverage === 'NOT_RUN' ? '本行未执行' : '本行验收证据尚不完整'),
      ...(issue ? { issue: { phase: issue.phase, caseId: issue.caseId, branchId: issue.branchId,
        stepId: issue.stepId, reasonCode: issue.reasonCode } } : {}) } : {}) };
  });
  return { output, acceptance: summary.acceptance, rows };
}

const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Publish details first. The primary filename always carries task-wide timing,
// even when the first registered project did not reach a device.
export async function refreshTestReports(task,usage,views) {
  const participants=task.participants.filter(p=>p.mode==='upgrade');
  const entered=participants.filter(p=>{
    const state=views.get(p.projectKey), progress=state?.progress.value;
    const runtime=progress?.decisions?.runtime;
    return state && (runtime?.selections?.length || runtime?.environment?.status==='SKIPPED' ||
      usage.records.some(e=>e.phase==='test' && e.projectKey===p.projectKey) ||
      progress?.verificationSources?.some(ref=>ref.kind==='runtime' && ref.purpose==='SMOKE'));
  });
  if (!entered.length) return;
  const first=participants[0], links=[];
  const template=fileURLToPath(new URL('../../templates/upgrade-test-report.html',import.meta.url));
  for (const p of [...entered.filter(p=>p!==first),first]) {
    const state=views.get(p.projectKey);
    const layout=state?.participant.outputLayout ?? views.get(entered[0].projectKey).participant.outputLayout;
    const output=p===first?path.join(path.dirname(layout.taskReportPath),'test-report.html'):taskTestReportPath(layout,task);
    const directory=path.dirname(output);
    const prev=await readFile(output,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(prev && !prev.includes('API 行为适配测试报告')) throw new Error('测试报告路径已有其他内容，拒绝覆盖');
    const nav=p===first && links.length?'<nav class="usage-links">'+links.join('')+'</nav>':'';
    const report=state && entered.includes(p) ? await readDeviceSummary(state):null;
    if(report?.anchor) {
      await writeTaskTestReport({taskFile:task.taskFile,projectPath:p.projectRoot,projectKey:p.projectKey,usage,links:nav});
    } else {
      const runtime=state?.progress.value?.decisions?.runtime;
      const why=!report?'首个登记工程未进入设备验证，以下统计覆盖全部参与测试的工程。':
        runtime?.environment?.status==='SKIPPED'?'环境下载已拒绝，设备验证未运行。':
        runtime?.reason || report.history[0]?.disposition || '尚无可用设备审计，验证未完成。';
      const blocked=Boolean(report && runtime?.environment?.status!=='SKIPPED');
      const intro=heroIntro('API 行为适配测试报告',blocked?'受阻':'未执行',blocked?'warning':'neutral',
        `<p class="hero-meta">${escapeText(p.projectKey)} · ${escapeText(why)}</p>`+usageHtml(usage,true,p===first?undefined:p.projectKey)+nav);
      const body='<header class="hero">'+intro+'</header>';
      const html=(await readFile(template,'utf8')).replace('/* shared-report-hero */',heroStyles)
        .replace(/<!-- runtime:report -->[\s\S]*?<!-- \/runtime:report -->/,()=>body);
      await locked(layout,async()=>{
        await unchanged(state??views.get(entered[0].projectKey),[...usage.files,...(report?.snapshots??[])]);
        await assertBatchDirectory(layout,directory);
        await atomicWrite(await inside(directory,path.basename(output)),shareable(html));
      });
    }
    if(state) state.testPublished=true;
    if(p!==first) links.push('<a href="'+encodeURIComponent(path.basename(output))+'">'+escapeText(p.projectKey)+' 测试明细</a>');
  }
}
