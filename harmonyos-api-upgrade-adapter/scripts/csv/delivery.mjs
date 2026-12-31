import { requireRuleGapReviews } from '../shared/platform/rule-gap-reviews.mjs';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { taskProject, checkSnapshot } from '../shared/platform/group-results.mjs';
import { readScanInput } from '../shared/format/scan-input.mjs';
import { matchUpgradeResultRows, summarizeUpgradeAssessment } from '../shared/format/upgrade-results.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { readTaskView } from '../shared/platform/task-view.mjs';
import { currentThirdPartyReviews } from '../shared/platform/third-party-reviews.mjs';
import { activeDecision } from '../shared/platform/assessment-source.mjs';
import { readUsage, usageCheck } from '../report/usage.mjs';

function configurationHash(progress) {
  const versions = progress?.versions ?? {};
  return sha256(JSON.stringify([versions.oldTarget ?? null, versions.target ?? null, versions.compatible ?? null,
    progress?.configurationImplementation ?? null, ...(progress?.buildInputsChanged === undefined ? [] : [progress.buildInputsChanged])]));
}

const oldCompatibleHash = progress => sha256(JSON.stringify(progress?.versions?.oldCompatible ?? null));

function thirdPartyReviewHash(state) {
  const { reviews, upgradeHints, targetChecks, routes, matches, stale, routed, sdkCoverage, categories } = currentThirdPartyReviews(state.scanMetadata, state.progress.value);
  return sha256(JSON.stringify([[...reviews], routes, stale, routed,
    ...(state.progress.value?.thirdPartyReview?.refresh ? [state.progress.value.thirdPartyReview.refresh] : []), ...(sdkCoverage ? [sdkCoverage] : []),
    ...(categories ? [categories] : []),
    ...(upgradeHints.size ? [[...upgradeHints]] : []),
    ...(Object.keys(matches).length ? [matches] : []), ...(targetChecks.size ? [[...targetChecks]] : [])]));
}

// 模型登记的构建报错分析是报告内容的一部分，发布时取其投影做哈希；回执与日志本身由 files 覆盖。
const verificationAnalysisHash = progress => sha256(JSON.stringify((progress?.verificationSources ?? []).map(item => item.phase === undefined ? item.analysis ?? null : [item.phase, item.analysis ?? null])));

export function deliveryInputs(state) {
  return { files:state.snapshots.filter(s=>s.file!==state.progress.file).map(({file,hash})=>({file,hash})),
    csvInterpretation:{encoding:state.raw.encoding,sha256:state.raw.interpretationSha256},
    verificationAnalysisSha256:verificationAnalysisHash(state.progress.value),
    ...(state.mode==='upgrade' ? {testSuggestionsSha256:sha256(JSON.stringify(state.progress.value?.testSuggestions ?? [])),
      configurationSha256:configurationHash(state.progress.value), oldCompatibleSha256:oldCompatibleHash(state.progress.value),
      ...(state.scanEvidence?.thirdPartyLibs ? {thirdPartyReviewSha256:thirdPartyReviewHash(state)} : {})} : {}),
    ...(state.ruleGaps?.known ? {ruleGapReviewsSha256:sha256(JSON.stringify([state.progress.value?.ruleGapBasis ?? null,state.progress.value?.ruleGapReviews ?? []]))} : {}),
    ...(state.rnohReviews ? {rnohReviewSha256:sha256(JSON.stringify(state.progress.value?.rnohReview ?? null))} : {}),
    decisionsSha256:sha256(JSON.stringify(state.progress.value?.decisions ?? {})) };
}
export async function verifyDelivery(options) {
  const {task,participant}=await taskProject(options), layout=participant.outputLayout;
  const state=await readTaskView(participant,options.mode,{strict:true});
  await requireRuleGapReviews(state);
  if (state.buildReceiptGaps.length) throw new Error(state.buildReceiptGaps.join('\n'));
  const target=path.resolve(options.adapted ?? state.progress.value?.delivery?.adaptedCsv ?? layout.adaptedCsv), bytes=await readFile(target), adapted=readScanInput(bytes);
  const {raw}=state, projected=new Map(state.projectedRows.map(row=>[row.rowId,row]));
  matchUpgradeResultRows(raw,adapted,projected,{screenshots:state.screenshots,context:`工程 ${participant.projectKey}，${target}：`});
  const published=state.progress.value?.delivery, report=path.resolve(options.report ?? published?.report ?? layout.taskReportPath);
  const reportBytes=await readFile(report);
  if (published?.thirdPartyCsv) {
    const thirdPartyBytes=await readFile(path.resolve(published.thirdPartyCsv));
    if (published.thirdPartyCsvSha256 && sha256(thirdPartyBytes)!==published.thirdPartyCsvSha256)
      throw new Error('三方库结果 CSV 已变化，请重新生成报告');
  }
  if (published?.reportSha256 && sha256(reportBytes)!==published.reportSha256) throw new Error('报告文件已变化，不能沿用旧发布结果');
  let reportSourceStatus='LEGACY_UNVERIFIED';
  let usage={status:'UNCHECKED',warning:'旧报告没有用量核对记录'};
  if (published?.reportInputs) {
    const source=published.reportInputs;
    if (source.csvInterpretation && (source.csvInterpretation.encoding!==state.raw.encoding
      || source.csvInterpretation.sha256!==state.raw.interpretationSha256)) throw new Error('报告来源 CSV 解码解释已变化');
    const physicalTarget=await realpath(target);
    const sourceFiles=await Promise.all(source.files.map(async file=>({...file,physical:await realpath(file.file)})));
    if (!samePath(await realpath(report),await realpath(published.report)) || !sourceFiles.some(file=>samePath(file.physical,physicalTarget) && file.hash===sha256(bytes)))
      throw new Error('报告来源结果表路径或字节已变化');
    if (source.decisionsSha256!==sha256(JSON.stringify(state.progress.value?.decisions ?? {}))) throw new Error('报告来源批准记录已变化');
    if (source.testSuggestionsSha256 && source.testSuggestionsSha256!==sha256(JSON.stringify(state.progress.value?.testSuggestions ?? [])))
      throw new Error('报告来源测试建议已变化，请重新生成报告');
    if ((source.configurationSha256 && source.configurationSha256 !== configurationHash(state.progress.value))
      || (source.oldCompatibleSha256 && source.oldCompatibleSha256 !== oldCompatibleHash(state.progress.value)))
      throw new Error('报告来源配置记录已变化，请重新生成报告');
    if (state.mode === 'upgrade' && (source.thirdPartyReviewSha256 || state.progress.value?.thirdPartyReview)
      && source.thirdPartyReviewSha256 !== thirdPartyReviewHash(state))
      throw new Error('报告来源三方库分析已变化，请重新生成报告');
    if (source.ruleGapReviewsSha256 && source.ruleGapReviewsSha256!==sha256(JSON.stringify([state.progress.value?.ruleGapBasis ?? null,state.progress.value?.ruleGapReviews ?? []])))
      throw new Error('报告来源补充评估已变化，请重新生成报告');
    if (source.rnohReviewSha256 && source.rnohReviewSha256!==sha256(JSON.stringify(state.progress.value?.rnohReview ?? null)))
      throw new Error('报告来源 RNOH 补充核对已变化，请重新生成报告');
    if (source.verificationAnalysisSha256 && source.verificationAnalysisSha256!==verificationAnalysisHash(state.progress.value))
      throw new Error('报告来源构建错误分析已变化，请重新生成报告');
    for (const file of source.files) try { await checkSnapshot(file); } catch { throw new Error(`报告来源已变化或过期：${file.file}`); }
    if (source.usageSha256) {
      // Only verify published evidence. Exporting again would move the cutoff past delivery.
      usage=usageCheck(await readUsage(task,{refresh:false,unavailable:source.usageUnavailable}));
      if (sha256(JSON.stringify(usage))!==source.usageSha256) throw new Error('报告来源用量已变化，请重新生成报告');
    }
    // A replaced/new group reference must not escape a previous report's manifest.
    for (const file of state.snapshots.filter(s=>s.file!==state.progress.file)) {
      const physical=await realpath(file.file);
      if (!sourceFiles.some(old=>samePath(old.physical,physical) && old.hash===file.hash)) throw new Error(`报告来源已变化：${file.file}`);
    }
    reportSourceStatus='MATCH';
  }
  for (const snapshot of state.snapshots) await checkSnapshot(snapshot);
  await checkSnapshot({file:target,hash:sha256(bytes)}); await checkSnapshot({file:report,hash:sha256(reportBytes)});
  const categoryCounts = {}, outcomeCounts = {}, categoryOutcomeCounts = {};
  const repair = state.progress.value?.decisions?.repair;
  const acceptanceIds = new Set((repair?.approvedItems ?? [])
    .filter(item => item?.action === 'ACCEPT_NEW_BEHAVIOR' && activeDecision(item, repair)).map(item => item.id));
  let acceptedNewBehaviorCount = 0;
  for (const row of state.canonical.values()) {
    const category = summarizeUpgradeAssessment(row.category ?? '未分类');
    const outcome = row.outcome;
    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;
    outcomeCounts[outcome] = (outcomeCounts[outcome] ?? 0) + 1;
    const breakdown = categoryOutcomeCounts[category] ??= {};
    breakdown[outcome] = (breakdown[outcome] ?? 0) + 1;
    if (outcome === 'NO_CHANGE' && !state.reviewRowIds.has(row.rowId) && acceptanceIds.has(row.resolution?.approvalId))
      acceptedNewBehaviorCount++;
  }
  const assessmentSourceRows=state.records.reduce((n,record)=>n+(record.value?.assessmentSource ? record.value.rowResults.length : 0),0);
  const changelogAssessmentRows = state.changelogAssessmentRows.size;
  return {validationScope:'STRUCTURE_AND_PROJECTION',verifiedAt:new Date().toISOString(),projectKey:participant.projectKey,rowCount:raw.rows.length,
    categoryCounts,outcomeCounts,categoryOutcomeCounts,acceptedNewBehaviorCount,pendingCount:state.pendingCount,...state.pendingCounts,
    assessmentSourceRows, ...(changelogAssessmentRows ? { changelogAssessmentRows } : {}),
    unverifiedAssessmentRows:raw.rows.length-assessmentSourceRows-changelogAssessmentRows,reportSourceStatus,usage,gaps:state.gaps,
    ...(state.ruleGaps?.status ?? {}),...(state.rnohReviews?.counts ?? {})};
}
