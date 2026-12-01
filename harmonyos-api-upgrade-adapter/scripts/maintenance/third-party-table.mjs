#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, requireString } from '../shared/format/args.mjs';
import { parseCsv, stringifyCsv } from '../shared/format/csv.mjs';
import { atomicWrite, sha256, sha256File } from '../shared/io/fs-utils.mjs';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { API_PLATFORM, canonicalHarmonyVersion, parseVersion } from '../shared/platform/version.mjs';
import { THIRD_PARTY_ANALYSIS_COLUMNS, analysisBinding, analysisColumns, analysisRowFingerprint, defaultThirdPartyAnalysisRoot,
  loadThirdPartyAnalysis, loadThirdPartyDataset } from '../shared/platform/third-party-analysis.mjs';
import { readXlsxSheet } from './references/xlsx.mjs';

const help = `三方库分析表维护：把《三方库API升级分析》落到 references/third-party
  import --xlsx <导出的xlsx> [--target <目标SDK>] [--title <标题>] [--url <文档链接>] [--exported <YYYY-MM-DD>] [--root <目录>]
  import --csv <UTF-8 CSV>   其余参数同上，是 xlsx 之外的兜底输入
  versions [--root <目录>] [--concurrency <1-16>]
import 只导入已扫描行，忽略「计数」和「备注」，并更新索引；versions 联网查询各库当前版本号并写入 versions.json。`;

const REGISTRIES = Object.freeze({
  ohpm: { url: 'https://ohpm.openharmony.cn/ohpm', location: name => name.split('/').map(encodeURIComponent).join('/') },
  npm: { url: 'https://registry.npmmirror.com', location: name => name.replace('/', '%2F') },
});
const PACKAGE_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i;
const SDK_PLATFORM_VERSIONS = new Set(API_PLATFORM.values());
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REMOVED_COLUMNS = new Set(['计数', '备注']);
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 是否扫描 / 是否受升级影响 carry 是 / 否 / blank; undefined marks a value the table cannot express.
const flagOf = value => {
  const item = String(value ?? '').trim();
  return item === '是' ? true : item === '否' ? false : item === '' ? null : undefined;
};
const roleOf = row => Object.fromEntries(Object.entries(THIRD_PARTY_ANALYSIS_COLUMNS).map(([role, title]) => [role, row[title] ?? '']));
const rowsOf = cells => cells.map(row => {
  const roles = roleOf(row);
  // Names and flags are normalized. Evaluation text is retained verbatim.
  return { ...roles, name: roles.name.trim(), scanned: roles.scanned.trim(), affected: roles.affected.trim() };
});

async function readGrid(args) {
  if ((args.xlsx === undefined) === (args.csv === undefined)) throw new Error('import 需要 --xlsx <文件> 或 --csv <文件>，二选一');
  if (args.xlsx !== undefined) {
    const file = path.resolve(requireString(args, 'xlsx'));
    return { file, rows: (await readXlsxSheet(file)).rows };
  }
  const file = path.resolve(requireString(args, 'csv')), parsed = parseCsv(await readFile(file, 'utf8'));
  return { file, rows: [parsed.headers, ...parsed.rows.map(row => parsed.headers.map(header => row[header]))] };
}

// A landed analysis set is a directory with a readable index; an unreadable one is ignored so a
// broken import can be replaced.
async function readLandedIndexes(root) {
  let entries;
  try { entries = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort(); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const landed = [];
  for (const name of entries) {
    try { landed.push([name, JSON.parse(await readFile(path.join(root, name, 'index.json'), 'utf8'))]); }
    catch { /* Not a landed analysis set. */ }
  }
  return landed;
}

// The analysis set is keyed by target SDK: --target decides it, or the only set already landed does.
async function resolveDatasetDirectory(root, target) {
  if (target !== undefined) return parseVersion(requireString({ target }, 'target')).platformVersion;
  const landed = (await readLandedIndexes(root)).filter(([, index]) => index?.targetSdk).map(([name]) => name);
  if (landed.length !== 1)
    throw new Error(landed.length ? `已有多个分析集（${landed.join('、')}），请用 --target 指定要更新的一个` : '首次导入请用 --target 指定分析适用的目标 SDK');
  return landed[0];
}

/**
 * Land scanned rows verbatim in analysis.csv, record their source in the index,
 * and the summary lists what a person has to decide instead of guessing it.
 */
export async function importTable(args, { now = () => new Date() } = {}) {
  const root = path.resolve(args.root ?? defaultThirdPartyAnalysisRoot);
  const { file, rows } = await readGrid(args);
  const [inputHeaders = [], ...body] = rows;
  if (inputHeaders.some(title => !title.trim()) || new Set(inputHeaders).size !== inputHeaders.length
    || body.some(line => line.length > inputHeaders.length))
    throw new Error('表头存在空列、重复列或数据超出表头范围');
  const headers = inputHeaders.filter(title => !REMOVED_COLUMNS.has(title.trim()));
  const columns = analysisColumns(headers);
  if (!columns.scanned) throw new Error('导入缺少「是否扫描」列');
  const scannedColumn = inputHeaders.indexOf(columns.scanned);
  const retainedColumns = headers.map(title => [title, inputHeaders.indexOf(title)]);
  const names = new Set(), duplicates = new Set(), problems = [], included = [];
  for (const [index, line] of body.entries()) {
    const scanFlag = flagOf(line[scannedColumn]);
    if (scanFlag === undefined) {
      problems.push(`第 ${index + 2} 行「是否扫描」取值无法识别：${line[scannedColumn]}`);
      continue;
    }
    if (scanFlag !== true) continue;
    const cells = Object.fromEntries(retainedColumns.map(([title, column]) => [title, line[column] ?? '']));
    const normalized = Object.fromEntries(Object.entries(THIRD_PARTY_ANALYSIS_COLUMNS)
      .map(([role, title]) => [title, cells[columns[role]] ?? '']));
    const name = normalized[THIRD_PARTY_ANALYSIS_COLUMNS.name].trim();
    const affected = normalized[THIRD_PARTY_ANALYSIS_COLUMNS.affected];
    if (!name) problems.push(`第 ${index + 2} 行库名为空`);
    if (names.has(name)) duplicates.add(name);
    names.add(name);
    if (flagOf(affected) === undefined) problems.push(`第 ${index + 2} 行「是否受升级影响」取值无法识别：${affected}`);
    included.push({ cells, normalized });
  }
  // Nothing is written while the landed file would fail its own validation.
  if (duplicates.size || problems.length)
    throw Object.assign(new Error('表格存在需要先在源表修正的问题，未写入任何文件'), { code: 'THIRD_PARTY_TABLE_INVALID',
      details: { duplicates: [...duplicates], problems: problems.slice(0, 50) } });
  const directory = await resolveDatasetDirectory(root, args.target);
  const previous = Object.fromEntries(await readLandedIndexes(root))[directory] ?? {};
  const title = args.title ?? previous.source?.title, url = args.url ?? previous.source?.url;
  if (typeof title !== 'string' || !title.trim() || typeof url !== 'string' || !url.trim())
    throw new Error('首次导入请用 --title 与 --url 指明表格来源');
  const exportedAt = args.exported ?? now().toISOString().slice(0, 10);
  if (!DATE.test(exportedAt)) throw new Error('--exported 需要是 YYYY-MM-DD');
  const target = parseVersion(args.target ?? previous.targetSdk?.version ?? directory);
  const targetVersion = canonicalHarmonyVersion(target);
  const priorDataset = previous.targetSdk?.version === targetVersion && Object.keys(previous.analysisBindings ?? {}).length
    ? await loadThirdPartyDataset(root, directory).catch(() => null) : null;
  const normalized = included.map(entry => entry.normalized), cells = included.map(entry => entry.cells);
  const sourceRows = rowsOf(normalized), bindingsIncomplete = [], bindingEntries = [];
  for (const [position, row] of sourceRows.entries()) {
    const rowSha256 = analysisRowFingerprint({ ...row, scanned: flagOf(row.scanned), affected: flagOf(row.affected) });
    const version = cells[position][columns.version], from = cells[position][columns.from];
    const priorRow = priorDataset?.byName.get(row.name);
    const previousBinding = priorRow?.binding && analysisRowFingerprint(priorRow) === rowSha256 ? priorRow.binding : null;
    const binding = analysisBinding(version?.trim() || previousBinding?.version, from?.trim() || previousBinding?.from);
    if (binding) bindingEntries.push([row.name, { ...binding, rowSha256 }]);
    else bindingsIncomplete.push(row.name);
  }
  const bytes = Buffer.from(stringifyCsv(headers, cells), 'utf8');
  const csvFile = path.join(root, directory, 'analysis.csv');
  // Check the exact bytes to be published against the source cells.
  const written = parseCsv(bytes.toString('utf8'));
  const mismatch = cells.findIndex((row, index) => headers.some(title => written.rows[index]?.[title] !== row[title]));
  if (written.rows.length !== cells.length || mismatch >= 0)
    throw new Error(`analysis.csv 与筛选结果不一致（第 ${mismatch + 2} 行）`);
  const byName = new Map(sourceRows.map(row => [row.name, row]));
  const aliases = Object.fromEntries(Object.entries(previous.aliases ?? {}).filter(([alias, name]) =>
    byName.has(alias) && byName.get(name)?.evaluation.trim() && !byName.get(alias).evaluation.trim()));
  const analysisBindings = Object.fromEntries(bindingEntries);
  const index = { schemaVersion: 1,
    source: { title: title.trim(), url: url.trim(), exportedAt, sha256: await sha256File(file) },
    table: { path: 'analysis.csv', sha256: sha256(bytes), rows: cells.length, columns },
    targetSdk: { version: targetVersion, apiLevel: target.apiLevel },
    ...(Object.keys(aliases).length ? { aliases } : {}),
    ...(Object.keys(analysisBindings).length ? { analysisBindings } : {}) };
  await atomicWrite(csvFile, bytes);
  await atomicWrite(path.join(root, directory, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return { dataset: directory, targetSdk: index.targetSdk, table: index.table, source: index.source, bytes: bytes.length,
    sourceRows: body.length, skippedUnscanned: body.length - cells.length, aliases, bindingsIncomplete, ...reviewTable(normalized, aliases) };
}

// What a person has to look at after landing. The spreadsheet stays the only place these get fixed.
export function reviewTable(cells, aliases = {}) {
  const rows = rowsOf(cells), at = index => ({ name: rows[index].name, line: index + 2 });
  const head = row => row.evaluation.trim().slice(0, 40);
  const analyzed = [], missingAffected = [], missingEvaluation = [], bare = [];
  rows.forEach((row, index) => {
    // The scan marker determines which rows are eligible for the built-in table.
    const hasEvaluation = row.evaluation.trim() !== '', isAnalyzed = row.scanned === '是';
    if (isAnalyzed) analyzed.push(row);
    else if (row.scanned === '' && !hasEvaluation) bare.push(row.name);
    if (isAnalyzed && row.affected === '') missingAffected.push({ ...at(index), evaluation: head(row) });
    if (isAnalyzed && !hasEvaluation && !Object.hasOwn(aliases, row.name)) missingEvaluation.push(at(index));
  });
  return { tiers: { analyzed: analyzed.length, knownUnanalyzed: rows.length - analyzed.length - bare.length, bare: bare.length },
    affected: { yes: analyzed.filter(row => row.affected === '是').length, no: analyzed.filter(row => row.affected === '否').length, unmarked: missingAffected.length },
    review: { missingAffected, missingEvaluation } };
}

/**
 * Refresh versions.json: every registry's "latest" of every library named in the table.
 */
export async function refreshVersions(args, { fetch: fetchImpl = globalThis.fetch, now = () => new Date() } = {}) {
  const root = path.resolve(args.root ?? defaultThirdPartyAnalysisRoot);
  const analysis = await loadThirdPartyAnalysis(root);
  const names = [...new Set(analysis.datasets.flatMap(dataset => dataset.rows.filter(row => row.analyzed).map(row => row.name)))].sort();
  const candidates = names.filter(name => PACKAGE_NAME.test(name));
  const concurrency = args.concurrency === undefined ? 8 : Number(args.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) throw new Error('--concurrency 必须是 1 到 16 的整数');
  const results = await pooled(candidates, concurrency, async name => ({ name, ...await resolveLatest(name, fetchImpl) }));
  const packages = {}, unresolved = [], failed = [];
  for (const result of results) {
    if (Object.keys(result.latest).length) packages[result.name] = result.latest;
    else if (result.errors.length) failed.push({ name: result.name, errors: result.errors });
    else unresolved.push(result.name);
  }
  const checkedAt = now().toISOString().slice(0, 10);
  const registries = Object.fromEntries(Object.entries(REGISTRIES).map(([name, registry]) => [name, registry.url]));
  if (analysis.datasets.length) await atomicWrite(path.join(root, 'versions.json'),
    `${JSON.stringify({ schemaVersion: 1, checkedAt, registries, packages }, null, 2)}\n`);
  const latestOf = name => Object.values(packages[name] ?? {});
  const analyzed = analysis.datasets.flatMap(dataset => dataset.rows.filter(row => row.analyzed && !dataset.aliases.has(row.name)));
  // Registry availability is advisory and independent of analysis applicability.
  const analyzedWithoutVersion = analyzed.filter(row => !latestOf(row.name).length).map(row => row.name);
  // A version written next to the library's own name is the one the analysis was made on. When the
  // registry has moved on since, the stored "latest" is newer than what was analyzed.
  const versionMentions = analyzed
    .filter(row => row.evaluation.trim())
    .map(row => ({ name: row.name, mentioned: [...new Set(mentionedVersions(row.name, row.evaluation))], latest: latestOf(row.name) }))
    .filter(item => item.mentioned.length && item.mentioned.some(version => !item.latest.includes(version)));
  return { checkedAt, names: names.length, candidates: candidates.length, resolved: Object.keys(packages).length,
    registriesDisagree: results.filter(item => new Set(Object.values(item.latest)).size > 1).map(item => item.name),
    unresolved, analyzedWithoutVersion, failed, versionMentions };
}

async function pooled(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; results[index] = await worker(items[index]); }
  }));
  return results;
}

// Every registry is asked: the same package can have a different latest on each of them.
async function resolveLatest(name, fetchImpl) {
  const latest = {}, errors = [];
  const outcomes = await Promise.all(Object.entries(REGISTRIES).map(async ([source, registry]) => {
    const outcome = await fetchJson(`${registry.url}/${registry.location(name)}`, fetchImpl);
    const metadata = outcome.metadata, version = metadata?.['dist-tags']?.latest;
    return [source, outcome.error ? { error: outcome.error }
      : typeof version === 'string' && version && (!metadata.versions || metadata.versions[version]) ? { version } : {}];
  }));
  for (const [source, outcome] of outcomes) {
    if (outcome.error) errors.push(`${source}: ${outcome.error}`);
    else if (outcome.version) latest[source] = outcome.version;
  }
  return { latest, errors };
}

async function fetchJson(url, fetchImpl) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'harmonyos-api-upgrade-adapter' },
        signal: controller.signal });
      if (response.status === 404) return {};
      if (response.ok) return { metadata: await response.json() };
      if (attempt) return { error: `HTTP ${response.status}` };
    } catch (error) {
      if (attempt) return { error: error.name === 'AbortError' ? '请求超时' : error.message };
    } finally { clearTimeout(timer); }
  }
  return {};
}

// A version written right next to the library's own name ("fflate 0.8.3", "@ppd/ffrt（v1.1.11）")
// is the version an analysis was made on. SDK platform versions are not library versions.
export function mentionedVersions(name, evaluation) {
  const names = [...new Set([name, name.split('/').pop()])].map(escapeRegex).join('|');
  const pattern = new RegExp(`(?:${names})[^\\w\\n]{0,6}?v?(\\d+\\.\\d+\\.\\d+(?:[-+][0-9A-Za-z.-]+)?)(?![\\d.])`, 'gi');
  return [...evaluation.matchAll(pattern)].map(match => match[1]).filter(version => !SDK_PLATFORM_VERSIONS.has(version));
}

const ALLOWED = { import: ['_', 'xlsx', 'csv', 'target', 'title', 'url', 'exported', 'root'], versions: ['_', 'root', 'concurrency'] };

export async function main(argv, options = {}) {
  const [command, ...rest] = argv;
  if (!command || ['help', '--help', '-h'].includes(command)) return { usage: help };
  if (!Object.hasOwn(ALLOWED, command)) throw new Error(`未知命令：${command}`);
  const args = parseArgs(rest);
  if (args._.length || Object.keys(args).some(key => !ALLOWED[command].includes(key)))
    throw new Error(`存在未知参数；可用：${ALLOWED[command].filter(key => key !== '_').map(key => `--${key}`).join(' ')}`);
  return command === 'import' ? importTable(args, options) : refreshVersions(args, options);
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(result => console.log(JSON.stringify({ ok: true, result }, null, 2)))
  .catch(error => { console.error(JSON.stringify({ ok: false, error: { code: error.code, message: error.message,
    ...(error.details ? { details: error.details } : {}) } }, null, 2)); process.exitCode = 1; });
