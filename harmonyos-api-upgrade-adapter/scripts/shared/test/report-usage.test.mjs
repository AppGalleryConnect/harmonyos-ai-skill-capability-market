import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { initTask } from '../platform/task-context.mjs';
import { sessionEvents, importUsage, readUsage, measure, usageHtml, normalizeEvents } from '../../report/usage.mjs';
import { comparisonWarning } from '../../report/render.mjs';

test('任务与设备验证分阶段计量，并行取并集，跨工程只统计明确份额',()=>{
  const periods=[['task','A',0,60],['task','B',30,90],['test','A',5,15],['test','A',40,55],['test','B',45,65]];
  const work=periods.map(([phase,projectKey,a,b],i)=>({id:'w'+i,kind:'work',phase,projectKey,startedAt:a*1000,finishedAt:b*1000}));
  const model=[['A',100],['B',200],[null,50]].map(([projectKey,tokens],i)=>({id:'m'+i,kind:'model',tokens,phase:'test',projectKey}));
  const data={records:normalizeEvents([...work,...model,model[0]]),completeTokens:true};
  assert.equal(measure(data).ms,90000);
  assert.equal(measure(data,true).ms,35000);
  assert.equal(measure(data,true,'B').ms,20000);
  assert.equal(measure(data,true).tokens,350);
  assert.equal(measure(data,true,'B').tokens,200);
  assert.ok(measure(data,true,'B').partialTokens);
  assert.match(usageHtml(data,true),/全部工程.*35 秒.*350/);
  assert.match(usageHtml({records:[]}),/未获取/);
  assert.match(usageHtml({records:[],completeTime:true,completeTokens:true}),/0 秒.*<b>0<\/b>/);
});

test('未知跨度不当作活动时间，等待扣除后台工作，预算只影响诊断',()=>{
  const data={records:normalizeEvents([
    {id:'outer',kind:'unknown',startedAt:0,finishedAt:4731685,timeoutMs:30000},
    {id:'process',kind:'work',startedAt:0,finishedAt:30000},
    {id:'wait',kind:'wait',startedAt:10000,finishedAt:35000}])};
  const m=measure(data);
  assert.deepEqual([m.ms,m.waitMs,m.unknownMs,m.anomalies],[30000,5000,4696685,1]);
  data.records[0].kind='work';
  assert.equal(measure(data).ms,4731685);
});

test('真实格式导出按截止和消息身份增量去重，不落原文或工具参数',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'usage-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const task=await initTask(root);
  const sessionId='sample';
  const data={info:{id:sessionId},messages:[1,2,3].map(i=>({
    info:{sessionID:sessionId,id:'msg'+i,role:'assistant',time:{created:i*100,completed:i*100+50},
      tokens:{total:i*100,cache:{read:20}}},
    parts:[{type:'text',text:'SECRET'},{type:'step-finish',tokens:{total:i*100}}]}))};
  assert.throws(()=>sessionEvents(data,{sessionId:'wrong'}),/不符/);
  const input=path.join(root,'binding.json');
  const config={taskId:task.taskId,cutoff:250,sessions:[{sessionId,file:'session.json',ranges:[{from:2,to:3,phase:'test'}]}]};
  await writeFile(path.join(root,'session.json'),JSON.stringify(data));
  await writeFile(input,JSON.stringify(config));
  const r=await importUsage(task.taskFile,input);
  assert.equal(r.total.tokens,300);
  assert.equal(r.tests.tokens,200);
  assert.equal((await importUsage(task.taskFile,input)).sha256,r.sha256);
  const snapshot=await readUsage(task);
  assert.doesNotMatch(await readFile(snapshot.files[0].file,'utf8'),/SECRET|msg1|sample/);
  config.cutoff=350;
  await writeFile(input,JSON.stringify(config));
  assert.equal((await importUsage(task.taskFile,input)).tests.tokens,500);
});

test('页头只提示异常对比，实测目标不符优先于同级提示',()=>{
  const project={configuration:{target:'26.0.0'},device:{mode:'COMPARE'}};
  assert.match(comparisonWarning(project),/警告/);
  const basis=project.device.comparison={kind:'TARGET_CHANGE',beforeApi:13,afterApi:26};
  assert.equal(comparisonWarning(project),'');
  basis.beforeApi=26; basis.kind='SAME_API_DIFFERENT_TARGET';
  assert.match(comparisonWarning(project),/编码不同/);
  basis.kind='SAME_TARGET_REPAIR';
  assert.match(comparisonWarning(project),/相同/);
  basis.afterApi=25;
  assert.match(comparisonWarning(project),/实测为 API 25/);
  project.device.mode='AFTER_ONLY';
  assert.equal(comparisonWarning(project),'');
});

test('任务创建时绑定用量源，自动读取新增完整事件，不重复计入等待和工作',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'bound-usage-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const usageInput=path.join(root,'feed.json');
  const task=await initTask(root,{usageInput});
  assert.equal((await readUsage(task)).unavailable,true);
  const sessions=[{file:'export.json',sessionId:'sample'}];
  await writeFile(usageInput,JSON.stringify({sessions}));
  const message=(id,created,completed,total,tool)=>({
    info:{role:'assistant',id,sessionID:'sample',time:{created,completed},tokens:{total}},
    parts:[{type:'step-finish',tokens:{total}},...(tool?[{type:'tool',tool,state:{time:{start:created,end:completed}}}]:[])]});
  const rows=[message('a',1,3000001,120,'task'),message('b',2000001,4561726,230,'task'),
    message('c',4561726,9030360,50,'question'),message('d',9030360,undefined,90)];
  const save=()=>writeFile(path.join(root,'export.json'),JSON.stringify({info:{id:'sample'},messages:rows}));
  await save();
  const snapshot=await readUsage(task);
  assert.equal(measure(snapshot).ms,4561725);
  assert.equal(measure(snapshot).waitMs,4468634);
  assert.equal(measure(snapshot).tokens,400);
  assert.equal(measure(snapshot,true).tokens,null);
  assert.equal((await readUsage(task)).files[0].hash,snapshot.files[0].hash);
  rows[3].info.time.completed=9030400;
  await save();
  assert.equal(measure(await readUsage(task)).tokens,490);
});

test('正式执行以回执为准，失败、受阻和成功均计入，不使用文件时间',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'execution-usage-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {mkdir,utimes}=await import('node:fs/promises');
  const task=await initTask(root);
  task.participants=[{mode:'upgrade',projectKey:'A',outputLayout:{evidenceDirectory:root,progressPath:path.join(root,'progress.json')}}];
  let startedAt=10000;
  for(const [i,ms] of [343304,543251,534297,76268].entries()){
    const runId='run-'+i,dir=path.join(root,'runtime','runs',runId);
    await mkdir(dir,{recursive:true});
    const file=path.join(dir,'execution.json');
    await writeFile(file,JSON.stringify({runId,status:i?'FINISHED':'BLOCKED',startedAt,finishedAt:startedAt+ms}));
    await utimes(file,1,2);
    startedAt+=ms+10000;
  }
  assert.equal(measure(await readUsage(task),true).ms,1497120);
});

test('重名场景仅补充触发条件，条件重复时追加位置',async()=>{
  const {noticeSummaries}=await import('../../report/render.mjs');
  const items=Array.from({length:59},(_,i)=>({
    result:{solution:{component:i<14?'弹窗'+i%5:'单独'+i,scenario:'条件'+(i===5?0:i)}},firstLocation:'file.ets:'+i}));
  const suffixes=noticeSummaries(items);
  assert.equal(suffixes.filter(Boolean).length,14);
  assert.equal(new Set(suffixes.slice(0,14)).size,14);
  assert.equal(suffixes[0],'条件0 · file.ets:0');
  assert.equal(suffixes[5],'条件0 · file.ets:5');
  assert.equal(suffixes[6],'条件6');
});

test('签名、账号和输入值从日志及分享副本移除，保留原始证据',async()=>{
  const {shareable}=await import('../io/sensitive.mjs');
  const raw=Buffer.from('{"keyPassword":"PRIVATE1", "storePassword":"PRIVATE2"}\naccount=PRIVATE3\ninputValue: "PRIVATE4"\n&quot;phoneNumber&quot;:&quot;PRIVATE5&quot;');
  const copy=shareable(raw);
  assert.doesNotMatch(copy,/PRIVATE/);
  assert.equal(shareable(copy),copy);
  assert.match(raw.toString(),/PRIVATE1/);
  assert.throws(()=>shareable('-----BEGIN PRIVATE KEY-----'),/阻止/);
});
