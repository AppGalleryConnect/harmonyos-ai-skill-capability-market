import { readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portableRelative, resolveInside } from '../shared/io/fs-utils.mjs';
import { readChangelogMetadata, validTimestamp } from '../shared/platform/changelog-metadata.mjs';

export const skillRoot = fileURLToPath(new URL('../../', import.meta.url));
const caseDirectory = path.join('references', 'upgrade', 'examples');
const queryWithId = /^(?:CH|SD|section)?\d+(?:-|$)/i;

export function isCaseQuery(query) {
  return typeof query === 'string' && Boolean(query) && query === query.trim()
    && !/[\r\n\0]/.test(query) && !queryWithId.test(query) && !/^案例[：:]/.test(query);
}

// Visit Markdown outside fenced code blocks, preserving the original lines and separators.
export function mapCaseProse(content, visit) {
  let fence;
  return content.split(/(\r?\n)/).map((line, index) => {
    if (index % 2) return line;
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (fence) {
      if (marker?.[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = undefined;
      return line;
    }
    if (marker) {
      fence = marker;
      return line;
    }
    return visit(line);
  }).join('');
}

export function caseUpdateTime(content) {
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const value = readChangelogMetadata(body.split(/\r?\n/))?.get('updatedAt');
  return validTimestamp(value) ? Date.parse(value) : NaN;
}

function localCaseTitle(content) {
  const lines = content.split(/\r?\n/);
  return readChangelogMetadata(lines)?.get('title') ?? lines[0].match(/^# (.+)$/)?.[1];
}

async function indexedCaseFile(root, query) {
  const index = await readFile(path.join(root, path.dirname(caseDirectory), 'upgrade-examples.md'), 'utf8').catch(() => '');
  const table = index.split(/^## 案例索引\r?$/m)[1]?.split(/^## /m)[0];
  for (const line of table?.split(/\r?\n/) ?? []) {
    const link = line.match(/^\|[^|]+\|\s*\[([^\]]+)\]\(examples\/((?:[a-z\d-]+\/)*[a-z\d-]+\.md)\)/i);
    if (link?.[1] === query) return path.resolve(root, caseDirectory, link[2]);
  }
}

async function listCaseFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listCaseFiles(file));
    else if (/\.md$/i.test(entry.name) && (entry.isFile() || entry.isSymbolicLink())) files.push(file);
  }
  return files;
}

export async function readLocalCases(root = skillRoot, query) {
  const physicalRoot = await realpath(root);
  const directory = path.join(physicalRoot, caseDirectory);
  if (path.relative(directory, await realpath(directory))) throw new Error('本地案例目录指向其他位置');
  const files = await listCaseFiles(directory);
  if (query !== undefined) {
    const indexed = await indexedCaseFile(physicalRoot, query);
    const position = files.indexOf(indexed);
    if (position > 0) files.unshift(...files.splice(position, 1));
  }
  const matches = [];
  for (const file of files) {
    const physicalFile = await realpath(file);
    if (path.relative(path.dirname(file), path.dirname(physicalFile))) throw new Error('本地案例物理路径越出案例目录');
    const content = await readFile(physicalFile, 'utf8');
    const title = localCaseTitle(content);
    if (query !== undefined && title !== query) continue;
    if (!isCaseQuery(title)) throw new Error('本地案例缺少有效的变更完整名称');
    matches.push({ title, name: title, path: portableRelative(physicalRoot, file), content });
  }
  return matches;
}

// Older knowledge-base cases contain links relative to the bundled examples directory.
export function rewriteCaseLinks(content, root = skillRoot) {
  const directory = path.join(root, caseDirectory);
  const link = /(`+).*?\1|\]\((\.\.?\/(?:[^()\s#]+|\([^()\r\n]*\))+\.md)(#[^)\s]+)?\)/g;
  return mapCaseProse(content, line => line.replace(link, (original, inlineCode, file, fragment = '') => {
    if (inlineCode) return original;
    const target = path.resolve(directory, file);
    const relative = portableRelative(root, resolveInside(root, portableRelative(root, target)));
    return `](skill:${relative}${fragment})`;
  }));
}
