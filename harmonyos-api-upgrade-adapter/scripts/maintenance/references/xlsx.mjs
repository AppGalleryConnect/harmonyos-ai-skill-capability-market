// Minimal read-only xlsx reader for maintenance imports: the cells of one worksheet as strings.
// It covers shared and inline strings plus numeric cells, which is what spreadsheet exports of the
// third-party analysis table contain. Formulas, dates and rich-text formatting are not interpreted.
import { listZipEntries, readZipTextEntries } from '../../shared/format/zip.mjs';

const NAMED_ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = text => text.replace(/&(lt|gt|amp|quot|apos|#x[\da-f]+|#\d+);/gi, (match, entity) => {
  if (!entity.startsWith('#')) return NAMED_ENTITIES[entity.toLowerCase()];
  const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
  try { return String.fromCodePoint(code); } catch { return match; }
});
// Element and attribute names may carry a namespace prefix depending on the writer.
const prefixed = name => `(?:[\\w.-]+:)?${name}`;
const elements = (body, name) => [...body.matchAll(new RegExp(`<${prefixed(name)}\\b(?:\\s[^>]*)?>([\\s\\S]*?)</${prefixed(name)}\\s*>`, 'g'))]
  .map(match => match[1]);
const tags = (body, name) => body.match(new RegExp(`<${prefixed(name)}\\b[^>]*>`, 'g')) ?? [];
const attribute = (tag, name) => new RegExp(`(?:^|\\s)${prefixed(name)}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1] ?? null;
const textRuns = body => elements(body, 't').map(decode).join('');

const sharedStrings = text => elements(text, 'si')
  // Phonetic annotation runs repeat the text they annotate and are never cell content.
  .map(body => textRuns(body.replace(/<(?:[\w.-]+:)?rPh\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?rPh\s*>/g, '')));

function cellValue(tag, body, shared) {
  const type = attribute(tag, 't');
  if (type === 'inlineStr') return elements(body, 'is').map(textRuns).join('');
  const value = elements(body, 'v').map(decode).join('');
  if (type !== 's') return value;
  const index = Number(value);
  if (!Number.isSafeInteger(index) || index < 0 || index >= shared.length)
    throw new Error(`xlsx 单元格引用了不存在的共享字符串：${attribute(tag, 'r') ?? '?'}`);
  return shared[index];
}

function resolveSheet(entries, wanted) {
  const read = name => entries.find(entry => entry.name === name)?.text ?? '';
  const declared = tags(read('xl/workbook.xml'), 'sheet')
    .map(tag => ({ name: attribute(tag, 'name'), id: attribute(tag, 'id') }));
  if (!declared.length) {
    if (wanted !== null || entries.filter(entry => entry.name.startsWith('xl/worksheets/')).length !== 1)
      throw new Error('xlsx 没有可识别的工作表清单，无法确定要读取的工作表');
    return { name: null, path: entries.find(entry => entry.name.startsWith('xl/worksheets/')).name };
  }
  const chosen = declared.find(item => item.name === wanted) ?? (wanted === null ? declared[0] : null);
  if (!chosen) throw new Error(`xlsx 中没有名为「${wanted}」的工作表；可用：${declared.map(item => item.name).join('、')}`);
  const related = tags(read('xl/_rels/workbook.xml.rels'), 'Relationship')
    .map(tag => ({ id: attribute(tag, 'Id'), target: attribute(tag, 'Target'), worksheet: /\/worksheet$/.test(attribute(tag, 'Type') ?? '') }))
    .find(item => item.id === chosen.id && item.worksheet && item.target);
  if (!related) throw new Error(`xlsx 工作表「${chosen.name}」缺少关系目标`);
  return { name: chosen.name, path: related.target.startsWith('/') ? related.target.slice(1) : `xl/${related.target}` };
}

/**
 * Read one worksheet of an xlsx file as a grid of strings, header row included.
 * Empty rows are dropped and empty trailing cells are not materialized, so the grid lines up
 * with what a CSV round trip of the same cells yields.
 */
export async function readXlsxSheet(file, { sheet = null } = {}) {
  const names = await listZipEntries(file);
  const entries = await readZipTextEntries(file, name => ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'].includes(name)
    || /^xl\/worksheets\/[^/]+\.xml$/.test(name));
  const selected = resolveSheet(entries, sheet);
  const sheetText = entries.find(entry => entry.name === selected.path)?.text;
  if (sheetText === undefined) throw new Error(`xlsx 中找不到工作表内容：${selected.path}`);
  const shared = sharedStrings(entries.find(entry => entry.name === 'xl/sharedStrings.xml')?.text ?? '');
  const cells = new Map();
  let rowCount = 0, columnCount = 0;
  for (const match of sheetText.matchAll(/<((?:[\w.-]+:)?c)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1\s*>)/g)) {
    const reference = attribute(match[2], 'r');
    const parsed = /^([A-Z]+)(\d+)$/i.exec(reference ?? '');
    if (!parsed) throw new Error(`xlsx 单元格地址无法识别：${reference ?? '(缺失)'}`);
    const value = cellValue(match[2], match[3] ?? '', shared);
    if (value === '') continue;
    const column = [...parsed[1]].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
    const row = Number(parsed[2]) - 1;
    cells.set(`${row}:${column}`, value);
    rowCount = Math.max(rowCount, row + 1);
    columnCount = Math.max(columnCount, column + 1);
  }
  const rows = [];
  for (let row = 0; row < rowCount; row += 1) {
    const line = Array.from({ length: columnCount }, (_, column) => cells.get(`${row}:${column}`) ?? '');
    if (line.some(value => value !== '')) rows.push(line);
  }
  return { sheet: selected.name, rows };
}
