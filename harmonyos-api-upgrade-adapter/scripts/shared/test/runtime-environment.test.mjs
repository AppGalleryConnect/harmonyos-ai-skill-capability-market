import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, realpath, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { ensureEnvironment, userEnvironmentPaths } from '../../runtime/environment.mjs';
import { preflight } from '../../runtime/preflight.mjs';
import { runProcess } from '../platform/process.mjs';
import { fileURLToPath } from 'node:url';
import { fixture as runtimePlan, caseSnapshot } from './fixtures/runtime/plan.mjs';
import { caseFile, CASE_FORMAT } from '../../runtime/runs.mjs';
import { environmentProfile, binaryOnlyPackages } from '../../runtime/environment-profile.mjs';
import { sha256 } from '../io/fs-utils.mjs';

const approvedDownload = { approved: true, answer: '同意下载 Python/Hypium 及依赖到用户目录', source: 'test:explicit-download-answer' };

async function fixture(t, platform = process.platform) {
  const directory = await realpath(await mkdtemp(path.join(os.tmpdir(), 'runtime 用户环境 ')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = path.join(directory, 'home 中文'), projectRoot = path.join(directory, 'old project');
  const base = path.join(home, 'python', 'python'), lock = path.join(directory, 'requirements.txt');
  await mkdir(path.dirname(base), { recursive: true }); await writeFile(base, 'fake base'); await mkdir(projectRoot);
  await writeFile(lock, 'hypium==6.1.0.210\nPillow==13.0.0\n');
  const calls = [], state = { broken: false, failInstall: false, noBase: false, noUv: false };
  let installedPython;
  const invoke = async (executable, args, options) => {
    calls.push({ executable, args, options });
    const done = stdout => ({ exitCode: 0, stdout, stderr: '' });
    if (args.includes('--version')) return state.noUv ? { exitCode: 1, stderr: 'uv not found' } : done('uv 0.10.12');
    if (args.includes('find')) return state.noBase ? { exitCode: 1, stderr: 'python not found' } : done(base);
    if (args.includes('python') && args.includes('install')) { state.noBase = false; return done('downloaded python'); }
    if (args.includes('environment.py') || args.some(a => path.basename(a) === 'environment.py')) {
      if (args.includes('verify')) {
        if (state.broken || executable !== installedPython) return { exitCode: 2, stderr: 'dependency missing' };
        const packages = Object.fromEntries((await readFile(lock, 'utf8')).trim().split('\n').map(l => l.split('==')));
        return done(JSON.stringify({ version: [3, 13, 12], platform, arch: state.reportArch ?? process.arch,
          prefix: path.dirname(path.dirname(executable)), baseExecutable: base, packages }));
      }
      return state.noBase ? { exitCode: 1, stderr: 'python not found' } : done(JSON.stringify({ version: [3, 13, 12], platform,
        arch: state.reportArch ?? process.arch, baseExecutable: base }));
    }
    if (args.includes('venv')) {
      const venv = args.at(-1), bin = path.join(venv, platform === 'win32' ? 'Scripts' : 'bin');
      await mkdir(bin, { recursive: true }); installedPython = path.join(bin, platform === 'win32' ? 'python.exe' : 'python');
      await writeFile(installedPython, 'fake virtual interpreter'); return done('created venv');
    }
    if (args.includes('install')) {
      if (state.beforeInstall) await state.beforeInstall();
      if (state.failInstall) return { exitCode: 1, stderr: 'No binary wheel available' };
      state.broken = false; await mkdir(options.env.UV_CACHE_DIR, { recursive: true });
      await writeFile(path.join(options.env.UV_CACHE_DIR, 'download-cache'), 'cached wheel');
      options.onOutput?.('installed packages\n', 'stdout'); return done('installed packages\n');
    }
    if (args.includes('check')) return state.failCheck ? { exitCode: 1, stderr: 'paramiko requires cryptography' } : done('All packages are compatible');
    if (args.includes('targets')) return done('DEVICE');
    if (args.includes('get')) return done('26');
    if (args.includes('environment')) return done('{"hypium":"6.1.0.210"}');
    throw new Error('Unexpected invocation: ' + args.join(' '));
  };
  const options = { home, platform, requirementsFile: lock, projectRoot, env: {}, invoke };
  return { directory, home, projectRoot, base, lock, calls, state, options };
}

test('检查缺失环境不创建目录、不下载；首次安装进用户目录，删除项目后跨项目离线复用', async t => {
  const f = await fixture(t);
  assert.equal((await ensureEnvironment({}, f.options)).status, 'MISSING'); assert.equal(f.calls.length, 0);
  assert.deepEqual(await readdir(f.home), ['python']);
  const created = await ensureEnvironment({ install: true, downloadConsent: approvedDownload, python: f.base }, f.options);
  assert.equal(created.status, 'READY'); assert.equal(created.reused, false);
  assert.ok(path.relative(f.home, created.venv).startsWith('.harmonyos-api-upgrade-adapter'));
  assert.ok(f.calls.some(c => c.args.includes('--only-binary') && c.options.timeoutMs === 300_000));
  const install = f.calls.find(c => c.args.includes('--only-binary'));
  assert.ok(path.relative(f.home, install.options.env.UV_CACHE_DIR).startsWith('.harmonyos-api-upgrade-adapter'));
  await rm(f.projectRoot, { recursive: true }); const next = path.join(f.directory, 'new project'); await mkdir(next);
  f.calls.length = 0;
  const reused = await ensureEnvironment({ install: true }, { ...f.options, projectRoot: next });
  assert.equal(reused.reused, true); assert.equal(reused.python, created.python);
  assert.equal(f.calls.length, 1); assert.ok(f.calls[0].args.includes('verify'));
  const receipt = JSON.parse(await readFile(created.receipt, 'utf8'));
  assert.match(await readFile(receipt.commands.find(c => c.args.includes('--only-binary')).stdout, 'utf8'), /installed packages/);
});

test('Windows与macOS目录布局均可安装和复用，含空格与中文，不依赖项目路径', async t => {
  for (const platform of ['win32', 'darwin']) {
    const f = await fixture(t, platform), r = await ensureEnvironment({ install: true, downloadConsent: approvedDownload, python: f.base }, f.options);
    assert.equal(r.status, 'READY');
    assert.equal(path.basename(path.dirname(r.python)), platform === 'win32' ? 'Scripts' : 'bin');
    assert.equal(path.basename(r.python), platform === 'win32' ? 'python.exe' : 'python');
    assert.equal((await ensureEnvironment({}, f.options)).python, r.python);
  }
});

test('无Python时下载至用户目录，无uv但有Python时使用pip；两者都缺少时明确阻断', async t => {
  const f = await fixture(t); f.state.noBase = true;
  assert.equal((await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options)).status, 'READY');
  const download = f.calls.find(c => c.args.includes('install') && c.args.includes('python'));
  assert.equal(download.options.env.UV_PYTHON_INSTALL_DIR, path.join(f.home, '.harmonyos-api-upgrade-adapter', 'runtime', 'python'));
  const g = await fixture(t); g.state.noUv = true;
  assert.equal((await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, g.options)).status, 'READY');
  assert.ok(g.calls.some(c => c.args.some(a => a.startsWith('--only-binary=')) && c.args.includes('--retries')));
  const h = await fixture(t); h.state.noUv = true; h.state.noBase = true;
  const blocked = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, h.options);
  assert.equal(blocked.status, 'BLOCKED'); assert.match(blocked.reason, /需要本机已有 uv/);
});

test('失效环境重建失败不覆盖原记录；修复后创建独立环境，锁变化隔离且共享下载缓存', async t => {
  const f = await fixture(t), first = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  assert.equal(first.status, 'READY');
  const paths = userEnvironmentPaths({ home: f.home, lockSha256: first.lockSha256 });
  const original = await readFile(paths.ready, 'utf8'); f.state.broken = true; f.state.failInstall = true;
  assert.equal((await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options)).status, 'BLOCKED');
  assert.equal(await readFile(paths.ready, 'utf8'), original); assert.equal(await readFile(first.python, 'utf8'), 'fake virtual interpreter');
  f.state.failInstall = false; const repaired = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  assert.equal(repaired.status, 'READY'); assert.notEqual(repaired.venv, first.venv);
  await writeFile(f.lock, 'hypium==6.1.0.210\nPillow==13.0.1\n');
  const upgraded = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  assert.equal(upgraded.status, 'READY'); assert.notEqual(upgraded.lockSha256, first.lockSha256);
  assert.ok(f.calls.filter(c => c.args.includes('install')).every(c => c.options.env.UV_CACHE_DIR === path.join(paths.cache, 'uv')));
});

test('并发安装不重复下载；持有锁的进程继续完成，其余返回明确受阻', async t => {
  const f = await fixture(t); let started, release;
  const waiting = new Promise(resolve => { started = resolve; }), gate = new Promise(resolve => { release = resolve; });
  f.state.beforeInstall = async () => { started(); await gate; };
  const first = ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options); await waiting;
  const second = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  assert.equal(second.status, 'BLOCKED'); assert.match(second.reason, /不重复下载/);
  release(); assert.equal((await first).status, 'READY');
  assert.equal(f.calls.filter(c => c.args.includes('--only-binary')).length, 1);
});

test('前后对比预检缺省Python读取用户环境，离线或签名阻断不触发安装', async t => {
  const f = await fixture(t), env = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options); f.calls.length = 0;
  const r = await preflight({ mode: 'COMPARE', hdc: 'hdc', device: { serial: 'DEVICE', api: '26', kind: 'emulator' } }, { invoke: f.options.invoke, environmentOptions: f.options });
  assert.equal(r.status, 'READY'); assert.equal(r.python, env.python); assert.ok(f.calls.every(c => !c.args.includes('install')));
});

test('修改后验证或方式未明确时不自动检查共享环境；显式解释器仍可用于单次验证', async t => {
  const f = await fixture(t), ready = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  const config = { hdc: 'hdc', device: { serial: 'DEVICE', api: '26', kind: 'emulator' } };
  for (const mode of ['AFTER_ONLY', undefined]) {
    f.calls.length = 0;
    const result = await preflight({ ...config, mode }, { invoke: f.options.invoke, environmentOptions: f.options });
    assert.equal(result.status, 'BLOCKED'); assert.match(result.reason, /指定已有 python/);
    assert.equal(result.userEnvironment, undefined);
    assert.equal(f.calls.some(c => c.args.some(a => path.basename(a) === 'environment.py')), false);
    assert.doesNotMatch(result.reason, /download-consent/);
  }
  f.calls.length = 0;
  const single = await preflight({ ...config, mode: 'AFTER_ONLY', python: ready.python }, { invoke: f.options.invoke, environmentOptions: f.options });
  assert.equal(single.status, 'READY'); assert.equal(single.userEnvironment, undefined);
  assert.equal(f.calls.some(c => c.args.some(a => path.basename(a) === 'environment.py')), false);
});

test('CLI语法检查无需共享环境，非对比freeze不会自动查找共享解释器或提示下载', async t => {
  const f = await fixture(t), cli = fileURLToPath(new URL('../../runtime/cli.mjs', import.meta.url));
  const plan = path.join(f.projectRoot, 'plan.json'), script = path.join(f.projectRoot, caseFile('C1', CASE_FORMAT));
  await writeFile(plan, JSON.stringify(runtimePlan()));
  await mkdir(path.dirname(script), { recursive: true }); await writeFile(script, caseSnapshot);
  const env = { ...process.env, HOME: f.home, USERPROFILE: f.home,
    RUNTIME_PYTHON: process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3') };
  const checked = await runProcess(process.execPath, [cli, 'check', f.projectRoot], { env, timeoutMs: 10_000 });
  assert.equal(checked.exitCode, 0, checked.stderr); assert.equal(JSON.parse(checked.stdout).status, 'CHECKED');
  for (const mode of ['AFTER_ONLY', undefined]) {
    const config = path.join(f.directory, 'execution.json'); await writeFile(config, JSON.stringify({ mode }));
    const frozen = await runProcess(process.execPath, [cli, 'freeze', f.projectRoot, config], { env, timeoutMs: 10_000 });
    assert.equal(frozen.exitCode, 1, frozen.stderr); assert.match(frozen.stderr, /指定已有 python/);
    assert.doesNotMatch(frozen.stderr, /download-consent|ENOENT/);
  }
  assert.deepEqual(await readdir(f.home), ['python']);
});

test('用户环境链接越界不继承READY，保留外部环境不修改', async t => {
  const f = await fixture(t), created = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  const outside = path.join(f.directory, 'outside'); await mkdir(outside);
  const alias = path.join(path.dirname(created.venv), 'alias'); await symlink(outside, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const p = userEnvironmentPaths({ home: f.home, lockSha256: created.lockSha256 });
  await writeFile(p.ready, JSON.stringify({ lockSha256: created.lockSha256, venv: alias, python: path.join(alias, process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python') }));
  const before = f.calls.length; const result = await ensureEnvironment({}, f.options);
  assert.equal(result.status, 'MISSING'); assert.match(result.reason, /越界/); assert.equal(f.calls.length, before);
  assert.deepEqual(await readdir(outside), []);
});

test('从用户主目录启动仍可复用基础Python，Python检查脚本实际执行且校验精确版本', async t => {
  const f = await fixture(t);
  const created = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, { ...f.options, projectRoot: f.home });
  assert.equal(created.status, 'READY');
  const helper = fileURLToPath(new URL('../../runtime/python/environment.py', import.meta.url));
  const python = process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const probe = await runProcess(python, ['-I', '-B', helper, 'python'], { timeoutMs: 10_000 });
  assert.equal(probe.exitCode, 0, probe.stderr); assert.ok(path.isAbsolute(JSON.parse(probe.stdout).baseExecutable));
  const script = `import sys,types,runpy,importlib.metadata\nsys.version_info=(3,13,12)\nsys.prefix='virtual'\nsys.base_prefix='base'\nh=types.ModuleType('hypium');h.UiDriver=lambda:None\nsys.modules['hypium']=h;sys.modules['PIL']=types.ModuleType('PIL')\npackage_version=sys.argv[3]\nimportlib.metadata.version=lambda name:'6.1.0.210' if name=='hypium' else package_version\nsys.argv=[sys.argv[1],'verify',sys.argv[2]]\nrunpy.run_path(sys.argv[0],run_name='__main__')\n`;
  const ok = await runProcess(python, ['-I', '-B', '-c', script, helper, f.lock, '13.0.0'], { timeoutMs: 10_000 });
  assert.equal(ok.exitCode, 0, ok.stderr); assert.equal(JSON.parse(ok.stdout).packages.Pillow, '13.0.0');
  const stale = await runProcess(python, ['-I', '-B', '-c', script, helper, f.lock, '12.0.0'], { timeoutMs: 10_000 });
  assert.equal(stale.exitCode, 2); assert.match(stale.stderr, /Pillow.*13\.0\.0.*12\.0\.0/);
});

test('Windows只注册py启动器时仍能复用现有Python，不要求重新下载解释器', async t => {
  const f = await fixture(t, 'win32'); f.state.noUv = true;
  const invoke = async (executable, args, options) => {
    if (args.some(a => path.basename(a) === 'environment.py') && args.includes('python') &&
      !(executable === 'py' && args[0] === '-3.12')) return { exitCode: 1, stderr: 'not on PATH' };
    return f.options.invoke(executable, args, options);
  };
  const r = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, { ...f.options, invoke });
  assert.equal(r.status, 'READY'); assert.ok(f.calls.some(c => c.executable === 'py' && c.args[0] === '-3.12'));
  assert.equal(f.calls.some(c => c.args.includes('install') && c.args.includes('python')), false);
});

test('缺失或失效环境必须另获下载同意；未答复和拒绝均无目录写入或安装调用', async t => {
  for (const platform of ['darwin', 'win32']) {
    const f = await fixture(t, platform);
    const waiting = await ensureEnvironment({ install: true }, f.options);
    assert.equal(waiting.status, 'AWAITING_CONSENT'); assert.equal(waiting.canVerify, false);
    assert.equal(f.calls.length, 0); assert.deepEqual(await readdir(f.home), ['python']);
    const refusal = { approved: false, answer: '不同意下载，跳过验证', source: 'test:download-refusal' };
    const skipped = await ensureEnvironment({ install: true, downloadConsent: refusal }, f.options);
    assert.equal(skipped.status, 'SKIPPED'); assert.equal(skipped.canVerify, false);
    assert.match(skipped.warning, /无法进行前后对比验证.*其他已授权流程继续/);
    assert.equal(f.calls.length, 0); assert.deepEqual(await readdir(f.home), ['python']);
    const ready = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
    assert.equal(ready.status, 'READY'); assert.equal(ready.canVerify, true);
    assert.deepEqual(JSON.parse(await readFile(ready.receipt, 'utf8')).downloadConsent, approvedDownload);
    f.calls.length = 0;
    // Once valid, neither no consent nor a previous download refusal blocks offline reuse.
    assert.equal((await ensureEnvironment({ install: true, downloadConsent: refusal }, f.options)).status, 'READY');
    assert.equal(f.calls.length, 1); assert.ok(f.calls[0].args.includes('verify'));
    f.state.broken = true; f.calls.length = 0;
    assert.equal((await ensureEnvironment({ install: true }, f.options)).status, 'AWAITING_CONSENT');
    assert.equal((await ensureEnvironment({ downloadConsent: refusal }, f.options)).status, 'SKIPPED');
    assert.ok(f.calls.every(c => c.args.includes('verify')));
    const p = userEnvironmentPaths({ home: f.home, platform, lockSha256: ready.lockSha256 });
    assert.equal((await readdir(path.join(p.directory, 'attempts'))).length, 1);
  }
});

test('下载授权不接受验证方式选择、字符串布尔值或无答复来源；本地检查不能触发安装', async t => {
  const f = await fixture(t);
  for (const downloadConsent of [true, { approved: 'true', answer: '同意', source: 'test' },
    { approved: true, answer: ' ', source: 'test' }, { approved: true, answer: '同意' },
    { mode: 'COMPARE', answer: '选择前后对比', source: 'test' }]) {
    await assert.rejects(ensureEnvironment({ install: true, downloadConsent }, f.options), /下载授权需要/);
  }
  assert.equal((await ensureEnvironment({ downloadConsent: approvedDownload }, f.options)).status, 'MISSING');
  assert.equal(f.calls.length, 0); assert.deepEqual(await readdir(f.home), ['python']);
});

test('CLI未获下载同意返回非零和警告，拒绝时可归档SKIPPED回执，不创建用户环境', async t => {
  const f = await fixture(t), cli = fileURLToPath(new URL('../../runtime/cli.mjs', import.meta.url));
  const env = { ...process.env, HOME: f.home, USERPROFILE: f.home };
  const pending = await runProcess(process.execPath, [cli, 'environment', '--install'], { env, timeoutMs: 10_000 });
  assert.equal(pending.exitCode, 2, pending.stderr);
  assert.equal(JSON.parse(pending.stdout).status, 'AWAITING_CONSENT'); assert.match(pending.stderr, /警告/);
  const answer = path.join(f.directory, 'refusal.json'), receipt = path.join(f.projectRoot, 'environment.json');
  await writeFile(answer, JSON.stringify({ approved: false, answer: '不下载', source: 'test:cli-refusal' }));
  const declined = await runProcess(process.execPath, [cli, 'environment', '--download-consent', answer, '--output', receipt], { env, timeoutMs: 10_000 });
  assert.equal(declined.exitCode, 2, declined.stderr);
  const result = JSON.parse(await readFile(receipt, 'utf8'));
  assert.equal(result.status, 'SKIPPED'); assert.equal(result.canVerify, false);
  assert.equal(result.root, userEnvironmentPaths({ home: f.home }).root);
  assert.match(declined.stderr, /无法进行前后对比验证/);
  assert.deepEqual(await readdir(f.home), ['python']);
});

test('Intel Mac选择独立完整锁，Apple Silicon和Windows保留自己的组合；未知平台不下载', async t => {
  const f = await fixture(t), configurations = [['darwin', 'x64', '48.0.1'], ['darwin', 'arm64', '50.0.2'], ['win32', 'x64', '50.0.2']];
  let names;
  for (const [platform, arch, crypto] of configurations) {
    const profile = environmentProfile(platform, arch), bytes = await readFile(profile.requirementsFile);
    const pins = new Map(bytes.toString().split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.split('==')));
    assert.equal(pins.get('cryptography'), crypto); assert.equal(pins.get('hypium'), '6.1.0.210');
    assert.equal(pins.get('paramiko'), '5.1.0');
    const currentNames = [...pins.keys()].sort();
    if (names) assert.deepEqual(currentNames, names); else names = currentNames;
    const result = await ensureEnvironment({}, { home: f.home, platform, arch, invoke: f.options.invoke });
    assert.equal(result.status, 'MISSING'); assert.equal(result.profile, `${platform}-${arch}`);
    assert.equal(result.lockSha256, sha256(bytes));
    const binaries = binaryOnlyPackages(pins.keys()).split(',');
    assert.ok(binaries.includes('cryptography')); assert.ok(binaries.includes('numpy'));
    assert.equal(binaries.includes('xdevice'), false); assert.equal(binaries.length, pins.size - 1);
  }
  const unsupported = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, { home: f.home, platform: 'win32', arch: 'arm64', invoke: f.options.invoke });
  assert.equal(unsupported.code, 'UNSUPPORTED_PLATFORM'); assert.equal(unsupported.canVerify, false);
  assert.equal(f.calls.length, 0); assert.deepEqual(await readdir(f.home), ['python']);
});

test('基础Python和现有环境的架构均须匹配；依赖检查失败不发布READY或覆盖旧记录', async t => {
  const f = await fixture(t); f.state.noUv = true; f.state.reportArch = process.arch === 'x64' ? 'arm64' : 'x64';
  const blocked = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, f.options);
  assert.equal(blocked.status, 'BLOCKED'); assert.match(blocked.reason, /平台\/架构匹配/);
  assert.equal(f.calls.some(c => c.args.includes('venv')), false);
  const g = await fixture(t), ready = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, g.options);
  const p = userEnvironmentPaths({ home: g.home, lockSha256: ready.lockSha256 }), original = await readFile(p.ready, 'utf8');
  g.state.reportArch = process.arch === 'x64' ? 'arm64' : 'x64';
  assert.equal((await ensureEnvironment({}, g.options)).status, 'MISSING');
  g.state.reportArch = process.arch; g.state.broken = true; g.state.failCheck = true;
  const failed = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, g.options);
  assert.equal(failed.status, 'BLOCKED'); assert.match(failed.reason, /检查完整依赖约束/);
  assert.equal(await readFile(p.ready, 'utf8'), original);
});

test('离线前置检查识别 Python 与 uv 缺口，不触发安装', async t => {
  const f = await fixture(t);
  f.state.noBase = f.state.noUv = true;
  const result = await ensureEnvironment({ prerequisites: true }, f.options);
  assert.equal(result.prerequisites.missingUvForDownload, true);
  assert.ok(f.calls.every(c => !c.args.includes('install') && c.options.env.UV_OFFLINE === '1'));
  assert.deepEqual(await readdir(f.home), ['python']);
});

test('新环境首次校验独立预算，超时仅复核已退出的同一解释器一次', async t => {
  for (const failures of [0, 1, 2]) {
    const f = await fixture(t);
    const probes = [];
    const invoke = async (exe, args, options) => {
      if (args.includes('verify')) {
        probes.push({ exe, timeout: options.timeoutMs });
        if (probes.length <= failures) return { timedOut: true, errorCode: 'PROCESS_TIMEOUT', events: [{ type: 'close' }] };
        if (options.timeoutMs < 36_000) throw new Error('冷启动时间不足');
      }
      return f.options.invoke(exe, args, options);
    };
    const result = await ensureEnvironment({ install: true, downloadConsent: approvedDownload }, { ...f.options, invoke });
    assert.equal(result.status, failures === 2 ? 'BLOCKED' : 'READY');
    assert.equal(probes.length, failures ? 2 : 1);
    assert.ok(probes.every(p => p.timeout === 180_000 && p.exe === probes[0].exe));
    assert.equal(f.calls.filter(c => c.args.includes('venv')).length, 1);
    assert.equal(JSON.parse(await readFile(result.receipt)).probes.length, probes.length);
    if (!failures) {
      await ensureEnvironment({}, f.options);
      assert.equal(f.calls.at(-1).options.timeoutMs, 30_000);
    }
  }
});
