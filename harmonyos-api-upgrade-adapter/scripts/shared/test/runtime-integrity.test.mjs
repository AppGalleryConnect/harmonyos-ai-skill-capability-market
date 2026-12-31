import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, realpath } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { runBuild } from '../../toolchain/build.mjs';
import { archivePackage, freezeRun } from '../../runtime/runs.mjs';
import { executeRun } from '../../runtime/execute.mjs';
import { auditRun, writeReport } from '../../runtime/report.mjs';
import { runProcess } from '../platform/process.mjs';
import { fileURLToPath } from 'node:url';
import { readVerification } from '../platform/task-view.mjs';
import { captureInputBasis, verifyInputBasis } from '../platform/input-basis.mjs';
import { validatePlan } from '../../runtime/contracts.mjs';
import { validateVisualVerdict, aggregateRows } from '../../runtime/report.mjs';
import { auditPages } from '../../runtime/page-audit.mjs';
import { generateCaseTemplate } from '../../runtime/generate.mjs';
import { fixture } from './fixtures/runtime/plan.mjs';
import { hap } from './fixtures/runtime/hap.mjs';

async function root(t) {
  const directory=await realpath(await mkdtemp(path.join(os.tmpdir(),'adapter integrity 中文 ')));
  t.after(()=>rm(directory,{recursive:true,force:true})); return directory;
}

test('构建前输入与构建后包绑定，登记旧构建不接受后来改变的helper', async t=>{
  const directory=await root(t), source=path.join(directory,'Page.ets'), helper=path.join(directory,'helper.ets'), artifact=path.join(directory,'entry.hap');
  await writeFile(source,'source'); await writeFile(helper,'original'); await writeFile(artifact,hap(26));
  const receipt=await runBuild({project:directory,environment:{tools:{ohpm:{path:process.execPath},hvigorw:{path:process.execPath}}},
    evidenceDirectory:path.join(directory,'evidence'),args:['assembleApp'],inputFiles:[source,helper],artifactFiles:[artifact]},
  {run:async()=>({exitCode:0,stdout:'complete log',stderr:''})});
  const info={phase:'before',original:true,product:'default',module:'entry',package:'example.app',ability:'Ability',target:'26',compatible:'22',
    sourceDescription:'original',inputs:[source,helper],artifacts:[{path:artifact,signed:false}],
    build:{exitCode:0,command:'hvigorw assembleApp',cwd:directory,log:path.join(receipt.directory,'build.stdout.log'),receipt:receipt.receiptPath}};
  await writeFile(helper,'changed');
  await assert.rejects(archivePackage(path.join(directory,'packages'),'before',info),/构建后输入已变化/);
  const actual=await readVerification({participant:{outputLayout:{deliveryDirectory:directory}},raw:{}},
    {kind:'build',record:receipt.receiptPath,rowIds:['row']});
  assert.equal(actual.status,'STALE');
  await writeFile(helper,'original');
  const pkg=await archivePackage(path.join(directory,'packages'),'before',info);
  assert.equal(pkg.buildBinding.files.length,2);
  assert.equal(await readFile(path.join(directory,'packages',pkg.inputs[1].snapshot),'utf8'),'original');
  await writeFile(artifact,hap(25));
  await assert.rejects(archivePackage(path.join(directory,'other'),'before',info),/本次构建产物不一致/);
});

test('构建中输入变化使进程成功不能登记为有效构建',async t=>{
  const directory=await root(t), source=path.join(directory,'source.ets'); await writeFile(source,'old');
  const receipt=await runBuild({project:directory,environment:{tools:{ohpm:{path:process.execPath},hvigorw:{path:process.execPath}}},
    evidenceDirectory:path.join(directory,'evidence'),args:['assembleApp'],inputFiles:[source]},
  {run:async(_,args)=>{if(args[0]!=='install') await writeFile(source,'new');return{exitCode:0,stdout:'ok',stderr:''};}});
  assert.equal(receipt.status,'INPUT_CHANGED'); assert.equal(receipt.build.exitCode,0);
});

test('产物参数错误在启动依赖和 Hvigor 前拒绝，产物缺失单列回执', async t => {
  const directory = await root(t), file = path.join(directory, '未来的产物.hap');
  const options = { project: directory, evidenceDirectory: path.join(directory, 'evidence'), args: ['assembleApp'],
    environment: { tools: { ohpm: { path: process.execPath }, hvigorw: { path: process.execPath } } } };
  const calls = [];
  const run = async (_, args) => { calls.push(args[0]); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const invalid = await runBuild({ ...options, artifactFiles: [{ path: file }] }, { run });
  assert.equal(invalid.status, 'INPUT_INVALID');
  assert.match(invalid.error, /--artifacts.*路径字符串数组/);
  assert.deepEqual(calls, []);
  const missing = await runBuild({ ...options, artifactFiles: [file] }, { run });
  assert.equal(missing.status, 'ARTIFACT_UNAVAILABLE');
  assert.equal(missing.build.exitCode, 0);
  assert.deepEqual(calls, ['install', 'assembleApp']);
});

test('输入物理身份拒绝符号链接/junction重复，副本漂移可检测',async t=>{
  const directory=await root(t), source=path.join(directory,'src'); await mkdir(source); const file=path.join(source,'a.ets'); await writeFile(file,'one');
  const alias=path.join(directory,'alias'); await symlink(source,alias,process.platform==='win32'?'junction':'dir');
  await assert.rejects(captureInputBasis([file,path.join(alias,'a.ets')],path.join(directory,'duplicate')),/重复物理/);
  const basis=await captureInputBasis([file],path.join(directory,'basis')); await verifyInputBasis(basis);
  await writeFile(basis.files[0].snapshot,'changed'); await assert.rejects(verifyInputBasis(basis),/副本已变化/);
});

test('全量功能覆盖落实到每个point与row关联，行级gap不能掩盖漏分支',()=>{
  const p=fixture(); p.spec.requireFunctionalCoverage=true;
  p.spec.points.push({...structuredClone(p.spec.points[0]),id:'cancel'});
  p.spec.gaps.push({pointId:'cancel',rowRefs:p.spec.points[1].rowRefs,reason:'未测取消'});
  assert.throws(()=>validatePlan(p),/必要分支缺少功能/);
  p.spec.gaps[0].kind='functional'; assert.doesNotThrow(()=>validatePlan(p));
});

test('视觉结论拒绝通过加回归，后台不适用不计页面失败',()=>{
  assert.throws(()=>validateVisualVerdict({status:'PASS',difference:'REGRESSION'}),/矛盾/);
  assert.doesNotThrow(()=>validateVisualVerdict({status:'FAIL',difference:'REGRESSION'}));
  const p=fixture(), rowRefs=p.spec.points[0].rowRefs;
  p.routeMap.pageComparison={gaps:[{rowRefs,reasonCode:'NO_VISIBLE_PAGE',reason:'后台生命周期'}]};
  assert.deepEqual(auditPages(p,{},'COMPARE',null,[]).map(p=>[p.difference,p.applicable]),[['NOT_REQUIRED',false]]);
});

test('逐行验收保留独立PASS，不把另一行或其他来源问题扩散',async t=>{
  const directory=await root(t), p=fixture(), ids=p.sources[0].rows.map(r=>r.rowId);
  const audit={schemaVersion:1,rowStatusVersion:1,mode:'COMPARE',sources:[{sourceId:'app',sha256:p.sources[0].sha256}],globalProblems:[],problems:['other row capture missing'],
    rows:ids.map((rowId,i)=>({sourceId:'app',rowId,coverage:i?'PARTIAL':'COMPLETE',compared:!i,pageDifference:'NOT_REQUIRED',after:{functional:i?'UNVERIFIED':'PASS',visual:'NOT_REQUIRED'}}))};
  await writeFile(path.join(directory,'audit.json'),JSON.stringify(audit)); await writeFile(path.join(directory,'screenshots-by-source.json'),'{}');
  const actual=await readVerification({participant:{outputLayout:{deliveryDirectory:directory}},raw:{sha256:p.sources[0].sha256}},
    {kind:'runtime',record:'audit.json',sourceId:'app',rowIds:ids});
  assert.equal(actual.status,'UNVERIFIED');assert.equal(actual.rowStatuses[ids[0]],'PASS');assert.equal(actual.rowStatuses[ids[1]],'UNVERIFIED');
});

test('阻断分支不丢弃独立兄弟分支的功能实测',()=>{
  const p=fixture(), c=p.cases.cases[0], first=c.assertions[0]; first.rowRefs=[first.rowRefs[0]]; first.branchId='B1';
  c.assertions.push({...structuredClone(first),id:'A2',branchId:'B2',rowRefs:[p.spec.points[0].rowRefs[1]]});
  const record={valid:true,dataVerified:false,branches:{B1:{valid:true},B2:{valid:false,reason:'login'}},observations:{A1:'PASS'},visuals:{},captures:[]};
  const rows=aggregateRows(p,{before:{C1:record},after:{C1:record}},'COMPARE');
  assert.equal(rows[0].coverage,'COMPLETE');assert.equal(rows[0].comparable,true);assert.equal(rows[1].after.functional,'UNVERIFIED');
});

test('分支脚本骨架绑定路线ID，不生成可冒充业务验证的动作',()=>{
  const c={id:'page',branches:[{id:'B1',navigation:[{id:'S1'},{id:'S2'}]}]};
  const program=JSON.parse(generateCaseTemplate(c));assert.equal(program.schemaVersion,2);
  assert.deepEqual(program.branches[0].navigate.map(s=>s.args[0]),['S1','S2']);assert.deepEqual(program.branches[0].scenarios,[]);
});

test('版本2真实Python执行贯通前后审计与截图投影，受阻分支不污染兄弟行',async t=>{
  const directory=await root(t), source=path.join(directory,'Page.ets'), artifact=path.join(directory,'app.hap'), log=path.join(directory,'build.log');
  await writeFile(source,'source');await writeFile(artifact,hap(26));await writeFile(log,'fixture build evidence');
  const packagesDirectory=path.join(directory,'packages');
  const info={product:'default',module:'entry',package:'example.app',ability:'Ability',target:'26',compatible:'22',original:true,
    sourceDescription:'synthetic package and fake device',inputs:[source],artifacts:[{path:artifact,signed:false}],build:{command:'fixture',cwd:directory,exitCode:0,log}};
  await archivePackage(packagesDirectory,'before',{...info,phase:'before'});await archivePackage(packagesDirectory,'after',{...info,phase:'after',original:false});
  const p=fixture(), c=p.cases.cases[0], refs=p.spec.points[0].rowRefs;
  c.assertions=[];c.capturePoints=[];c.branches=[];
  for (const [i,ref] of refs.entries()) {
    const id=`B${i+1}`, assertionId=`A${i+1}`;
    c.branches.push({id,pointId:'confirm',routeId:'home',state:{button:'确定'},reset:'read actual button',
      navigation:[{...p.routeMap.routes[0].steps[0],id:'S1',expectAnchor:{text:'确定'}}],trigger:[{op:'click',args:[{text:'确定'}]}]});
    c.assertions.push({id:assertionId,pointId:'confirm',branchId:id,rowRefs:[ref],kind:'functional',beforeExpected:'确定',afterExpected:'确定'});
    c.capturePoints.push({id:`overview${i}`,branchId:id,region:'overview',assertionIds:[assertionId]},
      {id:`target${i}`,branchId:id,region:'target',assertionIds:[assertionId]});
  }
  const program=JSON.parse(generateCaseTemplate(c));
  for (const [i,b] of program.branches.entries()) {
    b.verify_preconditions=[{op:'require_visible',args:[{text:'确定'}],save:'initial'},
      {op:'data_ready',args:[{button:{$ref:['initial','attributes','text']}}]}];
    b.verify_target=[{op:'require_visible',args:[{text:'确定'}]}];
    b.scenarios=[{op:'capture',args:[`overview${i}`]},{op:'trigger_branch'},
      {op:'require_visible',args:[{text:'确定'}],save:'result'},
      {op:'check',args:[`A${i+1}`,{$ref:['result','attributes','text']}]},{op:'capture',args:[`target${i}`]}];
  }
  const python=process.env.RUNTIME_PYTHON || (process.platform==='win32'?'python':'python3');
  const run=await freezeRun(directory,p,{packagesDirectory,mode:'COMPARE',device:{serial:'FAKE',api:'26',kind:'emulator',instance:'fake-driver'},
    python,hdc:'fake-hdc',runId:'branches',scripts:{C1:JSON.stringify(program)}});
  const pyRoot=fileURLToPath(new URL('../../runtime/python/',import.meta.url));
  const script=`import json,sys\nsys.path.insert(0,sys.argv[2])\nfrom test_runtime import Driver\nfrom runtime import Operations,run_case\nfrom case_data import load_case\nr=json.load(open(sys.argv[1],encoding='utf-8'))\no=Operations(Driver(),r['output'],r['case'],r['phase'],r['runId'],r['attempt'])\noriginal=o.click\ndef click(*a,**kw):\n if r['phase']=='after' and o.branch['id']=='B1': raise RuntimeError('login required')\n return original(*a,**kw)\no.click=click\nrun_case(load_case(r['script'],r['case'],r['scriptSha256']),r['scriptSha256'],o,r['package'])\n`;
  const invoke=async(command,args,options)=>{
    if(command===python && args.includes('run')) return runProcess(python,['-B','-c',script,args.at(-1),pyRoot],options);
    if(command===python && !args.includes('environment')) return runProcess(command,args,options);
    const packageInfo={name:'example.app',versionCode:1,applicationInfo:{apiTargetVersion:26,apiCompatibleVersion:22},hapModuleInfos:[{name:'entry',mainElementName:'Ability'}]};
    return {exitCode:0,stdout:args.includes('targets')?'FAKE':args.includes('get')?'26':args.includes('dump')?JSON.stringify(packageInfo):'install bundle successfully',stderr:''};
  };
  assert.equal((await executeRun(run,{python,hdc:'fake-hdc',invoke})).status,'FINISHED');
  const audit=await auditRun(run);
  assert.equal(audit.rows[0].coverage,'PARTIAL');assert.equal(audit.rows[1].coverage,'COMPLETE');assert.equal(audit.rows[1].compared,true);
  assert.equal(audit.phases.after.C1.branches.B1.valid,false);assert.equal(audit.phases.after.C1.branches.B2.valid,true);
  await writeReport(run,directory);
  const actual=await readVerification({participant:{outputLayout:{deliveryDirectory:directory}},raw:{sha256:p.sources[0].sha256}},
    {kind:'runtime',record:path.join(run,'audit.json'),sourceId:'app',rowIds:refs.map(r=>r.rowId)});
  assert.equal(actual.rowStatuses[refs[0].rowId],'UNVERIFIED');assert.equal(actual.rowStatuses[refs[1].rowId],'PASS');
  const screenshots=JSON.parse(await readFile(path.join(run,'screenshots-by-source.json'),'utf8')).app;
  assert.match(screenshots[refs[1].rowId],/after\/C1\/target1/);assert.doesNotMatch(screenshots[refs[0].rowId],/after\/C1\/target1/);
});
