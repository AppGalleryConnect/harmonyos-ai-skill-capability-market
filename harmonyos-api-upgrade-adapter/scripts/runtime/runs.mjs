import { parseJson5 } from '../shared/format/json5.mjs';
import { comparisonBasis } from '../shared/platform/comparison-basis.mjs';
import { assertionInputs } from './assertion-inputs.mjs';
import { copyFile, mkdir, readFile, mkdtemp, rename, rm, lstat, realpath, writeFile } from 'node:fs/promises';
import { runtimeLocations } from './source-location.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { caseTimeoutMs, identifier, requireValue, textValue, validatePlan } from './contracts.mjs';
import { fingerprint, inside, readJson, writeJson } from './io.mjs';
import { packageIdentity, checkDeclaration } from './package-identity.mjs';
import { verifyPageScope } from './page-scope.mjs';
import { verifySmokeScope } from './smoke-scope.mjs';
import { verifyInputBasis } from '../shared/platform/input-basis.mjs';
import { semanticHash, verifySemanticBaseline } from './semantic-baseline.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { storeTrialDiagnostic } from './trial-diagnostics.mjs';

export { comparisonBasis };
export const CASE_FORMAT = 'operations-v1';
export const caseFile = (id, format) => path.join('scripts', id + (format === CASE_FORMAT ? '.json' : '.py'));
const installedWorker = fileURLToPath(new URL('./python/worker.py', import.meta.url));
const physicalOrDeclared = async file => realpath(file).catch(error=>{ if(error.code==='ENOENT') return path.resolve(file); throw error; });
export const toolWorkingDirectory = path.dirname(installedWorker);
export const workerArgs = (...args) => ['-I', '-B', installedWorker, ...args];

// 调用时机由第 6 步控制；归档副本只写一次，不负责构建或签名。
export async function archivePackage(directory, phase, { trialDiagnostics = [], ...input }) {
  requireValue(['before', 'after'].includes(phase), '未知阶段');
  requireValue(input.phase === phase && input.build?.exitCode === 0 && textValue(input.build.command) &&
    textValue(input.build.cwd) && textValue(input.product) && textValue(input.module) && textValue(input.package) &&
    textValue(input.ability) && textValue(input.target) && textValue(input.compatible) &&
    textValue(input.sourceDescription) && Array.isArray(input.inputs) && input.inputs.length > 0, '阶段包缺少真实构建/源码身份');
  if (input.evidenceVersion === 2) requireValue(input.build.receipt && !input.semanticBaseline,
    '独立归档需真实构建回执，业务判据单独冻结');
  if (input.semanticBaseline) requireValue(input.build.receipt, '语义基线归档需要构建回执');
  if (phase === 'before') requireValue(input.original === true, 'before必须声明原始源码/配置，不接受target回退对照包');
  await mkdir(directory, { recursive: true });
  const dest = await inside(directory, phase);
  // Only publish a fully checked archive. The short-lived lock prevents concurrent
  // writers from replacing a phase; a failed validation never occupies that phase.
  const lock = await inside(directory, '.' + phase + '.lock');
  await mkdir(lock);
  let staging;
  try {
  try { await lstat(dest); throw Object.assign(new Error('阶段包已存在: ' + phase), { code: 'EEXIST' }); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  staging = await mkdtemp(path.join(directory, '.' + phase + '-'));
  const inputs = [];
  await mkdir(path.join(staging, 'inputs'));
  const physicalInputs = await Promise.all(input.inputs.map(file => realpath(path.resolve(file))));
  let buildBinding, semanticBaseline;
  if (input.build.receipt) {
    const bytes = await readFile(input.build.receipt), receipt = JSON.parse(bytes.toString('utf8'));
    const succeeded = stage => stage?.status === 'SUCCEEDED' && stage.exitCode === 0 && !stage.error && !stage.signal && !stage.timedOut;
    const installReady = receipt.install?.status === 'SKIPPED' || succeeded(receipt.install);
    if (receipt.gradle) requireValue(succeeded(receipt.gradle) && receipt.kmp?.status === 'VERIFIED' &&
      receipt.kmp.product === input.product, '阶段包与 Kotlin/Native 构建或 product 不一致');
    requireValue(receipt.status === 'BUILD_SUCCEEDED' && succeeded(receipt.build) && installReady &&
      samePath(await realpath(receipt.cwd), await realpath(input.build.cwd)), '阶段包构建回执不成功或工程不一致');
    const basis = await verifyInputBasis(receipt.inputBasis);
    if (input.semanticBaseline) {
      const bytes = await readFile(input.semanticBaseline), baseline = JSON.parse(bytes);
      requireValue(baseline.schemaVersion === 1 && baseline.sha256 === semanticHash(baseline.units) &&
        Date.parse(baseline.createdAt) <= Date.parse(receipt.build.startedAt), '测试语义基线必须在阶段构建前冻结');
      if (phase === 'before') for (const file of baseline.sourceFiles) requireValue(basis.some(item => samePath(item.file, file.path) && item.hash === file.sha256), '语义冻结后原始调用源码已变化或未纳入before构建');
      await import('node:fs/promises').then(fs => fs.writeFile(path.join(staging, 'semantic-baseline.json'), bytes, { flag: 'wx', mode: 0o600 }));
      semanticBaseline = { path: path.join(phase, 'semantic-baseline.json'), sha256: sha256(bytes) };
    }

    requireValue(physicalInputs.length === basis.length && physicalInputs.every(file => basis.some(item => samePath(item.file, file))), '归档输入与构建时输入不一致');
    requireValue(Array.isArray(receipt.artifacts) && input.artifacts?.length === receipt.artifacts.length, '构建回执缺少对应产物');
    for (const artifact of input.artifacts) {
      const hash = await fingerprint(artifact.path), physical = await realpath(artifact.path);
      requireValue(receipt.artifacts.some(item => samePath(item.file, physical) && item.hash === hash), '阶段包与本次构建产物不一致');
    }
    await import('node:fs/promises').then(fs => fs.writeFile(path.join(staging, 'build-receipt.json'), bytes, { flag: 'wx', mode: 0o600 }));
    buildBinding = { receipt: path.join(phase, 'build-receipt.json'), sha256: sha256(bytes),
      files: basis.map(item => ({ file: item.file, hash: item.hash })), artifacts: receipt.artifacts };
  }
  for (const [index, entry] of physicalInputs.entries()) {
    const bytes = await readFile(entry), name = path.join('inputs', `${index}-${path.basename(entry)}`);
    await import('node:fs/promises').then(fs => fs.writeFile(path.join(staging, name), bytes, { flag: 'wx', mode: 0o600 }));
    inputs.push({ path: entry, sha256: sha256(bytes), snapshot: path.join(phase, name) });
  }
  const files = [];
  let rawIdentity;
  requireValue(Array.isArray(input.artifacts) && input.artifacts.length > 0, '阶段包集合为空');
  for (const [i, artifact] of input.artifacts.entries()) {
    const identity = await packageIdentity(artifact.path, input.module);
    if (identity.primary) { requireValue(!rawIdentity, '阶段包包含多个同名主模块'); rawIdentity = identity; }
    const source = await readFile(artifact.path), name = `${i}-${path.basename(artifact.path)}`;
    const out = path.join(staging, name);
    await copyFile(artifact.path, out, 1);
    requireValue(await fingerprint(out) === sha256(source), '归档复制不一致');
    files.push({ path: path.join(phase, name), sha256: sha256(source), signed: artifact.signed === true });
  }
  requireValue(rawIdentity?.bundle === input.package && rawIdentity.ability === input.ability, '归档主包身份与声明不一致');
  if (input.target === 'FROM_PACKAGE') {
    requireValue(phase === 'before' && input.original && buildBinding && rawIdentity.targetApi,
      'FROM_PACKAGE 仅用于有构建回执且 pack.info 提供 target API 的原始 before 包');
    const profile = await realpath(path.join(input.build.cwd, 'build-profile.json5'));
    const snapshot = inputs.find(item => samePath(item.path, profile));
    requireValue(snapshot, '实测原包需要绑定根 build-profile.json5');
    const { app } = parseJson5(await readFile(path.join(staging, path.relative(phase, snapshot.snapshot)), 'utf8'));
    const products = app?.products?.filter(item => item.name === input.product);
    requireValue(products?.length === 1 && products[0].targetSdkVersion == null && app.targetSdkVersion == null,
      'FROM_PACKAGE 需要唯一且未显式配置 target 的原始 product');
    input = { ...input, target: String(rawIdentity.targetApi), targetSource: 'pack.info' };
  }
  checkDeclaration(rawIdentity, input);
  const buildLog = await readFile(input.build.log);
  if (buildBinding) {
    requireValue(inputs.every(input=>buildBinding.files.some(file=>samePath(file.file,input.path) && file.hash===input.sha256)) &&
      JSON.stringify(files.map(file=>file.sha256).sort())===JSON.stringify(buildBinding.artifacts.map(file=>file.hash).sort()), '归档期间构建输入或产物变化');
  }
  await copyFile(input.build.log, path.join(staging, 'build.log'), 1);
  const beforeTrialDiagnostics = [];
  for (const diagnostic of trialDiagnostics) {
    beforeTrialDiagnostics.push(await storeTrialDiagnostic(diagnostic, path.join(phase, 'before-trial-diagnostics'), async (name, bytes) => {
      const dest = await inside(staging, path.relative(phase, name));
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, bytes, { flag: 'wx', mode: 0o600 });
    }));
  }
  const result = { ...input, ...(beforeTrialDiagnostics.length ? { beforeTrialDiagnostics } : {}),
    ...(semanticBaseline ? { semanticBaseline } : {}), rawIdentity, inputs, artifacts: files, ...(buildBinding ? { buildBinding } : {}), build: { ...input.build, log: path.join(phase, 'build.log'), logSha256: sha256(buildLog) },
    archivedAt: new Date().toISOString() };
  await writeJson(path.join(staging, 'package.json'), result, true);
  await rename(staging, dest); staging = null;
  return result;
  } finally {
    if (staging) await rm(staging, { recursive: true, force: true });
    await rm(lock, { recursive: true, force: true });
  }
}
export async function freezeRun(directory, plan, { scripts, packagesDirectory, mode, device, python, hdc = 'hdc', runId = randomUUID(), regression, semanticBaselineFile }) {
  validatePlan(plan); identifier(runId);
  requireValue(['COMPARE', 'AFTER_ONLY'].includes(mode), '测试方式必须明确');
  if (plan.routeMap.pageComparison) requireValue(mode === 'COMPARE', '页面前后对比只支持COMPARE');
  await verifyPageScope(plan);
  const omitted = await verifySmokeScope(plan, { requireModified: true });
  const bindings = plan.spec.smoke?.bindings ?? [];
  requireValue(regression || !bindings.some(b=>b.regressionSubset), '复验子集须通过定点复验入口生成');
  requireValue(!bindings.length || bindings.some(b=>b.rowIds.length), '没有计划执行行，跳过设备运行');
  function checkBaseline(bytes) {
    requireValue(bindings.every(b=>!b.baselineSha256 || b.baselineSha256===sha256(bytes)), '执行子集必须沿用原始语义基线');
    const baseline=JSON.parse(bytes);
    for (const key of omitted) requireValue(Object.hasOwn(baseline.units,key),`原基线缺少授权行 ${key}`);
    verifySemanticBaseline(baseline,plan,omitted);
  }
  if (plan.spec.smoke) requireValue(mode === plan.spec.smoke.mode, '执行方式与冒烟授权不一致');
  requireValue(device && textValue(device.serial) && textValue(device.api) && textValue(device.instance) &&
    ['emulator', 'physical'].includes(device.kind) && textValue(python) && textValue(hdc), '缺少明确设备/运行环境');
  const independentBytes = semanticBaselineFile ? await readFile(semanticBaselineFile) : null;
  const independent = independentBytes && JSON.parse(independentBytes);
  if (independent) {
    requireValue(mode === 'COMPARE' && [2, 3].includes(independent.schemaVersion), '独立业务判据只用于新前后对比');
    checkBaseline(independentBytes);
    if (independent.before.observationSha256) requireValue(['serial', 'api', 'kind', 'instance'].every(key => independent.before.device[key] === device[key]),
      '执行设备与原包观察实例不一致');
  }
  for (const c of plan.cases.cases) {
    caseTimeoutMs(c);
    const source = scripts[c.id];
    requireValue(typeof source === 'string' && Buffer.byteLength(source) <= 256 * 1024, `缺少用例或用例超过256 KiB: ${c.id}`);
    const program = JSON.parse(source);
    requireValue(program?.schemaVersion === (c.branches ? 2 : 1), `JSON用例版本与分支计划不一致: ${c.id}`);
    assertionInputs(c, program);
  }
  await mkdir(directory, { recursive: true });
  const root = await inside(directory, path.join('runs', runId));
  await mkdir(path.dirname(root), { recursive: true });
  await inside(directory, path.join('runs', runId));
  await mkdir(root, { recursive: false });
  const hashes = {}, packages = {}, packageIssues = [];
  const locations = new Map();
  for (const binding of plan.spec.smoke?.bindings ?? []) {
    const source = plan.sources.find(item => item.sourceId === binding.sourceId);
    locations.set(binding.sourceId, await runtimeLocations(binding.projectPath, { taskFile: binding.taskFile, projectKey: binding.projectKey, source, allowMissing: true }));
  }
  const bindingFor = (route, sourceId) => {
    const bindings=plan.spec.smoke.bindings.filter(binding=>route.rowRefs.some(ref=>ref.sourceId===binding.sourceId));
    const binding=sourceId ? bindings.find(binding=>binding.sourceId===sourceId) : bindings[0];
    requireValue(binding && (sourceId || bindings.every(other=>samePath(other.projectPath,binding.projectPath))), '多工程白盒路径需要明确sourceId/pageSourceId');
    return binding;
  };
  async function save(name, bytes) {
    const file = await inside(root, name); await mkdir(path.dirname(file), { recursive: true });
    await import('node:fs/promises').then(fs => fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })); hashes[name] = sha256(bytes);
  }
  await save('inputs/plan.json', Buffer.from(JSON.stringify(plan, null, 2) + '\n'));
  if (independent) await save(path.join('inputs', 'semantic-baseline.json'), independentBytes);
  if (regression) await save('inputs/regression.json', Buffer.from(JSON.stringify(regression, null, 2) + '\n'));
  for (const name of ['runtime.py', 'worker.py', 'case_data.py']) await save(path.join('inputs', 'runtime', name), await readFile(new URL('./python/' + name, import.meta.url)));
  for (const c of plan.cases.cases) {
    await save(caseFile(c.id, CASE_FORMAT), Buffer.from(scripts[c.id]));
  }
  for (const phase of mode === 'COMPARE' ? ['before', 'after'] : ['after']) {
    let pkg;
    try { pkg = await readJson(path.join(packagesDirectory, phase, 'package.json')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (omitted.size && bindings.some(b=>b.authorizedRowIds)) throw new Error(`${phase}: 缩小范围缺少已归档的阶段包`);
      packageIssues.push(`${phase}: 缺少已归档的真实阶段包，禁止执行/补造`); continue;
    }
    requireValue(pkg.phase === phase && (phase !== 'before' || pkg.original === true), '阶段包身份错误');
    try {
    if (independent) {
      requireValue(pkg.evidenceVersion === 2, '独立语义冻结需使用独立归档的阶段包');
      if (phase === 'after' && pkg.beforeQualification?.baselineSha256)
        requireValue(pkg.beforeQualification.baselineSha256 === sha256(independentBytes), 'after归档与冻结判据不一致');
      if (phase === 'before') requireValue(independent.before.packageSha256 === await fingerprint(path.join(packagesDirectory, phase, 'package.json')),
        '原始before归档与业务判据绑定不一致');
    } else requireValue(pkg.evidenceVersion !== 2 || !plan.spec.smoke, '缺少独立业务判据，先使用 seal-spec --before');
    const items = []; let rawIdentity;
    for (const artifact of pkg.artifacts) {
      const file = await inside(packagesDirectory, artifact.path), bytes = await readFile(file);
      requireValue(sha256(bytes) === artifact.sha256, '阶段包哈希漂移');
      const identity = await packageIdentity(file, pkg.module);
      if (identity.primary) { requireValue(!rawIdentity, '多个主模块'); rawIdentity = identity; }
      const name = path.join('packages', phase, path.basename(file)); await save(name, bytes); items.push({ ...artifact, path: name });
    }
    const log = await inside(packagesDirectory, pkg.build.log), logBytes = await readFile(log);
    requireValue(sha256(logBytes) === pkg.build.logSha256, '构建日志发生变化');
    const logName = path.join('packages', phase, 'build.log'); await save(logName, logBytes);
    let semanticBaseline = pkg.semanticBaseline;
    if (semanticBaseline) {
      const bytes = await readFile(await inside(packagesDirectory, semanticBaseline.path));
      requireValue(sha256(bytes) === semanticBaseline.sha256, '测试语义基线附件已变化');
      checkBaseline(bytes);
      const name = path.join('packages', phase, 'semantic-baseline.json'); await save(name, bytes);
      semanticBaseline = { ...semanticBaseline, path: name };
    }
    if (!independent && plan.spec.smoke?.semanticBaselineRequired && (phase === 'before' || mode === 'AFTER_ONLY'))
      requireValue(semanticBaseline, '缺少修改前测试语义基线，不能用第 8 步预期替代');
    let buildBinding = pkg.buildBinding;
    if (buildBinding) {
      const bytes = await readFile(await inside(packagesDirectory, buildBinding.receipt));
      requireValue(sha256(bytes) === buildBinding.sha256, '阶段构建回执已变化');
      if (independent && phase === 'after') {
        const receipt = JSON.parse(bytes);
        requireValue(Date.parse(independent.createdAt) <= Date.parse(receipt.build.startedAt),
          '业务判据必须早于after构建');
      }
      const name = path.join('packages', phase, 'build-receipt.json'); await save(name, bytes);
      buildBinding = { ...buildBinding, receipt: name };
    }
    if (plan.spec.smoke) requireValue(buildBinding && pkg.inputs.every(item => item.snapshot && buildBinding.files.some(file => samePath(file.file, item.path) && file.hash === item.sha256)), '新冒烟阶段包缺少构建输入/产物绑定，重新构建归档');
    const inputs = [];
    for (const [index, entry] of pkg.inputs.entries()) {
      if (!entry.snapshot) { inputs.push(entry); continue; } // Historical archives remain reportable.
      const bytes = await readFile(await inside(packagesDirectory, entry.snapshot));
      requireValue(sha256(bytes) === entry.sha256, '阶段源码快照哈希漂移');
      const snapshot = path.join('packages', phase, 'inputs', `${index}-${path.basename(entry.path)}`);
      await save(snapshot, bytes); inputs.push({ ...entry, snapshot });
      if (phase === 'after' && plan.spec.smoke) requireValue(await fingerprint(entry.path)===entry.sha256, 'after归档后源码/配置已变化，重新构建');
    }
    requireValue(rawIdentity?.bundle === pkg.package && rawIdentity.ability === pkg.ability, '冻结包身份与声明不一致');
    checkDeclaration(rawIdentity, pkg);
    const beforeTrialDiagnostics = [];
    for (const diagnostic of pkg.beforeTrialDiagnostics ?? []) {
      beforeTrialDiagnostics.push(await storeTrialDiagnostic(diagnostic, path.join('packages', phase, 'before-trial-diagnostics'), save, packagesDirectory));
    }
    packages[phase] = { ...pkg, ...(pkg.beforeTrialDiagnostics ? { beforeTrialDiagnostics } : {}),
      ...(semanticBaseline ? { semanticBaseline } : {}), rawIdentity, inputs, artifacts: items, ...(buildBinding ? { buildBinding } : {}), build: { ...pkg.build, log: logName } };
    } catch (error) {
      if (omitted.size && bindings.some(b=>b.authorizedRowIds)) throw error;
      packageIssues.push(`${phase}: 阶段包附件/身份无效: ${error.message}`);
    }
  }
  if (plan.spec.smoke && mode === 'COMPARE' && packages.before && packages.after) {
    requireValue(packages.before.inputs.length === packages.after.inputs.length && packages.before.inputs.every(item => packages.after.inputs.some(other => samePath(item.path, other.path))), '冒烟前后构建输入集合不对称');
    for (const route of plan.routeMap.routes) for (const evidence of route.sourceEvidence) {
      const binding = bindingFor(route,evidence.sourceId);
      const { absolutePath: file } = await locations.get(binding.sourceId)({ path: evidence.path });
      const input = packages.before.inputs.find(item => samePath(item.path, file));
      requireValue(input, '原始白盒源码未纳入before构建输入');
      if (evidence.fileSha256) requireValue(input.sha256===evidence.fileSha256, '原始白盒文件哈希与before不一致');
      const text = (await readFile(await inside(root, input.snapshot), 'utf8')).replaceAll('\r\n', '\n').split('\n').slice(evidence.startLine - 1, evidence.endLine).join('\n');
      requireValue(text.includes(evidence.text.replaceAll('\r\n', '\n')), '原始白盒事实与before源码不一致');
    }
  }
  if (plan.spec.smoke) for (const pkg of Object.values(packages)) for (const route of plan.routeMap.routes.filter(r=>!r.blockedReason)) {
    requireValue(route.steps[0].target === pkg.ability || route.steps[0].target === [pkg.module,pkg.ability].join('/'), '冒烟启动目标与真实阶段包Ability不一致');
    const paths = [...route.sourceEvidence.map(e => ({ path: e.path, sourceId: e.sourceId })),
      ...(route.codeAnchors ?? []).flatMap(anchor => [
        { location: anchor.path + ':' + anchor.line, sourceId: anchor.sourceId, rowId: anchor.rowId },
        ...anchor.componentChain.filter(c => c && typeof c === 'object').map(c => ({ path: c.path, sourceId: anchor.sourceId })),
      ]),
      ...(route.targetPage ? [{ path: route.targetPage, sourceId: route.pageSourceId, page: true }] : [])];
    for (const item of paths) {
      const binding = bindingFor(route, item.sourceId);
      const { absolutePath } = await locations.get(binding.sourceId)(item);
      requireValue(pkg.inputs.some(input => samePath(input.path, absolutePath)), '冒烟调用链/页面源码未纳入阶段构建输入');
    }
  }
  if (plan.spec.smoke) for (const binding of plan.spec.smoke.bindings) {
    const source = plan.sources.find(source => source.sourceId === binding.sourceId);
    const files = new Set([await physicalOrDeclared(path.join(binding.projectPath, 'build-profile.json5'))]);
    for (const row of source.rows.filter(row => row.selected &&
      plan.cases.cases.some(c => c.assertions.some(a => a.kind === 'functional' &&
        a.rowRefs.some(ref => ref.sourceId === binding.sourceId && ref.rowId === row.rowId))))) {
      const { absolutePath } = await locations.get(binding.sourceId)({ location: row.codeLocation, rowId: row.rowId });
      files.add(absolutePath);
    }
    for (const physical of files) {
      for (const pkg of Object.values(packages)) requireValue(pkg.inputs.some(input => samePath(input.path, physical)), '冒烟阶段构建未包含选中功能行或根配置');
    }
  }
  const direct = independent && (!packages.after || packages.after.beforeQualification?.status === 'BASELINE_VERIFIED');
  const manifest = { schemaVersion: 1, ...(direct ? { directExecution: true, ...(mode === 'COMPARE' ? { formalOnly: true } : {}) } :
    mode === 'COMPARE' && plan.spec.smoke ? { requirePairedTrial: true } : {}), caseFormat: CASE_FORMAT, visualReviewVersion: 1, pointBindingVersion: 1, runId, mode, device, python, hdc, packages, packageIssues,
    ...(independent && plan.spec.smoke.bindings.some(b => b.testContract >= 3) ? { layoutWitnessRequired: true } : {}),
    ...(independent ? { independentBaseline: path.join('inputs', 'semantic-baseline.json'), scenarioAdmissionVersion: 1 } : {}),
    comparisonBasis: comparisonBasis(packages, mode), hashes, createdAt: new Date().toISOString() };
  await writeJson(path.join(root, 'manifest.json'), manifest, true);
  await writeJson(path.join(root, 'manifest-digest.json'), { sha256: await fingerprint(path.join(root, 'manifest.json')) }, true);
  return root;
}
export async function readSealedRunManifest(root) {
  const seal = await readJson(await inside(root, 'manifest-digest.json'));
  const manifestFile = await inside(root, 'manifest.json');
  const source = await readFile(manifestFile);
  requireValue(sha256(source) === seal.sha256, '冻结manifest发生变化');
  const manifest = JSON.parse(source);
  requireValue(manifest.schemaVersion === 1, '运行版本错误');
  requireValue(manifest.caseFormat === undefined || manifest.caseFormat === CASE_FORMAT, '未知冻结用例格式');
  return manifest;
}

export async function verifyRun(root) {
  const manifest = await readSealedRunManifest(root);
  for (const [name, hash] of Object.entries(manifest.hashes)) requireValue(await fingerprint(await inside(root, name)) === hash, `冻结输入发生变化: ${name}`);
  const plan = await readJson(await inside(root, 'inputs/plan.json'));
  validatePlan(plan, { checkPointBindings: manifest.pointBindingVersion === 1, checkNavigation: false });
  return { manifest, plan };
}
