import assert from 'node:assert/strict';
import { mkdir, readFile, realpath, symlink } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { inspectScan } from '../../shared/platform/scan-inspection.mjs';
import { scanKmp } from '../kmp/entry.mjs';
import { fixture, range, rule } from './helpers/kmp-fixture.mjs';
import { runScanInBatch } from './helpers/scan-batch.mjs';

const cmake = ['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'];
const call = 'fun use() = platform.posix.access("path", 0)';

async function configure(f, armSources) {
  await f.write(['composeApp', 'build.gradle.kts'], `
plugins { kotlin("multiplatform") version "2.2.21-1.3.0" }
kotlin {
    listOf(ohosArm64(), ohosX64()).forEach { target ->
        target.binaries.sharedLib { baseName = "kn" }
    }
    sourceSets {
        val ohosMain by creating { dependsOn(commonMain.get()) }
        val ohosArm64Main by getting { ${armSources} }
        val androidMain by getting { kotlin.srcDirs("build/generated/android") }
    }
}
tasks.register<Copy>("publish") {
    into(rootProject.file("harmonyApp"))
    from("build/bin/ohosArm64/debugShared/libkn.so") { into("entry/libs/arm64-v8a") }
    from("build/bin/ohosX64/debugShared/libkn.so") { into("entry/libs/x86_64") }
}`);
}

test('CMake directory aliases resolve the CMP host link for each ABI without Ninja evidence', async t => {
  const f = await fixture(t);
  const link = `
if(CMAKE_OHOS_ARCH_ABI STREQUAL "x86_64" OR OHOS_ARCH STREQUAL "x86_64")
    set(LIBKN_ABI_DIR "x86_64")
else()
    set(LIBKN_ABI_DIR "arm64-v8a")
endif()
target_link_libraries(entry PUBLIC \${NATIVERENDER_ROOT_PATH}/../../../libs/\${LIBKN_ABI_DIR}/libkn.so)`;
  for (const alias of [
    'set(NATIVERENDER_ROOT_PATH ${CMAKE_CURRENT_SOURCE_DIR})',
    'set(BASE "${CMAKE_CURRENT_SOURCE_DIR}")\nset(NATIVERENDER_ROOT_PATH "${BASE}")',
  ]) {
    await f.write(cmake, alias + link);
    const result = await scanKmp(f.project, [rule], f.toolchain);
    assert.equal(result.matches.length, 2, result.summary.gaps.join(' / '));
    assert.deepEqual(result.matches[0].abis, ['arm64-v8a', 'x86_64']);
  }
  for (const alias of [
    'set(NATIVERENDER_ROOT_PATH ${UNKNOWN})',
    'set(NATIVERENDER_ROOT_PATH ${CMAKE_CURRENT_SOURCE_DIR})\nset(NATIVERENDER_ROOT_PATH elsewhere)',
  ]) {
    await f.write(cmake, alias + link);
    const result = await scanKmp(f.project, [rule], f.toolchain);
    assert.equal(result.summary.status, 'NOT_SCANNED');
    assert.deepEqual(result.matches, []);
  }
});

test('srcDirs keeps default, additional and inherited sources scoped to the consuming target', async t => {
  const f = await fixture(t);
  await configure(f, `
    kotlin.srcDirs(
        "src/ohosArm64Main/kotlin",
        "src/ohosArm64Main/generatedKotlin",
        "extra",
    )
    dependsOn(ohosMain)`);
  await f.write(['composeApp', 'src', 'ohosArm64Main', 'generatedKotlin', 'Generated.kt'], call);
  await f.write(['composeApp', 'extra', 'Use.kt'], call);
  await f.write(['composeApp', 'src', 'ohosMain', 'kotlin', 'Shared.kt'], call);
  await f.write(['composeApp', 'src', 'ohosX64Main', 'kotlin', 'X64.kt'], call);
  await f.write(['composeApp', 'build', 'generated', 'android', 'Ignore.kt'], call);
  const result = await scanKmp(f.project, [rule], f.toolchain);
  assert.deepEqual(result.summary.files, [
    { path: 'extra/Use.kt', abis: ['arm64-v8a'] },
    { path: 'src/ohosArm64Main/generatedKotlin/Generated.kt', abis: ['arm64-v8a'] },
    { path: 'src/ohosArm64Main/kotlin/Use.kt', abis: ['arm64-v8a'] },
    { path: 'src/ohosMain/kotlin/Shared.kt', abis: ['arm64-v8a'] },
    { path: 'src/ohosX64Main/kotlin/X64.kt', abis: ['x86_64'] },
  ]);
  assert.equal(result.matches.length, 6);
  assert.equal(result.summary.status, 'SCANNED', result.summary.gaps.join(' / '));
});

test('dynamic srcDirs arguments do not invalidate literal siblings or expose nested paths', async t => {
  const f = await fixture(t);
  await configure(f, `
    kotlin.srcDirs("extra", provider("ignore", "other"), "\${computed}", "../external", "last",)
    if (enabled) { kotlin.srcDirs("ignore") }
    if (enabled) kotlin.srcDir("ignore") else kotlin.srcDirs("other")
    other.kotlin.srcDir("other")
  `);
  for (const directory of ['extra', 'ignore', 'other', 'last'])
    await f.write(['composeApp', directory, 'Use.kt'], call);
  await f.write(['external', 'Escaped.kt'], call);
  const result = await scanKmp(f.project, [rule], f.toolchain);
  assert.deepEqual(result.summary.files.map(item => item.path),
    ['extra/Use.kt', 'last/Use.kt', 'src/ohosArm64Main/kotlin/Use.kt']);
  assert.equal(result.summary.status, 'PARTIAL');
  assert.ok(result.summary.gaps.some(gap => gap.includes('ohosArm64Main') && gap.includes('编译模型')));
});

test('only explicitly compiled generated inputs can produce API rows and survive scan readback', async t => {
  const f = await fixture(t);
  await configure(f, 'kotlin.srcDir("build/generated/ohosBindings")');
  const dir = ['composeApp', 'build', 'generated', 'ohosBindings'];
  const generated = await f.write([...dir, 'Call.kt'], call);
  await f.write([...dir, 'Proxy.kt'], 'fun forward(ref: ArkObject) = ref.callMethod("access")');
  await f.write(['composeApp', 'build', 'generated', 'unrelated', 'Other.kt'], call);
  await f.write(['composeApp', 'build', 'intermediates', 'Stale.kt'], call);
  const batch = await runScanInBatch('upgrade', { project: f.project, range, rules: [rule],
    toolchain: f.toolchain, outputDirectory: f.root, collectThirdPartyLibs: false });
  const scanJson = JSON.parse(await readFile(batch.scanJson, 'utf8'));
  const csv = await readFile(batch.outputCsv);
  const inspect = () => inspectScan(csv, { mode: 'upgrade', projectPath: f.host, scanJson });
  assert.equal(scanJson.kmp.status, 'SCANNED', scanJson.kmp.gaps.join(' / '));
  assert.equal(scanJson.kmp.scannedFileCount, 3);
  assert.equal(scanJson.findings.length, 3);
  const view = await inspect();
  assert.equal(view.statistics.unresolvedRowCount, 0);
  const physical = await realpath(generated);
  assert.deepEqual(view.rows.find(row => row.physicalFile === physical).kotlinAbis, ['arm64-v8a']);
  const unrelated = await scanKmp(f.project, [{ ...rule, affectedApis: [{ implementLanguage: 'arkts' }] }], f.toolchain);
  assert.ok(!unrelated.summary.files.some(item => item.path.startsWith('build/')));
  await configure(f, '');
  assert.equal((await inspect()).statistics.unresolvedRowCount, 1);
});

test('broad, unavailable and redirected generated roots leave a gap without scanning build outputs', async t => {
  const f = await fixture(t);
  const parent = path.join(f.module, 'build', 'generated');
  await mkdir(parent, { recursive: true });
  const cache = path.join(f.module, 'build', 'cache');
  await f.write(['composeApp', 'build', 'cache', 'Stale.kt'], call);
  await f.write(['composeApp', 'build', 'generated', 'unrelated', 'Ignored.kt'], call);
  await symlink(cache, path.join(parent, 'redirect'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const source of ['.', 'src', 'build', 'build/generated', 'build/cache', 'build/generated/missing', 'build/generated/redirect']) {
    await configure(f, `kotlin.srcDirs("${source}")`);
    const { summary, matches } = await scanKmp(f.project, [rule], f.toolchain);
    assert.deepEqual(summary.files.map(item => item.path), ['src/ohosArm64Main/kotlin/Use.kt'], source);
    assert.equal(matches.length, 2);
    assert.equal(summary.status, 'PARTIAL');
    assert.ok(summary.gaps.some(gap => gap.includes('源目录')), source);
  }
});
