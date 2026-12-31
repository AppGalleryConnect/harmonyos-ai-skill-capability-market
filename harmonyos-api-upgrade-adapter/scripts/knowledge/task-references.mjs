import { realpath } from 'node:fs/promises';
import { loadChangelogIndex } from '../shared/platform/changelog-index.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { readTask, recordOfficialReferences } from '../shared/platform/task-context.mjs';
import { bundledRoot, resolveReferences } from './changelog-source.mjs';
import { cacheHome, readCache, withCache } from './changelog-cache.mjs';

// 旧任务记录的 warning 只描述资料来源和回退原因，读取时丢弃；新记录用 diagnostic 供核对，两者都不进入答复和报告。
const withoutLegacyWarning = refs => {
  if (!refs.warning) return refs;
  const { warning, ...current } = refs;
  return current;
};

export async function taskReferences(task) {
  const refs = task.officialReferences;
  if (!refs) return { root: bundledRoot, source: 'bundled' };
  if (refs.source === 'custom') return refs;
  if (refs.pin || refs.temporary) return resolveReferences({ offline: true });
  try {
    return await withCache(cacheHome(), async home => {
      const cached = await readCache(home);
      if (!cached) return withoutLegacyWarning(refs.source === 'bundled' ? refs : { root: bundledRoot, source: 'bundled' });
      if (!samePath(cached.root, home)) throw new Error('共享资料尚未迁移');
      const indexSha256 = cached.index.source.hash;
      if (samePath(home, refs.root) && refs.indexSha256 === indexSha256) return withoutLegacyWarning(refs);
      return { root: home, source: 'cache', indexSha256 };
    });
  } catch (error) {
    return { root: bundledRoot, source: 'bundled', diagnostic: `CACHE_UNAVAILABLE（${error.message}）` };
  }
}

export async function prepareTaskReferences(taskFile, { referenceRoot, ...options } = {}) {
  const task = await readTask(taskFile);
  let refs;
  if (task.officialReferences) {
    refs = await taskReferences(task);
    if (refs === task.officialReferences && !referenceRoot) return refs;
  } else if (referenceRoot) {
    const root = await realpath(referenceRoot);
    const index = await loadChangelogIndex(root);
    if (!index.source) throw new Error('指定目录缺少官方索引');
    refs = { root, source: 'custom', indexSha256: index.source.hash };
  } else {
    refs = await resolveReferences(options);
  }
  const saved = await recordOfficialReferences(taskFile, refs);
  if (referenceRoot && !samePath(await realpath(referenceRoot), await realpath(saved.officialReferences.root)))
    throw new Error('指定的官方资料目录与本任务已使用的目录不一致');
  return saved.officialReferences;
}
