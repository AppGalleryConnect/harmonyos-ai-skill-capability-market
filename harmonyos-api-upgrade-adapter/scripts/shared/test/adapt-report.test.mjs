import { loadChangelogIndex } from '../platform/changelog-index.mjs';
import { readRuleGapReviews } from '../platform/rule-gap-reviews.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { element, elements, sectionBody, texts } from './helpers/report-html.mjs';
import { mkdtemp, mkdir, writeFile, readFile, realpath, rm, cp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { initTask, importTaskCsv, registerTaskProject, beginTaskScan, completeTaskScan } from '../platform/task-context.mjs';
import { parseCsv, stringifyCsv, UPGRADE_HEADERS, DEPRECATED_HEADERS, hyperlink } from '../format/csv.mjs';
import { formatUpgradeResults } from '../format/upgrade-results.mjs';
import { formatDeprecatedResults } from '../format/deprecated-results.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { scanScript } from '../../report/scan-controls.mjs';
import { renderReport, validateReportHtml } from '../../report/render.mjs';
import { prepareReport } from '../../report/prepare.mjs';
import { main as csvTool } from '../../csv/cli.mjs';
import { compileNotRunGap } from '../platform/task-view.mjs';
import { compareRulePackEntries } from '../../scanner/behavior/upgrade-coverage.mjs';
import { createOfficialBehaviorReader } from '../../report/official-behavior.mjs';
import { catalogFromIndex, loadQueryCatalog, queryChanges } from '../platform/changelog-catalog.mjs';

const row = { 'Code Location': 'entry/src/A.ets:1', Title: '原始 <标题>', 'Changed in SDK': '26.0.0(26) Release', 'Rule ID': 'CH1' };

for (const kind of ['historical timeout', 'partial scan', 'partial scan with candidates']) test(`report displays ${kind} and separate Stage exclusions`, async t => {
  const legacy = kind === 'historical timeout';
  const candidates = kind === 'partial scan with candidates';
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'report-scan-evidence-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'build-profile.json5'), '{modules:[]}');
  const mode = 'upgrade', task = await initTask(root, { projects: [root], mode });
  const layout = await beginTaskScan(task.taskFile, { projectPath: root, mode });
  await mkdir(path.dirname(layout.workRawCsv), { recursive: true });
  await mkdir(layout.scannerDirectory, { recursive: true });
  const raw = stringifyCsv(UPGRADE_HEADERS, []);
  const status = legacy ? 'TIMED_OUT' : 'PARTIAL';
  const nativePasses = [{ modules: ['ar_measure'], status, durationMs: 3000,
    ...(legacy ? {} : { skippedFiles: ['ar_measure/src/slow<&>.cpp'] }) }];
  const textCandidates = candidates ? [{ module: 'ar_measure', ruleId: 'CH-CANDIDATE', api: 'fstat<T>()', location: 'ar_measure/src/slow<&>.cpp:17' }] : [];
  const applicability = { excluded: [{ title: 'ArkUI接口新增仅支持Stage模型的约束', ruleId: 'CH2026010615012',
    url: 'https://developer.huawei.com/example#ch2026010615012', reason: 'STAGE_MODEL_CONFIRMED',
    applicabilityProof: { modules: ['ar_measure'], configurations: [{ file: path.join(root, 'AppScope', 'app.json5') }] } }] };
  await writeFile(layout.workRawCsv, raw);
  await writeFile(layout.scanJson, JSON.stringify({ mode, batchId: layout.batchId, findings: [],
    ...(legacy ? {} : { scanCoverage: { cpp: status, nativePasses, textCandidates }, projectApplicability: applicability,
      codeSize: { total: { physicalLines: 31, codeLines: 21 }, byLanguage: {}, byModule: [] } }) }));
  if (legacy) {
    const historicalScope = { mode: 'RECOMMENDED', submittedRuleCount: 0,
      excluded: [{ ruleId: 'CH2', reason: 'OPTIONAL' }, { ruleId: 'CH3', reason: 'NOT_LISTED' }] };
    await writeFile(layout.coverageJson, JSON.stringify({
      scanCoverage: { cpp: status }, projectApplicability: applicability, devecoRuleScope: historicalScope,
    }));
    await writeFile(layout.diagnosticsJson, JSON.stringify({ nativePasses }));
  }
  await completeTaskScan(task.taskFile, layout.batchId);
  await writeFile(layout.progressPath, JSON.stringify({ groups: [], decisions: {}, delivery: {},
    versions: { oldTarget: '20', target: '26', compatible: '20' } }));
  const report = await renderReport({ taskFile: task.taskFile, mode });
  const html = await readFile(report.output, 'utf8');
  assert.match(html, legacy ? /ar_measure 的 C\/C\+\+ 语义扫描超时/ : /ar_measure 的 C\/C\+\+ 语义扫描部分完成，跳过 1 个文件/);
  assert.match(html, /ArkUI接口新增仅支持Stage模型的约束[\s\S]*工程排除[\s\S]*已确认采用 Stage 模型[\s\S]*适用模块：ar_measure/);
  assert.doesNotMatch(html, /DevEco 推荐规则|适用性过滤后保留/);
  assert.doesNotMatch(html, /配置依据|AppScope\/app.json5/);
  assert.doesNotMatch(html, /代码量|physicalLines|codeLines/);
  const projectBody = sectionBody(html, 'project-0');
  const followUp = sectionBody(html, 'follow-up-title');
  assert.deepEqual(texts(projectBody, 'h3'), []);
  assert.doesNotMatch(projectBody, /扫描覆盖|配置实施|独立验证/);
  if (candidates) {
    assert.match(projectBody, /C\/C\+\+ 文本候选 · 1 条（待人工核对）[\s\S]*CH-CANDIDATE[\s\S]*fstat&lt;T&gt;\(\)[\s\S]*slow&lt;&amp;&gt;\.cpp:17/);
  } else assert.doesNotMatch(projectBody, /C\/C\+\+ 文本候选/);
  assert.doesNotMatch(followUp, /遗留事项|扫描证据/);
  const gap = elements(projectBody, 'li').find(item => /ar_measure 的 C\/C\+\+ 语义扫描.*覆盖不完整.*扫描证据/.test(item.text));
  assert.ok(gap && elements(gap.body, 'a').some(link => link.text && /\.scan\.json$/.test(link.attrs.href)));
  assert.match(sectionBody(html, 'verification-title'), /未执行编译构建：没有登记构建回执，不表示编译通过/);
  assert.doesNotMatch(followUp, /<summary>扫描覆盖|DevEco 规则包覆盖：|<summary>跳过文件|耗时 3.0 秒|C\/C\+\+ 文本候选|CH-CANDIDATE/);
  assert.equal((projectBody.match(/覆盖不完整/g) ?? []).length, 1);
  assert.equal(report.gapCount, 2);
  assert.equal(report.rowCount, 0);
  assert.equal(await readFile(layout.rawCsv, 'utf8'), raw);
  const verify = ['verify', '--task', task.taskFile, '--project', root, '--mode', mode];
  const verified = await csvTool(verify);
  assert.equal(verified.reportSourceStatus, 'MATCH');
  assert.ok(verified.gaps.includes(compileNotRunGap));
  if (legacy) {
    assert.match(html, /diagnostics\.json/);
    await writeFile(layout.diagnosticsJson, JSON.stringify({ nativePasses: [] }));
    await assert.rejects(csvTool(verify), /报告来源已变化/);
  }
});

async function setup(t, mode, rows = [row, row], decisionOverrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), '适配报告 中文 # &-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'app'), module = path.join(project, 'entry');
  await mkdir(path.join(module, 'src', 'main'), { recursive: true });
  await writeFile(path.join(project, 'build-profile.json5'), '{modules:[{name:"entry",srcPath:"./entry"}]}');
  await writeFile(path.join(module, 'src', 'main', 'module.json5'), '{module:{type:"entry"}}');
  await writeFile(path.join(module, 'src', 'A.ets'), 'source');
  const task = await initTask(root, { projects: [project], mode });
  const raw = Buffer.from(stringifyCsv(mode === 'upgrade' ? UPGRADE_HEADERS : DEPRECATED_HEADERS, rows));
  const input = path.join(root, 'input.csv'); await writeFile(input, raw);
  const imported = await importTaskCsv(task.taskFile, { projectPath: project, inputCsv: input, mode });
  const layout = imported.outputLayout;
  const decisions = rows.map((_, i) => ({ rowId: `${sha256(raw)}:${i + 1}`, 评估结论: i === 0 ? '可选适配' : '待分类',
    处理结论: mode === 'upgrade' ? '无需适配' : 'NO_CHANGE',
    处理来源: 'MODEL_ASSESSED', 业务影响: '本行业务影响',
    处理说明: decisionOverrides['处理说明'] ?? '<script>alert("x")</script> & 理由',
    兼容性说明: '本行兼容依据', 变更文件: '', 验证证据: '真实证据标识',
    后续事项: decisionOverrides['后续事项'] ?? '' }));
  const csv = mode === 'upgrade' ? formatUpgradeResults(raw, decisions) : formatDeprecatedResults(raw, decisions);
  await writeFile(layout.adaptedCsv, csv);
  await mkdir(path.join(layout.deliveryDirectory, 'groups'));
  await writeFile(path.join(layout.deliveryDirectory, 'groups', 'actual.json'), JSON.stringify({ files: [{ rowIds: decisions.map(d => d.rowId) }],
    rowClassifications: decisions.length ? [{ category: '可选适配', rowIds: [decisions[0].rowId] }] : [] }));
  await writeFile(layout.progressPath, JSON.stringify({ groups: [{ record: 'groups/actual.json' }, { record: 'groups/missing.json' }] }));
  const pending = path.join(root, 'pending'); await mkdir(pending);
  await registerTaskProject(task.taskFile, { projectPath: pending, mode });
  await prepareReport({ taskFile: task.taskFile, mode, output: path.join(root, 'prepared-report.json') });
  const data = { title: '真实报告 <&>', projects: [{ projectKey: 'app', configuration: { oldTarget: '22', target: '26', compatible: '19' },
    rowClassifications: rows.length ? [{ category: '可选适配', rowIds: [decisions[0].rowId] }] : [],
    changes: [{ ruleId: 'CH1', version: row['Changed in SDK'], before: '原行为', after: '新行为', targetIsolation: 'target26',
      business: '实际业务', approval: '接受新行为', compatibility: '保持', gaps: '无新增' }],
    verification: [{ name: '编译', status: '未执行', details: '没有本轮真实回执', evidence: ['missing.log'] }] }] };
  return { root, task, layout, decisions, data, raw };
}

for (const mode of ['upgrade', 'deprecated']) test(`${mode} report links exact URLs in CSV text and escapes surrounding content`, async t => {
  const url = 'https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/changelogs-for-all-apps-b106#禁止在转场动画过程中更新消失节点的属性';
  const f = await setup(t, mode, [row], {
    处理说明: `参考官方说明：${url}。详见“${url}”中的说明。[文档](${url})和(https://example.test/a(b))。`,
    后续事项: `<script>alert("x")</script> & https://example.test/~. <https://example.test/?name=O'Reilly&page=1><http://example.test/docs>`,
  });
  const report = await renderReport({ taskFile: f.task.taskFile, mode, data: f.data });
  const html = await readFile(report.output, 'utf8');
  const link = escaped => `<a href="${escaped}" target="_blank" rel="noopener">${escaped}</a>`;
  assert.ok(html.includes(`参考官方说明：${link(url)}。详见“${link(url)}”中的说明。`));
  assert.ok(html.includes(`[文档](${link(url)})和(${link('https://example.test/a(b)')})。`));
  assert.ok(html.includes(`&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; ${link('https://example.test/~')}. `));
  assert.ok(html.includes(`&lt;${link('https://example.test/?name=O&#39;Reilly&amp;page=1')}&gt;&lt;${link('http://example.test/docs')}&gt;`));
  assert.ok(html.includes(`<td>${mode === 'deprecated' ? '无需修改' : f.decisions[0].处理结论}</td>`));
});

async function gapFixture() {
  const root = fileURLToPath(new URL('../../../references/changelogs/',import.meta.url));
  const catalog = catalogFromIndex(await loadChangelogIndex(root));
  return (from = '5.0.1(13) Release', to = '26.0.0(26) Beta1', inventory = []) => ({
    ...compareRulePackEntries(queryChanges(catalog,{from,to}),inventory),
    indexSource:catalog.indexSource, sources:[catalog.indexSource],
  });
}

test('自动补评只选精确区间内三项，完整保留其他覆盖事实', async () => {
  const compare = await gapFixture();
  const ui = 'SD2025020721034', web = 'SD2026032368425';
  const a='5.0.1(13) Release', b='5.0.2(14) Beta1', c='5.0.3(15) Beta1', d='5.0.3(15) Release', e='26.0.0(26) Beta1';
  for (const [from,to,ids] of [[a,b,[ui]],[b,c,['328']],[c,d,[]],[d,e,[web]],[a,c,[ui,'328']],[a,e,[ui,'328',web]]]) {
    const officialComparison = compare(from,to);
    const view = await readRuleGapReviews({officialComparison});
    assert.deepEqual(view.entries.map(item=>item.fact.changeId),ids);
    assert.equal(view.counts.ruleGapCount, officialComparison.missing.length);
    assert.equal(view.counts.ruleGapPendingCount,ids.length);
    assert.equal(view.counts.ruleGapSkippedCount,0);
    assert.equal(view.gaps.length,ids.length);
  }
  const comparison = compare();
  const inventory = comparison.entries.filter(item=>[ui,'328',web].includes(item.changeId));
  const covered = compare(a,e,inventory);
  assert.ok(covered.missing.length > 16);
  const view = await readRuleGapReviews({officialComparison:covered});
  assert.equal(view.counts.ruleGapCandidateCount,0);
  assert.deepEqual(view.gaps,[]);
  const others = covered.missing.slice(0,16);
  for (const selected of [[],inventory.filter(item => item.changeId === '328'),inventory]) {
    const entries = [...others,...selected];
    const officialComparison = {...comparison, entries, missing:entries, missingRuleCount:entries.length};
    const result = await readRuleGapReviews({officialComparison});
    assert.equal(result.counts.ruleGapCount,16+selected.length);
    assert.equal(result.counts.ruleGapCandidateCount,selected.length);
    assert.equal(result.counts.ruleGapPendingCount,selected.length);
    assert.equal(result.gaps.length,selected.length);
  }
  const stale = structuredClone(comparison);
  stale.from = c;
  assert.deepEqual((await readRuleGapReviews({officialComparison:stale})).entries.map(x=>x.fact.changeId),[web]);
  comparison.missing.pop();
  await assert.rejects(readRuleGapReviews({officialComparison:comparison}),/身份不一致/);
});

test('零行工程直接登记三种补评，旧决定隔离，报告与验证只统计候选', async t => {
  const f = await setup(t,'upgrade',[]);
  const options = ['--task',f.task.taskFile,'--project',path.join(f.root,'app'),'--mode','upgrade'];
  const compare = await gapFixture();
  const officialComparison = compare();
  const source = path.join(f.root,'rules.json');
  await writeFile(source,'current');
  officialComparison.sources.push({file:source,hash:sha256(await readFile(source))});
  const inspect = () => csvTool(['inspect','--rule-gaps',...options]);
  const prepare = () => csvTool(['prepare-rule-gaps',...options]);
  const input = path.join(f.root,'review.json');
  const progress = async () => JSON.parse(await readFile(f.layout.progressPath,'utf8'));
  const record = async data => {
    await writeFile(input,JSON.stringify({files:['entry/src/A.ets'],locations:['entry/src/A.ets:1'],
      category:'可选适配',reason:'实际业务影响',evidence:['直接核对当前源码'],...data}));
    return csvTool(['record-rule-gap-review',...options,'--input',input]);
  };
  const render = async () => {
    const report = await renderReport({taskFile:f.task.taskFile,mode:'upgrade'});
    assert.equal(report.rowCount,0);
    return readFile(report.output,'utf8');
  };
  const profile = path.join(f.root,'app','build-profile.json5');
  const versions = {oldTarget:'5.0.1(13)',target:'26.0.0',compatible:'5.0.1(13)'};
  const changeProfile = (targetSdkVersion, compatibleSdkVersion=versions.compatible) => writeFile(profile,JSON.stringify({
    app:{products:[{name:'default',targetSdkVersion,compatibleSdkVersion}]}, modules:[{name:'entry',srcPath:'./entry'}]}));
  await changeProfile(versions.oldTarget);
  await writeFile(f.layout.progressPath,JSON.stringify({groups:[],decisions:{},delivery:{},versions}));
  assert.equal((await inspect()).ruleGapCandidateCount,undefined);
  await mkdir(path.dirname(f.layout.scanJson),{recursive:true});
  const save = comparison => writeFile(f.layout.scanJson,JSON.stringify({mode:'upgrade',batchId:f.layout.batchId,findings:[],officialComparison:comparison}));
  await save(compare('5.0.3(15) Beta1','5.0.3(15) Release'));
  assert.equal((await prepare()).required,false);
  assert.equal((await progress()).ruleGapReviews,undefined);
  await save(officialComparison);
  const summary = () => csvTool(['prepare-assessment',...options]);
  const first = await summary();
  assert.equal(first.coverage.complete,true);
  assert.equal(first.ruleGapActionRequired,true);
  assert.equal((await inspect()).ruleGapActionCount,3);
  assert.match(first.ruleGapNext,/prepare-rule-gaps/);
  const plan = path.join(f.layout.deliveryDirectory,'spec.md');
  const spec = () => csvTool(['prepare-spec',...options,'--input',input,'--output',plan]);
  const verify = () => csvTool(['verify',...options]);
  await writeFile(input,JSON.stringify({narrative:'本工程没有业务代码修改',items:[]}));
  await assert.rejects(spec(),/prepare-rule-gaps/);
  await render();
  await assert.rejects(verify(),/prepare-rule-gaps/);
  for (const args of [['inspect'],['inspect','--summary'],['validate','--summary'],['prepare-assessment']]) {
    const receipt = await csvTool([...args,...options]);
    for (const key of ['ruleGapCount','ruleGapActionCount','ruleGapRechecks','ruleGapReviews','ruleGapCandidateCount','ruleGapPendingCount','ruleGapAssessedCount'])
      assert.equal(key in receipt,false,key);
  }
  const pending = await inspect();
  assert.equal('ruleGapCount' in pending,false);
  assert.equal(pending.ruleGapDecisionRequired,false);
  assert.equal(pending.ruleGapCandidateCount,3);
  const [ui,window,web] = pending.ruleGapReviews.map(item=>item.fact.id);
  const other = officialComparison.missing.find(entry=>entry.changeId==='CH2026031811135');
  const prior = await progress();
  prior.ruleGapReviewDecision={answer:'缺失规则 20 条', source:'historical'};
  prior.decisions.ruleGapReview={action:'SKIP',basis:pending.ruleGapBasis,answer:'否',source:'historical'};
  await writeFile(f.layout.progressPath,JSON.stringify(prior));
  assert.equal((await inspect()).ruleGapPendingCount,3);
  const old = {id:window,category:'必须适配',outcome:'MODIFIED',proposal:'历史修复',decision:{action:'APPLY_APPROVED_CHANGE'},changes:['历史改动']};
  prior.decisions.ruleGapReview.action='REVIEW';
  await writeFile(f.layout.progressPath,JSON.stringify({...prior,ruleGapBasis:pending.ruleGapBasis,ruleGapReviews:[old,{id:other.id}]}));
  const prepared = await prepare();
  assert.equal(prepared.entries.length,3);
  assert.equal('ruleGapCount' in prepared,false);
  assert.equal((await summary()).ruleGapActionRequired,true);
  assert.deepEqual((await progress()).ruleGapHistory[0].entries[0],old);
  await assert.rejects(record({id:other.id}),/范围/);
  await assert.rejects(record({id:ui,category:'必须适配'}),/只支持/);
  await assert.rejects(record({id:window,proposal:'改配置'}),/不能提交/);
  await assert.rejects(record({id:window,decision:{}}),/字段不允许/);
  await assert.rejects(record({id:window,solution:{scenario:'桌面'}}),/advice/);
  await assert.rejects(record({id:web,solution:{advice:'禁止建议'}}),/字段不允许/);
  await assert.rejects(record({id:web,category:'待分类'}),/next/);
  await record({id:web,category:'待分类',next:'核对 Web 组件'});
  await record({id:ui,category:'无需适配'});
  await record({id:window,solution:{scenario:'桌面',advice:'保留 <floating>'}});
  assert.equal((await inspect()).ruleGapPendingCount,1);
  assert.deepEqual((await prepare()).entries.map(item=>item.id),[web]);
  const partial = await summary();
  assert.equal((await inspect()).ruleGapPendingCount,1);
  assert.equal('ruleGapPendingCount' in partial,false);
  assert.equal(partial.ruleGapActionRequired,false);
  assert.equal((await inspect()).ruleGapActionCount,0);
  assert.equal(partial.ruleGapNext,undefined);
  await writeFile(input,JSON.stringify({narrative:'本工程没有业务代码修改',items:[]}));
  await spec();
  await render();
  assert.equal((await verify()).ruleGapActionRequired,false);
  assert.equal((await inspect()).ruleGapPendingCount,1);
  await record({id:ui,solution:{component:'面板',scenario:'打开',before:'保留宽度',after:'释放宽度'}});
  await record({id:web,solution:{scenario:'在线文档'}});
  assert.equal((await prepare()).required,false);
  const html=await render();
  const scan = sectionBody(html, 'scan-title');
  assert.equal(elements(scan, 'article').length, 3);
  assert.doesNotMatch(html, /缺失规则 20 条|项补评结果|扫描规则未覆盖的变更是否补充评估/);
  assert.doesNotMatch(scan, /扫描规则没有覆盖|未覆盖|逐条核对的变更/);
  assert.doesNotMatch(html, /class="source auto"|>主表</);
  assert.match(html,/修改建议[\s\S]*保留 &lt;floating&gt;/);
  assert.match(html,/面板[\s\S]*保留宽度[\s\S]*释放宽度/);
  assert.match(html,/在线文档[\s\S]*可能影响/);
  assert.doesNotMatch(html,/历史修复|历史改动|待用户决定|跳过补充评估|建议与影响|未取得修复批准|JSVM基于/);
  for (const command of ['validate','verify']) {
    const result=await csvTool([command,...options]);
    assert.equal('ruleGapCount' in result,false);
    assert.equal(result.ruleGapActionRequired,false);
    const reviews = await inspect();
    assert.equal(reviews.ruleGapAssessedCount,3);
    assert.equal(reviews.ruleGapPendingCount,0);
    assert.equal(result.pendingCount,0);
  }
  await changeProfile(versions.target);
  assert.equal((await inspect()).ruleGapAssessedCount,3);
  await changeProfile(versions.target,'5.0.2(14)');
  assert.equal((await inspect()).ruleGapPendingCount,3);
  await changeProfile(versions.target);
  const added = path.join(f.root,'app','entry','src','Browser.ets');
  await writeFile(added,'Web({src: url, controller})');
  const changed = await inspect();
  assert.equal(changed.ruleGapPendingCount,1);
  assert.equal(changed.ruleGapActionCount,1);
  assert.deepEqual(changed.ruleGapRechecks.map(item=>item.id),[web]);
  assert.equal(path.basename(changed.ruleGapRechecks[0].changedFiles[0]),'Browser.ets');
  const webReview = {id:web,solution:{scenario:'在线文档'}};
  await assert.rejects(record(webReview),/prepare-rule-gaps/);
  const recheck = (await prepare()).entries[0].recheck;
  assert.equal((await csvTool(['inspect',...options,'--summary'])).ruleGapActionRequired,true);
  await assert.rejects(spec(),/prepare-rule-gaps/);
  await assert.rejects(csvTool(['record-decision',...options,'--input',input]),/prepare-rule-gaps/);
  assert.deepEqual((await prepare()).entries[0].recheck,recheck);
  await assert.rejects(record(webReview),/recheckKey/);
  await writeFile(added,'Web({src: newUrl, controller})');
  await assert.rejects(record({...webReview,recheckKey:recheck.key,recheckReason:'旧复核'}),/prepare-rule-gaps/);
  const latest = (await prepare()).entries[0].recheck;
  assert.notEqual(latest.key,recheck.key);
  await assert.rejects(record({...webReview,recheckKey:recheck.key,recheckReason:'旧复核'}),/recheckKey/);
  assert.equal((await record({...webReview,recheckKey:latest.key,recheckReason:'重新核对新增的网页加载入口'})).ruleGapPendingCount,0);
  await writeFile(path.join(f.root,'app','entry','src','A.ets'),'changed source');
  await assert.rejects(csvTool(['verify',...options]),/变化|过期/);
  assert.equal((await inspect()).ruleGapPendingCount,3);
  assert.doesNotMatch(await render(),/保留 &lt;floating&gt;/);
  await prepare();
  const refreshed = await progress();
  assert.equal(refreshed.ruleGapHistory.at(-1).entries.find(item=>item.id===window).solution.advice,'保留 <floating>');
  assert.ok(refreshed.ruleGapReviews.every(item=>item.outcome==='PENDING' && !item.solution));
  await writeFile(source,'changed');
  assert.equal((await inspect()).ruleComparisonSourceStale,true);
  await assert.rejects(prepare(),/来源已变化/);
});

for (const mode of ['upgrade', 'deprecated']) test(`${mode} report keeps template styles, duplicate rows, gaps and separate classifications`, async t => {
  const { root, task, layout, decisions, data, raw } = await setup(t, mode);
  const result = await renderReport({ taskFile: task.taskFile, mode, data });
  const html = await readFile(result.output, 'utf8');
  assert.match(html, /<title>真实报告 &lt;&amp;&gt;<\/title>/);
  assert.match(html, /<h1>真实报告 &lt;&amp;&gt;<\/h1>/);
  assert.match(html, /<head>[\s\S]*<style>[\s\S]*<\/style>[\s\S]*<\/head>/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; 理由/);
  assert.ok(html.includes(scanScript));
  assert.throws(() => validateReportHtml(html.replace(scanScript, '<script>bad()</script>')), /脚本/);
  assert.throws(() => validateReportHtml(html.replace(scanScript, scanScript + scanScript)), /脚本/);
  assert.doesNotMatch(html.replace(scanScript, ''), /<script\b|模板预览|待填写/);
  assert.match(html, /pending/); assert.match(html, mode === 'upgrade' ? /扫描调用数未知/ : /原始行数未知/); assert.ok(html.includes(mode === 'upgrade' ? 'data-label="适配对象"' : 'data-label="工程"')); assert.match(html, /groups[/\\]missing.json/);
  assert.match(html, /证据缺失/); assert.match(html, /未执行/);
  if (mode === 'upgrade') {
    assert.equal((html.match(/id="follow-up-title"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /<summary>来源、缺口与后续事项/);
    assert.match(html, /app（仅导入 CSV，范围未核实）/);
    assert.match(html, /pending（未扫描）/); assert.match(html, /未知 → 未知/);
    assert.match(sectionBody(html, 'scan-title'), /CSV 导入/);
    assert.ok(result.gapCount > 0);
    for (const link of elements(html, 'a')) {
      if (link.attrs.href.startsWith('#')) assert.equal(link.attrs.target, undefined);
      else assert.equal(link.attrs.target, '_blank');
    }
  } else {
    assert.match(html, /废弃 API 扫描/);
    assert.doesNotMatch(html, /完整 rowId|未提供，需补充依据|总 Token 消耗量/);
    assert.doesNotMatch(html, /id="follow-up-title"/);
  }
  assert.equal(result.rowCount, 2);
  for (const d of decisions) assert.equal(html.split(`data-row-id="${d.rowId}"`).length - 1, 1);
  if (mode === 'upgrade') { assert.match(html, /可选适配/); assert.match(html, /评估：/); }
  else { assert.match(html, /本行兼容依据/); assert.match(html, /本行业务影响/); assert.match(html, /真实证据标识/); assert.doesNotMatch(html, /MODEL_ASSESSED/);
    assert.match(await readFile(layout.adaptedCsv, 'utf8'), /MODEL_ASSESSED/); }
  assert.equal((await renderReport({ taskFile: task.taskFile, mode, data })).sha256, result.sha256);
  assert.deepEqual(await readFile(layout.rawCsv), raw);
  // prepare 阶段省略已退役的报告选择字段。
  const prepared = JSON.parse(await readFile(path.join(root, 'prepared-report.json'), 'utf8'));
  for (const change of prepared.projects[0].changes) assert.ok(!Object.hasOwn(change, 'keyDecision'));
});

test('行为报告首屏按已记录扫描范围和版本生成，限定目录与模块取交集', async t => {
  const { root, task, layout } = await setup(t, 'upgrade', []);
  const project = await realpath(path.join(root, 'app'));
  const entry = path.join(project, 'entry');
  await writeFile(layout.progressPath, JSON.stringify({ groups: [], versions: {
    oldTarget: 'API 17', target: 'API 26', compatible: 'API 17 → API 20',
  } }));
  await mkdir(path.dirname(layout.scanJson), { recursive: true });
  const cases = [
    { roots: [project], scanDirs: [], label: 'app' },
    { roots: [entry], scanDirs: [], label: 'app（entry）' },
    { roots: [entry, path.join(project, 'other')],
      scanDirs: [path.join(entry, 'src', '目录 & 示例'), path.join(project, 'tools')],
      label: 'app（entry/src/目录 &amp; 示例）' },
    { roots: [entry], scanDirs: [project], label: 'app（entry）' },
    { roots: [project], scanDirs: [], label: 'app', kmp: { scannedFileCount: 13 } },
  ];
  for (const { roots, scanDirs, label, kmp } of cases) {
    await writeFile(layout.scanJson, JSON.stringify({ mode: 'upgrade', batchId: layout.batchId,
      findings: [], sourceScope: { roots, scanDirs }, kmp }));
    const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade' });
    const html = await readFile(result.output, 'utf8');
    const hero = element(html, 'header', { class: 'hero' }).body;
    assert.match(html, /<title>API版本升级适配报告<\/title>/);
    assert.match(hero, /<h1>API版本升级适配报告<\/h1>/);
    assert.match(hero, /报告生成时间/);
    assert.doesNotMatch(hero, /hero-status|target|最低兼容/);
    assert.ok(html.includes(label));
    assert.match(html, /API 17 → API 26/); assert.match(html, /API 17 → API 20/);
    assert.doesNotMatch(hero, /KMP 补扫/);
    if (kmp) {
      const scan = element(html, 'details', { id: 'kmp-scan-0' }).body;
      assert.match(scan, /KMP 补扫范围 13 个 Kotlin 文件/);
      assert.match(scan, /KMP 补扫未命中相关变更/);
    } else assert.doesNotMatch(html, /id="kmp-scan-/);
  }
});

test('行为报告在同一规则章节依次显示宿主和 KMP，保留原始行链接', async t => {
  const kotlin = { ...row, Language: 'Kotlin', 'Code Location': 'kmp-root-1/src/Call.kt:7:2' };
  const host = { ...row, Language: 'ArkTS' };
  const { task, layout, raw, decisions, data } = await setup(t, 'upgrade', [kotlin, host]);
  await mkdir(path.dirname(layout.scanJson), { recursive: true });
  await writeFile(layout.scanJson, JSON.stringify({
    mode: 'upgrade', batchId: layout.batchId,
    findings: [{ ...kotlin, 'Detection Source': 'KOTLIN_CINTEROP_STATIC', kotlinBinding: {
      name: 'custom.NativeCall', header: 'native.h', abis: ['arm64-v8a'],
      origin: [{ abi: 'arm64-v8a', definition: 'native.def', declarations: 'Native.kt' }],
    } }, host],
    kmp: { scannedFileCount: 13,
      bridgeCandidates: [{ codeLocation: 'kmp-root-1/src/Bridge.kt:8:1', member: 'toggle' }] },
  }));
  for (const decision of decisions) decision['后续事项'] = '核对业务触发';
  await writeFile(layout.adaptedCsv, formatUpgradeResults(raw, decisions));
  const report = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(report.output, 'utf8');
  assert.doesNotMatch(element(html, 'header', { class: 'hero' }).body, /KMP 补扫/);
  const chapter = sectionBody(html, 'scan-title');
  const table = element(chapter, 'div', { class: 'scan-table' }).body;
  const kotlinSection = element(chapter, 'details', { id: 'kmp-scan-0' }).body;
  assert.match(chapter, /共 1 项变更，涉及 2 处调用/);
  assert.match(table, /id="scan-row-0-2"[\s\S]*entry\/src\/A\.ets:1/);
  assert.match(table, /id="scan-row-0-1"[\s\S]*Call\.kt:7:2/);
  assert.match(kotlinSection, /ArkTS 互操作待核对 · 1 处[\s\S]*Bridge\.kt:8:1[\s\S]*toggle/);
  assert.doesNotMatch(kotlinSection, /entry\/src\/A\.ets:1/);
  assert.match(table, /项目自建 cinterop 扫描证据[\s\S]*custom\.NativeCall[\s\S]*native\.def/);
  assert.equal((html.match(/KMP 补扫范围 13 个 Kotlin 文件/g) ?? []).length, 1);
  assert.deepEqual([...chapter.matchAll(/data-row-id="([^"]+)"/g)].map(match => match[1]), decisions.map(d => d.rowId));
  for (const n of [1,2]) assert.ok(table.includes('href="#scan-row-0-' + n + '"'));
  assert.deepEqual(await readFile(layout.rawCsv), raw);
});

test('zero-row reports retain zero counts, and final HTML missing style tags is rejected', async t => {
  const { task, data } = await setup(t, 'upgrade', []);
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  assert.equal(result.rowCount, 0);
  const html = await readFile(result.output, 'utf8');
  assert.match(html, /扫描范围：0 处调用/);
  assert.doesNotThrow(() => validateReportHtml(html, []));
  assert.throws(() => validateReportHtml(html.replace(/<\/?style>/g, ''), []), /样式/);
  assert.throws(() => validateReportHtml(html.replace('<main', '<script>bad()</script><main'), []), /脚本/);
  assert.doesNotThrow(() => validateReportHtml(html.replace('</main>', '<p>onerror= 仅文本 &lt;script&gt;</p></main>'), []));
});

test('历史版本对象在总览展示，配置变更使已交付报告过期', async t => {
  const { root, task, layout } = await setup(t, 'upgrade', []);
  const progress = { groups: [], versions: { oldTarget: '6.0.0(20)', target: '26.0.0',
    compatible: { old: '5.0.0(12)', current: '6.0.0(20)', note: '已回读 <&>' } },
    configurationImplementation: '已实施，实际 target 为 26.0.0' };
  await writeFile(layout.progressPath, JSON.stringify(progress));
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade' });
  const html = await readFile(result.output, 'utf8');
  assert.doesNotMatch(element(html, 'header', {class:'hero'}).text, /最低兼容/);
  assert.match(html, /data-label="最低兼容版本">5\.0\.0\(12\) → 6\.0\.0\(20\)<\/td>/);
  assert.match(html, /data-label="target升级">6\.0\.0\(20\) → 26\.0\.0<\/td>/);
  assert.doesNotMatch(html, /\[object Object\]|配置实施|已实施，实际 target 为 26\.0\.0|已回读 &lt;&amp;&gt;/);
  const verify = ['verify', '--task', task.taskFile, '--project', path.join(root, 'app'), '--mode', 'upgrade'];
  assert.equal((await csvTool(verify)).reportSourceStatus, 'MATCH');
  const published = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  assert.equal(published.configurationImplementation, progress.configurationImplementation);
  published.versions.compatible.note = '补充配置回读';
  await writeFile(layout.progressPath, JSON.stringify(published));
  await assert.rejects(csvTool(verify), /配置记录已变化/);
});

test('精简带说明的兼容版本，单值使用旧兼容记录并核对其来源', async t => {
  const { root, task, layout } = await setup(t, 'upgrade', []);
  const cases = [
    { compatible: '原值 6.0.0(20) → 计划 6.1.1(24)（API24，用户确认升级）', expected: '6.0.0(20) → 6.1.1(24)' },
    { oldCompatible: '5.0.0(12)', compatible: '6.0.0(20)', expected: '5.0.0(12) → 6.0.0(20)' },
    { oldCompatible: '6.0.0(20)', compatible: '6.0.0(20)', expected: '6.0.0(20)' },
    { oldCompatible: 'API 20', compatible: '6.0.0(20)', expected: '6.0.0(20)' },
    { oldCompatible: '6.0.0(20)', compatible: '等待用户决定', expected: '未知' },
  ];
  for (const { expected, ...values } of cases) {
    await writeFile(layout.progressPath, JSON.stringify({ groups: [], versions: { oldTarget: '20', target: '26', ...values } }));
    const report = await renderReport({ taskFile: task.taskFile, mode: 'upgrade' });
    const html = await readFile(report.output, 'utf8');
    assert.doesNotMatch(element(html, 'header', {class:'hero'}).text, /最低兼容/);
    assert.ok(html.includes(`data-label="最低兼容版本">${expected}</td>`));
  }
  const verify = ['verify', '--task', task.taskFile, '--project', path.join(root, 'app'), '--mode', 'upgrade'];
  const current = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  current.versions.compatible = '6.1.1(24)';
  await writeFile(layout.progressPath, JSON.stringify(current));
  await renderReport({ taskFile: task.taskFile, mode: 'upgrade' });
  assert.equal((await csvTool(verify)).reportSourceStatus, 'MATCH');
  const published = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  published.versions.oldCompatible = '5.0.0(12)';
  await writeFile(layout.progressPath, JSON.stringify(published));
  await assert.rejects(csvTool(verify), /配置记录已变化/);
});

test('deprecated reports accept plain and historical linked titles while rejecting label changes', async t => {
  const title = '中文,"引号"\n下一行';
  const linked = hyperlink('https://example.test/deprecated', title);
  const { task, layout, data, raw } = await setup(t, 'deprecated', [{ ...row, Title: linked }, { ...row, Title: linked }]);
  const result = await renderReport({ taskFile: task.taskFile, mode: 'deprecated', data });
  const html = await readFile(result.output, 'utf8');
  assert.ok(html.includes('href="https://example.test/deprecated"'));
  assert.ok(html.includes('中文,&quot;引号&quot;\n下一行'));
  assert.equal(result.rowCount, 2);
  const adapted = parseCsv(await readFile(layout.adaptedCsv, 'utf8'));
  assert.deepEqual(adapted.rows.map(r => r.Title), [title, title]);
  for (const r of adapted.rows) r.Title = linked;
  await writeFile(layout.adaptedCsv, stringifyCsv(adapted.headers, adapted.rows));
  assert.equal((await renderReport({ taskFile: task.taskFile, mode: 'deprecated', data })).rowCount, 2);
  adapted.rows[1].Title = '错误标题';
  await writeFile(layout.adaptedCsv, stringifyCsv(adapted.headers, adapted.rows));
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'deprecated', data }), /原列|对应/);
  assert.deepEqual(await readFile(layout.rawCsv), raw);
});

test('report publication rejects result mismatch and unknown or duplicate classifications', async t => {
  const { task, layout, data, decisions } = await setup(t, 'upgrade');
  data.projects[0].rowClassifications.push({ category: '无需适配', rowIds: [decisions[0].rowId] });
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /分类重复/);
  data.projects[0].rowClassifications = [{ category: '无需适配', rowIds: ['foreign:1'] }];
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /未知/);
  data.projects[0].rowClassifications = [];
  const original = await readFile(layout.adaptedCsv, 'utf8');
  const csv = parseCsv(original);
  csv.rows[0]['评估结论'] = '必须适配';
  await writeFile(layout.adaptedCsv, stringifyCsv(csv.headers, csv.rows));
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /评估结论与分组分类冲突/);
  await writeFile(layout.adaptedCsv, original.replace('原始 <标题>', '错误标题'));
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /原列|对应/);
});

test('two projects with identical scan bytes retain separate row coverage and unique HTML IDs', async t => {
  const { root, task, layout, raw, decisions, data } = await setup(t, 'upgrade');
  const other = path.join(root, 'other'); await cp(path.join(root, 'app'), other, { recursive: true });
  await registerTaskProject(task.taskFile, { projectPath: other, mode: 'upgrade' });
  const imported = await importTaskCsv(task.taskFile, { projectPath: other, mode: 'upgrade', inputCsv: path.join(root, 'input.csv') });
  await writeFile(imported.outputLayout.adaptedCsv, formatUpgradeResults(raw, decisions.map(decision => ({
    ...decision, 评估结论: '待分类',
  }))));
  await writeFile(imported.outputLayout.progressPath, '{"groups":[]}');
  data.projects[0].changes[0].keyDecision = '工程A评估方案';
  data.projects[0].changes[0].approval = '工程A批准方案A';
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  progress.testSuggestions = ['工程A：在phone上打开搜索页，确认阴影符合旧体验'];
  await writeFile(layout.progressPath, JSON.stringify(progress));
  await writeFile(imported.outputLayout.progressPath, JSON.stringify({ groups: [], testSuggestions: ['工程B：在tablet上展开菜单，确认文字完整'] }));
  data.projects.push({ ...data.projects[0], projectKey: 'other', changes: data.projects[0].changes.map(change => ({ ...change, keyDecision: '工程B评估方案', approval: '工程B暂不批准' })) });
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  assert.equal(result.rowCount, 4);
  const html = await readFile(result.output, 'utf8');
  assert.equal(html.match(/data-row-id=/g).length, 4);
  assert.doesNotMatch(html, /id="key-decisions-title"|class="metric-decisions"|工程A评估方案|工程B评估方案/);
  const followUp = sectionBody(html, 'follow-up-title');
  assert.ok(html.indexOf('id="project-2"') < html.indexOf('id="follow-up-title"'));
  const projects = elements(followUp, 'section', { class: 'follow-up-project' }).map(node => node.body);
  assert.equal(projects.length, 3);
  assert.match(projects[0], /app · 测试建议 · 0 条/);
  assert.match(projects[1], /pending · 测试建议 · 0 条/);
  assert.match(projects[2], /other · 测试建议 · 0 条/);
  assert.doesNotMatch(followUp, /工程A：|工程B：/);
});

test('旧报告 JSON 可继续读取，关键决策只来自登记的明确答复', async t => {
  const url = 'https://example.test/change#CH1';
  const { task, data } = await setup(t, 'upgrade', [{ ...row, Title: `=HYPERLINK("${url}","同名 <变更>")` }]);
  data.projects[0].changes[0].keyDecision = '方案A <保持>；方案B & 接受';
  data.projects[0].changes[0].approval = '用户批准方案A；答复来源：本轮确认';
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(result.output, 'utf8');
  assert.ok(html.includes(`href="${url}"`) && html.includes('CH1') && html.includes('同名 &lt;变更&gt;'));
  assert.doesNotMatch(html, /id="key-decisions-title"|class="metric-decisions"|方案A &lt;保持&gt;/);
  assert.equal(result.rowCount, 1);
  assert.equal((html.match(/data-row-id=/g) ?? []).length, 1);
  assert.doesNotMatch(html, /统计仅包含已取得的 CSV|全部工程原始行数已核对|范围外 0 行/);
  assert.ok(html.includes('扫描调用数未知'));
});

test('DevEco 报告展示官方前后对照，只有变更影响时保留官网链接与隔离状态', async t => {
  const rows = [
    { ...row, 'Rule ID': '274', 'Changed in SDK': '5.0.2(14) Beta1', Title: 'Navigation的menus接口、NavDestination的title和menus接口支持Resource类型资源' },
    { ...row, 'Rule ID': 'CH2025050827493', 'Changed in SDK': '5.0.1(13) Release', Title: 'NavDestination的Dialog模式默认支持系统动画' },
    { ...row, 'Rule ID': 'rich-editor', 'Changed in SDK': '5.0.2(14) Beta1',
      Title: 'RichEditor（富文本）在光标处于文本起始位置情况时向前删除空文本onWillChange回调变更' },
    row,
  ];
  const { task, layout, data, decisions } = await setup(t, 'upgrade', rows);
  await mkdir(path.dirname(layout.scanJson), { recursive: true });
  const references = ['274.md:10', 'CH2025050827493.md:10', '262.md:10', 'unknown.md:1'];
  await writeFile(layout.scanJson, JSON.stringify({ mode: 'upgrade', batchId: layout.batchId,
    findings: rows.map((source, index) => ({ ...source, 'Source Reference': references[index] })) }));
  await writeFile(path.join(layout.deliveryDirectory, 'groups', 'actual.json'), JSON.stringify({
    identity: JSON.stringify([rows[0]['Rule ID'], rows[0]['Changed in SDK']]),
    files: [{ rowIds: [decisions[0].rowId] }], rowClassifications: data.projects[0].rowClassifications,
  }));
  const html = await readFile((await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data })).output, 'utf8');
  assert.doesNotMatch(html, /274 · Navigation/);
  const navigation = elements(html, 'article').find(item => texts(item.body, 'h4').some(title => /^Navigation/.test(title)));
  assert.ok(navigation);
  const official = element(navigation.body, 'a', { class: 'change-link' });
  assert.equal(official.text, '官方变更说明');
  assert.match(official.attrs.href, /^https:\/\/developer\.huawei\.com\/[^"]+#navigation/);
  assert.equal(element(navigation.body, 'div', { class: 'behavior-summary' }).text, 'target 隔离：官方未说明版本隔离');
  assert.ok(texts(navigation.body, 'summary').some(text => text.startsWith('逐行依据与处理明细')));
  assert.doesNotMatch(html, /由于NavigationMenuItem变量类型变更为|官方未单列变更前后|此变更涉及应用适配。/);
  assert.match(html, /<p class="official-excerpt">\| 组件 \| 变更前 \| 变更后 \|\n\| --- \| --- \| --- \|\n\| RichEditorController构造的富文本 \|[^\n]*\[-1, -1\][^\n]*\[0, 0\]/);
  assert.match(html, /变更前：NavDestination的Dialog模式，无系统默认动画。/);
  assert.match(html, /变更后：NavDestination的Dialog模式，默认带有系统转场动画。/);
  assert.match(html, /target 隔离：官方已做版本隔离，仅在 targetSdkVersion ≥ 5\.0\.1\(13\) 时生效/);
  assert.match(html, /<p>官方原文待核对<\/p>/);
  assert.doesNotMatch(html, /变更前：原行为|target 隔离：target26/);
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  for (const name of ['274.md', '262.md', 'CH2025050827493.md', 'changelogs-index.json']) {
    const snapshot = progress.delivery.reportInputs.files.find(file => path.basename(file.file) === name);
    assert.equal(snapshot?.hash, sha256(await readFile(snapshot.file)));
  }
});

test('官方原文保留同一变更的多组前后对照并核对通道', async () => {
  const root = fileURLToPath(new URL('../../../references/changelogs/', import.meta.url));
  const read = createOfficialBehaviorReader(root);
  const group = { ruleId: 'CH2026032801249', version: '26.0.0(26) Beta1',
    sourceReference: 'CH2026032801249.md:10', titles: ['内置文本的组件文本样式优化'] };
  const entry = await read(group);
  for (const excerpt of [entry.before, entry.after]) {
    assert.match(excerpt, /场景一：孤字换行优化[\s\S]*场景二：小语种行高优化[\s\S]*场景三/);
  }
  assert.equal(await read({ ...group, version: '26.0.0(26) Release' }), null);
});

test('报告按扫描正文哈希读取当前分条文件', async () => {
  const root = fileURLToPath(new URL('../../../references/changelogs/', import.meta.url));
  const read = createOfficialBehaviorReader(root);
  const catalog = await loadQueryCatalog(root);
  const current = catalog.entries.find(entry => entry.changeId === 'CH2026032801249');
  const group = { ruleId: current.changeId, version: current.version, sourceReference: current.sourceReference, titles: [current.title] };
  const comparison = entry => ({ entries: [{ ...entry, ruleIds: [current.changeId] }] });
  const official = await read(group, undefined, comparison(current));
  assert.match(official.before, /孤字换行/);
  assert.match(official.after, /孤字换行/);
  assert.equal(path.basename(official.snapshots[1].file), current.document);
  assert.equal(await read(group, undefined, comparison({ ...current, documentSha256: '0'.repeat(64) })), null);
});

test('只有官方明确表述时显示未做版本隔离，正文哈希不符时不引用', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'official-report-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const version = '26.0.0(26) Beta1', name = 'beta1-ux-style-and-effect-changes.md';
  const document = '26.0.0/' + name, file = path.join(root, '26.0.0', name);
  await mkdir(path.dirname(file));
  const source = '## 变更示例\n\n**说明**\n\n此变更未做版本隔离。\n\n变更前：旧行为。\n\n变更后：新行为。\n';
  await writeFile(file, source);
  await writeFile(path.join(root, 'changelogs-index.json'), JSON.stringify({
    schemaVersion: 1, documents: [{ path: document, sha256: sha256(source) }], overview: [],
  }));
  const group = { ruleId: 'fixture', version, sourceReference: document + ':1', titles: ['变更示例'] };
  assert.equal((await createOfficialBehaviorReader(root)(group)).target, '未做版本隔离');
  await writeFile(file, source.replace('未做', '已做'));
  assert.equal(await createOfficialBehaviorReader(root)(group), null);
});

test('升级报告投影范围外和评估待定，兼容历史 CSV 标签', async t => {
  const { task, layout, data, decisions, raw } = await setup(t, 'upgrade');
  data.projects[0].rowClassifications = [];
  await writeFile(path.join(layout.deliveryDirectory, 'groups', 'actual.json'), JSON.stringify({ files: [{ rowIds: decisions.map(item => item.rowId) }],
    rowClassifications: [{ category: '范围外', rowIds: [decisions[0].rowId] }] }));
  decisions[0]['评估结论'] = '范围外';
  const adapted = parseCsv(formatUpgradeResults(raw, decisions));
  assert.equal(adapted.rows[0]['评估结论'], '无需适配');
  assert.equal(adapted.rows[1]['评估结论'], '评估待定');
  adapted.rows[0]['评估结论'] = '范围外';
  adapted.rows[1]['评估结论'] = '待分类';
  await writeFile(layout.adaptedCsv, stringifyCsv(adapted.headers, adapted.rows));
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(result.output, 'utf8');
  assert.equal(result.rowCount, 2);
  assert.match(html, /扫描范围：2 处调用/);
  assert.match(html, /评估：无需适配 1 处/);
  assert.match(html, /<td>无需适配<\/td><td>无需适配<\/td>/);
  assert.match(html, /评估待定 1 处/);
  assert.match(html, /<td>评估待定<\/td><td>无需适配<\/td>/);
  assert.doesNotMatch(html, /待分类/);
  assert.doesNotMatch(html, /<dt>范围外<\/dt>|<td>范围外<\/td>/);
  assert.doesNotMatch(html, /<div class="supplement">/);
  assert.equal((html.match(/data-row-id=/g) ?? []).length, 2);
  adapted.rows[1]['评估结论'] = '范围外';
  await writeFile(layout.adaptedCsv, stringifyCsv(adapted.headers, adapted.rows));
  await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /评估结论与分组分类冲突/);
});

test('逐行后续事项保留在扫描明细，测试建议只对应实际改动', async t => {
  const { task, layout, data, decisions, raw } = await setup(t, 'upgrade');
  decisions[0]['后续事项'] = '确认搜索态 <阴影> & 菜单';
  decisions[1]['后续事项'] = decisions[0]['后续事项'];
  await writeFile(layout.adaptedCsv, formatUpgradeResults(raw, decisions));
  const item = `逐行后续事项：${decisions[0].rowId}：${decisions[0]['后续事项']}`;
  data.projects[0].nextSteps = [item, '存量告警：后续治理', '存量告警：后续治理'];
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  progress.testSuggestions = ['  搜索页：切换 <搜索态> & 返回，确认阴影正常；phone API 20以上  ', ''];
  await writeFile(layout.progressPath, JSON.stringify(progress));
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(result.output, 'utf8');
  const card = sectionBody(html, 'follow-up-title');
  const displayHtml = html.replace(/ data-row-id="[^"]+"/g, '');
  assert.doesNotMatch(card, /存量告警|遗留事项|搜索页：切换|补充测试建议/);
  const csv = elements(sectionBody(html, 'appendix-title'), 'a').find(link => link.text === path.basename(layout.rawCsv));
  assert.deepEqual(await readFile(new URL(csv.attrs.href, pathToFileURL(result.output))), raw);
  for (const [index, { rowId }] of decisions.entries()) {
    const anchor = `scan-row-0-${index + 1}`;
    assert.ok(html.includes('href="#' + anchor + '"'));
    assert.ok(!displayHtml.includes(rowId));
    const target = element(html, 'tr', { 'data-source': 'app', 'data-row-id': rowId, id: anchor, tabindex: '-1' });
    assert.equal(texts(target.body, 'td')[0], 'entry/src/A.ets:1');
    assert.match(target.body, /确认搜索态 &lt;阴影&gt; &amp; 菜单/);
  }
  assert.doesNotMatch(displayHtml, /<th>完整 rowId<\/th>/);
  assert.match(element(card, 'h3', { id: 'follow-up-0' }).text, /测试建议 · 0 条/);
  assert.equal(result.rowCount, 2);
});

test('附录仅保留口径和文件，测试建议与已修改的变更逐项对应', async t => {
  const rows = Array.from({ length: 6 }, (_, index) => ({ ...row, 'Rule ID': `CH${index + 1}` }));
  const { task, layout, data, decisions, raw } = await setup(t, 'upgrade', rows);
  for (const decision of decisions) decision['处理结论'] = '已适配';
  await writeFile(layout.adaptedCsv, formatUpgradeResults(raw, decisions));
  const groups = [];
  for (const [index, { rowId }] of decisions.entries()) {
    const record = `groups/summary-${index}.json`;
    groups.push({ record });
    await writeFile(path.join(layout.deliveryDirectory, record), JSON.stringify({ files: [{ rowIds: [rowId] }],
      rowClassifications: index === 0 ? [{ category: '可选适配', rowIds: [rowId] }] : [] }));
  }
  await writeFile(layout.progressPath, JSON.stringify({ groups }));
  data.projects[0].nextSteps = ['需确认设备', '需准备用例', '需补截图', '需记录差异'];
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(result.output, 'utf8');
  const appendix = sectionBody(html, 'appendix-title');
  assert.match(appendix, /口径/); assert.match(appendix, /相关文件/);
  assert.doesNotMatch(appendix, /实际改动|待处理事项|评估分类、批准|整个任务/);
  assert.match(sectionBody(html, 'changes-title'), /6 处代码改动/);
  const followUp = sectionBody(html, 'follow-up-title');
  for (const note of data.projects[0].nextSteps) assert.ok(!followUp.includes(note));
  const changes = elements(sectionBody(html, 'changes-title'), 'article');
  const groupsInReport = elements(followUp, 'div', { class: 'followup-group' });
  assert.equal(groupsInReport.length, 6);
  assert.deepEqual(groupsInReport.map(group => element(group.body, 'a').attrs.href), changes.map(change => '#' + change.attrs.id));
  assert.match(sectionBody(html, 'scan-title'), /CSV 导入/);
  assert.equal(result.rowCount, 6);
});

test('测试建议字段拒绝非字符串数组，缺省继续兼容旧输入', async t => {
  const { task, layout, data } = await setup(t, 'upgrade');
  const progress = JSON.parse(await readFile(layout.progressPath, 'utf8'));
  for (const invalid of [null, '建议', [42], {}]) {
    await writeFile(layout.progressPath, JSON.stringify({ ...progress, testSuggestions: invalid }));
    await assert.rejects(renderReport({ taskFile: task.taskFile, mode: 'upgrade', data }), /progress\.testSuggestions.*字符串数组/);
  }
  await writeFile(layout.progressPath, JSON.stringify(progress));
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  assert.match(await readFile(result.output, 'utf8'), /测试建议 · 0 条/);
});

test('行为报告展示零文件的 KMP 证据和独立的 Kotlin/JS 缺口', async t => {
  const { task, layout, data } = await setup(t, 'upgrade', []);
  await mkdir(path.dirname(layout.scanJson), { recursive: true });
  const kmp = { status: 'NOT_SCANNED', scannedFileCount: 0,
    kotlinJs: [{ path: 'library/core.js', declaration: 'library/core.d.ts' }],
    gaps: ['Kotlin/JS 生成产物未扫描：library/core.js。其类型声明 library/core.d.ts 属于宿主扫描范围。'] };
  await writeFile(layout.scanJson, JSON.stringify({ mode: 'upgrade', batchId: layout.batchId, findings: [], kmp }));
  const result = await renderReport({ taskFile: task.taskFile, mode: 'upgrade', data });
  const html = await readFile(result.output, 'utf8');
  assert.doesNotMatch(sectionBody(html, 'follow-up-title'), /遗留事项/);
  assert.match(html, /href="#kmp-scan-0">KMP 已识别 · Kotlin 源码未扫描 · Kotlin\/JS 实现待核查/);
  assert.match(html, /未发现相关变更。[\s\S]*id="kmp-scan-0"[\s\S]*本轮未扫描 Kotlin 源码。[\s\S]*Kotlin\/JS 生成产物未扫描：library\/core\.js/);
  assert.doesNotMatch(html, /已覆盖范围内未命中 KMP 补扫条目/);
});

test('废弃迁移按 SDK 声明、真实构建及最后一次同范围复扫核对，输入变化不能沿用通过', async t => {
  const { loadProject } = await import('../../scanner/core/project.mjs');
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'deprecated-report-')));
  t.after(() => rm(root, { recursive:true, force:true }));
  const mode = 'deprecated', file = path.join(root, 'entry', 'src', 'A.ets');
  await mkdir(path.join(root,'entry','src','main'), { recursive:true });
  await writeFile(path.join(root,'build-profile.json5'), "{app:{products:[{name:'default'}]},modules:[{name:'entry',srcPath:'entry'}]}");
  await writeFile(path.join(root,'entry','src','main','module.json5'), "{module:{type:'entry'}}");
  await writeFile(file, 'old()');
  const { taskFile } = await initTask(root, { projects:[root], mode });
  const api = { ...row, Title:'old', 'Api Definition':'function old(): void;', 'Changed in SDK':'',
    'API Symbol ID':'a1', 'Deprecated Since':9, sdkEvidence:{ symbolId:'a1', deprecatedSince:9, declaration:'function old(): void;' } };
  async function scan(scanPurpose, findings) {
    const layout = await beginTaskScan(taskFile, { mode, projectPath:root, scanPurpose });
    const { sourceScope, sourceSnapshot, buildProfileHash } = await loadProject(root,'default',[],[],'app',layout.exclusionOptions);
    await mkdir(path.dirname(layout.workRawCsv), { recursive:true });
    await mkdir(layout.scannerDirectory, { recursive:true });
    await writeFile(layout.workRawCsv, stringifyCsv(DEPRECATED_HEADERS, findings));
    await writeFile(layout.scanJson, JSON.stringify({ mode, batchId:layout.batchId, sourceScope, sourceSnapshot, buildProfileHash,
      versionResolution:{scanToSdkVersion:'26'}, deprecationCoverage:{ status:'COMPLETE', sdkSnapshot:'sdk', scannedFileCount:1 },
      scanCoverage:{arkts:'COMPLETE',cpp:'NOT_APPLICABLE'}, findings, findingCount:findings.length }));
    await completeTaskScan(taskFile, layout.batchId);
    return layout;
  }
  const layout = await scan('initial',[api]);
  const rowId = sha256(await readFile(layout.rawCsv)) + ':1';
  await writeFile(file, 'current()');
  const receipt = path.join(layout.deliveryDirectory, 'receipt.json');
  const stage = { status:'SUCCEEDED', exitCode:0, stdout:'stdout.log', stderr:'stderr.log' };
  await writeFile(receipt, JSON.stringify({ cwd:root, status:'BUILD_SUCCEEDED', install:stage, build:stage }));
  for (const name of [stage.stdout,stage.stderr]) await writeFile(path.join(layout.deliveryDirectory,name),'');
  await scan('rescan',[]);
  await writeFile(path.join(layout.deliveryDirectory, 'group.json'), JSON.stringify({ rowResults:[
    { rowId, outcome:'MODIFIED', reason:'使用新接口', changes:['entry/src/A.ets:1：+ current()'], compatibility:'兼容', evidence:[], next:'' },
  ] }));
  await writeFile(layout.progressPath, JSON.stringify({ groups:[{record:'group.json'}], versions:{oldTarget:'16',target:'16',compatible:'12'},
    verification:{compileReceipt:receipt}, decisions:{ repair:{ answer:'同意', source:'user', approvedItems:[{rowIds:[rowId]}] } } }));
  const first = await renderReport({taskFile, mode});
  assert.equal(first.gapCount,0);
  const html = await readFile(first.output,'utf8');
  assert.match(html,/API 9/);
  assert.match(sectionBody(html,'verification-title'),/通过[\s\S]*未发现残留/);
  await writeFile(file,'changed()');
  const stale = await renderReport({taskFile,mode});
  assert.ok(stale.gapCount > 0);
  assert.match(sectionBody(await readFile(stale.output,'utf8'),'verification-title'), /证据过期/);
  await rm(receipt);
  await scan('rescan',[{ ...api, findingId:'other' }]);
  const latest = await renderReport({taskFile,mode});
  const body = sectionBody(await readFile(latest.output,'utf8'),'verification-title');
  assert.match(body,/未验证/);
  assert.match(body,/待核实/);
  assert.doesNotMatch(body,/未发现残留/);
});
