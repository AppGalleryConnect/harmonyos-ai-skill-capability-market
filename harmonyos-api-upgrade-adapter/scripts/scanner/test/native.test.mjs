import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, realpath, utimes, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ensureNativeBuild, verifyNativeContexts } from '../native/native.mjs';

async function nativeProject(t, names = ['native']) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'native-gaps-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const modules = names.map(name => ({ name, root: path.join(root, name), target: 'default', hasNativeConfig: true }));
  for (const module of modules) await mkdir(module.root);
  const project = { root, product: { name: 'default' }, modules };
  const toolchain = { ohpm: path.join(root, 'ohpm'), hvigorw: path.join(root, 'hvigorw'), sdkRoot: path.join(root, 'sdk') };
  return { project, toolchain };
}

async function nativeFixture(t, names) {
  const { project, toolchain } = await nativeProject(t, names);
  const { modules } = project;
  const ninja = m => path.join(m.root, '.cxx', 'default', 'default', 'debug', 'arm64-v8a', 'build.ninja');
  for (const m of modules) await mkdir(path.dirname(ninja(m)), { recursive: true });
  return { project, toolchain, ninja, modules };
}

test('native preparation isolates known failures and keeps verifying successfully built siblings', async t => {
  const { project, toolchain, ninja, modules } = await nativeFixture(t, ['install', 'compile', 'ready', 'rebuilt']);
  await writeFile(ninja(modules[2]), 'rule existing');
  const calls = [], failures = [];
  const records = await ensureNativeBuild({ project, toolchain, onFailure: failure => failures.push(failure),
    runCommand: async (command, args) => {
      calls.push(args.find(arg => arg.startsWith('module=')) ?? 'install');
      if (calls.length === 1) return { code: 1, stderr: 'install failed' };
      if (args.includes('module=compile@default')) return { code: 1, stderr: 'build failed' };
      if (command === toolchain.hvigorw) await writeFile(ninja(modules[3]), 'rule rebuilt');
      return { code: 0 };
    } });
  assert.deepEqual(calls, ['install', 'install', 'module=compile@default', 'install', 'module=rebuilt@default']);
  assert.deepEqual(failures.map(f => [f.module, f.failureReason, f.contextReason]), [
    ['install', 'OHPM_INSTALL_FAILED', 'NINJA_NOT_FOUND'], ['compile', 'NATIVE_BUILD_FAILED', 'NINJA_NOT_FOUND'],
  ]);
  assert.equal(failures[1].details.stderr, 'build failed');
  assert.deepEqual(records.map(r => [r.module, r.rebuilt]), [['ready', false], ['rebuilt', true]]);
  await verifyNativeContexts({ project, toolchain, records });
  await writeFile(ninja(modules[2]), 'rule changed');
  await assert.rejects(verifyNativeContexts({ project, toolchain, records }), { code: 'NATIVE_CONTEXT_CHANGED' });
});

test('native-build off never runs commands and distinguishes missing, stale and unresolved contexts', async t => {
  const { project, toolchain, ninja, modules } = await nativeFixture(t, ['missing', 'input', 'cache', 'older', 'ambiguous']);
  const [, input, cache, older, ambiguous] = modules;
  await writeFile(ninja(input), 'build build.ninja: RERUN_CMAKE missing.cmake\n');
  for (const m of [cache, older, ambiguous]) {
    await writeFile(ninja(m), 'rule existing');
    await utimes(ninja(m), 100, 100);
  }
  await writeFile(path.join(path.dirname(ninja(cache)), 'CMakeCache.txt'), 'test');
  await writeFile(path.join(older.root, 'CMakeLists.txt'), 'project(test)');
  await writeFile(path.join(ambiguous.root, '.cxx', 'build.ninja'), 'rule other');
  const failures = [];
  const records = await ensureNativeBuild({ project, toolchain, mode: 'off', onFailure: f => failures.push(f),
    runCommand: () => assert.fail('no install or build allowed') });
  assert.deepEqual(records, []);
  assert.deepEqual(failures.map(f => f.contextReason ?? f.failureReason),
    ['NINJA_NOT_FOUND', 'CONFIG_INPUT_MISSING', 'CMAKE_CACHE_NEWER', 'NINJA_OUTDATED', 'NATIVE_CONTEXT_UNRESOLVED']);
  assert.equal(path.basename(failures[1].missingInputs[0]), 'missing.cmake');
  assert.equal(path.basename(failures[3].outdatedInputs[0]), 'CMakeLists.txt');
});

test('native failure isolation never swallows configuration changes or unexpected exceptions', async t => {
  const { project, toolchain, modules } = await nativeFixture(t, ['plugin']);
  const file = path.join(modules[0].root, 'CMakeLists.txt');
  await writeFile(file, 'project(before)');
  const options = { project, toolchain, onFailure: () => assert.fail('integrity errors must stop publication') };
  await assert.rejects(ensureNativeBuild({ ...options, runCommand: async () => {
    await writeFile(file, 'project(after)');
    return { code: 1 };
  } }), { code: 'NATIVE_CONTEXT_CHANGED' });
  await assert.rejects(ensureNativeBuild({ ...options, runCommand: () => { throw new Error('unexpected'); } }), /unexpected/);
});

test('only the backend-selected Ninja gates scanning and ordinary source edits do not stale it', async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'native-selected-context-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = path.join(root, 'native'), now = Date.now() / 1000;
  const ninja = mode => path.join(moduleRoot, '.cxx', 'default', 'default', mode, 'arm64-v8a', 'build.ninja');
  for (const mode of ['debug', 'release']) {
    await mkdir(path.dirname(ninja(mode)), { recursive: true });
    await writeFile(ninja(mode), 'rule cc\n');
    await utimes(ninja(mode), now + (mode === 'debug' ? 10 : -10), now + (mode === 'debug' ? 10 : -10));
  }
  const cmake = path.join(moduleRoot, 'CMakeLists.txt'), source = path.join(moduleRoot, 'main.cpp');
  await writeFile(cmake, 'project(test)'); await utimes(cmake, now, now);
  await writeFile(source, 'int value = 1;'); await utimes(source, now + 20, now + 20);
  const records = await ensureNativeBuild({
    project: { root, product: { name: 'default' }, modules: [{name:'native', root:moduleRoot, target:'default', hasNativeConfig:true}] },
    toolchain: { nativeContextSelection: { strategy: 'FIRST_NINJA_DFS', source: 'test backend' } }, mode: 'off',
  });
  assert.equal(records[0].selectedNinja, ninja('debug'));
  assert.deepEqual(records[0].unusedNinjaFiles, [ninja('release')]);
  assert.equal(records[0].buildMode, 'debug');
  assert.equal(records[0].abi, 'arm64-v8a');
  assert.equal(records[0].rebuilt, false);
});

for (const [name, installed] of [
  ['runs compileNative with the selected module target when ninja is missing', true],
  ['installs dependencies with ohpm before a native rebuild', false],
]) {
  test(name, async t => {
    const { project, toolchain } = await nativeProject(t);
    const dependencies = path.join(project.root, 'oh_modules');
    if (installed) await mkdir(dependencies);
    const calls = [];
    const records = await ensureNativeBuild({
      project, toolchain,
      runCommand: async (command, args, cwd, environment, timeoutMs) => {
        calls.push({ command, args, cwd, timeoutMs });
        if (command === toolchain.ohpm) {
          await mkdir(dependencies, { recursive: true });
          return { code: 0, stdout: 'installed', stderr: '' };
        }
        const build = path.join(project.modules[0].root, '.cxx', 'default', 'arm64-v8a');
        await mkdir(build, { recursive: true });
        await writeFile(path.join(build, 'build.ninja'), 'rule cc\n');
        return { code: 0, stdout: '', stderr: '' };
      },
    });
    assert.deepEqual(calls.map(call => call.command), [toolchain.ohpm, toolchain.hvigorw]);
    assert.deepEqual(calls[0].args, ['install']);
    assert.equal(calls[0].cwd, project.root);
    assert.ok(calls[0].timeoutMs >= 60_000);
    assert.ok(calls[1].args.includes('module=native@default'));
    assert.ok(calls[1].args.includes('compileNative'));
    assert.equal(records.length, 1);
    assert.equal(records[0].rebuilt, true);
  });
}

test('reports a capability error when a native rebuild needs missing Hvigor', async t => {
  const { project, toolchain } = await nativeProject(t);
  await mkdir(path.join(project.root, 'oh_modules'));
  await assert.rejects(ensureNativeBuild({
    project, toolchain: { hvigorw: null, sdkRoot: toolchain.sdkRoot },
  }), { code: 'NATIVE_BUILD_TOOL_UNAVAILABLE' });
});

test('reports OHPM_INSTALL_FAILED when dependency installation fails', async t => {
  const { project, toolchain } = await nativeProject(t);
  await mkdir(path.join(project.root, 'oh_modules'));
  const calls = [], completeLog = 'dependency failure\n'.repeat(1000);
  await assert.rejects(ensureNativeBuild({
    project, toolchain,
    runCommand: async (command, args) => { calls.push(args); return { code: 1, stdout: completeLog, stderr: 'install failed' }; },
  }), error => {
    assert.equal(error.code, 'OHPM_INSTALL_FAILED');
    assert.match(error.message, /ohpm install failed for native module native/);
    assert.equal(error.details.stderr, 'install failed');
    assert.equal(error.details.stdout, completeLog);
    return true;
  });
  assert.deepEqual(calls, [['install']]);
});

test('reports OHPM_UNAVAILABLE when dependencies are missing without ohpm', async t => {
  const { project, toolchain } = await nativeProject(t);
  await assert.rejects(ensureNativeBuild({
    project, toolchain: { ...toolchain, ohpm: null },
  }), { code: 'OHPM_UNAVAILABLE' });
});
