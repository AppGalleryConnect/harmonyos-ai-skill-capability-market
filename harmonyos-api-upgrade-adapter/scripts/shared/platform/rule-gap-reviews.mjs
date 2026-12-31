import { readFile } from 'node:fs/promises';
import { gapScopeInputs, matchesPlannedProfile } from './rule-gap-inputs.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { checkReportSolution, strings } from './assessment-source.mjs';
import { compareHarmonyVersions } from './version.mjs';

const categories = new Map([
  ['SD2025020721034', 'UI_IMPACT_ONLY'],
  ['328', 'GUIDANCE_ONLY'],
  ['SD2026032368425', null],
]);

export const emptyRuleGapReview = id => ({
  id, category: '待分类', outcome: 'PENDING', reason: '', evidence: [], locations: [], next: '',
});

// The scanner keeps all coverage facts. Only these independent reviews can create work.
function selectCandidates(comparison, gaps) {
  const { entries, missing, from, to } = comparison;
  if (!Array.isArray(entries) || !Array.isArray(missing)) throw new Error('官方条目比对清单格式无效');
  const full = entries.filter(entry => entry.status === 'MISSING_RULE');
  if (full.length !== missing.length || full.some((entry,i) => entry.id !== missing[i].id)
    || new Set(full.map(entry => entry.id)).size !== full.length)
    throw new Error('未覆盖条目清单身份不一致');
  const candidates = [];
  for (const [changeId, category] of categories) {
    const matches = full.filter(entry => entry.changeId === changeId);
    if (!matches.length) continue;
    const [entry] = matches;
    if (entry.projectStatus === 'EXCLUDED_BY_PROJECT_APPLICABILITY') continue;
    if (comparison.interval !== '(from,to]' || !from || !to || !entry.channel || !entry.version) {
      gaps.push(`${entry.title}：无法确认升级区间或变更阶段`);
      continue;
    }
    if (compareHarmonyVersions(entry.version, from) <= 0 || compareHarmonyVersions(entry.version, to) > 0) continue;
    // Indexed queries omit null categories. Verify the explicit null against the index before writing.
    if (matches.length !== 1 || !entry.entryKey || !comparison.indexSource || entry.noAdaptationRequired
      || (entry.adaptationSolutionCategory ?? null) !== category) {
      gaps.push(`${entry.title}：需重新核对变更身份、索引及方案类别`);
      continue;
    }
    candidates.push(entry);
  }
  return candidates;
}

export function validateGapReview(fact, review) {
  const { id, category, reason, next, outcome, solution } = review;
  strings(review.evidence, id, 'evidence');
  strings(review.locations, id, 'locations');
  if (typeof reason !== 'string' || typeof next !== 'string' || review.proposal || review.decision || review.changes?.length)
    throw new Error(`自动补评不能提交方案、批准或修改：${id}`);
  if (category === '待分类' && outcome === 'PENDING' && solution === undefined) return;
  if (!reason.trim() || !review.evidence.some(value => value.trim()) || next)
    throw new Error(`已评条目需要独立依据和证据，next 应为空：${id}`);
  if (category === '无需适配' && outcome === 'NO_CHANGE' && solution === undefined) return;
  if (category !== '可选适配' || outcome !== 'REPORT_ONLY')
    throw new Error(`自动补评只支持无需适配、可选适配（仅报告）或待分类：${id}`);
  checkReportSolution(solution, categories.get(fact.changeId), id, null);
}

export async function readRuleGapReviews(scanMetadata, progress = {}, participant, captureScope = false) {
  const comparison = scanMetadata?.officialComparison;
  const gaps = [], snapshots = [];
  if (!comparison) return {known:false, entries:[], counts:{}, snapshots, gaps};
  const candidates = selectCandidates(comparison, gaps);
  const basis = sha256(JSON.stringify(comparison));
  const reviews = progress.ruleGapReviews ?? [];
  const same = progress.ruleGapBasis === basis;
  const currentFormat = progress.ruleGapReviewVersion === 2;
  if (!Array.isArray(reviews) || new Set(reviews.map(item => item.id)).size !== reviews.length
    || (same && currentFormat && reviews.some(item => !candidates.some(fact => fact.id === item.id))))
    throw new Error('补充评估包含未知或重复条目');

  async function changed({file, hash}, expectedProfile) {
    let bytes;
    try { bytes = await readFile(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const actual = bytes ? sha256(bytes) : null;
    snapshots.push({file, hash:actual});
    return actual !== hash && !matchesPlannedProfile(bytes, expectedProfile);
  }
  let comparisonCurrent = true;
  for (const source of comparison.sources ?? []) if (await changed(source)) {
    comparisonCurrent = false;
    gaps.push(`官网声明或规则包来源已变化：${source.file}`);
  }
  if (comparison.unresolvedCount) gaps.push(`官网条目与规则包仍有 ${comparison.unresolvedCount} 项映射或阶段待核对`);
  if (comparison.missingOfficialStages?.length)
    gaps.push(`官方变更资料未覆盖：${comparison.missingOfficialStages.join('、')}`);
  const entries = [];
  const watched = candidates.filter(fact => captureScope || reviews.some(item => item.id === fact.id && item.scopeInputs));
  const scope = participant && watched.length
    ? await gapScopeInputs(participant, scanMetadata.sourceScope, watched) : new Map();
  for (const fact of candidates) {
    const changedFiles = new Set();
    const prior = reviews.find(item => item.id === fact.id);
    let review = emptyRuleGapReview(fact.id);
    let outdated = !comparisonCurrent || Boolean(prior && !same);
    // Old approvals and unstructured notices are audit evidence only.
    if (prior && same) {
      if (!currentFormat && (prior.decision || prior.proposal || prior.changes?.length
        || !['PENDING','NO_CHANGE','REPORT_ONLY'].includes(prior.outcome)
        || (prior.outcome !== 'PENDING' && !prior.inputs?.length)
        || (prior.outcome === 'REPORT_ONLY' && !prior.solution))) outdated = true;
      else {
        validateGapReview(fact, prior);
        review = prior;
        for (const input of prior.inputs ?? []) {
          if (await changed(input, input.plannedProfileHash)) changedFiles.add(input.file);
        }
        if (prior.scopeInputs) {
          const current = scope.get(fact.changeId);
          if (!current) throw new Error('自动补评缺少工程检索范围');
          const before = new Map(prior.scopeInputs.map(x => [x.file, x.hash]));
          snapshots.push(...current);
          for (const {file,hash} of current) {
            if (before.get(file) !== hash) changedFiles.add(file);
            before.delete(file);
          }
          for (const file of before.keys()) changedFiles.add(file);
        }
        if (changedFiles.size) outdated = true;
      }
    }
    const assessed = !outdated && review.outcome !== 'PENDING';
    const files = [...new Set([...(review.recheck?.changedFiles ?? []), ...changedFiles])].sort();
    if (!assessed) gaps.push(`${fact.title}：${outdated || review.recheck ? '补评依据已变化，需复核' : review.next || '待自动补评'}`);
    entries.push({fact, review, outdated, assessed, pending:!assessed, changedFiles:files});
  }
  const assessed = entries.filter(item => item.assessed).length;
  // A recorded evidence gap remains pending, but does not require repeating the same review.
  const actionCount = entries.filter(({pending, outdated, review}) => pending &&
    (outdated || review.recheck || !review.inputs?.length || !review.next.trim())).length;
  const rechecks = entries.filter(x => x.changedFiles.length).map(({fact, changedFiles}) =>
    ({id:fact.id, changeId:fact.changeId, changedFiles}));
  // Ordinary receipts expose only scheduling signals. Full coverage stays in scan evidence.
  const status = { ruleGapActionRequired:actionCount > 0, ruleComparisonSourceStale:!comparisonCurrent };
  const reviewCounts = { ...status, ruleGapActionCount:actionCount, ruleGapCandidateCount:entries.length,
    ...(rechecks.length ? { ruleGapRechecks:rechecks } : {}),
    ruleGapAssessedCount:assessed, ruleGapPendingCount:entries.length-assessed,
    ruleGapDecisionRequired:false, ruleGapSkippedCount:0, ruleComparisonPendingCount:comparison.unresolvedCount ?? 0 };
  return {known:true, basis, comparisonCurrent, entries, gaps, snapshots, scope, status, reviewCounts,
    counts:{ ...reviewCounts, ruleGapCount:comparison.missing.length }};
}

export async function requireRuleGapReviews(state) {
  if (state.mode !== 'upgrade') return;
  const view = state.ruleGaps ?? await readRuleGapReviews(state.scanMetadata, state.progress.value, state.participant);
  if (!state.ruleGaps) state.snapshots.push(...view.snapshots);
  if (!view.counts.ruleGapActionCount) return;
  if (!view.comparisonCurrent) throw new Error('补评来源已变化，请重新取得同区间比对');
  throw new Error(`仍有待补评或依据已变化的条目，请主 Agent 执行 prepare-rule-gaps 并逐项登记`);
}
