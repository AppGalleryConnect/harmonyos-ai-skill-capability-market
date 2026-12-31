import { readFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import { samePath } from './paths.mjs';
import path from 'node:path';
import { sha256 } from '../io/fs-utils.mjs';
import { validTimestamp } from './changelog-metadata.mjs';
import { entryUrl, normalizeDocumentUrl } from './document-links.mjs';

const hashPattern = /^[a-f0-9]{64}$/;
const sourceReferencePattern = /^(.+\.md):([1-9]\d*)$/;
const text = value => typeof value === 'string' && value.trim().length > 0;
const textList = value => Array.isArray(value) && value.every(text);

function validPath(value) {
  return typeof value === 'string' && Boolean(value) && !path.posix.isAbsolute(value) && !path.win32.isAbsolute(value)
    && value.split(/[\\/]/).every(part => part && part !== '.' && part !== '..' && !/[:\0]/.test(part));
}

function validateEntry(document, keys, references, allowInvalidAdaptationFlags) {
  const { entryKey, title, version, changeId, sha256: hash, kit, category, sourceUrl, officialEntryUrl, officialAnchors,
    startLine, overviewConditions, ruleEntryUrl, adaptationSolutionCategory, noAdaptationRequired, legacy } = document;
  if (![entryKey, title, version, changeId, kit].every(text) || !hashPattern.test(hash)
    || document.mdUpdatedAt !== undefined && !validTimestamp(document.mdUpdatedAt)
    || !Number.isSafeInteger(startLine) || startLine < 1
    || !['os', 'ux'].includes(category) || !normalizeDocumentUrl(sourceUrl)
    || officialEntryUrl != null && !normalizeDocumentUrl(officialEntryUrl)
    || ruleEntryUrl != null && (!entryUrl(ruleEntryUrl) || normalizeDocumentUrl(ruleEntryUrl, { fragment: false })
      !== normalizeDocumentUrl(sourceUrl, { fragment: false }))
    || !textList(officialAnchors) || !textList(overviewConditions)
    || adaptationSolutionCategory != null && !['CLEAR_FIX', 'PARTIAL_FIX', 'GUIDANCE_ONLY', 'UI_IMPACT_ONLY'].includes(adaptationSolutionCategory)
    || !allowInvalidAdaptationFlags && noAdaptationRequired !== undefined && noAdaptationRequired !== true)
    throw new Error(`Invalid changelog entry: ${document.path}`);
  if (keys.has(entryKey)) throw new Error(`Duplicate changelog entry key: ${entryKey}`);
  keys.add(entryKey);
  if (legacy === undefined) return;
  const reference = typeof legacy?.sourceReference === 'string' && legacy.sourceReference.match(sourceReferencePattern);
  if (!reference || !validPath(reference[1]) || !text(legacy.title)
    || references.has(legacy.sourceReference)) throw new Error(`Invalid legacy changelog reference: ${document.path}`);
  references.add(legacy.sourceReference);
}

export function cacheHome() {
  return path.resolve(process.env.HARMONYOS_CHANGELOG_CACHE_DIR || path.join(os.homedir(), '.harmonyos-api-upgrade-adapter', 'changelogs'));
}

export async function isKnowledgeCache(root, index) {
  if (index?.schemaVersion !== 2) return false;
  const home = await realpath(cacheHome()).catch(() => null);
  return home !== null && samePath(root, home);
}

export async function loadChangelogIndex(referenceRoot, { allowInvalidAdaptationFlags = false } = {}) {
  const file = path.resolve(referenceRoot, 'changelogs-index.json');
  let bytes;
  try { bytes = await readFile(file); }
  catch (error) {
    if (error.code === 'ENOENT') return { documents: [], overview: [] };
    throw error;
  }
  return parseChangelogIndex(bytes, file, { allowInvalidAdaptationFlags });
}

export function parseChangelogIndex(bytes, file, { allowInvalidAdaptationFlags = false } = {}) {
  const index = JSON.parse(bytes.toString('utf8'));
  if (![1, 2].includes(index.schemaVersion) || !Array.isArray(index.documents)
    || index.schemaVersion === 1 && !Array.isArray(index.overview))
    throw new Error(`Invalid changelog index: ${file}`);
  const paths = new Set(), keys = new Set(), references = new Set();
  for (const document of index.documents) {
    const value = document?.path;
    if (!validPath(value)) throw new Error(`Invalid changelog document path: ${value}`);
    const key = value.replaceAll('\\', '/').toLowerCase();
    if (paths.has(key)) throw new Error('Duplicate changelog document path');
    paths.add(key);
    document.path = value.replaceAll('\\', '/');
    if (index.schemaVersion === 2) validateEntry(document, keys, references, allowInvalidAdaptationFlags);
  }
  return { ...index, source: { file, hash: sha256(bytes) } };
}
