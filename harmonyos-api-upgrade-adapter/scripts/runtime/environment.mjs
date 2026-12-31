import { mkdir, readFile, writeFile, realpath, rm } from 'node:fs/promises';
import { openSync, writeSync, closeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { runProcess } from '../shared/platform/process.mjs';
import { sha256, atomicWrite } from '../shared/io/fs-utils.mjs';
import { relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { requireValue } from './contracts.mjs';
import { readJson } from './io.mjs';
import { requireCommandSuccess } from './install.mjs';
import { environmentProfile, binaryOnlyPackages } from './environment-profile.mjs';

const helper = fileURLToPath(new URL('./python/environment.py', import.meta.url));
const success = r => r.exitCode === 0 && !r.error && !r.signal && !r.timedOut;
const supported = r => Array.isArray(r?.version) && r.version[0] === 3 && [12, 13].includes(r.version[1]);
const normalize = name => name.toLowerCase().replaceAll(/[-_.]+/g, '-');

export function userEnvironmentPaths({ home = os.homedir(), platform = process.platform, arch = process.arch, lockSha256 } = {}) {
  const root = path.join(home, '.harmonyos-api-upgrade-adapter', 'runtime');
  const directory = path.join(root, 'environments', `${platform}-${arch}-${lockSha256}`);
  return { root, directory, ready: path.join(directory, 'ready.json'), lock: path.join(directory, '.install-lock'),
    cache: path.join(root, 'cache'), pythonStore: path.join(root, 'python') };
}

function requirements(bytes) {
  const result = new Map();
  for (const line of bytes.toString('utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'))) {
    const match = /^([A-Za-z0-9_.-]+)==([A-Za-z0-9_.+!-]+)$/.exec(line);
    requireValue(match && !result.has(normalize(match[1])), '依赖锁文件须使用不重复的精确版本');
    result.set(normalize(match[1]), match[2]);
  }
  requireValue(result.size > 0, '依赖锁文件不能为空');
  return result;
}

// Default is read-only/offline. A missing environment requires separate download consent.
export async function ensureEnvironment({ install = false, prerequisites = false, downloadConsent, python, uv } = {}, {
  home = os.homedir(), platform = process.platform, arch = process.arch, env = process.env,
  invoke = runProcess, requirementsFile, projectRoot = process.cwd(), onOutput = () => {},
} = {}) {
  const profile = requirementsFile ? { id: 'custom', requirementsFile } : environmentProfile(platform, arch);
  if (!profile) return { status: 'BLOCKED', canVerify: false, code: 'UNSUPPORTED_PLATFORM',
    reason: `未提供 ${platform}/${arch} 的依赖组合；支持 macOS x64/arm64 和 Windows x64，不下载或猜用其他平台版本`,
    root: path.join(home, '.harmonyos-api-upgrade-adapter', 'runtime') };
  requirementsFile = profile.requirementsFile;
  const bytes = await readFile(requirementsFile), pins = requirements(bytes), hash = sha256(bytes);
  const binaries = binaryOnlyPackages(pins.keys());
  const compatible = r => supported(r) && r.platform === platform && r.arch === arch;
  const paths = userEnvironmentPaths({ home, platform, arch, lockSha256: hash });
  let receipt = null, lastProblem = '用户目录尚无匹配的运行环境';
  const baseEnv = { ...env, PIP_CACHE_DIR: path.join(paths.cache, 'pip'), UV_CACHE_DIR: path.join(paths.cache, 'uv'),
    UV_HTTP_TIMEOUT: '30', UV_HTTP_RETRIES: '1', PYTHONNOUSERSITE: '1' };
  for (const name of ['PIP_TARGET', 'PIP_PREFIX', 'PIP_USER', 'UV_PROJECT', 'UV_WORKING_DIR', 'VIRTUAL_ENV']) delete baseEnv[name];
  const probe = async (executable, command, fresh = false) => {
    const timeoutMs = fresh ? 180_000 : 30_000;
    const startedAt = new Date().toISOString();
    const r = await invoke(executable, ['-I', '-B', helper, command, ...(command === 'verify' ? [requirementsFile] : [])],
      { cwd: path.dirname(helper), env: baseEnv, timeoutMs, detached: fresh });
    if (fresh) {
      receipt.probes.push({ phase: command, timeoutMs, startedAt, finishedAt: new Date().toISOString(),
        exitCode: r.exitCode, errorCode: r.errorCode, timedOut: !!r.timedOut });
      if (r.errorCode === 'PROCESS_TIMEOUT' && r.events?.some(event => event.type === 'close') &&
          !r.termination?.warning && !r.termination?.error) return null;
    }
    requireCommandSuccess(r, executable);
    return JSON.parse(r.stdout);
  };
  async function existing() {
    try {
      const record = await readJson(paths.ready);
      requireValue(record.lockSha256 === hash && path.isAbsolute(record.venv) &&
        relativePathInside(paths.directory, record.venv)?.startsWith('attempts/') &&
        samePath(record.python, path.join(record.venv, platform === 'win32' ? 'Scripts' : 'bin', platform === 'win32' ? 'python.exe' : 'python')),
      '用户环境记录身份不一致');
      requireValue(relativePathInside(await realpath(paths.directory), await realpath(record.venv)) !== null, '用户环境目录越界');
      const health = await probe(record.python, 'verify');
      const actual = new Map(Object.entries(health.packages ?? {}).map(([k, v]) => [normalize(k), v]));
      requireValue(compatible(health) && samePath(health.prefix, await realpath(record.venv)) &&
        [...pins].every(([name, version]) => actual.get(name) === version), '用户环境依赖不完整或版本不符');
      return { status: 'READY', canVerify: true, profile: profile.id, reused: true, python: record.python, venv: record.venv, lockSha256: hash, root: paths.root, environment: health };
    } catch (error) { lastProblem = error.message; return null; }
  }
  const found = await existing();
  if (found) return found;
  const missing = { canVerify: false, profile: profile.id, root: paths.root, lockSha256: hash, reason: lastProblem };
  if (downloadConsent !== undefined) {
    requireValue(downloadConsent && typeof downloadConsent.approved === 'boolean' &&
      typeof downloadConsent.answer === 'string' && downloadConsent.answer.trim() &&
      typeof downloadConsent.source === 'string' && downloadConsent.source.trim(),
    '下载授权需要 approved 布尔值、真实 answer 和可定位的 source；不能用验证方式选择代替下载同意');
    if (!downloadConsent.approved) return { ...missing, status: 'SKIPPED', downloadConsent,
      warning: '本地 Python/Hypium 环境不可用，且用户未同意下载安装，无法进行前后对比验证。本次跳过设备验证流程，其他已授权流程继续。' };
  }
  async function basePython(command, executable, prefix = []) {
    try {
      const r = await command(executable, [...prefix, '-I', '-B', helper, 'python']);
      if (!success(r)) return;
      const data = JSON.parse(r.stdout);
      if (!compatible(data) || !path.isAbsolute(data.baseExecutable)) return;
      const physical = await realpath(data.baseExecutable);
      const project = await realpath(projectRoot);
      if (!samePath(project, await realpath(home)) && relativePathInside(project, physical) !== null) return;
      return physical;
    } catch (error) { receipt?.commands.push({ executable, error: error.message }); }
  }
  async function findTools(command) {
    const candidates = [...new Set([python, env.RUNTIME_PYTHON, ...(platform === 'win32' ? ['python', 'python3'] : ['python3.13', 'python3.12', 'python3'])].filter(Boolean))]
      .map(executable => ({ executable, prefix: [] }));
    if (platform === 'win32') candidates.push({ executable: 'py', prefix: ['-3.13'] }, { executable: 'py', prefix: ['-3.12'] });
    let base;
    for (const candidate of candidates) { base = await basePython(command, candidate.executable, candidate.prefix); if (base) break; }
    let uvExecutable;
    for (const candidate of [...new Set([uv, path.join(home, '.local', 'bin', platform === 'win32' ? 'uv.exe' : 'uv'), 'uv'].filter(Boolean))]) {
      const r = await command(candidate, ['--version']);
      if (success(r)) { uvExecutable = candidate; break; }
    }
    if (!base && uvExecutable) {
      for (const version of ['3.13', '3.12']) {
        const r = await command(uvExecutable, ['--no-config', 'python', 'find', '--no-project', '--no-python-downloads', version]);
        if (success(r)) base = await basePython(command, r.stdout.trim());
        if (base) break;
      }
    }
    return { base, uvExecutable };
  }
  if (!install && prerequisites) {
    const { base, uvExecutable } = await findTools((executable, args) =>
      invoke(executable, args, { cwd: path.dirname(helper), env: { ...baseEnv, UV_OFFLINE: '1', UV_NO_CACHE: '1' }, timeoutMs: 10_000 }));
    return { ...missing, status: 'MISSING', prerequisites: { python: base ?? null, uv: uvExecutable ?? null,
      needsPythonDownload: !base, missingUvForDownload: !base && !uvExecutable } };
  }
  if (!install) return { ...missing, status: 'MISSING' };
  if (downloadConsent?.approved !== true) return { ...missing, status: 'AWAITING_CONSENT',
    warning: '本地 Python/Hypium 环境不可用；须先取得用户对下载 Python（如需）、Hypium 及依赖并安装到用户目录的明确同意。尚未下载，不进入设备验证流程，其他已授权流程可继续。' };
  await mkdir(paths.directory, { recursive: true });
  try { await mkdir(paths.lock); }
  catch (error) {
    if (error.code === 'EEXIST') return { ...missing, status: 'BLOCKED', reason: '另一进程正在准备用户运行环境；本次不重复下载。确认原进程结束后再检查', lock: paths.lock };
    throw error;
  }
  let attempt;
  try {
    const ready = await existing(); if (ready) return ready;
    attempt = path.join(paths.directory, 'attempts', randomUUID());
    await mkdir(attempt, { recursive: true });
    await writeFile(path.join(attempt, 'requirements-lock.txt'), bytes, { flag: 'wx' });
    receipt = { schemaVersion: 1, startedAt: new Date().toISOString(), lockSha256: hash, profile: profile.id,
      platform, arch, downloadConsent, sourceBuildAllowlist: ['xdevice'], status: 'INSTALLING', commands: [], probes: [] };
    async function command(executable, args, { timeoutMs = 30_000, commandEnv = baseEnv } = {}) {
      const id = String(receipt.commands.length), out = path.join(attempt, id + '.stdout.log'), err = path.join(attempt, id + '.stderr.log');
      const stdout = openSync(out, 'wx'), stderr = openSync(err, 'wx');
      let r;
      try { r = await invoke(executable, args, { cwd: paths.root, env: commandEnv, timeoutMs, idleTimeoutMs: 60_000, detached: true,
        onOutput(chunk, stream) { writeSync(stream === 'stdout' ? stdout : stderr, chunk); onOutput(chunk, stream); } }); }
      finally { closeSync(stdout); closeSync(stderr); }
      // Test doubles and tools without streaming still retain their complete output.
      if (r.stdout && !(await readFile(out)).length) await writeFile(out, r.stdout);
      if (r.stderr && !(await readFile(err)).length) await writeFile(err, r.stderr);
      receipt.commands.push({ executable, args, ...r, stdout: out, stderr: err });
      await atomicWrite(path.join(attempt, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
      return r;
    }
    const { base: localBase, uvExecutable } = await findTools(command);
    let base = localBase;
    if (!base && uvExecutable) {
      const managedEnv = { ...baseEnv, UV_PYTHON_INSTALL_DIR: paths.pythonStore };
      const r = await command(uvExecutable, ['--no-config', 'python', 'install', '3.13', '--no-bin', '--no-registry'],
        { timeoutMs: 300_000, commandEnv: managedEnv });
      requireCommandSuccess(r, '下载用户级 Python');
      const located = await command(uvExecutable, ['--no-config', 'python', 'find', '--no-project', '--no-python-downloads', '3.13'], { commandEnv: managedEnv });
      requireCommandSuccess(located, '查找用户级 Python'); base = await basePython(command, located.stdout.trim());
    }
    requireValue(base, '未找到独立于项目且平台/架构匹配的 Python 3.12/3.13；自动下载 Python 需要本机已有 uv，请先安装 uv 后重试');
    const venv = path.join(attempt, 'venv'), interpreter = path.join(venv, platform === 'win32' ? 'Scripts' : 'bin', platform === 'win32' ? 'python.exe' : 'python');
    requireCommandSuccess(await command(uvExecutable || base, uvExecutable
      ? ['--no-config', 'venv', '--no-project', '--no-python-downloads', '--python', base, venv]
      : ['-I', '-B', '-m', 'venv', venv], { timeoutMs: 60_000 }), '创建用户级虚拟环境');
    const lock = path.join(attempt, 'requirements-lock.txt');
    const installed = await command(uvExecutable || interpreter, uvExecutable
      ? ['--no-config', 'pip', 'install', '--python', interpreter, '--only-binary', binaries, '--strict', '-r', lock]
      : ['-I', '-B', '-m', 'pip', '--isolated', 'install', '--disable-pip-version-check', '--cache-dir', path.join(paths.cache, 'pip'),
        '--timeout', '30', '--retries', '1', '--only-binary=' + binaries, '-r', lock], { timeoutMs: 300_000 });
    requireCommandSuccess(installed, '安装平台依赖（原生依赖使用wheel，仅xdevice允许纯Python打包，不自动更换版本）');
    requireCommandSuccess(await command(uvExecutable || interpreter, uvExecutable
      ? ['--no-config', 'pip', 'check', '--python', interpreter]
      : ['-I', '-B', '-m', 'pip', 'check']), '检查完整依赖约束');
    // Publish only after an offline full-version/import check; never relocate a venv.
    const physicalVenv = await realpath(venv);
    const physicalInterpreter = await realpath(interpreter);
    let health = await probe(interpreter, 'verify', true);
    if (!health) {
      requireValue(samePath(physicalVenv, await realpath(venv)) && samePath(physicalInterpreter, await realpath(interpreter))
        && sha256(await readFile(lock)) === hash && sha256(await readFile(requirementsFile)) === hash,
        '首次校验超时后环境或依赖锁已变化，停止复核');
      health = await probe(interpreter, 'verify', true);
      requireValue(health, 'PROCESS_TIMEOUT：同一环境两次校验超时，停止复核');
    }
    const actual = new Map(Object.entries(health.packages ?? {}).map(([k, v]) => [normalize(k), v]));
    requireValue(compatible(health) && samePath(health.prefix, await realpath(venv)) && [...pins].every(([k, v]) => actual.get(k) === v), '安装后平台、架构或依赖校验失败');
    receipt.status = 'READY'; receipt.finishedAt = new Date().toISOString();
    await atomicWrite(path.join(attempt, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
    await atomicWrite(paths.ready, JSON.stringify({ schemaVersion: 1, python: interpreter, venv, lockSha256: hash, receipt: path.join(attempt, 'receipt.json') }, null, 2) + '\n');
    return { status: 'READY', canVerify: true, profile: profile.id, reused: false, python: interpreter, venv, lockSha256: hash, root: paths.root, receipt: path.join(attempt, 'receipt.json'), environment: health };
  } catch (error) {
    if (receipt) { receipt.status = 'BLOCKED'; receipt.reason = error.message; receipt.finishedAt = new Date().toISOString();
      await atomicWrite(path.join(attempt, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n'); }
    return { ...missing, status: 'BLOCKED', reason: error.message, ...(attempt ? { receipt: path.join(attempt, 'receipt.json') } : {}) };
  } finally { await rm(paths.lock, { recursive: true }); }
}
