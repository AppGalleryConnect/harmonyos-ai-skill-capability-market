import path from 'node:path';
import { access } from 'node:fs/promises';
import { inside, readJson } from './io.mjs';
import { requireValue } from './contracts.mjs';

export const startupLayoutSamples = ['startup-1.json', 'startup-2.json'];

export async function beforeCaseDesign(packagesDirectory) {
  let file, before;
  try {
    file = await inside(packagesDirectory, path.join('before', 'package.json'));
    before = await readJson(file);
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('请先构建并归档 before，再生成对比用例');
    throw error;
  }
  requireValue(before.phase === 'before' && before.original === true && before.evidenceVersion === 2 && before.buildBinding,
    '生成对比用例需要已归档的原始before构建');
  const after = await inside(packagesDirectory, path.join('after', 'package.json'));
  const exists = await access(after).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  requireValue(!exists, '已有after归档，不能重登记修改前判据或重新生成用例');
  return { before, file };
}
