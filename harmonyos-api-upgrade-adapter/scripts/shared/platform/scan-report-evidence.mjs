import { reviewedInventory } from './third-party-reviews.mjs';
import { lstat } from 'node:fs/promises';
import { requireFullInventory, inventoryCounts } from '../format/third-party-results.mjs';
import { assertBatchDirectory } from './artifact-layout.mjs';
import { optionalJson } from './group-results.mjs';

// HTML and CSV share this projection. Lookup and verification still use the full scan metadata.
function reportInventory(inventory, kmp) {
  if (inventory == null) return null;
  requireFullInventory(inventory);
  const scanned = ['SCANNED', 'PARTIAL'].includes(kmp?.status) && Number.isSafeInteger(kmp.scannedFileCount) && kmp.scannedFileCount > 0;
  const published = Array.isArray(kmp?.artifacts) && kmp.artifacts.some(item =>
    [item?.module, item?.path, item?.abi].every(value => typeof value === 'string' && value.trim()));
  if (!scanned && !published) return inventory;
  const libs = inventory.libs.filter(lib => !['NATIVE_PATHS', 'PACKAGE_NAME'].includes(lib.composeBridgeEvidence));
  if (libs.length === inventory.libs.length) return inventory;
  const hidden = inventory.libs.filter(lib => !libs.includes(lib)).map(lib => lib.id + ' ');
  const gaps = inventory.gaps?.filter(gap => !hidden.some(prefix => gap.startsWith(prefix)));
  return { ...inventory, libs, gaps, libCount: libs.length, ...inventoryCounts(libs) };
}

async function readLegacyEvidence(layout, file) {
  let info;
  try { info = await lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  await assertBatchDirectory(layout, layout.scannerDirectory);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(`扫描证据不是批次内的普通文件：${file}`);
  return optionalJson(file);
}

export async function readScanReportEvidence(state) {
  const { participant, scanMetadata } = state;
  const layout = participant.outputLayout;
  const attempt = participant.attempts.find(item => item.batchId === participant.initialBatchId);
  let coverage = scanMetadata?.scanCoverage, applicability = scanMetadata?.projectApplicability;
  let devecoRuleScope = scanMetadata?.devecoRuleScope;
  const sources = state.scanMetadataFile ? [state.scanMetadataFile] : [];
  const snapshots = [];
  if (!coverage && attempt?.origin === 'SCANNER') {
    const legacy = await readLegacyEvidence(layout, layout.coverageJson);
    const diagnostics = await readLegacyEvidence(layout, layout.diagnosticsJson);
    coverage = { cpp: legacy?.value?.scanCoverage?.cpp, nativePasses: diagnostics?.value?.nativePasses };
    applicability ??= legacy?.value?.projectApplicability;
    devecoRuleScope ??= legacy?.value?.devecoRuleScope;
    for (const snapshot of [legacy, diagnostics].filter(item => item?.value)) {
      snapshots.push({ file: snapshot.file, hash: snapshot.hash });
      sources.push(snapshot.file);
    }
  }
  const incomplete = ['TIMED_OUT', 'PARTIAL', 'FAILED'];
  const passes = Array.isArray(coverage?.nativePasses) ? coverage.nativePasses : [];
  const gaps = passes.filter(pass => incomplete.includes(pass.status));
  if (!gaps.length && incomplete.includes(coverage?.cpp)) gaps.push({ status: coverage.cpp });
  const summary = pass => {
    const modules = pass.modules?.length ? pass.modules.join('、') : '模块未知';
    const status = pass.status === 'TIMED_OUT' ? '超时' : pass.status === 'PARTIAL' ? '部分完成' : '未完成';
    const skipped = pass.skippedFiles?.length ? `，跳过 ${pass.skippedFiles.length} 个文件` : '';
    const reason = {
      NATIVE_CONTEXT_UNRESOLVED: '，无法确认 Native 构建上下文',
      NATIVE_BUILD_TOOL_UNAVAILABLE: '，缺少 Hvigor',
      OHPM_UNAVAILABLE: '，缺少 ohpm',
      OHPM_INSTALL_FAILED: '，ohpm install 失败',
      NATIVE_BUILD_FAILED: '，compileNative 补建失败',
      NATIVE_SCAN_FAILED: '，C/C++ 扫描进程执行失败',
      NATIVE_SCAN_NO_OUTPUT: '，C/C++ 扫描进程未生成结果表',
      NATIVE_CONTEXT_STALE: pass.nativeBuild === 'off' ? '，已禁用自动补建' : '，补建后仍无有效上下文',
      NO_SCANNED_FILES: '，后端回报已扫描 0 个文件',
      JAR_EXECUTION_FAILED: '，JAR 执行失败',
      JAR_OUT_OF_MEMORY: '，JAR 堆内存耗尽',
      JAR_COMMITMENT_LIMIT: '，Windows 内存提交失败（1455）',
      UNVERIFIED_BUILD_FALLBACK: '，当前 DevEco 构建未经验证且退回了文本匹配',
    }[pass.failureReason] ?? '';
    const context = {
      NINJA_NOT_FOUND: '，未找到 build.ninja',
      CONFIG_INPUT_MISSING: '，CMake 配置依赖缺失',
      CMAKE_CACHE_NEWER: '，CMake 缓存比 build.ninja 新',
      NINJA_OUTDATED: '，构建配置比 build.ninja 新',
    }[pass.contextReason] ?? '';
    return `${modules} 的 C/C++ 语义扫描${status}${skipped}${context}${reason}，覆盖不完整`;
  };
  const kmp = scanMetadata?.kmp;
  const inventory = state.mode === 'upgrade' ? reviewedInventory(scanMetadata?.thirdPartyLibs, state.progress?.value) : null;
  if (inventory?.recheck) gaps.push({ status: 'PARTIAL', summary: '依赖发生变化，需重新核验相关扫描结果：' + inventory.recheck.affected.join('、') });
  const kotlinGaps = Array.isArray(kmp?.gaps) ? kmp.gaps.filter(gap => typeof gap === 'string')
    .map(gap => ({ status: kmp.status, summary: `KMP：${gap}` })) : [];
  return { cpp: coverage?.cpp, kmp: kmp ?? null, gaps: [...gaps.map(pass => ({ ...pass, summary: pass.summary ?? summary(pass) })), ...kotlinGaps],
    textCandidates: Array.isArray(scanMetadata?.scanCoverage?.textCandidates) ? scanMetadata.scanCoverage.textCandidates : [],
    exclusions: Array.isArray(applicability?.excluded) ? applicability.excluded : [],
    devecoRuleScope: devecoRuleScope ?? null,
    officialEntries: scanMetadata?.officialComparison?.entries ?? [],
    rnoh: scanMetadata?.rnoh && typeof scanMetadata.rnoh === 'object' ? scanMetadata.rnoh : null,
    thirdPartyLibs: reportInventory(inventory, kmp),
    sources, snapshots };
}
