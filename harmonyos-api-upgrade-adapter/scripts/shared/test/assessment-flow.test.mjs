import { prepareRegression } from '../../runtime/regression.mjs';
import { caseSnapshot } from './fixtures/runtime/plan.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { element, elements, labeledRows, sectionBody, texts } from './helpers/report-html.mjs';
import { cp, mkdtemp, mkdir, readdir, readFile, realpath, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { main as csv } from '../../csv/cli.mjs';
import { initTask, importTaskCsv } from '../platform/task-context.mjs';
import { UPGRADE_HEADERS, stringifyCsv, parseCsv } from '../format/csv.mjs';
import { formatUpgradeResults, singleLineUpgradeDescription } from '../format/upgrade-results.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { prepareReport } from '../../report/prepare.mjs';
import { scanScript } from '../../report/scan-controls.mjs';
import { renderReport } from '../../report/render.mjs';
import { importAssessment, recordApproval } from '../../csv/assessment.mjs';
import { withReceiptOutput } from '../../csv/storage.mjs';
import { main as reportCli } from '../../report/cli.mjs';
import { readTaskView, extractBuildProblems, locateBuildProblems, buildProblemKey, compileNotRunGap } from '../platform/task-view.mjs';
import { taskProject } from '../platform/group-results.mjs';
import { renderSpec } from '../platform/spec-source.mjs';
import { fixture as runtimePlan } from './fixtures/runtime/plan.mjs';
import { createSource } from '../../runtime/contracts.mjs';
import { taskPageBinding, preparePageScope } from '../../runtime/page-scope.mjs';
import { prepareSmokeScope, verifySmokeScope } from '../../runtime/smoke-scope.mjs';
import { observeBefore } from '../../runtime/before-observation.mjs';
import { checkRecoverySources } from '../../runtime/recovery-preflight.mjs';
import { archiveFromReceipt, checkBeforeTrials } from '../../runtime/phase-archive.mjs';
import { renderTestReport, reportResourceUrl } from '../../runtime/report-html.mjs';
import { auditRun } from '../../runtime/report.mjs';
import { executeRun } from '../../runtime/execute.mjs';
import { beforeBuildInputs, sealTestSpec, semanticHash, semanticUnits } from '../../runtime/semantic-baseline.mjs';
import { runBuild } from '../../toolchain/build.mjs';
import { hap } from './fixtures/runtime/hap.mjs';
import { generateCaseTemplate } from '../../runtime/generate.mjs';
import { archivePackage, verifyRun, freezeRun } from '../../runtime/runs.mjs';
import { taskForOutput, writeTaskRuntimeCsv } from '../../runtime/task-csv.mjs';
import { main as runtimeCli } from '../../runtime/cli.mjs';

const json = async file => JSON.parse(await readFile(file, 'utf8'));
const inspectSpec = f => csv(['inspect','--spec',...f.args]);
const writeDecision = async (f, file, decision) => {
  const { proposalSha256, reviewSha256 } = await inspectSpec(f);
  await writeFile(file,JSON.stringify({ proposalSha256, reviewSha256, ...decision }));
};
async function fixture(t, { legacy = false, rowCount = 116, toastCount = 14, task: jointTask, projectName = 'app' } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), '评估接收 中文 &-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  const project = path.join(root, projectName);
  await mkdir(path.join(project, 'entry', 'src', 'main'), {recursive:true});
  await writeFile(path.join(project,'build-profile.json5'), '{modules:[{name:"entry",srcPath:"entry"}]}');
  await writeFile(path.join(project,'entry','src','main','module.json5'), '{module:{type:"entry"}}');
  await writeFile(path.join(project,'entry','src','A.ets'), 'source');
  const toastEnd = 101 + toastCount;
  const rows = Array.from({length:rowCount}, (_,i) => ({
    'Rule ID':'CHM', 'Changed in SDK':'26.0.0(26) Beta1', Title:'材质变化',
    'Api Definition':i < 101 ? 'Text("a,b")' : i < toastEnd ? 'showToast({message:"a,b"})' : 'openCustomDialog()',
    'Code Location':`entry/src/A.ets:${i < 101 ? i+1 : i < toastEnd ? 201+(i-101)%(toastCount-2) : 300}`,
  }));
  const headers = [...UPGRADE_HEADERS];
  if (legacy) headers.splice(headers.indexOf('Code Location') + 1, 0, 'Fixed');
  const input = path.join(root,'input.csv'); await writeFile(input,stringifyCsv(headers,rows));
  const task = jointTask ?? await initTask(root,{projects:[project]});
  const {outputLayout:layout} = await importTaskCsv(task.taskFile,{projectPath:project,mode:'upgrade',inputCsv:input});
  // This fixture exercises continuation of archived tasks predating the prefilter contract.
  const legacyTask=JSON.parse(await readFile(task.taskFile,'utf8'));
  for (const participant of legacyTask.participants) delete participant.assessmentContract;
  await writeFile(task.taskFile,JSON.stringify(legacyTask));
  const args = ['--task',task.taskFile,'--project',project,'--mode','upgrade'];
  const prepared = await csv(['prepare',...args]);
  if (!prepared.groups.length) return {root,project,task,layout,args,ids:[],draft:{items:[]}};
  const groupId = prepared.groups[0].id, groupFile = path.join(layout.deliveryDirectory,prepared.groups[0].record);
  const draftFile = path.join(root,'assessment.json');
  await csv(['draft-assessment',...args,'--group',groupId,'--output',draftFile]);
  // 草稿簇骨架按 API 定义聚簇，测试按完整 rowId（从分组文件取）覆写 items。
  const draft = await json(draftFile), ids = (await json(groupFile)).rowResults.map(row => row.rowId);
  const value = (rowIds,category,outcome,reason) => ({rowIds,category,outcome,reason,compatibility:'target26',evidence:['源码和官方章节已读'],changes:[],next:''});
  draft.items = [value(ids.slice(0,101),'无需适配','NO_CHANGE','普通Text未启用选择菜单'),
    value(ids.slice(101,toastEnd),'可选适配','DECISION_REQUIRED','Toast无背景覆盖，新材质有视觉变化，\n保留原体验或接受新行为'),
    value(ids.slice(toastEnd),'无需适配','NO_CHANGE','Dialog已有背景色覆盖，不触发新材质')];
  await writeFile(draftFile,JSON.stringify(draft,null,2));
  return {root,project,task,layout,args,groupId,groupFile,draftFile,draft,ids};
}
async function imported(t, options) {
  const f = await fixture(t, options);
  f.received = await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  return f;
}
async function proposal(f, items, sharedItems=[], name=`spec-${items[0]?.id ?? 'config'}.md`) {
  const file=path.join(f.root,'proposal.json');
  await writeFile(file,JSON.stringify({narrative:'明确方案，保留Dialog背景覆盖，逐调用评估见原始来源。',items,sharedItems}));
  const output=path.join(f.layout.deliveryDirectory,name);
  await csv(['prepare-spec',...f.args,'--input',file,'--output',output]);
  return output;
}
async function approval(f, rowIds=f.ids.slice(101,115), id='accept-toast') {
  const item={id,groupId:f.groupId,rowIds,action:'ACCEPT_NEW_BEHAVIOR',assessmentSha256:f.received.assessmentSha256};
  const plan=await proposal(f,[{...item,description:'12处Toast对应14条原始行，接受其新材质。'}]);
  const file=path.join(f.root,'approval.json');
  await writeDecision(f,file,{plan,answer:'Toast接受新材质',source:'conversation:reply-1',approvedItems:[item]});
  await csv(['record-approval',...f.args,'--input',file]);
}
async function resolution(f, changes={}) {
  const file = path.join(f.root,'resolution.json');
  await writeFile(file,JSON.stringify({groupId:f.groupId,sourceSha256:f.draft.sourceSha256,
    groupSha256:sha256(await readFile(f.groupFile)),updates:[{
      rowIds:f.ids.slice(101,115),approvalId:'accept-toast',outcome:'NO_CHANGE',
      resolution:{reason:'用户明确接受新材质，不是未触发',evidence:['conversation:reply-1']},...changes,
    }]}));
  return file;
}
async function report(f, io={}) {
  await csv(['write',...f.args]);
  const file = path.join(f.root,'report-data.json');
  await prepareReport({taskFile:f.task.taskFile,mode:'upgrade',output:file});
  const data = await json(file);
  Object.assign(data.projects[0].changes[0],{before:'旧材质',after:'新材质',targetIsolation:'target26'});
  await writeFile(file,JSON.stringify(data));
  return renderReport({taskFile:f.task.taskFile,mode:'upgrade',data,dataSnapshot:{file,hash:sha256(await readFile(file))}},io);
}

test('prepare-spec names the offending item when alternatives reuse a row or omit the action', async t => {
  const f = await imported(t), rowIds = f.ids.slice(101,115);
  const item = {groupId:f.groupId,rowIds,assessmentSha256:f.received.assessmentSha256,description:'12处Toast对应14条原始行。'};
  await assert.rejects(proposal(f,[{...item,id:'toast-keep-old',action:'APPLY_APPROVED_CHANGE'},{...item,id:'toast-accept',action:'ACCEPT_NEW_BEHAVIOR'}]),
    /已在方案项 toast-keep-old 中，不能再写入方案项 toast-accept.*alternative/s);
  await assert.rejects(proposal(f,[{...item,id:'toast-accept'}]), /方案项 toast-accept 缺少 action/);
  await assert.rejects(proposal(f,[{...item,id:'toast-accept',action:'ACCEPT_NEW_BEHAVIOR',rowIds:[]}]), /方案项 toast-accept 的 rowIds 为空/);
});

test('prepare-spec validates the shared scope and the distinct IDs and actions of a Toast choice', async t => {
  const f = await imported(t), rowIds = f.ids.slice(101,115);
  const item = {id:'toast-keep',action:'APPLY_APPROVED_CHANGE',description:'保留旧材质',groupId:f.groupId,
    rowIds,assessmentSha256:f.received.assessmentSha256};
  const alternative = {id:'toast-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'};
  await assert.rejects(proposal(f,[{...item,alternative:{...alternative,rowIds}}]),/rowIds.*字段不允许/);
  await assert.rejects(proposal(f,[{...item,alternative:{...alternative,id:item.id}}]),/ID.*重复/);
  await assert.rejects(proposal(f,[{...item,alternative}],[{id:alternative.id,description:'共享配置'}]),/ID.*重复/);
  await assert.rejects(proposal(f,[{...item,alternative:{...alternative,action:item.action}}]),/互斥.*动作/);
  await assert.rejects(proposal(f,[{...item,rowIds:[f.ids[0]],alternative}]),/互斥.*可选适配/);
});

test('legacy spec rendering retains the original draft and approved bytes', () => {
  const proposal = {narrative:'旧版方案',items:[{
    id:'toast',description:'接受新材质',action:'ACCEPT_NEW_BEHAVIOR',rowIds:['scan:235'],locationCount:1,
    rows:[{rowId:'scan:235',physicalFile:'entry/A.ets',codeLocation:'entry/A.ets:10',apiDefinition:'showToast()'}],
  }],sharedItems:[{id:'sdk',description:'升级SDK'}]};
  const hash = 'old-proposal';
  const repair = {approvedItems:[{id:'toast',proposalSha256:hash,answer:'同意接受',source:'reply-1'}]};
  assert.equal(sha256(renderSpec(proposal,{},hash)),'fd56ee04ff8ed63dd98888b495f5f71e25e812f15892bba0844c215159768083');
  assert.equal(sha256(renderSpec(proposal,repair,hash)),'89baed241423b9dbec6146296e64884ffabb4f5dbe82b22b8811cd818e4d0ac6');
  const version2 = {...proposal,formatVersion:2,assessmentOverview:'\n## 当前评估\n历史逐行依据\n'};
  assert.equal(sha256(renderSpec(version2,{},hash)),'1be887346a8df7750a46101e35ef70f0e4d115c053b5ebee86c3364258b86a87');
  assert.equal(sha256(renderSpec(version2,repair,hash)),'cc17f732c7d34d4c63595f35427fd6e59ee1861084f904ae89f99eba38770455');
  const version3 = {...proposal,formatVersion:3};
  assert.equal(sha256(renderSpec(version3,{},hash)),'8cf7e2576865acd2836b8fdc4b4dddc2ce84d867626f17b2afeeede1781b40b9');
  assert.equal(sha256(renderSpec(version3,repair,hash)),'f01014cfab7fc3639df5e934733e2b9ba3fe9f04c26d888a0964fb0fec1366ed');
  const version4 = {formatVersion:4,context:{project:'app'},summary:'升级提示',items:[
    {id:'old',changeTitle:'材质变化',changeId:'174',impact:'背景变化',description:'更新背景',
      action:'APPLY_APPROVED_CHANGE',rowIds:['r'],locationCount:1,expected:'文字完整',acceptance:'无截断'},
  ],sharedItems:[]};
  assert.equal(sha256(renderSpec(version4,{})),'c31dbd0a778daff60f37d9d933340162762b9ac23b3a678228d5bd0273a932f2');
  assert.equal(sha256(renderSpec(version4,{approvedItems:[{id:'old'}]})),'9d07143407fed1040b1bfb4d7ad675d43b5ebbdae318d68572486c9798489342');
  const version5 = {...version4,formatVersion:5};
  assert.equal(sha256(renderSpec(version5,{})),'5a381515e0975dd110b2dc71c6e2fb34d4243fc015593fbdb5b2f63b6a97c4ed');
  assert.equal(sha256(renderSpec(version5,{approvedItems:[{id:'old'}]})),'5bd68d7d0d3142045a87987d6e8a3e07f1ea747c43fdab4024b9e90738ff4b0d');
});

test('五章规格将单项配置并入做法，部分决定后仅交付所选内容，补充确认另存展示快照', async t => {
  const f = await imported(t);
  const versions = path.join(f.root,'versions.json');
  await writeFile(versions,JSON.stringify({oldTarget:'未显式配置',target:'26.0.0',compatible:'5.1.1(19)',scanFromSource:'compatible'}));
  await csv(['record-versions',...f.args,'--input',versions]);
  const plan = path.join(f.layout.deliveryDirectory,'spec.md');
  const source = path.join(f.root,'plan.json');
  const input = {
    summary:'升级食谱应用，保持提示文案完整。',
    constraints:'覆盖登录页和支付页。', acceptance:'完整构建成功，无新增告警。',
    items:[{id:'material-keep-app',groupId:f.groupId,rowIds:f.ids.slice(101,115),assessmentSha256:f.received.assessmentSha256,
      impact:'提示背景随系统版本变化。',description:'关闭应用级材质。',expected:'提示保留旧背景。',
      acceptance:'深色模式下背景与原设计一致。',action:'APPLY_APPROVED_CHANGE',requiresSharedItems:['metadata'],
      alternative:{id:'material-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'沿用系统默认材质。',
        expected:'提示背景使用系统材质。',acceptance:'文字可读，回调只触发一次。'}}],
    sharedItems:[{id:'metadata',title:'应用级材质开关',description:'在 entry 模块关闭沉浸式材质。'}],
  };
  for (const invalid of [
    {...input,summary:'说明\n\n## 已知缺口\n\n范围外条目'},
    {...input,items:[{...input.items[0],acceptance:''}]},
    {...input,items:[{...input.items[0],alternative:{...input.items[0].alternative,expected:' '}}]},
  ]) {
    await writeFile(source,JSON.stringify(invalid));
    await assert.rejects(csv(['prepare-spec',...f.args,'--input',source,'--output',plan]),/summary|acceptance|expected/);
  }
  await writeFile(source,JSON.stringify(input));
  const first = await csv(['prepare-spec',...f.args,'--input',source,'--output',plan]);
  const draft = await readFile(plan,'utf8');
  const chapters = ['1 需求概述','2 升级范围与约束','3 适配方案','4 工程验收标准','5 测试建议'];
  assert.deepEqual([...draft.matchAll(/^## (.+)$/gm)].map(match=>match[1]),chapters);
  assert.ok(draft.endsWith(first.decisionSummary));
  assert.ok(draft.indexOf(input.summary)<draft.indexOf('## 2 升级范围与约束'));
  assert.match(draft,/原配置.*未显式配置/);
  assert.match(draft,/原包.*待核实/);
  assert.match(draft,/### 3\.1 材质变化（CHM）[\s\S]*提示背景随系统版本变化/);
  assert.doesNotMatch(draft,/### 3\.\d 应用级材质开关/);
  assert.equal(first.decisionOptions.sharedItems[0].section,first.decisionOptions.items[0].section);
  assert.equal(first.reviewSha256,sha256(draft));
  assert.match(draft,/应用级材质开关/);
  assert.match(draft,/提示保留旧背景[\s\S]*提示背景使用系统材质/);
  assert.doesNotMatch(draft,/material-keep-app|material-accept|APPLY_APPROVED_CHANGE|ACCEPT_NEW_BEHAVIOR|已知缺口|方案预期|待决定事项/);
  assert.equal(first.decisionOptions.items[0].changeTitle,'材质变化');
  assert.equal(first.decisionOptions.items[0].alternative.id,'material-accept');
  assert.equal(first.decisionOptions.items[0].alternative.expected,input.items[0].alternative.expected);
  const approval = path.join(f.root,'answer.json');
  await writeDecision(f,approval,{plan,answer:'接受新行为，暂缓开关',source:'reply:1',approvedItemIds:['material-accept']});
  await csv(['record-approval',...f.args,'--input',approval]);
  const selected = await inspectSpec(f);
  const baseline = await readFile(plan,'utf8');
  assert.match(baseline,/接受新行为/);
  assert.doesNotMatch(baseline,/已批准|待确认|未实施|应用级材质开关|深色模式下背景|提示保留旧背景/);
  assert.match(baseline,/文字可读，回调只触发一次/);
  assert.match(selected.decisionSummary,/待确认/);
  assert.doesNotMatch(selected.decisionSummary,/深色模式下背景|提示保留旧背景|文字可读，回调只触发一次|reply:1|推荐做法|备选做法/);
  assert.equal(await readFile(selected.decisions.approvedItems[0].plan,'utf8'),draft);
  assert.equal(selected.decisionOptions.items.length,0);
  assert.equal(selected.decisionOptions.sharedItems.length,1);
  const detail = await csv(['inspect','--spec','--item','material-accept',...f.args]);
  assert.equal(detail.item.acceptance,input.items[0].alternative.acceptance);
  assert.deepEqual(detail.item.rowIds,input.items[0].rowIds);
  assert.equal(detail.approval.id,'material-accept');
  await writeDecision(f,approval,{plan,answer:'不实施材质开关',source:'reply:2',declinedSharedItems:['metadata']});
  await csv(['record-decision',...f.args,'--input',approval]);
  const final = await inspectSpec(f);
  assert.doesNotMatch(final.decisionSummary,/待确认|在 entry 模块关闭沉浸式材质/);
  assert.doesNotMatch(final.decisionSummary,/应用级材质开关|已批准|未实施/);
  assert.equal(await readFile(final.decisions.declinedSharedItems[0].plan,'utf8'),selected.decisionSummary);
  assert.equal(final.decisions.declinedSharedItems[0].specSha256,selected.reviewSha256);
  assert.deepEqual(final.decisionOptions,{items:[],sharedItems:[]});
  assert.ok((await readFile(plan,'utf8')).endsWith(final.decisionSummary));
  const legacyInput = {narrative:'## 已知缺口\n\n范围外说明。\n\n## 验收标准\n\n请确认设备测试范围。',items:[]};
  await writeFile(source,JSON.stringify(legacyInput));
  const migrated = await csv(['prepare-spec',...f.args,'--input',source,'--output',path.join(f.layout.deliveryDirectory,'legacy-input.md')]);
  assert.doesNotMatch(migrated.decisionSummary,/范围外说明|请确认设备测试范围/);
});

test('同一业务决定只批准一次，按实现范围施工，局部换版保留其余实现', async t => {
  const f = await imported(t,{rowCount:122,toastCount:20});
  const rowIds = f.ids.slice(101,121);
  const implementations = [
    {title:'常规尺寸',description:'在属性链中指定类型。',rowIds:rowIds.slice(0,13)},
    {title:'小尺寸',description:'在选项中指定类型并保留 SMALL。',rowIds:rowIds.slice(13)},
  ];
  const item = {id:'keep',action:'APPLY_APPROVED_CHANGE',groupId:f.groupId,assessmentSha256:f.received.assessmentSha256,
    rowIds,implementations,impact:'默认形状改变。',description:'显式设置胶囊形。',expected:'保留原形状。',
    acceptanceTitle:'按钮外观与交互',acceptance:'文字完整，点击响应正常。'};
  const input = {summary:'升级后保持原有体验。',acceptance:'完整构建成功。',items:[item],
    sharedItems:[{id:'sdk',title:'目标版本配置',description:'设置目标版本。',acceptance:'回读目标为 API 20。'}]};
  const source = path.join(f.root,'input.json');
  const plan = path.join(f.layout.deliveryDirectory,'spec.md');
  const prepare = async (data,output=plan) => {
    await writeFile(source,JSON.stringify(data));
    return csv(['prepare-spec',...f.args,'--input',source,'--output',output]);
  };
  const [normal,small] = implementations;
  for (const parts of [[],[normal],[normal,normal],[normal,{...small,rowIds:[]}],
    [normal,{...small,rowIds:[...small.rowIds,rowIds[0]]}],
    [normal,{...small,rowIds:[...small.rowIds,f.ids[0]]}]]) {
    await assert.rejects(prepare({...input,items:[{...item,implementations:parts}]}),/implementations/);
  }
  await assert.rejects(prepare({...input,items:[{...item,action:'ACCEPT_NEW_BEHAVIOR'}]}),/implementations/);
  await assert.rejects(prepare({...input,constraints:'本轮验证方式为仅编译构建，按用户决定跳过补充评估。'}),/constraints/);
  await assert.rejects(prepare({...input,acceptance:input.acceptance+item.acceptance}),/工程级/);
  const shown = await prepare(input);
  const draft = await readFile(plan,'utf8');
  assert.equal(shown.itemCount,1);
  assert.equal(shown.rowCount,20);
  assert.equal(shown.decisionOptions.items.length,1);
  assert.equal(shown.decisionOptions.sharedItems[0].section,'3.1');
  assert.equal(shown.decisionOptions.items[0].section,'3.2');
  assert.deepEqual(shown.decisionOptions.items[0].recommended.implementations.map(i=>i.rowCount),[13,7]);
  assert.match(draft,/### 3\.1 目标版本配置.*待确认/);
  assert.match(draft,/常规尺寸（13 条）[\s\S]*小尺寸（7 条）/);
  assert.match(draft,/### 5\.1 按钮外观与交互（对应 3\.2）/);
  assert.equal(draft.split(item.acceptance).length,2);
  assert.ok(!draft.includes(rowIds[0]));
  const decision = {plan,answer:'只批准按钮',source:'reply:button',proposalSha256:shown.proposalSha256};
  const {groupId,assessmentSha256,action,id} = item;
  await writeFile(source,JSON.stringify({...decision,approvedItems:[{id,groupId,assessmentSha256,action,rowIds:normal.rowIds}]}));
  await assert.rejects(csv(['record-approval',...f.args,'--input',source]),/批准范围/);
  await writeFile(source,JSON.stringify({...decision,approvedItemIds:[id]}));
  const result = await csv(['record-approval',...f.args,'--input',source]);
  assert.deepEqual([result.approvedItems,result.approvedSharedItems,result.rowCount],[1,0,20]);
  const inspect = () => csv(['inspect','--spec','--item',id,...f.args]);
  const detail = await inspect();
  assert.deepEqual(detail.item.implementations,implementations);
  assert.deepEqual(detail.approval.rowIds,rowIds);
  assert.equal(await readFile(detail.approval.plan,'utf8'),draft);
  const changed = {...item,implementations:[normal,{...small,description:'换用新样式。'}]};
  const next = path.join(f.layout.deliveryDirectory,'spec-v2.md');
  await assert.rejects(prepare({...input,items:[changed]},next),/新.*ID/);
  await prepare({...input,items:[{...item,id:'next',rowIds:normal.rowIds,implementations:[normal]}]},next);
  const kept = await inspect();
  assert.deepEqual(kept.item.implementations,[small]);
  assert.deepEqual(kept.approval.rowIds,small.rowIds);
});

test('同一变更的独立业务场景共用标题，单独决定并引用各自验收',async t=>{
  const f = await unifiedFixture(t);
  const items = f.items.map(item=>({...item,impact:'背景变化',expected:'信息完整',acceptance:'文字可读'}));
  const file = path.join(f.root,'scopes.json');
  const plan = path.join(f.layout.deliveryDirectory,'scopes.md');
  const prepare = async () => {
    await writeFile(file,JSON.stringify({summary:'调整提示',acceptance:'构建通过',items}));
    return csv(['prepare-spec',...f.args,'--input',file,'--output',plan]);
  };
  await assert.rejects(prepare(),/implementations.*decisionScope/);
  items[0].decisionScope='支付结果必须清晰';
  items[1].decisionScope='登录提示允许使用系统材质';
  items[1].alternative={id:'accept',action:'ACCEPT_NEW_BEHAVIOR',description:'使用系统材质',expected:'允许背景变化',acceptance:'提示可读'};
  const shown = await prepare();
  assert.equal(shown.decisionSummary.match(/^### 3\.1 材质变化/gm).length,1);
  assert.match(shown.decisionSummary,/#### 3\.1\.1 支付结果必须清晰/);
  assert.match(shown.decisionSummary,/#### 3\.1\.2 登录提示允许使用系统材质/);
  assert.deepEqual(shown.decisionOptions.items.map(i=>i.decisionScope),items.map(i=>i.decisionScope));
  await writeDecision(f,file,{plan,answer:'接受登录提示',source:'reply:login',approvedItemIds:['accept']});
  await csv(['record-approval',...f.args,'--input',file]);
  const partial = await inspectSpec(f);
  assert.deepEqual(partial.decisionOptions.items.map(i=>i.id),[items[0].id]);
  assert.equal(partial.decisionOptions.items[0].section,'3.1');
  assert.match(partial.decisionSummary,/支付结果必须清晰/);
  assert.doesNotMatch(partial.decisionSummary,/登录提示允许使用系统材质|提示可读/);
  const baseline = await readFile(plan,'utf8');
  assert.match(baseline,/对应 3\.1）[\s\S]*提示可读/);
  assert.doesNotMatch(baseline,/支付结果必须清晰|已批准|待确认/);
  assert.deepEqual(partial.decisions.approvedItems[0].rowIds,items[1].rowIds);
});

test('拒绝依赖项后仅展示可选做法及其验收标准，换版不能复用已决定的 ID', async t => {
  const f = await unifiedFixture(t);
  const shared = {id:'metadata',title:'应用级开关',description:'关闭材质'};
  const item = {...f.items[1], requiresSharedItems:['metadata'],acceptance:'保持旧外观',
    alternative:{id:'accept',description:'沿用系统材质',action:'ACCEPT_NEW_BEHAVIOR',acceptance:'新外观下文字清晰'}};
  const plan = await proposal(f,[item],[shared],'choices.md');
  const input = path.join(f.root,'choices.json');
  await writeDecision(f,input,{plan,answer:'不开启共享配置',source:'reply:shared',declinedSharedItems:['metadata']});
  await csv(['record-decision',...f.args,'--input',input]);
  const pending = await inspectSpec(f);
  assert.doesNotMatch(pending.decisionSummary,/保持旧外观|修复调用 1|推荐做法/);
  assert.match(pending.decisionSummary,/新外观下文字清晰/);
  assert.equal(pending.decisionOptions.items[0].recommended,undefined);
  assert.equal(pending.decisionOptions.items[0].alternative.id,'accept');
  await assert.rejects(proposal(f,[item],[{...shared,title:'局部开关'}],'changed.md'),/新.*ID/);
  await writeDecision(f,input,{plan,answer:'沿用新材质',source:'reply:accept',approvedItemIds:['accept']});
  await csv(['record-approval',...f.args,'--input',input]);
  await assert.rejects(proposal(f,[{...item,alternative:{...item.alternative,acceptance:'扩大验收范围'}}],[shared],'reused.md'),/新.*ID/);
});

test('局部换版拒绝新项后，其余已批准范围仍可开发验收', async t => {
  const f = await unifiedFixture(t);
  const input = path.join(f.root,'partial.json');
  const shared = {id:'metadata',title:'应用级材质配置',description:'保留原材质'};
  const plan = await proposal(f,[{...f.items[0],id:'both',rowIds:f.ids.slice(0,2),requiresSharedItems:[shared.id]}],[shared]);
  await writeDecision(f,input,{plan,answer:'修复两处并保留材质',source:'reply:both',approvedItemIds:['both'],approvedSharedItems:[shared.id]});
  await csv(['record-approval',...f.args,'--input',input]);
  const nextPlan = await proposal(f,[{...f.items[0],id:'new'}],[shared]);
  await writeDecision(f,input,{plan:nextPlan,answer:'暂不实施第一处',source:'reply:first',declinedItems:['new']});
  await csv(['record-decision',...f.args,'--input',input]);
  const revised = await inspectSpec(f);
  assert.deepEqual(revised.decisions.approvedItems[0].rowIds,[f.ids[1]]);
  assert.doesNotMatch(revised.decisionSummary,/已明确不实施，本次交付评估结果/);
  assert.match(revised.decisionSummary,/实施修改/);
  assert.doesNotMatch(revised.decisionSummary,/已批准|待确认|未实施/);
  assert.match(revised.decisionSummary,/配置.*应用级材质配置/);
  const retained = await csv(['inspect','--spec','--item','both',...f.args]);
  assert.deepEqual(retained.item.rowIds,[f.ids[1]]);
  assert.deepEqual(retained.item.requiresSharedItems,[shared.id]);
  assert.deepEqual(retained.approval.rowIds,retained.item.rowIds);
});

test('缺少评估证据的旧任务行不能成为修复选项', async t => {
  const f = await fixture(t);
  f.draft.items[1].outcome='EVIDENCE_GAP';
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  const received=await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  const item={id:'unresolved',description:'缺少运行时证据',action:'APPLY_APPROVED_CHANGE',
    rowIds:f.draft.items[1].rowIds,groupId:f.groupId,assessmentSha256:received.assessmentSha256};
  await assert.rejects(proposal(f,[item]),/批准范围/);
});

test('legacy proposals continue to accept decisions without a displayed proposal hash', async t => {
  const f = await unifiedFixture(t);
  const progress = await json(f.layout.progressPath);
  const repair = progress.decisions.repair;
  const current = await json(path.join(f.layout.deliveryDirectory,repair.proposal.record));
  const {formatVersion,...legacy} = current;
  const bytes = JSON.stringify(legacy,null,2)+'\n', hash = sha256(bytes);
  const record = path.join(path.dirname(repair.proposal.record),`proposal-${hash}.json`);
  Object.assign(repair.proposal,{record,sha256:hash});
  await writeFile(path.join(f.layout.deliveryDirectory,record),bytes);
  const original = renderSpec(legacy,repair,hash);
  await writeFile(f.plan,original);
  await writeFile(f.layout.progressPath,JSON.stringify(progress));
  const input = path.join(f.root,'legacy-approval.json');
  await writeFile(input,JSON.stringify({plan:f.plan,answer:'同意旧方案',source:'reply:legacy',approvedItemIds:['item-0']}));
  const approved = await csv(['record-approval',...f.args,'--input',input]);
  assert.equal(approved.approvedItems,1);
  const inspected = await inspectSpec(f);
  assert.equal(inspected.proposalSha256,hash);
  assert.match(await readFile(f.plan,'utf8'),/## 用户确认/);
  assert.equal(await readFile(inspected.decisions.approvedItems[0].plan,'utf8'),original);
});

test('历史 v5 继续按原稿分次批准，报告不混入未关联改动的进度建议',async t=>{
  const f = await unifiedFixture(t);
  const progress = await json(f.layout.progressPath);
  const repair = progress.decisions.repair;
  const v5 = await json(path.join(f.layout.deliveryDirectory,repair.proposal.record));
  v5.formatVersion=5;
  v5.items[0].acceptance='旧版行为要求只在规格中列出';
  const bytes = JSON.stringify(v5,null,2)+'\n';
  const hash=sha256(bytes);
  const record=path.join(path.dirname(repair.proposal.record),`proposal-${hash}.json`);
  Object.assign(repair.proposal,{record,sha256:hash});
  progress.testSuggestions=['旧任务的进度建议'];
  await writeFile(path.join(f.layout.deliveryDirectory,record),bytes);
  await writeFile(f.plan,renderSpec(v5,repair,hash));
  await writeFile(f.layout.progressPath,JSON.stringify(progress));
  const input=path.join(f.root,'v5-input.json');
  for (const item of f.items) {
    const before = await readFile(f.plan,'utf8');
    await writeFile(input,JSON.stringify({plan:f.plan,proposalSha256:hash,approvedItemIds:[item.id],
      answer:'同意修改',source:'reply:'+item.id}));
    await csv(['record-approval',...f.args,'--input',input]);
    const state=await inspectSpec(f);
    assert.equal(state.reviewSha256,undefined);
    assert.equal(await readFile(state.decisions.approvedItems.at(-1).plan,'utf8'),before);
    assert.match(state.decisionSummary,/已批准实施修改/);
  }
  await f.render();
  const followUp=sectionBody((await assertUnified(f)).html, 'follow-up-title');
  assert.doesNotMatch(followUp,/旧任务的进度建议/);
  assert.doesNotMatch(followUp,/旧版行为要求只在规格中列出/);
});

test('the displayed spec binds approval, recovery and changed versions to their exact scope', async t => {
  const f = await unifiedFixture(t);
  const [first,second] = f.items;
  const shared = {id:'target',description:'default product 目标升到 26，最低兼容保持原值'};
  const plan = path.join(f.layout.deliveryDirectory,'spec.md');
  const source = path.join(f.root,'show-plan.json');
  await writeFile(source,JSON.stringify({narrative:'仅编译构建。',items:f.items,sharedItems:[shared]}));
  const prepared = await csv(['prepare-spec',...f.args,'--input',source,'--output',plan]);
  const shown = await inspectSpec(f);
  const original = await readFile(plan,'utf8');
  const heading = '# app 行为变更适配方案\n\n';
  assert.equal(shown.output,plan);
  assert.equal(shown.proposalSha256,prepared.proposalSha256);
  assert.equal(shown.decisionSummary,prepared.decisionSummary);
  assert.equal(original,heading+shown.decisionSummary);
  assert.match(shown.decisionSummary,/2 项变更方案和 1 项共享修改，覆盖 2 条扫描记录/);
  assert.match(shown.decisionSummary,/## 2 升级范围与约束/);
  assert.doesNotMatch(shown.decisionSummary,/仅编译构建/);
  assert.doesNotMatch(original,/## 当前评估|## 方案项与原始行范围/);
  assert.equal(original.split(first.description).length,2);
  assert.deepEqual(shown.decisions,{approvedItems:[],approvedSharedItems:[],declinedItems:[],declinedSharedItems:[]});
  await assert.rejects(csv(['inspect','--spec','--group',f.groupId,...f.args]),/--spec 仅用于/);
  await assert.rejects(csv(['inspect','--spec','--mode','upgrade','--project',f.project]),/--task/);
  const draft = id => csv(['draft-resolution',...f.args,'--group',f.groupId,'--approval',id,
    '--output',path.join(f.root,`${id}.json`)]);
  await assert.rejects(draft(first.id),/当前批准/);

  const input = path.join(f.root,'approved.json');
  const choice = {plan,answer:'同意第一项和配置升级',source:'reply:partial',approvedItemIds:[first.id],approvedSharedItems:[shared.id]};
  const request = value => writeFile(input,JSON.stringify(value));
  const approve = () => csv(['record-approval',...f.args,'--input',input]);
  const prior = await readFile(f.layout.progressPath);
  for (const proposalSha256 of [undefined,'0'.repeat(64)]) {
    await request({...choice,proposalSha256});
    await assert.rejects(approve(),/proposalSha256/);
  }
  assert.deepEqual(await readFile(f.layout.progressPath),prior);
  await request({...choice,proposalSha256:shown.proposalSha256});
  const options = {taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade',input};
  await assert.rejects(recordApproval(options,{afterProgress:()=>{throw new Error('fixture 中断');}}),/中断/);
  await assert.rejects(inspectSpec(f),/未同步/);
  await assert.rejects(draft(first.id),/未同步/);
  const reply = {plan,proposalSha256:shown.proposalSha256,answer:'也同意第二项',source:'reply:second',approvedItemIds:[second.id]};
  const secondInput = path.join(f.root,'second-approval.json');
  await writeFile(secondInput,JSON.stringify(reply));
  await assert.rejects(csv(['record-approval',...f.args,'--input',secondInput]),/原批准输入/);
  assert.equal((await approve()).approvedSharedItems,1);
  const partial = await inspectSpec(f);
  assert.deepEqual(partial.decisions.approvedItems.map(item=>item.id),[first.id]);
  assert.deepEqual(partial.decisions.approvedSharedItems.map(item=>item.id),[shared.id]);
  assert.equal(await readFile(partial.decisions.approvedItems[0].plan,'utf8'),original);
  assert.match(partial.decisionSummary,/待确认/);
  assert.ok(partial.followUp);
  assert.ok(!partial.decisionSummary.includes(first.description));
  assert.ok(!(await readFile(plan,'utf8')).includes(second.description));
  await draft(first.id);
  await assert.rejects(draft(second.id),/当前批准/);
  await assert.rejects(csv(['record-approval',...f.args,'--input',secondInput]),/reviewSha256/);
  await writeFile(secondInput,JSON.stringify({...reply,reviewSha256:shown.reviewSha256}));
  await assert.rejects(csv(['record-approval',...f.args,'--input',secondInput]),/reviewSha256/);
  await writeFile(secondInput,JSON.stringify({...reply,reviewSha256:partial.reviewSha256}));
  await assert.rejects(recordApproval({...options,input:secondInput},{afterProgress:()=>{throw new Error('二次中断');}}),/二次中断/);
  await assert.rejects(inspectSpec(f),/未同步/);
  await assert.rejects(approve(),/原批准输入/);
  assert.equal((await csv(['record-approval',...f.args,'--input',secondInput])).approvedItems,1);
  const complete = await inspectSpec(f);
  assert.equal(await readFile(complete.decisions.approvedItems[1].plan,'utf8'),partial.decisionSummary);
  const completedBytes = await readFile(f.layout.progressPath);
  await approve();
  assert.deepEqual(await readFile(f.layout.progressPath),completedBytes);
  assert.deepEqual(complete.decisions.approvedItems.map(item=>item.id),[first.id,second.id]);
  assert.equal(complete.proposalSha256,shown.proposalSha256);
  assert.doesNotMatch(complete.decisionSummary,/待确认/);

  const replacement = {...second,id:'item-1-v2',description:'对第二项换用经核对的做法'};
  const nextPlan = await proposal(f,[first,replacement],[shared],'spec-v2.md');
  const next = await inspectSpec(f);
  assert.notEqual(next.proposalSha256,shown.proposalSha256);
  assert.deepEqual(next.decisions.approvedItems.map(item=>item.id),[first.id]);
  assert.deepEqual(next.decisions.approvedSharedItems.map(item=>item.id),[shared.id]);
  assert.match(next.decisionSummary,/对第二项换用经核对的做法[\s\S]*待确认/);
  assert.doesNotMatch(await readFile(nextPlan,'utf8'),/待确认|对第二项换用经核对的做法/);
  assert.deepEqual(next.decisionOptions.items.map(item=>item.id),[replacement.id]);
  const beforeStaleReply = await readFile(f.layout.progressPath);
  await assert.rejects(csv(['record-approval',...f.args,'--input',secondInput]),/先用prepare-spec/);
  await request({...reply,plan:nextPlan,approvedItemIds:[replacement.id]});
  await assert.rejects(approve(),/proposalSha256/);
  assert.deepEqual(await readFile(f.layout.progressPath),beforeStaleReply);
  await request({...reply,plan:nextPlan,proposalSha256:next.proposalSha256,reviewSha256:next.reviewSha256,approvedItemIds:[replacement.id]});
  await approve();
  await f.render();
  await assertUnified(f);
  assert.deepEqual((await inspectSpec(f)).decisions.approvedSharedItems,next.decisions.approvedSharedItems);
});

test('shared requirements and a new minimum API are checked against the active specification', async t => {
  const f = await unifiedFixture(t);
  const [independent,material] = f.items;
  const appearance = {id:'material',description:'关闭应用级系统材质'};
  const config = {id:'sdk',description:'default product 升级到 API 26，最低兼容保留 API 12'};
  const choice = {...material,requiresSharedItems:[appearance.id],
    alternative:{id:'new-material',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'}};
  const items = [independent,choice], sharedItems = [appearance,config];
  for (const requiresSharedItems of [['unknown'],[appearance.id,appearance.id]]) {
    await assert.rejects(proposal(f,[{...choice,requiresSharedItems}],sharedItems),/requiresSharedItems.*重复或未知/);
  }
  const plan = await proposal(f,items,sharedItems,'spec.md');
  const shown = await inspectSpec(f);
  const materials = shown.decisionOptions.items.find(item=>item.id===material.id);
  assert.deepEqual(materials.recommended.requiresSharedItems,[appearance.id]);
  assert.equal(materials.alternative.requiresSharedItems,undefined);
  assert.match(shown.decisionSummary,/需同时授权的配置.*共享修改 1/);
  const input = path.join(f.root,'decision.json');
  const approve = async (requested, flags={}) => {
    await writeFile(input,JSON.stringify({plan,proposalSha256:shown.proposalSha256,reviewSha256:(await inspectSpec(f)).reviewSha256,
      answer:'批准所选',source:'reply:shared',...requested}));
    return csv([flags.command ?? 'record-approval',...f.args,'--input',input]);
  };
  const before = await readFile(f.layout.progressPath);
  await assert.rejects(approve({approvedItemIds:[material.id],approvedSharedItems:[config.id]}),/缺少共享项批准.*material/);
  await assert.rejects(approve({approvedItemIds:[material.id],declinedSharedItems:[appearance.id]},{command:'record-decision'}),/缺少共享项批准/);
  assert.deepEqual(await readFile(f.layout.progressPath),before);
  await approve({approvedSharedItems:[appearance.id]});
  const configOnly = await readFile(plan,'utf8');
  assert.match(configOnly,/关闭应用级系统材质/);
  assert.doesNotMatch(configOnly,/修复调用|已批准|待确认|接受新材质/);
  assert.equal((await inspectSpec(f)).decisions.approvedItems.length,0);
  const remaining = await inspectSpec(f);
  assert.match(remaining.decisionSummary,/共享依赖.*已生效/);
  assert.doesNotMatch(remaining.decisionSummary,/需同时授权的配置/);
  await approve({approvedItemIds:items.map(item=>item.id),approvedSharedItems:[config.id]});
  const approved = await inspectSpec(f);
  const snapshot = await readFile(approved.decisions.approvedSharedItems.find(item=>item.id===config.id).plan);
  const profile = path.join(f.project,'build-profile.json5');
  const originalProfile = await readFile(profile);

  const upgraded = {id:'sdk-v2',description:'最低兼容 API 12 → API 13，API 12 设备无法安装'};
  const updatedPlan = await proposal(f,items,[appearance,upgraded],'spec-v2.md');
  const next = await inspectSpec(f);
  assert.deepEqual(next.decisions.approvedItems,approved.decisions.approvedItems);
  assert.deepEqual(next.decisions.approvedSharedItems.map(item=>item.id),[appearance.id]);
  assert.match(next.decisionSummary,/共享修改 2 · 待确认[\s\S]*API 12 设备无法安装/);
  await assert.rejects(approve({plan:updatedPlan,approvedSharedItems:[upgraded.id]}),/proposalSha256/);
  assert.deepEqual(await readFile(profile),originalProfile);
  const receipt = path.join(f.root,'approval-receipt.json');
  await writeDecision(f,input,{plan:updatedPlan,answer:'批准升到 API 13',source:'reply:api13',approvedSharedItems:[upgraded.id]});
  await csv(['record-approval',...f.args,'--input',input,'--receipt-output',receipt]);
  assert.equal((await json(receipt)).result.approvedSharedItems,1);
  await writeFile(profile,'{app:{products:[{name:"default",targetSdkVersion:"26.0.0",compatibleSdkVersion:"5.0.1(13)"}]},modules:[{name:"entry",srcPath:"entry"}]}');
  const versions = path.join(f.root,'versions.json');
  await writeFile(versions,JSON.stringify({target:'26.0.0',compatible:'5.0.1(13)',oldCompatible:'5.0.0(12)',
    configurationImplementation:'按新版规格将最低兼容提高到 API 13'}));
  await csv(['record-versions',...f.args,'--input',versions]);
  assert.deepEqual(await readFile(approved.decisions.approvedSharedItems.find(item=>item.id===config.id).plan),snapshot);
  await f.render();
  const {html} = await assertUnified(f);
  assert.match(html,/href="[^"]*spec-v2\.md"[^>]*>方案 spec/);
  assert.deepEqual((await inspectSpec(f)).decisions.approvedSharedItems.map(item=>item.id),[appearance.id,upgraded.id]);

  const changedAppearance = {id:'material-v3',description:'改用新确认的应用级材质开关'};
  const changedChoice = {...choice,id:'keep-material-v3',requiresSharedItems:[changedAppearance.id],
    alternative:{...choice.alternative,id:'new-material-v3'}};
  await proposal(f,[independent,changedChoice],[changedAppearance,upgraded],'spec-v3.md');
  const latest = await inspectSpec(f);
  assert.deepEqual(latest.decisions.approvedItems.map(item=>item.id),[independent.id]);
  assert.deepEqual(latest.decisions.approvedSharedItems.map(item=>item.id),[upgraded.id]);
});

test('33 Toast rows can approve either choice or decline in one spec with auditable evidence', async t => {
  for (const choice of ['toast-keep', 'toast-accept', 'decline']) await t.test(choice, async t => {
    const f = await imported(t,{rowCount:135,toastCount:33}), rowIds = f.ids.slice(101,134);
    const scope = {groupId:f.groupId,rowIds,assessmentSha256:f.received.assessmentSha256};
    const primary = {id:'toast-keep',action:'APPLY_APPROVED_CHANGE',description:'保留旧材质'};
    const alternative = {id:'toast-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'};
    const plan = await proposal(f,[{...scope,...primary,alternative}],[],'spec.md');
    const original = await readFile(plan,'utf8');
    assert.match(original,/推荐做法.*保留旧材质[\s\S]*备选做法.*接受新材质/);
    assert.match(original,/原始行 33 条，独立代码位置 31 个/);
    assert.doesNotMatch(original,/完整 rowId|## 当前评估/);
    const inspectItem = id => csv(['inspect','--spec','--item',id,...f.args]);
    for (const option of [primary,alternative]) {
      const details = await inspectItem(option.id);
      assert.deepEqual(details.item.rowIds,rowIds);
      assert.deepEqual(details.item.rows.map(row=>row.rowId),rowIds);
      assert.ok(details.item.rows.every(row=>row.physicalFile && row.apiDefinition.includes('showToast')));
      assert.equal(details.item.assessmentSha256,scope.assessmentSha256);
      assert.equal(details.item.action,option.action);
      assert.equal(details.approval,null);
    }
    await assert.rejects(inspectItem('unknown'),/未知行方案做法/);
    assert.equal((await csv(['validate',...f.args])).pendingCount,33);

    const input = path.join(f.root,'decision.json');
    const request = {plan,answer:`选择 ${choice}`,source:'conversation:toast-choice'};
    const submit = async (fields, command='record-approval') => {
      await writeDecision(f,input,{...request,...fields});
      return csv([command,...f.args,'--input',input]);
    };
    const before = await readFile(f.layout.progressPath);
    await assert.rejects(submit({approvedItemIds:[primary.id,alternative.id]}),/互斥/);
    await assert.rejects(submit({approvedItemIds:[alternative.id],declinedItems:[primary.id]},'record-decision'),/互斥/);
    await assert.rejects(submit({declinedItems:[alternative.id]},'record-decision'),/不实施.*整组.*toast-keep/);
    const {description,...explicit} = alternative;
    await assert.rejects(submit({approvedItems:[{...scope,...explicit,rowIds:rowIds.slice(1)}]}),/范围/);
    assert.deepEqual(await readFile(f.layout.progressPath),before);
    assert.equal(await readFile(plan,'utf8'),original);

    const decision = choice==='decline' ? {declinedItems:[primary.id]} : {approvedItemIds:[choice]};
    const command = choice==='decline' ? 'record-decision' : 'record-approval';
    assert.equal((await submit(decision,command)).rowCount,33);
    assert.equal((await submit(decision,command)).rowCount,33);
    if (choice===alternative.id) assert.equal((await submit({approvedItems:[{...scope,...explicit}]})).rowCount,33);
    const repair = (await json(f.layout.progressPath)).decisions.repair;
    const decisions = choice==='decline' ? repair.declinedItems : repair.approvedItems;
    assert.equal(decisions.length,1);
    const [saved] = decisions;
    const selected = choice===alternative.id ? alternative : primary;
    assert.equal(saved.id,selected.id);
    assert.equal(saved.action,selected.action);
    assert.deepEqual(saved.rowIds,rowIds);
    assert.equal(saved.specSha256,sha256(Buffer.from(original)));
    assert.equal(await readFile(saved.plan,'utf8'),original);
    assert.deepEqual((await inspectItem(saved.id)).approval,choice==='decline'?null:saved);
    const confirmed = (await inspectSpec(f)).decisionSummary;
    if (choice==='decline') {
      assert.match(confirmed,/仅交付评估结果/);
      assert.doesNotMatch(confirmed,/保留旧材质|接受新材质/);
    } else {
      assert.match(confirmed,choice===primary.id ? /实施修改.*保留旧材质/ : /接受新行为.*接受新材质/);
      assert.ok(!confirmed.includes(choice===primary.id ? alternative.description : primary.description));
    }
    assert.doesNotMatch(confirmed,/待确认|已批准|未实施/);
    assert.deepEqual((await readdir(f.layout.deliveryDirectory)).filter(name=>/^spec.*\.md$/.test(name)),['spec.md']);

    const progress = await readFile(f.layout.progressPath);
    await assert.rejects(submit({approvedItemIds:[choice===alternative.id ? primary.id : alternative.id]}),/互斥/);
    assert.deepEqual(await readFile(f.layout.progressPath),progress);
    if (choice!=='decline') {
      const apply = choice===primary.id;
      const change = await resolution(f,{rowIds,approvalId:saved.id,outcome:apply?'MODIFIED':'NO_CHANGE',
        changes:apply?['显式关闭应用材质']:[],next:''});
      await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',change]);
    }
    const delivered = await reportCli(['render','--task',f.task.taskFile,'--mode','upgrade']);
    const html = await readFile(delivered.output,'utf8');
    const verified = await csv(['verify',...f.args]);
    assert.equal(verified.reportSourceStatus,'MATCH');
    assert.equal(verified.acceptedNewBehaviorCount,choice===alternative.id ? 33 : 0);
    assert.equal(verified.pendingCount,0);
    const metric = choice===primary.id ? '已批准实施' : '已批准接受新行为';
    if (choice==='decline') assert.match(html,/明确不实施 33 处/);
    else assert.ok(html.includes(metric + ' 33 处'));
    assert.doesNotMatch(html,/无法核对用户决定的方案来源/);

    if (choice===alternative.id) {
      const replacement = await proposal(f,[{...scope,...primary,id:'toast-keep-v2'}],[],'spec-v2.md');
      const updated = (await json(f.layout.progressPath)).decisions.repair;
      assert.deepEqual(updated.supersededItems,[alternative.id]);
      assert.equal(updated.plan,replacement);
      assert.equal((await submit({plan:replacement,approvedItemIds:['toast-keep-v2'],answer:'改为保留旧材质'})).rowCount,33);
      assert.equal(await readFile(saved.plan,'utf8'),original);
      assert.match(await readFile(plan,'utf8'),/接受新行为.*接受新材质/);
    }
  });
});

test('116 rows retain original assessments while 14 rows of 12 Toast calls accept a decision', async t => {
  const f = await imported(t), assessed = await json(f.groupFile);
  assert.equal(f.received.rowCount,116);
  const inspected=await csv(['inspect',...f.args,'--group',f.groupId]);
  assert.equal(inspected.groupSha256,sha256(await readFile(f.groupFile)));
  assert.equal(inspected.assessmentSha256,f.received.assessmentSha256);
  assert.equal(assessed.rowResults.filter(r=>r.category==='可选适配').length,14);
  assert.deepEqual(await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]),f.received);
  await approval(f);
  const output = path.join(f.root, 'accepted-draft.json');
  const request = ['draft-resolution', ...f.args, '--group', f.groupId, '--approval', 'accept-toast', '--output', output];
  const drafted = await csv(request), draft = await json(output);
  const submit = ['update-resolution', ...f.args, '--group', f.groupId, '--input', output];
  assert.equal(drafted.rowCount, 14);
  assert.equal(draft.groupSha256, inspected.groupSha256);
  assert.deepEqual(draft.updates[0].rowIds, f.ids.slice(101,115));
  assert.equal(draft.updates[0].outcome, 'NO_CHANGE');
  assert.deepEqual(await json(f.groupFile), assessed);
  await assert.rejects(csv(submit), /说明|next/);
  draft.updates[0].next = '';
  draft.updates[0].resolution = { reason: '用户明确接受新材质', evidence: ['conversation:reply-1'] };
  await writeFile(output, JSON.stringify(draft));
  await assert.rejects(csv(request), /已存在|另存/);
  await csv(submit);
  await assert.rejects(csv(submit), /分组已变化/);
  const actual = await json(f.groupFile);
  for (const [i,row] of actual.rowResults.entries())
    for (const key of ['category','reason','evidence','compatibility']) assert.deepEqual(row[key],assessed.rowResults[i][key]);
  assert.ok(actual.rowResults.every(r=>r.outcome==='NO_CHANGE'));
  assert.equal(actual.rowResults.at(-1).reason,'Dialog已有背景色覆盖，不触发新材质');
  const delivered = await report(f), verified = await csv(['verify',...f.args]);
  assert.equal(verified.rowCount,116); assert.equal(verified.categoryCounts['可选适配'],14);
  assert.equal(verified.outcomeCounts.NO_CHANGE,116);
  assert.deepEqual(verified.categoryOutcomeCounts, { 无需适配: { NO_CHANGE: 102 }, 可选适配: { NO_CHANGE: 14 } });
  assert.equal(verified.acceptedNewBehaviorCount, 14);
  const rows = parseCsv(await readFile(f.layout.adaptedCsv,'utf8')).rows;
  assert.equal(rows.length,116);
  assert.ok(rows.slice(0,14).every(row=>row['评估结论']==='可选适配' && row['处理结论']==='无需适配'));
  assert.match(rows[0]['处理说明'],/Toast无背景覆盖[\s\S]*用户明确接受/);
  assert.match(await readFile(delivered.output,'utf8'),/已批准接受新行为 14 处/);
});

test('an assessment with a UTF-8 BOM remains readable from its exact archived bytes', async t => {
  const f=await fixture(t);
  await writeFile(f.draftFile,'\ufeff'+JSON.stringify(f.draft));
  await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  await csv(['validate',...f.args]);
  const archived=(await json(f.groupFile)).assessmentSource;
  assert.deepEqual(await readFile(path.resolve(f.layout.deliveryDirectory,archived.record)),await readFile(f.draftFile));
});

test('resolution drafts enforce the selected approval or review scope', async t => {
  const f = await imported(t);
  const item = { id: 'apply-toast', groupId: f.groupId, rowIds: f.ids.slice(101,103),
    action: 'APPLY_APPROVED_CHANGE', assessmentSha256: f.received.assessmentSha256 };
  const plan = await proposal(f, [{ ...item, description: '仅修改两个获批调用' }]);
  const approvalFile = path.join(f.root, 'approval.json');
  await writeDecision(f, approvalFile, { plan, answer: '批准这两个调用', source: 'reply', approvedItems: [item] });
  await csv(['record-approval', ...f.args, '--input', approvalFile]);
  const output = path.join(f.root, 'apply-draft.json');
  const args = ['draft-resolution', ...f.args, '--group', f.groupId, '--output', output];
  await assert.rejects(csv(args), /approval/);
  await assert.rejects(csv([...args, '--review']), /rowId/);
  await assert.rejects(csv([...args, '--review', '--row-id', 'foreign:1']), /rowId/);
  await assert.rejects(csv([...args, '--approval', item.id, '--row-id', f.ids[115]]), /批准集合/);
  await assert.rejects(csv([...args, '--approval', item.id, '--row-ids', f.ids[101]]), /参数无效/);
  await assert.rejects(csv([...args, '--review', '--row-id', f.ids[101], '--row-id', f.ids[101]]), /重复/);
  await csv([...args, '--approval', item.id, '--row-id', f.ids[101]]);
  const draft = await json(output);
  assert.deepEqual(draft.updates[0], { rowIds: [f.ids[101]], next: null, resolution: { reason: '', evidence: [] },
    approvalId: item.id, outcome: 'MODIFIED', changes: [] });
  Object.assign(draft.updates[0], { next: '', resolution: { reason: '已实施', evidence: ['fixture diff'] }, changes: ['本行修改'] });
  await writeFile(output, JSON.stringify(draft));
  const update = await csv(['update-resolution', ...f.args, '--group', f.groupId, '--input', output]);
  const reviewPath = path.join(f.root, 'review-draft.json');
  await csv(['draft-resolution', ...f.args, '--group', f.groupId, '--output', reviewPath,
    '--review', '--approval', item.id, '--row-id', f.ids[101]]);
  const review = await json(reviewPath);
  assert.equal(review.groupSha256, update.groupSha256);
  assert.deepEqual(review.updates[0], { rowIds: [f.ids[101]], next: null, resolution: { reason: '', evidence: [] }, reviewOnly: true });
  Object.assign(review.updates[0], { next: '', resolution: { reason: '静态复核完成', evidence: ['fixture review'] } });
  await writeFile(reviewPath, JSON.stringify(review));
  await csv(['update-resolution', ...f.args, '--group', f.groupId, '--input', reviewPath]);
  const group = await json(f.groupFile);
  assert.equal(group.rowResults[101].resolution.review.reason, '静态复核完成');
  assert.equal(group.rowResults[102].outcome, 'DECISION_REQUIRED');
});

test('assessment import rejects omissions, duplicates, foreign IDs, aliases and stale input without writes', async t => {
  const f = await fixture(t), before = await readFile(f.groupFile), input = path.join(f.root,'bad.json');
  for (const mutate of [d=>d.items[1].rowIds.pop(),d=>d.items[0].rowIds.push(d.items[1].rowIds[0]),
    d=>{d.items[0].rowIds[0]='foreign:1';},d=>{d.items[0].category='NO_CHANGE';},
    d=>{d.items[0].outcome='no_action_needed';},d=>{d.groupSha256='0'.repeat(64);},d=>{d.sourceSha256='0'.repeat(64);}]) {
    const bad = structuredClone(f.draft); mutate(bad); await writeFile(input,JSON.stringify(bad));
    await assert.rejects(csv(['import-assessment',...f.args,'--group',f.groupId,'--input',input]));
    assert.deepEqual(await readFile(f.groupFile),before);
  }
  const link = path.join(f.root,'source alias');
  await symlink(path.dirname(f.groupFile),link,process.platform==='win32'?'junction':'dir');
  await assert.rejects(csv(['draft-assessment',...f.args,'--group',f.groupId,'--output',path.join(link,path.basename(f.groupFile))]),/覆盖|存在/);
});

test('resolution rejects scope expansion and assessment edits, and preserves omitted follow-ups', async t => {
  const f = await imported(t); await approval(f,f.ids.slice(101,113));
  const before = await readFile(f.groupFile);
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]),/批准|范围/);
  assert.deepEqual(await readFile(f.groupFile),before);
  await approval(f,f.ids.slice(101,115),'accept-all-toast');
  const file = await resolution(f,{approvalId:'accept-all-toast',category:'无需适配'});
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]),/category|评估/);
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{approvalId:'accept-all-toast',changes:['未获批准的源码改动']})]),/接受|差异/);
  const patch = await resolution(f,{approvalId:'accept-all-toast'});
  const request = await json(patch); request.groupSha256='0'.repeat(64); await writeFile(patch,JSON.stringify(request));
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',patch]),/变化|哈希/);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{approvalId:'accept-all-toast'})]);
});

test('linked assessments detect context tampering before CSV or HTML publication', async t => {
  const f = await imported(t), group = await json(f.groupFile), good = await readFile(f.groupFile);
  for (const key of ['category','reason','evidence','compatibility']) {
    const bad = structuredClone(group); bad.rowResults.at(-1)[key] = key==='evidence' ? ['被模板覆盖'] : key==='category'?'可选适配':'被模板覆盖';
    await writeFile(f.groupFile,JSON.stringify(bad));
    await assert.rejects(csv(['write',...f.args]),error=>{assert.match(error.message,/rowId|评估/);return true;});
    await assert.rejects(report(f));
  }
  await writeFile(f.groupFile,good);
  await writeFile(path.resolve(f.layout.deliveryDirectory,group.assessmentSource.record),'{}');
  await assert.rejects(csv(['validate',...f.args]),/来源|哈希/);
});

test('a group with recorded approval cannot silently lose its assessment source', async t => {
  const f=await imported(t); await approval(f);
  const group=await json(f.groupFile); delete group.assessmentSource;
  await writeFile(f.groupFile,JSON.stringify(group));
  await assert.rejects(csv(['write',...f.args]),/评估来源/);
});

test('explicit reassessment retains previous source and marks decisions for review', async t => {
  const f = await imported(t), original = (await json(f.groupFile)).assessmentSource;
  const file = path.join(f.root,'reassessed.json');
  await csv(['draft-assessment',...f.args,'--group',f.groupId,'--output',file]);
  const next = await json(file); next.items = structuredClone(f.draft.items); next.items[2].reason='补充新证据后的排除依据';
  await writeFile(file,JSON.stringify(next));
  await assert.rejects(csv(['import-assessment',...f.args,'--group',f.groupId,'--input',file]),/重新评估/);
  await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',file,'--reassess','--reason','评估者补充证据']);
  assert.ok(await readFile(path.resolve(f.layout.deliveryDirectory,original.record)));
  assert.equal((await json(f.groupFile)).reviewRowIds.length,116);
  assert.equal((await csv(['validate',...f.args])).reviewCount,116);
});

async function reassess(f, edit) {
  const file=path.join(f.root,'reassessment.json');
  await csv(['draft-assessment',...f.args,'--group',f.groupId,'--output',file]);
  const draft=await json(file); draft.items=structuredClone(f.draft.items); edit(draft);
  await writeFile(file,JSON.stringify(draft));
  f.received=await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',file,'--reassess','--reason','补查实际背景和验证范围']);
}

test('reassessment can close previously unresolved rows without a new repair approval', async t => {
  const f=await imported(t);
  await reassess(f,draft=>Object.assign(draft.items[1],{category:'无需适配',outcome:'NO_CHANGE',reason:'新证据确认背景有效覆盖'}));
  const updated=(await json(f.groupFile)).rowResults[101];
  assert.equal(updated.outcome,'NO_CHANGE');
  const file=await resolution(f,{rowIds:[f.ids[101]],next:'',resolution:{reason:'已复核此行无需修复',evidence:['fixture']}});
  const patch=await json(file); delete patch.updates[0].approvalId; delete patch.updates[0].outcome; patch.updates[0].verificationOnly=true;
  await writeFile(file,JSON.stringify(patch));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]);
  await csv(['write',...f.args]);
});

test('renewed decisions after reassessment do not inherit obsolete verification', async t => {
  const f=await imported(t); await approval(f);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]);
  const file=await resolution(f,{next:'',resolution:{reason:'旧评估的验证依据',evidence:['old-fixture']}}), patch=await json(file);
  delete patch.updates[0].approvalId; delete patch.updates[0].outcome; patch.updates[0].verificationOnly=true;
  await writeFile(file,JSON.stringify(patch));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]);
  await reassess(f,draft=>{draft.items[1].reason='新评估确认仍影响材质';});
  await approval(f,f.ids.slice(101,115),'renewed-accept');
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{approvalId:'renewed-accept'})]);
  const row=(await json(f.groupFile)).rowResults[101];
  assert.equal(row.outcome,'NO_CHANGE');
  assert.equal(row.resolution.approvalId,'renewed-accept');
  assert.equal(row.resolution.verification,undefined);
  assert.equal(row.previousResolution.verification.reason,'旧评估的验证依据');
  assert.equal(row.next,'');
  await csv(['write',...f.args]);
});

test('delivery verification parses embedded commas/newlines and detects changed report sources', async t => {
  const f = await imported(t, { legacy: true }); const rendered = await report(f);
  assert.equal((await csv(['verify',...f.args])).rowCount,116);
  const original = await readFile(f.layout.adaptedCsv), parsed = parseCsv(original.toString());
  const scanBytes = await readFile(f.layout.rawCsv), source = parseCsv(scanBytes.toString('utf8'));
  assert.ok(source.headers.includes('Fixed'));
  assert.ok(!parsed.headers.includes('Fixed'));
  parsed.rows[0]['评估结论'] = '必须适配';
  await writeFile(f.layout.adaptedCsv, stringifyCsv(parsed.headers, parsed.rows));
  await assert.rejects(csv(['verify',...f.args]), /评估结论/);
  parsed.rows[0]['评估结论'] = '可选适配';
  parsed.rows[0]['处理说明']='被更改'; await writeFile(f.layout.adaptedCsv,stringifyCsv(parsed.headers,parsed.rows));
  await assert.rejects(csv(['verify',...f.args]),/CSV|结果表/);
  const {participant} = await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view = await readTaskView(participant,'upgrade',{strict:true});
  const unsorted = formatUpgradeResults(scanBytes,view.projectedRows);
  await writeFile(f.layout.adaptedCsv,unsorted);
  await assert.rejects(csv(['verify',...f.args]), /报告来源结果表路径或字节已变化/);
  const savedProgress=await readFile(f.layout.progressPath), legacy=JSON.parse(savedProgress);
  delete legacy.delivery.reportInputs; await writeFile(f.layout.progressPath,JSON.stringify(legacy));
  assert.equal((await csv(['verify',...f.args])).reportSourceStatus,'LEGACY_UNVERIFIED');
  const legacyRows = parseCsv(unsorted).rows.map((row, index) => ({ ...row, Fixed: source.rows[index].Fixed }));
  const legacyHeaders = [...source.headers, '处理结论', '处理说明', '后续事项'];
  await writeFile(f.layout.adaptedCsv, stringifyCsv(legacyHeaders, legacyRows));
  assert.equal((await csv(['verify', ...f.args])).rowCount, 116);
  await writeFile(f.layout.adaptedCsv, stringifyCsv([...legacyHeaders, '旧明细'], legacyRows));
  assert.equal((await renderReport({ taskFile: f.task.taskFile, mode: 'upgrade',
    data: await json(path.join(f.root, 'report-data.json')), output: path.join(f.root, 'legacy.html') })).rowCount, 116);
  await writeFile(f.layout.adaptedCsv,stringifyCsv([...parsed.headers,'额外列'],parseCsv(original.toString()).rows));
  await assert.rejects(csv(['verify',...f.args]),/CSV|结果表/);
  await writeFile(f.layout.adaptedCsv,original);
  await writeFile(f.layout.progressPath,savedProgress);
  const group = await json(f.groupFile); group.rowResults[0].next='报告生成后增加待办';
  await writeFile(f.groupFile,JSON.stringify(group)); await csv(['write',...f.args]);
  await assert.rejects(csv(['verify',...f.args]),/来源|变化|过期/);
  assert.ok(await readFile(rendered.output));
});

test('omitted next stays pending; verification-only updates keep the decision and assessment', async t => {
  const f=await fixture(t); f.draft.items[1].next='待本轮编译'; await writeFile(f.draftFile,JSON.stringify(f.draft));
  f.received=await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  await approval(f); await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]);
  assert.ok((await json(f.groupFile)).rowResults.slice(101,115).every(row=>row.next==='待本轮编译'));
  const file=path.join(f.root,'verify-update.json'), group=await json(f.groupFile);
  await writeFile(file,JSON.stringify({groupId:f.groupId,sourceSha256:f.draft.sourceSha256,groupSha256:sha256(await readFile(f.groupFile)),updates:[{
    rowIds:f.ids.slice(101,115),verificationOnly:true,next:'',resolution:{reason:'本地夹具的本轮验证记录已核对',evidence:['fixture-receipt']},
  }]}));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]);
  const current=await json(f.groupFile);
  assert.equal(current.rowResults[101].resolution.approvalId,group.rowResults[101].resolution.approvalId);
  assert.equal((await csv(['validate',...f.args])).pendingCount,0);
});

test('MODIFIED needs an explicit related difference and never spreads to other rows of one file', async t => {
  const f=await imported(t);
  const item={id:'apply-one',groupId:f.groupId,rowIds:[f.ids[101]],action:'APPLY_APPROVED_CHANGE',assessmentSha256:f.received.assessmentSha256};
  const plan=await proposal(f,[{...item,description:'对一个明确调用实施获批修复'}]);
  const approvalFile=path.join(f.root,'apply-approval.json');
  await writeDecision(f,approvalFile,{plan,answer:'批准这个调用',source:'reply:2',approvedItems:[{
    id:'apply-one',groupId:f.groupId,rowIds:[f.ids[101]],action:'APPLY_APPROVED_CHANGE',assessmentSha256:f.received.assessmentSha256,
  }]});
  await csv(['record-approval',...f.args,'--input',approvalFile]);
  const bad=await resolution(f,{rowIds:[f.ids[101]],approvalId:'apply-one',outcome:'MODIFIED',changes:[]});
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',bad]),/实际差异/);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{
    rowIds:[f.ids[101]],approvalId:'apply-one',outcome:'MODIFIED',changes:['fixture：此调用的显式修改'],
  })]);
  const rows=(await json(f.groupFile)).rowResults;
  assert.equal(rows.filter(row=>row.outcome==='MODIFIED').length,1);
  assert.equal(rows.filter(row=>row.outcome==='DECISION_REQUIRED').length,13);
});

test('stale snapshots and simultaneous writers cannot overwrite newer group data', async t => {
  const f=await fixture(t), changed=await json(f.groupFile); changed.rowResults[0].reason='用户并发批注';
  await assert.rejects(importAssessment({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade',groupId:f.groupId,input:f.draftFile},{
    beforeWrite:()=>writeFile(f.groupFile,JSON.stringify(changed)),
  }),/变化/);
  assert.equal((await json(f.groupFile)).rowResults[0].reason,'用户并发批注');
  const g=await imported(t); await approval(g);
  const first=await json(await resolution(g)), files=['one','two'].map(name=>path.join(g.root,`${name}.json`));
  await Promise.all(files.map((file,i)=>{const request=structuredClone(first);request.updates[0].resolution.reason=`真实决定${i}`;return writeFile(file,JSON.stringify(request));}));
  const results=await Promise.allSettled(files.map(file=>csv(['update-resolution',...g.args,'--group',g.groupId,'--input',file])));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(new Set((await json(g.groupFile)).rowResults.slice(101,115).map(row=>row.resolution.reason)).size,1);
});

test('report provenance uses physical aliases and rejects spec changes during publication', async t => {
  const f=await imported(t); await approval(f);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]);
  const rendered=await report(f), alias=path.join(f.root,'report alias'), csvAlias=path.join(f.root,'csv alias');
  await symlink(path.dirname(rendered.output),alias,process.platform==='win32'?'junction':'dir');
  await symlink(f.layout.deliveryDirectory,csvAlias,process.platform==='win32'?'junction':'dir');
  await csv(['verify',...f.args,'--report',path.join(alias,path.basename(rendered.output)),'--adapted',path.join(csvAlias,path.basename(f.layout.adaptedCsv))]);
  const dataFile=path.join(f.root,'report-data.json'), dataBytes=await readFile(dataFile);
  await writeFile(dataFile,Buffer.concat([dataBytes,Buffer.from(' ')]));
  await rm(dataFile);
  assert.equal((await csv(['verify',...f.args])).reportSourceStatus,'MATCH');
  const manifest=(await json(f.layout.progressPath)).delivery.reportInputs.files;
  const archived=manifest.find(entry=>path.basename(entry.file).startsWith('report-input-'));
  await writeFile(archived.file,'{}');
  await assert.rejects(csv(['verify',...f.args]),/来源|过期/);
  await writeFile(dataFile,dataBytes);
  const g=await imported(t);await approval(g);await csv(['update-resolution',...g.args,'--group',g.groupId,'--input',await resolution(g)]);
  await assert.rejects(report(g,{beforePublish:async()=>writeFile((g.taskPlan ?? (await json(g.layout.progressPath)).decisions.repair.plan),'发布途中被修改的方案')}),/变化|方案|来源/);
});


test('read-only assessment checking locates misplaced knowledge and preserves every source', async t => {
  const f=await fixture(t), before=await readFile(f.groupFile);
  f.draft.items[0].knowledge={originalReference:'second source'};
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  await assert.rejects(csv(['check-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]),error=>{
    assert.equal(error.details.jsonPath,'/items/0/knowledge'); return true;
  });
  assert.deepEqual(await readFile(f.groupFile),before);
  delete f.draft.items[0].knowledge;
  f.draft.knowledge={sources:[{originalReference:'first',readRanges:[1,10]},{originalReference:'second',readRanges:[11,30]}]};
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  const draftBytes=await readFile(f.draftFile);
  assert.equal((await csv(['check-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile])).rowCount,116);
  assert.deepEqual(await readFile(f.groupFile),before);
  assert.deepEqual(await readFile(f.draftFile),draftBytes);
  await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  assert.deepEqual((await json(f.groupFile)).knowledge,f.draft.knowledge);
});

test('156 pending rows require explicit closeout; scoped-out records remain independent', async t => {
  const f=await fixture(t,{rowCount:156});
  const item=(rowIds,category,outcome,next)=>({rowIds,category,outcome,next,reason:'fixture逐行核查依据',evidence:['fixture'],compatibility:'target26',changes:[]});
  f.draft.items=[item(f.ids.slice(0,43),'无需适配','NO_CHANGE','无剩余动作'),
    item(f.ids.slice(43,70),'范围外','OUT_OF_SCOPE','不在本变更范围'),
    item(f.ids.slice(70),'可选适配','DECISION_REQUIRED','等待用户确认')];
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  f.received=await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  const initial=await csv(['validate',...f.args]);
  assert.equal(initial.pendingCount,156); assert.equal(initial.unresolvedCount,86);
  await approval(f,f.ids.slice(70));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:f.ids.slice(70),next:''})]);
  const input=await resolution(f,{rowIds:f.ids.slice(0,70),reviewOnly:true,next:'',resolution:{reason:'逐行复核，本轮无后续动作',evidence:['fixture spec 与调用上下文']}});
  const patch=await json(input); delete patch.updates[0].approvalId; delete patch.updates[0].outcome;
  await writeFile(input,JSON.stringify(patch));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',input]);
  const diagnostic=await csv(['validate',...f.args,'--details']);
  assert.equal(diagnostic.pendingCount,0); assert.equal(diagnostic.nextCount,0);
  await csv(['write',...f.args]);
  const rows=parseCsv(await readFile(f.layout.adaptedCsv,'utf8')).rows;
  assert.equal(rows[129]['评估结论'],'无需适配'); assert.equal(rows[129]['处理结论'],'无需适配');
  assert.equal((await json(f.groupFile)).rowResults[43].category, '范围外');
  assert.ok(rows.slice(0,86).every(row=>row['评估结论']==='可选适配'));
});

test('review-only closeout needs evidence and cannot modify a decision or protected assessment', async t => {
  const f=await imported(t);
  await reassess(f,d=>{d.items[0].reason='补充证据';});
  const before=await readFile(f.groupFile);
  const input=await resolution(f,{rowIds:[f.ids[0]],reviewOnly:true,next:'',resolution:{reason:'复核完成',evidence:['fixture']}});
  const patch=await json(input); delete patch.updates[0].approvalId; delete patch.updates[0].outcome;
  for (const change of [{next:undefined},{resolution:{reason:'复核',evidence:[]}},{outcome:'NO_CHANGE'},{category:'可选适配'}]) {
    const invalid=structuredClone(patch); Object.assign(invalid.updates[0],change); await writeFile(input,JSON.stringify(invalid));
    await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',input]));
    assert.deepEqual(await readFile(f.groupFile),before);
  }
  await writeFile(input,JSON.stringify(patch));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',input]);
  const after=await json(f.groupFile);
  assert.equal(after.reviewRowIds.length,115);
  assert.equal(after.rowResults[0].resolution.review.reason,'复核完成');
  assert.equal((await csv(['validate',...f.args])).reviewCount,115);
});

test('a generated spec binds full IDs in the archive, rejects approval expansion and keeps approved snapshots', async t => {
  const f=await imported(t);
  const item={id:'toast',groupId:f.groupId,rowIds:f.ids.slice(101,113),action:'ACCEPT_NEW_BEHAVIOR',assessmentSha256:f.received.assessmentSha256};
  const plan=await proposal(f,[{...item,description:'仅接受这十二条原始行'}]);
  const file=path.join(f.root,'approval-exact.json');
  const request={plan,answer:'批准toast',source:'conversation:actual',approvedItems:[{...item,rowIds:f.ids.slice(101,115)}]};
  await writeDecision(f,file,request);
  const before=await readFile(f.layout.progressPath);
  await assert.rejects(csv(['record-approval',...f.args,'--input',file]),/范围|明细/);
  assert.deepEqual(await readFile(f.layout.progressPath),before);
  request.approvedItems=[item]; await writeDecision(f,file,request);
  await csv(['record-approval',...f.args,'--input',file]);
  const approved=(await json(f.layout.progressPath)).decisions.repair.approvedItems[0];
  assert.notEqual(approved.plan,plan);
  const snapshot=await readFile(approved.plan);
  assert.equal(sha256(snapshot),approved.specSha256);
  const text=await readFile(plan,'utf8');
  assert.match(text,/接受新行为.*仅接受这十二条原始行/);
  assert.doesNotMatch(text,/conversation:actual|完整 rowId/);
  const details = await csv(['inspect','--spec','--item','toast',...f.args]);
  assert.deepEqual(details.item.rowIds,item.rowIds);
  assert.equal(details.approval.source,'conversation:actual');
  await csv(['record-approval',...f.args,'--input',file]);
  assert.deepEqual(await readFile(approved.plan),snapshot);
  await writeFile(plan,text+'业务方案被修改');
  await assert.rejects(csv(['write',...f.args]),/方案|spec/);
});

test('an empty scan supports target-only approval, confirmation recovery and build evidence', async t => {
  const f=await fixture(t,{rowCount:0}), plan=await proposal(f,[],[{id:'target',description:'default target 13 → 26，compatible 保持 13'}]);
  const file=path.join(f.root,'config-approval.json');
  await writeDecision(f,file,{plan,answer:'批准target',source:'reply-config',approvedItems:[],approvedSharedItems:['target']});
  const options={taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade',input:file};
  await assert.rejects(recordApproval(options,{afterProgress:()=>{throw new Error('fixture确认写入中断');}}),/中断/);
  await assert.rejects(csv(['write',...f.args]),/未同步/);
  await csv(['record-approval',...f.args,'--input',file]);
  assert.match(await readFile(plan,'utf8'),/### 3\.1 共享修改 1\n/);
  assert.equal((await json(f.layout.progressPath)).decisions.repair.approvedSharedItems.length,1);
  await csv(['write',...f.args]);
  const updatedPlan = await proposal(f,[],[{id:'target',description:'default target 13 → 26，compatible 保持 13'}],'spec-v2.md');
  assert.match(await readFile(updatedPlan,'utf8'),/### 3\.1 共享修改 1\n/);
  const profile = path.join(f.project,'build-profile.json5');
  await writeFile(profile, JSON.stringify({app:{products:[{name:'default',targetSdkVersion:'26.0.0',compatibleSdkVersion:'5.0.1(13)'}]},
    modules:[{name:'entry',srcPath:'entry'}]}));
  const versions = path.join(f.root,'versions.json');
  await writeFile(versions,JSON.stringify({oldTarget:'5.0.1(13)',target:'26.0.0',oldCompatible:'5.0.1(13)',
    compatible:'5.0.1(13)',configurationImplementation:'已实施 target 升级'}));
  await csv(['record-versions',...f.args,'--input',versions]);
  const tool = {path:process.execPath};
  const build = await runBuild({project:f.project,environment:{tools:{ohpm:tool,hvigorw:tool}},
    evidenceDirectory:f.layout.evidenceDirectory,args:['assembleApp'],inputFiles:[profile]}, {run:async()=>({exitCode:0})});
  const proof = path.join(f.root,'verification.json');
  await writeFile(proof,JSON.stringify({kind:'build',record:build.receiptPath,rowIds:[]}));
  const receipt = path.join(f.root,'verification-receipt.json');
  const recorded = await csv(['record-verification',...f.args,'--input',proof,'--receipt-output',receipt]);
  assert.equal(JSON.parse(await readFile(receipt,'utf8')).result.status, recorded.status);
  assert.deepEqual([recorded.status,recorded.rowCount],['PASS',0]);
  const delivered = await reportCli(['render','--task',f.task.taskFile,'--mode','upgrade']);
  assert.match(await readFile(delivered.output,'utf8'), /已实施 target 升级/);
});

test('spec approval accepts physical path aliases and reordered IDs without losing immutable evidence', async t => {
  const f=await imported(t);
  const item={id:'toast-alias',groupId:f.groupId,rowIds:f.ids.slice(101,115),action:'ACCEPT_NEW_BEHAVIOR',assessmentSha256:f.received.assessmentSha256};
  const plan=await proposal(f,[{...item,description:'重复扫描行分别批准'}]);
  assert.match(await readFile(plan,'utf8'),/原始行 14 条，独立代码位置 12 个/);
  const alias=path.join(f.root,'方案 中文别名');
  await symlink(path.dirname(plan),alias,process.platform==='win32'?'junction':'dir');
  const file=path.join(f.root,'alias-approval.json');
  await writeDecision(f,file,{plan:path.join(alias,path.basename(plan)),answer:'批准',source:'alias-reply',approvedItems:[{...item,rowIds:[...item.rowIds].reverse()}]});
  await csv(['record-approval',...f.args,'--input',file]);
  const repair=(await json(f.layout.progressPath)).decisions.repair;
  assert.deepEqual(repair.approvedItems[0].rowIds,item.rowIds);
  await writeFile(repair.approvedItems[0].plan,'被改写的批准快照');
  await assert.rejects(csv(['validate',...f.args]),/快照已变化/);
});

test('approval publication preserves an external spec edit after progress has been saved', async t => {
  const f=await imported(t), plan=await proposal(f,[],[{id:'target',description:'target配置修改'}]);
  const file=path.join(f.root,'config-edit.json');
  await writeDecision(f,file,{plan,answer:'批准',source:'reply',approvedItems:[],approvedSharedItems:['target']});
  const edited='用户在批准写入期间编辑了方案';
  await assert.rejects(recordApproval({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade',input:file},
    {afterProgress:()=>writeFile(plan,edited)}),/变化/);
  assert.equal(await readFile(plan,'utf8'),edited);
});


test('a report never projects an obsolete assessment approval as the current decision', async t => {
  const f=await imported(t); await approval(f);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]);
  await reassess(f,draft=>{draft.items[1].reason='实际新证据要求重新判断';});
  const delivered=await report(f), html=await readFile(delivered.output,'utf8');
  assert.ok(!html.includes('accept-toast ACCEPT_NEW_BEHAVIOR'));
  assert.match(html,/决定过期或待复核/);
});

async function unifiedFixture(t,{allNoChange=false,rowCount=3,...options}={}) {
  const f=await fixture(t,{rowCount,...options});
  f.draft.changeSummary={before:'旧材质',after:'新材质',targetIsolation:'target26',keyDecision:'明确选择是否保留旧体验',proposal:'显式设置材质或接受新行为'};
  f.draft.items=f.ids.map((rowId,index)=>({rowIds:[rowId],category:allNoChange || index===2?'无需适配':index===0?'必须适配':'可选适配',
    outcome:allNoChange || index===2?'NO_CHANGE':'DECISION_REQUIRED',reason:`调用 ${index} 的准确评估`,compatibility:'实际target隔离',evidence:['fixture源码和官方章节'],changes:[],next:''}));
  if (f.groupId) {
    await writeFile(f.draftFile,JSON.stringify(f.draft));
    f.received=await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  }
  f.items=allNoChange?[]:f.ids.slice(0,2).map((rowId,index)=>({id:`item-${index}`,description:`修复调用 ${index}`,groupId:f.groupId,
    rowIds:[rowId],action:'APPLY_APPROVED_CHANGE',assessmentSha256:f.received.assessmentSha256}));
  f.plan=await proposal(f,f.items);
  f.render=()=>reportCli(['render','--task',f.task.taskFile,'--mode','upgrade']);
  return f;
}
const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
async function assertUnified(f, scanOrder = f.ids.map((_, index) => index)) {
  const progress=await json(f.layout.progressPath), rows=parseCsv(await readFile(progress.delivery.adaptedCsv,'utf8')).rows;
  const html=await readFile(progress.delivery.report,'utf8');
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  assert.equal(rows.length, scanOrder.length);
  for (const [position,index] of scanOrder.entries()) {
    const row = rows[position];
    const table = element(html, 'tr', { 'data-source': 'app', 'data-row-id': f.ids[index] }).body;
    assert.ok(table,`missing row ${index}`);
    const description=view.projectedRows[index]['处理说明'];
    assert.equal(row['处理说明'],singleLineUpgradeDescription(description));
    assert.ok(table.includes(escapeHtml(description)),'HTML完整依据');
    for (const key of ['评估结论','处理结论','后续事项']) if(row[key]) assert.ok(table.includes(escapeHtml(row[key])),key);
  }
  assert.equal((await csv(['verify',...f.args])).reportSourceStatus,'MATCH');
  return {progress,rows,html};
}

test('mixed assessments use the same row order in task CSV, runtime CSV and unified delivery', async t => {
  const f = await fixture(t,{rowCount:8});
  const categories = ['无需适配','可选适配','待分类','必须适配','范围外','必须适配','可选适配','待分类'];
  const outcomes = ['NO_CHANGE','DECISION_REQUIRED','EVIDENCE_GAP','DECISION_REQUIRED','OUT_OF_SCOPE','DECISION_REQUIRED','DECISION_REQUIRED','EVIDENCE_GAP'];
  const sourceBytes = await readFile(f.layout.rawCsv);
  f.draft.items = f.ids.map((id,index)=>({
    ...f.draft.items[0],rowIds:[id],category:categories[index],outcome:outcomes[index],reason:`第 ${index + 1} 行的完整评估`,
  }));
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  const order = [3,5,2,7,1,6,0,4], sourceRows = parseCsv(sourceBytes.toString('utf8')).rows;
  const locations = order.map(index=>sourceRows[index]['Code Location']);
  const written = await csv(['write',...f.args]);
  const taskRows = parseCsv(await readFile(written.output,'utf8')).rows;
  assert.deepEqual(taskRows.map(row=>row['Code Location']),locations);
  assert.deepEqual(taskRows.map(row=>row['处理说明']),order.map(index=>`第 ${index + 1} 行的完整评估`));

  const plan = runtimePlan();
  const source = createSource(sourceBytes,'app','all');
  const refs = source.rows.map(row=>({sourceId:'app',rowId:row.rowId}));
  plan.sources = [source];
  for (const items of [plan.routeMap.routes,plan.spec.points,plan.cases.cases[0].assertions]) for (const item of items) item.rowRefs = refs;
  plan.spec.classifications = [{category:'必须适配',rowRefs:refs}];
  const runDirectory = await freezeRun(path.join(f.root,'runtime'),plan,{packagesDirectory:path.join(f.root,'missing-packages'),mode:'AFTER_ONLY',scripts:{C1:caseSnapshot},
    device:{serial:'SERIAL',api:'26',kind:'emulator',instance:'fixture'},python:'python3',runId:'no-packages'});
  const runtime = await writeTaskRuntimeCsv({taskFile:f.task.taskFile,projectPath:f.project,runDirectory,sourceId:source.sourceId});
  const deviceCsv = parseCsv(await readFile(runtime.output,'utf8'));
  assert.equal(deviceCsv.headers.at(-1),'测试截图');
  assert.deepEqual(deviceCsv.rows.map(row=>row['Code Location']),locations);

  await renderReport({taskFile:f.task.taskFile,mode:'upgrade'});
  const {rows} = await assertUnified(f,order);
  assert.deepEqual(rows,deviceCsv.rows);
  assert.equal(rows[4]['评估结论'],'可选适配');
  assert.equal(rows[4]['处理结论'],'待决策');
  assert.deepEqual(await readFile(f.layout.rawCsv),sourceBytes);
});

test('评估待定在交付中使用新标签，在分组及校验回执中保留内部枚举', async t => {
  const f = await fixture(t, {rowCount:2});
  const next = '补齐动态 Toast 文本样本';
  f.draft.items = [{ ...f.draft.items[0], category:'待分类', outcome:'EVIDENCE_GAP', reason:'运行时输入尚未确认', next }];
  await writeFile(f.draftFile, JSON.stringify(f.draft));
  await csv(['import-assessment', ...f.args, '--group', f.groupId, '--input', f.draftFile]);
  f.plan = await proposal(f, []);
  assert.doesNotMatch(await readFile(f.plan, 'utf8'), /运行时输入尚未确认/);
  await renderReport({taskFile:f.task.taskFile, mode:'upgrade'});
  const {html, rows} = await assertUnified(f);
  assert.match(html, /评估待定 2 处/);
  assert.deepEqual(rows.map(row => [row['评估结论'], row['处理结论'], row['后续事项']]),
    [['评估待定', '待决策', next], ['评估待定', '待决策', next]]);
  const verify = await csv(['verify', ...f.args]);
  assert.deepEqual(verify.categoryCounts, {待分类:2});
  assert.deepEqual(verify.categoryOutcomeCounts, {待分类:{EVIDENCE_GAP:2}});
  assert.deepEqual((await json(f.groupFile)).rowResults.map(row=>row.category), ['待分类', '待分类']);
});

test('explicit no-implementation delivers spec, CSV and HTML from one source without touching project files',async t=>{
  const f=await unifiedFixture(t), source=path.join(f.project,'entry','src','A.ets'), config=path.join(f.project,'build-profile.json5');
  const before=await Promise.all([source,config,f.layout.rawCsv].map(file=>readFile(file)));
  const decision=path.join(f.root,'decline.json');
  await writeDecision(f,decision,{plan:f.plan,answer:'只看评估方案，全部不实施',source:'conversation:no-implementation',declinedItems:f.items.map(item=>item.id)});
  await csv(['record-decision',...f.args,'--input',decision]);
  await csv(['record-decision',...f.args,'--input',decision]);
  await f.render(); const {rows,html}=await assertUnified(f);
  assert.deepEqual(rows.map(row=>row['处理结论']),['未实施','未实施','无需适配']);
  assert.deepEqual(rows.map(row=>row['评估结论']),['必须适配','可选适配','无需适配']);
  assert.match(html,/明确不实施 2 处/); assert.match(html,/无需修复批准 1 处/);
  assert.match(await readFile(f.plan,'utf8'),/仅交付评估结果/); assert.match(html,/NOT_RUN/);
  assert.ok(html.includes(f.draft.changeSummary.proposal));
  assert.deepEqual(await Promise.all([source,config,f.layout.rawCsv].map(file=>readFile(file))),before);
  assert.equal((await csv(['validate',...f.args])).pendingCount,0);
  const verification=path.join(f.root,'unwanted-verification.json');
  await writeFile(verification,JSON.stringify({kind:'build',record:'missing-receipt.json',rowIds:[f.ids[0]]}));
  await assert.rejects(csv(['record-verification',...f.args,'--input',verification]),/不实施/);
});

test('record-versions registers version facts; validate lists versionPending until the records are complete',async t=>{
  const f=await unifiedFixture(t);
  const write=async value=>{const file=path.join(f.root,`versions-${Math.random().toString(36).slice(2)}.json`);await writeFile(file,JSON.stringify(value));return file;};
  await assert.rejects(csv(['record-versions',...f.args,'--input',await write({unknown:'x'})]),/字段不允许/);
  await assert.rejects(csv(['record-versions',...f.args,'--input',await write({target:'  '})]),/target 必须为非空字符串/);
  await assert.rejects(csv(['record-versions',...f.args,'--input',await write({})]),/至少登记一个字段/);
  // 第 3 步：评估阶段即可登记已核实字段；目标未确认时留待后续补记。
  await csv(['record-versions',...f.args,'--input',await write({oldTarget:'未配置（由 compatible 兜底）',compatible:'5.0.4(16)',oldCompatible:'5.0.4(16)'})]);
  assert.equal((await json(f.layout.progressPath)).versions.compatible,'5.0.4(16)');
  const mid=await csv(['validate',...f.args]);
  assert.deepEqual(mid.versionPending,['目标 target']);
  const decision=path.join(f.root,'decline.json');
  await writeDecision(f,decision,{plan:f.plan,answer:'本轮仅扫描评估，全部不实施',source:'conversation:round-4',declinedItems:f.items.map(item=>item.id)});
  await csv(['record-decision',...f.args,'--input',decision]);
  await f.render();
  const html=await readFile((await json(f.layout.progressPath)).delivery.report,'utf8');
  assert.match(html,/data-label="target升级">未配置（由 compatible 兜底） → 未知/);
  assert.match(html,/data-label="最低兼容版本">5\.0\.4\(16\)/);
  assert.equal((html.match(/配置记录待补齐/g)??[]).length,1);
  await csv(['record-versions',...f.args,'--input',await write({target:'26.0.0(26)',configurationImplementation:'仅扫描评估，配置保持原状'})]);
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  assert.deepEqual(view.versionPending,[]);
  assert.equal(view.reportData.configuration.implementation,'仅扫描评估，配置保持原状');
  assert.equal((await csv(['validate',...f.args])).versionPending,undefined);
});

test('部分换版只替换重叠行，原批准摘要和其他行继续有效',async t=>{
  const f=await unifiedFixture(t), file=path.join(f.root,'change.json');
  const first=await proposal(f,[{...f.items[0],id:'both',rowIds:f.ids.slice(0,2)}]);
  await writeDecision(f,file,{plan:first,answer:'两行暂不实施',source:'reply:1',declinedItems:['both']});
  await csv(['record-decision',...f.args,'--input',file]);
  const plan=await proposal(f,[{...f.items[0],id:'replace'}]);
  await writeDecision(f,file,{plan,answer:'第一行改为实施',source:'reply:2',approvedItemIds:['replace']});
  for (let n=0;n<2;n++) await csv(['record-approval',...f.args,'--input',file]);
  const view=await csv(['inspect','--spec',...f.args]);
  assert.deepEqual(view.decisions.declinedItems[0].rowIds,[f.ids[1]]);
  assert.deepEqual(view.recommendedTestScope.rowIds,[f.ids[0]]);
  assert.equal((await json(f.groupFile)).resolutionHistory.length,1);
});

test('多处调用共用一段配置时只展示一次实际差异，保留逐行结论', async t=>{
  const f=await unifiedFixture(t), decision=path.join(f.root,'decision.json');
  await writeDecision(f,decision,{plan:f.plan,answer:'批准配置适配',source:'reply:approval',approvedItemIds:f.items.map(item=>item.id)});
  await csv(['record-decision',...f.args,'--input',decision]);
  const file='entry/src/main/module.json5';
  const descriptions = [
    ':3-6：+ 新增条目 { "name": "ohos.arkui.UIMaterial.state", "value": "disable" }',
    ':4-7：+ {\n+ "name": "ohos.arkui.UIMaterial.state",\n+ "value": "disable"\n+ }',
  ];
  for (const [index,{id,rowIds}] of f.items.entries()) {
    const changes=[file+descriptions[index]];
    const input=await resolution(f,{rowIds,approvalId:id,outcome:'MODIFIED',changes,next:'待验证'});
    await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',input]);
  }
  await writeFile(path.join(f.layout.deliveryDirectory,'upgrade-changes.diff'),[
    'diff --git a/'+file+' b/'+file,'--- a/'+file,'+++ b/'+file,'@@ -1,4 +1,8 @@',
    ' {','   "metadata": [','+    {','+      "name": "ohos.arkui.UIMaterial.state",','+      "value": "disable"','+    }','   ]',' }',''
  ].join('\n'));
  await f.render();
  const {html,rows}=await assertUnified(f);
  assert.equal(rows.filter(row=>row['处理结论']==='已适配').length,2);
  const section=sectionBody(html,'changes-title');
  assert.match(section,/1 处配置改动/);
  const fold=element(section,'details',{class:'code-fold'});
  assert.ok(element(fold.body,'summary').text.includes(file));
  assert.equal((fold.body.match(/ohos\.arkui\.UIMaterial\.state/g) ?? []).length,1);
  assert.ok(texts(fold.body,'code').includes('&quot;value&quot;: &quot;disable&quot;'));
  assert.deepEqual(texts(fold.body,'span',{class:'ln'}), ['1','2','3','4','5','6','7','8']);
  assert.deepEqual(texts(fold.body,'span',{class:'mk'}), ['','','+','+','+','+','','']);
});

test('partial implementation, declined items and pending answers retain independent row states',async t=>{
  const f=await unifiedFixture(t), file=path.join(f.root,'mixed.json');
  await writeDecision(f,file,{plan:f.plan,answer:'修第一项，第二项不实施',source:'reply:mixed',approvedItemIds:['item-0'],declinedItems:['item-1']});
  const receiptFile = path.join(f.root, '决定回执.json');
  const decision = await csv(['record-decision',...f.args,'--input',file,'--receipt-output',receiptFile]);
  assert.deepEqual(await json(receiptFile), { ok: true, result: decision });
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:[f.ids[0]],approvalId:'item-0',outcome:'MODIFIED',changes:['本行显式修复'],reportSummary:'已按方案保留原体验',next:'待真实构建'})]);
  await f.render(); const {rows,html}=await assertUnified(f);
  assert.match(html,/已批准实施 1 处/); assert.match(html,/明确不实施 1 处/); assert.match(html,/无需修复批准 1 处/);
  assert.match(html,/必须适配 1 处/);
  assert.match(html,/可选适配 1 处/);
  // 条数写在「用户确认记录」章节说明里，内层标题仅供读屏与章节定位。
  const decisionPanel = sectionBody(html, 'decisions-title');
  assert.match(element(decisionPanel, 'span', { class: 'caption' }).text, /共 2 项$/);
  const card = sectionBody(html, 'key-decisions-title');
  assert.match(card,/item-0：修复调用 0[\s\S]*已实施 1 处[\s\S]*item-1：明确不实施[\s\S]*未实施 1 处/);
  assert.doesNotMatch(html,/reply:mixed|决定答复与来源/);
  assert.doesNotMatch(card,/明确选择是否保留旧体验|无需修复批准/);
  assert.match(sectionBody(html, 'changes-title'), /1 处代码改动[\s\S]*已按方案保留原体验/);
  assert.match(sectionBody(html, 'scan-title'), /待真实构建/);
  assert.doesNotMatch(sectionBody(html, 'follow-up-title'), /待真实构建/);
  assert.doesNotMatch(html, /本工程本次命中的评估与修复结果|各项可能重叠/);
  assert.deepEqual(rows.map(row=>row['处理结论']),['已适配','未实施','无需适配']);
  assert.equal(rows[0]['后续事项'],'待真实构建'); assert.equal(rows[1]['后续事项'],'');
  const g=await unifiedFixture(t), pending=path.join(g.root,'partial.json');
  await writeDecision(g,pending,{plan:g.plan,answer:'第一项不实施，第二项暂未决定',source:'reply:partial',declinedItems:['item-0']});
  await csv(['record-decision',...g.args,'--input',pending]); await g.render();
  const pendingReport=await assertUnified(g);
  assert.deepEqual(pendingReport.rows.map(row=>row['处理结论']),['未实施','待决策','无需适配']);
  assert.match(pendingReport.html,/待批准：1 处未取得明确批准/);
  const pendingCard = sectionBody(pendingReport.html, 'key-decisions-title');
  assert.match(pendingCard,/item-0：明确不实施[\s\S]*未实施 1 处/);
  assert.doesNotMatch(pendingCard,/item-1|待批准/);
});

test('相同变更与 rowId 在联合报告按工程核对用户答复', async t => {
  const f = await unifiedFixture(t);
  const g = await unifiedFixture(t, {task:f.task, projectName:'other'});
  assert.deepEqual(f.ids, g.ids);
  const item = { ...f.items[0], id:'approved-change', description:'修复 <样式> & 保留视觉' };
  const plan = await proposal(f, [item, f.items[1]], [{id:'sdk', description:'共享配置修改'}]);
  const answer = path.join(f.root, 'decision.json');
  await writeDecision(f, answer, {plan, answer:'同意', source:'reply:app', approvedItemIds:[item.id], approvedSharedItems:['sdk']});
  await csv(['record-decision', ...f.args, '--input', answer]);
  await csv(['record-decision', ...f.args, '--input', answer]);
  await f.render();
  const {html} = await assertUnified(f);
  const card = sectionBody(html, 'key-decisions-title');
  assert.match(element(sectionBody(html, 'decisions-title'), 'span', { class: 'caption' }).text, /共 2 项$/);
  assert.match(card, /修复 &lt;样式&gt; &amp; 保留视觉[\s\S]*共享配置修改/);
  assert.doesNotMatch(card, /other|item-1|reply:app/);
  assert.match(html, /已批准实施 1 处/);
  assert.equal((html.match(/可选适配 1 处/g) ?? []).length,2);
});

test('UTF-8 receipts carry 75 imported rows and 42 approved updates through delivery', async t => {
  const f = await fixture(t, { rowCount: 75 });
  const item = (rowIds, category, outcome) => ({ ...f.draft.items[0], rowIds, category, outcome });
  f.draft.items = [item(f.ids.slice(0,40), '可选适配', 'DECISION_REQUIRED'),
    item(f.ids.slice(40,42), '必须适配', 'DECISION_REQUIRED'),
    item(f.ids.slice(42,48), '无需适配', 'NO_CHANGE'),
    item(f.ids.slice(48), '范围外', 'OUT_OF_SCOPE')];
  f.draft.changeSummary = { before: '旧行为', after: '新行为', targetIsolation: 'target26' };
  await writeFile(f.draftFile, JSON.stringify(f.draft));
  const receipts = path.join(f.root, '中文 回执');
  const run = async (args, name) => {
    const output = path.join(receipts, name);
    const result = await csv([...args, '--receipt-output', output]);
    assert.deepEqual(await json(output), { ok: true, result });
    return result;
  };
  const imported = await run(['import-assessment', ...f.args, '--group', f.groupId, '--input', f.draftFile], '接收.json');
  assert.equal(imported.rowCount, 75);
  assert.equal(imported.categoryCounts['范围外'], 27);
  const items = ['optional', 'required'].map((id, index) => ({ id, groupId: f.groupId,
    rowIds: index ? f.ids.slice(40,42) : f.ids.slice(0,40), description: `获批方案 ${id}`,
    action: 'APPLY_APPROVED_CHANGE', assessmentSha256: imported.assessmentSha256 }));
  const plan = await proposal(f, items);
  const approvalFile = path.join(f.root, '批准.json');
  await writeDecision(f, approvalFile, { plan, answer: '批准两项', source: 'reply:42', approvedItemIds: items.map(item => item.id) });
  const approved = await run(['record-approval', ...f.args, '--input', approvalFile], '批准.json');
  assert.equal(approved.rowCount, 42);
  const progress = await json(f.layout.progressPath);
  assert.deepEqual(progress.decisions.repair.approvedItems.map(item => item.rowIds), items.map(item => item.rowIds));
  const updateFile = path.join(f.root, '更新.json');
  await writeFile(updateFile, JSON.stringify({ groupId: f.groupId, sourceSha256: f.draft.sourceSha256, groupSha256: imported.groupSha256,
    updates: items.map(item => ({ rowIds: item.rowIds, approvalId: item.id, outcome: 'MODIFIED', changes: ['实际获批修改'],
      next: '', resolution: { reason: '按批准实施', evidence: ['fixture diff'] } })) }));
  const updated = await run(['update-resolution', ...f.args, '--group', f.groupId, '--input', updateFile], '更新.json');
  assert.equal(updated.updatedRows, 42);
  await reportCli(['render', '--task', f.task.taskFile, '--mode', 'upgrade']);
  const verified = await run(['verify', ...f.args], '交付.json');
  assert.equal(verified.reportSourceStatus, 'MATCH');
  assert.deepEqual(verified.categoryOutcomeCounts, { 可选适配: { MODIFIED: 40 }, 必须适配: { MODIFIED: 2 }, 无需适配: { NO_CHANGE: 6, OUT_OF_SCOPE: 27 } });
});

test('receipt preflight protects existing evidence and a post-commit collision preserves both results', async t => {
  const f = await fixture(t), args = ['import-assessment', ...f.args, '--group', f.groupId, '--input', f.draftFile];
  const before = await readFile(f.groupFile);
  await assert.rejects(csv([...args,'--child-session-id','bad-id']),/子会话 ID/);
  const register = id => [...args,'--child-session-id',id];
  const alias = path.join(f.root, '分组别名');
  await symlink(path.dirname(f.groupFile), alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const existing of [f.task.taskFile, f.draftFile, f.layout.rawCsv, path.join(alias, path.basename(f.groupFile))]) {
    const bytes = await readFile(existing);
    await assert.rejects(csv([...register('ses_skipped'), '--receipt-output', existing]), /回执输出已存在/);
    assert.deepEqual(await readFile(existing), bytes);
  }
  assert.deepEqual(await readFile(f.groupFile), before);
  assert.equal((await json(f.task.taskFile)).openCodeChildSessionId,undefined);
  const output = path.join(f.root, '回执.json');
  await assert.rejects(withReceiptOutput('import-assessment', output, async () => {
    const result = await csv(register('ses_first'));
    await writeFile(output, '其他写入者的数据');
    return result;
  }), error => {
    assert.equal(error.code, 'RECEIPT_WRITE_FAILED');
    assert.equal(error.details.committed, true);
    assert.equal(error.details.result.rowCount, 116);
    assert.match(error.message, /先回读分组或进度/);
    return true;
  });
  assert.equal(await readFile(output, 'utf8'), '其他写入者的数据');
  assert.ok((await json(f.groupFile)).assessmentSource);
  assert.equal((await json(f.task.taskFile)).openCodeChildSessionId,'ses_first');
  assert.equal((await csv(register('ses_other'))).usageSource,'openCodeChildSessionId');
  assert.equal((await json(f.task.taskFile)).openCodeChildSessionId,'ses_first');
});

test('approval IDs reject ambiguous, unknown, duplicate, conflicting and stale selections', async t => {
  const f = await unifiedFixture(t), input = path.join(f.root, '批准选择.json');
  const {proposalSha256} = await inspectSpec(f);
  const submit = async selection => {
    await writeFile(input, JSON.stringify({ plan: f.plan, proposalSha256, answer: '实际答复', source: 'reply:ids', ...selection }));
    return csv(['record-decision', ...f.args, '--input', input]);
  };
  const before = await readFile(f.layout.progressPath);
  await assert.rejects(submit({ approvedItemIds: [] }), /空集合/);
  await assert.rejects(submit({ approvedItemIds: ['item-0'], approvedItems: [] }), /二选一/);
  await assert.rejects(submit({ approvedItemIds: ['未知'] }), /未知行方案项/);
  await assert.rejects(submit({ approvedItemIds: ['item-0', 'item-0'] }), /重复/);
  await assert.rejects(submit({ approvedItemIds: ['item-0'], declinedItems: ['item-0'] }), /重复/);
  assert.deepEqual(await readFile(f.layout.progressPath), before);
  await submit({ declinedItems: ['item-0'] });
  await assert.rejects(submit({ approvedItemIds: ['item-0'] }), /相反决定/);
  await reassess(f, draft => { draft.items[1].reason = '新证据改变评估依据'; });
  await assert.rejects(inspectSpec(f), /原始评估已更新/);
  await assert.rejects(submit({ approvedItemIds: ['item-1'] }), /当前原始评估来源/);
});

test('analysis-only and zero-row tasks generate pure assessment specs without invented modifications',async t=>{
  for (const rowCount of [3,0]) {
    const f=await unifiedFixture(t,{allNoChange:true,rowCount});
    assert.match(await readFile(f.plan,'utf8'),/仅交付评估结果/);
    await f.render(); assert.equal((await assertUnified(f)).rows.length,rowCount);
  }
});

test('测试建议只对应已实施改动，补充、换版和评估过期均不污染规格', async t=>{
  const f = await unifiedFixture(t);
  const source = path.join(f.root,'review-input.json');
  const input = path.join(f.root,'review-answer.json');
  const note = 'API 26 手机打开支付确认框，检查 <文字> & 按钮可读。';
  const other = 'API 26 手机拒绝登录，检查提示时长。';
  const shared = {id:'switch',title:'应用级开关',description:'关闭系统材质并保留 client_id。',acceptance:'回读元数据开关。'};
  const [first,second] = f.items.map((item,i)=>({...item,decisionScope:i?'登录提示':'支付弹窗',
    impact:'背景改变',expected:'文字可读',testSuggestions:[i?other:note],requiresSharedItems:[shared.id]}));
  second.alternative={id:'accept',action:'ACCEPT_NEW_BEHAVIOR',description:'允许新外观',expected:'提示清晰',
    testSuggestions:['登录提示使用新材质时文字完整。']};
  const propose = async (items,name,config=shared)=>{
    const plan=path.join(f.layout.deliveryDirectory,name);
    await writeFile(source,JSON.stringify({summary:'调整支付弹窗和登录提示。',constraints:'登录提示在所有页面可见。',
      acceptance:'完整构建成功。',items,sharedItems:[config]}));
    return csv(['prepare-spec',...f.args,'--input',source,'--output',plan]);
  };
  for (const invalid of [[], '建议', [' '], ['## 标题'], [123]]) {
    await assert.rejects(propose([{...first,testSuggestions:invalid}],'bad.md'),/testSuggestions/);
  }
  const shown = await propose([first,second],'shared.md');
  assert.match(shown.decisionSummary,/### 3\.1 应用级开关/);
  assert.equal(shown.decisionSummary.split(shared.description).length,2);
  assert.deepEqual(shown.decisionOptions.items[0].recommended.testSuggestions,[note]);
  const followUp = async () => {
    await f.render();
    return sectionBody((await assertUnified(f)).html, 'follow-up-title');
  };
  assert.match(await followUp(),/测试建议 · 0 条/);
  await writeDecision(f,input,{plan:shown.output,answer:'支付与开关',source:'reply:pay',
    approvedItemIds:[first.id],approvedSharedItems:[shared.id]});
  await csv(['record-approval',...f.args,'--input',input]);
  const partial = await inspectSpec(f);
  const baseline = await readFile(shown.output,'utf8');
  const snapshot = await readFile(partial.decisions.approvedItems[0].plan);
  assert.match(baseline,/### 3\.1 应用级开关[\s\S]*见 3\.1/);
  assert.doesNotMatch(baseline,/登录|待确认|已批准|未实施|推荐做法/);
  assert.match(baseline,/### 5\.1 支付弹窗（对应 3\.2）/);
  assert.ok(baseline.includes(note));
  assert.ok(!baseline.split('## 5')[0].includes(note));
  assert.ok(partial.decisionSummary.includes(other));
  assert.ok(!partial.decisionSummary.includes(note));
  assert.equal(partial.decisionOptions.sharedItems.length,0);
  assert.doesNotMatch(await followUp(), /按钮可读/);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{
    rowIds:first.rowIds,approvalId:first.id,outcome:'MODIFIED',changes:['修改支付弹窗'],reportSummary:'保持文字可读'})]);
  const html = await followUp();
  assert.match(html,/测试建议 · 1 条/);
  assert.match(html,/&lt;文字&gt; &amp; 按钮可读/);
  assert.doesNotMatch(html,/检查提示时长|登录提示使用新材质/);
  const progress = await json(f.layout.progressPath);
  progress.testSuggestions = ['  '+note+'  ','补充检查低版本主题。'];
  await writeFile(f.layout.progressPath,JSON.stringify(progress));
  await assert.rejects(csv(['verify',...f.args]),/测试建议已变化/);
  const merged = await followUp();
  assert.match(merged,/测试建议 · 1 条/);
  assert.doesNotMatch(merged,/补充检查低版本主题/);
  assert.equal(merged.split('&lt;文字&gt; &amp; 按钮可读').length,2);
  assert.equal(await readFile(shown.output,'utf8'),baseline);
  assert.deepEqual(await readFile(partial.decisions.approvedItems[0].plan),snapshot);
  const updated = await json(f.layout.progressPath);
  delete updated.testSuggestions;
  await writeFile(f.layout.progressPath,JSON.stringify(updated));
  const replacement = {...first,id:'payment-v2',testSuggestions:['改版后验证支付页面。']};
  await assert.rejects(propose([{...replacement,id:first.id},second],'reuse.md'),/新的方案 ID/);
  const next = await propose([replacement,second],'replacement.md');
  await writeDecision(f,input,{plan:next.output,answer:'只改支付，登录沿用新材质',source:'reply:changed',
    approvedItemIds:[replacement.id,second.alternative.id]});
  await csv(['record-approval',...f.args,'--input',input]);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{
    rowIds:replacement.rowIds,approvalId:replacement.id,outcome:'MODIFIED',changes:['改版后修改支付弹窗'],reportSummary:'保持文字可读'})]);
  const revised = await followUp();
  assert.match(revised,/改版后验证支付页面/);
  assert.doesNotMatch(revised,/登录提示使用新材质|按钮可读|检查提示时长/);
  await reassess(f,draft=>{draft.items[0].reason='新证据需重新判断';});
  assert.doesNotMatch(await followUp(),/改版后验证支付页面|登录提示使用新材质/);
});

test('测试建议读取工程进度，不改变同源逐行结果与待办统计，变化后要求重新发布',async t=>{
  for (const rowCount of [3,0]) {
    const f=await unifiedFixture(t,{allNoChange:true,rowCount});
    const initial=await json(f.layout.progressPath);
    initial.versions={oldTarget:'20',target:'26',compatible:'20'};
    initial.configurationImplementation='已回读工程配置';
    await writeFile(f.layout.progressPath,JSON.stringify(initial));
    await f.render();
    const first=await assertUnified(f), before=await csv(['validate',...f.args]);
    assert.doesNotMatch(element(first.html, 'header', {class:'hero'}).text, /API 影响评估已完成/);
    assert.equal(labeledRows(sectionBody(first.html, 'projects-title'))[0]['编译构建'], '未执行');
    assert.doesNotMatch(first.html,/未执行编译构建：没有登记构建回执/);
    assert.match(first.html,/测试建议 · 0 条/);
    const progress=await json(f.layout.progressPath);
    progress.testSuggestions=['搜索页：在phone API 20以上切换搜索态与非搜索态，截图确认 <阴影> & 文本完整'];
    await writeFile(f.layout.progressPath,JSON.stringify(progress));
    await assert.rejects(csv(['verify',...f.args]),/测试建议已变化/);
    await f.render();
    const second=await assertUnified(f), after=await csv(['validate',...f.args]);
    assert.deepEqual(second.rows,first.rows);
    for (const key of ['pendingCount','unresolvedCount','nextCount','reviewCount']) assert.equal(after[key],before[key]);
    assert.equal(after.pendingCount,0);
    assert.doesNotMatch(second.html,/搜索页：在phone API 20以上|&lt;阴影&gt; &amp; 文本完整/);
    assert.equal(labeledRows(sectionBody(second.html, 'projects-title'))[0]['编译构建'], '未执行');
    assert.equal(second.progress.delivery.reportStatus,'DELIVERED');
    assert.deepEqual(second.progress.testSuggestions,progress.testSuggestions);
  }
});

test('拒绝环境下载在交付报告保留未运行原因，不影响已有构建或逐行处理结论', async t => {
  const f=await unifiedFixture(t,{allNoChange:true}), directory=path.join(f.layout.evidenceDirectory,'fixture-build');
  await mkdir(directory,{recursive:true});
  const stage={status:'SUCCEEDED',exitCode:0,stdout:'stdout.log',stderr:'stderr.log'};
  for (const name of ['stdout.log','stderr.log']) await writeFile(path.join(directory,name),'fixture complete log');
  const receipt=path.join(directory,'receipt.json');
  await writeFile(receipt,JSON.stringify({status:'BUILD_SUCCEEDED',install:stage,build:stage}));
  const input=path.join(f.root,'verification.json');
  await writeFile(input,JSON.stringify({kind:'build',record:receipt,rowIds:f.ids,name:'编译构建'}));
  await csv(['record-verification',...f.args,'--input',input]); await f.render();
  const before=await assertUnified(f), progress=await json(f.layout.progressPath);
  const groupBefore=await readFile(f.groupFile);
  progress.decisions.runtime={mode:'COMPARE',scope:f.ids,environment:{status:'SKIPPED',canVerify:false,
    reason:'用户目录没有匹配的环境',warning:'无法进行前后对比验证，本次跳过设备验证，其他已授权流程继续',
    downloadConsent:{approved:false,answer:'不下载，继续适配',source:'conversation:download-refused'}}};
  progress.verification ??= {};
  progress.verification.runtime='NOT_RUN';
  await writeFile(f.layout.progressPath,JSON.stringify(progress));
  await f.render();
  const after=await assertUnified(f);
  assert.match(sectionBody(after.html, 'verification-title'), /构建结果[\s\S]*通过/);
  assert.match(after.html,/设备验证（环境下载已拒绝）：NOT_RUN/);
  assert.match(after.html,/无法进行前后对比验证/); assert.match(after.html,/conversation:download-refused/);
  assert.deepEqual(after.rows,before.rows); assert.deepEqual(await readFile(f.groupFile),groupBefore);
  assert.equal(after.progress.decisions.runtime.mode,'COMPARE');
  assert.equal(after.progress.verification.runtime,'NOT_RUN');
  assert.equal(after.progress.delivery.reportStatus,before.progress.delivery.reportStatus);
  assert.equal((await csv(['validate',...f.args])).pendingCount,0);
  const changed = await json(f.layout.progressPath);
  changed.decisions.runtime.mode='AFTER_ONLY';
  await writeFile(f.layout.progressPath,JSON.stringify(changed));
  await f.render();
  const single = await assertUnified(f);
  assert.doesNotMatch(single.html,/设备验证（环境下载已拒绝）/);
  assert.match(sectionBody(single.html, 'verification-title'), /构建结果[\s\S]*通过/); assert.deepEqual(single.rows,before.rows);
});

test('a single verification reference feeds CSV and HTML and changed evidence cannot retain PASS',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), directory=path.join(f.layout.evidenceDirectory,'fixture-build');
  await mkdir(directory,{recursive:true});
  const stage={status:'SUCCEEDED',exitCode:0,stdout:'stdout.log',stderr:'stderr.log'};
  for (const name of ['stdout.log','stderr.log']) await writeFile(path.join(directory,name),'fixture complete log');
  const receipt=path.join(directory,'receipt.json'); await writeFile(receipt,JSON.stringify({status:'BUILD_SUCCEEDED',install:stage,build:stage}));
  const input=path.join(f.root,'verification.json'); await writeFile(input,JSON.stringify({kind:'build',record:receipt,rowIds:f.ids,name:'编译构建',details:'fixture真实回执读取'}));
  const groupBefore=await readFile(f.groupFile);
  await csv(['record-verification',...f.args,'--input',input]); await f.render();
  const first=await assertUnified(f); assert.ok(first.rows.every(row=>row['处理说明'].includes('编译构建 PASS')));
  assert.deepEqual(labeledRows(sectionBody(first.html, 'verification-title')).filter(row => row['阶段']).map(row => row['阶段']), ['修改后']);
  assert.match(sectionBody(first.html, 'verification-title'), /构建结果[\s\S]*通过/); assert.deepEqual(await readFile(f.groupFile),groupBefore);
  await writeFile(receipt,JSON.stringify({status:'BUILD_FAILED',install:stage,build:{...stage,exitCode:2,status:'FAILED'}}));
  await assert.rejects(csv(['verify',...f.args]),/变化|来源|不一致/);
  await f.render(); const second=await assertUnified(f);
  assert.match(sectionBody(second.html, 'verification-title'), /未验证[\s\S]*验证证据已变化/);
  assert.ok(second.rows.every(row=>!row['处理说明'].includes('编译构建 PASS')));
  const remaining = sectionBody(second.html, 'scan-title');
  assert.match(remaining,/验证证据缺失或变化，需补齐/);
  for (const [index, id] of f.ids.entries()) {
    assert.ok(remaining.includes(`href="#scan-row-0-${index + 1}"`));
    assert.ok(!remaining.replace(/ data-row-id="[^"]+"/g, '').includes(id));
  }
  // Keep the assessment immutable: configuration is also part of the recorded verification inputs.
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}],app:{products:[]}}');
  await csv(['record-verification',...f.args,'--input',input]);
  await f.render(); const failed=await assertUnified(f);
  assert.match(sectionBody(failed.html, 'verification-title'), /构建结果[\s\S]*失败/);
  assert.match(sectionBody(failed.html, 'scan-title'), /build 验证未通过或证据不足/);
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}]}');
  await f.render(); const stale=await assertUnified(f);
  assert.match(sectionBody(stale.html, 'verification-title'), /构建结果[\s\S]*证据过期/);
  assert.match(sectionBody(stale.html, 'scan-title'), /build 验证已过期，需重新执行/);
  const summary = await csv(['validate', ...f.args, '--summary']);
  assert.deepEqual(summary.verification, [{ kind: 'build', phase: 'final', status: 'STALE', record: receipt,
    changedInputs: [await realpath(path.join(f.project, 'build-profile.json5'))] }]);
});

function unanalysedLogs(html) {
  const verification = sectionBody(html, 'verification-title');
  assert.equal(elements(verification, 'td', { 'data-label': '解决方案' }).length, 0);
  const folds = elements(verification, 'details');
  const lines = folds.find(fold => texts(fold.body, 'summary')[0] === '其余日志行 · 2 条');
  const files = folds.find(fold => texts(fold.body, 'summary')[0] === '完整日志文件');
  assert.ok(lines?.attrs.open && files && !files.attrs.open);
  assert.ok(elements(files.body, 'a').some(link => link.text === 'receipt.json' && link.attrs.href.endsWith('receipt.json')));
  return lines;
}

test('跳过依赖下载直接编译进报告，依赖相关编译错误单独归组',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), directory=path.join(f.layout.evidenceDirectory,'skip-install-build');
  await mkdir(directory,{recursive:true});
  await writeFile(path.join(directory,'build.stdout.log'),'hvigor complete');
  await writeFile(path.join(directory,'build.stderr.log'),'');
  const receipt=path.join(directory,'receipt.json');
  await writeFile(receipt,JSON.stringify({status:'BUILD_SUCCEEDED',install:{status:'SKIPPED',reason:'用户选择跳过依赖下载，直接使用现有依赖编译'},
    installSkipped:true,installFailed:false,build:{status:'SUCCEEDED',exitCode:0,stdout:'build.stdout.log',stderr:'build.stderr.log'}}));
  const input=path.join(f.root,'skip-install.json');
  await writeFile(input,JSON.stringify({kind:'build',record:receipt,rowIds:f.ids,name:'编译构建',details:'用户跳过依赖下载后直接编译'}));
  await csv(['record-verification',...f.args,'--input',input]); await f.render();
  const skipped=await assertUnified(f);
  assert.match(sectionBody(skipped.html, 'verification-title'), /构建结果[\s\S]*通过/);
  assert.match(skipped.html,/<p>用户跳过依赖下载后直接编译<\/p>/);
  assert.match(skipped.html,/<details><summary>完整日志文件<\/summary>[\s\S]*skip-install-build\/receipt\.json/);
  assert.match(skipped.html,/依赖下载已跳过（用户决定）：构建在现有依赖状态下执行/);
  assert.doesNotMatch(skipped.html,/构建问题 ·/);
  assert.match(sectionBody(skipped.html, 'verification-title'),/通过[\s\S]*依赖下载已跳过/);
  assert.equal(labeledRows(sectionBody(skipped.html, 'projects-title'))[0]['编译构建'], '已通过依赖下载已跳过');

  const failedDirectory=path.join(f.layout.evidenceDirectory,'skip-install-failed');
  await mkdir(failedDirectory,{recursive:true});
  await writeFile(path.join(failedDirectory,'build.stdout.log'),'ERROR: Cannot find module "@ohos/lib" from oh_modules');
  await writeFile(path.join(failedDirectory,'build.stderr.log'),'ERROR: Page imported symbol not found');
  const failedReceipt=path.join(failedDirectory,'receipt.json');
  await writeFile(failedReceipt,JSON.stringify({status:'BUILD_FAILED',install:{status:'SKIPPED',reason:'用户选择跳过依赖下载'},
    installSkipped:true,installFailed:false,build:{status:'FAILED',exitCode:2,stdout:'build.stdout.log',stderr:'build.stderr.log'}}));
  await writeFile(input,JSON.stringify({kind:'build',record:failedReceipt,rowIds:f.ids,name:'编译构建',details:'跳过下载后编译失败'}));
  await csv(['record-verification',...f.args,'--input',input]); await f.render();
  const failed=await assertUnified(f);
  assert.match(sectionBody(failed.html, 'verification-title'), /构建结果[\s\S]*失败/);
  // 没有带文件位置的报错：不出表格，标题点明未定位到文件，日志行默认展开，日志文件链接折叠。
  assert.match(failed.html,/<p>跳过下载后编译失败<\/p>/);
  assert.match(failed.html,/构建问题 · 2 行日志（未定位到文件）/);
  const logs = unanalysedLogs(failed.html);
  assert.match(logs.text, /依赖下载相关 · 1 条\s*\[build · stdout · L1\] ERROR: Cannot find module &quot;@ohos\/lib&quot; from oh_modules/);
  assert.match(logs.text, /其他构建问题 · 1 条\s*\[build · stderr · L1\] ERROR: Page imported symbol not found/);
  assert.match(sectionBody(failed.html, 'verification-title'),/失败[\s\S]*依赖下载已跳过/);
  assert.equal(labeledRows(sectionBody(failed.html, 'projects-title'))[0]['编译构建'], '失败依赖下载已跳过');
});

test('旧任务缺少前置选择时保留原构建证据要求与真实答复',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true});
  const initial=await json(f.layout.progressPath);
  delete initial.decisions.baselineBuild;
  initial.versions={oldTarget:'20',target:'26',compatible:'20'}; initial.configurationImplementation='未修改，保持原配置';
  await writeFile(f.layout.progressPath,JSON.stringify(initial));
  await f.render();
  const unbuilt=await assertUnified(f);
  assert.doesNotMatch(element(unbuilt.html, 'header', {class:'hero'}).body,/hero-status/);
  assert.doesNotMatch(sectionBody(unbuilt.html,'follow-up-title'),/遗留事项/);
  assert.match(sectionBody(unbuilt.html,'verification-title'),/未执行编译构建：没有登记构建回执，不表示编译通过/);
  assert.equal(unbuilt.progress.delivery.reportStatus,'DELIVERED_WITH_GAPS');
  // 工程级缺口不进逐行结论；progress.verification 由模型维护，工具不改写。
  assert.ok(unbuilt.rows.every(row=>!row['后续事项']));
  assert.equal((await json(f.layout.progressPath)).verification, undefined);
  assert.deepEqual((await csv(['verify',...f.args])).gaps,[compileNotRunGap]);

  // 用户明确要求不构建时，模型把实际答复登记在 decisions.runtime.answer，缺口带上该答复。
  const decided=await json(f.layout.progressPath);
  decided.decisions.runtime={mode:'不构建',answer:'用户要求本轮不构建',scope:[]};
  await writeFile(f.layout.progressPath,JSON.stringify(decided)); await f.render();
  const withReason=await assertUnified(f);
  assert.match(sectionBody(withReason.html,'verification-title'),/未执行编译构建：没有登记构建回执，不表示编译通过；验证安排答复：用户要求本轮不构建/);

  const directory=path.join(f.layout.evidenceDirectory,'built');
  await mkdir(directory,{recursive:true});
  const stage={status:'SUCCEEDED',exitCode:0,stdout:'stdout.log',stderr:'stderr.log'};
  await writeFile(path.join(directory,'stdout.log'),'BUILD SUCCESSFUL'); await writeFile(path.join(directory,'stderr.log'),'');
  const receipt=path.join(directory,'receipt.json');
  await writeFile(receipt,JSON.stringify({status:'BUILD_SUCCEEDED',install:stage,build:stage}));
  const input=path.join(f.root,'built.json');
  await writeFile(input,JSON.stringify({kind:'build',record:receipt,rowIds:[],name:'基线构建（适配前）',details:'适配前基线'}));
  assert.equal((await csv(['record-verification',...f.args,'--input',input])).status,'PASS');
  await f.render();
  const built=await assertUnified(f);
  assert.deepEqual(labeledRows(sectionBody(built.html, 'verification-title')).filter(row => row['阶段']).map(row => row['阶段']), ['适配前']);
  assert.doesNotMatch(built.html,/未执行编译构建/);
  assert.doesNotMatch(built.html,/逐行结果已整理/);
  assert.equal(built.progress.delivery.reportStatus,'DELIVERED');
  assert.deepEqual((await csv(['verify',...f.args])).gaps,[]);
});

test('仅扫描评估时不列构建阶段，只有明确的跳过答复进入用户确认记录', async t => {
  const f = await unifiedFixture(t, { allNoChange: true, rowCount: 0 });
  for (const decision of [
    {},
    { asked: true },
    { asked: true, answer: '直接扫描并评估', source: '宿主提问' },
    { answer: '不用编译原工程', source: '任务请求' },
  ]) {
    const progress = await json(f.layout.progressPath);
    progress.decisions.baselineBuild = { action: 'SKIP', ...decision };
    await writeFile(f.layout.progressPath, JSON.stringify(progress));
    await f.render();
    const { html } = await assertUnified(f);
    const choices = labeledRows(sectionBody(html, 'decisions-title')).filter(row => row['决定事项']?.includes('基线构建'));
    assert.deepEqual(choices.map(row => row['确认的选择']), decision.answer ? [decision.answer] : []);
    const verification = sectionBody(html, 'verification-title');
    assert.match(verification, /仅进行评估，未执行编译构建/);
    assert.doesNotMatch(verification, /构建结果|适配前编译/);
    assert.equal(labeledRows(sectionBody(html, 'projects-title'))[0]['编译构建'], '未执行');
  }
});

test('选做前置构建按阶段核对，只有配置修改的工程保留两份回执', async t => {
  const f = await unifiedFixture(t, { allNoChange: true, rowCount: 0 });
  const progress = await json(f.layout.progressPath);
  assert.equal(progress.decisions.baselineBuild.action, 'SKIP');
  progress.versions = {oldTarget:'20', target:'26', compatible:'20'};
  progress.decisions.baselineBuild = {action:'RUN', answer:'不改代码也要编译', log:{
    source:'开发者提供的构建日志', time:'2026-11-25 09:35', summary:'Utils.ets:7 缺少接口成员 <requestSync>'}};
  await writeFile(f.layout.progressPath, JSON.stringify(progress));
  await f.render();
  const pending = await assertUnified(f);
  assert.match(pending.html, /已要求适配前构建，缺少基线构建回执/);
  const before = labeledRows(sectionBody(pending.html, 'verification-title')).find(row => row['阶段'] === '适配前');
  assert.equal(before['配置 target'], '20');
  assert.equal(before['构建结果'], '未验证');
  assert.match(pending.html, /2026-11-25 09:35 · 开发者提供的构建日志 · Utils.ets:7 缺少接口成员 &lt;requestSync&gt;/);
  const input = path.join(f.root, 'input.json');
  async function record(phase) {
    const directory = path.join(f.layout.evidenceDirectory, phase);
    await mkdir(directory, {recursive:true});
    const stage = {status:'SUCCEEDED', exitCode:0, stdout:'stdout.log', stderr:'stderr.log'};
    await writeFile(path.join(directory,'stdout.log'),'SUCCESS'); await writeFile(path.join(directory,'stderr.log'),'');
    const receipt = path.join(directory, 'receipt.json');
    await writeFile(receipt, JSON.stringify({status:'BUILD_SUCCEEDED', install:stage, build:stage}));
    await writeFile(input, JSON.stringify({kind:'build', phase, rowIds:[], record:receipt}));
    await csv(['record-verification', ...f.args, '--input', input]);
  }
  await record('baseline');
  const baseline = await json(input);
  await writeFile(input, JSON.stringify({ ...baseline, phase: 'final' }));
  await assert.rejects(csv(['record-verification', ...f.args, '--input', input]), /各自的真实回执/);
  await writeFile(input, JSON.stringify({buildInputsChanged:true, configurationImplementation:'已升级 target'}));
  await csv(['record-versions', ...f.args, '--input', input]);
  await f.render();
  assert.deepEqual((await csv(['verify', ...f.args])).gaps, ['源码或配置已修改，缺少修改后完整构建回执']);
  await record('final');
  await f.render();
  const complete = await assertUnified(f);
  assert.deepEqual(labeledRows(sectionBody(complete.html, 'verification-title')).filter(row => row['阶段']).map(row => row['阶段']), ['适配前', '修改后']);
  assert.deepEqual((await csv(['verify', ...f.args])).gaps, []);
  assert.deepEqual((await json(f.layout.progressPath)).verificationSources.map(ref => ref.phase), ['baseline','final']);
});

test('构建问题提取把多行报错的续行一并带回，到空行、新日志条目或下一条命中行为止',async()=>{
  // 取自真实 ArkTS 报错：缺失成员与 At File 位置写在 Error Message 的下一行。
  const log=[
    '> hvigor Finished :entry:default@PreBuild... after 49 ms',
    '> hvigor ERROR: Failed :entry:default@CompileArkTS...',
    'Error Message: Class \'import("/p/pages/Utils").HttpRequest\' incorrectly implements interface \'HttpRequest\'.',
    '  Type \'HttpRequest\' is missing the following properties from type \'HttpRequest\': requestSync, enableAutoCookie At File: /p/pages/Utils.ets:7:14',
    '',
    'COMPILE RESULT:FAIL {ERROR:2}',
    '> hvigor ERROR: BUILD FAILED in 274 ms',
    '  At File: /p/Other.ets:1:1',
    '[2026-11-25T09:35:40.632] [DEBUG] debug-file - hvigor build process will be closed.',
    'Finished ::SignApp... after 1 ms'].join('\n');
  const problems=extractBuildProblems([{name:'build',stream:'stdout',stage:{status:'FAILED'},bytes:Buffer.from(`\x1b[31m${log}\x1b[0m`)}]);
  assert.deepEqual(problems.map(({line,text,continuation})=>[line,text,continuation]),[
    [2,'> hvigor ERROR: Failed :entry:default@CompileArkTS...',undefined],
    [3,'Error Message: Class \'import("/p/pages/Utils").HttpRequest\' incorrectly implements interface \'HttpRequest\'.',
      ["Type 'HttpRequest' is missing the following properties from type 'HttpRequest': requestSync, enableAutoCookie At File: /p/pages/Utils.ets:7:14"]],
    [6,'COMPILE RESULT:FAIL {ERROR:2}',undefined],
    [7,'> hvigor ERROR: BUILD FAILED in 274 ms',['At File: /p/Other.ets:1:1']],
  ]);
  assert.ok(problems.every(problem=>!problem.dependency));
  // Hvigor 失败摘要（真实样本）：分隔线与小标题不是报错内容，不作为续行带入。
  const summary=[
    'FAILURE: Build completed with 1 failure.',
    '',
    '1: Task failed with an exception.',
    '-----------',
    '* What went wrong:',
    "Execution failed for task 'default@CompileArkTS'.",
    '  > Compilation error. See log for more details'].join('\n');
  const brief=extractBuildProblems([{name:'build',stream:'stdout',stage:{status:'FAILED'},bytes:Buffer.from(summary)}]);
  assert.deepEqual(brief.map(({line,text,continuation})=>[line,text,continuation]),[
    [3,'1: Task failed with an exception.',undefined],
    [6,"Execution failed for task 'default@CompileArkTS'.",undefined],
    [7,'> Compilation error. See log for more details',undefined]]);
  // 续行数量有上限，长堆栈不会淹没报告。
  const padded=['ERROR: first',...Array.from({length:9},(_,index)=>`  detail ${index + 1}`),'ERROR: second'].join('\n');
  const [capped]=extractBuildProblems([{name:'build',stream:'stderr',stage:{status:'FAILED'},bytes:Buffer.from(padded)}]);
  assert.equal(capped.continuation.length,6);
});

test('构建报错的位置从日志行或续行里提取，绝对路径转成工程相对，噪音行不误判',async()=>{
  const root='/Users/gimme/Documents/workspace/MyApplication';
  const locate=(text,continuation=[])=>locateBuildProblems([{stage:'build',stream:'stderr',line:1,text,continuation}],root)[0];
  // 真实 ArkTS 样本：位置写在 Error Message 的下一行；import("…/Utils") 里的路径不带扩展名，不会被当成位置。
  const at=locate('Error Message: Class \'import("/Users/gimme/Documents/workspace/MyApplication/entry/src/main/ets/pages/Utils").HttpRequest\' incorrectly implements interface \'import("/Applications/DevEco-Studio.app/Contents/sdk/default/openharmony/ets/api/@ohos.net.http").default.HttpRequest\'.',
    ["Type 'HttpRequest' is missing the following properties from type 'HttpRequest': requestSync, enableAutoCookie At File: /Users/gimme/Documents/workspace/MyApplication/entry/src/main/ets/pages/Utils.ets:7:14"]);
  assert.deepEqual([at.location.file,at.location.line,at.location.column],['entry/src/main/ets/pages/Utils.ets',7,14]);
  assert.equal(buildProblemKey(at),'entry/src/main/ets/pages/Utils.ets:7:14');
  assert.deepEqual(locate('ERROR: Failed to compile entry/src/A.ets:19:7').location,{file:'entry/src/A.ets',line:19,column:7,platform:process.platform});
  assert.equal(locate('ERROR at /Applications/DevEco-Studio.app/Contents/sdk/default/openharmony/ets/api/@ohos.net.http.d.ts:40:2').location.file,
    '/Applications/DevEco-Studio.app/Contents/sdk/default/openharmony/ets/api/@ohos.net.http.d.ts');
  // Windows 路径按形态识别平台，不依赖运行机器；工程外的保留绝对路径，绑定键不区分大小写。
  const win=locate('At File: C:\\Users\\张三\\proj\\entry\\Index.ets:12:3').location;
  assert.deepEqual([win.file,win.line,win.column,win.platform],['C:/Users/张三/proj/entry/Index.ets',12,3,'win32']);
  assert.equal(buildProblemKey({location:win}),'c:/users/张三/proj/entry/index.ets:12:3');
  assert.deepEqual(locate('C:\\proj\\native\\a.cpp(12,5): error C2065').location,{file:'C:/proj/native/a.cpp',line:12,column:5,platform:'win32'});
  for (const noise of ['> hvigor ERROR: BUILD FAILED in 2 s 634 ms [2026-11-25T09:35:40.622] COMPILE RESULT:FAIL {ERROR:2}',
    "Execution failed for task 'default@CompileArkTS'."]) assert.equal(locate(noise).location,undefined);
  assert.equal(buildProblemKey({text:'ERROR: x'}),'ERROR: x');
});

test('任务级基线构建验证不锁配置，失败回执错误行连同续行进报告，成功不列举',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), directory=path.join(f.layout.evidenceDirectory,'baseline-build');
  await mkdir(directory,{recursive:true});
  const install={status:'SUCCEEDED',exitCode:0,stdout:'install.stdout.log',stderr:'install.stderr.log'};
  await writeFile(path.join(directory,'install.stdout.log'),'ohpm install complete');
  await writeFile(path.join(directory,'install.stderr.log'),'');
  const ansi='\x1b[31mERROR: Failed to compile entry/src/A.ets:19:7\x1b[0m';
  await writeFile(path.join(directory,'build.stdout.log'),'hvigor WARN: deprecated usage\n编译失败：ArkTS 编译错误');
  await writeFile(path.join(directory,'build.stderr.log'),`${ansi}\n  At File: /p/entry/src/A.ets:19:7\n${ansi}`);
  const receipt=path.join(directory,'receipt.json');
  await writeFile(receipt,JSON.stringify({status:'BUILD_FAILED',install,
    build:{...install,exitCode:2,status:'FAILED',stdout:'build.stdout.log',stderr:'build.stderr.log'}}));
  const input=path.join(f.root,'baseline.json');
  await writeFile(input,JSON.stringify({kind:'build',record:receipt,rowIds:[],name:'基线构建（适配前）',details:'适配前基线'}));
  const registered=await csv(['record-verification',...f.args,'--input',input]);
  assert.equal(registered.status,'FAIL'); assert.equal(registered.rowCount,0);
  // 登记回执时返回带文件位置的报错，模型据此逐条分析原因与解决方案。
  assert.deepEqual(registered.errors,[{file:'entry/src/A.ets',line:19,column:7,text:'ERROR: Failed to compile entry/src/A.ets:19:7'}]);
  await writeFile(path.join(f.root,'runtime-empty.json'),JSON.stringify({kind:'runtime',record:receipt,rowIds:[],sourceId:'x',name:'设备运行'}));
  await assert.rejects(csv(['record-verification',...f.args,'--input',path.join(f.root,'runtime-empty.json')]),/仅 build 验证可为空/);
  await f.render();
  const failed=await assertUnified(f);
  assert.ok(failed.rows.every(row=>!row['处理说明'].includes('基线构建')));
  assert.match(sectionBody(failed.html,'verification-title'),/适配前[\s\S]*失败/);
  // 未登记分析的报错保留在构建说明里，日志默认展开。
  assert.match(sectionBody(failed.html, 'verification-title'), /失败[\s\S]*1 处未登记原因与解决方案/);
  assert.match(failed.html,/构建问题 · 1 处编译错误，其中 1 处未登记原因与解决方案；另有 1 行未定位到文件的日志/);
  assert.match(sectionBody(failed.html, 'verification-title'), /entry\/src\/A\.ets:19/);
  const logs = unanalysedLogs(failed.html);
  assert.match(logs.body, /\[build · stderr · L1\]<\/span> ERROR: Failed to compile entry\/src\/A\.ets:19:7<br>At File: \/p\/entry\/src\/A\.ets:19:7/);
  assert.match(logs.text, /\[build · stdout · L2\] 编译失败：ArkTS 编译错误/);
  assert.doesNotMatch(failed.html,/\x1b/);

  // 原因与解决方案由模型登记：位置与日志行必须和回执里提取到的一致，不能凭空写。
  const analysisInput=path.join(f.root,'build-analysis.json');
  const save=async value=>{ await writeFile(analysisInput,JSON.stringify(value)); return analysisInput; };
  const analyze=value=>csv(['record-build-analysis',...f.args,'--input',value]);
  const cause='A.ets 第 19 行调用的接口在 SDK 26 中签名已变化', solution='按 SDK 26 的声明调整调用参数';
  await assert.rejects(save({record:path.join(f.root,'unregistered.json'),errors:[{file:'entry/src/A.ets',line:19,cause,solution}]}).then(analyze),/不是已登记的构建回执/);
  await assert.rejects(save({record:receipt,errors:[{file:'entry/src/B.ets',line:3,cause,solution}]}).then(analyze),
    /报错位置与回执日志不一致：entry\/src\/B\.ets:3。回执日志中的报错位置：entry\/src\/A\.ets:19:7/);
  await assert.rejects(save({record:receipt,errors:[{file:'entry/src/A.ets',line:19,cause:'  ',solution}]}).then(analyze),/cause 必须为非空字符串/);
  await assert.rejects(save({record:receipt,errors:[{file:'entry/src/A.ets',line:19,cause,solution,extra:1}]}).then(analyze),/字段不允许/);
  await assert.rejects(save({record:receipt,errors:[{text:'编译失败：ArkTS 编译错误',line:2,cause,solution}]}).then(analyze),/不能同时提供/);
  await assert.rejects(save({record:receipt,errors:[{text:'日志里没有这一行',cause,solution}]}).then(analyze),/text 与回执日志中的行不一致/);
  await assert.rejects(save({record:receipt,errors:[{file:'entry/src/A.ets',line:19,cause,solution},{file:'entry/src/A.ets',line:19,column:7,cause,solution}]}).then(analyze),
    /同一报错登记了两次/);
  assert.equal((await json(f.layout.progressPath)).verificationSources[0].analysis,undefined);
  assert.deepEqual(await save({record:receipt,errors:[{file:'entry/src/A.ets',line:19,cause,solution},
    {text:'编译失败：ArkTS 编译错误',cause:'上一处编译错误的汇总行',solution:'修复上面的编译错误后重新构建'}]}).then(analyze),
    {record:receipt,analyzed:2,unanalyzed:[]});
  await f.render();
  const analyzed=await assertUnified(f);
  const verification = sectionBody(analyzed.html, 'verification-title');
  assert.ok(texts(verification, 'p').includes('构建问题 · 1 处编译错误'));
  const errors = labeledRows(element(verification, 'table', {class:'project-table'}).body);
  assert.deepEqual(new Set(errors), new Set([
    { 位置: 'entry/src/A.ets:19:7', 错误: 'ERROR: Failed to compile entry/src/A.ets:19:7', 原因: cause, 解决方案: solution },
    { 位置: '未定位到文件', 错误: '编译失败：ArkTS 编译错误', 原因: '上一处编译错误的汇总行', 解决方案: '修复上面的编译错误后重新构建' },
  ]));
  assert.match(verification,/适配前[\s\S]*失败[\s\S]*构建问题 · 1 处编译错误/);
  assert.doesNotMatch(analyzed.html,/未登记原因与解决方案|未登记分析|其余日志行/);
  // 分析文字是报告内容：绕过工具直接改进度会被 verify 发现；重新登记整体替换，渲染后恢复一致。
  const tampered=await json(f.layout.progressPath);
  tampered.verificationSources[0].analysis[0].cause='绕过工具改写的原因';
  await writeFile(f.layout.progressPath,JSON.stringify(tampered));
  await assert.rejects(csv(['verify',...f.args]),/报告来源构建错误分析已变化/);
  assert.deepEqual(await save({record:receipt,errors:[{file:'entry/src/A.ets',line:19,cause,solution}]}).then(analyze),{record:receipt,analyzed:1,unanalyzed:[]});
  assert.equal((await json(f.layout.progressPath)).verificationSources[0].analysis.length,1);
  await f.render();
  const replaced=await assertUnified(f);
  assert.match(replaced.html,/<p class="caption">构建问题 · 1 处编译错误；另有 1 行未定位到文件的日志<\/p>/);

  const passDirectory=path.join(f.layout.evidenceDirectory,'baseline-pass');
  await mkdir(passDirectory,{recursive:true});
  const stage={status:'SUCCEEDED',exitCode:0,stdout:'stdout.log',stderr:'stderr.log'};
  await writeFile(path.join(passDirectory,'stdout.log'),'hvigor complete');
  await writeFile(path.join(passDirectory,'stderr.log'),'');
  const passReceipt=path.join(passDirectory,'receipt.json');
  await writeFile(passReceipt,JSON.stringify({status:'BUILD_SUCCEEDED',install:stage,build:stage}));
  await writeFile(input,JSON.stringify({kind:'build',record:passReceipt,rowIds:[],name:'基线构建（适配前）',details:'适配前基线'}));
  assert.equal((await csv(['record-verification',...f.args,'--input',input])).status,'PASS');
  await f.render();
  const passed=await assertUnified(f);
  assert.match(sectionBody(passed.html,'verification-title'),/适配前[\s\S]*通过/);
  assert.doesNotMatch(passed.html,/构建问题/);
  assert.equal(passed.progress.verificationSources.length,1);
  assert.deepEqual(passed.progress.verificationSources[0].rowIds,[]);
  // 回执被重新登记后旧分析随之丢弃：新构建的报错需要重新分析。
  assert.equal(passed.progress.verificationSources[0].analysis,undefined);

  // Task-level baseline is a historical fact: later config changes must not invalidate it.
  await writeFile(path.join(f.project,'build-profile.json5'),'{}');
  await f.render();
  const stable=await assertUnified(f);
  assert.match(sectionBody(stable.html,'verification-title'),/适配前[\s\S]*通过/);
  assert.doesNotMatch(sectionBody(stable.html,'verification-title'),/证据过期|STALE/);
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}]}');
});

test('user-edited CSV and HTML are preserved and all consumers follow the generated alternative paths',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true});
  const renderAt = (iso, io = {}) => renderReport({taskFile:f.task.taskFile,mode:'upgrade'}, {now:() => new Date(iso), ...io});
  const first = await renderAt('2026-11-11T16:59:00Z');
  const initial=await assertUnified(f);
  assert.equal(first.sha256, sha256(initial.html));
  assert.match(element(initial.html, 'header', { class: 'hero' }).body, /<div class="hero-time" data-time-sha256="[0-9a-f]{64}">报告生成时间 <time datetime="2026-11-11T16:59:00.000Z">2026-11-12 00:59:00（北京时间）<\/time><\/div>/);
  assert.equal((initial.html.match(/<time datetime=/g) ?? []).length, 1);
  assert.deepEqual(await renderAt('2026-11-11T17:00:00Z'), first);
  const edited = initial.html.replace('2026-11-11T16:59:00.000Z', '2026-11-11T16:55:00.000Z').replace('00:59:00（北京时间）', '00:55:00（北京时间）');
  await writeFile(first.output, edited);
  await assert.rejects(csv(['verify',...f.args]), /报告文件已变化/);
  await writeFile(initial.progress.delivery.adaptedCsv,'用户 CSV');
  let retainedOutput;
  await assert.rejects(renderAt('2026-11-11T17:01:00Z', {updateProgress:async () => { throw new Error('模拟文件占用'); }}), error => {
    assert.equal(error.code, 'REPORT_PROGRESS_SYNC_FAILED');
    retainedOutput = error.details.output;
    return true;
  });
  const retained = await readFile(retainedOutput, 'utf8');
  const retry = await renderAt('2026-11-11T17:02:00Z');
  const next=await assertUnified(f);
  assert.equal(retry.output, retainedOutput);
  assert.equal(next.html, retained);
  assert.equal(retry.sha256, sha256(retained));
  assert.match(next.html, /datetime="2026-11-11T17:01:00.000Z"/);
  assert.notEqual(next.progress.delivery.adaptedCsv,initial.progress.delivery.adaptedCsv);
  assert.notEqual(next.progress.delivery.report,initial.progress.delivery.report);
  assert.equal(await readFile(initial.progress.delivery.adaptedCsv,'utf8'),'用户 CSV');
  assert.equal(await readFile(initial.progress.delivery.report,'utf8'),edited);
  assert.ok(next.progress.delivery.reportInputs.files.some(file=>file.file===f.plan));
  assert.doesNotMatch(next.html,/<summary>来源、缺口与后续事项/);
  assert.equal((await f.render()).output,next.progress.delivery.report);
  next.progress.versions = {oldTarget:'20', target:'26', compatible:'20'};
  await writeFile(f.layout.progressPath, JSON.stringify(next.progress));
  const changed = await renderAt('2026-11-11T17:03:00Z');
  assert.notEqual(changed.output, retry.output);
  const latest = await assertUnified(f);
  assert.match(latest.html, /datetime="2026-11-11T17:03:00.000Z"/);
  assert.equal(labeledRows(sectionBody(latest.html,'projects-title'))[0]['target升级'], '20 → 26');
});

test('unified publication rejects changed input snapshots and legacy narratives cannot override current facts',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true});
  await assert.rejects(renderReport({taskFile:f.task.taskFile,mode:'upgrade'},{beforeWrite:async()=>writeFile(f.groupFile,(await readFile(f.groupFile,'utf8'))+' ')}),/变化/);
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  await csv(['write',...f.args]);
  const data={projects:[structuredClone(view.reportData)]}; data.projects[0].changes[0].before='旧报告错误说明';
  await assert.rejects(renderReport({taskFile:f.task.taskFile,mode:'upgrade',data}),/冲突/);
});

test('runtime task CSV needs no decisions JSON, keeps current classifications and survives final publication',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), plan=runtimePlan();
  const source=createSource(await readFile(f.layout.rawCsv),'app','all'), refs=source.rows.map(row=>({sourceId:'app',rowId:row.rowId}));
  plan.sources=[source];
  for (const items of [plan.routeMap.routes,plan.spec.points,plan.cases.cases[0].assertions]) for (const item of items) item.rowRefs=refs;
  plan.spec.classifications=[{category:'必须适配',rowRefs:refs}];
  const runDirectory=await freezeRun(path.join(f.root,'runtime'),plan,{packagesDirectory:path.join(f.root,'missing-packages'),mode:'AFTER_ONLY',scripts:{C1:caseSnapshot},
    device:{serial:'SERIAL',api:'26',kind:'emulator',instance:'fixture'},python:'python3',runId:'no-packages'});
  const context=await taskForOutput(f.layout.adaptedCsv); assert.equal(context.projectPath,f.project);
  const legacy=f.ids.map(rowId=>({rowId,评估结论:'必须适配',处理结论:'已适配',处理说明:'错误旧数据',后续事项:''}));
  await assert.rejects(writeTaskRuntimeCsv({...context,runDirectory,sourceId:'app',legacyResults:legacy}),/冲突/);
  await writeTaskRuntimeCsv({...context,runDirectory,sourceId:'app'});
  await f.render(); const {rows,progress,html}=await assertUnified(f);
  const headers=parseCsv(await readFile(progress.delivery.adaptedCsv,'utf8')).headers;
  assert.equal(headers.at(-1),'测试截图'); assert.ok(rows.every(row=>row['评估结论']==='无需适配' && row['测试截图']===''));
  assert.match(html,/UNVERIFIED/); assert.doesNotMatch(html,/设备运行：PASS/);
});

async function taskReportRun(f, runId) {
  const plan = runtimePlan();
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  const refs = source.rows.map(({ rowId }) => ({ sourceId: 'app', rowId }));
  plan.sources = [source];
  for (const items of [plan.routeMap.routes, plan.spec.points, plan.cases.cases[0].assertions])
    for (const item of items) item.rowRefs = refs;
  plan.spec.classifications = [{ category: '无需适配', rowRefs: refs }];
  const runtime = path.join(f.layout.evidenceDirectory, 'runtime');
  await mkdir(runtime, { recursive: true });
  return freezeRun(runtime, plan, {
    packagesDirectory: path.join(f.root, 'missing-packages'), mode: 'AFTER_ONLY', scripts: { C1: caseSnapshot },
    device: { serial: 'SERIAL', api: '26', kind: 'emulator', instance: 'fixture' }, python: 'python3', runId,
  });
}

test('工程任务在适配报告同目录重复发布唯一测试报告，保留历史链接和运行回执', async t => {
  const f = await unifiedFixture(t, { allNoChange: true });
  const cli = ['--task', f.task.taskFile, '--project', f.project];
  const dir = path.dirname(f.layout.taskReportPath), report = path.join(dir, 'test-report.html');
  const legacy = path.join(f.layout.deliveryDirectory, 'test-report.html');
  const first = await taskReportRun(f, 'original'), second = await taskReportRun(f, 'retry');
  const logs = t.mock.method(console, 'log', () => {});
  await runtimeCli(['report', first, dir]);
  await runtimeCli(['report', first, f.layout.deliveryDirectory]);
  assert.ok(!(await readdir(dir)).includes('test-report.html'));
  assert.ok(!(await readdir(f.layout.deliveryDirectory)).includes('test-report.html'));
  await runtimeCli(['csv', first, 'app', ...cli]);
  await writeFile(legacy, '旧交付');
  await f.render();
  assert.match((await assertUnified(f)).html, /href="app\/test-report\.html"[^>]*target="_blank"[^>]*>设备验收测试报告/);
  await runtimeCli(['report', ...cli]);
  assert.match(await readFile(report, 'utf8'), /original · 已采纳行级证据/);
  await runtimeCli(['csv', second, 'app', ...cli]);
  await runtimeCli(['report', ...cli]);
  await runtimeCli(['report', ...cli]);
  const delivered = JSON.parse(logs.mock.calls.at(-1).arguments[0]);
  assert.equal(delivered.output, report);
  assert.equal(delivered.rows.length, 3);
  assert.ok(delivered.rows.every(row => row.runId === 'retry' && row.status === 'UNVERIFIED' && row.reason));
  assert.deepEqual((await readdir(dir)).filter(file => /^test-report.*\.html$/.test(file)), ['test-report.html']);
  const html = await readFile(report, 'utf8');
  assert.match(html, /original · 历史运行/);
  assert.match(html, /retry · 已采纳行级证据/);
  assert.match(html, /未验证<\/dt><dd data-tone="warning">3/);
  assert.ok(html.includes(`href="${reportResourceUrl(dir, path.join(second, 'audit.json'))}"`));
  assert.equal(await readFile(legacy, 'utf8'), '旧交付');
  for (const root of [first, second]) assert.equal((await json(path.join(root, 'audit.json'))).acceptance.unverified, 3);
  await f.render();
  const upgrade = (await assertUnified(f)).html;
  assert.match(upgrade, /href="test-report\.html"[^>]*target="_blank"[^>]*>设备验收测试报告/);
  assert.match(upgrade, /已登记设备审计 · 2 份/);
  assert.match(upgrade, /最终采纳 1 份/);
  assert.match(upgrade, /逐行验证结果 · 3 处/);
  assert.doesNotMatch(upgrade.replace(scanScript, ''), /<script|场景切换/);
});

test('多工程的测试报告同目录且分别链接，后登记工程不覆盖首份报告', async t => {
  const f = await unifiedFixture(t, { allNoChange: true });
  const dir = path.dirname(f.layout.taskReportPath);
  const publish = async (item, id) => {
    const root = await taskReportRun(item, id);
    const options = ['--task', item.task.taskFile, '--project', item.project];
    await runtimeCli(['csv', root, 'app', ...options]);
    await runtimeCli(['report', ...options]);
  };
  t.mock.method(console, 'log', () => {});
  await publish(f, 'primary-run');
  const first = path.join(dir, 'test-report.html'), primary = await readFile(first, 'utf8');
  const g = await unifiedFixture(t, { task: f.task, projectName: '其他 & 工程', allNoChange: true });
  await publish(g, 'other-run');
  const name = `test-report-${g.layout.projectKey}.html`;
  assert.match(await readFile(path.join(dir, name), 'utf8'), /other-run · 已采纳行级证据/);
  assert.equal(await readFile(first, 'utf8'), primary);
  const delivered = await f.render();
  assert.equal(path.dirname(delivered.output), dir);
  const html = await readFile(delivered.output, 'utf8');
  for (const file of ['test-report.html', name]) {
    const links = elements(html,'a',{href:encodeURIComponent(file)});
    assert.ok(links.some(link => link.text === '设备验收测试报告' && link.attrs.target === '_blank'));
  }
});

test('replacement proposals supersede only overlapping decisions and reject reuse of the old action',async t=>{
  const f=await unifiedFixture(t), old={...f.items[1],id:'old-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'};
  const plan=await proposal(f,[old,f.items[0]]), input=path.join(f.root,'old-decisions.json');
  const fields=item=>Object.fromEntries(Object.entries(item).filter(([key])=>key!=='description'));
  await writeDecision(f,input,{plan,answer:'批准这两个方案',source:'reply:old',approvedItems:[fields(f.items[0]),fields(old)]});
  await csv(['record-decision',...f.args,'--input',input]);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:[f.ids[1]],approvalId:'old-accept',outcome:'NO_CHANGE',next:''})]);
  const replacement={...f.items[1],id:'new-apply',description:'改为保留原体验'};
  await proposal(f,[replacement]);
  const repair=(await json(f.layout.progressPath)).decisions.repair;
  assert.deepEqual(repair.supersededItems,['old-accept']);
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:[f.ids[1]],approvalId:'old-accept',outcome:'NO_CHANGE'})]),/当前批准/);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:[f.ids[0]],approvalId:'item-0',outcome:'MODIFIED',changes:['独立方案的真实修改'],next:'待编译'})]);
  await f.render(); const {rows,html}=await assertUnified(f);
  assert.equal(rows[0]['处理结论'],'已适配'); assert.equal(rows[1]['处理结论'],'待决策');
  assert.doesNotMatch(html,/old-accept ACCEPT_NEW_BEHAVIOR/);
  assert.match(html,/决定过期或待复核 1 处/);
  const card = sectionBody(html, 'key-decisions-title');
  assert.match(card,/item-0：修复调用 0[\s\S]*已实施 1 处/);
  assert.doesNotMatch(card,/old-accept|new-apply|reply:old/);
  assert.doesNotMatch(html,/已批准接受新行为/);
  assert.equal((await csv(['validate',...f.args])).unresolvedCount,1);
});

async function updateSummaries(f, updates, business) {
  const file=path.join(f.root,'summaries.json');
  await writeFile(file,JSON.stringify({groupId:f.groupId,sourceSha256:f.draft.sourceSha256,
    groupSha256:sha256(await readFile(f.groupFile)),summaryOnly:true,updates,...(business===undefined?{}:{business})}));
  return file;
}

test('评估接收简述可选且类型明确，业务概括只保存一次',async t=>{
  const f=await fixture(t,{rowCount:3});
  f.draft.items=f.draft.items.filter(item=>item.rowIds.length);
  f.draft.changeSummary={before:'旧',after:'新',business:'本组三处普通Text未启用复制，不触发选择菜单。'};
  f.draft.items[0].reportSummary='普通Text未启用复制，无需修改。';
  await writeFile(f.draftFile,JSON.stringify(f.draft));
  await csv(['import-assessment',...f.args,'--group',f.groupId,'--input',f.draftFile]);
  const group=await json(f.groupFile); assert.ok(group.rowResults.every(row=>row.reportSummary===f.draft.items[0].reportSummary));
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  assert.equal(view.reportData.changes[0].business,f.draft.changeSummary.business);
  const bad=await fixture(t,{rowCount:1}); bad.draft.items[0].reportSummary=42;
  bad.draft.items=bad.draft.items.filter(item=>item.rowIds.length);
  await writeFile(bad.draftFile,JSON.stringify(bad.draft));
  await assert.rejects(csv(['check-assessment',...bad.args,'--group',bad.groupId,'--input',bad.draftFile]),/reportSummary/);
});

test('summaryOnly仅修改展示文案，CSV字节、批准、待办及原始评估保持不变',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}); await f.render();
  const first=await assertUnified(f), original=await json(f.groupFile), progress=await readFile(f.layout.progressPath), source=await readFile(path.join(f.layout.deliveryDirectory,original.assessmentSource.record));
  const csvBefore=await readFile(first.progress.delivery.adaptedCsv), before=await csv(['validate',...f.args]);
  const file=await updateSummaries(f,[{rowIds:f.ids,reportSummary:'普通Text未启用复制，保持 <旧体验> & 原调用。'}],'三处普通Text不触发选择菜单，无需修改。');
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]);
  const after=await json(f.groupFile);
  assert.deepEqual(after.rowResults.map(({reportSummary,...row})=>row),original.rowResults);
  assert.deepEqual(after.assessmentSource,original.assessmentSource);
  assert.deepEqual(await readFile(f.layout.progressPath),progress);
  assert.deepEqual(await readFile(path.join(f.layout.deliveryDirectory,original.assessmentSource.record)),source);
  await f.render(); const second=await assertUnified(f);
  assert.deepEqual(await readFile(second.progress.delivery.adaptedCsv),csvBefore);
  assert.match(second.html,/<span class="row-report-summary">普通Text未启用复制，保持 &lt;旧体验&gt; &amp; 原调用。<\/span>/);
  assert.equal((second.html.match(/<summary>完整依据<\/summary>/g)??[]).length,3);
  assert.match(second.html,/三处普通Text不触发选择菜单，无需修改。/);
  const counts=await csv(['validate',...f.args]);
  for (const key of ['pendingCount','unresolvedCount','nextCount','reviewCount']) assert.equal(counts[key],before[key]);
});

test('summaryOnly拒绝状态篡改、错误行和过期哈希，不关闭复核标记',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), group=await json(f.groupFile);
  group.reviewRowIds=[f.ids[0]]; await writeFile(f.groupFile,JSON.stringify(group));
  const before=await readFile(f.groupFile);
  for (const updates of [
    [{rowIds:[f.ids[0]],reportSummary:'简述',outcome:'NO_CHANGE'}],
    [{rowIds:['foreign'],reportSummary:'简述'}],
    [{rowIds:[f.ids[0],f.ids[0]],reportSummary:'简述'}],
    [{rowIds:[f.ids[0]],reportSummary:42}],
  ]) {
    const file=await updateSummaries(f,updates);
    await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]));
    assert.deepEqual(await readFile(f.groupFile),before);
  }
  const file=await updateSummaries(f,[{rowIds:[f.ids[0]],reportSummary:'已评估简述'}]);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]);
  assert.deepEqual((await json(f.groupFile)).reviewRowIds,[f.ids[0]]);
  await assert.rejects(csv(['update-resolution',...f.args,'--group',f.groupId,'--input',file]),/哈希/);
  await f.render(); const {html}=await assertUnified(f);
  assert.doesNotMatch(html,/<span class="row-report-summary">已评估简述/);
});

test('处理更新和重新评估清除过期简述，获批更新可同时提供当前简述',async t=>{
  const f=await imported(t); await approval(f);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await updateSummaries(f,[{rowIds:f.ids.slice(101,115),reportSummary:'尚未批准，待选择方案。'}])]);
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f)]);
  assert.ok((await json(f.groupFile)).rowResults.slice(101,115).every(row=>row.reportSummary===undefined));
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{reportSummary:'已获批接受新材质，保留原调用。'})]);
  assert.ok((await json(f.groupFile)).rowResults.slice(101,115).every(row=>row.reportSummary==='已获批接受新材质，保留原调用。'));
  await reassess(f,draft=>{draft.items[1].reason='补充证据后重评';});
  assert.ok((await json(f.groupFile)).rowResults.every(row=>row.reportSummary===undefined));
});

test('configuration-only no-implementation is an explicit completed decision without a fake row repair',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true}), source=path.join(f.root,'configuration-proposal.json'), plan=path.join(f.layout.deliveryDirectory,'spec-target.md');
  await writeFile(source,JSON.stringify({narrative:'仅提出target升级配置方案',items:[],sharedItems:[{id:'target',description:'target升至26，compatible保持'}]}));
  await csv(['prepare-spec',...f.args,'--input',source,'--output',plan]);
  const input=path.join(f.root,'decline-target.json');
  await writeDecision(f,input,{plan,answer:'不实施配置方案',source:'reply:no-target-change',declinedSharedItems:['target']});
  await csv(['record-decision',...f.args,'--input',input]); await f.render();
  assert.match(await readFile(plan,'utf8'),/仅交付评估结果/);
  const {rows,html}=await assertUnified(f); assert.ok(rows.every(row=>row['处理结论']==='无需适配'));
  assert.doesNotMatch(html,/配置实施|<h3>共享修改批准<\/h3>/);
});


test('页面范围拒绝接受新行为与未批准行', async t => {
  const f = await imported(t); await approval(f);
  const { participant } = await taskProject({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' });
  const source = createSource(await readFile(participant.outputLayout.rawCsv), 'app', f.ids.slice(101,115));
  await assert.rejects(taskPageBinding(source,{taskFile:f.task.taskFile,projectPath:f.project}),/实施修改行/);
});

test('跨轮行证据仅在相同对比条件下消除未验证待办，显式失败保留', async t => {
  const f = await unifiedFixture(t, { allNoChange: true });
  const { participant } = await taskProject({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' });
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  const [one, two, three] = f.ids;
  const dir = path.join(f.root, 'comparisons');
  await mkdir(dir);
  const register = async (name, ids, statuses, baseline) => {
    const folder = path.join(dir, name);
    await mkdir(folder);
    const pkg = { artifacts: [{ sha256: 'b'.repeat(64) }] };
    const audit = { schemaVersion: 1, rowStatusVersion: 1, runId: name, mode: 'COMPARE', globalProblems: [],
      device: { serial: 'device', api: '26', kind: 'emulator', instance: 'fixture' },
      sources: [{ sourceId: 'app', sha256: source.sha256 }], packages: { before: pkg,
        after: { ...pkg, beforeQualification: { status: 'BASELINE_VERIFIED', baselineSha256: baseline.repeat(64) } } },
      rows: ids.map((rowId, i) => ({ sourceId: 'app', rowId, compared: statuses[i] === 'PASS',
        coverage: statuses[i] === 'UNVERIFIED' ? 'NOT_RUN' : 'COMPLETE', after: { functional: statuses[i], visual: 'NOT_REQUIRED' } })) };
    const record = path.join(folder, 'audit.json'), input = path.join(folder, 'reference.json');
    await writeFile(record, JSON.stringify(audit));
    await writeFile(path.join(folder, 'screenshots-by-source.json'), '{}');
    await writeFile(input, JSON.stringify({ kind: 'runtime', sourceId: 'app', rowIds: ids, record }));
    await csv(['record-verification', ...f.args, '--input', input]);
  };
  await register('complete', f.ids, ['PASS','PASS','PASS'], 'a');
  await register('partial', f.ids, ['UNVERIFIED','FAIL','PASS'], 'a');
  await register('changed-baseline', [three], ['UNVERIFIED'], 'c');
  const view = await readTaskView(participant, 'upgrade', { strict: true });
  assert.deepEqual([...view.verificationPendingIds].sort(), [two, three].sort());
  assert.doesNotMatch(view.projectedRows.find(r => r.rowId === one)['后续事项'], /runtime 验证/);
  assert.match(view.projectedRows.find(r => r.rowId === two)['后续事项'], /冲突.*complete.*partial/);
  await register('other-partial', [three, one], ['UNVERIFIED','UNVERIFIED'], 'c');
  const updated = await readTaskView(participant, 'upgrade', { strict: true });
  assert.equal(updated.projectedRows.find(r => r.rowId === three)['后续事项'].match(/runtime 验证/g).length, 1);
});

test('最终交付按重叠行核对已登记构建与实际 after 回执，重登记后恢复', async t => {
  const f = await unifiedFixture(t, { allNoChange: true });
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  const folder = path.join(f.root, 'receipts'); await mkdir(folder);
  const ref = path.join(folder, 'reference.json');
  const register = async value => {
    await writeFile(ref, JSON.stringify(value));
    await csv(['record-verification', ...f.args, '--input', ref]);
  };
  await writeFile(path.join(folder, 'build.log'), 'ok');
  const stage = { status: 'SUCCEEDED', exitCode: 0, stdout: 'build.log', stderr: 'build.log' };
  const build = async id => {
    const file = path.join(folder, id + '.json');
    await writeFile(file, JSON.stringify({ id, status: 'BUILD_SUCCEEDED', install: stage, build: stage }));
    return file;
  };
  const old = await build('old'), current = await build('current');
  const rowIds = [f.ids[0]];
  await register({ kind: 'build', record: old, rowIds });
  const record = path.join(folder, 'audit.json');
  await writeFile(record, JSON.stringify({ runId: 'r', mode: 'COMPARE', sources: [{sourceId: 'app', sha256: source.sha256}],
    packages: { after: { buildBinding: { sha256: sha256(await readFile(current)) }, build: { receipt: current } } }, rows: [] }));
  await writeFile(path.join(folder, 'screenshots-by-source.json'), '{}');
  await register({ kind: 'runtime', sourceId: 'app', record, rowIds });
  await assert.rejects(csv(['verify', ...f.args]), /after 构建回执.*current.json/);
  await register({ kind: 'build', record: current, rowIds });
  await f.render();
  await csv(['verify', ...f.args]);
});

test('拒绝新全量授权，旧全量审计可读取，逐行结果不改写修复决定', async t=>{
  const f=await unifiedFixture(t), decline=path.join(f.root,'decline-smoke.json');
  await writeDecision(f,decline,{plan:f.plan,answer:'不实施修改',source:'reply:decline',declinedItems:f.items.map(item=>item.id)});
  await csv(['record-decision',...f.args,'--input',decline]);
  const source=createSource(await readFile(f.layout.rawCsv),'app','all');
  const directory=path.join(f.root,'smoke');await mkdir(directory);
  await writeFile(path.join(directory,'sources.json'),JSON.stringify([source]));
  const options={sourceId:'app',taskFile:f.task.taskFile,projectPath:f.project};
  const legacy={mode:'AFTER_ONLY',selection:'all',answer:'历史全量',source:'reply:smoke'};
  await assert.rejects(prepareSmokeScope(directory,options,legacy),/IMPLEMENTATION/);
  await assert.rejects(prepareSmokeScope(directory,options,{...legacy,selection:f.ids}),/IMPLEMENTATION/);
  await assert.rejects(prepareSmokeScope(directory,options,{...legacy,scope:'IMPLEMENTATION',selection:f.ids}),/有效批准集合/);
  const decision={...legacy,sourceId:'app',sourceSha256:source.sha256,rowIds:f.ids,testContract:3};
  const historical=await json(f.layout.progressPath);
  historical.decisions.runtime={selections:[decision]};
  await writeFile(f.layout.progressPath,JSON.stringify(historical));
  const spec={smoke:{mode:'AFTER_ONLY',bindings:[{...decision,...options}]}};
  const plan={sources:[source],spec};
  await assert.rejects(verifySmokeScope(plan),/旧授权/);
  const oldPlan=runtimePlan();oldPlan.sources=[source];
  const refs=source.rows.map(row=>({sourceId:source.sourceId,rowId:row.rowId}));
  oldPlan.routeMap.routes[0].rowRefs=refs;oldPlan.spec.points[0].rowRefs=refs;oldPlan.cases.cases[0].assertions[0].rowRefs=refs;
  const oldRun=await freezeRun(directory,oldPlan,{mode:'AFTER_ONLY',packagesDirectory:path.join(directory,'missing'),scripts:{C1:caseSnapshot},
    python:'python3',device:{serial:'fake',api:'26',kind:'emulator',instance:'fake'},runId:'legacy'});
  await assert.rejects(writeTaskRuntimeCsv({runDirectory:oldRun,sourceId:'app',taskFile:f.task.taskFile,projectPath:f.project}),/旧计划不能替代/);
  const audit={schemaVersion:1,rowStatusVersion:1,mode:'AFTER_ONLY',smoke:spec.smoke,globalProblems:[],problems:[],
    sources:[{sourceId:'app',sha256:source.sha256}],rows:f.ids.map((rowId,index)=>({sourceId:'app',rowId,coverage:'COMPLETE',after:{functional:index===1?'FAIL':'PASS',visual:'NOT_REQUIRED'}}))};
  await writeFile(path.join(directory,'audit.json'),JSON.stringify(audit));await writeFile(path.join(directory,'screenshots-by-source.json'),'{}');
  const verification=path.join(f.root,'smoke-reference.json');
  await writeFile(verification,JSON.stringify({kind:'runtime',purpose:'SMOKE',record:path.join(directory,'audit.json'),sourceId:'app',rowIds:f.ids}));
  assert.equal((await csv(['record-verification',...f.args,'--input',verification])).status,'FAIL');
  const {participant}=await taskProject({...options,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  assert.deepEqual(view.projectedRows.map(row=>row['处理结论']),['未实施','未实施','无需适配']);
  assert.match(view.projectedRows[0]['处理说明'],/runtime PASS/);assert.match(view.projectedRows[1]['处理说明'],/runtime FAIL/);
  assert.equal(view.verificationPendingIds.has(f.ids[0]),false);assert.equal(view.verificationPendingIds.has(f.ids[1]),true);
  const progress=await json(f.layout.progressPath); progress.decisions.runtime.selections[0].answer='范围改变';await writeFile(f.layout.progressPath,JSON.stringify(progress));
  await assert.rejects(verifySmokeScope(plan),/旧授权/);
});


async function recordFixtureChanges(f) {
  for (const item of f.items) await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',
    await resolution(f,{rowIds:item.rowIds,approvalId:item.id,outcome:'MODIFIED',changes:['获批修改'],next:'验证'})]);
}

test('真实任务授权到修改前语义冻结、构建归档及run校验贯通，修改预期不被接受', async t => {
  const f = await unifiedFixture(t,{rowCount:2});
  const decision = path.join(f.root, 'approve-semantics.json');
  await writeDecision(f, decision, { plan: f.plan, answer: '批准所列修改', source: 'reply:approval', approvedItemIds: f.items.map(item => item.id) });
  await csv(['record-approval', ...f.args, '--input', decision]);
  const directory = path.join(f.root, 'semantic-runtime'); await mkdir(directory);
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  await writeFile(path.join(directory, 'sources.json'), JSON.stringify([source]));
  await prepareSmokeScope(directory, { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project },
    { mode: 'AFTER_ONLY', selection:f.ids,scope:'IMPLEMENTATION', answer: '实施修改行', source: 'reply:all' });
  const spec = await json(path.join(directory, 'test-spec.json')), plan = runtimePlan();
  const refs = source.rows.map(r => ({ sourceId: 'app', rowId: r.rowId }));
  plan.sources = [source]; plan.spec = { ...plan.spec, ...spec, points: [{ ...plan.spec.points[0], rowRefs: refs }] };
  const route = plan.routeMap.routes[0], c = plan.cases.cases[0];
  route.rowRefs = refs; route.steps[0].target = 'Ability';
  route.sourceEvidence = [{ path: 'entry/src/A.ets', startLine: 1, endLine: 1, text: 'source' }];
  c.assertions[0].rowRefs = refs; c.assertions[0].branchId = 'B1';
  c.branches = [{ id: 'B1', pointId: 'confirm', routeId: 'home', state: {}, reset: '测试夹具无业务数据',
    statePolicy: { kind: 'STATELESS', reason: '夹具只验证管道，不宣称实际业务通过' },
    navigation: [{ ...route.steps[0], id: 'S1', expectAnchor: { text: '确定' } }], trigger: [{ op: 'wait', args: [0] }] }];
  for (const [name, value] of Object.entries({ 'route-map.json': plan.routeMap, 'test-spec.json': plan.spec, 'test-cases.json': plan.cases }))
    await writeFile(path.join(directory, name), JSON.stringify(value));
  const approved = (await json(f.layout.progressPath)).decisions.repair.approvedItems[0];
  const official = path.join(f.root, 'official.txt'); await writeFile(official, 'fixture official behavior description');
  plan.spec.allowedChanges = [{ id: 'D1', rowRefs: [refs[0]], approvalId: approved.id, description: '具名允许变化',
    specSource: { path: approved.plan, sha256: approved.specSha256 }, officialSource: { path: official, sha256: sha256(await readFile(official)) } }];
  await writeFile(path.join(directory, 'test-spec.json'), JSON.stringify(plan.spec));
  await writeFile(official, 'changed'); await assert.rejects(sealTestSpec(directory), /依据内容哈希不一致/);
  await writeFile(official, 'fixture official behavior description');
  plan.spec.allowedChanges[0].approvalId = 'unapproved'; await writeFile(path.join(directory, 'test-spec.json'), JSON.stringify(plan.spec));
  await assert.rejects(sealTestSpec(directory), /未绑定当前获批spec/);
  plan.spec.allowedChanges[0].approvalId = approved.id; await writeFile(path.join(directory, 'test-spec.json'), JSON.stringify(plan.spec));
  const routePath = path.join(directory, 'route-map.json');
  const originalRoute = await readFile(routePath, 'utf8');
  route.sourceEvidence[0].text = '概述而不是实际源码';
  await writeFile(routePath, JSON.stringify(plan.routeMap));
  await assert.rejects(sealTestSpec(directory), /白盒证据与原始源码不一致/);
  route.sourceEvidence[0].text = 'source';
  route.targetPage = '显示名';
  await writeFile(routePath, JSON.stringify(plan.routeMap));
  await assert.rejects(sealTestSpec(directory), /显示名/);
  delete route.targetPage;
  await writeFile(routePath, originalRoute);
  await assert.rejects(sealTestSpec(directory), /路线依赖删减/);
  route.sourceEvidence[0].fileSha256=sha256(await readFile(path.join(f.project,'entry','src','A.ets')));
  await writeFile(routePath,JSON.stringify(plan.routeMap));
  const removals=[{routeId:route.id,path:'显示名',reason:'误填页面名称，原始入口见实际源码',replacement:route.sourceEvidence[0].path,
    sha256:route.sourceEvidence[0].fileSha256}];
  const sealed = await sealTestSpec(directory,{removals});
  assert.equal(sealed.dependencies.removals.length,1);
  assert.equal((await json(sealed.file)).documents.length, 2);
  await assert.rejects(sealTestSpec(directory,{removals}), /EEXIST/);
  const artifact = path.join(f.root, 'entry.hap'); await writeFile(artifact, hap(26));
  const inputs = [path.join(f.project, 'entry', 'src', 'A.ets'), path.join(f.project, 'build-profile.json5')];
  const build = await runBuild({ project: f.project, environment: { tools: { ohpm: { path: process.execPath }, hvigorw: { path: process.execPath } } },
    evidenceDirectory: path.join(f.root, 'build'), args: ['assembleApp'], inputFiles: inputs, artifactFiles: [artifact] },
    { run: async () => ({ exitCode: 0, stdout: 'fixture build', stderr: '' }) });
  const packagesDirectory = path.join(directory, 'packages');
  await archivePackage(packagesDirectory, 'after', { phase: 'after', original: false, product: 'default', module: 'entry', package: 'example.app',
    ability: 'Ability', target: '26', compatible: '22', sourceDescription: 'test fixture', inputs, artifacts: [{ path: artifact, signed: false }],
    semanticBaseline: sealed.file, build: { exitCode: 0, command: 'fixture build', cwd: f.project, receipt: build.receiptPath, log: path.join(build.directory, 'build.stdout.log') } });
  const config = { mode: 'AFTER_ONLY', packagesDirectory, scripts: { C1: generateCaseTemplate(c) }, python: 'python3',
    device: { serial: 'fake', api: '26', kind: 'emulator', instance: 'fixture' } };
  await recordFixtureChanges(f);
  const run = await freezeRun(directory, plan, { ...config, runId: 'valid-semantics' });
  assert.deepEqual((await verifyRun(run)).manifest.packageIssues, []);
  c.assertions[0].beforeExpected = c.assertions[0].afterExpected = 'changed';
  const changed = await freezeRun(directory, plan, { ...config, runId: 'changed-semantics' });
  assert.match((await verifyRun(changed)).manifest.packageIssues.join(), /测试语义已变化/);
});

test('归档 before 后生成对比用例，新 run 只正式执行，旧 run 按冻结准入执行', async t => {
  const f = await unifiedFixture(t,{rowCount:2});
  const decision = path.join(f.root,'approve-compare.json');
  await writeDecision(f,decision,{plan:f.plan,answer:'批准修改',source:'reply:approve',approvedItemIds:f.items.map(item=>item.id)});
  await csv(['record-approval',...f.args,'--input',decision]);
  const directory = path.join(f.root, 'independent'); await mkdir(directory);
  const packagesDirectory = path.join(directory, 'packages');
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  const scope = { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project };
  await writeFile(path.join(directory, 'sources.json'), JSON.stringify([source]));
  const authorization = { mode: 'COMPARE', selection:f.ids,scope:'IMPLEMENTATION', answer: '实施修改行', source: 'reply:compare' };
  await assert.rejects(prepareSmokeScope(directory, scope, authorization), /先构建并归档 before/);
  await assert.rejects(readFile(path.join(directory, 'test-spec.json')), { code: 'ENOENT' });
  const artifact = path.join(f.root, 'entry.hap');
  const inputs = [path.join(f.project, 'entry', 'src', 'A.ets'), path.join(f.project, 'build-profile.json5')];
  const build = async target => {
    await writeFile(artifact, hap(Number(target)));
    return runBuild({ project: f.project, environment: { tools: { ohpm: { path: process.execPath }, hvigorw: { path: process.execPath } } },
      evidenceDirectory: path.join(f.root, 'build'), args: ['assembleApp'], inputFiles: inputs, artifactFiles: [artifact] },
    { run: async () => ({ exitCode: 0, stdout: 'fixture build', stderr: '' }) });
  };
  const metadata = { evidenceVersion: 2, packagesDirectory, deviceKind: 'emulator', product: 'default',
    module: 'entry', package: 'example.app', ability: 'Ability', compatible: '22', sourceDescription: 'test fixture' };
  const beforeBuild = await build('23');
  const beforeConfig = { ...metadata, phase: 'before', original: true, target: '23' };
  const absentInput = path.join(f.project, 'entry', 'src', 'main', 'module.json5');
  await assert.rejects(archiveFromReceipt(beforeBuild.receiptPath, beforeConfig, { requiredInputs: [...inputs, absentInput] }),
    /现有构建未覆盖所需输入.*module\.json5/);
  await archiveFromReceipt(beforeBuild.receiptPath, beforeConfig, { requiredInputs: inputs });
  await prepareSmokeScope(directory, scope, authorization);
  const preparation = (await csv(['validate', ...f.args, '--summary'])).runtimeScope.preparations;
  assert.deepEqual(preparation, [{ sourceId: 'app', directory: await realpath(directory), packagesDirectory: await realpath(packagesDirectory) }]);
  const plan = runtimePlan(), refs = source.rows.map(r => ({ sourceId: 'app', rowId: r.rowId }));
  plan.sources = [source]; plan.spec = { ...plan.spec, ...await json(path.join(directory, 'test-spec.json')),
    points: [{ ...plan.spec.points[0], rowRefs: refs }] };
  const route = plan.routeMap.routes[0], c = plan.cases.cases[0];
  route.rowRefs = refs; route.steps[0].target = 'Ability';
  route.sourceEvidence = [{ path: 'entry/src/A.ets', startLine: 1, endLine: 1, text: 'source' }];
  c.assertions[0].rowRefs = refs; c.assertions[0].branchId = 'B1';
  c.branches = [{ id: 'B1', pointId: 'confirm', routeId: 'home', state: {}, reset: '无业务数据',
    statePolicy: { kind: 'STATELESS', reason: '固定输入' }, trigger: [{ op: 'click', args: [{ key: 'input' }] }],
    navigation: [{ ...route.steps[0], id: 'S1', expectAnchor: { key: 'fixture' } }] }];
  plan.spec.points.push({ ...plan.spec.points[0], id: 'second-point' });
  c.branches.push({ ...structuredClone(c.branches[0]), id: 'B2', pointId: 'second-point' });
  c.assertions.push({ ...c.assertions[0], id: 'A2', branchId: 'B2', pointId: 'second-point' });
  await writeFile(path.join(directory, 'route-map.json'), JSON.stringify(plan.routeMap));
  await preparePageScope(directory, scope);
  plan.routeMap = await json(path.join(directory, 'route-map.json'));
  plan.routeMap.pageComparison.gaps = [{rowRefs:refs,reason:'夹具仅测试功能',reasonCode:'PAGE_NOT_APPLICABLE'}];
  await writeFile(path.join(directory,'route-map.json'),JSON.stringify(plan.routeMap));
  const requiredInputs = await beforeBuildInputs(directory, [inputs[1], inputs[1]]);
  assert.deepEqual(new Set(requiredInputs), new Set(await Promise.all(inputs.map(file => realpath(file)))));
  assert.equal(requiredInputs.length, 2);
  for (const [name, value] of [['test-spec', plan.spec], ['test-cases', plan.cases]])
    await writeFile(path.join(directory, name + '.json'), JSON.stringify(value));

  const beforeFile = path.join(packagesDirectory, 'before', 'package.json'), original = await readFile(beforeFile);
  const config = { mode: 'COMPARE', packagesDirectory, python: 'fixture-python', hdc: 'fixture-hdc',
    device: { serial: 'fake-device', api: '26', kind: 'emulator', instance: 'fixture' } };
  const attempted = [];
  let targetApi = 23;
  const invoke = async (_executable, args) => {
    if (args.includes('check-state')) return {exitCode:0,stdout:'STATE_CONFIRMED'};
    if (args.includes('install')) targetApi = args.at(-1).split(path.sep).includes('after') ? 26 : 23;
    if (args.includes('observe-before')) {
      const request = await json(args.at(-1));
      await writeFile(path.join(request.output, 'startup-1.json'), '{"state":"splash"}');
      await writeFile(path.join(request.output, 'layout.json'), '{}');
      await writeFile(path.join(request.output, 'screen.jpeg'), 'mock capture generated by fake worker');
    }
    if (args.includes('run')) {
      const req = await json(args.at(-1)), now = Date.now() / 1000;
      attempted.push({ phase: req.phase, branches: req.branchIds });
      const first = req.branchIds.includes('B1'), second = req.branchIds.includes('B2');
      let failureCapture;
      if (second) {
        const screenshot = 'blocked.jpeg', layoutTree = 'blocked.json';
        const image = 'fake worker diagnostic', tree = '{}';
        await writeFile(path.join(req.output, screenshot), image);
        await writeFile(path.join(req.output, layoutTree), tree);
        failureCapture = { runId: req.runId, phase: req.phase, caseId: req.case.id, attempt: 1,
          branchId: 'B2', captureId: 'B2', time: now, screenshot, layoutTree,
          screenshotSha256: sha256(image), layoutSha256: sha256(tree) };
      }
      await writeFile(path.join(req.output, 'result.json'), JSON.stringify({ runId: req.runId, phase: req.phase, caseId: req.case.id,
        attempt: 1, scriptSha256: req.scriptSha256, status: 'EXECUTED', startedAt: now, finishedAt: now + 0.01,
        observations: first ? [{ assertionId: 'A1', branchId: 'B1', status: 'PASS', expected: '1234', actual: '1234', time: now }] : [], captures: [],
        branches: [{ id: 'B1', status: first ? 'EXECUTED' : 'NOT_RUN', triggeredAt: now, routeSteps: 1,
          startedAt: now, finishedAt: now + 0.01, dataState: { verifiedAt: now, expected: {}, actual: {} } },
        { id: 'B2', status: second ? 'BLOCKED' : 'NOT_RUN', reason: '第二个业务入口不可见',
          startedAt: now, finishedAt: now + 0.01, routeSteps: 1, failureStage: 'scenarios', failureCapture }] }));
    }
    const info = { name: 'example.app', applicationInfo: { apiTargetVersion: targetApi, apiCompatibleVersion: 22 }, versionCode: 1,
      hapModuleInfos: [{ name: 'entry', mainElementName: 'Ability' }] };
    return { exitCode: 0, stderr: '', stdout: args.includes('targets') ? 'fake-device' : args.includes('get') ? '26'
      : args.includes('dump') ? JSON.stringify(info) : args.includes('environment') ? '{}' : 'install bundle successfully' };
  };
  // New projects bind to the original build before any device session.
  const directDirectory = path.join(f.root, 'direct-comparison');
  await cp(directory, directDirectory, { recursive: true });
  const directPackages = path.join(directDirectory, 'packages');
  const casesFile = path.join(directDirectory, 'test-cases.json');
  const cases = structuredClone(plan.cases);
  const branch = cases.cases[0].branches[1];
  branch.trigger.push({ op: 'wait_visible', args: [{ text: '未就绪' }] });
  await writeFile(casesFile, JSON.stringify(cases));
  const seal = () => sealTestSpec(directDirectory, { beforeDirectory: directPackages });
  await assert.rejects(seal(), /C1\/B2\/trigger\[1\].*wait_visible/);
  await assert.rejects(readFile(path.join(directDirectory, 'semantic-baseline.json')), { code: 'ENOENT' });
  const invalidActions = branch.trigger;
  delete branch.trigger;
  branch.phaseTrigger = 'openTarget';
  cases.cases[0].phaseActions = { openTarget: { source: '阶段目标', before: [{ op: 'click', args: [{ key: 'input' }] }], after: invalidActions } };
  await writeFile(casesFile, JSON.stringify(cases));
  await assert.rejects(seal(), /C1\/B2\/phaseActions\.openTarget\.after\[1\].*wait_visible/);
  await writeFile(casesFile, JSON.stringify(plan.cases));
  const scriptsDirectory = path.join(directDirectory, 'scripts');
  await mkdir(scriptsDirectory, { recursive: true });
  const script = path.join(scriptsDirectory, 'C1.json'), program = JSON.parse(generateCaseTemplate(c));
  const first = program.branches[0];
  const read = { op: 'require_visible', args: [{ key: 'input' }], save: 'seen' };
  const trigger = { op: 'trigger_branch' };
  const check = { op: 'check', args: ['A1', { $ref: ['seen', 'attributes', 'text'] }] };
  first.verify_preconditions = [{ op: 'data_ready', args: [{}] }];
  first.scenarios = [read, trigger, check];
  await writeFile(script, JSON.stringify(program));
  await assert.rejects(seal(), /C1\/B1\/A1.*触发或状态变更后的设备观测/);
  await assert.rejects(readFile(path.join(directDirectory, 'semantic-baseline.json')), { code: 'ENOENT' });
  first.scenarios = [trigger, read, check];
  await writeFile(script, JSON.stringify(program));
  const preview = await sealTestSpec(directDirectory, { beforeDirectory: directPackages, checkOnly: true });
  assert.equal(preview.acceptance, false);
  assert.equal(preview.checkedBranches, 2);
  await assert.rejects(readFile(path.join(directDirectory, 'semantic-baseline.json')), { code: 'ENOENT' });
  const directSpec = await seal();
  assert.equal(preview.sha256, directSpec.sha256);
  assert.equal(directSpec.checkedBranches, 2);
  assert.equal(directSpec.checkedScriptAssertions, 1);
  assert.ok(directSpec.pendingChecks.some(item => item.branchId === 'B2' && item.assertionId === 'A2'));
  assert.ok(directSpec.pendingChecks.some(item => item.reason.includes('布局')));
  assert.equal((await json(directSpec.file)).schemaVersion, 3);
  const directAfter = { ...metadata, packagesDirectory: directPackages, phase: 'after', target: '26', semanticBaseline: directSpec.file };
  assert.equal((await checkBeforeTrials(directAfter, Infinity, { checkCurrent: true })).status, 'BASELINE_VERIFIED');
  await archiveFromReceipt((await build('26')).receiptPath, directAfter);
  await recordFixtureChanges(f);
  const directRun = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  await assert.rejects(executeRun(directRun, { ...config, trial: { phase: 'before', caseId: 'C1' },
    invoke: async () => assert.fail('正式对比模式不能启动试跑') }), /只执行正式对比/);
  const execution = await executeRun(directRun, { ...config, invoke });
  assert.equal(execution.status, 'FINISHED', execution.reason);
  assert.deepEqual(attempted, ['before', 'after'].map(phase => ({ phase, branches: ['B1', 'B2'] })));
  assert.equal((await auditRun(directRun)).counts.compared, 0); // B2 remained blocked.
  const automatic = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  const selection = { caseId: 'C1', branchId: 'B2' };
  const retried = await executeRun(automatic, { ...config, invoke, retryFrom: directRun, selection });
  assert.equal(retried.retryFrom.runId, execution.runId);
  assert.deepEqual(retried.retryFrom.selection, selection);
  assert.deepEqual((await auditRun(automatic)).retryFrom, retried.retryFrom);
  assert.deepEqual(retried.retryFrom.branches, [{ caseId: 'C1', branchId: 'B2' }]);
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B2'] })));
  const rowRun = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  await assert.rejects(executeRun(rowRun, { ...config, invoke, retryFrom: automatic,
    row: { sourceId: 'other', rowId: refs[0].rowId } }), /复验行不属于/);
  const attemptCount = attempted.length;
  await assert.rejects(executeRun(rowRun, { ...config, invoke, retryFrom: automatic, selection }), /相同原因连续受阻/);
  await assert.rejects(executeRun(rowRun, { ...config, invoke, retryFrom: directRun,
    selection: { caseId: 'C1', branchId: 'B1' } }), /无须设备复验/);
  await assert.rejects(executeRun(rowRun, { ...config, invoke, retryFrom: automatic, row: refs[0] }), /相同原因连续受阻/);
  assert.equal(attempted.length, attemptCount);
  await assert.rejects(readFile(path.join(rowRun, 'execution.json')), { code: 'ENOENT' });
  assert.equal((await checkRecoverySources(directRun, refs[0])).status, 'ORIGINAL_SOURCES_VERIFIED');
  const originalSource = path.join(f.project, 'entry', 'src', 'A.ets');
  const originalBytes = await readFile(originalSource);
  try {
    await writeFile(originalSource, 'changed after source');
    const precheck = await checkRecoverySources(directRun, refs[0]);
    assert.equal(precheck.status, 'ORIGINAL_SOURCES_BLOCKED');
    assert.match(precheck.reason, /原始before快照缺少相符证据文件.*A\.ets/);
  } finally {
    await writeFile(originalSource, originalBytes);
  }
  const correctedInvoke = async (executable, args) => {
    const result = await invoke(executable, args);
    if (args.includes('run')) {
      const request = await json(args.at(-1));
      const file = path.join(request.output, 'result.json'), record = await json(file);
      record.branches[1] = { ...record.branches[0], id: 'B2' };
      record.observations.push({ ...record.observations[0], assertionId: 'A2', branchId: 'B2' });
      await writeFile(file, JSON.stringify(record));
    }
    return result;
  };
  const { captureRetryProof } = await import('../../runtime/retry-proof.mjs');
  await assert.rejects(executeRun(rowRun,{...config,invoke,retryFrom:automatic,row:refs[0],retryEvidence:'已确认'}),/capture-retry/);
  const proof = await captureRetryProof(automatic,{caseId:'C1',branchId:'B2'},invoke);
  const file=path.join(automatic,proof.file), originalProof=await readFile(file);
  const retryProof = retryEvidence=>executeRun(rowRun,{...config,invoke,retryFrom:automatic,row:refs[0],retryEvidence});
  await assert.rejects(retryProof('retry-state/'+'0'.repeat(64)+'.json'),/ENOENT/);
  await writeFile(file,'{}');
  await assert.rejects(retryProof(proof.file),/摘要不符/);
  await writeFile(file,originalProof);
  await assert.rejects(executeRun(rowRun,{...config,invoke:async (exe,args)=>args.includes('check-state')
    ? {exitCode:1}:invoke(exe,args),retryFrom:automatic,row:refs[0],retryEvidence:proof.file}),/设备状态/);
  const rowRetry = await executeRun(rowRun, { ...config, invoke: correctedInvoke, retryFrom: automatic, row: refs[0],
    retryEvidence: proof.file });
  assert.equal(rowRetry.retryFrom.retryEvidence.sha256,proof.sha256);
  assert.deepEqual(rowRetry.retryFrom.row, refs[0]);
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B1', 'B2'] })));
  const regressionConfig = { ...config, packagesDirectory: directPackages, caseIds: ['C1'] };
  const latest = await prepareRegression(directRun, regressionConfig, directDirectory, { invoke });
  assert.equal(latest.sourceRun, rowRun);
  assert.equal(latest.requestedSource, directRun);
  const exact = await prepareRegression(directRun, regressionConfig, directDirectory, { invoke, exactSource: true });
  assert.equal(exact.sourceRun, directRun);
  const revisedScript = JSON.parse(generateCaseTemplate(c));
  const verifyEntry = { op: 'require_visible', args: [{ key: 'input' }] };
  revisedScript.branches[0].verify_preconditions.push(verifyEntry);
  const freezeRevision = () => freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: JSON.stringify(revisedScript) } });
  const unrelatedChange = await freezeRevision();
  await assert.rejects(executeRun(unrelatedChange, { ...config, invoke, retryFrom: automatic }), /相同原因连续受阻/);
  revisedScript.branches[1].verify_preconditions.push(verifyEntry);
  const fixedBranch = await freezeRevision();
  const resumed = await executeRun(fixedBranch, { ...config, invoke, retryFrom: automatic });
  assert.deepEqual(resumed.retryFrom.branches, [{ caseId: 'C1', branchId: 'B2' }]);
  const focused = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  await assert.rejects(executeRun(focused, { ...config, invoke, selection: { caseId: 'C1', branchId: 'unknown' } }), /有效的 case/);
  const selected = await executeRun(focused, { ...config, invoke, selection: { caseId: 'C1', branchId: 'B1' } });
  assert.equal(selected.status, 'FINISHED');
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B1'] })));
  const focusedAudit = await auditRun(focused);
  assert.equal(focusedAudit.counts.selected, plan.sources[0].rows.filter(row => row.selected).length);
  assert.equal(focusedAudit.counts.compared, 0);
  const lockedObservation = await observeBefore(config, directory, {
    invoke: (executable, args) => args.includes('observe-before')
      ? { exitCode: 1, stderr: '10106102 The device screen is locked during the application launch' }
      : invoke(executable, args),
  });
  assert.equal(lockedObservation.status, 'BLOCKED');
  assert.equal((await json(lockedObservation.file)).reasonCode, 'DEVICE_LOCKED');
  assert.equal(lockedObservation.acceptance, false);
  authorization.source='reply:second-baseline';
  await prepareSmokeScope(directory,scope,authorization);
  plan.spec=await json(path.join(directory,'test-spec.json'));
  const observation = await observeBefore(config, directory, { invoke });
  assert.equal(observation.status, 'OBSERVED', observation.reason);
  const startupSample = path.join(path.dirname(observation.file), 'startup-1.json');
  await writeFile(startupSample, '{}');
  await assert.rejects(sealTestSpec(directory, { beforeDirectory: packagesDirectory, observationFile: observation.file }),
    /原包观察证据缺失或变化.*startup-1/);
  await writeFile(startupSample, '{"state":"splash"}');
  const sealed = await sealTestSpec(directory, { beforeDirectory: packagesDirectory, observationFile: observation.file });
  assert.deepEqual(sealed.startupLayoutChecks.map(({ caseId, status, code }) => ({ caseId, status, code })),
    [{ caseId: 'C1', status: 'PENDING', code: 'LAYOUT_UNUSABLE' }]);
  assert.ok(sealed.pendingChecks.some(item => item.caseId === 'C1' && item.code === 'LAYOUT_UNUSABLE'));
  // Recreate the independent schema used by archived trial-based runs.
  const historical = await json(sealed.file);
  historical.schemaVersion = 2;
  historical.units = semanticUnits(plan, 2);
  historical.sha256 = semanticHash(historical.units);
  await writeFile(sealed.file, JSON.stringify(historical));
  const runtime = { ...config, semanticBaselineFile: sealed.file, scripts: { C1: generateCaseTemplate(c) } };
  const provisional = await freezeRun(directory, plan, runtime);
  // Reproduce a previously frozen manifest from before formalOnly was introduced.
  const legacyFile = path.join(provisional, 'manifest.json');
  const legacy = await json(legacyFile);
  delete legacy.formalOnly;
  const legacyBytes = JSON.stringify(legacy, null, 2) + '\n';
  await writeFile(legacyFile, legacyBytes);
  await writeFile(path.join(provisional, 'manifest-digest.json'), JSON.stringify({ sha256: sha256(legacyBytes) }));
  const trial = await executeRun(provisional, { ...config, trial: { phase: 'before', caseId: 'C1', branchId: 'B1' }, invoke });
  assert.equal(trial.phases.before.cases.C1.trialBranches.B1.status, 'READY');
  const after = { ...metadata, phase: 'after', target: '26', semanticBaseline: sealed.file, beforeTrials: [trial.executionFile] };
  await assert.rejects(checkBeforeTrials(after), /C1\/B2/);
  const failed = await executeRun(provisional, { ...config, trial: { phase: 'before', caseId: 'C1', branchId: 'B2' }, invoke });
  after.beforeTrials.push(failed.executionFile);
  const gate = await checkBeforeTrials(after, Infinity, { checkCurrent: true });
  assert.equal(gate.scopeStatus, 'PARTIAL');
  assert.deepEqual(gate.readyBranches, [{ caseId: 'C1', branchId: 'B1' }]);
  assert.equal(gate.deferredBranches[0].reason, '第二个业务入口不可见');
  await assert.rejects(checkBeforeTrials({ ...after, beforeTrials: [] }), /尚未覆盖|试跑/);
  c.preconditions.startAnchor = { key: 'corrected' };
  c.branches[0].trigger[0].args[0] = { key: 'new-label' };
  route.steps[0].desc = '定位描述修订';
  const afterBuild = await build('26');
  await archiveFromReceipt(afterBuild.receiptPath, after);
  const unqualified = await freezeRun(directory, plan, runtime);
  const blocked = await executeRun(unqualified, { ...config, invoke: async () => assert.fail('无准入分支时不得调用设备') });
  assert.equal(blocked.status, 'BLOCKED');
  assert.deepEqual(blocked.admission.map(item => item.status), ['NOT_ADMITTED', 'NOT_ADMITTED']);
  assert.equal((await auditRun(unqualified, { persist: false })).trialDiagnostics[0].branchId, 'B2');
  const final = await freezeRun(directory, plan, runtime);
  assert.deepEqual((await verifyRun(final)).manifest.packageIssues, []);
  assert.deepEqual(await readFile(beforeFile), original);
  const rejected = await executeRun(final, { ...config, trial: { phase: 'both', caseId: 'C1', branchId: 'B2' }, invoke });
  assert.equal(rejected.status, 'BLOCKED');
  assert.deepEqual(Object.keys(rejected.phases), ['before']);
  const paired = await executeRun(final, { ...config, trial: { phase: 'both', caseId: 'C1' }, invoke });
  assert.equal(paired.pairedTrial, 'READY');
  const official = await executeRun(final, { ...config, invoke });
  assert.equal(official.completedBranches, 2);
  assert.deepEqual(official.admission.map(item => [item.branchId, item.status]), [['B1', 'ADMITTED'], ['B2', 'NOT_ADMITTED']]);
  assert.deepEqual(attempted.slice(-4).map(item => item.branches), [['B1'], ['B1'], ['B1'], ['B1']]);
  const report = await auditRun(final);
  assert.equal(report.counts.selected, 2);
  assert.equal(report.executionProgress.completedBranches, 2);
  assert.equal(report.counts.compared, 0);
  assert.equal(report.admission[1].reason, '第二个业务入口不可见');
  const [diagnostic, retryDiagnostic] = report.trialDiagnostics;
  assert.equal(diagnostic.branchId, 'B2');
  assert.equal(diagnostic.failureStage, 'scenarios');
  assert.equal(diagnostic.routeSteps, 1);
  const [capture] = diagnostic.captures;
  assert.equal(capture.kind, 'failure');
  assert.equal(await readFile(path.join(final, capture.screenshot), 'utf8'), 'fake worker diagnostic');
  assert.equal(retryDiagnostic.branchId, 'B2');
  const retryPath = retryDiagnostic.captures[0].screenshot;
  assert.equal(retryPath.split(path.sep)[0], 'trials');
  assert.equal(report.phases.before.C1.captures.length, 0);
  const rendered = await renderTestReport(final, report);
  assert.match(rendered, /未准入分支的试跑诊断/);
  assert.match(rendered, /before-trial-diagnostics\/C1\/B2\/failure\/B2\.jpeg/);
  await writeFile(path.join(final, retryPath), 'changed diagnostic');
  assert.match((await auditRun(final)).trialDiagnostics[1].evidenceIssue, /哈希不一致/);
  c.branches[0].trigger = [{ op: 'wait', args: [1] }];
  await assert.rejects(freezeRun(directory, plan, runtime), /测试语义已变化/);
  const recovery = path.join(f.root, 'recovery');
  await mkdir(recovery);
  await cp(path.join(directory, 'sources.json'), path.join(recovery, 'sources.json'));
  await cp(path.join(packagesDirectory, 'before'), path.join(recovery, 'packages', 'before'), { recursive: true });
  await assert.rejects(prepareSmokeScope(recovery, scope, authorization), /原阶段目录已有 after/);
  await assert.rejects(readFile(path.join(recovery, 'test-spec.json')), { code: 'ENOENT' });
});

test('仅第二工程开始测试且审计前受阻，报告按工程区分统计，迟到事件使旧来源失效',async t=>{
  const a=await unifiedFixture(t,{allNoChange:true});
  const b=await unifiedFixture(t,{task:a.task,projectName:'Demo',allNoChange:true});
  const input=path.join(a.root,'usage.json');
  const config={taskId:a.task.taskId,cutoff:90000,completeTokens:true,completeTime:true,events:[
    {kind:'work',phase:'task',id:'main',startedAt:0,finishedAt:90000},
    {kind:'work',phase:'test',id:'run',projectKey:b.layout.projectKey,startedAt:5000,finishedAt:15000},
    {kind:'model',phase:'test',id:'model',projectKey:b.layout.projectKey,tokens:523,startedAt:5000,finishedAt:15000}]};
  async function update() {
    await writeFile(input,JSON.stringify(config));
    await reportCli(['usage','--task',a.task.taskFile,'--input',input]);
  }
  await update();
  const report=await a.render(),dir=path.dirname(report.output);
  assert.doesNotMatch(await readFile(report.output,'utf8'),/整个任务（含测试验证）|总耗时/);
  const main=await readFile(path.join(dir,'test-report.html'),'utf8');
  assert.match(main,/全部工程.*10 秒.*523/);
  assert.match(main,/首个登记工程未进入/);
  assert.match(main,/class="hero-top" data-status="neutral"/);
  const detail=await readFile(path.join(dir,'test-report-'+b.layout.projectKey+'.html'),'utf8');
  assert.match(detail,/当前工程.*10 秒.*523/);
  assert.match(detail,/尚无可用设备审计/);
  assert.match(detail,/class="hero-top" data-status="warning"/);
  const usageFile=path.join(a.task.taskDirectory,'.internal','report-usage.json');
  const published=await readFile(usageFile,'utf8');
  const verified=await csv(['verify',...a.args]);
  assert.equal(verified.reportSourceStatus,'MATCH');
  assert.deepEqual(verified.usage,report.usage);
  const {total,breakdown}=JSON.parse(published).summary;
  assert.deepEqual([total.tokens,total.durationMs],[verified.usage.tokens,verified.usage.durationMs]);
  assert.deepEqual(breakdown.test,{tokens:523,durationMs:10000});
  assert.equal(await readFile(usageFile,'utf8'),published);
  config.events.push({kind:'model',phase:'test',projectKey:b.layout.projectKey,id:'late',tokens:40,startedAt:6000,finishedAt:7000});
  await update();
  await assert.rejects(csv(['verify',...a.args]),/来源已变化|过期/);
  await a.render();
  assert.match(await readFile(path.join(dir,'test-report.html'),'utf8'),/全部工程.*563/);
  const session=path.join(a.root,'export.json'), sessionID='fixture';
  await writeFile(session,JSON.stringify({info:{id:sessionID},messages:[80000,96000].map((completed,i)=>({
    info:{role:'assistant',id:String(i),sessionID,time:{created:completed-10,completed},tokens:{total:400}},
    parts:[{type:'step-finish',tokens:{total:400}}]}))}));
  const refresh=()=>reportCli(['refresh-usage','--task',a.task.taskFile,'--session',session,'--session-id',sessionID]);
  const first=await refresh();
  assert.equal(first.usage.total.tokens,963);
  assert.equal(first.usage.cutoff,90000);
  assert.equal((await refresh()).usage.sha256,first.usage.sha256);
  assert.equal((await csv(['verify',...a.args])).reportSourceStatus,'MATCH');
  const refreshed=await json(usageFile);
  assert.equal(refreshed.summary.total.tokens,963);
  assert.equal(refreshed.summary.breakdown.test.tokens,563);
});
