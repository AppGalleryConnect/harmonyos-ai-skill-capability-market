import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { access, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { execute as query } from '../../changelog/cli.mjs';
import { execute as scanner } from '../../scanner/core/cli.mjs';
import { main as csv } from '../../csv/cli.mjs';
import { initTask, readTask } from '../../shared/platform/task-context.mjs';
import { prepareProjectGroups } from '../../shared/platform/group-results.mjs';
import { UPGRADE_HEADERS, stringifyCsv } from '../../shared/format/csv.mjs';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { bundledRoot, indexName, resolveReferences, withReferences } from '../../knowledge/changelog-source.mjs';
import { prepareTaskReferences, taskReferences } from '../../knowledge/task-references.mjs';
import { createOfficialBehaviorReader } from '../../report/official-behavior.mjs';

const prefix = 'kms-rag/harmonyos-api-adapter/';
const bundled = JSON.parse(await readFile(path.join(bundledRoot, indexName), 'utf8'));
const example = bundled.documents.find(doc => doc.changeId === '155');
const original = (await readFile(path.join(bundledRoot, example.path), 'utf8')).replace(/\r\n?/g, '\n');
const updated = original.replace('\n```\n\n', '\nnoAdaptationRequired: true\n```\n\n')
  .replace('第2至第5个参数都会以px为单位进行解析。', '测试原文。');
const changed = { ...example, sha256: sha256(updated), noAdaptationRequired: true, startLine: example.startLine + 1 };
const indexTitle = 'HarmonyOS API 官方变更索引';
const indexMarkdown = index => [
  '官方变更清单', '',
  '```json', JSON.stringify(index, null, 2), '```', '',
].join('\n');
async function workspace(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), '官方资料 & '));
  const previous = process.env.HARMONYOS_CHANGELOG_CACHE_DIR;
  process.env.HARMONYOS_CHANGELOG_CACHE_DIR = path.join(dir, 'cache');
  t.after(() => {
    if (previous === undefined) delete process.env.HARMONYOS_CHANGELOG_CACHE_DIR;
    else process.env.HARMONYOS_CHANGELOG_CACHE_DIR = previous;
  });
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function library(index, bodies = {}) {
  const queries = [];
  const paths = new Map([[indexTitle, 'changelogs-index#0']]);
  const data = new Map([['changelogs-index#0', typeof index === 'string' ? index : indexMarkdown(index)]]);
  for (const doc of index.documents ?? []) {
    if (!Object.hasOwn(bodies, doc.title)) continue;
    const id = path.posix.parse(doc.path).name.toLowerCase() + '#0';
    paths.set(doc.title, id);
    data.set(id, bodies[doc.title]);
  }
  const titles = new Map([...paths].map(([title, id]) => [id, title]));
  const call = async (operation, args) => {
    if (operation === 'search') {
      queries.push(args[1]);
      const name = paths.get(args[1]);
      if (!name) return [];
      return [{ parent: prefix + name }, { parent: 'outside/' + name }];
    }
    return args.map(id => ({ name: id, title: titles.get(id.slice(prefix.length)), content: data.get(id.slice(prefix.length)) }));
  };
  return { call, queries, offline: false };
}

test('MCP scripts read the full index and only request changed bodies, keeping one task source through assessment', async t => {
  const dir = await workspace(t), project = path.join(dir, 'app');
  await mkdir(path.join(project, 'entry', 'src', 'main'), { recursive: true });
  await writeFile(path.join(project, 'build-profile.json5'), '{modules:[{name:"entry",srcPath:"entry"}]}');
  await writeFile(path.join(project, 'entry', 'src', 'main', 'module.json5'), '{module:{type:"entry"}}');
  await writeFile(path.join(project, 'entry', 'src', 'A.ets'), 'source\nsource\nsource');
  const remote = structuredClone(bundled);
  remote.documents[remote.documents.findIndex(doc => doc.entryKey === example.entryKey)] = changed;
  const fixture = library(remote, { [example.title]: updated.replaceAll('\n', '\r\n') });
  const server = createServer(async (request, response) => {
    let payload = '';
    for await (const chunk of request) payload += chunk;
    const { params } = JSON.parse(payload);
    const args = params.arguments;
    const resultList = args.SearchDocumentsReq
      ? await fixture.call('search', ['--query', args.SearchDocumentsReq.query])
      : await fixture.call('get', args.GetDocumentsByIdRequest.names);
    const text = JSON.stringify({ resultList });
    response.end(JSON.stringify({ result: { content: [{ type: 'text', text }] } }));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  for (const [name, value] of Object.entries({ HARMONYOS_KNOWLEDGE_OFFLINE: '0',
    HARMONYOS_KNOWLEDGE_SERVICE_BASE_URL: 'http://127.0.0.1:' + server.address().port })) {
    const previous = process.env[name];
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
    process.env[name] = value;
  }
  const { taskFile } = await initTask(dir, { projects: [project] });
  const input = path.join(dir, 'source.csv');
  await writeFile(input, stringifyCsv(UPGRADE_HEADERS, [{ Title: example.title, 'Changed in SDK': example.version,
    'Rule ID': '155', 'Code Location': 'entry/src/A.ets:3' }]));
  const args = ['--task', taskFile, '--project', project, '--mode', 'upgrade'];
  const { officialReferences: refs } = await scanner(['import-csv', ...args, '--csv', input]);
  assert.equal(refs.source, 'knowledge', refs.diagnostic);
  assert.equal(refs.differences, 1);
  assert.equal(await readFile(path.join(refs.root, example.path), 'utf8'), updated);
  assert.deepEqual(await prepareTaskReferences(taskFile), refs);
  assert.deepEqual(fixture.queries, [indexTitle, example.title]);
  await prepareProjectGroups({ taskFile, projectPath: project, mode: 'upgrade' });
  assert.equal((await csv(['prefilter-assessment', ...args])).skippedRowCount, 1);
  const reader = createOfficialBehaviorReader((await taskReferences(await readTask(taskFile))).root);
  const report = await reader({ titles: [changed.title], version: changed.version,
    sourceReference: `${changed.path}:${changed.startLine}` });
  assert.match(report.before, /测试原文/);
  await access(refs.root);
  const next = await query(['list']);
  assert.equal(next.result.scope, 'KNOWLEDGE_OFFICIAL_SNAPSHOT');
  assert.deepEqual(fixture.queries, [indexTitle, example.title, indexTitle]);
  assert.equal(sha256((await readFile(path.join(bundledRoot, '155.md'), 'utf8')).replace(/\r\n?/g, '\n')), example.sha256);
});

test('query adds an entry, updates metadata, reuses normalized unchanged bodies and publishes a complete shared directory', async t => {
  const parent = await workspace(t);
  const remote = structuredClone(bundled);
  const extra = { ...example, changeId: 'NEW155', title: '新增官方变更', path: 'ArkUI/new.md', entryKey: 'extra-155' };
  const text = original.replace('"155"', '"NEW155"').replaceAll(example.title, extra.title);
  extra.sha256 = sha256(text);
  remote.documents.push(extra);
  remote.documents.find(doc => doc.entryKey === example.entryKey).kit = 'Example';
  const fixture = library(remote, { [extra.title]: text });
  const args = ['query', '--from', '12', '--to', '18'];
  const { result: baseline } = await query(args, { root: bundledRoot });
  const { result } = await query(args, { ...fixture, parent });
  assert.equal(result.scope, 'KNOWLEDGE_OFFICIAL_SNAPSHOT', result.warnings.join());
  assert.equal(result.total, baseline.total + 1);
  assert.equal(result.entries.find(entry => entry.changeId === '155').kit, 'Example');
  assert.deepEqual(fixture.queries, [indexTitle, extra.title]);
  assert.equal(await readFile(path.join(parent, extra.path), 'utf8'), text);
});

test('an identical index needs no document searches', async t => {
  const parent = await workspace(t);
  const fixture = library(bundled);
  const refs = await resolveReferences({ ...fixture, parent });
  assert.equal(refs.source, 'knowledge');
  assert.equal(refs.root, await realpath(parent));
  assert.deepEqual(fixture.queries, [indexTitle]);
  assert.equal(refs.indexSha256, sha256(JSON.stringify(bundled, null, 2) + '\n'));
  const entries = new Set([indexName, ...bundled.documents.map(doc => doc.path.split('/')[0])]);
  assert.deepEqual(new Set(await readdir(parent)), entries);
});

test('normalizes BOM and CRLF in the downloaded index and changelog', async t => {
  const { root, docs, remote, index, bodies } = await corpus(t);
  const fixture = library(index([remote[0], docs[1]]), bodies);
  const call = async (op, args) => {
    const result = await fixture.call(op, args);
    if (op === 'search') return result;
    return result.map(doc => ({ ...doc, content: '\uFEFF' + doc.content.replaceAll('\n', '\r\n') }));
  };
  await withReferences({ root, call, offline: false }, async refs => {
    assert.equal(refs.source, 'knowledge', refs.diagnostic);
    assert.equal(await readFile(path.join(refs.root, example.path), 'utf8'), bodies[example.title]);
  });
  assert.deepEqual(fixture.queries, [indexTitle, example.title]);
});

test('only the index and change filenames are requested from mixed results, then document titles are checked', async t => {
  const { root, docs, remote, index, bodies } = await corpus(t);
  const target = index([remote[0], docs[1]]);
  const markdown = indexMarkdown(target);
  const text = bodies[example.title];
  const indexId = prefix + 'changelogs/CHANGELOGS-INDEX.MD#7';
  const bodyId = prefix + 'harmonyos-api-adapter/changelogs/sdk/155#0';
  const requests = [];
  const call = async (op, args) => {
    if (op === 'search') {
      return [prefix + 'analysis#0', prefix + 'case-155#0', prefix + '1550#0',
        prefix + 'old-changelogs-index#0', prefix + 'changelogs-index.md#x', prefix + '155.md.bak#0',
        'kms-rag/harmonyos-api-adapter-other/155#0', indexId, bodyId, indexId, bodyId]
        .map(parent => ({ parent }));
    }
    requests.push(args);
    return args.map(name => ({ name, title: name === indexId ? indexTitle : example.title, content: name === indexId ? markdown : text }));
  };
  await withReferences({ root, call, offline: false }, async refs => {
    assert.equal(refs.source, 'knowledge', refs.diagnostic);
    assert.equal(await readFile(path.join(refs.root, example.path), 'utf8'), text);
  });
  assert.deepEqual(requests, [[indexId], [bodyId]]);
  const bad = library(index([{ ...remote[0], sha256: '0'.repeat(64) }, docs[1]]), bodies);
  const wrongTitle = async (op, args) => {
    const result = await bad.call(op, args);
    if (op === 'get' && result[0].title === example.title) result[0].title = '案例：' + example.title;
    return result;
  };
  await withReferences({ root, call: wrongTitle, offline: false }, async refs => {
    assert.equal(refs.source, 'cache');
    assert.match(refs.diagnostic, /标题不匹配/);
  });
});

test('a matching document title allows formatted content to be read and reused independently of its index digest', async t => {
  const { root, docs, remote, index } = await corpus(t);
  const body = '知识库正文';
  const fixture = library(index([remote[0], docs[1]]), { [example.title]: body });
  for (let i = 0; i < 2; i++) {
    await withReferences({ root, ...fixture }, async refs => {
      assert.equal(refs.source, 'knowledge', refs.diagnostic);
      assert.equal(await readFile(path.join(refs.root, example.path), 'utf8'), body);
    });
  }
  assert.deepEqual(fixture.queries, [indexTitle, example.title, indexTitle]);
});

test('missing or conflicting filenames never trigger full-text requests for those candidates', async t => {
  const { root, docs, remote, index, bodies } = await corpus(t);
  const fixture = library(index([remote[0], docs[1]]), bodies);
  for (const [title, ids] of [
    [indexTitle, ['analysis#0']], [indexTitle, ['changelogs-index#0', 'changelogs-index#1']],
    [example.title, ['case-155#0']], [example.title, ['a/155.md#0', 'b/155.md#0']],
  ]) {
    const requests = [];
    const call = async (op, args) => {
      if (op === 'search' && args[1] === title) return ids.map(id => ({ parent: prefix + id }));
      if (op === 'get') requests.push(args);
      return fixture.call(op, args);
    };
    const refs = await resolveReferences({ root, call, offline: false });
    assert.equal(refs.source, 'bundled');
    assert.match(refs.diagnostic, /缺失或不唯一/);
    assert.deepEqual(requests, title === indexTitle ? [] : [[prefix + 'changelogs-index#0']]);
  }
});

test('failed, unsafe, incomplete or ambiguous retrieval never publishes a partial set', async t => {
  const dir = await workspace(t), root = path.join(dir, 'local'), parent = path.join(dir, 'work');
  await mkdir(root); await mkdir(parent);
  const index = doc => ({ schemaVersion: 2, documents: [doc] });
  await writeFile(path.join(root, indexName), JSON.stringify(index(example)));
  await writeFile(path.join(root, example.path), original);
  const scenarios = [
    { call: async () => { throw new Error('offline'); } }, library('{'), library(index({ ...example, path: '../outside.md' })),
    { call: async op => op === 'search' ? [{ parent: prefix + 'changelogs-index#0' }]
      : [{ name: prefix + 'changelogs-index#0', title: '其他索引', content: indexMarkdown(index(example)) }] },
    library(indexMarkdown(index(example)).replace('\n```\n', '\n')),
    library(indexMarkdown(index(example)) + '\n```json\n{}\n```\n'),
    library(index({ ...example, entryKey: 'missing' })), library(index(changed)), library(index(changed), { [example.title]: '' }),
    { call: async op => op === 'search' ? [{ parent: prefix + 'changelogs-index#0' }]
      : [{ name: prefix + 'changelogs-index#1', content: indexMarkdown(index(example)) }] },
  ];
  for (const scenario of scenarios) {
    const refs = await resolveReferences({ root, parent, offline: false, ...scenario });
    assert.equal(refs.root, await realpath(root));
    assert.equal(refs.source, 'bundled');
    assert.match(refs.diagnostic, /^KNOWLEDGE_(INDEX_UNAVAILABLE|UPDATE_INCOMPLETE)/);
    assert.equal(refs.warning, undefined);
    assert.deepEqual(await readdir(parent), []);
  }
  let calls = 0;
  const local = await resolveReferences({ root, offline: true, call: () => calls++ });
  assert.equal(calls, 0);
  assert.equal(local.source, 'bundled');
  await assert.rejects(withReferences({ root, parent, ...library(index(changed), { [example.title]: updated }) },
    () => { throw new Error('downstream'); }), /downstream/);
  assert.deepEqual((await readdir(parent)).sort(), [indexName, example.path].sort());
});

test('tasks read the latest shared directory and respect explicit custom sources', async t => {
  const { root, docs, remote, index, bodies } = await corpus(t);
  const { taskFile } = await initTask(root);
  const first = await prepareTaskReferences(taskFile, { root, ...library(index(docs)) });
  assert.equal(first.source, 'knowledge', first.diagnostic);
  const task = await readTask(taskFile);
  const next = await initTask(root);
  const second = await prepareTaskReferences(next.taskFile, { root, ...library(index(remote), bodies) });
  assert.equal(second.root, first.root);
  assert.notEqual(second.indexSha256, first.indexSha256);
  assert.equal((await taskReferences(task)).indexSha256, second.indexSha256);
  const latest = await prepareTaskReferences(taskFile);
  assert.equal(latest.indexSha256, second.indexSha256);
  assert.equal((await readTask(taskFile)).officialReferences.indexSha256, second.indexSha256);
  assert.equal(await readFile(path.join(latest.root, example.path), 'utf8'), bodies[example.title]);
  const custom = await initTask(root);
  const explicit = await prepareTaskReferences(custom.taskFile, { referenceRoot: root });
  assert.equal(explicit.source, 'custom');
  assert.deepEqual(await prepareTaskReferences(custom.taskFile), explicit);
  await assert.rejects(prepareTaskReferences(custom.taskFile, { referenceRoot: bundledRoot }), /不一致/);
});

test('updates leave unrelated files and redirected directories untouched', async t => {
  const { root, docs, remote, index, bodies } = await corpus(t);
  const first = await resolveReferences({ root, ...library(index(docs)) });
  const home = first.root;
  assert.equal(first.source, 'knowledge', first.diagnostic);
  const extra = path.join(home, 'notes.txt');
  await writeFile(extra, 'untouched');
  const update = { root, ...library(index(remote), bodies) };
  const result = await resolveReferences(update);
  assert.equal(result.source, 'cache', result.diagnostic);
  assert.equal(await readFile(extra, 'utf8'), 'untouched');
  assert.equal(sha256(await readFile(path.join(home, indexName))), first.indexSha256);
  await rm(home, { recursive: true });
  await symlink(root, home, process.platform === 'win32' ? 'junction' : 'dir');
  const redirected = await resolveReferences(update);
  assert.equal(redirected.source, 'bundled');
  assert.match(redirected.diagnostic, /路径无效/);
  assert.deepEqual(JSON.parse(await readFile(path.join(root, indexName))).documents, docs);
});

test('an existing versioned cache migrates offline to one directory', async t => {
  const { docs, index, texts, offline } = await corpus(t);
  const home = process.env.HARMONYOS_CHANGELOG_CACHE_DIR;
  for (const kit of ['previous', 'latest']) {
    const bytes = JSON.stringify(index([{ ...docs[0], kit }, docs[1]]));
    const hash = sha256(bytes);
    const dir = path.join(home, hash);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, indexName), bytes);
    for (const [i, doc] of docs.entries()) await writeFile(path.join(dir, doc.path), texts[i]);
    await writeFile(path.join(dir, '.use-01234567-89ab-cdef-0123-456789abcdef'), '');
    await writeFile(path.join(home, 'current'), hash);
  }
  const refs = await resolveReferences(offline);
  assert.equal(refs.source, 'cache', refs.diagnostic);
  assert.equal(refs.root, await realpath(home));
  assert.deepEqual((await readdir(home)).sort(), [indexName, ...docs.map(doc => doc.path)].sort());
  assert.equal(JSON.parse(await readFile(path.join(home, indexName))).documents[0].kit, 'latest');
});

// Two independent entries keep the tests small while exercising mixed-source publication.
async function corpus(t) {
  const dir = await workspace(t);
  const root = path.join(dir, 'bundled');
  await mkdir(root);
  const local = [example, bundled.documents.find(doc => doc.changeId === '174')];
  const texts = await Promise.all(local.map(doc => readFile(path.join(bundledRoot, doc.path), 'utf8')));
  const versions = ['2025-01-01T00:00:00Z', '2025-02-01T08:00:00+08:00', '2025-03-01T00:00:00Z'];
  const docs = local.map(doc => ({ ...doc, mdUpdatedAt: versions[1] }));
  const index = documents => ({ schemaVersion: 2, documents });
  await writeFile(path.join(root, indexName), JSON.stringify(index(docs)));
  for (const [i, doc] of docs.entries()) await writeFile(path.join(root, doc.path), texts[i]);
  const bodies = {};
  const remote = docs.map((doc, i) => {
    const text = texts[i] + '\n补充说明\n';
    bodies[doc.title] = text;
    return { ...doc, mdUpdatedAt: versions[2*i], sha256: sha256(text) };
  });
  return { root, docs, remote, index, bodies, texts, offline: { root, offline: true,
    call: () => assert.fail('offline must not contact MCP') } };
}

test('remote wins regardless of time, offline updates the same directory by timestamp across projects', async t => {
  const { root, docs, remote, index, bodies, texts, offline } = await corpus(t);
  const online = { root, ...library(index(remote), bodies) };
  const [a, b] = await Promise.all([resolveReferences(online), resolveReferences(online)]);
  assert.equal(a.source, 'knowledge', a.diagnostic);
  assert.equal(a.root, b.root);
  assert.deepEqual(a, b);
  assert.equal(online.queries.filter(q => q !== indexTitle).length, 2);
  const mixed = await resolveReferences(offline);
  assert.equal(mixed.source, 'cache', mixed.diagnostic);
  assert.equal(mixed.root, a.root);
  assert.equal(await readFile(path.join(mixed.root, docs[0].path), 'utf8'), texts[0]);
  assert.equal(await readFile(path.join(mixed.root, docs[1].path), 'utf8'), texts[1] + '\n补充说明\n');
  assert.deepEqual(JSON.parse(await readFile(path.join(mixed.root, indexName))).documents, [docs[0], remote[1]]);
  assert.deepEqual((await readdir(mixed.root)).sort(), [indexName, ...docs.map(doc => doc.path)].sort());
  const metadata = { ...remote[1], kit: 'renamed' };
  const next = { root, ...library(index([docs[0], metadata])) };
  const refs = await resolveReferences(next);
  assert.equal(refs.source, 'knowledge', refs.diagnostic);
  assert.deepEqual(next.queries, [indexTitle]);
  assert.equal(refs.root, mixed.root);
});

test('a failed body download preserves the complete previous cache and removes staging files', async t => {
  const { root, docs, remote, index, bodies, texts } = await corpus(t);
  const first = await resolveReferences({ root, ...library(index(docs)) });
  const result = await resolveReferences({ root, ...library(index(remote), { [example.title]: bodies[example.title] }) });
  assert.equal(result.source, 'cache', result.diagnostic);
  assert.equal(result.indexSha256, first.indexSha256);
  for (const [i, doc] of docs.entries()) assert.equal(await readFile(path.join(first.root, doc.path), 'utf8'), texts[i]);
  assert.deepEqual((await readdir(path.dirname(first.root))).sort(), ['bundled', 'cache']);
});

test('failed update retains valid cache, equal or missing dates do not imply newer content', async t => {
  const { root, docs, remote, index, bodies, texts, offline } = await corpus(t);
  remote[0].mdUpdatedAt = '2025-02-01T00:00:00Z';
  delete remote[1].mdUpdatedAt;
  const refs = await resolveReferences({ root, ...library(index(remote), bodies) });
  assert.equal(refs.source, 'knowledge', refs.diagnostic);
  const fallback = await resolveReferences({ root, ...library(index([{ ...remote[0], sha256: '0'.repeat(64) }, remote[1]])) });
  assert.match(fallback.diagnostic, /^KNOWLEDGE_UPDATE_INCOMPLETE/);
  assert.equal(fallback.indexSha256, refs.indexSha256);
  const merged = await resolveReferences(offline);
  assert.match(merged.diagnostic, /冲突/);
  for (const [i, doc] of docs.entries()) assert.equal(await readFile(path.join(merged.root, doc.path), 'utf8'), texts[i]);
  await writeFile(path.join(fallback.root, docs[0].path), '');
  const clean = await resolveReferences(offline);
  assert.equal(clean.source, 'bundled');
  assert.match(clean.diagnostic, /损坏/);
});

test('only confirmed deletions are applied, and offline usage does not resurrect removed articles', async t => {
  const { root, docs, index, offline } = await corpus(t);
  const target = index([docs[1]]);
  const before = await resolveReferences({ root, ...library(index(docs)) });
  assert.equal((await resolveReferences({ root, ...library(target) })).source, 'cache');
  await access(path.join(before.root, docs[0].path));
  target.deletedEntryKeys = [docs[0].entryKey];
  const refs = await resolveReferences({ root, ...library(target) });
  assert.equal(refs.source, 'knowledge', refs.diagnostic);
  await assert.rejects(access(path.join(refs.root, docs[0].path)), { code: 'ENOENT' });
  assert.equal((await resolveReferences(offline)).root, refs.root);
  for (const date of ['2025-02-30T12:00:00Z', '2025-02-12', null]) {
    const bad = index([{ ...docs[0], mdUpdatedAt: date }, docs[1]]);
    const result = await resolveReferences({ root, ...library(bad) });
    assert.equal(result.source, 'cache');
    assert.equal(result.root, refs.root);
  }
});
