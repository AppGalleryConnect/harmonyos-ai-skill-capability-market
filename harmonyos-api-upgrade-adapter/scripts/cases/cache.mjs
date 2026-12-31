import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { retryFileOperation } from '../shared/platform/fs.mjs';
import { documentKey } from '../knowledge/document-identifiers.mjs';

export function caseCacheHome() {
  return path.resolve(process.env.HARMONYOS_CASE_CACHE_DIR || path.join(os.homedir(), '.harmonyos-api-upgrade-adapter', 'upgrade-cases'));
}

async function caseCachePath(query, directory) {
  return path.join(await realpath(directory), sha256(query) + '.json');
}

export async function readCachedCase(query, directory = caseCacheHome()) {
  try {
    const cacheFile = await caseCachePath(query, directory);
    if (!(await lstat(cacheFile)).isFile()) return null;
    const value = JSON.parse(await readFile(cacheFile, 'utf8'));
    if (value?.status !== 0 || value.source !== 'knowledge' || value.query !== query
      || value.title !== '案例：' + query || !documentKey(value.identifier)
      || typeof value.content !== 'string' || !value.content.trim()
      || typeof value.fetchedAt !== 'string' || !Number.isFinite(Date.parse(value.fetchedAt))) return null;
    const { title, identifier, content, fetchedAt } = value;
    return { status: 0, source: 'cache', query, title, identifier, content, fetchedAt, cacheFile };
  } catch {
    return null;
  }
}

export async function saveCase(value, directory = caseCacheHome()) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const cacheFile = await caseCachePath(value.query, directory);
  const current = await lstat(cacheFile).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (current && !current.isFile()) throw new Error(`案例缓存必须是普通文件：${cacheFile}`);
  const temp = path.join(path.dirname(cacheFile), `.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await retryFileOperation(() => rename(temp, cacheFile));
  } catch (error) {
    if (error.code !== 'EEXIST') await unlink(temp).catch(() => {});
    throw error;
  }
  return cacheFile;
}
