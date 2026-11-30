import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { detectThirdPartyLibs, verifyThirdPartyInputs, isRnohPackage } from '../third-party/libs.mjs';
import { createScanBatch } from '../../shared/platform/artifact-layout.mjs';
import { runDevEcoScan } from '../core/scan-runner.mjs';

async function project(t, files = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return { root };
}

const storeModuleJson = (min, target, compile = '5.0.0.66', type = 'OpenHarmony') => JSON.stringify({
  app: { bundleName: 'com.example.lib', minAPIVersion: min, targetAPIVersion: target, compileSdkVersion: compile, compileSdkType: type },
  module: { name: 'library', type: 'har' },
});

test('behavior scan publishes lock-only direct dependencies with per-version module provenance', async t => {
  const edge = version => ({ version, specifier: version });
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': JSON.stringify({
      modules: {
        app: { dependencies: { sdk: edge('1.0.0'), local: edge('file:local'), archive: edge('file:libs/sdk.har') } },
        feature: { dependencies: { sdk: edge('2.0.0') }, devDependencies: { tools: edge('1.0.0'), '@ohos/hypium': edge('1.0.21') } },
        other: { dynamicDependencies: { sdk: edge('1.0.0') } },
      },
      packages: { 'sdk@1.0.0': { dependencies: { indirect: '1.0.0' } } },
    }),
    'local/oh-package.json5': '{}',
    // Reading this path as module.json would fail. The new behavior scan never opens it.
    'oh_modules/.ohpm/sdk@1.0.0/oh_modules/sdk/src/main/module.json/marker': '',
    'oh_modules/.ohpm/sdk@1.0.0/oh_modules/sdk/src/main/ets/index.ets': 'showToast();',
  });
  const outputDirectory = path.join(root, 'output');
  await mkdir(outputDirectory);
  const layout = await createScanBatch(root, outputDirectory, { mode: 'upgrade' });
  const result = await runDevEcoScan({ project: { root, sourceFiles: [], modules: [], sourceSnapshot: 'snapshot' },
    toolchain: {}, rules: [], range: {}, outputDirectory, mode: 'upgrade', batchId: layout.batchId });
  const { thirdPartyLibs } = JSON.parse(await readFile(result.scanJson, 'utf8'));
  assert.equal(thirdPartyLibs.scope, 'DIRECT_DEPENDENCIES');
  assert.equal(thirdPartyLibs.localModuleCount, 1);
  assert.deepEqual(thirdPartyLibs.libs.map(lib => [lib.name, lib.version, lib.versionResolved, lib.modules]), [
    ['archive', 'file:libs/sdk.har', false, ['app']],
    ['sdk', '1.0.0', true, ['app', 'other']],
    ['sdk', '2.0.0', true, ['feature']],
    ['tools', '1.0.0', true, ['feature']],
  ]);
  assert.ok(thirdPartyLibs.libs.every(lib => !('apiVersions' in lib) && !('usage' in lib)));
  // The system library is guaranteed by the system side: counted as a fact, never listed.
  assert.equal(thirdPartyLibs.systemLibraryCount, 1);
  assert.ok(thirdPartyLibs.libs.every(lib => lib.name !== '@ohos/hypium'));
});

test('the module-lock fallback matches exact declarations and leaves stale or missing versions unresolved', async t => {
  const { root } = await project(t, {
    'oh-package.json5': '{dependencies:{sdk:"^2.0.0", lib:"^1.0.0"}}',
    'oh-package-lock.json5': JSON.stringify({
      specifiers: { 'sdk@^1.0.0': 'sdk@1.0.0', 'lib@^1.0.0': 'lib@1.4.1', 'indirect@1.0.0': 'indirect@1.0.0' },
      packages: { 'sdk@1.0.0': { name: 'sdk', version: '1.0.0' }, 'lib@1.4.1': { name: 'lib', version: '1.4.1' },
        'indirect@1.0.0': { name: 'indirect', version: '1.0.0' } },
    }),
    'feature/oh-package.json5': '{dependencies:{sdk:"2.0.0", local:"file:../local"}}',
    'local/oh-package.json5': '{}',
    'local-only/oh-package.json5': '{dependencies:{local:"file:../local"}}',
  });
  const config = { root, modules: ['feature', 'local-only'].map(name => ({ root: path.join(root, name) })) };
  const result = await detectThirdPartyLibs(config, { directOnly: true });
  assert.equal(result.summary.status, 'MODULE_LOCK_FALLBACK');
  assert.equal(result.summary.localModuleCount, 1);
  assert.deepEqual(result.summary.libs.map(lib => [lib.name, lib.version, lib.versionResolved, lib.modules]), [
    ['lib', '1.4.1', true, ['.']],
    ['sdk', '', false, ['.', 'feature']],
  ]);
  assert.match(result.summary.gaps.join('\n'), /feature的 oh-package-lock.json5 缺失/);
  assert.doesNotMatch(result.summary.gaps.join('\n'), /local-only/);
  await verifyThirdPartyInputs(result);
  await writeFile(path.join(root, 'oh-package-lock.json5'), '{}');
  await assert.rejects(verifyThirdPartyInputs(result), { code: 'SOURCE_CHANGED_DURING_SCAN' });
  const refreshed = await detectThirdPartyLibs(config, { directOnly: true });
  assert.match(refreshed.summary.gaps.join('\n'), /工程根目录的 oh-package-lock.json5/);
});

test('flags a missing lock instead of scanning an uninstalled project', async t => {
  const { root } = await project(t);
  const result = await detectThirdPartyLibs({ root });
  assert.equal(result.summary.status, 'NO_LOCK');
  assert.equal(result.summary.libCount, 0);
  assert.equal(result.summary.localModuleCount, 0);
  assert.match(result.summary.gaps[0], /ohpm install/);
  assert.equal(result.summary.fingerprint, null);
});

test('inventories every resolved version, counts in-project local modules, and excludes RNOH packages and system libraries', async t => {
  const lock = `{
    // ohpm lock with comments and trailing commas
    "overrides": { "lodash": "4.0.0" },
    "packages": { "local-har@file:./libs/local.har": { "storePath": "oh_modules/.ohpm/local-har@extracted" } },
    "modules": {
      "entry": {
        "dependencies": {
          "@ohos/lottie": { "specifier": "^2.0.0", "version": "2.0.0" },
          "@rnoh/react-native-openharmony": { "specifier": "0.72.2", "version": "0.72.2" },
          "@react-native-oh/react-native-harmony": { "specifier": "^0.72.0", "version": "0.72.6" },
        },
        "devDependencies": {},
        "dynamicDependencies": {},
      },
      "commons": {
        "dependencies": {
          "@ohos/lottie": { "specifier": "^2.0.0", "version": "2.0.0" },
          "lib-native": { "specifier": "^1.0.0", "version": "1.0.0" },
        },
        "devDependencies": { "@ohos/hypium": { "specifier": "1.0.19", "version": "1.0.19" } },
        "dynamicDependencies": {},
      },
      "feature": {
        "dependencies": {
          "lib-native": { "specifier": "^1.1.0", "version": "1.1.0" },
          "local-har": { "specifier": "file:./libs/local.har", "version": "file:./libs/local.har" },
          "local-mod": { "specifier": "file:../folder", "version": "file:../folder" },
          "in-project": { "specifier": "file:./features/local", "version": "file:features/local" },
        },
        "devDependencies": {},
        "dynamicDependencies": {},
      },
    },
  }`;
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': lock,
    [`oh_modules/.ohpm/@ohos+lottie@2.0.0/oh_modules/@ohos/lottie/src/main/module.json`]: storeModuleJson(12, 12),
    [`oh_modules/.ohpm/@ohos+lottie@2.0.0/oh_modules/@ohos/lottie/src/main/ets/index.ets`]: 'export default {}',
    [`oh_modules/.ohpm/lib-native@1.0.0/oh_modules/lib-native/src/main/module.json`]: storeModuleJson(12, 50100018, '5.1.0.125', 'HarmonyOS'),
    [`oh_modules/.ohpm/lib-native@1.1.0/oh_modules/lib-native/src/main/module.json`]: storeModuleJson(11, 11),
    [`oh_modules/.ohpm/@ohos+hypium@1.0.19/oh_modules/@ohos/hypium/src/main/module.json`]: storeModuleJson(12, 12),
    [`oh_modules/.ohpm/local-har@extracted/oh_modules/local-har/src/main/module.json`]: storeModuleJson(12, 50005017, '5.0.5.160', 'HarmonyOS'),
  });
  const result = await detectThirdPartyLibs({ root });
  const summary = result.summary;
  assert.equal(summary.status, 'COMPLETE');
  assert.equal(summary.schemaVersion, 3);
  assert.equal(summary.excludedCount, 2);
  assert.equal(summary.overrideCount, 1);
  assert.match(summary.gaps.join(' '), /overrides/);

  const byKey = new Map(summary.libs.map(lib => [`${lib.name}@${lib.version}`, lib]));
  assert.equal(summary.libCount, summary.libs.length);
  assert.equal(byKey.size, 5);

  // Same name and version declared by two modules merges; the multi-version pair stays separate.
  const lottie = byKey.get('@ohos/lottie@2.0.0');
  assert.deepEqual(lottie.modules, ['commons', 'entry']);
  assert.deepEqual(lottie.depTypes, ['Dependencies']);
  assert.equal(lottie.readStatus, 'OK');
  assert.equal(lottie.form, 'SOURCE');
  assert.equal(lottie.targetApiLevel, 12);
  assert.equal(lottie.analysisState, 'ANALYSIS_ELIGIBLE');

  // Composite encoding 50100018 normalizes to API 18 instead of comparing as a huge number.
  const nativeFirst = byKey.get('lib-native@1.0.0');
  assert.equal(nativeFirst.targetApiLevel, 18);
  assert.equal(nativeFirst.apiVersions.compileSdkType, 'HarmonyOS');
  assert.equal(nativeFirst.form, 'BINARY');
  assert.equal(nativeFirst.analysisState, 'LISTED_ONLY');
  assert.equal(byKey.get('lib-native@1.1.0').targetApiLevel, 11);

  // A system library is guaranteed by the system side: counted, never listed, and nothing of it is read.
  assert.equal(summary.systemLibraryCount, 1);
  assert.equal(byKey.has('@ohos/hypium@1.0.19'), false);

  // A file: HAR is read from the store path ohpm recorded in lock.packages, like a remote package.
  const localHar = byKey.get('local-har@file:./libs/local.har');
  assert.equal(localHar.form, 'LOCAL_HAR');
  assert.equal(localHar.readStatus, 'OK');
  assert.equal(localHar.targetApiLevel, 17);
  assert.equal(localHar.sourceAvailable, false);
  assert.equal(localHar.analysisState, 'LISTED_ONLY');
  // A source directory outside the project's own source territory stays listed as a dependency.
  const localModule = byKey.get('local-mod@file:../folder');
  assert.equal(localModule.form, 'LOCAL_MODULE');
  assert.equal(localModule.readStatus, 'SOURCE_OUTSIDE_PROJECT');
  assert.equal(localModule.sourceAvailable, true);
  assert.equal(localModule.analysisState, 'ANALYSIS_ELIGIBLE');
  // A source directory inside the project is project code: counted, never listed.
  assert.equal(byKey.has('in-project@file:features/local'), false);
  assert.equal(summary.localModuleCount, 1);

  // The lock itself and each readable module.json (remote packages and the extracted HAR) feed the fingerprint.
  assert.equal(result.files.length, 5);
  const verify = await verifyThirdPartyInputs(result);
  assert.equal(verify, undefined);
  const tampered = { files: [...result.files.slice(1), { file: result.files[0].file, hash: '0'.repeat(64) }] };
  await assert.rejects(verifyThirdPartyInputs(tampered), error => error.code === 'SOURCE_CHANGED_DURING_SCAN');
});

test('classifies source by implementation files rather than by directory presence', async t => {
  const store = name => `oh_modules/.ohpm/${name}@1.0.0`;
  const remote = (name, files) => Object.fromEntries(Object.entries(files).map(([file, content]) => [`${store(name)}/oh_modules/${name}/${file}`, content]));
  const names = ['bytecode-har', 'pure-js', 'native', 'examples-only'];
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': JSON.stringify({ modules: { entry: { dependencies: Object.fromEntries(names.map(name => [name, { specifier: '1.0.0', version: '1.0.0' }])) } } }),
    ...remote('bytecode-har', { 'src/main/module.json': storeModuleJson(12, 50100018), 'Index.d.ets': 'export {}',
      'ets/modules.abc': 'bytecode', 'src/main/ets/components/Panel.d.ets': 'export declare class Panel', 'hvigorfile.ts': 'export {}' }),
    ...remote('pure-js', { 'package.json': '{}', 'index.js': 'module.exports = {}', 'src/index.ts': 'export {}',
      'types/index.d.ts': 'export declare const x: number', 'node_modules/dep/index.js': 'module.exports = {}',
      'example/demo.ets': 'export {}', 'test/a.spec.js': 'export {}', 'build/cache.js': 'export {}' }),
    ...remote('native', { 'src/main/module.json': storeModuleJson(12, 12), 'src/main/cpp/lib.cpp': 'int main() {}', 'include/api.h': '#pragma once' }),
    ...remote('examples-only', { 'src/main/module.json': storeModuleJson(12, 12), 'example/index.ets': 'export {}' }),
  });
  const result = await detectThirdPartyLibs({ root });
  const byName = new Map(result.summary.libs.map(lib => [lib.name, lib]));
  // Real bytecode HARs publish src/main/ets with declarations only next to their .abc.
  assert.equal(byName.get('bytecode-har').form, 'BINARY');
  assert.equal(byName.get('bytecode-har').sourceFileCount, 0);
  assert.equal(byName.get('bytecode-har').analysisState, 'LISTED_ONLY');
  // A pure JS/TS package has no src/main/ets; its source is the package tree itself.
  assert.equal(byName.get('pure-js').form, 'SOURCE');
  assert.equal(byName.get('pure-js').sourceFileCount, 2);
  assert.equal(byName.get('pure-js').analysisState, 'ANALYSIS_ELIGIBLE');
  assert.equal(byName.get('native').form, 'SOURCE');
  assert.equal(byName.get('native').sourceFileCount, 2);
  // Examples, tests, nested dependencies and build outputs are not the library's implementation.
  assert.equal(byName.get('examples-only').form, 'BINARY');
  assert.deepEqual(result.sources.get('pure-js@1.0.0').map(file => path.relative(root, file).split(path.sep).join('/')).sort(),
    ['oh_modules/.ohpm/pure-js@1.0.0/oh_modules/pure-js/index.js', 'oh_modules/.ohpm/pure-js@1.0.0/oh_modules/pure-js/src/index.ts']);
  assert.equal(result.sources.has('bytecode-har@1.0.0'), true);
  // The file lists stay out of the published inventory.
  assert.equal(Object.hasOwn(result.summary, 'sources'), false);
  assert.equal(Object.hasOwn(byName.get('pure-js'), 'sources'), false);
});

test('distinguishes missing store entries, missing manifests, and unparsable manifests', async t => {
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': JSON.stringify({ modules: { entry: { dependencies: {
      'gone': { specifier: '1.0.0', version: '1.0.0' },
      'no-manifest': { specifier: '1.0.0', version: '2.0.0' },
      'bad-json': { specifier: '1.0.0', version: '3.0.0' },
    }, devDependencies: {}, dynamicDependencies: {} } } }),
    'oh_modules/.ohpm/no-manifest@2.0.0/oh_modules/no-manifest/.keep': '',
    'oh_modules/.ohpm/bad-json@3.0.0/oh_modules/bad-json/src/main/module.json': '{ app: broken',
  });
  const summary = (await detectThirdPartyLibs({ root })).summary;
  const byKey = new Map(summary.libs.map(lib => [lib.name, lib]));
  assert.equal(byKey.get('gone').readStatus, 'NOT_INSTALLED');
  assert.match(summary.gaps.join(' '), /gone@1\.0\.0 未安装/);
  assert.equal(byKey.get('no-manifest').readStatus, 'MODULE_JSON_MISSING');
  assert.equal(byKey.get('bad-json').readStatus, 'MODULE_JSON_UNPARSABLE');
  assert.equal(byKey.get('bad-json').targetApiLevel, undefined);
});

test('reads file: HAR packages from the recorded store path and lists only non-project local modules', async t => {
  const elsewhere = await mkdtemp(path.join(os.tmpdir(), 'third-party-store-'));
  t.after(() => rm(elsewhere, { recursive: true, force: true }));
  await mkdir(path.join(elsewhere, 'oh_modules/har-elsewhere/src/main'), { recursive: true });
  await writeFile(path.join(elsewhere, 'oh_modules/har-elsewhere/src/main/module.json'), storeModuleJson(12, 12));
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': JSON.stringify({ modules: { entry: { dependencies: {
      'har-no-manifest': { specifier: 'file:./libs/no-manifest.har', version: 'file:./libs/no-manifest.har' },
      'har-bad-json': { specifier: 'file:./libs/bad-json.har', version: 'file:./libs/bad-json.har' },
      'har-gone': { specifier: 'file:./libs/gone.har', version: 'file:./libs/gone.har' },
      'har-elsewhere': { specifier: 'file:./libs/elsewhere.har', version: 'file:./libs/elsewhere.har' },
      'vendored': { specifier: 'file:oh_modules/.ohpm/vendored@1.0.0/oh_modules/vendored', version: 'file:oh_modules/.ohpm/vendored@1.0.0/oh_modules/vendored' },
    }, devDependencies: {}, dynamicDependencies: {} } },
    packages: {
      'har-no-manifest@file:./libs/no-manifest.har': { storePath: 'oh_modules/.ohpm/har-no-manifest@extracted' },
      'har-bad-json@file:./libs/bad-json.har': { storePath: 'oh_modules/.ohpm/har-bad-json@extracted' },
      // Only store paths inside the project are followed; a manifest next to the project is never read.
      'har-elsewhere@file:./libs/elsewhere.har': { storePath: `../${path.basename(elsewhere)}` },
    } }),
    'oh_modules/.ohpm/har-no-manifest@extracted/oh_modules/har-no-manifest/.keep': '',
    'oh_modules/.ohpm/har-bad-json@extracted/oh_modules/har-bad-json/src/main/module.json': '{ app: broken',
  });
  const summary = (await detectThirdPartyLibs({ root })).summary;
  const byName = new Map(summary.libs.map(lib => [lib.name, lib]));
  assert.equal(summary.libCount, 5);
  assert.equal(byName.get('har-no-manifest').readStatus, 'MODULE_JSON_MISSING');
  assert.equal(byName.get('har-bad-json').readStatus, 'MODULE_JSON_UNPARSABLE');
  assert.equal(byName.get('har-gone').readStatus, 'NOT_INSTALLED');
  assert.equal(byName.get('har-elsewhere').readStatus, 'NOT_INSTALLED');
  assert.equal(byName.get('har-elsewhere').form, 'LOCAL_HAR');
  assert.equal(summary.gaps.filter(gap => gap.includes('未安装')).length, 2);
  // A file: directory under the dependency store is not project source even though it sits inside the root.
  assert.equal(byName.get('vendored').readStatus, 'SOURCE_OUTSIDE_PROJECT');
  assert.equal(summary.localModuleCount, 0);
});

test('counts a registered module root outside the project as project source', async t => {
  const external = await mkdtemp(path.join(os.tmpdir(), 'third-party-ext-'));
  t.after(() => rm(external, { recursive: true, force: true }));
  const declared = `file:../${path.basename(external)}`;
  const { root } = await project(t, { 'oh_modules/.ohpm/lock.json5': JSON.stringify({ modules: { entry: { dependencies: {
    'ext': { specifier: declared, version: declared } } } } }) });
  // Unknown to the project, the directory is a dependency this scan never sees.
  const listed = (await detectThirdPartyLibs({ root })).summary;
  assert.equal(listed.localModuleCount, 0);
  assert.equal(listed.libs[0].readStatus, 'SOURCE_OUTSIDE_PROJECT');
  // Registered as a module, the scanner reads it as project code, so it is only counted.
  const counted = (await detectThirdPartyLibs({ root, sourceScope: { modules: [{ name: 'ext', root: external }] } })).summary;
  assert.equal(counted.libCount, 0);
  assert.equal(counted.libs.length, 0);
  assert.equal(counted.localModuleCount, 1);
});

test('reports an unparsable lock without aborting the scan pipeline', async t => {
  const { root } = await project(t, { 'oh_modules/.ohpm/lock.json5': '{ not json ]' });
  const result = await detectThirdPartyLibs({ root });
  assert.equal(result.summary.status, 'LOCK_UNPARSABLE');
  assert.match(result.summary.gaps[0], /无法解析/);
  assert.equal(result.summary.localModuleCount, 0);
  assert.ok(result.summary.fingerprint);
});

test('marks RNOH framework packages by name regardless of install form', () => {
  assert.equal(isRnohPackage('@rnoh/react-native-openharmony'), true);
  assert.equal(isRnohPackage('@react-native-oh/react-native-harmony'), true);
  assert.equal(isRnohPackage('@ohos/lottie'), false);
});

test('leaves a linked package outside the ohpm store unread', async t => {
  const { root } = await project(t, {
    'oh_modules/.ohpm/lock.json5': JSON.stringify({ modules: { '.': { dependencies: { linked: { version: '1.0.0' } } } } }),
    'outside/src/main/module.json': storeModuleJson(12, 18),
    'outside/index.js': 'export const sample = 1;',
  });
  const parent = path.join(root, 'oh_modules', '.ohpm', 'linked@1.0.0', 'oh_modules');
  await mkdir(parent, { recursive: true });
  await symlink(path.join(root, 'outside'), path.join(parent, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const { summary, sources, files } = await detectThirdPartyLibs({ root });
  assert.equal(summary.libs[0].readStatus, 'STORE_OUTSIDE_PROJECT');
  assert.equal(sources.has('linked@1.0.0'), false);
  assert.equal(files.length, 1);
});
