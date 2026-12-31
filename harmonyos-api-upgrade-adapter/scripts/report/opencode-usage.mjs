import os from 'node:os';
import path from 'node:path';
import { mkdtemp, open, readFile, realpath, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { commandInvocation } from '../shared/platform/process.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { isOpenCodeSessionId } from '../shared/platform/task-context.mjs';

const unavailable = () => Object.assign(new Error('OpenCode 会话导出失败或不完整'),{code:'USAGE_UNAVAILABLE'});
const commands = [id=>['export',id,'--pure'], id=>['session','export',id]];

function runExport(args,fd) {
  const options={stdio:['ignore',fd,'ignore'],timeout:60000,windowsHide:true};
  const result=spawnSync('opencode',args,options);
  if (process.platform!=='win32' || result.error?.code!=='ENOENT') return result;
  const shim=commandInvocation('opencode.cmd',args);
  return spawnSync(shim.command,shim.args,{...options,windowsVerbatimArguments:shim.windowsVerbatimArguments});
}

// The exporter may truncate large writes to a pipe. Give it a private regular
// file and remove it before returning, including on parse errors.
export async function exportOpenCode(sessionId) {
  if (!isOpenCodeSessionId(sessionId)) throw new Error('无效的 OpenCode 会话 ID');
  const dir = await mkdtemp(path.join(os.tmpdir(),'adapter-usage-'));
  try {
    for (const [index,command] of [...commands].entries()) {
      const file = path.join(dir,`session-${index}.json`);
      const out = await open(file,'wx',0o600);
      let result;
      try { result=runExport(command(sessionId),out.fd); }
      finally { await out.close(); }
      if (result.error || result.signal) throw unavailable();
      if (result.status!==0) continue;
      // Unsupported subcommands may print help even on a successful exit.
      // Never echo parser errors containing private transcript fragments.
      let data;
      try { data=JSON.parse(await readFile(file,'utf8')); }
      catch { continue; }
      if (!data?.info?.id || !Array.isArray(data.messages)) throw unavailable();
      if (data.info.id!==sessionId) throw new Error('导出会话身份不符');
      if (command!==commands[0]) commands.reverse(); // Reuse the working CLI for child sessions.
      return data;
    }
    throw unavailable();
  } finally { await rm(dir,{recursive:true,force:true}); }
}

// OpenCode 2.x transfers flat messages. Preserve indices for explicit ranges.
export function sessionMessages(data,sessionId) {
  if (!sessionId || data?.info?.id!==sessionId || !Array.isArray(data.messages))
    throw new Error('会话与声明的 sessionId 不符');
  return data.messages.map(m=>{
    if (m.info) {
      if (m.info.role==='assistant' && (!m.info.id || m.info.sessionID!==sessionId))
        throw new Error('模型调用缺少会话身份');
      return m;
    }
    if (!m.type || (m.sessionID!=null && m.sessionID!==sessionId)) throw new Error('模型调用缺少会话身份');
    const info={id:m.id,sessionID:sessionId,role:m.type,time:m.time};
    if (m.type!=='assistant') return {info};
    if (!m.id) throw new Error('模型调用缺少会话身份');
    const t=m.tokens;
    // 2.x exposes disjoint counts. An absent component is not zero.
    const counts=[t?.input,t?.output,t?.reasoning,t?.cache?.read,t?.cache?.write];
    const total=t?.total ?? (counts.every(n=>Number.isSafeInteger(n) && n>=0) ? counts.reduce((a,b)=>a+b) : null);
    info.tokens={total,cache:t?.cache};
    const parts=(m.content??[]).map(p=>{
      if (p.type!=='tool') return {type:p.type};
      const tool=p.name==='shell'?'bash':p.name==='subagent'?'task':p.name;
      return {type:p.type,id:p.id,tool,state:{input:p.state?.input,metadata:p.state?.metadata,
        status:p.state?.status,output:p.state?.output,
        time:{start:p.time?.ran,end:p.time?.completed}}};
    });
    return {info,parts};
  });
}

const slash = s => String(s ?? '').replaceAll('\\','/');
const inputs = m => (m.parts ?? []).filter(p=>p.type==='tool').map(p=>p.state?.input ?? {});
const command = m => inputs(m).map(i=>slash(i.command)).join('\n');

// Never use free-form assistant text or the mere presence of a screenshot
// as evidence. Explicit message ranges override these direct tool markers.
export function toolScope(message,participants) {
  const cmd = command(message);
  const paths = inputs(message).map(i=>slash(i.filePath)).filter(Boolean);
  const runtime = /(?:^|\/)runtime\/cli\.mjs["']?\s+([\w-]+)/g;
  const actions = [...cmd.matchAll(runtime)].map(m=>m[1]);
  const test = actions.some(a=>!['help','report','timing'].includes(a)) ||
    paths.some(f=>/\/evidence\/runtime(?:[-_.][^/]*)?\//.test(f));
  if (!test || /\/(?:toolchain|csv|report)\/cli\.mjs|harmony-api-scan\.mjs/.test(cmd)) return {};
  const projects = participants.filter(p=>p.mode==='upgrade');
  const matching = projects.filter(p=>p.outputLayout?.evidenceDirectory &&
    [cmd,...paths].some(s=>s.includes(slash(p.outputLayout.evidenceDirectory)+'/')));
  const owner = matching.length===1 ? matching[0] : projects.length===1 ? projects[0] : null;
  return projects.length ? {phase:'test', projectKey:owner?.projectKey} : {};
}

// A child receipt identifies a candidate parent only. Verify the reverse
// link and scanner receipt before reading any of its other children.
export async function parentFromChild(childId,load=exportOpenCode) {
  // A receipt from a host without an exporter must not trigger a local lookup.
  if (!isOpenCodeSessionId(childId)) throw unavailable();
  const child=await load(childId);
  if (child.info?.id!==childId) throw new Error('子会话身份不符');
  const sessionId=child.info.parentID;
  if (!sessionId) throw unavailable();
  if (sessionId===childId || !isOpenCodeSessionId(sessionId)) throw new Error('子会话的父会话无效');
  return {sessionId,child};
}

async function verifyTaskReceipt(task,initializations) {
  if (initializations.length!==1) throw unavailable();
  const {output,status}=initializations[0];
  if (status && status!=='completed') throw unavailable();
  let receipt;
  try { receipt=typeof output==='string' ? JSON.parse(output) : output; }
  catch { throw unavailable(); }
  const result=receipt?.result;
  if (receipt?.ok!==true || !result?.taskId || typeof result.taskFile!=='string') throw unavailable();
  if (result.taskId!==task.taskId || !path.isAbsolute(result.taskFile)) throw new Error('会话初始化回执与当前任务不符');
  const physical=await realpath(result.taskFile).catch(()=>null);
  if (!physical || !samePath(physical,await realpath(task.taskFile))) throw new Error('会话初始化回执的任务路径不符');
}

// Only fetch children explicitly linked by a task tool within the selected scope.
export async function childExports(data,source,cutoff,load=exportOpenCode,onMissing=()=>{},recovery) {
  const children = new Map(), initializations=[];
  for (const [i,m] of sessionMessages(data,source.sessionId ?? data.info.id).slice(0,source.through).entries()) {
    const tag = source.ranges?.find(r=>r.from<=i+1 && i+1<=r.to);
    const end=m.info.time?.completed;
    if (tag?.exclude || m.info.role!=='assistant' || !Number.isSafeInteger(end) || end>cutoff) continue;
    for (const p of m.parts ?? []) {
      if (p.type!=='tool') continue;
      if (recovery && p.tool==='bash' && /(?:^|[\/\s"'])harmony-api-scan\.mjs["']?\s+init-task(?:\s|$)/.test(slash(p.state?.input?.command)))
        initializations.push(p.state);
      if (p.tool!=='task' || (recovery && !initializations.length)) continue;
      // A terminal failure can follow successful model calls in the same child.
      const status=p.state?.status, failed=status==='error' || status==='failed';
      if ((status && status!=='completed' && !failed) || p.state?.time?.end>cutoff) {
        onMissing(null);
        continue;
      }
      const meta = p.state?.metadata;
      const id=meta?.sessionId ?? meta?.sessionID;
      const parent=meta?.parentSessionId ?? meta?.parentSessionID;
      if (parent && parent!==data.info.id) throw new Error('任务工具的父会话不符');
      if (!isOpenCodeSessionId(id)) { onMissing(null); continue; }
      const prior=children.get(id);
      if (!prior) children.set(id,{tag,failed});
      else if (failed) prior.failed=true;
    }
  }
  if (recovery) {
    if (!children.has(recovery.child.info.id)) throw unavailable();
    await verifyTaskReceipt(recovery.task,initializations);
  }
  const sessions=[];
  for (const [id,{tag,failed}] of children) {
    let child;
    try { child=id===recovery?.child.info.id ? recovery.child : await load(id); }
    catch (error) {
      if (error.code!=='USAGE_UNAVAILABLE') throw error;
      onMissing(id);
      continue;
    }
    if (child.info?.id!==id || child.info.parentID!==data.info.id)
      throw new Error('子会话与任务的父子关系不符');
    if (!child.messages.some(m=>{
      const info=m.info ?? m;
      return (info.role ?? info.type)==='assistant' && info.time?.completed!=null && info.time.completed<=cutoff;
    })) onMissing(id);
    sessions.push({data:child,sessionId:id,failed,
      ranges:tag?.phase && child.messages.length ? [{from:1,to:child.messages.length,phase:tag.phase,projectKey:tag.projectKey}] : []});
  }
  return sessions;
}

export function renderBoundary(data,taskFile) {
  const render = sessionMessages(data,data.info.id).findLast(m=>{
    const cmd = command(m);
    return cmd.includes(slash(path.resolve(taskFile))) && /\/report\/cli\.mjs["']?\s+render\b/.test(cmd);
  });
  return render?.info.time?.created;
}
