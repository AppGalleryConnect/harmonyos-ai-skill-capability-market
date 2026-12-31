import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { mkdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { loadProject } from '../core/project.mjs';
import { scanKmp } from '../kmp/entry.mjs';
import { findPosixCalls } from '../kmp/kmp.mjs';
import { runScanInBatch } from './helpers/scan-batch.mjs';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { comparableCodeLocation } from '../../shared/platform/paths.mjs';
import { inspectScan } from '../../shared/platform/scan-inspection.mjs';
import { fixture, rule, range } from './helpers/kmp-fixture.mjs';

const variablePublish = `
val harmonyAppDir: String = (project.findProperty("harmonyAppPath") as String?)
    ?: rootProject.projectDir.resolve("harmonyApp").absolutePath
listOf("Debug" to "debugShared", "Release" to "releaseShared").forEach { (variant, binaryDir) ->
    tasks.register<Copy>("publish\${variant}BinariesToHarmonyApp") {
        into(harmonyAppDir)
        from(layout.buildDirectory.dir("bin/ohosArm64/$binaryDir")) {
            include("libkn.so")
            into("entry/libs/arm64-v8a")
        }
        from(layout.buildDirectory.dir("bin/ohosArm64/$binaryDir")) {
            include("libkn_api.h")
            into("entry/src/main/cpp/include")
        }
    }
}
`;

const nativeProducer = `kotlin {
    ohosArm64 { binaries.sharedLib { baseName = "kn" } }
}`;

test('native apps never read sibling Gradle projects, Kotlin sources or CPF data without a host link', async t => {
  const f = await fixture(t);
  const profile = ['harmonyApp', 'entry', 'build-profile.json5'];
  const cmake = ['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'];
  const original = await readFile(path.join(f.root, ...profile));
  await f.write(profile, '{}');
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'Index.ets'], 'const value: number = 0;');
  const files = [];
  let failIndex = false;
  const read = fs.readFile;
  const mock = t.mock.method(fs, 'readFile', async (file, ...args) => {
    const name = path.basename(String(file));
    files.push(name);
    if (failIndex && name === 'cpf-platform-index.json') throw new Error('index unavailable');
    return read(file, ...args);
  });
  syncBuiltinESMExports();
  try {
    const check = async () => {
      const project = await loadProject(f.host, 'default');
      files.length = 0;
      assert.equal(await scanKmp(project, [rule], f.toolchain), null);
      assert.deepEqual(files.filter(file => !['build-profile.json5', 'CMakeLists.txt'].includes(file)), []);
    };
    await check();
    assert.deepEqual(files, []);
    await f.write(profile, original);
    await f.write(cmake, 'add_library(entry SHARED napi_init.cpp)\n' +
      'target_link_libraries(entry PUBLIC libace_napi.z.so)\nmessage("libkn.so")\n# IMPORTED_LOCATION "libs/arm64-v8a/libkn.so"');
    await check();
    await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'plain.d.ts'], 'export declare const value: number;');
    await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'plain.js'], 'export const value = 1;');
    await check();
    // The fixture contains a working OHOS producer. Verify the probe still reads it when linked.
    await f.write(cmake, 'target_link_libraries(entry PRIVATE "libs/arm64-v8a/libkn.so")');
    const result = await scanKmp(f.project, [rule], f.toolchain);
    assert.equal(result.matches.length, 2);
    assert.ok(files.includes('settings.gradle.kts') && files.includes('Use.kt') && files.includes('cpf-platform-index.json'));
    failIndex = true;
    const batch = await runScanInBatch('upgrade', { project:f.project, rules:[rule], range, toolchain:f.toolchain,
      outputDirectory:f.root, collectThirdPartyLibs:false });
    assert.equal(batch.diagnostics.kmp.status, 'PARTIAL');
    assert.ok(batch.diagnostics.kmp.gaps.some(gap => gap.includes('index unavailable')));
    const partial = JSON.parse(await readFile(batch.scanJson));
    assert.equal(partial.kmp.status, 'PARTIAL');
    assert.deepEqual(partial.findings.map(row => row['Detection Source']), ['KOTLIN_POSIX_STATIC', 'KOTLIN_POSIX_STATIC']);
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
});

test('an unrelated sibling OHOS build does not create diagnostics even with a same-named native library', async t => {
  const f = await fixture(t);
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'],
    'target_link_libraries(entry PRIVATE "libs/arm64-v8a/libother.so")');
  await f.write(['composeApp', 'build.gradle.kts'], nativeProducer.replace('"kn"', '"other"') +
    variablePublish.replaceAll('libkn.so', 'libother.so').replace('entry/libs/', 'unrelated/libs/'));
  const options = { project:f.project, rules:[rule], range, toolchain:f.toolchain,
    outputDirectory:f.root, collectThirdPartyLibs:false };
  const result = await runScanInBatch('upgrade', options);
  assert.equal(result.diagnostics.kmp, undefined);
  assert.equal(JSON.parse(await readFile(result.scanJson)).kmp, undefined);
  assert.ok(!result.diagnostics.warnings.some(message => /KMP|Kotlin/.test(message)));
  assert.deepEqual(result.findings, []);
  f.project.kmpModel = path.join(f.root, 'missing-model.json');
  const explicit = await scanKmp(f.project, [rule], f.toolchain);
  assert.equal(explicit.summary.status, 'NOT_SCANNED');
  assert.match(explicit.summary.gaps[0], /模型未采信/);
});

test('POSIX calls use explicit imports or qualifications and exclude shadowing and non-code', () => {
  const symbols = new Set(['access']);
  const source = `
import platform.posix.access as check
/* outer /* nested check("path", 0) */ check("path", 0) */
fun demo() {
  val str = "example \${ "$" + check("path", 0) }"
  check("path", 0)
  platform.posix.access("path", 0)
  user.access("path", 0)
}
`;
  assert.deepEqual(findPosixCalls(source, symbols).map(item => item.binding),
    ['EXPLICIT_IMPORT', 'EXPLICIT_IMPORT', 'QUALIFIED']);
  assert.deepEqual(findPosixCalls('import platform.posix.access\nfun test(access: (Int) -> Int) = access(1)', symbols), []);
  assert.deepEqual(findPosixCalls('import platform.posix.access\nfun access(n: Int) = n\nfun test() = access(1)', symbols), []);
  assert.deepEqual(findPosixCalls('import platform.posix.access\nfun <T> access(n: T) = n\nfun test() = access(1)', symbols), []);
  const scoped = 'import platform.posix.access as check\nfun one(check: (Int) -> Int) = check(1)\n' +
    'fun two() { val check = { a: Int -> a }; check(2) }\nfun three() = check("path", 0)';
  assert.deepEqual(findPosixCalls(scoped, symbols).map(item => item.start), [scoped.lastIndexOf('check(')]);
});

test('template expressions retain Kotlin scope and offsets without scanning text or escaped dollars', () => {
  const source = [
    'import platform.posix.access as check',
    'fun hidden(check: (Int) -> Int) = "${check(0)}"',
    'fun visible(p: String) {',
    '  val literal = "check(p, 0) \\${check(p, 1)} $check(p, 2)"',
    '  val nested = "🙂 ${"result=${check(p, 3)}"} ${platform.posix.access(p, 4)}"',
    '  val raw = """check(p, 5)',
    '    ${ /* } */ run { check("}", 6) } }"""',
    '  val multiple = $$"""${check(p, 7)} $${check(p, 8)}"""',
    '  val escaped = "\\\\${check(p, 9)}"',
    '  val local = "${run { val check = { n: Int -> n }; check(10) }}"',
    '  val check = "${check(p, 11)}"',
    '}',
  ].join('\r\n');
  const calls = findPosixCalls(source, new Set(['access']));
  assert.deepEqual(calls.map(call => call.start), [
    'check(p, 3)', 'access(p, 4)', 'check("}", 6)', 'check(p, 8)', 'check(p, 9)', 'check(p, 11)',
  ].map(text => source.indexOf(text)));
});

test('scanner publishes Kotlin call sites only for symbols declared by the rule pack', async t => {
  const f = await fixture(t);
  const result = await runScanInBatch('upgrade', {
    toolchain: f.toolchain, project: f.project, range, rules: [rule], outputDirectory: f.root, collectThirdPartyLibs: false,
  });
  assert.deepEqual(result.findings.map(finding => finding['Code Location']),
    ['kmp-root-1/src/ohosArm64Main/kotlin/Use.kt:4:3', 'kmp-root-1/src/ohosArm64Main/kotlin/Use.kt:4:20']);
  const scan = JSON.parse(await readFile(result.scanJson, 'utf8'));
  const bytes = await readFile(result.outputCsv);
  assert.equal(scan.kmp.scannedFileCount, 1);
  assert.deepEqual(scan.findings[0].kotlinBinding.abis, ['arm64-v8a', 'x86_64']);
  assert.ok(scan.kmp.gaps.every(gap => !/\bstat\b/.test(gap)));
  const view = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(view.statistics.unresolvedRowCount, 0);
  assert.equal(view.statistics.codeLocationCount, 2);
  assert.equal(view.groups[0].files[0].path, await realpath(f.source));
  scan.kmp.root = { alias: scan.kmp.root.alias, relativePath: scan.kmp.root.relativePath };
  const legacy = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(legacy.statistics.unresolvedRowCount, 0);
  scan.kmp.root.relativePath = '../unrelated';
  const forged = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(forged.statistics.unresolvedRowCount, 2);
});

test('variable Copy publication scans only Kotlin project dependencies reachable from the host ABI', async t => {
  const f = await fixture(t);
  await f.write(['settings.gradle.kts'], 'include(":composeApp", ":shared", ":sharedCore", ":shared-login", ":androidOnly")');
  await f.write(['composeApp', 'build.gradle.kts'], `
    kotlin {
      ohosArm64 { binaries.sharedLib { baseName = "kn" } }
      sourceSets {
        ohosArm64Main.dependencies { api(project(":shared")); implementation(projects.dynamic) }
        androidMain.dependencies { implementation(project(":androidOnly")) }
        ohosX64Main.dependencies { implementation(project(":androidOnly")) }
      }
    }
    ${variablePublish}
  `);
  await f.write(['shared', 'build.gradle.kts'], `
    kotlin {
      ohosArm64 {}
      sourceSets {
        val commonMain by getting { dependencies { api(project(path = ":sharedCore")) } }
        val ohosMain by creating { dependencies { implementation(project(":shared-login")) } }
        val ohosArm64Main by getting { dependsOn(ohosMain) }
      }
    }
  `);
  await f.write(['sharedCore', 'build.gradle.kts'], 'kotlin { ohosArm64() }');
  await f.write(['shared-login', 'build.gradle.kts'], 'kotlin { ohosArm64() }');
  await f.write(['androidOnly', 'build.gradle.kts'], 'kotlin { androidTarget(); ohosArm64() }');
  const source = 'fun use() = platform.posix.access("path", 0)\n';
  const core = await realpath(await f.write(['sharedCore', 'src', 'ohosArm64Main', 'kotlin', 'Use.kt'], source));
  await f.write(['sharedCore', 'src', 'ohosArm64Test', 'kotlin', 'Ignore.kt'], source);
  await f.write(['shared-login', 'src', 'commonMain', 'kotlin', 'Use.kt'], source);
  await f.write(['androidOnly', 'src', 'ohosArm64Main', 'kotlin', 'Ignore.kt'], source);
  const result = await runScanInBatch('upgrade', {
    toolchain: f.toolchain, project: f.project, range, rules: [rule], outputDirectory: f.root, collectThirdPartyLibs: false,
  });
  const scan = JSON.parse(await readFile(result.scanJson, 'utf8'));
  const bytes = await readFile(result.outputCsv);
  assert.deepEqual(scan.kmp.roots.map(root => [root.module, root.scannedFileCount]), [
    [':composeApp', 1], [':shared', 0], [':shared-login', 1], [':sharedCore', 1],
  ]);
  assert.equal(scan.kmp.scannedFileCount, 3);
  assert.deepEqual(scan.kmp.artifacts[0].sourceModules, [':composeApp', ':shared', ':shared-login', ':sharedCore']);
  assert.ok(scan.kmp.gaps.some(gap => gap.includes(':composeApp ohosArm64Main 的本地 Gradle 依赖')));
  assert.ok(scan.findings.every(finding => finding.kotlinBinding.abis.join() === 'arm64-v8a'));
  const inspect = () => inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan, includeKotlinInputs: true });
  const inspected = await inspect();
  assert.equal(inspected.statistics.unresolvedRowCount, 0);
  assert.ok(inspected.rows.some(row => row.physicalFile === core && row.kotlinModule === ':sharedCore'));
  const key = 'kmp-root-4/src/ohosArm64Main/kotlin/Use.kt';
  assert.equal(inspected.kotlinInputs.get(comparableCodeLocation(key)).physicalFile, core);
  const recorded = scan.kmp.files.find(file => file.rootAlias === 'kmp-root-4');
  recorded.abis.push('x86_64');
  assert.equal((await inspect()).kotlinInputs.has(comparableCodeLocation(key)), false);
  recorded.abis.pop();
  scan.kmp.roots.find(root => root.module === ':sharedCore').relativePath = '../androidOnly';
  const forged = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(forged.statistics.unresolvedRowCount, 1);
});

test('Copy evidence rejects unrelated blocks, wrong ABI or host, and ambiguous producers', async t => {
  const f = await fixture(t);
  const scan = () => scanKmp(f.project, [rule], f.toolchain);
  const producer = (publish = variablePublish) => f.write(['composeApp', 'build.gradle.kts'], nativeProducer + publish);
  await producer();
  assert.equal((await scan()).matches.length, 2);
  await producer(variablePublish.replace('entry/libs/arm64-v8a', '/entry/libs/arm64-v8a/'));
  assert.equal((await scan()).matches.length, 2);
  for (const prefix of ['//', '../', 'C:/']) {
    await producer(variablePublish.replace('entry/libs/arm64-v8a', prefix + 'entry/libs/arm64-v8a'));
    assert.equal((await scan()).summary.scannedFileCount, 0);
  }

  await producer(variablePublish.replace('entry/libs/arm64-v8a', 'entry/libs/x86_64'));
  assert.equal((await scan()).summary.scannedFileCount, 0);
  await producer(variablePublish.replace('entry/libs/arm64-v8a', 'entry/libs/x86_64')
    .replace('entry/src/main/cpp/include', 'entry/libs/arm64-v8a'));
  assert.equal((await scan()).summary.scannedFileCount, 0);

  await producer();
  await f.write(['gradle.properties'], 'harmonyAppPath=../other\n');
  assert.equal((await scan()).summary.scannedFileCount, 0);
  await f.write(['gradle.properties'], 'harmonyAppPath=./harmonyApp\n');
  assert.equal((await scan()).matches.length, 2);
  await f.write(['settings.gradle.kts'], 'include(":composeApp", ":duplicate")');
  await f.write(['duplicate', 'build.gradle.kts'], nativeProducer + variablePublish);
  assert.equal((await scan()).summary.scannedFileCount, 0);
});

test('the same Kotlin call is scanned once the rule pack declares the symbol', async t => {
  const f = await fixture(t);
  const affectedApis = [...rule.affectedApis, {
    implementLanguage: 'c', interfaceName: 'stat', interfaceType: 'method',
    methodDefinition: 'int stat(const char *, struct stat *)', completePath: '/sdk_c/musl/ndk_musl_include/sys/stat.h',
  }];
  const result = await scanKmp(f.project, [{ ...rule, affectedApis }], f.toolchain);
  assert.deepEqual(result.matches.map(({ api }) => api.interfaceName), ['access', 'access', 'stat']);
});

test('Kotlin discovery excludes a source directory which escapes via symlink or junction', async t => {
  const f = await fixture(t);
  const external = path.join(f.root, 'external');
  await mkdir(external);
  await writeFile(path.join(external, 'Escaped.kt'), 'import platform.posix.access\nfun demo() = access("path", 0)');
  const linked = path.join(f.module, 'src', 'commonMain', 'kotlin');
  await mkdir(path.dirname(linked), { recursive: true });
  await symlink(external, linked, process.platform === 'win32' ? 'junction' : 'dir');
  const result = await scanKmp(f.project, [rule], f.toolchain);
  assert.equal(result.summary.scannedFileCount, 1);
  assert.ok(result.summary.gaps.some(gap => gap.includes('超出 Gradle 模块范围')));
  assert.equal(result.matches.length, 2);
});

test('Kotlin failure and restricted scan do not generate findings', async t => {
  const f = await fixture(t);
  assert.equal((await scanKmp(f.project, [rule], f.toolchain, 0)).summary.status, 'TIMED_OUT');
  f.project.sourceScope.restricted = true;
  assert.deepEqual((await scanKmp(f.project, [rule], f.toolchain)).matches, []);
});

async function modelFixture(f) {
  await f.write(['settings.gradle.kts'], 'plugins { id("company.project-layout") }');
  await f.write(['composeApp', 'build.gradle.kts'], 'plugins { id("company.ohos") }');
  const inputs = [];
  for (const relative of ['settings.gradle.kts', 'composeApp/build.gradle.kts',
    'composeApp/native/image.def', 'composeApp/build/interop/Image.kt']) {
    if (relative.endsWith('.def'))
      await f.write(relative.split('/'), 'package = demo.image\nheaders = multimedia/image_framework/image/image_packer_native.h\n');
    if (relative.endsWith('.kt'))
      await f.write(relative.split('/'), 'package demo.image\nexternal fun OH_PackingOptions_SetMimeType(options: Long, mime: Long): Int\n');
    inputs.push({ path: relative, sha256: sha256(await readFile(path.join(f.root, ...relative.split('/')))) });
  }
  const source = await f.write(['composeApp', 'custom', 'ImageUse.kt'], `
import demo.image.OH_PackingOptions_SetMimeType as setMime
import androidx.compose.ui.napi.JsObject
private fun getController(): JsObject? = null
fun run(options: Long, mime: Long, variable: String) {
    val receiver = getController()
    if (receiver != null) {
        receiver.call("toggle")
        receiver.call(variable)
    }
    setMime(options, mime)
    demo.image.OH_PackingOptions_SetMimeType(options, mime)
    other.setMime(options, mime)
}`);
  await f.write(['composeApp', 'custom', 'Shadow.kt'], `
import demo.image.OH_PackingOptions_SetMimeType as setMime
fun run(setMime: (Int) -> Int) = setMime(2)
`);
  const header = 'multimedia/image_framework/image/image_packer_native.h';
  const headerBytes = 'int OH_PackingOptions_SetMimeType(OH_PackingOptions *options, Image_MimeType *format);\n';
  await f.write(['sdk', 'native', 'sysroot', 'usr', 'include', ...header.split('/')], headerBytes);
  const elf = Buffer.alloc(64);
  Buffer.from([127, 69, 76, 70, 2, 1, 1]).copy(elf);
  elf.writeUInt16LE(3, 16);
  elf.writeUInt16LE(183, 18);
  const gradlePath = 'composeApp/build/bin/libkn.so';
  const hostPath = 'entry/libs/arm64-v8a/libkn.so';
  await f.write(gradlePath.split('/'), elf);
  await f.write(['harmonyApp', ...hostPath.split('/')], elf);
  const model = {
    schemaVersion: 1, hostProduct: 'default', hostModule: 'entry', inputs,
    consumerArtifacts: [{ module: ':composeApp', target: 'ohosArm64', abi: 'arm64-v8a', hostPath, gradlePath, sha256: sha256(elf) }],
    modules: [{ id: ':composeApp', path: 'composeApp', compilations: [{ target: 'ohosArm64', name: 'main',
      sourceSets: [{ name: 'customOhosMain', files: ['custom/ImageUse.kt', 'custom/Shadow.kt'] }],
      dependencies: [], interops: [{ definition: 'native/image.def', declarations: 'build/interop/Image.kt',
        sdkHeaders: [{ family: 'openharmony', path: header, sha256: sha256(headerBytes) }] }],
    }] }],
  };
  const writeModel = async () => {
    f.project.kmpModel = await f.write(['scan-model.json'], JSON.stringify(model));
  };
  await writeModel();
  return { model, source, writeModel };
}

const imageRule = {
  ...rule, ruleId: '238', changedInSdk: '5.0.2(14) Beta1', title: 'HEIF MIME type',
  affectedApis: [{ implementLanguage: 'c', interfaceType: 'method', interfaceName: 'OH_PackingOptions_SetMimeType',
    methodDefinition: 'int OH_PackingOptions_SetMimeType(OH_PackingOptions *, Image_MimeType *)',
    completePath: '/interface/sdk_c/multimedia/image_framework/include/image/image_packer_native.h' }],
};

test('a Gradle model traces each SO to its own transitive Kotlin inputs on the same ABI', async t => {
  const f = await fixture(t);
  const { model, writeModel } = await modelFixture(f);
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'],
    'target_link_libraries(entry PRIVATE libs/arm64-v8a/libkn.so libs/arm64-v8a/libsecond.so)');
  for (const name of ['second', 'common', 'middle']) {
    const build = 'plugins { id("company.ohos") }';
    await f.write([name, 'build.gradle.kts'], build);
    model.inputs.push({ path: path.posix.join(name, 'build.gradle.kts'), sha256: sha256(build) });
    const dependencies = name === 'second' ? [':middle'] : name === 'middle' ? [':common'] : [];
    model.modules.push({ id: ':' + name, path: name, compilations: [{ target: 'ohosArm64', name: 'main',
      sourceSets: [{ name: 'ohosArm64Main', files: name === 'common' ? ['Use.kt'] : [] }], dependencies }] });
  }
  model.modules[0].compilations[0].dependencies.push(':common');
  const source = await f.write(['common', 'Use.kt'], 'fun use() = platform.posix.access("path", 0)');
  const artifact = { ...model.consumerArtifacts[0], module: ':second',
    hostPath: 'entry/libs/arm64-v8a/libsecond.so', gradlePath: 'second/build/libsecond.so' };
  const bytes = await readFile(path.join(f.root, ...model.consumerArtifacts[0].gradlePath.split('/')));
  await f.write(artifact.gradlePath.split('/'), bytes);
  await f.write(['harmonyApp', ...artifact.hostPath.split('/')], bytes);
  model.consumerArtifacts.push(artifact);
  await writeModel();
  const batch = await runScanInBatch('upgrade', { project: f.project, rules: [rule], range, toolchain: f.toolchain,
    outputDirectory: f.root, collectThirdPartyLibs: false });
  const scanJson = JSON.parse(await readFile(batch.scanJson));
  assert.deepEqual(scanJson.kmp.artifacts.map(out => out.sourceModules),
    [[':common', ':composeApp'], [':common', ':middle', ':second']]);
  const view = await inspectScan(await readFile(batch.outputCsv), { mode: 'upgrade', projectPath: f.host, scanJson });
  assert.equal(view.rows.length, 1);
  assert.equal(view.rows[0].kotlinModule, ':common');
  assert.equal(view.rows[0].physicalFile, await realpath(source));
});

test('verified Gradle model and cinterop declaration produce Kotlin rows and separate ArkTS bridge evidence', async t => {
  const f = await fixture(t);
  const { model, source } = await modelFixture(f);
  const result = await runScanInBatch('upgrade', {
    toolchain: f.toolchain, project: f.project, range, rules: [rule, imageRule],
    outputDirectory: f.root, collectThirdPartyLibs: false,
  });
  const scan = JSON.parse(await readFile(result.scanJson, 'utf8'));
  assert.equal(scan.kmp.scannedFileCount, 2, scan.kmp.gaps.join(' / '));
  assert.equal(scan.kmp.model.path, 'scan-model.json');
  assert.deepEqual(scan.kmp.artifacts[0].sourceModules, [':composeApp']);
  assert.equal(scan.kmp.bridgeCandidates.length, 1);
  assert.equal(scan.kmp.bridgeCandidates[0].member, 'toggle');
  assert.equal(scan.kmp.bridgeCandidates[0].status, 'RECEIVER_REQUIRES_CONFIRMATION');
  assert.equal(scan.findings.length, 2);
  assert.ok(scan.findings.every(row => row['Detection Source'] === 'KOTLIN_CINTEROP_STATIC' && row['Rule ID'] === imageRule.ruleId));
  assert.ok(scan.findings.every(row => row.kotlinBinding.abis.join() === 'arm64-v8a' && row.kotlinBinding.origin.length === 1));
  const bytes = await readFile(result.outputCsv);
  const view = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(view.statistics.unresolvedRowCount, 0);
  assert.equal(view.groups[0].files[0].path, await realpath(source));
  const [artifact] = model.consumerArtifacts;
  const updated = Buffer.concat([await readFile(path.join(f.host, artifact.hostPath)), Buffer.from('rebuilt')]);
  const inspect = () => inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  await f.write(artifact.gradlePath.split('/'), updated);
  assert.equal((await inspect()).statistics.unresolvedRowCount, 2);
  await f.write(['harmonyApp', ...artifact.hostPath.split('/')], updated);
  assert.equal((await inspect()).statistics.unresolvedRowCount, 0);
  await f.write(['scan-model.json'], JSON.stringify({ ...model, hostProduct: 'other' }));
  const stale = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(stale.statistics.unresolvedRowCount, 2);
});

test('wrong ABI, wrong SDK header hash and stale build configuration cannot publish cinterop findings', async t => {
  const f = await fixture(t);
  const { model, writeModel } = await modelFixture(f);
  const headers = model.modules[0].compilations[0].interops[0].sdkHeaders;
  headers[0].sha256 = 'a'.repeat(64);
  await writeModel();
  let result = await scanKmp(f.project, [imageRule], f.toolchain);
  assert.equal(result.summary.scannedFileCount, 2, result.summary.gaps.join(' / '));
  assert.deepEqual(result.matches, []);
  assert.ok(result.summary.gaps.some(gap => gap.includes('SDK 头文件声明证据')));

  const artifact = model.consumerArtifacts[0];
  const bytes = await readFile(path.join(f.root, ...artifact.gradlePath.split('/')));
  bytes.writeUInt16LE(62, 18);
  await f.write(artifact.gradlePath.split('/'), bytes);
  await f.write(['harmonyApp', ...artifact.hostPath.split('/')], bytes);
  artifact.sha256 = sha256(bytes);
  await writeModel();
  result = await scanKmp(f.project, [imageRule], f.toolchain);
  assert.equal(result.summary.scannedFileCount, 0);
  assert.ok(result.summary.gaps.some(gap => gap.includes('ABI 的 ELF')));
  await f.write(['composeApp', 'build.gradle.kts'], 'plugins { id("company.other") }');
  result = await scanKmp(f.project, [imageRule], f.toolchain);
  assert.deepEqual(result.matches, []);
  assert.ok(result.summary.gaps.some(gap => gap.includes('SHA-256')));
});

async function cpfFixture(t) {
  const f = await fixture(t);
  const gradleFile = path.join(f.module, 'build.gradle.kts');
  await f.write(['composeApp', 'build.gradle.kts'],
    'plugins { alias(libs.plugins.kotlinMultiplatform) }\n' + await readFile(gradleFile, 'utf8'));
  await f.write(['gradle', 'libs.versions.toml'], '[versions]\nkotlin = "2.2.21-1.3.0"\n[plugins]\n' +
    'kotlinMultiplatform = { id = "org.jetbrains.kotlin.multiplatform", version.ref = "kotlin" }\n');
  const index = JSON.parse(await readFile(new URL('../kmp/cpf-platform-index.json', import.meta.url), 'utf8'));
  const candidateSymbols = ['OH_JSVM_CloseEnvScope', 'OH_ArkUI_MouseEvent_GetRawDeltaX', 'NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL',
    'fstat64', 'OhosImageSourceSupportedFormatList', 'OH_HiAppEvent_OnReceive'];
  const headers = new Map(), bindings = [];
  for (const symbol of candidateSymbols) {
    const entry = index.bindings.find(item => item.symbol === symbol);
    assert.ok(entry, symbol);
    bindings.push(entry);
    const declaration = entry.kind === 'FUNCTION' ? entry.ruleSignature + ';'
      : entry.kind === 'VALUE' ? 'enum cpf { ' + entry.symbol + ' };'
      : entry.kind === 'FUNCTION_POINTER' ? entry.ruleSignature
      : 'typedef struct ' + entry.symbol + ' ' + entry.symbol + ';';
    if (entry.kind === 'VALUE') {
      headers.set(entry.header, '#include "nested/cpf_enum.h"\n');
      headers.set(path.posix.join(path.posix.dirname(entry.header), 'nested', 'cpf_enum.h'), declaration + '\n');
    } else headers.set(entry.header, (headers.get(entry.header) ?? '') + declaration + '\n');
  }
  for (const [header, contents] of headers)
    await f.write(['sdk', 'native', 'sysroot', 'usr', 'include', ...header.split('/')], contents);
  const rules = bindings.map((entry, i) => ({
    ...rule, ruleId: 'cpf-fixture-' + i, title: entry.symbol,
    affectedApis: [{ implementLanguage: 'c', interfaceName: entry.symbol, interfaceType: entry.ruleType,
      methodDefinition: entry.ruleSignature, completePath: entry.rulePath }],
  }));
  const add = (name, source) => f.write(['composeApp', 'src', 'ohosArm64Main', 'kotlin', name + '.kt'], source);
  return { ...f, rules, add, index };
}

test('Kotlin template references reach CSV with original positions, bindings and ABI evidence', async t => {
  const f = await cpfFixture(t);
  const lines = [
    'import platform.posix.access as canAccess',
    'import platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope as closeEnv',
    'import platform.ArkUI.ArkUI_NativeModule.NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL as eventId',
    'fun show(p: String, env: JSVM_Env, scope: JSVM_EnvScope) {',
    '  val log = "🙂 ${canAccess(p, 0)} / ${closeEnv(env, scope)} / $eventId"',
    '  val raw = """$eventId ${canAccess(p, 1)}"""',
    '  val ignored = "\\$eventId \\${closeEnv(env, scope)}"',
    '}',
    'fun hidden(eventId: Int) = "$eventId"',
  ];
  await f.add('Use', lines.join('\r\n'));
  const batch = await runScanInBatch('upgrade', {
    toolchain: f.toolchain, project: f.project, range, rules: [rule, ...f.rules], outputDirectory: f.root, collectThirdPartyLibs: false,
  });
  const scanJson = JSON.parse(await readFile(batch.scanJson));
  const view = await inspectScan(await readFile(batch.outputCsv), { mode: 'upgrade', projectPath: f.host, scanJson });
  assert.equal(scanJson.kmp.status, 'SCANNED');
  assert.equal(view.statistics.unresolvedRowCount, 0);
  const expected = [[5, 'canAccess'], [5, 'closeEnv'], [5, 'eventId'], [6, 'eventId'], [6, 'canAccess']];
  assert.deepEqual(view.rows.map(row => [row.line, row.column, row.evidence['Detection Source']]).sort(),
    expected.map(([line, name]) => [line, lines[line - 1].indexOf(name) + 1,
      name === 'canAccess' ? 'KOTLIN_POSIX_STATIC' : 'KOTLIN_CPF_STATIC']).sort());
  assert.ok(view.rows.every(row => row.evidence.kotlinBinding.abis.length === 2));
});

test('templates include verified cinterop calls and literal ArkTS bridge candidates only', async t => {
  const f = await fixture(t);
  const { source } = await modelFixture(f);
  await writeFile(source, [
    'import demo.image.OH_PackingOptions_SetMimeType as setMime',
    'import androidx.compose.ui.napi.JsObject',
    'fun show(controller: JsObject, p: Long, s: Long, name: String): String {',
    '  val receiver: JsObject = controller',
    '  receiver.call("$name")',
    '  return "${setMime(p, s)} ${receiver.call("toggle")}"',
    '}',
  ].join('\n'));
  const result = await scanKmp(f.project, [imageRule], f.toolchain);
  assert.deepEqual(result.matches.map(hit => hit.detectionSource), ['KOTLIN_CINTEROP_STATIC']);
  assert.deepEqual(result.summary.bridgeCandidates.map(item => item.member), ['toggle']);
});

test('CPF release bindings match calls, constants, function pointers, structure fields and callbacks across both ABIs', async t => {
  const f = await cpfFixture(t);
  const cpfSource = await f.add('CpfUses', `
package verified
import platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope as closeEnv
import platform.ArkUI.ArkUI_NativeModule.*
import kotlinx.cinterop.*
import kotlinx.cinterop.staticCFunction
import platform.posix.fstat64
import platform.ImageKit.Image.OhosImageSourceSupportedFormatList
import platform.PerformanceAnalysisKit.HiAppEvent.OH_HiAppEvent_OnReceive
import platform.PerformanceAnalysisKit.HiAppEvent.OH_HiAppEvent_SetWatcherOnReceive

fun close(env: JSVM_Env, scope: JSVM_EnvScope) = closeEnv(env, scope)
fun delta(event: Event) = OH_ArkUI_MouseEvent_GetRawDeltaX(event)
val event = NODE_SWIPER_EVENT_ON_CONTENT_DID_SCROLL.toInt()
fun check(fd: Int, buffer: Buffer) = fstat64?.invoke(fd, buffer)
fun image(value: OhosImageSourceSupportedFormatList) {
  val typed: OhosImageSourceSupportedFormatList = value
  consume(typed.supportedFormatList)
}
val callback: OH_HiAppEvent_OnReceive = staticCFunction { _, _, _ -> }
fun register(watcher: Watcher) = OH_HiAppEvent_SetWatcherOnReceive(watcher, callback)
`);
  const result = await runScanInBatch('upgrade', {
    toolchain: f.toolchain, project: f.project, range, rules: f.rules, outputDirectory: f.root, collectThirdPartyLibs: false,
  });
  const scan = JSON.parse(await readFile(result.scanJson));
  assert.equal(scan.kmp.cpf.version, '2.2.21-1.3.0');
  assert.deepEqual(new Set(scan.findings.map(item => item.kotlinBinding.usage)),
    new Set(['CALL', 'VALUE_READ', 'POINTER_CALL', 'STRUCT_FIELD', 'CALLBACK_CREATION', 'CALLBACK_REGISTRATION']));
  assert.equal(scan.findings.length, 7);
  assert.ok(scan.findings.every(item => item['Detection Source'] === 'KOTLIN_CPF_STATIC' &&
    item.kotlinBinding.abis.length === 2 && item.kotlinBinding.origin.length === 2));
  assert.equal(scan.findings.find(item => item.kotlinBinding.name.endsWith('GetRawDeltaX')).kotlinBinding.resolution, 'WILDCARD_IMPORT');
  assert.equal(scan.findings.find(item => item.kotlinBinding.usage === 'POINTER_CALL').kotlinBinding.origin[0].nativeSymbol, 'fstat');
  assert.match(scan.findings.find(item => item.kotlinBinding.usage === 'VALUE_READ').kotlinBinding.origin[0].sdkDeclarationHeader,
    /\/nested\/cpf_enum\.h$/);
  const bytes = await readFile(result.outputCsv);
  const view = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(view.statistics.unresolvedRowCount, 0);
  assert.equal(view.groups[0].files[0].path, await realpath(cpfSource));
  await f.write(['gradle.properties'], 'kotlin.native.version=2.2.21-1.0.0\n');
  const stale = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: scan });
  assert.equal(stale.statistics.unresolvedRowCount, 7);
});

test('CPF resolves aliases per call site without leaking function, block or class bindings across scopes', async t => {
  const f = await cpfFixture(t);
  await f.add('Use', [
    'package demo',
    'import platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope as close',
    'fun before() = close(null, null)',
    'fun shadow(close: (Int) -> Unit) = close(1)',
    'fun local() {',
    '  close(null, null)',
    '  if (true) { val close = { _: Int -> Unit }; close(1) }',
    '  close(null, null)',
    '  val close = { _: Int -> Unit }',
    '  close(2)',
    '}',
    'class Handler(val close: (Int) -> Unit) { fun run() = close(2) }',
    'fun after() = close(null, null)',
    'class Unrelated { fun run() = close(null, null) }',
    'fun initialize() { val close = close(null, null) }',
    'class Member { fun run() = close(1); fun close(n: Int) = n }',
  ].join('\n'));
  await f.add('Other', [
    'package demo',
    'fun unrelated() { val close = 1 }',
    'fun another(close: Int) = close',
    'class Listener { fun close() = Unit }',
    'fun callbacks() = listOf(1).map { close -> close }',
  ].join('\n'));
  const result = await scanKmp(f.project, f.rules, f.toolchain);
  assert.deepEqual(result.matches.map(hit => Number(hit.codeLocation.split(':').at(-2))), [3, 6, 8, 13, 14, 15]);
  assert.ok(result.matches.every(hit => hit.binding === 'EXPLICIT_IMPORT' && hit.codeLocation.includes('Use.kt')));
  assert.deepEqual(result.summary.gaps, []);
});

test('business imports and aliases take priority over a CPF wildcard while unrelated locals do not', async t => {
  const f = await cpfFixture(t);
  const symbol = 'OH_JSVM_CloseEnvScope';
  const wildcard = 'package demo\nimport platform.ArkRuntime.JSVM.*\n';
  const call = 'fun use() = ' + symbol + '(null, null)';
  await f.add('Business', 'package business\nfun stop(a: Any?, b: Any?) = Unit\nfun ' + symbol + '(a: Any?, b: Any?) = Unit');
  await f.add('ViaAlias', wildcard + 'import business.stop as ' + symbol + '\n' + call);
  await f.add('ViaImport', wildcard + 'import business.' + symbol + '\n' + call.replace('use()', 'viaImport()'));
  await f.add('OnlyStar', wildcard + call.replace('use()', 'unambiguous()'));
  await f.add('Other', 'package demo\nfun unrelated() { val ' + symbol + ' = 1 }\n' +
    'class Listener { fun ' + symbol + '() = Unit }\nprivate fun ' + symbol + '() = Unit');
  const result = await scanKmp(f.project, f.rules, f.toolchain);
  assert.equal(result.matches.length, 1);
  assert.match(result.matches[0].codeLocation, /OnlyStar\.kt/);
  assert.equal(result.matches[0].binding, 'WILDCARD_IMPORT');
  assert.deepEqual(result.summary.gaps, []);
  await f.add('PackageFunction', 'package demo\nfun ' + symbol + '(a: Any?, b: Any?) = Unit');
  const shadowed = await scanKmp(f.project, f.rules, f.toolchain);
  assert.deepEqual(shadowed.matches, []);
  assert.ok(shadowed.summary.gaps.some(gap => gap.includes('OnlyStar.kt')));
  assert.ok(shadowed.summary.gaps.every(gap => !gap.includes('Via')));
});

test('CPF rules reject shadowed calls, uncertain wildcards, wrong paths and unknown toolchains', async t => {
  const f = await cpfFixture(t);
  await f.add('Conflict', `
package fixture.conflict
import platform.ArkRuntime.JSVM.*
import somewhere.other.*
fun unresolved() = OH_JSVM_CloseEnvScope(null, null)
`);
  await f.add('Shadow', `
package fixture.local
import platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope
fun <T> OH_JSVM_CloseEnvScope(env: T, scope: T) = env
fun local() = OH_JSVM_CloseEnvScope(1, 2)
fun qualified() = platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope(null, null)
`);
  await f.add('NoCall', 'import platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope\nval literal = "OH_JSVM_CloseEnvScope()"');
  let result = await scanKmp(f.project, f.rules, f.toolchain);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].binding, 'QUALIFIED');
  assert.ok(result.summary.gaps.some(gap => gap.includes('Conflict.kt') && gap.includes('唯一解析')));
  const movedRule = { ...f.rules[0], affectedApis: f.rules[0].affectedApis.map(api => ({ ...api, completePath: '/unrelated/jsvm.h' })) };
  result = await scanKmp(f.project, [movedRule], f.toolchain);
  assert.deepEqual(result.matches, []);
  assert.ok(result.summary.gaps.some(gap => gap.includes('规则签名')));
  await f.write(['gradle.properties'], 'kotlin.native.version=2.2.21-1.0.0\n');
  result = await scanKmp(f.project, f.rules, f.toolchain);
  assert.deepEqual(result.matches, []);
  assert.ok(result.summary.gaps.some(gap => gap.includes('工具链版本')));
});

test('links multiple custom Gradle libraries by exact host path and keeps confirmed sources when another source directory is generated', async t => {
  const f = await fixture(t);
  const cmake = `set(HOST_ROOT \${CMAKE_CURRENT_SOURCE_DIR}/../../..)
target_link_libraries(entry PRIVATE "\${HOST_ROOT}/libs/arm64-v8a/libcatalog.so" "\${HOST_ROOT}/libs/arm64-v8a/libfeatures.so")
`;
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'], cmake);
  await f.write(['settings.gradle.kts'], 'include(":shared", ":features")');
  for (const [module, name] of [['shared', 'catalog'], ['features', 'features']]) {
    await f.write([module, 'build.gradle.kts'], `kotlin {
      ohosArm64 { binaries.sharedLib { baseName = "${name}" } }
      sourceSets {
        matching { it.name == "ohosMain" }.configureEach {
          kotlin.srcDir(generatedTask)
          kotlin.srcDir("additional")
        }
      }
    }
    tasks.register<Copy>("publish") {
      into(rootProject.layout.projectDirectory.dir("harmonyApp/entry"))
      from(layout.buildDirectory.file("bin/ohosArm64/debugShared/lib${name}.so")) { into("libs/arm64-v8a") }
    }`);
    await f.write([module, 'src', 'ohosMain', 'kotlin', 'Use.kt'], 'fun ohos() = platform.posix.access("a", 0)');
    await f.write([module, 'additional', 'More.kt'], 'fun extra() = platform.posix.access("b", 0)');
    await f.write([module, 'src', 'androidMain', 'kotlin', 'Ignore.kt'], 'fun wrong() = platform.posix.access("c", 0)');
  }
  const result = await scanKmp(f.project, [rule], f.toolchain);
  assert.equal(result.summary.scannedFileCount, 4);
  assert.deepEqual(new Set(result.summary.artifacts.map(item => item.module)), new Set([':shared', ':features']));
  assert.equal(result.matches.length, 4);
  assert.ok(result.summary.gaps.some(gap => gap.includes('生成源码')));
  assert.ok(result.summary.artifacts.every(out => out.sourceModules.join() === out.module));
  const build = path.join(f.root, 'features', 'build.gradle.kts');
  const previous = await readFile(build, 'utf8');
  await writeFile(build, previous.replace('sourceSets {', 'sourceSets { ohosArm64Main.dependencies { api(project(":shared")) }'));
  const batch = await runScanInBatch('upgrade', { project: f.project, rules: [rule], range, toolchain: f.toolchain,
    outputDirectory: f.root, collectThirdPartyLibs: false });
  const scanJson = JSON.parse(await readFile(batch.scanJson));
  assert.deepEqual(scanJson.kmp.artifacts.find(out => out.module === ':features').sourceModules, [':features', ':shared']);
  const bytes = await readFile(batch.outputCsv);
  const inspect = () => inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson });
  assert.equal((await inspect()).statistics.unresolvedRowCount, 0);
  await writeFile(build, previous);
  const stale = await inspect();
  assert.equal(stale.statistics.unresolvedRowCount, 2);
  assert.ok(stale.rows.filter(row => !row.physicalFile).every(row => row.gaps[0].includes('发布关系已变化')));
});

test('uses a verified Ninja linker edge for computed CMake options and rejects changed build evidence', async t => {
  const f = await fixture(t);
  const cmake = await f.write(['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'],
    'target_link_libraries(entry PRIVATE ${libraries})');
  const ninjaPath = await f.write(['harmonyApp', 'entry', '.cxx', 'default', 'default', 'debug', 'arm64-v8a', 'build.ninja'],
    'placeholder');
  const library = path.join(f.project.root, 'entry', 'libs', 'arm64-v8a', 'libkn.so')
    .split(path.sep).join('/').replace(/[ $:]/g, char => '$' + char);
  const text = `build libentry.so: CXX_SHARED_LIBRARY_LINKER__entry_Debug test.o | ${library}\n`;
  await writeFile(ninjaPath, text);
  const records = [{ module: 'entry', selectedNinja: await realpath(ninjaPath), ninjaSha256: sha256(text),
    configurationSources: [{ file: await realpath(cmake), hash: sha256(await readFile(cmake)) }] }];
  const scan = await runScanInBatch('upgrade', { project: f.project, rules: [rule], range, toolchain: f.toolchain,
    outputDirectory: f.root, collectThirdPartyLibs: false, nativeBuilds: records });
  const evidence = JSON.parse(await readFile(scan.scanJson));
  assert.equal(evidence.kmp.nativeContext.records.length, 1);
  assert.equal(evidence.findings.length, 2);
  const bytes = await readFile(scan.outputCsv);
  const current = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: evidence });
  assert.equal(current.statistics.unresolvedRowCount, 0);
  await writeFile(ninjaPath, text + '# changed');
  const stale = await inspectScan(bytes, { mode: 'upgrade', projectPath: f.host, scanJson: evidence });
  assert.equal(stale.statistics.unresolvedRowCount, 2);
});

test('Kotlin/JS artifact is separately identified from the scoped declaration without reporting rule hits', async t => {
  const f = await fixture(t);
  await f.write(['settings.gradle.kts'], 'include(":other")');
  await f.write(['harmonyApp', 'entry', 'build-profile.json5'], '{}');
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'core.d.ts'], 'export declare const value: number;');
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'core.js'],
    '//region block: pre-declaration\ninitMetadataForClass(Foo, "Foo");');
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'plain.d.ts'], 'export declare const value: number;');
  await f.write(['harmonyApp', 'entry', 'src', 'main', 'ets', 'plain.js'], 'export const value = 1;');
  const project = await loadProject(f.host, 'default');
  const result = await scanKmp(project, [rule], f.toolchain);
  assert.equal(result.summary.status, 'NOT_SCANNED');
  assert.deepEqual(result.summary.kotlinJs, [{ path: 'entry/src/main/ets/core.js', declaration: 'entry/src/main/ets/core.d.ts' }]);
  assert.match(result.summary.gaps[0], /生成产物未扫描/);
  assert.deepEqual(result.matches, []);
});

function mockIndex(t, transform) {
  const read = fs.readFile;
  const mock = t.mock.method(fs, 'readFile', async (file, ...args) => {
    const bytes = await read(file, ...args);
    return path.basename(String(file)) === 'cpf-platform-index.json' ? transform(bytes) : bytes;
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
}

test('CPF index failures keep independent cinterop evidence and bridge candidates', async t => {
  const f = await fixture(t);
  await modelFixture(f);
  mockIndex(t, () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); });
  const result = await scanKmp(f.project, [imageRule], f.toolchain);
  assert.equal(result.summary.status, 'PARTIAL');
  assert.ok(result.summary.gaps.some(text => text.includes('ENOENT')));
  assert.equal(result.summary.bridgeCandidates.length, 1);
  assert.deepEqual(result.matches.map(row => row.detectionSource), ['KOTLIN_CINTEROP_STATIC', 'KOTLIN_CINTEROP_STATIC']);
});

test('CPF pins the LF index for all releases and isolates corruption or changes from POSIX', async t => {
  const f = await cpfFixture(t);
  const catalog = ['gradle', 'libs.versions.toml'];
  const initial = await readFile(path.join(f.root, ...catalog), 'utf8');
  await f.add('JsVm', 'fun close() = platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope(null, null)');
  const scan = () => scanKmp(f.project, [rule, f.rules[0]], f.toolchain);
  const expected = (await scan()).summary.cpf.indexSha256;
  let mode, reads;
  mockIndex(t, bytes => {
    if (mode === 'crlf') return Buffer.from(bytes.toString().replace(/\r?\n/g, '\r\n'));
    if (mode === 'changed' && ++reads === 1) return bytes;
    return Buffer.concat([bytes, Buffer.from(' ')]);
  });
  for (const suffix of ['1.0.0', '1.1.0', '1.2.0', '1.3.0']) {
    await f.write(catalog, initial.replace('1.3.0', suffix));
    mode = 'crlf';
    const valid = await scan();
    assert.equal(valid.summary.cpf.indexSha256, expected);
    assert.equal(valid.matches.filter(row => row.detectionSource === 'KOTLIN_CPF_STATIC').length, 1);
    for (mode of ['corrupt', 'changed']) {
      reads = 0;
      const invalid = await scan();
      assert.equal(invalid.summary.status, 'PARTIAL');
      assert.deepEqual(invalid.summary.cpf.releases, []);
      assert.ok(invalid.summary.cpf.coverage.every(item => item.status === 'INDEX_MISSING'));
      assert.ok(invalid.summary.gaps.some(text => text.includes(mode === 'changed' ? '扫描期间' : 'SHA-256')));
      assert.deepEqual(invalid.matches.map(row => row.detectionSource), ['KOTLIN_POSIX_STATIC', 'KOTLIN_POSIX_STATIC']);
    }
  }
});

test('all four verified CPF versions use one index with separate release evidence', async t => {
  const f = await cpfFixture(t);
  const catalog = ['gradle', 'libs.versions.toml'];
  const initial = await readFile(path.join(f.root, ...catalog), 'utf8');
  await f.add('JsVm', 'fun close() = platform.ArkRuntime.JSVM.OH_JSVM_CloseEnvScope(null, null)');
  const digests = new Set(), indexDigests = new Set();
  for (const suffix of ['1.0.0', '1.1.0', '1.2.0', '1.3.0']) {
    const version = '2.2.21-' + suffix;
    await f.write(catalog, initial.replace('2.2.21-1.3.0', version));
    const result = await scanKmp(f.project, [f.rules[0]], f.toolchain);
    assert.equal(result.matches.length, 1, result.summary.gaps.join(' / '));
    assert.ok(result.summary.cpf.coverage.every(item => item.status === 'INDEX_MATCHED' && item.version === version));
    assert.ok(result.matches[0].origins.every(item => item.version === version));
    digests.add(result.summary.cpf.releases[0].archiveSha256);
    indexDigests.add(result.summary.cpf.indexSha256);
  }
  assert.equal(digests.size, 4);
  assert.equal(indexDigests.size, 1);
  await f.write(catalog, initial.replace('2.2.21-1.3.0', '2.2.21-0.1.0'));
  const unknown = await scanKmp(f.project, [f.rules[0]], f.toolchain);
  assert.equal(unknown.matches.length, 0);
  assert.ok(unknown.summary.cpf.coverage.every(item => item.status === 'INDEX_MISSING'));
});
