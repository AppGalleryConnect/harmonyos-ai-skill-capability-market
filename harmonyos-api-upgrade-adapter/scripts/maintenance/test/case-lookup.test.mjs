import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readLocalCases, skillRoot } from '../../cases/library.mjs';
import { lookupCase, lookupCases } from '../../cases/lookup.mjs';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { initTask } from '../../shared/platform/task-context.mjs';

const prefix = 'kms-rag/harmonyos-api-adapter/';
const query = 'Image组件的borderRadius接口支持动态修改';
const title = query;
const identifier = `${prefix}case-252#0`;
const other = `${prefix}case-ch2025092048488#0`;
const nonCases = ['252#0', 'ch2025092048488#0', 'changelogs-index.md#0', 'analysis#0',
  'case-252/252.md#1', 'old-case-252#0', 'case-#0'].map(name => prefix + name);
const official = 'alliance/document/cn/harmonyos-guides/example';
const caseDirectory = path.join('references', 'upgrade', 'examples');
const caseFile = path.join(caseDirectory, '252.md');
const content = await readFile(path.join(skillRoot, caseFile), 'utf8');
const withTitle = name => content.replace(`title: ${JSON.stringify(title)}`, `title: ${JSON.stringify(name)}`);
const similar = withTitle(`${title}。`);
const knowledgeTitle = `案例：${query}`;
const knowledgeContent = content;
const knowledgeDoc = { name: identifier, title: knowledgeTitle, content: knowledgeContent };
const duplicate = { name: other, title: knowledgeTitle, content: knowledgeContent };

function fakeMcp({ hits = [identifier], documents = [] } = {}) {
  const requests = [];
  return { requests, call: async (operation, args) => {
    requests.push([operation, args]);
    return operation === 'search' ? hits.map(parent => ({ parent })) : documents;
  } };
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'upgrade-case-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test.beforeEach(async t => {
  const env = { HARMONYOS_CASE_CACHE_DIR: path.join(await fixture(t), '用户缓存 #'), HARMONYOS_KNOWLEDGE_OFFLINE: '0' };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
});

test('looks up a knowledge-only case without a local index or case directory', async t => {
  const root = await fixture(t);
  const cloudQuery = `${query}（补充案例）`;
  const cloudTitle = `案例：${cloudQuery}`;
  const cloudIdentifier = `${prefix}upgrade-cases/case-999.md#0`;
  const cloudContent = withTitle(cloudQuery);
  const mcp = fakeMcp({ hits: [official, ...nonCases, other, cloudIdentifier, cloudIdentifier], documents: [
    { name: cloudIdentifier, title: cloudTitle, content: cloudContent },
    { name: other, title: cloudQuery, content: `# ${cloudQuery}\n\n**变更原因**\n官方正文` },
  ] });
  const response = await lookupCase(cloudQuery, { root, call: mcp.call });
  assert.equal(response.status, 0);
  assert.equal(response.title, cloudTitle);
  assert.equal(response.identifier, cloudIdentifier);
  assert.deepEqual(mcp.requests, [
    ['search', ['--query', cloudQuery, '--scene-name', 'harmonyos-api-adapter']], ['get', [other, cloudIdentifier]],
  ]);
});

test('case lookup matches document metadata and preserves the Markdown body', async () => {
  for (const body of ['正文', '# 其他标题\n\n内容', '- 案例说明\n\n' + withTitle('其他变更'), knowledgeContent + '\n\n']) {
    const result = await lookupCase(query, fakeMcp({ documents: [{ ...knowledgeDoc, content: '\uFEFF' + body }] }));
    assert.equal(result.status, 0);
    assert.equal(result.content, body);
  }
});

test('a mixed search without a case filename falls back without requesting any full text', async () => {
  const mcp = fakeMcp({ hits: [official, ...nonCases] });
  const response = await lookupCase(query, mcp);
  assert.equal(response.status, 5);
  assert.equal(response.knowledge.code, 'NO_CASE_CANDIDATES');
  assert.deepEqual(mcp.requests, [['search', ['--query', query, '--scene-name', 'harmonyos-api-adapter']]]);
});

test('keeps the original case identifier at any depth under the exact scene prefix', async () => {
  const key = 'Case-252%2FExample#7';
  for (const directory of ['', 'harmonyos-api-adapter/', 'a/b/c/']) {
    const original = prefix + directory + key;
    const mcp = fakeMcp({
      hits: [official, 'kms-rag/another-scene/harmonyos-api-adapter/' + key,
        'kms-rag/harmonyos-api-adapter-other/' + key, original, original, other],
      documents: [{ name: other, content }, { name: original, title: knowledgeTitle, content: knowledgeContent }],
    });
    const response = await lookupCase(query, mcp);
    assert.deepEqual(mcp.requests, [
      ['search', ['--query', query, '--scene-name', 'harmonyos-api-adapter']],
      ['get', [original, other]],
    ]);
    assert.equal(response.status, 0);
    assert.equal(response.identifier, original);
    assert.equal(response.title, knowledgeTitle);
  }
});

test('keeps directories and fragments distinct and rejects duplicate responses', async () => {
  for (const second of [prefix + 'case-252#1', prefix + 'harmonyos-api-adapter/case-252#0']) {
    const distinct = fakeMcp({ hits: [identifier, second], documents: [
      knowledgeDoc, { name: second, title: knowledgeTitle, content: knowledgeContent },
    ] });
    const ambiguous = await lookupCase(query, distinct);
    assert.equal(ambiguous.knowledge.code, 'AMBIGUOUS_CASE');
  }
  const repeated = fakeMcp({ documents: [knowledgeDoc, knowledgeDoc] });
  const invalid = await lookupCase(query, repeated);
  assert.equal(invalid.knowledge.code, 'KNOWLEDGE_ERROR');
  assert.equal(invalid.identifier, undefined);
  assert.equal(invalid.status, 5);
});

test('only accepts the exact prefixed document title, even when all hits share the same scene', async t => {
  const root = await fixture(t);
  await mkdir(path.join(root, caseDirectory), { recursive: true });
  for (const heading of [
    title, `252-${query}`, `案例:${query}`, `案例： ${query}`, `${knowledgeTitle}。`,
    `${knowledgeTitle} `, knowledgeTitle.toLowerCase(), `官方变更\n# ${knowledgeTitle}`,
  ]) {
    const candidate = { name: identifier, title: heading, content: '# ' + knowledgeTitle + '\n\n' + content };
    const mcp = fakeMcp({ documents: [candidate] });
    const result = await lookupCase(query, { root, call: mcp.call });
    assert.equal(result.status, 3, heading);
    assert.equal(result.code, 'NO_EXACT_CASE', heading);
  }
  const legacy = `# ${knowledgeTitle}\n\n## 来源与版本\n\n身份：252。\n\n`
    + content.slice(content.indexOf('## 旧新行为')) + '\n[官方章节](../../changelogs/252.md)\n';
  const linked = legacy.replace(/\r?\n/g, '\r\n');
  const mcp = fakeMcp({ hits: [other, identifier], documents: [
    { name: other, content: '# 案例：其他变更\n\n摘要' },
    { ...knowledgeDoc, content: linked },
  ] });
  const response = await lookupCase(query, { root, call: mcp.call });
  assert.equal(response.status, 0);
  assert.equal(response.title, knowledgeTitle);
  assert.equal(response.identifier, identifier);
  assert.ok(response.content.includes('skill:references/changelogs/252.md'));
});

test('rejects malformed inputs, IDs and case titles with ID prefixes before contacting MCP', async () => {
  const mcp = fakeMcp();
  for (const input of [
    '', undefined, '252', `252-${query}`, 'section126372211', 'CH2025092048488', `${query} `, `${query}\n变更`,
    'SD2025020721030', 'sd2025020721034', 'SD2025020721030-集成自定义界面扫码应用适配窗口子系统属性变更',
    knowledgeTitle, `案例:${query}`,
  ]) {
    const response = await lookupCase(input, mcp);
    assert.equal(response.status, 2, input);
    assert.equal(response.code, 'INVALID_QUERY', input);
  }
  assert.deepEqual(mcp.requests, []);
});

test('falls back by local metadata for a miss, ambiguity, incomplete response or network error', async t => {
  const root = await fixture(t);
  await mkdir(path.join(root, caseDirectory), { recursive: true });
  await writeFile(path.join(root, caseFile), content);
  const samples = [
    [3, fakeMcp({ hits: [official] }).call],
    [3, fakeMcp({ documents: [{ name: identifier, content }] }).call],
    [4, fakeMcp({ hits: [identifier, other], documents: [knowledgeDoc, duplicate] }).call],
    [1, fakeMcp({ documents: [{ name: other, content }] }).call],
    [1, fakeMcp({ documents: [{ ...knowledgeDoc, content: '' }] }).call],
    [1, fakeMcp({ documents: [{ ...knowledgeDoc, content: '\uFEFF' }] }).call],
    [1, fakeMcp().call],
    [1, async () => { throw new Error('timeout'); }],
  ];
  for (const [status, call] of samples) {
    const response = await lookupCase(query, { root, call });
    assert.equal(response.status, 5);
    assert.equal(response.knowledge.status, status);
    assert.equal(response.title, title);
    assert.equal(response.path, 'references/upgrade/examples/252.md');
    assert.equal(response.content, content);
    assert.equal(response.identifier, undefined);
  }
});

test('matches only the exact local title when an ID-prefixed case is present', async t => {
  const root = await fixture(t);
  const directory = path.join(root, caseDirectory);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'old.md'), content.replace(title, `252-${title}`));
  const { call } = fakeMcp({ hits: [] });

  const miss = await lookupCase(query, { root, call });
  assert.equal(miss.local?.code, 'NO_EXACT_LOCAL_CASE');
  await assert.rejects(readLocalCases(root), /本地案例缺少有效的变更完整名称/);

  await writeFile(path.join(root, caseFile), content);
  const match = await lookupCase(query, { root, call });
  assert.equal(match.status, 5);
  assert.equal(match.path, 'references/upgrade/examples/252.md');
});

test('distinguishes an unavailable local library, nonmatching titles and duplicate cases', async t => {
  const root = await fixture(t);
  const miss = fakeMcp({ hits: [] });
  const unavailable = await lookupCase(query, { root, call: miss.call });
  assert.equal(unavailable.status, 1);
  assert.equal(unavailable.knowledge.status, 3);
  assert.equal(unavailable.content, undefined);

  await mkdir(path.join(root, caseDirectory), { recursive: true });
  await writeFile(path.join(root, caseFile), similar);
  for (const input of [query, 'borderRadius', query.toLowerCase()]) {
    const approximate = fakeMcp({ documents: [{ name: identifier, content: similar }] });
    assert.equal((await lookupCase(input, { root, call: approximate.call })).status, 3);
    assert.equal(approximate.requests[0][1][1], input);
  }
  const ambiguous = fakeMcp({ hits: [identifier, other], documents: [knowledgeDoc, duplicate] });
  assert.equal((await lookupCase(query, { root, call: ambiguous.call })).status, 4);
  await writeFile(path.join(root, caseFile), content);
  const indexedDirectory = path.join(caseDirectory, 'ArkTS');
  const indexedFile = path.join(indexedDirectory, '252.md');
  const indexPath = path.join(root, path.dirname(caseDirectory), 'upgrade-examples.md');
  const indexLink = `[${query}](examples/ArkTS/252.md)`;
  await writeFile(indexPath, `## 案例索引\r\n\r\n| \`252\` | ${indexLink} | Beta1 | 线索 |\r\n`);
  await mkdir(path.join(root, indexedDirectory));
  await writeFile(path.join(root, indexedFile), similar);
  const staleIndex = await lookupCase(query, { root, call: miss.call });
  assert.equal(staleIndex.status, 5);
  assert.equal(staleIndex.path, 'references/upgrade/examples/252.md');

  await writeFile(path.join(root, indexedFile), content);
  const localMatches = await readLocalCases(root, query);
  assert.equal(localMatches[0].path, 'references/upgrade/examples/ArkTS/252.md');
  const localAmbiguity = await lookupCase(query, { root, call: miss.call });
  assert.equal(localAmbiguity.status, 4);
  assert.equal(localAmbiguity.code, 'AMBIGUOUS_LOCAL_CASE');
  assert.equal(localAmbiguity.content, undefined);
});

test('each lookup refreshes a single user file per exact title across tasks', async t => {
  const root = await fixture(t), { taskFile } = await initTask(root);
  const next = await initTask(root);
  const initial = await readdir(root, { recursive: true });
  const mcp = fakeMcp({ documents: [knowledgeDoc] });
  const options = { root, taskFile, call: mcp.call };
  const first = await lookupCase(query, options);
  const home = await realpath(process.env.HARMONYOS_CASE_CACHE_DIR);
  assert.equal(first.cacheFile, path.join(home, sha256(query) + '.json'));
  assert.equal(first.source, 'knowledge');
  assert.equal((await lookupCase(query, options)).cacheFile, first.cacheFile);
  assert.equal(mcp.requests.length, 4);
  const fresh = await lookupCase(query, { ...options, taskFile: next.taskFile,
    call: fakeMcp({ documents: [{ ...knowledgeDoc, content: '新正文' }] }).call });
  assert.equal(fresh.cacheFile, first.cacheFile);
  const saved = JSON.parse(await readFile(first.cacheFile, 'utf8'));
  assert.equal(saved.content, '新正文');
  assert.equal(saved.identifier, identifier);
  assert.equal(saved.taskId, undefined);
  assert.equal(saved.fetchedAt, new Date(fresh.fetchedAt).toISOString());
  assert.deepEqual(await readdir(home), [path.basename(first.cacheFile)]);
  const otherQuery = query + '。';
  const otherCase = await lookupCase(otherQuery, { ...options,
    call: fakeMcp({ documents: [{ ...knowledgeDoc, title: '案例：' + otherQuery }] }).call });
  assert.notEqual(otherCase.cacheFile, first.cacheFile);
  assert.deepEqual(await readdir(root, { recursive: true }), initial);
});

test('unsuccessful knowledge queries preserve the cached case when its update time is unknown', async t => {
  const root = await fixture(t), { taskFile } = await initTask(root);
  await mkdir(path.join(root, caseDirectory), { recursive: true });
  await writeFile(path.join(root, caseFile), content);
  const live = await lookupCase(query, fakeMcp({ documents: [{ ...knowledgeDoc, content: '云端案例' }] }));
  const saved = await readFile(live.cacheFile, 'utf8');
  for (const [code, call] of [
    ['KNOWLEDGE_ERROR', async () => { throw new Error('timeout'); }],
    ['NO_CASE_CANDIDATES', fakeMcp({ hits: [] }).call],
    ['NO_EXACT_CASE', fakeMcp({ documents: [{ ...knowledgeDoc, title: query }] }).call],
    ['AMBIGUOUS_CASE', fakeMcp({ hits: [identifier, other], documents: [knowledgeDoc, duplicate] }).call],
    ['KNOWLEDGE_ERROR', fakeMcp({ documents: [{ ...knowledgeDoc, content: '' }] }).call],
    ['KNOWLEDGE_ERROR', fakeMcp().call],
  ]) {
    const hit = await lookupCase(query, { taskFile, root, call });
    assert.equal(hit.status, 0);
    assert.equal(hit.source, 'cache');
    assert.equal(hit.knowledge.code, code);
    assert.equal(hit.content, '云端案例');
    assert.equal(hit.fetchedAt, live.fetchedAt);
    assert.equal(hit.cacheFile, live.cacheFile);
    assert.equal(await readFile(hit.cacheFile, 'utf8'), saved);
  }
});

test('misses and local results never populate or overwrite the user cache', async t => {
  const root = await fixture(t), { taskFile } = await initTask(root);
  const cacheDir = path.join(root, 'cache');
  const options = { root, taskFile, cacheDir, call: fakeMcp({ hits: [] }).call };
  await mkdir(path.join(root, caseDirectory), { recursive: true });
  assert.equal((await lookupCase(query, options)).status, 3);
  await writeFile(path.join(root, caseFile), content);
  assert.equal((await lookupCase(query, options)).status, 5);
  await assert.rejects(readdir(cacheDir), { code: 'ENOENT' });
  const online = { ...options, call: fakeMcp({ documents: [knowledgeDoc] }).call };
  const { cacheFile } = await lookupCase(query, online);
  const saved = JSON.parse(await readFile(cacheFile, 'utf8'));
  for (const invalid of ['{', ...[{ title: query }, { query: '其他' }, { source: 'local' }, { content: ' ' },
    { identifier: '' }, { fetchedAt: 'invalid' }].map(fields => JSON.stringify({ ...saved, ...fields }))]) {
    await writeFile(cacheFile, invalid);
    const fallback = await lookupCase(query, options);
    assert.equal(fallback.status, 5);
    assert.equal(fallback.source, 'local');
    assert.equal(fallback.localFile, path.join(root, caseFile));
    assert.equal(fallback.cacheFile, undefined);
    assert.equal(await readFile(cacheFile, 'utf8'), invalid);
  }
  assert.equal((await lookupCase(query, online)).source, 'knowledge');
  assert.equal((await lookupCase(query, options)).source, 'cache');

  const dated = time => content.replace(/^updatedAt: .+$/m, 'updatedAt: ' + JSON.stringify(time));
  const bundled = dated('2026-12-15T00:00:00Z');
  await writeFile(path.join(root, caseFile), bundled);
  for (const [time, expected] of [
    ['2026-12-14T23:59:59Z', 'local'],
    ['2026-12-15T08:00:00+08:00', 'cache'],
    ['2026-12-16T00:00:00Z', 'cache'],
    ['2026-02-30T00:00:00Z', 'cache'],
  ]) {
    const cloud = dated(time) + '\n知识库案例\n';
    const live = await lookupCase(query, { ...options, call: fakeMcp({ documents: [{ ...knowledgeDoc, content: cloud }] }).call });
    assert.equal(live.source, 'knowledge');
    const before = await readFile(cacheFile);
    const fallback = await lookupCase(query, options);
    assert.equal(fallback.source, expected);
    assert.equal(fallback.content, expected === 'local' ? bundled : cloud);
    assert.deepEqual(await readFile(cacheFile), before);
  }
});

test('concurrent refreshes publish a complete file and avoid redirected cache entries', async t => {
  const root = await fixture(t), { taskFile } = await initTask(root);
  const cacheDir = path.join(root, 'cache');
  const results = await Promise.all(['one', 'two'].map(body => lookupCase(query, { root, taskFile, cacheDir,
    call: fakeMcp({ documents: [{ ...knowledgeDoc, content: body }] }).call })));
  const { cacheFile } = results[0];
  assert.equal(results[1].cacheFile, cacheFile);
  assert.ok(['one', 'two'].includes(JSON.parse(await readFile(cacheFile, 'utf8')).content));
  assert.deepEqual(await readdir(cacheDir), [path.basename(cacheFile)]);
  await unlink(cacheFile);
  const target = path.join(root, 'target');
  await mkdir(target);
  await symlink(target, cacheFile, process.platform === 'win32' ? 'junction' : 'dir');
  const live = await lookupCase(query, { cacheDir, call: fakeMcp({ documents: [knowledgeDoc] }).call });
  assert.ok(live.cacheError);
  assert.equal(live.cacheFile, undefined);
  assert.equal(live.content, content);
  assert.equal((await lookupCase(query, { cacheDir, call: fakeMcp({ hits: [] }).call })).source, 'local');
  assert.deepEqual(await readdir(target), []);
});

test('runs from another working directory through a linked Skill installation', async t => {
  const root = await fixture(t);
  const alias = path.join(root, 'installed-skill');
  await symlink(skillRoot, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const cli = path.join(alias, 'scripts', 'cases', 'lookup.mjs');
  const options = { cwd: root, encoding: 'utf8', env: { ...process.env, HARMONYOS_KNOWLEDGE_SERVICE_BASE_URL: 'invalid URL',
    HARMONYOS_CASE_CACHE_DIR: path.join(root, 'cache') } };
  const invalid = spawnSync(process.execPath, [cli, '252'], options);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, '');
  assert.equal(JSON.parse(invalid.stderr).code, 'INVALID_QUERY');
  const fallback = spawnSync(process.execPath, [cli, query], options);
  assert.equal(fallback.status, 5, fallback.stderr);
  assert.equal(JSON.parse(fallback.stdout).path, 'references/upgrade/examples/252.md');
  const { taskFile } = await initTask(root);
  const groups = [
    {groupId:'small',titles:[query],rowCount:1},
    {groupId:'large',titles:[title+'。'],rowCount:30},
    {groupId:'duplicate',titles:[query],rowCount:2},
    {groupId:'done',titles:[query],status:'READY_TO_IMPORT'},
  ];
  const mcp = fakeMcp({hits:[]});
  const batch = await lookupCases(groups,{taskFile,call:mcp.call});
  assert.deepEqual(mcp.requests.map(([,args])=>args[1]),[title+'。',query]);
  assert.deepEqual(batch.results.map(x=>[x.groupId,x.status]),[['large',3],['small',5],['duplicate',5]]);
  assert.equal((await lookupCases([groups[0],groups[0]],{taskFile,call:mcp.call})).status,2);
  const batchFile = path.join(root,'groups.json');
  await writeFile(batchFile,JSON.stringify({ok:true,result:{groups}}));
  const output = path.join(root,'中文 回执','批量.json');
  const run = (...args) => spawnSync(process.execPath,[cli,'--batch',batchFile,'--task',taskFile,...args],options);
  const requested = run('--receipt-output',output);
  assert.equal(requested.status,0,requested.stderr);
  assert.equal(JSON.parse(requested.stdout).queryCount,2);
  assert.deepEqual(await readFile(output), Buffer.from(requested.stdout));
  assert.equal(JSON.parse(requested.stdout).results.find(r=>r.groupId==='small').query,query);
  const conflict = run('--receipt-output',output);
  assert.equal(JSON.parse(conflict.stderr).code,'RECEIPT_WRITE_FAILED');
  assert.deepEqual(await readFile(output), Buffer.from(requested.stdout));
  await writeFile(batchFile,'\ufeff' + JSON.stringify([groups[0]]));
  assert.equal(JSON.parse(run().stdout).results[0].query,query);
  for (const bom of [[0xff,0xfe],[0xfe,0xff],[0xff,0xfe,0,0],[0,0,0xfe,0xff]]) {
    await writeFile(batchFile,Buffer.from(bom));
    const invalid = run();
    assert.equal(invalid.status,1);
    const error = JSON.parse(invalid.stderr);
    assert.equal(error.code,'BATCH_ERROR');
    assert.match(error.reason,/UTF-16.*UTF-32.*--receipt-output/);
  }
  const single = path.join(root,'单组.json');
  const receipt = spawnSync(process.execPath, [cli, query, '--task', taskFile, '--receipt-output', single], options);
  assert.deepEqual(await readFile(single),Buffer.from(receipt.stdout));
  assert.equal(receipt.status, 5, receipt.stderr);
  const response = JSON.parse(receipt.stdout);
  assert.equal(response.cacheFile, undefined);
  assert.equal(await realpath(response.localFile), await realpath(path.join(skillRoot, caseFile)));
  assert.equal(response.content, undefined);
  assert.equal(await readFile(response.localFile, 'utf8'), content);
});
