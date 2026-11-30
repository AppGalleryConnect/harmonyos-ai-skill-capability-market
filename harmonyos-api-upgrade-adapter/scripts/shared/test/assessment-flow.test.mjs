import { prepareRegression } from '../../runtime/regression.mjs';
import { caseSnapshot } from './fixtures/runtime/plan.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { main as csv } from '../../csv/cli.mjs';
import { initTask, importTaskCsv } from '../platform/task-context.mjs';
import { UPGRADE_HEADERS, stringifyCsv, parseCsv } from '../format/csv.mjs';
import { singleLineUpgradeDescription } from '../format/upgrade-results.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { prepareReport } from '../../report/prepare.mjs';
import { renderReport } from '../../report/render.mjs';
import { importAssessment, recordApproval } from '../../csv/assessment.mjs';
import { withReceiptOutput } from '../../csv/storage.mjs';
import { main as reportCli } from '../../report/cli.mjs';
import { readTaskView, extractBuildProblems, locateBuildProblems, buildProblemKey, compileNotRunGap } from '../platform/task-view.mjs';
import { taskProject } from '../platform/group-results.mjs';
import { renderSpec } from '../platform/spec-source.mjs';
import { fixture as runtimePlan } from './fixtures/runtime/plan.mjs';
import { createSource } from '../../runtime/contracts.mjs';
import { taskPageBinding, preparePageScope, verifyPageScope } from '../../runtime/page-scope.mjs';
import { prepareSmokeScope, verifySmokeScope, taskSmokeBinding } from '../../runtime/smoke-scope.mjs';
import { observeBefore } from '../../runtime/before-observation.mjs';
import { archiveFromReceipt, checkBeforeTrials } from '../../runtime/phase-archive.mjs';
import { renderTestReport } from '../../runtime/report-html.mjs';
import { auditRun } from '../../runtime/report.mjs';
import { executeRun } from '../../runtime/execute.mjs';
import { sealTestSpec } from '../../runtime/semantic-baseline.mjs';
import { runBuild } from '../../toolchain/build.mjs';
import { hap } from './fixtures/runtime/hap.mjs';
import { generateCaseTemplate } from '../../runtime/generate.mjs';
import { archivePackage, verifyRun, freezeRun } from '../../runtime/runs.mjs';
import { taskForOutput, writeTaskRuntimeCsv } from '../../runtime/task-csv.mjs';

const json = async file => JSON.parse(await readFile(file, 'utf8'));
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
  const args = ['--task',task.taskFile,'--project',project,'--mode','upgrade'];
  const prepared = await csv(['prepare',...args]);
  if (!prepared.groups.length) return {root,project,task,layout,args,ids:[],draft:{items:[]}};
  const groupId = prepared.groups[0].id, groupFile = path.join(layout.deliveryDirectory,prepared.groups[0].record);
  const draftFile = path.join(root,'assessment.json');
  await csv(['draft-assessment',...args,'--group',groupId,'--output',draftFile]);
  const draft = await json(draftFile), ids = draft.items[0].rowIds;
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
  await writeFile(file,JSON.stringify({plan,answer:'Toast接受新材质',source:'conversation:reply-1',approvedItems:[item]}));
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
});

test('33 Toast rows can approve either choice or decline in one spec with auditable evidence', async t => {
  for (const choice of ['toast-keep', 'toast-accept', 'decline']) await t.test(choice, async t => {
    const f = await imported(t,{rowCount:135,toastCount:33}), rowIds = f.ids.slice(101,134);
    const scope = {groupId:f.groupId,rowIds,assessmentSha256:f.received.assessmentSha256};
    const primary = {id:'toast-keep',action:'APPLY_APPROVED_CHANGE',description:'保留旧材质'};
    const alternative = {id:'toast-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'};
    const plan = await proposal(f,[{...scope,...primary,alternative}],[],'spec.md');
    const original = await readFile(plan,'utf8');
    assert.match(original,/toast-keep.*保留旧材质[\s\S]*toast-accept.*接受新材质/);
    assert.match(original,/原始行 33 条/);
    const details = original.split('## 方案项与原始行范围')[1].split('## 共享修改')[0];
    for (const id of rowIds) assert.equal(details.split(id).length,2);
    assert.equal((await csv(['validate',...f.args])).pendingCount,33);

    const input = path.join(f.root,'decision.json');
    const request = {plan,answer:`选择 ${choice}`,source:'conversation:toast-choice'};
    const submit = async (fields, command='record-approval') => {
      await writeFile(input,JSON.stringify({...request,...fields}));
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
    const confirmed = (await readFile(plan,'utf8')).split('## 用户确认')[1];
    assert.match(confirmed,new RegExp(`- ${saved.id} ${choice==='decline' ? '未实施' : '已批准'}`));
    assert.doesNotMatch(confirmed,/待确认/);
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
    const metric = choice===primary.id ? '获批修复' : '接受新行为';
    if (choice==='decline') assert.match(html,/明确不实施 33 行/);
    else assert.match(html,new RegExp(`metric-decisions">${metric} 33 行`));
    assert.doesNotMatch(html,/无法核对用户决定的方案来源/);

    if (choice===alternative.id) {
      const replacement = await proposal(f,[{...scope,...primary,id:'toast-keep-v2'}],[],'spec-v2.md');
      const updated = (await json(f.layout.progressPath)).decisions.repair;
      assert.deepEqual(updated.supersededItems,[alternative.id]);
      assert.equal(updated.plan,replacement);
      assert.equal((await submit({plan:replacement,approvedItemIds:['toast-keep-v2'],answer:'改为保留旧材质'})).rowCount,33);
      assert.equal(await readFile(saved.plan,'utf8'),original);
      assert.match(await readFile(plan,'utf8'),/toast-accept 已批准/);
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
  assert.equal(rows[101]['评估结论'], '可选适配');
  assert.equal(rows[101]['处理结论'], '无需适配');
  assert.match(rows[101]['处理说明'],/Toast无背景覆盖[\s\S]*用户明确接受/);
  assert.match(await readFile(delivered.output,'utf8'),/可选适配<span class="metric-decisions">接受新行为 14 行<\/span><\/dt><dd>14/);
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
  await writeFile(approvalFile, JSON.stringify({ plan, answer: '批准这两个调用', source: 'reply', approvedItems: [item] }));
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
  const source = parseCsv(await readFile(f.layout.rawCsv, 'utf8'));
  assert.ok(source.headers.includes('Fixed'));
  assert.ok(!parsed.headers.includes('Fixed'));
  parsed.rows[0]['评估结论'] = '必须适配';
  await writeFile(f.layout.adaptedCsv, stringifyCsv(parsed.headers, parsed.rows));
  await assert.rejects(csv(['verify',...f.args]), /评估结论/);
  parsed.rows[0]['评估结论'] = '无需适配';
  parsed.rows[0]['处理说明']='被更改'; await writeFile(f.layout.adaptedCsv,stringifyCsv(parsed.headers,parsed.rows));
  await assert.rejects(csv(['verify',...f.args]),/CSV|结果表/);
  await writeFile(f.layout.adaptedCsv,original);
  const savedProgress=await readFile(f.layout.progressPath), legacy=JSON.parse(savedProgress);
  delete legacy.delivery.reportInputs; await writeFile(f.layout.progressPath,JSON.stringify(legacy));
  const legacyRows = parseCsv(original.toString()).rows.map((row, index) => ({ ...row, Fixed: source.rows[index].Fixed }));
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
  await writeFile(approvalFile,JSON.stringify({plan,answer:'批准这个调用',source:'reply:2',approvedItems:[{
    id:'apply-one',groupId:f.groupId,rowIds:[f.ids[101]],action:'APPLY_APPROVED_CHANGE',assessmentSha256:f.received.assessmentSha256,
  }]}));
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
  assert.equal(rows[43]['评估结论'],'无需适配'); assert.equal(rows[43]['处理结论'],'无需适配');
  assert.equal((await json(f.groupFile)).rowResults[43].category, '范围外');
  assert.ok(rows.slice(70).every(row=>row['评估结论']==='可选适配'));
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

test('a generated spec shows full IDs, rejects approval expansion and keeps approved snapshots', async t => {
  const f=await imported(t);
  const item={id:'toast',groupId:f.groupId,rowIds:f.ids.slice(101,113),action:'ACCEPT_NEW_BEHAVIOR',assessmentSha256:f.received.assessmentSha256};
  const plan=await proposal(f,[{...item,description:'仅接受这十二条原始行'}]);
  const file=path.join(f.root,'approval-exact.json');
  const request={plan,answer:'批准toast',source:'conversation:actual',approvedItems:[{...item,rowIds:f.ids.slice(101,115)}]};
  await writeFile(file,JSON.stringify(request));
  const before=await readFile(f.layout.progressPath);
  await assert.rejects(csv(['record-approval',...f.args,'--input',file]),/范围|明细/);
  assert.deepEqual(await readFile(f.layout.progressPath),before);
  request.approvedItems=[item]; await writeFile(file,JSON.stringify(request));
  await csv(['record-approval',...f.args,'--input',file]);
  const approved=(await json(f.layout.progressPath)).decisions.repair.approvedItems[0];
  assert.notEqual(approved.plan,plan);
  const snapshot=await readFile(approved.plan);
  assert.equal(sha256(snapshot),approved.specSha256);
  const text=await readFile(plan,'utf8');
  assert.match(text,/全部批准/); assert.match(text,/conversation:actual/);
  for (const id of item.rowIds) assert.ok(text.includes(id));
  await csv(['record-approval',...f.args,'--input',file]);
  assert.deepEqual(await readFile(approved.plan),snapshot);
  await writeFile(plan,text+'业务方案被修改');
  await assert.rejects(csv(['write',...f.args]),/方案|spec/);
});

test('an empty scan supports target-only approval, confirmation recovery and build evidence', async t => {
  const f=await fixture(t,{rowCount:0}), plan=await proposal(f,[],[{id:'target',description:'default target 13 → 26，compatible 保持 13'}]);
  const file=path.join(f.root,'config-approval.json');
  await writeFile(file,JSON.stringify({plan,answer:'批准target',source:'reply-config',approvedItems:[],approvedSharedItems:['target']}));
  const options={taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade',input:file};
  await assert.rejects(recordApproval(options,{afterProgress:()=>{throw new Error('fixture确认写入中断');}}),/中断/);
  await assert.rejects(csv(['write',...f.args]),/未同步/);
  await csv(['record-approval',...f.args,'--input',file]);
  assert.match(await readFile(plan,'utf8'),/全部批准/);
  assert.equal((await json(f.layout.progressPath)).decisions.repair.approvedSharedItems.length,1);
  await csv(['write',...f.args]);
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
  const recorded = await csv(['record-verification',...f.args,'--input',proof]);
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
  await writeFile(file,JSON.stringify({plan:path.join(alias,path.basename(plan)),answer:'批准',source:'alias-reply',approvedItems:[{...item,rowIds:[...item.rowIds].reverse()}]}));
  await csv(['record-approval',...f.args,'--input',file]);
  const repair=(await json(f.layout.progressPath)).decisions.repair;
  assert.deepEqual(repair.approvedItems[0].rowIds,item.rowIds);
  await writeFile(repair.approvedItems[0].plan,'被改写的批准快照');
  await assert.rejects(csv(['validate',...f.args]),/快照已变化/);
});

test('approval publication preserves an external spec edit after progress has been saved', async t => {
  const f=await imported(t), plan=await proposal(f,[],[{id:'target',description:'target配置修改'}]);
  const file=path.join(f.root,'config-edit.json');
  await writeFile(file,JSON.stringify({plan,answer:'批准',source:'reply',approvedItems:[],approvedSharedItems:['target']}));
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
async function assertUnified(f) {
  const progress=await json(f.layout.progressPath), rows=parseCsv(await readFile(progress.delivery.adaptedCsv,'utf8')).rows;
  const html=await readFile(progress.delivery.report,'utf8');
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  for (const [index,row] of rows.entries()) {
    const table=html.match(new RegExp(`<tr data-source="app" data-row-id="${f.ids[index]}"[^>]*>([\\s\\S]*?)</tr>`))?.[1];
    assert.ok(table,`missing row ${index}`);
    const description=view.projectedRows[index]['处理说明'];
    assert.equal(row['处理说明'],singleLineUpgradeDescription(description));
    assert.ok(table.includes(escapeHtml(description)),'HTML完整依据');
    for (const key of ['评估结论','处理结论','后续事项']) if(row[key]) assert.ok(table.includes(escapeHtml(row[key])),key);
  }
  assert.equal((await csv(['verify',...f.args])).reportSourceStatus,'MATCH');
  return {progress,rows,html};
}

test('explicit no-implementation delivers spec, CSV and HTML from one source without touching project files',async t=>{
  const f=await unifiedFixture(t), source=path.join(f.project,'entry','src','A.ets'), config=path.join(f.project,'build-profile.json5');
  const before=await Promise.all([source,config,f.layout.rawCsv].map(file=>readFile(file)));
  const decision=path.join(f.root,'decline.json');
  await writeFile(decision,JSON.stringify({plan:f.plan,answer:'只看评估方案，全部不实施',source:'conversation:no-implementation',declinedItems:f.items.map(item=>item.id)}));
  await csv(['record-decision',...f.args,'--input',decision]);
  await csv(['record-decision',...f.args,'--input',decision]);
  await f.render(); const {rows,html}=await assertUnified(f);
  assert.deepEqual(rows.map(row=>row['处理结论']),['未实施','未实施','无需适配']);
  assert.deepEqual(rows.map(row=>row['评估结论']),['必须适配','可选适配','无需适配']);
  assert.match(html,/明确不实施 2 行/); assert.match(html,/无需修复批准 1 行/);
  assert.match(await readFile(f.plan,'utf8'),/不实施方案/); assert.match(html,/NOT_RUN/);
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
  // U03：评估阶段即可登记已核实字段；目标未确认时留待后续补记。
  await csv(['record-versions',...f.args,'--input',await write({oldTarget:'未配置（由 compatible 兜底）',compatible:'5.0.4(16)',oldCompatible:'5.0.4(16)'})]);
  assert.equal((await json(f.layout.progressPath)).versions.compatible,'5.0.4(16)');
  const mid=await csv(['validate',...f.args]);
  assert.deepEqual(mid.versionPending,['目标 target']);
  const decision=path.join(f.root,'decline.json');
  await writeFile(decision,JSON.stringify({plan:f.plan,answer:'本轮仅扫描评估，全部不实施',source:'conversation:round-4',declinedItems:f.items.map(item=>item.id)}));
  await csv(['record-decision',...f.args,'--input',decision]);
  await f.render();
  const html=await readFile((await json(f.layout.progressPath)).delivery.report,'utf8');
  assert.match(html,/target 未配置（由 compatible 兜底） → 未知/);
  assert.match(html,/最低兼容 5\.0\.4\(16\)/);
  assert.equal((html.match(/配置记录待补齐/g)??[]).length,2);
  await csv(['record-versions',...f.args,'--input',await write({target:'26.0.0(26)',configurationImplementation:'仅扫描评估，配置保持原状'})]);
  const {participant}=await taskProject({taskFile:f.task.taskFile,projectPath:f.project,mode:'upgrade'});
  const view=await readTaskView(participant,'upgrade',{strict:true});
  assert.deepEqual(view.versionPending,[]);
  assert.equal(view.reportData.configuration.implementation,'仅扫描评估，配置保持原状');
  assert.equal((await csv(['validate',...f.args])).versionPending,undefined);
});

test('partial implementation, declined items and pending answers retain independent row states',async t=>{
  const f=await unifiedFixture(t), file=path.join(f.root,'mixed.json');
  await writeFile(file,JSON.stringify({plan:f.plan,answer:'修第一项，第二项不实施',source:'reply:mixed',approvedItemIds:['item-0'],declinedItems:['item-1']}));
  const receiptFile = path.join(f.root, '决定回执.json');
  const decision = await csv(['record-decision',...f.args,'--input',file,'--receipt-output',receiptFile]);
  assert.deepEqual(await json(receiptFile), { ok: true, result: decision });
  await csv(['update-resolution',...f.args,'--group',f.groupId,'--input',await resolution(f,{rowIds:[f.ids[0]],approvalId:'item-0',outcome:'MODIFIED',changes:['本行显式修复'],reportSummary:'已按方案保留原体验',next:'待真实构建'})]);
  await f.render(); const {rows,html}=await assertUnified(f);
  assert.match(html,/已批准实施 1 行/); assert.match(html,/明确不实施 1 行/); assert.match(html,/无需修复批准 1 行/);
  assert.match(html,/必须适配<span class="metric-decisions">获批修复 1 行<\/span><\/dt><dd>1/);
  assert.match(html,/可选适配<\/dt><dd>1/);
  const card = html.match(/<section class="panel" aria-labelledby="key-decisions-title">([\s\S]*?)<\/section>/)[1];
  assert.match(card,/关键决策点 <span class="caption">· 1 项/);
  assert.match(card,/item-0 · 修复调用 0[\s\S]*item-1 · 修复调用 1[\s\S]*item-0 · 已批准实施 1 行[\s\S]*item-1 · 明确不实施 1 行/);
  assert.match(card,/reply:mixed/);
  assert.doesNotMatch(card,/明确选择是否保留旧体验|无需修复批准/);
  assert.match(html, /实际改动 · 1 项<\/h3>[\s\S]*?已适配 1 行<p class="caption">已按方案保留原体验/);
  assert.match(html, /待处理原始行 1 条 · 遗留事项/);
  assert.doesNotMatch(html, /本工程本次命中的评估与修复结果|各项可能重叠/);
  assert.deepEqual(rows.map(row=>row['处理结论']),['已适配','未实施','无需适配']);
  assert.equal(rows[0]['后续事项'],'待真实构建'); assert.equal(rows[1]['后续事项'],'');
  const g=await unifiedFixture(t), pending=path.join(g.root,'partial.json');
  await writeFile(pending,JSON.stringify({plan:g.plan,answer:'第一项不实施，第二项暂未决定',source:'reply:partial',declinedItems:['item-0']}));
  await csv(['record-decision',...g.args,'--input',pending]); await g.render();
  const pendingReport=await assertUnified(g);
  assert.deepEqual(pendingReport.rows.map(row=>row['处理结论']),['未实施','待决策','无需适配']);
  assert.match(pendingReport.html,/待批准：1 行未取得明确批准/);
  const pendingCard = pendingReport.html.match(/aria-labelledby="key-decisions-title">([\s\S]*?)<\/section>/)[1];
  assert.match(pendingCard,/item-0 · 明确不实施 1 行/);
  assert.doesNotMatch(pendingCard,/item-1|待批准/);
});

test('相同变更与 rowId 在联合报告按工程核对用户答复', async t => {
  const f = await unifiedFixture(t);
  const g = await unifiedFixture(t, {task:f.task, projectName:'other'});
  assert.deepEqual(f.ids, g.ids);
  const item = { ...f.items[0], id:'approved-change', description:'修复 <样式> & 保留视觉' };
  const plan = await proposal(f, [item, f.items[1]], [{id:'sdk', description:'共享配置修改'}]);
  const answer = path.join(f.root, 'decision.json');
  await writeFile(answer, JSON.stringify({plan, answer:'同意', source:'reply:app', approvedItemIds:[item.id], approvedSharedItems:['sdk']}));
  await csv(['record-decision', ...f.args, '--input', answer]);
  await csv(['record-decision', ...f.args, '--input', answer]);
  await f.render();
  const {html} = await assertUnified(f);
  const card = html.match(/aria-labelledby="key-decisions-title">([\s\S]*?)<\/section>/)[1];
  assert.match(card, /关键决策点 <span class="caption">· 1 项[\s\S]*修复 &lt;样式&gt; &amp; 保留视觉[\s\S]*reply:app/);
  assert.doesNotMatch(card, /other|item-1|共享配置修改/);
  assert.match(html, /必须适配<span class="metric-decisions">获批修复 1 行<\/span><\/dt><dd>2/);
  assert.match(html, /可选适配<\/dt><dd>2/);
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
  await writeFile(approvalFile, JSON.stringify({ plan, answer: '批准两项', source: 'reply:42', approvedItemIds: items.map(item => item.id) }));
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
  const alias = path.join(f.root, '分组别名');
  await symlink(path.dirname(f.groupFile), alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const existing of [f.task.taskFile, f.draftFile, f.layout.rawCsv, path.join(alias, path.basename(f.groupFile))]) {
    const bytes = await readFile(existing);
    await assert.rejects(csv([...args, '--receipt-output', existing]), /回执输出已存在/);
    assert.deepEqual(await readFile(existing), bytes);
  }
  assert.deepEqual(await readFile(f.groupFile), before);
  const output = path.join(f.root, '回执.json');
  await assert.rejects(withReceiptOutput('import-assessment', output, async () => {
    const result = await csv(args);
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
});

test('approval IDs reject ambiguous, unknown, duplicate, conflicting and stale selections', async t => {
  const f = await unifiedFixture(t), input = path.join(f.root, '批准选择.json');
  const submit = async selection => {
    await writeFile(input, JSON.stringify({ plan: f.plan, answer: '实际答复', source: 'reply:ids', ...selection }));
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
  await assert.rejects(submit({ approvedItemIds: ['item-1'] }), /当前原始评估来源/);
});

test('analysis-only and zero-row tasks generate pure assessment specs without invented modifications',async t=>{
  for (const rowCount of [3,0]) {
    const f=await unifiedFixture(t,{allNoChange:true,rowCount});
    assert.match(await readFile(f.plan,'utf8'),/无需实施批准/);
    await f.render(); assert.equal((await assertUnified(f)).rows.length,rowCount);
  }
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
    assert.match(first.html,/class="hero-status">API 影响评估已完成<\/span>/);
    assert.match(first.html,/data-label="编译构建">原工程编译状态未验证<\/td>/);
    assert.doesNotMatch(first.html,/未执行编译构建/);
    assert.match(first.html,/尚未提供针对性测试建议/);
    const progress=await json(f.layout.progressPath);
    progress.testSuggestions=['搜索页：在phone API 20以上切换搜索态与非搜索态，截图确认 <阴影> & 文本完整'];
    await writeFile(f.layout.progressPath,JSON.stringify(progress));
    await assert.rejects(csv(['verify',...f.args]),/测试建议已变化/);
    await f.render();
    const second=await assertUnified(f), after=await csv(['validate',...f.args]);
    assert.deepEqual(second.rows,first.rows);
    for (const key of ['pendingCount','unresolvedCount','nextCount','reviewCount']) assert.equal(after[key],before[key]);
    assert.equal(after.pendingCount,0);
    assert.match(second.html,/搜索页：在phone API 20以上/);
    assert.match(second.html,/&lt;阴影&gt; &amp; 文本完整/);
    assert.match(second.html,/原工程编译状态未验证/);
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
  assert.match(after.html,/编译构建：PASS/);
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
  assert.match(single.html,/编译构建：PASS/); assert.deepEqual(single.rows,before.rows);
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
  assert.match(first.html,/编译构建：PASS/); assert.deepEqual(await readFile(f.groupFile),groupBefore);
  await writeFile(receipt,JSON.stringify({status:'BUILD_FAILED',install:stage,build:{...stage,exitCode:2,status:'FAILED'}}));
  await assert.rejects(csv(['verify',...f.args]),/变化|来源|不一致/);
  await f.render(); const second=await assertUnified(f); assert.match(second.html,/UNVERIFIED/);
  assert.ok(second.rows.every(row=>!row['处理说明'].includes('编译构建 PASS')));
  const remaining=second.html.slice(second.html.indexOf('<section class="panel" aria-labelledby="follow-up-title">'));
  assert.match(remaining,/验证证据缺失或变化，需补齐/);
  for (const [index, id] of f.ids.entries()) {
    assert.ok(remaining.includes(`href="#scan-row-0-${index + 1}"`));
    assert.ok(!remaining.includes(id));
  }
  // Keep the assessment immutable: configuration is also part of the recorded verification inputs.
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}],app:{products:[]}}');
  await csv(['record-verification',...f.args,'--input',input]);
  await f.render(); const failed=await assertUnified(f);
  assert.match(failed.html,/编译构建：FAIL/);
  assert.match(failed.html.slice(failed.html.indexOf('id="follow-up-title"')),/build 验证未通过或证据不足/);
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}]}');
  await f.render(); const stale=await assertUnified(f);
  assert.match(stale.html,/编译构建：STALE/);
  assert.match(stale.html.slice(stale.html.indexOf('id="follow-up-title"')),/build 验证已过期，需重新执行/);
});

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
  assert.match(skipped.html,/编译构建：PASS/);
  assert.match(skipped.html,/<p>编译构建：PASS；用户跳过依赖下载后直接编译<\/p>/);
  assert.match(skipped.html,/<details><summary>完整日志文件<\/summary>[\s\S]*skip-install-build\/receipt\.json/);
  assert.match(skipped.html,/依赖下载已跳过（用户决定）：构建在现有依赖状态下执行/);
  assert.doesNotMatch(skipped.html,/构建问题 ·/);
  assert.match(skipped.html,/· PASS · 依赖下载已跳过<\/span>/);
  assert.match(skipped.html,/data-label="编译构建">PASS；依赖下载已跳过<\/td>/);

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
  assert.match(failed.html,/编译构建：FAIL/);
  // 没有带文件位置的报错：不出表格，标题点明未定位到文件，日志行默认展开，日志文件链接折叠。
  assert.match(failed.html,/<p>编译构建：FAIL；跳过下载后编译失败<\/p>/);
  assert.match(failed.html,/<p class="caption">构建问题 · 2 行日志（未定位到文件）<\/p>/);
  assert.doesNotMatch(failed.html,/<table class="project-table" style="margin-top:8px">/);
  assert.match(failed.html,/<details open><summary>其余日志行 · 2 条<\/summary>/);
  assert.match(failed.html,/<\/details><details><summary>完整日志文件<\/summary><div class="detail-body"><p class="caption"><a href="[^"]+receipt\.json">receipt\.json<\/a>/);
  assert.match(failed.html,/依赖下载相关 · 1 条<\/p><ul class="todo-list"><li><span class="caption">\[build · stdout · L1\]<\/span> ERROR: Cannot find module &quot;@ohos\/lib&quot; from oh_modules<\/li><\/ul>/);
  assert.match(failed.html,/其他构建问题 · 1 条<\/p><ul class="todo-list"><li><span class="caption">\[build · stderr · L1\]<\/span> ERROR: Page imported symbol not found<\/li><\/ul>/);
  assert.match(failed.html,/· FAIL · 构建问题 2 行 · 依赖下载已跳过<\/span>/);
  assert.match(failed.html,/data-label="编译构建">FAIL；依赖下载已跳过<\/td>/);
});

test('旧任务缺少前置选择时保留原构建证据要求与真实答复',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true});
  const initial=await json(f.layout.progressPath);
  delete initial.decisions.baselineBuild;
  initial.versions={oldTarget:'20',target:'26',compatible:'20'}; initial.configurationImplementation='未修改，保持原配置';
  await writeFile(f.layout.progressPath,JSON.stringify(initial));
  await f.render();
  const unbuilt=await assertUnified(f);
  assert.match(unbuilt.html,/class="hero-status">部分完成 · 存在证据缺口<\/span>/);
  assert.match(unbuilt.html,/待处理原始行 0 条 · 遗留事项 1 条/);
  assert.match(unbuilt.html,/<li>未执行编译构建：没有登记构建回执，不表示编译通过<\/li>/);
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
  assert.match(withReason.html,/<li>未执行编译构建：没有登记构建回执，不表示编译通过；验证安排答复：用户要求本轮不构建<\/li>/);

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
  assert.doesNotMatch(built.html,/未执行编译构建/);
  assert.match(built.html,/class="hero-status">逐行结果已整理<\/span>/);
  assert.equal(built.progress.delivery.reportStatus,'DELIVERED');
  assert.deepEqual((await csv(['verify',...f.args])).gaps,[]);
});

test('仅扫描评估的报告区分默认值、已提问和明确跳过前置构建', async t => {
  const f = await unifiedFixture(t, { allNoChange: true, rowCount: 0 });
  for (const [decision, expected] of [
    [{}, '未记录前置构建提问或答复'],
    [{ asked: true }, '已询问前置构建，尚未记录用户答复'],
    [{ asked: true, answer: '直接扫描并评估', source: '宿主提问' }, '用户选择跳过前置构建：直接扫描并评估'],
    [{ answer: '不用编译原工程', source: '任务请求' }, '用户选择跳过前置构建：不用编译原工程'],
  ]) {
    const progress = await json(f.layout.progressPath);
    progress.decisions.baselineBuild = { action: 'SKIP', ...decision };
    await writeFile(f.layout.progressPath, JSON.stringify(progress));
    await f.render();
    const { html } = await assertUnified(f);
    assert.ok(html.includes(expected));
    assert.match(html, /原工程编译状态未验证/);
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
  assert.match(failed.html,/基线构建（适配前）：FAIL/);
  // 没登记原因与解决方案：标题和章节摘要标出，遗留事项记缺口，日志行默认展开，不出表格。
  assert.match(failed.html,/id="verification-0">\d+\. 独立验证 <span class="caption">· FAIL · 编译错误 1 处 · 1 处未登记分析<\/span>/);
  assert.match(failed.html,/<p class="caption">构建问题 · 1 处编译错误，其中 1 处未登记原因与解决方案；另有 1 行未定位到文件的日志<\/p>/);
  assert.match(failed.html,/<li>1 处编译错误未登记原因与解决方案：entry\/src\/A\.ets:19<\/li>/);
  assert.doesNotMatch(failed.html,/<table class="project-table" style="margin-top:8px">/);
  assert.match(failed.html,/<details open><summary>其余日志行 · 2 条<\/summary>/);
  assert.match(failed.html,/\[build · stderr · L1\]<\/span> ERROR: Failed to compile entry\/src\/A\.ets:19:7<br>At File: \/p\/entry\/src\/A\.ets:19:7<\/li>/);
  assert.match(failed.html,/\[build · stdout · L2\]<\/span> 编译失败：ArkTS 编译错误/);
  assert.doesNotMatch(failed.html,/\x1b/);
  assert.match(failed.html,/<details><summary>完整日志文件<\/summary><div class="detail-body"><p class="caption"><a href="[^"]+receipt\.json">receipt\.json<\/a>/);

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
  assert.match(analyzed.html,/<p class="caption">构建问题 · 1 处编译错误<\/p>/);
  assert.match(analyzed.html,/<table class="project-table" style="margin-top:8px"><colgroup><col style="width:22%"><col style="width:30%"><col style="width:24%"><col style="width:24%"><\/colgroup><thead><tr><th scope="col">位置<\/th><th scope="col">错误<\/th><th scope="col">原因<\/th><th scope="col">解决方案<\/th><\/tr><\/thead><tbody>/);
  assert.match(analyzed.html,/<tr><td data-label="位置"><code class="path">entry\/src\/A\.ets:19:7<\/code><\/td><td data-label="错误">ERROR: Failed to compile entry\/src\/A\.ets:19:7<\/td><td data-label="原因">A\.ets 第 19 行调用的接口在 SDK 26 中签名已变化<\/td><td data-label="解决方案">按 SDK 26 的声明调整调用参数<\/td><\/tr>/);
  assert.match(analyzed.html,/<tr><td data-label="位置">未定位到文件<\/td><td data-label="错误">编译失败：ArkTS 编译错误<\/td><td data-label="原因">上一处编译错误的汇总行<\/td><td data-label="解决方案">修复上面的编译错误后重新构建<\/td><\/tr>/);
  assert.match(analyzed.html,/· FAIL · 编译错误 1 处<\/span>/);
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
  assert.match(passed.html,/基线构建（适配前）：PASS/);
  assert.doesNotMatch(passed.html,/构建问题/);
  assert.equal(passed.progress.verificationSources.length,1);
  assert.deepEqual(passed.progress.verificationSources[0].rowIds,[]);
  // 回执被重新登记后旧分析随之丢弃：新构建的报错需要重新分析。
  assert.equal(passed.progress.verificationSources[0].analysis,undefined);

  // Task-level baseline is a historical fact: later config changes must not invalidate it.
  await writeFile(path.join(f.project,'build-profile.json5'),'{}');
  await f.render();
  const stable=await assertUnified(f);
  assert.match(stable.html,/基线构建（适配前）：PASS/);
  assert.doesNotMatch(stable.html,/基线构建（适配前）：STALE/);
  await writeFile(path.join(f.project,'build-profile.json5'),'{modules:[{name:"entry",srcPath:"entry"}]}');
});

test('user-edited CSV and HTML are preserved and all consumers follow the generated alternative paths',async t=>{
  const f=await unifiedFixture(t,{allNoChange:true});
  const renderAt = (iso, io = {}) => renderReport({taskFile:f.task.taskFile,mode:'upgrade'}, {now:() => new Date(iso), ...io});
  const first = await renderAt('2026-11-11T16:59:00Z');
  const initial=await assertUnified(f);
  assert.equal(first.sha256, sha256(initial.html));
  assert.match(initial.html, /id="follow-up-title"[\s\S]*<footer class="footer" data-time-sha256="[0-9a-f]{64}">报告生成时间 <time datetime="2026-11-11T16:59:00.000Z">2026-11-12 00:59:00（北京时间）<\/time><\/footer><\/main>/);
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
  next.progress.testSuggestions = ['补测入口'];
  await writeFile(f.layout.progressPath, JSON.stringify(next.progress));
  const changed = await renderAt('2026-11-11T17:03:00Z');
  assert.notEqual(changed.output, retry.output);
  const latest = await assertUnified(f);
  assert.match(latest.html, /datetime="2026-11-11T17:03:00.000Z"/);
  assert.match(latest.html, /补测入口/);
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

test('replacement proposals supersede only overlapping decisions and reject reuse of the old action',async t=>{
  const f=await unifiedFixture(t), old={...f.items[1],id:'old-accept',action:'ACCEPT_NEW_BEHAVIOR',description:'接受新材质'};
  const plan=await proposal(f,[old,f.items[0]]), input=path.join(f.root,'old-decisions.json');
  const fields=item=>Object.fromEntries(Object.entries(item).filter(([key])=>key!=='description'));
  await writeFile(input,JSON.stringify({plan,answer:'批准这两个方案',source:'reply:old',approvedItems:[fields(f.items[0]),fields(old)]}));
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
  assert.match(html,/决定过期或待复核 1 行/);
  const card = html.match(/aria-labelledby="key-decisions-title">([\s\S]*?)<\/section>/)[1];
  assert.match(card,/item-0 · 修复调用 0[\s\S]*reply:old/);
  assert.doesNotMatch(card,/old-accept|new-apply/);
  assert.doesNotMatch(html,/metric-decisions">接受新行为/);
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
  await writeFile(input,JSON.stringify({plan,answer:'不实施配置方案',source:'reply:no-target-change',declinedSharedItems:['target']}));
  await csv(['record-decision',...f.args,'--input',input]); await f.render();
  assert.match(await readFile(plan,'utf8'),/不实施方案/);
  const {rows,html}=await assertUnified(f); assert.ok(rows.every(row=>row['处理结论']==='无需适配'));
  assert.doesNotMatch(html,/配置实施|<h3>共享修改批准<\/h3>/);
});


test('页面范围从真实U05批准导出接受新行为行，冻结前拒绝改变的选择或过期绑定', async t => {
  const f = await imported(t); await approval(f);
  const { participant } = await taskProject({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' });
  const state = await readTaskView(participant, 'upgrade', { strict: true });
  const source = createSource(state.raw.bytes ?? await readFile(state.raw.file ?? participant.outputLayout.rawCsv), 'app', 'all', { encoding: state.raw.encoding });
  const binding = await taskPageBinding(source, { taskFile: f.task.taskFile, projectPath: f.project });
  assert.equal(binding.approvedRows.length, 14);
  assert.ok(binding.approvedRows.every(row => row.category === '可选适配' && row.action === 'ACCEPT_NEW_BEHAVIOR'));
  const directory = path.join(f.root, 'runtime-pages'); await mkdir(directory);
  await writeFile(path.join(directory, 'sources.json'), JSON.stringify([source]));
  await writeFile(path.join(directory, 'route-map.json'), JSON.stringify({ schemaVersion: 1, routes: [] }));
  await preparePageScope(directory, { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project });
  const routeMap = await json(path.join(directory, 'route-map.json')), plan = { sources: [source], routeMap };
  await assert.doesNotReject(verifyPageScope(plan));
  const approvedRowId = binding.approvedRows[0].rowId;
  plan.sources = [createSource(Buffer.from(source.csvBase64, 'base64'), 'app', source.rows.filter(row => row.rowId !== approvedRowId).map(row => row.rowId), { encoding: source.encoding })];
  await assert.rejects(verifyPageScope(plan), /批准或选择已变化/);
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

test('冒烟授权绑定全部候选且允许不实施行功能测试，逐行结果不改写修复决定', async t=>{
  const f=await unifiedFixture(t), decline=path.join(f.root,'decline-smoke.json');
  await writeFile(decline,JSON.stringify({plan:f.plan,answer:'不实施修改',source:'reply:decline',declinedItems:f.items.map(item=>item.id)}));
  await csv(['record-decision',...f.args,'--input',decline]);
  const source=createSource(await readFile(f.layout.rawCsv),'app','all');
  const directory=path.join(f.root,'smoke');await mkdir(directory);
  await writeFile(path.join(directory,'sources.json'),JSON.stringify([source]));
  const options={sourceId:'app',taskFile:f.task.taskFile,projectPath:f.project};
  const binding=await prepareSmokeScope(directory,options,{mode:'AFTER_ONLY',selection:'all',answer:'测试全部功能，仍不实施修改',source:'reply:smoke'});
  const spec=await json(path.join(directory,'test-spec.json'));
  const plan={sources:[source],spec}; await verifySmokeScope(plan);
  assert.equal(spec.requireFunctionalCoverage,true);assert.equal(binding.rowIds.length,3);
  const subset=createSource(Buffer.from(source.csvBase64,'base64'),'app',[f.ids[0]]);
  await assert.rejects(taskSmokeBinding(subset,options),/授权已变化/);
  const narrowed=await taskSmokeBinding(subset,{...options,regressionSubset:true});
  assert.deepEqual(narrowed.authorizationRowIds,f.ids);
  await assert.rejects(prepareSmokeScope(directory,options,{mode:'AFTER_ONLY',selection:[f.ids[0]],answer:'一行',source:'reply'}),/不一致/);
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
  await assert.rejects(verifySmokeScope(plan),/授权绑定已变化/);
});


test('真实任务授权到修改前语义冻结、构建归档及run校验贯通，修改预期不被接受', async t => {
  const f = await unifiedFixture(t);
  const decision = path.join(f.root, 'approve-semantics.json');
  await writeFile(decision, JSON.stringify({ plan: f.plan, answer: '批准所列修改', source: 'reply:approval', approvedItemIds: f.items.map(item => item.id) }));
  await csv(['record-approval', ...f.args, '--input', decision]);
  const directory = path.join(f.root, 'semantic-runtime'); await mkdir(directory);
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  await writeFile(path.join(directory, 'sources.json'), JSON.stringify([source]));
  await prepareSmokeScope(directory, { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project },
    { mode: 'AFTER_ONLY', selection: 'all', answer: '全部行做功能冒烟', source: 'reply:all' });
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
  const sealed = await sealTestSpec(directory);
  assert.equal((await json(sealed.file)).documents.length, 2);
  await assert.rejects(sealTestSpec(directory), /EEXIST/);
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
  const run = await freezeRun(directory, plan, { ...config, runId: 'valid-semantics' });
  assert.deepEqual((await verifyRun(run)).manifest.packageIssues, []);
  c.assertions[0].beforeExpected = c.assertions[0].afterExpected = 'changed';
  const changed = await freezeRun(directory, plan, { ...config, runId: 'changed-semantics' });
  assert.match((await verifyRun(changed)).manifest.packageIssues.join(), /测试语义已变化/);
});

test('归档 before 后生成对比用例，新 run 只正式执行，旧 run 按冻结准入执行', async t => {
  const f = await unifiedFixture(t);
  const decline = path.join(f.root, 'decline-independent.json');
  await writeFile(decline, JSON.stringify({ plan: f.plan, answer: '接受，保留设备验证', source: 'reply:decline',
    declinedItems: f.items.map(item => item.id) }));
  await csv(['record-decision', ...f.args, '--input', decline]);
  const directory = path.join(f.root, 'independent'); await mkdir(directory);
  const packagesDirectory = path.join(directory, 'packages');
  const source = createSource(await readFile(f.layout.rawCsv), 'app', 'all');
  const scope = { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project };
  await writeFile(path.join(directory, 'sources.json'), JSON.stringify([source]));
  const authorization = { mode: 'COMPARE', selection: 'all', answer: '测试全部', source: 'reply:compare' };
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
  await archiveFromReceipt(beforeBuild.receiptPath, { ...metadata, phase: 'before', original: true, target: '23' });
  await prepareSmokeScope(directory, scope, authorization);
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
  for (const [name, value] of [['test-spec', plan.spec], ['test-cases', plan.cases]])
    await writeFile(path.join(directory, name + '.json'), JSON.stringify(value));

  const beforeFile = path.join(packagesDirectory, 'before', 'package.json'), original = await readFile(beforeFile);
  const config = { mode: 'COMPARE', packagesDirectory, python: 'fixture-python', hdc: 'fixture-hdc',
    device: { serial: 'fake-device', api: '26', kind: 'emulator', instance: 'fixture' } };
  const attempted = [];
  let targetApi = 23;
  const invoke = async (_executable, args) => {
    if (args.includes('install')) targetApi = args.at(-1).split(path.sep).includes('after') ? 26 : 23;
    if (args.includes('observe-before')) {
      const request = await json(args.at(-1));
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
  const directSpec = await sealTestSpec(directDirectory, { beforeDirectory: directPackages });
  const directAfter = { ...metadata, packagesDirectory: directPackages, phase: 'after', target: '26', semanticBaseline: directSpec.file };
  assert.equal((await checkBeforeTrials(directAfter, Infinity, { checkCurrent: true })).status, 'BASELINE_VERIFIED');
  await archiveFromReceipt((await build('26')).receiptPath, directAfter);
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
  const retried = await executeRun(automatic, { ...config, invoke, retryFrom: directRun });
  assert.equal(retried.retryFrom.runId, execution.runId);
  assert.deepEqual((await auditRun(automatic)).retryFrom, retried.retryFrom);
  assert.deepEqual(retried.retryFrom.branches, [{ caseId: 'C1', branchId: 'B2' }]);
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B2'] })));
  const rowRun = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  await assert.rejects(executeRun(rowRun, { ...config, invoke, retryFrom: automatic,
    row: { sourceId: 'other', rowId: refs[0].rowId } }), /复验行不属于/);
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
  const rowRetry = await executeRun(rowRun, { ...config, invoke: correctedInvoke, retryFrom: automatic, row: refs[0] });
  assert.deepEqual(rowRetry.retryFrom.row, refs[0]);
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B1', 'B2'] })));
  const regressionConfig = { ...config, packagesDirectory: directPackages, caseIds: ['C1'] };
  const latest = await prepareRegression(directRun, regressionConfig, directDirectory, { invoke });
  assert.equal(latest.sourceRun, rowRun);
  assert.equal(latest.requestedSource, directRun);
  const exact = await prepareRegression(directRun, regressionConfig, directDirectory, { invoke, exactSource: true });
  assert.equal(exact.sourceRun, directRun);
  const focused = await freezeRun(directDirectory, plan, { ...config, packagesDirectory: directPackages,
    semanticBaselineFile: directSpec.file, scripts: { C1: generateCaseTemplate(c) } });
  await assert.rejects(executeRun(focused, { ...config, invoke, selection: { caseId: 'C1', branchId: 'unknown' } }), /有效的 case/);
  const selected = await executeRun(focused, { ...config, invoke, selection: { caseId: 'C1', branchId: 'B1' } });
  assert.equal(selected.status, 'FINISHED');
  assert.deepEqual(attempted.slice(-2), ['before', 'after'].map(phase => ({ phase, branches: ['B1'] })));
  const focusedAudit = await auditRun(focused);
  assert.equal(focusedAudit.counts.selected, plan.sources[0].rows.filter(row => row.selected).length);
  assert.equal(focusedAudit.counts.compared, 0);
  const observation = await observeBefore(config, directory, { invoke });
  assert.equal(observation.status, 'OBSERVED', observation.reason);
  const sealed = await sealTestSpec(directory, { beforeDirectory: packagesDirectory, observationFile: observation.file });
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
  assert.equal(report.counts.selected, 3);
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
});
