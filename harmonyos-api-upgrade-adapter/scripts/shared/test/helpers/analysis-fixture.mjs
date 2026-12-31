import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const analysisRow = (name, evaluation = '') => ({ name, evaluation });

export async function landAnalysis(t, rows, { bindings = {} } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-analysis-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fromSdk = { version: '5.0.0(12) Release', apiLevel: 12 };
  const targetSdk = { version: '26.0.0(26) Release', apiLevel: 26 };
  const packages = {};
  for (const { name, evaluation } of rows) {
    const entry = evaluation ? { impacts: [{ changedInSdk: targetSdk.version, changeIds: ['CH1'], impact: evaluation, suggestion: '核对调用。' }] }
      : { reason: '已核对实现。未发现相关变更。' };
    packages[name] = { category: 'arkts-native-sysapi',
      assessments: bindings[name] ? [{ versions: [bindings[name]], ...entry }] : [] };
  }
  await writeFile(path.join(root, 'analysis.json'), JSON.stringify({ schemaVersion: 3, fromSdk, targetSdk, packages }));
  return root;
}
