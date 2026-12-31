import { shareable } from '../shared/io/sensitive.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { formatUpgradeResults } from '../shared/format/upgrade-results.mjs';
import { formatDeprecatedResults } from '../shared/format/deprecated-results.mjs';
import { attachThirdPartyReviews, formatThirdPartyResults, requireFullInventory } from '../shared/format/third-party-results.mjs';
import { currentThirdPartyReviews } from '../shared/platform/third-party-reviews.mjs';
import { projectedResults, checkSnapshot, deliveryForMode, readProgress, updateProgress } from '../shared/platform/group-results.mjs';
import { saveGeneratedOutput } from '../shared/platform/generated-output.mjs';

export async function writeProjectCsv(state,{output,screenshots=state.screenshots,columnPrefix='',track=true}={}) {
  const layout=state.participant.outputLayout, delivery=deliveryForMode(state.mode, state.progress.value?.delivery ?? {});
  const target=path.resolve(output ?? delivery.adaptedCsv ?? layout.adaptedCsv);
  for (const snapshot of state.snapshots) await checkSnapshot(snapshot);
  const rows=state.projectedRows ?? projectedResults(state);
  const sourceEncoding=state.raw.encoding;
  const bytes=state.mode==='upgrade' ? formatUpgradeResults(state.bytes,rows,{sourceEncoding,rowOrder:'assessment',...(screenshots===undefined?{}:{screenshots})})
    : formatDeprecatedResults(state.bytes,rows,{columnPrefix,sourceEncoding});
  const result=await saveGeneratedOutput(target,Buffer.from(shareable(bytes.toString('utf8'))),{file:delivery.adaptedCsv,sha256:delivery.adaptedCsvSha256},
    state.snapshots.map(snapshot=>snapshot.file));
  // The third-party inventory rides the same delivery batch and render pass, so CSV and report
  // stay same-source; it is absent when the scan carried no inventory (imported CSV or opt-out).
  // Only the behavior report has analysis conclusions; they come from the reviews still current
  // for this scan, never from a record whose inventory or target has moved on.
  let thirdParty=null;
  const inventory=state.scanEvidence?.thirdPartyLibs ?? null;
  const thirdPartyTarget=delivery.thirdPartyCsv ?? layout.thirdPartyCsv;
  if (state.mode === 'upgrade' && inventory && Array.isArray(inventory.libs) && thirdPartyTarget) {
    const analysis=currentThirdPartyReviews(state.scanMetadata ?? {thirdPartyLibs:inventory},state.progress.value ?? {});
    requireFullInventory(inventory);
    const rowsWithReviews = attachThirdPartyReviews(inventory.libs, analysis.reviews, analysis.matches, analysis.targetChecks);
    const thirdPartyBytes = formatThirdPartyResults(rowsWithReviews, { analysis: true });
    thirdParty=await saveGeneratedOutput(path.resolve(thirdPartyTarget),thirdPartyBytes,{file:delivery.thirdPartyCsv,sha256:delivery.thirdPartyCsvSha256},
      state.snapshots.map(snapshot=>snapshot.file));
    if (!(await readFile(thirdParty.output)).equals(Buffer.from(thirdPartyBytes))) throw new Error('三方库结果 CSV 输出回读不一致');
  }
  for (const snapshot of state.snapshots) await checkSnapshot(snapshot);
  if (track) {
    await updateProgress(state.progress,{...state.progress.value,delivery:{...delivery,adaptedCsv:result.output,adaptedCsvSha256:result.sha256,
      ...(thirdParty ? {thirdPartyCsv:thirdParty.output,thirdPartyCsvSha256:thirdParty.sha256} : {})}});
    const current=await readProgress(state.progress.file);
    state.snapshots=state.snapshots.map(snapshot=>snapshot.file===state.progress.file?current:snapshot); state.progress=current;
  }
  if (!(await readFile(result.output)).equals(Buffer.from(bytes))) throw new Error('CSV 输出回读不一致');
  return {...result,rowCount:rows.length,pendingCount:state.pendingCount,thirdParty};
}
