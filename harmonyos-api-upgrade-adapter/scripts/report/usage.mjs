import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { optionalJson } from '../shared/platform/group-results.mjs';
import { readTask, withTaskLock } from '../shared/platform/task-context.mjs';
import { collectUsageEvidence } from './usage-evidence.mjs';
import { toolScope, exportOpenCode, parentFromChild, childExports, renderBoundary, sessionMessages } from './opencode-usage.mjs';
import { unionMs } from '../runtime/timing.mjs';

const time = v => Number.isSafeInteger(v) ? v : typeof v==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
const amount = n => Number.isSafeInteger(n) && n>=0 ? n : null;
const idOf = (...parts) => sha256(JSON.stringify(parts));
const fileOf = task => path.join(task.taskDirectory,'.internal','report-usage.json');
const valid = (v,msg) => { if (!v) throw new Error(msg); };

// Read only the explicitly bound export. Never copy tool inputs, output, or message bodies.
export function sessionEvents(data, {sessionId,host='opencode',ranges=[],through=Infinity},participants=[]) {
  const records=[], messages=sessionMessages(data,sessionId).slice(0,through);
  const childKey=data.info.parentID ? idOf(host,sessionId) : undefined;
  let silence;
  for (const [index,m] of messages.entries()) {
    const info=m.info;
    if (info.role!=='assistant') continue;
    const start=time(info.time?.created), end=time(info.time?.completed);
    const tag=ranges.find(r=>r.from<=index+1 && index+1<=r.to) ?? toolScope(m,participants);
    const base={projectKey:tag.projectKey,phase:tag.phase ?? 'mixed'};
    if (childKey) base.childKey=childKey;
    if (tag.exclude===true) continue;
    const id=idOf(host,sessionId,info.id);
    const empty=!m.parts?.length && info.tokens?.total==null;
    if (empty && silence==null) silence=start;
    if (!empty && silence!=null) {
      records.push({phase:'mixed',id:idOf(id,'gap'),kind:'unknown',start:silence,end:start});
      silence=null;
    }
    if (end==null) continue;
    const tools=(m.parts??[]).filter(p=>p.type==='tool');
    const questions=tools.filter(p=>p.tool==='question');
    const tokens=amount(info.tokens?.total);
    const waits=questions.map(p=>[time(p.state?.time?.start),time(p.state?.time?.end)]);
    const timed=!empty && start!=null && end>=start &&
      waits.every(([a,b])=>a!=null && b!=null && start<=a && a<=b && b<=end);
    records.push({...base,id,kind:'model',tokens,cache:amount(info.tokens?.cache?.read),
      start,end,active:!empty && !tools.length,...(tools.length && timed ? {timedByParts:true} : {})});
    // A shell timestamp can describe only the return. Use the completed
    // assistant turn, split at question intervals, never the gap between turns.
    if (tools.length && timed) {
      let cursor=start;
      for(const [a,b] of [...waits.sort(([a],[b])=>a-b),[end,end]]) {
        if(cursor<a) records.push({...base,id:idOf(id,'turn',cursor),kind:'work',start:cursor,end:a});
        cursor=Math.max(cursor,b);
      }
    }
    for (const [j,p] of (m.parts??[]).entries()) if (p.type==='tool') {
      if (p.tool==='bash' && !questions.length && timed) continue;
      const t=p.state?.time;
      records.push({...base,id:idOf(id,p.callID??p.id??j),kind:p.tool==='question'?'wait':'work',
        start:time(t?.start),end:time(t?.end)});
    }
  }
  return records;
}

export function normalizeEvents(input) {
  return input.map(e=>{
    valid(e.id && typeof e.id==='string' && ['model','work','wait','unknown'].includes(e.kind),'统计事件缺少稳定 ID 或类型');
    return {id:idOf(e.host??'host',e.sessionId,e.id),kind:e.kind,phase:e.phase??'mixed',projectKey:e.projectKey,
      tokens:e.kind==='model'?amount(e.tokens):null,cache:amount(e.cache),start:time(e.startedAt),end:time(e.finishedAt),
      budget:amount(e.timeoutMs),active:e.active!==false};
  });
}

// Local receipts are rebuilt on every refresh. Their end times must never
// advance the host import boundary or make a local-only snapshot look bound.
function hostSnapshot(task,data) {
  if (!data) return {taskId:task.taskId,cutoff:null,completeTime:false,completeTokens:false,records:[]};
  valid(data.taskId===task.taskId,'统计来源任务不匹配');
  const {summary,unavailable,hostCutoff=data.cutoff,...host}=data;
  return {...host,cutoff:hostCutoff,records:host.records.filter(r=>!r.source)};
}

async function saveUsage(taskFile,input,options={}) {
  const config=options.config ?? JSON.parse(await readFile(input,'utf8'));
  return withTaskLock(taskFile,async task=>{
    valid(config.taskId===task.taskId || (options.auto && config.taskId==null && input===task.usageInput),'统计来源必须绑定当前 taskId');
    const previous=await optionalJson(fileOf(task));
    const prior=hostSnapshot(task,previous.value);
    const records=new Map(prior.records.map(r=>[r.id,r]));
    const incoming=normalizeEvents(config.events??[]);
    for (const source of config.sessions??[]) {
      valid(source.through===undefined || Number.isSafeInteger(source.through) && source.through>0,'无效消息截点');
      let last=0;
      for (const r of source.ranges??[]) {
        valid(Number.isSafeInteger(r.from) && r.from>last && Number.isSafeInteger(r.to) && r.to>=r.from,'会话区间须按顺序且不可重叠');
        last=r.to;
      }
      const data=source.data ?? JSON.parse(await readFile(path.resolve(path.dirname(input),source.file),'utf8'));
      incoming.push(...sessionEvents(data,source,task.participants));
    }
    // Auto-bound feeds advance only on completed records. Re-rendering is idempotent.
    const cutoff=config.cutoff!=null ? time(config.cutoff) : options.auto
      ? incoming.reduce((n,e)=>Math.max(n,e.end??0),prior?.cutoff??0) || null
      : prior?.cutoff;
    if (cutoff==null && options.auto && !incoming.length) return;
    valid(Number.isSafeInteger(cutoff) && cutoff>=(prior?.cutoff??0),'需要带时区且不早于上次快照的 cutoff');
    for (const event of incoming) {
      if(event.kind==='model' && event.end==null && config.sessions?.length) continue;
      valid(['task','test','mixed'].includes(event.phase) && (event.projectKey==null ||
        task.participants.some(p=>p.projectKey===event.projectKey)), '未知统计阶段或工程');
      if (event.start!=null && event.start>cutoff || event.end!=null && event.end>cutoff) continue;
      const old=records.get(event.id);
      if (old) for (const [key,val] of Object.entries(old)) {
        if (val==null || key==='phase' && val==='mixed') continue;
        if (event[key]==null || key==='phase' && event.phase==='mixed') event[key]=val;
        valid(event[key]===val,'同一调用的统计记录冲突');
      }
      records.set(event.id,event);
    }
    const snapshot={taskId:task.taskId,cutoff,completeTime:config.completeTime===true,
      completeTokens:config.completeTokens===true,records:[...records.values()]};
    snapshot.missingChildren=amount(options.missingChildren);
    if (options.children) {
      snapshot.childSessions=options.children.length;
      snapshot.failedChildren=options.children.filter(child=>child.failed).length;
    }
    // A later automatic refresh must not reintroduce explicitly excluded turns.
    if ((task.openCodeSessionId || options.recovered) && options.ranges?.length)
      snapshot.ranges=options.ranges.map(({from,to,exclude,phase,projectKey})=>({from,to,exclude,phase,projectKey}));
    return writeUsage(task,previous,snapshot,options);
  });
}

// Called under the task lock. Publish the records and their summary together,
// without copying the evidence paths used for delivery verification.
async function writeUsage(task,previous,host,{auto=false,unavailable=false}={}) {
  const {file,value:prior}=previous;
  const snapshot=await combineUsage(task,host,unavailable);
  const {cutoff,records,summary}=snapshot;
  // Put the summary before potentially thousands of individual events.
  const {taskId,cutoff:hostCutoff,records:hostRecords,...metadata}=host;
  const data={taskId,cutoff,hostCutoff,summary,...metadata,...(unavailable?{unavailable}:{}),records};
  const bytes=JSON.stringify(data,null,2)+'\n', hash=sha256(bytes);
  if (hash!==previous.hash) {
    if (prior) {
      const archived=JSON.stringify(prior,null,2)+'\n';
      await atomicWrite(path.join(path.dirname(file),'usage-'+sha256(archived)+'.json'),archived);
      const revision={previous:sha256(archived),current:hash,cutoff,
        reason:auto?'BOUND_FEED':cutoff===prior.cutoff?'LATE_USAGE':'NEW_CUTOFF'};
      await atomicWrite(path.join(path.dirname(file),'usage-change-'+hash+'.json'),JSON.stringify(revision));
    }
    await atomicWrite(file,bytes);
  }
  snapshot.files.unshift({file,hash});
  return {snapshot,hash};
}

function importReceipt({snapshot,hash,...details}) {
  return {records:snapshot.records.length,cutoff:snapshot.cutoff,sha256:hash,
    total:measure(snapshot),tests:measure(snapshot,true),...details};
}

export async function importUsage(taskFile,input,options) {
  const saved=await saveUsage(taskFile,input,options);
  return saved && importReceipt(saved);
}

export function measure(snapshot,test=false,key) {
  const work=[],wait=[],unknown=[],cacheValues=[],tokens=[];
  let modelCalls=0,missingTokenCalls=0;
  let partialTime=!snapshot.completeTime,partialTokens=!snapshot.completeTokens, anomalies=0;
  for(const e of new Map(snapshot.records.map(r=>[r.id,r])).values()) {
    if(test && e.phase==='task' || key && e.projectKey && e.projectKey!==key) continue;
    const missing=test && e.phase!=='test' || key && !e.projectKey;
    if(e.kind==='model') {
      if (!missing) {
        modelCalls++;
        if (e.tokens==null) missingTokenCalls++;
      }
      if(missing || e.tokens==null) partialTokens=true;
      else { tokens.push(e.tokens); if(e.cache!=null && e.cache<=e.tokens) cacheValues.push(e.cache); }
    }
    if(missing || e.start==null || e.end==null || e.start>e.end) {partialTime=true;continue;}
    const span=[e.start,e.end];
    if(e.budget>0 && e.end-e.start>e.budget) anomalies++;
    if(e.timedByParts) continue;
    if(e.kind==='model' && e.active===false && e.tokens!=null) {partialTime=true; continue;}
    if(e.kind==='wait') wait.push(span);
    else if(e.kind==='unknown' || e.active===false) { unknown.push(span); partialTime=true; }
    else work.push(span);
  }
  const ms=unionMs(work), known=unionMs([...work,...wait]);
  const cache=cacheValues.reduce((a,b)=>a+b,0), total=tokens.reduce((a,b)=>a+b,0);
  return {modelCalls,missingTokenCalls,ms:work.length||!partialTime?ms:null,partialTime,
    tokens:tokens.length||!partialTokens?total:null,partialTokens,
    cache,nonCached:tokens.length && cacheValues.length===tokens.length?total-cache:null,peak:tokens.reduce((a,b)=>Math.max(a,b),0),
    waitMs:known-ms,unknownMs:unionMs([...work,...wait,...unknown])-known,anomalies};
}

async function recordSession(task,file,sessionId,cutoff,{childSessionId,withChildren=Boolean(childSessionId),ranges,live=false,load=exportOpenCode}={}) {
  valid(!task.usageInput,'任务已绑定 --usage-input，不能切换到会话统计');
  let recovery;
  if (childSessionId) {
    valid(!file && !sessionId && !task.openCodeSessionId && withChildren,'子会话恢复仅适用于未绑定主会话且包含子任务的统计');
    const parent=await parentFromChild(childSessionId,load);
    sessionId=parent.sessionId;
    recovery={task,child:parent.child};
  }
  valid(!task.openCodeSessionId || task.openCodeSessionId===sessionId,'会话与任务初始化时绑定的 OpenCode 会话不符');
  const raw=file ? JSON.parse(await readFile(file,'utf8')) : await load(sessionId);
  const data={info:raw.info,messages:sessionMessages(raw,sessionId)};
  const prior=hostSnapshot(task,(await optionalJson(fileOf(task))).value);
  ranges ??= prior?.ranges;
  if (!ranges && (task.openCodeSessionId || recovery)) {
    // A reused shell session may contain earlier, unrelated user requests.
    const created=time(task.createdAt);
    const start=data.messages.findLastIndex(m=>m.info.role==='user' && (time(m.info.time?.created) ?? Infinity)<=created);
    if (start>0) ranges=[{from:1,to:start,exclude:true}];
  }
  ranges ??= [];
  const boundary=renderBoundary(data,task.taskFile);
  const last=data.messages.reduce((end,m)=>m.info.role==='assistant'?Math.max(end,time(m.info.time?.completed)??0):end,0);
  cutoff ??= live && !file ? Math.max(last,prior?.cutoff??0) : prior?.cutoff ?? boundary ?? last;
  if (live && !cutoff) throw Object.assign(new Error('会话暂无已完成的调用'),{code:'USAGE_UNAVAILABLE'});
  valid(time(cutoff)>0,'缺少有效的统计截止时间');
  const main={data,sessionId,ranges};
  let missingChildren=withChildren ? 0 : null;
  const children=withChildren ? await childExports(data,main,time(cutoff),load,id=>{
    // An unidentified task cannot be deduplicated against known children.
    if (!id) missingChildren=null;
    else if (missingChildren!==null) missingChildren++;
  },recovery) : undefined;
  const sessions=[main,...(children??[])];
  const result=await saveUsage(task.taskFile,task.taskFile,{
    config:{taskId:task.taskId,cutoff,sessions},children,missingChildren,ranges,recovered:Boolean(recovery)
  });
  return {...result,sessions:sessions.length,missingChildren};
}

export async function importSession(taskFile,file,sessionId,cutoff,options) {
  const task=await readTask(taskFile);
  const result=await recordSession(task,file,sessionId,cutoff,options);
  return importReceipt(result);
}

export async function readUsage(task,{refresh=true,unavailable=false,load,publish=false}={}) {
  if (refresh && task.usageInput) {
    try {
      const saved=await saveUsage(task.taskFile,task.usageInput,{auto:true});
      if (saved) return saved.snapshot;
    }
    catch(error) {
      if (error.code!=='ENOENT' && !(error instanceof SyntaxError)) throw error;
      unavailable=true;
    }
  } else if (refresh && (task.openCodeSessionId || task.openCodeChildSessionId)) {
    const childSessionId=task.openCodeSessionId ? undefined : task.openCodeChildSessionId;
    try {
      const saved=await recordSession(task,null,task.openCodeSessionId,undefined,{childSessionId,live:true,withChildren:true,load});
      return saved.snapshot;
    }
    catch(error) {
      if (error.code!=='USAGE_UNAVAILABLE') throw error;
      unavailable=true;
    }
  }
  if (publish || refresh) return withTaskLock(task.taskFile,async ()=>{
    const previous=await optionalJson(fileOf(task));
    const host=hostSnapshot(task,previous.value);
    const saved=await writeUsage(task,previous,host,{unavailable:unavailable || previous.value?.unavailable});
    return saved.snapshot;
  });

  // Readback checks the published summary against the original events and
  // current receipts. Never rewrite a stale summary during verification.
  const {file,hash,value}=await optionalJson(fileOf(task));
  const snapshot=await combineUsage(task,hostSnapshot(task,value),unavailable || value?.unavailable);
  if (value?.summary) valid(value.cutoff===snapshot.cutoff && isDeepStrictEqual(value.summary,snapshot.summary),
    '报告来源用量已变化，请重新生成报告');
  if (hash) snapshot.files.unshift({file,hash});
  return snapshot;
}

async function combineUsage(task,data,unavailable=false) {
  const records=[...data.records],files=[];
  const dual = new Set(task.participants.map(p=>p.mode)).size>1;
  let cutoff=data.cutoff;
  const seen=new Set();
  await collectUsageEvidence(task,(phase,projectKey,identity,from,to)=>{
    const start=time(from),end=time(to),id=idOf(...identity);
    if(start==null || end==null || end<start || seen.has(id)) return false;
    seen.add(id);
    records.push({kind:'work',phase,id,projectKey,start,end,source:identity[0]});
    cutoff=Math.max(cutoff??0,end);
    return true;
  },files);
  const snapshot={...data,dual,cutoff,records,files,unavailable,
    bound:Boolean(task.usageInput || task.openCodeSessionId || data.cutoff!=null || unavailable),
    completeTime:Boolean(!unavailable && data.completeTime && cutoff===data.cutoff),
    completeTokens:Boolean(!unavailable && data.completeTokens && cutoff===data.cutoff)};
  snapshot.summary=usageSummary(snapshot);
  return snapshot;
}

export function usageCheck(snapshot,total=measure(snapshot)) {
  const missingChildren=snapshot.unavailable ? null : amount(snapshot.missingChildren);
  const {modelCalls,missingTokenCalls}=total;
  const diagnostics=snapshot.childSessions==null ? {} : {
    childSessions:snapshot.childSessions,failedChildren:snapshot.failedChildren,missingTokenCalls
  };
  const result=(status,warning=null)=>({status,warning,modelCalls,missingChildren,
    tokens:total.tokens,durationMs:total.ms,cutoff:snapshot.cutoff,...diagnostics});
  if (snapshot.unavailable) return result('UNAVAILABLE','宿主用量获取失败，仅保留已有统计');
  if (!snapshot.bound) return result('UNBOUND','未绑定宿主用量，请核对本任务的统计源或主会话 ID');
  if (total.tokens==null) return result('NO_TOKENS','缺少模型 Token 记录');
  if (missingChildren) return result('PARTIAL','缺少 '+missingChildren+' 个子任务的用量');
  if (missingTokenCalls) return result('PARTIAL','部分调用缺少 Token 记录');
  return result(total.partialTokens || total.partialTime?'PARTIAL':'COMPLETE');
}

// The same interval can occur in several details. Only the full event set
// determines the task total. Never infer zero from an absent category.
function usageSummary(snapshot) {
  const measured=measure(snapshot);
  const {status,tokens,durationMs,modelCalls,missingChildren}=usageCheck(snapshot,measured);
  const groups={scan:[],build:[],test:[]}, children=new Map();
  for (const record of snapshot.records) {
    if (record.source==='scan' || record.source==='build') groups[record.source].push(record);
    if (record.phase==='test') groups.test.push(record);
    if (record.childKey) {
      if (!children.has(record.childKey)) children.set(record.childKey,[]);
      children.get(record.childKey).push(record);
    }
  }
  const detail=records=>{
    const {tokens,ms}=measure({records});
    return {...(tokens!=null?{tokens}:{}),...(ms!=null?{durationMs:ms}:{})};
  };
  const breakdown={};
  for (const [key,records] of Object.entries(groups)) {
    const values=detail(records);
    if (Object.keys(values).length) breakdown[key]=values;
  }
  for (const [id,records] of children) {
    const values=detail(records);
    if (Object.keys(values).length) (breakdown.children??=[]).push({id,...values});
  }
  return {total:{tokens,durationMs,modelCalls},breakdown,quality:{
    status,completeTime:!measured.partialTime,completeTokens:!measured.partialTokens,
    childSessions:amount(snapshot.childSessions),failedChildren:amount(snapshot.failedChildren),
    missingChildren,missingTokenCalls:measured.missingTokenCalls
  }};
}

function duration(ms) {
  if(ms==null)return '未获取';
  if(ms>0 && ms<1000)return '&lt;1 秒';
  const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s/60)%60;
  return [h&&h+' 小时',(h||m)&&m+' 分',s%60+' 秒'].filter(Boolean).join(' ');
}
export function usageHtml(snapshot,test=false,key) {
  const x=measure(snapshot,test,key),label=test?'测试验证':'总';
  const show=(value,partial)=>value==='未获取'?value:partial?'已记录 '+value+'（部分）':value;
  const title=test?(key?'当前工程 · '+key.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'):'本任务测试验证汇总 · 全部工程'):snapshot.dual?'整个任务，含行为升级和废弃 API 迁移':'整个任务（含测试验证）';
  const split=x.nonCached==null?'':'<div><span>其中缓存读取 <b>'+x.cache.toLocaleString('en-US')+'</b></span> <span>不含缓存读取 <b>'+x.nonCached.toLocaleString('en-US')+'</b></span></div>';
  const sources=[['scan','扫描'],['build','构建'],['preflight','预检'],['run','设备执行']].map(([source,label])=>{
    const count=snapshot.records.filter(r=>r.source===source && (!test || r.phase==='test') && (!key || r.projectKey===key)).length;
    return count?label+' '+count+' 次':'';
  });
  const notes=[...sources,snapshot.unavailable?'绑定的宿主统计来源不可用':'',snapshot.cutoff!=null?'统计截止 '+new Date(snapshot.cutoff).toISOString():'无可用统计截止时间',
    amount(snapshot.missingChildren)?'缺少 '+snapshot.missingChildren+' 个子任务的用量':'',
    x.tokens==null && !snapshot.unavailable?(snapshot.bound?'缺少可归属的模型用量':'未绑定宿主用量，仅统计任务和设备回执'):'',
    x.partialTime?(x.ms==null?'未获取工作区间':'仅含已记录工作区间'):'',x.partialTokens?'缺少完整宿主、子任务或阶段归属记录':'',
    x.peak?'单次峰值 '+x.peak.toLocaleString('en-US'):'',
    x.waitMs?'等待 '+duration(x.waitMs):'',x.unknownMs?'未归因 '+duration(x.unknownMs):'',x.anomalies?'超预算 '+x.anomalies+' 次':''];
  return '<div class="report-usage"><strong>'+title+'</strong><div><span>'+label+'耗时 <b>'+show(duration(x.ms),x.partialTime)+'</b></span> <span>'+label+' Token 消耗量 <b>'+show(x.tokens==null?'未获取':x.tokens.toLocaleString('en-US'),x.partialTokens)+'</b></span></div>'+split+'<details><summary>统计依据</summary>'+notes.filter(Boolean).join(' · ')+'</details></div>';
}
