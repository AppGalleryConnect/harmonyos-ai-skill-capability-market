import path from 'node:path';
import { readFile, realpath, lstat } from 'node:fs/promises';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { batchArtifactPaths, assertBatchDirectory } from '../shared/platform/artifact-layout.mjs';
import { readProjectScan } from '../shared/platform/group-results.mjs';
import { readVerification } from '../shared/platform/task-view.mjs';
import { relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { acceptanceCounts } from '../shared/platform/runtime-verdict.mjs';
import { loadProject } from '../scanner/core/project.mjs';

// 旧任务只在进度里登记回执路径。实际状态、报错和日志一律按回执重新读取。
async function readBuild(state, phase, record, resource, analysis) {
  const { participant, snapshots } = state;
  const layout = participant.outputLayout;
  const name = phase === 'baseline' ? '迁移前构建' : '迁移后完整构建';
  const entry = { kind: 'build', phase, name, evidence: [], status: 'UNVERIFIED' };
  try {
    const file = path.resolve(layout.deliveryDirectory, record);
    const root = await realpath(layout.scanDirectory);
    if (relativePathInside(root, await realpath(file)) === null) return { ...entry, details: '构建回执位于本次任务目录之外，请核对来源。' };
    const bytes = await readFile(file);
    const inputs = state.progress.value?.delivery?.reportInputs;
    const prior = inputs?.buildSources ?? inputs?.files ?? [];
    const changed = (file, hash) => prior.some(snapshot => samePath(snapshot.file, file) && snapshot.hash !== hash);
    if (changed(file, sha256(bytes))) return { ...entry, status: 'STALE', details: '已发布的构建回执发生变化，请核实新的构建记录。' };
    const receipt = JSON.parse(bytes.toString('utf8').replace(/^\ufeff/, ''));
    const product = receipt.build?.args?.find(arg => arg.startsWith('product='));
    if (!receipt.cwd || !samePath(await realpath(receipt.cwd), participant.physicalRoot) ||
        product && participant.inputs?.product && product !== 'product=' + participant.inputs.product)
      return { ...entry, details: '构建工程或产品与本次迁移不一致。' };
    if (phase === 'final') {
      const start = participant.attempts.find(attempt => attempt.batchId === participant.initialBatchId);
      if (Date.parse(receipt.completedAt) < Date.parse(start?.createdAt))
        return { ...entry, status: 'STALE', details: '该回执早于初扫，请登记迁移后的完整构建。' };
    }
    const stages = [receipt.gradle, receipt.install, ...(receipt.install?.attempts ?? []), receipt.bundle, receipt.build,
      ...Object.entries(receipt).filter(([key]) => /^strip\d+$/.test(key)).map(([,value]) => value)];
    for (const stage of stages.filter(Boolean)) for (const stream of ['stdout','stderr']) {
      if (!stage[stream]) continue;
      const log = await realpath(path.resolve(path.dirname(file),stage[stream]));
      if (relativePathInside(root, log) === null) return { ...entry, details: '日志位于本次任务目录之外，请核对来源。' };
    }
    const reference = { kind: 'build', phase, record, sha256: sha256(bytes), rowIds: [] };
    const result = await readVerification(state, reference);
    if (result.evidence.some(file => changed(file, result.snapshots.find(item => item.file === file)?.hash)))
      return { ...entry, status: 'STALE', details: '已发布的构建日志发生变化，请重新核实。' };
    snapshots.push(...result.snapshots);
    const { problems, installFailed, installSkipped, installAttempts } = result;
    const installed = installSkipped || receipt.install?.status === 'SUCCEEDED' && receipt.install.exitCode === 0;
    const status = !installed && result.status === 'PASS' ? 'UNVERIFIED' : result.status;
    const evidence = await Promise.all(result.evidence.map(item => resource(item, item === file ? '构建回执' : path.basename(item))));
    const details = { PASS: installSkipped ? '已跳过依赖下载，使用现有依赖构建成功。' : '完整构建成功。', FAIL: installFailed ? '依赖安装失败，未进入编译。' : '构建未成功，详见构建记录。',
      STALE: '输入已变化，请重新构建。', UNVERIFIED: '构建阶段或日志记录不完整。' }[status];
    return { ...entry, status, details, evidence, sources: result.evidence, problems, installFailed, installSkipped, installAttempts,
      analysis: Array.isArray(analysis) ? analysis.filter(item => item?.key && item.cause && item.solution) : [] };
  } catch (error) {
    return { ...entry, details: error.code === 'ENOENT' ? '构建回执或日志缺失，请核对文件。' : '无法核实构建回执，请检查来源或重新构建。' };
  }
}

export function coverageProblem(scan) {
  const coverage = scan?.deprecationCoverage;
  if (coverage?.unresolvedCount || scan?.unresolved?.length) return '存在无法解析的调用，请核对扫描记录。';
  if (coverage?.status !== 'COMPLETE' || ['arkts','cpp'].some(key =>
    !['COMPLETE','NOT_APPLICABLE'].includes(scan?.scanCoverage?.[key])) ||
    scan.scanCoverage.nativePasses?.some(item => ['FAILED','PARTIAL','TIMED_OUT'].includes(item.status)))
    return '扫描覆盖不完整，无法确认全部残留。';
  return '';
}

async function currentSource(state, scan) {
  if (!scan?.sourceSnapshot || !scan.buildProfileHash) return 'UNKNOWN';
  const { participant, snapshots } = state;
  const { product, scanDirs, scanModules, projectType } = participant.inputs ?? {};
  const { excludeDirs, exclusionPolicy } = scan.sourceScope ?? {};
  try {
    const inputs = [];
    const project = await loadProject(participant.projectRoot, product, scanDirs, scanModules, projectType, {
      excludeDirs, exclusionPolicy, onSourceSnapshotFile(file, bytes) { inputs.push({ file, hash: sha256(bytes) }); },
    });
    snapshots.push(...inputs, { file: project.buildProfilePath, hash: project.buildProfileHash });
    return project.sourceSnapshot === scan.sourceSnapshot && project.buildProfileHash === scan.buildProfileHash ? 'MATCH' : 'STALE';
  } catch {
    return 'UNKNOWN';
  }
}

const residualKinds = new Set(['合法低版本回退', '尚未迁移', '依赖代码告警', '新增废弃调用', '工具缺口']);

// 仅采纳本批次按 findingId 登记的核对结果。行号变化或同名接口不足以判断归属。
function residualRows(scan, verification) {
  const reviews = scan.batchId === verification.rescanBatchId && Array.isArray(verification.residuals)
    ? verification.residuals : [];
  return scan.findings.map(row => {
    const matches = reviews.filter(item => item?.findingId && item.findingId === row.findingId);
    const review = matches.length === 1 && residualKinds.has(matches[0].kind) && matches[0].reason?.trim() ? matches[0] : null;
    return { title: row.sourceSymbol || row.Title, location: row['Code Location'], kind: review?.kind ?? '待核实',
      reason: review?.reason, next: review?.next || (review?.kind === '合法低版本回退' ? '保留兼容分支' : '核对当前调用及迁移方案') };
  });
}

async function readRescan(state, modified, resource) {
  const { participant, scanMetadata: initial, snapshots } = state;
  const verification = state.progress.value?.verification ?? {};
  const attempt = participant.attempts.findLast(item => item.scanPurpose === 'rescan');
  const issue = (status, details) => ({ status, details, gap: true });
  if (verification.rescan === 'STALE') return issue('证据过期', '复扫记录已失效，请重新复扫。');
  if (!attempt) return modified ? issue('未执行', '修改后缺少同范围复扫，请重新扫描。')
    : { status: '未执行', details: '本次未修改源码或构建配置。' };
  if (attempt.status !== 'SUCCEEDED') return issue(({ FAILED: '失败', RUNNING: '进行中', INTERRUPTED: '已中断' })[attempt.status] ?? '未完成',
    attempt.error?.message || '最新复扫尚未完成，无法确认残留。');
  if (attempt.origin !== 'SCANNER' || !attempt.scanJsonSha256 || !attempt.sha256)
    return issue('未验证', '缺少可核对的复扫原件。');
  try {
    const layout = batchArtifactPaths(participant.outputLayout.taskDirectory, attempt.batchId, 'deprecated',
      { projectKey: participant.projectKey, scanPurpose: 'rescan' });
    await assertBatchDirectory(layout, layout.scannerDirectory);
    await assertBatchDirectory(layout, path.dirname(layout.rawCsv));
    for (const file of [layout.rawCsv, layout.scanJson]) {
      if (!(await lstat(file)).isFile()) return issue('未验证', '复扫原件无效。');
    }
    const result = await readProjectScan({ ...participant, outputLayout: layout, initialBatchId: attempt.batchId }, 'deprecated');
    const scan = result.scanMetadata;
    snapshots.push(...result.snapshots);
    if (scan.batchId !== attempt.batchId || !initial?.sourceScope || !scan.sourceScope ||
        sha256(JSON.stringify(scan.sourceScope)) !== attempt.scopeSha256 ||
        !initial.versionResolution?.scanToSdkVersion || !initial.deprecationCoverage?.sdkSnapshot ||
        sha256(JSON.stringify(initial.sourceScope)) !== attempt.scopeSha256 ||
        initial.versionResolution?.scanToSdkVersion !== scan.versionResolution?.scanToSdkVersion ||
        initial.deprecationCoverage?.sdkSnapshot !== scan.deprecationCoverage?.sdkSnapshot)
      return issue('范围待核实', '复扫批次、扫描范围或 SDK 与初扫不一致。');
    const source = await currentSource(state, scan);
    const links = [await resource(layout.scanJson, '复扫记录'), await resource(layout.rawCsv, '复扫原表')];
    const incomplete = coverageProblem(scan);
    if (source !== 'MATCH') return { ...issue(source === 'STALE' ? '证据过期' : '未验证',
      '当前源码或配置与复扫快照无法匹配，请重新复扫。'), source, links };
    if (incomplete || !Array.isArray(scan.findings) || scan.findingCount !== scan.findings.length)
      return { ...issue('覆盖不完整', incomplete || '复扫命中数量与明细不一致。'), source, links };
    const rows = residualRows(scan, verification);
    const summary = new Map();
    for (const row of rows) summary.set(row.kind, (summary.get(row.kind) ?? 0) + 1);
    const breakdown = [...summary].map(([kind,n]) => kind + ' ' + n + ' 处').join('，');
    const pending = rows.filter(row => row.kind !== '合法低版本回退').length;
    const files = scan.deprecationCoverage.scannedFileCount;
    return { status: rows.length ? `${rows.length} 处残留` : '未发现残留', rows, links, source, gap: pending > 0,
      details: `按初扫范围复扫${Number.isInteger(files) ? ' ' + files + ' 个文件' : ''}，发现 ${rows.length} 处废弃调用。`
        + (breakdown ? breakdown + '。' : '') };
  } catch {
    return issue('未验证', '复扫原件缺失、已变化或无法核对，请检查该批次证据。');
  }
}

function runtimeResult(progress, entries, verifiedRuns) {
  const choice = progress.decisions?.runtime;
  const verification = progress.verification ?? {};
  const recorded = entries.filter(entry => entry.kind === 'runtime');
  if (recorded.length) {
    const runs = [...verifiedRuns.values()];
    const counts = acceptanceCounts(Object.assign({}, ...runs.map(item => item.rowStatuses)));
    const status = recorded.some(item => item.status === 'STALE') ? 'STALE'
      : runs.length !== recorded.length ? 'UNVERIFIED' : counts.status;
    const details = recorded.map(item => item.details).filter(Boolean);
    if (counts.selected) details.unshift(`通过 ${counts.passed} 处，失败 ${counts.failed} 处，未验证 ${counts.unverified} 处`);
    return { status, details: details.join('。'), links: recorded.flatMap(item => item.evidence), gap: status !== 'PASS' };
  }
  if (['不运行', 'NOT_RUN', 'SKIP'].includes(choice?.mode) && choice.answer && choice.source)
    return { status: '未执行', details: '用户选择不执行真机验证。' };
  if (['未要求','NOT_REQUESTED'].includes(choice?.mode) || !choice?.mode && (!verification.runtime || verification.runtime === 'NOT_RUN'))
    return { status: '未要求', details: '本次未要求真机验证。' };
  const status = ({ FAIL: '失败', FAILED: '失败', STALE: '证据过期', NOT_RUN: '未执行', BLOCKED: '执行受阻', PARTIAL: '部分验证' })[verification.runtime] ?? '未验证';
  return { status, details: verification.runtimeNote || '尚无可核对的当前包功能验证记录。', gap: true };
}

export async function migrationEvidence(state, resource) {
  const progress = state.progress.value ?? {};
  const baseline = progress.decisions?.baselineBuild ?? {};
  const verification = progress.verification ?? {};
  const entries = [];
  for (const entry of state.reportData.verification.filter(item => item.kind)) {
    const evidence = await Promise.all(entry.evidence.map(file => resource(file, path.basename(file))));
    entries.push({ ...entry, evidence });
  }
  const modified = progress.buildInputsChanged === true || state.projectedRows.some(row => row['处理结论'] === 'MODIFIED');
  const rescan = await readRescan(state, modified, resource);
  const builds = [];
  for (const [phase, record, analysis] of [['baseline', baseline.receipt, baseline.analysis],
    ['final', verification.compileReceipt, verification.compileAnalysis]]) {
    const registered = entries.filter(entry => entry.kind === 'build' && entry.phase === phase);
    if (registered.length) builds.push(...registered);
    else if (record && phase === 'final' && modified && baseline.receipt &&
        samePath(path.resolve(state.participant.outputLayout.deliveryDirectory, record),
          path.resolve(state.participant.outputLayout.deliveryDirectory, baseline.receipt)))
      builds.push({ phase, name: '迁移后完整构建', status: 'UNVERIFIED', details: '迁移前回执不能验证本次修改。', evidence: [] });
    else if (record) builds.push(await readBuild(state, phase, record, resource, analysis));
  }
  const current = builds.findLast(entry => entry.phase === 'final') ?? (modified ? null : builds.at(-1));
  const skipped = !current && !modified && baseline.action === 'SKIP';
  if (!current && !skipped) builds.push({ phase: modified ? 'final' : 'baseline', status: 'UNVERIFIED', evidence: [],
    name: modified ? '迁移后完整构建' : '迁移前构建', details: modified ? '源码或配置已修改，缺少迁移后完整构建回执。' : '未取得构建回执，无法确认编译结果。' });
  if (current?.status === 'PASS' && verification.compile === 'STALE') {
    current.status = 'STALE';
    current.details = '当前构建记录已失效，请重新构建。';
  }
  const source = rescan.source ?? (!modified && current ? await currentSource(state, state.scanMetadata) : null);
  if (source === 'STALE' && current?.status === 'PASS') {
    current.status = 'STALE';
    current.details = '源码或配置在扫描后发生变化，请重新构建。';
  }
  const build = current?.status ?? (skipped ? 'NOT_RUN' : 'UNVERIFIED');
  const runtime = runtimeResult(progress, entries, state.verifiedRuns);
  if (verification.runtime === 'STALE') {
    runtime.status = 'STALE';
    runtime.details = '原真机验证记录已失效，请按确认的范围重新验证。';
    runtime.gap = true;
  }
  if (runtime.status === 'PASS' && build !== 'PASS') {
    runtime.status = 'UNVERIFIED';
    runtime.details = '当前构建尚未通过核验，请确认设备测试所用安装包。';
    runtime.gap = true;
  }
  const gaps = [build !== 'PASS' && !skipped && '当前构建未通过核验', rescan.gap && rescan.details,
    runtime.gap && '真机验证尚未完成'].filter(Boolean);
  // 保留已登记路径首次发布时的摘要，避免同一份被替换的日志在重试发布后恢复为有效。
  const inputs = progress.delivery?.reportInputs;
  const prior = inputs?.buildSources ?? [];
  const buildSources = [...prior];
  const paths = new Set(builds.flatMap(entry => entry.sources ?? []));
  for (const { file, hash } of state.snapshots) {
    if (!hash || !paths.has(file)) continue;
    if (!buildSources.some(source => samePath(source.file, file))) buildSources.push({ file, hash });
  }
  return { builds, build, rescan, runtime, modified, gaps, buildSources };
}
