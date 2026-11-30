import { sha256 } from '../io/fs-utils.mjs';
import { classifyThirdPartyCoverage, THIRD_PARTY_DIRECT_SCOPE } from '../format/third-party-results.mjs';
import { errorWithCode } from './errors.mjs';
import { matchThirdPartyAnalysis, selectThirdPartyDataset, THIRD_PARTY_MATCH, thirdPartyLibraryId } from './third-party-analysis.mjs';
import { apiLevelOf, canonicalHarmonyVersion } from './version.mjs';

// Third-party library reviews have no rowId. A library that matches the landed analysis table gets
// its analysis copied verbatim by the tool; a source-available library that does not match is
// analyzed by the model against the usage candidates and recorded under the same identity. Both
// live in progress.thirdPartyReview, one review per installed library.
export const THIRD_PARTY_REVIEW_SOURCES = Object.freeze({ TABLE: 'BUILTIN_TABLE', SCAN: 'SOURCE_SCAN' });
export const THIRD_PARTY_REVIEW_CONCLUSIONS = Object.freeze(['NOT_AFFECTED', 'AFFECTED', 'EVIDENCE_GAP']);
export const THIRD_PARTY_ROUTES = Object.freeze({ TABLE: 'TABLE', SOURCE_SCAN: 'SOURCE_SCAN', LIST_ONLY: 'LIST_ONLY',
  NOT_REQUIRED: 'NOT_REQUIRED', CONFIRM: 'CONFIRM', TARGET_MET: 'TARGET_MET' });
export const thirdPartyConclusionLabels = Object.freeze({ NOT_AFFECTED: '不受影响', AFFECTED: '受影响', EVIDENCE_GAP: '证据不足' });
export const thirdPartyRouteLabels = Object.freeze({ TABLE: '取内置分析表', SOURCE_SCAN: '按库源码分析', LIST_ONLY: '仅列举',
  NOT_REQUIRED: '已达标，无需分析', CONFIRM: '需自行确认', TARGET_MET: '库 target API 已达标' });

function canonical(value) {
  try { return canonicalHarmonyVersion(value); } catch { return null; }
}

function reviewRange(scanMetadata, progress) {
  const versions = progress?.versions ?? {}, range = scanMetadata?.versionResolution;
  const target = String(versions.target ?? '').trim(), apiLevel = apiLevelOf(versions.target);
  const from = canonical(range?.scanFromSdkVersion ?? versions.oldTarget);
  const scanTo = canonical(range?.scanToSdkVersion ?? versions.target);
  const scanMismatch = Boolean(range?.scanToSdkVersion && apiLevelOf(range.scanToSdkVersion) !== apiLevel
    || range?.scanFromSdkVersion && apiLevelOf(versions.oldTarget) !== null
      && apiLevelOf(range.scanFromSdkVersion) !== apiLevelOf(versions.oldTarget));
  return { target, apiLevel, from, scanTo, scanMismatch };
}

/**
 * Compare every inventoried library with the landed table and decide what each one needs next.
 * New inventories use CSV first. Older inventories retain the original target-coverage routing.
 */
export function resolveThirdPartyEntries(analysis, scanMetadata, progress = {}) {
  const inventory = scanMetadata?.thirdPartyLibs;
  if (!inventory) return null;
  const targetInput = progress?.versions?.target, range = reviewRange(scanMetadata, progress), targetLevel = range.apiLevel;
  if (targetLevel === null)
    throw errorWithCode('工程 target 未登记或无法解析，无法对照内置三方库分析表；请先用 record-versions 登记 versions.target',
      'THIRD_PARTY_TARGET_UNRESOLVED', { target: targetInput ?? null });
  if (range.scanMismatch)
    throw errorWithCode('登记的升级区间与初始扫描不一致，请按新区间新建行为扫描任务', 'THIRD_PARTY_SCAN_RANGE_MISMATCH');
  const dataset = selectThirdPartyDataset(analysis, targetLevel);
  const directOnly = inventory.scope === THIRD_PARTY_DIRECT_SCOPE;
  const rows = directOnly ? inventory.libs ?? [] : classifyThirdPartyCoverage(inventory.libs ?? [], targetInput).rows;
  const entries = rows.map(lib => {
    const identity = { id: thirdPartyLibraryId(lib.name, lib.version), name: lib.name, version: lib.version };
    const entry = directOnly ? { ...identity, versionResolved: Boolean(lib.versionResolved) } : { ...identity, coverage: lib.coverage,
      form: lib.form ?? null, sourceAvailable: lib.form === 'SOURCE', directory: lib.directory ?? null,
      readStatus: lib.readStatus ?? null, targetApiLevel: lib.targetApiLevel ?? null };
    if (directOnly && !lib.versionResolved)
      return { ...entry, route: THIRD_PARTY_ROUTES.CONFIRM, match: 'VERSION_UNRESOLVED' };
    if (lib.coverage === 'MEETS_TARGET') return { ...entry, route: THIRD_PARTY_ROUTES.NOT_REQUIRED, match: null };
    const { status, row, analysisVersions, analysisFrom, upgradeHint } = matchThirdPartyAnalysis(analysis, lib.name, lib.version,
      { apiLevel: targetLevel, target: range.scanTo });
    if (status === THIRD_PARTY_MATCH.HIT)
      return { ...entry, route: THIRD_PARTY_ROUTES.TABLE, match: status, table: { name: row.name,
        affected: row.affected, evaluation: row.evaluation, versions: analysisVersions, from: analysisFrom, targetSdk: dataset.targetSdk.version } };
    return { ...entry, route: directOnly ? THIRD_PARTY_ROUTES.CONFIRM
      : entry.sourceAvailable ? THIRD_PARTY_ROUTES.SOURCE_SCAN : THIRD_PARTY_ROUTES.LIST_ONLY, match: status,
      ...(analysisVersions?.length ? { analysisVersions, analysisFrom } : {}),
      ...(upgradeHint && (directOnly || ['OK', 'MODULE_JSON_MISSING', 'MODULE_JSON_UNPARSABLE'].includes(lib.readStatus)) ? { upgradeHint } : {}),
      ...(row?.evaluation && status !== THIRD_PARTY_MATCH.TABLE_UNANALYZED ? { tableHint: row.evaluation } : {}) };
  });
  return { inventory, directOnly, targetInput: range.target, targetLevel, range, dataset, entries,
    basis: { version: 2, inventoryFingerprint: inventory.fingerprint ?? null, target: range.target, apiLevel: targetLevel,
      from: range.from, scanTo: range.scanTo, dataset: dataset?.name ?? null,
      tableSha256: dataset?.table.sha256 ?? null,
      entries: sha256(JSON.stringify(entries.map(entry => [entry.id, entry.route, entry.match]))) } };
}

export const tableReview = entry => ({ id: entry.id, name: entry.name, version: entry.version, source: THIRD_PARTY_REVIEW_SOURCES.TABLE,
  conclusion: entry.table.affected === true ? 'AFFECTED' : entry.table.affected === false ? 'NOT_AFFECTED' : null,
  evaluation: entry.table.evaluation, analysisVersions: entry.table.versions, analysisFrom: entry.table.from, targetSdk: entry.table.targetSdk });

// A table review is only as current as the lookup it came from; a scan review is tied to the target
// SDK and the usage candidates the model actually read.
export const thirdPartyUsageFingerprint = usage => usage ? sha256(JSON.stringify(usage)) : null;

export const scanReviewBasis = (resolved, usageFingerprint) =>
  ({ version: 2, target: resolved.targetInput, apiLevel: resolved.targetLevel, from: resolved.range.from,
    scanTo: resolved.range.scanTo, usageFingerprint: usageFingerprint ?? null });

export function scanReviewCurrent(review, entry, target, usageFingerprint) {
  return Boolean(review && entry?.route === THIRD_PARTY_ROUTES.SOURCE_SCAN && review.basis
    && review.basis.version === 2 && review.basis.from === target.range.from && review.basis.scanTo === target.range.scanTo
    && review.basis.target === target.targetInput && review.basis.apiLevel === target.targetLevel
    && (review.basis.usageFingerprint ?? null) === (usageFingerprint ?? null));
}

/** The complete record for the current state: where every library was routed, fresh table hits,
 * then the model's scan reviews in entry order. */
export function thirdPartyReviewValue(resolved, scanReviews = []) {
  const byId = new Map(scanReviews.map(review => [review.id, review]));
  const upgradeHints = resolved.entries.flatMap(entry => entry.upgradeHint ? [{ id: entry.id, ...entry.upgradeHint }] : []);
  const targetChecks = resolved.entries.flatMap(entry => entry.targetCheck ? [[entry.id, entry.targetCheck]] : []);
  return { basis: resolved.basis, routes: Object.fromEntries(resolved.entries.map(entry => [entry.id, entry.route])),
    ...(resolved.directOnly ? { matches: Object.fromEntries(resolved.entries.map(entry => [entry.id, entry.match])) } : {}),
    ...(targetChecks.length ? { targetChecks: Object.fromEntries(targetChecks) } : {}),
    ...(upgradeHints.length ? { upgradeHints } : {}),
    reviews: [...resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.TABLE).map(tableReview),
      ...resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.SOURCE_SCAN && byId.has(entry.id)).map(entry => byId.get(entry.id))] };
}

/** The recorded reviews as written, with their counts; null when nothing was recorded. */
export function readThirdPartyReview(scanMetadata, progress = {}) {
  const record = progress?.thirdPartyReview;
  if (!record || !Array.isArray(record.reviews)) return null;
  const reviews = new Map(record.reviews.map(review => [review.id, review]));
  return { record, reviews,
    counts: { table: record.reviews.filter(review => review.source === THIRD_PARTY_REVIEW_SOURCES.TABLE).length,
      scanned: record.reviews.filter(review => review.source === THIRD_PARTY_REVIEW_SOURCES.SCAN).length,
      affected: record.reviews.filter(review => review.conclusion === 'AFFECTED').length,
      evidenceGap: record.reviews.filter(review => review.conclusion === 'EVIDENCE_GAP').length } };
}

/**
 * Read the recorded reviews for the report and the result CSV. A review is only returned while it
 * still describes this scan: the record must come from the same inventory and target, a table
 * review must still be routed to the table, and a scan review must still describe the same usage
 * candidates. Everything else is counted as stale.
 */
export function currentThirdPartyReviews(scanMetadata, progress = {}) {
  const read = readThirdPartyReview(scanMetadata, progress), inventory = scanMetadata?.thirdPartyLibs;
  if (!read || !inventory) return { reviews: new Map(), upgradeHints: new Map(), targetChecks: new Map(), routes: {}, matches: {}, stale: 0, routed: false };
  const range = reviewRange(scanMetadata, progress), basis = read.record.basis;
  const routed = !range.scanMismatch && basis?.version === 2 && basis.inventoryFingerprint === (inventory.fingerprint ?? null)
    && basis.target === range.target && basis.apiLevel === range.apiLevel && basis.from === range.from && basis.scanTo === range.scanTo;
  const routes = routed && read.record.routes && typeof read.record.routes === 'object' ? read.record.routes : {};
  const libraries = new Map((inventory.libs ?? []).map(lib => [thirdPartyLibraryId(lib.name, lib.version), lib]));
  const reviews = new Map();
  let stale = 0;
  for (const review of read.record.reviews) {
    const route = Object.hasOwn(routes, review.id) ? routes[review.id] : null;
    const current = route !== null && (review.source === THIRD_PARTY_REVIEW_SOURCES.TABLE ? route === THIRD_PARTY_ROUTES.TABLE
      : scanReviewCurrent(review, { route }, { targetInput: range.target, targetLevel: range.apiLevel, range }, thirdPartyUsageFingerprint(libraries.get(review.id)?.usage)));
    if (current) reviews.set(review.id, review);
    else stale += 1;
  }
  const upgradeHints = new Map();
  if (routed && Array.isArray(read.record.upgradeHints)) for (const hint of read.record.upgradeHints) {
    if (libraries.has(hint.id) && [THIRD_PARTY_ROUTES.SOURCE_SCAN, THIRD_PARTY_ROUTES.LIST_ONLY, THIRD_PARTY_ROUTES.CONFIRM,
      THIRD_PARTY_ROUTES.TARGET_MET].includes(routes[hint.id]))
      upgradeHints.set(hint.id, hint);
  }
  const targetChecks = new Map();
  if (routed && inventory.scope === THIRD_PARTY_DIRECT_SCOPE) for (const [id, check] of Object.entries(read.record.targetChecks ?? {})) {
    if (libraries.has(id) && check?.projectTargetApiLevel === range.apiLevel
      && [THIRD_PARTY_ROUTES.CONFIRM, THIRD_PARTY_ROUTES.TARGET_MET].includes(routes[id])) targetChecks.set(id, check);
  }
  return { reviews, upgradeHints, targetChecks, routes, matches: routed ? read.record.matches ?? {} : {}, stale, routed };
}
