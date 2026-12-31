import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { loadProject } from '../../core/project.mjs';
import { parseVersion } from '../../../shared/platform/version.mjs';

export const rule = {
  ruleId: 'CH2026072798462', changedInSdk: '26.0.0 Release', provider: 'DEVECO',
  changeType: 'API Behavior Change', changeOperation: 'API_BEHAVIOR', title: 'Sandbox access',
  sourceReference: 'CH2026072798462.md:8', affectedVersions: '26.0.0(26)',
  url: 'https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/changelogs-for-all-apps-7003#ch2026072798462',
  affectedApis: [{ implementLanguage: 'c', interfaceName: 'access', interfaceType: 'method',
    methodDefinition: 'int access(const char *, int)', completePath: '/sdk_c/musl/ndk_musl_include/unistd.h' }],
};
rule.rawEntry = { affectedApis: rule.affectedApis, interfaceChanges: { id: rule.ruleId } };
export const range = { start: parseVersion('6.0.1(21) Release'), end: parseVersion('26.0.0 Release') };

export async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kmp-scan-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const host = path.join(root, 'harmonyApp'), module = path.join(root, 'composeApp'), sdk = path.join(root, 'sdk');
  const write = async (parts, text) => {
    const target = path.join(root, ...parts);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text);
    return target;
  };
  await write(['harmonyApp', 'build-profile.json5'], JSON.stringify({
    app: { products: [{ name: 'default' }] }, modules: [{ name: 'entry', srcPath: 'entry' }],
  }));
  await write(['harmonyApp', 'entry', 'build-profile.json5'],
    JSON.stringify({ buildOption: { externalNativeOptions: {
      path: 'src/main/cpp/CMakeLists.txt', abiFilters: ['arm64-v8a', 'x86_64'],
    } } }));
  await write(['harmonyApp', 'entry', 'src', 'main', 'module.json5'], '{"module":{"type":"entry"}}');
  await write(['harmonyApp', 'entry', 'src', 'main', 'cpp', 'CMakeLists.txt'],
    'set_target_properties(ComposeApp PROPERTIES IMPORTED_LOCATION "libs/${CMAKE_OHOS_ARCH_ABI}/libkn.so")');
  await write(['settings.gradle.kts'], 'include(":composeApp")');
  await write(['composeApp', 'build.gradle.kts'], `
kotlin {
    listOf(ohosArm64(), ohosX64()).forEach { target ->
        target.binaries.sharedLib { baseName = "kn" }
    }
    sourceSets {
        val ohosMain by creating {
            dependsOn(commonMain.get())
            kotlin.srcDir("src/ohosArm64Main/kotlin")
        }
        val ohosArm64Main by getting {
            val shared = file("src/ohosArm64Main/kotlin").absolutePath
            kotlin.exclude { it.file.toPath().startsWith(shared) }
            dependsOn(ohosMain)
        }
        val ohosX64Main by getting { dependsOn(ohosMain) }
    }
}
tasks.register<Copy>("publishBinaries") {
    into(rootProject.file("harmonyApp"))
    from("build/bin/ohosArm64/debugShared/libkn.so") { into("entry/libs/arm64-v8a") }
    from("build/bin/ohosX64/debugShared/libkn.so") { into("entry/libs/x86_64") }
}
`);
  const kotlin = 'import platform.posix.access as canAccess\nimport platform.posix.stat\n'
    + 'fun check(p: String) {\n  canAccess(p, 2); canAccess(p, 4)\n  val st = alloc<stat>()\n  stat(p, st.ptr)\n}\n';
  const source = await write(['composeApp', 'src', 'ohosArm64Main', 'kotlin', 'Use.kt'], kotlin);
  await write(['composeApp', 'src', 'androidMain', 'kotlin', 'Ignore.kt'], kotlin);
  await write(['sdk', 'native', 'sysroot', 'usr', 'include', 'unistd.h'], 'int access(const char *, int);\n');
  await write(['sdk', 'native', 'sysroot', 'usr', 'include', 'sys', 'stat.h'], 'int stat(const char *, struct stat *);\n');
  const project = await loadProject(host, 'default');
  return { root, host, module, source, project, write, toolchain: { sdkFamilies: { openharmony: path.join(sdk, 'ets') } } };
}
