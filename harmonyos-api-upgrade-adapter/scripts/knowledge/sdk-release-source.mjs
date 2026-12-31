import { callKnowledge } from './knowledge-request.mjs';
import { isKnowledgeOffline } from './offline.mjs';
import { publishedScanVersions } from '../shared/platform/scan-versions.mjs';
import { canonicalHarmonyVersion, compareHarmonyVersions, parseHarmonyVersion, parseVersion } from '../shared/platform/version.mjs';

const host = 'https://developer.huawei.com';
const prefix = 'alliance/document/cn/harmonyos-releases/';
const overview = prefix + 'overview-allversion';
const datePattern = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/;
const packagePattern = /^(\d+\.\d+\.\d+)(?:\((\d+)\))?(?:\s+(Beta\d+|Release|Canary\d+))?$/i;
const knownPlatforms = new Set(publishedScanVersions.map(version => parseVersion(version).platformVersion));
const documentUrl = id => new URL(`/consumer/cn/doc/harmonyos-releases/${id.slice(prefix.length)}`, host).href;

function sdkVersion(text) {
  const match = packagePattern.exec(text.trim());
  if (!match) return null;
  const [, platform, api, channel = 'Release'] = match;
  // Published SDKs use their semantic major as the API family from API 26 onward.
  const major = Number(platform.split('.')[0]);
  const level = api ?? parseHarmonyVersion(platform).apiLevel ?? (major >= 26 ? major : null);
  return level === null ? null : parseVersion(`${platform}(${level}) ${channel}`);
}

function rows(content) {
  return content.split(/\r?\n/).filter(line => line.startsWith('|') && line.trimEnd().endsWith('|'))
    .map(line => line.trimEnd().slice(1, -1).split('|').map(cell => cell.trim()));
}

function overviewId(link) {
  const match = /^https:\/\/developer\.huawei\.com\/consumer\/cn\/doc\/(?:harmonyos-releases|doccenter-release-notes)\/([a-z0-9-]+)\/?$/i.exec(link);
  return match ? prefix + match[1] : null;
}

async function readOfficialDocument(id, call, title) {
  const [doc, ...extra] = await call('get', [id]);
  if (extra.length || doc?.name !== id || overviewId(doc?.uri) !== id ||
      doc?.title !== title || typeof doc.content !== 'string' || !doc.content.trim())
    throw new Error('华为发布资料的来源或内容无法核实');
  return doc.content;
}

function releaseIndex(content) {
  const entries = [];
  for (const [link, ide, date] of rows(content)) {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(link);
    const version = match && sdkVersion(match[1]);
    if (!version) continue;
    const id = overviewId(match[2]);
    if (!id || !ide?.includes('DevEco Studio') || !datePattern.test(date))
      throw new Error('华为发布清单的版本行不完整');
    entries.push({ version, id });
  }
  return entries;
}

function pairedStages(content, platform) {
  const stages = new Map();
  for (const section of content.split(/^#{2,6}\s+/m)) {
    const table = rows(section);
    const sdk = table.find(([type]) => type === 'SDK');
    if (!sdk) continue;
    const api = table.find(([type]) => type === 'API版本');
    const ide = table.find(([type]) => /^DevEco Studio(?:（Windows\/macOS版）)?$/.test(type));
    const label = /^HarmonyOS(?: SDK)?\s+(\d+\.\d+\.\d+(?:\(\d+\))?\s+(?:Beta\d+|Release|Canary\d+))\b/i.exec(sdk[2] ?? '');
    const version = label && sdkVersion(label[1]);
    const requiredIde = ide?.[2]?.match(/\((\d+\.\d+\.\d+(?:\.\d+)?)\)\s*$/)?.[1];
    if (!version || version.platformVersion !== platform || !api?.[2]?.startsWith(platform)
      || !requiredIde || !datePattern.test(sdk[3]) || !datePattern.test(ide[3]))
      throw new Error('华为版本说明缺少可核验的 SDK 和 Windows/macOS DevEco 配套信息');
    const key = canonicalHarmonyVersion(version);
    if (stages.has(key) && stages.get(key).requiredIde !== requiredIde)
      throw new Error('华为版本说明中的 DevEco 配套信息冲突');
    stages.set(key, { version, requiredIde });
  }
  if (!stages.size) throw new Error('华为版本说明未包含 SDK 发布阶段');
  return [...stages.values()];
}

export async function lookupSdkRelease(request, { call = callKnowledge, env = process.env } = {}) {
  const evidence = { source: 'huawei', url: documentUrl(overview), checkedAt: new Date().toISOString() };
  try {
    if (isKnowledgeOffline(env)) throw new Error('当前使用离线模式');
    const entries = releaseIndex(await readOfficialDocument(overview, call, '所有HarmonyOS开发套件版本'));
    const matches = entries.filter(({ version }) => request.platform
      ? version.platformVersion === request.platform : version.apiLevel === request.apiLevel);
    if (matches.length > 1) throw new Error('官网列出多个候选版本，请指定完整目标');
    let release = matches[0];
    if (!release) {
      // The overview lists stable releases. A dedicated page can also establish a Beta-only release.
      const name = request.platform ?? String(request.apiLevel);
      const hits = await call('search', ['--query', `HarmonyOS ${name} 版本概览`, '--scene-name', 'harmonyos-sdk']);
      const platforms = new Set(request.platform ? [request.platform] : []);
      if (!request.platform && request.apiLevel >= 26) platforms.add(`${request.apiLevel}.0.0`);
      const candidates = [...new Set(hits.map(hit => hit?.parent))].filter(id =>
        [...platforms].some(platform => id === prefix + 'overview-' + platform.replaceAll('.', '')));
      if (candidates.length > 1) throw new Error('找到多个官网版本说明');
      if (!candidates.length) {
        const listedPlatforms = new Set(entries.map(({ version }) => version.platformVersion));
        if ([...knownPlatforms].some(platform => !listedPlatforms.has(platform))
          || request.installedSdk.channel === 'release'
          && !entries.some(({ version }) => compareHarmonyVersions(version, request.installedSdk) >= 0))
          throw new Error('华为发布清单缺少已知版本，资料可能不完整或过期');
        const [latest] = entries.map(({ version }) => version).sort((a, b) => compareHarmonyVersions(b, a));
        return { ...evidence, status: 'NOT_LISTED', latestListedSdk: canonicalHarmonyVersion(latest) };
      }
      const [platform] = platforms;
      release = { id: candidates[0], version: sdkVersion(platform) };
      if (!release.version) throw new Error('无法核实官网发布版本的 API 级别');
    }
    const stages = pairedStages(await readOfficialDocument(release.id, call, '版本概览'), release.version.platformVersion);
    const compatible = stages.filter(({ version }) => version.apiLevel === release.version.apiLevel
      && (!request.stage || version.channel === request.stage.channel && version.channelNumber === request.stage.channelNumber));
    if (!compatible.length) throw new Error('官网版本说明未提供所请求的 SDK 阶段');
    const [match] = compatible.sort((a, b) => compareHarmonyVersions(b.version, a.version));
    return { ...evidence, versionUrl: documentUrl(release.id), status: 'PUBLISHED', ...match };
  } catch (error) {
    return { ...evidence, status: 'UNVERIFIED', reason: error.cmd ? '华为知识库请求失败' : error.message.slice(0, 180) };
  }
}
