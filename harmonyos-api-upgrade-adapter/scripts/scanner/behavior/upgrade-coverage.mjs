import { compareHarmonyVersions as compareVersions } from '../../shared/platform/version.mjs';
import { compareConfigurationVersions, canonicalHarmonyVersion } from '../../shared/platform/version.mjs';
import { loadQueryCatalog, queryChanges } from '../../shared/platform/changelog-catalog.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { entryUrl, normalizeDocumentUrl } from '../../shared/platform/document-links.mjs';
import { errorWithCode } from '../../shared/platform/errors.mjs';

const sameVersion = (item, entry) =>
  (entry.channel ? compareVersions : compareConfigurationVersions)(item.changedInSdk, entry.version) === 0;
const titleKey = title => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const pageUrl = url => normalizeDocumentUrl(url, { fragment: false });
const anchorKey = url => {
  const link = entryUrl(url);
  if (!link) return null;
  try { return decodeURIComponent(new URL(link).hash.slice(1)).toLowerCase(); }
  catch { return null; }
};

function matchRuleList(entries, rules) {
  const byEntry = new Map();
  for (const rule of rules) {
    const page = pageUrl(rule.url);
    const anchor = anchorKey(rule.url);
    const title = titleKey(rule.title);
    const id = rule.ruleId.toLowerCase();
    const candidates = entries.filter(entry => sameVersion(rule, entry) && (!page || page === pageUrl(entry.sourceUrl)));
    let matches;
    if (anchor) {
      matches = candidates.filter(entry => anchorKey(entry.officialEntryUrl) === anchor);
    } else {
      const sameTitles = candidates.filter(entry => page && title && title === titleKey(entry.title));
      const reusedId = rules.some(other => other.ruleId.toLowerCase() === id && other.changedInSdk === rule.changedInSdk
        && other.title && title && titleKey(other.title) !== title);
      matches = sameTitles.length || reusedId ? sameTitles : candidates.filter(entry => entry.changeIds?.includes(id));
    }
    if (matches.length !== 1) continue;
    const [entry] = matches;
    const evidence = byEntry.get(entry) ?? [];
    if (!evidence.some(item => item.group === rule.group && item.ruleId.toLowerCase() === id
      && item.changedInSdk === rule.changedInSdk && item.title === rule.title && item.url === rule.url)) evidence.push(rule);
    byEntry.set(entry, evidence);
  }
  return byEntry;
}

export function compareRulePackEntries(query, inventory, ruleList = []) {
  const byEntry = matchRuleList(query.entries, ruleList);
  const compare = entry => {
    const sourceReference = `${entry.document}:${entry.startLine}`;
    const sameId = item => {
      const id=String(item.changeId).toLowerCase();
      return entry.changeIds?.includes(id) && query.entries.filter(other=>other.changeIds?.includes(id)
        && (other.channel?compareVersions:compareConfigurationVersions)(item.changedInSdk,other.version)===0).length===1;
    };
    const matches = inventory.filter(item => sameVersion(item, entry) && (item.sourceReference === sourceReference || !item.sourceReference && sameId(item)));
    const uncertain = inventory.filter(item => !item.sourceReference && sameVersion(item, entry)
      && (item.candidates?.includes(sourceReference) || item.title===entry.title || !entry.changeIds?.length && !item.candidates?.length));
    const ruleListEvidence = byEntry.get(entry);
    const status = matches.length ? matches.every(item => item.changeType === 'Deprecated API') ? 'EXCLUDED_DEPRECATED'
      : matches.some(item => item.hasAffectedApis) ? 'RULE_AVAILABLE' : 'RULE_PRESENT_NO_STATIC_APIS'
      : ruleListEvidence ? 'RULE_LISTED_NO_EXECUTABLE_MATCH' : uncertain.length ? 'MAPPING_UNRESOLVED' : 'MISSING_RULE';
    return { ...entry,sourceUrl:entry.officialEntryUrl ?? entry.sourceUrl,
      id: `official-${sha256(JSON.stringify([sourceReference,entry.version])).slice(0,16)}`,
      sourceReference, changedInSdk: entry.version, status,
      ...(ruleListEvidence ? { ruleListEvidence } : {}),
      ruleIds: matches.map(item => String(item.changeId ?? '')).filter(Boolean) };
  };
  const entries = query.entries.map(compare);
  entries.push(...query.unplacedEntries.map(entry => ({...compare(entry),status:'INTERVAL_UNRESOLVED'})));
  const missing = entries.filter(entry => entry.status === 'MISSING_RULE');
  const unresolved = entries.filter(entry => ['MAPPING_UNRESOLVED','INTERVAL_UNRESOLVED'].includes(entry.status));
  return { status: missing.length || unresolved.length ? 'INCOMPLETE' : 'COMPLETE', interval:query.interval,
    from:query.from,to:query.to,officialChangeCount:query.total,entries,missing,missingRuleCount:missing.length,
    unresolvedCount:unresolved.length,warnings:query.warnings };
}

export async function prepareOfficialComparison({toolchain,referenceRoot,range,compiled,ruleScope}) {
  const catalog = await loadQueryCatalog(referenceRoot, compiled.changelogIndex);
  const query = queryChanges(catalog, {
    from:canonicalHarmonyVersion(range.start),to:canonicalHarmonyVersion(range.end),
  });
  const comparison = compareRulePackEntries(query,compiled.ruleInventory,ruleScope?.entries);
  const sources = [...compiled.rulePackSources, catalog.indexSource];
  if (ruleScope?.audit.mode === 'LISTED') {
    const { file, archiveSha256 } = ruleScope.audit.source;
    const prior = sources.find(source => source.file === file);
    const expected = prior?.hash ?? toolchain.hashes?.projectApiChangeJar;
    if (expected && expected !== archiveSha256)
      throw errorWithCode(`DevEco 规则包在加载规则清单期间变化：${file}`, 'SOURCE_CHANGED_DURING_SCAN', [file]);
    if (!prior) sources.push({ file, hash: archiveSha256 });
  }
  for (const entry of new Map([...query.entries,...query.unplacedEntries].map(entry=>[entry.document,entry])).values()) {
    const file = path.join(referenceRoot,...entry.document.split('/')), bytes = await readFile(file);
    if (sha256(new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/g,'\n')) !== entry.documentSha256)
      throw new Error(`官方正文在比对期间变化：${file}`);
    sources.push({file,hash:sha256(bytes)});
  }
  return {...comparison,sources,rulePack:{version:toolchain.productInfo?.version ?? null,
    resources:toolchain.apiChangeResourceRoot,archive:toolchain.apiChangeResourceArchive}};
}
