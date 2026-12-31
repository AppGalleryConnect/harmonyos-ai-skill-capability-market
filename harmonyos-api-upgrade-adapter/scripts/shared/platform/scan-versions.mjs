import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseHarmonyVersion, compareHarmonyVersions, canonicalHarmonyVersion } from './version.mjs';
import { errorWithCode } from './errors.mjs';
import { listZipEntries } from '../format/zip.mjs';

const catalog = JSON.parse(readFileSync(new URL('./scan-version-catalog.json', import.meta.url), 'utf8'));
if (createHash('sha256').update(JSON.stringify(catalog.versions)).digest('hex') !== catalog.versionsSha256)
  throw errorWithCode('Bundled scan version catalog checksum differs', 'SCAN_VERSION_CATALOG_INVALID');
export const bundledScanVersions = Object.freeze([...catalog.versions]);
export const scanVersionCatalogSource = Object.freeze(catalog.source);
export const publishedScanVersions = Object.freeze([
  ...bundledScanVersions, '26.0.1(26) Beta1', '26.0.1(26) Release',
].sort(compareHarmonyVersions));

export function scanPlatformApis(versions, sdkVersion = null) {
  const platformApis = new Map();
  for (const value of [...versions, ...(sdkVersion ? [sdkVersion] : [])]) {
    let version;
    try { version = typeof value === 'object' ? value : parseHarmonyVersion(value); }
    catch { continue; } // Unrelated resources and unsupported layouts are checked by the rule loader.
    if (version.apiLevel == null) continue;
    const previous = platformApis.get(version.platformVersion) ?? parseHarmonyVersion(version.platformVersion).apiLevel;
    if (previous != null && previous !== version.apiLevel)
      throw errorWithCode(`Conflicting API levels for ${version.platformVersion}: ${previous}, ${version.apiLevel}`,
        'SCAN_VERSION_CONFLICT', { platformVersion: version.platformVersion, apiLevels: [previous, version.apiLevel] });
    platformApis.set(version.platformVersion, version.apiLevel);
  }
  return platformApis;
}

export async function discoverScanVersions(toolchain = {}) {
  const analyzer = toolchain.analyzer ?? toolchain;
  const names = [];
  async function visit(directory) {
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const entry of entries) {
      if (entry.isDirectory()) await visit(path.join(directory, entry.name));
      else if (entry.isFile() && entry.name.endsWith('.json')) names.push(path.basename(entry.name, '.json'));
    }
  }
  if (analyzer.apiChangeResourceRoot) await visit(analyzer.apiChangeResourceRoot);
  if (analyzer.apiChangeResourceArchive) for (const name of await listZipEntries(analyzer.apiChangeResourceArchive))
    if (/^apiChange\/.*\.json$/i.test(name)) names.push(path.basename(name, '.json'));
  const evidence = [...publishedScanVersions, ...names];
  if (toolchain.targetResolution) evidence.push(toolchain.targetResolution.sdkVersion);
  const platformApis = scanPlatformApis(evidence, toolchain.sdkVersion);
  const versions = new Set(bundledScanVersions);
  for (const name of names) {
    try {
      const version = parseHarmonyVersion(name, platformApis);
      if (version.apiLevel !== null) versions.add(canonicalHarmonyVersion(version));
    } catch { /* Only valid versioned resources are scan endpoints. */ }
  }
  return [...versions].sort(compareHarmonyVersions);
}

export function resolveScanVersion(input, { endpoint, compileSdkVersion = null, versions = bundledScanVersions } = {}) {
  const text = String(input).trim();
  const numeric = /^\d+$/.test(text) ? Number(text) : null;
  const installed = compileSdkVersion ? parseHarmonyVersion(compileSdkVersion) : null;
  const platformApis = scanPlatformApis(versions, installed);
  const installedTarget = endpoint === 'to' && numeric !== null && numeric === installed?.apiLevel;
  const candidatesByApi = numeric !== null && !installedTarget
    ? [...platformApis].filter(([, api]) => api === numeric).map(([platform]) => platform) : [];
  let parsed;
  if (installedTarget) parsed = installed;
  else {
    try { parsed = parseHarmonyVersion(input, platformApis); }
    catch (error) {
      if (numeric === null || candidatesByApi.length !== 1)
        throw errorWithCode(error.message, 'SCAN_VERSION_UNKNOWN', { input, endpoint, candidates: candidatesByApi });
      parsed = parseHarmonyVersion(`${candidatesByApi[0]}(${numeric})`);
    }
  }
  const explicit = installedTarget || /(?:\s|_)(?:Beta\d*|Release|Canary\d*)$/i.test(text);
  // API12 is the existing behavior baseline; it has no scan rule resource.
  const known = [...new Set(['5.0.0(12) Release', ...versions].map(value => canonicalHarmonyVersion(value)))];
  let candidates = known.filter(value => {
    const version = parseHarmonyVersion(value);
    return version.apiLevel === parsed.apiLevel && version.platformVersion === parsed.platformVersion;
  }).sort(compareHarmonyVersions);
  if (explicit) candidates = candidates.filter(value => compareHarmonyVersions(value, parsed) === 0);
  if (!candidates.length) throw errorWithCode(`No verified scan version for ${input}`, 'SCAN_VERSION_UNKNOWN', { input, endpoint });
  if (endpoint === 'to' && compileSdkVersion) candidates = candidates.filter(value => compareHarmonyVersions(value, compileSdkVersion) <= 0);
  if (!candidates.length) throw errorWithCode(`Scan endpoint ${input} exceeds compile SDK ${compileSdkVersion}`,
    'SCAN_TARGET_NOT_COVERED', { input, compileSdkVersion });
  return endpoint === 'from' ? candidates[0] : candidates.at(-1);
}
