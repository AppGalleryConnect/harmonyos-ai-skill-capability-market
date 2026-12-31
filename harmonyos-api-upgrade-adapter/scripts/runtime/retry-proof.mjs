import { randomUUID } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runProcess } from '../shared/platform/process.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { requireValue } from './contracts.mjs';
import { verifyRun, workerArgs, toolWorkingDirectory } from './runs.mjs';
import { inside, readJson, writeJson, fingerprint } from './io.mjs';

function identity(plan, manifest, branch) {
  const c = plan.cases.cases.find(c => c.id === branch.caseId);
  const b = c?.branches?.find(b => b.id === branch.branchId);
  const anchor = b?.retryAnchor ?? b?.navigation.at(-1)?.expectAnchor;
  requireValue(b && anchor && (anchor.text || anchor.key || anchor.hint), '复验分支缺少可核对的状态锚点');
  const bindings = plan.spec.smoke.bindings.map(({taskFile,projectPath}) => [taskFile,projectPath]);
  return {runId:manifest.runId, bundle:manifest.packages.after.package,
    binding:sha256(JSON.stringify([bindings, manifest.device.serial])), caseId:c.id, branchId:b.id,
    anchorHash:sha256(JSON.stringify(anchor)), anchor};
}

async function probe(manifest, spec, invoke) {
  const temp = await mkdtemp(path.join(tmpdir(),'retry-state-'));
  try {
    const input = path.join(temp,'input.json');
    await writeJson(input,{hdc:manifest.hdc,serial:manifest.device.serial,bundle:spec.bundle,anchor:spec.anchor});
    const r=await invoke(manifest.python,workerArgs('check-state',input),{cwd:toolWorkingDirectory,timeoutMs:30000});
    requireValue(r.exitCode===0 && !r.timedOut && r.stdout.trim().split(/\r?\n/).at(-1)==='STATE_CONFIRMED',
      '当前前台应用或设备状态未满足复验条件');
  } finally {
    await rm(temp,{force:true,recursive:true});
  }
}

export async function captureRetryProof(directory,branch,invoke=runProcess) {
  const {plan,manifest}=await verifyRun(directory);
  const file=await inside(directory,'execution.json'), execution=await readJson(file);
  requireValue(execution.runId===manifest.runId && Date.parse(execution.finishedAt)<Date.now(),'需要已结束的原运行');
  const spec=identity(plan,manifest,branch);
  await probe(manifest,spec,invoke);
  const {anchor,...binding}=spec;
  const record={...binding,executionSha256:await fingerprint(file),capturedAt:Date.now(),confirmed:true,nonce:randomUUID()};
  const digest=sha256(JSON.stringify(record,null,2)+'\n');
  const relative='retry-state/'+digest+'.json';
  await writeJson(await inside(directory,relative),record,true);
  return {file:relative,sha256:digest};
}

export async function checkRetryProof(directory,relative,plan,manifest,execution,branches,invoke) {
  const match=/^retry-state\/([a-f0-9]{64})\.json$/.exec(relative);
  requireValue(match,'--retry-evidence 需要 capture-retry 返回的证据路径');
  const bytes=await readFile(await inside(directory,relative));
  requireValue(sha256(bytes)===match[1],'复验证据摘要不符');
  const record=JSON.parse(bytes);
  const branch=branches.find(b=>b.caseId===record.caseId && b.branchId===record.branchId);
  requireValue(branch,'复验证据与待执行分支不符');
  const spec=identity(plan,manifest,branch);
  const {anchor,...binding}=spec;
  requireValue(Object.entries(binding).every(([k,v])=>record[k]===v) && record.confirmed===true &&
    record.executionSha256===await fingerprint(await inside(directory,'execution.json')) &&
    Number.isSafeInteger(record.capturedAt) && record.capturedAt>Date.parse(execution.finishedAt) && record.capturedAt<=Date.now(),
    '复验证据过期或来源不符');
  await probe(manifest,spec,invoke);
  return {...branch,file:relative,sha256:match[1],capturedAt:record.capturedAt};
}
