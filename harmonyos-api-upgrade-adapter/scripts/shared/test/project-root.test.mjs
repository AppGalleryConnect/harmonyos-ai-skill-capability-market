import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveProjectRoot } from '../platform/project-root.mjs';
import { initTask } from '../platform/task-context.mjs';
import { loadProject } from '../../scanner/core/project.mjs';
import { normalizeCodeLocation } from '../../scanner/core/scan-runner.mjs';
import { createSource } from '../../runtime/contracts.mjs';
import { tracePage, tracePages } from '../../runtime/page-trace.mjs';
import { runtimeLocations } from '../../runtime/source-location.mjs';

async function gradleRoot(t, settings = 'settings.gradle.kts') {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'Gradle 工程-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, settings), '');
  return root;
}

async function addHost(root, name) {
  const host = path.join(root, name);
  const moduleRoot = path.join(host, 'features', 'nested');
  const main = path.join(moduleRoot, 'src', 'main');
  await mkdir(main, { recursive: true });
  await writeFile(path.join(host, 'build-profile.json5'), JSON.stringify({
    app: { products: [{ name: 'default' }] },
    modules: [{ name: 'entry', srcPath: path.relative(host, moduleRoot) }]
  }));
  await writeFile(path.join(main, 'module.json5'), '{module:{name:"entry",type:"entry"}}');
  return host;
}

test('Gradle 根只接受直接子目录中的应用宿主，任务登记与显式宿主一致', async t => {
  const root = await gradleRoot(t, 'settings.gradle');
  const library = path.join(root, 'library');
  await addHost(library, 'nestedApp');
  await writeFile(path.join(library, 'build-profile.json5'), '{apiType:"stageMode"}');
  await assert.rejects(resolveProjectRoot(root), { code: 'PROJECT_HOST_NOT_FOUND' });
  const host = await addHost(root, 'harmonyApp');
  assert.equal(await resolveProjectRoot(root), host);
  const task = await initTask(root, { projects: [root, host] });
  assert.deepEqual(task.participants.map(item => item.projectRoot), [host]);
});

test('Gradle 根下物理宿主不同仍需明确选择，允许直接指定宿主', async t => {
  const root = await gradleRoot(t);
  const first = await addHost(root, 'appA');
  const second = await addHost(root, 'appB');
  await assert.rejects(resolveProjectRoot(root), {
    code: 'PROJECT_HOST_AMBIGUOUS', details: { projectPath: root, candidates: [first, second] }
  });
  assert.equal(await resolveProjectRoot(second), second);
});

test('Gradle 根下同一宿主的目录别名只计一次，优先使用真实目录名', async t => {
  const root = await gradleRoot(t);
  const host = await addHost(root, 'harmonyApp');
  for (const name of ['alias', 'otherAlias']) {
    await symlink(host, path.join(root, name), process.platform === 'win32' ? 'junction' : 'dir');
  }
  assert.equal(await resolveProjectRoot(root), host);
  const second = await addHost(root, 'secondApp');
  await assert.rejects(resolveProjectRoot(root), {
    code: 'PROJECT_HOST_AMBIGUOUS', details: { projectPath: root, candidates: [host, second] }
  });
});

test('Gradle 根扫描得到的 ArkTS 模块位置能用于源码定位、单页和批量追踪', async t => {
  const root = await gradleRoot(t);
  const host = await addHost(root, 'harmonyApp');
  const page = path.join(host, 'features', 'nested', 'src', 'main', 'Page.ets');
  await writeFile(page, '@Entry\n@Component\nstruct Page { build() { Button("OK") } }');
  const project = await loadProject(root, 'default');
  assert.deepEqual(project.sourceFiles, [page]);
  const location = normalizeCodeLocation(project, project.sourceFiles[0] + ':3');
  assert.equal(location, 'entry/src/main/Page.ets:3');

  const locate = await runtimeLocations(root);
  assert.equal((await locate({ location })).absolutePath, page);
  const single = await tracePage(root, location);
  assert.equal(single.anchor.projectRelative, 'features/nested/src/main/Page.ets');
  assert.deepEqual(single, await tracePage(host, location));
  const source = createSource(Buffer.from('Code Location,Rule ID\r\n' + location + ',A\r\n'), 'app', 'all');
  const batch = await tracePages(root, [source]);
  assert.equal(batch.projectRoot, host);
  assert.deepEqual(batch.entries[0].facts, single);
});
