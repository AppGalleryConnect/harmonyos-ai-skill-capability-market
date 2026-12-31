import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../io/fs-utils.mjs';
import { errorWithCode } from './errors.mjs';
import { relativePathInside } from './paths.mjs';
import { canonicalHarmonyVersion, compareHarmonyVersions, parseVersion } from './version.mjs';

// One v3 table covers a continuous SDK interval.
export const THIRD_PARTY_ANALYSIS_FILE = 'analysis.json';
export const THIRD_PARTY_MATCH = Object.freeze({ HIT: 'HIT', LIB_NOT_FOUND: 'LIB_NOT_FOUND', TABLE_UNANALYZED: 'TABLE_UNANALYZED',
  SDK_MISMATCH: 'SDK_MISMATCH', VERSION_MISMATCH: 'VERSION_MISMATCH' });
export const defaultThirdPartyAnalysisRoot = fileURLToPath(new URL('../../../references/third-party/', import.meta.url));

const text = value => typeof value === 'string' ? value.trim() : '';
const invalid = (message, details) => errorWithCode(message, 'THIRD_PARTY_ANALYSIS_INVALID', details);
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function checkFields(record, keys, label) {
  if (!isRecord(record) || Object.keys(record).some(key => !keys.includes(key)))
    throw invalid(`分析表字段无效：${label}`);
}

function sdkVersion(value, label) {
  try {
    const parsed = parseVersion(value);
    if (canonicalHarmonyVersion(parsed) === value) return parsed;
  } catch { /* Report the owning record below. */ }
  throw invalid(`分析表需要完整 SDK 版本：${label}`);
}

function endpoint(value, label) {
  checkFields(value, ['version', 'apiLevel'], label);
  const sdk = sdkVersion(value.version, label);
  if (sdk.apiLevel !== value.apiLevel) throw invalid(`SDK 与 API 级不一致：${label}`);
  return value;
}

function readAssessment(group, name, from, target) {
  checkFields(group, ['versions', 'impacts', 'reason'], name);
  if (!Array.isArray(group.versions) || !group.versions.length)
    throw invalid(`缺少评估版本：${name}`);
  const id = thirdPartyLibraryId(name, group.versions.join(','));
  if (Object.hasOwn(group, 'reason')) {
    if (!text(group.reason) || Object.hasOwn(group, 'impacts')) throw invalid(`无影响说明无效：${id}`);
    return { reason: group.reason, impacts: [] };
  }
  if (!Array.isArray(group.impacts) || !group.impacts.length) throw invalid(`缺少行为变更：${id}`);
  const seen = new Set();
  for (const item of group.impacts) {
    checkFields(item, ['changedInSdk', 'changeIds', 'impact', 'suggestion'], id);
    const changed = sdkVersion(item.changedInSdk, id);
    if (compareHarmonyVersions(changed, from) <= 0 || compareHarmonyVersions(changed, target) > 0)
      throw invalid(`行为变更超出评估范围：${id}`);
    if (!text(item.impact) || !text(item.suggestion)) throw invalid(`缺少影响或建议：${id}`);
    if (!Array.isArray(item.changeIds) || !item.changeIds.length
      || item.changeIds.some(key => !text(key) || text(key) !== key)
      || new Set(item.changeIds).size !== item.changeIds.length)
      throw invalid(`变更条目编号无效：${id}`);
    const key = JSON.stringify([item.changedInSdk, [...item.changeIds].sort(), item.impact.trim(), item.suggestion.trim()]);
    if (seen.has(key)) throw invalid(`重复的行为变更：${id}`);
    seen.add(key);
  }
  return { impacts: group.impacts.sort((a, b) => compareHarmonyVersions(a.changedInSdk, b.changedInSdk)) };
}

export function parseThirdPartyDataset(bytes) {
  let data;
  try { data = JSON.parse(bytes.toString('utf8')); }
  catch { throw invalid('内置三方库分析表 JSON 无法解析'); }
  if (data?.schemaVersion !== 3) throw invalid('内置三方库分析表仅支持 schemaVersion 3');
  checkFields(data, ['schemaVersion', 'fromSdk', 'targetSdk', 'packages'], 'analysis.json');
  const fromSdk = endpoint(data.fromSdk, 'fromSdk');
  const targetSdk = endpoint(data.targetSdk, 'targetSdk');
  if (compareHarmonyVersions(fromSdk.version, targetSdk.version) >= 0) throw invalid('分析表 SDK 区间无效');
  if (!isRecord(data.packages)) throw invalid('分析表缺少包映射');
  const byName = new Map();
  for (const [name, pkg] of Object.entries(data.packages)) {
    checkFields(pkg, ['category', 'assessments'], name);
    if (!name || name !== name.trim() || !text(pkg.category) || !Array.isArray(pkg.assessments))
      throw invalid(`分析表包字段无效：${name}`);
    const assessments = new Map();
    for (const group of pkg.assessments) {
      const assessment = readAssessment(group, name, fromSdk.version, targetSdk.version);
      for (const version of group.versions) {
        if (!isThirdPartyAnalysisVersion(version) || assessments.has(version))
          throw invalid(`分析表版本无效或重复：${thirdPartyLibraryId(name, version)}`);
        assessments.set(version, assessment);
      }
    }
    byName.set(name, { name, category: pkg.category, assessments });
  }
  return { schemaVersion: 3, fromSdk, targetSdk, byName,
    table: { path: THIRD_PARTY_ANALYSIS_FILE, sha256: sha256(bytes) } };
}

export async function loadThirdPartyAnalysis(root = defaultThirdPartyAnalysisRoot) {
  const physicalRoot = await realpath(root);
  const file = await realpath(path.join(physicalRoot, THIRD_PARTY_ANALYSIS_FILE));
  if (relativePathInside(physicalRoot, file) === null) throw invalid('分析表物理路径越界');
  const dataset = parseThirdPartyDataset(await readFile(file));
  return { root: physicalRoot, dataset };
}

export const thirdPartyLibraryId = (name, version) => `${text(name)}@${text(version)}`;

const COMPARABLE_LIBRARY_VERSION = /^(\d+(?:\.\d+){1,3})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
export const isThirdPartyAnalysisVersion = value => typeof value === 'string' && COMPARABLE_LIBRARY_VERSION.test(value);
const numericIdentifier = /^\d+$/;

function isOlderLibraryVersion(installed, evaluated) {
  const left = COMPARABLE_LIBRARY_VERSION.exec(installed), right = COMPARABLE_LIBRARY_VERSION.exec(evaluated);
  if (!left || !right) return false;
  const leftNumbers = left[1].split('.').map(BigInt), rightNumbers = right[1].split('.').map(BigInt);
  // Two-part releases have their own numbering scheme. Never infer a patch number.
  if ((leftNumbers.length === 2) !== (rightNumbers.length === 2)) return false;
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

// Both intervals use (from, target], including channel and channel number.
export function thirdPartySdkCoverage(dataset, from, target) {
  if (!from || !target || compareHarmonyVersions(from, target) >= 0) return null;
  const start = dataset.fromSdk.version, end = dataset.targetSdk.version;
  const gaps = [];
  if (compareHarmonyVersions(from, start) < 0)
    gaps.push(`${from} → ${compareHarmonyVersions(target, start) < 0 ? target : start}`);
  if (compareHarmonyVersions(target, end) > 0)
    gaps.push(`${compareHarmonyVersions(from, end) > 0 ? from : end} → ${target}`);
  const overlaps = compareHarmonyVersions(target, start) > 0 && compareHarmonyVersions(from, end) < 0;
  return { from, target, tableFrom: start, tableTarget: end, gaps,
    status: !overlaps ? 'NONE' : gaps.length ? 'PARTIAL' : 'FULL' };
}

function closestUnaffectedVersion(record, installed, inRange) {
  let closest;
  for (const [version, { impacts }] of record.assessments) {
    if (isOlderLibraryVersion(installed, version) && (!closest || isOlderLibraryVersion(version, closest))
      && !impacts.some(inRange)) closest = version;
  }
  return closest;
}

export function matchThirdPartyAnalysis(analysis, name, version, { from, target } = {}) {
  const installed = text(version), key = text(name);
  const record = analysis.dataset.byName.get(key);
  const base = { name: key, installedVersion: installed };
  if (!record) return { ...base, status: THIRD_PARTY_MATCH.LIB_NOT_FOUND };
  if (!record.assessments.size) return { ...base, status: THIRD_PARTY_MATCH.TABLE_UNANALYZED };
  if (!from || !target || compareHarmonyVersions(from, target) >= 0)
    return { ...base, status: THIRD_PARTY_MATCH.SDK_MISMATCH };
  const start = canonicalHarmonyVersion(from), end = canonicalHarmonyVersion(target);
  const coverage = thirdPartySdkCoverage(analysis.dataset, start, end);
  // An uncovered interval is reported against the table actually consulted: a knowledge table is
  // known by the document identifier the lookup attached, anything else is the built-in table.
  const table = analysis.dataset.table.identifier ? '知识库评估表' : '内置分析表';
  const coverageNotice = coverage.gaps.length ? `${table}未完整覆盖 ${coverage.gaps.join('、')}，需自行确认。` : '';
  const inRange = item => compareHarmonyVersions(item.changedInSdk, start) > 0
    && compareHarmonyVersions(item.changedInSdk, end) <= 0;
  const assessment = record.assessments.get(installed);
  const impacts = assessment?.impacts.filter(inRange);
  const candidate = coverage.status === 'FULL' && impacts?.length !== 0
    ? closestUnaffectedVersion(record, installed, inRange) : undefined;
  const hint = candidate ? { upgradeHint: { version: candidate, targetSdk: end } } : {};
  if (!impacts) return { ...base, ...hint, status: THIRD_PARTY_MATCH.VERSION_MISMATCH,
    analysisVersions: [...record.assessments.keys()] };
  const affected = impacts.length ? true : coverage.status === 'FULL' ? false : null;
  const lines = impacts.map(item => `[${item.changedInSdk}] ${item.impact}\n适配建议：${item.suggestion}`);
  if (coverageNotice) lines.push(coverageNotice);
  if (affected === false) lines.push('本次升级区间内未发现影响该库版本的行为变更。');
  return { ...base, ...hint, status: THIRD_PARTY_MATCH.HIT, analysisVersions: [installed], analysisFrom: start,
    row: { name: key, coverageStatus: coverage.status, coverageNotice, impacts, affected,
      ...(affected === false && assessment.reason ? { reason: assessment.reason } : {}), evaluation: lines.join('\n') } };
}
