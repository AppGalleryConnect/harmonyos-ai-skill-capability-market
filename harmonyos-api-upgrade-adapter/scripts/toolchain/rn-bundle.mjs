import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { detectRnohProject, rnBusinessSources } from '../scanner/rnoh/rnoh.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { normalizeComparablePath, relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { zipEntries } from '../shared/format/zip.mjs';

const SKIP = new Set(['node_modules', 'oh_modules', 'build', '.hvigor', '.git', '.idea', '.cxx']);
// Common RNOH bundle outputs: bundle.harmony.js, *.harmony.bundle, hermes_bundle.hbc, split bundles under rawfile/bundle/.
const BUNDLE = /(?:\.bundle|\.jsbundle|\.hbc|\.harmony\.js|bundle[^/]*\.js)$/i;
const slash = file => file.split(path.sep).join('/');

async function rawfileBundles(root) {
  const found = [];
  const visit = async (directory, depth, inRawfile) => {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return; throw error; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (inRawfile) await visit(file, depth + 1, true);
        else if (depth < 8 && !SKIP.has(entry.name)) await visit(file, depth + 1, /\/src\/[^/]+\/resources\/rawfile$/.test(slash(file)));
      } else if (inRawfile && entry.isFile() && BUNDLE.test(entry.name)) found.push(file);
    }
  };
  await visit(root, 0, false);
  return found;
}

/**
 * Hvigor packages whatever bundle already sits in rawfile; it never compiles RN business JS.
 * Record rawfile candidates and whether business JS or JS patches changed after them.
 * Returns null for non-RNOH projects. Comparison uses modification time, so the result is a prompt, not proof.
 */
export async function inspectRnBundle(projectRoot) {
  const detected = await detectRnohProject({ root: projectRoot, modules: [] });
  if (!detected) return null;
  const relative = file => slash(path.relative(projectRoot, file));
  const bundles = [];
  for (const file of await rawfileBundles(projectRoot)) {
    const info = await stat(file);
    bundles.push({ path: relative(file), bytes: info.size, modifiedAt: info.mtime.toISOString(), mtimeMs: info.mtimeMs,
      sha256: sha256(await readFile(file)) });
  }
  const result = { status: null, basis: 'MTIME', jsRoot: detected.js ? relative(detected.js.root) || '.' : null, bundles, message: '' };
  if (!bundles.length) {
    return { ...result, status: 'MISSING',
      message: '工程 rawfile 中未找到 RN bundle，业务 JS 修改缺少本次打包证据' };
  }
  if (!detected.js) {
    for (const item of bundles) delete item.mtimeMs;
    return { ...result, status: 'JS_PROJECT_NOT_FOUND', message: '未找到 RN JS 工程，无法判断 bundle 是否由当前业务 JS 生成' };
  }
  const sources = await rnBusinessSources(detected.js.root, projectRoot);
  try {
    for (const entry of await readdir(path.join(detected.js.root, 'patches'), { withFileTypes: true }))
      if (entry.isFile() && entry.name.endsWith('.patch')) sources.push(path.join(detected.js.root, 'patches', entry.name));
  } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error; }
  const times = [];
  for (const file of sources) times.push({ file, mtimeMs: (await stat(file)).mtimeMs });
  times.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const item of bundles) { item.newerSourceCount = times.filter(source => source.mtimeMs > item.mtimeMs).length; delete item.mtimeMs; }
  const stale = bundles.filter(item => item.newerSourceCount > 0);
  const oldest = Math.min(...bundles.map(item => Date.parse(item.modifiedAt)));
  result.sourceCount = times.length;
  result.newerSources = times.filter(source => source.mtimeMs > oldest).slice(0, 10)
    .map(source => ({ path: slash(path.relative(detected.js.root, source.file)), modifiedAt: new Date(source.mtimeMs).toISOString() }));
  result.status = !stale.length ? 'FRESH' : stale.length === bundles.length ? 'STALE' : 'PARTIALLY_STALE';
  result.message = result.status === 'FRESH' ? 'rawfile 中的 RN bundle 均晚于业务 JS 与 patches 的最后修改时间'
    : `${stale.length}/${bundles.length} 个 RN bundle 早于业务 JS 或 patches 的最后修改时间；Hvigor 不编译业务 JS，须重新生成 bundle 后再构建，否则 JS 修改未进入本次产物`;
  return result;
}

export async function bundleState(file, optional = false) {
  try {
    const info = await stat(file);
    if (!info.isFile() || !optional && !info.size) throw new Error(`打包输出为空或不是文件：${file}`);
    return { sha256: sha256(await readFile(file)), modifiedAt: info.mtimeMs, changedAt: info.ctimeMs };
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function physicalOutput(file) {
  try { return await realpath(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(file);
    if (parent === file) throw error;
    return path.join(await physicalOutput(parent), path.basename(file));
  }
}

export async function prepareRnBundle(config, project, artifactFiles, inputBasis) {
  const absolute = value => typeof value === 'string' && path.isAbsolute(value) && !/[\0\r\n]/.test(value);
  if (!config || !absolute(config.jsRoot) || !absolute(config.command) ||
    !Array.isArray(config.args) || !config.args.length || config.args.some(arg => typeof arg !== 'string' || /[\0\r\n]/.test(arg)) ||
    !Array.isArray(config.outputs) || !config.outputs.length || !Array.isArray(artifactFiles) ||
    !artifactFiles.length || !artifactFiles.every(absolute) || !inputBasis) {
    throw new Error('RN 打包需要 JS 根目录、项目命令及参数、输出映射和 --inputs/--artifacts');
  }
  const cwd = await realpath(config.jsRoot);
  const manifest = await realpath(path.join(cwd, 'package.json'));
  const files = inputBasis.files.filter(item => relativePathInside(cwd, item.file));
  if (!files.some(item => samePath(item.file, manifest))) throw new Error('RN 构建输入缺少 JS 工程 package.json');
  const artifacts = await Promise.all(artifactFiles.map(physicalOutput));
  const seen = new Set();
  const outputs = [];
  for (const item of config.outputs) {
    if (!absolute(item?.file) || !absolute(item.hap) || path.extname(item.hap).toLowerCase() !== '.hap')
      throw new Error('RN 打包输出必须映射到 --artifacts 中的明确 HAP');
    const [file, hap] = await Promise.all([item.file, item.hap].map(physicalOutput));
    if (!artifacts.some(artifact => samePath(artifact, hap))) throw new Error('RN 打包输出必须映射到 --artifacts 中的明确 HAP');
    const relative = relativePathInside(project, file);
    const entry = relative?.match(/(?:^|\/)src\/[^/]+\/(resources\/rawfile\/.+)$/)?.[1];
    if (!entry || !BUNDLE.test(entry) || seen.has(normalizeComparablePath(file)) ||
      outputs.some(output => samePath(output.hap, hap) && output.entry === entry)) throw new Error(`RN bundle 输出路径无效或重复：${file}`);
    seen.add(normalizeComparablePath(file));
    outputs.push({ file, hap, entry });
  }
  return { cwd, command: config.command, args: config.args, outputs, inputs: files.map(item => item.file) };
}

export async function snapshotRnBundles(project, outputs, optional = false) {
  return Promise.all(outputs.map(async ({ file }) => {
    const state = await bundleState(file, optional);
    const current = await physicalOutput(file);
    if (!samePath(current, file) || !relativePathInside(project, current)) throw new Error(`RN bundle 输出物理路径已变化或越出工程：${file}`);
    return state;
  }));
}

export async function verifyPackagedRnBundles(outputs, produced, artifacts) {
  const packaged = [];
  for (const artifact of artifacts) {
    const matching = outputs.flatMap((output, index) => samePath(output.hap, artifact.file) ? [{ ...output, ...produced[index] }] : []);
    if (!matching.length) continue;
    const bytes = await readFile(artifact.file);
    if (sha256(bytes) !== artifact.hash) throw new Error(`HAP 已变化：${artifact.file}`);
    const entries = zipEntries(bytes, name => matching.some(output => output.entry === name),
      { maxEntrySize: 128 * 1024 * 1024, maxTotalSize: 256 * 1024 * 1024 });
    for (const output of matching) {
      const found = entries.filter(entry => entry.name === output.entry);
      if (found.length !== 1 || sha256(found[0].bytes) !== output.sha256) {
        throw new Error(`HAP 中的 RN bundle 缺失或与本次输出不一致：${output.entry}`);
      }
      packaged.push({ file: output.file, entry: output.entry, sha256: output.sha256, hap: artifact.file, hapSha256: artifact.hash });
    }
  }
  if (packaged.length !== outputs.length) throw new Error('本次产物未包含全部声明的 RN bundle');
  return packaged;
}
