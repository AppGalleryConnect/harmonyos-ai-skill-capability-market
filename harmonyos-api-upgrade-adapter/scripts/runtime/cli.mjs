#!/usr/bin/env node
import { summarizeTiming } from './timing.mjs';
import { captureRetryProof } from './retry-proof.mjs';
import { executionIssues } from './retry-scope.mjs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { caseTimeoutMs, createSource, validatePlan, requireValue } from './contracts.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { readJson, writeJson } from './io.mjs';
import { archivePackage, CASE_FORMAT, caseFile, freezeRun, verifyRun } from './runs.mjs';
import { generateCaseTemplate } from './generate.mjs';
import { executeRun } from './execute.mjs';
import { installHap } from './install.mjs';
import { writeReport } from './report.mjs';
import { renderTestReport } from './report-html.mjs';
import { writeTaskTestReport } from './task-report.mjs';
import { formatUpgradeResults } from '../shared/format/upgrade-results.mjs';
import { booleanArg, integerArg, parseArgs, requireString } from '../shared/format/args.mjs';
import { checkPlanDirectory, mergeParts, reviseLocators } from './merge-parts.mjs';
import { watchParts } from './part-progress.mjs';
import { checkPreparedPlan, planCoverage, requireCleanPlan } from './plan-issues.mjs';
import { taskForOutput, writeTaskRuntimeCsv } from './task-csv.mjs';
import { tracePage, tracePages } from './page-trace.mjs';
import { readDraftPlan, writePageCases } from './page-cases.mjs';
import { taskPageBinding, preparePageScope, verifyPageScope } from './page-scope.mjs';
import { archiveFromReceipt, checkBeforeTrials } from './phase-archive.mjs';
import { observeBefore } from './before-observation.mjs';
import { preflight } from './preflight.mjs';
import { prepareRegression } from './regression.mjs';
import { checkRecoverySources } from './recovery-preflight.mjs';
import { beforeBuildInputs, sealTestSpec } from './semantic-baseline.mjs';
import { prepareSmokeScope, verifySmokeScope } from './smoke-scope.mjs';
import { checkScripts, readPreparedPlan } from './check-scripts.mjs';
import { prepareJudgments, readReviewPair, submitJudgments } from './judgments.mjs';
import { ensureEnvironment } from './environment.mjs';

const help = `CSV功能验收（语义内容由模型依据原始CSV、源码和获批spec填写）
  --task 命令可追加 --project-key <工程键> 区分同一工程的不同扫描范围。
  timing <区间JSON>  合并并发区间并单列等待、超预算和未知耗时
  environment [--prerequisites] [--install] [--download-consent <用户下载答复JSON>] [--python <已有基础Python>] [--uv <uv路径>] [--output <回执JSON>]  先检查复用；缺失且取得下载同意后才安装
  preflight <执行配置JSON> [--output <预检回执JSON>]  检查设备/签名条件和现有Python；probe:true显式验证Driver采证
  regress <原run目录> <新执行配置JSON> <runtime目录> [--exact-source]  复用原用例创建新run，保留原始before及共享行分支
  check-recovery <原run目录> --source <来源> --row-id <原始行ID>   只读检查恢复批次的原始源码基础
  sources <来源配置JSON> <runtime目录>         原始CSV→行身份和明确选择
  watch-parts <分片清单JSON> [--once] [--idle-ms 180000] [--timeout-ms 900000] [--poll-ms 5000]  逐任务检查文件进展
  merge-parts <runtime目录> <分片清单JSON> --output <新准备目录> [--partial] [--before <阶段包目录>]  合并路线或页面用例草稿
  revise-locators <runtime目录> --input <修订数组文件> --output <新用例文件>
  check-plan <runtime目录>                    修改前批量检查路线、源码证据和已有用例
  before-inputs <runtime目录> --inputs <已有构建输入数组> --output <新输入清单>  合并原始调用、已核实路线及配置后交给 build --inputs
  observe-before <执行配置JSON> <证据目录>      安装原包并观察启动布局，不计验收
  seal-spec <runtime目录> [--check-only] [--removals <删减依据JSON>] [--before <packages目录> [--observed <观察回执JSON>]] [--python <本地Python>]                    修改前冻结测试语义，定位和操作可在第 8 步补充
  assemble <runtime目录>                     校验sources/route-map/test-spec/test-cases并生成plan.json
  scripts <runtime目录>                      生成待填写JSON操作清单，不覆盖已有文件
  check <runtime目录> [--python <本地Python>]  缺省使用RUNTIME_PYTHON或系统Python，仅检查用例语法与观测来源
  ready-before <独立after配置JSON>             改源码前核对原包、判据和当前输入
  archive-receipt <构建回执JSON> <阶段配置JSON> [--inputs <所需输入数组JSON>]  核对既有回执的输入覆盖并归档
  archive <packages目录> <before|after> <构建凭据JSON>
  freeze <runtime目录> <执行配置JSON> [--json] [--plan-sha256 <摘要>]  先检查操作清单，再保存完整快照；仅使用返回路径
  trial <run目录> --case <caseId> --phase <before|after|both> [--branch <branchId>] [--python <本地Python>] [--hdc <本地HDC>]  历史准入及其他支持模式的诊断；新前后对比使用 run
  capture-retry <原run目录> --case <caseId> --branch <branchId>  采集当前设备状态，返回复验证据引用
  run <run目录> [--retry-from <原run目录> [--retry-evidence <原run内证据相对路径>]] [--case <caseId> [--branch <branchId>] | --source <来源> --row-id <原始行ID>] [--python <本地Python>] [--hdc <本地HDC>]  缺省沿用冻结解释器，Hypium执行固定阶段顺序
  install --hdc <HDC路径> --serial <设备> --hap <本次HAP> --sha256 <哈希> --evidence-dir <证据目录>
  report --task <taskFile> --project <工程>      汇总已登记的运行证据，在适配报告同级目录交付工程测试报告
  report <run目录> <交付目录>                    单轮审计和截图索引；工程任务只生成内部存档
  judgments <run目录> [--case <用例> --capture <采集点> | --observations <简式审阅JSON> | --input <完整审阅JSON>]  生成模板或登记审阅
  csv <run目录> <sourceId> --task <taskFile> --project <工程> [--output <输出CSV>]
  trace-page <工程根目录> <相对源码路径:行号> [--task <taskFile>]   只读反查组件引用与页面/路由候选
  trace-pages <工程根目录> <sources.json> --output <白盒事实JSON> [--task <taskFile>]  Kotlin 行须指定原扫描任务
  page-cases <runtime目录> [--shared] [--before <阶段包目录>]          按页面生成用例，--shared 同一分支执行功能及视觉采证
  page-scope <runtime目录> --source <sourceId> --task <taskFile> --project <工程>  导出当前批准范围
  smoke-scope <runtime目录> --source <sourceId> --task <taskFile> --project <工程> --input <用户测试授权JSON> [--before <阶段包目录>]
  csv <run目录> <sourceId> <旧逐行处理JSON> <输出CSV>  兼容独立输入；任务内核对当前分组
配置格式见 references/common/runtime-contracts.md；工具不执行修复或自动签名。`;

async function userPython(mode) {
  requireValue(mode === 'COMPARE', '仅前后对比验证自动读取共享环境；其他验证方式须在执行配置中指定已有 python');
  const environment = await ensureEnvironment();
  requireValue(environment.status === 'READY', '用户运行环境未就绪；先征得下载同意再运行 environment --install --download-consent <答复JSON>；拒绝则跳过设备验证，继续其他流程: ' + environment.reason);
  return environment.python;
}

async function deliver(file, data, runId) {
  await mkdir(path.dirname(file), { recursive: true });
  const ext = path.extname(file);
  for (let i = 0; ; i++) {
    const target = i === 0 ? file : path.join(path.dirname(file), path.basename(file, ext) + '-' + runId + (i === 1 ? '' : '-' + i) + ext);
    try { await writeFile(target, data, { flag: 'wx' }); return target; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
function taskOptions(options, projectPath = requireString(options, 'project')) {
  return { taskFile: requireString(options, 'task'), projectPath,
    projectKey: options['project-key'] === undefined ? undefined : requireString(options, 'project-key') };
}

export async function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === 'help') { console.log(help); return; }
  if (command === 'timing') {
    console.log(JSON.stringify(summarizeTiming(await readJson(args[0])), null, 2));
    return;
  }
  if (command === 'environment') {
    const options = parseArgs(args);
    requireValue(options.install === undefined || options.install === true, '--install不接受其他值');
    requireValue(options.prerequisites === undefined || options.prerequisites === true && !options.install,
      '--prerequisites 仅适用于离线检查');
    const result = await ensureEnvironment({ install: options.install === true, prerequisites: options.prerequisites === true,
      ...(options['download-consent'] === undefined ? {} : { downloadConsent: await readJson(requireString(options, 'download-consent')) }),
      ...(options.python === undefined ? {} : { python: requireString(options, 'python') }),
      ...(options.uv === undefined ? {} : { uv: requireString(options, 'uv') }) },
    { onOutput(chunk) { process.stderr.write(chunk); } });
    if (options.output !== undefined) await writeJson(requireString(options, 'output'), result);
    console.log(JSON.stringify(result, null, 2));
    if (result.warning) process.stderr.write('警告：' + result.warning + '\n');
    if (result.status !== 'READY') process.exitCode = 2;
    return;
  }
  if (command === 'install') {
    const options = parseArgs(args);
    const result = await installHap({ hdc: requireString(options, 'hdc'), serial: requireString(options, 'serial'),
      hap: requireString(options, 'hap'), sha256: requireString(options, 'sha256'), evidenceDir: requireString(options, 'evidence-dir') });
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'BLOCKED') process.exitCode = 2;
    return;
  }
  const [first, second, third, fourth] = args;
  requireValue(first, '缺少参数；运行 help 查看格式');
  if (command === 'preflight') {
    const options = parseArgs(args.slice(1)), result = await preflight(await readJson(first));
    if (options.output !== undefined) await writeJson(requireString(options, 'output'), result);
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'BLOCKED') process.exitCode = 2;
  } else if (command === 'regress') {
    requireValue(second && third, 'regress需要原run、新执行配置和runtime目录');
    console.log(JSON.stringify(await prepareRegression(first, await readJson(second), third, { exactSource: args.slice(3).includes('--exact-source') }), null, 2));
  } else if (command === 'check-recovery') {
    const options = parseArgs(args.slice(1));
    const result = await checkRecoverySources(first, { sourceId: requireString(options, 'source'), rowId: requireString(options, 'row-id') });
    console.log(JSON.stringify(result));
    if (result.status === 'ORIGINAL_SOURCES_BLOCKED') process.exitCode = 2;
  } else if (command === 'trace-page' || command === 'trace-pages') {
    const options = parseArgs(args.slice(2));
    const binding = options.task === undefined && options['project-key'] === undefined ? {} : taskOptions(options, first);
    if (command === 'trace-page') {
      console.log(JSON.stringify(await tracePage(first, second ?? '', binding), null, 2));
      return;
    }
    const result = await tracePages(first, await readJson(second), binding);
    await writeJson(requireString(options, 'output'), result);
    const blocked = result.entries.filter(entry => entry.sourceUnavailable);
    console.log(JSON.stringify({ entries: result.entries.length, unavailable: result.entries.filter(e => e.reason).length,
      sourceErrors: blocked.map(({ rowId, codeLocation, reason }) => ({ rowId, codeLocation, reason })) }));
    if (blocked.length) process.exitCode = 2;
  } else if (command === 'watch-parts') {
    const options = parseArgs(args.slice(1));
    const result = await watchParts(first, {
      idleMs: integerArg(options['idle-ms'], 180000, 'idle-ms'),
      timeoutMs: integerArg(options['timeout-ms'], 900000, 'timeout-ms'),
      pollMs: integerArg(options['poll-ms'], 5000, 'poll-ms'),
      once: booleanArg(options.once), onProgress: progress => console.error(JSON.stringify(progress)),
    });
    console.log(JSON.stringify(result));
    if (result.status !== 'FILES_PRESENT') process.exitCode = 2;
  } else if (command === 'merge-parts') {
    requireValue(second, '缺少分片清单');
    const options = parseArgs(args.slice(2));
    const result = await mergeParts(first, second, requireString(options, 'output'), {
      partial: booleanArg(options.partial),
      beforeDirectory: options.before === undefined ? undefined : requireString(options, 'before'),
    });
    console.log(JSON.stringify(result));
    if (result.status === 'NEEDS_REVIEW') process.exitCode = 2;
  } else if (command === 'revise-locators') {
    const options=parseArgs(args.slice(1));
    console.log(JSON.stringify(await reviseLocators(first,await readJson(requireString(options,'input')),requireString(options,'output'))));
  } else if (command === 'check-plan') {
    const result = await checkPlanDirectory(first);
    console.log(JSON.stringify(result));
    if (result.errors.length) process.exitCode = 2;
  } else if (command === 'page-cases') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await writePageCases(first, { shared: options.shared === undefined ? undefined : options.shared === true,
      beforeDirectory: options.before === undefined ? undefined : requireString(options, 'before') })));
  } else if (command === 'smoke-scope') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await prepareSmokeScope(first, { beforeDirectory: options.before === undefined ? undefined : requireString(options, 'before'),
      sourceId: requireString(options, 'source'),
      ...taskOptions(options) }, await readJson(requireString(options, 'input'))), null, 2));
  } else if (command === 'page-scope') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await preparePageScope(first, { sourceId: requireString(options, 'source'),
      ...taskOptions(options) }), null, 2));
  } else if (command === 'sources') {
    const config = await readJson(first), sources = [];
    for (const s of config.sources) {
      const bound = s.taskFile || config.taskFile || s.projectPath || config.projectPath || s.projectKey || config.projectKey || s.scope;
      if (bound) requireValue(s.scope==='IMPLEMENTATION' && Array.isArray(s.selection), '任务测试来源需要 IMPLEMENTATION 和完整 rowId 数组');
      const source=createSource(await readFile(s.scanCsv),s.sourceId,s.selection,{encoding:s.encoding});
      if (bound) {
        const taskFile=s.taskFile??config.taskFile, projectPath=s.projectPath??config.projectPath;
        requireValue(taskFile && projectPath, '任务测试来源缺少 taskFile 或 projectPath');
        const projectKey=s.projectKey??config.projectKey;
        const page=await taskPageBinding(source,{taskFile,projectPath,projectKey});
        source.implementation={taskFile:page.taskFile,projectPath:page.projectPath,...(page.projectKey ? {projectKey:page.projectKey} : {})};
      }
      sources.push(source);
    }
    await writeJson(path.join(second, 'sources.json'), sources, true);
  } else if (command === 'before-inputs') {
    const options = parseArgs(args.slice(1));
    const inputs = await beforeBuildInputs(first, await readJson(requireString(options, 'inputs')));
    const output = requireString(options, 'output');
    await writeJson(output, inputs, true);
    console.log(JSON.stringify({ output, count: inputs.length }));
  } else if (command === 'observe-before') {
    const result = await observeBefore(await readJson(first), second);
    console.log(JSON.stringify({ status: result.status, file: result.file, reason: result.reason, reasonCode: result.reasonCode,
      ...(result.status === 'OBSERVED' ? { layouts: Object.keys(result.evidence).filter(name => name.endsWith('.json')) } : {}) }));
    if (result.status === 'BLOCKED') process.exitCode = 2;
  } else if (command === 'capture-retry') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await captureRetryProof(first,{caseId:requireString(options,'case'),branchId:requireString(options,'branch')})));
  } else if (command === 'seal-spec') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await sealTestSpec(first, {
      removals: options.removals ? await readJson(requireString(options,'removals')) : [],
      checkOnly: booleanArg(options['check-only']),
      python: options.python === undefined ? undefined : requireString(options, 'python'),
      beforeDirectory: options.before === undefined ? undefined : requireString(options, 'before'),
      observationFile: options.observed === undefined ? undefined : requireString(options, 'observed')
    }), null, 2));
  } else if (command === 'assemble') {
    const plan = await readDraftPlan(first);
    plan.requireDraftInputs = true;
    const counts = requireCleanPlan(checkPreparedPlan(plan));
    await verifyPageScope(plan);
    await verifySmokeScope(plan);
    for (const c of plan.cases.cases) caseTimeoutMs(c);
    await writeJson(path.join(first, 'plan.json'), plan);
    console.log(JSON.stringify({ ...counts, ...planCoverage(plan),
      stage: 'PLANNED', planSha256: sha256(JSON.stringify(plan, null, 2) + '\n') }));
  } else if (command === 'scripts') {
    const plan = await readPreparedPlan(first); validatePlan(plan);
    await mkdir(path.join(first, 'scripts'), { recursive: true });
    for (const c of plan.cases.cases) {
      try { await writeFile(path.join(first, caseFile(c.id, CASE_FORMAT)), generateCaseTemplate(c), { flag: 'wx' }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
  } else if (command === 'check') {
    const options = parseArgs(args.slice(1));
    console.log(JSON.stringify(await checkScripts(first, options.python === undefined
      ? process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3') : requireString(options, 'python')), null, 2));
  } else if (command === 'judgments') {
    const input = parseArgs(args.slice(1));
    if (input.case !== undefined || input.capture !== undefined) {
      requireValue(input.input === undefined && input.observations === undefined, '逐对读取与提交审阅须分别执行');
      console.log(JSON.stringify(await readReviewPair(first, requireString(input, 'case'), requireString(input, 'capture')), null, 2));
      return;
    }
    requireValue(input.input === undefined || input.observations === undefined, '选择一种审阅输入');
    console.log(JSON.stringify(input.observations !== undefined
      ? await submitJudgments(first, requireString(input, 'observations'), { compact: true })
      : input.input === undefined ? await prepareJudgments(first)
      : await submitJudgments(first, requireString(input, 'input')), null, 2));
  } else if (command === 'ready-before') {
    const config = await readJson(first);
    requireValue(config?.evidenceVersion === 2 && config.phase === 'after', '需要独立after阶段配置');
    console.log(await checkBeforeTrials(config, Infinity, { checkCurrent: true }));
  } else if (command === 'archive-receipt') {
    const options = parseArgs(args.slice(2));
    const requiredInputs = options.inputs === undefined ? undefined : await readJson(requireString(options, 'inputs'));
    console.log(await archiveFromReceipt(first, await readJson(second), { requiredInputs }));
  } else if (command === 'archive') console.log(await archivePackage(first, second, await readJson(third)));
  else if (command === 'freeze') {
    const options = parseArgs(args.slice(2));
    const plan = await readPreparedPlan(first);
    if (options['plan-sha256'] !== undefined) requireValue(sha256(JSON.stringify(plan, null, 2) + '\n') === requireString(options, 'plan-sha256'),
      '冻结请求与 assemble 返回的 planSha256 不一致');
    const config = await readJson(second), scripts = Object.create(null);
    config.python ??= await userPython(config.mode);
    validatePlan(plan);
    for (const c of plan.cases.cases) scripts[c.id] = await readFile(path.join(first, caseFile(c.id, CASE_FORMAT)), 'utf8');
    await checkScripts(first, config.python);
    const baselinePath = path.join(first, 'semantic-baseline.json');
    const baseline = await readJson(baselinePath).catch(error => { if (error.code !== 'ENOENT') throw error; });
    const runDirectory = await freezeRun(first, plan, { ...config, scripts,
      semanticBaselineFile: [2, 3].includes(baseline?.schemaVersion) ? baselinePath : undefined });
    if (args.includes('--json')) {
      const manifest = await readJson(path.join(runDirectory, 'manifest.json'));
      const needsTrial = !manifest.directExecution && (manifest.requirePairedTrial || manifest.scenarioAdmissionVersion === 1);
      const nextArgs = !needsTrial && !manifest.packageIssues.length ? ['run', runDirectory] : undefined;
      console.log(JSON.stringify({ runDirectory, nextArgs, ...(manifest.packageIssues.length ? { packageIssues: manifest.packageIssues } : {}) }));
    } else console.log(runDirectory);
  } else if (command === 'run' || command === 'trial') {
    const options = parseArgs(args.slice(1));
    const { manifest } = await verifyRun(first);
    const python = options.python === undefined ? manifest.python : requireString(options, 'python');
    const hdc = options.hdc === undefined ? manifest.hdc : requireString(options, 'hdc');
    const trial = command === 'trial' ? { ...(Array.isArray(options.case) ? { caseIds: options.case } : { caseId: requireString(options, 'case') }), phase: requireString(options, 'phase'),
      ...(options.branch === undefined ? {} : { branchId: requireString(options, 'branch') }) } : undefined;
    const selection = !trial && (options.case !== undefined || options.branch !== undefined)
      ? { caseId: requireString(options, 'case'), ...(options.branch === undefined ? {} : { branchId: requireString(options, 'branch') }) }
      : undefined;
    const retryFrom = options['retry-from'] === undefined ? undefined : requireString(options, 'retry-from');
    const row = options.source !== undefined || options['row-id'] !== undefined
      ? { sourceId: requireString(options, 'source'), rowId: requireString(options, 'row-id') } : undefined;
    const result = await executeRun(first, { python, hdc, trial, selection, retryFrom, row,
      retryEvidence: options['retry-evidence'] === undefined ? undefined : requireString(options, 'retry-evidence'), onProgress(event) {
      if (!['case-start', 'case-end', 'case-progress', 'blocked'].includes(event.type)) return;
      const fields = ['type', 'runId', 'phase', 'caseId', 'status', 'acceptance', 'blockedBranches',
        'completedBranches', 'durationMs', 'blocked', 'failedAssertions', 'failures', 'lastProgress', 'reason', 'diagnostic'];
      console.error(JSON.stringify(Object.fromEntries(fields.map(key => [key, event[key]]))));
    } });
    const issues = executionIssues(result);
    const previousIssues = new Set(result.retryFrom?.issueSignatures);
    const repeated = issues.filter(issue => previousIssues.has(issue.signature));
    const firstIssue = repeated[0] ?? issues[0] ?? (result.reason ? { reason: result.reason } : undefined);
    const diagnosticEvents = trial ? [] : result.events.flatMap(event => event.diagnostics ?? (event.diagnostic ? [event.diagnostic] : []));
    console.log(JSON.stringify({ status: result.status, blockedCases: result.blockedCases, blockedBranches: result.blockedBranches,
      attemptedBranches: result.attemptedBranches, completedBranches: result.completedBranches, pairedTrial: result.pairedTrial,
      failedAssertions: result.failedAssertions, trialAdmission: result.trialAdmission,
      admitted: result.admission?.filter(item => item.status === 'ADMITTED').length,
      notAdmitted: result.admission?.filter(item => item.status === 'NOT_ADMITTED').length, executionFile: result.executionFile,
      ...(result.retryFrom ? { retryFrom: { runId: result.retryFrom.runId, directory: result.retryFrom.directory,
        executionSha256: result.retryFrom.executionSha256, branches: result.retryFrom.branches, row: result.retryFrom.row,
        selection: result.retryFrom.selection,
        deferred: result.retryFrom.deferred, retryEvidence: result.retryFrom.retryEvidence } } : {}),
      ...(firstIssue ? { firstIssue, repeatedIssueCount: repeated.length } : {}),
      ...(diagnosticEvents.length ? { diagnostics: { count: diagnosticEvents.length, examples: diagnosticEvents.slice(0, 5) } } : {}),
      ...(!trial && manifest.formalOnly && (result.blockedBranches || result.failedAssertions) ? { retrySourceDirectory: first, retryHint: repeated.length ? '同一阶段和分支重复出现相同结果。先核对 firstIssue 的现场和初始数据；修正输入或记录实读状态后定点复验' : '修正执行定位后，在新 run 使用 --retry-from 指向本轮；保留原判据和阶段包' } : {}),
      startedAt: result.startedAt, finishedAt: result.finishedAt, ...(trial ? { acceptance: false } : {}) }));
    if (result.status === 'BLOCKED' || result.admission?.some(item => item.status === 'NOT_ADMITTED') || result.blockedCases || result.blockedBranches || result.failedAssertions && result.pairedTrial !== 'READY') {
      if (result.reason) console.error(result.reason); process.exitCode = 2;
    }
  } else if (command === 'report') {
    if (first?.startsWith('--')) {
      const options = parseArgs(args);
      console.log(JSON.stringify(await writeTaskTestReport(taskOptions(options))));
      return;
    }
    const target = path.join(second, 'test-report.html');
    const task = await taskForOutput(target, { includeTaskReportDirectory: true });
    const summary = await writeReport(first, second);
    console.log(task ? path.join(path.resolve(first), 'test-report.html')
      : await deliver(target, await renderTestReport(first, summary, second), summary.runId));
    console.log({ ...summary.counts, acceptance: summary.acceptance });
  } else if (command === 'csv') {
    if (third?.startsWith('--')) {
      const options=parseArgs(args.slice(2));
      console.log(await writeTaskRuntimeCsv({runDirectory:first,sourceId:second,...taskOptions(options),
        output:options.output===undefined?undefined:requireString(options,'output')}));
      return;
    }
    const context=await taskForOutput(fourth);
    if (context) {
      console.log(await writeTaskRuntimeCsv({...context,runDirectory:first,sourceId:second,output:fourth,legacyResults:await readJson(third)}));
      return;
    }
    const summary = await writeReport(first, path.dirname(fourth)), plan = await readJson(path.join(first, 'inputs', 'plan.json'));
    const source = plan.sources.find(s => s.sourceId === second); requireValue(source, '未知sourceId');
    const screenshots = (await readJson(path.join(first, 'screenshots-by-source.json')))[second] ?? {};
    const classifications = new Map();
    for (const { category, rowRefs } of plan.spec.classifications ?? []) {
      for (const ref of rowRefs) if (ref.sourceId === second) classifications.set(ref.rowId, category);
    }
    const decisions = await readJson(third);
    requireValue(Array.isArray(decisions), 'results 必须是逐行结果数组');
    const results = decisions.map(row => row && row['评估结论'] === undefined
      ? { ...row, 评估结论: classifications.get(row.rowId) } : row);
    const csv = formatUpgradeResults(Buffer.from(source.csvBase64, 'base64'), results, { screenshots, sourceEncoding:source.encoding });
    console.log(await deliver(fourth, csv, summary.runId));
  } else throw new Error('未知命令: ' + command);
}
if (isMainModule(import.meta.url))
  main(process.argv.slice(2)).catch(error => {
    if (['TASK_PROJECT_AMBIGUOUS', 'TASK_BASELINE_REQUIRED'].includes(error.code))
      console.error(JSON.stringify({ code: error.code, message: error.message, details: error.details }, null, 2));
    else console.error(error.message);
    process.exitCode = 1;
  });
