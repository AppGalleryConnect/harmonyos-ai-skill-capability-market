import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, realpath, symlink, utimes } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { runBuild } from '../../toolchain/build.mjs';
import { readVerification } from '../platform/task-view.mjs';
import { semanticHash } from '../../runtime/semantic-baseline.mjs';
import { archiveFromReceipt, checkPhaseSigning } from '../../runtime/phase-archive.mjs';
import { hap } from './fixtures/runtime/hap.mjs';

async function setup(t) {
  const project = await mkdtemp(path.join(os.tmpdir(), '取证 中文 &-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const environment = { result: { tools: { ohpm: { path: path.join(project, 'ohpm'), version: '26' },
    hvigorw: { path: path.join(project, 'hvigorw'), version: '6' } }, processEnvironment: { prependPath: [], JAVA_HOME: project, DEVECO_SDK_HOME: project } } };
  return { project, environment, evidenceDirectory: path.join(project, 'evidence'), args: ['assembleHar', '-p', 'module=中文@default'] };
}
for (const failure of [{ exitCode: 7 }, { exitCode: null, error: 'spawn EPERM' }, { exitCode: null, timedOut: true }])
  test(`dependency download retries once then stops for the user: ${JSON.stringify(failure)}`, async t => {
    const options = await setup(t), calls = [];
    const result = await runBuild(options, { run: async (file, args) => { calls.push(args); return { stdout: 'full\n'.repeat(3000), stderr: 'failed', ...failure }; } });
    assert.deepEqual(calls, [['install'], ['install']]); assert.equal(result.status, 'INSTALL_FAILED');
    assert.equal(result.installFailed, true);
    assert.equal(result.receiptPath, path.join(result.directory, 'receipt.json'));
    const receipt = JSON.parse(await readFile(result.receiptPath, 'utf8'));
    assert.equal(receipt.receiptPath, result.receiptPath);
    assert.equal(receipt.build, null);
    assert.equal(receipt.install.status, 'FAILED');
    assert.equal(receipt.install.attempts.length, 2);
    assert.equal(receipt.install.exitCode, failure.exitCode);
    for (const attempt of [1, 2]) assert.equal(receipt.install.attempts[attempt - 1].stdout, `install-${attempt}.stdout.log`);
    assert.equal((await readFile(path.join(result.directory, 'install-1.stdout.log'), 'utf8')).length, 15000);
    assert.equal((await readFile(path.join(result.directory, 'install-2.stdout.log'), 'utf8')).length, 15000);
  });
test('dependency download succeeds on the retry and records both attempts', async t => {
  const options = await setup(t), calls = [];
  const result = await runBuild(options, { run: async (file, args) => { calls.push(args);
    return args[0] === 'install' ? (calls.length === 1 ? { exitCode: 4, stdout: 'retry', stderr: 'transient' } : { exitCode: 0, stdout: 'installed', stderr: '' })
      : { exitCode: 0, stdout: 'built', stderr: '' }; } });
  assert.deepEqual(calls, [['install'], ['install'], options.args]);
  assert.deepEqual([result.status, result.installFailed, result.install.attempts.length, result.install.exitCode], ['BUILD_SUCCEEDED', false, 2, 0]);
  assert.equal(result.install.stdout, 'install-2.stdout.log');
});
test('--skip-install records SKIPPED and builds against existing dependencies', async t => {
  const options = await setup(t), calls = [];
  const result = await runBuild({ ...options, skipInstall: true },
    { run: async (file, args) => { calls.push(args); return { exitCode: 0, stdout: 'built', stderr: '' }; } });
  assert.deepEqual(calls, [options.args]);
  assert.deepEqual([result.status, result.installSkipped, result.install.status, result.installFailed], ['BUILD_SUCCEEDED', true, 'SKIPPED', false]);
  assert.equal(result.build.exitCode, 0);
});
for (const buildExit of [0, 9]) test(`build evidence preserves actual exit ${buildExit} and independent attempts`, async t => {
  const options = await setup(t), calls = [];
  const run = async (file, args, processOptions) => { calls.push({ file, args, processOptions });
    return { exitCode: args[0] === 'install' ? 0 : buildExit, stdout: 'real output', stderr: 'real error' }; };
  const first = await runBuild(options, { run }), second = await runBuild(options, { run });
  assert.equal(first.status, buildExit === 0 ? 'BUILD_SUCCEEDED' : 'BUILD_FAILED'); assert.notEqual(first.directory, second.directory);
  assert.equal((await readdir(options.evidenceDirectory)).length, 2);
  assert.equal(first.receiptPath, path.join(first.directory, 'receipt.json'));
  assert.notEqual(first.receiptPath, second.receiptPath);
  const receipt = JSON.parse(await readFile(first.receiptPath, 'utf8'));
  assert.equal(receipt.build.exitCode, buildExit); assert.deepEqual(receipt.build.args, options.args);
  assert.equal(receipt.install.exitCode, 0);
  assert.equal(receipt.install.attempts.length, 1);
  assert.equal(receipt.installFailed, false);
  assert.equal(calls[0].processOptions.cwd, await realpath(options.project));
});

test('CLI captures a real failing child exit instead of a pipeline status', async t => {
  const options = await setup(t);
  await writeFile(path.join(options.project, 'install'), 'process.stdout.write("installation complete");');
  await writeFile(path.join(options.project, 'compile.cjs'), 'process.stdout.write("full output\\n".repeat(2000)); process.stderr.write("compiler failure"); process.exitCode=13;');
  options.environment.result.tools.ohpm.path = process.execPath;
  options.environment.result.tools.hvigorw.path = process.execPath;
  const environmentFile = path.join(options.project, 'environment.json');
  await writeFile(environmentFile, JSON.stringify(options.environment));
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'toolchain', 'cli.mjs'), 'build', '--project', options.project,
    '--environment', environmentFile, '--evidence-dir', options.evidenceDirectory, '--', 'compile.cjs'], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 1, result.stderr);
  const receipt = JSON.parse(result.stdout).result;
  assert.equal(receipt.receiptPath, path.join(receipt.directory, 'receipt.json'));
  assert.deepEqual(JSON.parse(await readFile(receipt.receiptPath, 'utf8')), receipt);
  assert.equal(receipt.install.exitCode, 0); assert.equal(receipt.build.exitCode, 13);
  assert.equal((await readFile(path.join(receipt.directory, 'build.stdout.log'), 'utf8')).length, 24000);
  assert.equal(await readFile(path.join(receipt.directory, 'build.stderr.log'), 'utf8'), 'compiler failure');
});

test('CLI forwards skip-install while binding build inputs and artifacts', async t => {
  const { project, evidenceDirectory, environment } = await setup(t);
  environment.result.tools.ohpm.path = process.execPath;
  environment.result.tools.hvigorw.path = process.execPath;
  const source = path.join(project, 'source.txt'), artifact = path.join(project, 'result.txt');
  await writeFile(source, 'input');
  await writeFile(path.join(project, 'build.cjs'), "require('node:fs').copyFileSync('source.txt', 'result.txt')");
  const args = ['build', '--project', project, '--evidence-dir', evidenceDirectory, '--skip-install'];
  for (const [name, data] of [['environment', environment], ['inputs', [source]], ['artifacts', [artifact]]]) {
    const file = path.join(project, name + '.json');
    await writeFile(file, JSON.stringify(data));
    args.push('--' + name, file);
  }
  const cli = fileURLToPath(new URL('../../toolchain/cli.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [cli, ...args, '--', 'build.cjs'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const receipt = JSON.parse(result.stdout).result;
  assert.equal(receipt.install.status, 'SKIPPED');
  assert.equal(receipt.inputBasis.files[0].file, await realpath(source));
  assert.equal(receipt.artifacts[0].file, await realpath(artifact));
  assert.equal(receipt.artifacts[0].hash, receipt.inputBasis.files[0].hash);
});

test('install output is readable before completion, flushed once and attached to a running receipt', async t => {
  const options = await setup(t);
  let installDirectory;
  const run = async (file, args, processOptions) => {
    if (args[0] === 'install') {
      installDirectory = path.join(options.evidenceDirectory, (await readdir(options.evidenceDirectory))[0]);
      await processOptions.onOutput('live 中文\n', 'stdout');
      assert.equal(await readFile(path.join(installDirectory, 'install-1.stdout.log'), 'utf8'), 'live 中文\n');
      const running = JSON.parse(await readFile(path.join(installDirectory, 'receipt.json'), 'utf8'));
      assert.equal(running.install.status, 'RUNNING');
      return { exitCode: 0, stdout: 'live 中文\n', stderr: '', pid: 42, events: [{ type: 'exit', at: 'now' }], stdoutBytes: Buffer.byteLength('live 中文\n') };
    }
    return { exitCode: 0, stdout: 'compiled', stderr: '' };
  };
  const receipt = await runBuild(options, { run });
  assert.equal(receipt.status, 'BUILD_SUCCEEDED');
  assert.equal(receipt.install.process.pid, 42);
  assert.equal(receipt.install.process.stdoutBytes, Buffer.byteLength('live 中文\n'));
  assert.equal(await readFile(path.join(installDirectory, 'install-1.stdout.log'), 'utf8'), 'live 中文\n');
});

test('log write failure preserves the failed attempt and never starts compilation', async t => {
  const options = await setup(t), calls = [];
  const receipt = await runBuild(options, {
    write() { throw new Error('disk full'); },
    run: async (file, args, settings) => { calls.push(args); settings.onOutput('partial', 'stdout'); return { exitCode: 0 }; },
  });
  assert.deepEqual(calls, [['install']]);
  assert.equal(receipt.status, 'INSTALL_FAILED');
  assert.equal(receipt.build, null);
  assert.equal(receipt.install.process.errorCode, 'OUTPUT_WRITE_FAILED');
  assert.match(receipt.install.error, /disk full/);
});

test('RNOH build receipt records the packaged RN bundle and flags business JS changed after it', async t => {
  const workspace = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rn-bundle-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const project = path.join(workspace, 'harmony'), rawfile = path.join(project, 'entry', 'src', 'main', 'resources', 'rawfile');
  await mkdir(rawfile, { recursive: true }); await mkdir(path.join(workspace, 'src', '__tests__'), { recursive: true });
  await mkdir(path.join(workspace, 'patches'));
  await writeFile(path.join(workspace, 'package.json'), JSON.stringify({ dependencies: { '@react-native-oh/react-native-harmony': '0.72.53' } }));
  await writeFile(path.join(project, 'oh-package.json5'), '{ dependencies: { "@rnoh/react-native-openharmony": "0.72.53" } }');
  const at = async (file, seconds, text = 'x') => { await writeFile(file, text); await utimes(file, seconds, seconds); };
  const page = path.join(workspace, 'src', 'Page.tsx'), bundle = path.join(rawfile, 'bundle.harmony.js');
  await at(page, 1000); await at(path.join(workspace, 'src', '__tests__', 'Page.test.tsx'), 9000);
  await at(path.join(workspace, 'src', 'Page.test.tsx'), 9000); await at(bundle, 2000, 'bundle');
  await at(path.join(rawfile, 'config.json'), 100);
  const base = await setup(t), options = { ...base, project }, run = async () => ({ exitCode: 0, stdout: 'ok', stderr: '' });
  const fresh = await runBuild(options, { run });
  assert.equal(fresh.rnBundle.status, 'FRESH');
  assert.deepEqual(fresh.rnBundle.bundles.map(item => [item.path, item.bytes, item.newerSourceCount]), [['entry/src/main/resources/rawfile/bundle.harmony.js', 6, 0]]);
  assert.match(fresh.rnBundle.bundles[0].sha256, /^[0-9a-f]{64}$/);
  // 业务 JS 修改后未重新打 bundle：构建仍成功，但回执标出 bundle 过期及较新的源码。
  await utimes(page, 3000, 3000);
  const stale = await runBuild(options, { run });
  assert.deepEqual([stale.status, stale.rnBundle.status, stale.rnBundle.newerSources.map(item => item.path)], ['BUILD_SUCCEEDED', 'STALE', ['src/Page.tsx']]);
  assert.match(stale.rnBundle.message, /须重新生成 bundle/);
  assert.equal(JSON.parse(await readFile(stale.receiptPath, 'utf8')).rnBundle.status, 'STALE');
  // JS 层补丁（patches/*.patch）同样计入；拆包场景只有部分 bundle 过期时单独标出。
  await utimes(page, 1000, 1000); await at(path.join(workspace, 'patches', 'rn+0.72.patch'), 2500);
  await mkdir(path.join(rawfile, 'bundle')); await at(path.join(rawfile, 'bundle', 'home.harmony.bundle'), 4000);
  const partial = await runBuild(options, { run });
  assert.deepEqual([partial.rnBundle.status, partial.rnBundle.newerSources.map(item => item.path)], ['PARTIALLY_STALE', ['patches/rn+0.72.patch']]);
  await rm(path.join(rawfile, 'bundle'), { recursive: true }); await rm(bundle);
  assert.equal((await runBuild(options, { run })).rnBundle.status, 'MISSING');
  // 构建失败不做核对；非 RNOH 工程回执不含该字段。
  assert.equal((await runBuild(options, { run: async (file, args) => ({ exitCode: args[0] === 'install' ? 0 : 1 }) })).rnBundle, undefined);
  assert.equal((await runBuild(base, { run })).rnBundle, undefined);
});

test('RNOH requires a fresh bundling invocation, bound JS inputs and matching HAP bytes for row verification', async t => {
  const base = await setup(t), jsRoot = await realpath(base.project), project = path.join(jsRoot, 'harmony');
  const bundle = path.join(project, 'entry', 'src', 'main', 'resources', 'rawfile', 'hermes_bundle.hbc');
  const artifact = path.join(project, 'entry.hap'), manifest = path.join(jsRoot, 'package.json');
  const source = path.join(jsRoot, 'Page.tsx'), otherSource = path.join(jsRoot, 'Other.tsx');
  await mkdir(path.dirname(bundle), { recursive: true });
  await writeFile(manifest, '{}');
  await writeFile(source, 'source');
  await writeFile(otherSource, 'outside this build');
  await writeFile(bundle, 'old');
  const alias = path.join(jsRoot, 'harmony-alias');
  await symlink(project, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const config = { jsRoot, command: process.execPath, args: ['bundle.cjs'],
    outputs: [{ file: path.join(alias, path.relative(project, bundle)), hap: path.join(alias, path.basename(artifact)) }] };
  const options = { ...base, project, inputFiles: [manifest, source], artifactFiles: [artifact], rnBundle: config };
  const entry = 'resources/rawfile/hermes_bundle.hbc', bytes = Buffer.from([0, 0x80, 0xff]);
  const calls = [];
  const build = (label, compiled, packaged = bytes) => runBuild(options, { run: async (_, args, processOptions) => {
    calls.push(args[0]);
    if (args[0] === 'bundle.cjs') {
      assert.equal(processOptions.cwd, jsRoot);
      if (compiled) await writeFile(bundle, compiled);
    }
    if (args[0] === base.args[0]) await writeFile(artifact, hap(26, { [entry]: packaged, 'build-label': label }));
    return { exitCode: 0 };
  } });

  const skipped = await build('skipped', null);
  assert.equal(skipped.status, 'BUNDLE_FAILED');
  assert.deepEqual(calls, ['install', 'bundle.cjs']);
  const mismatch = await build('mismatch', Buffer.from('not the packaged bundle'));
  assert.equal(mismatch.status, 'BUILD_SUCCEEDED');
  assert.equal(mismatch.rnBundle.status, 'CHECK_FAILED');
  await assert.rejects(archiveFromReceipt(mismatch.receiptPath, { phase: 'after', deviceKind: 'emulator',
    packagesDirectory: path.join(project, 'packages'), product: 'default', module: 'entry', package: 'example.app',
    ability: 'Ability', target: '26', compatible: '22', sourceDescription: 'RNOH 归档' }), /阶段包中的 RN bundle/);
  const verified = await build('verified', bytes);
  assert.equal(verified.rnBundle.status, 'VERIFIED');
  assert.equal(verified.rnBundle.packaged[0].entry, entry);
  assert.equal(verified.rnBundle.packaged[0].hapSha256, verified.artifacts[0].hash);

  const state = { participant: { outputLayout: { deliveryDirectory: jsRoot } }, inspected: { rows: [
    { rowId: 'js', ruleId: 'RNOH-example', physicalFile: source },
    { rowId: 'other-js', ruleId: 'RNOH-example', physicalFile: otherSource },
    { rowId: 'native', ruleId: 'native-rule' },
  ] } };
  const read = receipt => readVerification(state, { kind: 'build', record: receipt.receiptPath, rowIds: ['js', 'other-js', 'native'] });
  assert.deepEqual((await read(verified)).rowStatuses, { js: 'PASS', 'other-js': 'UNVERIFIED', native: 'PASS' });
  assert.deepEqual((await read(mismatch)).rowStatuses, { js: 'UNVERIFIED', 'other-js': 'UNVERIFIED', native: 'PASS' });
  const legacy = { ...verified, receiptPath: path.join(verified.directory, 'legacy.json'), rnBundle: { status: 'FRESH', basis: 'MTIME' } };
  await writeFile(legacy.receiptPath, JSON.stringify(legacy));
  assert.deepEqual((await read(legacy)).rowStatuses, { js: 'UNVERIFIED', 'other-js': 'UNVERIFIED', native: 'PASS' });
});

test('AFTER_ONLY uses an embedded baseline without a before trial and enforces device signing', async t => {
  const options = await setup(t), { project } = options;
  const json = async (name, value) => {
    const file = path.join(project, name);
    await writeFile(file, JSON.stringify(value));
    return file;
  };
  const profile = await json('build-profile.json5', { app: { products: [{ name: 'default' }], signingConfigs: [] } });
  await writeFile(path.join(project, 'install'), '');
  const artifact = path.join(project, 'entry.hap');
  await writeFile(path.join(project, 'build.cjs'),
    'require("node:fs").writeFileSync("entry.hap", Buffer.from(' + JSON.stringify(hap(26).toString('base64')) + ', "base64"))');
  options.environment.result.tools.ohpm.path = process.execPath;
  options.environment.result.tools.hvigorw.path = process.execPath;
  const phaseFile = path.join(project, 'phase.json'), config = {
    packagesDirectory: path.join(project, 'packages'), phase: 'after', deviceKind: 'physical',
    product: 'default', module: 'entry', package: 'example.app', ability: 'Ability',
    target: '26', compatible: '22', sourceDescription: '阶段归档测试',
    semanticBaseline: await json('baseline.json', { schemaVersion: 1, units: {}, sha256: semanticHash({}),
      createdAt: new Date().toISOString(), requiredBuildInputs: [await realpath(profile)] })
  };
  await json('phase.json', config);
  const cli = fileURLToPath(new URL('../../toolchain/cli.mjs', import.meta.url));
  const args = [cli, 'build', '--project', project, '--environment', await json('environment.json', options.environment),
    '--evidence-dir', options.evidenceDirectory, '--inputs', await json('inputs.json', [profile]),
    '--artifacts', await json('artifacts.json', [artifact]), '--phase-archive', phaseFile, '--', 'build.cjs'];
  const run = (...flags) => spawnSync(process.execPath, [args[0], 'build', ...flags, ...args.slice(2)], { encoding: 'utf8', shell: false });
  const unconfigured = run();
  assert.equal(unconfigured.status, 1);
  assert.match(unconfigured.stderr, /缺少已有签名配置/);
  await assert.rejects(readdir(options.evidenceDirectory), { code: 'ENOENT' });

  const local = path.join(project, '.sign');
  await mkdir(local);
  const legacy = await json(path.join('.sign', 'sign-config.json'), { app: {
    products: [{ name: 'default', signingConfig: 'phone' }], signingConfigs: [{ name: 'phone' }]
  } });
  await json('build-profile.json5', { app: { products: [{ name: 'default' }] } });
  await checkPhaseSigning(project, config);
  const file = path.join(local, 'sign-config.json5');
  await writeFile(file, "{products:[{name:'other',signingConfig:'phone'}], signingConfigs:[{name:'phone'}]}");
  await assert.rejects(checkPhaseSigning(project, config), /缺少已有签名配置/);
  await json('build-profile.json5', { app: { products: [{ name: 'default', signingConfig: 'phone' }] } });
  await checkPhaseSigning(project, config);
  await writeFile(file, "{signingConfigs:[{name:'different'}]}");
  await assert.rejects(checkPhaseSigning(project, config), /缺少已有签名配置/);
  await writeFile(file, '{invalid: privateValue}');
  await assert.rejects(checkPhaseSigning(project, config), error =>
    error.message.includes('格式无效') && !error.message.includes('privateValue'));
  await checkPhaseSigning(project, { ...config, deviceKind: 'emulator' });
  await rm(file);
  await rm(legacy);
  await json('build-profile.json5', { app: {
    products: [{ name: 'default', signingConfig: 'test' }], signingConfigs: [{ name: 'test' }]
  } });
  const unsigned = run();
  assert.equal(unsigned.status, 1);
  const blocked = JSON.parse(unsigned.stdout).result;
  assert.equal(blocked.status, 'BUILD_SUCCEEDED');
  assert.equal(blocked.archive.status, 'BLOCKED');
  await assert.rejects(readFile(path.join(config.packagesDirectory, 'after', 'package.json')), { code: 'ENOENT' });

  await json('phase.json', { ...config, deviceKind: 'emulator' });
  const result = run('--skip-install');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const archived = JSON.parse(result.stdout).result;
  assert.equal(archived.archive.status, 'ARCHIVED');
  assert.equal(archived.install.status, 'SKIPPED');
  const pkg = JSON.parse(await readFile(path.join(config.packagesDirectory, 'after', 'package.json'), 'utf8'));
  assert.equal(pkg.artifacts[0].signed, false);
  assert.equal(pkg.artifacts[0].sha256, archived.artifacts[0].hash);
  assert.equal(pkg.rawIdentity.target, 26);
  assert.ok(pkg.semanticBaseline);
  await assert.rejects(readFile(path.join(config.packagesDirectory, 'before', 'package.json')), { code: 'ENOENT' });

  const before = { ...config, phase: 'before', original: true, deviceKind: 'emulator', evidenceVersion: 2 };
  delete before.semanticBaseline;
  await json('phase.json', before);
  const buildScript = path.join(project, 'build.cjs');
  const successfulBuild = await readFile(buildScript);
  await writeFile(buildScript, 'process.exitCode = 13');
  const failed = run('--skip-install');
  assert.equal(failed.status, 1);
  assert.equal(JSON.parse(failed.stdout).result.status, 'BUILD_FAILED');
  await assert.rejects(readFile(path.join(config.packagesDirectory, 'before', 'package.json')), { code: 'ENOENT' });

  await writeFile(buildScript, successfulBuild);
  const original = run('--skip-install');
  assert.equal(original.status, 0, original.stderr || original.stdout);
  assert.equal(JSON.parse(original.stdout).result.archive.status, 'ARCHIVED');
  for (const phase of ['before', 'after']) {
    const receipt = JSON.parse(await readFile(path.join(config.packagesDirectory, phase, 'build-receipt.json'), 'utf8'));
    assert.equal(receipt.install.status, 'SKIPPED');
    assert.equal(receipt.build.exitCode, 0);
  }
});
