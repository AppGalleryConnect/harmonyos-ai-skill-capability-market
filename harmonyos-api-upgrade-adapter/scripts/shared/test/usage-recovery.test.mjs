import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { initTask, readTask, recordChildSession } from '../platform/task-context.mjs';
import { importSession, importUsage, measure, readUsage, sessionEvents, usageCheck, usageHtml } from '../../report/usage.mjs';
import { childExports, renderBoundary } from '../../report/opencode-usage.mjs';

async function fixture(t,options) {
  const root=await mkdtemp(path.join(os.tmpdir(),'usage-retry-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const task=await initTask(root,options);
  const evidenceDirectory=path.join(task.taskDirectory,'project','evidence');
  const layout={evidenceDirectory,deliveryDirectory:path.dirname(evidenceDirectory),progressPath:path.join(task.taskDirectory,'progress.json')};
  task.participants=[{mode:'upgrade',projectKey:'app',projectRoot:root,outputLayout:layout}];
  await writeFile(task.taskFile,JSON.stringify(task));
  return {root,task,layout};
}
const write=async(file,data)=>{
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,JSON.stringify(data));
};
const usageFile=task=>path.join(task.taskDirectory,'.internal','report-usage.json');
const savedUsage=async task=>JSON.parse(await readFile(usageFile(task),'utf8'));
const message=(id,created,completed,parts,total=100)=>({
  info:{sessionID:'main',id,role:'assistant',time:{created,completed},tokens:{total,cache:{read:80}}},
  parts
});
const tool=(tool,start,end,command)=>({type:'tool',tool,state:{input:{command},time:{start,end}}});

test('扫描失败重试、未登记构建、跨目录复验和试跑按真实区间计量',async t=>{
  const {task,root,layout}=await fixture(t);
  const ev=layout.evidenceDirectory;
  task.participants[0].attempts=['FAILED','SUCCEEDED'].map((status,i)=>({
    batchId:i,origin:'SCANNER',status,createdAt:i*1000,completedAt:i*1000+1000}));
  for (const [i,status] of ['BUILD_FAILED','BUILD_SUCCEEDED'].entries()) {
    const file=path.join(ev,'builds','after','build-'+i,'receipt.json');
    await write(file,{status,cwd:root,receiptPath:file,createdAt:2000+i*500,completedAt:3000+i*500});
  }
  const foreign=path.join(ev,'builds','before','build-copy','receipt.json');
  await write(foreign,{status:'BUILD_SUCCEEDED',cwd:path.join(root,'other'),receiptPath:foreign,createdAt:1,completedAt:20000});
  for(const [dir,runId,start] of [['runtime','a',4000],['runtime-v2','b',5000],['other-preparation','c',6000],['copy','c',6000]]) {
    await write(path.join(ev,dir,'runs',runId,'execution.json'),{runId,status:runId==='b'?'BLOCKED':'FINISHED',startedAt:start,finishedAt:start+1000});
  }
  await write(path.join(ev,'runtime','runs','a','trials','retry','execution.json'),
    {mode:'TRIAL',runId:'a',status:'BLOCKED',startedAt:3700,finishedAt:4000});
  await write(path.join(ev,'runtime-v2','preflight.json'),{status:'READY',checks:[],startedAt:3500,finishedAt:3700});
  const snapshot=await readUsage(task);
  assert.equal(usageCheck(snapshot).missingChildren,null);
  assert.equal(measure(snapshot).ms,7000);
  assert.equal(measure(snapshot,true).ms,3500);
  assert.match(usageHtml(snapshot),/扫描 2 次.*构建 2 次.*预检 1 次.*设备执行 4 次/);
  assert.equal(snapshot.cutoff,7000);
  const local=await savedUsage(task);
  assert.equal(local.summary.quality.status,'UNBOUND');
  assert.deepEqual(local.summary.total,{tokens:null,durationMs:7000,modelCalls:0});
  assert.deepEqual(local.summary.breakdown,{
    scan:{durationMs:2000},build:{durationMs:1500},test:{durationMs:3500}
  });
  assert.equal((await readUsage(task)).files[0].hash,snapshot.files[0].hash);

  await write(task.taskFile,task);
  const input=path.join(root,'usage.json');
  const config={taskId:task.taskId,cutoff:2500,completeTokens:true,completeTime:true,events:[
    {kind:'model',id:'edit',tokens:110,startedAt:1500,finishedAt:2400},
    {kind:'model',id:'review',phase:'test',tokens:70,startedAt:6500,finishedAt:7500}
  ]};
  await write(input,config);
  const early=await importUsage(task.taskFile,input);
  assert.deepEqual([early.total.tokens,early.total.ms,early.cutoff],[110,7000,7000]);
  assert.equal((await savedUsage(task)).summary.quality.status,'PARTIAL');
  assert.equal((await importUsage(task.taskFile,input)).sha256,early.sha256);
  await write(input,{...config,cutoff:7500});
  const imported=await importUsage(task.taskFile,input);
  const checked=usageCheck(await readUsage(task,{refresh:false}));
  assert.deepEqual([imported.total.tokens,imported.total.ms],[180,7500]);
  assert.deepEqual([checked.tokens,checked.durationMs],[imported.total.tokens,imported.total.ms]);
  const {summary,records}=await savedUsage(task);
  assert.deepEqual(summary.total,{tokens:180,durationMs:7500,modelCalls:2});
  assert.equal(summary.quality.status,'COMPLETE');
  assert.deepEqual(summary.breakdown.test,{tokens:70,durationMs:4000});
  assert.equal(measure({records}).ms,7500);
  assert.equal((await readUsage(task)).files[0].hash,imported.sha256);

  // A late build can change a detail even if all of its time overlaps a scan.
  const late=path.join(ev,'builds','after','build-late','receipt.json');
  await write(late,{status:'BUILD_SUCCEEDED',cwd:root,receiptPath:late,createdAt:500,completedAt:700});
  await assert.rejects(readUsage(task,{refresh:false}),/用量已变化/);
  assert.deepEqual((await savedUsage(task)).summary,summary);
  const refreshed=await readUsage(task);
  assert.deepEqual(refreshed.summary.total,summary.total);
  assert.equal(refreshed.summary.breakdown.build.durationMs,1700);
});

test('OpenCode 工具轮次保留模型时间，等待期间仅计并行工作，缓存不重复相加',()=>{
  const data={info:{id:'main'},messages:[
    message('m',0,10000,[tool('question',2000,9000),tool('task',3000,4000)]),
    message('s',12000,22000,[tool('bash',21999,22000,'node "scripts/runtime/cli.mjs" preflight config')]),
    message('pending',23000,undefined,[])
  ]};
  const events=sessionEvents(data,{sessionId:'main',through:2},[{mode:'upgrade',projectKey:'app'}]);
  const snapshot={records:[...events,...events]};
  const x=measure(snapshot);
  assert.deepEqual([x.ms,x.waitMs,x.tokens,x.cache,x.nonCached],[14000,6000,200,160,40]);
  assert.equal(measure(snapshot,true,'app').ms,10000);
  assert.match(usageHtml(snapshot,true),/缓存读取 <b>80.*不含缓存读取 <b>20/);
  assert.equal(measure({records:[{id:'m',kind:'model',tokens:4}]}).nonCached,null);
});

test('绑定的 OpenCode 2 会话自动归集子任务，区分子任务缺失和主会话不可用',async t=>{
  const {task}=await fixture(t,{sessionId:'ses_main'});
  assert.equal(await recordChildSession(task.taskFile,'ses_hint'),'openCodeSessionId');
  assert.equal((await readTask(task.taskFile)).openCodeChildSessionId,undefined);
  const turn=(id,content=[])=>({type:'assistant',id,content,time:{created:10,completed:100},
    tokens:{input:2,output:3,reasoning:4,cache:{read:50,write:1}}});
  const job={type:'tool',id:'job',name:'subagent',time:{ran:40,completed:90},state:{metadata:{sessionID:'ses_child'}}};
  const main={info:{id:'ses_main'},messages:[turn('prior'),{type:'user',time:{created:8}},
    turn('m',[job,{type:'tool',id:'q',name:'question',time:{ran:15,completed:35}}])]};
  const child={info:{id:'ses_child',parentID:'ses_main'},messages:[{...turn('c'),time:{created:40,completed:90}}]};
  const sources=new Map([['ses_main',main]]);
  const load=async id=>{
    if (!sources.has(id)) throw Object.assign(new Error('offline'),{code:'USAGE_UNAVAILABLE'});
    return sources.get(id);
  };
  const read=async()=>usageCheck(await readUsage(task,{load}));
  assert.equal((await read()).missingChildren,1);
  sources.set('ses_child',child);
  const check=await read();
  assert.deepEqual([check.modelCalls,check.tokens,check.durationMs,check.missingChildren],[2,120,70,0]);
  delete job.state.metadata.sessionID;
  assert.equal((await read()).missingChildren,null);
  sources.clear();
  const retry=await read();
  assert.equal(retry.status,'UNAVAILABLE');
  assert.equal(retry.tokens,120);
  const {summary}=await savedUsage(task);
  assert.equal(summary.quality.status,'UNAVAILABLE');
  assert.deepEqual(summary.total,{tokens:120,durationMs:70,modelCalls:2});
  assert.deepEqual(usageCheck(await readUsage(task,{refresh:false})),retry);
  await assert.rejects(importSession(task.taskFile,null,'ses_other',undefined,{load}),/不符/);
});

test('子回执须同时匹配主会话引用和任务身份，校验后才读取其他子任务',async t=>{
  const {task}=await fixture(t);
  const init=tool('bash',1,2,'node "scripts/scanner/bin/harmony-api-scan.mjs" init-task --task-root .');
  const part=sessionId=>({type:'tool',tool:'task',state:{metadata:{sessionId,parentSessionId:'ses_main'}}});
  const turn=message('m',1,10,[part('ses_before_init'),init,part('ses_other'),part('ses_child')]);
  turn.info.sessionID='ses_main';
  const seen=[];
  const load=async id=>{
    seen.push(id);
    if (id==='ses_main') return {info:{id},messages:[turn]};
    const m=message('m',3,8,[]);
    m.info.sessionID=id;
    const messages=[m];
    if (id==='ses_failed') {
      const error=message('error',8,9,[],null);
      error.info.sessionID=id;
      messages.push(error);
    }
    return {info:{id,parentID:'ses_main'},messages};
  };
  const recover=()=>importSession(task.taskFile,null,null,undefined,{childSessionId:'ses_child',live:true,load});
  for (const override of [{taskId:'other'},{taskFile:task.taskRoot}]) {
    init.state.output=JSON.stringify({ok:true,result:{...task,...override}});
    await assert.rejects(recover(),/不符/);
  }
  init.state.output=JSON.stringify({ok:true,result:task});
  const link=turn.parts.pop();
  await assert.rejects(recover(),{code:'USAGE_UNAVAILABLE'});
  turn.parts.push(link);
  link.state.status='running';
  await assert.rejects(recover(),{code:'USAGE_UNAVAILABLE'});
  assert.ok(!seen.includes('ses_other'));
  assert.equal(usageCheck(await readUsage(task)).status,'UNBOUND');
  link.state.status='completed';
  seen.length=0;
  const result=await recover();
  assert.deepEqual(seen,['ses_child','ses_main','ses_other']);
  assert.deepEqual([result.total.tokens,result.total.ms,result.missingChildren],[300,9,0]);
  assert.equal((await recover()).sha256,result.sha256);

  // Re-render without a CLI session flag. A failed attempt can have both
  // billable work and a final call with unknown usage.
  await recordChildSession(task.taskFile,'ses_child');
  const registered=await readTask(task.taskFile);
  const failed=part('ses_failed');
  failed.state.status='error';
  turn.parts.push(failed,failed);
  seen.length=0;
  const snapshot=await readUsage(registered,{load});
  assert.deepEqual(seen,['ses_child','ses_main','ses_other','ses_failed']);
  const check=usageCheck(snapshot);
  assert.deepEqual([check.status,check.tokens,check.durationMs,check.modelCalls],['PARTIAL',400,9,5]);
  assert.deepEqual([check.childSessions,check.failedChildren,check.missingChildren,check.missingTokenCalls],[3,1,0,1]);
  const {summary}=await savedUsage(task);
  assert.deepEqual(summary.total,{tokens:400,durationMs:9,modelCalls:5});
  assert.deepEqual(summary.quality,{status:'PARTIAL',completeTime:false,completeTokens:false,
    childSessions:3,failedChildren:1,missingChildren:0,missingTokenCalls:1});
  assert.equal(summary.breakdown.children.length,3);
  assert.equal(summary.breakdown.children.reduce((sum,child)=>sum+child.tokens,0),300);
  assert.doesNotMatch(await readFile(usageFile(task),'utf8'),/ses_main|ses_child|ses_other|ses_failed/);
  assert.equal((await readUsage(registered,{load})).files[0].hash,snapshot.files[0].hash);
  seen.length=0;
  assert.deepEqual(usageCheck(await readUsage(registered,{refresh:false,load})),check);
  assert.deepEqual(seen,[]);
  init.state.output=JSON.stringify({ok:true,result:{...task,taskId:'other'}});
  await assert.rejects(readUsage(registered,{load}),/不符/);
  assert.deepEqual(seen,['ses_child','ses_main']);
});

test('首次补录截至最终渲染，手工阶段优先，重复刷新稳定且不保存会话正文',async t=>{
  const {task,root}=await fixture(t);
  const command='node "scripts/report/cli.mjs" render --task "'+task.taskFile+'"';
  const data={info:{id:'main'},messages:[
    message('one',10,20,[tool('bash',19,20,'sensitive')]),
    message('two',30,40,[tool('bash',39,40,command)]),
    message('three',50,60,[tool('read',59,60)]),
    message('four',70,80,[tool('bash',79,80,command)]),
    message('reply',90,100,[])
  ]};
  assert.equal(renderBoundary(data,task.taskFile),70);
  const file=path.join(root,'session.json');
  await write(file,data);
  const refresh=()=>importSession(task.taskFile,file,'main',undefined,{ranges:[{from:3,to:3,phase:'test',projectKey:'app'}]});
  const first=await refresh();
  assert.equal(first.cutoff,70);
  assert.equal(first.total.tokens,300);
  assert.equal(first.tests.tokens,100);
  assert.equal((await refresh()).sha256,first.sha256);
  assert.doesNotMatch(await readFile(path.join(task.taskDirectory,'.internal','report-usage.json'),'utf8'),/sensitive/);
});

test('只读取已绑定会话的直接子任务，去重、核验父子关系并尊重排除及截止点',async()=>{
  const part=id=>({...tool('task',1,2),state:{metadata:{sessionId:id,parentSessionId:'main'}}});
  const data={info:{id:'main'},messages:[message('m',1,2,[part('ses_x'),part('ses_x')]),message('n',3,4,[part('ses_y')]),message('o',5,6,[part('ses_z')])]};
  const source={ranges:[{from:2,to:2,exclude:true}]};
  const seen=[];
  const children=await childExports(data,source,4,async id=>{
    seen.push(id);
    return {info:{id,parentID:'main'},messages:[]};
  });
  assert.deepEqual(seen,['ses_x']);
  assert.equal(children.length,1);
  const unavailable=async()=>{ throw Object.assign(new Error('offline'),{code:'USAGE_UNAVAILABLE'}); };
  assert.deepEqual(await childExports(data,source,4,unavailable),[]);
  await assert.rejects(childExports(data,source,4,async id=>({info:{id,parentID:'other'}})),/父子关系/);
});
