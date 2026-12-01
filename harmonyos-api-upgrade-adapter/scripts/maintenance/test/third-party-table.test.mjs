import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseCsv, stringifyCsv } from '../../shared/format/csv.mjs';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { analysisRowFingerprint, loadThirdPartyAnalysis, matchThirdPartyAnalysis, THIRD_PARTY_ANALYSIS_HEADERS } from '../../shared/platform/third-party-analysis.mjs';
import { readXlsxSheet } from '../references/xlsx.mjs';
import { importTable, main, mentionedVersions, refreshVersions, reviewTable } from '../third-party-table.mjs';
import { writeXlsx } from './helpers/xlsx-fixture.mjs';

const HEADERS = ['SDK名称', '计数', '是否扫描', '是否受升级影响', '评估意见', '备注'];
const row = (name, count, scanned, affected, evaluation = '', remarks = '') => [name, String(count), scanned, affected, evaluation, remarks];
const TABLE = [HEADERS,
  row('@ohos/a', 12, '是', '否', '无需适配\n第二行'),
  row('@ohos/b', 7, '是', '是', '一处需改'),
  row('alias-of-a', 3, '是', '否', '', '同@ohos/a'),
  row('closed', 5, '否', '是', '已有文字判断', '非开源'),
  row('bare', 1, '', '', '', '')];
const temporary = async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'third-party-table-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
};
const writeIndex = async (root, name, change) => {
  const file = path.join(root, name, 'index.json'), index = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, `${JSON.stringify(change(index), null, 2)}\n`);
};

test('xlsx reader returns worksheet cells as strings', async t => {
  const root = await temporary(t);
  const file = await writeXlsx(path.join(root, 'book 中文 空格', 'book.xlsx'), [
    { name: '工作表1', rows: [HEADERS,
      ['@ohos/a', 12, '是', '否', '第一行\n第二行 & <tag> "q"', { inline: '内联字符串' }],
      ['@ohos/b', 7, '', null, '', ''],
      [null, null, null, null, null, null],
      ['@ohos/c', 0, '否', null, '', '']] },
    { name: '第二张', rows: [['x'], ['y']] },
  ]);
  assert.deepEqual(await readXlsxSheet(file), { sheet: '工作表1', rows: [HEADERS,
    ['@ohos/a', '12', '是', '否', '第一行\n第二行 & <tag> "q"', '内联字符串'],
    ['@ohos/b', '7', '', '', '', ''],
    ['@ohos/c', '0', '否', '', '', '']] });
  assert.deepEqual((await readXlsxSheet(file, { sheet: '第二张' })).rows, [['x'], ['y']]);
  await assert.rejects(readXlsxSheet(file, { sheet: '不存在' }), /没有名为「不存在」的工作表/);
});

test('xlsx reader joins rich text runs and skips phonetic annotations', async t => {
  const root = await temporary(t);
  const file = await writeXlsx(path.join(root, 'rich.xlsx'), [{ name: 's', rows: [['A1 text', 'x']] }], {
    sharedItem: text => `<si><r><rPr><b/></rPr><t>${text.slice(0, 2)}</t></r><r><t xml:space="preserve">${text.slice(2)}</t></r>`
      + `<rPh sb="0" eb="1"><t>ホン</t></rPh></si>` });
  assert.deepEqual((await readXlsxSheet(file)).rows, [['A1 text', 'x']]);
});

test('import lands scanned spreadsheet rows verbatim and reports filtered rows', async t => {
  const root = await temporary(t);
  const file = await writeXlsx(path.join(root, 'book.xlsx'), [{ name: '工作表1', rows: TABLE }]);
  const result = await importTable({ xlsx: file, target: '26.0.0(26)', title: '三方库表', url: 'https://example.doc/sheet/1', exported: '2026-11-25', root });
  assert.equal(result.dataset, '26.0.0');
  assert.equal(result.targetSdk.apiLevel, 26);
  assert.equal(result.table.rows, 3);
  assert.equal(result.sourceRows, 5);
  assert.equal(result.skippedUnscanned, 2);
  assert.deepEqual(result.tiers, { analyzed: 3, knownUnanalyzed: 0, bare: 0 });
  assert.deepEqual(result.affected, { yes: 1, no: 2, unmarked: 0 });
  assert.deepEqual(result.review.missingEvaluation, [{ name: 'alias-of-a', line: 4 }]);
  const csvFile = path.join(root, '26.0.0', 'analysis.csv'), csv = await readFile(csvFile);
  assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(csv.includes(Buffer.from('\r\n')));
  const index = JSON.parse(await readFile(path.join(root, '26.0.0', 'index.json'), 'utf8'));
  assert.equal(index.table.sha256, sha256(csv));
  assert.equal(index.table.path, 'analysis.csv');
  assert.equal(index.source.sha256, sha256(await readFile(file)));
  assert.equal(index.source.exportedAt, '2026-11-25');
  assert.equal(index.targetSdk.version, '26.0.0(26) Release');
  assert.equal(Object.hasOwn(index, 'aliases'), false);
  // A scanned row without an analysis is incomplete until it is registered as an alias.
  assert.equal(matchThirdPartyAnalysis(await loadThirdPartyAnalysis(root), 'alias-of-a', '1.0.0', { apiLevel: 26 }).status, 'TABLE_UNANALYZED');
  await writeIndex(root, '26.0.0', value => ({ ...value, aliases: { 'alias-of-a': '@ohos/a' } }));
  const analysis = await loadThirdPartyAnalysis(root);
  assert.deepEqual(analysis.datasets[0].rows.map(row => row.name), ['@ohos/a', '@ohos/b', 'alias-of-a']);
  assert.equal(analysis.lookup('alias-of-a').row.name, '@ohos/a');
  // Re-importing the only landed set needs no --target and keeps the registered aliases.
  const clock = date => ({ now: () => new Date(date) });
  const again = await importTable({ xlsx: file, root }, clock('2026-11-28T10:00:00Z'));
  assert.equal(again.dataset, '26.0.0');
  assert.deepEqual(again.aliases, { 'alias-of-a': '@ohos/a' });
  assert.deepEqual(again.review.missingEvaluation, []);
  // Without --exported a re-import records the day it was run, never the day of the first import.
  assert.equal(again.source.exportedAt, '2026-11-28');
  assert.equal((await importTable({ xlsx: file, root, exported: '2026-11-20' }, clock('2026-11-28T10:00:00Z'))).source.exportedAt, '2026-11-20');
  assert.equal((await importTable({ xlsx: file, root }, clock('2026-11-30T23:59:00Z'))).source.exportedAt, '2026-11-30');
});

test('import writes nothing when the spreadsheet is not the expected table', async t => {
  const root = await temporary(t), book = rows => writeXlsx(path.join(root, `book-${rows.length}.xlsx`), [{ name: 's', rows }]);
  const options = { root, target: '26', title: 't', url: 'https://example.doc' };
  await assert.rejects(importTable({ ...options, xlsx: await book([['包名称', '计数'], ['a', 1]]) }), /表头与列映射不一致/);
  await assert.rejects(importTable({ ...options, xlsx: await book([['SDK名称', '计数'], ['a', 1]]) }), /缺少「是否扫描」列/);
  const invalid = error => error.code === 'THIRD_PARTY_TABLE_INVALID';
  await assert.rejects(importTable({ ...options, xlsx: await book([HEADERS, row('a', 1, '是', '', '', ''), row('a', 2, '是', '', '', '')]) }),
    error => invalid(error) && error.details.duplicates.join() === 'a');
  await assert.rejects(importTable({ ...options, xlsx: await book([HEADERS, row('a', 1, 'yes', '', '', '')]) }),
    error => invalid(error) && /取值无法识别/.test(error.details.problems[0]));
  await assert.rejects(importTable({ ...options, xlsx: await book([HEADERS, row('', 1, '是', '', '', '')]) }),
    error => invalid(error) && /库名为空/.test(error.details.problems[0]));
  await assert.rejects(readFile(path.join(root, '26.0.0', 'analysis.csv')), { code: 'ENOENT' });
  const good = await book([HEADERS, row('a', 1, '是', '否', '无需适配')]);
  await assert.rejects(importTable({ xlsx: good, root }), /首次导入请用 --target/);
  await assert.rejects(importTable({ xlsx: good, root, target: '26' }), /首次导入请用 --title 与 --url/);
  await assert.rejects(importTable({ xlsx: good, root, target: '26', title: 't', url: 'https://example.doc', exported: '25-11-26' }), /YYYY-MM-DD/);
  await assert.rejects(importTable({ xlsx: good, csv: good, root, target: '26' }), /二选一/);
  await importTable({ xlsx: good, ...options });
  await importTable({ xlsx: good, ...options, target: '6.0.0(20)' });
  await assert.rejects(importTable({ xlsx: good, root }), /已有多个分析集/);
});

test('import accepts a UTF-8 CSV as fallback input', async t => {
  const root = await temporary(t), file = path.join(root, 'export.csv');
  await writeFile(file, stringifyCsv(HEADERS, TABLE.slice(1).map(cells => Object.fromEntries(HEADERS.map((header, column) => [header, cells[column]])))));
  const result = await importTable({ csv: file, target: '26', title: 't', url: 'https://example.doc', root });
  assert.equal(result.table.rows, 3);
  assert.equal(result.sourceRows, 5);
  assert.equal(result.skippedUnscanned, 2);
  const { headers, rows } = parseCsv(await readFile(path.join(root, '26.0.0', 'analysis.csv'), 'utf8'));
  assert.deepEqual(headers, THIRD_PARTY_ANALYSIS_HEADERS);
  assert.deepEqual(rows.map(row => headers.map(header => row[header])), TABLE.slice(1)
    .filter(line => line[2] === '是').map(line => [line[0], line[2], line[3], line[4]]));
});

test('review lists the rows the table leaves for a person to decide', () => {
  const cells = [row('marked', 1, '是', '', '有评估意见但没填是否受升级影响'),
    row('description', 1, '否', '', '腾讯质量监控SDK', '非开源'),
    row('lz4js', 1, '否', '', '识别结论：无需任何 API 变更适配', ''),
    row('empty', 1, '是', '否', ''),
    row('same', 1, '是', '否', '', '同 marked。'),
    row('bare', 1, '', '', '', '')].map(line => Object.fromEntries(HEADERS.map((header, column) => [header, line[column]])));
  const review = reviewTable(cells);
  assert.deepEqual(review.tiers, { analyzed: 3, knownUnanalyzed: 2, bare: 1 });
  assert.deepEqual(review.affected, { yes: 0, no: 2, unmarked: 1 });
  assert.deepEqual(review.review.missingAffected, [{ name: 'marked', line: 2, evaluation: '有评估意见但没填是否受升级影响' }]);
  assert.deepEqual(review.review.missingEvaluation.map(item => item.name), ['empty', 'same']);
});

test('versions records every registry latest and flags analyses made on another version', async t => {
  const root = await temporary(t), file = path.join(root, 'export.csv');
  const rows = [HEADERS, row('@ohos/a', 9, '是', '否', '@ohos/a 1.0.0 无需适配'), row('dual', 9, '是', '否', '无需适配'),
    row('gone', 9, '是', '否', '无需适配'), row('broken', 9, '是', '否', '无需适配'), row('三方库（C/C++）', 1, '', '', '', '')];
  await writeFile(file, stringifyCsv(HEADERS, rows.slice(1).map(cells => Object.fromEntries(HEADERS.map((header, column) => [header, cells[column]])))));
  await importTable({ csv: file, target: '26', title: 't', url: 'https://example.doc', root });
  const metadata = latest => ({ 'dist-tags': { latest }, versions: { [latest]: {} } });
  const fetchImpl = async url => {
    if (url === 'https://ohpm.openharmony.cn/ohpm/%40ohos/a') return { ok: true, json: async () => metadata('1.0.1') };
    if (url === 'https://ohpm.openharmony.cn/ohpm/dual') return { ok: true, json: async () => metadata('0.2.1') };
    if (url === 'https://registry.npmmirror.com/dual') return { ok: true, json: async () => metadata('0.2.2') };
    if (url === 'https://registry.npmmirror.com/broken') return { ok: true, json: async () => ({ 'dist-tags': { latest: '9.9.9' }, versions: { '1.0.0': {} } }) };
    return { ok: false, status: url.includes('broken') ? 500 : 404 };
  };
  const result = await refreshVersions({ root }, { fetch: fetchImpl, now: () => new Date('2026-11-25T10:00:00Z') });
  assert.equal(result.candidates, 4);
  assert.equal(result.resolved, 2);
  assert.deepEqual(result.registriesDisagree, ['dual']);
  assert.deepEqual(result.unresolved, ['gone']);
  assert.deepEqual(result.analyzedWithoutVersion, ['gone', 'broken']);
  // A latest that the registry's own version list does not contain is not a usable version.
  assert.deepEqual(result.failed.map(item => item.name), ['broken']);
  assert.deepEqual(result.versionMentions, [{ name: '@ohos/a', mentioned: ['1.0.0'], latest: ['1.0.1'] }]);
  const versions = JSON.parse(await readFile(path.join(root, 'versions.json'), 'utf8'));
  assert.equal(versions.checkedAt, '2026-11-25');
  assert.deepEqual(versions.packages, { '@ohos/a': { ohpm: '1.0.1' }, dual: { ohpm: '0.2.1', npm: '0.2.2' } });
  assert.deepEqual(versions.registries, { ohpm: 'https://ohpm.openharmony.cn/ohpm', npm: 'https://registry.npmmirror.com' });
  const analysis = await loadThirdPartyAnalysis(root);
  // Registry updates enrich the hints without making them applicable.
  assert.equal(matchThirdPartyAnalysis(analysis, 'dual', '0.2.1', { apiLevel: 26 }).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, 'dual', '0.2.2', { apiLevel: 26 }).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, 'dual', '0.2.3', { apiLevel: 26 }).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/a', '1.0.1', { apiLevel: 26 }).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(analysis, '@ohos/a', '1.0.0', { apiLevel: 26 }).row.latestVersions.join(), '1.0.1');
  assert.equal(matchThirdPartyAnalysis(analysis, 'broken', '1.0.0', { apiLevel: 26 }).row.latestVersions.length, 0);
  await assert.rejects(main(['versions', '--root', root, '--concurrency', '0'], { fetch: fetchImpl }), /--concurrency/);
});

test('a version written next to the library name is the one the analysis was made on', () => {
  assert.deepEqual(mentionedVersions('fflate', 'fflate 0.8.3 库源码中没有任何需要变更适配的 API'), ['0.8.3']);
  assert.deepEqual(mentionedVersions('@ppd/ffrt', '@ppd/ffrt（v1.1.11）库源码无需变更'), ['1.1.11']);
  assert.deepEqual(mentionedVersions('@yunkss/ef_json', '该库源码位于 ef_json/（v1.0.3），已纳入全模块扫描'), ['1.0.3']);
  assert.deepEqual(mentionedVersions('@abner/dialog', '@abner/dialog 库（v1.2.6，混淆 JS 产物）'), ['1.2.6']);
  assert.deepEqual(mentionedVersions('lodash', 'lodash v4.18.1 为纯 JS 工具库'), ['4.18.1']);
  // SDK platform versions and four-part tool versions next to other words are not library versions.
  assert.deepEqual(mentionedVersions('@pura/harmony-utils', '扫描与评估（区间 6.0.0(20) Beta2 → 26.0.0(26) Release，10 条）'), []);
  assert.deepEqual(mentionedVersions('@ohos/axios', 'DevEco 26.0.0.851 规则包，其余功能支持 API 10+'), []);
});

test('the command line rejects what it does not understand', async () => {
  assert.match((await main(['help'])).usage, /import --xlsx/);
  await assert.rejects(main(['export']), /未知命令：export/);
  await assert.rejects(main(['versions', '--xlsx', 'x']), /存在未知参数/);
  await assert.rejects(main(['import', 'extra']), /存在未知参数/);
});

test('CSV refresh accepts new and reordered columns while preserving unchanged row bindings', async t => {
  const file = path.join(await temporary(t), 'input.csv');
  const root = await temporary(t);
  const headers = ['额外说明', '评估意见', 'SDK名称', '是否扫描', '分析起始SDK', '是否受升级影响', '分析版本'];
  const scope = { apiLevel: 26, from: '6.0.0(20) Release', target: '26.0.0(26) Release' };
  const oldRow = { SDK名称: 'old', 是否扫描: '是', 是否受升级影响: '否', 评估意见: '已核对', 备注: '旧版保留的备注' };
  await writeFile(file, stringifyCsv(HEADERS, [oldRow]));
  await importTable({ csv: file, target: '26', title: 't', url: 'https://example.doc', root });
  const indexFile = path.join(root, '26.0.0', 'index.json');
  const index = JSON.parse(await readFile(indexFile, 'utf8'));
  // Recreate the previous six-column dataset and its original fingerprint before re-importing.
  const oldCsv = Buffer.from(stringifyCsv(HEADERS, [oldRow]), 'utf8');
  await writeFile(path.join(root, '26.0.0', 'analysis.csv'), oldCsv);
  index.table.sha256 = sha256(oldCsv);
  Object.assign(index.table.columns, { usageCount: '计数', remarks: '备注' });
  const legacyRowHash = sha256(JSON.stringify(['old', true, false, oldRow.评估意见, oldRow.备注]));
  index.analysisBindings = { old: { version: '1.0.0', from: '20', rowSha256: legacyRowHash } };
  await writeFile(indexFile, JSON.stringify(index));
  assert.equal(matchThirdPartyAnalysis(await loadThirdPartyAnalysis(root), 'old', '1.0.0', scope).status, 'HIT');
  const next = { SDK名称: 'new', 是否扫描: '是', 评估意见: '有影响', 是否受升级影响: '是', 分析版本: '2.0.0', 额外说明: 'a,b\nnext' };
  await writeFile(file, stringifyCsv(headers, [next, oldRow]));
  await importTable({ csv: file, root });
  const analysis = await loadThirdPartyAnalysis(root);
  assert.equal(matchThirdPartyAnalysis(analysis, 'old', '1.0.0', scope).status, 'HIT');
  assert.equal(matchThirdPartyAnalysis(analysis, 'new', '2.0.0', scope).status, 'HIT');
  const csv = parseCsv(await readFile(path.join(root, '26.0.0', 'analysis.csv'), 'utf8'));
  assert.deepEqual(csv.headers, headers);
  assert.equal(csv.rows[0]['额外说明'], next['额外说明']);
  const migratedIndex = JSON.parse(await readFile(indexFile, 'utf8'));
  assert.equal(migratedIndex.analysisBindings.old.rowSha256, analysisRowFingerprint(analysis.lookup('old').row));
  assert.deepEqual(analysis.lookup('new').row.binding, { version: '2.0.0' });
  await writeFile(file, stringifyCsv(HEADERS, [{ ...oldRow, 评估意见: '结论已更正' }, next]));
  await importTable({ csv: file, root });
  const afterLegacyImport = await loadThirdPartyAnalysis(root);
  assert.equal(matchThirdPartyAnalysis(afterLegacyImport, 'old', '1.0.0', scope).status, 'ANALYSIS_UNBOUND');
  assert.equal(matchThirdPartyAnalysis(afterLegacyImport, 'new', '2.0.0', scope).status, 'HIT');
  await writeFile(file, stringifyCsv(headers, [{ ...next, 是否扫描: '否' }, oldRow]));
  assert.equal((await importTable({ csv: file, root })).skippedUnscanned, 1);
  assert.equal(matchThirdPartyAnalysis(await loadThirdPartyAnalysis(root), 'new', '2.0.0', scope).status, 'LIB_NOT_FOUND');
});
