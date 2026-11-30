import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readGroupResults, projectedResults } from './group-results.mjs';
import { activeDecision } from './assessment-source.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { readRuleGapReviews } from './rule-gap-reviews.mjs';
import { readRnohReviews } from './rnoh-reviews.mjs';
import { readScanReportEvidence } from './scan-report-evidence.mjs';
import { upgradeVersionDisplay, configurationGapLabel } from './configuration-versions.mjs';
import { verifyInputBasis } from './input-basis.mjs';
import { runtimeRowStatuses, acceptanceCounts } from './runtime-verdict.mjs';
import { portablePath, relativePathInside, samePath } from './paths.mjs';

export function verificationBasis(state, rowIds) {
  return sha256(JSON.stringify(rowIds.map(id=>{
    const row=state.canonical.get(id);
    return [id,row.category,row.outcome,row.changes,row.resolution?.approvalId];
  })));
}

const buildErrorPattern=/\bERROR\b|error[:：]|\bFAILED\b|失败/i;
// 依赖下载问题的确定性签名：install 阶段全部行与 build 日志中命中签名的行归入依赖下载问题，
// 最终归因（编译失败是否由依赖缺失导致）由模型结合回执 install 状态判断，脚本只标事实。
const dependencySignature=/Cannot find module|Cannot resolve module|oh_modules|oh-package|registry|\bfetch\b|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|依赖|无法解析|找不到模块/i;
const ansiPattern=/\x1b\[[0-9;]*[A-Za-z]/g;
// 续行到此为止：空行、另一条命中行，或看起来是新日志条目的行（Hvigor 前缀、JSON、时间戳、任务进度、失败摘要小标题）。
const continuationStop=/^(>|\{|\[|\d{4}-\d{2}-\d{2}|\* (What went wrong|Try)|Finished\s|UP-TO-DATE\s|Starting\s)/i;
const separator=/^[-=*_~#]+$/;
const continuationLimit=6;

// Deterministic facts only: raw error-signature lines from failed stages, ANSI stripped and capped.
// 多行报错的关键信息常在续行（如 ArkTS 的缺失成员与 At File 位置），命中行连同其紧随的续行一并带回。
export function extractBuildProblems(logs) {
  const problems=[], seen=new Set();
  for (const log of logs) {
    if (!log.stage || log.stage.status==='SUCCEEDED' || log.stage.status==='SKIPPED') continue;
    const lines=log.bytes.toString('utf8').replace(ansiPattern,'').split(/\r?\n/);
    for (let index=0;index<lines.length;index++) {
      const line=lines[index].trim();
      if (!line || !buildErrorPattern.test(line) || seen.has(line)) continue;
      const continuation=[];
      for (let next=index+1; next<lines.length && continuation.length<continuationLimit; next++) {
        const follow=lines[next].trim();
        if (!follow || buildErrorPattern.test(follow) || continuationStop.test(follow)) break;
        // 纯分隔线（如 Hvigor 失败摘要里的 -----------）不是报错内容，跳过后继续看下一行。
        if (separator.test(follow)) continue;
        continuation.push(follow.slice(0,300));
      }
      seen.add(line);
      problems.push({stage:log.name,stream:log.stream,line:index+1,text:line.slice(0,300),...(continuation.length?{continuation}:{}),
        dependency:log.name==='install' || dependencySignature.test(line) || continuation.some(item=>dependencySignature.test(item))});
      if (problems.length>=50) return problems;
    }
  }
  return problems;
}

export const compileNotRunGap='未执行编译构建：没有登记构建回执，不表示编译通过';

// Early task-level receipts predate the explicit build phase.
export function buildPhase(reference) {
  return reference.phase ?? (reference.rowIds.length ? 'final' : 'baseline');
}

// 报错位置：日志里的「文件:行[:列]」或「文件(行,列)」。扩展名用白名单、路径不含空白与冒号，
// 避免把 At File: 前缀、import("…/Utils") 里的路径、时间戳误判成位置。
const sourceFile='(?:ets|ts|tsx|js|jsx|mjs|cjs|json|json5|cpp|cc|cxx|c|h|hpp|hxx|java|kt|xml|gradle|properties)';
const pathChars='[^\\s\'"()<>\\[\\]{}|,*?:]';
const locationPatterns=[
  new RegExp(`((?:[A-Za-z]:)?${pathChars}+?\\.${sourceFile}):(\\d+)(?::(\\d+))?`,'g'),
  new RegExp(`((?:[A-Za-z]:)?${pathChars}+?\\.${sourceFile})\\((\\d+),(\\d+)\\)`,'g')];
const windowsPath=/^[a-z]:[\\/]|^\\\\/i;

function firstLocation(text) {
  let found=null;
  for (const pattern of locationPatterns) for (const match of text.matchAll(pattern)) {
    const line=Number(match[2]), column=Number(match[3]);
    if (!Number.isSafeInteger(line) || line<1) continue;
    if (!found || match.index<found.index) found={index:match.index, file:match[1], line, column};
  }
  return found && {file:found.file, line:found.line, column:found.column};
}

// 给提取到的构建问题补上源码位置。绝对路径转成工程相对；工程外的文件保留可移植的绝对路径，
// 日志里本来就是相对路径的原样保留。平台按路径形态判断，不依赖运行机器。
export function locateBuildProblems(problems, root) {
  return problems.map(problem=>{
    const found=[problem.text, ...(problem.continuation ?? [])].map(firstLocation).find(Boolean);
    if (!found) return problem;
    const platform=windowsPath.test(found.file) ? 'win32' : process.platform, api=platform==='win32' ? path.win32 : path.posix;
    const file=api.isAbsolute(found.file) ? (relativePathInside(root, found.file, platform) ?? portablePath(found.file)) : portablePath(found.file);
    return {...problem, location:{file, line:found.line, column:found.column, platform}};
  });
}

// 报错与分析登记的绑定键：有位置时为「文件:行[:列]」（Windows 路径不区分大小写），否则为日志行原文。
export function buildProblemKey({location, text}) {
  if (!location) return text;
  return `${location.platform==='win32' ? location.file.toLowerCase() : location.file}:${location.line}${location.column ? `:${location.column}` : ''}`;
}

export async function readVerification(state, reference) {
  const layout=state.participant.outputLayout;
  const file=path.resolve(layout.deliveryDirectory,reference.record), bytes=await readFile(file);
  const value=JSON.parse(bytes.toString('utf8').replace(/^\ufeff/,''));
  const snapshots=[{file,hash:sha256(bytes)}], evidence=[file];
  let status, screenshots=null, problems=[], installFailed=false, installSkipped=false, installAttempts=null;
  let rowStatuses=null, inputBasis=[];
  if (reference.kind==='build') {
    const passed=stage=>stage?.status==='SUCCEEDED' && stage.exitCode===0 && !stage.error && !stage.signal && !stage.timedOut;
    // 依赖下载失败（重试后仍未成功，构建未执行）或用户跳过下载，不影响以构建真实退出码为准的结论，
    // 但作为事实透传给报告提示；构建通过与否只看 build 阶段。
    installFailed=value.install?.status==='FAILED';
    installSkipped=value.install?.status==='SKIPPED';
    installAttempts=value.install?.attempts?.length ?? null;
    status=value.status==='BUILD_SUCCEEDED' && passed(value.build) ? 'PASS'
      : ['INSTALL_FAILED','BUNDLE_FAILED','BUILD_FAILED'].includes(value.status) ? 'FAIL' : 'UNVERIFIED';
    const logs=[], seenLogs=new Set();
    const collect=async(name,stage)=>{
      if (stage?.status==='SKIPPED') return;
      for (const stream of ['stdout','stderr']) {
        if (typeof stage?.[stream]!=='string') { status='UNVERIFIED'; continue; }
        const log=path.resolve(path.dirname(file),stage[stream]);
        if (seenLogs.has(log)) continue;
        seenLogs.add(log);
        const bytes=await readFile(log);
        snapshots.push({file:log,hash:sha256(bytes)}); evidence.push(log);
        logs.push({name,stage,stream,bytes});
      }
    };
    await collect('install',value.install);
    for (const attempt of value.install?.attempts ?? []) await collect('install',attempt);
    if (value.bundle) await collect('bundle',value.bundle);
    if (value.build || !['INSTALL_FAILED','BUNDLE_FAILED'].includes(value.status)) await collect('build',value.build);
    if (status==='FAIL' || installFailed)
      problems=locateBuildProblems(extractBuildProblems(logs), value.cwd ?? state.participant.physicalRoot ?? state.participant.projectRoot);
    if (value.rnBundle?.status==='CHECK_FAILED')
      problems.push({stage:'build',stream:'receipt',line:null,text:value.rnBundle.message ?? 'RN bundle 核对失败'});
    if (value.inputBasis) {
      inputBasis = await verifyInputBasis(value.inputBasis, { current: false });
      for (const item of inputBasis) snapshots.push({file:item.snapshot,hash:item.hash});
    }
    if (status==='PASS') {
      const selected = new Set(reference.rowIds);
      const jsRows = (state.inspected?.rows ?? []).filter(row => selected.has(row.rowId) && row.ruleId?.startsWith('RNOH-'));
      if (jsRows.length) {
        const verified = value.rnBundle?.status === 'VERIFIED' && value.rnBundle.basis === 'BUILD_AND_HAP' &&
          passed(value.bundle) && value.rnBundle.packaged?.length &&
          value.rnBundle.packaged.every(item => value.artifacts?.some(artifact =>
            samePath(artifact.file, item.hap) && artifact.hash === item.hapSha256));
        const proven = new Set(jsRows.filter(row => verified && row.physicalFile &&
          value.rnBundle.inputs?.some(file => samePath(file, row.physicalFile)) &&
          inputBasis.some(item => samePath(item.file, row.physicalFile))).map(row => row.rowId));
        const unverified = new Set(jsRows.filter(row => !proven.has(row.rowId)).map(row => row.rowId));
        rowStatuses = Object.fromEntries(reference.rowIds.map(id => [id, unverified.has(id) ? 'UNVERIFIED' : 'PASS']));
        status = acceptanceCounts(rowStatuses).status;
      }
    }
  } else if (reference.kind==='runtime') {
    const source=value.sources?.find(source=>source.sourceId===reference.sourceId);
    if (!source || source.sha256!==state.raw.sha256) throw new Error('runtime 审计来源与当前原始扫描不一致');
    const rows=(value.rows ?? []).filter(row=>row.sourceId===reference.sourceId && reference.rowIds.includes(row.rowId));
    rowStatuses = runtimeRowStatuses(value, reference.sourceId, reference.rowIds);
    status = acceptanceCounts(rowStatuses).status;
    inputBasis=(value.packages?.after?.inputs ?? []).map(item=>({file:item.path,hash:item.sha256}));
    const index=path.join(path.dirname(file),'screenshots-by-source.json');
    const imageBytes=await readFile(index); snapshots.push({file:index,hash:sha256(imageBytes)});
    const byRow=JSON.parse(imageBytes.toString('utf8'))[reference.sourceId] ?? {};
    screenshots=Object.fromEntries(reference.rowIds.filter(id=>Object.hasOwn(byRow,id)).map(id=>[id,byRow[id]]));
    for (const row of rows) for (const phase of ['before','after']) for (const capture of row[phase]?.screenshots ?? []) {
      for (const key of ['screenshot','layoutTree']) if (capture[key]) {
        const target=path.resolve(path.dirname(file),capture[key]);
        snapshots.push({file:target,hash:sha256(await readFile(target))});
      }
    }
  } else throw new Error('验证引用 kind 必须为 build 或 runtime');
  if (reference.sha256 && reference.sha256!==snapshots[0].hash) throw new Error(`验证证据已变化：${file}`);
  for (const snapshot of reference.files ?? []) {
    if (sha256(await readFile(snapshot.file))!==snapshot.hash) throw new Error(`验证证据已变化：${snapshot.file}`);
  }
  let stale=reference.basisSha256 && reference.basisSha256!==verificationBasis(state,reference.rowIds);
  const currentInputs = reference.kind === 'build' && buildPhase(reference) === 'baseline' ? [] : inputBasis;
  for (const snapshot of [...currentInputs,...(reference.inputs ?? [])]) {
    let hash=null; try { hash=sha256(await readFile(snapshot.file)); } catch (error) { if(error.code!=='ENOENT') throw error; }
    if (hash!==snapshot.hash) stale=true;
    snapshots.push({file:snapshot.file,hash});
  }
  if (stale && rowStatuses) rowStatuses=Object.fromEntries(reference.rowIds.map(id=>[id,'STALE']));
  let runtimeResult, comparisonKey, partialRowIds;
  if (reference.kind === 'runtime') {
    const qualification = value.packages?.after?.beforeQualification;
    const digest = hash => typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash);
    const phases = ['before', 'after'].map(phase => value.packages?.[phase]?.artifacts?.map(a => a.sha256).sort());
    const device = value.device;
    if (!stale && value.mode === 'COMPARE' && value.rowStatusVersion === 1 && value.globalProblems?.length === 0 &&
        qualification?.status === 'BASELINE_VERIFIED' && digest(qualification.baselineSha256) &&
        phases.every(hashes => hashes?.length && hashes.every(digest)) &&
        device?.serial && device.api && device.kind && device.instance) {
      partialRowIds = new Set((value.rows ?? []).filter(row => row.sourceId === reference.sourceId &&
        ['PARTIAL', 'NOT_RUN'].includes(row.coverage) &&
        [row.before, row.after].every(phase => phase?.functional !== 'FAIL' && phase?.visual !== 'FAIL' &&
          !phase?.assertions?.some(a => a.status === 'FAIL'))).map(row => row.rowId));
      comparisonKey = JSON.stringify([reference.sourceId, state.raw.sha256, qualification.baselineSha256,
        device.serial, device.api, device.kind, device.instance, phases]);
    }
    const ids = new Set(reference.rowIds);
    const compared = stale ? 0 : new Set((value.rows ?? []).filter(row =>
      row.sourceId === reference.sourceId && ids.has(row.rowId) && row.compared).map(row => row.rowId)).size;
    runtimeResult = { runId: value.runId, sourceId: reference.sourceId, compared, ...acceptanceCounts(rowStatuses) };
    if (stale) runtimeResult.status = 'STALE';
  }
  const afterBuild = reference.kind === 'runtime' && value.packages?.after?.buildBinding;
  return {problems,installFailed,installSkipped,installAttempts,afterReceipt: afterBuild ? { hash: afterBuild.sha256, path: value.packages.after.build?.receipt } : undefined,
    runtimeResult,comparisonKey,partialRowIds,status:stale?'STALE':status,rowStatuses,inputBasis,authorization:value.smoke,snapshots,evidence,screenshots:stale?null:screenshots};
}

export async function readTaskView(participant, mode, settings={}) {
  const state=await readGroupResults(participant,mode,settings);
  const scanEvidence = await readScanReportEvidence(state);
  state.gaps.push(...scanEvidence.gaps.map(gap => gap.summary));
  state.snapshots.push(...scanEvidence.snapshots);
  const projected=projectedResults(state,{partial:!settings.strict}), rows=new Map(projected.map(row=>[row.rowId,row]));
  const progress=state.progress.value ?? {}, versions=progress.versions ?? {}, verification=[], verificationPendingIds=new Set();
  const runtimeResults = [];
  let screenshots;
  const passedComparisons = new Set();
  const rowChecks = [];
  const buildHashes = new Map(), runtimeReceipts = [];
  const builds = (progress.verificationSources ?? []).filter(reference => reference.kind === 'build');
  for (const reference of progress.verificationSources ?? []) {
    if (!Array.isArray(reference.rowIds) || new Set(reference.rowIds).size!==reference.rowIds.length
      || reference.rowIds.some(id=>!state.canonical.has(id))) throw new Error('验证引用包含未知或重复 rowId');
    try {
      const actual=await readVerification(state,reference);
      state.snapshots.push(...actual.snapshots);
      if (reference.kind === 'build') for (const id of reference.rowIds) {
        const hashes = buildHashes.get(id) ?? new Set();
        hashes.add(actual.snapshots[0].hash);
        buildHashes.set(id, hashes);
      }
      if (actual.afterReceipt && actual.status !== 'STALE') runtimeReceipts.push({
        ...actual.afterReceipt, rowIds: reference.rowIds, runId: actual.runtimeResult.runId
      });
      if (actual.runtimeResult) runtimeResults.push(actual.runtimeResult);
      // 模型登记的报错分析（record-build-analysis）按 key 绑定到提取到的报错；带位置却没登记的算缺口。
      const analysis=(Array.isArray(reference.analysis) ? reference.analysis : [])
        .filter(entry=>entry && typeof entry.key==='string' && typeof entry.cause==='string' && typeof entry.solution==='string');
      const analyzed=new Set(analysis.map(entry=>entry.key));
      const unanalyzed=(actual.problems ?? []).filter(problem=>problem.location && !analyzed.has(buildProblemKey(problem)));
      const buildName = reference.phase === 'baseline' ? '基线构建（适配前）' : reference.phase === 'final' ? '修改后完整构建' : '编译构建';
      verification.push({kind:reference.kind,name:reference.name ?? (reference.kind==='build'?buildName:'设备运行'),status:actual.status,
        details:reference.details ?? '',evidence:actual.evidence,...(actual.problems?.length?{problems:actual.problems}:{}),
        ...(analysis.length?{analysis}:{}),
        ...(actual.installFailed?{installFailed:true,installAttempts:actual.installAttempts}:{}),
        ...(actual.installSkipped?{installSkipped:true}:{})});
      if (actual.status!=='PASS') state.gaps.push(`${reference.kind} 验证 ${actual.status}：${reference.record}`);
      if (unanalyzed.length) state.gaps.push(`${unanalyzed.length} 处编译错误未登记原因与解决方案：${
        unanalyzed.slice(0,3).map(problem=>`${problem.location.file}:${problem.location.line}`).join('、')}${unanalyzed.length>3 ? ' 等' : ''}`);
      for (const id of reference.rowIds) {
        const rowStatus = actual.rowStatuses?.[id] ?? actual.status;
        const comparison = (rowStatus === 'PASS' || actual.partialRowIds?.has(id)) && actual.comparisonKey
          ? JSON.stringify([actual.comparisonKey, id]) : undefined;
        if (comparison && rowStatus === 'PASS') passedComparisons.add(comparison);
        rowChecks.push({ id, reference, rowStatus, comparison, images: actual.screenshots?.[id] });
      }
    } catch (error) {
      // Missing/changed evidence is a visible gap, never an inherited PASS.
      state.gaps.push(error.message);
      for (const target of [path.resolve(participant.outputLayout.deliveryDirectory,reference.record),...(reference.files ?? []).map(item=>item.file)]) {
        try { state.snapshots.push({file:target,hash:sha256(await readFile(target))}); }
        catch (failure) { if (failure.code!=='ENOENT') throw failure; state.snapshots.push({file:target,hash:null}); }
      }
      verification.push({name:reference.name ?? reference.kind,status:'UNVERIFIED',details:error.message,evidence:[]});
      for (const id of reference.rowIds) if(rows.get(id)['处理结论']!=='未实施') {
        verificationPendingIds.add(id);
        rows.get(id)['后续事项']=[rows.get(id)['后续事项'],'验证证据缺失或变化，需补齐'].filter(Boolean).join('；');
      }
    }
  }
  const buildReceiptGaps = [];
  for (const receipt of runtimeReceipts) {
    const missing = receipt.rowIds.filter(id => buildHashes.has(id) && !buildHashes.get(id).has(receipt.hash));
    if (missing.length) buildReceiptGaps.push(`运行 ${receipt.runId} 的 after 构建回执与 ${missing.length} 行已登记构建不一致，请用 record-verification 登记 ${receipt.path ?? receipt.hash}`);
  }
  state.gaps.push(...buildReceiptGaps);
  for (const { id, reference, rowStatus, comparison, images } of rowChecks) {
    const row = rows.get(id);
    row['处理说明'] += `\n验证说明：${reference.name ?? reference.kind} ${rowStatus}${reference.details ? `；${reference.details}` : ''}`;
    if (rowStatus === 'UNVERIFIED' && passedComparisons.has(comparison)) continue;
    if (images !== undefined) {
      screenshots ??= {};
      screenshots[id] = images;
    }
    if (rowStatus !== 'PASS' && (row['处理结论'] !== '未实施' || reference.purpose === 'SMOKE')) {
      verificationPendingIds.add(id);
      row['后续事项'] = [row['后续事项'], `${reference.kind} 验证${rowStatus === 'STALE' ? '已过期，需重新执行' : '未通过或证据不足'}`].filter(Boolean).join('；');
    }
  }
  if (mode === 'upgrade') {
    const baseline = progress.decisions?.baselineBuild;
    const modified = progress.buildInputsChanged === true
      || [...state.canonical.values(), ...(progress.ruleGapReviews ?? [])].some(row => row.outcome === 'MODIFIED');
    const hasBaseline = builds.some(reference => buildPhase(reference) === 'baseline');
    const hasFinal = builds.some(reference => buildPhase(reference) === 'final');
    if (baseline?.action === 'RUN' && !hasBaseline) {
      state.gaps.push('已要求适配前构建，缺少基线构建回执');
      verification.push({name:'适配前编译', status:'原工程编译状态未验证', details:'缺少已要求的适配前构建回执', evidence:[]});
    }
    if (modified && !hasFinal && (baseline || !builds.length)) {
      state.gaps.push('源码或配置已修改，缺少修改后完整构建回执');
      verification.push({name:'修改后完整构建', status:'修改后编译状态未验证', details:'缺少修改后完整构建回执', evidence:[]});
    }
    // Older tasks predate the optional baseline. Keep their original verification requirement.
    if (!['RUN', 'SKIP'].includes(baseline?.action) && !builds.length) {
      const answer = progress.decisions?.runtime?.answer;
      state.gaps.push(`${compileNotRunGap}${typeof answer === 'string' && answer.trim() ? `；验证安排答复：${answer.trim()}` : ''}`);
    }
    if (baseline?.action === 'SKIP' && !builds.length && !modified) {
      if (!verification.length) verification.push({name:'设备运行', status:'NOT_RUN', details:'没有当前设备验证证据', evidence:[]});
      let details = '本轮沿用默认跳过，未记录前置构建提问或答复';
      if (baseline.answer && baseline.source) details = `用户选择跳过前置构建：${baseline.answer}`;
      else if (baseline.asked === true) details = '已询问前置构建，尚未记录用户答复';
      verification.push({name:'适配前编译', status:'原工程编译状态未验证', details, evidence:[]});
    }
    const log = baseline?.log;
    if (log?.source && log.time && log.summary) {
      verification.push({name:'已有 IDE 日志', status:'历史记录', details:`${log.time} · ${log.source} · ${log.summary}`, evidence:[]});
    }
  }
  if (!verification.length) verification.push({name:'编译构建 / 设备运行',status:'NOT_RUN',details:'没有当前验证证据；不表示验证通过',evidence:[]});
  const runtimeEnvironment=progress.decisions?.runtime?.environment;
  if (progress.decisions?.runtime?.mode==='COMPARE' && runtimeEnvironment?.status==='SKIPPED' && runtimeEnvironment.downloadConsent?.approved===false) {
    const consent=runtimeEnvironment.downloadConsent;
    verification.push({name:'设备验证（环境下载已拒绝）',status:'NOT_RUN',
      details:[runtimeEnvironment.warning ?? '本地环境不可用且用户拒绝下载，本次跳过设备验证，其他已授权流程继续',
        runtimeEnvironment.reason,consent.answer,consent.source].filter(Boolean).join('；'),evidence:[]});
  }
  const repair=progress.decisions?.repair ?? {};
  const ruleGaps=mode==='upgrade'?await readRuleGapReviews(state.scanMetadata,progress):null;
  if (ruleGaps) { state.gaps.push(...ruleGaps.gaps); state.snapshots.push(...ruleGaps.snapshots); }
  // RNOH 工程的 U04a 结论没有 rowId，单独登记；未登记完的数量计入遗留事项。非 RNOH 工程为 null。
  const rnohReviews=mode==='upgrade'?readRnohReviews(state.scanMetadata,progress):null;
  if (rnohReviews) state.gaps.push(...rnohReviews.gaps);
  const changes=state.inspected.groups.map(group=>{
    const record=state.records.find(entry=>entry.value?.rowResults?.some(row=>group.rowIds.includes(row.rowId)));
    const summary=record?.value?.changeSummary ?? {};
    return {identity:group.identity,ruleId:group.ruleId,version:group.version,rowIds:group.rowIds,...summary,
      business:mode==='upgrade' ? summary.business : group.rowIds.map(id=>state.canonical.get(id)?.reason).filter(Boolean).join('\n'),
      compatibility:[...new Set(group.rowIds.map(id=>state.canonical.get(id)?.compatibility).filter(Boolean))].join('\n'),
      gaps:group.rowIds.map(id=>rows.get(id)?.['后续事项']).filter(Boolean).join('\n')};
  });
  const noImplementation=[...(repair.declinedItems ?? []),...(repair.declinedSharedItems ?? [])].some(item=>activeDecision(item,repair))
    && ![...(repair.approvedItems ?? []),...(repair.approvedSharedItems ?? [])].some(item=>activeDecision(item,repair));
  const data={projectKey:participant.projectKey,configuration:{oldTarget:versions.oldTarget ?? '',target:versions.target ?? '',compatible:versions.compatible ?? '',
    implementation:progress.configurationImplementation ?? (noImplementation?'用户选择不实施，源码与配置保持原状':mode==='upgrade'?'':'未登记配置实施事实')},changes,verification,nextSteps:[]};
  // 版本缺口以进度记录为单一来源：validate 与报告共用同一份结论，渲染层不再重复生成。
  const versionDisplay = mode==='upgrade' ? upgradeVersionDisplay({versions,configuration:data.configuration}) : null;
  const versionPending = versionDisplay?.missing ?? [];
  if (versionPending.length) state.gaps.push(configurationGapLabel(versionPending));
  const pendingIds=new Set(projected.filter(row=>row['后续事项'].trim() || row['处理结论']==='待决策').map(row=>row.rowId));
  for (const row of state.canonical.values()) if(row.category==='待分类' || row.decisionOutdated) pendingIds.add(row.rowId);
  for (const id of state.reviewRowIds) pendingIds.add(id);
  const selections = progress.decisions?.runtime?.selections?.filter(s => s.sourceSha256 === state.raw.sha256) ?? [];
  if (selections.length) {
    const selected = new Set(selections.flatMap(s => s.rowIds).filter(id => state.canonical.has(id)));
    const pendingSelected = [...pendingIds].filter(id => selected.has(id));
    state.runtimeScope = { runs: runtimeResults, selected: selected.size, outside: state.raw.rowIds.length - selected.size,
      pendingSelected: pendingSelected.length, pendingOutside: pendingIds.size - pendingSelected.length,
      pendingExamples: pendingSelected.slice(0, 10).map(rowId => ({ rowId, reason: rows.get(rowId)?.['后续事项'] || state.canonical.get(rowId)?.outcome })) };
  }
  state.pendingCount=pendingIds.size;
  state.pendingCounts.nextCount=[...state.canonical.values()].filter(row=>row.next.trim() || verificationPendingIds.has(row.rowId)).length;
  return {...state,buildReceiptGaps,projectedRows:projected,screenshots,reportData:data,verificationPendingIds,versionPending,ruleGaps,rnohReviews,scanEvidence};
}
