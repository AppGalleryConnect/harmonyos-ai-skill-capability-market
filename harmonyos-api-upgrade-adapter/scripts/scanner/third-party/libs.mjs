import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { collectGraph } from './dependency-graph.mjs';
import { parseJson5 } from '../../shared/format/json5.mjs';
import { portableRelative, sha256 } from '../../shared/io/fs-utils.mjs';
import { portablePath, samePath } from '../../shared/platform/paths.mjs';
import { isThirdPartyAnalysisVersion } from '../../shared/platform/third-party-analysis.mjs';
import { requireFullInventory, THIRD_PARTY_ALL_SCOPE, THIRD_PARTY_SCHEMA_VERSION } from '../../shared/format/third-party-results.mjs';
import { apiLevelOf } from '../../shared/platform/version.mjs';
import { SOURCE_EXCLUDED, inside, projectModules, sourceDiscoveryRoots } from '../../shared/platform/source-scope.mjs';

const RNOH_PACKAGE_PREFIXES = ['@rnoh/', '@react-native-oh/'];
// Only these testing packages are excluded by name.
const SYSTEM_LIBRARIES = new Set(['@ohos/hypium', '@ohos/hamock']);
const DEPENDENCY_SECTIONS = [['dependencies', 'Dependencies'], ['devDependencies', 'DevDependencies'], ['dynamicDependencies', 'DynamicDependencies']];
const COMPOSE_BRIDGE_TYPES = ['libskikobridge', 'libcompose_arkui_utils'];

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

const DECLARATION_FILE = /\.d\.(?:ts|ets)$/i;

// A declaration next to runtime files is common in HARs. Only accept a complete
// tree of declarations and inert package metadata. Never follow links.
async function hasOnlyDeclarationFiles(root) {
  const pending = [root];
  let found = false;
  while (pending.length) {
    const directory = pending.pop();
    const items = await readdir(directory, { withFileTypes: true }).catch(() => null);
    if (!items) return false;
    for (const item of items) {
      if (item.isDirectory()) pending.push(path.join(directory, item.name));
      else if (!item.isFile()) return false;
      else if (DECLARATION_FILE.test(item.name)) found = true;
      else if (!/^(?:oh-package\.json5|package\.json|(?:readme|licen[cs]e|notice|changelog)(?:\.txt|\.md)?|.+\.md)$/i.test(item.name)) return false;
    }
  }
  return found;
}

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
      return [name, { specifier, version, fallback: resolved && (isFile || resolved.name === name) && typeof resolved.name === 'string'
        ? { name: resolved.name, version: resolved.version, key } : undefined }];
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
      if (['ENOENT', 'ENOTDIR', 'EISDIR', 'EACCES', 'EPERM'].includes(error.code)) return null;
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
    for (const [section] of DEPENDENCY_SECTIONS) if (manifest[section] != null && !isRecord(manifest[section])) {
      gaps.push(`${name} 的 ${section} 声明无法解析`);
      delete manifest[section];
    }
    if (!DEPENDENCY_SECTIONS.some(([section]) => Object.keys(manifest[section] ?? {}).length)) {
      records[name] = { directory };
      continue;
    }
    const lock = await read(path.join(directory, 'oh-package-lock.json5'));
    const hasModuleLock = isRecord(lock?.specifiers) && isRecord(lock?.packages);
    records[name] = { directory, hasModuleLock, moduleLock: hasModuleLock ? lock : null, ...moduleDependencies(manifest, hasModuleLock ? lock : null) };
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

// Use only the already fingerprinted lock. Keep the package in the inventory even on a match.
function composeBridgeEvidence(root, packages, { name, version, type }) {
  if (type !== 'localHar' || !/\.har$/i.test(version)) return;
  const key = `${name}@${version}`;
  if (!Object.hasOwn(packages, key)) return name === '@cpf-kmp-cmp/compose' ? 'PACKAGE_NAME' : undefined;
  const record = packages[key];
  if (typeof record?.storePath !== 'string' || !isRecord(record.dependencies)) return;
  const installation = path.resolve(root, portablePath(record.storePath));
  if (!inside(path.join(root, 'oh_modules'), installation)) return;
  const types = path.join(installation, 'oh_modules', ...name.split('/'), 'src', 'main', 'cpp', 'types');
  const matches = COMPOSE_BRIDGE_TYPES.every(library => {
    const declared = record.dependencies[`${library}.so`];
    return typeof declared === 'string' && samePath(path.resolve(root, portablePath(declared)), path.join(types, library));
  });
  if (matches) return 'NATIVE_PATHS';
}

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
  let physical;
  try { physical = await existingPath(file); }
  catch (error) {
    if (!['EACCES', 'EPERM', 'ELOOP'].includes(error.code)) throw error;
    return { packageRoot, physicalPackage, readStatus: 'MODULE_JSON_UNREADABLE' };
  }
  if (!physical) return { packageRoot, physicalPackage, readStatus: 'MODULE_JSON_MISSING' };
  if (!inside(physicalPackage, physical)) return { packageRoot, readStatus: 'STORE_OUTSIDE_PROJECT' };
  const bytes = await readFile(physical).catch(error => {
    if (['EACCES', 'EPERM', 'EISDIR', 'ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  });
  if (!bytes) return { packageRoot, physicalPackage, readStatus: 'MODULE_JSON_UNREADABLE' };
  const snapshot = { file, physical, hash: sha256(bytes) };
  return { packageRoot, physicalPackage, snapshot, ...parseModuleDeclaration(bytes) };
}

function parseModuleDeclaration(bytes) {
  try {
    const app = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))?.app ?? {};
    const apiVersions = { minAPIVersion: app.minAPIVersion ?? null, targetAPIVersion: app.targetAPIVersion ?? null,
      compileSdkVersion: app.compileSdkVersion ?? null, compileSdkType: app.compileSdkType ?? null };
    return { apiVersions, targetApiLevel: apiLevelOf(apiVersions.targetAPIVersion), readStatus: 'OK' };
  } catch {
    return { readStatus: 'MODULE_JSON_UNPARSABLE' };
  }
}

/** Read declarations only for the requested lock entries, bound to the scan's installed lock. */
export async function readThirdPartyTargetDeclarations(projectRoot, inventory, libraries) {
  requireFullInventory(inventory);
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
    const bytes = await readFile(physicalLock).catch(() => null);
    if (bytes) {
      const hash = sha256(bytes);
      snapshots.push({ file: lockFile, physical: physicalLock, hash });
      lockStatus = 'LOCK_CHANGED';
      if (inventory.lockHash === hash) {
        packages = parseJson5(bytes.toString('utf8').replace(/^\uFEFF/, '')).packages ?? {};
      }
    }
  }
  if (lockStatus === 'LOCK_CHANGED' && inventory.lockHash && inventory.graph) {
    const refreshed = await refreshThirdPartyInventory(root, inventory);
    if (refreshed.summary) {
      snapshots.push(...refreshed.files);
      const byId = new Map(refreshed.summary.libs.map(lib => [lib.id, lib]));
      for (const lib of libraries) {
        const next = byId.get(lib.id);
        checks.set(lib.id, next ? scannedTarget(next) : { readStatus: 'LOCK_CHANGED', targetApiLevel: null });
      }
      return { snapshots, checks };
    }
  }
  for (const lib of libraries) {
    let result = { readStatus: lockStatus, targetApiLevel: null };
    if (lib.type === 'localModule') result.readStatus = 'SOURCE_OUTSIDE_PROJECT';
    else if (!lib.versionResolved && !lib.installation && !packages && lib.type !== 'localHar') result.readStatus = 'VERSION_UNRESOLVED';
    else if (packages || (lib.installation && lib.manifestHash && lockStatus !== 'STORE_OUTSIDE_PROJECT')) {
      const name = lib.installedName ?? lib.name;
      const recordedPath = packages?.[`${name}@${lib.lockVersion ?? lib.version}`]?.storePath ?? lib.installation;
      const installation = typeof recordedPath === 'string' ? path.resolve(root, portablePath(recordedPath))
        : lib.type === 'localHar' || !lib.versionResolved ? null : path.join(store, '.ohpm', `${name.replace(/\//g, '+')}@${lib.version}`);
      const found = await readInstalledManifest(store, physicalStore, installation, name);
      if (lib.manifestHash && found.packageRoot) {
        const file = path.join(found.packageRoot, 'oh-package.json5');
        const physical = await existingPath(file);
        const bytes = physical && found.physicalPackage && inside(found.physicalPackage, physical)
          ? await readFile(physical).catch(() => null) : null;
        if (!bytes || sha256(bytes) !== lib.manifestHash) {
          checks.set(lib.id, { readStatus: 'LOCK_CHANGED', targetApiLevel: null });
          continue;
        }
        snapshots.push({ file, physical, hash: lib.manifestHash });
      }
      const raw = found.apiVersions?.targetAPIVersion;
      result = { readStatus: found.readStatus,
        targetAPIVersion: typeof raw === 'string' || typeof raw === 'number' ? raw : null,
        targetApiLevel: Number.isSafeInteger(found.targetApiLevel) && found.targetApiLevel > 0 ? found.targetApiLevel : null };
      if (found.snapshot) {
        snapshots.push(found.snapshot);
        result.evidence = { file: portableRelative(root, found.snapshot.file), sha256: found.snapshot.hash };
      }
    }
    checks.set(lib.id ?? `${lib.name}@${lib.version}`, result);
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
export async function detectThirdPartyLibs(project, {
  mode = 'upgrade', ohpm, forceCheck = false,
} = {}) {
  if (mode !== 'upgrade') return null;
  const root = path.resolve(project.root);
  const physicalRoot = await realpath(root);
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  const store = path.join(root, 'oh_modules');
  const lockFile = path.join(store, '.ohpm', 'lock.json5');
  const physicalStore = await existingPath(store);
  const physicalLock = await existingPath(lockFile);
  const files = [];
  const inventoryType = { schemaVersion: THIRD_PARTY_SCHEMA_VERSION, scope: THIRD_PARTY_ALL_SCOPE };
  if (physicalStore && (!inside(physicalRoot, physicalStore) || samePath(physicalStore, physicalRoot)
    || physicalLock && !inside(physicalStore, physicalLock))) {
    return { summary: { ...inventoryType, status: 'UNAVAILABLE', libCount: 0, libs: [],
      gaps: ['ohpm store 或 lock 的物理路径越界，未读取三方库'], excludedCount: 0, localModuleCount: 0, fingerprint: null }, files };
  }
  let lockBytes = null, lockError = null;
  try {
    lockBytes = await readFile(physicalLock ?? lockFile);
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) {
      lockError = '安装锁不可读';
    }
  }
  let lock = {};
  if (lockBytes) {
    files.push({ file: lockFile, physical: physicalLock, hash: sha256(lockBytes) });
    try {
      lock = parseJson5(lockBytes.toString('utf8').replace(/^\uFEFF/, ''));
      if (!isRecord(lock?.modules)) throw new Error('缺少 modules 解析记录');
    } catch {
      lock = {};
      lockError = '无法解析主锁，已降级读取模块声明';
    }
  }
  const sourceRoots = await Promise.all(sourceDiscoveryRoots(root, project.sourceScope ?? { modules: project.modules })
    .map(async directory => await existingPath(directory) ?? directory));
  const overrideCount = Object.keys(lock.overrides ?? {}).length + Object.keys(lock.overrideDependencyMap ?? {}).length;
  const gaps = lockError ? [lockError] : lockBytes ? [] : ['缺少主锁，按模块声明及模块锁降级扫描，可执行 ohpm install 后重扫'];
  const declarations = await directDependenciesFromModules(project, root, sourceRoots, files, gaps);
  const declarationRoots = new Set();
  const result = await collectGraph({ root, project, declarations, sourceRoots, files, gaps, lock, physicalStore,
    lockHash: lock.modules && lockBytes ? sha256(lockBytes) : null, overrideCount, ohpm, forceCheck,
    classify: classifyDependency,
    async declarationsOnly(directory, manifest) {
      if (manifest.metadata?.byteCodeHar || manifest.artifactType === 'bytecode'
        || (manifest.main && !DECLARATION_FILE.test(manifest.main))) return false;
      if (!declarationRoots.has(directory) && !await hasOnlyDeclarationFiles(directory)) return false;
      declarationRoots.add(directory);
      return true;
    },
    exclude: name => isRnohPackage(name) ? 'framework' : isSystemLibrary(name) ? 'system' : null,
    isInternal: directory => !inside(store, path.resolve(root, directory))
      && isProjectSourceDirectory(root, physicalRoot, sourceRoots, directory),
    bridge: lib => composeBridgeEvidence(root, lock.packages ?? {}, lib),
    declaration: async node => {
      if (node.type === 'localModule') return { readStatus: 'SOURCE_OUTSIDE_PROJECT', directory: localPath(node.version) };
      const installed = node.installation ? path.resolve(root, node.installation)
        : node.type === 'remote' && isThirdPartyAnalysisVersion(node.lockVersion)
          ? path.join(store, '.ohpm', node.alias.replaceAll('/', '+') + '@' + node.lockVersion) : null;
      const found = await readInstalledManifest(store, physicalStore, installed, node.alias);
      if (found.snapshot) files.push(found.snapshot);
      const { packageRoot } = found;
      const fallback = node.archiveModule && ['MODULE_JSON_MISSING', 'NOT_INSTALLED'].includes(found.readStatus);
      const { readStatus, apiVersions, targetApiLevel } = fallback ? parseModuleDeclaration(node.archiveModule) : found;
      return { readStatus, apiVersions, targetApiLevel, archiveDeclaration: fallback ? true : undefined, moduleHash: fallback ? sha256(node.archiveModule) : found.snapshot?.hash,
        directory: packageRoot ? relative(packageRoot) : undefined };
    },
  });
  if (project.buildProfile) result.summary.registeredModulesOnly = true;
  return { ...result, sources: new Map(), physicalStore, declarationRoots };
}

/** Recheck every file read to assemble the inventory before publication. */
export async function verifyThirdPartyInputs(result) {
  for (const directory of result?.declarationRoots ?? []) {
    if (await existingPath(directory) !== directory || !await hasOnlyDeclarationFiles(directory))
      throw Object.assign(new Error('纯声明包内容在扫描期间变化：' + directory), { code: 'SOURCE_CHANGED_DURING_SCAN' });
  }
  for (const item of result?.files ?? []) {
    const current = await existingPath(item.file);
    if (!current || item.physical && !samePath(current, item.physical) || sha256(await readFile(current)) !== item.hash)
      throw Object.assign(new Error(`三方库输入在扫描期间变化：${item.file}`), { code: 'SOURCE_CHANGED_DURING_SCAN' });
  }
}

export function scannedTarget(lib) {
  const raw = lib.apiVersions?.targetAPIVersion;
  const result = { readStatus: lib.readStatus, targetApiLevel: lib.targetApiLevel ?? null,
    targetAPIVersion: typeof raw === 'string' || typeof raw === 'number' ? raw : null };
  if (!lib.archiveDeclaration && lib.moduleHash && lib.directory && lib.installationStatus === 'INSTALLED')
    result.evidence = { file: portablePath(path.join(lib.directory, 'src', 'main', 'module.json')), sha256: lib.moduleHash };
  return result;
}

// Keep the original scan immutable. Rebuild only the dependency graph and declaration evidence.
export async function refreshThirdPartyInventory(projectRoot, baseline) {
  const root = await realpath(projectRoot);
  const project = { root };
  if (baseline.registeredModulesOnly) {
    const file = path.join(root, 'build-profile.json5');
    const bytes = await readFile(file);
    project.buildProfile = parseJson5(bytes.toString('utf8'));
    project.modules = await projectModules(root, project.buildProfile);
    project.profileSnapshot = { file, hash: sha256(bytes) };
  }
  const result = await detectThirdPartyLibs(project, { mode: 'upgrade' });
  if (project.profileSnapshot) result.files.push(project.profileSnapshot);
  const current = result.summary;
  if (!current.lockHash) return { ...result, summary: null };
  const previous = new Map(baseline.libs.map(lib => [lib.id, lib]));
  const affected = new Set();
  const lockChanged = current.lockHash !== baseline.lockHash;
  for (const lib of current.libs) {
    const old = previous.get(lib.id);
    previous.delete(lib.id);
    let reason;
    if (!old) reason = '新增依赖或安装版本变化';
    else {
      const changed = ['archiveHash', 'integrity', 'manifestHash', 'moduleHash']
        .some(key => old[key] != null && old[key] !== lib[key]);
      const unverifiable = lockChanged && lib.type === 'localHar' && !lib.archiveHash && !lib.integrity;
      if (changed || unverifiable || old.identityConflict !== lib.identityConflict) {
        lib.identityConflict = true;
        reason = '同版本安装内容变化或无法核实';
      } else if (old.directory !== lib.directory || old.installation !== lib.installation || old.installationStatus !== lib.installationStatus
        || old.readStatus !== lib.readStatus || old.targetApiLevel !== lib.targetApiLevel) reason = '安装位置或声明变化';
      else if (['modules', 'parents', 'dependencyPaths', 'entryDependencies', 'dependencyType'].some(key =>
        JSON.stringify(old[key]) !== JSON.stringify(lib[key]))) reason = '引入链路变化';
    }
    if (reason) {
      affected.add(lib.id);
      lib.gaps.push(reason + '，需重新核验相关扫描结果');
    }
  }
  for (const id of previous.keys()) affected.add(id);
  // Refresh reads the installation only. Keep the original OHPM evidence while
  // both the scanned inputs and the resolved library identities still match.
  if (!affected.size && current.fingerprint === baseline.fingerprint && baseline.crossCheckStatus) {
    current.crossCheckStatus = baseline.crossCheckStatus;
    current.gaps = [...new Set([...current.gaps, ...(baseline.gaps ?? [])])];
    if (current.gaps.length) current.status = 'PARTIAL';
  }
  if (affected.size) {
    current.recheck = { affected: [...affected], removed: [...previous.keys()] };
    current.gaps.push('依赖发生变化，需重新核验相关扫描结果：' + [...affected].join('、'));
  }
  return result;
}
