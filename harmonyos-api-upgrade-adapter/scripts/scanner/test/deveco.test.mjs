import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, rename, writeFile, readFile, readdir, rm, realpath, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { discoverDevEco, validateTargetCoverage } from '../core/deveco.mjs';
import { execute, resolveScanTargetVersion } from '../core/cli.mjs';
import { buildSdkCatalog } from '../core/sdk-deprecations.mjs';
import { compileRules, loadDevEcoRules } from '../core/rules.mjs';
import { assertUpgradeRange, parseVersion } from '../../shared/platform/version.mjs';
import { discoverScanVersions } from '../../shared/platform/scan-versions.mjs';
import { DEPRECATED_HEADERS, parseCsv, UPGRADE_HEADERS } from '../../shared/format/csv.mjs';
import { readTask } from '../../shared/platform/task-context.mjs';
import { main as report } from '../../report/cli.mjs';
import { main as csvTool } from '../../csv/cli.mjs';

function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const fileName = Buffer.from(name);
    const content = Buffer.from(value);
    const compressed = deflateRawSync(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    locals.push(local, fileName, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10); central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(content.length, 24); central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, fileName);
    offset += local.length + fileName.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDirectory, end]);
}

async function fixture(t, { scannerName = 'api-change-scan.js', scannerSource = '--startVersion --endVersion --modulePaths --sdkPath --apiModifiedPath --outputPath', resourceMode = 'directory', ideVersion = '26.0.0.821',
  sdkData = { platformVersion: '26.0.0', apiVersion: '26', releaseType: 'Release' }, archiveRules = [] } = {}) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'scanner-windows-home-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'DevEco Studio');
  const sdk = path.join(root, 'Harmony SDK');
  const files = [
    [path.join(sdk, 'default/sdk-pkg.json'), JSON.stringify({ data: sdkData })],
    [path.join(home, 'product-info.json'), JSON.stringify({ name: 'DevEco Studio', version: ideVersion })],
    [path.join(sdk, 'default/openharmony/ets/build-tools/ets-loader/node_modules/typescript/lib/typescript.js'), 'parser'],
    [path.join(sdk, 'default/hms/ets/api/@hms.test.d.ts'), 'export {};'],
    [path.join(home, `plugins/harmony/arkanalyzer-apiscan/${scannerName}`), scannerSource],
    [path.join(home, 'jbr/bin/java.exe'), 'java'],
    [path.join(home, 'tools/hvigor/bin/hvigorw.bat'), 'hvigor'],
    [path.join(home, 'tools/ohpm/bin/ohpm.cmd'), 'ohpm'],
  ];
  for (const [file, content] of files) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  if (['directory', 'mixed', 'modern-directory'].includes(resourceMode)) {
    const resource = path.join(home,
      `plugins/harmony/arkanalyzer-apiscan/resources/apiChange/${resourceMode === 'directory'
        ? 'HarmonyOS_26.0.0(26)_Release.json' : 'HarmonyOS_26.0.0_Release.json'}`);
    await mkdir(path.dirname(resource), { recursive: true });
    await writeFile(resource, '[]');
  }
  if (resourceMode === 'jar' || resourceMode === 'mixed') {
    const archive = path.join(home, 'plugins/harmony/lib/project-api-change-assistant-26.0.0.361.jar');
    await mkdir(path.dirname(archive), { recursive: true });
    await writeFile(archive, zip([
      ['apiChange/HarmonyOS_26.0.0(26)_Beta1.json', '[]'],
      ['apiChange/HarmonyOS_26.0.0(26)_Release.json', resourceMode === 'mixed' ? 'invalid duplicate' : '[]'],
      ...archiveRules,
    ]));
  }
  return { root, home, sdk };
}

test('upgrade excludes only the proven Stage entry before invoking DevEco', async t => {
  const { root, home, sdk } = await fixture(t, {
    resourceMode: 'modern-directory',
    ideVersion: '26.0.1.411',
    sdkData: { platformVersion: '26.0.1', apiVersion: '26', releaseType: 'Release' },
  });
  const rnRoot = path.join(root, 'rn');
  const project = path.join(rnRoot, 'harmony');
  const alias = path.join(root, 'project-alias');
  const analyzer = path.join(home, 'plugins', 'harmony', 'arkanalyzer-apiscan');
  const pack = path.join(analyzer, 'resources', 'apiChange');
  const received = path.join(analyzer, 'received.json');
  const stageId = 'CH2026010615012';
  const beta = '26.0.0(26) Beta1';
  const release = '26.0.0(26) Release';
  const typeScript = createRequire(import.meta.url).resolve('typescript');
  const loader = path.join(sdk, 'default', 'openharmony', 'ets', 'build-tools', 'ets-loader');
  await writeFile(path.join(loader, 'node_modules', 'typescript', 'lib', 'typescript.js'), `
    const ts = require(${JSON.stringify(typeScript)});
    module.exports = { ...ts, ScriptKind: { ...ts.ScriptKind, ETS: ts.ScriptKind.TS },
      isStructDeclaration: () => false, isEtsComponentExpression: () => false };
  `);
  await writeFile(path.join(loader, 'tsconfig.json'), '{"compilerOptions":{"lib":["es2020"]}}');

  const api = name => ({ implementLanguage: 'typeScript', completePath: 'component/test.d.ts',
    className: 'Test', interfaceType: 'method', interfaceName: name, methodDefinition: `${name}(): void` });
  const entry = (id, sdkVersion, changeTitle, changeType, affectedApis) => ({
    interfaceChanges: { id, sdkVersion, changeTitle, changeType, apiEffectiveVersion: 'NOT_ISOLATED' },
    affectedApis,
  });
  const shared = api('shared');
  const stage = entry(stageId, '7.0.0(26) Beta1', 'ArkUI接口新增仅支持Stage模型的约束', '接口定义变更',
    [shared, api('stageOnly')]);
  const resource = entry(383, '6.0.0(20) Beta1', '文本与输入、信息展示、按钮与选择、滚动与滑动、图形绘制组件接口支持Resource类型',
    '接口行为变更', [shared]);
  const other = entry('CH2026031846233', beta, '表单类组件触摸热区最小高度变更', 'UX交互行为变更', [api('other')]);
  await writeFile(path.join(pack, 'HarmonyOS_26.0.0(26)_Beta1.json'), JSON.stringify([stage, other]));
  await writeFile(path.join(pack, 'HarmonyOS_6.0.0(20)_Beta1.json'), JSON.stringify([resource]));
  for (const name of ['HarmonyOS_26.0.1_Beta1.json', 'HarmonyOS_26.0.1_Release.json', 'HarmonyOS_26.1.0_Beta1.json']) {
    await writeFile(path.join(pack, name), '[]');
  }
  await writeFile(path.join(pack, 'HarmonyOS_26.1.0_Release.json'), JSON.stringify([
    entry('future', '26.1.0 Release', '未来版本变更', '接口行为变更', [api('futureApi')]),
  ]));

  const faConfig = path.join(project, 'entry', 'src', 'main', 'config.json');
  const mutate = path.join(analyzer, 'mutate');
  const mutateRules = path.join(analyzer, 'mutate-rules');
  await writeFile(path.join(analyzer, 'api-change-scan.js'), `
    // --startVersion --endVersion --modulePaths --sdkPath --apiModifiedPath --outputPath
    const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
    const path = require('node:path');
    const get = flag => process.argv[process.argv.indexOf(flag) + 1];
    const changes = JSON.parse(readFileSync(get('--apiModifiedPath'), 'utf8'));
    writeFileSync(${JSON.stringify(received)}, JSON.stringify(changes));
    if (existsSync(${JSON.stringify(mutate)})) writeFileSync(${JSON.stringify(faConfig)}, '{}');
    if (existsSync(${JSON.stringify(mutateRules)})) appendFileSync(readFileSync(${JSON.stringify(mutateRules)}, 'utf8'), 'changed');
    const header = 'Api Definition,Language,Changed in SDK,Affected Versions,Title,Code Location,Fixed,Change Type,ChangeId';
    const rows = changes.map(item => 'api(): void,ArkTS,26.0.0(26),ALL,test,entry/src/main/ets/A.ets:1,Unfixed,API Behavior Change,' + item.interfaceChanges.id);
    writeFileSync(path.join(get('--outputPath'), 'report.csv'), [header, ...rows, ''].join('\\n'));
  `);

  await mkdir(path.join(project, 'AppScope'), { recursive: true });
  const appConfig = path.join(project, 'AppScope', 'app.json5');
  await writeFile(appConfig, '{app:{bundleName:"com.example.stage"}}');
  await writeFile(path.join(project, 'build-profile.json5'), JSON.stringify({
    app: { products: [{ name: 'default' }] }, modules: ['entry', 'library'].map(name => ({ name, srcPath: name })),
  }));
  for (const name of ['entry', 'library']) {
    const main = path.join(project, name, 'src', 'main');
    await mkdir(path.join(main, 'ets'), { recursive: true });
    await writeFile(path.join(main, 'module.json5'), JSON.stringify({ module: { name, type: name === 'entry' ? 'entry' : 'har' } }));
    await writeFile(path.join(main, 'ets', 'A.ets'), 'api();');
  }
  await symlink(project, alias, 'junction');

  async function scan(task, args = [], from = '5.1.1(19) Release', mode = 'upgrade', to = release) {
    return execute(['scan', '--task', task.taskFile, '--project', alias, '--sdk', sdk, '--deveco-home', home,
      '--from', from, '--to', to, '--mode', mode, ...args]);
  }
  const newTask = () => execute(['init-task', '--task-root', root, '--output-dir', path.join(root, 'output')]);
  const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
  const readInputNames = async () => (await readJson(received)).map(item => item.affectedApis[0].interfaceName).sort();
  const ruleInspection = await execute(['inspect-rules', '--sdk', sdk, '--deveco-home', home,
    '--from', '5.1.1(19) Release', '--to', '26', '--mode', 'upgrade']);
  assert.equal(ruleInspection.coverage.status, 'COMPLETE');
  assert.equal(ruleInspection.coverage.devecoRuleScope.mode, 'LEGACY');
  assert.equal(ruleInspection.coverage.devecoRuleScope.selectedRuleCount, 3);
  assert.equal(ruleInspection.coverage.includedRuleCount, 3);
  assert.equal(ruleInspection.coverage.devecoVersionNames['26.0.1(26) Release'], 'HarmonyOS_26.0.1_Release');

  const stageScan = await scan(await newTask(), [], '5.1.1(19) Release', 'upgrade', '26');
  assert.deepEqual(await readInputNames(), ['other', 'shared']);
  const csv = parseCsv(await readFile(stageScan.outputCsv, 'utf8'));
  assert.deepEqual(csv.headers, UPGRADE_HEADERS);
  assert.deepEqual(csv.rows.map(row => row['Rule ID']).sort(), ['383', other.interfaceChanges.id]);
  const scanJson = await readJson(stageScan.scanJson);
  const coverage = await readJson(stageScan.coverageJson);
  assert.equal(scanJson.versionResolution.scanToSdkVersion, '26.0.1(26) Release');
  assert.deepEqual(coverage.emptyRuleStages.filter(stage => stage.startsWith('26.0.1')),
    ['26.0.1(26) Beta1', '26.0.1(26) Release']);
  assert.equal(scanJson.officialComparison.missingOfficialStages, undefined);
  const indexSource = coverage.upgrade.sources.find(source => path.basename(source.file) === 'changelogs-index.json');
  assert.equal(path.basename(path.dirname(indexSource.file)), 'changelogs');
  assert.deepEqual(scanJson.codeSize.total, { physicalLines: 2, codeLines: 2 });
  assert.equal(Object.hasOwn(coverage, 'codeSize'), false);
  assert.equal(Object.hasOwn(await readJson(stageScan.diagnosticsJson), 'codeSize'), false);
  const status = scanJson.officialComparison.entries.find(item => item.ruleIds.includes(stageId));
  assert.equal(status.status, 'RULE_AVAILABLE');
  assert.equal(status.projectStatus, 'EXCLUDED_BY_PROJECT_APPLICABILITY');
  assert.ok(!scanJson.officialComparison.missing.some(item => item.id === status.id));
  assert.deepEqual(coverage.projectApplicability, scanJson.projectApplicability);
  assert.equal(coverage.includedRuleCount, 2);
  const [excluded] = scanJson.projectApplicability.excluded;
  assert.equal(scanJson.projectApplicability.excludedRuleCount, 1);
  assert.equal(excluded.ruleId, stageId);
  assert.equal(excluded.reason, 'STAGE_MODEL_CONFIRMED');
  assert.deepEqual(excluded.applicabilityProof.modules, ['entry', 'library']);
  assert.ok(excluded.applicabilityProof.configurations.some(input => input.file === appConfig));

  // Node 24.0.0 returns undefined from t.test(). Finish the missing-Ninja scans
  // and restore their shared rule pack before the FA and report cases run.
  async function checkMissingNinja() {
    const restoreTools = [];
    const task = await newTask();
    const profile = path.join(project, 'entry', 'build-profile.json5');
    const cpp = path.join(project, 'entry', 'bridge.cpp');
    const rulesFile = path.join(pack, 'HarmonyOS_26.0.0(26)_Beta1.json');
    const original = await readFile(rulesFile);
    await writeFile(profile, '{buildOption:{externalNativeOptions:{path:"CMakeLists.txt"}}}');
    await writeFile(cpp, 'void run() {}');
    const cApi = { ...api('run'), implementLanguage: 'c', methodDefinition: 'void run()' };
    await writeFile(rulesFile, JSON.stringify([stage, { ...other, affectedApis: [cApi] }]));
    const result = await scan(task, ['--native-build', 'off', '--summary']);
    assert.equal('missingRuleCount' in result, false);
    assert.equal('officialCoverageStatus' in result, false);
    const saved = await readJson(result.scanJson);
    const diagnostics = await readJson(result.diagnosticsJson);
    assert.equal(result.projectKey, path.basename(alias));
    assert.equal(diagnostics.status, 'COMPLETE_WITH_WARNINGS');
    assert.equal(diagnostics.nativeBuildFailures[0].contextReason, 'NINJA_NOT_FOUND');
    assert.deepEqual(saved.scanCoverage.nativePasses, diagnostics.nativePasses);
    assert.deepEqual((await readJson(result.coverageJson)).scanCoverage.nativePasses, diagnostics.nativePasses);
    assert.equal(saved.scanCoverage.cpp, 'FAILED');
    assert.deepEqual(saved.scanCoverage.nativePasses[0].skippedFiles, [cpp]);
    assert.ok(!saved.scannedFiles.includes('entry/bridge.cpp'));
    assert.ok(saved.scannedFiles.includes('entry/src/main/ets/A.ets'));
    assert.equal(saved.findings.length, 1);
    assert.equal(saved.findings[0].Language, 'ArkTS');
    const args = ['--task', task.taskFile, '--mode', 'upgrade'];
    const prepared = await csvTool(['prepare', ...args, '--project', project, '--project-key', result.projectKey]);
    assert.equal(prepared.rowCount, 1);
    const rendered = await report(['render', ...args]);
    assert.match(await readFile(rendered.output, 'utf8'), /entry 的 C\/C\+\+ 语义扫描未完成，跳过 1 个文件，未找到 build.ninja，已禁用自动补建，覆盖不完整/);

    // Exercise the default CLI with fixture tools. A failed compileNative must not prevent publication.
    const windows = process.platform === 'win32';
    for (const [directory, command, code] of [['ohpm', 'ohpm', 0], ['hvigor', 'hvigorw', 7]]) {
      const file = path.join(home, 'tools', directory, 'bin', windows ? command + '.cmd' : command);
      const prior = await readFile(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
      restoreTools.push(() => prior ? writeFile(file, prior) : rm(file, { force: true }));
      await writeFile(file, windows ? `@exit /b ${code}\r\n` : `#!/bin/sh\nexit ${code}\n`, { mode: 0o755 });
    }
    const auto = await scan(await newTask());
    const [failure] = (await readJson(auto.diagnosticsJson)).nativeBuildFailures;
    assert.equal(failure.mode, 'auto');
    assert.equal(failure.failureReason, 'NATIVE_BUILD_FAILED');
    assert.equal(failure.details.dependencyInstall.code, 0);
    assert.deepEqual(failure.details.dependencyInstall.args, ['install']);
    assert.equal(failure.details.code, 7);
    assert.ok(failure.details.args.includes('compileNative'));
    assert.ok(failure.details.args.includes('module=entry@default'));
    assert.equal((await readJson(auto.scanJson)).scanCoverage.nativePasses[0].failureReason, 'NATIVE_BUILD_FAILED');
    assert.deepEqual(await readFile(auto.outputCsv), await readFile(result.outputCsv));
    for (const restore of restoreTools) await restore();
    await writeFile(rulesFile, original);
    await rm(profile);
    await rm(cpp);
  }
  await checkMissingNinja();

  for (const [file, content] of [
    [faConfig, '{}'],
    [path.join(project, 'library', 'build-profile.json5'), '{apiType:"faMode"}'],
    [path.join(project, 'entry', 'src', 'main', 'ets', 'nested', 'build-profile.json5'), '{}'],
  ]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
    const nestedSource = path.basename(path.dirname(file)) === 'nested' ? path.join(path.dirname(file), 'Nested.ets') : null;
    if (nestedSource) await writeFile(nestedSource, 'api();');
    const result = await scan(await newTask());
    assert.equal((await readJson(result.scanJson)).projectApplicability.excludedRuleCount, 0);
    assert.deepEqual(await readInputNames(), ['other', 'shared', 'stageOnly']);
    await rm(file);
    if (nestedSource) await rm(nestedSource);
  }
  // Sources outside every registered module never reach DevEco and do not decide the model.
  const unknown = path.join(project, 'unknown.ets');
  await writeFile(unknown, 'api();');
  const unowned = await scan(await newTask());
  assert.equal((await readJson(unowned.scanJson)).projectApplicability.excludedRuleCount, 1);
  assert.deepEqual(await readInputNames(), ['other', 'shared']);
  await rm(unknown);

  // An enclosing application around a registered module only clears the proof when it is Stage as well.
  const shell = path.join(project, 'shell'), shellEntry = path.join(shell, 'entry');
  const shellProfile = path.join(shell, 'build-profile.json5'), shellApp = path.join(shell, 'AppScope', 'app.json5');
  const rootProfile = await readFile(path.join(project, 'build-profile.json5'), 'utf8');
  await mkdir(shell, { recursive: true });
  await rename(path.join(project, 'library'), path.join(shell, 'library'));
  await writeFile(path.join(project, 'build-profile.json5'), JSON.stringify({
    app: { products: [{ name: 'default' }] }, modules: [{ name: 'entry', srcPath: 'entry' }, { name: 'library', srcPath: 'shell/library' }],
  }));
  const shellConfigs = new Map([
    [shellProfile, JSON.stringify({
      app: { products: [{ name: 'default' }] }, modules: [{ name: 'entry', srcPath: 'entry' }, { name: 'library', srcPath: 'library' }],
    })],
    [shellApp, '{app:{bundleName:"com.example.shell"}}'],
    [path.join(shellEntry, 'src', 'main', 'module.json5'), JSON.stringify({ module: { name: 'entry', type: 'entry' } })],
    [path.join(shellEntry, 'src', 'main', 'ets', 'Shell.ets'), 'api();'],
  ]);
  for (const [file, content] of shellConfigs) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  const enclosed = (await readJson((await scan(await newTask())).scanJson)).projectApplicability.excluded[0];
  assert.equal(enclosed.reason, 'STAGE_MODEL_CONFIRMED');
  assert.deepEqual(enclosed.applicabilityProof.enclosingApplications, [shell]);
  assert.deepEqual(enclosed.applicabilityProof.modules, ['entry', 'library']);
  for (const file of [shellProfile, shellApp])
    assert.ok(enclosed.applicabilityProof.configurations.some(input => input.file === file));
  assert.deepEqual(await readInputNames(), ['other', 'shared']);
  for (const [file, content] of [
    [path.join(shellEntry, 'src', 'main', 'config.json'), '{}'],
    [path.join(shellEntry, 'build-profile.json5'), '{apiType:"faMode"}'],
    [path.join(shell, 'src', 'main', 'config.json'), '{}'],
    [shellApp, null],
    [shellApp, '{}'],
    [shellProfile, '[]'],
    [shellProfile, '{}'],
  ]) {
    await mkdir(path.dirname(file), { recursive: true });
    if (content === null) await rm(file); else await writeFile(file, content);
    const result = await scan(await newTask());
    assert.equal((await readJson(result.scanJson)).projectApplicability.excludedRuleCount, 0, `${file} = ${content}`);
    assert.deepEqual(await readInputNames(), ['other', 'shared', 'stageOnly']);
    if (shellConfigs.has(file)) await writeFile(file, shellConfigs.get(file)); else await rm(file);
  }
  await writeFile(path.join(project, 'build-profile.json5'), rootProfile);
  await rename(path.join(shell, 'library'), path.join(project, 'library'));
  await rm(shell, { recursive: true, force: true });
  const har = await scan(await newTask(), ['--project-type', 'har', '--scan-module', 'library']);
  assert.equal((await readJson(har.scanJson)).projectApplicability.excludedRuleCount, 0);
  assert.deepEqual(await readInputNames(), ['other', 'shared', 'stageOnly']);

  await rm(received);
  await writeFile(path.join(project, 'oh-package.json5'), '{dependencies:{"@rnoh/react-native-openharmony":"0.84.5"}}');
  await writeFile(path.join(rnRoot, 'package.json'), '{"dependencies":{"@react-native-oh/react-native-harmony":"0.84.5"}}');
  await writeFile(path.join(rnRoot, 'App.jsx'), '// RN app\nexport default <View />;\n');
  const outside = await scan(await newTask(), [], beta);
  const outsideJson = await readJson(outside.scanJson);
  assert.equal(outsideJson.projectApplicability.excludedRuleCount, 0);
  assert.deepEqual(outsideJson.findings, []);
  assert.deepEqual(outsideJson.codeSize.byLanguage.rnohBusinessJs, { physicalLines: 2, codeLines: 1 });
  assert.deepEqual(outsideJson.codeSize.total, { physicalLines: 4, codeLines: 3 });
  await assert.rejects(readFile(received), { code: 'ENOENT' });

  const customReferences = path.join(root, 'custom-changelogs');
  // A v2 index alone is sufficient for step 3, including entries inside the selected interval.
  await mkdir(customReferences);
  await cp(indexSource.file, path.join(customReferences, 'changelogs-index.json'));
  const indexed = await scan(await newTask(), ['--references', customReferences]);
  const indexedComparison = (await readJson(indexed.scanJson)).officialComparison;
  assert.ok(!indexedComparison.sources.some(source => source.file.endsWith('.md')));
  assert.deepEqual(indexedComparison.entries, scanJson.officialComparison.entries);
  assert.deepEqual(parseCsv(await readFile(indexed.outputCsv, 'utf8')).rows, csv.rows);

  const missingReferences = ['--references', path.join(root, 'missing-changelogs')];
  const inspection = await execute(['inspect-rules', '--sdk', sdk, '--deveco-home', home,
    '--from', beta, '--to', release, '--mode', 'deprecated', ...missingReferences]);
  assert.equal(inspection.coverage.status, 'COMPLETE');

  const sdkApi = path.join(sdk, 'default', 'openharmony', 'ets', 'api');
  await mkdir(sdkApi, { recursive: true });
  await writeFile(path.join(sdkApi, '@ohos.test.d.ts'),
    '/**\n * @deprecated since 15\n * @useinstead replacement\n */\nexport declare function old(): void;');
  const editedSource = path.join(project, 'entry', 'src', 'main', 'ets', 'A.ets');
  await writeFile(editedSource, 'import { old } from "@ohos.test";\nold();');
  const deprecatedTask = await newTask();
  const initial = await scan(deprecatedTask, missingReferences, beta, 'deprecated');
  const initialJson = await readJson(initial.scanJson);
  assert.deepEqual(initialJson.codeSize.total, { physicalLines: 3, codeLines: 3 });
  assert.deepEqual(initialJson.findings.map(finding => finding['Code Location']),
    ['entry/src/main/ets/A.ets:1', 'entry/src/main/ets/A.ets:2']);
  for (const finding of initialJson.findings) {
    assert.equal(finding['Detection Source'], 'SDK_STATE');
    assert.equal(finding['Replacement API'], 'replacement');
  }
  assert.equal(Object.hasOwn(await readJson(initial.coverageJson), 'behaviorPolicy'), false);
  assert.equal(Object.hasOwn(initialJson.codeSize.byLanguage, 'rnohBusinessJs'), false);
  const deprecatedCsv = parseCsv(await readFile(initial.outputCsv, 'utf8'));
  assert.deepEqual(deprecatedCsv.headers, DEPRECATED_HEADERS);
  assert.deepEqual(deprecatedCsv.rows.map(row => row.Title), ['old：API 废弃', 'old：API 废弃']);
  await writeFile(editedSource, '// added comment\napi();\n\n');
  const rescan = await scan(deprecatedTask, [...missingReferences, '--scan-purpose', 'rescan'], beta, 'deprecated');
  const rescanJson = await readJson(rescan.scanJson);
  assert.deepEqual(rescanJson.codeSize.total, { physicalLines: 4, codeLines: 2 });
  assert.deepEqual(rescanJson.findings, []);
  assert.deepEqual((await readJson(initial.scanJson)).codeSize, initialJson.codeSize);
  await writeFile(editedSource, 'api();');

  await writeFile(mutate, '');
  const mutationTask = await newTask();
  await assert.rejects(scan(mutationTask), { code: 'SOURCE_CHANGED_DURING_SCAN', stage: 'VERIFY_PROJECT_RULE_APPLICABILITY', details: [faConfig] });
  const mutationState = await readTask(mutationTask.taskFile);
  const [attempt] = mutationState.participants[0].attempts;
  assert.equal(attempt.status, 'FAILED');
  assert.equal((await readJson(attempt.diagnosticsPath)).status, 'FAILED');
  assert.equal(mutationState.participants[0].initialBatchId, null);
  await rm(mutate);
  await rm(faConfig);

  await t.test('scans recommended and optional rules from the installed list with full coverage in delivery', async t => {
    const archive = path.join(home, 'plugins', 'harmony', 'lib', 'project-api-change-assistant-26.1.0.223.jar');
    const listPath = 'apiChangeRule/apiChangeRule.json';
    const recommended = { id: 'ruleRecommend', children: [
      { id: stageId.toLowerCase(), sdkVersion: '26.0.0 Beta1' },
      { id: '383', sdkVersion: '6.0.0(20) Beta1' },
    ] };
    const optional = { id: 'ruleOptional', children: [
      { id: stageId, sdkVersion: beta },
      { id: 'ch2026031846233', sdkVersion: '26.0.0 Beta1' },
      { id: 'CH2025052926026', sdkVersion: '5.0.2(14) Beta1', title: 'bindSheet半模态面板标题与关闭按钮布局变更',
        url: 'https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/changelogs-ux-b123sp16' },
      { id: 'ch2026032368425', sdkVersion: '26.0.0 Beta1' },
      { id: 'CH2026022422576', sdkVersion: '26.0.0 Beta2' },
    ] };
    const unlistedId = 'CH2026022422576';
    const unlisted = entry(unlistedId, beta, '组件的阴影模糊半径规格变更', 'UX视觉布局变更', [api('shadow')]);
    const betaResource = path.join(pack, 'HarmonyOS_26.0.0(26)_Beta1.json');
    t.after(async () => {
      for (const file of [archive, faConfig, mutateRules]) await rm(file, { force: true });
      await writeFile(betaResource, JSON.stringify([stage, other]));
    });
    const writeList = value => writeFile(archive, zip([[listPath, value]]));
    const from = '5.0.0(12) Release';
    const csvIds = async result => parseCsv(await readFile(result.outputCsv, 'utf8')).rows.map(row => row['Rule ID']).sort();
    await mkdir(path.dirname(archive), { recursive: true });
    await writeFile(betaResource, JSON.stringify([stage, other, unlisted]));
    const baseline = await scan(await newTask(), [], from);
    assert.equal('officialCoverage' in baseline, false);
    assert.equal('officialCoverageStatus' in baseline, false);
    const missingCount = async result => (await readJson(result.scanJson)).officialComparison.missingRuleCount;
    const baselineCount = await missingCount(baseline);
    assert.deepEqual(await csvIds(baseline), ['383', unlistedId, other.interfaceChanges.id]);
    await writeList(JSON.stringify([recommended, optional]));
    const inspected = await execute(['inspect-rules', '--sdk', sdk, '--deveco-home', home,
      '--mode', 'upgrade', '--from', from, '--to', release]);
    assert.equal('upgrade' in inspected.coverage, false);
    assert.equal(inspected.coverage.includedRuleCount, 3);
    assert.equal(inspected.coverage.devecoRuleScope.candidateRuleCount, 4);
    const listedTask = await newTask();
    const taskArgs = ['--task', listedTask.taskFile, '--mode', 'upgrade'];
    const scoped = await scan(listedTask, [], from);
    assert.deepEqual(await readInputNames(), ['other', 'shared']);
    assert.deepEqual(await csvIds(scoped), ['383', other.interfaceChanges.id]);
    const evidence = await readJson(scoped.scanJson);
    const { devecoRuleScope: scope, officialComparison } = evidence;
    assert.equal(scope.mode, 'LISTED');
    assert.deepEqual(scope.includedGroups, ['ruleRecommend', 'ruleOptional']);
    assert.equal(scope.selectedRuleCount, 3);
    assert.equal(scope.selectedRuleCount, inspected.coverage.devecoRuleScope.selectedRuleCount);
    assert.deepEqual(scope.excluded, inspected.coverage.devecoRuleScope.excluded);
    assert.deepEqual(scoped.scanStatistics.deveco, { candidateRuleCount: 4, selectedRuleCount: 3,
      submittedRuleCount: 2, hitRuleCount: 2, hitRowCount: 2 });
    assert.equal(scope.submittedRuleCount, 2);
    assert.equal(scope.source.entry, listPath);
    assert.match(scope.source.sha256, /^[a-f0-9]{64}$/);
    const scopedCoverage = await readJson(scoped.coverageJson);
    assert.deepEqual(scopedCoverage.devecoRuleScope, scope);
    assert.deepEqual(scope.excluded.map(item => [item.ruleId, item.reason]), [[unlistedId, 'NOT_LISTED']]);
    const official = id => officialComparison.entries.find(item => item.ruleIds.includes(id));
    assert.equal(official(stageId).projectStatus, 'EXCLUDED_BY_PROJECT_APPLICABILITY');
    assert.equal(official(other.interfaceChanges.id).status, 'RULE_AVAILABLE');
    assert.equal(scopedCoverage.upgrade.entries.find(item => item.ruleIds.includes(other.interfaceChanges.id)).projectStatus, 'HIT');
    assert.equal(official(unlistedId).projectStatus, 'EXCLUDED_BY_DEVECO_RULE_SCOPE');
    for (const title of ['bindSheet半模态面板标题与关闭按钮布局变更', 'ArkWeb基于上游社区的Chromium内核从132升级为144版本']) {
      const listed = officialComparison.entries.find(item => item.title === title);
      assert.equal(listed.status, 'RULE_LISTED_NO_EXECUTABLE_MATCH', title);
      assert.equal(listed.ruleListEvidence[0].group, 'ruleOptional');
      assert.ok(!officialComparison.missing.some(item => item.id === listed.id));
    }
    const groups = await csvTool(['inspect', ...taskArgs, '--project', alias]);
    assert.equal('ruleGapCount' in groups, false);
    assert.equal('ruleGapReviews' in groups, false);
    const { ruleGapCandidateCount } = await csvTool(['inspect', '--rule-gaps', ...taskArgs, '--project', alias]);
    assert.equal(officialComparison.missing.length, baselineCount - 2);
    await csvTool(['prepare', ...taskArgs, '--project', alias]);
    const rendered = await report(['render', ...taskArgs]);
    assert.equal(rendered.rowCount, 2);
    const html = await readFile(rendered.output, 'utf8');
    assert.doesNotMatch(html, /DevEco 推荐规则和可选规则|DevEco 候选规则|适用性过滤后保留/);
    assert.match(html, /工程排除/);
    assert.doesNotMatch(html, /<details class="detail-fold"><summary>[^<]* · [0-9]+ 项变更/);
    assert.doesNotMatch(html, /可选组未执行/);
    assert.doesNotMatch(html, /DevEco 已列出但未匹配到可执行规则|扫描命中的变更/);
    assert.equal((html.match(/class="scan-table"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /DevEco 规则包未覆盖条目补充处理|待用户决定/);
    assert.equal(ruleGapCandidateCount, officialComparison.missing.filter(item => item.changeId === '328').length);
    assert.equal((html.match(/class="result scan-entry"/g) ?? []).length, 2 + ruleGapCandidateCount + 1);

    await writeFile(faConfig, '{}');
    const mixed = await scan(await newTask(), [], from);
    assert.deepEqual(await csvIds(mixed), ['383', stageId, stageId, other.interfaceChanges.id]);
    assert.equal(mixed.scanStatistics.deveco.hitRuleCount, 3);
    assert.equal(mixed.scanStatistics.deveco.hitRowCount, 4);
    assert.deepEqual(await readInputNames(), ['other', 'shared', 'stageOnly']);
    await rm(faConfig);
    await rm(received);
    const empty = await scan(await newTask(), [], beta);
    assert.deepEqual(await csvIds(empty), []);
    const emptyScope = (await readJson(empty.scanJson)).devecoRuleScope;
    assert.equal(emptyScope.mode, 'LISTED');
    assert.equal(emptyScope.selectedRuleCount, 0);
    assert.equal(emptyScope.submittedRuleCount, 0);
    await assert.rejects(readFile(received), { code: 'ENOENT' });

    await writeFile(mutateRules, archive);
    const changedTask = await newTask();
    await assert.rejects(scan(changedTask, [], from), { code: 'SOURCE_CHANGED_DURING_SCAN', details: [archive] });
    assert.equal((await readTask(changedTask.taskFile)).participants[0].initialBatchId, null);
    await rm(mutateRules);

    for (const [group, , id, listedOnlyCount] of [
      [recommended, '推荐规则', '383', 0],
      [optional, '可选规则', other.interfaceChanges.id, 2],
    ]) {
      await writeList(JSON.stringify([group]));
      const task = await newTask();
      const args = ['--task', task.taskFile, '--mode', 'upgrade'];
      const singleGroup = await scan(task, [], from);
      assert.deepEqual(await csvIds(singleGroup), [id]);
      const singleScope = (await readJson(singleGroup.scanJson)).devecoRuleScope;
      assert.equal(singleScope.mode, 'LISTED');
      assert.deepEqual(singleScope.includedGroups, [group.id]);
      assert.equal(singleScope.listedOnlyCount, listedOnlyCount);
      assert.equal(await missingCount(singleGroup), baselineCount - listedOnlyCount);
      await csvTool(['prepare', ...args, '--project', alias]);
      const singleReport = await report(['render', ...args]);
      const reportHtml = await readFile(singleReport.output, 'utf8');
      assert.doesNotMatch(reportHtml, /适用性过滤后保留/);
      assert.ok(reportHtml.includes('编号 ' + id));
    }

    for (const [bytes, reason] of [
      [zip([]), 'NO_RULE_LIST'],
      [zip([[listPath, '[]']]), 'NO_LISTED_RULES'],
      [zip([[listPath, JSON.stringify([{ ...recommended, children: [] }, { ...optional, children: [] }])]]), 'NO_LISTED_RULES'],
      [zip([[listPath, '{broken']]), 'INVALID_RULE_LIST'],
      [Buffer.from('not a ZIP'), 'INVALID_RULE_LIST'],
    ]) {
      await writeFile(archive, bytes);
      const fallback = await scan(await newTask(), [], from);
      assert.deepEqual(await csvIds(fallback), await csvIds(baseline));
      const fallbackScope = (await readJson(fallback.scanJson)).devecoRuleScope;
      assert.equal(fallbackScope.mode, 'LEGACY');
      assert.equal(fallbackScope.reason, reason);
      assert.equal(await missingCount(fallback), baselineCount);
      if (reason === 'INVALID_RULE_LIST') assert.ok(fallback.warnings.some(warning => warning.includes(listPath)));
    }
  });
});

test('discovers the Windows analyzer when the SDK and DevEco home are separate', async t => {
  const { home, sdk } = await fixture(t);
  const result = await discoverDevEco(sdk, home, { platform: 'win32', env: {} });
  assert.equal(result.contentsRoot, path.resolve(home));
  assert.equal(result.ohpm,path.join(home,'tools/ohpm/bin/ohpm.cmd'));
  assert.equal(result.sdkRoot, path.resolve(sdk));
  assert.equal(result.java, path.join(home, 'jbr/bin/java.exe'));
  assert.equal(result.hvigorw, path.join(home, 'tools/hvigor/bin/hvigorw.bat'));
  assert.equal(result.apiChangeBackend, 'integrated');
  assert.equal(result.projectApiChangeJar, null);
});

test('detects a renamed integrated scanner by its CLI contract', async t => {
  const { home, sdk } = await fixture(t, { scannerName: 'windows-api-compatibility.js' });
  const result = await discoverDevEco(sdk, home, { platform: 'win32', env: {} });
  assert.equal(result.apiChangeBackend, 'integrated');
  assert.equal(result.apiChangeScan, path.join(home, 'plugins/harmony/arkanalyzer-apiscan/windows-api-compatibility.js'));
});

test('detects the index backend without treating it as the integrated CLI', async t => {
  const { home, sdk } = await fixture(t, {
    scannerName: 'index.js',
    scannerSource: '--startVersion --endVersion --modulePaths --sdkPath --outputPath '
      + '--configPath --scanFilePaths --apiModifiedPath --outPath --tmpPath '
      + '__webpack_require__.s = "./src/collector/api/MainSrc.ts"',
  });
  const result = await discoverDevEco(sdk, home, { platform: 'win32', env: {} });
  assert.equal(result.apiChangeBackend, 'index');
  assert.equal(result.apiChangeScan, path.join(home, 'plugins/harmony/arkanalyzer-apiscan/index.js'));
  assert.equal(result.cApiScanJar, null);
});

test('index family markers do not imply scanFilePaths support; help overrides incidental source strings',async t => {
  const scannerSource=`// __webpack_require__.s = "./src/collector/api/MainSrc.ts"
if(process.argv.includes('--help'))console.log('Usage: index --configPath --apiModifiedPath --outPath --tmpPath');
else if(process.argv.includes('--scanFilePaths'))throw new Error('unknown option');`;
  const {sdk,home}=await fixture(t, {scannerSource});
  const result=await discoverDevEco(sdk,home,{platform:'win32',env:{}});
  assert.equal(result.apiChangeBackend,'index');assert.equal(result.fileScanSupported,false);
  assert.equal(result.moduleScanSupported,true);
});

test('reports unsupported layouts with inspected scanner candidates', async t => {
  const { home, sdk } = await fixture(t, { scannerName: 'windows-scan.js', scannerSource: '--unknown-option' });
  await assert.rejects(discoverDevEco(sdk, home, { platform: 'win32', env: {} }), error => {
    assert.equal(error.code, 'UNSUPPORTED_DEVECO_SCANNER_LAYOUT');
    assert.ok(error.details.scannerCandidates.some(candidate => candidate.file.endsWith('windows-scan.js')));
    assert.equal(error.details.scannerCandidates.at(-1).contract, 'unknown');
    return true;
  });
});

test('probes help output when a bundle contains both CLI marker sets', async t => {
  const markers = [
    '--startVersion', '--endVersion', '--modulePaths', '--sdkPath', '--apiModifiedPath', '--outputPath',
    '--configPath', '--scanFilePaths', '--outPath', '--tmpPath',
  ].join(' ');
  const { home, sdk } = await fixture(t, {
    scannerName: 'windows-bundle.js',
    scannerSource: `// ${markers}\nif (process.argv.includes('--help')) console.log('--configPath --scanFilePaths --apiModifiedPath --outPath --tmpPath');\n`,
  });
  const result = await discoverDevEco(sdk, home, { platform: 'win32', env: {} });
  assert.equal(result.apiChangeBackend, 'index');
});

async function loadRuleFixture(t, options, target = '26.0.0(26) Release') {
  const { root, home, sdk } = await fixture(t, options);
  const toolchain = await discoverDevEco(sdk, home, { platform: 'win32', env: {} });
  const referenceRoot = path.join(root, 'references');
  await mkdir(referenceRoot);
  const rules = await loadDevEcoRules(toolchain, referenceRoot, assertUpgradeRange('5.0.0(12)', target), 'upgrade');
  return { toolchain, rules };
}

test('uses API change rules packaged only inside the project assistant JAR', async t => {
  const { toolchain, rules } = await loadRuleFixture(t, {
    scannerName: 'index.js',
    scannerSource: '__webpack_require__.s = "./src/collector/api/MainSrc.ts"',
    resourceMode: 'jar',
  }, '26.0.0(26) Beta1');
  assert.equal(toolchain.apiChangeResourceRoot, null);
  assert.match(toolchain.apiChangeResourceArchive, /project-api-change-assistant-26\.0\.0\.361\.jar$/);
  assert.deepEqual(rules.errors, []);
});

test('fills missing directory rule versions from the project assistant JAR', async t => {
  const { toolchain, rules } = await loadRuleFixture(t, { resourceMode: 'mixed' });
  assert.match(toolchain.apiChangeResourceRoot, /resources[/\\]apiChange$/);
  assert.match(toolchain.apiChangeResourceArchive, /project-api-change-assistant-26\.0\.0\.361\.jar$/);
  assert.deepEqual(rules.errors, []);
  assert.equal(rules.versionNames['26.0.0(26) Release'], 'HarmonyOS_26.0.0_Release');
});

test('accepts API 26 rule names without a repeated API level', async t => {
  const { rules } = await loadRuleFixture(t, { resourceMode: 'modern-directory' });
  assert.deepEqual(rules.errors, []);
});

test('newer DevEco archives resolve their installed SDK and retain earlier targets', async t => {
  const futureRule = JSON.stringify([{
    interfaceChanges: { id: 'future', changeType: '接口废弃变更', apiEffectiveVersion: 'NOT_ISOLATED' },
    affectedApis: [{ implementLanguage: 'c', interfaceName: 'futureApi' }],
  }]);
  const range = assertUpgradeRange('5.0.0(12)', '26.0.0(26) Release');
  for (const [ideVersion, platformVersion, apiVersion, resourceMode] of [
    ['26.1.0', '26.1.0', '26', 'jar'],
    ['27.0.0', '27.0.0', '27', 'mixed'],
    ['28.10.0.200', '28.10.0', '28', 'jar'],
  ]) {
    const { home, sdk } = await fixture(t, {
      ideVersion, resourceMode,
      sdkData: { platformVersion, apiVersion, releaseType: 'Release' },
      archiveRules: [
        ['apiChange/HarmonyOS_26.0.1_Release.json', '[]'],
        ['apiChange/HarmonyOS_26.0.2_Release.json', '[]'],
        [path.posix.join('apiChange', `HarmonyOS_${platformVersion}_Beta1.json`), futureRule],
        [path.posix.join('apiChange', `HarmonyOS_${platformVersion}_Release.json`), '[]'],
      ],
    });
    const toolchain = await discoverDevEco(sdk, home, { targetVersion: '26' });
    validateTargetCoverage(toolchain, range.end);
    const { rules, coverage, ruleInventory } = await compileRules({ toolchain, range, mode: 'deprecated' });
    assert.equal(coverage.status, 'COMPLETE', ideVersion);
    assert.deepEqual(rules, []);
    assert.deepEqual(ruleInventory, []);
    assert.equal(coverage.devecoVersionNames['26.0.0(26) Release'],
      resourceMode === 'mixed' ? 'HarmonyOS_26.0.0_Release' : 'HarmonyOS_26.0.0(26)_Release');
    const current = await discoverDevEco(sdk, home, { targetVersion: apiVersion });
    const to = resolveScanTargetVersion(apiVersion, current, await discoverScanVersions(current)).version;
    assert.equal(to, `${platformVersion}(${apiVersion}) Release`);
    const patch = await discoverDevEco(sdk, home, { targetVersion: '26.0.1' });
    assert.equal(resolveScanTargetVersion('26.0.1', patch, await discoverScanVersions(patch)).version, '26.0.1(26) Release');
    const result = await compileRules({ toolchain: current, range: assertUpgradeRange(range.end.raw, to), mode: 'deprecated' });
    assert.equal(result.coverage.status, 'COMPLETE');
    assert.equal(result.coverage.includedRuleCount, 1);
    assert.deepEqual(result.coverage.emptyRuleStages, ['26.0.1(26) Release', to]);
    assert.deepEqual(result.coverage.unresolvedEmptyStages, ['26.0.2 Release']);
    assert.equal(result.coverage.devecoVersionNames[to],
      `HarmonyOS_${platformVersion}_Release`);
  }
});

test('later rule resources do not hide a missing target or malformed in-range rules', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'scanner-rule-range-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = path.join(root, 'HarmonyOS_26.0.0(26)_Release.json');
  const check = (to = '26.0.0(26) Release') => compileRules({
    toolchain: { apiChangeResourceRoot: root },
    range: assertUpgradeRange('5.0.0(12)', to),
    mode: 'deprecated',
  });
  await writeFile(path.join(root, 'HarmonyOS_26.0.0(26)_Beta2.json'), '[]');
  const unknownLevel = path.join(root, 'HarmonyOS_26.0.1_Beta1.json');
  await writeFile(unknownLevel, '[]');
  await assert.rejects(check, {
    code: 'INCOMPLETE_RULE_COVERAGE',
    details: [{ sourceReference: root, message: 'DevEco rule pack does not cover target HarmonyOS_26.0.0(26)_Release' }],
  });

  await writeFile(target, '[]');
  const unknown = path.join(root, 'HarmonyOS_27.0.0_Preview.json');
  await writeFile(unknown, '[]');
  await assert.rejects(check, { code: 'INCOMPLETE_RULE_COVERAGE',
    details: [{ sourceReference: unknown, message: 'Unsupported SDK version: HarmonyOS_27.0.0_Preview' }] });
  await rm(unknown);

  await writeFile(target, '{');
  await assert.rejects(check, SyntaxError);
  await writeFile(target, '[]');

  const nextTarget = path.join(root, 'HarmonyOS_26.0.1(26)_Release.json');
  await writeFile(nextTarget, '[]');
  const current = await check('26.0.1(26) Release');
  assert.equal(current.coverage.devecoVersionNames['26.0.1(26) Beta1'], 'HarmonyOS_26.0.1_Beta1');
});

test('a recognized newer target loads its rules while comparing later platforms numerically', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'scanner-rule-next-target-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'HarmonyOS_26.2.0_Release.json'), JSON.stringify([{
    interfaceChanges: { id: 'new-target', changeType: '接口废弃变更', apiEffectiveVersion: 'NOT_ISOLATED' },
    affectedApis: [{ implementLanguage: 'c', interfaceName: 'newTargetApi' }],
  }]));
  await writeFile(path.join(root, 'HarmonyOS_26.10.0_Beta1.json'), '[]');
  const target = '26.2.0(26) Release';
  const toolchain = { apiChangeResourceRoot: root, targetResolution: { sdkVersion: target } };
  assert.ok((await discoverScanVersions(toolchain)).includes(target));
  const { rules, coverage } = await compileRules({
    toolchain,
    range: assertUpgradeRange('26.0.0(26) Release', target),
    mode: 'deprecated',
  });
  assert.equal(coverage.status, 'COMPLETE');
  assert.deepEqual(rules.map(rule => [rule.ruleId, rule.changedInSdk]), [['new-target', target]]);
});

test('newer SDK covers an older target while a real parser remains required', async t => {
  const historical = await fixture(t, { sdkData: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' } });
  const toolchain = await discoverDevEco(historical.sdk, historical.home, { targetVersion: '24' });
  assert.equal(toolchain.devecoCompatibility.status, 'COMPATIBLE');
  assert.equal(toolchain.devecoCompatibility.requiredVersion, '6.1.1');
  assert.doesNotThrow(() => validateTargetCoverage(toolchain, parseVersion('24')));
  const newer = await fixture(t);
  const substituted = await discoverDevEco(newer.sdk, newer.home, { targetVersion: '24' });
  assert.doesNotThrow(()=>validateTargetCoverage(substituted,parseVersion('24')));
  await assert.rejects(buildSdkCatalog(substituted, parseVersion('24')), { code: 'ARKTS_PARSER_UNAVAILABLE' });
});

test('a historical IDE is accepted for its matching target instead of requiring IDE 26', async t => {
  const { home, sdk } = await fixture(t, { ideVersion: '6.1.1.280',
    sdkData: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' } });
  const toolchain = await discoverDevEco(sdk, home, { targetVersion: '6.1.1(24)' });
  assert.equal(toolchain.devecoCompatibility.status, 'COMPATIBLE');
  validateTargetCoverage(toolchain, parseVersion('24'));
});

test('missing and damaged product metadata block discovery with environment repair guidance', async t => {
  const { home, sdk } = await fixture(t);
  const metadata = path.join(home, 'product-info.json');
  await rm(metadata);
  await assert.rejects(discoverDevEco(sdk, home), { code: 'DEVECO_VERSION_UNRESOLVED' });
  await writeFile(metadata, '{broken');
  await assert.rejects(discoverDevEco(sdk, home), error => {
    assert.equal(error.code, 'DEVECO_VERSION_UNRESOLVED');
    assert.equal(error.details.metadataPath, metadata);
    return true;
  });
});

test('both scan modes and rule inspection reject old or unknown IDEs before probing the backend', async t => {
  for (const [ideVersion, code] of [['6.1.1.280', 'DEVECO_TARGET_NOT_COVERED'], ['invalid', 'DEVECO_VERSION_UNRESOLVED']]) {
    const { root, home, sdk } = await fixture(t, { ideVersion,
      sdkData: { platformVersion: '6.1.1', apiVersion: '24', releaseType: 'Release' }, scannerSource:
      '// --startVersion --endVersion --modulePaths --sdkPath --apiModifiedPath --outputPath --configPath --scanFilePaths --outPath --tmpPath\n'
      + 'require("node:fs").writeFileSync(require("node:path").join(__dirname, "backend-started"), "started");\n' });
    const output = path.join(root, 'output');
    const task=await execute(['init-task','--task-root',root,'--output-dir',output]);
    for (const mode of ['upgrade', 'deprecated']) {
      await assert.rejects(execute(['scan', '--task',task.taskFile,'--project', path.join(root, 'project'), '--sdk', sdk, '--deveco-home', home,
        '--from', '13', '--to', '26', '--mode', mode, '--output-dir', output]), { code, stage: 'VALIDATE_DEVECO_VERSION' });
    }
    let inspectionMessage;
    await assert.rejects(execute(['inspect-rules', '--mode', 'upgrade', '--sdk', sdk, '--deveco-home', home, '--from', '13', '--to', '26']), error => {
      assert.equal(error.code, code);
      inspectionMessage = error.message;
      return true;
    });
    const directories=(await readdir(output)).filter(name=>/^\d{14}(?:-\d+)?$/.test(name));
    assert.equal(directories.length,1);
    const {readTask}=await import('../../shared/platform/task-context.mjs');
    const state=await readTask(task.taskFile);
    assert.equal(state.toolchainBlocks.length, 2);
    await assert.rejects(report(['render', '--task', task.taskFile, '--mode', 'upgrade']), { code: 'TASK_TOOLCHAIN_BLOCKED' });
    for (const project of state.participants) {
      const diagnostics = JSON.parse(await readFile(project.attempts[0].diagnosticsPath,'utf8'));
      await assert.rejects(readdir(path.join(task.taskDirectory,project.mode,project.projectKey)), {code:'ENOENT'});
      assert.deepEqual(await readdir(path.dirname(project.attempts[0].diagnosticsPath)),['diagnostics.json']);
      assert.equal(diagnostics.error.code, code);
      assert.equal(diagnostics.error.stage, 'VALIDATE_DEVECO_VERSION');
      assert.equal(diagnostics.error.details.installedVersion, ideVersion);
      assert.equal(diagnostics.error.message, inspectionMessage);
      const downloadUrl = 'https://developer.huawei.com/consumer/cn/download/';
      assert.equal(diagnostics.error.message.includes(downloadUrl), code === 'DEVECO_TARGET_NOT_COVERED');
    }
    assert.equal((await readdir(path.join(home, 'plugins/harmony/arkanalyzer-apiscan'))).includes('backend-started'), false);
  }
});

test('a task precheck blocks delivery until the same project and target pass with both tools', async t => {
  const previousOffline = process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
  process.env.HARMONYOS_KNOWLEDGE_OFFLINE = '1';
  t.after(() => {
    if (previousOffline === undefined) delete process.env.HARMONYOS_KNOWLEDGE_OFFLINE;
    else process.env.HARMONYOS_KNOWLEDGE_OFFLINE = previousOffline;
  });
  const { root, sdk, home } = await fixture(t, {
    ideVersion: '6.0.2.640', sdkData: { platformVersion: '6.0.2', apiVersion: '22', releaseType: 'Release' },
  });
  const project = path.join(root, 'app'), other = path.join(root, 'other');
  for (const directory of [project, other]) await mkdir(directory);
  const task = await execute(['init-task', '--task-root', root, '--project', project, '--project', other]);
  const taskArgs = ['--task', task.taskFile, '--mode', 'upgrade'];
  const toolArgs = ['--sdk', sdk, '--deveco-home', home];
  const inspect = (directory, target) => execute(['inspect-environment', ...taskArgs, ...toolArgs,
    '--project', directory, '--to', target]);
  const scan = () => execute(['scan', ...taskArgs, ...toolArgs, '--project', project, '--from', '19', '--to', '26']);
  const blocked = { code: 'TASK_TOOLCHAIN_BLOCKED' };

  await assert.rejects(inspect(project, '27.0.0'), { code: 'TARGET_RELEASE_UNVERIFIED' });
  await assert.rejects(execute(['inspect-rules', '--mode', 'upgrade', ...toolArgs, '--from', '19', '--to', '27.0.0']),
    { code: 'TARGET_RELEASE_UNVERIFIED' });
  assert.deepEqual((await readTask(task.taskFile)).toolchainBlocks ?? [], []);

  const environment = await inspect(project, '26');
  assert.equal(environment.devecoCompatibility.status, 'TOO_OLD');
  assert.equal(environment.sdkCompatibility.status, 'TOO_OLD');
  assert.deepEqual((await readTask(task.taskFile)).toolchainBlocks[0].failures.map(failure => failure.code),
    ['DEVECO_TARGET_NOT_COVERED', 'SDK_TARGET_NOT_COVERED']);
  await assert.rejects(scan(), blocked);
  await assert.rejects(execute(['import-csv', ...taskArgs, '--project', project, '--csv', path.join(root, 'prior.csv')]), blocked);
  await assert.rejects(report(['render', ...taskArgs]), blocked);
  await assert.rejects(report(['prepare', ...taskArgs, '--output', path.join(root, 'report.json')]), blocked);
  await assert.rejects(readdir(path.join(task.taskDirectory, 'upgrade')), { code: 'ENOENT' });
  assert.ok((await readTask(task.taskFile)).participants.every(item => !item.attempts.length));

  const sdkFile = path.join(sdk, 'default', 'sdk-pkg.json');
  await writeFile(path.join(home, 'product-info.json'), JSON.stringify({ version: '26.0.0.865' }));
  const sdkBlocked = await inspect(project, '26');
  assert.equal(sdkBlocked.devecoCompatibility.status, 'COMPATIBLE');
  assert.equal(sdkBlocked.sdkCompatibility.status, 'TOO_OLD');
  await assert.rejects(inspect(project, '22'), { code: 'TASK_TOOLCHAIN_TARGET_MISMATCH' });

  await writeFile(sdkFile, JSON.stringify({ data: { platformVersion: '26.0.0', apiVersion: '26', releaseType: 'Release' } }));
  await inspect(other, '26');
  await assert.rejects(report(['render', ...taskArgs]), blocked);
  await inspect(project, '26.0.0(26) Release');
  assert.deepEqual((await readTask(task.taskFile)).toolchainBlocks, []);
  await assert.rejects(execute(['scan', ...taskArgs, ...toolArgs, '--project', project, '--from', '19', '--to', '27.0.0']),
    { code: 'TARGET_RELEASE_UNVERIFIED' });
  assert.deepEqual((await readTask(task.taskFile)).toolchainBlocks, []);
  await assert.rejects(scan(), /HarmonyOS build profile not found/);
  const result = await report(['render', ...taskArgs]);
  assert.match(await readFile(result.output, 'utf8'), /原始扫描未取得：SCAN_FAILED/);
});

test('scanner canonicalizes default and probes an ambiguous backend only once', async t => {
  const { root, sdk, home } = await fixture(t);
  const count = path.join(root, 'help-calls.txt');
  const source = '// --startVersion --endVersion --modulePaths --sdkPath --outputPath --configPath --apiModifiedPath --outPath --tmpPath\n'
    + `require('node:fs').appendFileSync(${JSON.stringify(count)},'help\\n');\n`
    + "console.log('--configPath --apiModifiedPath --outPath --tmpPath --scanFilePaths');\n";
  await writeFile(path.join(home, 'plugins/harmony/arkanalyzer-apiscan/api-change-scan.js'), source);
  for (const input of [sdk, path.join(sdk, 'default')]) {
    const toolchain = await discoverDevEco(input, home);
    assert.equal(toolchain.sdkRoot, sdk);
    assert.equal(toolchain.sdkLocation.packagePath, path.join(sdk, 'default/sdk-pkg.json'));
    assert.equal(toolchain.fileScanSupported, true);
  }
  assert.equal(await readFile(count, 'utf8'), 'help\n');
});
