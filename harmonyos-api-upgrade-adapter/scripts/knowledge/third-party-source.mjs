import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadThirdPartyAnalysis, parseThirdPartyDataset } from '../shared/platform/third-party-analysis.mjs';
import { documentKey, searchDocuments } from './document-identifiers.mjs';
import { isKnowledgeOffline } from './offline.mjs';

const run = promisify(execFile);

async function callMcp(operation, args) {
  const script = fileURLToPath(new URL(`./harmonyos-${operation}-documents.mjs`, import.meta.url));
  const { stdout } = await run(process.execPath, [script, ...args, '--json', '--timeout', '10'],
    { windowsHide: true, timeout: 12000, maxBuffer: 8 * 1024 * 1024 });
  const { resultList } = JSON.parse(stdout);
  if (!Array.isArray(resultList)) throw new Error('Invalid MCP result');
  return resultList;
}

function jsonBlock(content) {
  let fence = null, json = null;
  for (const line of content.split(/\r?\n/)) {
    if (fence) {
      if (fence.end.test(line)) fence = null;
      else if (fence.isJson) json.push(line);
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!open) continue;
    const marker = open[1], isJson = open[2].trim().toLowerCase() === 'json';
    fence = { isJson, end: new RegExp(`^ {0,3}${marker[0]}{${marker.length},}[ \\t]*$`) };
    if (isJson) {
      if (json) throw new Error('Multiple JSON blocks');
      json = [];
    }
  }
  if (!json || fence?.isJson) throw new Error('Missing or incomplete JSON block');
  return Buffer.from(json.join('\n') + '\n');
}

// The knowledge base hosts one v3 table with the same shape as the bundled file. It is used whole
// and never merged per library, so an unusable document falls back to the bundled table.
async function fetchAnalysis(call) {
  const title = '三方库升级影响评估表';
  const candidates = await searchDocuments(call, title, stem => stem === 'analysis');
  if (!candidates.size) return { fallbackReason: 'DOCUMENT_NOT_FOUND' };
  if (candidates.size > 1) return { fallbackReason: 'AMBIGUOUS_DOCUMENT' };
  const [[key, identifier]] = candidates;
  const docs = await call('get', [identifier]);
  if (docs.length !== 1 || documentKey(docs[0]?.name) !== key || docs[0].title !== title) return { fallbackReason: 'DOCUMENT_MISMATCH' };
  let dataset;
  try {
    const body = docs[0].content.replace(/^\uFEFF/, '');
    dataset = parseThirdPartyDataset(jsonBlock(body));
  } catch {
    return { fallbackReason: 'INVALID_JSON_TABLE' };
  }
  // Same shape as loadThirdPartyAnalysis(), plus the document the table came from.
  return { root: null, dataset: { ...dataset, table: { ...dataset.table, identifier } }, tableIdentifier: identifier };
}

export async function loadThirdPartyTable(call = callMcp) {
  let result = { fallbackReason: 'OFFLINE' };
  if (!isKnowledgeOffline()) {
    try {
      result = await fetchAnalysis(call);
    } catch {
      result = { fallbackReason: 'KNOWLEDGE_ERROR' };
    }
  }
  if (!result.fallbackReason) return result;
  const local = await loadThirdPartyAnalysis();
  return { ...local, fallbackReason: result.fallbackReason };
}
