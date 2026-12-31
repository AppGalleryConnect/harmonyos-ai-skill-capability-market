import test from 'node:test';
import assert from 'node:assert/strict';
import { element, elements } from './helpers/report-html.mjs';
import { mkdtemp, mkdir, readFile, writeFile, rm, access, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { renderTestReport, reportResourceUrl } from '../../runtime/report-html.mjs';
import { aggregateRows } from '../../runtime/report.mjs';
import { combineTaskRuns } from '../../runtime/task-report.mjs';
import { readRetryHistory } from '../../runtime/report-history.mjs';
import { main } from '../../runtime/cli.mjs';
import { freezeRun } from '../../runtime/runs.mjs';
import { validatePlan } from '../../runtime/contracts.mjs';
import { parseCsv } from '../format/csv.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { caseSnapshot, fixture } from './fixtures/runtime/plan.mjs';

test('scripts命令生成JSON骨架并保留已填写的操作清单', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-scripts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'plan.json'), JSON.stringify(fixture()));
  await main(['scripts', root]);
  const file = path.join(root, 'scripts', 'C1.json');
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {
    schemaVersion: 1, verify_preconditions: [], navigate: [], verify_target: [], scenarios: [],
  });
  await writeFile(file, caseSnapshot);
  await main(['scripts', root]);
  assert.equal(await readFile(file, 'utf8'), caseSnapshot);
});

async function setup(t, mode = 'COMPARE', failed = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), '报告 中文 # &-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const plan = fixture();
  plan.cases.cases[0].steps = ['输入 <script>alert("x")</script> & 确认'];
  const phases = {};
  for (const phase of mode === 'COMPARE' ? ['before', 'after'] : ['after']) {
    phases[phase] = { C1: { valid: true, dataVerified: true, observations: { A1: failed ? 'FAIL' : 'PASS' },
      actuals: { A1: failed ? '<img src=x onerror=alert(1)>' : '1234' }, captures: [], visuals: {} } };
  }
  const rows = aggregateRows(plan, phases, mode);
  const summary = { runId: 'R1', mode, device: { serial: '设备 <&>', api: '26' }, packages: {}, executionStatus: 'FINISHED',
    counts: { selected: 2, complete: 2, comparable: mode === 'COMPARE' ? 2 : 0, compared: mode === 'COMPARE' ? 2 : 0,
      afterPassed: failed ? 0 : 2, afterFailed: failed ? 2 : 0, visuallyVerified: 0 },
    sources: [{ sourceId: 'app', totalRows: 2, selectedRows: 2, sha256: plan.sources[0].sha256 }], rows, phases, problems: [] };
  await mkdir(path.join(root, 'inputs'));
  await writeFile(path.join(root, 'inputs', 'plan.json'), JSON.stringify(plan));
  await writeFile(path.join(root, 'manifest.json'), JSON.stringify({ createdAt: '2026-10-31T00:00:00Z', packages: {} }));
  await writeFile(path.join(root, 'audit.json'), JSON.stringify(summary));
  return { root, plan, summary };
}

test('HTML保留重复行、失败断言与两阶段事实，并转义不可信文本', async t => {
  const { root, plan, summary } = await setup(t);
  summary.acceptance = { selected: 2, passed: 0, failed: 2, unverified: 0 };
  const screenshot = path.join(root, '截图 # &.png');
  await writeFile(screenshot, 'fixture');
  summary.rows[0].after.screenshots.push({ caseId: 'C1', captureId: 'P1', screenshot: path.basename(screenshot) });
  const html = await renderTestReport(root, summary, path.dirname(root));
  for (const row of plan.sources[0].rows) assert.ok(html.includes(row.rowId));
  assert.match(html, /data-phase="before"/);
  assert.match(html, /data-phase="after"/);
  assert.match(html, /存在失败/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<script\b|<img src=x|待填写|模板预览|test-report\.md/);
  const acceptance = element(html, 'div', { class: 'acceptance' });
  assert.match(element(acceptance.body, 'h2').text, /行级验收\s*选中 2 行/);
  assert.match(acceptance.body, /<dt>失败<\/dt><dd data-tone="error">2<\/dd>/);
  assert.match(element(html, 'div', { class: 'supplement', hidden: true }).text, /原始逻辑行 2/);
  const navigation = element(html, 'nav', { class: 'report-nav' }).body;
  const destinations = [...navigation.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(destinations, ['results-title', 'page-comparison-title', 'coverage-title', 'next-title']);
  for (const id of destinations) element(html, 'h2', { id });
  const rows = elements(html, 'article', { class: 'result' });
  assert.equal(rows.length, 2);
  for (const row of rows) element(row.body, 'div', { tabindex: '0', role: 'region', 'aria-label': '实际断言' });
  const imageLink = elements(html, 'a', { class: 'evidence-link' }).find(link => link.body.includes('<img'));
  assert.ok(imageLink);
  assert.match(imageLink.attrs.href, /%E6%88%AA%E5%9B%BE%20%23%20%26\.png$/);
  assert.equal(imageLink.attrs.href, element(imageLink.body, 'img').attrs.src);
});

test('多路线用例按行展示对应源码，正式执行耗时只取回执起止时间', async t => {
  const { root, plan, summary } = await setup(t);
  const [c] = plan.cases.cases;
  const [firstRoute] = plan.routeMap.routes, [firstPoint] = plan.spec.points;
  const [firstRow, secondRow] = firstPoint.rowRefs;
  const secondRoute = { ...firstRoute, id: 'other-route', rowRefs: [secondRow], targetPage: 'SecondPage.ets' };
  firstRoute.rowRefs = [firstRow];
  firstRoute.targetPage = 'FirstPage.ets';
  const secondPoint = { ...firstPoint, id: 'other-point', rowRefs: [secondRow], routeId: secondRoute.id };
  firstPoint.rowRefs = [firstRow];
  plan.routeMap.routes.push(secondRoute);
  plan.spec.points.push(secondPoint);
  c.routeIds = [firstRoute.id, secondRoute.id];
  c.assertions[0].rowRefs = [firstRow];
  c.assertions.push({ ...c.assertions[0], id: 'A2', pointId: secondPoint.id, rowRefs: [secondRow] });
  summary.rows = aggregateRows(plan, summary.phases, summary.mode);
  summary.executionProgress = { attemptedCases: 2, plannedCases: 2 };
  summary.comparisonBasis = { reason: '对比仅适用于本次设备系统' };
  await writeFile(path.join(root, 'inputs', 'plan.json'), JSON.stringify(plan));
  assert.doesNotMatch(await renderTestReport(root, summary), /正式运行耗时/);
  await writeFile(path.join(root, 'execution.json'), JSON.stringify({
    startedAt: '2026-11-20T15:00:00.000Z', finishedAt: '2026-11-20T15:00:02.500Z',
  }));
  const html = await renderTestReport(root, summary);
  assert.match(html, /<p hidden>执行 FINISHED · 正式运行耗时 2\.5 秒 · 用例已尝试 2\/2/);
  assert.match(html, /<p class="comparison-basis">对比仅适用于本次设备系统<\/p>/);
  const rows = elements(html, 'article', { class: 'result' }).filter(row => /^row-\d+$/.test(row.attrs.id));
  assert.deepEqual(rows.map(row => row.attrs.id), ['row-1', 'row-2']);
  assert.match(rows[0].body, /FirstPage\.ets/);
  assert.doesNotMatch(rows[0].body, /SecondPage\.ets/);
  assert.match(rows[1].body, /SecondPage\.ets/);
  assert.doesNotMatch(rows[1].body, /FirstPage\.ets/);
});

test('逐行截图弹窗只展示同用例、同分支与同采集点的完整截图对，重复证据只展示一次', async t => {
  const { root, summary } = await setup(t);
  for (const name of ['原 包 #.png', '新 包 &.png']) await writeFile(path.join(root, name), 'fixture');
  const pair = { caseId: 'C1', captureId: 'P1', branchId: 'B1', screenshot: '原 包 #.png' };
  const after = { ...pair, screenshot: '新 包 &.png' };
  summary.rows[0].before.screenshots = [pair, pair, { ...pair, captureId: 'P2' }, { ...pair, captureId: 'P3' }];
  summary.rows[0].after.screenshots = [after, { ...after, captureId: 'P2', branchId: 'B2' },
    { ...after, captureId: 'P3', screenshot: 'missing.png' }];
  summary.rows[1].before.screenshots = [pair];
  summary.rows[1].after.screenshots = [{ ...after, caseId: 'C2' }];
  const html = await renderTestReport(root, summary);
  const row = element(html, 'article', { id: 'row-1' }).body;
  const id = 'row-1-comparison';
  const trigger = element(row, 'button', { type: 'button', popovertarget: id, 'aria-haspopup': 'dialog' });
  assert.equal(trigger.text, '查看截图对比');
  const popup = element(row, 'dialog', { id, popover: 'auto' }).body;
  element(popup, 'button', { popovertarget: id, popovertargetaction: 'hide' });
  assert.equal((popup.match(/class="comparison-pair"/g) ?? []).length, 1);
  assert.match(popup, /用例 C1 \/ 分支 B1 \/ 采集点 P1/);
  assert.match(popup, /修改前<\/figcaption>[\s\S]+%E5%8E%9F%20%E5%8C%85%20%23\.png/);
  assert.match(popup, /修改后<\/figcaption>[\s\S]+%E6%96%B0%20%E5%8C%85%20%26\.png/);
  assert.doesNotMatch(html, /popover(?:target)?="row-2-comparison"|id="row-2-comparison"|<script\b/);
});

test('仅修改后验证不产生before或比较字段，完整覆盖才能显示通过', async t => {
  const { root, summary } = await setup(t, 'AFTER_ONLY', false);
  let html = await renderTestReport(root, summary);
  assert.doesNotMatch(html, /data-phase="before"|修改前|具备对比条件|已完成有效对比|popovertarget=/);
  assert.match(html, /仅修改后验证/);
  assert.match(html, /class="hero-status"[^>]*>通过</);
  summary.rows[0].coverage = 'PARTIAL'; summary.counts.complete = 1;
  html = await renderTestReport(root, summary);
  assert.match(html, /class="hero-status"[^>]*>部分完成</);
});

test('零选中和具名阻断不能显示通过，缺失资源不生成伪链接', async t => {
  const { root, summary } = await setup(t);
  summary.rows = []; summary.counts = { selected: 0, complete: 0, comparable: 0, compared: 0, afterPassed: 0, afterFailed: 0, visuallyVerified: 0 };
  summary.executionStatus = 'NOT_RUN';
  let html = await renderTestReport(root, summary);
  assert.match(html, /class="hero-status"[^>]*>未执行</);
  assert.doesNotMatch(html, /href="[^"]*execution\.json/);
  summary.executionStatus = 'BLOCKED'; summary.problems = ['before: 缺少阶段包'];
  html = await renderTestReport(root, summary);
  assert.match(html, /class="hero-status"[^>]*>受阻</);
  assert.match(html, /before: 缺少阶段包/);
});

test('资源URL兼容中文、盘符和UNC，同盘链接编码特殊字符，跨盘不伪造相对路径', () => {
  for (const root of ['C:\\中文 # 空格', '\\\\server\\共享\\中文']) {
    const report = path.win32.join(root, '交付'), image = path.win32.join(root, '证据', 'a #&.png');
    assert.equal(reportResourceUrl(report, image, 'win32'), '../%E8%AF%81%E6%8D%AE/a%20%23%26.png');
  }
  assert.equal(reportResourceUrl('C:\\交付', 'D:\\证据\\a.png', 'win32'), null);
  assert.equal(reportResourceUrl(path.join('目录', '交付'), path.join('目录', '证据', "a'\"#.png")), '../%E8%AF%81%E6%8D%AE/a%27%22%23.png');
});

test('功能通过不能掩盖视觉失败或未验证，缺图片保留原因而不是断链', async t => {
  const { root, summary } = await setup(t, 'AFTER_ONLY', false);
  summary.rows[0].after.visual = 'FAIL'; summary.counts.visuallyVerified = 1;
  let html = await renderTestReport(root, summary);
  assert.match(html, /class="hero-status"[^>]*>存在失败</);
  summary.rows[0].after.visual = 'UNVERIFIED'; summary.counts.visuallyVerified = 0;
  summary.rows[0].after.screenshots.push({ caseId: 'C1', captureId: '缺图', screenshot: 'missing.png' });
  html = await renderTestReport(root, summary);
  assert.match(html, /class="hero-status"[^>]*>部分完成</);
  assert.match(html, /缺图：未生成或已缺失/);
  assert.doesNotMatch(html, /src="[^"]*missing\.png/);
});

test('覆盖统计同时保留未提供分类和显式待分类的原始行', async t => {
  const { root, plan, summary } = await setup(t, 'AFTER_ONLY', false);
  plan.spec.classifications = [{ category: '待分类', rowRefs: plan.sources[0].rows.map(row => ({ sourceId: 'app', rowId: row.rowId })) }];
  validatePlan(plan);
  await writeFile(path.join(root, 'inputs', 'plan.json'), JSON.stringify(plan));
  summary.rows = aggregateRows(plan, summary.phases, summary.mode);
  assert.ok(summary.rows.every(row=>row.category === '待分类'));
  const html = await renderTestReport(root, summary);
  assert.equal(html.match(/未选 \/ 评估待定（原始行）<\/dt><dd><code>(.*?)<\/code>/)?.[1], '0 / 2');
  assert.match(html, /逻辑行 1 · 评估待定/);
  assert.doesNotMatch(html, /待分类/);
  plan.spec.classifications[0].category = '无需适配';
  await writeFile(path.join(root, 'inputs', 'plan.json'), JSON.stringify(plan));
  assert.equal((await renderTestReport(root, summary)).match(/未选 \/ 评估待定（原始行）<\/dt><dd><code>(.*?)<\/code>/)?.[1], '0 / 0');
});

test('report命令实际交付HTML，保留旧文件并另存，内部存档链接基于各自目录', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'HTML交付 中文 # &-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = await freezeRun(directory, fixture(), { packagesDirectory: path.join(directory, '缺包'), mode: 'AFTER_ONLY',
    scripts: { C1: caseSnapshot }, device: { serial: 'SERIAL', api: '26', kind: 'emulator', instance: 'API26' }, python: 'python3', runId: 'R1' });
  const delivery = path.join(directory, '交付');
  t.mock.method(console, 'log', () => {});
  await main(['report', root, delivery]);
  const first = path.join(delivery, 'test-report.html');
  const delivered = await readFile(first, 'utf8'), archived = await readFile(path.join(root, 'test-report.html'), 'utf8');
  assert.match(delivered, /受阻|未执行/);
  assert.match(delivered, /\.\.\/runs\/R1\/audit\.json/);
  assert.match(archived, /href="audit\.json"/);
  assert.doesNotMatch(delivered, /待填写|模板预览/);
  await assert.rejects(access(path.join(delivery, 'test-report.md')), { code: 'ENOENT' });
  await writeFile(path.join(delivery, 'test-report.md'), '历史 Markdown 保留');
  await writeFile(first, '用户编辑');
  await main(['report', root, delivery]);
  assert.equal(await readFile(first, 'utf8'), '用户编辑');
  assert.equal(await readFile(path.join(delivery, 'test-report.md'), 'utf8'), '历史 Markdown 保留');
  assert.match(await readFile(path.join(delivery, 'test-report-R1.html'), 'utf8'), /API 行为适配测试报告/);
});

test('合并同条件的两轮完整行，每对截图和操作详情都使用该行的原始运行', async t => {
  const make = async (index, runId) => {
    const { root, plan, summary } = await setup(t, 'COMPARE', false);
    const rows = summary.rows;
    const [selected, omitted] = [rows[index], rows[1 - index]];
    omitted.coverage = 'NOT_RUN';
    omitted.compared = false;
    for (const phase of ['before', 'after']) {
      omitted[phase] = { functional: 'UNVERIFIED', visual: 'UNVERIFIED', assertions: [], screenshots: [] };
      const screenshot = phase + '.png';
      await writeFile(path.join(root, screenshot), runId);
      selected[phase].screenshots.push({ caseId: 'C1', captureId: 'P1', screenshot });
    }
    const pkg = { artifacts: [], build: { log: 'build.log' } };
    const audit = { ...summary, runId, packages: { before: pkg, after: pkg },
      issues: [{ phase: 'before', caseId: 'C1', branchId: 'B1', stepId: 'S2', reasonCode: `BLOCKED_${index}`,
        rowRefs: [selected], reason: '诊断样本', evidence: 'audit.json' }],
      acceptance: { selected: 2, passed: 1, failed: 0, unverified: 1 } };
    return { root, plan, audit, rows, reference: { sourceId: 'app', rowIds: rows.map(row => row.rowId) },
      actual: { status: 'UNVERIFIED', comparisonKey: 'baseline', afterReceipt: { hash: 'build' },
        partialRowIds: new Set([omitted.rowId]), rowStatuses: { [selected.rowId]: 'PASS', [omitted.rowId]: 'UNVERIFIED' } } };
  };
  const original = await make(0, 'original-run'), retry = await make(1, 'retry-run');
  const report = combineTaskRuns([original, retry], [], new Map());
  assert.deepEqual(report.summary.acceptance, { status: 'PASS', selected: 2, passed: 2, failed: 0, unverified: 0 });
  const html = await renderTestReport(retry.root, report.summary, path.dirname(retry.root), { ...report, projectKey: 'app' });
  for (const [index, run] of [original, retry].entries()) {
    const row = element(html, 'article', { id: `row-${index + 1}` }).body;
    const url = file => reportResourceUrl(path.dirname(retry.root), path.join(run.root, file));
    assert.ok(row.includes(`href="${url('audit.json')}"`));
    assert.match(row, new RegExp(`修改前 / C1 / B1 / S2 · BLOCKED_${index}`));
    for (const file of ['before.png', 'after.png']) assert.ok(row.includes(`src="${url(file)}"`));
  }
  retry.actual.comparisonKey = 'another-baseline';
  assert.equal(combineTaskRuns([original, retry], [], new Map()).summary.acceptance.passed, 1);
  retry.actual.comparisonKey = 'baseline';
  const id = original.rows[0].rowId;
  assert.equal(combineTaskRuns([original, retry], [], new Map([[id, 'rebuild']])).summary.acceptance.passed, 1);
  original.rows[0].coverage = 'PARTIAL';
  original.actual.rowStatuses[id] = 'UNVERIFIED';
  const blocked = combineTaskRuns([original, retry], [], new Map());
  assert.equal(blocked.summary.acceptance.unverified, 1);
  assert.equal([...blocked.rowEvidence.values()][0], original);
  assert.equal(blocked.summary.rows[0].coverage, 'PARTIAL');
  original.actual.rowStatuses[id] = 'PASS';
  retry.actual.rowStatuses[id] = 'FAIL';
  assert.equal(combineTaskRuns([original, retry], [], new Map()).summary.acceptance.failed, 1);
});

test('工程报告追溯未登记的复验来源且历史证据损坏不改变行级验收', async t => {
  const { root, plan, summary } = await setup(t, 'COMPARE', false);
  const pkg = { artifacts: [], build: { log: 'build.log' } }, packages = { before: pkg, after: pkg };
  const baseline = path.join('inputs', 'semantic-baseline.json');
  const planBytes = JSON.stringify(plan);
  const manifest = { schemaVersion: 1, mode: 'COMPARE', directExecution: true, formalOnly: true,
    device: summary.device, packages, independentBaseline: baseline,
    hashes: { [baseline]: 'same-baseline', 'inputs/plan.json': sha256(planBytes) } };
  async function record(runId, retryFrom) {
    const directory = path.join(root, runId);
    await mkdir(path.join(directory, 'inputs'), { recursive: true });
    const bytes = JSON.stringify({ ...manifest, runId });
    const execution = JSON.stringify({ runId, mode: 'COMPARE', status: 'BLOCKED', retryFrom, events: [{
      type: 'case-end', phase: 'before', caseId: 'C1', diagnostics: [{ issueId: runId, caseId: 'C1', phase: 'before',
        branchId: 'B1', reasonCode: 'LOCATOR_AMBIGUOUS', reason: `历史问题 ${runId}`, evidence: '../外部证据.json' }],
    }] });
    await Promise.all([
      writeFile(path.join(directory, 'inputs', 'plan.json'), planBytes),
      writeFile(path.join(directory, 'manifest.json'), bytes),
      writeFile(path.join(directory, 'manifest-digest.json'), JSON.stringify({ sha256: sha256(bytes) })),
      writeFile(path.join(directory, 'execution.json'), execution),
    ]);
    return { runId, directory, executionSha256: sha256(execution) };
  }
  const oldest = await record('original'), middle = await record('retry-1', oldest);
  const final = { root, plan, manifest, rows: summary.rows, audit: { ...summary, packages, retryFrom: middle },
    reference: { sourceId: 'app', rowIds: summary.rows.map(row => row.rowId) },
    actual: { status: 'PASS', rowStatuses: Object.fromEntries(summary.rows.map(row => [row.rowId, 'PASS'])) } };
  async function report() {
    const history = await readRetryHistory(root, [final]);
    const result = combineTaskRuns([final], history, new Map());
    assert.deepEqual(result.summary.acceptance, { status: 'PASS', selected: 2, passed: 2, failed: 0, unverified: 0 });
    assert.deepEqual([...new Set(result.rowEvidence.values())], [final]);
    const html = await renderTestReport(root, result.summary, root, { ...result, projectKey: 'app' });
    return { history, html };
  }
  const valid = await report();
  assert.deepEqual(valid.history.map(item => item.trace.runId), ['retry-1', 'original']);
  assert.match(valid.html, /历史问题 retry-1/);
  assert.match(valid.html, /历史问题 original/);
  assert.match(valid.html, /href="original\/execution\.json"/);
  assert.doesNotMatch(valid.html, /外部证据\.json/);
  assert.deepEqual((await readRetryHistory(root, [final], [{ root: middle.directory, audit: { runId: middle.runId } }]))
    .map(item => item.trace.runId), ['original']);
  await writeFile(path.join(oldest.directory, 'execution.json'), '{}');
  const incomplete = await report();
  assert.match(incomplete.html, /original · 复验历史证据不可用.*SHA-256/);
  assert.match(incomplete.html, /历史问题 retry-1/);
  assert.doesNotMatch(incomplete.html, /历史问题 original/);
  final.audit.retryFrom = { ...middle, directory: path.dirname(root) };
  assert.match((await report()).html, /复验目录不在任务证据范围内/);
  const alias = path.join(root, 'outside-alias');
  await symlink(path.dirname(root), alias, 'junction');
  final.audit.retryFrom = { ...middle, directory: alias };
  assert.match((await report()).html, /归档物理路径越界/);
});

test('runtime CSV uses frozen classifications for older inputs and preserves current explicit assessments', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), '截图评估 CSV-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const plan = fixture();
  const source = plan.sources[0];
  plan.spec.classifications = [{ category: '可选适配', rowRefs: source.rows.map(row => ({ sourceId: source.sourceId, rowId: row.rowId })) }];
  const run = await freezeRun(directory, plan, { packagesDirectory: path.join(directory, '缺包'), mode: 'AFTER_ONLY',
    scripts: { C1: caseSnapshot }, device: { serial: 'SERIAL', api: '26', kind: 'emulator', instance: 'API26Phone' }, python: 'python3', runId: 'R1' });
  const decisions = path.join(directory, 'decisions.json'), output = path.join(directory, 'result.csv');
  const results = source.rows.map(({ rowId }) => ({ rowId, 处理结论: '无需适配', 处理说明: '接受新行为', 后续事项: '' }));
  results[1]['评估结论'] = '无需适配';
  await writeFile(decisions, JSON.stringify(results));
  t.mock.method(console, 'log', () => {});
  await main(['csv', run, source.sourceId, decisions, output]);
  const csv = parseCsv(await readFile(output, 'utf8'));
  assert.deepEqual(csv.headers.slice(-5), ['评估结论', '处理结论', '处理说明', '后续事项', '测试截图']);
  assert.deepEqual(csv.rows.map(row => row['评估结论']), ['可选适配', '无需适配']);
});
