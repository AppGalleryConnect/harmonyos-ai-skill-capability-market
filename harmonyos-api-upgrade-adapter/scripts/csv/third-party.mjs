import { isDeepStrictEqual } from 'node:util';
import { initialProjectProgress, readProjectScan, taskProject, optionalJson, readProgress, updateProgress } from '../shared/platform/group-results.mjs';
import { loadThirdPartyAnalysis } from '../shared/platform/third-party-analysis.mjs';
import { loadThirdPartyTable } from '../knowledge/third-party-source.mjs';
import { requireFullInventory, libraryKey, thirdPartyConfirmationReason, thirdPartyCoverageOf } from '../shared/format/third-party-results.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { readThirdPartyTargetDeclarations, refreshThirdPartyInventory, scannedTarget, verifyThirdPartyInputs } from '../scanner/third-party/libs.mjs';
import { THIRD_PARTY_ROUTES, resolveThirdPartyEntries,
  thirdPartyLookupRange, thirdPartyReviewValue, thirdPartyTableSource } from '../shared/platform/third-party-reviews.mjs';
import { locked, unchanged } from './storage.mjs';

async function reviewContext(options) {
  const { task, participant } = await taskProject(options), layout = participant.outputLayout;
  const progress = await readProgress(layout.progressPath), evidence = await optionalJson(layout.scanJson);
  if (!progress.value && !options.automatic) throw new Error('请先运行 csv prepare 初始化进度');
  const attempt = participant.attempts.find(item => item.batchId === participant.initialBatchId);
  if (attempt?.scanJsonSha256 && evidence.hash !== attempt.scanJsonSha256) throw new Error('初始扫描JSON来源已变化或缺失');
  // Imported CSV tasks can carry a verified scan JSON alongside the original CSV.
  const imported = !evidence.value && attempt?.source?.files?.length ? await readProjectScan(participant, options.mode) : null;
  const metadata = imported?.scanMetadata ?? evidence.value;
  const inventory = metadata?.thirdPartyLibs;
  if (options.automatic && !inventory?.libs?.length && !inventory?.lockHash) return { participant };
  let resolved = null, refresh;
  if (inventory) {
    requireFullInventory(inventory);
    if (options.automatic) {
      try { thirdPartyLookupRange(metadata, progress.value ?? {}); }
      catch (error) {
        if (error.code === 'THIRD_PARTY_TARGET_UNRESOLVED') return { participant };
        throw error;
      }
      if (!progress.value) progress.value = initialProjectProgress(task, participant, imported ?? await readProjectScan(participant, options.mode));
    }
    if (inventory.lockHash) refresh = await refreshThirdPartyInventory(participant.projectRoot, inventory);
    const active = refresh?.summary ?? inventory;
    let analysis = options.analysis;
    if (!analysis && (options.automatic || active.libs.some(lib => lib.versionResolved))) {
      if (!options.automatic) thirdPartyLookupRange(metadata, progress.value);
      analysis = await (options.getAnalysis?.() ?? loadThirdPartyTable(options.callMcp));
    }
    resolved = resolveThirdPartyEntries(analysis ?? await loadThirdPartyAnalysis(), { ...metadata, thirdPartyLibs: active }, progress.value);
    if (refresh?.summary && (active.fingerprint !== inventory.fingerprint || active.recheck)) {
      resolved.refresh = { baseline: inventory.fingerprint, inventory: active };
    }
  }
  return { participant, layout, progress, resolved, refresh, state: { snapshots: [evidence, progress, ...(refresh?.files ?? []), ...(imported?.snapshots ?? [])], inspected: { rows: [] } } };
}

const librariesOf = resolved => new Map(resolved.inventory.libs.map(lib => [libraryKey(lib), lib]));
const countBy = (entries, route) => entries.filter(entry => entry.route === route).length;

function summary(participant, resolved, reviews) {
  const { entries } = resolved, byId = new Map(reviews.map(review => [review.id, review]));
  const needsConfirmation = entries.filter(entry => entry.route !== THIRD_PARTY_ROUTES.TARGET_MET && !['AFFECTED', 'NOT_AFFECTED'].includes(byId.get(entry.id)?.conclusion))
    .map(entry => entry.id);
  return { projectKey: participant.projectKey, basis: resolved.basis, scope: resolved.inventory.scope,
    recheck: resolved.inventory.recheck, inventoryStatus: resolved.inventory.status, gaps: resolved.inventory.gaps ?? [],
    counts: { total: entries.length, table: countBy(entries, THIRD_PARTY_ROUTES.TABLE),
      affected: reviews.filter(review => review.conclusion === 'AFFECTED').length,
      notAffected: reviews.filter(review => review.conclusion === 'NOT_AFFECTED').length,
      meetsTarget: countBy(entries, THIRD_PARTY_ROUTES.TARGET_MET),
      needsConfirmation: needsConfirmation.length },
    needsConfirmation };
}

/**
 * Compare the project's libraries with the landed analysis table. With --record the hits are written
 * to progress.thirdPartyReview verbatim, so the model never retypes a table analysis.
 * Returns { result, state }; state lets the CLI save the full result as a read-only JSON.
 */
export async function lookupThirdParty(options) {
  return runLookup(options);
}

export async function ensureThirdPartyReview(options) {
  if (options.mode !== 'upgrade') return;
  return runLookup({ ...options, automatic: true, record: true });
}

async function runLookup(options) {
  const { participant, progress, layout, resolved, refresh, state } = await reviewContext(options);
  if (!resolved && options.automatic) return;
  if (!resolved) return { state, result: { projectKey: participant.projectKey, status: 'NO_INVENTORY', recorded: false,
    notice: '扫描结果没有三方库清单（导入 CSV 或关闭清单），无需查表', entries: [] } };
  const libraries = librariesOf(resolved);
  // Declaration evidence belongs to the installation, regardless of the assessment route.
  const missing = [...libraries.values()].filter(lib => !refresh?.summary && !lib.moduleHash);
  const { snapshots, checks } = await readThirdPartyTargetDeclarations(options.projectPath, resolved.inventory, missing);
  for (const [id, lib] of libraries) {
    if (!checks.has(id)) checks.set(id, scannedTarget(lib));
  }
  applyTargetChecks(resolved, checks);
  const value = thirdPartyReviewValue(resolved);
  if (refresh) await verifyThirdPartyInputs(refresh);
  if (options.automatic && isDeepStrictEqual(progress.value.thirdPartyReview, JSON.parse(JSON.stringify(value))))
    return refresh?.files;
  if (options.record)
    await locked(layout, async () => {
      await unchanged(state);
      await verifyThirdPartyInputs({ files: snapshots });
      await updateProgress(progress, { ...progress.value, thirdPartyReview: value });
      state.snapshots[state.snapshots.indexOf(progress)] = await readProgress(progress.file);
    });
  else await verifyThirdPartyInputs({ files: snapshots });
  if (options.automatic) return refresh?.files;
  state.snapshots.push(...snapshots);
  const byId = new Map(value.reviews.map(review => [review.id, review]));
  const entries = resolved.entries.map(({ table, ...entry }) => {
    const review = byId.get(entry.id) ?? null;
    const lib = libraries.get(entry.id);
    const declaration = lib.readStatus || lib.targetApiLevel != null ? scannedTarget(lib) : checks.get(entry.id);
    const details = { readStatus: declaration.readStatus, targetApiLevel: declaration.targetApiLevel,
      apiVersions: lib.apiVersions ?? { targetAPIVersion: declaration.targetAPIVersion ?? null },
      modules: lib.modules ?? [], dependencyType: lib.dependencyType, parents: lib.parents, dependencyPaths: lib.dependencyPaths, confirmationReason: entry.route === THIRD_PARTY_ROUTES.TARGET_MET ? ''
        : thirdPartyConfirmationReason(lib, review, entry.match, entry.targetCheck) };
    return { ...entry, ...details, conclusion: review?.conclusion ?? null,
      ...(table ? { table } : {}) };
  });
  const result = { ...summary(participant, resolved, value.reviews), status: 'RESOLVED', recorded: Boolean(options.record),
    sdk: { target: resolved.targetInput, apiLevel: resolved.targetLevel },
    table: { fromSdk: resolved.dataset.fromSdk.version, targetSdk: resolved.dataset.targetSdk.version,
      source: thirdPartyTableSource(resolved.basis),
      sha256: resolved.dataset.table.sha256 },
    entries };
  return { state, result };
}


function applyTargetChecks(resolved, checks) {
  const pending = resolved.entries.filter(entry => entry.route === THIRD_PARTY_ROUTES.CONFIRM);
  for (const entry of pending) {
    const declaration = checks.get(entry.id);
    // Conflicting package identities rule out table reuse. Only a verified installed
    // module.json can establish coverage here, never an archive fallback.
    const unverified = entry.match === 'IDENTITY_CONFLICT' && !declaration.evidence?.sha256;
    const coverage = unverified ? 'UNDECLARED' : thirdPartyCoverageOf(declaration, resolved.targetLevel);
    entry.targetCheck = { ...declaration, coverage, projectTargetApiLevel: resolved.targetLevel };
    if (coverage === 'MEETS_TARGET') entry.route = THIRD_PARTY_ROUTES.TARGET_MET;
  }
  if (pending.length) resolved.basis.entries = sha256(JSON.stringify(resolved.entries.map(entry => [entry.id, entry.route, entry.match])));
}
