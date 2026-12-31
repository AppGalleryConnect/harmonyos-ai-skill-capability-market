import test from 'node:test';
import assert from 'node:assert/strict';
import { element, elements } from './helpers/report-html.mjs';
import path from 'node:path';
import { deviceModel, deviceSummary, verificationPanel, visualEvidence } from '../../report/independent-verification.mjs';
import { combineTaskRuns } from '../../runtime/task-report.mjs';
import { runtimeScopeCounts } from '../platform/runtime-verdict.mjs';

const makeRow = (n, coverage='COMPLETE') => ({
  sourceId:'app', rowId:String(n), logicalRow:n, codeLocation:'Home.ets:'+n, coverage,
  cases:coverage==='NOT_RUN' ? [] : ['home'], gaps:coverage==='NOT_RUN' ? ['需登录后规划用例'] : [],
  after:{functional:'PASS',visual:'NOT_REQUIRED'}, pageDifference:'NOT_REQUIRED', compared:true
});

function runFor(rows, id) {
  const rowIds=rows.map(row=>row.rowId);
  const reference={sourceId:'app',rowIds,record:path.join('runs',id,'audit.json'),sha256:id};
  const rowStatuses=Object.fromEntries(rows.map(row=>[row.rowId,row.coverage==='COMPLETE'?'PASS':'UNVERIFIED']));
  const issues=rows.filter(r=>r.coverage==='PARTIAL').map(r=>({rowRefs:[r],reason:'无法定位目标'}));
  const pkg={artifacts:[{sha256:'a'.repeat(64)}]};
  return {reference,rows,actual:{status:'UNVERIFIED',comparisonKey:'same',rowStatuses},
    plan:{sources:[]},audit:{mode:'COMPARE',rows,issues,runId:id,packages:{before:pkg,after:pkg},sources:[],globalProblems:[]}};
}

async function modelFor(runs,n,total,attempts,pending=0) {
  const report=combineTaskRuns(runs,[],new Map());
  const ids=Array.from({length:total},(_,i)=>String(i+1));
  report.selections=[{sourceId:'app',rowIds:ids.slice(0,n)}];
  report.summary.scope=runtimeScopeCounts(report.selections,ids,report.executed);
  report.history.push(...report.history);
  const receipts=new Map(Array.from({length:attempts},(_,i)=>[runs[i]?.audit.runId ?? i,{link:'receipt-'+i,status:i?'DONE':'BLOCKED'}]));
  const state={raw:{rowIds:ids},participant:{outputLayout:{deliveryDirectory:process.cwd()}},
    projectedRows:Array(pending).fill({'处理结论':'待决策'})};
  return deviceModel(state,report,receipts,async(file,label)=>label);
}

test('七份审计重复引用仍保留 51 行授权，部分取证与计划缺口分开统计',async()=>{
  const rows=Array.from({length:51},(_,i)=>makeRow(i+1,i<7?'COMPLETE':i<17?'PARTIAL':'NOT_RUN'));
  const runs=[runFor(rows,'original'),...Array.from({length:6},(_,i)=>runFor([makeRow(i+8)],'revision-'+i))];
  const model=await modelFor(runs,51,411,16);
  assert.deepEqual(model.scope,{authorized:51,planned:51,executed:17,outside:360});
  assert.match(model.meta,/正式运行 16 次 · 登记审计 7 份 · 最终采纳 7 份/);
  const html=verificationPanel(model,2,'','');
  assert.match(deviceSummary(model),/34 处未执行.*需登录后规划用例/);
  assert.doesNotMatch(html,/授权范围通过率|原始授权|纳入计划/);
  assert.match(html,/通过 13 处/);
  assert.match(html,/执行受阻 4 处/);
  assert.match(html,/计划缺口 34 处/);
  const filters = element(html, 'fieldset', { class: 'iv-filter' }).body;
  assert.equal(elements(filters, 'td', { 'data-label': '来源行' }).length, 51);
  const selected = element(filters, 'input', { type: 'radio', name: 'iv-filter-2', checked: true });
  // 逐行结果默认全部展示，按结论筛选的胶囊和「收起」保留为可选项。
  assert.equal(selected.attrs.value, 'all');
  assert.match(html,/查看审计 · revision-5/);
});

test('重试成功只覆盖 8 行授权，工程待决策独立计数',async()=>{
  const model=await modelFor([runFor(Array.from({length:8},(_,i)=>makeRow(i+1)),'retry')],8,520,2,36);
  assert.match(model.overview,/工程部分完成，36 处待决策 · 授权范围全部通过 · 授权 8 处 · 通过 8 · 失败 0 · 未验证 0/);
  assert.equal(model.scope.outside,512);
  assert.match(deviceSummary(model),/8 处调用.*真机前后对比.*验证通过/);
  assert.match(model.meta,/正式运行 2 次 · 登记审计 1 份 · 最终采纳 1 份/);
  assert.match(model.detail,/receipt-0 · 执行受阻/);
});

test('缺失目标截图时不把功能通过、补充截图或同位置候选当作直接核验',()=>{
  const row=makeRow(202);
  row.visualDifference='SAME';
  row.pageDifference='UNEXPECTED_CHANGE';
  row.before=row.after={functional:'PASS',screenshots:['other'],assertions:[{kind:'visual',actual:'标题栏未入镜，另见热量页'}]};
  const run=runFor([row],'one');
  run.plan.sources=[{sourceId:'app',rows:[108,203].map(n=>({...makeRow(n),codeLocation:'src/HomePage.ets:46'}))}];
  const page={rowRefs:[row],difference:'UNEXPECTED_CHANGE',reason:'HomePage.ets:46'};
  const visual=visualEvidence(row,run,[page]);
  assert.match(visual,/功能断言 通过 · 修改点视觉核验 未单独核实 · 页面整体比较 非预期变化/);
  assert.match(visual,/另见热量页/);
  assert.match(visual,/根因未确认.*第 108 行.*第 203 行/);
  page.reason='HomePage.ets';
  assert.doesNotMatch(visualEvidence(row,run,[page]),/候选/);
  run.audit.mode='AFTER_ONLY';
  assert.doesNotMatch(visualEvidence(row,run,[]),/页面整体比较/);
});
