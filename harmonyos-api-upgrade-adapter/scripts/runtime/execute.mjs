import { mkdir } from 'node:fs/promises';
import { verifySmokeScope } from './smoke-scope.mjs';
import { verifyPageScope } from './page-scope.mjs';
import { retryScope } from './retry-scope.mjs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { runProcess } from '../shared/platform/process.mjs';
import { caseTimeoutMs, requireValue, scenarioKey, stateProfile, textValue } from './contracts.mjs';
import { fingerprint, inside, readJson, writeJson } from './io.mjs';
import { CASE_FORMAT, caseFile, toolWorkingDirectory, verifyRun, workerArgs } from './runs.mjs';
import { installAndVerify, requireCommandSuccess } from './install.mjs';
import { checkInstallConditions } from './preflight.mjs';
import { atomicWrite } from '../shared/io/fs-utils.mjs';
import { blockedDiagnostic, caseDiagnostics } from './diagnostics.mjs';

function hasTrialEvidence(c, record) {
  const observations = new Set(record.observations?.map(item => item.assertionId));
  const captures = new Set(record.captures?.map(item => item.captureId));
  return record.status === 'EXECUTED' && (observations.size > 0 || captures.size > 0) &&
    c.assertions.every(a => a.kind !== 'functional' || observations.has(a.id)) &&
    c.capturePoints.every(cp => captures.has(cp.id)) &&
    (!c.branches || c.branches.every(branch => record.branches?.some(actual => actual.id === branch.id &&
      actual.status === 'EXECUTED' && actual.triggeredAt && actual.routeSteps === branch.navigation.length)));
}

function assessTrialBranches(c, record, branchIds) {
  const assessments = {};
  for (const id of branchIds) {
    const branch = c.branches.find(b => b.id === id);
    const actual = record.branches?.find(b => b.id === id);
    const assertions = c.assertions.filter(a => a.branchId === id && a.kind === 'functional');
    const captures = c.capturePoints.filter(cp => cp.branchId === id);
    const ready = record.status === 'EXECUTED' && actual?.status === 'EXECUTED' && actual.triggeredAt &&
      actual.routeSteps === branch.navigation.length && (assertions.length || captures.length) &&
      assertions.every(a => record.observations?.some(o => o.assertionId === a.id && o.branchId === id)) &&
      captures.every(cp => record.captures?.some(e => e.captureId === cp.id && e.branchId === id));
    assessments[id] = ready ? { status: 'READY' }
      : { status: 'UNVERIFIED', reason: actual?.reason || record.reason || '缺少导航、触发、断言或采集证据' };
  }
  return assessments;
}

function sharedAnchorFailure(record, testCase, phase) {
  const attempted = (record.branches ?? []).filter(b => b.status !== 'NOT_RUN');
  if (!attempted.length || !attempted.every(b => b.status === 'BLOCKED' && /定位目标必须唯一可见/.test(b.reason))) return null;
  const { startAnchor: start, startScope } = testCase.preconditions;
  const location = { start, ...(startScope ? { scope: startScope } : {}) };
  if (attempted.every(b => b.failureStage === 'start-anchor')) return { stage: 'start-anchor', ...location };
  const anchors = [];
  for (const b of attempted) {
    const step = testCase.branches?.find(branch => branch.id === b.id)?.navigation?.[0];
    if (b.failureStage !== 'navigate' || b.routeSteps !== 0 || step?.action !== 'launch') return null;
    anchors.push(step.phaseAnchor ? testCase.phaseLocators[step.phaseAnchor][phase] : step.expectAnchor);
  }
  return anchors.every(anchor => isDeepStrictEqual(anchor, anchors[0])) ? { stage: 'launch', ...location, anchor: anchors[0] } : null;
}

async function readPairedTrial(root, file, manifestSha256) {
  const proof = await readJson(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (proof?.manifestSha256 !== manifestSha256) return null;
  const trialReceipt = await inside(root, proof.executionFile);
  const digest = await fingerprint(trialReceipt).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (digest === null || digest !== proof.executionSha256) return null;
  return { proof, trialReceipt };
}

export async function executeRun(root, { python, hdc = 'hdc', invoke = runProcess, trial, selection, retryFrom, retryEvidence, row, onProgress = () => {} } = {}) {
  root = path.resolve(root);
  const { manifest: m, plan } = await verifyRun(root);
  await verifySmokeScope(plan, { requireModified: true });
  await verifyPageScope(plan);
  requireValue(m.caseFormat === CASE_FORMAT, '历史Python用例只供报告，请生成并冻结新的JSON用例');
  requireValue(textValue(python) && python === m.python && hdc === m.hdc, '本地指定的Python/HDC必须与冻结配置一致');
  requireValue(!trial || !m.formalOnly, '本轮只执行正式对比，请使用 run；受阻后按分支正式复验');
  const scenarioMode = m.scenarioAdmissionVersion === 1;
  if (selection) {
    const testCase = plan.cases.cases.find(c => c.id === selection.caseId);
    requireValue(!trial && m.directExecution && scenarioMode && testCase &&
      (!selection.branchId || testCase.branches.some(b => b.id === selection.branchId)),
    '定向正式执行需要新建直接执行 run 和有效的 case / branch');
  }
  requireValue(!retryFrom || !trial, '--retry-from 仅用于正式复验');
  requireValue(!row || retryFrom, '行级复验需要 --retry-from 指定原运行');
  requireValue(!row || !selection, '行级复验与用例或分支范围需择一');
  requireValue(retryEvidence === undefined || (retryFrom && textValue(retryEvidence)), '--retry-evidence 需配合 --retry-from 并提供采集回执');
  const retry = retryFrom ? await retryScope(retryFrom, m, root, { invoke, row, plan, retryEvidence, selection }) : undefined;
  const retryKeys = retry && new Set(retry.branches.map(scenarioKey));
  const paired = trial?.phase === 'both';
  const prequalified = m.packages.after?.beforeQualification;
  const deferred = new Map((prequalified?.deferredBranches ?? []).map(b => [scenarioKey(b), b.reason]));
  const phases = trial && !paired ? [trial.phase] : m.mode === 'COMPARE' ? ['before', 'after'] : ['after'];
  const trialCases = trial?.caseIds ?? (trial ? [trial.caseId] : []);
  if (trial) requireValue(['before', 'after', 'both'].includes(trial.phase) && (m.mode === 'COMPARE' || trial.phase === 'after') &&
    trialCases.length && new Set(trialCases).size === trialCases.length && (scenarioMode || trialCases.length === 1) &&
    trialCases.every(id => plan.cases.cases.some(c => c.id === id)), '试跑必须指定冻结用例和有效阶段');
  if (trial?.branchId) requireValue(scenarioMode && trialCases.length === 1 && plan.cases.cases.find(c => c.id === trialCases[0])?.branches
    .some(b => b.id === trial.branchId), '试跑分支必须属于指定的冻结用例');
  const manifestSha256 = await fingerprint(await inside(root, 'manifest.json'));
  const proofFile = caseId => inside(root, m.independentBaseline
    ? path.join('trial-proofs', caseId + '.json') : 'paired-trial.json');
  const branchProof = (caseId, branchId) => inside(root, path.join('trial-proofs', caseId, branchId + '.json'));
  const admission = [];
  if (scenarioMode && !m.directExecution && !trial && !m.packageIssues?.length) {
    for (const c of plan.cases.cases) for (const branch of c.branches) {
      const ref = { caseId: c.id, branchId: branch.id };
      const file = await branchProof(c.id, branch.id);
      const verified = await readPairedTrial(root, file, manifestSha256);
      const proof = verified?.proof;
      const receipt = verified && await readJson(verified.trialReceipt);
      const admitted = proof?.status === 'READY' && receipt.status === 'FINISHED' &&
        receipt.acceptance === false && receipt.trial?.phase === 'both' &&
        receipt.trialAdmission?.some(item => scenarioKey(item) === scenarioKey(ref) && item.status === 'READY');
      admission.push({ ...ref, status: admitted ? 'ADMITTED' : 'NOT_ADMITTED',
        ...(proof ? { trialReceipt: proof.executionFile, trialSha256: proof.executionSha256 } : {}),
        ...(!admitted ? { reason: proof?.reason || deferred.get(scenarioKey(ref)) || '本分支未通过两阶段试跑' } : {}) });
    }
  }
  if (!scenarioMode && !trial && m.requirePairedTrial && !m.packageIssues?.length) {
    const message = '先在同一冻结run用 trial --case <caseId> --phase both 完成代表场景试跑';
    if (m.independentBaseline) {
      const required = new Set(), covered = new Set();
      for (const c of plan.cases.cases) {
        const profiles = c.branches.map(branch => stateProfile(c, branch));
        for (const profile of profiles) required.add(profile);
        if ((await readPairedTrial(root, await proofFile(c.id), manifestSha256))?.proof.status === 'READY') {
          for (const profile of profiles) covered.add(profile);
        }
      }
      requireValue([...required].every(key => covered.has(key)), message + '，覆盖各类起始锚点和前置状态');
    } else requireValue((await readPairedTrial(root, await proofFile(), manifestSha256))?.proof.status === 'READY', message);
  }
  const cases = plan.cases.cases.filter(c => (!trial || trialCases.includes(c.id)) && (!selection || c.id === selection.caseId)).map(c => {
    const relative = caseFile(c.id, m.caseFormat);
    requireValue(Object.hasOwn(m.hashes, relative), '清单缺少冻结用例: ' + c.id);
    let branchIds;
    if (scenarioMode) {
      if (trial) branchIds = c.branches.filter(b => trial.branchId ? b.id === trial.branchId
        : !paired || !deferred.has(scenarioKey({ caseId: c.id, branchId: b.id }))).map(b => b.id);
      else if (m.directExecution) branchIds = selection?.branchId ? [selection.branchId] : c.branches.map(branch => branch.id);
      else branchIds = admission.filter(a => a.caseId === c.id && a.status === 'ADMITTED').map(a => a.branchId);
    }
    if (retryKeys) branchIds = branchIds.filter(branchId => retryKeys.has(scenarioKey({ caseId: c.id, branchId })));
    return { c, relative, branchIds, scriptSha256: m.hashes[relative], timeoutMs: caseTimeoutMs(c) };
  }).filter(item => !scenarioMode || item.branchIds.length);
  if (retry) requireValue(cases.reduce((n, entry) => n + entry.branchIds.length, 0) === retry.branches.length, '复验分支与新计划不一致');
  const outputRoot = trial ? await inside(root, path.join('trials', randomUUID())) : root;
  if (trial) await mkdir(outputRoot, { recursive: true });
  const result = { schemaVersion: 1, startedAt: new Date().toISOString(), runId: m.runId, mode: trial ? 'TRIAL' : m.mode,
    ...(retry ? { retryFrom: retry } : {}), ...(selection ? { selection } : {}), ...(trial ? { trial, acceptance: false } : {}), ...(scenarioMode && !m.directExecution && !trial ? { admission } : {}), status: 'RUNNING', events: [], phases: {} };
  const executionFile = path.join(outputRoot, 'execution.json');
  await writeJson(executionFile, result, true); // 新run；绝不覆盖旧执行或自动继承通过。
  async function event(type, data = {}) {
    result.events.push({ type, time: Date.now(), ...data }); await writeJson(executionFile, result);
    onProgress({ type, runId: m.runId, ...data, ...(trial ? { acceptance: false } : {}) });
  }
  async function commandResult(executable, args, phase = 'preflight', timeoutMs = 60_000) {
    const output = await invoke(executable, args, { cwd: toolWorkingDirectory, timeoutMs });
    await event('command', { phase, executable, args, timeoutMs, ...output });
    return output;
  }
  async function command(executable, args) {
    const output = await commandResult(executable, args);
    requireCommandSuccess(output, executable);
    return output.stdout;
  }
  let activePhase, runStage = 'prepare', blockedCode;
  try {
    if (scenarioMode && !m.directExecution && !trial && !m.packageIssues?.length)
      requireValue(admission.some(item => item.status === 'ADMITTED'), '没有分支通过两阶段试跑，未启动设备');
    const issues = (m.packageIssues ?? []).filter(issue => !trial || paired || !/^(before|after):/.test(issue) || issue.startsWith(trial.phase + ':'));
    requireValue(!issues.length, issues.join('; '));
    checkInstallConditions(m.packages, m.device, phases);
    requireValue(cases.length > 0, scenarioMode ? '零可执行分支；若要排查暂缓分支请用 --branch 点选' : '零可执行用例，不启动设备');
    const planFile = await inside(root, path.join('inputs', 'plan.json'));
    for (const { c, relative, scriptSha256 } of cases)
      await command(python, workerArgs('check', await inside(root, relative), scriptSha256, planFile, c.id));
    runStage = 'device';
    const targets = await command(hdc, ['list', 'targets']);
    if (!targets.split(/\s+/).includes(m.device.serial)) {
      blockedCode = 'DEVICE_OFFLINE';
      throw new Error('指定设备不在线');
    }
    const api = await command(hdc, ['-t', m.device.serial, 'shell', 'param', 'get', 'const.ohos.apiversion']);
    requireValue(api.trim() === m.device.api, '设备系统API不一致');
    await command(python, workerArgs('environment'));
    for (const phase of phases) {
      activePhase = phase;
      runStage = 'install';
      let previousBlockedAnchor;
      const blockedProfiles = new Map();
      // State alone is insufficient. Independent locators can verify the same business state.
      async function preconditionKey(entry, id) {
        const branch = entry.c.branches.find(b => b.id === id);
        if (!branch || !Object.keys(branch.state ?? {}).length || m.caseFormat !== CASE_FORMAT) return null;
        entry.program ??= await readJson(await inside(root, entry.relative));
        const steps = entry.program.branches?.find(b => b.id === id)?.verify_preconditions;
        return steps?.length ? JSON.stringify([stateProfile(entry.c, branch), branch.statePolicy, steps]) : null;
      }
      const phaseCases = scenarioMode && paired && phase === 'after' ? cases.map(entry => ({ ...entry,
        branchIds: entry.branchIds.filter(id => result.phases.before.cases[entry.c.id].trialBranches[id]?.status === 'READY')
      })).filter(entry => entry.branchIds.length) : cases;
      requireValue(phaseCases.length, 'before 没有分支取得有效证据，跳过 after 试跑');
      const pkg = m.packages[phase];
      if (phase === 'after' && m.mode === 'COMPARE') await event('reset', { phase, method: '每例按冻结用例重新建立相同数据；无隐式卸载/清数据' });
      await event('phase-start', { phase });
      result.phases[phase] = { status: 'RUNNING', cases: {} };
      const artifacts = [];
      for (const a of pkg.artifacts) {
        requireValue(m.device.kind !== 'physical' || a.signed, '真机缺少已有签名产物；不会自动签名');
        artifacts.push(await inside(root, a.path));
      }
      const installed = await installAndVerify({ hdc, serial: m.device.serial, artifacts, expected: pkg.rawIdentity,
        command: (executable, args) => commandResult(executable, args, phase) });
      await event('installed', { phase, artifacts: pkg.artifacts, ...installed });
      runStage = 'cases';
      for (const entry of phaseCases) {
        const { c, relative, scriptSha256, timeoutMs } = entry;
        let { branchIds } = entry;
        if (m.directExecution && branchIds && blockedProfiles.size) {
          const deferred = [], dependencies = [];
          for (const id of branchIds) {
            const dependency = blockedProfiles.get(await preconditionKey(entry, id));
            if (dependency) { deferred.push(id); dependencies.push(dependency); }
          }
          if (deferred.length) {
            await event('deferred', { phase, caseId: c.id, branchIds: deferred, dependencies, reason: '共用前置受阻，待状态变化后复验' });
            branchIds = branchIds.filter(id => !deferred.includes(id));
            if (!branchIds.length) continue;
          }
        }
        const attempt = 1, output = await inside(outputRoot, path.join(phase, 'cases', c.id, 'attempts', String(attempt)));
        await mkdir(path.dirname(output), { recursive: true });
        await mkdir(output);
        const script = await inside(root, relative);
        const request = { runId: m.runId, phase, attempt, output, script, scriptSha256, hdc, case: c, package: pkg, device: m.device, ...(scenarioMode ? { branchIds } : {}) };
        const requestFile = path.join(output, 'request.json'); await writeJson(requestFile, request, true);
        await event('case-start', { phase, caseId: c.id, timeoutMs, idleTimeoutMs: Math.min(timeoutMs, 60_000) });
        let progress = '', lastProgress = 'worker-start';
        const heartbeat = setInterval(() => onProgress({ type: 'case-progress', runId: m.runId, phase, caseId: c.id, lastProgress }), 15_000);
        let process;
        try {
          process = await invoke(python, workerArgs('run', requestFile), { cwd: toolWorkingDirectory, timeoutMs,
            idleTimeoutMs: Math.min(timeoutMs, 60_000), detached: true, onOutput(chunk, stream) {
              if (stream !== 'stdout') return;
              progress = (progress + chunk).slice(-16_384);
              const lines = progress.split('\n'); progress = lines.pop();
              for (const line of lines) try { const item = JSON.parse(line); if (typeof item.runtimeProgress === 'string') lastProgress = item.runtimeProgress; } catch {}
            } });
        } finally { clearInterval(heartbeat); }
        await event('case-process', { phase, caseId: c.id, ...process });
        let record, receipt = 'result.json';
        const processFailed = process.timedOut || process.error || process.signal || ![0, 2].includes(process.exitCode);
        const processMessage = process.errorCode ?? process.error ?? process.signal ?? process.exitCode;
        try {
          requireValue(!processFailed, '用例进程未正常结束: ' + processMessage);
          record = await readJson(path.join(output, 'result.json'));
          requireValue(record.runId === m.runId && record.phase === phase && record.caseId === c.id &&
            record.scriptSha256 === scriptSha256 && ['EXECUTED', 'BLOCKED'].includes(record.status), '用例结果身份不匹配');
        } catch (error) {
          receipt = 'process-failure.json';
          record = { schemaVersion: 1, runId: m.runId, phase, caseId: c.id, attempt, scriptSha256, status: 'BLOCKED',
            reason: String(error.message), observations: [], captures: [], failureDetail: { stage: 'worker-process',
              reasonCode: process.timedOut ? 'PROCESS_TIMEOUT' : processFailed ? 'PROCESS_FAILED' : 'RECEIPT_UNAVAILABLE',
              ...(process.errorCode ? { errorType: process.errorCode } : {}) } };
          await writeJson(path.join(output, receipt), record, true);
        }
        const failures = (record.observations ?? []).filter(a => a.status === 'FAIL')
          .map(({ branchId, assertionId, expected, actual }) => ({ branchId, assertionId, expected, actual }));
        const directory = path.relative(root, output);
        result.phases[phase].cases[c.id] = { status: record.status, directory, reason: record.reason ?? '',
          ...(receipt === 'process-failure.json' ? { processFailure: true } : {}),
          blockedBranches: (record.branches ?? []).filter(b => b.status === 'BLOCKED').length,
          attemptedBranches: record.branches?.filter(b => b.status !== 'NOT_RUN').length ?? 0,
          completedBranches: (record.branches ?? []).filter(b => b.status === 'EXECUTED' && b.triggeredAt).length,
          failedAssertions: failures.length };
        const { blockedBranches, completedBranches } = result.phases[phase].cases[c.id];
        await event('case-end', { phase, caseId: c.id, status: record.status, blockedBranches, completedBranches,
          durationMs: process.durationMs,
          ...(!trial ? { diagnostics: caseDiagnostics(result, { phase, caseId: c.id, directory, receipt, record,
            observations: record.observations }) } : {}),
          ...(blockedBranches ? { blocked: record.branches.filter(b => b.status === 'BLOCKED')
            .map(({ id, failureStage, reason, failureCapture, navigationFailure }) => ({ branchId: id, failureStage, reason, navigationFailure,
              ...(failureCapture ? { evidenceDirectory: path.relative(root, output),
                screenshot: failureCapture.screenshot, layoutTree: failureCapture.layoutTree } : {}) })) } : {}),
          failedAssertions: failures.length, ...(failures.length ? { failures } : {}) });
        const reasons = [record.reason, ...(record.branches ?? []).map(b => b.reason)].filter(Boolean).join('\n');
        requireValue(!process.timedOut && !process.error && !process.signal && [0, 2].includes(process.exitCode),
          `设备用例进程受阻，停止本轮: ${phase}/${c.id} ${process.errorCode ?? process.error ?? process.signal ?? process.exitCode}`);
        requireValue(!/10106102|screen is locked|unlock screen failed|设备.*锁屏|device (?:is )?(?:offline|disconnected)/i.test(reasons),
          `设备状态异常，停止本轮: ${phase}/${c.id} ${reasons}`);
        if (trial) {
          if (scenarioMode) result.phases[phase].cases[c.id].trialBranches = assessTrialBranches(c, record, branchIds);
          result.phases[phase].trialReady = hasTrialEvidence(c, record);
          if (paired && !scenarioMode) requireValue(result.phases[phase].trialReady,
            `两阶段试跑未通过 ${phase}/${c.id}: ${reasons || '缺少触发、断言或采集回执'}`);
        }
        if (m.directExecution) for (const b of record.branches ?? []) {
          if (b.status !== 'BLOCKED' || b.failureStage !== 'verify_preconditions' ||
              b.failureDetail?.reasonCode !== 'LOCATOR_NOT_FOUND') continue;
          const key = await preconditionKey(entry, b.id);
          if (key) blockedProfiles.set(key, { caseId: c.id, branchId: b.id });
        }
        const blockedAnchor = sharedAnchorFailure(record, c, phase);
        requireValue(trial || !blockedAnchor || !isDeepStrictEqual(blockedAnchor, previousBlockedAnchor),
          `共用起始锚点连续两个用例定位失败，停止本轮: ${phase} ${JSON.stringify(blockedAnchor)}`);
        previousBlockedAnchor = blockedAnchor;
      }
      result.phases[phase].status = 'FINISHED'; await event('phase-end', { phase });
      runStage = 'verify-frozen-inputs';
      // 切包前再次核对冻结输入，防止执行中替换产物或用例。
      await verifyRun(root);
    }
    result.status = 'FINISHED';
    if (paired && !scenarioMode) result.pairedTrial = 'READY';
    if (paired && scenarioMode) {
      result.trialAdmission = cases.flatMap(({ c, branchIds }) => branchIds.map(branchId => {
        const before = result.phases.before.cases[c.id]?.trialBranches[branchId];
        const after = result.phases.after.cases[c.id]?.trialBranches[branchId];
        return { caseId: c.id, branchId, status: before?.status === 'READY' && after?.status === 'READY' ? 'READY' : 'UNVERIFIED',
          reason: before?.reason || after?.reason || (!after ? 'after 未执行' : undefined) };
      }));
      if (result.trialAdmission.some(item => item.status === 'READY')) result.pairedTrial = 'READY';
    }
  } catch (error) {
    result.status = 'BLOCKED'; result.reason = error.message;
    await event('blocked', { reason: error.message, ...(!trial ? { diagnostic: blockedDiagnostic(result,
      { phase: activePhase, stage: runStage, reasonCode: blockedCode, reason: error.message }) } : {}) });
  }
  const attempted = Object.values(result.phases).flatMap(phase => Object.values(phase.cases));
  result.blockedCases = attempted.filter(c => c.status === 'BLOCKED').length;
  for (const key of ['attemptedBranches', 'completedBranches', 'blockedBranches', 'failedAssertions']) {
    result[key] = attempted.reduce((sum, c) => sum + c[key], 0);
  }
  result.finishedAt = new Date().toISOString(); await writeJson(executionFile, result);
  if (paired && scenarioMode) {
    const executionSha256 = await fingerprint(executionFile);
    for (const { c, branchIds } of cases) for (const branchId of branchIds) {
      const valid = result.trialAdmission?.find(item => item.caseId === c.id && item.branchId === branchId);
      await atomicWrite(await branchProof(c.id, branchId), JSON.stringify({ caseId: c.id, branchId, manifestSha256,
        status: valid?.status ?? 'UNVERIFIED', reason: valid?.reason ?? result.phases.before?.cases[c.id]?.trialBranches?.[branchId]?.reason ?? result.reason,
        executionFile: path.relative(root, executionFile), executionSha256 }) + '\n');
    }
  } else if (result.pairedTrial === 'READY') {
    await atomicWrite(await proofFile(trialCases[0]), JSON.stringify({ status: 'READY', manifestSha256, caseId: trialCases[0],
      executionFile: path.relative(root, executionFile), executionSha256: await fingerprint(executionFile) }) + '\n');
  }
  return { ...result, executionFile };
}
