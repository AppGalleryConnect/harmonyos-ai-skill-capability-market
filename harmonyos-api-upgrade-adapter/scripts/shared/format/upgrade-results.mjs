import { redact } from '../io/sensitive.mjs';
import { stringifyCsv } from './csv.mjs';
import { readScanInput } from './scan-input.mjs';
import { assessmentCategories } from '../platform/assessment-source.mjs';

const legacyResultHeaders = ['处理结论', '处理说明', '后续事项'];
const resultHeaders = ['评估结论', ...legacyResultHeaders];
const assessmentOrder = ['必须适配', '评估待定', '可选适配', '无需适配'];
const screenshotHeader = '测试截图';
const conclusions = new Set(['无需适配', '已适配', '待决策', '未实施', '仅提示']);
const upgradeSourceHeaders = headers => headers.filter(header => header !== 'Fixed');

export function summarizeUpgradeAssessment(category) {
  return category === '范围外' ? '无需适配' : category;
}

export function displayUpgradeAssessment(category, { preserveOutOfScope = false } = {}) {
  if (category === '待分类') return '评估待定';
  return preserveOutOfScope ? category : summarizeUpgradeAssessment(category);
}

export function singleLineUpgradeDescription(description) {
  const breaks = /\r\n|[\r\n\u2028\u2029]/u;
  if (!breaks.test(description)) return description;
  return description.split(breaks).map(part => part.trim()).filter(Boolean).join(' · ');
}

export function matchesUpgradeResult(field, actual, expected) {
  if (actual === expected || typeof expected==='string' && actual===redact(expected)) return true;
  if (field === '评估结论') return actual === displayUpgradeAssessment(expected);
  if (field === '处理说明' && typeof expected === 'string') return actual === singleLineUpgradeDescription(expected) || actual===redact(singleLineUpgradeDescription(expected));
  return false;
}

function indexesByAssessment(rowIds, results) {
  const groups = assessmentOrder.map(() => []);
  for (const [index, rowId] of rowIds.entries()) {
    const category = displayUpgradeAssessment(results.get(rowId)['评估结论']);
    groups[assessmentOrder.indexOf(category)].push(index);
  }
  return groups.flat();
}

export function matchUpgradeResultRows(raw, adapted, projected, {
  classifications, screenshots, assessmentOnly = false, context = '',
} = {}) {
  const hasScreenshots = adapted.headers.at(-1) === screenshotHeader;
  const layouts = [
    { source: upgradeSourceHeaders(raw.headers), results: resultHeaders },
    { source: raw.headers, results: legacyResultHeaders },
  ];
  const layout = layouts.find(({ source, results }) => {
    const headers = [...source, ...results, ...(hasScreenshots ? [screenshotHeader] : [])];
    return headers.length === adapted.headers.length && headers.every((header, index) => header === adapted.headers[index]);
  });
  if (!layout) throw new Error(context + '结果CSV表头与行为适配结果格式不一致');
  if (adapted.rows.length !== raw.rows.length)
    throw new Error(context + `结果CSV行数与原表不一致：${adapted.rows.length}，期望 ${raw.rows.length}`);
  const hasAssessment = layout.results === resultHeaders;
  if (assessmentOnly && hasScreenshots !== (screenshots !== undefined))
    throw new Error(context + '结果CSV测试截图列与审计投影不一致');
  const unauditedScreenshots = hasScreenshots && screenshots === undefined && adapted.rows.some(row => row[screenshotHeader]);
  const candidates = [];
  if (hasAssessment && raw.rowIds.every(id => projected.has(id)) && !unauditedScreenshots)
    candidates.push(indexesByAssessment(raw.rowIds, projected));
  if (!assessmentOnly) candidates.push(raw.rowIds.map((_, index) => index));
  if (!candidates.length) throw new Error(context + '结果CSV缺少按评估顺序核对所需的逐行判断或列');

  const fields = hasScreenshots && screenshots !== undefined ? [...layout.results, screenshotHeader] : layout.results;
  let sourceMismatch, resultMismatch;
  for (const order of candidates) {
    const sourceIndex = order.findIndex((index, position) =>
      layout.source.some(field => !matchesUpgradeResult(field,adapted.rows[position][field],raw.rows[index][field])));
    if (sourceIndex !== -1) {
      const index = order[sourceIndex];
      const field = layout.source.find(key => !matchesUpgradeResult(key,adapted.rows[sourceIndex][key],raw.rows[index][key]));
      sourceMismatch ??= `结果CSV原列或行序与原表不一致：CSV逻辑行 ${sourceIndex + 1}，rowId=${raw.rowIds[index]}，字段 ${field}`;
      continue;
    }
    let mismatch;
    for (const [position, index] of order.entries()) {
      const id = raw.rowIds[index], expected = projected.get(id), actual = adapted.rows[position];
      const field = fields.find(key => {
        if (key === '评估结论') return !matchesUpgradeResult(key, actual[key], expected?.[key] ?? classifications?.get(id) ?? '待分类');
        if (key === screenshotHeader) return actual[key] !== (screenshots[id] ?? '');
        return expected && !matchesUpgradeResult(key, actual[key], expected[key]);
      });
      if (!field) continue;
      const reason = field === '评估结论' ? 'CSV评估结论与分组分类冲突' : '结果表CSV与当前逐行判断不一致';
      mismatch = `${reason}：${field}，CSV逻辑行 ${position + 1}，rowId=${id}`;
      break;
    }
    if (!mismatch) return new Map(order.map((index, position) => [raw.rowIds[index], adapted.rows[position]]));
    resultMismatch ??= mismatch;
  }
  throw new Error(context + (resultMismatch ?? sourceMismatch));
}

/**
 * Format model-assessed results without changing source cells or deciding business outcomes.
 * @param {Buffer} scanBytes Original scan bytes, including any BOM.
 * @param {Array<{rowId: string, 评估结论?: string, 处理结论: string, 处理说明: string, 后续事项: string}>} results
 *   One result per SHA-256:logical-row identity; input order is immaterial.
 * @param {{screenshots?: Record<string,string>, sourceEncoding?: string, rowOrder?: 'scan'|'assessment'}} options
 * @returns {string} CSV with four result columns and an optional screenshot column, UTF-8 BOM and CRLF records.
 */
export function formatUpgradeResults(scanBytes, results, options = {}) {
  if (!Buffer.isBuffer(scanBytes)) throw new TypeError('scanBytes 必须是原始扫描字节 Buffer');
  if (!Array.isArray(results)) throw new TypeError('results 必须是逐行结果数组');
  const { headers, rows, rowIds } = readScanInput(scanBytes, { encoding: options.sourceEncoding });
  if ([...resultHeaders, screenshotHeader].some(header => headers.includes(header)))
    throw new Error('输入已包含处理列，请使用原始扫描表，不要传入 adapted-results');

  const expected = new Set(rowIds);
  const withScreenshots = Object.hasOwn(options, 'screenshots');
  if (withScreenshots) {
    if (!options.screenshots || typeof options.screenshots !== 'object' || Array.isArray(options.screenshots)) throw new Error('截图索引必须为逐行对象');
    for (const [id, value] of Object.entries(options.screenshots)) {
      if (!expected.has(id)) throw new Error(`截图含未知行: ${id}`);
      if (typeof value !== 'string') throw new Error(`截图路径必须是字符串: ${id}`);
    }
  }
  const byId = new Map();
  for (const result of results) {
    if (!result || !expected.has(result.rowId)) throw new Error(`未知结果 rowId: ${result?.rowId}`);
    if (byId.has(result.rowId)) throw new Error(`重复结果 rowId: ${result.rowId}`);
    const category = result['评估结论'] === undefined ? '待分类' : result['评估结论'];
    if (!assessmentCategories.includes(category)) throw new Error(`非法评估结论: ${result.rowId}`);
    if (!conclusions.has(result['处理结论'])) throw new Error(`处理结论必须为无需适配、已适配、待决策、仅提示或未实施: ${result.rowId}`);
    if (typeof result['处理说明'] !== 'string' || !result['处理说明'].trim())
      throw new Error(`处理说明必须包含具体理由: ${result.rowId}`);
    if (typeof result['后续事项'] !== 'string') throw new Error(`后续事项必须为字符串，无待办时留空: ${result.rowId}`);
    byId.set(result.rowId, { ...result, 评估结论: displayUpgradeAssessment(category),
      处理说明: singleLineUpgradeDescription(result['处理说明']) });
  }
  if (byId.size !== rows.length) throw new Error('缺少扫描行对应的结果 rowId');
  const order = options.rowOrder === 'assessment' ? indexesByAssessment(rowIds, byId) : rows.keys();
  return stringifyCsv([...upgradeSourceHeaders(headers), ...resultHeaders, ...(withScreenshots ? [screenshotHeader] : [])], Array.from(order, index => {
    const id = rowIds[index], result = byId.get(id);
    return { ...rows[index], ...Object.fromEntries(resultHeaders.map(header => [header, result[header]])),
      ...(withScreenshots ? { [screenshotHeader]: options.screenshots[id] ?? '' } : {}) };
  }));
}
