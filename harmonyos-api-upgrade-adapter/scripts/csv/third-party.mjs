import path from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { taskProject, optionalJson, updateProgress } from '../shared/platform/group-results.mjs';
import { onlyKeys, strings } from '../shared/platform/assessment-source.mjs';
import { inside } from '../shared/platform/source-scope.mjs';
import { parseCodeLocation } from '../shared/platform/paths.mjs';
import { loadThirdPartyAnalysis } from '../shared/platform/third-party-analysis.mjs';
import { thirdPartyConfirmationReason, thirdPartyCoverageOf } from '../shared/format/third-party-results.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { readThirdPartyTargetDeclarations, verifyThirdPartyInputs } from '../scanner/third-party/libs.mjs';
import { THIRD_PARTY_REVIEW_CONCLUSIONS, THIRD_PARTY_REVIEW_SOURCES, THIRD_PARTY_ROUTES, resolveThirdPartyEntries,
  scanReviewBasis, scanReviewCurrent, thirdPartyReviewValue, thirdPartyUsageFingerprint } from '../shared/platform/third-party-reviews.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';

const text = (value, field, file) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${file}；${field} 需要非空字符串`);
  return value;
};

// Both commands start from the same facts: the initial scan's inventory, the registered target and
// the landed table. The scan JSON hash is checked against the task before anything is read from it.
async function reviewContext(options) {
  const { participant } = await taskProject(options), layout = participant.outputLayout;
  const progress = await optionalJson(layout.progressPath), evidence = await optionalJson(layout.scanJson);
  if (!progress.value) throw new Error('请先运行 csv prepare 初始化进度');
  const attempt = participant.attempts.find(item => item.batchId === participant.initialBatchId);
  if (attempt?.scanJsonSha256 && evidence.hash !== attempt.scanJsonSha256) throw new Error('初始扫描JSON来源已变化或缺失');
  const resolved = evidence.value?.thirdPartyLibs
    ? resolveThirdPartyEntries(options.analysis ?? await loadThirdPartyAnalysis(), evidence.value, progress.value) : null;
  return { participant, layout, progress, resolved, state: { snapshots: [evidence, progress], inspected: { rows: [] } } };
}

const librariesOf = resolved => new Map(resolved.inventory.libs.map(lib => [`${lib.name}@${lib.version}`, lib]));
const countBy = (entries, route) => entries.filter(entry => entry.route === route).length;

function summary(participant, resolved, reviews) {
  const { entries } = resolved, byId = new Map(reviews.map(review => [review.id, review]));
  if (resolved.directOnly) {
    const needsConfirmation = entries.filter(entry => entry.route !== THIRD_PARTY_ROUTES.TARGET_MET && !byId.get(entry.id)?.conclusion)
      .map(entry => entry.id);
    return { projectKey: participant.projectKey, basis: resolved.basis, scope: resolved.inventory.scope,
      inventoryStatus: resolved.inventory.status, gaps: resolved.inventory.gaps ?? [],
      counts: { total: entries.length, table: countBy(entries, THIRD_PARTY_ROUTES.TABLE),
        affected: reviews.filter(review => review.conclusion === 'AFFECTED').length,
        notAffected: reviews.filter(review => review.conclusion === 'NOT_AFFECTED').length,
        meetsTarget: countBy(entries, THIRD_PARTY_ROUTES.TARGET_MET),
        needsConfirmation: needsConfirmation.length },
      needsConfirmation };
  }
  const pending = entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.SOURCE_SCAN && !byId.has(entry.id)).map(entry => entry.id);
  return { projectKey: participant.projectKey, basis: resolved.basis,
    counts: { total: entries.length, table: countBy(entries, THIRD_PARTY_ROUTES.TABLE), sourceScan: countBy(entries, THIRD_PARTY_ROUTES.SOURCE_SCAN),
      sourceScanPending: pending.length, listOnly: countBy(entries, THIRD_PARTY_ROUTES.LIST_ONLY), notRequired: countBy(entries, THIRD_PARTY_ROUTES.NOT_REQUIRED),
        scanned: reviews.filter(review => review.source === THIRD_PARTY_REVIEW_SOURCES.SCAN).length,
      affected: reviews.filter(review => review.conclusion === 'AFFECTED').length,
      evidenceGap: reviews.filter(review => review.conclusion === 'EVIDENCE_GAP').length },
    sourceScanPending: pending };
}

// The scan reviews that are still valid for the current state; stale ones are reported, never reused.
function currentScanReviews(resolved, prior) {
  const libraries = librariesOf(resolved), stale = [];
  const kept = (prior?.reviews ?? []).filter(review => review?.source === THIRD_PARTY_REVIEW_SOURCES.SCAN).filter(review => {
    const entry = resolved.entries.find(item => item.id === review.id);
    if (scanReviewCurrent(review, entry, resolved, thirdPartyUsageFingerprint(libraries.get(review.id)?.usage))) return true;
    stale.push(review.id);
    return false;
  });
  return { kept, stale };
}

/**
 * Compare the project's libraries with the landed analysis table. With --record the hits are written
 * to progress.thirdPartyReview verbatim, so the model never retypes a table analysis.
 * Returns { result, state }; state lets the CLI save the full result as a read-only JSON.
 */
export async function lookupThirdParty(options) {
  const { participant, progress, layout, resolved, state } = await reviewContext(options);
  if (!resolved) return { state, result: { projectKey: participant.projectKey, status: 'NO_INVENTORY', recorded: false,
    notice: '扫描结果没有三方库清单（导入 CSV、关闭清单或历史记录），无需查表', entries: [] } };
  const libraries = librariesOf(resolved);
  const pending = resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.CONFIRM);
  const { snapshots, checks } = await readThirdPartyTargetDeclarations(options.projectPath, resolved.inventory,
    pending.map(entry => libraries.get(entry.id)));
  for (const entry of pending) {
    const declaration = checks.get(entry.id);
    const coverage = thirdPartyCoverageOf(declaration, resolved.targetLevel);
    entry.targetCheck = { ...declaration, coverage, projectTargetApiLevel: resolved.targetLevel };
    if (coverage === 'MEETS_TARGET') entry.route = THIRD_PARTY_ROUTES.TARGET_MET;
  }
  if (pending.length) resolved.basis.entries = sha256(JSON.stringify(resolved.entries.map(entry => [entry.id, entry.route, entry.match])));
  const prior = progress.value.thirdPartyReview ?? null;
  const { kept, stale } = currentScanReviews(resolved, prior);
  const value = thirdPartyReviewValue(resolved, kept);
  if (options.record)
    await locked(layout, async () => {
      await unchanged(state);
      await verifyThirdPartyInputs({ files: snapshots });
      await updateProgress(progress, { ...progress.value, thirdPartyReview: value });
      state.snapshots[state.snapshots.indexOf(progress)] = await optionalJson(progress.file);
    });
  else await verifyThirdPartyInputs({ files: snapshots });
  state.snapshots.push(...snapshots);
  const byId = new Map(value.reviews.map(review => [review.id, review]));
  const entries = resolved.entries.map(({ table, ...entry }) => {
    const review = byId.get(entry.id) ?? null;
    const lib = libraries.get(entry.id);
    const details = resolved.directOnly
      ? { modules: lib.modules ?? [], confirmationReason: entry.route === THIRD_PARTY_ROUTES.TARGET_MET ? ''
        : thirdPartyConfirmationReason(lib, review, entry.match, entry.targetCheck) }
      : { usage: lib?.usage ?? null };
    return { ...entry, ...details, conclusion: review?.conclusion ?? null,
      ...(review?.source === THIRD_PARTY_REVIEW_SOURCES.SCAN ? { scanReview: review } : {}), ...(table ? { table } : {}) };
  });
  const result = { ...summary(participant, resolved, value.reviews), status: 'RESOLVED', recorded: Boolean(options.record),
    sdk: { target: resolved.targetInput, apiLevel: resolved.targetLevel },
    table: resolved.dataset ? { targetSdk: resolved.dataset.targetSdk.version, source: resolved.dataset.source.title,
      exportedAt: resolved.dataset.source.exportedAt, sha256: resolved.dataset.table.sha256 } : null,
    stale: stale.length ? stale : [],
    ...(stale.length ? { notice: '这些库的查表依据已变化，此前登记的源码分析结论不再沿用，需要重新分析并登记' } : {}),
    entries };
  return { state, result };
}

/**
 * Record the model's conclusions for the source-available libraries the table did not answer.
 * Input: { reviews: [{ id, conclusion, summary, evidence: ["<工程相对路径>:<行号>"], proposal? }] }.
 * Table hits are refreshed from the table in the same write, so one record always describes one state.
 */
export async function recordThirdPartyReview(options) {
  const context = await reviewContext(options);
  const { participant, layout, progress, state, resolved } = context;
  if (!resolved) throw new Error('当前工程的扫描结果没有三方库清单，无需登记三方库分析');
  if (resolved.directOnly) throw new Error('本任务的三方库结论通过 third-party-lookup --record 登记，未命中项由用户自行确认');
  const { value: input, snapshot } = await jsonInput(options.input);
  onlyKeys(input, ['reviews'], options.input);
  if (input.reviews !== undefined && !Array.isArray(input.reviews)) throw new Error(`${options.input}；reviews 需要数组`);
  const projectRoot = await realpath(options.projectPath);
  const scannable = new Map(resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.SOURCE_SCAN).map(entry => [entry.id, entry]));
  const seen = new Set(), accepted = new Map();
  const libraries = librariesOf(resolved);
  for (const review of input.reviews ?? []) {
    onlyKeys(review, ['id', 'conclusion', 'summary', 'evidence', 'proposal'], options.input);
    const id = text(review.id, 'reviews[].id', options.input), entry = scannable.get(id);
    if (!entry) throw new Error(`reviews 含不能登记源码分析结论的库：${id}。只能登记查表未命中且源码可用的库，id 取 third-party-lookup 输出的 <库名>@<版本>`);
    if (seen.has(id)) throw new Error(`同一次输入里库重复出现：${id}`);
    seen.add(id);
    if (!THIRD_PARTY_REVIEW_CONCLUSIONS.includes(review.conclusion)) throw new Error(`${id}；conclusion 取值为 ${THIRD_PARTY_REVIEW_CONCLUSIONS.join('、')}`);
    text(review.summary, `${id} 的 summary`, options.input);
    // An evidence gap may have no location to point at; every other conclusion must have at least one.
    const evidence = review.evidence === undefined ? [] : review.evidence;
    strings(evidence, options.input, `${id} 的 evidence`);
    for (const location of evidence) await checkEvidence(projectRoot, entry, location, id);
    if (review.conclusion !== 'EVIDENCE_GAP' && !evidence.length)
      throw new Error(`${id}；结论需要至少一条证据位置（库源码的工程相对路径与行号）`);
    if (review.conclusion === 'AFFECTED') text(review.proposal, `${id} 的 proposal（受影响时写明处理建议）`, options.input);
    else if (review.proposal !== undefined && typeof review.proposal !== 'string') throw new Error(`${id}；proposal 需要字符串`);
    accepted.set(id, { id, name: entry.name, version: entry.version, source: THIRD_PARTY_REVIEW_SOURCES.SCAN, conclusion: review.conclusion,
      summary: review.summary.trim(), evidence: evidence.map(location => location.trim()),
      ...(review.proposal?.trim() ? { proposal: review.proposal.trim() } : {}),
      basis: scanReviewBasis(resolved, thirdPartyUsageFingerprint(libraries.get(id)?.usage)) });
  }
  const kept = currentScanReviews(resolved, progress.value.thirdPartyReview ?? null).kept.filter(review => !accepted.has(review.id));
  const value = thirdPartyReviewValue(resolved, [...kept, ...accepted.values()]);
  return locked(layout, async () => {
    await unchanged(state, [snapshot]);
    await updateProgress(progress, { ...progress.value, thirdPartyReview: value });
    return summary(participant, resolved, value.reviews);
  });
}

// Evidence must point at a real file inside the library's own directory in this project.
async function checkEvidence(projectRoot, entry, location, id) {
  let parsed;
  try { parsed = parseCodeLocation(location); }
  catch { throw new Error(`${id}；证据位置格式无法识别：${location}（使用工程相对路径:行号）`); }
  const library = path.resolve(projectRoot, entry.directory ?? ''), file = path.resolve(projectRoot, parsed.file);
  if (!entry.directory || !inside(path.join(projectRoot, 'oh_modules'), library) || !inside(library, file)) throw new Error(`${id}；证据位置不在该库目录内：${location}`);
  const [physicalLibrary, physicalFile] = await Promise.all([realpath(library), realpath(file).catch(error => {
    if (error.code === 'ENOENT') throw new Error(`${id}；证据文件不存在：${location}`);
    throw error;
  })]);
  const store = await realpath(path.join(projectRoot, 'oh_modules'));
  if (!inside(projectRoot, store) || !inside(store, physicalLibrary) || !inside(physicalLibrary, physicalFile) || !(await stat(physicalFile)).isFile())
    throw new Error(`${id}；证据位置不在该库目录内：${location}`);
}
