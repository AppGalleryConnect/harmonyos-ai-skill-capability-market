import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { parseJson5 } from '../shared/format/json5.mjs';
import { comparableCodeLocation, parseCodeLocation, portablePath, relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { projectModules, resolveSourcePath, sourceLocation } from '../shared/platform/source-scope.mjs';
import { isKotlinScanFinding } from '../shared/platform/source-types.mjs';
import { readProjectScan, taskProject } from '../shared/platform/group-results.mjs';
import { resolveProjectRoot } from '../shared/platform/project-root.mjs';
import { assertSourceMatches, requireValue } from './contracts.mjs';

// A root alias is local to one original scan. Never turn an alias or the
// recorded relativePath into a filesystem path without rechecking the producer.
async function kotlinLocations(hostRoot, taskFile, projectKey, source) {
  requireValue(taskFile, 'Kotlin 源码定位需要原始扫描任务，请提供 --task');
  const { participant } = await taskProject({ taskFile, projectPath: hostRoot, projectKey, mode: 'upgrade' });
  requireValue(samePath(await realpath(participant.projectRoot), hostRoot), '任务宿主的物理路径发生变化');
  const { raw, inspected } = await readProjectScan(participant, 'upgrade', { includeKotlinInputs: true });
  if (source) assertSourceMatches(source, raw);
  const calls = new Map();
  for (const row of inspected.rows) {
    if (!isKotlinScanFinding(row.evidence) || !row.physicalFile) continue;
    const key = comparableCodeLocation(parseCodeLocation(row.cells['Code Location']).file);
    if (!calls.has(key)) calls.set(key, new Map());
    calls.get(key).set(row.rowId, row);
  }
  return (file, { line, column }, rowId) => {
    const key = comparableCodeLocation(file), rows = calls.get(key);
    if (!line) return inspected.kotlinInputs.get(key);
    const matches = row => row?.line === line && (!column || row.column === column);
    if (!rowId) return rows && [...rows.values()].find(matches);
    const row = rows?.get(rowId);
    return matches(row) ? row : null;
  };
}

// Locations and anchors use CSV module names. Route evidence uses project-relative
// paths, except for verified Kotlin files which retain the original scan alias.
export async function runtimeLocations(projectPath, { taskFile, projectKey, source, allowMissing = false } = {}) {
  const root = await realpath(await resolveProjectRoot(projectPath));
  let profile = {};
  try { profile = parseJson5(await readFile(path.join(root, 'build-profile.json5'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const modules = await projectModules(root, profile);
  let kotlin;
  return async ({ location, path: name, rowId, page = false }) => {
    const parsed = location !== undefined ? parseCodeLocation(location) : { file: name };
    requireValue(typeof parsed.file === 'string' && parsed.file.length, '缺少源码路径');
    const file = portablePath(parsed.file);
    if (path.win32.isAbsolute(file)) throw new Error('位置必须为工程内相对路径');
    if (file.split('/').includes('..')) throw new Error('源码路径越出工程根目录');
    if (/^kmp-root-[1-9]\d*\/.*\.kt$/i.test(path.posix.normalize(file))) {
      requireValue(!page, '目标页面必须是宿主工程内路径');
      kotlin ??= kotlinLocations(root, taskFile, projectKey, source);
      const row = (await kotlin)(file, parsed, rowId);
      requireValue(row, `Kotlin 位置缺少当前任务已核实的编译输入或调用证据: ${location ?? file}`);
      const absolutePath = await realpath(row.physicalFile);
      requireValue(samePath(absolutePath, row.physicalFile), 'Kotlin 代码位置的物理路径发生变化');
      return { ...parsed, absolutePath, kotlinModule: row.kotlinModule, kotlin: true };
    }

    try {
      const resolved = location !== undefined ? sourceLocation(root, modules, location)
        : { absolutePath: path.resolve(root, file) };
      resolveSourcePath(root, resolved.absolutePath);
      const absolutePath = await realpath(resolved.absolutePath).catch(error => {
        if (allowMissing && error.code === 'ENOENT') return resolved.absolutePath;
        throw error;
      });
      requireValue(relativePathInside(root, absolutePath) !== null, '源码真实路径越出工程根目录');
      return { ...resolved, absolutePath };
    } catch (error) {
      if (error.code === 'SOURCE_PATH_OUTSIDE_PROJECT') throw new Error('源码真实路径越出工程根目录', { cause: error });
      throw error;
    }
  };
}
