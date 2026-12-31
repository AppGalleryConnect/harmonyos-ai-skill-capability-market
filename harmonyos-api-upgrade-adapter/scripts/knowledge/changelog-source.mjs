import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cacheHome, indexName, publishCache, readCache, withCache } from './changelog-cache.mjs';
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { loadChangelogIndex, parseChangelogIndex } from '../shared/platform/changelog-index.mjs';
import { catalogFromIndex, loadQueryCatalog } from '../shared/platform/changelog-catalog.mjs';
import { relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { searchDocuments } from './document-identifiers.mjs';
import { callKnowledge } from './knowledge-request.mjs';
import { isKnowledgeOffline } from './offline.mjs';

export const bundledRoot = fileURLToPath(new URL('../../references/changelogs/', import.meta.url));
export { indexName };
const indexTitle = 'HarmonyOS API 官方变更索引';
const normalize = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

async function fetchDocument(call, title, stem) {
  const matches = await searchDocuments(call, title, name => name === stem);
  if (matches.size !== 1) throw new Error(`知识库文档缺失或不唯一：${stem}`);
  const [parent] = matches.values();
  const docs = await call('get', [parent]);
  if (docs.length !== 1 || docs[0]?.name !== parent || typeof docs[0].content !== 'string')
    throw new Error('知识库全文标识或内容无效');
  if (docs[0].title !== title) throw new Error('知识库文档标题不匹配：' + stem);
  const body = normalize(docs[0].content);
  if (!body.trim()) throw new Error('知识库文档内容为空：' + stem);
  return body;
}

async function remoteIndex(call) {
  const markdown = await fetchDocument(call, indexTitle, 'changelogs-index');
  const lines = markdown.split('\n');
  const fences = lines.flatMap((line, i) => line.startsWith('```') ? [i] : []);
  const [start, end] = fences;
  if (fences.length !== 2 || !/^```[ \t]*json[ \t]*$/i.test(lines[start]) || lines[end].trimEnd() !== '```')
    throw new Error('官方变更索引需要唯一完整的 JSON 代码块');
  const bytes = Buffer.from(lines.slice(start + 1, end).join('\n') + '\n');
  const index = parseChangelogIndex(bytes, indexName);
  if (index.schemaVersion !== 2 || !index.documents.length) throw new Error('需要完整的 v2 索引');
  return { bytes, index };
}

function validateDocument(doc) {
  const parts = doc.path.split('/');
  if (!doc.path.endsWith('.md') || parts.some(part => /[<>|"?*\x00-\x1f]|[. ]$/.test(part)
    || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) throw new Error('正文路径无效');
  for (const url of [doc.sourceUrl, doc.officialEntryUrl, doc.ruleEntryUrl]) {
    if (url != null && new URL(url).origin !== 'https://developer.huawei.com') throw new Error('官方来源域名无效');
  }
}

function byKey(index) {
  return new Map(index.documents.map(doc => [doc.entryKey, doc]));
}

function validateIndex(index, baseline) {
  const incoming = byKey(index);
  const deleted = index.deletedEntryKeys ?? [];
  if (!Array.isArray(deleted) || deleted.some(key => typeof key !== 'string' || !key || incoming.has(key)))
    throw new Error('索引删除声明无效');
  const removed = new Set(deleted);
  if (baseline.documents.some(doc => !incoming.has(doc.entryKey) && !removed.has(doc.entryKey)))
    throw new Error('索引缺少未确认删除的内置条目');
  for (const doc of index.documents) validateDocument(doc);
}

async function readBody(doc, sources, call) {
  for (const { root, entries, cached } of sources) {
    const candidate = entries.get(doc.entryKey);
    if (candidate?.sha256 !== doc.sha256) continue;
    let text;
    try {
      const file = await realpath(path.join(root, ...candidate.path.split('/')));
      if (relativePathInside(root, file) === null) throw new Error('本地正文越界');
      text = normalize(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      continue;
    }
    if (!cached && sha256(text) !== doc.sha256) continue;
    return text;
  }
  if (!call) throw new Error('缺少可验证的离线正文');
  return fetchDocument(call, doc.title, path.posix.parse(doc.path).name.toLowerCase());
}

async function materialize(home, target, local, cached, call) {
  if (samePath(home, local.root)) throw new Error('共享目录与内置资料目录相同');
  const sources = [cached, local].filter(Boolean).map(source => ({
    root: source.root, entries: byKey(source.index), cached: source === cached,
  }));
  catalogFromIndex(target.index);
  const stage = await mkdtemp(path.join(path.dirname(home), `.${path.basename(home)}.building-`));
  try {
    await writeFile(path.join(stage, indexName), target.bytes, { flag: 'wx' });
    for (const doc of target.index.documents) {
      const text = await readBody(doc, sources, call);
      const file = path.join(stage, ...doc.path.split('/'));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, text, { flag: 'wx' });
    }
    await loadQueryCatalog(stage, target.index, { knowledge: true });
    await publishCache(stage, home);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

function offlineIndex(local, cached, notes) {
  const entries = byKey(cached);
  const deleted = new Set(cached.deletedEntryKeys);
  for (const doc of local.documents) {
    if (deleted.has(doc.entryKey)) continue;
    const prev = entries.get(doc.entryKey);
    if (!prev) { entries.set(doc.entryKey, doc); continue; }
    const delta = Date.parse(doc.mdUpdatedAt) - Date.parse(prev.mdUpdatedAt);
    if (delta > 0) entries.set(doc.entryKey, doc);
    else if (!delta && prev.sha256 !== doc.sha256) {
      entries.set(doc.entryKey, doc);
      notes.push('BODY_CONFLICT（' + doc.path + ' 更新时间相同或缺失且正文冲突，优先使用随包正文）');
    }
  }
  const documents = [...entries.values()];
  if (isDeepStrictEqual(documents, cached.documents)) return null;
  const { source, ...data } = cached;
  const bytes = Buffer.from(JSON.stringify({ ...data, documents }, null, 2) + '\n');
  return { index: parseChangelogIndex(bytes, indexName), bytes };
}

export async function resolveReferences({ root = bundledRoot, parent = cacheHome(), call = callKnowledge,
  offline = isKnowledgeOffline() } = {}) {
  root = await realpath(root);
  const index = await loadChangelogIndex(root);
  if (index.schemaVersion !== 2 || !index.documents.length) throw new Error('缺少内置官方索引');
  const local = { root, index };
  // 资料来源和回退原因只记入 diagnostic 供核对，不进入答复和报告；用户只需知道覆盖缺口。
  const notes = [];
  if (offline) notes.push('OFFLINE');
  const diagnostic = () => notes.length ? { diagnostic: notes.join('；') } : {};
  const baseline = () => ({ root, source: 'bundled', indexSha256: index.source.hash, ...diagnostic() });
  const failure = (code, error) => notes.push(code + '（' + (error.cmd ? 'MCP 调用失败' : error.message.slice(0, 160)) + '）');
  let remote;
  if (!offline) {
    try {
      const target = await remoteIndex(call);
      validateIndex(target.index, index);
      remote = target;
    } catch (error) { failure('KNOWLEDGE_INDEX_UNAVAILABLE', error); }
  }
  try {
    if (!remote) {
      try { await lstat(parent); }
      catch (error) { if (error.code === 'ENOENT') return baseline(); throw error; }
    }
    return await withCache(parent, async home => {
      let cached;
      try {
        cached = await readCache(home);
        if (cached) validateIndex(cached.index, { documents: [] });
      } catch {
        cached = null;
        notes.push('CACHE_DAMAGED（共享资料损坏，已忽略）');
      }
      if (remote) {
        try {
          const hash = remote.index.source.hash;
          const known = byKey(index);
          const differences = remote.index.documents.filter(doc => known.get(doc.entryKey)?.sha256 !== doc.sha256).length;
          if (cached?.index.source.hash !== hash || !samePath(cached.root, home))
            await materialize(home, remote, local, cached, call);
          return { root: home, source: 'knowledge', indexSha256: hash, differences };
        } catch (error) {
          failure('KNOWLEDGE_UPDATE_INCOMPLETE', error);
          if (cached && samePath(cached.root, home)) {
            return { root: home, source: 'cache', indexSha256: cached.index.source.hash, ...diagnostic() };
          }
        }
      }
      if (!cached) return baseline();
      const merged = offlineIndex(index, cached.index, notes);
      if (merged || !samePath(cached.root, home)) {
        const target = merged ?? { index: cached.index, bytes: await readFile(path.join(cached.root, indexName)) };
        await materialize(home, target, local, cached);
      }
      return { root: home, source: 'cache', indexSha256: (merged ?? cached).index.source.hash, ...diagnostic() };
    });
  } catch (error) {
    notes.push('CACHE_UNAVAILABLE（' + error.message.slice(0, 160) + '）');
    return baseline();
  }
}

export async function withReferences(options, action) {
  return action(await resolveReferences(options));
}
