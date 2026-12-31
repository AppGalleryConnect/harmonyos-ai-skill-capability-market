import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { zipEntries } from '../../shared/format/zip.mjs';
import { parseJson5 } from '../../shared/format/json5.mjs';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { inside } from '../../shared/platform/source-scope.mjs';
import { portablePath, samePath } from '../../shared/platform/paths.mjs';
import { isThirdPartyAnalysisVersion as exact } from '../../shared/platform/third-party-analysis.mjs';

const manifestName = name => /^(?:\.\/)?(?:package\/)?oh-package\.json5$/.test(name);
const limit = 1024 * 1024;

const archiveField = name => manifestName(name) ? 'metadata'
  : /^(?:\.\/)?(?:package\/)?src\/main\/module\.json$/.test(name) ? 'module' : null;

// Read only the two ordinary manifests. Never extract archive paths or follow tar links.
function archiveManifest(bytes) {
  const found = {};
  function add(name, content) {
    const field = archiveField(name);
    if (field) found[field] = Object.hasOwn(found, field) ? null : content;
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = zipEntries(bytes, name => Boolean(archiveField(name)), { maxEntrySize: limit, maxTotalSize: 2 * limit });
    for (const entry of entries) add(entry.name, entry.bytes);
    return found;
  }
  const tar = bytes[0] === 31 && bytes[1] === 139
    ? gunzipSync(bytes, { maxOutputLength: 64 * limit }) : bytes;
  for (let offset = 0; offset + 512 <= tar.length && tar[offset];) {
    const name = tar.toString('utf8', offset, offset + 100).split('\0')[0];
    const size = parseInt(tar.toString('ascii', offset + 124, offset + 136), 8);
    if (!Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length) return null;
    if (archiveField(name) && [0, 48].includes(tar[offset + 156]) && tar[offset + 345] === 0) {
      if (size > limit) return null;
      add(name, tar.subarray(offset + 512, offset + 512 + size));
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return found;
}

async function within(file, roots) {
  const physical = await realpath(file).catch(() => null);
  return physical && roots.some(root => root && inside(root, physical)) ? physical : null;
}

function manifest(bytes) {
  try {
    const value = parseJson5(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

export function packageReader({ root, physicalStore, sourceRoots, files }) {
  const store = path.join(root, 'oh_modules'), cache = new Map();
  async function read(file, roots, archive = false) {
    const physical = await within(file, roots);
    if (!physical) return {};
    if (!cache.has(physical)) {
      const info = await stat(physical).catch(() => null);
      if (!info?.isFile() || info.size > (archive ? 64 : 1) * limit) return {};
      const bytes = await readFile(physical).catch(() => null);
      if (!bytes) return {};
      const hash = sha256(bytes);
      files.push({ file, physical, hash });
      let entries;
      if (archive) {
        try { entries = archiveManifest(bytes); } catch { entries = null; }
      }
      cache.set(physical, { hash, value: manifest(archive ? entries?.metadata : bytes), module: entries?.module });
    }
    return cache.get(physical);
  }

  return async function identify({ name, version, record, type, fallback }) {
    const problems = [];
    const local = type === 'localHar';
    const location = typeof record?.storePath === 'string' ? path.resolve(root, portablePath(record.storePath))
      : type === 'remote' && exact(version) ? path.join(store, '.ohpm', name.replaceAll('/', '+') + '@' + version) : null;
    const installation = location && inside(store, location) && !samePath(store, location)
      ? await within(location, [physicalStore]) : null;
    const packageRoot = installation && path.join(installation, 'oh_modules', ...name.split('/'));
    const physical = packageRoot && inside(installation, packageRoot) && !samePath(installation, physicalStore)
      ? await within(packageRoot, [installation]) : null;
    const installed = physical && (await stat(physical).catch(() => null))?.isDirectory();
    const metadata = installed ? await read(path.join(packageRoot, 'oh-package.json5'), [physical]) : {};
    const archive = local ? await read(path.resolve(root, portablePath(version.slice(5))), sourceRoots, true) : {};
    const value = metadata.value ?? archive.value;
    const source = metadata.value ? 'INSTALLED_MANIFEST' : archive.value ? 'ARCHIVE_MANIFEST' : null;
    const actualName = typeof value?.name === 'string' && value.name.trim() || fallback?.name || record?.name || name;
    const locked = exact(version) ? version : fallback?.version ?? record?.version;
    const actualVersion = exact(value?.version) ? value.version : exact(locked) ? locked : version;
    const conflict = exact(locked) && exact(value?.version) && locked !== value.version
      || metadata.value && archive.value && (metadata.value.name !== archive.value.name || metadata.value.version !== archive.value.version);
    if (conflict) problems.push('安装包、归档或锁文件的身份不一致');
    if (!installed) problems.push(type === 'localModule' ? '工程外本地模块' : '未安装或未找到可核验的安装目录');
    else if (!metadata.value?.name || !exact(metadata.value?.version)) problems.push('安装包的名称或版本不可核验');
    if (!exact(actualVersion)) problems.push('缺少确切版本');
    const nameSource = value?.name ? source : fallback?.name ? 'MODULE_LOCK' : 'LOCK';
    return { name: String(actualName), version: actualVersion, versionResolved: exact(actualVersion),
      nameSource, versionSource: exact(value?.version) ? source : !exact(actualVersion) ? 'UNKNOWN' : fallback ? 'MODULE_LOCK' : 'LOCK',
      installationStatus: installed ? 'INSTALLED' : 'NOT_INSTALLED', identityConflict: Boolean(conflict),
      installation: installed ? portablePath(path.relative(root, location)) : null,
      manifestHash: metadata.hash, physicalId: physical ? sha256(physical) : null,
      archiveHash: archive.hash, integrity: typeof record?.integrity === 'string' ? record.integrity : undefined,
      contentHash: archive.hash ?? (typeof record?.integrity === 'string' ? record.integrity : null), problems,
      archiveModule: local && !conflict ? archive.module : undefined,
      installedRoot: installed && metadata.value ? physical : null, manifest: value };
  };
}
