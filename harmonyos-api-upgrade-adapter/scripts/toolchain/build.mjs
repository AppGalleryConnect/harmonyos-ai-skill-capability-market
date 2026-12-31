import { redact } from '../shared/io/sensitive.mjs';
import { mkdir, mkdtemp, realpath, readFile } from 'node:fs/promises';
import { openSync, closeSync, writeSync } from 'node:fs';
import path from 'node:path';
import { runProcess, prependPath, processDiagnostics } from '../shared/platform/process.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { bundleState, inspectRnBundle, prepareRnBundle, snapshotRnBundles, verifyPackagedRnBundles } from './rn-bundle.mjs';
import { captureInputBasis, verifyInputBasis } from '../shared/platform/input-basis.mjs';

const passed = result => result.exitCode === 0 && !result.error && !result.timedOut && !result.signal;
// 依赖下载失败自动重试一次（共两次尝试）；仍失败即停止构建等待用户决定（继续尝试/跳过下载/停止任务），
// 不自动反复重试——内源仓等连不上的依赖重试无意义。日志写入失败（取证故障）不重试直接停止。
const INSTALL_ATTEMPTS = 2;

export function validateArtifactFiles(files) {
  if (files !== undefined && (!Array.isArray(files) || !files.length ||
      files.some(file => typeof file !== 'string' || !file.trim() || file.includes('\0'))))
    throw new Error('--artifacts 必须是非空的产物路径字符串数组');
}

export async function runBuild({ project, environment, evidenceDirectory, args, inputFiles, artifactFiles, rnBundle, kmpBuild, skipInstall = false }, { run = runProcess, write = writeSync } = {}) {
  if (!Array.isArray(args) || !args.length || args.some(a => typeof a !== 'string' || /[\0\r\n]/.test(a)))
    throw new Error('必须通过 -- 后的独立参数提供真实 Hvigor 构建命令');
  const info = environment.result ?? environment;
  for (const name of ['ohpm', 'hvigorw']) if (typeof info.tools?.[name]?.path !== 'string' || !path.isAbsolute(info.tools[name].path))
    throw new Error(`环境文件缺少 ${name} 绝对路径`);
  const cwd = await realpath(path.resolve(project));
  const source = info.processEnvironment ?? {};
  const settings = { JAVA_HOME: source.JAVA_HOME ?? null, DEVECO_HOME: source.DEVECO_HOME ?? info.contentsRoot ?? null,
    DEVECO_SDK_HOME: source.DEVECO_SDK_HOME ?? null, prependPath: source.prependPath ?? [] };
  if (!Array.isArray(settings.prependPath) || settings.prependPath.some(item => typeof item !== 'string')) throw new Error('环境 PATH 前缀必须为路径数组');
  const env = prependPath({ ...process.env, ...(settings.JAVA_HOME ? { JAVA_HOME: settings.JAVA_HOME } : {}),
    ...(settings.DEVECO_HOME ? { DEVECO_HOME: settings.DEVECO_HOME } : {}),
    ...(settings.DEVECO_SDK_HOME ? { DEVECO_SDK_HOME: settings.DEVECO_SDK_HOME } : {}) }, settings.prependPath ?? []);
  await mkdir(path.resolve(evidenceDirectory), { recursive: true });
  const directory = await mkdtemp(path.join(path.resolve(evidenceDirectory), 'build-'));
  const receiptPath = path.join(directory, 'receipt.json');
  const receipt = { status: 'RUNNING', directory, receiptPath, cwd, createdAt: new Date().toISOString(),
    versions: Object.fromEntries(Object.entries(info.tools ?? {}).map(([key, tool]) => [key, tool.version ?? null])),
    sdk: info.sdkMetadata?.data ?? null, deveco: info.productInfo?.version ?? null,
    processEnvironment: settings, install: null, build: null };
  const save = () => atomicWrite(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
  await save();
  let bundle, produced, priorHaps, kmpTools, kmp, publication, previousPackages;
  try {
    validateArtifactFiles(artifactFiles);
    if (inputFiles !== undefined) receipt.inputBasis = await captureInputBasis(inputFiles, path.join(directory, 'inputs'));
    if (rnBundle !== undefined) bundle = await prepareRnBundle(rnBundle, cwd, artifactFiles, receipt.inputBasis);
    if (kmpBuild !== undefined) {
      kmpTools = await import('./kmp-build.mjs');
      kmp = await kmpTools.prepareKmpBuild(kmpBuild, receipt, args, artifactFiles);
    }
  } catch (error) { receipt.status = 'INPUT_INVALID'; receipt.error = error.message; await save(); return receipt; }
  async function execute(stage, command, argv, timeoutMs, { processCwd = cwd, logPrefix = stage, processEnv = env } = {}) {
    const startedAt = new Date().toISOString();
    const record = { status: 'RUNNING', command, args: argv, cwd: processCwd, startedAt,
      stdout: `${logPrefix}.stdout.log`, stderr: `${logPrefix}.stderr.log` };
    receipt[stage] = record; await save();
    const descriptors = {}, bytes = { stdout: 0, stderr: 0 };
    let result, logError = null;
    const pending={stdout:'',stderr:''};
    const output = (chunk, stream, flush=false) => {
      try {
        const all=pending[stream]+chunk;
        const end=flush ? all.length : all.lastIndexOf('\n')+1;
        pending[stream]=all.slice(end);
        const buffer = Buffer.from(redact(all.slice(0,end)));
        let offset = 0;
        while (offset < buffer.length) {
          const count = write(descriptors[stream], buffer, offset, buffer.length - offset);
          if (!count) throw new Error('日志写入未取得进展');
          offset += count; bytes[stream] += count;
        }
      } catch (error) { logError = error; throw error; }
    };
    try {
      for (const stream of ['stdout', 'stderr']) descriptors[stream] = openSync(path.join(directory, record[stream]), 'wx', 0o600);
      result = await run(command, argv, { cwd: processCwd, env: processEnv, timeoutMs, detached: process.platform !== 'win32', terminationGraceMs: 500,
        captureStdout: false, captureStderr: false, onOutput: output });
      // Injected/older runners may only return completed output; never duplicate streamed bytes.
      for (const stream of ['stdout', 'stderr']) if (!bytes[stream] && !pending[stream] && result[stream]) output(result[stream], stream);
    } catch (error) { result = { exitCode: null, error: error.message, errorCode: logError ? 'OUTPUT_WRITE_FAILED' : 'BUILD_EXECUTION_FAILED' }; }
    finally {
      for (const stream of ['stderr','stdout']) if (pending[stream] && !logError) {
        try { output('',stream,true); } catch (error) { logError=error; }
      }
      for (const descriptor of Object.values(descriptors)) try { closeSync(descriptor); } catch (error) { logError ??= error; }
    }
    if (logError) result = { ...result, error: logError.message, errorCode: 'OUTPUT_WRITE_FAILED' };
    Object.assign(record, { status: passed(result) ? 'SUCCEEDED' : 'FAILED', completedAt: new Date().toISOString(),
      exitCode: result.exitCode ?? null, signal: result.signal ?? null, timedOut: result.timedOut ?? false,
      error: result.error ?? null, errorCode: result.errorCode ?? null,
      process: { ...processDiagnostics(result), stdoutBytes: bytes.stdout, stderrBytes: bytes.stderr } });
    await save();
    return record;
  }
  if (kmp) {
    try {
      await kmpTools.beforeKmpBuild(kmp);
      const stage = await execute('gradle', kmp.command, kmp.args, 60 * 60_000, {
        processCwd: kmp.root, processEnv: kmp.javaHome ? { ...env, JAVA_HOME: kmp.javaHome } : env,
      });
      if (stage.status !== 'SUCCEEDED') {
        receipt.status = 'GRADLE_FAILED';
        throw new Error('Kotlin/Native 编译或 Gradle 发布失败');
      }
      publication = await kmpTools.verifyKmpPublication(kmp, receipt, execute);
      await verifyInputBasis(receipt.inputBasis);
      receipt.kmp = { ...publication, status: 'PUBLISHED' };
    } catch (error) {
      if (receipt.status === 'RUNNING') receipt.status = 'KMP_PUBLICATION_FAILED';
      receipt.error = error.message;
      receipt.completedAt = new Date().toISOString();
      await save();
      return receipt;
    }
  }
  if (skipInstall) {
    receipt.install = { status: 'SKIPPED', reason: '用户选择跳过依赖下载，直接使用现有依赖编译' };
    receipt.installSkipped = true;
    receipt.installFailed = false;
  } else {
    const attempts = [];
    let succeeded = null;
    for (let attempt = 1; attempt <= INSTALL_ATTEMPTS; attempt++) {
      const record = await execute('install', info.tools.ohpm.path, ['install'], 10 * 60_000, { logPrefix: `install-${attempt}` });
      attempts.push(record);
      if (record.status === 'SUCCEEDED') { succeeded = record; break; }
      if (record.errorCode === 'OUTPUT_WRITE_FAILED') break;
    }
    receipt.install = { ...(succeeded ?? { ...attempts[attempts.length - 1], status: 'FAILED' }), attempts };
    receipt.installFailed = !succeeded;
    // 依赖下载重试后仍失败：停止构建，等待用户决定（继续尝试/跳过下载/停止任务），不自动继续。
    if (!succeeded) receipt.status = 'INSTALL_FAILED';
  }
  if (receipt.status === 'RUNNING' && bundle) {
    try {
      const prior = await snapshotRnBundles(cwd, bundle.outputs, true);
      const stage = await execute('bundle', bundle.command, bundle.args, 30 * 60_000, { processCwd: bundle.cwd });
      if (stage.status !== 'SUCCEEDED') throw new Error('RN 打包命令未成功');
      produced = await snapshotRnBundles(cwd, bundle.outputs);
      const unchanged = bundle.outputs.filter((_, index) => JSON.stringify(produced[index]) === JSON.stringify(prior[index]));
      if (unchanged.length) throw new Error(`RN 打包命令未生成声明的输出：${unchanged.map(item => item.file).join('、')}`);
      await verifyInputBasis(receipt.inputBasis);
      priorHaps = new Map();
      for (const { hap } of bundle.outputs) if (!priorHaps.has(hap)) priorHaps.set(hap, await bundleState(hap, true));
    } catch (error) { receipt.status = 'BUNDLE_FAILED'; receipt.error = error.message; }
  }
  if (receipt.status === 'RUNNING' && publication) {
    try {
      await verifyInputBasis(receipt.inputBasis);
      previousPackages = new Map();
      for (const { hap } of publication.publications)
        if (!previousPackages.has(hap)) previousPackages.set(hap, await bundleState(hap, true));
    } catch (error) {
      receipt.status = 'INPUT_INVALID';
      receipt.error = error.message;
    }
  }
  if (receipt.status === 'RUNNING') {
    const stage = await execute('build', info.tools.hvigorw.path, args, 30 * 60_000);
    receipt.status = stage.status === 'SUCCEEDED' ? 'BUILD_SUCCEEDED' : 'BUILD_FAILED';
  }
  if (receipt.status === 'BUILD_SUCCEEDED') {
    try {
      if (receipt.inputBasis) await verifyInputBasis(receipt.inputBasis);
    } catch (error) { receipt.status = 'INPUT_CHANGED'; receipt.error = error.message; }
  }
  if (receipt.status === 'BUILD_SUCCEEDED' && artifactFiles !== undefined) {
    try {
      receipt.artifacts = await Promise.all(artifactFiles.map(async file => ({ file: await realpath(path.resolve(file)), hash: sha256(await readFile(file)) })));
    } catch (error) { receipt.status = 'ARTIFACT_UNAVAILABLE'; receipt.error = error.message; }
  }
  if (receipt.status === 'BUILD_SUCCEEDED' && publication) {
    try {
      receipt.kmp = await kmpTools.verifyKmpPackages(publication, receipt.artifacts, previousPackages);
    } catch (error) {
      receipt.kmp = { ...publication, status: 'CHECK_FAILED', message: error.message };
    }
  }
  if (receipt.status === 'BUILD_SUCCEEDED') {
    try {
      if (bundle) {
        for (const [hap, prior] of priorHaps) {
          if (JSON.stringify(await bundleState(hap)) === JSON.stringify(prior)) throw new Error(`Hvigor 未生成声明的 HAP：${hap}`);
        }
        const packaged = await verifyPackagedRnBundles(bundle.outputs, produced, receipt.artifacts);
        receipt.rnBundle = { status: 'VERIFIED', basis: 'BUILD_AND_HAP', inputs: bundle.inputs, packaged };
      } else {
        const hint = await inspectRnBundle(cwd);
        if (hint) receipt.rnBundle = hint;
      }
    } catch (error) { receipt.rnBundle = { status: 'CHECK_FAILED', message: `RN bundle 核对失败：${error.message}` }; }
  }
  receipt.completedAt = new Date().toISOString();
  await save();
  return receipt;
}
