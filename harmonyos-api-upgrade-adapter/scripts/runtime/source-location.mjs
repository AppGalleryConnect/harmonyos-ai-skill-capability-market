import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { parseJson5 } from '../shared/format/json5.mjs';
import { parseCodeLocation } from '../shared/platform/paths.mjs';
import { projectModules, resolveSourcePath, sourceLocation } from '../shared/platform/source-scope.mjs';

// CSV positions use registered module names. Route evidence uses project-relative paths.
export async function runtimeLocations(projectPath) {
  const root = await realpath(projectPath);
  let profile = {};
  try { profile = parseJson5(await readFile(path.join(root, 'build-profile.json5'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const modules = await projectModules(root, profile);
  return location => {
    const { file } = parseCodeLocation(location);
    if (path.win32.isAbsolute(file)) throw new Error('位置必须为工程内相对路径');
    if (file.split(/[\\/]/).includes('..')) throw new Error('源码路径越出工程根目录');
    try {
      const resolved = sourceLocation(root, modules, location);
      resolveSourcePath(root, resolved.absolutePath);
      return resolved;
    }
    catch (error) {
      if (error.code === 'SOURCE_PATH_OUTSIDE_PROJECT') throw new Error('源码真实路径越出工程根目录', { cause: error });
      throw error;
    }
  };
}
