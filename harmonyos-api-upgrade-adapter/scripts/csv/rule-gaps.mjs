import { verifyReviewDocuments } from '../shared/platform/changelog-assessment.mjs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { taskProject, readProjectScan, optionalJson, readProgress, updateProgress } from '../shared/platform/group-results.mjs';
import { readRuleGapReviews, validateGapReview, emptyRuleGapReview } from '../shared/platform/rule-gap-reviews.mjs';
import { onlyKeys, strings } from '../shared/platform/assessment-source.mjs';
import { plannedProfileHash } from '../shared/platform/rule-gap-inputs.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';

async function context(options) {
  const {participant}=await taskProject(options), layout=participant.outputLayout;
  const progress=await readProgress(layout.progressPath), evidence=await optionalJson(layout.scanJson);
  if (!progress.value) throw new Error('请先运行 csv prepare 初始化进度');
  const attempt=participant.attempts.find(item=>item.batchId===participant.initialBatchId);
  let scan;
  if (attempt?.scanJsonSha256) {
    if (evidence.hash!==attempt.scanJsonSha256) throw new Error('初始扫描JSON来源已变化或缺失');
    // Native evidence is already bound to the initial CSV by task publication.
    // Supplementary review needs its own facts, never the CSV assessments/rows.
    scan={scanMetadata:evidence.value,snapshots:[evidence,{file:layout.rawCsv,hash:attempt.sha256}]};
  } else scan=await readProjectScan(participant,'upgrade');
  const comparison=scan.scanMetadata?.officialComparison;
  if (!comparison) throw new Error('原始扫描没有可信的同区间规则包比对；请使用新扫描任务取得证据');
  const state={...scan,participant,progress,snapshots:[...scan.snapshots,progress]};
  return {participant,layout,state,comparison};
}

async function currentReviews(state, captureScope = false) {
  const view = await readRuleGapReviews(state.scanMetadata, state.progress.value, state.participant, captureScope);
  if (!view.comparisonCurrent) throw new Error('官网声明或规则包来源已变化，需重新取得同区间比对');
  return view;
}

export async function prepareRuleGapReviews(options) {
  const {layout,state,comparison} = await context(options);
  const previous = state.progress.value;
  return locked(layout, async () => {
    const view = await currentReviews(state);
    const pending = view.entries.filter(item => item.pending);
    const documents = await verifyReviewDocuments(comparison, pending.map(item => item.fact), {checkCategory:true});
    await unchanged(state, [...view.snapshots, ...documents]);
    if (!pending.length) return {required:false, ...view.reviewCounts, entries:[]};
    const actual = new Map(view.snapshots.map(({file,hash}) => [file,hash]));
    const reviews = view.entries.map(({fact, review, outdated, changedFiles}) => {
      if (!outdated) return review;
      const empty = emptyRuleGapReview(fact.id);
      if (!changedFiles.length) return empty;
      // Freeze current evidence while the main agent rechecks it. A second prepare
      // must not clear the obligation or make an earlier review reusable.
      const inputs = (review.inputs ?? []).map(({file}) => ({file, hash:actual.get(file)}));
      const scopeInputs = view.scope.get(fact.changeId) ?? [];
      const key = sha256(JSON.stringify([view.basis, fact.id, inputs, scopeInputs, changedFiles, previous.ruleGapHistory?.length ?? 0]));
      return {...empty, inputs, scopeInputs, recheck:{key, changedFiles}};
    });
    const value = {...previous, ruleGapBasis:view.basis, ruleGapReviewVersion:2, ruleGapReviews:reviews};
    if (previous.ruleGapReviews?.length && (previous.ruleGapBasis !== view.basis || previous.ruleGapReviewVersion !== 2
      || pending.some(item => item.outdated))) {
      value.ruleGapHistory = [...(previous.ruleGapHistory ?? []),
        {basis:previous.ruleGapBasis, entries:previous.ruleGapReviews}];
    }
    await updateProgress(state.progress, value);
    return {required:true, ...view.reviewCounts, entries:pending.map(({fact}) => {
      const review = reviews.find(entry => entry.id === fact.id);
      return {...fact, review, ...(review.recheck ? {recheck:review.recheck} : {})};
    })};
  });
}

export async function recordRuleGapReview(options) {
  const {layout,state,comparison} = await context(options);
  const progress = state.progress.value;
  const view = await currentReviews(state, true);
  if (progress.ruleGapReviewVersion !== 2 || progress.ruleGapBasis !== view.basis)
    throw new Error('比对来源已变化或尚未准备；请运行 prepare-rule-gaps');
  const source = await jsonInput(options.input), input = source.value;
  onlyKeys(input, ['id','category','reason','evidence','locations','solution','files','next','proposal','outcome','changes','recheckKey','recheckReason'], options.input);
  const item = view.entries.find(entry => entry.fact.id === input.id);
  if (!item || !progress.ruleGapReviews.some(entry => entry.id === input.id))
    throw new Error('该条目不在本工程自动补评范围内');
  if (item.outdated) throw new Error('补评依据已变化，先运行 prepare-rule-gaps 并复核变化文件');
  const {files, recheckKey, recheckReason, ...fields} = input;
  if (item.review.recheck) {
    if (recheckKey !== item.review.recheck.key || typeof recheckReason !== 'string' || !recheckReason.trim())
      throw new Error('补评复核需要最新 recheckKey 和实际核对依据 recheckReason，不能复用旧评估文件');
  } else if (recheckKey !== undefined || recheckReason !== undefined) throw new Error('当前条目没有待复核请求');
  strings(files, options.input, 'files');
  if (input.changes !== undefined) strings(input.changes, options.input, 'changes');
  const outcome = input.category === '待分类' ? 'PENDING' : input.category === '无需适配' ? 'NO_CHANGE' : 'REPORT_ONLY';
  if (input.outcome !== undefined && input.outcome !== outcome) throw new Error('自动补评处理结论与分类不一致');
  const review = {...emptyRuleGapReview(input.id), ...fields, outcome};
  validateGapReview(item.fact, review);
  if (outcome === 'PENDING' && !review.next.trim()) throw new Error('待分类需要填写具体 next');
  const documents = await verifyReviewDocuments(comparison, [item.fact], {checkCategory:true});
  if (item.review.recheck) review.recheckEvidence = {...item.review.recheck, reason:recheckReason.trim()};
  review.scopeInputs = view.scope.get(item.fact.changeId);
  review.inputs = documents.slice(1);
  const profile = path.join(state.participant.projectRoot, 'build-profile.json5');
  const bytes = await readFile(profile);
  const predicted = plannedProfileHash(bytes, state.participant.inputs?.product ?? 'default', progress.versions, comparison.to);
  review.inputs.push({file:profile, hash:sha256(bytes), ...(predicted ? {plannedProfileHash:predicted} : {})});
  for (const file of new Set(files.map(file => path.resolve(state.participant.projectRoot, file))))
    if (!review.inputs.some(entry => entry.file === file)) review.inputs.push({file, hash:sha256(await readFile(file))});
  const value = {...progress, ruleGapReviews:progress.ruleGapReviews.map(entry => entry.id === input.id ? review : entry)};
  return locked(layout, async () => {
    const updated = await readRuleGapReviews(state.scanMetadata, value, state.participant);
    if (updated.entries.find(entry => entry.fact.id === input.id).outdated)
      throw new Error('登记期间补评依据已变化，请重新核对');
    await unchanged(state, [source.snapshot, ...view.snapshots, ...documents, ...review.inputs, ...updated.snapshots]);
    await updateProgress(state.progress, value);
    return {id:review.id, outcome, ...updated.reviewCounts};
  });
}
