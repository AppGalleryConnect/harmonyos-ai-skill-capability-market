import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';
import { loadQueryCatalog } from './changelog-catalog.mjs';
import { isKnowledgeCache, loadChangelogIndex } from './changelog-index.mjs';
import { readChangelogMetadata } from './changelog-metadata.mjs';
import { entryUrl, normalizeDocumentUrl } from './document-links.mjs';
import { relativePathInside, portablePath } from './paths.mjs';
import { canonicalHarmonyVersion } from './version.mjs';
import { prefilterRuleIds } from './prefilter-rules.mjs';

function exactVersion(value) {
  const version = String(value ?? '').trim().replaceAll('_', ' ');
  if (!/\s(?:Release|Beta[1-9]\d*|Canary[1-9]\d*)$/i.test(version)) return null;
  try { return canonicalHarmonyVersion(version); }
  catch { return null; }
}

function matchesRuleId(source, row) {
  return source.changeId.toLowerCase() === String(row.ruleId ?? '').trim().toLowerCase();
}

function matchesRow(source, row) {
  if (source.version !== exactVersion(row.version)) return false;
  if (![source.title, source.legacyTitle].includes(row.title) && !matchesRuleId(source, row)) return false;
  const refs = [source.localReference, source.legacyReference];
  if ([row.evidence?.localReference, row.sourceReference].some(ref => ref && !refs.includes(portablePath(ref)))) return false;
  const changeId = row.evidence?.changeId ?? row.cells['Change ID'];
  if (changeId && String(changeId).toLowerCase() !== source.changeId.toLowerCase()) return false;
  if (!row.titleUrl) return true;
  const anchor = entryUrl(row.titleUrl);
  return anchor ? source.entryUrls.includes(anchor)
    : normalizeDocumentUrl(row.titleUrl, { fragment: false }) === source.pageUrl;
}

export function findChangelogSource(documents, rows) {
  if (!rows.length) return null;
  const version = exactVersion(rows[0].version);
  if (!version) return null;
  const titles = new Set(rows.map(row => row.title));
  const sameVersion = documents.filter(doc => exactVersion(doc.version) === version);
  const byTitle = sameVersion.filter(doc => titles.has(doc.title) || titles.has(doc.legacy?.title));
  const byId = sameVersion.filter(doc => matchesRuleId(doc, rows[0]));
  // 扫描分组共用 Rule ID。标题有歧义或与已知 ID 冲突时，不能用 ID 覆盖标题。
  const candidates = byTitle.length ? byTitle : byId;
  if (candidates.length !== 1) return null;
  const document = candidates[0];
  if (byId.length && !byId.includes(document)) return null;
  const source = { entryKey: document.entryKey, changeId: document.changeId, title: document.title, version,
    localReference: `${document.path}:${document.startLine}`,
    legacyTitle: document.legacy?.title ?? null, legacyReference: document.legacy?.sourceReference ?? null,
    pageUrl: normalizeDocumentUrl(document.sourceUrl, { fragment: false }),
    entryUrls: [...new Set([document.officialEntryUrl, document.ruleEntryUrl].map(entryUrl).filter(Boolean))],
    documentSha256: document.sha256, noAdaptationRequired: document.noAdaptationRequired === true };
  // Every row must independently identify the same unique entry, including alternate titles.
  if (!rows.every(row => matchesRow(source, row))) return null;
  return { document, source };
}

export async function confirmChangelogSource(referenceRoot, candidate, index) {
  const { document, source } = candidate;
  const file = await realpath(path.join(referenceRoot, ...document.path.split('/')));
  if (relativePathInside(referenceRoot, file) === null) return null;
  const bytes = await readFile(file);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  if (await isKnowledgeCache(referenceRoot, index)) return text.trim() ? { file, hash: sha256(bytes) } : null;
  if (sha256(text) !== source.documentSha256) return null;
  const header = readChangelogMetadata(text.split('\n'));
  if (!header || (source.noAdaptationRequired && header.get('noAdaptationRequired') !== true)
    || (header.get('adaptationSolutionCategory') ?? null) !== (document.adaptationSolutionCategory ?? null)
    || header.get('changeId') !== document.changeId
    || header.get('title') !== document.title || exactVersion(header.get('version')) !== source.version) return null;
  return { file, hash: sha256(bytes) };
}

export function changelogResult(rowId, source) {
  const reason = source.prefilter
    ? `预筛命中：${source.prefilter.reason}。${source.title} · ${source.version} · ${source.localReference}`
    : `Changelog 标记为无需适配（noAdaptationRequired: true）。${source.title} · ${source.version} · ${source.localReference}`;
  return { rowId, category: '无需适配', outcome: 'NO_CHANGE', reason, changes: [], compatibility: '',
    evidence: [source.localReference, ...source.entryUrls.slice(0, 1)], next: '' };
}

export function matchesChangelogRows(source, rows) {
  return source?.noAdaptationRequired === true && /^[a-f0-9]{64}$/.test(source.documentSha256)
    && /^[a-f0-9]{64}$/.test(source.indexSha256)
    && [source.entryKey, source.title, source.changeId, source.localReference].every(value => typeof value === 'string' && value.length)
    && Array.isArray(source.entryUrls) && source.entryUrls.every(url => typeof url === 'string' && entryUrl(url) === url)
    && rows.length > 0
    && rows.every(row => matchesRow(source, row));
}

// 免评估来源有两类：changelog 的 noAdaptationRequired 标记，以及命中的静态预筛规则。
export function matchesAssessmentSource(source, rows) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return false;
  if (!/^[a-f0-9]{64}$/.test(source.documentSha256) || !/^[a-f0-9]{64}$/.test(source.indexSha256)
    || ![source.entryKey, source.title, source.changeId, source.localReference].every(value => typeof value === 'string' && value.length)
    || !Array.isArray(source.entryUrls) || !source.entryUrls.every(url => typeof url === 'string' && entryUrl(url) === url)
    || !rows.length || !rows.every(row => matchesRow(source, row))) return false;
  if (source.noAdaptationRequired === true && source.prefilter === undefined) return true;
  return Boolean(source.prefilter) && prefilterRuleIds.has(source.prefilter.ruleId)
    && typeof source.prefilter.reason === 'string' && source.prefilter.reason.trim().length > 0;
}

// Older scans already include the body snapshots in comparison.sources.
export async function verifyReviewDocuments(comparison, entries, { checkCategory = false } = {}) {
  if (!comparison?.indexSource || !entries.length) return [];
  const root = await realpath(path.dirname(comparison.indexSource.file));
  const index = await loadChangelogIndex(root);
  if (index.source?.hash !== comparison.indexSource.hash) throw new Error('补充评估所用的变更索引已变化');
  const documents = new Map(index.documents.map(doc => [doc.entryKey, doc]));
  const selected = [];
  for (const entry of new Map(entries.map(item => [item.entryKey, item])).values()) {
    const document = documents.get(entry.entryKey);
    if (!document || document.path !== entry.document || document.sha256 !== entry.documentSha256)
      throw new Error(`补充评估条目与扫描索引不一致：${entry.title}`);
    if (checkCategory && (document.changeId !== entry.changeId || document.version !== entry.version
      || document.adaptationSolutionCategory !== (entry.adaptationSolutionCategory ?? null)
      || document.noAdaptationRequired === true))
      throw new Error(`自动补评的身份或方案类别与索引不一致：${entry.title}`);
    selected.push(document);
  }
  // Supplementary review consumes official text, never authorizes automatic assessment skips.
  const catalog = await loadQueryCatalog(root, { ...index, documents: selected }, { includeText: true });
  return [index.source, ...catalog.snapshots];
}
