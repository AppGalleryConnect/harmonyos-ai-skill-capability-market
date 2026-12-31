import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rmdir, unlink, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { loadChangelogIndex } from '../shared/platform/changelog-index.mjs';
import { loadQueryCatalog } from '../shared/platform/changelog-catalog.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { replaceStagedPath } from '../shared/platform/fs.mjs';

export const indexName = 'changelogs-index.json';
export { cacheHome } from '../shared/platform/changelog-index.mjs';
const digest = /^[a-f0-9]{64}$/;

async function recoverAbandonedLock(lock) {
  if (!(await lstat(lock)).isDirectory()) return;
  const owners = await readdir(lock);
  if (owners.length !== 1 || !/^[1-9]\d{0,9}-[a-f0-9-]{36}$/.test(owners[0])) return;
  try { process.kill(Number(owners[0].split('-')[0]), 0); }
  catch (error) {
    if (error.code !== 'ESRCH') return;
    // A competing recovery cannot unlink a new owner's unique marker.
    await unlink(path.join(lock, owners[0]));
    await rmdir(lock);
  }
}

// The lock must stay in place while the data directory is replaced.
export async function withCache(parent, action) {
  const target = path.resolve(parent);
  const directory = path.dirname(target);
  if (target === directory) throw new Error('共享资料路径无效');
  await mkdir(directory, { recursive: true });
  const home = path.join(await realpath(directory), path.basename(target));
  const lock = path.join(path.dirname(home), `.${path.basename(home)}.lock`);
  const owner = path.join(lock, process.pid + '-' + randomUUID());
  for (let attempt = 0; ; attempt++) {
    try { await mkdir(lock); break; }
    catch (error) {
      if (error.code !== 'EEXIST' || attempt >= 600) throw error;
      if (attempt % 20 === 0) await recoverAbandonedLock(lock).catch(() => {});
      await delay(50);
    }
  }
  try {
    await writeFile(owner, '', { flag: 'wx' });
    const info = await statIfPresent(home);
    if (info && (!info.isDirectory() || !samePath(await realpath(home), home))) throw new Error('共享资料路径无效');
    return await action(home);
  } finally {
    await unlink(owner).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await rmdir(lock);
  }
}

async function statIfPresent(file) {
  try { return await lstat(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function cacheIndex(root, hash) {
  if (!(await lstat(root)).isDirectory() || !(await lstat(path.join(root, indexName))).isFile())
    throw new Error('共享资料路径无效');
  const index = await loadChangelogIndex(root);
  if (index.schemaVersion !== 2 || (hash && index.source.hash !== hash)) throw new Error('共享索引校验失败');
  return index;
}

export async function readCache(home) {
  let root = home, hash;
  if (!await statIfPresent(path.join(home, indexName))) {
    // Import the active directory from installations that used a version pointer.
    const pointer = path.join(home, 'current');
    const info = await statIfPresent(pointer);
    if (!info) return null;
    if (!info.isFile()) throw new Error('共享资料指针无效');
    hash = await readFile(pointer, 'utf8');
    if (!digest.test(hash)) throw new Error('共享资料指针无效');
    root = path.join(home, hash);
  }
  const index = await cacheIndex(root, hash);
  await loadQueryCatalog(root, index, { knowledge: true });
  return { root, index };
}

// A configured cache directory may contain unrelated files. Only replace a managed tree.
async function checkContents(root, index, legacy = false) {
  const files = new Set([indexName, ...index.documents.map(doc => doc.path)]);
  const dirs = new Set();
  for (const file of files) {
    if (file !== indexName && !file.endsWith('.md')) throw new Error('共享正文路径无效');
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) dirs.add(dir);
  }
  async function visit(directory, prefix) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = path.posix.join(prefix, entry.name);
      if (entry.isDirectory() && dirs.has(name)) await visit(path.join(directory, entry.name), name);
      else if (!entry.isFile() || !(files.has(name) || legacy && /^\.use-[0-9a-f-]{36}$/.test(name)))
        throw new Error('共享目录含未登记文件，已保留原目录');
    }
  }
  await visit(root, '');
}

export async function publishCache(stage, home) {
  if (await statIfPresent(home)) {
    if (!(await lstat(home)).isDirectory()) throw new Error('共享资料路径无效');
    if (await statIfPresent(path.join(home, indexName))) {
      await checkContents(home, await cacheIndex(home));
    } else {
      const entries = await readdir(home, { withFileTypes: true });
      if (entries.length) {
        const pointer = entries.find(entry => entry.name === 'current' && entry.isFile());
        if (!pointer || !digest.test(await readFile(path.join(home, pointer.name), 'utf8')))
          throw new Error('共享目录含未登记文件，已保留原目录');
        for (const entry of entries) {
          if (entry === pointer) continue;
          if (!entry.isDirectory() || !digest.test(entry.name)) throw new Error('共享资料路径无效');
          const root = path.join(home, entry.name);
          await checkContents(root, await cacheIndex(root, entry.name), true);
        }
      }
    }
  }
  await replaceStagedPath(stage, home);
}
