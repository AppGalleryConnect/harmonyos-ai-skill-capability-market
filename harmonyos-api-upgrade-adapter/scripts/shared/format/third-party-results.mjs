import { stringifyCsv, parseCsv } from './csv.mjs';
import { apiLevelOf } from '../platform/version.mjs';

// Coverage is computed at render time from the scanned inventory facts plus the registered
// project target, so a target change re-classifies without re-scanning. An unparsable or
// missing declaration stays UNDECLARED — it must never display as MEETS_TARGET.
export const THIRD_PARTY_HEADERS = ['库名', '安装版本', '声明', '形态', '来源模块',
  '库minAPI', '库targetAPI', '规范化API级', '覆盖分类', '后续建议'];
// The behavior report adds the analysis conclusions recorded in progress.thirdPartyReview; the
// deprecated report lists libraries only and keeps the ten columns.
export const THIRD_PARTY_ANALYSIS_HEADERS = ['分析来源', '升级影响', '分析说明'];
export const THIRD_PARTY_DIRECT_SCOPE = 'DIRECT_DEPENDENCIES';
export const THIRD_PARTY_DIRECT_SCOPE_NOTICE = '本次仅核对工程各模块直接声明的三方库。传递依赖未评估。';
export const THIRD_PARTY_CONFIRM_LABEL = '需自行确认';
export const THIRD_PARTY_TARGET_MET_LABEL = '库 target API 已达标';
export const THIRD_PARTY_FORM_LABELS = Object.freeze({ SOURCE: '源码', BINARY: '二进制', LOCAL_HAR: '本地 HAR', LOCAL_MODULE: '本地模块' });
export const THIRD_PARTY_COVERAGE_LABELS = Object.freeze({ BELOW_TARGET: '低于目标', MEETS_TARGET: '达标', UNDECLARED: '未声明' });
export const THIRD_PARTY_SOURCE_LABELS = Object.freeze({ BUILTIN_TABLE: '内置分析表', SOURCE_SCAN: '库源码分析' });
export const THIRD_PARTY_REVIEW_LABELS = Object.freeze({ NOT_AFFECTED: '不受影响', AFFECTED: '受影响', EVIDENCE_GAP: '证据不足' });
// Scan-time inventory states; they describe what the scanner could do, not a conclusion, and stay script-side.
export const THIRD_PARTY_ANALYSIS_LABELS = Object.freeze({ LISTED_ONLY: '仅列举', ANALYSIS_ELIGIBLE: '源码可用·待分析', ANALYZED: '已分析' });

const lookupReasons = Object.freeze({
  LIB_NOT_FOUND: '内置分析表暂无该库记录',
  TABLE_UNANALYZED: '内置分析表暂无可用评估意见',
  ANALYSIS_UNBOUND: '缺少当前库版本可复用的评估依据',
  SDK_MISMATCH: '评估记录对应的目标 SDK 不同',
  VERSION_MISMATCH: '评估记录对应的库版本不同',
  RANGE_MISMATCH: '评估记录对应的 SDK 升级区间不同',
});

export const thirdPartyDisplayVersion = lib => lib.versionResolved === false ? '版本待确认' : lib.version ?? '';

export function thirdPartyTargetCheckDescription(check) {
  if (!check) return '';
  if (check.coverage === 'MEETS_TARGET' || check.coverage === 'BELOW_TARGET')
    return `库声明 API ${check.targetApiLevel}，工程目标 API ${check.projectTargetApiLevel}`;
  const reasons = {
    OK: '库声明缺少可解析的 target API',
    LOCK_UNAVAILABLE: '缺少主工程安装锁，无法核对库 target API',
    LOCK_CHANGED: '主工程安装锁与初始扫描不同，重新扫描后可核对库 target API',
    STORE_OUTSIDE_PROJECT: '安装文件路径越出工程依赖目录，无法核对库 target API',
    NOT_INSTALLED: '未找到该库的安装目录',
    MODULE_JSON_MISSING: '已安装库未提供 module.json',
    MODULE_JSON_UNPARSABLE: '已安装库的 module.json 无法解析',
    MODULE_JSON_UNREADABLE: '已安装库的 module.json 无法读取',
    SOURCE_OUTSIDE_PROJECT: '工程外本地依赖缺少可核对的安装声明',
  };
  return Object.hasOwn(reasons, check.readStatus) ? reasons[check.readStatus] : '';
}

export function thirdPartyConfirmationReason(lib, review, match, targetCheck) {
  if (review?.conclusion) return '';
  if (review) return '有评估意见，影响未标注';
  const lookup = lib.versionResolved === false ? '锁文件未提供可用于查表的确切库版本'
    : Object.hasOwn(lookupReasons, match) ? lookupReasons[match] : '本次尚未登记查表结果';
  const target = thirdPartyTargetCheckDescription(targetCheck);
  return target ? `${lookup}。${target}` : lookup;
}

export function thirdPartyCoverageOf(lib, targetLevel) {
  if (targetLevel === null || lib.readStatus !== 'OK' || !Number.isFinite(lib.targetApiLevel)) return 'UNDECLARED';
  return lib.targetApiLevel < targetLevel ? 'BELOW_TARGET' : 'MEETS_TARGET';
}

export function classifyThirdPartyCoverage(libs, targetInput) {
  const targetLevel = targetInput === null || targetInput === undefined || targetInput === '' ? null : apiLevelOf(targetInput);
  const rows = (Array.isArray(libs) ? libs : []).map(lib => ({
    ...lib,
    coverage: thirdPartyCoverageOf(lib, targetLevel),
  }));
  return { targetLevel, rows };
}

// Closed-source and prebuilt libraries cannot be source-scanned for behavior changes; the advice
// stays a deterministic boundary statement without exposing any reserved analysis capability.
export function thirdPartyAdvice(lib) {
  if (lib.coverage === 'BELOW_TARGET')
    return '库声明的 target API 低于工程目标版本；建议升级库版本或联系上游确认兼容性';
  if (lib.coverage === 'MEETS_TARGET') return '';
  const reasons = {
    STORE_OUTSIDE_PROJECT: '依赖物理路径越出 ohpm store 或所属包目录，未读取',
    NOT_INSTALLED: '依赖未安装，需先执行 ohpm install 后重新扫描',
    MODULE_JSON_UNPARSABLE: '库自带 module.json 无法解析，无法判定版本覆盖',
    MODULE_JSON_MISSING: '库未提供 module.json（可能为非鸿蒙库），无法判定版本覆盖',
    SOURCE_OUTSIDE_PROJECT: '本地源码模块不在工程源码范围内，本次扫描不覆盖，无法判定版本覆盖',
    // Inventories scanned before in-project local modules were counted instead of listed.
    NOT_APPLICABLE: '本地依赖未读取版本声明，无法判定版本覆盖',
  };
  return reasons[lib.readStatus] ?? '缺少工程 target 或库版本声明，无法判定版本覆盖';
}

// The conclusion of a library's review, or an empty cell triple when it has none. A table review
// quotes the spreadsheet; a scan review quotes the model's summary, its advice and its evidence.
export function thirdPartyAnalysisCells(review) {
  if (!review) return { '分析来源': '', '升级影响': '', '分析说明': '' };
  const table = review.source === 'BUILTIN_TABLE';
  const explanation = table
    ? [review.evaluation, review.remarks?.trim() ? `备注：${review.remarks.trim()}` : '']
    : [review.summary, review.proposal?.trim() ? `建议：${review.proposal.trim()}` : '', ...(review.evidence ?? [])];
  return { '分析来源': THIRD_PARTY_SOURCE_LABELS[review.source] ?? review.source,
    '升级影响': review.conclusion == null ? '未标注' : THIRD_PARTY_REVIEW_LABELS[review.conclusion] ?? review.conclusion,
    '分析说明': explanation.filter(Boolean).join('\n') };
}

/** Attach each library the review that is currently recorded for it (by name and version). */
export function attachThirdPartyReviews(rows, reviews, matches = {}, targetChecks = new Map()) {
  return rows.map(lib => {
    const id = `${lib.name}@${lib.version}`;
    return { ...lib, review: reviews.get(id) ?? null, match: Object.hasOwn(matches, id) ? matches[id] : null,
      targetCheck: targetChecks.get(id) };
  });
}

export const thirdPartyHeaders = ({ analysis = false } = {}) => analysis ? [...THIRD_PARTY_HEADERS, ...THIRD_PARTY_ANALYSIS_HEADERS] : THIRD_PARTY_HEADERS;

function resultAnalysisCells(lib, directOnly) {
  const cells = thirdPartyAnalysisCells(lib.review);
  if (!directOnly || lib.review?.conclusion) return cells;
  if (lib.targetCheck?.coverage === 'MEETS_TARGET') return { ...cells, '分析来源': '已安装库声明',
    '分析说明': `${THIRD_PARTY_TARGET_MET_LABEL}（${thirdPartyTargetCheckDescription(lib.targetCheck)}）` };
  return { ...cells, '升级影响': THIRD_PARTY_CONFIRM_LABEL,
    '分析说明': [thirdPartyConfirmationReason(lib, lib.review, lib.match, lib.targetCheck), cells['分析说明']].filter(Boolean).join('\n') };
}

export function formatThirdPartyResults(rows, { analysis = false, directOnly = false } = {}) {
  const headers = thirdPartyHeaders({ analysis });
  return stringifyCsv(headers, (Array.isArray(rows) ? rows : []).map(lib => ({
    '库名': lib.name ?? '',
    '安装版本': directOnly ? thirdPartyDisplayVersion(lib) : lib.version ?? '',
    '声明': lib.specifier ?? '',
    '形态': THIRD_PARTY_FORM_LABELS[lib.form] ?? lib.form ?? '',
    '来源模块': Array.isArray(lib.modules) ? lib.modules.join('、') : '',
    '库minAPI': lib.apiVersions?.minAPIVersion ?? '',
    '库targetAPI': lib.targetCheck?.targetAPIVersion ?? lib.apiVersions?.targetAPIVersion ?? '',
    '规范化API级': lib.targetCheck?.targetApiLevel ?? lib.targetApiLevel ?? '',
    '覆盖分类': lib.targetCheck?.coverage === 'UNDECLARED' ? '无法判定'
      : THIRD_PARTY_COVERAGE_LABELS[lib.targetCheck?.coverage ?? lib.coverage] ?? '',
    '后续建议': directOnly ? (lib.review?.conclusion || lib.targetCheck?.coverage === 'MEETS_TARGET'
      ? '' : '当前库版本暂无适用评估，需自行确认') : thirdPartyAdvice(lib),
    ...(analysis ? resultAnalysisCells(lib, directOnly) : {}),
  })));
}

export function checkThirdPartyResultColumns(bytes, rows, { analysis = false, directOnly = false } = {}) {
  const csv = parseCsv(bytes.toString('utf8'));
  if (JSON.stringify(csv.headers) !== JSON.stringify(thirdPartyHeaders({ analysis }))) throw new Error('三方库结果CSV表头与三方库结果格式不一致');
  if (csv.rows.length !== rows.length) throw new Error('三方库结果CSV行数与当前清单不一致');
  // The analysis cells must still say what the recorded reviews say.
  if (analysis) for (const [index, row] of rows.entries()) for (const [header, value] of Object.entries(resultAnalysisCells(row, directOnly)))
    if (csv.rows[index][header] !== value) throw new Error(`三方库结果CSV的分析结论与登记不一致：${row.name}@${row.version}`);
  return csv;
}
