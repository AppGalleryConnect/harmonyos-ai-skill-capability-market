import { execFile } from 'node:child_process';
import path from 'node:path';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs, promisify } from 'node:util';
import { readCachedCase, saveCase } from './cache.mjs';
import { readTask } from '../shared/platform/task-context.mjs';
import { caseUpdateTime, isCaseQuery, readLocalCases, rewriteCaseLinks, skillRoot } from './library.mjs';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { documentKey, searchDocuments } from '../knowledge/document-identifiers.mjs';
import { isKnowledgeOffline } from '../knowledge/offline.mjs';

const execFileAsync = promisify(execFile);
const detailBatchSize = 10;

function result(status, code, reason) {
  return { status, code, reason };
}

async function runMcp(operation, args) {
  const script = path.join(skillRoot, 'scripts', 'knowledge', `harmonyos-${operation}-documents.mjs`);
  const { stdout } = await execFileAsync(process.execPath, [script, ...args, '--json', '--timeout', '10'], { windowsHide: true });
  const response = JSON.parse(stdout);
  if (!Array.isArray(response?.resultList)) throw new Error(`${operation} 返回的 resultList 无效`);
  return response.resultList;
}

async function readKnowledgeCase(query, call) {
  const identifiers = await searchDocuments(call, query, stem => stem.startsWith('case-') && stem.length > 5);
  if (!identifiers.size) return result(3, 'NO_CASE_CANDIDATES', '本次搜索未返回案例候选');

  const expectedTitle = `案例：${query}`;
  const matches = [];
  const keys = [...identifiers.keys()];
  for (let offset = 0; offset < keys.length; offset += detailBatchSize) {
    const batch = keys.slice(offset, offset + detailBatchSize);
    const remaining = new Set(batch);
    for (const doc of await call('get', batch.map(key => identifiers.get(key)))) {
      const key = documentKey(doc?.name);
      if (!remaining.delete(key)) throw new Error('全文响应包含未请求或重复的标识');
      if (doc.title !== expectedTitle) continue;
      const content = typeof doc.content === 'string' ? doc.content.replace(/^\uFEFF/, '') : '';
      if (!content.trim()) throw new Error('全文响应缺少文档正文');
      matches.push({ title: expectedTitle, identifier: identifiers.get(key), content });
    }
    if (remaining.size) throw new Error('全文响应缺少已请求的候选正文');
  }
  if (!matches.length) return result(3, 'NO_EXACT_CASE', '未找到带「案例：」前缀且名称完全一致的案例标题');
  if (matches.length > 1) return result(4, 'AMBIGUOUS_CASE', '多个文档的标题与查询完全一致');
  const match = matches[0];
  return { status: 0, source: 'knowledge', ...match };
}

export async function lookupCase(query, options = {}) {
  if (!isCaseQuery(query)) return result(2, 'INVALID_QUERY', '需要一个变更完整名称');
  const { root = skillRoot, call = runMcp, taskFile, cacheDir } = options;
  if (taskFile) await readTask(taskFile);
  let knowledge = result(3, 'OFFLINE', '已启用知识库离线模式');
  if (!isKnowledgeOffline()) {
    try {
      knowledge = await readKnowledgeCase(query, call);
      if (knowledge.status === 0) {
        const content = rewriteCaseLinks(knowledge.content, root);
        const live = { ...knowledge, query, content, fetchedAt: new Date().toISOString() };
        try {
          return { ...live, cacheFile: await saveCase(live, cacheDir) };
        } catch (error) {
          return { ...live, cacheError: error.message };
        }
      }
    } catch (error) {
      knowledge = result(1, 'KNOWLEDGE_ERROR', error.stderr?.trim() || error.message);
    }
  }

  const cached = await readCachedCase(query, cacheDir);
  const cachedTime = cached && caseUpdateTime(cached.content);
  if (cached && !Number.isFinite(cachedTime)) return { ...cached, knowledge };

  try {
    const matches = options.localCases ? await options.localCases(query) : await readLocalCases(root, query);
    if (cached && (matches.length !== 1 || !(caseUpdateTime(matches[0].content) > cachedTime))) {
      return { ...cached, knowledge };
    }
    if (matches.length === 1) {
      const { title, path: file, content } = matches[0];
      const localFile = path.resolve(root, ...file.split('/'));
      return { status: 5, source: 'local', query, title, path: file, localFile, content, knowledge };
    }
    if (matches.length > 1) {
      const local = result(4, 'AMBIGUOUS_LOCAL_CASE', '多份本地案例的标题与查询完全一致');
      return { ...local, query, knowledge, local };
    }
    return { ...knowledge, query, knowledge, local: result(3, 'NO_EXACT_LOCAL_CASE', '本地未找到同名案例') };
  } catch (error) {
    if (cached) return { ...cached, knowledge };
    const local = result(1, 'LOCAL_CASE_ERROR', error.message);
    return { ...(knowledge.status === 4 ? knowledge : local), query, knowledge, local };
  }
}

// Accept the prepare-assessment receipt, or a verified subset of its groups.
// Dispatch by size, but keep each group's identity even for a shared title.
export async function lookupCases(groups, { taskFile, concurrency = 3, ...options } = {}) {
  if (!taskFile || !Array.isArray(groups) || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4)
    return result(2, 'INVALID_BATCH', '需要 --task、分组数组和 1 至 4 的并发数');
  const ids = new Set(), queries = new Map();
  for (const group of groups) {
    if (!group || typeof group.groupId !== 'string' || !group.groupId.trim() || ids.has(group.groupId))
      return result(2, 'INVALID_BATCH', '分组 ID 缺失或重复');
    ids.add(group.groupId);
    if (group.status === 'READY_TO_IMPORT') continue;
    const titles = group.solutionSource?.title ? [group.solutionSource.title] : group.titles;
    const title = titles?.[0];
    if (!Array.isArray(titles) || titles.length !== 1 || !isCaseQuery(title))
      return result(2, 'INVALID_BATCH', `${group.groupId} 需要核对唯一的官方完整标题`);
    if (!queries.has(title)) queries.set(title, {title, groupIds:[], rows:0});
    const item = queries.get(title);
    item.groupIds.push(group.groupId);
    item.rows += Number.isSafeInteger(group.rowCount) ? group.rowCount : 0;
  }
  await readTask(taskFile);
  let library;
  const localCases = async query => {
    library ??= readLocalCases(options.root ?? skillRoot).catch(() => null);
    const all = await library;
    return all ? all.filter(item => item.title === query) : readLocalCases(options.root ?? skillRoot, query);
  };
  const queue = [...queries.values()].sort((a,b) => b.rows - a.rows);
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const item = queue[cursor++];
      item.receipt = await lookupCase(item.title, {...options, localCases});
      if (item.receipt.cacheFile || item.receipt.localFile) delete item.receipt.content;
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency, queue.length)}, worker));
  return {status:0, queryCount:queue.length,
    results:queue.flatMap(({groupIds,receipt}) => groupIds.map(groupId => ({groupId, ...receipt})))};
}

async function main() {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: { task: { type: 'string' }, batch: { type: 'string' }, concurrency: { type: 'string' }, 'receipt-output': { type: 'string' } } });
  } catch {
    return result(2, 'INVALID_QUERY', '用法：lookup.mjs "<变更完整名称>" [--task <taskFile>] 或 --batch <分组JSON> --task <taskFile> [--concurrency 1..4]。两种模式均可加 --receipt-output <新回执JSON>');
  }
  const output = args.values['receipt-output'];
  if (output === undefined) return query(args);
  if (!output.trim()) return result(2, 'INVALID_QUERY', '--receipt-output 需要新文件路径');
  const file = path.resolve(output);
  let response;
  try {
    await mkdir(path.dirname(file), { recursive: true });
    const existing = await lstat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (existing) return result(1, 'RECEIPT_WRITE_FAILED', `回执已存在，请另存：${file}`);
    response = await query(args);
    await writeFile(file, JSON.stringify(response) + '\n', { encoding: 'utf8', flag: 'wx' });
    return response;
  } catch (error) {
    return { ...result(1, 'RECEIPT_WRITE_FAILED', error.message), response };
  }
}

async function query({ positionals, values: { task: taskFile, batch, concurrency } }) {
  if (batch !== undefined) {
    if (positionals.length) return result(2, 'INVALID_BATCH', '--batch 不接受额外标题');
    try {
      const bytes = await readFile(batch);
      // UTF-32LE shares the UTF-16LE prefix.
      if (bytes.subarray(0, 2).equals(Buffer.from([0xff, 0xfe])) || bytes.subarray(0, 2).equals(Buffer.from([0xfe, 0xff]))
        || bytes.subarray(0, 4).equals(Buffer.from([0, 0, 0xfe, 0xff])))
        return result(1, 'BATCH_ERROR', '分组 JSON 不支持 UTF-16/UTF-32，请改用 prepare-assessment --receipt-output 重新生成 UTF-8 回执');
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      return await lookupCases(data?.result?.groups ?? data, {taskFile, concurrency: Number(concurrency ?? 3)});
    } catch (error) { return result(1, 'BATCH_ERROR', error.message); }
  }
  if (concurrency !== undefined) return result(2, 'INVALID_QUERY', '--concurrency 仅用于批量查询');
  try {
    const response = await lookupCase(positionals.length === 1 ? positionals[0] : undefined,
      { taskFile });
    if (taskFile && (response.cacheFile || response.localFile)) delete response.content;
    return response;
  } catch (error) {
    return result(1, 'CASE_CACHE_ERROR', error.message);
  }
}

if (isMainModule(import.meta.url)) {
  const response = await main();
  const stream = [0, 5].includes(response.status) ? process.stdout : process.stderr;
  stream.write(`${JSON.stringify(response)}\n`);
  process.exitCode = response.status;
}
