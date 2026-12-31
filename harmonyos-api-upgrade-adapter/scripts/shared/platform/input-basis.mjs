import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';
import { samePath } from './paths.mjs';

// Explicit task inputs only: callers include changed helpers, configuration, consumed
// libraries and SDK metadata. This is not a repository or reference-package manifest.
export async function captureInputBasis(files, directory) {
  if (!Array.isArray(files) || !files.length || files.some(file => typeof file !== 'string' || !file.trim())) throw new Error('构建输入必须是非空文件路径数组');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const snapshots = [];
  for (const file of files) {
    const physical = await realpath(path.resolve(file));
    if (snapshots.some(item => samePath(item.file, physical))) throw new Error('构建输入包含重复物理文件');
    const bytes = await readFile(physical), snapshot = path.join(directory, `${snapshots.length}-${path.basename(physical)}`);
    await writeFile(snapshot, bytes, { flag: 'wx', mode: 0o600 });
    snapshots.push({ file: physical, hash: sha256(bytes), snapshot });
  }
  return { schemaVersion: 1, files: snapshots, sha256: sha256(JSON.stringify(snapshots)) };
}

export async function verifyInputBasis(basis, { current = true } = {}) {
  if (basis?.schemaVersion !== 1 || !Array.isArray(basis.files) || !basis.files.length || basis.sha256 !== sha256(JSON.stringify(basis.files))) throw new Error('缺少有效构建输入快照');
  const seen = [];
  for (const item of basis.files) {
    if (typeof item.file !== 'string' || !path.isAbsolute(item.file) || !/^[a-f0-9]{64}$/.test(item.hash) || seen.some(file => samePath(file, item.file))) throw new Error('构建输入身份无效或重复');
    seen.push(item.file);
    if (sha256(await readFile(item.snapshot)) !== item.hash) throw new Error('构建输入副本已变化');
    if (current && sha256(await readFile(item.file)) !== item.hash) throw new Error('构建后输入已变化，必须重新构建');
  }
  return basis.files;
}
