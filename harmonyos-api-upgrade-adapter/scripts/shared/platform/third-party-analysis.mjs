import { access, readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../format/csv.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { errorWithCode } from './errors.mjs';
import { relativePathInside } from './paths.mjs';
import { canonicalHarmonyVersion, parseVersion } from './version.mjs';

// The team's third-party library analysis table, landed per target SDK under references/third-party:
// analysis.csv keeps the retained spreadsheet cells verbatim, index.json binds it to its source and target,
// and versions.json holds advisory registry versions. Applicability is tied to the analyzed row.
export const THIRD_PARTY_ANALYSIS_COLUMNS = Object.freeze({ name: 'SDK名称', scanned: '是否扫描',
  affected: '是否受升级影响', evaluation: '评估意见' });
export const THIRD_PARTY_BINDING_COLUMNS = Object.freeze({ version: '分析版本', from: '分析起始SDK' });
export const THIRD_PARTY_ANALYSIS_HEADERS = Object.freeze(Object.values(THIRD_PARTY_ANALYSIS_COLUMNS));
export const THIRD_PARTY_MATCH = Object.freeze({ HIT: 'HIT', LIB_NOT_FOUND: 'LIB_NOT_FOUND', TABLE_UNANALYZED: 'TABLE_UNANALYZED',
  SDK_MISMATCH: 'SDK_MISMATCH', VERSION_MISMATCH: 'VERSION_MISMATCH', RANGE_MISMATCH: 'RANGE_MISMATCH',
  ANALYSIS_UNBOUND: 'ANALYSIS_UNBOUND' });
export const defaultThirdPartyAnalysisRoot = fileURLToPath(new URL('../../../references/third-party/', import.meta.url));

const SHA256 = /^[0-9a-f]{64}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, LIBRARY_VERSION = /^\d+(?:\.\d+){2,3}(?:[-+][0-9A-Za-z.-]+)?$/;
const text = value => typeof value === 'string' ? value.trim() : '';
const invalid = (message, details) => errorWithCode(message, 'THIRD_PARTY_ANALYSIS_INVALID', details);
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function safeRelative(value, label) {
  if (typeof value !== 'string' || !value.trim() || path.posix.isAbsolute(value) || path.win32.isAbsolute(value)
    || value.split(/[\\/]/).some(part => !part || part === '.' || part === '..'))
    throw invalid(`${label} 必须是目录内的相对路径`);
  return value.replaceAll('\\', '/');
}

// 是否扫描 / 是否受升级影响 carry 是 / 否 / blank; anything else is a data problem, not a third state.
function flag(value, header) {
  const item = text(value);
  if (item === '是') return true;
  if (item === '否') return false;
  if (item === '') return null;
  throw invalid(`「${header}」取值无法识别：${item}`);
}

export function analysisColumns(headers, declared = {}) {
  if (headers.some(header => !header.trim()) || new Set(headers).size !== headers.length)
    throw invalid('分析表存在空白或重复表头');
  const known = { ...THIRD_PARTY_ANALYSIS_COLUMNS, ...THIRD_PARTY_BINDING_COLUMNS };
  const columns = {};
  for (const [role, fallback] of Object.entries(known)) {
    const header = declared[role] ?? fallback;
    if (typeof header !== 'string' || !headers.includes(header)) {
      if (Object.hasOwn(declared, role) || role === 'name') throw invalid(`分析表表头与列映射不一致：${role}`);
    } else columns[role] = header;
  }
  if (new Set(Object.values(columns)).size !== Object.keys(columns).length) throw invalid('分析集列映射存在重复表头');
  return columns;
}

export function analysisRowFingerprint({ name, scanned, affected, evaluation }) {
  return sha256(JSON.stringify([name, scanned, affected, evaluation]));
}

export function analysisBinding(version, from) {
  const evaluatedVersion = text(version);
  if (!isThirdPartyAnalysisVersion(evaluatedVersion)) return null;
  const binding = { version: evaluatedVersion };
  if (text(from)) {
    try { binding.from = canonicalHarmonyVersion(parseVersion(text(from))); }
    catch { /* A historical starting SDK is optional metadata. */ }
  }
  return binding;
}

export async function loadThirdPartyDataset(root, name) {
  const dir = path.join(root, name), indexFile = path.join(dir, 'index.json');
  const index = JSON.parse(await readFile(indexFile, 'utf8'));
  if (index?.schemaVersion !== 1) throw invalid(`分析集索引版本不受支持：${name}`);
  const source = { title: text(index.source?.title), url: text(index.source?.url),
    exportedAt: text(index.source?.exportedAt), sha256: text(index.source?.sha256) };
  if (!source.title || !DATE.test(source.exportedAt) || !SHA256.test(source.sha256))
    throw invalid(`分析集来源信息不完整：${name}`);
  const tablePath = safeRelative(index.table?.path, 'table.path'), tableSha256 = text(index.table?.sha256);
  if (!SHA256.test(tableSha256) || !Number.isSafeInteger(index.table?.rows) || index.table.rows < 0)
    throw invalid(`分析集表格登记无效：${name}`);
  if (!isRecord(index.table?.columns) || !text(index.table.columns.name)) throw invalid(`分析集列映射缺少 name：${name}`);
  let target;
  try { target = parseVersion(index.targetSdk?.version); }
  catch { throw invalid(`分析集目标 SDK 无法解析：${name}`); }
  if (target.apiLevel !== index.targetSdk?.apiLevel || target.platformVersion !== name)
    throw invalid(`分析集目标 SDK 与目录名或 API 级不一致：${name}`);
  const csvFile = path.join(dir, ...tablePath.split('/'));
  const [physicalRoot, physicalFile] = await Promise.all([realpath(root), realpath(csvFile)]);
  if (relativePathInside(physicalRoot, physicalFile) === null) throw invalid(`分析表物理路径越界：${name}`);
  const bytes = await readFile(physicalFile);
  if (sha256(bytes) !== tableSha256) throw invalid(`内置三方库分析表哈希不一致：${name}/${tablePath}`);
  const { headers, rows } = parseCsv(bytes.toString('utf8'));
  const columns = analysisColumns(headers, index.table.columns);
  if (rows.length !== index.table.rows) throw invalid(`分析表行数与索引登记不一致：${name}`);
  const byName = new Map();
  const records = rows.map((row, position) => {
    const record = { name: text(row[columns.name]),
      scanned: flag(row[columns.scanned], columns.scanned), affected: flag(row[columns.affected], columns.affected),
      evaluation: row[columns.evaluation] ?? '', versions: [] };
    if (!record.name) throw invalid(`分析表第 ${position + 2} 行库名为空：${name}`);
    if (byName.has(record.name)) throw invalid(`分析表库名重复：${record.name}`);
    // Older datasets may contain unscanned rows. Keep them readable without treating them as analysis.
    record.analyzed = record.scanned === true;
    const reviewed = Object.hasOwn(index.analysisBindings ?? {}, record.name) ? index.analysisBindings[record.name] : null;
    const explicit = text(row[columns.version]);
    record.binding = null;
    if (explicit) record.binding = analysisBinding(explicit, row[columns.from]);
    else if (reviewed) {
      // Previous indexes included the remarks cell in the hash, even when it was empty.
      const legacyHash = sha256(JSON.stringify([record.name, record.scanned, record.affected, record.evaluation,
        row[index.table.columns.remarks ?? '备注'] ?? '']));
      if (reviewed.rowSha256 === analysisRowFingerprint(record) || reviewed.rowSha256 === legacyHash)
        record.binding = analysisBinding(reviewed.version, text(row[columns.from]) || reviewed.from);
    }
    byName.set(record.name, record);
    return record;
  });
  const aliases = new Map();
  if (index.aliases !== undefined && !isRecord(index.aliases)) throw invalid(`分析集别名登记无效：${name}`);
  for (const [alias, targetName] of Object.entries(index.aliases ?? {})) {
    const from = text(alias), to = text(targetName);
    if (!from || typeof targetName !== 'string' || !to || from === to) throw invalid(`别名登记无效：${alias}`);
    // An alias points to related notes. A row with its own evaluation has precedence.
    if (!byName.get(to)?.evaluation.trim()) throw invalid(`别名 ${from} 指向的行不存在或没有评估意见：${to}`);
    if (byName.get(from)?.evaluation.trim()) throw invalid(`别名 ${from} 自身已有评估意见，不能再指向 ${to}`);
    aliases.set(from, to);
  }
  for (const record of records)
    if (record.analyzed && !record.evaluation.trim() && !aliases.has(record.name)) record.binding = null;
  return { name, dir, indexFile, csvFile, columns, source, aliases, rows: records, byName,
    table: { path: tablePath, sha256: tableSha256, rows: records.length },
    targetSdk: { version: index.targetSdk.version, apiLevel: target.apiLevel, platformVersion: target.platformVersion } };
}

async function loadVersions(root) {
  const file = path.join(root, 'versions.json');
  try { await access(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const data = JSON.parse(await readFile(file, 'utf8'));
  if (data?.schemaVersion !== 1 || !DATE.test(text(data.checkedAt)) || !isRecord(data.packages) || !isRecord(data.registries))
    throw invalid('versions.json 格式无效');
  const registries = Object.keys(data.registries).sort();
  if (!registries.length) throw invalid('versions.json 没有登记仓库地址');
  const packages = new Map();
  for (const [name, entry] of Object.entries(data.packages)) {
    if (!text(name) || !isRecord(entry)) throw invalid(`versions.json 条目无效：${name}`);
    // ohpm and npm can publish different "latest" versions of the same package, and a project gets
    // the one its registry hands out, so every registry's latest is kept.
    const versions = [];
    for (const [registry, version] of Object.entries(entry)) {
      if (!registries.includes(registry) || !LIBRARY_VERSION.test(text(version))) throw invalid(`versions.json 条目无效：${name}`);
      versions.push(text(version));
    }
    if (!versions.length) throw invalid(`versions.json 条目无效：${name}`);
    packages.set(text(name), { versions, byRegistry: entry });
  }
  return { file, checkedAt: text(data.checkedAt), registries, packages };
}

const pathExists = async file => {
  try { await access(file); return true; } catch { return false; }
};

/**
 * Load every landed analysis set. A missing root is a skill without the table, not an error.
 */
export async function loadThirdPartyAnalysis(root = defaultThirdPartyAnalysisRoot) {
  let physicalRoot;
  try { physicalRoot = await realpath(root); }
  catch (error) {
    if (error.code === 'ENOENT') return { root, datasets: [], versions: null, lookup: () => null };
    throw error;
  }
  const datasets = [];
  for (const entry of (await readdir(physicalRoot, { withFileTypes: true })).filter(item => item.isDirectory()).map(item => item.name).sort())
    if (await pathExists(path.join(physicalRoot, entry, 'index.json'))) datasets.push(await loadThirdPartyDataset(physicalRoot, entry));
  if (new Set(datasets.map(item => item.targetSdk.apiLevel)).size !== datasets.length)
    throw invalid('多个分析集声明了同一个目标 SDK');
  const versions = await loadVersions(physicalRoot);
  for (const dataset of datasets) for (const row of dataset.rows) row.versions = versions?.packages.get(row.name)?.versions ?? [];
  // With several analysis sets the one written for the task's target is consulted first, so the
  // same library resolves to the conclusion that applies to that target.
  const lookup = (name, { apiLevel = null } = {}) => {
    const key = text(name);
    const ordered = apiLevel === null ? datasets
      : [...datasets].sort((left, right) => Number(right.targetSdk.apiLevel === apiLevel) - Number(left.targetSdk.apiLevel === apiLevel));
    for (const dataset of ordered) {
      const targetName = dataset.aliases.get(key), own = dataset.byName.get(key);
      // Alias text is advisory. A different package needs its own evidence before a match.
      if (targetName && dataset.byName.get(targetName))
        return { row: dataset.byName.get(targetName), dataset, alias: true };
      if (own) return { row: own, dataset };
    }
    return null;
  };
  return { root: physicalRoot, datasets, versions, lookup };
}

export const selectThirdPartyDataset = (analysis, apiLevel) =>
  analysis.datasets.find(dataset => dataset.targetSdk.apiLevel === apiLevel) ?? null;

export const thirdPartyLibraryId = (name, version) => `${text(name)}@${text(version)}`;

const publicRow = row => ({ name: row.name, scanned: row.scanned, affected: row.affected,
  evaluation: row.evaluation, latestVersions: row.versions });

const COMPARABLE_LIBRARY_VERSION = /^(\d+\.\d+\.\d+(?:\.\d+)?)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
export const isThirdPartyAnalysisVersion = value => typeof value === 'string' && COMPARABLE_LIBRARY_VERSION.test(value);
const numericIdentifier = /^\d+$/;

function isOlderLibraryVersion(installed, evaluated) {
  const left = COMPARABLE_LIBRARY_VERSION.exec(installed), right = COMPARABLE_LIBRARY_VERSION.exec(evaluated);
  if (!left || !right) return false;
  const leftNumbers = left[1].split('.').map(BigInt), rightNumbers = right[1].split('.').map(BigInt);
  for (let index = 0; index < Math.max(leftNumbers.length, rightNumbers.length); index += 1) {
    const number = leftNumbers[index] ?? 0n;
    const other = rightNumbers[index] ?? 0n;
    if (number !== other) return number < other;
  }
  const leftTag = left[2], rightTag = right[2];
  if (!leftTag || !rightTag) return Boolean(leftTag && !rightTag);
  const leftParts = leftTag.split('.'), rightParts = rightTag.split('.');
  for (const [index, part] of leftParts.entries()) {
    const other = rightParts[index];
    if (other === undefined) return false;
    if (part === other) continue;
    const numeric = numericIdentifier.test(part), otherNumeric = numericIdentifier.test(other);
    if (numeric !== otherNumeric) return numeric;
    if (!numeric) return part < other;
    if (BigInt(part) !== BigInt(other)) return BigInt(part) < BigInt(other);
  }
  return leftParts.length < rightParts.length;
}

/**
 * Compare one installed library with the table. An analysis only applies to the exact library
 * versions it is bound to and to the target SDK its set was written for.
 */
export function matchThirdPartyAnalysis(analysis, name, version, { apiLevel = null, target = null } = {}) {
  const installed = text(version), found = analysis.lookup(name, { apiLevel });
  const base = { requestedName: text(name), name: found?.row.name ?? text(name), installedVersion: installed };
  if (!found) return { ...base, status: THIRD_PARTY_MATCH.LIB_NOT_FOUND };
  const { row, dataset } = found;
  const details = { ...base, row: publicRow(row) };
  if (!row.analyzed || !row.evaluation.trim()) return { ...details, status: THIRD_PARTY_MATCH.TABLE_UNANALYZED };
  if (apiLevel === null || dataset.targetSdk.apiLevel !== apiLevel)
    return { ...details, status: THIRD_PARTY_MATCH.SDK_MISMATCH };
  if (!row.binding || found.alias) return { ...details, status: THIRD_PARTY_MATCH.ANALYSIS_UNBOUND };
  const { version: evaluatedVersion, from: analysisFrom } = row.binding;
  const bound = { ...details, analysisVersions: [evaluatedVersion], analysisFrom };
  if (dataset.targetSdk.version !== target) return { ...bound, status: THIRD_PARTY_MATCH.SDK_MISMATCH };
  if (evaluatedVersion !== installed) {
    const eligible = row.affected === false && isOlderLibraryVersion(installed, evaluatedVersion);
    return { ...bound, status: THIRD_PARTY_MATCH.VERSION_MISMATCH,
      ...(eligible ? { upgradeHint: { version: evaluatedVersion, targetSdk: dataset.targetSdk.version } } : {}) };
  }
  return { ...bound, status: THIRD_PARTY_MATCH.HIT };
}
