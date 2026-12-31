import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { isKnowledgeCache, loadChangelogIndex } from './changelog-index.mjs';
import { changelogMetadataRange } from './changelog-metadata.mjs';
import { normalizeDocumentUrl } from './document-links.mjs';
import { relativePathInside } from './paths.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { API_PLATFORM, parseHarmonyVersion, compareHarmonyVersions, compareConfigurationVersions } from './version.mjs';
import { bundledScanVersions, scanPlatformApis } from './scan-versions.mjs';

const phasePattern = /\s+(Beta\d*|Release|Canary\d*)$/i;
const label = value => value[0].toUpperCase() + value.slice(1).toLowerCase();
const platforms = [...API_PLATFORM].map(([apiLevel, platformVersion]) => ({apiLevel, platformVersion}));
const knownStages = ['5.0.0(12) Release',...bundledScanVersions];
export const changelogTitleKey = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function resolveQueryVersion(input, catalog = {entries:[]}, { declared = false, scanStages = [] } = {}) {
  const raw = String(input).trim().replace(/^HarmonyOS_/i,'').replaceAll('_',' '), phase = raw.match(phasePattern)?.[1];
  const base = raw.replace(phasePattern, '');
  let version;
  const knownPlatforms = scanPlatformApis([...catalog.entries.map(entry => entry.version), ...scanStages]);
  try { version = parseHarmonyVersion(base, knownPlatforms); } catch { /* Try a unique platform prefix. */ }
  if (!version) {
    const candidates = platforms.filter(item => item.platformVersion.startsWith(base));
    if (candidates.length !== 1) throw new Error(`无法唯一识别版本 ${raw}；候选：${(candidates.length?candidates:platforms).map(item=>item.platformVersion).join('、')}`);
    version = parseHarmonyVersion(candidates[0].platformVersion);
  }
  const historical = platforms.find(item=>item.platformVersion===version.platformVersion);
  if (version.apiLevel === null || historical && historical.apiLevel !== version.apiLevel
    || !historical && !declared && knownPlatforms.get(version.platformVersion) !== version.apiLevel)
    throw new Error(`未核实的版本：${raw}`);
  const channel = phase ? label(phase) : null;
  const exact=`${version.platformVersion}(${version.apiLevel})${channel?' '+channel:''}`;
  if(!declared && channel && ![...knownStages,...scanStages,...catalog.entries.filter(entry=>entry.channel).map(entry=>entry.version)]
    .some(value=>compareHarmonyVersions(value,exact)===0))throw new Error(`未核实的版本阶段：${raw}；请使用 list 查看内置资料，并核对精确阶段`);
  return {platformVersion:version.platformVersion, apiLevel:version.apiLevel, channel,
    version:exact};
}

function indexedEntry(document, text, includeText, fromKnowledge, scanStages) {
  const lines = text.split('\n');
  const metadata = changelogMetadataRange(lines, fromKnowledge ? undefined : document.title);
  let body = metadata ? lines.findIndex((line, i) => i > metadata.end && line.trim()) : -1;
  if (fromKnowledge && body < 0 && text.trim()) body = 0;
  if (body < 0) throw new Error(`官方正文缺少头部或内容：${document.path}`);
  const startLine = body + 1, endLine = lines.findLastIndex(line => line.trim()) + 1;
  if (!fromKnowledge && startLine !== document.startLine) throw new Error(`官方正文起始行与索引不一致：${document.path}`);
  return { ...indexedMetadata(document, scanStages), endLine,
    ...(includeText ? { text: lines.slice(body, endLine).join('\n'), overviewConditions: document.overviewConditions } : {}) };
}

function indexedMetadata(document, scanStages) {
  const { entryKey, changeId, title, kit, category, sourceUrl, officialEntryUrl, officialAnchors, startLine,
    ruleEntryUrl, adaptationSolutionCategory, noAdaptationRequired, legacy } = document;
  const localReference = `${document.path}:${startLine}`;
  return { title, kit, category, document: document.path, startLine, documentSha256: document.sha256,
    sourceUrl, officialEntryUrl: officialEntryUrl ?? null, changeIds: officialAnchors, changeId, entryKey,
    sourceReference: legacy?.sourceReference ?? localReference, localReference,
    ...(legacy ? { legacyTitle: legacy.title } : {}),
    ...(ruleEntryUrl ? { ruleEntryUrl } : {}),
    ...(adaptationSolutionCategory ? { adaptationSolutionCategory } : {}),
    ...(noAdaptationRequired === true ? { noAdaptationRequired } : {}),
    ...resolveQueryVersion(document.version, undefined, { declared: true, scanStages }) };
}

// v2 carries the complete identity and expected hash. Only consumers of body text need line bounds.
export function catalogFromIndex(index, {scanStages = []} = {}) {
  if (index.schemaVersion !== 2 || !index.documents.length) throw new Error('需要非空的 v2 changelog 索引');
  return { entries: index.documents.map(document => indexedMetadata(document, scanStages)), warnings: [], indexSource: index.source };
}

export async function loadQueryCatalog(referenceRoot, index, { includeText = false, knowledge, scanStages = [] } = {}) {
  index ??= await loadChangelogIndex(referenceRoot);
  if (!index.documents.length) throw new Error('缺少官方 changelog 索引或正文清单');
  const root = await realpath(referenceRoot);
  const fromKnowledge = knowledge ?? await isKnowledgeCache(root, index);
  const entries = [], warnings = [], snapshots = [];
  for (const document of index.documents) {
    const file = path.join(root, ...document.path.split('/'));
    if (relativePathInside(root,await realpath(file))===null) throw new Error(`官方正文物理路径越界：${document.path}`);
    const bytes = await readFile(file);
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/g,'\n');
    if (!fromKnowledge && sha256(text)!==document.sha256) throw new Error(`官方正文哈希不一致：${document.path}`);
    if (includeText) snapshots.push({file,hash:sha256(bytes)});
    if (index.schemaVersion === 2) {
      entries.push(indexedEntry(document, text, includeText, fromKnowledge, scanStages));
      continue;
    }
    const lines=text.split('\n'), sourceUrl=text.match(/^---\n[\s\S]*?^source:\s*(https?:\/\/\S+)/m)?.[1] ?? '';
    const version=resolveQueryVersion(document.path.split('/')[0],undefined,{scanStages});
    const category=path.basename(file).includes('ux-style')?'ux':'os';
    const filePhase=path.basename(file).match(/^(beta\d+|release|canary\d+)-/i)?.[1];
    const overviewPhases=new Set(), overviewLinks=[];
    for (const record of index.overview) {
      if (record.version!==document.path.split('/')[0]) continue;
      const matches=[...record.row.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)]
        .filter(match=>normalizeDocumentUrl(match[2],{fragment:false})===normalizeDocumentUrl(sourceUrl,{fragment:false}));
      if (!matches.length) continue;
      const cells=record.row.split('|').map(value=>value.trim()).filter(Boolean);
      const lastCell=cells.at(-1);
      for (const [,title,url] of matches) overviewLinks.push({title,url,
        condition:lastCell.endsWith('生效')?lastCell:''});
      const cell=cells.find(value=>/^\d+\.\d+\.\d+/.test(value));
      const phase=cell?.match(phasePattern)?.[1];
      if (phase) overviewPhases.add(label(phase));
    }
    let channel=filePhase?label(filePhase):overviewPhases.size===1?[...overviewPhases][0]:null;
    if (overviewPhases.size>1 || channel && [...overviewPhases].some(phase=>phase!==channel)) {
      channel=null; warnings.push(`通道证据冲突：${document.path}`);
    }
    const headings=[]; let fence=null, kit='';
    for (const [i,line] of lines.entries()) {
      const marker=line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (fence) { if(marker && marker[1][0]===fence[0] && marker[1].length>=fence.length && line.trim()===marker[1]) fence=null; continue; }
      if (marker) {fence=marker[1];continue;}
      const heading=line.match(/^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
      if (!heading) continue;
      const level=heading[1].length;
      if(level===2) kit=heading[2];
      headings.push({startLine:i+1,level,title:heading[2],kit});
    }
    for(const [i,heading] of headings.entries()) {
      if(heading.level!==(category==='ux'?2:3))continue;
      const endLine=(headings.slice(i+1).find(next=>next.level<=heading.level)?.startLine ?? lines.length+1)-1;
      const matchedLinks=overviewLinks.filter(link=>changelogTitleKey(link.title)===changelogTitleKey(heading.title));
      const urls=[...new Set(matchedLinks.map(link=>link.url))];
      const changeIds=[...new Set((urls.length===1?urls:[]).flatMap(url=>{
        const id=decodeURIComponent(new URL(url).hash.slice(1)).toLowerCase();
        return id?[id,id.replace(/^section/,'')]:[];
      }))];
      entries.push({title:heading.title,kit:category==='ux'?'UX 视觉/交互':heading.kit,category,
        document:document.path,startLine:heading.startLine,endLine,documentSha256:document.sha256,sourceUrl,
        officialEntryUrl:urls.length===1?urls[0]:null,changeIds,
        ...(includeText ? {text:lines.slice(heading.startLine,endLine).join('\n'),
          overviewConditions:[...new Set(matchedLinks.map(link=>link.condition).filter(Boolean))]} : {}),
        ...version,channel,version:`${version.platformVersion}(${version.apiLevel})${channel?' '+channel:''}`});
    }
  }
  if (index.schemaVersion !== 2) entries.sort((a,b)=>compareConfigurationVersions(a.version,b.version)
    || (a.channel && b.channel?compareHarmonyVersions(a.version,b.version):a.channel?-1:b.channel?1:0)
    || a.document.localeCompare(b.document) || a.startLine-b.startLine);
  return {entries,warnings,indexSource:index.source,...(includeText ? {snapshots} : {})};
}

export function listQueryVersions(catalog) {
  return platforms.flatMap(platform=>{
    const entries=catalog.entries.filter(entry=>entry.platformVersion===platform.platformVersion);
    const channels=[...new Set([...knownStages.filter(value=>parseHarmonyVersion(value).platformVersion===platform.platformVersion)
      .map(value=>value.match(phasePattern)[1]),...entries.map(entry=>entry.channel)])];
    return (channels.length?channels:[null]).map(channel=>({...platform,channel,
      count:entries.filter(entry=>entry.channel===channel).length,
      coverage:entries.some(entry=>entry.channel===channel)?'LOCAL_SNAPSHOT'
        :entries.some(entry=>!entry.channel)?'CHANNEL_UNRESOLVED':'NO_CHANGES'}));
  });
}

export function queryChanges(catalog,{from,to,version,kit}={}, {scanStages = [], emptyRuleStages = []} = {}) {
  if (version!==undefined ? from!==undefined || to!==undefined : from===undefined || to===undefined)
    throw new Error('使用 --from/--to 或 --version，不能混用');
  const start=resolveQueryVersion(version ?? from,catalog,{scanStages}), end=resolveQueryVersion(version ?? to,catalog,{scanStages});
  if(version===undefined && Boolean(start.channel)!==Boolean(end.channel)) throw new Error('阶段区间的两端都必须明确 Beta/Release 通道');
  const compare=start.channel?compareHarmonyVersions:compareConfigurationVersions;
  if(compare(start.version,end.version)>0)throw new Error('查询起点不能晚于终点');
  const kits=[...new Set(catalog.entries.map(entry=>entry.kit))];
  const selectedKit=kit===undefined?null:kits.find(value=>value.toLowerCase()===String(kit).trim().toLowerCase());
  if(kit!==undefined && !selectedKit)throw new Error(`未知 Kit：${kit}；可用值：${kits.join('、')}`);
  const entries=[],unplacedEntries=[];
  for(const entry of catalog.entries) {
    if(version===undefined && compare(start.version,end.version)===0)continue;
    if(selectedKit && entry.kit!==selectedKit)continue;
    const lower=compareConfigurationVersions(entry.version,start.version), upper=compareConfigurationVersions(entry.version,end.version);
    if(version!==undefined ? lower!==0 : lower<0 || upper>0)continue;
    if(!start.channel) {
      if(version!==undefined || lower>0 && upper<=0)entries.push(entry);
    } else if(!entry.channel) {
      if(version===undefined && lower===0 && start.channel==='Release')continue;
      if(version===undefined && lower>0 && (upper<0 || upper===0 && end.channel==='Release'))entries.push(entry);
      else unplacedEntries.push(entry);
    } else if(version!==undefined ? compare(entry.version,start.version)===0
      : compare(entry.version,start.version)>0 && compare(entry.version,end.version)<=0)entries.push(entry);
  }
  // Verified empty resources satisfy stage coverage. Official entries still go through comparison.
  const coveredStages = new Set([...knownStages, ...catalog.entries.filter(entry=>entry.channel).map(entry=>entry.version), ...emptyRuleStages]);
  const missingStages = [...new Set(scanStages)].filter(stage=>!coveredStages.has(stage)
    && compareHarmonyVersions(stage,start.version)>0 && compareHarmonyVersions(stage,end.version)<=0);
  const missingVersions = [...new Set(missingStages.map(stage=>parseHarmonyVersion(stage).platformVersion))];
  return {scope:'LOCAL_OFFICIAL_SNAPSHOT',interval:version!==undefined?'SINGLE_VERSION':'(from,to]',from:start.version,to:end.version,
    kit:selectedKit,total:entries.length,entries,unplacedEntries,coverage:{missingVersions,missingStages,unknownChannelCount:entries.filter(entry=>!entry.channel).length},
    warnings:[...catalog.warnings,
      ...(missingStages.length?[`官方变更资料未覆盖以下扫描阶段：${missingStages.join('、')}`]:[]),
      ...(unplacedEntries.length?['部分条目缺少通道证据，无法确定区间归属']:[])]};
}
