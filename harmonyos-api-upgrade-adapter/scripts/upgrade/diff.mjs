#!/usr/bin/env node
import { shareable } from '../shared/io/sensitive.mjs';
import { randomUUID } from 'node:crypto';
import { link, lstat, readFile, readdir, realpath, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, requireString } from '../shared/format/args.mjs';
import { portableRelative, resolveInside, sha256 } from '../shared/io/fs-utils.mjs';
import { assertBatchDirectory, ensureBatchDirectory } from '../shared/platform/artifact-layout.mjs';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { resolveProjectRoot } from '../shared/platform/project-root.mjs';
import { readTask } from '../shared/platform/task-context.mjs';
import { parseJson5 } from '../shared/format/json5.mjs';
import { unifiedDiff } from './unified-diff.mjs';

const usage = 'profile --project <工程>  仅查看产品与SDK版本\ncapture --task <taskFile> --project <工程> [--project-key <工程键>] [--root <源码根>] --file <文件> [--file <文件>...]\n'
  + 'render --task <taskFile> --project <工程> [--project-key <工程键>] [--root <源码根>]';

async function optional(operation) {
  try { return await operation(); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

async function physicalParent(directory) {
  const actual = await optional(() => realpath(directory));
  if (actual !== null) return actual;
  const parent = path.dirname(directory);
  return parent === directory ? directory : path.join(await physicalParent(parent), path.basename(directory));
}

async function sourceFile(root, input) {
  const file = path.resolve(root, input);
  const parent = await physicalParent(path.dirname(file));
  const basename = path.basename(file);
  // Use the canonical parent for directory aliases. Inspect the entry without following file links.
  const canonical = resolveInside(root, path.join(parent, basename));
  const info = await optional(() => lstat(canonical));
  if (info === null) return { name: portableRelative(root, canonical), bytes: null };
  if (!info.isFile()) throw new Error(`差异输入须为普通文件：${input}`);
  const physical = resolveInside(root, await realpath(canonical));
  // A file at a differently cased path may still resolve on case-insensitive volumes.
  const actualName = path.basename(physical);
  if (actualName !== basename && actualName.toLowerCase() === basename.toLowerCase())
    return { name: portableRelative(root, canonical), bytes: null };
  return { name: portableRelative(root, physical), bytes: await readFile(physical) };
}

async function publish(file, bytes) {
  const staged = path.join(path.dirname(file), `.${randomUUID()}.tmp`);
  await writeFile(staged, bytes, { flag: 'wx' });
  try { await link(staged, file); return true; }
  catch (error) { if (error.code !== 'EEXIST') throw error; return false; }
  finally { await unlink(staged); }
}

async function assertSourceRoot(directory, root, create = false) {
  const file = path.join(directory, 'source-root.json');
  if (create) await publish(file, JSON.stringify(root));
  if (!(await lstat(file)).isFile()) throw new Error('差异基线的源码根记录须为普通文件');
  const saved = JSON.parse(await readFile(file, 'utf8'));
  if (typeof saved !== 'string' || !samePath(saved, root)) throw new Error('当前源码根与差异基线不一致');
}

async function capture(layout, root, directory, inputs) {
  await ensureBatchDirectory(layout, directory);
  await assertSourceRoot(directory, root, true);
  const files = [];
  for (const input of inputs) {
    const { name, bytes } = await sourceFile(root, input);
    if (name === '') throw new Error('必须提供具体源码或配置文件');
    const file = path.join(directory, `${sha256(name)}.json`);
    const saved = await publish(file, JSON.stringify({ name, before: bytes?.toString('base64') ?? null }));
    files.push({ path: name, status: saved ? 'CAPTURED' : 'PRESERVED' });
  }
  return { files };
}

async function render(layout, root, directory, delivery) {
  const entries = await optional(() => readdir(directory));
  if (entries === null) return { status: 'NO_BASELINE', diffPath: null, files: [] };
  await assertBatchDirectory(layout, directory);
  const snapshots = entries.filter(name => /^[0-9a-f]{64}\.json$/.test(name));
  if (!snapshots.length) return { status: 'NO_BASELINE', diffPath: null, files: [] };
  await assertSourceRoot(directory, root);
  const changes = [];
  for (const entry of snapshots) {
    const snapshot = path.join(directory, entry);
    if (!(await lstat(snapshot)).isFile()) throw new Error(`差异基线须为普通文件：${entry}`);
    const { name, before } = JSON.parse(await readFile(snapshot, 'utf8'));
    if (typeof name !== 'string' || `${sha256(name)}.json` !== entry
      || (before !== null && typeof before !== 'string')) throw new Error(`差异基线无效：${entry}`);
    const original = before === null ? null : Buffer.from(before, 'base64');
    const { bytes: current } = await sourceFile(root, name);
    if (original === current || (original && current && original.equals(current))) continue;
    changes.push({ path: name, kind: original === null ? 'added' : current === null ? 'deleted' : 'modified',
      patch: unifiedDiff(name, original, current) });
  }
  if (!changes.length) return { status: 'NO_CHANGES', diffPath: null, files: [] };
  changes.sort((left, right) => left.path.localeCompare(right.path, 'en'));
  const patch = Buffer.from(shareable(Buffer.concat(changes.map(item => item.patch)).toString('utf8')));
  await ensureBatchDirectory(layout, delivery);
  for (let revision = 1; ; revision++) {
    const diffPath = path.join(delivery, revision === 1 ? 'upgrade-changes.diff' : `upgrade-changes-${revision}.diff`);
    const saved = await publish(diffPath, patch);
    if (saved || (await lstat(diffPath)).isFile() && (await readFile(diffPath)).equals(patch))
      return { status: 'READY', diffPath, files: changes.map(({ path, kind }) => ({ path, kind })) };
  }
}

export async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || ['help', '-h', '--help'].includes(command)) return { usage };
  if (command==='profile') {
    const project=path.resolve(requireString(parseArgs(rest),'project'));
    const {app}=parseJson5(await readFile(path.join(project,'build-profile.json5'),'utf8'));
    return {products:app.products.map(({name,targetSdkVersion,compatibleSdkVersion,compileSdkVersion})=>
      ({name,targetSdkVersion,compatibleSdkVersion,compileSdkVersion}))};
  }
  if (!['capture', 'render'].includes(command)) throw new Error(usage);
  const args = parseArgs(rest);
  const task = await readTask(requireString(args, 'task'));
  const project = await realpath(await resolveProjectRoot(path.resolve(requireString(args, 'project'))));
  const projectKey = args['project-key'] === undefined ? null : requireString(args, 'project-key');
  const matches = task.participants.filter(item => item.mode === 'upgrade' && samePath(item.physicalRoot, project)
    && (projectKey === null || item.projectKey === projectKey));
  if (matches.length !== 1) throw new Error('无法唯一识别已登记的 API 升级工程');
  const root = args.root === undefined ? project : await realpath(path.resolve(requireString(args, 'root')));
  resolveInside(root, project);
  const layout = { scanDirectory: task.taskDirectory };
  const delivery = resolveInside(task.taskDirectory, path.join('upgrade', matches[0].projectKey));
  const directory = resolveInside(task.taskDirectory, path.join('.internal', 'upgrade', matches[0].projectKey, 'diff-baseline'));
  if (command === 'render') return render(layout, root, directory, delivery);
  const inputs = [args.file].flat();
  if (inputs.some(file => typeof file !== 'string' || !file)) throw new Error('capture 至少需要一个 --file');
  return capture(layout, root, directory, inputs);
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2))
  .then(result => console.log(JSON.stringify({ ok: true, result }, null, 2)))
  .catch(error => { console.error(error.message); process.exitCode = 1; });
