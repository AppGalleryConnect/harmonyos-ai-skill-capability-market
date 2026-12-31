import { sha256 } from '../io/fs-utils.mjs';
import { isThirdPartyTableReview, requireFullInventory, libraryKey } from '../format/third-party-results.mjs';
import { errorWithCode } from './errors.mjs';
import { matchThirdPartyAnalysis, THIRD_PARTY_MATCH, thirdPartySdkCoverage } from './third-party-analysis.mjs';
import { apiLevelOf, canonicalHarmonyVersion, parseHarmonyVersion, parseVersion } from './version.mjs';
import { scanPlatformApis } from './scan-versions.mjs';

export const THIRD_PARTY_REVIEW_SOURCES = Object.freeze({ TABLE: 'BUILTIN_TABLE', KNOWLEDGE: 'KNOWLEDGE_TABLE' });
export const THIRD_PARTY_ROUTES = Object.freeze({ TABLE: 'TABLE', CONFIRM: 'CONFIRM', TARGET_MET: 'TARGET_MET' });

function canonical(value, platformApis) {
  try { return canonicalHarmonyVersion(parseVersion(value, platformApis)); } catch { return null; }
}

// Project configuration can omit the channel. If supplied, it must agree with the scan.
function conflictsWithScan(configured, scanned, platformApis) {
  if (!scanned || !configured) return false;
  let declared;
  try { declared = parseHarmonyVersion(configured, platformApis); } catch { return false; }
  const explicitChannel = /(?:Canary|Beta|Release)\d*$/i.test(String(configured).trim());
  const actual = canonical(scanned, platformApis);
  return !actual || canonicalHarmonyVersion(declared, explicitChannel) !== canonicalHarmonyVersion(actual, explicitChannel);
}

function reviewRange(scanMetadata, progress) {
  const versions = progress?.versions ?? {}, range = scanMetadata?.versionResolution;
  const platformApis = scanPlatformApis([range?.scanFromSdkVersion, range?.scanToSdkVersion, range?.compileSdkVersion].filter(Boolean));
  const target = String(versions.target ?? range?.scanToSdkVersion ?? '').trim();
  const apiLevel = apiLevelOf(target, platformApis);
  const from = canonical(range?.scanFromSdkVersion ?? versions.oldTarget, platformApis);
  const scanTo = canonical(range?.scanToSdkVersion ?? versions.target, platformApis);
  const scanMismatch = conflictsWithScan(versions.target, range?.scanToSdkVersion, platformApis)
    || conflictsWithScan(versions.oldTarget, range?.scanFromSdkVersion, platformApis);
  return { target, apiLevel, from, scanTo, scanMismatch };
}

export function thirdPartyLookupRange(scanMetadata, progress) {
  const range = reviewRange(scanMetadata, progress);
  if (range.scanMismatch)
    throw errorWithCode('登记的升级区间与初始扫描不一致，请按新区间新建行为扫描任务', 'THIRD_PARTY_SCAN_RANGE_MISMATCH');
  if (range.apiLevel === null)
    throw errorWithCode('工程 target 未登记或无法解析，无法核对库声明的 target API；请先用 record-versions 登记 versions.target',
      'THIRD_PARTY_TARGET_UNRESOLVED', { target: progress?.versions?.target ?? null });
  return range;
}

export function resolveThirdPartyEntries(analysis, scanMetadata, progress = {}) {
  const inventory = scanMetadata?.thirdPartyLibs;
  if (!inventory) return null;
  const range = thirdPartyLookupRange(scanMetadata, progress), targetLevel = range.apiLevel;
  const dataset = analysis.dataset;
  requireFullInventory(inventory);
  const entries = inventory.libs.map(lib => {
    const entry = { id: libraryKey(lib), name: lib.name, version: lib.version, versionResolved: Boolean(lib.versionResolved) };
    if (lib.identityConflict) return { ...entry, route: THIRD_PARTY_ROUTES.CONFIRM, match: 'IDENTITY_CONFLICT' };
    if (!lib.versionResolved) return { ...entry, route: THIRD_PARTY_ROUTES.CONFIRM, match: 'VERSION_UNRESOLVED' };
    const { status, row, analysisVersions, analysisFrom, upgradeHint } = matchThirdPartyAnalysis(analysis, lib.name, lib.version,
      { from: range.from, target: range.scanTo });
    if (status === THIRD_PARTY_MATCH.HIT)
      return { ...entry, route: THIRD_PARTY_ROUTES.TABLE, match: status, ...(upgradeHint ? { upgradeHint } : {}),
        table: { ...row, versions: analysisVersions, from: analysisFrom, targetSdk: range.scanTo } };
    return { ...entry, route: THIRD_PARTY_ROUTES.CONFIRM, match: status,
      ...(analysisVersions?.length ? { analysisVersions } : {}), ...(upgradeHint ? { upgradeHint } : {}) };
  });
  return { inventory, targetInput: range.target, targetLevel, range, dataset, entries,
    basis: { version: 2, inventoryFingerprint: inventory.fingerprint ?? null, target: range.target, apiLevel: targetLevel,
      from: range.from, scanTo: range.scanTo, dataset: dataset.table.path,
      tableSha256: dataset.table.sha256,
      // A knowledge table names the document it came from; a fallback records why the built-in table was used.
      ...(dataset.table.identifier ? { tableIdentifier: dataset.table.identifier } : {}),
      ...(analysis.fallbackReason ? { fallbackReason: analysis.fallbackReason } : {}),
      entries: sha256(JSON.stringify(entries.map(entry => [entry.id, entry.route, entry.match]))) } };
}

export const tableReview = (entry, source = THIRD_PARTY_REVIEW_SOURCES.TABLE) => ({ id: entry.id, name: entry.name, version: entry.version, source,
  conclusion: entry.table.affected === true ? 'AFFECTED' : entry.table.affected === false ? 'NOT_AFFECTED' : 'EVIDENCE_GAP',
  ...(entry.table.reason ? { reason: entry.table.reason } : {}),
  impacts: entry.table.impacts, coverageStatus: entry.table.coverageStatus, coverageNotice: entry.table.coverageNotice,
  evaluation: entry.table.evaluation, analysisVersions: entry.table.versions, analysisFrom: entry.table.from, targetSdk: entry.table.targetSdk });

// The table a lookup used: the knowledge document its basis names, or else the built-in table.
export const thirdPartyTableSource = basis => basis?.tableIdentifier ? THIRD_PARTY_REVIEW_SOURCES.KNOWLEDGE : THIRD_PARTY_REVIEW_SOURCES.TABLE;

export function thirdPartyReviewValue(resolved) {
  const source = thirdPartyTableSource(resolved.basis);
  const upgradeHints = resolved.entries.flatMap(entry => entry.upgradeHint ? [{ id: entry.id, ...entry.upgradeHint }] : []);
  const targetChecks = resolved.entries.flatMap(entry => entry.targetCheck ? [[entry.id, entry.targetCheck]] : []);
  const categories = Object.fromEntries(resolved.entries.flatMap(({ name }) => {
    const category = resolved.dataset.byName.get(name)?.category;
    return category ? [[name, category]] : [];
  }));
  const sdkCoverage = thirdPartySdkCoverage(resolved.dataset, resolved.range.from, resolved.range.scanTo);
  return { basis: resolved.basis, ...(resolved.refresh ? { refresh: resolved.refresh } : {}), sdkCoverage, routes: Object.fromEntries(resolved.entries.map(entry => [entry.id, entry.route])),
    matches: Object.fromEntries(resolved.entries.map(entry => [entry.id, entry.match])),
    ...(Object.keys(categories).length ? { categories } : {}),
    ...(targetChecks.length ? { targetChecks: Object.fromEntries(targetChecks) } : {}),
    ...(upgradeHints.length ? { upgradeHints } : {}),
    reviews: resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.TABLE).map(entry => tableReview(entry, source)) };
}

export function reviewedInventory(original, progress) {
  const review = progress?.thirdPartyReview, refresh = review?.refresh;
  if (!original || !refresh || refresh.baseline !== original.fingerprint
    || refresh.inventory?.fingerprint !== review.basis?.inventoryFingerprint) return original;
  requireFullInventory(refresh.inventory);
  return refresh.inventory;
}

export function currentThirdPartyReviews(scanMetadata, progress = {}) {
  const inventory = reviewedInventory(scanMetadata?.thirdPartyLibs, progress), record = progress?.thirdPartyReview;
  if (inventory) requireFullInventory(inventory);
  if (!Array.isArray(record?.reviews) || !inventory) return { reviews: new Map(), upgradeHints: new Map(), targetChecks: new Map(), routes: {}, matches: {}, stale: 0, routed: false,
    tableSource: THIRD_PARTY_REVIEW_SOURCES.TABLE };
  const range = reviewRange(scanMetadata, progress), basis = record.basis;
  const routed = !range.scanMismatch && basis?.version === 2 && basis.inventoryFingerprint === (inventory.fingerprint ?? null)
    && basis.target === range.target && basis.apiLevel === range.apiLevel && basis.from === range.from && basis.scanTo === range.scanTo;
  const routes = routed && record.routes && typeof record.routes === 'object' ? record.routes : {};
  const libraries = new Map((inventory.libs ?? []).map(lib => [libraryKey(lib), lib]));
  const reviews = new Map();
  let stale = 0;
  for (const review of record.reviews) {
    const route = Object.hasOwn(routes, review.id) ? routes[review.id] : null;
    const current = libraries.has(review.id) && route === THIRD_PARTY_ROUTES.TABLE && isThirdPartyTableReview(review);
    if (current) reviews.set(review.id, review);
    else stale += 1;
  }
  const upgradeHints = new Map();
  if (routed && Array.isArray(record.upgradeHints)) for (const hint of record.upgradeHints) {
    if (libraries.has(hint.id) && [THIRD_PARTY_ROUTES.TABLE, THIRD_PARTY_ROUTES.CONFIRM,
      THIRD_PARTY_ROUTES.TARGET_MET].includes(routes[hint.id]))
      upgradeHints.set(hint.id, hint);
  }
  const targetChecks = new Map();
  if (routed) for (const [id, check] of Object.entries(record.targetChecks ?? {})) {
    if (libraries.has(id) && check?.projectTargetApiLevel === range.apiLevel
      && [THIRD_PARTY_ROUTES.CONFIRM, THIRD_PARTY_ROUTES.TARGET_MET].includes(routes[id])) targetChecks.set(id, check);
  }
  return { reviews, upgradeHints, targetChecks, routes, sdkCoverage: routed ? record.sdkCoverage : null,
    // Only a record that still describes this scan can say which table the summary range came from.
    tableSource: routed ? thirdPartyTableSource(basis) : THIRD_PARTY_REVIEW_SOURCES.TABLE,
    categories: routed ? record.categories : undefined,
    matches: routed ? record.matches ?? {} : {}, stale, routed };
}
