// Minimal xlsx writer for fixtures: uncompressed entries, shared strings, one part per sheet.
// The reader under test only needs the cell model, so styles, themes and content types are left out.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const encoder = new TextEncoder();
const escapeXml = text => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
const letters = column => {
  let text = '';
  for (let value = column + 1; value > 0; value = Math.floor((value - 1) / 26))
    text = String.fromCharCode(65 + (value - 1) % 26) + text;
  return text;
};

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const nameBytes = encoder.encode(name), data = encoder.encode(text), crc = crc32(data);
    const header = Buffer.alloc(30), directory = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(nameBytes.length, 26);
    directory.writeUInt32LE(0x02014b50); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(data.length, 20); directory.writeUInt32LE(data.length, 24);
    directory.writeUInt16LE(nameBytes.length, 28); directory.writeUInt32LE(offset, 42);
    local.push(header, nameBytes, data);
    central.push(directory, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralBytes = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBytes, end]);
}

/**
 * Write a small workbook and return its path. A cell is a string (shared string unless it is an
 * `{ inline }` object), a number, or null/'' for an empty styled cell. `sharedItem` lets a test
 * exercise the rich-text and phonetic shapes real writers produce.
 */
export async function writeXlsx(file, sheets, { sharedItem = text => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>` } = {}) {
  const shared = [], parts = [];
  sheets.forEach((sheet, index) => {
    const body = sheet.rows.map((line, row) => `<row r="${row + 1}">${line.map((value, column) => {
      const ref = `${letters(column)}${row + 1}`;
      if (value === null || value === undefined || value === '') return `<c r="${ref}" s="9"/>`;
      if (typeof value === 'number') return `<c r="${ref}" s="8"><v>${value}</v></c>`;
      if (typeof value === 'object') return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value.inline)}</t></is></c>`;
      let position = shared.indexOf(value);
      if (position < 0) position = shared.push(value) - 1;
      return `<c r="${ref}" t="s"><v>${position}</v></c>`;
    }).join('')}</row>`).join('');
    parts.push([`xl/worksheets/sheet${index + 1}.xml`,
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`]);
  });
  const namespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  parts.unshift(['xl/sharedStrings.xml',
    `<sst xmlns="${namespace}" count="${shared.length}" uniqueCount="${shared.length}">${shared.map(text => sharedItem(text, shared.indexOf(text))).join('')}</sst>`],
  ['xl/workbook.xml', `<workbook xmlns="${namespace}" xmlns:r="${relationships}"><sheets>${sheets.map((sheet, index) =>
    `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${relationships}"><Relationship Id="shared" Type="${relationships}/sharedStrings" Target="sharedStrings.xml"/>${sheets.map((_, index) =>
    `<Relationship Id="rId${index + 1}" Type="${relationships}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}</Relationships>`]);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, zip(parts));
  return file;
}
