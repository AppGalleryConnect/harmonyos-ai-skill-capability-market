import path from 'node:path';
import { readFile, realpath, stat, open } from 'node:fs/promises';
import { sha256 } from '../io/fs-utils.mjs';
import { inside, relativeSource } from './source-scope.mjs';
import { normalizeComparablePath, samePath } from './paths.mjs';
import { TARGET_ABIS as KMP_TARGET_ABIS } from './kmp-host.mjs';

export { KMP_TARGET_ABIS };
export const KMP_ROOT_ALIAS = 'kmp-root-1';
const projectId = /^:[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)*$/;
const digest = /^[a-f0-9]{64}$/;

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

// Compute reachability per published library. Two producers can share a target and a transitive dependency.
export function publicationSources(producer, dependencies) {
  const sources = new Set([producer]);
  for (const id of sources) for (const dependency of dependencies(id)) sources.add(dependency);
  return [...sources].sort();
}

async function modelPath(root, relative, directory = false) {
  requireEvidence(typeof relative === 'string' && relative.length && !/[:\\\x00]/.test(relative) &&
    relative.split('/').every(part => part && part !== '..' && part !== '.'), '模型路径必须为根目录内的相对路径');
  const file = await realpath(path.join(root, ...relative.split('/')));
  requireEvidence(inside(root, file) && (directory ? (await stat(file)).isDirectory() : (await stat(file)).isFile()),
    '模型路径逾界或类型不符');
  return file;
}

export async function elfMachine(file, signal) {
  signal?.throwIfAborted();
  const handle = await open(file);
  try {
    const header = Buffer.alloc(20);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead === header.length && header.subarray(0, 7).equals(Buffer.from([127, 69, 76, 70, 2, 1, 1])) &&
        header.readUInt16LE(16) === 3) return header.readUInt16LE(18);
    return null;
  } finally {
    await handle.close();
  }
}

export async function readKmpModel({ file, expectedSha256, gradleRoot, hostRoot, hostProduct, consumers, signal }) {
  const inputs = new Map();
  const readInput = async (physical, expected) => {
    signal?.throwIfAborted();
    const hash = sha256(await readFile(physical, { signal }));
    requireEvidence(hash === expected, 'KMP 模型输入与记录的 SHA-256 不一致');
    inputs.set(physical, hash);
  };
  const physicalModel = await modelPath(gradleRoot, relativeSource(gradleRoot, await realpath(path.resolve(file))));
  const modelBytes = await readFile(physicalModel, { signal });
  const modelHash = sha256(modelBytes);
  requireEvidence(!expectedSha256 || expectedSha256 === modelHash, 'KMP 模型已变化');
  const model = JSON.parse(modelBytes);
  const consumer = consumers.find(item => item.name === model?.hostModule);
  requireEvidence(model?.schemaVersion === 1 && model.hostProduct === hostProduct && consumer &&
    Array.isArray(model.inputs) && Array.isArray(model.consumerArtifacts) && Array.isArray(model.modules),
  'KMP 模型版本、宿主 product、模块或数据格式不匹配');
  inputs.set(physicalModel, modelHash);

  const frozenFiles = new Set();
  for (const entry of model.inputs) {
    requireEvidence(digest.test(entry?.sha256 ?? ''), 'KMP 模型输入缺少 SHA-256');
    const physical = await modelPath(gradleRoot, entry.path);
    requireEvidence(!samePath(physical, physicalModel), 'KMP 模型不能引用自身作为输入');
    await readInput(physical, entry.sha256);
    frozenFiles.add(normalizeComparablePath(physical));
  }
  requireEvidence([...frozenFiles].some(file => ['settings.gradle.kts', 'settings.gradle']
    .some(name => file === normalizeComparablePath(path.join(gradleRoot, name)))),
  'KMP 模型缺少 Gradle settings 输入');

  const targets = new Set(), publications = [], claimedPaths = new Set();
  for (const artifact of model.consumerArtifacts) {
    const { target, abi, hostPath, gradlePath, sha256: hash, module } = artifact;
    requireEvidence(projectId.test(module ?? '') && KMP_TARGET_ABIS.has(target) && KMP_TARGET_ABIS.get(target) === abi &&
      digest.test(hash ?? '') && !claimedPaths.has(hostPath) && consumer.destinations.get(abi)?.has(hostPath),
    'KMP 模型的产物与选定宿主或 ABI 不匹配');
    const produced = await modelPath(gradleRoot, gradlePath);
    const consumed = await modelPath(hostRoot, hostPath);
    requireEvidence(!inside(hostRoot, produced) && path.basename(produced) === path.basename(consumed) &&
      await elfMachine(produced, signal) === (target === 'ohosArm64' ? 183 : 62), 'KMP 发布产物不是对应 ABI 的 ELF 共享库');
    // A frozen scan can locate the same sources after a rebuild. The original model
    // is still mandatory for a new scan. Step 7 independently verifies the new bytes.
    const publicationHash = sha256(await readFile(produced, { signal }));
    requireEvidence(expectedSha256 || publicationHash === hash, 'KMP 模型发布产物与记录的 SHA-256 不一致');
    inputs.set(produced, publicationHash);
    await readInput(consumed, publicationHash);
    publications.push({ module, target, abi, hostPath, produced });
    claimedPaths.add(hostPath);
    targets.add(target);
  }
  requireEvidence(publications.length, 'KMP 模型没有可验证的宿主消费产物');

  const modules = new Map();
  const roots = new Set();
  for (const module of model.modules) {
    requireEvidence(projectId.test(module.id ?? '') && !modules.has(module.id) && Array.isArray(module.compilations),
      'KMP 模型的模块标识或 compilation 无效');
    const moduleRoot = await modelPath(gradleRoot, module.path, true);
    const key = normalizeComparablePath(moduleRoot);
    requireEvidence(!roots.has(key) && !inside(hostRoot, moduleRoot) && !inside(moduleRoot, hostRoot) && ['build.gradle.kts', 'build.gradle']
      .some(name => frozenFiles.has(normalizeComparablePath(path.join(moduleRoot, name)))),
    'KMP 模型模块重叠、位于宿主内或缺少冻结的模块构建配置');
    roots.add(key);
    const compilations = new Map();
    for (const compilation of module.compilations) {
      const { name, target, sourceSets, dependencies, interops = [], kotlinNativeVersion } = compilation;
      requireEvidence(name === 'main' && targets.has(target) && !compilations.has(target) &&
        Array.isArray(sourceSets) && sourceSets.length && Array.isArray(dependencies) && Array.isArray(interops),
      'KMP 模型必须提供唯一的已验证 OHOS main compilation');
      requireEvidence(kotlinNativeVersion === undefined ||
        typeof kotlinNativeVersion === 'string' && /^[A-Za-z0-9.-]+$/.test(kotlinNativeVersion), 'KMP 模型工具链版本无效');
      compilations.set(target, { sourceSets, dependencies, interops, kotlinNativeVersion });
    }
    modules.set(module.id, { moduleRoot, compilations });
  }

  for (const { module, produced } of publications) {
    const producerRoot = modules.get(module)?.moduleRoot;
    requireEvidence(producerRoot && inside(producerRoot, produced), 'KMP 模型发布产物无法归属到所记录的 Gradle 模块');
  }

  const reachable = new Map();
  const artifacts = publications.map(({ module, target, abi, hostPath }) => {
    const sourceModules = publicationSources(module, id => {
      const compilation = modules.get(id)?.compilations.get(target);
      requireEvidence(compilation, 'KMP 模型缺少本地依赖对应的 target 编译输入');
      if (!reachable.has(id)) reachable.set(id, new Map());
      reachable.get(id).set(target, compilation);
      return compilation.dependencies;
    });
    return { module, abi, path: hostPath, sourceModules };
  });

  const resultRoots = [], files = new Map(), bindings = [];
  const producers = new Set(publications.map(({ module }) => module));
  const order = [...producers, ...[...reachable.keys()].filter(id => !producers.has(id)).sort()];
  for (const id of order) {
    const { moduleRoot } = modules.get(id);
    const compilations = reachable.get(id);
    const alias = 'kmp-root-' + (resultRoots.length + 1);
    const cpfVersions = Object.fromEntries([...compilations]
      .filter(([, compilation]) => compilation.kotlinNativeVersion)
      .map(([target, compilation]) => [KMP_TARGET_ABIS.get(target), compilation.kotlinNativeVersion]));
    resultRoots.push({ id, moduleRoot, alias, targets: [...compilations.keys()].sort(),
      ...(Object.keys(cpfVersions).length ? { cpfVersions } : {}) });
    for (const [target, { sourceSets, interops }] of compilations) {
      const abi = KMP_TARGET_ABIS.get(target);
      const names = new Set();
      for (const sourceSet of sourceSets) {
        requireEvidence(/^[A-Za-z_]\w*Main$/.test(sourceSet.name ?? '') &&
          !/^(?:android|ios|jvm|js|wasm|linux|macos|mingw)[A-Z]/.test(sourceSet.name) && !names.has(sourceSet.name) &&
          Array.isArray(sourceSet.files), 'KMP 模型含重复或非 main 源集');
        names.add(sourceSet.name);
        for (const relative of sourceSet.files) {
          signal?.throwIfAborted();
          requireEvidence(typeof relative === 'string' && relative.endsWith('.kt'), 'KMP 编译输入必须为 Kotlin 文件');
          const file = await modelPath(moduleRoot, relative);
          const key = normalizeComparablePath(file);
          if (!files.has(key)) files.set(key, { file, rootAlias: alias, abis: new Set() });
          requireEvidence(files.get(key).rootAlias === alias, 'KMP 源码不能同时归属多个模块');
          files.get(key).abis.add(abi);
        }
      }
      for (const interop of interops) {
        requireEvidence(Array.isArray(interop.sdkHeaders) && interop.sdkHeaders.length && interop.sdkHeaders.every(header =>
          ['hms', 'openharmony'].includes(header?.family) && typeof header.path === 'string' && digest.test(header.sha256 ?? '')),
        'KMP cinterop 证据需要实际编译头文件的 SDK 归属、路径和 SHA-256');
        const definition = await modelPath(moduleRoot, interop.definition);
        const declarations = await modelPath(moduleRoot, interop.declarations);
        requireEvidence(path.extname(definition) === '.def' && path.extname(declarations) === '.kt' &&
          [definition, declarations].every(file => frozenFiles.has(normalizeComparablePath(file))),
        'KMP cinterop 证据需要冻结的 .def 和生成声明');
        bindings.push({ rootAlias: alias, abi, definition, declarations, sdkHeaders: interop.sdkHeaders });
      }
    }
  }
  return {
    moduleRoot: resultRoots[0].moduleRoot, inputs, targets: [...targets].sort(), roots: resultRoots, bindings,
    artifacts,
    files: [...files.values()].sort((a, b) => a.file.localeCompare(b.file))
      .map(item => ({ ...item, abis: [...item.abis].sort() })),
    gaps: (consumer.abiFilters ?? [...consumer.destinations.keys()]).filter(abi => !publications.some(item => item.abi === abi))
      .map(abi => 'KMP 模型缺少已验证的宿主 ABI：' + abi),
    model: { path: relativeSource(gradleRoot, physicalModel), sha256: modelHash, hostProduct },
  };
}
