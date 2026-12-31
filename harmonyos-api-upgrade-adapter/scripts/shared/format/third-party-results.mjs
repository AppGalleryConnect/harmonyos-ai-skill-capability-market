import { stringifyCsv, parseCsv } from './csv.mjs';
import { apiLevelOf } from '../platform/version.mjs';

// Coverage is computed at render time from the scanned inventory facts plus the registered
// project target, so a target change re-classifies without re-scanning. An unparsable or
// missing declaration stays UNDECLARED — it must never display as MEETS_TARGET.
export const THIRD_PARTY_HEADERS = ['库名', '安装版本', '声明', '形态', '来源模块',
  '库minAPI', '库targetAPI', '规范化API级', '覆盖分类', '后续建议'];
// The behavior report adds the analysis conclusions recorded in progress.thirdPartyReview; the
// deprecated report adds the graph columns to the ten coverage columns.
export const THIRD_PARTY_ANALYSIS_HEADERS = ['分析来源', '升级影响', '分析说明'];
export const THIRD_PARTY_SCHEMA_VERSION = 5;
export const THIRD_PARTY_ALL_SCOPE = 'ALL_DEPENDENCIES';
export function requireFullInventory(inventory) {
  if (inventory?.schemaVersion !== THIRD_PARTY_SCHEMA_VERSION || inventory.scope !== THIRD_PARTY_ALL_SCOPE || !Array.isArray(inventory.libs))
    throw new Error('仅支持当前版本的全量三方库清单，请重新扫描工程');
}
export const libraryKey = lib => lib.id ?? `${lib.name}@${lib.version}`;
export const dependencyLabel = { DIRECT: '直接', TRANSITIVE: '间接', BOTH: '直接及间接' };
export const pathsText = lib => lib.dependencyPaths?.map(chain => chain.join(' → ')).join('\n') ?? '';
export function inventoryCounts(libs) {
  const versions = new Map();
  for (const lib of libs) {
    if (!versions.has(lib.name)) versions.set(lib.name, new Set());
    if (lib.versionResolved) versions.get(lib.name).add(lib.version);
  }
  const count = kind => libs.filter(lib => lib.dependencyType === kind).length;
  const multiple = [...versions].filter(([, set]) => set.size > 1).map(([name]) => name);
  return { uniqueNameCount: versions.size, directOnlyCount: count('DIRECT'), transitiveOnlyCount: count('TRANSITIVE'),
    bothCount: count('BOTH'), multiVersionNames: multiple, multiVersionNameCount: multiple.length,
    unresolvedVersionCount: libs.filter(lib => !lib.versionResolved).length };
}
export function upstreamAdvice(lib) {
  if (lib.identityConflict) return '请核实同名安装包的来源和实际内容，再评估兼容性';
  if (lib.entryDependencies?.length)
    return '检查上游依赖 ' + lib.entryDependencies.join('、') + ' 的可升级版本，确认是否已解决下游依赖风险';
  return '';
}
export const THIRD_PARTY_CONFIRM_LABEL = '需自行确认';
export const THIRD_PARTY_TARGET_MET_LABEL = '库 target API 已达标';
export const THIRD_PARTY_FORM_LABELS = Object.freeze({ SOURCE: '源码', BINARY: '二进制', LOCAL_HAR: '本地 HAR', LOCAL_MODULE: '本地模块' });
export const THIRD_PARTY_COVERAGE_LABELS = Object.freeze({ BELOW_TARGET: '低于目标', MEETS_TARGET: '达标', UNDECLARED: '未声明' });
export const THIRD_PARTY_SOURCE_LABELS = Object.freeze({ BUILTIN_TABLE: '内置分析表', KNOWLEDGE_TABLE: '知识库评估表' });
export const isThirdPartyTableReview = review => review.source === 'BUILTIN_TABLE' || review.source === 'KNOWLEDGE_TABLE';
export const THIRD_PARTY_REVIEW_LABELS = Object.freeze({ NOT_AFFECTED: '不受影响', AFFECTED: '受影响', EVIDENCE_GAP: '证据不足' });
// Scan-time inventory states; they describe what the scanner could do, not a conclusion, and stay script-side.
export const THIRD_PARTY_ANALYSIS_LABELS = Object.freeze({ LISTED_ONLY: '仅列举', ANALYSIS_ELIGIBLE: '源码可用·待分析', ANALYZED: '已分析' });

const lookupReasons = Object.freeze({
  LIB_NOT_FOUND: '评估表暂无该库记录',
  TABLE_UNANALYZED: '评估表暂无可用评估意见',
  SDK_MISMATCH: '工程升级区间缺失或无效',
  VERSION_MISMATCH: '评估记录对应的库版本不同',
});

export const thirdPartyDisplayVersion = lib => lib.versionResolved === false ? '版本待确认' : lib.version ?? '';

export function thirdPartyTargetCheckDescription(check) {
  if (!check) return '';
  if (check.coverage === 'MEETS_TARGET' || check.coverage === 'BELOW_TARGET')
    return `库声明 API ${check.targetApiLevel}，工程目标 API ${check.projectTargetApiLevel}`;
  const reasons = {
    IDENTITY_CONFLICT: '安装包身份存在冲突，需核实后再评估',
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
  if (review?.conclusion === 'EVIDENCE_GAP') return review.coverageNotice || review.evaluation;
  if (review?.conclusion) return '';
  if (review) return '有评估意见，影响未标注';
  if (lib.identityConflict) return upstreamAdvice(lib);
  const lookup = lib.versionResolved === false ? '锁文件未提供可用于查表的确切库版本'
    : Object.hasOwn(lookupReasons, match) ? lookupReasons[match] : '本次尚未登记查表结果';
  const target = thirdPartyTargetCheckDescription(targetCheck);
  return target ? `${lookup}。${target}` : lookup;
}

// A quoted evaluation keeps its line breaks. Markdown escapes from the source sheet and padded blank
// lines carry nothing once the text is shown as HTML, so the report drops them; records keep the quote as written.
export function thirdPartyEvaluationText(text) {
  return String(text ?? '').replace(/\\_/g, '_').split('\n').map(line => line.replace(/\s+$/, ''))
    .join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

export function thirdPartyCoverageOf(lib, targetLevel) {
  if (lib.identityConflict || targetLevel === null || lib.readStatus !== 'OK' || !Number.isFinite(lib.targetApiLevel)) return 'UNDECLARED';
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
  if (lib.identityConflict) return upstreamAdvice(lib);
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

// Preserve the exact evaluation from the registered table.
export function thirdPartyAnalysisCells(review) {
  if (!review || !isThirdPartyTableReview(review)) return { '分析来源': '', '升级影响': '', '分析说明': '' };
  const explanation = [review.evaluation, review.remarks?.trim() ? `备注：${review.remarks.trim()}` : ''];
  return { '分析来源': THIRD_PARTY_SOURCE_LABELS[review.source] ?? review.source,
    '升级影响': review.conclusion == null ? '未标注' : THIRD_PARTY_REVIEW_LABELS[review.conclusion] ?? review.conclusion,
    '分析说明': explanation.filter(Boolean).join('\n') };
}

/** Attach each library the review that is currently recorded for it (by name and version). */
export function attachThirdPartyReviews(rows, reviews, matches = {}, targetChecks = new Map()) {
  return rows.map(lib => {
    const id = libraryKey(lib);
    return { ...lib, review: reviews.get(id) ?? null, match: Object.hasOwn(matches, id) ? matches[id] : null,
      targetCheck: targetChecks.get(id) };
  });
}

const graphHeaders = ['依赖类型', '最短依赖层级', '直接上游依赖', '引入链路', '声明名称', '版本来源', '安装状态', '多版本共存', '覆盖缺口', '声明类型', '安装标识'];
export const thirdPartyHeaders = ({ analysis = false } = {}) =>
  [...THIRD_PARTY_HEADERS, ...(analysis ? THIRD_PARTY_ANALYSIS_HEADERS : []), ...graphHeaders];

function resultAnalysisCells(lib) {
  const cells = thirdPartyAnalysisCells(lib.review);
  if (lib.review?.conclusion === 'EVIDENCE_GAP') return { ...cells, '升级影响': THIRD_PARTY_CONFIRM_LABEL };
  if (lib.review?.conclusion) return cells;
  if (lib.targetCheck?.coverage === 'MEETS_TARGET') return { ...cells, '分析来源': '已安装库声明', '升级影响': THIRD_PARTY_REVIEW_LABELS.NOT_AFFECTED,
    '分析说明': `${THIRD_PARTY_TARGET_MET_LABEL}（${thirdPartyTargetCheckDescription(lib.targetCheck)}）` };
  return { ...cells, '升级影响': THIRD_PARTY_CONFIRM_LABEL,
    '分析说明': [thirdPartyConfirmationReason(lib, lib.review, lib.match, lib.targetCheck), cells['分析说明']].filter(Boolean).join('\n') };
}

// Keep CSV records on one physical line without changing HTML or registered evidence.
function singleLineCell(value) {
  const text = String(value ?? '');
  const lines = text.split(/[\r\n\u0085\u2028\u2029]+/);
  return lines.length === 1 ? text : lines.map(line => line.trim()).filter(Boolean).join(' | ');
}

export function formatThirdPartyResults(rows, { analysis = false } = {}) {
  const headers = thirdPartyHeaders({ analysis });
  const multiple = new Set(inventoryCounts(rows).multiVersionNames);
  const records = (Array.isArray(rows) ? rows : []).map(lib => ({
    '库名': lib.name ?? '',
    '安装版本': thirdPartyDisplayVersion(lib),
    '声明': lib.specifier ?? '',
    '形态': THIRD_PARTY_FORM_LABELS[lib.form] ?? lib.form ?? '',
    '来源模块': Array.isArray(lib.modules) ? lib.modules.join('、') : '',
    '库minAPI': lib.apiVersions?.minAPIVersion ?? '',
    '库targetAPI': lib.apiVersions?.targetAPIVersion ?? lib.targetCheck?.targetAPIVersion ?? '',
    '规范化API级': lib.targetApiLevel ?? lib.targetCheck?.targetApiLevel ?? '',
    '覆盖分类': lib.targetCheck?.coverage === 'UNDECLARED' ? '无法判定'
      : THIRD_PARTY_COVERAGE_LABELS[lib.targetCheck?.coverage ?? lib.coverage] ?? '',
    '依赖类型': dependencyLabel[lib.dependencyType], '最短依赖层级': lib.minDepth,
      '直接上游依赖': lib.parents.join('、'), '引入链路': pathsText(lib), '声明名称': lib.declaredNames.join('、'),
      '版本来源': lib.versionSource, '安装状态': lib.installationStatus, '多版本共存': multiple.has(lib.name) ? '是' : '否',
      '覆盖缺口': lib.gaps.join('、'), '声明类型': lib.depTypes.join('、'), '安装标识': lib.id,
    '后续建议': upstreamAdvice(lib) && lib.review?.conclusion !== 'NOT_AFFECTED'
      && (lib.targetCheck?.coverage ?? lib.coverage) !== 'MEETS_TARGET' ? upstreamAdvice(lib) : analysis ? (lib.review?.conclusion || lib.targetCheck?.coverage === 'MEETS_TARGET'
      ? '' : '当前库版本暂无适用评估，需自行确认') : thirdPartyAdvice(lib),
    ...(analysis ? resultAnalysisCells(lib) : {}),
  }));
  for (const record of records) for (const header of headers) record[header] = singleLineCell(record[header]);
  return stringifyCsv(headers, records);
}

export function checkThirdPartyResultColumns(bytes, rows, { analysis = false } = {}) {
  const csv = parseCsv(bytes.toString('utf8'));
  if (JSON.stringify(csv.headers) !== JSON.stringify(thirdPartyHeaders({ analysis }))) throw new Error('三方库结果CSV表头与三方库结果格式不一致');
  if (csv.rows.length !== rows.length) throw new Error('三方库结果CSV行数与当前清单不一致');
  {
    const expected = parseCsv(formatThirdPartyResults(rows, { analysis }).toString('utf8'));
    for (const [index, row] of expected.rows.entries()) for (const field of graphHeaders)
      if (csv.rows[index][field] !== row[field]) throw new Error('三方库依赖信息与扫描不一致：' + field);
  }
  // The analysis cells must still say what the recorded reviews say.
  if (analysis) for (const [index, row] of rows.entries()) for (const [header, value] of Object.entries(resultAnalysisCells(row)))
    if (csv.rows[index][header] !== singleLineCell(value)) throw new Error(`三方库结果CSV的分析结论与登记不一致：${row.name}@${row.version}`);
  return csv;
}
