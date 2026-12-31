import path from 'node:path';
import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { parseJson5 } from '../shared/format/json5.mjs';
import { zipEntries } from '../shared/format/zip.mjs';
import { physicalOutput } from '../shared/platform/generated-output.mjs';
import { elfMachine, KMP_TARGET_ABIS } from '../shared/platform/kmp-model.mjs';
import { normalizeComparablePath, relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { apiLevelOf } from '../shared/platform/version.mjs';
import { bundleState } from './rn-bundle.mjs';

const observer = fileURLToPath(new URL('./kmp-evidence.gradle', import.meta.url));
const targetNames = new Map([...KMP_TARGET_ABIS].map(([target, abi]) => [abi, target]));
const taskPath = /^(?::[A-Za-z0-9_-]+)+$/;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function outputPath(root, relative) {
  check(typeof relative === 'string' && !/[:\\\0]/.test(relative) &&
    relative.split('/').every(part => part && part !== '.' && part !== '..'), 'KMP 产物需要根目录内的相对路径');
  const file = path.join(root, ...relative.split('/'));
  check(samePath(await physicalOutput(file), file), 'KMP 产物路径存在物理重定向：' + relative);
  return file;
}

function property(args, name, fallback) {
  const matches = args.filter(value => value.startsWith(name + '=') || value.startsWith('-p' + name + '='));
  check(matches.length <= 1, 'Hvigor 参数重复：' + name);
  return matches.length ? matches[0].split('=')[1] : fallback;
}

export async function prepareKmpBuild(config, receipt, args, artifacts) {
  check(config && Array.isArray(config.outputs) && config.outputs.length && receipt.inputBasis && artifacts?.length,
    'KMP 构建需要发布映射、--inputs 和 --artifacts');
  const host = receipt.cwd, root = path.dirname(host);
  const { product, variant } = config;
  check(typeof product === 'string' && product && product === property(args, 'product', 'default') &&
    ['debug', 'release'].includes(variant) && variant === property(args, 'buildMode', 'debug'),
  'KMP 与 Hvigor 的 product 或 buildMode 不匹配');
  const frozen = new Set(receipt.inputBasis.files.map(item => normalizeComparablePath(item.file)));
  const required = file => check(frozen.has(normalizeComparablePath(file)), 'KMP 构建输入缺少 ' + file);
  const profilePath = path.join(host, 'build-profile.json5');
  required(profilePath);
  const profile = parseJson5(await readFile(profilePath, 'utf8'));
  const productConfig = profile.app?.products?.find(item => item.name === product);
  const compatible = apiLevelOf(productConfig?.compatibleSdkVersion);
  const target = apiLevelOf(productConfig?.targetSdkVersion ?? productConfig?.compatibleSdkVersion);
  check(compatible >= 17 && target >= compatible, 'KMP 二期需要核实 product 的 target 与 compatible（API 17 起）');
  check(['settings.gradle.kts', 'settings.gradle'].some(name => frozen.has(normalizeComparablePath(path.join(root, name)))),
    'KMP 构建输入缺少 Gradle settings');
  const command = await realpath(path.join(root, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'));
  check(relativePathInside(root, command), 'Gradle Wrapper 超出工程范围');
  required(command);
  for (const relative of ['build.gradle.kts', 'build.gradle', 'gradle.properties', 'gradle/libs.versions.toml',
    'gradle/wrapper/gradle-wrapper.properties', 'gradle/wrapper/gradle-wrapper.jar']) {
    const file = path.join(root, relative);
    if (await stat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) required(file);
  }
  check(!config.javaHome || path.isAbsolute(config.javaHome), 'KMP javaHome 需要绝对路径');
  const javaHome = config.javaHome ? await realpath(config.javaHome) : receipt.processEnvironment.JAVA_HOME;
  const outputs = [], seen = new Set();
  const allowed = await Promise.all(artifacts.map(physicalOutput));
  for (const item of config.outputs) {
    const { module, abi, publishTask, hostModule, strip, packagedName } = item;
    const nativeTarget = targetNames.get(abi);
    check(nativeTarget && taskPath.test(module) && taskPath.test(publishTask) &&
      typeof hostModule === 'string' && hostModule && path.isAbsolute(item.hap), 'KMP 发布模块、任务、ABI 或 HAP 无效');
    const consumer = profile.modules?.find(entry => entry.name === hostModule);
    check(consumer && (!consumer.targets?.length || consumer.targets.some(t => !t.applyToProducts || t.applyToProducts.includes(product))),
      'KMP 宿主模块未参与当前 product');
    const gradle = await outputPath(root, item.gradlePath);
    const library = await outputPath(host, item.hostPath);
    const hap = await physicalOutput(item.hap);
    const name = packagedName ?? path.basename(library);
    check(allowed.some(file => samePath(file, hap)) && path.extname(hap) === '.hap' &&
      relativePathInside(host, hap) && relativePathInside(host, gradle) === null &&
      [gradle, library].every(file => path.extname(file) === '.so') && /^lib[\w.+-]+\.so$/.test(name),
    'KMP 发布路径、宿主库或目标 HAP 无效');
    check(!strip || ['--strip-debug', '--strip-unneeded', '--strip-all'].includes(strip), '不支持的 KMP strip 模式');
    const suffix = nativeTarget[0].toUpperCase() + nativeTarget.slice(1);
    const linkTask = item.linkTask ?? module + ':link' + (variant === 'debug' ? 'Debug' : 'Release') + 'Shared' + suffix;
    check(taskPath.test(linkTask) && linkTask.slice(0, linkTask.lastIndexOf(':')) === module &&
      linkTask.toLowerCase().endsWith(variant + 'shared' + nativeTarget.toLowerCase()), 'KMP 链接任务与模块、变体或 ABI 不匹配');
    const entry = path.posix.join('libs', abi, name);
    const key = normalizeComparablePath(hap) + '#' + entry;
    check(!seen.has(key), 'KMP 打包映射重复：' + entry);
    seen.add(key);
    outputs.push({ module, abi, hostModule, publishTask, linkTask, compileName: 'compileKotlin' + suffix,
      gradle, library, hap, entry, strip });
  }
  const request = path.join(receipt.directory, 'kmp-request.json');
  const trace = path.join(receipt.directory, 'kmp-gradle.json');
  await writeFile(request, JSON.stringify({ root, outputs, trace }), { flag: 'wx' });
  const tasks = [...new Set(outputs.map(item => item.publishTask))];
  return { root, product, variant, compatible, target, outputs, command, javaHome, trace,
    args: ['--no-daemon', '--no-configuration-cache', '--no-build-cache', '--rerun-tasks', '--console=plain',
      '--init-script', observer, '-Dharmony.kmp.request=' + request, ...tasks] };
}

async function libraryState(file, abi) {
  check(samePath(file, await realpath(file)) && await elfMachine(file) === (abi === 'arm64-v8a' ? 183 : 62),
    'KMP 共享库路径或 ELF 架构不匹配：' + file);
  return bundleState(file);
}

export async function beforeKmpBuild(plan) {
  for (const item of plan.outputs) item.prior = await bundleState(item.gradle, true);
}

// The observer records the actual compile dependencies of each link task, including local subprojects.
export async function verifyKmpPublication(plan, receipt, execute) {
  const bytes = await readFile(plan.trace);
  const trace = JSON.parse(bytes);
  const frozen = new Map(receipt.inputBasis.files.map(item => [normalizeComparablePath(item.file), item.hash]));
  check(trace.gradleVersion && trace.javaVersion && trace.outputs?.length === plan.outputs.length, '缺少本轮 Gradle 任务证据');
  const publications = [];
  for (const [index, item] of plan.outputs.entries()) {
    const link = trace.tasks[item.linkTask], publish = trace.tasks[item.publishTask];
    const proof = trace.outputs[index];
    check(proof.linkTask === item.linkTask && proof.publishTask === item.publishTask && link?.executed &&
      publish?.executed && link.role === 'link' && publish.role === 'publish' && proof.compiles?.length,
    'Gradle 未执行本轮链接或发布任务：' + item.linkTask);
    const produced = await libraryState(item.gradle, item.abi);
    check(relativePathInside(link.projectDir, item.gradle) && JSON.stringify(produced) !== JSON.stringify(item.prior) &&
      link.outputs.some(out => samePath(out.file, item.gradle) && out.hash === produced.sha256),
    'Gradle 未重新生成声明的共享库或发布后被替换：' + item.gradle);
    const sources = new Set();
    for (const task of proof.compiles) {
      const compile = trace.tasks[task];
      check(compile?.executed && compile.role === 'compile' && task.endsWith(':' + item.compileName),
        '缺少本轮 Kotlin 编译任务执行证据：' + task);
      check(['build.gradle.kts', 'build.gradle'].some(name => frozen.has(normalizeComparablePath(path.join(compile.projectDir, name)))),
        'KMP 构建输入缺少模块构建配置：' + compile.projectDir);
      for (const source of compile.sources) {
        const expected = frozen.get(normalizeComparablePath(source.file));
        if (!expected && relativePathInside(path.join(compile.projectDir, 'build'), source.file)) continue;
        check(expected, 'KMP 构建输入缺少实际编译的 Kotlin 文件：' + source.file);
        check(expected === source.hash, 'Gradle 编译时 Kotlin 输入与快照不一致：' + source.file);
        sources.add(source.file);
      }
    }
    check(sources.size, 'Gradle 实际编译输入未覆盖已冻结的 Kotlin 文件：' + item.linkTask);
    const consumed = await libraryState(item.library, item.abi);
    let transform;
    if (item.strip) {
      const sdk = receipt.processEnvironment.DEVECO_SDK_HOME;
      check(sdk, '缺少用于复核 strip 的 DevEco SDK');
      const tool = path.join(sdk, 'default', 'openharmony', 'native', 'llvm', 'bin',
        process.platform === 'win32' ? 'llvm-strip.exe' : 'llvm-strip');
      const output = path.join(receipt.directory, 'stripped-' + index + '.so');
      const stage = 'strip' + index;
      const record = await execute(stage, tool, [item.strip, '-o', output, item.gradle], 120_000);
      check(record.status === 'SUCCEEDED', '无法复核 strip 转换');
      transform = { stage, file: output, sha256: (await libraryState(output, item.abi)).sha256 };
    }
    check(consumed.sha256 === produced.sha256 || consumed.sha256 === transform?.sha256,
      'KMP 宿主消费库与本轮 Gradle 产物不一致：' + item.library);
    publications.push({ ...item, sources: [...sources], gradleSha256: produced.sha256, hostSha256: consumed.sha256, transform });
  }
  return { product: plan.product, variant: plan.variant, compatible: plan.compatible, target: plan.target,
    gradleVersion: trace.gradleVersion, javaVersion: trace.javaVersion, javaHome: plan.javaHome,
    trace: { file: plan.trace, hash: sha256(bytes) }, publications };
}

export async function verifyKmpPackages(proof, artifacts, previous) {
  const packaged = [];
  for (const [hap, prior] of previous) {
    const artifact = artifacts.find(item => samePath(item.file, hap));
    check(artifact && samePath(await realpath(hap), hap) && JSON.stringify(await bundleState(hap)) !== JSON.stringify(prior),
      'Hvigor 未生成本轮 HAP：' + hap);
    const bytes = await readFile(hap);
    check(sha256(bytes) === artifact.hash, 'KMP 目标 HAP 已变化');
    const outputs = proof.publications.filter(item => samePath(item.hap, hap));
    const entries = zipEntries(bytes, name => name === 'module.json' || outputs.some(item => item.entry === name),
      { maxEntrySize: 512 * 1024 * 1024, maxTotalSize: 1024 * 1024 * 1024 });
    const manifests = entries.filter(item => item.name === 'module.json');
    check(manifests.length === 1, 'KMP HAP 缺少唯一 module.json');
    const { module, app } = JSON.parse(manifests[0].bytes);
    check(apiLevelOf(app?.targetAPIVersion) === proof.target && apiLevelOf(app?.minAPIVersion) === proof.compatible,
      'KMP HAP 的 target 或 compatible 与 product 不一致');
    for (const { prior: _prior, ...item } of outputs) {
      const files = entries.filter(entry => entry.name === item.entry);
      const hash = files.length === 1 && sha256(files[0].bytes);
      check(module?.name === item.hostModule && hash === (item.transform?.sha256 ?? item.hostSha256) &&
        (await libraryState(item.gradle, item.abi)).sha256 === item.gradleSha256 &&
        (await libraryState(item.library, item.abi)).sha256 === item.hostSha256,
      'KMP 产物、宿主模块或 HAP 库不一致：' + item.entry);
      packaged.push({ ...item, hapSha256: artifact.hash, packagedSha256: hash });
    }
  }
  check(packaged.length === proof.publications.length, 'KMP HAP 未覆盖全部发布产物');
  const { publications, ...metadata } = proof;
  return { ...metadata, status: 'VERIFIED', packaged };
}
