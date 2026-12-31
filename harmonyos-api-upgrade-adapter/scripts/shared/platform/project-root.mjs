import path from 'node:path';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { parseJson5 } from '../format/json5.mjs';
import { errorWithCode } from './errors.mjs';
import { normalizeComparablePath } from './paths.mjs';

const BUILD_PROFILE = 'build-profile.json5';
const GRADLE_SETTINGS = ['settings.gradle.kts', 'settings.gradle'];

async function isFile(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false;
    throw error;
  }
}

// Only a root that registers products is a project target, matching loadProject.
async function isHost(directory) {
  const profile = path.join(directory, BUILD_PROFILE);
  if (!await isFile(profile)) return false;
  try {
    const products = parseJson5(await readFile(profile, 'utf8'))?.app?.products;
    return Array.isArray(products) && products.length > 0;
  } catch { return false; }
}

// --project names the HarmonyOS host or the Gradle root directly above it, as in
// KMP layouts. Only direct children are eligible, and aliases of one physical
// host must not make an otherwise unambiguous Gradle root ambiguous.
export async function resolveProjectRoot(projectPath) {
  const root = path.resolve(projectPath);
  if (await isFile(path.join(root, BUILD_PROFILE))) return root;
  let gradle = false;
  for (const name of GRADLE_SETTINGS) gradle = (await isFile(path.join(root, name))) || gradle;
  if (!gradle) return root;
  const hosts = new Map();
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const child = path.join(root, entry.name);
    if (!await isHost(child)) continue;
    const key = normalizeComparablePath(await realpath(child));
    const previous = hosts.get(key);
    // Keep the real child name for task keys, or a stable alias for linked-only hosts.
    if (!previous || (previous.isSymbolicLink() && (entry.isDirectory() || entry.name < previous.name))) {
      hosts.set(key, entry);
    }
  }
  const candidates = [...hosts.values()].map(entry => path.join(root, entry.name)).sort();
  if (candidates.length === 1) return candidates[0];
  const message = candidates.length
    ? `--project 指向的 Gradle 根目录下有多个鸿蒙应用宿主，请明确指定其一：${root}`
    : `--project 指向 Gradle 根目录，但其直接子目录中没有含 app.products 的鸿蒙应用宿主：${root}；--project 请指向宿主工程根目录`;
  throw errorWithCode(message, candidates.length ? 'PROJECT_HOST_AMBIGUOUS' : 'PROJECT_HOST_NOT_FOUND',
    { projectPath: root, candidates });
}
