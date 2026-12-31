import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';

const fencePattern = /^ {0,3}(`{3,}|~{3,})/;

// 逐行剥离官方正文噪声，不增删行：图片置空、链接保留文字、裸 URL 行置空、
// HTML 注释置空、行尾空白去除，围栏代码与行内代码原样保留，标题层级不变。
// 行号与原文一致，阅读范围、原文章节位置和索引哈希继续有效。
export function cleanChangelogText(text) {
  const normalized = String(text ?? '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const removed = { images: 0, links: 0, bareUrls: 0, htmlComments: 0 };
  const output = [];
  let fence = null, inComment = false;
  for (const line of lines) {
    const marker = line.match(fencePattern);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && line.trim() === marker[1]) fence = null;
      output.push(line);
      continue;
    }
    if (marker) {
      fence = marker[1];
      output.push(line);
      continue;
    }
    // 行内代码原样保留，只清洗其余片段；代码示例中的 URL 是事实内容。
    const cleaned = line.split(/(`+[^`]*?`+)/).map(part => {
      if (/^`+[^`]*?`+$/.test(part)) return part;
      let current = part;
      if (inComment) {
        const end = current.indexOf('-->');
        if (end === -1) return '';
        current = current.slice(end + 3);
        inComment = false;
      }
      current = current.replace(/<!--[\s\S]*?-->/g, () => { removed.htmlComments += 1; return ''; });
      const unfinished = current.indexOf('<!--');
      if (unfinished !== -1) {
        current = current.slice(0, unfinished);
        inComment = true;
        removed.htmlComments += 1;
      }
      return current
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, (all, alt) => { removed.images += 1; return alt.trim() ? alt.trim() : ''; })
        .replace(/\[([^\]]*)\]\([^)]*\)/g, (all, label) => { removed.links += 1; return label; });
    }).join('');
    if (/^\s*https?:\/\/\S+\s*$/.test(cleaned)) {
      removed.bareUrls += 1;
      output.push('');
      continue;
    }
    output.push(cleaned.replace(/[ \t]+$/, ''));
  }
  return { text: output.join('\n'), removed };
}

// 按索引登记的 startLine 取条目正文并清洗；正文哈希不一致时返回 undefined，
// 由调用方省略阅读视图并继续按原文核对，不给出与原文不一致的行号映射。
export async function officialReadingView(referenceRoot, document) {
  if (!document || typeof document.path !== 'string' || !Number.isSafeInteger(document.startLine) || document.startLine < 1) return undefined;
  const file = path.join(referenceRoot, ...document.path.split('/'));
  const bytes = await readFile(file);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  if (sha256(text) !== document.sha256) return undefined;
  const lines = text.split('\n');
  const endLine = lines.findLastIndex(line => line.trim()) + 1;
  if (document.startLine > endLine) return undefined;
  const body = lines.slice(document.startLine - 1, endLine).join('\n');
  const { text: cleaned, removed } = cleanChangelogText(body);
  return {
    path: document.path, startLine: document.startLine, endLine, documentSha256: document.sha256,
    originalBytes: Buffer.byteLength(body), viewBytes: Buffer.byteLength(cleaned), removed, text: cleaned,
  };
}
