import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath, rename, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { inspectEnvironment } from '../core/environment.mjs';
import { lookupSdkRelease } from '../../knowledge/sdk-release-source.mjs';
import { publishedScanVersions } from '../../shared/platform/scan-versions.mjs';
import { canonicalHarmonyVersion } from '../../shared/platform/version.mjs';
import { resolveDevEcoHome } from '../../shared/platform/deveco-home.mjs';
import { inspectTaskToolchain } from '../../shared/platform/task-context.mjs';
import { execute } from '../core/cli.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

async function fixture(t, platform = 'darwin') {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'DevEco 中文 空格-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const app = path.join(dir, 'DevEco-Studio.app'), home = platform === 'darwin' ? path.join(app, 'Contents') : path.join(dir, 'DevEco Studio');
  const sdk = path.join(home, 'sdk');
  const files = [
    [path.join(sdk, 'default', 'sdk-pkg.json'), JSON.stringify({ data: { platformVersion: '26.0.0', apiVersion: '26', releaseType: 'Release' } })],
    [path.join(home, ...(platform === 'darwin' ? ['Resources'] : []), 'product-info.json'), JSON.stringify({ version: '26.0.0.821' })],
    [path.join(home, 'jbr', ...(platform === 'darwin' ? ['Contents', 'Home'] : []), 'bin', platform === 'win32' ? 'java.exe' : 'java'), 'java'],
    [path.join(home, 'tools', 'ohpm', 'bin', platform === 'win32' ? 'ohpm.cmd' : 'ohpm'),
      platform === 'win32' ? '@echo off\r\necho fixture-version\r\nexit /b 0\r\n' : 'ohpm'],
    [path.join(home, 'tools', 'hvigor', 'bin', platform === 'win32' ? 'hvigorw.bat' : 'hvigorw'),
      platform === 'win32' ? '@echo off\r\necho fixture-version\r\nexit /b 0\r\n' : 'hvigor'],
  ];
  for (const [file, contents] of files) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, contents); }
  return { dir, home, app, sdk };
}

test('app and Contents resolve to one physical installation; SDK default is normalized', async t => {
  const { home, app, sdk } = await fixture(t);
  for (const input of [app, home]) assert.equal(await resolveDevEcoHome(sdk, input, {}), await realpath(home));
  const shortAlias = path.join(path.dirname(app), 'DEVECO~1');
  await symlink(home, shortAlias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(await resolveDevEcoHome(sdk, shortAlias, {}), await realpath(home));
  assert.equal(await resolveDevEcoHome(sdk, null, { DEVECO_HOME: app }), await realpath(home));
  const probes = [];
  const callerRoot = await realpath(process.cwd());
  const result = await inspectEnvironment({ sdkPath: path.join(sdk, 'default'), devecoHomePath: app, targetVersion: '26' }, {
    env: {}, platform: 'darwin', probe: async (file, args, options) => {
      probes.push({ file, args, options }); return { exitCode: 0, stdout: 'version 26', stderr: '' };
    },
  });
  assert.equal(result.contentsRoot, await realpath(home));
  assert.equal(result.sdkRoot, sdk);
  assert.equal(result.devecoCompatibility.status, 'COMPATIBLE');
  assert.equal(result.sdkCompatibility.status, 'COMPATIBLE');
  assert.equal(result.sdkCompatibility.message, undefined);
  assert.equal(result.productInfo.version, '26.0.0.821');
  assert.equal(probes.length, 4);
  assert.ok(probes.every(p => p.options.timeoutMs === 10_000 && !p.args.includes('install')));
  assert.equal(result.tools.java.status, 'AVAILABLE');
  assert.ok(probes.every(p => p.options.cwd === callerRoot), 'probes use caller cwd, never IDE installation');
  const explicitRoot = await realpath(path.dirname(app));
  await inspectEnvironment({ sdkPath: sdk, devecoHomePath: app, projectPath: explicitRoot }, {
    env: {}, platform: 'darwin', probe: async (file, args, options) => {
      assert.equal(options.cwd, explicitRoot);
      return { exitCode: 0, stdout: 'version', stderr: '' };
    },
  });
});

test('Windows fixed layout and per-tool failure/timeout are reported independently in parallel', async t => {
  const { home, sdk } = await fixture(t, 'win32');
  await rm(path.join(home, 'tools', 'ohpm'), { recursive: true });
  let started = 0;
  const result = await inspectEnvironment({ sdkPath: sdk, devecoHomePath: home }, { env: {}, platform: 'win32',
    probe: async file => { started++; await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(started, 3);
      return file.endsWith('.bat') ? { timedOut: true, exitCode: null, stdout: '', stderr: '' }
        : { exitCode: 0, stdout: 'version', stderr: '' }; },
  });
  assert.equal(result.tools.ohpm.status, 'MISSING');
  assert.equal(result.tools.hvigorw.status, 'TIMED_OUT');
  assert.equal(result.tools.java.status, 'AVAILABLE');
  assert.equal(result.status, 'INCOMPLETE');
});

test('unresolved IDE version preserves evidence of whether metadata was located', async t => {
  const { home, sdk } = await fixture(t);
  const probe = async () => ({ exitCode: 1, stdout: '', stderr: 'not available' });
  await writeFile(path.join(home, 'Resources', 'product-info.json'), '{broken');
  const result = await inspectEnvironment({ sdkPath: sdk, devecoHomePath: home }, { env: {}, probe });
  assert.equal(result.devecoCompatibility.status, 'UNRESOLVED');
  assert.match(result.devecoCompatibility.message, /无法准确识别本地 DevEco Studio 版本/);
  assert.ok(result.devecoCompatibility.message.includes(result.devecoCompatibility.metadataPath));
  assert.equal(result.productInfo.version, null);
  assert.equal(result.tools.java.status, 'FAILED');
  assert.equal(result.tools.java.version, null);
  assert.equal(result.tools.java.stderr, 'not available');

  const missingHome = path.join(home, 'missing IDE');
  const missing = await inspectEnvironment({ sdkPath: sdk, devecoHomePath: missingHome }, { env: {}, probe });
  assert.equal(missing.devecoCompatibility.status, 'UNRESOLVED');
  assert.equal(missing.devecoCompatibility.metadataPath, null);
});

test('a newer IDE does not conceal an SDK that is too old for the selected target', async t => {
  const { home, sdk } = await fixture(t);
  await writeFile(path.join(sdk, 'default', 'sdk-pkg.json'), JSON.stringify({ data: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' } }));
  const result = await inspectEnvironment({ sdkPath: sdk, devecoHomePath: home, targetVersion: '26' }, {
    probe: async () => ({ exitCode: 0, stdout: 'version', stderr: '' }),
  });
  assert.equal(result.devecoCompatibility.status, 'COMPATIBLE');
  assert.equal(result.devecoCompatibility.message, undefined);
  assert.equal(result.sdkCompatibility.status, 'TOO_OLD');
  assert.equal(result.sdkCompatibility.installedVersion, '6.1.1(24) Release');
  assert.equal(result.sdkCompatibility.requiredVersion, '26.0.0(26)');
  assert.match(result.sdkCompatibility.message, /当前 HarmonyOS SDK 为 6\.1\.1\(24\) Release。目标 26\.0\.0\(26\) /);
  assert.equal(result.status, 'INCOMPLETE');
});

test('environment inspection explains the IDE upgrade for API26 on an API24 installation', async t => {
  for (const platform of ['darwin', 'win32']) {
    const { home, sdk, dir } = await fixture(t, platform);
    const metadata = path.join(home, ...(platform === 'darwin' ? ['Resources'] : []), 'product-info.json');
    await writeFile(metadata, JSON.stringify({ version: '6.1.1.280' }));
    await writeFile(path.join(sdk, 'default', 'sdk-pkg.json'), JSON.stringify({
      data: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' },
    }));
    const outputPath = path.join(dir, 'environment.json');
    const options = { sdkPath: sdk, devecoHomePath: home };
    const dependencies = { platform, env: {}, probe: async () => ({ exitCode: 0, stdout: 'version', stderr: '' }) };
    const result = await inspectEnvironment({ ...options, targetVersion: '26', outputPath }, dependencies);
    assert.equal(result.status, 'INCOMPLETE');
    assert.equal(result.sdkCompatibility.status, 'TOO_OLD');
    assert.equal(result.devecoCompatibility.status, 'TOO_OLD');
    assert.equal(result.devecoCompatibility.installedVersion, '6.1.1.280');
    assert.equal(result.devecoCompatibility.requiredVersion, '26.0.0');
    assert.match(result.devecoCompatibility.message, /https:\/\/developer\.huawei\.com\/consumer\/cn\/download\//);
    assert.equal(result.sdkCompatibility.installedVersion, '6.1.1(24) Release');
    assert.equal(result.sdkCompatibility.requiredVersion, '26.0.0(26)');
    assert.match(result.sdkCompatibility.message, /当前 HarmonyOS SDK 为 6\.1\.1\(24\) Release。目标 26\.0\.0\(26\) /);
    assert.deepEqual(JSON.parse(await readFile(outputPath, 'utf8')), { ok: true, result });
    const matching = await inspectEnvironment({ ...options, targetVersion: '24' }, dependencies);
    assert.equal(matching.status, 'COMPLETE');
    assert.equal(matching.devecoCompatibility.message, undefined);
    assert.equal(matching.sdkCompatibility.message, undefined);
  }
});

test('environment precheck checks target publication before recommending a toolchain update', async t => {
  const { home, sdk } = await fixture(t);
  const prefix = 'alliance/document/cn/harmonyos-releases/';
  const site = 'https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/';
  const titles = { list: '所有HarmonyOS开发套件版本', release: '版本概览' };
  const versions = [...new Set(publishedScanVersions.map(version => canonicalHarmonyVersion(version, false)))];
  const row = (version, stem = 'fixture') =>
    `|[${version}](${site}${stem})|DevEco Studio ${version}|2026/11/30|按需使用|按需使用|`;
  const paired = [
    '### 27.0.0 Release开发者套件配套信息',
    '|API版本|Release|27.0.0|2026/12/01|',
    '|DevEco Studio（Windows/macOS版）|Release|DevEco Studio 27.0.0 Release (27.0.0.100)|2026/12/01|',
    '|SDK|Release|HarmonyOS SDK 27.0.0 Release|2026/12/01|',
  ].join('\n');
  let scenario = 'unlisted';
  let queries = 0;
  const call = async (operation, [id]) => {
    queries++;
    if (scenario === 'unavailable') throw new Error('offline');
    if (operation === 'search') return scenario === 'beta-only' ? [{ parent: prefix + 'overview-2700' }] : [];
    const stem = id.slice(prefix.length);
    if (stem === 'overview-2700')
      return [{ name: id, uri: site + stem, title: titles.release,
        content: scenario === 'beta-only' ? paired.replaceAll('Release', 'Beta1') : paired }];
    assert.equal(stem, 'overview-allversion');
    const content = (scenario === 'published' ? [row('27.0.0', 'overview-2700')] : [])
      .concat(versions.filter(version => scenario !== 'stale' || version !== '26.0.1(26)').map(version => row(version)))
      .join('\n');
    return [{ name: id, uri: site + stem, title: titles.list, content }];
  };
  const dependencies = { platform: 'darwin', env: {},
    probe: async () => ({ exitCode: 0, stdout: 'version' }),
    lookupRelease: (request, options) => lookupSdkRelease(request, { ...options, call }),
  };
  const check = targetVersion => inspectEnvironment({ sdkPath: sdk, devecoHomePath: home, targetVersion }, dependencies);
  const install = async (platformVersion, apiVersion) => {
    await writeFile(path.join(home, 'Resources', 'product-info.json'), JSON.stringify({ version: platformVersion }));
    await writeFile(path.join(sdk, 'default', 'sdk-pkg.json'), JSON.stringify({
      data: { platformVersion, apiVersion, releaseType: 'Release' },
    }));
  };
  for (const [ide, api, target, expected, required] of [
    ['26.0.0', '26', '24', 'COMPLETE', '6.1.1'],
    ['26.0.0', '26', '26.0.0', 'COMPLETE', '26.0.0'],
    ['26.0.0', '26', '26.0.1', 'INCOMPLETE', '26.0.1'],
    ['26.0.0', '26', '26', 'COMPLETE', '26.0.0'],
    ['6.0.2', '22', '24', 'INCOMPLETE', '6.1.1'],
  ]) {
    await install(ide, api);
    const result = await check(target);
    assert.equal(result.status, expected, `${target} on ${ide}`);
    assert.equal(result.devecoCompatibility.requiredVersion, required);
    assert.equal(result.targetResolution.apiLevel, target === '24' ? 24 : 26);
  }
  assert.equal(queries, 0);
  for (const [ide, api] of [['26.0.1', '26'], ['6.1.1', '24']]) {
    await install(ide, api);
    await assert.rejects(check('27.0.0'), { code: 'TARGET_VERSION_NOT_LISTED' });
  }
  for (const failure of ['unavailable', 'stale']) {
    scenario = failure;
    await assert.rejects(check('27.0.0'), { code: 'TARGET_RELEASE_UNVERIFIED' });
  }

  scenario = 'published';
  const published = await check('27.0.0');
  assert.equal(published.devecoCompatibility.requiredVersion, '27.0.0.100');
  assert.equal(published.sdkCompatibility.status, 'TOO_OLD');
  assert.equal(published.targetResolution.apiLevel, 27);
  assert.equal(published.targetResolution.evidence.versionUrl, site + 'overview-2700');
  scenario = 'beta-only';
  assert.equal((await check('27.0.0')).targetResolution.sdkVersion, '27.0.0(27) Beta1');
  const previousQueries = queries;
  await install('27.0.0', '27');
  assert.equal((await check('27')).status, 'COMPLETE');
  assert.equal((await check('27.0.0')).status, 'COMPLETE');
  assert.equal(queries, previousQueries);
});

test('environment output creates its parent and retains the existing JSON envelope; empty versions are null', async t => {
  const { home, sdk, dir } = await fixture(t);
  const outputPath = path.join(dir, 'new evidence', 'nested', 'environment.json');
  const result = await inspectEnvironment({ sdkPath: sdk, devecoHomePath: home, outputPath }, {
    probe: async () => ({ exitCode: 0, stdout: '', stderr: '', pid: 123, events: [] }),
  });
  assert.equal(result.tools.ohpm.version, null);
  assert.equal(result.tools.ohpm.process.pid, 123);
  assert.deepEqual(JSON.parse(await readFile(outputPath, 'utf8')), { ok: true, result });
  const actualOutput = path.join(dir, 'CLI output', 'environment.json');
  const actual = await execute(['inspect-environment', '--sdk', sdk, '--deveco-home', home, '--output', actualOutput]);
  assert.deepEqual(JSON.parse(await readFile(actualOutput, 'utf8')), { ok: true, result: actual });
});

test('only a ready upgrade task supplies the host question about the original build', async t => {
  const { dir, sdk, home } = await fixture(t);
  const { taskFile } = await execute(['init-task', '--task-root', dir, '--project', dir, '--mode', 'upgrade']);
  await execute(['register-project', '--task', taskFile, '--project', dir, '--mode', 'deprecated']);
  const options = { projectPath: dir, targetVersion: '26', sdkPath: sdk, devecoHomePath: home };
  const inspect = (mode, exitCode) => inspectTaskToolchain(taskFile, { ...options, mode },
    () => inspectEnvironment(options, { platform: 'darwin', env: {}, probe: async () => ({ exitCode }) }));
  const upgrade = await inspect('upgrade', 0);
  assert.equal(upgrade.status, 'COMPLETE');
  assert.match(upgrade.baselineBuildPrompt.question, /DevEco Studio/);
  assert.match(upgrade.baselineBuildPrompt.question, /原 target/);
  assert.match(upgrade.baselineBuildPrompt.question, /API 升级影响另行扫描评估/);
  assert.match(upgrade.baselineBuildPrompt.question, /按需补建 Native 模块/);
  assert.deepEqual(upgrade.baselineBuildPrompt.options, ['直接扫描并评估（默认）', '同时验证原工程能否编译']);
  assert.equal((await inspect('upgrade', 1)).baselineBuildPrompt, undefined);
  assert.equal((await inspect('deprecated', 0)).baselineBuildPrompt, undefined);
});

test('environment SDK fallback accepts root, default and physical aliases without Python or metadata shell probes', async t => {
  const { sdk, home, dir } = await fixture(t);
  const alias = path.join(dir, 'SDK 别名');
  await symlink(sdk, alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const input of [sdk, path.join(sdk, 'default'), alias]) {
    const commands = [];
    const result = await inspectEnvironment({}, { platform:'darwin', env:{ DEVECO_SDK_HOME:input, DEVECO_HOME:home },
      probe:async (command, args) => { commands.push({command,args}); return {exitCode:0,stdout:'version',stderr:''}; } });
    assert.equal(await realpath(result.sdkDefaultRoot), await realpath(path.join(sdk, 'default')));
    assert.equal(await realpath(result.sdkPackagePath), await realpath(path.join(sdk, 'default', 'sdk-pkg.json')));
    assert.equal(commands.length,4);
    assert.ok(commands.every(call => call.command === process.execPath || ['java','ohpm','hvigorw'].includes(path.basename(call.command))));
    assert.ok(commands.every(call => !call.args.includes('install')));
  }
});

test('explicit SDK wins over environment; missing and invalid explicit paths never fall back', async t => {
  const { sdk, dir } = await fixture(t), missing = path.join(dir, 'missing SDK');
  const probe = async () => ({exitCode:0,stdout:'version',stderr:''});
  const result = await inspectEnvironment({sdkPath:sdk}, {env:{DEVECO_SDK_HOME:missing},probe});
  assert.equal(result.sdkRoot,sdk);
  const outputPath = path.join(dir,'not-created','environment.json');
  await assert.rejects(inspectEnvironment({sdkPath:missing,outputPath}, {env:{DEVECO_SDK_HOME:sdk},probe}), {code:'SDK_ROOT_INVALID'});
  await assert.rejects(readFile(outputPath), {code:'ENOENT'});
  await assert.rejects(inspectEnvironment({outputPath}, {platform:'win32',env:{},probe}), error => {
    assert.equal(error.code,'SDK_PATH_REQUIRED'); assert.match(error.message,/--sdk/); assert.match(error.message,/DEVECO_SDK_HOME/);
    assert.match(error.message,/DevEco Studio 安装根目录/);
    assert.match(error.message,/等待用户提供路径/); assert.match(error.message,/不要在本机搜索/); return true;
  });
  await assert.rejects(readFile(outputPath), {code:'ENOENT'});
  await assert.rejects(inspectEnvironment({sdkPath:''}, {env:{DEVECO_SDK_HOME:sdk},probe}), {code:'SDK_PATH_REQUIRED'});
});

test('CLI can inspect from DEVECO_SDK_HOME without a shell-expanded sdk argument', async t => {
  const { sdk, home, dir } = await fixture(t, process.platform);
  const entry = fileURLToPath(new URL('../bin/harmony-api-scan.mjs',import.meta.url));
  const output = path.join(dir,'新诊断','environment.json');
  const result = spawnSync(process.execPath,[entry,'inspect-environment','--deveco-home',home,'--output',output], {
    env:{...process.env,DEVECO_SDK_HOME:path.join(sdk,'default')},encoding:'utf8',shell:false,timeout:30000,
  });
  assert.equal(result.status,0,result.stderr);
  const saved = JSON.parse(await readFile(output,'utf8'));
  assert.deepEqual(saved,JSON.parse(result.stdout));
  assert.equal(saved.result.sdkPackagePath,path.join(sdk,'default','sdk-pkg.json'));
});

test('missing paths return SDK_PATH_REQUIRED and ask choices without searching nearby installations', async t => {
  const { dir } = await fixture(t, process.platform);
  const entry = fileURLToPath(new URL('../bin/harmony-api-scan.mjs', import.meta.url));
  const preload = fileURLToPath(new URL('./fixtures/no-deveco-install.cjs', import.meta.url));
  const output = path.join(dir, 'environment.json');
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !['DEVECO_HOME', 'DEVECO_SDK_HOME'].includes(name.toUpperCase())));

  for (const platform of ['darwin', 'win32']) {
    const result = spawnSync(process.execPath, ['--require', preload, entry, 'inspect-environment', '--output', output], {
      cwd: dir, env: { ...inherited, TEST_DEVECO_PLATFORM: platform }, encoding: 'utf8', shell: false, timeout: 30_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout || result.stderr);
    const { error } = JSON.parse(result.stderr);
    assert.equal(error.code, 'SDK_PATH_REQUIRED', result.stderr);
    assert.deepEqual(error.details.options, ['提供 SDK 路径', '提供 DevEco Studio 安装路径', '停止本次任务']);
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }

});

test('either environment variable resolves the bundled pair on macOS and Windows', async t => {
  for (const platform of ['darwin', 'win32']) {
    const { app, home, sdk } = await fixture(t, platform);
    const contentsRoot = await realpath(home);
    const inputs = [
      { DEVECO_HOME: home },
      { DEVECO_SDK_HOME: sdk },
      { DEVECO_SDK_HOME: path.join(sdk, 'default') },
    ];
    if (platform === 'darwin') inputs.push({ DEVECO_HOME: app });
    for (const env of inputs) {
      const result = await inspectEnvironment({}, { platform, env, probe: async () => ({ exitCode: 0 }) });
      assert.equal(result.status, 'COMPLETE');
      assert.equal(result.contentsRoot, contentsRoot);
      assert.equal(result.processEnvironment.DEVECO_HOME, contentsRoot);
      assert.equal(await realpath(result.sdkRoot), await realpath(sdk));
      assert.equal(result.processEnvironment.DEVECO_SDK_HOME, result.sdkRoot);
    }
  }
});

test('DEVECO_HOME accepts a directory alias to a macOS application bundle', async t => {
  const { app, home, sdk, dir } = await fixture(t);
  const alias = path.join(dir, 'active-ide');
  await symlink(app, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const result = await inspectEnvironment({}, {
    platform: 'darwin', env: { DEVECO_HOME: alias }, probe: async () => ({ exitCode: 0 }),
  });
  assert.equal(result.status, 'COMPLETE');
  assert.equal(result.contentsRoot, await realpath(home));
  assert.equal(await realpath(result.sdkRoot), await realpath(sdk));
});

test('DEVECO_SDK_HOME infers the owning IDE through an SDK alias or an SDK linked into the IDE', async t => {
  for (const platform of ['darwin', 'win32']) {
    const { home, sdk, dir } = await fixture(t, platform);
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    const alias = path.join(dir, 'active-sdk');
    await symlink(sdk, alias, linkType);
    const inspect = input => inspectEnvironment({}, {
      platform, env: { DEVECO_SDK_HOME: input }, probe: async () => ({ exitCode: 0 }),
    });
    const fromAlias = await inspect(path.join(alias, 'default'));
    assert.equal(fromAlias.contentsRoot, await realpath(home));
    assert.equal(fromAlias.status, 'COMPLETE');

    const otherHome = path.join(dir, 'other-install');
    const externalSdk = path.join(otherHome, 'sdk');
    await mkdir(otherHome);
    await writeFile(path.join(otherHome, 'product-info.json'), JSON.stringify({ version: '6.1.1.280' }));
    await rename(sdk, externalSdk);
    await symlink(externalSdk, sdk, linkType);
    const fromInstall = await inspect(sdk);
    assert.equal(fromInstall.contentsRoot, await realpath(home));
    assert.equal(fromInstall.status, 'COMPLETE');
  }
});

test('a regular file at the macOS fixed app path returns SDK_PATH_REQUIRED with ask options', async t => {
  const { dir } = await fixture(t);
  const macDefaultApp = path.join(dir, 'ordinary-file.app');
  await writeFile(macDefaultApp, 'not an installation');
  const outputPath = path.join(dir, 'environment.json');
  await assert.rejects(inspectEnvironment({ outputPath }, { platform: 'darwin', macDefaultApp, env: {} }), error => {
    assert.equal(error.code, 'SDK_PATH_REQUIRED');
    assert.deepEqual(error.details.options, ['提供 SDK 路径', '提供 DevEco Studio 安装路径', '停止本次任务']);
    return true;
  });
  await assert.rejects(readFile(outputPath), { code: 'ENOENT' });
});

test('macOS uses only the fixed app without configured paths and preserves invalid-path diagnostics', async t => {
  const { app, home, sdk, dir } = await fixture(t);
  const options = { platform: 'darwin', env: {}, macDefaultApp: app, probe: async () => ({ exitCode: 0 }) };
  const result = await inspectEnvironment({}, options);
  assert.equal(result.status, 'COMPLETE');
  assert.equal(result.contentsRoot, await realpath(home));
  assert.equal(await realpath(result.sdkRoot), await realpath(sdk));
  const missing = path.join(dir, 'absent');
  for (const env of [{ DEVECO_HOME: missing }, { DEVECO_SDK_HOME: missing }])
    await assert.rejects(inspectEnvironment({}, { ...options, env }), { code: 'SDK_ROOT_INVALID' });
  await rm(path.join(sdk, 'default', 'sdk-pkg.json'));
  await assert.rejects(inspectEnvironment({}, options), { code: 'SDK_ROOT_INVALID' });
});

test('CLI task recheck uses the new IDE bundled SDK and keeps the initial environment evidence', async t => {
  const older = await fixture(t, process.platform);
  const newer = await fixture(t, process.platform);
  const olderMetadataDirectory = process.platform === 'darwin' ? path.join(older.home, 'Resources') : older.home;
  await writeFile(path.join(olderMetadataDirectory, 'product-info.json'), JSON.stringify({ version: '6.1.1.280' }));
  await writeFile(path.join(older.sdk, 'default', 'sdk-pkg.json'), JSON.stringify({
    data: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' },
  }));

  const { taskFile, taskDirectory } = await execute(['init-task', '--task-root', older.dir, '--project', older.dir]);
  const entry = fileURLToPath(new URL('../bin/harmony-api-scan.mjs', import.meta.url));
  const args = [entry, 'inspect-environment', '--task', taskFile, '--mode', 'upgrade', '--project', older.dir, '--to', '26'];
  const env = { ...process.env, DEVECO_HOME: older.home, DEVECO_SDK_HOME: older.sdk };
  const inspect = (...flags) => {
    const result = spawnSync(process.execPath, [...args, ...flags], { env, encoding: 'utf8', shell: false, timeout: 30_000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };

  const initialOutput = path.join(taskDirectory, 'environment-initial.json');
  const initial = inspect('--output', initialOutput);
  assert.equal(initial.result.sdkRoot, older.sdk);
  assert.equal(initial.result.devecoCompatibility.status, 'TOO_OLD');
  assert.equal(initial.result.sdkCompatibility.status, 'TOO_OLD');
  assert.equal(JSON.parse(await readFile(taskFile, 'utf8')).toolchainBlocks.length, 1);

  const suppliedHome = process.platform === 'darwin' ? newer.app : newer.home;
  const bundledSdk = path.join(suppliedHome, ...(process.platform === 'darwin' ? ['Contents', 'sdk'] : ['sdk']));
  const recheckOutput = path.join(taskDirectory, 'environment-recheck.json');
  const recheck = inspect('--deveco-home', suppliedHome, '--sdk', bundledSdk, '--output', recheckOutput);
  assert.equal(recheck.result.contentsRoot, await realpath(newer.home));
  assert.equal(recheck.result.sdkRoot, newer.sdk);
  assert.equal(recheck.result.devecoCompatibility.status, 'COMPATIBLE');
  assert.equal(recheck.result.sdkCompatibility.status, 'COMPATIBLE');
  assert.deepEqual(JSON.parse(await readFile(taskFile, 'utf8')).toolchainBlocks, []);
  assert.deepEqual(JSON.parse(await readFile(initialOutput, 'utf8')), initial);
  assert.deepEqual(JSON.parse(await readFile(recheckOutput, 'utf8')), recheck);
});
