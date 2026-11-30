// A small landed analysis set for tests: one dataset directory plus a shared versions file.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stringifyCsv } from '../../format/csv.mjs';
import { sha256 } from '../../io/fs-utils.mjs';
import { canonicalHarmonyVersion, parseVersion } from '../../platform/version.mjs';
import { analysisRowFingerprint, THIRD_PARTY_ANALYSIS_COLUMNS, THIRD_PARTY_ANALYSIS_HEADERS } from '../../platform/third-party-analysis.mjs';

export const ANALYSIS_HEADERS = THIRD_PARTY_ANALYSIS_HEADERS;
export const analysisRow = (name, scanned, affected, evaluation = '') =>
  Object.fromEntries(THIRD_PARTY_ANALYSIS_HEADERS.map((header, column) => [header, [name, scanned, affected, evaluation][column]]));

/** Create an analysis root under the OS temp directory; the caller removes it. */
export async function landAnalysis(t, rows, { versions = {}, target = '26.0.0(26)', aliases, bindings = {} } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-analysis-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, parseVersion(target).platformVersion);
  await mkdir(dir, { recursive: true });
  const csv = Buffer.from(stringifyCsv(THIRD_PARTY_ANALYSIS_HEADERS, rows), 'utf8');
  await writeFile(path.join(dir, 'analysis.csv'), csv);
  const analysisBindings = Object.fromEntries(rows.filter(row => Object.hasOwn(bindings, row['SDK名称'])).map(row => {
    const name = row['SDK名称'];
    const flag = cell => cell === '' ? null : cell === '是';
    return [name, { version: bindings[name], from: '20', rowSha256: analysisRowFingerprint({ name,
      scanned: flag(row['是否扫描']), affected: flag(row['是否受升级影响']), evaluation: row['评估意见'] }) }];
  }));
  await writeFile(path.join(dir, 'index.json'), `${JSON.stringify({ schemaVersion: 1,
    source: { title: '测试分析表', url: 'https://example.doc', exportedAt: '2026-11-25', sha256: 'c'.repeat(64) },
    table: { path: 'analysis.csv', sha256: sha256(csv), rows: rows.length, columns: { ...THIRD_PARTY_ANALYSIS_COLUMNS } },
    targetSdk: { version: canonicalHarmonyVersion(target), apiLevel: parseVersion(target).apiLevel }, analysisBindings, ...(aliases ? { aliases } : {}) }, null, 2)}\n`);
  await writeFile(path.join(root, 'versions.json'), `${JSON.stringify({ schemaVersion: 1, checkedAt: '2026-11-25',
    registries: { ohpm: 'https://ohpm.example' }, packages: Object.fromEntries(Object.entries(versions).map(([name, version]) => [name, { ohpm: version }])) }, null, 2)}\n`);
  return root;
}
