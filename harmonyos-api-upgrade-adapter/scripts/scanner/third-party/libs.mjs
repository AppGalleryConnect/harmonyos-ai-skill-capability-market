import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseJson5 } from '../../shared/format/json5.mjs';
import { listFiles, portableRelative, sha256 } from '../../shared/io/fs-utils.mjs';
import { samePath } from '../../shared/platform/paths.mjs';
import { isThirdPartyAnalysisVersion } from '../../shared/platform/third-party-analysis.mjs';
import { THIRD_PARTY_DIRECT_SCOPE } from '../../shared/format/third-party-results.mjs';
import { apiLevelOf } from '../../shared/platform/version.mjs';
import { SOURCE_EXCLUDED, inside, sourceDiscoveryRoots } from '../../shared/platform/source-scope.mjs';

// Closed-source and prebuilt libraries cannot be source-scanned for behavior changes. This
// inventory records facts only (names, versions, declared API coverage, which packages ship
// implementation source); whether a source library uses the affected APIs is a separate pass.
export const THIRD_PARTY_SCHEMA_VERSION = 3;
export const THIRD_PARTY_FORM_LABELS = Object.freeze({ SOURCE: '源码', BINARY: '二进制', LOCAL_HAR: '本地 HAR', LOCAL_MODULE: '本地模块' });
export const THIRD_PARTY_COVERAGE_LABELS = Object.freeze({ BELOW_TARGET: '低于目标', MEETS_TARGET: '达标', UNDECLARED: '未声明' });
export const THIRD_PARTY_ANALYSIS_LABELS = Object.freeze({ LISTED_ONLY: '仅列举', ANALYSIS_ELIGIBLE: '源码可用·待分析', ANALYZED: '已分析' });

const RNOH_PACKAGE_PREFIXES = ['@rnoh/', '@react-native-oh/'];
// System libraries are guaranteed by the system side: they are neither listed nor analyzed.
const SYSTEM_LIBRARIES = new Set(['@ohos/hypium']);
const DEPENDENCY_SECTIONS = [['dependencies', 'Dependencies'], ['devDependencies', 'DevDependencies'], ['dynamicDependencies', 'DynamicDependencies']];

export const isRnohPackage = name => RNOH_PACKAGE_PREFIXES.some(prefix => String(name ?? '').startsWith(prefix));
export const isSystemLibrary = name => SYSTEM_LIBRARIES.has(String(name ?? '').trim());

async function existingPath(file) {
  try { return await realpath(file); }
  catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; }
}

async function isDirectory(file) {
  return stat(file).then(info => info.isDirectory(), error => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  });
}

// A package carries source when it ships implementation files anywhere in its own tree: ArkTS/TS/JS
// for script libraries (an npm package has no src/main/ets at all), C/C++ for native ones. A
// bytecode HAR publishes only declarations next to its .abc, so declarations, build scripts and the
// examples/tests directories of a package do not count.
const IMPLEMENTATION_FILE = /\.(?:ets|ts|js|mjs|cjs|c|cc|cpp|cxx|h|hpp)$/i;
const DECLARATION_FILE = /\.d\.(?:ts|ets)$/i;
const BUILD_SCRIPT = new Set(['hvigorfile.ts', 'BuildProfile.ets']);
const NON_SOURCE_DIRECTORIES = new Set([...SOURCE_EXCLUDED, 'tests', '__tests__', '__mocks__', '__snapshots__', '__fixtures__',
  'example', 'examples', 'demo', 'demos', 'mock', 'mocks', 'stubs', 'docs']);

const packageSources = packageRoot => listFiles(packageRoot,
  file => IMPLEMENTATION_FILE.test(file) && !DECLARATION_FILE.test(file) && !BUILD_SCRIPT.has(path.basename(file)),
  directory => !path.basename(directory).startsWith('.') && !NON_SOURCE_DIRECTORIES.has(path.basename(directory)),
  { allowMissing: true });

const classifyDependency = (version) => !version.startsWith('file:') ? 'remote'
  : /\.(?:har|tgz)$/i.test(version) ? 'localHar' : 'localModule';
const localPath = version => version.slice('file:'.length);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Module locks also list indirect dependencies. Follow only exact keys from the manifest.
function moduleDependencies(manifest, lock) {
  return Object.fromEntries(DEPENDENCY_SECTIONS.map(([section]) => [section,
    Object.fromEntries(Object.entries(manifest[section] ?? {}).map(([name, declared]) => {
      const specifier = typeof declared === 'string' ? declared.trim() : '';
      const isFile = specifier.startsWith('file:');
      const key = lock?.specifiers?.[`${name}@${isFile ? localPath(specifier) : specifier}`]
        ?? lock?.specifiers?.[`${name}@${specifier}`];
      const resolved = typeof key === 'string' ? lock?.packages?.[key] : null;
      let version = isFile ? specifier : '';
      if (resolved?.name === name) {
        if (typeof resolved.resolved === 'string' && resolved.resolved.startsWith('file:')) version = resolved.resolved;
        else if (!isFile && isThirdPartyAnalysisVersion(resolved.version)) version = resolved.version;
      }
      return [name, { specifier, version }];
    }))]));
}

async function directDependenciesFromModules(project, root, sourceRoots, files, gaps) {
  const modules = new Map([['.', root], ...(project.modules ?? project.sourceScope?.modules ?? [])
    .map(module => [path.relative(root, module.root).split(path.sep).join('/') || '.', path.resolve(module.root)])]);
  const read = async file => {
    const physical = await existingPath(file);
    const territory = physical && sourceRoots.find(directory => inside(directory, physical));
    if (!territory || path.relative(territory, physical).split(path.sep).some(part => SOURCE_EXCLUDED.has(part))) return null;
    const bytes = await readFile(physical).catch(error => {
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return null;
      throw error;
    });
    if (!bytes) return null;
    files.push({ file, physical, hash: sha256(bytes) });
    try { return parseJson5(bytes.toString('utf8').replace(/^\uFEFF/, '')); }
    catch { return null; }
  };
  const records = Object.create(null);
  for (const [name, directory] of modules) {
    const manifest = await read(path.join(directory, 'oh-package.json5'));
    if (!isRecord(manifest)) {
      gaps.push(`${name === '.' ? '工程根目录' : name}的 oh-package.json5 缺失或不可读，无法确认直接依赖`);
      continue;
    }
    if (!DEPENDENCY_SECTIONS.some(([section]) => Object.keys(manifest[section] ?? {}).length)) continue;
    const lock = await read(path.join(directory, 'oh-package-lock.json5'));
    const hasModuleLock = isRecord(lock?.specifiers) && isRecord(lock?.packages);
    records[name] = { directory, hasModuleLock, ...moduleDependencies(manifest, hasModuleLock ? lock : null) };
  }
  return records;
}

// A file: source directory inside the project's own source territory (the project root or a
// registered module root, outside dependency and output directories) is project code compiled
// under the product target and scanned with the project, so it is counted, never listed.
const isProjectSourceDirectory = async (root, physicalRoot, sourceRoots, directory) => {
  const declared = path.resolve(root, directory);
  const absolute = await existingPath(declared) ?? path.resolve(physicalRoot, path.relative(root, declared));
  const parts = path.relative(sourceRoots.find(sourceRoot => inside(sourceRoot, absolute)) ?? root, absolute).split(path.sep);
  return !parts.some(part => SOURCE_EXCLUDED.has(part)) && sourceRoots.some(sourceRoot => inside(sourceRoot, absolute));
};

// ohpm extracts a file: HAR/TGZ into the project store and records the location in lock.packages;
// only store paths inside the project are followed, anything else counts as not installed.
const extractedStorePath = (root, packages, name, version) => {
  const storePath = packages[`${name}@${version}`]?.storePath;
  return typeof storePath === 'string' && inside(path.join(root, 'oh_modules'), path.resolve(root, storePath))
    ? path.resolve(root, storePath) : null;
};

async function readInstalledManifest(store, physicalStore, installation, name) {
  const packageRoot = installation && path.join(installation, 'oh_modules', ...name.split('/'));
  if (!packageRoot) return { packageRoot, readStatus: 'NOT_INSTALLED' };
  if (!inside(store, packageRoot) || samePath(store, packageRoot))
    return { packageRoot, readStatus: 'STORE_OUTSIDE_PROJECT' };
  const physicalPackage = await existingPath(packageRoot);
  if (!physicalPackage) return { packageRoot, readStatus: 'NOT_INSTALLED' };
  if (!physicalStore || !inside(physicalStore, physicalPackage) || samePath(physicalStore, physicalPackage))
    return { packageRoot, readStatus: 'STORE_OUTSIDE_PROJECT' };
  if (!await isDirectory(physicalPackage)) return { packageRoot, readStatus: 'NOT_INSTALLED' };
  const file = path.join(packageRoot, 'src', 'main', 'module.json');
  const physical = await existingPath(file);
  if (!physical) return { packageRoot, physicalPackage, readStatus: 'MODULE_JSON_MISSING' };
  if (!inside(physicalPackage, physical)) return { packageRoot, readStatus: 'STORE_OUTSIDE_PROJECT' };
  const bytes = await readFile(physical).catch(error => {
    if (['EACCES', 'EPERM', 'EISDIR', 'ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  });
  if (!bytes) return { packageRoot, physicalPackage, readStatus: 'MODULE_JSON_UNREADABLE' };
  const snapshot = { file, physical, hash: sha256(bytes) };
  try {
    const app = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))?.app ?? {};
    const apiVersions = { minAPIVersion: app.minAPIVersion ?? null, targetAPIVersion: app.targetAPIVersion ?? null,
      compileSdkVersion: app.compileSdkVersion ?? null, compileSdkType: app.compileSdkType ?? null };
    return { packageRoot, physicalPackage, snapshot, apiVersions, targetApiLevel: apiLevelOf(apiVersions.targetAPIVersion), readStatus: 'OK' };
  } catch {
    return { packageRoot, physicalPackage, snapshot, readStatus: 'MODULE_JSON_UNPARSABLE' };
  }
}

/** Read declarations only for the requested lock entries, bound to the scan's installed lock. */
export async function readThirdPartyTargetDeclarations(projectRoot, inventory, libraries) {
  const snapshots = [];
  const checks = new Map();
  if (!libraries.length) return { snapshots, checks };
  const root = await realpath(projectRoot), store = path.join(root, 'oh_modules');
  const lockFile = path.join(store, '.ohpm', 'lock.json5');
  const physicalStore = await existingPath(store), physicalLock = await existingPath(lockFile);
  let lockStatus = 'LOCK_UNAVAILABLE', packages = null;
  if (physicalStore && (!inside(root, physicalStore) || samePath(root, physicalStore)
    || physicalLock && !inside(physicalStore, physicalLock))) {
    lockStatus = 'STORE_OUTSIDE_PROJECT';
  } else if (physicalLock) {
    const bytes = await readFile(physicalLock);
    const hash = sha256(bytes);
    snapshots.push({ file: lockFile, physical: physicalLock, hash });
    lockStatus = 'LOCK_CHANGED';
    if (inventory.status === 'COMPLETE'
      && inventory.fingerprint === sha256(JSON.stringify([[portableRelative(root, lockFile), hash]]))) {
      packages = parseJson5(bytes.toString('utf8').replace(/^\uFEFF/, '')).packages ?? {};
    }
  }
  for (const lib of libraries) {
    let result = { readStatus: lockStatus, targetApiLevel: null };
    if (lib.type === 'localModule') result.readStatus = 'SOURCE_OUTSIDE_PROJECT';
    else if (lib.type !== 'localHar' && !lib.versionResolved) result.readStatus = 'VERSION_UNRESOLVED';
    else if (packages) {
      const recordedPath = packages[`${lib.name}@${lib.version}`]?.storePath;
      const installation = typeof recordedPath === 'string' ? path.resolve(root, recordedPath)
        : lib.type === 'localHar' ? null : path.join(store, '.ohpm', `${lib.name.replace(/\//g, '+')}@${lib.version}`);
      const found = await readInstalledManifest(store, physicalStore, installation, lib.name);
      const raw = found.apiVersions?.targetAPIVersion;
      result = { readStatus: found.readStatus,
        targetAPIVersion: typeof raw === 'string' || typeof raw === 'number' ? raw : null,
        targetApiLevel: Number.isSafeInteger(found.targetApiLevel) && found.targetApiLevel > 0 ? found.targetApiLevel : null };
      if (found.snapshot) {
        snapshots.push(found.snapshot);
        result.evidence = { file: portableRelative(root, found.snapshot.file), sha256: found.snapshot.hash };
      }
    }
    checks.set(`${lib.name}@${lib.version}`, result);
  }
  return { snapshots, checks };
}

/**
 * Collect the project's third-party dependency inventory from real installation evidence.
 * Same-named dependencies keep every resolved version (per source module) instead of collapsing
 * to the first seen one, and lock overrides are surfaced instead of silently ignored. A file:
 * source directory inside the project's own source territory is project code, not a library:
 * it is counted in localModuleCount and never listed.
 */
export async function detectThirdPartyLibs(project, { directOnly = false } = {}) {
  const root = path.resolve(project.root);
  const physicalRoot = await realpath(root);
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  const store = path.join(root, 'oh_modules');
  const lockFile = path.join(store, '.ohpm', 'lock.json5');
  const physicalStore = await existingPath(store);
  const physicalLock = await existingPath(lockFile);
  const files = [];
  const inventoryType = directOnly ? { schemaVersion: 4, scope: THIRD_PARTY_DIRECT_SCOPE } : { schemaVersion: THIRD_PARTY_SCHEMA_VERSION };
  if (physicalStore && (!inside(physicalRoot, physicalStore) || samePath(physicalStore, physicalRoot)
    || physicalLock && !inside(physicalStore, physicalLock))) {
    return { summary: { ...inventoryType, status: 'STORE_OUTSIDE_PROJECT', libCount: 0, libs: [],
      gaps: ['ohpm store 或 lock 的物理路径越界，未读取三方库'], excludedCount: 0, localModuleCount: 0, fingerprint: null }, files };
  }
  let lockBytes = null;
  try {
    lockBytes = await readFile(physicalLock ?? lockFile);
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    if (!directOnly)
      return { summary: { ...inventoryType, status: 'NO_LOCK', libCount: 0, libs: [],
        gaps: ['未找到 oh_modules/.ohpm/lock.json5，需先执行 ohpm install 后重新扫描'], excludedCount: 0, localModuleCount: 0,
        fingerprint: null }, files: [] };
  }
  let lock = {};
  if (lockBytes) {
    files.push({ file: lockFile, physical: physicalLock, hash: sha256(lockBytes) });
    try {
      lock = parseJson5(lockBytes.toString('utf8').replace(/^﻿/, ''));
      if (directOnly && !isRecord(lock?.modules)) throw new Error('缺少 modules 解析记录');
    } catch (error) {
      return { summary: { ...inventoryType, status: 'LOCK_UNPARSABLE', libCount: 0, libs: [],
        gaps: [`无法解析 oh_modules/.ohpm/lock.json5：${error.message}`],
        excludedCount: 0, localModuleCount: 0, fingerprint: sha256(JSON.stringify([[relative(lockFile), files[0].hash]])) }, files };
    }
  }
  const sourceRoots = await Promise.all(sourceDiscoveryRoots(root, project.sourceScope ?? { modules: project.modules })
    .map(async directory => await existingPath(directory) ?? directory));
  const overrideCount = Object.keys(lock.overrides ?? {}).length + Object.keys(lock.overrideDependencyMap ?? {}).length;
  const gaps = overrideCount
    ? [`lock.json5 声明了 ${overrideCount} 条 overrides，清单版本可能与各模块原始声明不一致`] : [];
  if (!lockBytes) {
    gaps.push('未找到主工程的 ohpm lock。可在工程根目录执行 ohpm install 后重新扫描');
    lock.modules = await directDependenciesFromModules(project, root, sourceRoots, files, gaps);
  }
  // Merge declarations from every module and dependency section, keeping each resolved version.
  const declared = new Map(); // name -> Map(version -> entry)
  let excludedCount = 0, systemLibraryCount = 0;
  for (const [moduleName, moduleInfo] of Object.entries(lock.modules ?? {})) {
    for (const [section, label] of DEPENDENCY_SECTIONS) {
      for (const [name, info] of Object.entries(moduleInfo?.[section] ?? {})) {
        if (isRnohPackage(name)) { excludedCount += 1; continue; }
        if (isSystemLibrary(name)) { systemLibraryCount += 1; continue; }
        const specifier = String(info?.specifier ?? '');
        let version = String(info?.version ?? '');
        const type = classifyDependency(version);
        if (directOnly && !lockBytes && type !== 'remote')
          version = `file:${relative(path.resolve(moduleInfo.directory, localPath(version)))}`;
        let byVersion = declared.get(name);
        if (!byVersion) declared.set(name, byVersion = new Map());
        let entry = byVersion.get(version);
        if (!entry) byVersion.set(version, entry = { name, version, specifier, type, depTypes: new Set(), modules: new Set() });
        else if (type !== 'remote') entry.type = type;
        if (!entry.specifier) entry.specifier = specifier;
        entry.depTypes.add(label);
        entry.modules.add(moduleName);
      }
    }
  }
  const packages = lock.packages ?? {};
  let localModuleCount = 0;
  const libs = [], sources = new Map(), missingModuleLocks = new Set();
  for (const [name, byVersion] of [...declared].sort(([left], [right]) => left.localeCompare(right))) {
    for (const entry of [...byVersion.values()].sort((left, right) => left.version.localeCompare(right.version))) {
      if (entry.type === 'localModule' && (!directOnly || !inside(store, path.resolve(root, localPath(entry.version))))
        && await isProjectSourceDirectory(root, physicalRoot, sourceRoots, localPath(entry.version))) {
        localModuleCount += 1;
        continue;
      }
      const lib = { name: entry.name, version: entry.version, specifier: entry.specifier, type: entry.type,
        depTypes: [...entry.depTypes].sort(), modules: [...entry.modules].sort() };
      if (directOnly) {
        const versionResolved = entry.type === 'remote' && isThirdPartyAnalysisVersion(entry.version);
        if (!lockBytes && !versionResolved && entry.type === 'remote') for (const name of lib.modules)
          if (!lock.modules[name]?.hasModuleLock) missingModuleLocks.add(name);
        libs.push({ ...lib, versionResolved });
        continue;
      }
      if (entry.type === 'localModule') {
        // A source directory outside the project's own source territory is a dependency this scan never
        // sees; it carries no API declaration of its own, so it stays distinct from a readable manifest.
        lib.form = 'LOCAL_MODULE';
        lib.readStatus = 'SOURCE_OUTSIDE_PROJECT';
        lib.directory = localPath(entry.version);
      } else {
        // Remote packages sit at the conventional store path; ohpm extracts file: HAR/TGZ packages under
        // the storePath recorded in lock.packages. Both carry the same installed src/main/module.json.
        const installation = entry.type === 'remote'
          ? path.join(root, 'oh_modules', '.ohpm', `${name.replace(/\//g, '+')}@${entry.version}`)
          : extractedStorePath(root, packages, name, entry.version);
        const { packageRoot, physicalPackage, readStatus, apiVersions, targetApiLevel, snapshot } =
          await readInstalledManifest(store, physicalStore, installation, name);
        lib.directory = packageRoot ? relative(packageRoot) : localPath(entry.version);
        lib.readStatus = readStatus;
        if (apiVersions) Object.assign(lib, { apiVersions, targetApiLevel });
        if (snapshot) files.push(snapshot);
        if (readStatus === 'STORE_OUTSIDE_PROJECT') {
          gaps.push(`${name}@${entry.version} 的物理路径越出 ohpm store 或所属包目录，未读取`);
        } else if (readStatus === 'NOT_INSTALLED') {
          gaps.push(`${name}@${entry.version} 未安装（ohpm store 无此条目），需先执行 ohpm install 后重新扫描`);
        }
        lib.form = entry.type === 'localHar' ? 'LOCAL_HAR' : 'BINARY';
        if (entry.type === 'remote' && readStatus !== 'STORE_OUTSIDE_PROJECT') {
          const sourceFiles = physicalPackage ? (await packageSources(physicalPackage))
            .map(file => path.join(packageRoot, path.relative(physicalPackage, file))) : [];
          sources.set(`${name}@${entry.version}`, sourceFiles);
          lib.sourceFileCount = sourceFiles.length;
          if (sourceFiles.length) lib.form = 'SOURCE';
        }
      }
      lib.sourceAvailable = lib.form === 'SOURCE' || lib.form === 'LOCAL_MODULE';
      lib.analysisState = lib.sourceAvailable ? 'ANALYSIS_ELIGIBLE' : 'LISTED_ONLY';
      libs.push(lib);
    }
  }
  for (const name of [...missingModuleLocks].sort())
    gaps.push(`${name === '.' ? '工程根目录' : name}的 oh-package-lock.json5 缺失或未提供解析记录，三方库版本待确认`);
  const fingerprint = sha256(JSON.stringify(files.map(({ file, hash }) => [relative(file), hash]).sort()));
  const summary = { ...inventoryType, status: lockBytes ? 'COMPLETE' : 'MODULE_LOCK_FALLBACK', libCount: libs.length, libs, gaps,
    excludedCount, systemLibraryCount, localModuleCount, ...(overrideCount ? { overrideCount } : {}), fingerprint };
  // sources is not serialized: it hands each source library's implementation files to the usage pass.
  return { summary, files, sources, physicalStore };
}

/** Recheck every file read to assemble the inventory before publication. */
export async function verifyThirdPartyInputs(result) {
  for (const item of result?.files ?? []) {
    const current = await existingPath(item.file);
    if (!current || item.physical && !samePath(current, item.physical) || sha256(await readFile(current)) !== item.hash)
      throw Object.assign(new Error(`三方库输入在扫描期间变化：${item.file}`), { code: 'SOURCE_CHANGED_DURING_SCAN' });
  }
}
