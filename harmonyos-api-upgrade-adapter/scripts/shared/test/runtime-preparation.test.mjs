import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fixture } from './fixtures/runtime/plan.mjs';
import { watchParts } from '../../runtime/part-progress.mjs';
import { checkPlanDirectory, mergeParts } from '../../runtime/merge-parts.mjs';
import { checkPreparedPlan } from '../../runtime/plan-issues.mjs';
import { readJson, writeJson } from '../../runtime/io.mjs';
import { checkBranchTriggers } from '../../runtime/check-scripts.mjs';
import { resolveNavigation } from '../../runtime/page-cases.mjs';
import { main } from '../../runtime/cli.mjs';

async function workspace(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime-分片 '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = path.join(root, 'jobs.json');
  const output = path.join(root, 'merged');
  return { root, manifest, output };
}

test('监控按任务识别无进展，其他任务持续写入不会掩盖卡住的分片', async t => {
  const { root, manifest } = await workspace(t);
  await writeJson(manifest, { jobs: [
    { id: 'one', cases: 'one.json', spec: 'spec.json' }, { id: 'two', cases: 'two.json' },
  ] });
  await writeJson(path.join(root, 'one.json'), [{ id: 'C1' }]);
  const second = path.join(root, 'two.json');
  await writeFile(second, '{');
  let time = 0;
  const result = await watchParts(manifest, { idleMs: 30, timeoutMs: 90, pollMs: 10, now: () => time,
    sleep: async ms => {
      time += ms;
      await writeFile(second, '{' + time);
      await writeJson(path.join(root, 'one.json'), [{ id: 'C1' }]);
    } });
  assert.equal(result.status, 'STALLED');
  assert.equal(result.elapsedMs, 30);
  assert.deepEqual(result.stalled, ['one']);
  assert.equal(result.jobs[0].files[1].status, 'MISSING');
  assert.equal(result.jobs[1].files[0].status, 'INVALID_JSON');
  const timeout = await watchParts(manifest, { idleMs: 100, timeoutMs: 20, now: () => time, sleep: async ms => { time += ms; } });
  assert.equal(timeout.status, 'TIMEOUT');
  assert.equal(timeout.elapsedMs, 20);
  await writeJson(path.join(root, 'spec.json'), { pointUpdates: [] });
  await writeJson(second, { cases: [{ id: 'C2' }] });
  assert.equal((await watchParts(manifest, { once: true })).status, 'FILES_PRESENT');
  await writeJson(manifest, { jobs: [{ id: 'escape', routes: path.join('..', 'outside.json') }] });
  await assert.rejects(watchParts(manifest, { once: true }), /越界/);
  await writeJson(manifest, { jobs: [{ id: 'a', routes: 'fragments/route.json' }, { id: 'b', routes: 'fragments\\route.json' }] });
  await assert.rejects(watchParts(manifest, { once: true }), /输出重复/);
});

test('路线分片合并只生成新草稿，按行提取真实源码并保留阻断路线和测试点', async t => {
  const { root, manifest, output } = await workspace(t);
  const plan = fixture();
  const [route] = plan.routeMap.routes;
  const [first, second] = route.rowRefs;
  const file = route.sourceEvidence[0].path;
  await mkdir(path.join(root, 'entry'));
  await writeFile(path.join(root, file), '\r\n'.repeat(11) + 'Button("确定")\r\nText("说明")');
  const binding = { sourceId: 'app', projectPath: root, approvedRows: [first, second] };
  await writeJson(path.join(root, 'sources.json'), plan.sources);
  const base = { schemaVersion: 1, routes: [], pageComparison: { bindings: [binding], gaps: [] } };
  await writeJson(path.join(root, 'route-map.json'), base);
  const evidence = { path: file, startLine: 12, endLine: 13 };
  const live = { ...route, rowRefs: [first], sourceEvidence: [evidence], targetPage: file,
    steps: [{ action: 'launch', desc: '入口' }], codeAnchors: [{ ...first, path: file, line: 12, componentChain: ['Home'] }] };
  const blocked = { ...live, id: 'basket', rowRefs: [second], steps: [], codeAnchors: [],
    pageCompareRowRefs: [second], blockedReason: '多个图片尚未核实', reasonCode: 'NAVIGATION_AMBIGUOUS' };
  const part = { routes: [live, blocked], points: [{ ...plan.spec.points[0], rowRefs: [first] },
    { ...plan.spec.points[0], id: 'delete', routeId: 'basket', rowRefs: [second] }] };
  await writeJson(path.join(root, 'routes.json'), part);
  await writeJson(manifest, { jobs: [{ id: 'route', routes: 'routes.json' }] });
  const logs = [];
  t.mock.method(console, 'log', line => logs.push(JSON.parse(line)));
  await main(['merge-parts', root, manifest, '--output', output]);
  assert.equal(logs[0].status, 'MERGED');
  const merged = await readJson(path.join(output, 'route-map.json'));
  assert.equal(merged.routes[0].sourceEvidence[0].text, 'Button("确定")\nText("说明")');
  assert.match(merged.routes[0].sourceEvidence[0].fileSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(merged.routes[0].pageCompareRowRefs, [first]);
  assert.equal(merged.routes[1].pageCompareRowRefs, undefined);
  assert.deepEqual(merged.pageComparison.gaps[0].rowRefs, [second]);
  assert.equal((await readJson(path.join(output, 'test-spec.json'))).points[1].routeId, 'basket');
  assert.deepEqual(await readJson(path.join(root, 'route-map.json')), base);
  await assert.rejects(mergeParts(root, manifest, output), /新目录/);
  await writeFile(path.join(root, file), 'changed\n'.repeat(14));
  const issues = await checkPlanDirectory(output);
  assert.equal(issues.errors.filter(s => s.includes('文件哈希变化')).length, 2);
  part.routes.push({ ...live, targetPage: 'other.ets' });
  await writeJson(path.join(root, 'routes.json'), part);
  await assert.rejects(mergeParts(root, manifest, path.join(root, 'other')), /定义冲突/);
});

test('用例回收只接收配套文件齐全的任务，保留未完成草稿及冻结前预期', async t => {
  const { root, manifest, output } = await workspace(t);
  const plan = fixture();
  plan.spec.smoke = { mode: 'COMPARE', bindings: [] };
  const c = { ...plan.cases.cases[0], type: 'page', routeIds: ['home'], draft: true,
    branches: [{ id: 'B1', pointId: 'confirm', routeId: 'home', navigation: [], trigger: [] }] };
  const cases = { schemaVersion: 1, cases: [c, { ...c, id: 'C2' }] };
  for (const [name, data] of Object.entries({ sources: plan.sources, 'route-map': plan.routeMap, 'test-spec': plan.spec, 'test-cases': cases }))
    await writeJson(path.join(root, name + '.json'), data);
  await writeJson(path.join(root, 'packages', 'before', 'package.json'), {
    phase: 'before', original: true, evidenceVersion: 2, buildBinding: {} });
  await writeJson(manifest, { jobs: [{ id: 'a', cases: 'a.json', spec: 'as.json' }, { id: 'b', cases: 'b.json', spec: 'bs.json' }] });
  await writeJson(path.join(root, 'a.json'), [{ ...c, draft: false }]);
  await writeJson(path.join(root, 'as.json'), { pointUpdates: [{ id: 'confirm', functionalExpectation: { before: 0, after: false } }] });
  await writeJson(path.join(root, 'b.json'), { cases: [{ ...c, id: 'C2', draft: false }] });
  await assert.rejects(mergeParts(root, manifest, output), /尚未完整/);
  const result = await mergeParts(root, manifest, output, { partial: true });
  assert.equal(result.status, 'NEEDS_REVIEW');
  assert.deepEqual(result.pending, ['b']);
  assert.deepEqual(result.replaced, ['C1']);
  assert.ok(result.errors.some(s => s.includes('C1/B1 分支缺少冻结触发动作')));
  assert.ok(result.errors.some(s => s.includes('C2 页面用例仍是草稿')));
  assert.equal((await readJson(path.join(output, 'test-cases.json'))).cases[1].draft, true);
  assert.deepEqual((await readJson(path.join(output, 'test-spec.json'))).points[0].functionalExpectation, { before: 0, after: false });
  assert.deepEqual(await readJson(path.join(root, 'test-cases.json')), cases);
  await writeJson(path.join(root, 'semantic-baseline.json'), {});
  await assert.rejects(mergeParts(root, manifest, output, { partial: true }), /封存/);
});

test('批量报告多条路线、分类、锚点和分支问题，并区分需实测的图片唯一性', () => {
  const plan = fixture(), [route] = plan.routeMap.routes;
  route.steps.push({ action: 'tap', locator: { type: 'Image' } },
    { action: 'tap', locator: { type: 'Image', contains: { text: '热量计算' } } });
  route.pageCompareRowRefs = route.rowRefs;
  plan.spec.classifications = [{ category: '必须适配', rowRefs: [...route.rowRefs, route.rowRefs[0]] }];
  plan.cases.cases[0].branches = ['A', 'B'].map(id => ({ id, pointId: 'confirm', routeId: 'home', trigger: [], navigation: [] }));
  const { errors, warnings } = checkPreparedPlan(plan);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /home\/S2/);
  assert.ok(errors.some(message => message.includes('home/S3 Image.contains')));
  assert.equal(errors.filter(s => s.includes('缺少完整代码锚点')).length, 2);
  assert.ok(errors.includes('分类重复或未选中 ' + JSON.stringify(['app', route.rowRefs[0].rowId])));
  assert.equal(errors.filter(s => s.includes('分支缺少冻结触发动作')).length, 2);
  for (const b of plan.cases.cases[0].branches) b.navigation = [{ routeStep: 'S2' }];
  assert.throws(() => resolveNavigation(plan.cases, plan.routeMap), /C1\/A\/S1[\s\S]*C1\/B\/S1/);
});

test('Python 触发检查一次返回所有异常分支', async () => {
  const branches = ['A', 'B'].map(id => ({ id, trigger: [{ op: 'invalid', args: [] }] }));
  await assert.rejects(checkBranchTriggers([{ id: 'C1', branches }]), /C1\/A[\s\S]*C1\/B/);
});

test('完整分支接受键顺序不同的等价导航，缺失功能关联一次列出全部原始行', () => {
  const plan = fixture(), [c] = plan.cases.cases;
  const route = plan.routeMap.routes[0];
  route.steps.push({ action: 'tap', locator: { type: 'Button', text: '确定' } });
  c.branches = [{ id: 'B1', pointId: 'confirm', routeId: 'home', state: {}, reset: '重启并检查初始页',
    trigger: [{ op: 'click', args: [{ text: '确定' }] }], navigation: [
      { ...route.steps[0], id: 'S1', expectAnchor: { text: '首页' } },
      { action: 'tap', locator: { text: '确定', type: 'Button' }, id: 'S2', expectAnchor: { text: '输入' } },
    ] }];
  c.assertions[0].branchId = 'B1';
  assert.deepEqual(checkPreparedPlan(plan).errors, []);
  plan.spec.requireFunctionalCoverage = true;
  plan.spec.points.push({ ...plan.spec.points[0], id: 'other' });
  const { errors } = checkPreparedPlan(plan);
  assert.equal(errors.filter(e => e.includes('必要分支缺少功能断言/功能具名缺口: other')).length, 2);
});

test('分批重算页面缺口并保留人工记录与全部受阻路线',async()=>{
  const {mergeRoutes}=await import('../../runtime/merge-parts.mjs');
  const ref={sourceId:'app',rowId:'r'};
  const plan=()=>({routeMap:{routes:[],pageComparison:{bindings:[{sourceId:'app',approvedRows:[ref]}],gaps:[]}},spec:{points:[]}});
  const part=(id,reason)=>({id,routes:{routes:[{id,rowRefs:[ref],...(reason ? {blockedReason:reason} : {targetPage:'P',steps:[{}]})}]}});
  const a=part('a','入口关闭'), b=part('b','权限不足'), c=part('c');
  const one=plan(), batches=plan(), reverse=plan();
  mergeRoutes(one,[a,b,c]);
  mergeRoutes(batches,[b,a,b]);
  assert.equal(batches.routeMap.pageComparison.gaps[0].reason,'入口关闭；权限不足');
  mergeRoutes(batches,[c]);
  mergeRoutes(reverse,[c]);mergeRoutes(reverse,[b,a]);
  assert.deepEqual(batches,one);assert.deepEqual(reverse,one);
  assert.deepEqual(one.routeMap.pageComparison.gaps,[]);
  assert.throws(()=>mergeRoutes(plan(),[a,part('a','另一原因')]),/冲突/);
  const manual=plan();
  manual.routeMap.pageComparison.gaps.push({rowRefs:[ref],reason:'人工核实'});
  mergeRoutes(manual,[a,c]);
  assert.equal(manual.routeMap.pageComparison.gaps[0].reason,'人工核实');
  assert.equal(manual.routeMap.routes[0].pageCompareRowRefs,undefined);
});

test('定位修订只允许补充类型，候选差异按明确源码范围查找',async()=>{
  const {refineLocators}=await import('../../runtime/merge-parts.mjs');
  const {differenceCandidates}=await import('../../runtime/report-html.mjs');
  const cases={cases:[{id:'c',phaseActions:{act:{after:[{args:[{key:'ok'}]}]}}}]};
  const edit={caseId:'c',trigger:'act',phase:'after',step:0,arg:0,key:'ok',type:'Button'};
  assert.equal(refineLocators(cases,[edit]).cases[0].phaseActions.act.after[0].args[0].type,'Button');
  assert.throws(()=>refineLocators(cases,[{...edit,afterExpected:'x'}]),/仅允许/);
  assert.equal(cases.cases[0].phaseActions.act.after[0].args[0].type,undefined);
  const item={difference:'UNEXPECTED_CHANGE',reason:'方块（HomePage.ets:45-47）',rowRefs:[{sourceId:'app',rowId:'202'}]};
  const input={sourceId:'app',rows:['108','203'].map(rowId=>({rowId,codeLocation:'home/src/HomePage.ets:46'}))};
  assert.deepEqual(differenceCandidates(item,input),input.rows);
  assert.deepEqual(differenceCandidates({...item,reason:'位置未知'},input),[]);
  input.rows.push({rowId:'99',codeLocation:'other/HomePage.ets:46'});
  assert.deepEqual(differenceCandidates(item,input),[]);
});
