import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { resolveSdkRoot } from '../../shared/platform/sdk-layout.mjs';
import { resolveDevEcoHome, readProductInfo, discoverDevEcoTools } from '../../shared/platform/deveco-home.mjs';
import { inspectDevEcoCompatibility } from '../../shared/platform/deveco-version.mjs';
import { runProcess, prependPath, processDiagnostics } from '../../shared/platform/process.mjs';
import { atomicWrite } from '../../shared/io/fs-utils.mjs';
import { parseSdkVersion } from '../../shared/platform/version.mjs';
import { resolveDevEcoTarget } from './deveco.mjs';
import { inspectSdkCompatibility } from './sdk-target.mjs';
import { errorWithCode } from '../../shared/platform/errors.mjs';

async function fixedMacHome(app) {
  try { return (await stat(app)).isDirectory() ? path.join(app, 'Contents') : null; }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; }
}

async function resolveEnvironmentPaths(sdkPath, devecoHomePath, env, platform, macDefaultApp) {
  const sdkInput = sdkPath ?? (env.DEVECO_SDK_HOME?.trim() ? env.DEVECO_SDK_HOME : null);
  let homeInput = devecoHomePath ?? (env.DEVECO_HOME?.trim() ? env.DEVECO_HOME : null);
  if (sdkInput === null && homeInput === null && platform === 'darwin')
    homeInput = await fixedMacHome(macDefaultApp);

  if (typeof sdkInput === 'string' && sdkInput.trim()) {
    const sdk = await resolveSdkRoot(sdkInput);
    const contentsRoot = await resolveDevEcoHome(sdk.root, homeInput, {});
    return { sdk, contentsRoot };
  }
  if (sdkInput === null && homeInput?.trim()) {
    const contentsRoot = await resolveDevEcoHome(null, homeInput);
    const sdk = await resolveSdkRoot(path.join(contentsRoot, 'sdk'));
    return { sdk, contentsRoot };
  }
  throw errorWithCode('请向用户索取 HarmonyOS SDK 路径或 DevEco Studio 安装根目录。'
    + '可通过 --sdk、--deveco-home 或环境变量 DEVECO_SDK_HOME、DEVECO_HOME 指定路径。'
    + '等待用户提供路径或选择停止，不要在本机搜索安装位置。', 'SDK_PATH_REQUIRED', {
    question: '请选择要提供的安装路径，并在自定义回答中填写路径，或停止本次任务。',
    options: ['提供 SDK 路径', '提供 DevEco Studio 安装路径', '停止本次任务'],
  });
}

export async function inspectEnvironment({ sdkPath, devecoHomePath = null, projectPath = null, targetVersion = null, outputPath = null }, {
  platform = process.platform, env = process.env, probe = runProcess, lookupRelease,
  macDefaultApp = path.join(path.sep, 'Applications', 'DevEco-Studio.app'),
} = {}) {
  const { sdk, contentsRoot } = await resolveEnvironmentPaths(sdkPath, devecoHomePath, env, platform, macDefaultApp);
  const productInfo = await readProductInfo(contentsRoot, platform);
  const sdkMetadata = JSON.parse(await readFile(sdk.packagePath, 'utf8'));
  const data = sdkMetadata.data;
  const installedSdk = parseSdkVersion(data);
  const resolution = await resolveDevEcoTarget(targetVersion, installedSdk, contentsRoot, { env, lookupRelease });
  const devecoCompatibility = inspectDevEcoCompatibility(productInfo, resolution.target, contentsRoot, resolution.requiredIde);
  const sdkCompatibility = inspectSdkCompatibility(installedSdk, resolution);
  const paths = { node: process.execPath, ...await discoverDevEcoTools(contentsRoot, productInfo, platform) };
  const cwd = await realpath(path.resolve(projectPath ?? process.cwd()));
  const javaHome = paths.java ? path.dirname(path.dirname(paths.java)) : env.JAVA_HOME;
  const environment = prependPath({ ...env, DEVECO_HOME: contentsRoot, DEVECO_SDK_HOME: sdk.root, ...(javaHome ? { JAVA_HOME: javaHome } : {}) },
    [paths.node, paths.java, paths.ohpm, paths.hvigorw].filter(Boolean).map(file => path.dirname(file)), platform);
  const tools = Object.fromEntries(await Promise.all(['node', 'java', 'ohpm', 'hvigorw'].map(async name => {
    const file = paths[name], args = name === 'node' ? ['--version'] : name === 'java' ? ['-version'] : ['-v'];
    if (!file) return [name, { path: null, status: 'MISSING', args }];
    try {
      const result = await probe(file, args, { cwd, env: environment, platform, timeoutMs: 10_000, detached: platform !== 'win32', terminationGraceMs: 500 });
      return [name, { path: file, args, cwd, status: result.timedOut ? 'TIMED_OUT' : result.exitCode === 0 && !result.error ? 'AVAILABLE' : 'FAILED',
        exitCode: result.exitCode ?? null, version: result.exitCode === 0 && !result.timedOut && !result.error
          ? (result.stdout?.trim() || result.stderr?.trim() || null) : null,
        stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error ?? null, process: processDiagnostics(result) }];
    } catch (error) { return [name, { path: file, args, cwd, status: 'FAILED', version: null, error: error.message }]; }
  })));
  const result = { status: devecoCompatibility.status === 'COMPATIBLE' && sdkCompatibility.status === 'COMPATIBLE'
      && Object.values(tools).every(t => t.status === 'AVAILABLE') ? 'COMPLETE' : 'INCOMPLETE',
    contentsRoot, sdkRoot: sdk.root, sdkDefaultRoot: sdk.defaultRoot, sdkPackagePath: sdk.packagePath,
    sdkMetadata, productInfo, devecoCompatibility, sdkCompatibility, tools,
    targetResolution: resolution.targetResolution,
    processEnvironment: { JAVA_HOME: javaHome ?? null, DEVECO_HOME: contentsRoot, DEVECO_SDK_HOME: sdk.root,
      prependPath: [...new Set([paths.node, paths.java, paths.ohpm, paths.hvigorw].filter(Boolean).map(file => path.dirname(file)))] },
    optionalTools: { emulator: paths.emulator } };
  if (outputPath !== null) await atomicWrite(path.resolve(outputPath), JSON.stringify({ ok: true, result }, null, 2) + '\n');
  return result;
}
