import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { runBuild } from '../../toolchain/build.mjs';
import { readVerification } from '../platform/task-view.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { hap } from './fixtures/runtime/hap.mjs';

function library(machine, payload) {
  const bytes = Buffer.alloc(64);
  bytes.set([127, 69, 76, 70, 2, 1, 1]);
  bytes.writeUInt16LE(3, 16);
  bytes.writeUInt16LE(machine, 18);
  bytes[32] = payload;
  return bytes;
}

async function fixture(t, mode = '') {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), '构建 Kotlin &-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'harmonyApp'), module = path.join(root, 'composeApp');
  const put = async (file, bytes) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
    return file;
  };
  const wrapper = await put(path.join(root, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), 'wrapper');
  const source = await put(path.join(module, 'src', 'ohosArm64Main', 'Check.kt'), 'fun check() = Unit');
  const other = await put(path.join(module, 'src', 'iosMain', 'Check.kt'), 'fun check() = Unit');
  const inputFiles = [wrapper, source, other,
    await put(path.join(root, 'settings.gradle.kts'), 'include(":composeApp")'),
    await put(path.join(module, 'build.gradle.kts'), 'kotlin { ohosArm64() }'),
    await put(path.join(project, 'build-profile.json5'), JSON.stringify({ app: { products: [
      { name: 'default', targetSdkVersion: '26.0.0', compatibleSdkVersion: mode === 'below' ? 16 : 17 },
    ] }, modules: [{ name: 'entry' }] }))];
  const artifact = path.join(project, 'entry', 'build', 'entry.hap');
  const out = { module: ':composeApp', abi: 'arm64-v8a', hostModule: 'entry',
    gradlePath: 'composeApp/build/bin/ohosArm64/debugShared/libkn.so', hostPath: 'entry/libs/arm64-v8a/libkn.so',
    hap: artifact, publishTask: ':composeApp:publishDebugBinariesToHarmonyApp' };
  const produced = path.join(root, out.gradlePath), consumed = path.join(project, out.hostPath);
  const bytes = library(mode === 'abi' ? 62 : 183, 1), stripped = library(183, 2);
  const old = library(183, 3);
  if (mode === 'strip') Object.assign(out, { strip: '--strip-all', packagedName: 'librenamed.so' });
  await put(produced, mode === 'change' ? old : bytes);
  await utimes(produced, 100, 100);
  const tools = { ohpm: { path: path.join(project, 'ohpm') }, hvigorw: { path: path.join(project, 'hvigorw') } };
  const kmpBuild = { product: 'default', variant: 'debug', outputs: [out] };
  const multi = ['both', 'omitted-second', 'unrelated'].includes(mode);
  const second = { ...out, module: ':second', publishTask: ':second:publish',
    gradlePath: 'second/build/bin/ohosArm64/debugShared/libsecond.so', hostPath: 'entry/libs/arm64-v8a/libsecond.so' };
  const secondDir = path.join(root, 'second');
  const secondBytes = library(183, 5);
  if (multi) {
    await put(path.join(root, 'settings.gradle.kts'), 'include(":composeApp", ":second")');
    inputFiles.push(await put(path.join(secondDir, 'build.gradle.kts'), 'kotlin { ohosArm64() }'));
    if (mode === 'both') kmpBuild.outputs.push(second);
  }
  const x64 = library(62, 4);
  if (mode === 'dual') kmpBuild.outputs.push({ ...out, abi: 'x86_64',
    gradlePath: 'composeApp/build/bin/ohosX64/debugShared/libkn.so', hostPath: 'entry/libs/x86_64/libkn.so' });
  const options = { project, environment: { tools, processEnvironment: { JAVA_HOME: root, DEVECO_SDK_HOME: root } },
    evidenceDirectory: path.join(root, 'evidence'), args: ['-p', 'product=default', '-p', 'buildMode=debug', 'assembleApp'],
    inputFiles, artifactFiles: [artifact], kmpBuild };
  const stages = [];
  const run = async (file, args, context) => {
    if (file === wrapper) {
      stages.push('gradle');
      assert.equal(context.cwd, root);
      for (const flag of ['--rerun-tasks', '--no-build-cache', '--no-configuration-cache', out.publishTask])
        assert.ok(args.includes(flag));
      if (mode === 'failed') return { exitCode: 1, stderr: 'e: Check.kt:7:14 Unresolved reference' };
      const prefix = '-Dharmony.kmp.request=';
      const request = JSON.parse(await readFile(args.find(arg => arg.startsWith(prefix)).slice(prefix.length)));
      const [item] = request.outputs;
      const name = item.module + ':' + item.compileName;
      item.compiles = [name];
      if (mode !== 'reuse') await put(produced, bytes);
      await put(consumed, mode === 'old' ? old : bytes);
      const sources = [{ file: source, hash: sha256(await readFile(source)) }];
      if (mode === 'omitted') sources.push({ file: path.join(module, 'Missing.kt'), hash: sha256('other') });
      if (mode === 'drift') await writeFile(source, 'changed');
      const tasks = {
        [name]: { executed: mode !== 'skip', role: 'compile', projectDir: module, sources },
        [item.linkTask]: { executed: true, role: 'link', projectDir: module, outputs: [{file: produced, hash:sha256(bytes)}] },
        [item.publishTask]: { executed: true, role: 'publish', projectDir: module },
      };
      if (mode === 'dual') {
        const second = request.outputs[1];
        await put(second.gradle, x64);
        await put(second.library, x64);
        second.compiles = [':composeApp:compileKotlinOhosX64'];
        tasks[second.compiles[0]] = tasks[name];
        tasks[second.linkTask] = { ...tasks[item.linkTask], outputs: [{ file:second.gradle, hash:sha256(x64) }] };
      }
      if (mode === 'both') {
        const output = request.outputs[1];
        await put(output.gradle, secondBytes);
        await put(output.library, secondBytes);
        output.compiles = [name];
        tasks[output.linkTask] = { executed: true, role: 'link', projectDir: secondDir,
          outputs: [{ file: output.gradle, hash: sha256(secondBytes) }] };
        tasks[output.publishTask] = { executed: true, role: 'publish', projectDir: secondDir };
      }
      await put(request.trace, JSON.stringify({ gradleVersion: '8.9', javaVersion: '21', outputs: request.outputs, tasks }));
      return { exitCode: 0, stdout: 'ok', stderr: 'i: uses unlinked class symbol RenderNode\ni: No class found for symbol ArkTsContext' };
    } else if (args[0] === '--strip-all') {
      stages.push('strip');
      assert.equal(args[3], produced);
      await put(args[2], stripped);
    } else if (file === tools.ohpm.path) {
      stages.push('ohpm');
      if (mode === 'no-package') await put(artifact, hap(26, {
        'module.json': JSON.stringify({ module:{name:'entry'}, app:{targetAPIVersion:26,minAPIVersion:17} }),
        'libs/arm64-v8a/libkn.so':bytes,
      }));
    }
    else {
      stages.push('hvigor');
      if (mode === 'hvigor') return { exitCode: 1, stderr: 'ERROR: compile failed' };
      if (mode === 'no-package') return { exitCode: 0 };
      const manifest = { module: { name: 'entry' }, app: { targetAPIVersion: 26, minAPIVersion: mode === 'minimum' ? 22 : 17 } };
      await put(artifact, hap(26, { 'module.json': JSON.stringify(manifest),
        ...(multi ? { 'libs/arm64-v8a/libsecond.so': mode === 'both' ? secondBytes : old } : {}),
        ...(mode === 'dual' ? { 'libs/x86_64/libkn.so': x64 } : {}),
        [path.posix.join('libs', out.abi, out.packagedName ?? 'libkn.so')]: mode === 'wrong' ? old : out.strip ? stripped : bytes }));
    }
    return { exitCode: 0, stdout: 'ok' };
  };
  const kotlin = { cells: { Language:'Kotlin' }, physicalFile:source, kotlinModule: out.module,
    evidence: { 'Detection Source':'KOTLIN_POSIX_STATIC', kotlinBinding: { abis:[out.abi] } } };
  const state = { participant: { physicalRoot:project, inputs:{ product:'default' }, outputLayout:{ deliveryDirectory:root } },
    progress: { value: { versions: { target:26, compatible:17 } } },
    scanMetadata:{ kmp:{ artifacts:(multi ? [out, second] : kmpBuild.outputs).map(item => ({
      module:item.module, abi:item.abi, path:item.hostPath,
      sourceModules: item === second && mode !== 'unrelated' ? [out.module, second.module] : [item.module],
    })) } },
    inspected:{ rows:[{ ...kotlin, rowId:'kt' }, { ...kotlin, physicalFile:other, rowId:'other' },
      { ...kotlin, kotlinAbis:[out.abi,'x86_64'], rowId:'shared' }, { rowId:'host', cells:{ Language:'ArkTS' } }] } };
  const read = (receipt, rowIds = ['kt','other','shared','host']) =>
    readVerification(state, { kind:'build', record:receipt.receiptPath, rowIds });
  return { options, stages, build:() => runBuild(options, { run }), state, read, source, artifact };
}

for (const mode of ['identical', 'change', 'strip']) test('KMP verifies actual compile and HAP coverage: ' + mode, async t => {
  const f = await fixture(t, mode);
  const receipt = await f.build();
  assert.equal(receipt.kmp?.status, 'VERIFIED', receipt.error ?? receipt.kmp?.message);
  assert.deepEqual(f.stages, mode === 'strip' ? ['gradle','strip','ohpm','hvigor'] : ['gradle','ohpm','hvigor']);
  const result = await f.read(receipt);
  assert.deepEqual(result.rowStatuses, { kt:'PASS', other:'UNVERIFIED', shared:'UNVERIFIED', host:'PASS' });
  assert.equal(result.kotlinBuild.packages[0].abi, 'arm64-v8a');
  assert.equal(result.kotlinBuild.linkageLines, 2);
  assert.equal((await f.read(receipt, ['kt'])).status, 'PASS');
  f.state.participant.inputs.product = 'other';
  assert.equal((await f.read(receipt, ['kt'])).status, 'UNVERIFIED');
  f.state.participant.inputs.product = 'default';
  await writeFile(f.source, 'edited later');
  assert.equal((await f.read(receipt, ['kt'])).status, 'STALE');
});

for (const mode of ['failed', 'abi', 'old', 'skip', 'reuse', 'omitted', 'drift'])
  test('KMP refuses an unproven publication before OHPM: ' + mode, async t => {
    const f = await fixture(t, mode), receipt = await f.build();
    assert.equal(receipt.status, mode === 'failed' ? 'GRADLE_FAILED' : 'KMP_PUBLICATION_FAILED', receipt.error);
    assert.deepEqual(f.stages, ['gradle']);
    assert.equal((await f.read(receipt)).status, mode === 'failed' ? 'FAIL' : mode === 'drift' ? 'STALE' : 'UNVERIFIED');
  });

for (const mode of ['both', 'omitted-second', 'unrelated'])
  test('same ABI Kotlin verification accounts for every actual consumer: ' + mode, async t => {
    const f = await fixture(t, mode), receipt = await f.build();
    assert.equal(receipt.kmp?.status, 'VERIFIED', receipt.error ?? receipt.kmp?.message);
    assert.equal(receipt.kmp.packaged.length, mode === 'both' ? 2 : 1);
    const result = await f.read(receipt, ['kt', 'host']);
    assert.deepEqual(result.rowStatuses, { kt: mode === 'omitted-second' ? 'UNVERIFIED' : 'PASS', host: 'PASS' });
    assert.equal(result.problems.some(problem => problem.text.includes('libsecond.so')), mode === 'omitted-second');
    if (mode === 'unrelated') {
      for (const item of f.state.scanMetadata.kmp.artifacts) delete item.sourceModules;
      assert.equal((await f.read(receipt, ['kt'])).status, 'UNVERIFIED');
    }
  });

test('both actual compilation targets are required for a shared Kotlin file', async t => {
  const f = await fixture(t, 'dual'), receipt = await f.build();
  assert.equal(receipt.kmp?.status, 'VERIFIED', receipt.error ?? receipt.kmp?.message);
  assert.deepEqual(receipt.kmp.packaged.map(p => p.abi), ['arm64-v8a', 'x86_64']);
  assert.equal((await f.read(receipt, ['shared'])).status, 'PASS');
  f.state.scanMetadata.kmp.artifacts.pop();
  assert.equal((await f.read(receipt, ['shared'])).status, 'UNVERIFIED');
});

for (const mode of ['wrong','minimum','missing','tamper','trace','no-package'])
  test('host build alone cannot verify Kotlin: ' + mode, async t => {
    const f = await fixture(t, mode);
    if (mode === 'missing') delete f.options.kmpBuild;
    const receipt = await f.build();
    assert.equal(receipt.status, 'BUILD_SUCCEEDED');
    if (mode === 'tamper') await writeFile(f.artifact, 'replaced');
    if (mode === 'trace') await writeFile(receipt.kmp.trace.file, '{}');
    const result = await f.read(receipt, ['kt', 'host']);
    assert.deepEqual(result.rowStatuses, { kt:'UNVERIFIED', host:'PASS' });
    assert.ok(result.problems.some(item => item.text.includes('Kotlin')));
  });

test('KMP rejects wrong product, escaping path and unsupported minimum without invoking Gradle', async t => {
  const f = await fixture(t, 'below');
  assert.match((await f.build()).error, /API 17/);
  const other = await fixture(t);
  other.options.kmpBuild.product = 'different';
  assert.match((await other.build()).error, /product/);
  other.options.kmpBuild.product = 'default';
  other.options.kmpBuild.outputs[0].hostPath = '../libkn.so';
  assert.match((await other.build()).error, /相对路径/);
  assert.deepEqual([...f.stages, ...other.stages], []);
});

test('KMP publication does not mask a failed host build', async t => {
  const f = await fixture(t, 'hvigor'), receipt = await f.build();
  assert.equal(receipt.status, 'BUILD_FAILED');
  assert.equal((await f.read(receipt)).status, 'FAIL');
});
