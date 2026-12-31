import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { parseJson5 } from '../shared/format/json5.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { hasHapSignatureBlock } from '../shared/format/zip.mjs';
import { requireValue, scenarioKey, stateProfile, textValue } from './contracts.mjs';
import { fingerprint, inside, readJson } from './io.mjs';
import { archivePackage, verifyRun } from './runs.mjs';
import { readTrialDiagnostic } from './trial-diagnostics.mjs';

export function validatePhaseArchive(config) {
  requireValue(config && ['before', 'after'].includes(config.phase) &&
    ['physical', 'emulator'].includes(config.deviceKind) &&
    ['packagesDirectory', 'product', 'module', 'package', 'ability', 'target', 'compatible', 'sourceDescription'].every(key => textValue(config[key])),
  '阶段归档需要明确目录、阶段、设备类型、构建目标与包身份');
  requireValue(config.evidenceVersion === undefined || config.evidenceVersion === 2, '未知阶段归档版本');
  if (config.phase === 'before') requireValue(config.original === true &&
    (config.evidenceVersion === 2 ? !config.semanticBaseline : textValue(config.semanticBaseline)),
    'before 需要原始源码/配置声明；独立归档使用 evidenceVersion:2，旧流程仍需语义基线');
  if (config.phase === 'after' && config.evidenceVersion === 2) {
    requireValue(textValue(config.semanticBaseline) && (config.beforeTrials === undefined ||
      Array.isArray(config.beforeTrials) && config.beforeTrials.length > 0 && config.beforeTrials.every(textValue)),
    '独立after构建需要业务判据及修改前代表场景试跑回执');
  }
}

// DevEco 26.0.1 stores new schemes separately. Never copy signing material into receipts.
async function readLocalSigning(project) {
  for (const name of ['sign-config.json5', 'sign-config.json']) {
    let source;
    try {
      source = await readFile(path.join(project, '.sign', name), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw new Error(`无法读取 .sign/${name}，请检查签名配置文件权限`);
    }
    try {
      const parsed = parseJson5(source);
      const local = parsed.app ?? parsed;
      if (typeof local === 'object' && !Array.isArray(local) &&
          (local.products === undefined || Array.isArray(local.products)) &&
          (local.signingConfigs === undefined || Array.isArray(local.signingConfigs))) return local;
    } catch {
      // Parser errors may contain sensitive values.
    }
    throw new Error(`.sign/${name} 签名配置格式无效`);
  }
  return {};
}

export async function checkPhaseSigning(project, config) {
  if (config.deviceKind !== 'physical') return;
  const { app } = parseJson5(await readFile(path.join(project, 'build-profile.json5'), 'utf8'));
  const product = app?.products?.find(item => item.name === config.product);
  const local = await readLocalSigning(project);
  const override = local.products?.find(item => item?.name === config.product);
  const signing = override?.signingConfig ?? product?.signingConfig;
  const scheme = local.signingConfigs?.find(item => item?.name === signing) ??
    app?.signingConfigs?.find(item => item?.name === signing);
  requireValue(product && textValue(signing) && scheme,
    `${config.phase}: product ${config.product} 缺少已有签名配置，请核对 build-profile.json5 和 .sign 下的签名方案`);
}

export async function checkPhaseInputs(inputs, config) {
  if (!config.semanticBaseline) return;
  const baseline = await readJson(config.semanticBaseline);
  const physical = await Promise.all(inputs.map(file => realpath(path.resolve(file))));
  const missing = (baseline.requiredBuildInputs ?? baseline.sourceFiles?.map(file => file.path) ?? [])
    .filter(file => !physical.some(input => samePath(input, file)));
  requireValue(!missing.length, '阶段构建输入遗漏语义基线文件：' + missing.join(', '));
}

export async function checkBeforeTrials(config, latest = Infinity, { checkCurrent = false, diagnostics } = {}) {
  if (config.evidenceVersion !== 2 || config.phase !== 'after') return;
  validatePhaseArchive(config);
  const baseline = await readJson(config.semanticBaseline);
  const digest = await fingerprint(config.semanticBaseline);
  requireValue([2, 3].includes(baseline.schemaVersion) && await fingerprint(path.join(config.packagesDirectory, 'before', 'package.json')) === baseline.before.packageSha256,
    'after 构建必须沿用原始before归档');
  if (checkCurrent) {
    const pkg = await readJson(path.join(config.packagesDirectory, 'before', 'package.json'));
    for (const item of pkg.inputs) requireValue(await fingerprint(item.path) === item.sha256,
      `修改前输入已经变化：${item.path}`);
  }
  if (config.beforeTrials === undefined) {
    requireValue(config.deferredBranches === undefined, '直接执行模式不能忽略暂缓分支');
    requireValue(Date.parse(baseline.createdAt) <= latest, '业务判据必须早于after构建');
    return { status: 'BASELINE_VERIFIED', baselineSha256: digest };
  }
  const covered = new Set(), required = new Set(), known = new Map(), outcomes = new Map();
  let scenarioMode;
  for (const file of config.beforeTrials) {
    const folder = path.dirname(path.resolve(file)), run = path.dirname(path.dirname(folder));
    const { manifest, plan } = await verifyRun(run);
    const relative = path.relative(run, path.resolve(file)).split(path.sep);
    requireValue(relative.length === 3 && relative[0] === 'trials' && relative[2] === 'execution.json' &&
      manifest.independentBaseline && manifest.hashes[manifest.independentBaseline] === digest,
    '原包试跑不属于当前业务判据');
    requireValue(scenarioMode === undefined || scenarioMode === (manifest.scenarioAdmissionVersion ?? 0), '原包试跑使用了不同准入契约');
    scenarioMode = manifest.scenarioAdmissionVersion ?? 0;
    const receipt = await readJson(await inside(run, path.join(...relative)));
    requireValue(receipt.runId === manifest.runId && receipt.acceptance === false && receipt.status === 'FINISHED' &&
      receipt.trial?.phase === 'before' && Date.parse(receipt.finishedAt) <= latest, '原包试跑无效或晚于after构建');
    const tried = receipt.trial.caseIds ?? [receipt.trial.caseId];
    const cases = tried.map(id => plan.cases.cases.find(c => c.id === id));
    requireValue(cases.length && cases.every(c => c?.branches?.length), '原包试跑缺少用例回执');
    if (scenarioMode === 1) {
      for (const item of plan.cases.cases) for (const branch of item.branches) {
        const ref = { caseId: item.id, branchId: branch.id };
        known.set(scenarioKey(ref), ref);
      }
      for (const c of cases) {
        const result = receipt.phases?.before?.cases[c.id]?.trialBranches;
        if (!result) continue; // Paired defaults might omit a deferred case; accounting happens below.
        requireValue(Object.keys(result).length > 0, '原包试跑缺少逐分支回执');
        for (const [branchId, outcome] of Object.entries(result)) {
          const key = scenarioKey({ caseId: c.id, branchId });
          requireValue(known.has(key) && ['READY', 'UNVERIFIED'].includes(outcome.status), '原包试跑引用未知分支或状态');
          const timestamp = Date.parse(receipt.finishedAt), previous = outcomes.get(key);
          if (!previous || timestamp > previous.timestamp) outcomes.set(key, {
            ...outcome, timestamp, ...(diagnostics ? { run, file: path.resolve(file), receipt, manifest, testCase: c } : {})
          });
        }
      }
    } else {
      requireValue(receipt.phases?.before?.trialReady === true, '原包试跑未取得有效触发和采证');
      for (const branch of cases[0].branches) covered.add(stateProfile(cases[0], branch));
      for (const c of plan.cases.cases) for (const branch of c.branches) required.add(stateProfile(c, branch));
    }
  }
  const result = { status: 'READY_TO_MODIFY' };
  if (scenarioMode === 1) {
    const declared = new Map(), missing = [];
    requireValue(config.deferredBranches === undefined || Array.isArray(config.deferredBranches), '暂缓分支须为数组');
    for (const ref of config.deferredBranches ?? []) {
      const key = scenarioKey(ref);
      requireValue(known.has(key) && textValue(ref.reason) && !declared.has(key) && outcomes.get(key)?.status !== 'READY',
        '暂缓分支未知、重复、原因缺失，或已取得有效证据');
      declared.set(key, ref.reason);
    }
    result.readyBranches = []; result.deferredBranches = [];
    for (const [key, ref] of known) {
      const outcome = outcomes.get(key);
      if (outcome?.status === 'READY') result.readyBranches.push(ref);
      else if (outcome || declared.has(key)) {
        result.deferredBranches.push({ ...ref, reason: declared.get(key) ?? outcome.reason });
        if (diagnostics && outcome) {
          const diagnostic = await readTrialDiagnostic(outcome.run, outcome.file, outcome.receipt, outcome.manifest, outcome.testCase, ref.branchId, 'before');
          if (diagnostic) diagnostics.push(diagnostic);
        }
      }
      else missing.push(`${ref.caseId}/${ref.branchId}`);
    }
    requireValue(!missing.length, '分支须试跑或在 deferredBranches 逐项登记原因：' + missing.join('、'));
    requireValue(result.readyBranches.length, '原包没有分支取得有效证据，不能继续对比构建');
    result.scopeStatus = result.deferredBranches.length ? 'PARTIAL' : 'READY';
  } else {
    requireValue([...required].every(key => covered.has(key)), '原包试跑尚未覆盖各类起始锚点和前置状态');
    result.profileCount = required.size;
  }
  return result;

}

export async function archiveFromReceipt(receiptFile, config, { requiredInputs } = {}) {
  validatePhaseArchive(config);
  const receiptPath = path.resolve(receiptFile), receipt = await readJson(receiptPath);
  requireValue(receipt.status === 'BUILD_SUCCEEDED' && receipt.inputBasis?.files?.length && receipt.artifacts?.length,
    '阶段归档需要成功的构建回执，并包含 --inputs 和 --artifacts');
  requireValue(!receipt.bundle || receipt.rnBundle?.status === 'VERIFIED',
    '阶段包中的 RN bundle 缺少本次打包证据');
  requireValue(!receipt.gradle || receipt.kmp?.status === 'VERIFIED' && receipt.kmp.product === config.product,
    '阶段包缺少相同 product 的 Kotlin/Native 打包证据');
  if (requiredInputs !== undefined) {
    requireValue(Array.isArray(requiredInputs) && requiredInputs.length && requiredInputs.every(textValue),
      '--inputs 需要非空的构建输入路径数组');
    const files = await Promise.all(requiredInputs.map(file => realpath(path.resolve(file))));
    const missing = files.filter(file => !receipt.inputBasis.files.some(item => samePath(item.file, file)));
    requireValue(!missing.length, '现有构建未覆盖所需输入：' + missing.join('、'));
  }
  const trialDiagnostics = [];
  const beforeQualification = await checkBeforeTrials(config, Date.parse(receipt.build.startedAt), { diagnostics: trialDiagnostics });
  const artifacts = await Promise.all(receipt.artifacts.map(async ({ file }) => ({
    path: file, signed: await hasHapSignatureBlock(file)
  })));
  requireValue(config.deviceKind !== 'physical' || artifacts.every(item => item.signed),
    `${config.phase}: 本次构建未产出可供真机预检的签名包`);
  return archivePackage(config.packagesDirectory, config.phase, {
    phase: config.phase, original: config.original, evidenceVersion: config.evidenceVersion, beforeQualification, trialDiagnostics,
    product: config.product, module: config.module, package: config.package, ability: config.ability,
    target: config.target, compatible: config.compatible, sourceDescription: config.sourceDescription,
    semanticBaseline: config.evidenceVersion === 2 ? undefined : config.semanticBaseline, inputs: receipt.inputBasis.files.map(item => item.file), artifacts,
    build: { receipt: receiptPath, cwd: receipt.cwd, exitCode: receipt.build.exitCode,
      command: [receipt.build.command, ...receipt.build.args].join(' '),
      log: path.join(path.dirname(receiptPath), receipt.build.stdout) }
  });
}
